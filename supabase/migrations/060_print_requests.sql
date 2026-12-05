-- Printer boti: ustozlar yuborgan chop etish so'rovlari
create table if not exists public.crm_print_requests (
  id bigserial primary key,
  chat_id bigint not null,
  teacher text not null default '',
  kind text not null default 'text',      -- photo | document | text
  file_id text,
  file_name text,
  note text not null default '',
  copies int,
  status text not null default 'draft',   -- draft | sent | done
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  done_at timestamptz
);
alter table public.crm_print_requests enable row level security;
