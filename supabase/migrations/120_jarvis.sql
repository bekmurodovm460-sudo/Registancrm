-- 🛡 Jarvis — markaz tarmoq qo'riqchisi: har 2 daqiqada router (masofaviy boshqaruv) javobini tekshiradi.
-- Faqat jarvisCfg.on = true va router manzili kiritilgan bo'lsa edu-bot chaqiriladi (aks holda hech narsa qilmaydi).
create or replace function public.crm_run_jarvis()
returns bigint
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare c jsonb; s text;
begin
  select value into c from public.crm_settings where key = 'jarvisCfg';
  if c is null or coalesce((c->>'on')::boolean, false) = false or coalesce(c->>'url', '') = '' then return null; end if;
  select value into s from public.crm_secrets where key = 'cron_secret';
  return net.http_post(
    url := 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/edu-bot',
    body := '{"action":"jarvisTick"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', s),
    timeout_milliseconds := 60000
  );
end $$;
revoke all on function public.crm_run_jarvis() from public, anon, authenticated;

select cron.unschedule('crm-jarvis') where exists (select 1 from cron.job where jobname = 'crm-jarvis');
select cron.schedule('crm-jarvis', '*/2 * * * *', 'select public.crm_run_jarvis()');
