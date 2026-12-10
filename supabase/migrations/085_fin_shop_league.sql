-- 🛍 XP do'koni (admin belgilagan haqiqiy sovg'alar), 🏆 Liga, 🎯 Snayper
alter table public.crm_fin_events drop constraint if exists crm_fin_events_kind_check;
alter table public.crm_fin_events add constraint crm_fin_events_kind_check
  check (kind in ('mission', 'chest', 'wheel', 'streak', 'pomodoro', 'badge', 'challenge', 'jackpot', 'duel', 'bingo', 'league', 'sniper'));
drop index if exists public.crm_fin_events_once2;
create unique index if not exists crm_fin_events_once2 on public.crm_fin_events (who, kind, (meta->>'key'))
  where kind in ('badge', 'challenge', 'jackpot', 'duel', 'bingo', 'league', 'sniper');

-- Do'kon so'rovlari: moliyachi XP evaziga so'raydi, admin tasdiqlaydi
create table if not exists public.crm_fin_shop (
  id bigint generated always as identity primary key,
  who text not null,
  item_id text not null,
  title text not null,
  cost integer not null check (cost > 0 and cost <= 100000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.crm_fin_shop enable row level security;
drop policy if exists crm_fin_shop_select on public.crm_fin_shop;
create policy crm_fin_shop_select on public.crm_fin_shop for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));
drop policy if exists crm_fin_shop_insert on public.crm_fin_shop;
create policy crm_fin_shop_insert on public.crm_fin_shop for insert to authenticated
  with check (status = 'pending' and (
    (select public.crm_role()) = 'admin'
    or ((select public.crm_role()) = 'finance' and who = (select coalesce(nullif(full_name, ''), 'Moliyachi') from public.crm_profiles where id = (select auth.uid())))));
drop policy if exists crm_fin_shop_update on public.crm_fin_shop;
create policy crm_fin_shop_update on public.crm_fin_shop for update to authenticated
  using ((select public.crm_role()) = 'admin') with check ((select public.crm_role()) = 'admin');
grant select, insert, update on public.crm_fin_shop to authenticated;

-- Do'kon mahsulotlari (crm_settings.finShop = [{id, ic, t, cost}]) — moliyachi ham o'qiydi
drop policy if exists crm_settings_select_finance on public.crm_settings;
create policy crm_settings_select_finance on public.crm_settings for select to authenticated
  using ((select public.crm_role()) = 'finance' and key in ('debtStages', 'debtDailyTarget', 'finWeekGoal', 'debtDayGoal', 'finStaff', 'finShop'));
