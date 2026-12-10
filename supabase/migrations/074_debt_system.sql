-- 🎯 Qarz undirish tizimi: qo'ng'iroq natijalari jurnali + kunlik qarz surati (KPI)
-- Bosqichlar: joriy (< late kun), kechikkan (late..heavy), og'ir (>= heavy yoki umuman to'lamagan)
-- Chegaralar: crm_settings.debtStages = {"late":30,"heavy":60}

create table if not exists public.crm_debt_calls (
  id bigint generated always as identity primary key,
  student_id text not null,
  full_name text,
  branch_id text,
  stage text,
  result text not null check (result in ('noanswer', 'promise', 'refused', 'wrong', 'paid')),
  note text,
  by_name text,
  debt integer,
  day date not null default ((now() at time zone 'Asia/Tashkent')::date),
  created_at timestamptz not null default now()
);
create index if not exists crm_debt_calls_day_idx on public.crm_debt_calls (day desc);
create index if not exists crm_debt_calls_student_idx on public.crm_debt_calls (student_id, created_at desc);
alter table public.crm_debt_calls enable row level security;
drop policy if exists crm_debt_calls_select on public.crm_debt_calls;
create policy crm_debt_calls_select on public.crm_debt_calls for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));
drop policy if exists crm_debt_calls_insert on public.crm_debt_calls;
create policy crm_debt_calls_insert on public.crm_debt_calls for insert to authenticated
  with check ((select public.crm_role()) in ('admin', 'finance') and day = ((now() at time zone 'Asia/Tashkent')::date));
grant select, insert on public.crm_debt_calls to authenticated;

-- Kunlik surat: branch_id = '' — jami
create table if not exists public.crm_debt_daily (
  day date not null,
  branch_id text not null default '',
  active integer not null default 0,
  debtors integer not null default 0,
  debt_sum bigint not null default 0,
  late_cnt integer not null default 0,
  late_sum bigint not null default 0,
  heavy_cnt integer not null default 0,
  heavy_sum bigint not null default 0,
  promises_pending integer not null default 0,
  calls integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (day, branch_id)
);
alter table public.crm_debt_daily enable row level security;
drop policy if exists crm_debt_daily_select on public.crm_debt_daily;
create policy crm_debt_daily_select on public.crm_debt_daily for select to authenticated
  using ((select public.crm_role()) in ('admin', 'finance'));
grant select on public.crm_debt_daily to authenticated;

create or replace function public.crm_debt_snapshot() returns integer
language plpgsql security definer set search_path = public as $$
declare
  st jsonb := coalesce((select value from public.crm_settings where key = 'debtStages'), '{}'::jsonb);
  late_d int := coalesce(nullif(st->>'late', '')::int, 30);
  heavy_d int := coalesce(nullif(st->>'heavy', '')::int, 60);
  min_d numeric := coalesce(nullif(st->>'min', '')::numeric, 50000);
  today date := (now() at time zone 'Asia/Tashkent')::date;
  n int;
begin
  with s as (
    select coalesce(data->'_branch'->>'id', '') br,
      coalesce(nullif(data->>'balance', '')::numeric, 0) bal,
      nullif(data->>'lastPaidAt', '')::timestamptz lp
    from public.crm_edu_students where data->>'_state' = 'active'),
  g as (
    select br, bal,
      case when bal >= 0 then 'ok'
           when -bal < min_d then 'current'
           when lp is null or lp < now() - make_interval(days => heavy_d) then 'heavy'
           when lp < now() - make_interval(days => late_d) then 'late'
           else 'current' end stg
    from s),
  agg as (
    select case when grouping(br) = 1 then '' else br end br, count(*)::int active,
      count(*) filter (where bal < 0)::int debtors,
      coalesce(-sum(bal) filter (where bal < 0), 0)::bigint debt_sum,
      count(*) filter (where stg = 'late')::int late_cnt,
      coalesce(-sum(bal) filter (where stg = 'late'), 0)::bigint late_sum,
      count(*) filter (where stg = 'heavy')::int heavy_cnt,
      coalesce(-sum(bal) filter (where stg = 'heavy'), 0)::bigint heavy_sum
    from g group by grouping sets ((br), ())
    having grouping(br) = 1 or br <> '')
  insert into public.crm_debt_daily as d (day, branch_id, active, debtors, debt_sum, late_cnt, late_sum, heavy_cnt, heavy_sum, promises_pending, calls, updated_at)
  select today, a.br, a.active, a.debtors, a.debt_sum, a.late_cnt, a.late_sum, a.heavy_cnt, a.heavy_sum,
    (select count(*) from public.crm_edu_promises p where p.status = 'pending' and (a.br = '' or p.branch_id = a.br))::int,
    (select count(*) from public.crm_debt_calls c where c.day = today and (a.br = '' or c.branch_id = a.br))::int,
    now()
  from agg a
  on conflict (day, branch_id) do update set active = excluded.active, debtors = excluded.debtors, debt_sum = excluded.debt_sum,
    late_cnt = excluded.late_cnt, late_sum = excluded.late_sum, heavy_cnt = excluded.heavy_cnt, heavy_sum = excluded.heavy_sum,
    promises_pending = excluded.promises_pending, calls = excluded.calls, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.crm_debt_snapshot() from public, anon;
grant execute on function public.crm_debt_snapshot() to authenticated, service_role;

-- Moliyachi faqat qarz tizimi sozlamalarini o'qiydi
drop policy if exists crm_settings_select_finance on public.crm_settings;
create policy crm_settings_select_finance on public.crm_settings for select to authenticated
  using ((select public.crm_role()) = 'finance' and key in ('debtStages', 'debtDailyTarget', 'finWeekGoal'));
