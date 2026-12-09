-- 📞 Call CRM: qo'ng'iroqlar jurnali (barcha maktablar bo'yicha reyting) va operatorlar o'yinlari
create table if not exists public.crm_call_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  op text not null,
  student_id bigint,
  school_id text,
  k text not null,
  st text,
  xp int not null default 0,
  note text
);
create index if not exists crm_call_log_at on public.crm_call_log (at desc);
alter table public.crm_call_log enable row level security;
drop policy if exists crm_call_log_select on public.crm_call_log;
create policy crm_call_log_select on public.crm_call_log for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));
drop policy if exists crm_call_log_insert on public.crm_call_log;
create policy crm_call_log_insert on public.crm_call_log for insert to authenticated
  with check ((select public.crm_role()) in ('admin', 'operator') and xp between 0 and 200);
drop policy if exists crm_call_log_delete on public.crm_call_log;
create policy crm_call_log_delete on public.crm_call_log for delete to authenticated
  using ((select public.crm_role()) = 'admin');

create table if not exists public.crm_call_games (
  id bigserial primary key,
  kind text not null check (kind in ('sprint', 'duel', 'team')),
  title text,
  metric text not null default 'xp' check (metric in ('xp', 'calls', 'trial', 'came')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_by text,
  status text not null default 'active' check (status in ('pending', 'active', 'declined', 'cancelled')),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists crm_call_games_end on public.crm_call_games (ends_at desc);
alter table public.crm_call_games enable row level security;
drop policy if exists crm_call_games_select on public.crm_call_games;
create policy crm_call_games_select on public.crm_call_games for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));
drop policy if exists crm_call_games_insert on public.crm_call_games;
create policy crm_call_games_insert on public.crm_call_games for insert to authenticated
  with check ((select public.crm_role()) = 'admin' or ((select public.crm_role()) = 'operator' and kind = 'duel'));
drop policy if exists crm_call_games_update on public.crm_call_games;
create policy crm_call_games_update on public.crm_call_games for update to authenticated
  using ((select public.crm_role()) = 'admin' or ((select public.crm_role()) = 'operator' and kind = 'duel'))
  with check ((select public.crm_role()) = 'admin' or ((select public.crm_role()) = 'operator' and kind = 'duel'));
drop policy if exists crm_call_games_delete on public.crm_call_games;
create policy crm_call_games_delete on public.crm_call_games for delete to authenticated
  using ((select public.crm_role()) = 'admin');

do $$ begin
  begin alter publication supabase_realtime add table public.crm_call_log; exception when others then null; end;
  begin alter publication supabase_realtime add table public.crm_call_games; exception when others then null; end;
end $$;
