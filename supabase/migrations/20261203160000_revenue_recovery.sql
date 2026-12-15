create extension if not exists pgcrypto;

create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

insert into public.tenants (id, name)
values ('00000000-0000-4000-8000-000000000001', 'RevEng seeded demo')
on conflict (id) do nothing;

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  stripe_event_id text not null unique,
  event_type text not null,
  livemode boolean not null default false,
  payload jsonb not null,
  signature_verified boolean not null default false,
  is_demo_fixture boolean not null default false,
  status text not null default 'queued' check (status in ('queued', 'processed', 'failed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists events_tenant_received_idx on public.events (tenant_id, received_at desc);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  stripe_invoice_id text not null,
  stripe_customer_id text,
  amount_cents bigint not null default 0,
  currency text not null default 'usd',
  status text not null check (status in ('failed', 'recovered', 'paid', 'cancelled')),
  decline_code text,
  failed_at timestamptz,
  recovered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, stripe_invoice_id)
);

create index if not exists payments_tenant_failed_idx on public.payments (tenant_id, failed_at desc);

create table if not exists public.dunning_sequences (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'recovered', 'exhausted', 'cancelled')),
  current_step integer not null default 0 check (current_step >= 0),
  exit_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payment_id)
);

create table if not exists public.dunning_transitions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sequence_id uuid not null references public.dunning_sequences(id) on delete cascade,
  from_status text,
  to_status text not null,
  event_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.recovery_outcomes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  recovered boolean not null,
  recovered_amount_cents bigint not null default 0,
  source_event_id text,
  outcome_at timestamptz not null default now(),
  unique (payment_id)
);

create table if not exists public.event_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  event_id uuid not null unique references public.events(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'complete', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  finished_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create index if not exists event_jobs_claim_idx on public.event_jobs (available_at, created_at) where status = 'queued';

create table if not exists public.recovery_signals (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  authorization_rate numeric(6, 2) not null,
  failure_rate numeric(6, 2) not null,
  recovery_rate numeric(6, 2) not null,
  dispute_rate numeric(6, 2) not null,
  involuntary_churn_rate numeric(6, 2) not null,
  recovered_mrr_cents bigint not null,
  computed_at timestamptz not null default now()
);

alter table public.tenants enable row level security;
alter table public.events enable row level security;
alter table public.payments enable row level security;
alter table public.dunning_sequences enable row level security;
alter table public.dunning_transitions enable row level security;
alter table public.recovery_outcomes enable row level security;
alter table public.event_jobs enable row level security;
alter table public.recovery_signals enable row level security;

drop policy if exists "tenant metadata is visible to its tenant" on public.tenants;
create policy "tenant metadata is visible to its tenant" on public.tenants
  for select using (
    id = '00000000-0000-4000-8000-000000000001'::uuid
    or id::text = (auth.jwt() -> 'app_metadata' ->> 'tenant_id')
  );

drop policy if exists "tenant can read its events" on public.events;
create policy "tenant can read its events" on public.events for select
  using ((tenant_id = '00000000-0000-4000-8000-000000000001'::uuid and is_demo_fixture)
    or tenant_id::text = (auth.jwt() -> 'app_metadata' ->> 'tenant_id'));
drop policy if exists "tenant can read its payments" on public.payments;
create policy "tenant can read its payments" on public.payments for select
  using (tenant_id::text = (auth.jwt() -> 'app_metadata' ->> 'tenant_id'));
drop policy if exists "tenant can read its dunning sequences" on public.dunning_sequences;
create policy "tenant can read its dunning sequences" on public.dunning_sequences for select
  using (tenant_id::text = (auth.jwt() -> 'app_metadata' ->> 'tenant_id'));
drop policy if exists "tenant can read its dunning transitions" on public.dunning_transitions;
create policy "tenant can read its dunning transitions" on public.dunning_transitions for select
  using (tenant_id::text = (auth.jwt() -> 'app_metadata' ->> 'tenant_id'));
drop policy if exists "tenant can read its recovery outcomes" on public.recovery_outcomes;
create policy "tenant can read its recovery outcomes" on public.recovery_outcomes for select
  using (tenant_id::text = (auth.jwt() -> 'app_metadata' ->> 'tenant_id'));
drop policy if exists "tenant can read its signals" on public.recovery_signals;
create policy "tenant can read its signals" on public.recovery_signals for select
  using (tenant_id::text = (auth.jwt() -> 'app_metadata' ->> 'tenant_id'));

create or replace function public.enqueue_stripe_event(p_tenant_id uuid, p_event jsonb)
returns table(inserted boolean, event_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid;
begin
  insert into public.events (
    tenant_id, stripe_event_id, event_type, livemode, payload,
    signature_verified, status, is_demo_fixture
  )
  values (
    p_tenant_id, p_event ->> 'id', p_event ->> 'type',
    coalesce((p_event ->> 'livemode')::boolean, false), p_event, true, 'queued', false
  )
  on conflict (stripe_event_id) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    select e.id into v_event_id from public.events e
    where e.stripe_event_id = p_event ->> 'id';
    return query select false, v_event_id;
    return;
  end if;

  insert into public.event_jobs (tenant_id, event_id)
  values (p_tenant_id, v_event_id);
  return query select true, v_event_id;
end;
$$;

create or replace function public.claim_event_jobs(p_limit integer default 10)
returns setof public.event_jobs
language sql
security definer
set search_path = public
as $$
  with picked as (
    select j.id
    from public.event_jobs j
    where (j.status = 'queued' and j.available_at <= now())
       or (j.status = 'running' and j.locked_at < now() - interval '5 minutes')
    order by j.created_at
    for update skip locked
    limit greatest(1, least(p_limit, 50))
  )
  update public.event_jobs j
  set status = 'running', attempts = j.attempts + 1, locked_at = now()
  from picked
  where j.id = picked.id
  returning j.*;
$$;

create or replace function public.refresh_recovery_signals()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.recovery_signals (
    tenant_id, authorization_rate, failure_rate, recovery_rate,
    dispute_rate, involuntary_churn_rate, recovered_mrr_cents, computed_at
  )
  select
    t.id,
    coalesce((
      select round(100.0 * count(*) filter (where p.status in ('paid', 'recovered')) /
        nullif(count(*), 0), 2) from public.payments p where p.tenant_id = t.id
    ), 0),
    coalesce((
      select round(100.0 * count(*) filter (where p.status = 'failed') /
        nullif(count(*), 0), 2) from public.payments p where p.tenant_id = t.id
    ), 0),
    coalesce((
      select round(100.0 * count(*) filter (where p.status = 'recovered') /
        nullif(count(*) filter (where p.status in ('failed', 'recovered')), 0), 2)
      from public.payments p where p.tenant_id = t.id
    ), 0),
    coalesce((
      select round(100.0 * count(*) /
        nullif((select count(*) from public.payments p where p.tenant_id = t.id and p.status in ('paid', 'recovered')), 0), 2)
      from public.events e where e.tenant_id = t.id and e.event_type = 'charge.dispute.created'
    ), 0),
    coalesce((
      select round(100.0 * count(*) filter (where p.status = 'cancelled') /
        nullif(count(*) filter (where p.status in ('failed', 'recovered', 'cancelled')), 0), 2)
      from public.payments p where p.tenant_id = t.id
    ), 0),
    coalesce((
      select sum(p.amount_cents) from public.payments p
      where p.tenant_id = t.id and p.status = 'recovered'
    ), 0),
    now()
  from public.tenants t
  on conflict (tenant_id) do update set
    authorization_rate = excluded.authorization_rate,
    failure_rate = excluded.failure_rate,
    recovery_rate = excluded.recovery_rate,
    dispute_rate = excluded.dispute_rate,
    involuntary_churn_rate = excluded.involuntary_churn_rate,
    recovered_mrr_cents = excluded.recovered_mrr_cents,
    computed_at = excluded.computed_at;
$$;

create or replace function public.prune_expired_events()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count bigint;
begin
  delete from public.events where received_at < now() - interval '90 days';
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.enqueue_stripe_event(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.claim_event_jobs(integer) from public, anon, authenticated;
revoke all on function public.refresh_recovery_signals() from public, anon, authenticated;
revoke all on function public.prune_expired_events() from public, anon, authenticated;
grant execute on function public.enqueue_stripe_event(uuid, jsonb) to service_role;
grant execute on function public.claim_event_jobs(integer) to service_role;
grant execute on function public.refresh_recovery_signals() to service_role;
grant execute on function public.prune_expired_events() to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'events'
     ) then
    alter publication supabase_realtime add table public.events;
  end if;
end
$$;
