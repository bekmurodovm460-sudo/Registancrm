-- 114: 👤 Individual o'quvchilar — to'lovi Edutizim'ga kiritilmaydi (faqat naqd).
-- Hisob Edutizim'dagidek: o'quvchida oylik narx va dars kunlari (toq Du·Ch·Ju / juft Se·Pa·Sh / har kuni).
-- 1 dars narxi = oylik narx ÷ shu oydagi dars kunlari soni (13–14). Ustoz davomat qiladi — har belgida hisobdan yechiladi.
-- Ustoz ulushi (teacher_pct, 50%) har yechilgan dars uchun hisoblanadi. Ketma-ket 3-qoldirishdan boshlab yechilmaydi, hisob muzlaydi.
-- Balans = to'lovlar − yechilgan darslar (bekor qilinganlar hisobga olinmaydi).
create table if not exists public.crm_ind_students (
  id bigserial primary key,
  full_name text not null,
  phone text,
  subject text,
  group_name text,
  teacher_tg bigint,
  teacher_id text,
  teacher_name text,
  monthly_price numeric not null default 0,
  days text not null default 'odd' check (days in ('odd', 'even', 'daily')),
  teacher_pct numeric not null default 50,
  branch_id text,
  branch_name text,
  status text not null default 'active' check (status in ('active', 'frozen', 'left')),
  frozen_at timestamptz,
  frozen_reason text,
  frozen_lesson bigint,
  left_at timestamptz,
  note text,
  created_by text,
  created_by_tg bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_ind_students_teacher on public.crm_ind_students (teacher_tg) where status <> 'left';
create index if not exists crm_ind_students_status on public.crm_ind_students (status);
alter table public.crm_ind_students enable row level security;

-- Naqd to'lovlar (o'quvchi hisobiga)
create table if not exists public.crm_ind_payments (
  id bigserial primary key,
  student_id bigint not null references public.crm_ind_students (id) on delete cascade,
  amount numeric not null check (amount > 0),
  branch_id text,
  by_name text,
  by_tg bigint,
  paid_at timestamptz not null default now(),
  note text,
  cancelled_at timestamptz,
  cancelled_by text,
  cancel_reason text
);
create index if not exists crm_ind_payments_student on public.crm_ind_payments (student_id);
create index if not exists crm_ind_payments_paid on public.crm_ind_payments (paid_at) where cancelled_at is null;
alter table public.crm_ind_payments enable row level security;

-- Davomat: came (keldi) / excused (sababli) / unexcused (sababsiz). charge — hisobdan yechilgan summa (muzlaganda 0)
create table if not exists public.crm_ind_lessons (
  id bigserial primary key,
  student_id bigint not null references public.crm_ind_students (id) on delete cascade,
  lesson_date date not null,
  state text not null check (state in ('came', 'excused', 'unexcused')),
  reason text,
  charge numeric not null default 0,
  teacher_share numeric not null default 0,
  center_share numeric not null default 0,
  teacher_tg bigint,
  teacher_name text,
  branch_id text,
  by_name text,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz
);
create unique index if not exists crm_ind_lessons_one on public.crm_ind_lessons (student_id, lesson_date) where cancelled_at is null;
create index if not exists crm_ind_lessons_teacher on public.crm_ind_lessons (teacher_tg, lesson_date) where cancelled_at is null;
create index if not exists crm_ind_lessons_date on public.crm_ind_lessons (lesson_date) where cancelled_at is null;
alter table public.crm_ind_lessons enable row level security;

-- Menejer vazifalari: sababsiz (qo'ng'iroq), ketma-ket 2 qoldirish (aniqlashtirish), muzlatildi
create table if not exists public.crm_ind_calls (
  id bigserial primary key,
  student_id bigint not null references public.crm_ind_students (id) on delete cascade,
  lesson_id bigint,
  kind text not null check (kind in ('unexcused', 'streak2', 'frozen')),
  status text not null default 'open' check (status in ('open', 'done')),
  outcome text,
  note text,
  branch_id text,
  done_by text,
  done_by_tg bigint,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists crm_ind_calls_open on public.crm_ind_calls (status, created_at);
alter table public.crm_ind_calls enable row level security;

-- Har o'quvchi bo'yicha balans (security_invoker — RLS'ni chetlab o'tmaydi, faqat service role o'qiydi)
create or replace view public.crm_ind_balance with (security_invoker = true) as
select s.id as student_id,
  coalesce((select sum(p.amount) from public.crm_ind_payments p where p.student_id = s.id and p.cancelled_at is null), 0) as paid,
  coalesce((select sum(l.charge) from public.crm_ind_lessons l where l.student_id = s.id and l.cancelled_at is null), 0) as charged,
  coalesce((select count(*) from public.crm_ind_lessons l where l.student_id = s.id and l.cancelled_at is null), 0)::int as lessons,
  (select max(l.lesson_date) from public.crm_ind_lessons l where l.student_id = s.id and l.cancelled_at is null) as last_lesson,
  (select max(p.paid_at) from public.crm_ind_payments p where p.student_id = s.id and p.cancelled_at is null) as last_paid
from public.crm_ind_students s;
revoke all on public.crm_ind_balance from anon, authenticated;
