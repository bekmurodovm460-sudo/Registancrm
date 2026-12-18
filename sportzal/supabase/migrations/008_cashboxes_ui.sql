-- Kassalar sahifasi: kassalar orasida ko'chirish, usullar bo'yicha qoldiq
alter table gym_cash_tx add column if not exists is_transfer boolean not null default false;
alter table gym_cash_tx add column if not exists transfer_group uuid;

create or replace view gym_ledger with (security_invoker = true) as
  select 'pay'::text src, p.id src_id, 'in'::text kind, p.paid_at ts, p.amount, p.method, 'A''zo to''lovi'::text type_name, p.member_id, p.note comment,
         (select id from gym_cashboxes where is_main limit 1) cashbox_id, false is_transfer
    from gym_payments p where p.status = 'paid'
  union all
  select 'exp', e.id, 'out', e.created_at, e.amount, e.method, initcap(e.category), null, e.note, (select id from gym_cashboxes where is_main limit 1), false from gym_expenses e
  union all
  select 'ink', i.id, 'out', i.created_at, i.amount, 'naqd', 'Inkassa (bank)', null, i.note, (select id from gym_cashboxes where is_main limit 1), false from gym_inkassa i
  union all
  select 'tx', x.id, x.kind, x.created_at, x.amount, x.method, coalesce(t.name, case when x.is_transfer then 'Ko''chirish' end), x.member_id, x.comment, x.cashbox_id, x.is_transfer
    from gym_cash_tx x left join gym_tx_types t on t.id = x.type_id where not x.cancelled;

create or replace function gym_cash_transfer(p_from bigint, p_to bigint, p_method text, p_amount int, p_comment text default null, p_by_name text default null)
returns json language plpgsql security definer set search_path = public as $$
declare g uuid := gen_random_uuid(); bal int;
begin
  perform gym_guard();
  if coalesce(p_amount,0) <= 0 then raise exception 'Summa noto''g''ri'; end if;
  if p_from = p_to then raise exception 'Kassalar bir xil'; end if;
  if (select count(*) from gym_cashboxes where id in (p_from, p_to) and not frozen) <> 2 then raise exception 'Kassa topilmadi yoki muzlatilgan'; end if;
  if not exists (select 1 from gym_methods where name = p_method) then raise exception 'To''lov usuli noto''g''ri'; end if;
  select coalesce(sum(case when kind='in' then amount else -amount end),0) into bal from gym_ledger where cashbox_id = p_from and method = p_method;
  if bal < p_amount then raise exception 'Kassada mablag'' yetarli emas (%)', bal; end if;
  insert into gym_cash_tx(kind, cashbox_id, method, amount, comment, by_name, is_transfer, transfer_group) values
    ('out', p_from, p_method, p_amount, nullif(p_comment,''), p_by_name, true, g),
    ('in',  p_to,   p_method, p_amount, nullif(p_comment,''), p_by_name, true, g);
  return json_build_object('ok', true, 'group', g);
end $$;

create or replace function gym_cash_cancel(p_id bigint) returns json language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  perform gym_guard();
  select transfer_group into g from gym_cash_tx where id = p_id;
  update gym_cash_tx set cancelled = true, cancelled_at = now() where not cancelled and (id = p_id or (g is not null and transfer_group = g));
  if not found then raise exception 'Amal topilmadi yoki allaqachon bekor qilingan'; end if;
  return json_build_object('ok', true);
end $$;

create or replace function gym_cashbox_methods(p_cashbox bigint) returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform gym_guard();
  return (select coalesce(json_object_agg(m.name, coalesce((select sum(case when kind='in' then amount else -amount end) from gym_ledger l where l.cashbox_id = p_cashbox and l.method = m.name),0)), '{}') from gym_methods m);
end $$;

-- Hisobotlar ko'chirishlarni kirim/chiqimga qo'shmaydi
create or replace function gym_kassa_report(p_from date, p_to date default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare t date := coalesce(p_to, p_from); target int;
begin
  perform gym_guard();
  select nullif(value #>> '{}', '')::int into target from gym_settings where key = 'month_target';
  return json_build_object(
    'from', p_from, 'to', t,
    'income', (select coalesce(sum(amount),0) from gym_ledger where kind='in' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'by_method', (select coalesce(json_object_agg(method, s), '{}') from (select method, sum(amount) s from gym_ledger where kind='in' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t group by method) x),
    'by_income_type', (select coalesce(json_object_agg(type_name, s), '{}') from (select type_name, sum(amount) s from gym_ledger where kind='in' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t group by type_name) x),
    'expense', (select coalesce(sum(amount),0) from gym_ledger where kind='out' and src <> 'ink' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'by_category', (select coalesce(json_object_agg(type_name, s), '{}') from (select type_name, sum(amount) s from gym_ledger where kind='out' and src <> 'ink' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t group by type_name) x),
    'inkassa', (select coalesce(sum(amount),0) from gym_ledger where src='ink' and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'cash_balance', (select coalesce(sum(case when kind='in' then amount else -amount end),0) from gym_ledger where method='naqd'),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v),
    'month_income', (select coalesce(sum(amount),0) from gym_ledger where kind='in' and not is_transfer and date_trunc('month', ts at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent')),
    'month_target', target
  );
end $$;

create or replace function gym_kassa(p_from date, p_to date default null) returns json language plpgsql stable security definer set search_path = public as $$
declare t date := coalesce(p_to, p_from);
begin
  if coalesce(gym_role(),'') not in ('admin','operator','kassir') then raise exception 'Ruxsat yo''q'; end if;
  return json_build_object(
    'by_method', (select coalesce(json_object_agg(method, s), '{}') from (select method, sum(amount) s from gym_ledger where kind='in' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t group by method) x),
    'income', (select coalesce(sum(amount),0) from gym_ledger where kind='in' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'expense', (select coalesce(sum(amount),0) from gym_ledger where kind='out' and src <> 'ink' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'cash_in', (select coalesce(sum(amount),0) from gym_ledger where kind='in' and method='naqd' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
    'cash_out', (select coalesce(sum(amount),0) from gym_ledger where kind='out' and method='naqd' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date between p_from and t),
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
    'income', (select coalesce(sum(amount),0) from gym_ledger, d where kind='in' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date = d.day),
    'cash_in', (select coalesce(sum(amount),0) from gym_ledger, d where kind='in' and method='naqd' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date = d.day),
    'expense', (select coalesce(sum(amount),0) from gym_ledger, d where kind='out' and src <> 'ink' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date = d.day),
    'cash_out', (select coalesce(sum(amount),0) from gym_ledger, d where kind='out' and method='naqd' and not is_transfer and (ts at time zone 'Asia/Tashkent')::date = d.day),
    'month_income', (select coalesce(sum(amount),0) from gym_ledger, d where kind='in' and not is_transfer and date_trunc('month', ts at time zone 'Asia/Tashkent') = date_trunc('month', d.day)),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v),
    'debtors', (select count(*) from gym_debts_v),
    'expiring', (select count(*) from gym_members_v where status='faol' and end_date <= gym_today() + 3)
  )
$$;

revoke all on function gym_cash_transfer, gym_cashbox_methods from public, anon;
grant execute on function gym_cash_transfer, gym_cashbox_methods to authenticated;
