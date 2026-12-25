-- Android/PWA ilova (a'zolar uchun): botga yuboriladigan bir martalik kod bilan kirish va seanslar.
create table if not exists gym_app_codes (
  phone text primary key, code_hash text not null, expires_at timestamptz not null,
  tries int not null default 0, sent_count int not null default 1, window_start timestamptz not null default now()
);
create table if not exists gym_app_sessions (
  token_hash text primary key, member_id bigint not null references gym_members on delete cascade,
  expires_at timestamptz not null, created_at timestamptz default now()
);
create index if not exists gym_app_sessions_member on gym_app_sessions(member_id);
alter table gym_app_codes enable row level security;      -- siyosatsiz: faqat service role (gym-app funksiyasi)
alter table gym_app_sessions enable row level security;
