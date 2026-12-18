-- Kassa+ : naqd inkassa (bankka topshirish), to'lov va'dalari, davr hisoboti, oylik reja
create table if not exists gym_inkassa (
  id bigint generated always as identity primary key,
  amount int not null check (amount > 0),
  bank_date date not null default (now() at time zone 'Asia/Tashkent')::date,
  note text, photo_file_id text, by_name text, by_tg bigint,
  created_at timestamptz default now()
);
create table if not exists gym_promises (
  id bigint generated always as identity primary key,
  member_id bigint not null references gym_members on delete cascade,
  amount int, promise_date date not null, note text,
  done boolean not null default false, created_at timestamptz default now()
);
create index if not exists gym_promises_open on gym_promises (promise_date) where not done;

do $$ declare t text; begin
  foreach t in array array['gym_inkassa','gym_promises'] loop
    execute format('alter table %I enable row level security', t);
    execute format($f$create policy %1$s_read on %1$I for select using (gym_role() in ('admin','operator','kassir'))$f$, t);
    execute format($f$create policy %1$s_ins on %1$I for insert with check (gym_role() in ('admin','operator','kassir'))$f$, t);
    execute format($f$create policy %1$s_upd on %1$I for update using (gym_role() in ('admin','operator','kassir')) with check (gym_role() in ('admin','operator','kassir'))$f$, t);
    execute format($f$create policy %1$s_del on %1$I for delete using (gym_role() = 'admin')$f$, t);
  end loop;
end $$;

-- Davr hisoboti: usullar, chiqim turlari, naqd qoldig'i (butun davr uchun), inkassa, oylik reja
create or replace function gym_kassa_report(p_from date, p_to date default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare t date := coalesce(p_to, p_from); target int;
begin
  perform gym_guard();
  select nullif(value #>> '{}', '')::int into target from gym_settings where key = 'month_target';
  return json_build_object(
    'from', p_from, 'to', t,
    'income', (select coalesce(sum(amount),0) from gym_payments where status='paid' and (paid_at at time zone 'Asia/Tashkent')::date between p_from and t),
    'by_method', (select coalesce(json_object_agg(method, s), '{}') from (select method, sum(amount) s from gym_payments where status='paid' and (paid_at at time zone 'Asia/Tashkent')::date between p_from and t group by method) x),
    'expense', (select coalesce(sum(amount),0) from gym_expenses where (created_at at time zone 'Asia/Tashkent')::date between p_from and t),
    'by_category', (select coalesce(json_object_agg(category, s), '{}') from (select category, sum(amount) s from gym_expenses where (created_at at time zone 'Asia/Tashkent')::date between p_from and t group by category) x),
    'inkassa', (select coalesce(sum(amount),0) from gym_inkassa where bank_date between p_from and t),
    'cash_balance', (select coalesce((select sum(amount) from gym_payments where status='paid' and method='naqd'),0)
                          - coalesce((select sum(amount) from gym_expenses where method='naqd'),0)
                          - coalesce((select sum(amount) from gym_inkassa),0)),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v),
    'month_income', (select coalesce(sum(amount),0) from gym_payments where status='paid' and date_trunc('month', paid_at at time zone 'Asia/Tashkent') = date_trunc('month', (now() at time zone 'Asia/Tashkent'))),
    'month_target', target
  );
end $$;
revoke all on function gym_kassa_report from public, anon;
grant execute on function gym_kassa_report to authenticated;
