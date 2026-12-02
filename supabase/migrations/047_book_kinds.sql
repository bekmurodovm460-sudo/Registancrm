-- Kitob buyurtma turlari: yangi o'quvchi / daraja ko'tarildi (test natijalari) / kitob tugadi
alter table public.crm_edu_book_orders add column if not exists kind text not null default 'new';
alter table public.crm_edu_book_orders add column if not exists level_from text;
alter table public.crm_edu_book_orders add column if not exists level_to text;
alter table public.crm_edu_book_orders add column if not exists test_id bigint;

-- Darajalar jadvali: har bir daraja ko'tarilish testi natijalari
create table if not exists public.crm_edu_level_tests (
  id bigserial primary key,
  group_id text, group_name text, subject text,
  teacher_tg bigint, teacher_name text, employee_id text,
  level_from text, level_to text,
  results jsonb not null default '[]',   -- [{id,name,score,place}] (score null — qatnashmagan)
  participants int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists crm_edu_level_tests_created on public.crm_edu_level_tests (created_at desc);
alter table public.crm_edu_level_tests enable row level security;

-- Botdagi bonus vaucherlar (daraja testida 1-o'rin, guruhda 5 tadan ko'p qatnashgan bo'lsa)
create table if not exists public.crm_edu_bonus_vouchers (
  id bigserial primary key,
  student_id text, student_name text,
  amount numeric not null default 100000,
  reason text, test_id bigint, group_name text, teacher_name text,
  status text not null default 'new',    -- new | used
  used_at timestamptz, used_by text,
  created_at timestamptz not null default now()
);
alter table public.crm_edu_bonus_vouchers enable row level security;
