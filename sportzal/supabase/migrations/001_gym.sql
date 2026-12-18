-- Sport zal CRM: jadvallar (gym_*), RLS va biznes funksiyalar.
-- Registan CRM bilan bitta Supabase loyihada ishlaydi, shuning uchun hamma narsa gym_ prefiksi bilan.

create table if not exists gym_staff (
  id uuid primary key references auth.users on delete cascade,
  email text, full_name text,
  role text not null default 'pending' check (role in ('pending','admin','operator','kassir','trainer')),
  trainer_id bigint, tg_user_id bigint,
  created_at timestamptz default now()
);
create table if not exists gym_secrets (key text primary key, value text not null);   -- faqat service role
create table if not exists gym_settings (key text primary key, value jsonb not null);
create table if not exists gym_trainers (
  id bigint generated always as identity primary key,
  name text not null, phone text, tg_id bigint unique,
  pt_price int not null default 0, active boolean default true
);
create table if not exists gym_plans (
  id bigint generated always as identity primary key,
  name text not null, days int not null check (days > 0), visits int check (visits > 0),
  price int not null check (price >= 0), active boolean default true
);
create table if not exists gym_members (
  id bigint generated always as identity primary key,
  name text not null, phone text unique, tg_id bigint unique, birth date, note text,
  qr_code text unique not null default encode(extensions.gen_random_bytes(9), 'hex'),
  trainer_id bigint references gym_trainers on delete set null,
  created_at timestamptz default now()
);
create table if not exists gym_subs (
  id bigint generated always as identity primary key,
  member_id bigint not null references gym_members on delete cascade,
  plan_id bigint references gym_plans on delete set null, plan_name text,
  start_date date not null, end_date date not null, visits_left int,
  price int not null default 0, notified int not null default 0, created_at timestamptz default now()
);
create table if not exists gym_payments (
  id bigint generated always as identity primary key,
  member_id bigint not null references gym_members on delete cascade,
  sub_id bigint references gym_subs on delete set null,
  plan_id bigint references gym_plans on delete set null,
  amount int not null check (amount > 0), method text not null default 'naqd',
  status text not null default 'paid' check (status in ('paid','pending','cancelled')),
  provider text, provider_tx text, provider_time bigint, p_state int, p_perform_time bigint, p_cancel_time bigint, p_reason int, note text,
  created_at timestamptz default now(), paid_at timestamptz
);
create table if not exists gym_expenses (
  id bigint generated always as identity primary key,
  amount int not null check (amount > 0), category text not null default 'boshqa', method text not null default 'naqd',
  note text, created_by uuid default auth.uid(), created_at timestamptz default now()
);
create table if not exists gym_visits (
  id bigint generated always as identity primary key,
  member_id bigint not null references gym_members on delete cascade,
  at timestamptz default now(), day date not null default ((now() at time zone 'Asia/Tashkent')::date), src text,
  unique (member_id, day)
);
create table if not exists gym_classes (
  id bigint generated always as identity primary key,
  title text not null, trainer_id bigint references gym_trainers on delete set null,
  weekday int not null check (weekday between 0 and 6), time text not null, capacity int
);
create table if not exists gym_pt (
  id bigint generated always as identity primary key,
  member_id bigint not null references gym_members on delete cascade,
  trainer_id bigint not null references gym_trainers on delete cascade,
  starts_at timestamptz not null, status text not null default 'booked' check (status in ('booked','done','cancelled')),
  reminded boolean default false, created_at timestamptz default now(),
  unique (trainer_id, starts_at)
);
create index if not exists gym_subs_member on gym_subs(member_id, end_date desc);
create index if not exists gym_pay_member on gym_payments(member_id);
create index if not exists gym_pay_tx on gym_payments(provider, provider_tx);
create index if not exists gym_pt_member on gym_pt(member_id);
create index if not exists gym_visits_member on gym_visits(member_id);

-- ---------- RLS ----------
create or replace function gym_role() returns text language sql stable security definer set search_path = public as
$$ select role from gym_staff where id = auth.uid() $$;
create or replace function gym_my_trainer() returns bigint language sql stable security definer set search_path = public as
$$ select trainer_id from gym_staff where id = auth.uid() $$;

alter table gym_secrets enable row level security;  -- siyosatsiz: brauzerga yopiq
alter table gym_staff enable row level security;
create policy staff_self on gym_staff for select using (id = auth.uid() or gym_role() = 'admin');
create policy staff_admin_upd on gym_staff for update using (gym_role() = 'admin') with check (gym_role() = 'admin');
create policy staff_admin_del on gym_staff for delete using (gym_role() = 'admin' and id <> auth.uid());

do $$ declare t text; begin
  foreach t in array array['gym_settings','gym_trainers','gym_plans','gym_members','gym_subs','gym_payments','gym_visits','gym_classes','gym_pt','gym_expenses'] loop
    execute format('alter table %I enable row level security', t);
    -- admin va operator: o'qish/yozish; murabbiy: faqat o'qish
    execute format($f$create policy %1$s_read on %1$I for select using (gym_role() in ('admin','operator','kassir','trainer'))$f$, t);
    execute format($f$create policy %1$s_ins on %1$I for insert with check (gym_role() in ('admin','operator','kassir'))$f$, t);
    execute format($f$create policy %1$s_upd on %1$I for update using (gym_role() in ('admin','operator','kassir')) with check (gym_role() in ('admin','operator','kassir'))$f$, t);
    execute format($f$create policy %1$s_del on %1$I for delete using (gym_role() = 'admin')$f$, t);
  end loop;
end $$;
-- murabbiy PT'ni faqat o'zining mashg'ulotini yangilay oladi
create policy gym_pt_trainer_upd on gym_pt for update using (gym_role() = 'trainer' and trainer_id = gym_my_trainer());

-- ---------- Xodim: birinchi kirgan admin bo'ladi ----------
create or replace function gym_claim_staff() returns gym_staff language plpgsql security definer set search_path = public as $$
declare r gym_staff; u auth.users;
begin
  if auth.uid() is null then raise exception 'Kirish talab qilinadi'; end if;
  select * into r from gym_staff where id = auth.uid();
  if found then return r; end if;
  select * into u from auth.users where id = auth.uid();
  lock table gym_staff in share row exclusive mode;
  insert into gym_staff(id, email, role)
    values (auth.uid(), u.email, case when exists (select 1 from gym_staff) then 'pending' else 'admin' end)
    returning * into r;
  return r;
end $$;

-- ---------- Biznes funksiyalar (xodim yoki service role) ----------
create or replace function gym_today() returns date language sql stable as $$ select (now() at time zone 'Asia/Tashkent')::date $$;

create or replace function gym_guard() returns void language plpgsql as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and coalesce(gym_role(), '') not in ('admin','operator','kassir') then
    raise exception 'Ruxsat yo''q';
  end if;
end $$;

-- Abonement sotish. p_amount = hozir to'langan summa (bo'sh = to'liq), qolgani qarz bo'ladi.
-- p_price = kelishilgan narx (chegirma uchun). Faol abonement bo'lsa, uning tugashidan keyin boshlanadi.
create or replace function gym_sell(p_member bigint, p_plan bigint, p_method text default 'naqd', p_amount int default null, p_payment bigint default null, p_price int default null)
returns json language plpgsql security definer set search_path = public as $$
declare pl gym_plans; pay gym_payments; cur date; s date; e date; price_ int; paid int; sid bigint;
begin
  perform gym_guard();
  select * into pl from gym_plans where id = p_plan;
  if not found then raise exception 'Tarif topilmadi'; end if;
  price_ := coalesce(p_price, pl.price);
  if p_payment is not null then
    select * into pay from gym_payments where id = p_payment and status = 'pending' for update;
    if not found then raise exception 'To''lov topilmadi'; end if;
    paid := pay.amount;
  else paid := coalesce(p_amount, price_); end if;
  if paid < 0 or paid > price_ then raise exception 'To''lov summasi narxdan oshmasligi kerak'; end if;
  select max(end_date) into cur from gym_subs where member_id = p_member and end_date >= gym_today();
  s := coalesce(cur + 1, gym_today()); e := s + pl.days - 1;
  insert into gym_subs(member_id, plan_id, plan_name, start_date, end_date, visits_left, price)
    values (p_member, pl.id, pl.name, s, e, pl.visits, price_) returning id into sid;
  if p_payment is not null then
    update gym_payments set status = 'paid', paid_at = now(), sub_id = sid where id = p_payment;
  elsif paid > 0 then
    insert into gym_payments(member_id, sub_id, plan_id, amount, method, note, paid_at) values (p_member, sid, pl.id, paid, p_method, pl.name, now());
  end if;
  return json_build_object('start', s, 'end', e, 'price', price_, 'paid', paid, 'debt', price_ - paid);
end $$;

-- Qarzni to'lash: eng eski abonementdan boshlab taqsimlanadi
create or replace function gym_pay_debt(p_member bigint, p_amount int, p_method text default 'naqd')
returns json language plpgsql security definer set search_path = public as $$
declare r record; left_ int := p_amount; take int; total int;
begin
  perform gym_guard();
  if p_amount is null or p_amount <= 0 then raise exception 'Summa noto''g''ri'; end if;
  select coalesce(sum(debt),0) into total from gym_subs_v where member_id = p_member and debt > 0;
  if p_amount > total then raise exception 'Summa qarzdan katta (qarz: %)', total; end if;
  for r in select id, plan_name, debt from gym_subs_v where member_id = p_member and debt > 0 order by id loop
    exit when left_ = 0;
    take := least(left_, r.debt);
    insert into gym_payments(member_id, sub_id, amount, method, note, paid_at) values (p_member, r.id, take, p_method, 'Qarz: ' || coalesce(r.plan_name,''), now());
    left_ := left_ - take;
  end loop;
  return json_build_object('paid', p_amount, 'debt_left', total - p_amount);
end $$;

-- Davomat (member id yoki QR kod bo'yicha). Kuniga bir marta.
create or replace function gym_checkin(p_member bigint default null, p_qr text default null, p_src text default 'crm')
returns json language plpgsql security definer set search_path = public as $$
declare m gym_members; sub gym_subs; left_ int;
begin
  perform gym_guard();
  select * into m from gym_members where (p_member is not null and id = p_member) or (p_qr is not null and qr_code = p_qr);
  if not found then return json_build_object('ok', false, 'error', 'A''zo topilmadi'); end if;
  select * into sub from gym_subs where member_id = m.id and end_date >= gym_today() and (visits_left is null or visits_left > 0)
    order by end_date desc limit 1;
  if not found then return json_build_object('ok', false, 'name', m.name, 'error', 'Faol abonement yo''q yoki muddati tugagan'); end if;
  begin
    insert into gym_visits(member_id, src) values (m.id, p_src);
  exception when unique_violation then
    return json_build_object('ok', false, 'name', m.name, 'error', 'Bugun allaqachon qayd etilgan');
  end;
  if sub.visits_left is not null then
    update gym_subs set visits_left = visits_left - 1 where id = sub.id returning visits_left into left_;
  end if;
  return json_build_object('ok', true, 'name', m.name, 'end', sub.end_date, 'visits_left', left_);
end $$;

-- Holat bilan a'zolar ro'yxati
create or replace view gym_members_v with (security_invoker = true) as
select m.*,
  s.plan_name, s.start_date, s.end_date, s.visits_left,
  case when s.id is null then 'yangi'
       when s.end_date >= gym_today() and (s.visits_left is null or s.visits_left > 0) then 'faol' else 'tugagan' end as status,
  (select max(at) from gym_visits v where v.member_id = m.id) as last_visit
from gym_members m
left join lateral (select * from gym_subs x where x.member_id = m.id order by (x.end_date >= gym_today()) desc, x.end_date desc limit 1) s on true;

create or replace view gym_subs_v with (security_invoker = true) as
select s.*, s.price - coalesce((select sum(p.amount) from gym_payments p where p.sub_id = s.id and p.status = 'paid'), 0) as debt
from gym_subs s;
create or replace view gym_debts_v with (security_invoker = true) as
select m.id as member_id, m.name, m.phone, m.tg_id, sum(s.debt)::int as debt, min(s.created_at) as since
from gym_subs_v s join gym_members m on m.id = s.member_id where s.debt > 0 group by m.id;

-- Kassa hisoboti (Toshkent kuni bo'yicha)
create or replace function gym_kassa(p_from date, p_to date default null) returns json language plpgsql stable security definer set search_path = public as $$
declare t date := coalesce(p_to, p_from);
begin
  if coalesce(gym_role(),'') not in ('admin','operator','kassir') then raise exception 'Ruxsat yo''q'; end if;
  return json_build_object(
    'by_method', (select coalesce(json_object_agg(method, s), '{}') from (select method, sum(amount) s from gym_payments where status='paid' and (paid_at at time zone 'Asia/Tashkent')::date between p_from and t group by method) x),
    'income', (select coalesce(sum(amount),0) from gym_payments where status='paid' and (paid_at at time zone 'Asia/Tashkent')::date between p_from and t),
    'expense', (select coalesce(sum(amount),0) from gym_expenses where (created_at at time zone 'Asia/Tashkent')::date between p_from and t),
    'cash_in', (select coalesce(sum(amount),0) from gym_payments where status='paid' and method='naqd' and (paid_at at time zone 'Asia/Tashkent')::date between p_from and t),
    'cash_out', (select coalesce(sum(amount),0) from gym_expenses where method='naqd' and (created_at at time zone 'Asia/Tashkent')::date between p_from and t),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v));
end $$;

create or replace function gym_dashboard() returns json language sql stable security definer set search_path = public as $$
  select case when gym_role() is null or gym_role() = 'pending' then null else json_build_object(
    'members', (select count(*) from gym_members),
    'active', (select count(*) from gym_members_v where status = 'faol'),
    'expired', (select count(*) from gym_members_v where status = 'tugagan'),
    'visits_today', (select count(*) from gym_visits where day = gym_today()),
    'new_month', (select count(*) from gym_members where date_trunc('month', created_at at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent')),
    'debt_total', (select coalesce(sum(debt),0) from gym_debts_v), 'debtors', (select count(*) from gym_debts_v),
    'revenue_month', (select coalesce(sum(amount),0) from gym_payments where status = 'paid' and date_trunc('month', paid_at at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent')),
    'expiring', (select coalesce(json_agg(json_build_object('id', id, 'name', name, 'phone', phone, 'end_date', end_date) order by end_date), '[]') from gym_members_v where status = 'faol' and end_date <= gym_today() + 7),
    'week', (select coalesce(json_agg(json_build_object('day', d, 'c', c) order by d), '[]') from (select day d, count(*) c from gym_visits where day >= gym_today() - 6 group by day) w)
  ) end $$;

revoke all on function gym_sell, gym_pay_debt, gym_checkin, gym_claim_staff, gym_dashboard, gym_kassa, gym_role, gym_my_trainer, gym_guard from public, anon;
grant execute on function gym_sell, gym_pay_debt, gym_checkin, gym_claim_staff, gym_dashboard, gym_kassa, gym_role, gym_my_trainer, gym_guard to authenticated;

insert into gym_plans(name, days, visits, price)
select * from (values ('Bir martalik',1,1,30000),('Oylik (12 mashg''ulot)',30,12,300000),('Oylik cheksiz',30,null,400000),('3 oylik',90,null,1000000)) v
where not exists (select 1 from gym_plans);
