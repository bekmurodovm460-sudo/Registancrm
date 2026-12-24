-- 👨‍👩‍👧 Ota-ona paneli (REGISTAN LC boti), 📚 uy vazifasi + AI, 🏆 ustoz reytingi — faqat Globus
-- Davomat nusxasi (Edutizim'dan har 10 daqiqada, faqat o'qish)
create table if not exists public.crm_att_log (
  att_id text primary key,
  student_id text not null,
  group_id text,
  group_name text,
  teacher_id text,
  day date not null,
  state text not null,
  reason text,
  pushed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists crm_att_log_student on public.crm_att_log (student_id, day desc);
create index if not exists crm_att_log_day on public.crm_att_log (day);

-- Ota-onadan ustozga savol (raqamlar ko'rsatilmaydi)
create table if not exists public.crm_parent_q (
  id bigserial primary key,
  parent_tg bigint not null,
  parent_chat bigint not null,
  student_id text not null,
  student_name text,
  group_id text,
  group_name text,
  teacher_tg bigint,
  teacher_name text,
  text text not null,
  answer text,
  answered_at timestamptz,
  answered_by text,
  teacher_msg_id bigint,
  escalated_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists crm_parent_q_open on public.crm_parent_q (created_at) where answered_at is null;
create index if not exists crm_parent_q_parent on public.crm_parent_q (parent_tg, created_at desc);

-- Uy vazifasi (ustoz Markaz botida beradi)
create table if not exists public.crm_hw (
  id bigserial primary key,
  group_id text not null,
  group_name text,
  teacher_emp text,
  teacher_tg bigint,
  teacher_name text,
  text text,
  files jsonb not null default '[]'::jsonb,
  pub_files jsonb not null default '[]'::jsonb,
  key_text text,
  key_files jsonb not null default '[]'::jsonb,
  due_at timestamptz not null,
  sent_at timestamptz,
  sent_n int,
  remind_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists crm_hw_group on public.crm_hw (group_id, created_at desc);

-- Topshiriqlar (o'quvchi yoki ota-ona REGISTAN LC botida topshiradi)
create table if not exists public.crm_hw_sub (
  id bigserial primary key,
  hw_id bigint not null references public.crm_hw(id) on delete cascade,
  student_id text not null,
  student_name text,
  by_tg bigint,
  by_chat bigint,
  text text,
  files jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'queue', 'ai', 'noai', 'confirmed', 'err')),
  ai_score numeric,
  ai_note text,
  ai_at timestamptz,
  tries int not null default 0,
  score numeric,
  teacher_note text,
  confirmed_at timestamptz,
  confirmed_by text,
  notified_at timestamptz,
  teacher_msg_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (hw_id, student_id)
);
create index if not exists crm_hw_sub_queue on public.crm_hw_sub (created_at) where status = 'queue';

-- Ustoz reytingi (oy yakuni nusxasi)
create table if not exists public.crm_teacher_kpi (
  month text not null,
  teacher_emp text not null,
  name text,
  metrics jsonb not null default '{}'::jsonb,
  score numeric,
  rank int,
  updated_at timestamptz not null default now(),
  primary key (month, teacher_emp)
);

create index if not exists crm_bot_parents_students on public.crm_bot_parents using gin (student_ids);

alter table public.crm_att_log enable row level security;
alter table public.crm_parent_q enable row level security;
alter table public.crm_hw enable row level security;
alter table public.crm_hw_sub enable row level security;
alter table public.crm_teacher_kpi enable row level security;
