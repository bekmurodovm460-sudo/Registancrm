-- ⏰ Davomat nazorati (dars boshlanib 20/40 daqiqa o'tib davomat yo'q) va 🔁 qaytdi/qaytmadi kuzatuvi (SMS va 3-dars himoyasidan keyin).
create table if not exists public.crm_att_watch (
  day date not null,
  group_id text not null,
  stage int not null default 0,
  teacher_tg bigint,
  group_name text,
  teacher text,
  start_hm text,
  at timestamptz not null default now(),
  primary key (day, group_id)
);
alter table public.crm_att_watch enable row level security;

create table if not exists public.crm_ag_followup (
  id bigserial primary key,
  kind text not null check (kind in ('sms', 'nc')),
  student_id text not null,
  group_id text not null,
  name text,
  group_name text,
  manager text,
  lesson_date date not null,
  outcome text check (outcome in ('came', 'absent', 'unknown')),
  next_date date,
  created_at timestamptz not null default now(),
  unique (kind, student_id, group_id, lesson_date)
);
create index if not exists crm_ag_followup_open_idx on public.crm_ag_followup (outcome, lesson_date);
alter table public.crm_ag_followup enable row level security;

-- 5 daqiqalik tik: SMS + davomat nazorati (qaror edu-bot ichida)
create or replace function public.crm_run_abs_sms()
returns bigint
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $$
declare s text;
begin
  select value into s from public.crm_secrets where key = 'cron_secret';
  return net.http_post(
    url := 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/edu-bot',
    body := '{"action":"agTick5"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', s),
    timeout_milliseconds := 120000
  );
end $$;
revoke all on function public.crm_run_abs_sms() from public, anon, authenticated;
