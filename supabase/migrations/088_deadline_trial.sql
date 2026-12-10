-- 🏁 Muddatli maqsad (masalan 20-dekabrgacha 90%) kunlik maqsad va hisobotda + 📝 sinov darsi: kelmaslik sababi, ko'chirishlar
alter table public.crm_call_orders add column if not exists no_show_reason text;
alter table public.crm_call_orders add column if not exists reschedules int not null default 0;
alter table public.crm_call_orders add column if not exists trial_log jsonb not null default '[]'::jsonb;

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
  dl jsonb := dg->'deadline';
  dl_date date := nullif(dl->>'date', '')::date;
  dl_pct numeric := coalesce(nullif(dl->>'pct', '')::numeric, 90);
  dl_wd int := 1;
  n int;
begin
  select greatest(1, count(*)) into wd from generate_series(today, mend, interval '1 day') d where extract(dow from d) <> 0;
  if dl_date is not null and dl_date >= today then
    select greatest(1, count(*)) into dl_wd from generate_series(today, dl_date, interval '1 day') d where extract(dow from d) <> 0;
  else dl_date := null; end if;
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
      coalesce(m.left_sum, lf.left_sum, 0) lft
    from public.crm_edu_students st2 left join lf on lf.student_id = st2.id
      left join public.crm_edu_must m on m.student_id = st2.id
    where st2.data->>'_state' = 'active' and coalesce(st2.data->'_branch'->>'id', '') <> '62e3d02744add00a582f1c27'),  -- Imperial yashirilgan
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
    select a.*, coalesce(set_goal, ceil(greatest(a.need / wd,
        case when dl_date is null or nullif(dl->'base'->>a.br, '') is null then 0 else greatest(0, a.need - (1 - dl_pct / 100) * (dl->'base'->>a.br)::numeric) / dl_wd end) / 50000) * 50000)::bigint tg,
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


create or replace function public.crm_fin_daily_report()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare
  td date := (now() at time zone 'Asia/Tashkent')::date;
  t0 timestamptz := (td::timestamp at time zone 'Asia/Tashkent');
  tok text; chat text; msg text; tot numeric; cnt int; goal numeric; ppl text;
  pdue int; pkept int; pbroken int; calls int; dcnt int; dsum numeric; soon int;
  ms date := date_trunc('month', (now() at time zone 'Asia/Tashkent'))::date;
  mend date := (date_trunc('month', (now() at time zone 'Asia/Tashkent')) + interval '1 month - 1 day')::date;
  mcol numeric; wp int; wr int; fc numeric;
  mon text[] := array['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
  f text := 'FM999G999G999G999';
  dl jsonb := (select value->'deadline' from public.crm_settings where key = 'debtDayGoal');
  dl_date date; dl_pct numeric; dl_base numeric; dl_owed numeric; dl_wd int; dl_line text := '';
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  select value into tok from public.crm_secrets where key = 'telegram_bot_token';
  select value into chat from public.crm_secrets where key = 'telegram_admin_chat_id';
  if tok is null or chat is null then return null; end if;
  select coalesce(sum(amount), 0), count(*) into tot, cnt from public.crm_edu_payments where created_at >= t0;
  select coalesce(max(team_goal), 0) into goal from public.crm_debt_daily where day = td;
  select string_agg('👤 ' || coalesce(by_name, '—') || ': ' || replace(to_char(s, f), ',', ' ') || ' so‘m · ' || n || ' ta', E'\n' order by s desc)
    into ppl from (select by_name, sum(amount) s, count(*) n from public.crm_edu_payments where created_at >= t0 group by by_name) x;
  select count(*) filter (where due_date = td), count(*) filter (where kept_at >= t0), count(*) filter (where status = 'broken' and due_date = td - 1)
    into pdue, pkept, pbroken from public.crm_edu_promises;
  select count(*) into calls from public.crm_debt_calls where day = td;
  select count(*), coalesce(-sum((data->>'balance')::numeric), 0) into dcnt, dsum from public.crm_edu_students
    where data->>'_state' = 'active' and coalesce(data->'_branch'->>'id', '') <> '62e3d02744add00a582f1c27' and (data->>'balance')::numeric < 0;
  select count(*) into soon from public.crm_edu_soon_zero(5);
  select coalesce(sum(amount), 0) into mcol from public.crm_edu_payments where created_at >= (ms::timestamp at time zone 'Asia/Tashkent');
  select greatest(1, count(*)) into wp from generate_series(ms, td, interval '1 day') d where extract(dow from d) <> 0;
  select count(*) into wr from generate_series(td + 1, mend, interval '1 day') d where extract(dow from d) <> 0;
  fc := mcol + mcol / wp * wr;
  dl_date := nullif(dl->>'date', '')::date; dl_pct := coalesce(nullif(dl->>'pct', '')::numeric, 90); dl_base := nullif(dl->'base'->>'', '')::numeric;
  if dl_date is not null and dl_date >= td and dl_base > 0 then
    select coalesce(sum(m.must_pay), 0) into dl_owed from public.crm_edu_must m where coalesce(m.branch_id, '') <> '62e3d02744add00a582f1c27';
    select greatest(1, count(*)) into dl_wd from generate_series(td, dl_date, interval '1 day') d where extract(dow from d) <> 0;
    dl_line := E'\n🏁 ' || extract(day from dl_date)::int || '-' || mon[extract(month from dl_date)::int] || 'gacha ' || dl_pct::int || '%: yopildi '
      || round(greatest(0, dl_base - dl_owed) * 100 / dl_base, 1) || '% · yana ' || replace(to_char(greatest(0, dl_owed - (1 - dl_pct / 100) * dl_base), f), ',', ' ')
      || ' · kuniga ' || replace(to_char(ceil(greatest(0, dl_owed - (1 - dl_pct / 100) * dl_base) / dl_wd), f), ',', ' ') || ' (' || dl_wd || ' ish kuni)';
  end if;
  msg := '📊 Moliya · ' || extract(day from td)::int || '-' || mon[extract(month from td)::int] || E'\n\n'
    || '💰 Bugun yig‘ildi: ' || replace(to_char(tot, f), ',', ' ') || ' so‘m (' || cnt || ' ta to‘lov)'
    || case when goal > 0 then E'\n🎯 Maqsad: ' || replace(to_char(goal, f), ',', ' ') || ' — ' || round(tot * 100 / goal) || '%' || case when tot >= goal then ' ✅' else '' end else '' end
    || coalesce(E'\n\n' || ppl, E'\n\nCRM orqali to‘lov yopilmadi')
    || E'\n\n🤝 Va’dalar: bugun muddati ' || pdue || ' ta · bajarildi ' || pkept || ' · kecha buzildi ' || pbroken
    || E'\n📞 Qo‘ng‘iroq natijalari: ' || calls
    || E'\n🔴 Qarzdorlar: ' || dcnt || ' ta · ' || replace(to_char(dsum, f), ',', ' ') || ' so‘m'
    || E'\n🔔 5 kunda balansi tugaydi: ' || soon || ' ta'
    || E'\n📈 Oy prognozi (CRM to‘lovlari): ' || replace(to_char(fc, f), ',', ' ') || ' so‘m · kuniga o‘rtacha ' || replace(to_char(round(mcol / wp), f), ',', ' ')
    || dl_line;
  return net.http_post(
    url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
    body := jsonb_build_object('chat_id', chat, 'text', msg, 'disable_web_page_preview', true),
    headers := jsonb_build_object('Content-Type', 'application/json'));
end $$;


