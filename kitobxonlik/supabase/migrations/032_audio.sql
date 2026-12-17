-- 🎧 Audio kitob: boblar (ustoz belgilaydi) va tinglovchining xatcho'plari
alter table public.ka_books add column if not exists audio_chapters jsonb not null default '[]'::jsonb;  -- [{t: soniya, title}]

create table if not exists public.ka_audio_marks (
  id bigint generated always as identity primary key,
  member_id bigint not null references public.ka_members(id) on delete cascade,
  book_id bigint not null references public.ka_books(id) on delete cascade,
  pos int not null default 0,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists ka_audio_marks_mb_idx on public.ka_audio_marks (member_id, book_id, pos);
alter table public.ka_audio_marks enable row level security;
drop policy if exists ka_audio_marks_staff_read on public.ka_audio_marks;
create policy ka_audio_marks_staff_read on public.ka_audio_marks for select to authenticated using (public.ka_is(array['admin','moderator']));
