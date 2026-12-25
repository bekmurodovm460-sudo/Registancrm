-- Printer kompyuteriga ilovadan beriladigan boshqaruv buyruqlari (faqat chop etishga oid)
create table if not exists crm_printer_cmds (
  id bigserial primary key,
  cmd text not null,
  arg text,
  by_name text,
  status text not null default 'pending' check (status in ('pending','running','done','error')),
  result text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table crm_printer_cmds enable row level security;
