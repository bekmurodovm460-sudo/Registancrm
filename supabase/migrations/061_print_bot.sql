-- 🖨 Print-bot (@Printerglobus): chop etish so'rovlari, foydalanuvchilar (admin tasdig'i bilan), Windows agent
create table if not exists public.crm_print_requests (
  id bigserial primary key,
  chat_id bigint,
  teacher text default '',
  kind text default 'text',
  file_id text,
  file_name text,
  note text default '',
  copies integer,
  status text default 'draft',
  created_at timestamptz default now(),
  sent_at timestamptz,
  done_at timestamptz
);
alter table public.crm_print_requests
  add column if not exists pages integer,
  add column if not exists duplex boolean not null default false,
  add column if not exists color boolean not null default false,
  add column if not exists title text,
  add column if not exists ai_note text,
  add column if not exists error text,
  add column if not exists source text not null default 'file',
  add column if not exists material jsonb;
create index if not exists crm_print_requests_status on public.crm_print_requests (status, id);
create index if not exists crm_print_requests_chat on public.crm_print_requests (chat_id, id desc);

create table if not exists public.crm_print_users (
  chat_id bigint primary key,
  full_name text not null default '',
  username text,
  status text not null default 'pending' check (status in ('pending', 'active', 'blocked')),
  approved_by text,
  step text,
  step_data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.crm_print_requests enable row level security;
alter table public.crm_print_users enable row level security;
drop policy if exists crm_print_requests_read on public.crm_print_requests;
create policy crm_print_requests_read on public.crm_print_requests for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));
drop policy if exists crm_print_users_read on public.crm_print_users;
create policy crm_print_users_read on public.crm_print_users for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));
