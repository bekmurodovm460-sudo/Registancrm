-- 📩 Kelmaganlarga SMS: ustoz sababsiz "kelmadi" qo'yishi bilan (har 5 daqiqada tekshiriladi) o'quvchi va ota-onaga SMS.
-- Faqat Globus filiali. Har davomat belgisi uchun bitta yozuv (att_id) — takroriy SMS ketmaydi.
create table if not exists public.crm_abs_sms (
  att_id text primary key,
  student_id text,
  name text,
  group_name text,
  lesson_date date not null,
  branch_id text,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'seeded')),
  to_student boolean not null default false,
  to_parent boolean not null default false,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists crm_abs_sms_day_idx on public.crm_abs_sms (lesson_date, status);
alter table public.crm_abs_sms enable row level security;

create or replace function public.crm_run_abs_sms()
returns bigint
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare c jsonb; s text;
begin
  select value into c from public.crm_settings where key = 'agentCfg';
  if c is not null and coalesce(c->>'absSms', 'true') = 'false' then return null; end if;
  select value into s from public.crm_secrets where key = 'cron_secret';
  return net.http_post(
    url := 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/edu-bot',
    body := '{"action":"absSmsTick"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', s),
    timeout_milliseconds := 120000
  );
end $$;
revoke all on function public.crm_run_abs_sms() from public, anon, authenticated;

-- 08:00–21:59 Toshkent (UTC 03–16), har 5 daqiqada
select cron.unschedule('crm-abs-sms') where exists (select 1 from cron.job where jobname = 'crm-abs-sms');
select cron.schedule('crm-abs-sms', '*/5 3-16 * * *', 'select public.crm_run_abs_sms()');
