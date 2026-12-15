-- Enable the pg_cron extension in the Supabase Dashboard before applying this file.
select cron.schedule(
  'refresh-recovery-signals',
  '*/15 * * * *',
  $$select public.refresh_recovery_signals();$$
)
where not exists (
  select 1 from cron.job where jobname = 'refresh-recovery-signals'
);

select cron.schedule(
  'prune-recovery-events',
  '15 3 * * *',
  $$select public.prune_expired_events();$$
)
where not exists (
  select 1 from cron.job where jobname = 'prune-recovery-events'
);
