-- 👥 Moliyachilar o'rtasida teng taqsimlash: har bir o'quvchi bitta xodimga biriktiriladi (barqaror, har kuni aralashmaydi)
create table if not exists public.crm_debt_assign (
  student_id text primary key,
  who text not null,
  branch_id text,
  assigned_at timestamptz not null default now()
);
alter table public.crm_debt_assign enable row level security;
drop policy if exists crm_debt_assign_select on public.crm_debt_assign;
create policy crm_debt_assign_select on public.crm_debt_assign for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));
drop policy if exists crm_debt_assign_write on public.crm_debt_assign;
create policy crm_debt_assign_write on public.crm_debt_assign for all to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'))
  with check ((select public.crm_role()) in ('admin', 'finance'));
grant select, insert, update, delete on public.crm_debt_assign to authenticated;

-- Moliyachilar ro'yxati (crm_settings.finStaff = ['Ism', 'Ism']) — moliyachi ham o'qiydi
drop policy if exists crm_settings_select_finance on public.crm_settings;
create policy crm_settings_select_finance on public.crm_settings for select to authenticated
  using ((select public.crm_role()) = 'finance' and key in ('debtStages', 'debtDailyTarget', 'finWeekGoal', 'debtDayGoal', 'finStaff'));
