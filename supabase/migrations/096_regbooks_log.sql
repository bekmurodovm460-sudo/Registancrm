-- 📦 REGBOOKS: markaz boti orqali @Regbooks_bot bilan yozishmalar jurnali (kim nima buyurtma qildi)
create table if not exists public.crm_regbooks_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  by_tg bigint,
  by_name text,
  dir text not null check (dir in ('out', 'in')),
  kind text,
  text text,
  msg_id int
);
-- kiruvchi xabar bir marta yoziladi (chiquvchilarda msg_id bo'lmasligi mumkin)
create unique index if not exists crm_regbooks_log_msg_uq on public.crm_regbooks_log (msg_id);
create index if not exists crm_regbooks_log_at_idx on public.crm_regbooks_log (at desc);

alter table public.crm_regbooks_log enable row level security;
drop policy if exists crm_regbooks_log_admin_read on public.crm_regbooks_log;
create policy crm_regbooks_log_admin_read on public.crm_regbooks_log
  for select to authenticated using ((select public.crm_role()) = 'admin');
revoke all on public.crm_regbooks_log from anon;
