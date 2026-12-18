-- Bot uchun: suhbat holati, fikr-mulohazalar va xodimlar uchun statistika (faqat service role).
create table if not exists gym_bot_sessions (chat_id bigint primary key, state jsonb not null, updated_at timestamptz default now());
alter table gym_bot_sessions enable row level security;   -- siyosatsiz: faqat service role
create table if not exists gym_feedback (
  id bigint generated always as identity primary key,
  member_id bigint references gym_members on delete set null, text text not null, created_at timestamptz default now()
);
create index if not exists gym_feedback_member on gym_feedback(member_id);
alter table gym_feedback enable row level security;
create policy gym_feedback_read on gym_feedback for select using (gym_role() in ('admin','operator','kassir'));
create policy gym_feedback_del on gym_feedback for delete using (gym_role() = 'admin');

create or replace function gym_bot_stats(p_day date default null) returns json language sql stable security definer set search_path = public as $$
  with d as (select coalesce(p_day, gym_today()) as day)
  select json_build_object(
    'day', (select day from d),
    'members', (select count(*) from gym_members),
    'active', (select count(*) from gym_members_v where status = 'faol'),
    'expired', (select count(*) from gym_members_v where status = 'tugagan'),
    'visits', (select count(*) from gym_visits, d where gym_visits.day = d.day),
    'income', (select coalesce(sum(amount),0) from gym_payments, d where status='paid' and (paid_at at time zone 'Asia/Tashkent')::date = d.day),
    'cash_in', (select coalesce(sum(amount),0) from gym_payments, d where status='paid' and method='naqd' and (paid_at at time zone 'Asia/Tashkent')::date = d.day),
    'expense', (select coalesce(sum(amount),0) from gym_expenses, d where (created_at at time zone 'Asia/Tashkent')::date = d.day),
    'cash_out', (select coalesce(sum(amount),0) from gym_expenses, d where method='naqd' and (created_at at time zone 'Asia/Tashkent')::date = d.day),
    'month_income', (select coalesce(sum(amount),0) from gym_payments, d where status='paid' and date_trunc('month', paid_at at time zone 'Asia/Tashkent') = date_trunc('month', d.day)),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v),
    'debtors', (select count(*) from gym_debts_v),
    'expiring', (select count(*) from gym_members_v where status='faol' and end_date <= gym_today() + 3)
  )
$$;
revoke all on function gym_bot_stats from public, anon, authenticated;
