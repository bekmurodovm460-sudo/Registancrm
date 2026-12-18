-- =========================================================
-- 🎮 O'yinlar: ♟ Shahmat · 🕵️ Mafiya · 🧠 Zakovat (jamoaviy savol-javob)
-- Mini App'da va jonli darsda (ustoz boshlaydi). Hamma yozuv faqat server (ka-games) orqali.
-- =========================================================
create table if not exists public.ka_games (
  id bigserial primary key,
  kind text not null check (kind in ('chess', 'mafia', 'zakovat')),
  status text not null default 'lobby' check (status in ('lobby', 'play', 'done')),
  code text not null unique,
  title text,
  meeting_id bigint references public.ka_meetings(id) on delete cascade,
  group_id bigint references public.ka_groups(id) on delete set null,
  host text not null,
  host_name text,
  state jsonb not null default '{}'::jsonb,
  secret jsonb not null default '{}'::jsonb,   -- mafiya rollari, zakovat javoblari: brauzerga chiqmaydi
  rev int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ka_games_open_idx on public.ka_games (status, updated_at desc);
create index if not exists ka_games_meeting_idx on public.ka_games (meeting_id) where meeting_id is not null;

create table if not exists public.ka_game_players (
  game_id bigint not null references public.ka_games(id) on delete cascade,
  voter text not null,
  member_id bigint references public.ka_members(id) on delete set null,
  name text not null,
  seat int not null default 0,
  team int,
  alive boolean not null default true,
  score int not null default 0,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  primary key (game_id, voter)
);
create index if not exists ka_game_players_member_idx on public.ka_game_players (member_id);

create table if not exists public.ka_game_stats (
  member_id bigint not null references public.ka_members(id) on delete cascade,
  kind text not null,
  played int not null default 0,
  won int not null default 0,
  rating int not null default 1000,
  updated_at timestamptz not null default now(),
  primary key (member_id, kind)
);

create table if not exists public.ka_zakovat_qs (
  id bigserial primary key,
  question text not null,
  answer text not null,
  alts text[] not null default '{}',
  comment text,
  topic text,
  active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now()
);

alter table public.ka_games enable row level security;
alter table public.ka_game_players enable row level security;
alter table public.ka_game_stats enable row level security;
alter table public.ka_zakovat_qs enable row level security;

drop policy if exists ka_games_staff_read on public.ka_games;
create policy ka_games_staff_read on public.ka_games for select to authenticated using (public.ka_is(array['admin', 'moderator']));
drop policy if exists ka_game_players_staff_read on public.ka_game_players;
create policy ka_game_players_staff_read on public.ka_game_players for select to authenticated using (public.ka_is(array['admin', 'moderator']));
drop policy if exists ka_game_stats_staff_read on public.ka_game_stats;
create policy ka_game_stats_staff_read on public.ka_game_stats for select to authenticated using (public.ka_is(array['admin', 'moderator']));
drop policy if exists ka_zakovat_qs_staff_read on public.ka_zakovat_qs;
create policy ka_zakovat_qs_staff_read on public.ka_zakovat_qs for select to authenticated using (public.ka_is(array['admin', 'moderator']));

-- O'yin g'alabalari uchun ball
alter table public.ka_completions drop constraint if exists ka_completions_kind_check;
alter table public.ka_completions add constraint ka_completions_kind_check check (kind in ('book', 'contest', 'course', 'mix', 'hw', 'chapter', 'lesson', 'game'));
