-- 017: Ilova ichida o'qish/tinglash — javon, progress, kunlik maqsad va seriya (streak), to'plamlar
create table if not exists public.ka_reading (
  member_id bigint not null references public.ka_members(id) on delete cascade,
  book_id bigint not null references public.ka_books(id) on delete cascade,
  status text not null default 'reading' check (status in ('want', 'reading', 'finished')),
  pdf_page int not null default 0,
  pdf_pages int not null default 0,
  audio_pos int not null default 0,        -- soniya
  audio_len int not null default 0,
  seconds int not null default 0,          -- jami o'qish/tinglash vaqti
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (member_id, book_id)
);
create index if not exists ka_reading_member_idx on public.ka_reading (member_id, updated_at desc);

create table if not exists public.ka_reading_days (
  member_id bigint not null references public.ka_members(id) on delete cascade,
  day date not null,
  seconds int not null default 0,
  primary key (member_id, day)
);

alter table public.ka_members add column if not exists daily_goal_min int not null default 15 check (daily_goal_min between 5 and 240);
alter table public.ka_members add column if not exists streak_reminded date;

create table if not exists public.ka_collections (
  id bigserial primary key,
  title text not null,
  emoji text default '📚',
  color text default '#7c3aed',
  description text,
  book_ids bigint[] not null default '{}',
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- O'qish vaqtini qo'shish (Mini App backend chaqiradi — service role)
create or replace function public.ka_add_reading(p_member bigint, p_book bigint, p_sec int, p_day date)
returns void language sql security definer set search_path = public as $$
  insert into ka_reading_days (member_id, day, seconds) values (p_member, p_day, least(p_sec, 120))
    on conflict (member_id, day) do update set seconds = ka_reading_days.seconds + least(excluded.seconds, 120);
  update ka_reading set seconds = seconds + least(p_sec, 120), updated_at = now() where member_id = p_member and book_id = p_book;
$$;
revoke all on function public.ka_add_reading(bigint, bigint, int, date) from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['ka_reading', 'ka_reading_days', 'ka_collections'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format($p$create policy %I_select on public.%I for select to authenticated
      using ((select public.ka_role()) in ('admin','moderator','kassir'))$p$, t, t);
  end loop;
  drop policy if exists ka_collections_write on public.ka_collections;
  create policy ka_collections_write on public.ka_collections for all to authenticated
    using ((select public.ka_role()) in ('admin','moderator')) with check ((select public.ka_role()) in ('admin','moderator'));
end $$;
