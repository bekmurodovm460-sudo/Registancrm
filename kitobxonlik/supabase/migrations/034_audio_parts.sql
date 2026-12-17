-- 🎧 Bitta kitob — bir nechta audio qism (boblar alohida fayl bo'lib yuklanganda)
-- ka_books.audio_file_id / audio_path doim 1-qismni ko'rsatadi (eski tekshiruvlar ishlashi uchun)
create table if not exists public.ka_audio_parts (
  id bigint generated always as identity primary key,
  book_id bigint not null references public.ka_books(id) on delete cascade,
  idx int not null,                 -- 1, 2, 3 …
  title text,
  file_id text,                     -- Telegram fayli (botdan)
  path text,                        -- ka-books storage (CRM'dan)
  duration int,                     -- soniya (ma'lum bo'lsa)
  size int,
  created_at timestamptz not null default now(),
  unique (book_id, idx)
);
alter table public.ka_audio_parts enable row level security;
drop policy if exists ka_audio_parts_staff on public.ka_audio_parts;
create policy ka_audio_parts_staff on public.ka_audio_parts for all to authenticated
  using (public.ka_is(array['admin','moderator'])) with check (public.ka_is(array['admin','moderator']));
