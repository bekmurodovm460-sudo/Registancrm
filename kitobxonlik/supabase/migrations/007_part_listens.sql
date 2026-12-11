-- Qism eshitilganini yozib borish: savol-javobsiz qismdan keyingisi ochilishi uchun
create table if not exists public.ka_part_listens (
  member_id bigint not null references public.ka_members(id) on delete cascade,
  part_id bigint not null references public.ka_book_parts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, part_id)
);
alter table public.ka_part_listens enable row level security;
