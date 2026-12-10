-- Edutizim kartasidagi "To'lanish kerak" (qolgan darslar summasi − balans) — Edutizimning o'zidan, soatlik
create table if not exists public.crm_edu_must (
  student_id text primary key,
  branch_id text,
  left_sum bigint not null default 0,
  lessons int not null default 0,
  balance bigint not null default 0,
  must_pay bigint not null default 0,
  at timestamptz not null default now()
);
alter table public.crm_edu_must enable row level security;
drop policy if exists crm_edu_must_read on public.crm_edu_must;
create policy crm_edu_must_read on public.crm_edu_must for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));

create or replace function public.crm_run_edu_must()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare s text;
begin
  select value into s from public.crm_secrets where key = 'cron_secret';
  return net.http_post(
    url := 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/edutizim-sync',
    body := '{"action":"mustSync","branchId":"668bda61c41ca0f9aa5e4b72"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', s),
    timeout_milliseconds := 150000
  );
end $$;
revoke all on function public.crm_run_edu_must() from public, anon, authenticated;
select cron.unschedule('crm-edu-must') where exists (select 1 from cron.job where jobname = 'crm-edu-must');
select cron.schedule('crm-edu-must', '37 * * * *', $$select public.crm_run_edu_must()$$);
