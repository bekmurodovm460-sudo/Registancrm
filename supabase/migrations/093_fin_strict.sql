-- 🔒 Moliya qattiq rejim: har kuni moliyachi maqsadni tasdiqlaydi va bugungi va'dasini yozadi
create table if not exists public.crm_fin_commit (
  day date not null default ((now() at time zone 'Asia/Tashkent')::date),
  who text not null,
  amount bigint not null check (amount >= 0),
  plan bigint,
  at timestamptz not null default now(),
  primary key (day, who)
);
alter table public.crm_fin_commit enable row level security;
drop policy if exists crm_fin_commit_select on public.crm_fin_commit;
create policy crm_fin_commit_select on public.crm_fin_commit for select to authenticated
  using ((select public.crm_role()) = any (array['admin', 'finance']));
drop policy if exists crm_fin_commit_insert on public.crm_fin_commit;
create policy crm_fin_commit_insert on public.crm_fin_commit for insert to authenticated
  with check ((select public.crm_role()) = any (array['admin', 'finance']) and day = ((now() at time zone 'Asia/Tashkent')::date));
