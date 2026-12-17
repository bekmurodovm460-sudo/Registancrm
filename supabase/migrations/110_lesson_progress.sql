-- 110: ✍️ Dars jadvalini to'ldirish — ustoz har guruhiga daraja, bosqich (yangi/boshi/o'rtasi/oxiri), unit va mavzu nomini kiritadi.
-- Vaqt, kun, xona va o'quvchi soni Edutizim'dan (crm_edu_groups) olinadi; bu yerda faqat ustoz kiritgani saqlanadi.
-- Menejer filial bo'yicha "ustozlar jadvali" PDF ni yuklab oladi (edu-bot). Faqat edge funksiya (service role) ishlaydi.
create table if not exists public.crm_lesson_progress (
  group_id text primary key,
  branch_id text,
  teacher_id text,
  teacher_tg bigint,
  teacher_name text,
  group_name text,
  level text,
  stage text check (stage in ('new', 'start', 'mid', 'end')),
  unit text,
  topic text,
  note text,
  updated_at timestamptz not null default now()
);
create index if not exists crm_lesson_progress_branch on public.crm_lesson_progress (branch_id);
create index if not exists crm_lesson_progress_teacher on public.crm_lesson_progress (teacher_id);
alter table public.crm_lesson_progress enable row level security;

-- Tarix: har saqlash alohida qator (unit qanchalik tez o'tayotganini ko'rish uchun)
create table if not exists public.crm_lesson_progress_log (
  id bigserial primary key,
  group_id text not null,
  level text,
  stage text,
  unit text,
  topic text,
  note text,
  by_tg bigint,
  by_name text,
  created_at timestamptz not null default now()
);
create index if not exists crm_lesson_progress_log_group on public.crm_lesson_progress_log (group_id, created_at desc);
alter table public.crm_lesson_progress_log enable row level security;
