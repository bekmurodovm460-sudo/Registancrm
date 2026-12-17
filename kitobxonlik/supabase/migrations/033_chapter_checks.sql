-- 🎧📝 Har bob oxirida chuqur tekshiruv: test + yozma javob + ovozli tushuntirish
-- audio_chapters elementi: {t, title, q:[{q,o:[..],a}], w: "yozma savol", v: "ovozli topshiriq"}
create table if not exists public.ka_chapter_checks (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.ka_members(id) on delete cascade,
  book_id bigint not null references public.ka_books(id) on delete cascade,
  ch int not null,                         -- bob tartib raqami (0 dan)
  ch_title text,
  test_correct int not null default 0,
  test_total int not null default 0,
  test_tries int not null default 0,
  test_passed boolean not null default false,
  written text,
  voice_path text,                         -- ka-books/chk/...
  voice_file_id text,                      -- botdan yuborilgan bo'lsa
  voice_sec int,
  status text not null default 'draft',    -- draft | pending | approved | redo | auto
  score int,                               -- ustoz bahosi 0–10
  teacher_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id, book_id, ch)
);
create index if not exists ka_chapter_checks_status_idx on public.ka_chapter_checks (status, submitted_at);
alter table public.ka_chapter_checks enable row level security;
drop policy if exists ka_chapter_checks_staff_read on public.ka_chapter_checks;
create policy ka_chapter_checks_staff_read on public.ka_chapter_checks for select to authenticated using (public.ka_is(array['admin','moderator']));

-- Ustoz tasdiqlagan bob tekshiruvi uchun ball
alter table public.ka_completions drop constraint if exists ka_completions_kind_check;
alter table public.ka_completions add constraint ka_completions_kind_check check (kind = any (array['book','contest','course','mix','hw','chapter']));
