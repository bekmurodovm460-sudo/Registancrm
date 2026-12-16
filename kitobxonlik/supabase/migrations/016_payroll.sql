-- 016: Buxgalteriya — xodimlar, tabel, oylik hisoblash (JShDS, INPS, ijtimoiy soliq), qaydnomalar
-- Maosh ma'lumotlari maxfiy: faqat admin va kassir (hisobchi) ko'radi.

create table if not exists public.ka_employees (
  id bigserial primary key,
  tabel_no text unique,
  full_name text not null,
  position text,
  department text,
  pinfl text,
  inn text,
  phone text,
  card_number text,
  hired_at date,
  fired_at date,
  salary numeric(14, 2) not null default 0 check (salary >= 0),       -- lavozim maoshi (oklad)
  rate numeric(4, 2) not null default 1 check (rate > 0 and rate <= 2), -- shtat birligi (stavka)
  allowance_pct numeric(6, 2) not null default 0 check (allowance_pct >= 0), -- doimiy ustama % (staj, toifa)
  bonus_pct numeric(6, 2) not null default 0 check (bonus_pct >= 0),         -- doimiy mukofot %
  sick_pct numeric(5, 2) not null default 80 check (sick_pct between 0 and 100), -- kasallik varaqasi to'lovi % (staj bo'yicha)
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.ka_timesheets (
  employee_id bigint not null references public.ka_employees(id) on delete cascade,
  month date not null,
  norm_days int not null default 22 check (norm_days between 1 and 31),
  worked_days numeric(5, 2) not null default 0 check (worked_days >= 0),
  sick_days int not null default 0 check (sick_days >= 0),
  vacation_days int not null default 0 check (vacation_days >= 0),
  absent_days int not null default 0 check (absent_days >= 0),
  overtime_hours numeric(6, 2) not null default 0 check (overtime_hours >= 0),
  note text,
  primary key (employee_id, month)
);

create table if not exists public.ka_payroll (
  id bigserial primary key,
  month date not null,
  employee_id bigint not null references public.ka_employees(id) on delete cascade,
  base numeric(14, 2) not null default 0,
  allowance numeric(14, 2) not null default 0,
  bonus numeric(14, 2) not null default 0,
  overtime_pay numeric(14, 2) not null default 0,
  sick_pay numeric(14, 2) not null default 0,
  vacation_pay numeric(14, 2) not null default 0,
  other_accrual numeric(14, 2) not null default 0,
  gross numeric(14, 2) not null default 0,
  jshds numeric(14, 2) not null default 0,
  inps numeric(14, 2) not null default 0,
  advance numeric(14, 2) not null default 0,
  alimony numeric(14, 2) not null default 0,
  other_deduction numeric(14, 2) not null default 0,
  net numeric(14, 2) not null default 0,
  social_tax numeric(14, 2) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'approved', 'paid')),
  paid_at timestamptz,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (month, employee_id)
);
create index if not exists ka_payroll_month_idx on public.ka_payroll (month);

do $$
declare t text;
begin
  foreach t in array array['ka_employees', 'ka_timesheets', 'ka_payroll'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_acc on public.%I', t, t);
    execute format($p$create policy %I_acc on public.%I for all to authenticated
      using ((select public.ka_role()) in ('admin','kassir')) with check ((select public.ka_role()) in ('admin','kassir'))$p$, t, t);
  end loop;
end $$;

-- Tasdiqlangan/to'langan oylikni o'zgartirib bo'lmaydi (faqat holatini) — hisob izchilligi uchun
create or replace function public.ka_payroll_lock() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'Tasdiqlangan oylikni o‘chirib bo‘lmaydi — avval qoralamaga qaytaring'; end if;
    return old;
  end if;
  if old.status <> 'draft' and new.status = old.status and (new.gross, new.net, new.jshds) is distinct from (old.gross, old.net, old.jshds) then
    raise exception 'Tasdiqlangan oylikni o‘zgartirib bo‘lmaydi — avval qoralamaga qaytaring';
  end if;
  return new;
end $$;
drop trigger if exists ka_payroll_lock on public.ka_payroll;
create trigger ka_payroll_lock before update or delete on public.ka_payroll for each row execute function public.ka_payroll_lock();
