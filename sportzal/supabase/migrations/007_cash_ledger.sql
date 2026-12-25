-- Edutizim kassasiga o'xshash yagona kassa: kassalar, kirim/chiqim turlari, to'lov usullari, bekor qilish
create table if not exists gym_cashboxes (
  id bigint generated always as identity primary key,
  name text not null, is_main boolean not null default false, frozen boolean not null default false
);
insert into gym_cashboxes(name, is_main) select 'Asosiy kassa', true where not exists (select 1 from gym_cashboxes);

create table if not exists gym_tx_types (
  id bigint generated always as identity primary key,
  name text not null, kind text not null check (kind in ('in','out')),
  subtype text not null default 'other' check (subtype in ('member','other')),
  unique (kind, name)
);
insert into gym_tx_types(name, kind, subtype) values
  ('A''zo to''lovi','in','member'), ('Boshqa kirim','in','other'),
  ('Ijara','out','other'), ('Maosh','out','other'), ('Kommunal','out','other'), ('Reklama','out','other'),
  ('Jihoz','out','other'), ('Boshqa chiqim','out','other')
on conflict do nothing;

create table if not exists gym_methods (id bigint generated always as identity primary key, name text not null unique);
insert into gym_methods(name) values ('naqd'),('karta'),('terminal'),('o''tkazma'),('click/payme') on conflict do nothing;

create table if not exists gym_cash_tx (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('in','out')),
  cashbox_id bigint references gym_cashboxes on delete restrict,
  type_id bigint references gym_tx_types on delete restrict,
  method text not null default 'naqd',
  amount int not null check (amount > 0),
  member_id bigint references gym_members on delete set null,
  comment text, cancelled boolean not null default false, cancelled_at timestamptz,
  by_name text, by_tg bigint, created_at timestamptz default now()
);
create index if not exists gym_cash_tx_at on gym_cash_tx (created_at desc);

do $$ declare t text; begin
  foreach t in array array['gym_cashboxes','gym_tx_types','gym_methods','gym_cash_tx'] loop
    execute format('alter table %I enable row level security', t);
    execute format($f$create policy %1$s_read on %1$I for select using (gym_role() in ('admin','operator','kassir'))$f$, t);
    execute format($f$create policy %1$s_ins on %1$I for insert with check (gym_role() in ('admin','operator','kassir'))$f$, t);
    execute format($f$create policy %1$s_upd on %1$I for update using (gym_role() in ('admin','operator','kassir')) with check (gym_role() in ('admin','operator','kassir'))$f$, t);
    execute format($f$create policy %1$s_del on %1$I for delete using (gym_role() = 'admin')$f$, t);
  end loop;
end $$;

-- Yagona kassa daftari: a'zo to'lovlari + chiqimlar + inkassa + qo'lda kirim/chiqim
create or replace view gym_ledger with (security_invoker = true) as
  select 'pay'::text src, p.id src_id, 'in'::text kind, p.paid_at ts, p.amount, p.method, 'A''zo to''lovi'::text type_name, p.member_id, p.note comment,
         (select id from gym_cashboxes where is_main limit 1) cashbox_id
    from gym_payments p where p.status = 'paid'
  union all
  select 'exp', e.id, 'out', e.created_at, e.amount, e.method, initcap(e.category), null, e.note, (select id from gym_cashboxes where is_main limit 1) from gym_expenses e
  union all
  select 'ink', i.id, 'out', i.created_at, i.amount, 'naqd', 'Inkassa (bank)', null, i.note, (select id from gym_cashboxes where is_main limit 1) from gym_inkassa i
  union all
  select 'tx', x.id, x.kind, x.created_at, x.amount, x.method, t.name, x.member_id, x.comment, x.cashbox_id
    from gym_cash_tx x left join gym_tx_types t on t.id = x.type_id where not x.cancelled;

-- Qo'lda kirim/chiqim (Edutizim "kassaPay"): a'zo qarzi bo'lsa kirim avval qarzga yo'naltiriladi
create or replace function gym_cash_pay(p_kind text, p_cashbox bigint, p_type bigint, p_method text, p_amount int, p_member bigint default null, p_comment text default null, p_by_name text default null, p_by_tg bigint default null)
returns json language plpgsql security definer set search_path = public as $$
declare ty gym_tx_types; debt_ int := 0; applied int := 0; rest int; tid bigint;
begin
  perform gym_guard();
  if p_kind not in ('in','out') or coalesce(p_amount,0) <= 0 then raise exception 'Summa noto''g''ri'; end if;
  select * into ty from gym_tx_types where id = p_type;
  if ty.id is null or ty.kind <> p_kind then raise exception 'Tur noto''g''ri'; end if;
  if not exists (select 1 from gym_cashboxes where id = p_cashbox and not frozen) then raise exception 'Kassa topilmadi'; end if;
  if not exists (select 1 from gym_methods where name = p_method) then raise exception 'To''lov usuli noto''g''ri'; end if;
  rest := p_amount;
  if p_kind = 'in' and ty.subtype = 'member' and p_member is not null then
    select coalesce(sum(debt),0) into debt_ from gym_debts_v where member_id = p_member;
    applied := least(p_amount, debt_);
    if applied > 0 then perform gym_pay_debt(p_member, applied, p_method); rest := p_amount - applied; end if;
  end if;
  if rest > 0 then
    insert into gym_cash_tx(kind, cashbox_id, type_id, method, amount, member_id, comment, by_name, by_tg)
    values (p_kind, p_cashbox, p_type, p_method, rest, p_member, nullif(p_comment,''), p_by_name, p_by_tg) returning id into tid;
  end if;
  return json_build_object('id', tid, 'applied_to_debt', applied, 'recorded', rest);
end $$;

create or replace function gym_cash_cancel(p_id bigint) returns json language plpgsql security definer set search_path = public as $$
begin
  perform gym_guard();
  update gym_cash_tx set cancelled = true, cancelled_at = now() where id = p_id and not cancelled;
  if not found then raise exception 'Amal topilmadi yoki allaqachon bekor qilingan'; end if;
  return json_build_object('ok', true);
end $$;

-- Kassalar qoldig'i (naqd/karta/terminal/o'tkazma)
create or replace function gym_cashbox_balances() returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform gym_guard();
  return (select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name, 'main', c.is_main, 'frozen', c.frozen,
    'cash',     coalesce((select sum(case when kind='in' then amount else -amount end) from gym_ledger l where l.cashbox_id=c.id and method='naqd'),0),
    'card',     coalesce((select sum(case when kind='in' then amount else -amount end) from gym_ledger l where l.cashbox_id=c.id and method='karta'),0),
    'terminal', coalesce((select sum(case when kind='in' then amount else -amount end) from gym_ledger l where l.cashbox_id=c.id and method='terminal'),0),
    'transfer', coalesce((select sum(case when kind='in' then amount else -amount end) from gym_ledger l where l.cashbox_id=c.id and method not in ('naqd','karta','terminal')),0)
  ) order by c.id), '[]') from gym_cashboxes c);
end $$;

-- Hisobotlar yagona daftardan
create or replace function gym_kassa_report(p_from date, p_to date default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare t date := coalesce(p_to, p_from); target int;
begin
  perform gym_guard();
  select nullif(value #>> '{}', '')::int into target from gym_settings where key = 'month_target';
  return json_build_object(
    'from', p_from, 'to', t,
    'income', (select coalesce(sum(amount),0) from gym_ledger where kind='in' and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'by_method', (select coalesce(json_object_agg(method, s), '{}') from (select method, sum(amount) s from gym_ledger where kind='in' and (ts at time zone 'Asia/Tashkent')::date between p_from and t group by method) x),
    'by_income_type', (select coalesce(json_object_agg(type_name, s), '{}') from (select type_name, sum(amount) s from gym_ledger where kind='in' and (ts at time zone 'Asia/Tashkent')::date between p_from and t group by type_name) x),
    'expense', (select coalesce(sum(amount),0) from gym_ledger where kind='out' and src <> 'ink' and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'by_category', (select coalesce(json_object_agg(type_name, s), '{}') from (select type_name, sum(amount) s from gym_ledger where kind='out' and src <> 'ink' and (ts at time zone 'Asia/Tashkent')::date between p_from and t group by type_name) x),
    'inkassa', (select coalesce(sum(amount),0) from gym_ledger where src='ink' and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'cash_balance', (select coalesce(sum(case when kind='in' then amount else -amount end),0) from gym_ledger where method='naqd'),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v),
    'month_income', (select coalesce(sum(amount),0) from gym_ledger where kind='in' and date_trunc('month', ts at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent')),
    'month_target', target
  );
end $$;

create or replace function gym_kassa(p_from date, p_to date default null) returns json language plpgsql stable security definer set search_path = public as $$
declare t date := coalesce(p_to, p_from);
begin
  if coalesce(gym_role(),'') not in ('admin','operator','kassir') then raise exception 'Ruxsat yo''q'; end if;
  return json_build_object(
    'by_method', (select coalesce(json_object_agg(method, s), '{}') from (select method, sum(amount) s from gym_ledger where kind='in' and (ts at time zone 'Asia/Tashkent')::date between p_from and t group by method) x),
    'income', (select coalesce(sum(amount),0) from gym_ledger where kind='in' and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'expense', (select coalesce(sum(amount),0) from gym_ledger where kind='out' and src <> 'ink' and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'cash_in', (select coalesce(sum(amount),0) from gym_ledger where kind='in' and method='naqd' and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'cash_out', (select coalesce(sum(amount),0) from gym_ledger where kind='out' and method='naqd' and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v));
end $$;

create or replace function gym_bot_stats(p_day date default null) returns json language sql stable security definer set search_path = public as $$
  with d as (select coalesce(p_day, gym_today()) as day)
  select json_build_object(
    'day', (select day from d),
    'members', (select count(*) from gym_members),
    'active', (select count(*) from gym_members_v where status = 'faol'),
    'expired', (select count(*) from gym_members_v where status = 'tugagan'),
    'visits', (select count(*) from gym_visits, d where gym_visits.day = d.day),
    'income', (select coalesce(sum(amount),0) from gym_ledger, d where kind='in' and (ts at time zone 'Asia/Tashkent')::date = d.day),
    'cash_in', (select coalesce(sum(amount),0) from gym_ledger, d where kind='in' and method='naqd' and (ts at time zone 'Asia/Tashkent')::date = d.day),
    'expense', (select coalesce(sum(amount),0) from gym_ledger, d where kind='out' and src <> 'ink' and (ts at time zone 'Asia/Tashkent')::date = d.day),
    'cash_out', (select coalesce(sum(amount),0) from gym_ledger, d where kind='out' and method='naqd' and (ts at time zone 'Asia/Tashkent')::date = d.day),
    'month_income', (select coalesce(sum(amount),0) from gym_ledger, d where kind='in' and date_trunc('month', ts at time zone 'Asia/Tashkent') = date_trunc('month', d.day)),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v),
    'debtors', (select count(*) from gym_debts_v),
    'expiring', (select count(*) from gym_members_v where status='faol' and end_date <= gym_today() + 3)
  )
$$;

revoke all on function gym_cash_pay, gym_cash_cancel, gym_cashbox_balances, gym_kassa_report from public, anon;
grant execute on function gym_cash_pay, gym_cash_cancel, gym_cashbox_balances, gym_kassa_report, gym_kassa to authenticated;
grant select on gym_ledger to authenticated;
