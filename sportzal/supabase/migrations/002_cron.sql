-- Har soatda gym-admin 'cron' amalini chaqiradi: abonement va PT eslatmalari.
-- Joylashda: insert into gym_secrets values ('functions_url','https://<ref>.supabase.co/functions/v1'), ('cron_secret','<tasodifiy>');
create extension if not exists pg_net;
create extension if not exists pg_cron;
create or replace function public.gym_run_cron() returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare s text; u text;
begin
  select value into s from gym_secrets where key = 'cron_secret';
  select value into u from gym_secrets where key = 'functions_url';
  if u is null then return null; end if;
  return net.http_post(url := u || '/gym-admin', body := '{"action":"cron"}'::jsonb,
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret', s), timeout_milliseconds := 60000);
end $$;
revoke all on function public.gym_run_cron() from public, anon, authenticated;
select cron.unschedule('gym-cron') where exists (select 1 from cron.job where jobname = 'gym-cron');
select cron.schedule('gym-cron', '7 * * * *', $$select public.gym_run_cron()$$);
