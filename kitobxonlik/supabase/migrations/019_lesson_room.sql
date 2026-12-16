-- =========================================================
-- 🎥 Interaktiv dars xonasi: reja, materiallar, e'lon, taymer,
-- savol-javob, so'rovnoma/viktorina, qo'l ko'tarish navbati, baholash
-- Yozish faqat ka-meet funksiyasi orqali (service role, davomat tokeni tekshiriladi)
-- =========================================================
alter table public.ka_meetings
  add column if not exists agenda jsonb not null default '[]',
  add column if not exists agenda_step int not null default 0,
  add column if not exists materials jsonb not null default '[]',
  add column if not exists book_id bigint references public.ka_books(id) on delete set null,
  add column if not exists announce text,
  add column if not exists timer_end timestamptz,
  add column if not exists timer_label text,
  add column if not exists rev int not null default 0;

create table if not exists public.ka_lesson_qa (
  id bigserial primary key,
  meeting_id bigint not null references public.ka_meetings(id) on delete cascade,
  voter text not null,
  author_name text not null,
  member_id bigint references public.ka_members(id) on delete set null,
  text text not null check (length(text) between 2 and 500),
  voters text[] not null default '{}',
  answered boolean not null default false,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists ka_lesson_qa_m_idx on public.ka_lesson_qa(meeting_id);

create table if not exists public.ka_lesson_polls (
  id bigserial primary key,
  meeting_id bigint not null references public.ka_meetings(id) on delete cascade,
  kind text not null default 'poll' check (kind in ('poll','quiz','pulse')),
  question text not null,
  options text[] not null,
  correct int,
  duration_sec int not null default 30 check (duration_sec between 5 and 600),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ka_lesson_polls_m_idx on public.ka_lesson_polls(meeting_id);

create table if not exists public.ka_lesson_answers (
  poll_id bigint not null references public.ka_lesson_polls(id) on delete cascade,
  voter text not null,
  name text not null,
  member_id bigint references public.ka_members(id) on delete set null,
  option int not null,
  ms int not null default 0,
  points int not null default 0,
  created_at timestamptz not null default now(),
  primary key (poll_id, voter)
);

create table if not exists public.ka_lesson_hands (
  meeting_id bigint not null references public.ka_meetings(id) on delete cascade,
  voter text not null,
  name text not null,
  raised_at timestamptz not null default now(),
  primary key (meeting_id, voter)
);

create table if not exists public.ka_lesson_feedback (
  meeting_id bigint not null references public.ka_meetings(id) on delete cascade,
  voter text not null,
  name text not null,
  member_id bigint references public.ka_members(id) on delete set null,
  stars int not null check (stars between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  primary key (meeting_id, voter)
);

do $$ declare t text; begin
  foreach t in array array['ka_lesson_qa','ka_lesson_polls','ka_lesson_answers','ka_lesson_hands','ka_lesson_feedback'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_sel', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.ka_is(array[''admin'',''moderator'']))', t || '_sel', t);
  end loop;
end $$;
