-- 💰 Moliyachi roli + to'lovlar jurnali + o'yin hodisalari (missiya, sandiq, g'ildirak)
alter table public.crm_profiles drop constraint if exists crm_profiles_role_check;
alter table public.crm_profiles add constraint crm_profiles_role_check check (role in ('admin', 'operator', 'teacher', 'finance', 'pending'));

drop policy if exists crm_edu_students_select on public.crm_edu_students;
create policy crm_edu_students_select on public.crm_edu_students for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator', 'teacher', 'finance'));

drop policy if exists crm_edu_promises_admin on public.crm_edu_promises;
create policy crm_edu_promises_admin on public.crm_edu_promises for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));

-- CRM orqali yopilgan to'lovlar (edge function yozadi)
create table if not exists public.crm_edu_payments (
  id bigint generated always as identity primary key,
  student_id text,
  full_name text,
  branch_id text,
  amount integer not null,
  by_name text,
  edu_id text,
  created_at timestamptz not null default now()
);
create index if not exists crm_edu_payments_created_idx on public.crm_edu_payments (created_at desc);
alter table public.crm_edu_payments enable row level security;
drop policy if exists crm_edu_payments_select on public.crm_edu_payments;
create policy crm_edu_payments_select on public.crm_edu_payments for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));

-- O'yin hodisalari: missiya mukofoti, sandiq, omad g'ildiragi
create table if not exists public.crm_fin_events (
  id bigint generated always as identity primary key,
  who text not null,
  kind text not null check (kind in ('mission', 'chest', 'wheel')),
  xp integer not null default 0 check (xp between 0 and 200),
  meta jsonb not null default '{}'::jsonb,
  day date not null default ((now() at time zone 'Asia/Tashkent')::date),
  created_at timestamptz not null default now()
);
create index if not exists crm_fin_events_day_idx on public.crm_fin_events (day desc);
-- bir missiya / sandiq kuniga bir marta
create unique index if not exists crm_fin_events_once on public.crm_fin_events (who, kind, day, (meta->>'key')) where kind in ('mission', 'chest');
alter table public.crm_fin_events enable row level security;
drop policy if exists crm_fin_events_select on public.crm_fin_events;
create policy crm_fin_events_select on public.crm_fin_events for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));
drop policy if exists crm_fin_events_insert on public.crm_fin_events;
create policy crm_fin_events_insert on public.crm_fin_events for insert to authenticated
  with check ((select public.crm_role()) in ('admin', 'finance') and day = ((now() at time zone 'Asia/Tashkent')::date));
grant select, insert on public.crm_fin_events to authenticated;
grant select on public.crm_edu_payments to authenticated;
