-- 117: 🇬🇧 English Department (Markaz boti) — ingliz tili kitoblari bazasi va ustozlar nazorati (faqat Globus).
-- Fayllar (test PDF, audio, video, worksheet) Telegram'da saqlanadi — bazada faqat file_id. Repoga material yozilmaydi.
-- Ustoz testni guruh uchun olganda crm_lesson_progress ga avtomatik yoziladi (edu-bot), tarix — crm_eng_usage.
create table if not exists public.crm_eng_books (
  code text primary key,
  title text not null,
  units int not null check (units between 1 and 60),
  sort int not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.crm_eng_books (code, title, units, sort) values
  ('beginner', 'Beginner', 14, 1),
  ('elementary', 'Elementary', 10, 2),
  ('preint', 'Pre-Intermediate', 10, 3),
  ('inter', 'Intermediate', 10, 4),
  ('level1', 'Level 1 kids', 8, 5),
  ('level2', 'Level 2 kids', 8, 6),
  ('level3', 'Level 3 kids', 8, 7)
on conflict (code) do nothing;
alter table public.crm_eng_books enable row level security;

create table if not exists public.crm_eng_materials (
  id bigserial primary key,
  book text not null references public.crm_eng_books (code) on delete cascade,
  unit int not null check (unit between 1 and 60),
  kind text not null check (kind in ('unit_test', 'achievement', 'midterm', 'interim', 'video', 'worksheet', 'other')),
  part text not null check (part in ('pdf', 'audio', 'video', 'file', 'link')),
  tg_type text check (tg_type in ('document', 'audio', 'video', 'voice', 'link')),
  file_id text,
  file_unique_id text,
  file_name text,
  mime text,
  file_size bigint,
  url text,
  title text,
  sort int not null default 0,
  uploaded_by bigint,
  uploaded_name text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists crm_eng_materials_slot on public.crm_eng_materials (book, unit, kind) where deleted_at is null;
create unique index if not exists crm_eng_materials_uniq on public.crm_eng_materials (book, unit, kind, coalesce(file_unique_id, url)) where deleted_at is null;
alter table public.crm_eng_materials enable row level security;

create table if not exists public.crm_eng_usage (
  id bigserial primary key,
  book text not null,
  unit int not null,
  kind text not null,
  group_id text,
  group_name text,
  teacher_tg bigint,
  teacher_id text,
  teacher_name text,
  branch_id text,
  wrote boolean not null default false,
  prev jsonb,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
create index if not exists crm_eng_usage_created on public.crm_eng_usage (created_at desc);
create index if not exists crm_eng_usage_group on public.crm_eng_usage (group_id, created_at desc);
alter table public.crm_eng_usage enable row level security;

insert into public.crm_settings (key, value) values ('engHeads', '[]'::jsonb) on conflict (key) do nothing;
