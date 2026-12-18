-- 118: 🧮 Buxgalter-auditor (Markaz boti) — 3 filial moliyachilarini tekshirish.
-- Auditor faqat ko'radi va bizning bazada belgi qo'yadi (✅ / ❌ + izoh); Edutizim'ga hech narsa yozilmaydi.

-- Yangi rol
alter table public.crm_edu_bot_users drop constraint if exists crm_edu_bot_users_role_check;
alter table public.crm_edu_bot_users add constraint crm_edu_bot_users_role_check
  check (role = any (array['pending', 'top', 'senior', 'director', 'service', 'teacher', 'media', 'blocked', 'finance', 'call', 'auditor']));

-- Auditor belgilari: kun, inkassa topshirig'i, xarajat (Edutizim tx id), to'lov
create table if not exists public.crm_fin_audit_marks (
  id bigserial primary key,
  kind text not null check (kind in ('day', 'inkassa', 'expense', 'payment')),
  ref text not null,
  branch_id text,
  day date,
  amount numeric,
  title text,
  status text not null check (status in ('ok', 'rejected', 'answered')),
  note text,
  by_tg bigint,
  by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reply text,
  reply_by text,
  reply_at timestamptz
);
create unique index if not exists crm_fin_audit_marks_uniq on public.crm_fin_audit_marks (kind, ref, coalesce(branch_id, ''));
create index if not exists crm_fin_audit_marks_status on public.crm_fin_audit_marks (status, created_at desc);
create index if not exists crm_fin_audit_marks_day on public.crm_fin_audit_marks (day);
alter table public.crm_fin_audit_marks enable row level security;

-- Har kechki solishtirish nusxasi (tarix, Excel)
create table if not exists public.crm_fin_audit_daily (
  day date not null,
  branch_id text not null,
  data jsonb not null default '{}'::jsonb,
  flags int not null default 0,
  created_at timestamptz not null default now(),
  primary key (day, branch_id)
);
alter table public.crm_fin_audit_daily enable row level security;

-- Inkassa topshirig'i qaysi filialniki (hozirgacha faqat Globus)
alter table public.crm_edu_inkassa_deposits add column if not exists branch_id text;
update public.crm_edu_inkassa_deposits set branch_id = '668bda61c41ca0f9aa5e4b72' where branch_id is null;

insert into public.crm_settings (key, value) values ('audCfg', '{"bigOut": 1000000}'::jsonb) on conflict (key) do nothing;
