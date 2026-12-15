insert into public.payments (
  tenant_id, stripe_invoice_id, stripe_customer_id, amount_cents, currency,
  status, decline_code, failed_at, recovered_at
)
select
  '00000000-0000-4000-8000-000000000001'::uuid,
  'in_seed_' || lpad(n::text, 4, '0'),
  'cus_seed_' || lpad(n::text, 4, '0'),
  case when n % 4 = 0 then 14900 when n % 3 = 0 then 7900 else 9900 end,
  'usd',
  case
    when n % 5 <> 0 then 'paid'
    when (n / 5) % 25 < 9 then 'recovered'
    when (n / 5) % 25 = 9 then 'cancelled'
    else 'failed'
  end,
  case when n % 2 = 0 then 'insufficient_funds' else 'expired_card' end,
  now() - (n % 90 || ' days')::interval,
  case when n % 5 = 0 and (n / 5) % 25 < 9
    then now() - (n % 90 || ' days')::interval + interval '2 days'
    else null end
from generate_series(1, 250) as gs(n)
on conflict (tenant_id, stripe_invoice_id) do nothing;

insert into public.recovery_outcomes (tenant_id, payment_id, recovered, recovered_amount_cents, outcome_at)
select p.tenant_id, p.id, p.status = 'recovered',
  case when p.status = 'recovered' then p.amount_cents else 0 end,
  coalesce(p.recovered_at, p.failed_at, p.created_at)
from public.payments p
where p.tenant_id = '00000000-0000-4000-8000-000000000001'::uuid
  and p.status in ('recovered', 'failed')
on conflict (payment_id) do nothing;

insert into public.dunning_sequences (tenant_id, payment_id, status, current_step, updated_at)
select p.tenant_id, p.id,
  case when p.status = 'recovered' then 'recovered' else 'active' end,
  case when p.status = 'recovered' then 2 else 1 end,
  coalesce(p.recovered_at, p.failed_at, p.created_at)
from public.payments p
where p.tenant_id = '00000000-0000-4000-8000-000000000001'::uuid
  and p.status in ('recovered', 'failed')
on conflict (payment_id) do nothing;

insert into public.events (
  tenant_id, stripe_event_id, event_type, livemode, payload,
  signature_verified, is_demo_fixture, status, received_at, processed_at
)
select
  '00000000-0000-4000-8000-000000000001'::uuid,
  'evt_seed_' || lpad(n::text, 4, '0'),
  case
    when n % 17 = 0 then 'charge.dispute.created'
    when n % 5 = 0 then 'invoice.payment_failed'
    when n % 5 = 1 then 'customer.subscription.updated'
    when n % 5 = 2 then 'invoice.paid'
    when n % 5 = 3 then 'charge.succeeded'
    else 'customer.subscription.created'
  end,
  false,
  jsonb_build_object(
    'id', 'evt_seed_' || lpad(n::text, 4, '0'),
    'type', case
      when n % 17 = 0 then 'charge.dispute.created'
      when n % 5 = 0 then 'invoice.payment_failed'
      when n % 5 = 1 then 'customer.subscription.updated'
      when n % 5 = 2 then 'invoice.paid'
      when n % 5 = 3 then 'charge.succeeded'
      else 'customer.subscription.created'
    end,
    'livemode', false,
    'created', extract(epoch from (now() - (n || ' days')::interval))::bigint,
    'data', jsonb_build_object('object', jsonb_build_object(
      'id', 'in_seed_' || lpad(n::text, 4, '0'),
      'customer', 'cus_seed_' || lpad(n::text, 4, '0'),
      'amount_due', 9900,
      'currency', 'usd',
      'attempt_count', case when n % 5 = 0 then 1 else 0 end
    )),
    'fixture', true
  ),
  false,
  true,
  'processed',
  now() - (n || ' days')::interval,
  now() - (n || ' days')::interval
from generate_series(1, 90) as gs(n)
on conflict (stripe_event_id) do nothing;

select public.refresh_recovery_signals();
