-- 🤖 Super agent: anomaliya qo'riqchisi, menejer KPI, qarz avtopiloti, ketganlarni qaytarish, sinov→to'lov
-- Faqat service role (edge funksiyalar) yozadi/o'qiydi — RLS yoqilgan, siyosat yo'q.

-- 🚨 Egaga yuborilgan anomaliyalar (takrorlanmasligi uchun)
create table if not exists public.crm_anom_seen (
  key text primary key,
  kind text not null,
  branch_id text,
  lvl int,
  amount bigint,
  line text,
  tx_at timestamptz,
  at timestamptz not null default now()
);
create index if not exists crm_anom_seen_at on public.crm_anom_seen (at);
alter table public.crm_anom_seen enable row level security;

-- 🎯 Menejer KPI — kunlik ball (19:30 da saqlanadi)
create table if not exists public.crm_mgr_kpi (
  day date not null,
  manager_key text not null,
  name text,
  tg bigint,
  metrics jsonb not null default '{}'::jsonb,
  score int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, manager_key)
);
alter table public.crm_mgr_kpi enable row level security;

-- 💸 Qarz undirish avtopiloti (Globus): bitta o'quvchiga bitta ochiq sikl
create table if not exists public.crm_debt_pilot (
  id bigserial primary key,
  student_id text not null,
  branch_id text,
  name text,
  manager text,
  group_name text,
  cycle_at timestamptz not null,
  debt_start bigint,
  balance bigint,
  sms1_at timestamptz,
  sms3_at timestamptz,
  sms7_at timestamptz,
  task_at timestamptz,
  broken_at timestamptz,
  promise_id bigint,
  outcome text check (outcome in ('paid', 'left')),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists crm_debt_pilot_open on public.crm_debt_pilot (student_id) where outcome is null;
create index if not exists crm_debt_pilot_closed on public.crm_debt_pilot (closed_at);
alter table public.crm_debt_pilot enable row level security;

-- 🔄 Ketganlarni qaytarish (Globus, oxirgi 30 kun)
create table if not exists public.crm_winback (
  student_id text not null,
  left_at timestamptz not null,
  branch_id text,
  name text,
  group_name text,
  reason text,
  manager text,
  status text not null default 'new' check (status in ('new', 'listed', 'returned', 'lost')),
  listed_at timestamptz,
  returned_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (student_id, left_at)
);
create index if not exists crm_winback_status on public.crm_winback (status);
alter table public.crm_winback enable row level security;

-- 🆕 Sinov darsi → to'lov (Globus)
create table if not exists public.crm_trial_watch (
  student_id text not null,
  trial_date date not null,
  trial_at timestamptz,
  branch_id text,
  name text,
  group_id text,
  group_name text,
  teacher text,
  manager text,
  manager_id text,
  stage int not null default 0,
  outcome text check (outcome in ('converted', 'lost')),
  task_at timestamptz,
  owner_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (student_id, trial_date)
);
create index if not exists crm_trial_watch_open on public.crm_trial_watch (outcome, trial_date);
alter table public.crm_trial_watch enable row level security;
