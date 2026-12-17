-- 111: ➕ Edutizim'da yo'q guruh (masalan SAT) — ustoz Markaz botida qo'lda qo'shadi, Globus "o'quv jarayoni" PDF'ida chiqadi.
-- Daraja/bosqich/unit/mavzu crm_lesson_progress da group_id = 'm' || id bo'yicha saqlanadi. Edutizim'ga yozilmaydi.
create table if not exists public.crm_manual_groups (
  id bigserial primary key,
  branch_id text not null default '668bda61c41ca0f9aa5e4b72',
  teacher_id text,
  teacher_tg bigint,
  teacher_name text,
  name text not null,
  course text,
  days int[] not null default '{}',
  start_hour text,
  end_hour text,
  room text,
  students int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_manual_groups_branch on public.crm_manual_groups (branch_id) where active;
create index if not exists crm_manual_groups_teacher on public.crm_manual_groups (teacher_id) where active;
alter table public.crm_manual_groups enable row level security;
