-- 💰 Moliyachi alohida login: profilga Edutizim akkaunti biriktiriladi (to'lov/va'da shu akkaunt nomidan yoziladi)
alter table public.crm_profiles add column if not exists edu_phone text;

-- Moliyachilar ro'yxati (ism) — teng taqsimlash va streak uchun
create or replace function public.crm_fin_staff() returns table(id uuid, full_name text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(p.full_name, ''), 'Moliyachi') from public.crm_profiles p
  where p.role = 'finance' and (select public.crm_role()) in ('admin', 'finance')
  order by p.created_at;
$$;
revoke all on function public.crm_fin_staff() from public, anon;
grant execute on function public.crm_fin_staff() to authenticated;

-- Xodim maqsadi = jamoa maqsadi ÷ moliyachilar soni (finance rolidagi profillar)
create or replace function public.crm_debt_snapshot() returns integer
language plpgsql security definer set search_path = public as $$
declare
  st jsonb := coalesce((select value from public.crm_settings where key = 'debtStages'), '{}'::jsonb);
  dg jsonb := coalesce((select value from public.crm_settings where key = 'debtDayGoal'), '{}'::jsonb);
  late_d int := coalesce(nullif(st->>'late', '')::int, 30);
  heavy_d int := coalesce(nullif(st->>'heavy', '')::int, 60);
  min_d numeric := coalesce(nullif(st->>'min', '')::numeric, 50000);
  today date := (now() at time zone 'Asia/Tashkent')::date;
  mend date := (date_trunc('month', today) + interval '1 month - 1 day')::date;
  set_goal numeric := coalesce(nullif(dg->'days'->>(today::text), '')::numeric, nullif(dg->>'default', '')::numeric);
  set_person numeric := nullif(dg->>'person', '')::numeric;
  staff_n int := (select count(*) from public.crm_profiles where role = 'finance');
  wd int;
  n int;
begin
  select greatest(1, count(*)) into wd from generate_series(today, mend, interval '1 day') d where extract(dow from d) <> 0;
  with lf as (
    select p.student_id, sum((g->>'price')::numeric) left_sum
    from public.crm_edu_pay_plan p
    cross join lateral jsonb_array_elements(p.groups) g
    cross join lateral generate_series(today, mend, interval '1 day') d
    where coalesce(nullif(g->>'price', '')::numeric, 0) > 0
      and (g->'days') @> to_jsonb((extract(dow from d)::int + 1))
      and (g->>'endsAt' is null or d::date <= left(g->>'endsAt', 10)::date)
    group by p.student_id),
  s as (
    select coalesce(st2.data->'_branch'->>'id', '') br,
      coalesce(nullif(st2.data->>'balance', '')::numeric, 0) bal,
      nullif(st2.data->>'lastPaidAt', '')::timestamptz lp,
      coalesce(lf.left_sum, 0) lft
    from public.crm_edu_students st2 left join lf on lf.student_id = st2.id
    where st2.data->>'_state' = 'active'),
  g as (
    select br, bal, lft,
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
      coalesce(-sum(bal) filter (where stg = 'heavy'), 0)::bigint heavy_sum,
      coalesce(sum(greatest(0, lft - bal)), 0) need
    from g group by grouping sets ((br), ())
    having grouping(br) = 1 or br <> ''),
  gl as (
    select a.*, coalesce(set_goal, ceil(a.need / wd / 50000) * 50000)::bigint tg,
      coalesce(nullif(staff_n, 0), (select greatest(1, count(distinct p.by_name)) from public.crm_edu_payments p
        where p.created_at > now() - interval '14 days' and p.by_name is not null and (a.br = '' or p.branch_id = a.br)))::int ppl
    from agg a)
  insert into public.crm_debt_daily as d (day, branch_id, active, debtors, debt_sum, late_cnt, late_sum, heavy_cnt, heavy_sum, promises_pending, calls, team_goal, person_goal, updated_at)
  select today, a.br, a.active, a.debtors, a.debt_sum, a.late_cnt, a.late_sum, a.heavy_cnt, a.heavy_sum,
    (select count(*) from public.crm_edu_promises p where p.status = 'pending' and (a.br = '' or p.branch_id = a.br))::int,
    (select count(*) from public.crm_debt_calls c where c.day = today and (a.br = '' or c.branch_id = a.br))::int,
    a.tg, coalesce(set_person, ceil(a.tg::numeric / a.ppl / 50000) * 50000)::bigint,
    now()
  from gl a
  on conflict (day, branch_id) do update set active = excluded.active, debtors = excluded.debtors, debt_sum = excluded.debt_sum,
    late_cnt = excluded.late_cnt, late_sum = excluded.late_sum, heavy_cnt = excluded.heavy_cnt, heavy_sum = excluded.heavy_sum,
    promises_pending = excluded.promises_pending, calls = excluded.calls,
    team_goal = excluded.team_goal, person_goal = excluded.person_goal, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
