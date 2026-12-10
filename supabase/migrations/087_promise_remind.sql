-- 🎯 Kunlik maqsad Edutizimdagi "To'lanish kerak" bo'yicha + 📈 oy prognozi hisobotda + ⏰ va'da eslatmasi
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
      coalesce(m.left_sum, lf.left_sum, 0) lft
    from public.crm_edu_students st2 left join lf on lf.student_id = st2.id
      left join public.crm_edu_must m on m.student_id = st2.id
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
  msg := '📊 Moliya · ' || extract(day from td)::int || '-' || mon[extract(month from td)::int] || E'\n\n'
    || '💰 Bugun yig‘ildi: ' || replace(to_char(tot, f), ',', ' ') || ' so‘m (' || cnt || ' ta to‘lov)'
    || case when goal > 0 then E'\n🎯 Maqsad: ' || replace(to_char(goal, f), ',', ' ') || ' — ' || round(tot * 100 / goal) || '%' || case when tot >= goal then ' ✅' else '' end else '' end
    || coalesce(E'\n\n' || ppl, E'\n\nCRM orqali to‘lov yopilmadi')
    || E'\n\n🤝 Va’dalar: bugun muddati ' || pdue || ' ta · bajarildi ' || pkept || ' · kecha buzildi ' || pbroken
    || E'\n📞 Qo‘ng‘iroq natijalari: ' || calls
    || E'\n🔴 Qarzdorlar: ' || dcnt || ' ta · ' || replace(to_char(dsum, f), ',', ' ') || ' so‘m'
    || E'\n🔔 5 kunda balansi tugaydi: ' || soon || ' ta'
    || E'\n📈 Oy prognozi (CRM to‘lovlari): ' || replace(to_char(fc, f), ',', ' ') || ' so‘m · kuniga o‘rtacha ' || replace(to_char(round(mcol / wp), f), ',', ' ');
  return net.http_post(
    url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
    body := jsonb_build_object('chat_id', chat, 'text', msg, 'disable_web_page_preview', true),
    headers := jsonb_build_object('Content-Type', 'application/json'));
end $$;


-- ⏰ Va'da eslatmasi: har moliyachiga ertalab Telegramda (bugun muddati / kecha buzilgan), admin chatiga xulosa
create or replace function public.crm_fin_promise_remind()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare
  td date := (now() at time zone 'Asia/Tashkent')::date;
  tok text; chat text; r record; due text; brk text; nd int; nb int;
  sent int := 0; warn text := ''; tdue int := 0; tbrk int := 0; msg text;
  f text := 'FM999G999G999G999';
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  select value into tok from public.crm_secrets where key = 'telegram_bot_token';
  select value into chat from public.crm_secrets where key = 'telegram_admin_chat_id';
  if tok is null then return 0; end if;
  for r in select coalesce(nullif(p.full_name, ''), 'Moliyachi') nm, a.tg_id from public.crm_profiles p
           left join public.crm_edu_accounts a on a.phone = p.edu_phone where p.role = 'finance' loop
    select count(*), string_agg(rn || ') ' || coalesce(full_name, '—') || coalesce(' — ' || replace(to_char(amount, f), ',', ' ') || ' so‘m', ''), E'\n' order by rn) filter (where rn <= 15)
      into nd, due from (
        select pr.full_name, pr.amount, row_number() over (order by pr.amount desc nulls last) rn from public.crm_edu_promises pr
        where pr.status = 'pending' and pr.due_date = td
          and (pr.by_name = r.nm or exists (select 1 from public.crm_debt_assign x where x.student_id = pr.student_id and x.who = r.nm))) q;
    select count(*), string_agg(rn || ') ' || coalesce(full_name, '—') || coalesce(' — ' || replace(to_char(amount, f), ',', ' ') || ' so‘m', ''), E'\n' order by rn) filter (where rn <= 15)
      into nb, brk from (
        select pr.full_name, pr.amount, row_number() over (order by pr.amount desc nulls last) rn from public.crm_edu_promises pr
        where pr.status = 'broken' and pr.due_date between td - 2 and td - 1
          and (pr.by_name = r.nm or exists (select 1 from public.crm_debt_assign x where x.student_id = pr.student_id and x.who = r.nm))) q;
    tdue := tdue + nd; tbrk := tbrk + nb;
    if nd + nb = 0 then continue; end if;
    if r.tg_id is null then warn := warn || E'\n⚠️ ' || r.nm || ': Telegram ulanmagan — botda Edutizim loginini ulasin'; continue; end if;
    msg := '⏰ Xayrli tong, ' || r.nm || '!'
      || case when nd > 0 then E'\n\n🤝 Bugun muddati kelgan va’dalar (' || nd || E' ta):\n' || due else '' end
      || case when nb > 0 then E'\n\n❌ Buzilgan va’dalar (' || nb || E' ta) — qayta qo‘ng‘iroq qiling:\n' || brk else '' end
      || E'\n\nCRM → 💰 Moliya → 🎯 Bugungi ish';
    perform net.http_post(url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
      body := jsonb_build_object('chat_id', r.tg_id, 'text', msg, 'disable_web_page_preview', true),
      headers := jsonb_build_object('Content-Type', 'application/json'));
    sent := sent + 1;
  end loop;
  if chat is not null and (tdue + tbrk > 0 or warn <> '') then
    perform net.http_post(url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
      body := jsonb_build_object('chat_id', chat, 'text', '⏰ Va’dalar: bugun muddati ' || tdue || ' ta, buzilgan ' || tbrk || ' ta · eslatma ' || sent || ' moliyachiga yuborildi' || warn, 'disable_web_page_preview', true),
      headers := jsonb_build_object('Content-Type', 'application/json'));
  end if;
  return sent;
end $$;
revoke all on function public.crm_fin_promise_remind() from public, anon;
grant execute on function public.crm_fin_promise_remind() to authenticated;
select cron.unschedule('crm-fin-promise-remind') where exists (select 1 from cron.job where jobname = 'crm-fin-promise-remind');
select cron.schedule('crm-fin-promise-remind', '57 3 * * 1-6', $cron$select public.crm_fin_promise_remind()$cron$);
