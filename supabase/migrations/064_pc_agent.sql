-- 🖥 Kompyuterlarni masofadan boshqarish (pc-agent)
--
-- Ruxsat CRM rolidan ALOHIDA: ochiq rejimda saytga kirgan har kim "admin" bo'ladi,
-- shuning uchun kompyuterlarni faqat crm_pc_operators ro'yxatidagi shaxsiy hisoblar boshqaradi.
-- Ro'yxat faqat SQL Editor orqali to'ldiriladi (API'dan yozib bo'lmaydi):
--   insert into public.crm_pc_operators(user_id) select id from auth.users where email = 'sizning@email';

create table if not exists public.crm_pc_operators (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.crm_pc_operator()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.crm_pc_operators where user_id = auth.uid())
     and auth.uid() <> '00000000-0000-4000-a000-00000000c0de'::uuid;
$$;

create table if not exists public.crm_pcs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  token_hash text not null,
  os text,
  user_name text,
  last_seen timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_pc_commands (
  id bigint generated always as identity primary key,
  pc_id uuid not null references public.crm_pcs(id) on delete cascade,
  kind text not null check (kind in ('lock','restart','shutdown','cancel','message')),
  payload text check (length(payload) <= 500),
  status text not null default 'new' check (status in ('new','sent','done','failed','expired')),
  result text,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists crm_pc_commands_queue_idx on public.crm_pc_commands (pc_id, status);

-- Kuzatuv jurnali (30 kun saqlanadi)
create table if not exists public.crm_pc_events (
  id bigint generated always as identity primary key,
  pc_id uuid not null references public.crm_pcs(id) on delete cascade,
  at timestamptz not null default now(),
  user_name text,
  kind text not null check (kind in ('site','app','download')),
  title text,
  detail text
);
create index if not exists crm_pc_events_pc_idx on public.crm_pc_events (pc_id, at desc);
create index if not exists crm_pc_events_at_idx on public.crm_pc_events (at);
alter table public.crm_pc_events enable row level security;
drop policy if exists crm_pc_events_select on public.crm_pc_events;
create policy crm_pc_events_select on public.crm_pc_events for select to authenticated using (public.crm_pc_operator());
revoke all on public.crm_pc_events from anon, authenticated;
grant select on public.crm_pc_events to authenticated;

-- Bir martalik ulash kodlari (15 daqiqa). Kodning o'zi emas, hash'i saqlanadi.
create table if not exists public.crm_pc_codes (
  code_hash text primary key,
  expires_at timestamptz not null
);

create or replace function public.crm_pc_new_code()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare c text := upper(encode(extensions.gen_random_bytes(5), 'hex'));
begin
  if not public.crm_pc_operator() then raise exception 'ruxsat yo''q'; end if;
  delete from public.crm_pc_codes where expires_at < now();
  insert into public.crm_pc_codes values (encode(extensions.digest(c, 'sha256'), 'hex'), now() + interval '15 minutes');
  return c;
end $$;

alter table public.crm_pc_operators enable row level security;
alter table public.crm_pcs enable row level security;
alter table public.crm_pc_commands enable row level security;
alter table public.crm_pc_codes enable row level security;

drop policy if exists crm_pcs_select on public.crm_pcs;
create policy crm_pcs_select on public.crm_pcs for select to authenticated using (public.crm_pc_operator());
drop policy if exists crm_pcs_delete on public.crm_pcs;
create policy crm_pcs_delete on public.crm_pcs for delete to authenticated using (public.crm_pc_operator());
drop policy if exists crm_pc_commands_select on public.crm_pc_commands;
create policy crm_pc_commands_select on public.crm_pc_commands for select to authenticated using (public.crm_pc_operator());
drop policy if exists crm_pc_commands_insert on public.crm_pc_commands;
create policy crm_pc_commands_insert on public.crm_pc_commands for insert to authenticated
  with check (public.crm_pc_operator() and created_by = auth.uid() and status = 'new');

revoke all on public.crm_pc_operators, public.crm_pcs, public.crm_pc_commands, public.crm_pc_codes from anon, authenticated;
grant select (id, name, os, user_name, last_seen, created_at) on public.crm_pcs to authenticated;
grant delete on public.crm_pcs to authenticated;
grant select on public.crm_pc_commands to authenticated;
grant insert (pc_id, kind, payload) on public.crm_pc_commands to authenticated;
revoke all on function public.crm_pc_new_code() from public, anon;
grant execute on function public.crm_pc_new_code() to authenticated;
