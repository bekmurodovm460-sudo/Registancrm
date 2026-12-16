-- ⚡ Kutish vaqtidagi mustaqil viktorina: ustoz yuzma-yuz suhbatda bo'lganda qolganlar o'ynaydi
alter table public.ka_meetings add column if not exists drill jsonb;
create table if not exists public.ka_meet_drill (
  meeting_id bigint not null references public.ka_meetings(id) on delete cascade,
  voter text not null,
  name text,
  answered jsonb not null default '[]',
  score int not null default 0,
  correct int not null default 0,
  streak int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (meeting_id, voter)
);
alter table public.ka_meet_drill enable row level security;
