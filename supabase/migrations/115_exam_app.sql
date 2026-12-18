-- 📱 Imtihon boti — Android ilova: Telegram orqali kirish va qurilma sessiyalari
-- Ilova tasodifiy nonce yaratadi → appStart (nonce xeshi saqlanadi) → botda /start app_<nonce> → ✅ Tasdiqlash
-- → appPoll bir martalik token beradi (faqat xeshi saqlanadi). Jadvallarga faqat service role kiradi (RLS, siyosatsiz).

create table if not exists crm_app_logins (
  id bigserial primary key,
  nonce_hash text not null unique,
  device text,
  app_ver text,
  created_at timestamptz not null default now(),
  asked_tg bigint,               -- havolani botda birinchi ochgan foydalanuvchi (faqat u tasdiqlay oladi)
  tg_id bigint,
  first_name text,
  username text,
  confirmed_at timestamptz,
  rejected_at timestamptz,
  used_at timestamptz            -- token berildi (qayta berilmaydi)
);
create index if not exists crm_app_logins_created_idx on crm_app_logins (created_at);
alter table crm_app_logins enable row level security;

create table if not exists crm_app_sessions (
  id bigserial primary key,
  token_hash text not null unique,
  tg_id bigint not null,
  first_name text,
  username text,
  device text,
  app_ver text,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists crm_app_sessions_tg_idx on crm_app_sessions (tg_id) where revoked_at is null;
alter table crm_app_sessions enable row level security;

-- APK fayllar (ochiq havola bilan yuklab olinadi)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app', 'app', true, 52428800, array['application/vnd.android.package-archive'])
on conflict (id) do nothing;
