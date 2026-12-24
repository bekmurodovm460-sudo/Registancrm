-- 👩‍🏫 Ustoz davomati botdan (TATT): bitta dars uchun ustozning belgilash qoralamasi
-- Faqat service role (edu-bot) yozadi/o'qiydi — RLS yoqilgan, siyosat yo'q.
create table if not exists public.crm_tatt_draft (
  id bigserial primary key,
  tg_id bigint not null,
  group_id text not null,
  lesson_id text,
  day date not null,
  lesson jsonb not null default '{}'::jsonb,   -- guruh nomi, vaqt, filial, ustoz
  students jsonb not null default '[]'::jsonb, -- [{id, name, kind, n, cur, orig, reason, trial}]
  msg_id bigint,
  pushed_at timestamptz,
  saved_at timestamptz,
  saved_by text,
  v int not null default 0,                  -- bir vaqtda bosishlar uchun versiya
  created_at timestamptz not null default now()
);
create index if not exists crm_tatt_draft_grp on public.crm_tatt_draft (group_id, day);
create index if not exists crm_tatt_draft_tg on public.crm_tatt_draft (tg_id, created_at desc);
alter table public.crm_tatt_draft enable row level security;

-- 📝 Oylik ustoz hisoboti → oy oxirida ota-onaga SMS (TOY)
create table if not exists public.crm_month_report (
  month text not null,               -- 'YYYY-MM'
  student_id text not null,
  group_id text not null,
  branch_id text,
  student_name text,
  group_name text,
  teacher_emp text,
  teacher_tg bigint,
  teacher_name text,
  grade text,                        -- alo / yaxshi / orta / past
  hw text,                           -- full / part / none
  note text,
  att_in int,
  att_all int,
  sms_at timestamptz,
  sms_ok boolean,
  sms_err text,
  updated_at timestamptz not null default now(),
  primary key (month, student_id, group_id)
);
create index if not exists crm_month_report_t on public.crm_month_report (month, teacher_emp);
alter table public.crm_month_report enable row level security;
