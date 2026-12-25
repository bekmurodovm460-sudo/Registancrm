-- Registan OS: markaz telefonlari. Faqat admin ko'radi; telefonlar device-sync funksiyasi orqali ulanadi.
create table if not exists public.crm_devices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_name text,
  token_hash text not null unique,
  last_seen timestamptz,
  battery int,
  app_version text,
  apps jsonb not null default '[]'::jsonb,   -- [{p: paket, n: nomi}]
  allowed_apps jsonb,                        -- null = hammasi ruxsat
  lock boolean not null default false,
  lock_active boolean not null default false, -- telefondagi haqiqiy holat
  new_pin text check (new_pin ~ '^[0-9]{4,12}$'),
  message text check (char_length(message) <= 500),
  message_id int not null default 0,
  remove boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.crm_device_codes (
  code text primary key check (char_length(code) >= 8),
  name text not null,
  owner_name text,
  expires_at timestamptz not null default now() + interval '15 minutes',
  used_at timestamptz
);
alter table public.crm_devices enable row level security;
alter table public.crm_device_codes enable row level security;
revoke all on public.crm_devices, public.crm_device_codes from anon;
create policy crm_devices_admin on public.crm_devices for all to authenticated
  using ((select public.crm_role()) = 'admin') with check ((select public.crm_role()) = 'admin');
create policy crm_device_codes_admin on public.crm_device_codes for all to authenticated
  using ((select public.crm_role()) = 'admin') with check ((select public.crm_role()) = 'admin');
