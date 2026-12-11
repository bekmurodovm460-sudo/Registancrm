-- Audio qism savol-javoblari: test ma'lum bir qismga bog'lanadi (part_id).
-- Keyingi qism oldingi qism testidan o'tgach ochiladi.
alter table public.ka_tests add column if not exists part_id bigint references public.ka_book_parts(id) on delete cascade;
create index if not exists ka_tests_part_idx on public.ka_tests(part_id) where part_id is not null;
