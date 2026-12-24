-- 126: 📦 English Department — ZIP/RAR arxivni avto-saralash (edu-bot + eng-unpack).
-- Arxiv Telegram'da qoladi (file_id), bazada faqat saralash rejasi. Fayllar repoga yozilmaydi.
create table if not exists public.crm_eng_zip (
  id bigserial primary key,
  tg_id bigint,
  chat_id bigint not null,
  src text not null check (src in ('zip', 'rar', 'direct')),
  file_id text,
  file_name text,
  file_size bigint,
  book text,
  items jsonb not null default '[]'::jsonb,
  total int not null default 0,
  status text not null default 'scan' check (status in ('scan', 'review', 'saving', 'done', 'cancel', 'err')),
  msg_id bigint,
  done int not null default 0,
  error text,
  lock_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_eng_zip_chat on public.crm_eng_zip (chat_id, created_at desc);
alter table public.crm_eng_zip enable row level security;
