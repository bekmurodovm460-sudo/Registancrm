-- 📩 Qarzdor ota-onasiga shaxsiy SMS jurnali (CRM → Bugungi ish; har biri qo'lda tasdiqlanadi, ommaviy emas)
create table if not exists public.crm_debt_sms (
  id bigint generated always as identity primary key,
  student_id text not null,
  full_name text,
  branch_id text,
  target text not null default 'parent' check (target in ('parent', 'student', 'both')),
  content text not null,
  ok boolean not null default true,
  error text,
  debt integer,
  by_name text,
  day date not null default ((now() at time zone 'Asia/Tashkent')::date),
  created_at timestamptz not null default now()
);
create index if not exists crm_debt_sms_student_idx on public.crm_debt_sms (student_id, created_at desc);
alter table public.crm_debt_sms enable row level security;
drop policy if exists crm_debt_sms_select on public.crm_debt_sms;
create policy crm_debt_sms_select on public.crm_debt_sms for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));
drop policy if exists crm_debt_sms_insert on public.crm_debt_sms;
create policy crm_debt_sms_insert on public.crm_debt_sms for insert to authenticated
  with check ((select public.crm_role()) = 'admin' and day = ((now() at time zone 'Asia/Tashkent')::date));
grant select, insert on public.crm_debt_sms to authenticated;
