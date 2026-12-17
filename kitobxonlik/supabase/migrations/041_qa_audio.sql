-- =========================================================
-- 🎙 Audio savol-javob: qo'llanmadagi savol-javoblarni ustoz o'z ovozida yozib yuklaydi,
-- kitobxon ularni audio kitob kabi ketma-ket tinglaydi.
-- =========================================================
create table if not exists public.ka_qa_audio (
  id bigserial primary key,
  book_id bigint not null references public.ka_books(id) on delete cascade,
  idx int not null,
  title text,
  file_id text,
  path text,
  mime text,
  duration int,
  size int,
  created_at timestamptz not null default now(),
  unique (book_id, idx)
);
alter table public.ka_qa_audio enable row level security;
drop policy if exists ka_qa_audio_staff_read on public.ka_qa_audio;
create policy ka_qa_audio_staff_read on public.ka_qa_audio for select to authenticated using (public.ka_is(array['admin', 'moderator']));

-- Kitob ro'yxatida tez ko'rsatish uchun soni
alter table public.ka_books add column if not exists qa_audio int not null default 0;
