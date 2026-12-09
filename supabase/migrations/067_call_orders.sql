-- 📦 Call CRM buyurtmalari: lid → filial / fan / ustoz / guruh / sinov darsi sanasi (Edutizim guruhlaridan)
create table if not exists public.crm_call_orders (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  op text,
  student_id bigint,
  school_id text,
  student_name text not null,
  phone text,
  class_name text,
  branch_id text,
  branch text,
  course text,
  level text,
  teacher text,
  group_id text,
  group_name text,
  days text,
  time text,
  room text,
  trial_at timestamptz,
  status text not null default 'new' check (status in ('new', 'came', 'no_show', 'enrolled', 'cancelled')),
  note text,
  updated_at timestamptz not null default now()
);
create index if not exists crm_call_orders_trial on public.crm_call_orders (trial_at desc);
alter table public.crm_call_orders enable row level security;
drop policy if exists crm_call_orders_select on public.crm_call_orders;
create policy crm_call_orders_select on public.crm_call_orders for select to authenticated using ((select public.crm_role()) in ('admin', 'operator'));
drop policy if exists crm_call_orders_insert on public.crm_call_orders;
create policy crm_call_orders_insert on public.crm_call_orders for insert to authenticated with check ((select public.crm_role()) in ('admin', 'operator'));
drop policy if exists crm_call_orders_update on public.crm_call_orders;
create policy crm_call_orders_update on public.crm_call_orders for update to authenticated using ((select public.crm_role()) in ('admin', 'operator')) with check ((select public.crm_role()) in ('admin', 'operator'));
drop policy if exists crm_call_orders_delete on public.crm_call_orders;
create policy crm_call_orders_delete on public.crm_call_orders for delete to authenticated using ((select public.crm_role()) = 'admin');
do $$ begin begin alter publication supabase_realtime add table public.crm_call_orders; exception when others then null; end; end $$;
