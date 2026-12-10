-- 19:00 hisobotlar markaz botiga (edu_bot_token): Moliya -> direktor/moliyachi/servis, Call CRM -> direktor
create or replace function public.crm_edu_bot_send(p_text text, p_roles text[])
returns int language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare tok text; r record; n int := 0;
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  select value into tok from public.crm_secrets where key = 'edu_bot_token';
  if tok is null or p_text is null then return 0; end if;
  for r in select distinct tg_id from public.crm_edu_bot_users where role = any(p_roles) and tg_id is not null loop
    perform net.http_post(
      url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
      body := jsonb_build_object('chat_id', r.tg_id, 'text', p_text, 'disable_web_page_preview', true),
      headers := jsonb_build_object('Content-Type', 'application/json'));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.crm_edu_bot_send(text, text[]) from public, anon, authenticated;

create or replace function public.crm_fmt(n numeric) returns text language sql immutable as $$ select replace(to_char(round(coalesce(n, 0)), 'FM999G999G999G990'), ',', ' ') $$;
create or replace function public.crm_pct(a numeric, b numeric) returns int language sql immutable as $$ select case when coalesce(b, 0) = 0 then 0 else round(coalesce(a, 0) * 100 / b)::int end $$;
create or replace function public.crm_delta(a numeric, b numeric) returns text language sql immutable as $$
  select case when coalesce(b, 0) = 0 then '' when a >= b then ' (▲' || public.crm_pct(a - b, b) || '%)' else ' (▼' || public.crm_pct(b - a, b) || '%)' end $$;

-- 📊 MOLIYA: strategik kunlik hisobot
create or replace function public.crm_fin_report_text()
returns text language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  td date := (now() at time zone 'Asia/Tashkent')::date;
  yd date := td - case when extract(dow from td) = 1 then 2 else 1 end;           -- oldingi ish kuni
  nd date := td + case when extract(dow from td) = 6 then 2 else 1 end;           -- keyingi ish kuni
  t0 timestamptz := td::timestamp at time zone 'Asia/Tashkent';
  y0 timestamptz := yd::timestamp at time zone 'Asia/Tashkent';
  w0 timestamptz := (td - 7)::timestamp at time zone 'Asia/Tashkent';
  ms date := date_trunc('month', td)::date;
  mend date := (date_trunc('month', td) + interval '1 month - 1 day')::date;
  mon text[] := array['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
  tot numeric; cnt int; ytot numeric; avg7 numeric; goal numeric; pgoal numeric; ppl text;
  pdue int; pdue_s numeric; pkept int; pkept_s numeric; pbroken int; ndue int; ndue_s numeric;
  calls int; cstud int; dcnt int; dsum numeric; late_c int; late_s numeric; heavy_c int; soon int;
  mcol numeric; wp int; wr int; fc numeric;
  dl jsonb := (select value->'deadline' from public.crm_settings where key = 'debtDayGoal');
  dl_date date; dl_pct numeric; dl_base numeric; owed numeric; need numeric; wd int; perday numeric; closed numeric; eta int; el int; pace numeric; epaid int; eypaid int;
  s_goal text := ''; plan text := ''; verdict text; ri int := 0;
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  select coalesce(sum(amount), 0), count(*) into tot, cnt from crm_edu_payments where created_at >= t0;
  select coalesce(sum(amount), 0) into ytot from crm_edu_payments where created_at >= y0 and created_at < y0 + interval '1 day';
  select coalesce(sum(amount), 0) / 6.0 into avg7 from crm_edu_payments where created_at >= w0 and created_at < t0;
  select coalesce(max(team_goal), 0), coalesce(max(person_goal), 0), coalesce(max(late_cnt), 0), coalesce(max(late_sum), 0), coalesce(max(heavy_cnt), 0)
    into goal, pgoal, late_c, late_s, heavy_c from crm_debt_daily where day = td and branch_id = '';
  select string_agg('   • ' || coalesce(by_name, '—') || ': ' || crm_fmt(s) || ' · ' || n || ' ta'
      || case when pgoal > 0 then ' · ' || crm_pct(s, pgoal) || '%' || case when s >= pgoal then ' ✅' else '' end else '' end, E'\n' order by s desc)
    into ppl from (select by_name, sum(amount) s, count(*) n from crm_edu_payments where created_at >= t0 group by by_name) x;
  select count(*) filter (where due_date = td), coalesce(sum(amount) filter (where due_date = td), 0),
         count(*) filter (where kept_at >= t0), coalesce(sum(coalesce(paid_amount, amount)) filter (where kept_at >= t0), 0),
         count(*) filter (where status = 'broken' and due_date = yd),
         count(*) filter (where due_date = nd and status not in ('kept', 'broken', 'cancelled')), coalesce(sum(amount) filter (where due_date = nd and status not in ('kept', 'broken', 'cancelled')), 0)
    into pdue, pdue_s, pkept, pkept_s, pbroken, ndue, ndue_s from crm_edu_promises;
  select count(*), count(distinct student_id) into calls, cstud from crm_debt_calls where day = td;
  select count(*), coalesce(-sum((data->>'balance')::numeric), 0) into dcnt, dsum from crm_edu_students
    where data->>'_state' = 'active' and coalesce(data->'_branch'->>'id', '') <> '62e3d02744add00a582f1c27' and (data->>'balance')::numeric < 0;
  select count(*) into soon from crm_edu_soon_zero(5);
  select count(*) filter (where (data->>'lastPaidAt')::date = td), count(*) filter (where (data->>'lastPaidAt')::date = yd) into epaid, eypaid from crm_edu_students where data->>'lastPaidAt' is not null;
  select coalesce(sum(amount), 0) into mcol from crm_edu_payments where created_at >= (ms::timestamp at time zone 'Asia/Tashkent');
  select greatest(1, count(*)) into wp from generate_series(ms, td, interval '1 day') d where extract(dow from d) <> 0;
  select count(*) into wr from generate_series(td + 1, mend, interval '1 day') d where extract(dow from d) <> 0;
  fc := mcol + mcol / wp * wr;

  -- 🏁 Strategik maqsad (masalan 20-dekabrgacha 90%)
  dl_date := nullif(dl->>'date', '')::date; dl_pct := coalesce(nullif(dl->>'pct', '')::numeric, 90); dl_base := nullif(dl->'base'->>'', '')::numeric;
  if dl_date is not null and dl_date >= td and dl_base > 0 then
    select coalesce(sum(m.must_pay), 0) into owed from crm_edu_must m where coalesce(m.branch_id, '') <> '62e3d02744add00a582f1c27';
    select count(*) into wd from generate_series(td + 1, dl_date, interval '1 day') d where extract(dow from d) <> 0;
    closed := greatest(0, dl_base - owed) * 100 / dl_base;
    need := greatest(0, owed - (1 - dl_pct / 100) * dl_base);
    perday := need / greatest(1, wd);
    select greatest(1, count(*)) into el from generate_series(coalesce(nullif(dl->>'at', '')::timestamptz at time zone 'Asia/Tashkent', td::timestamp)::date, td, interval '1 day') d where extract(dow from d) <> 0;
    pace := greatest(avg7, greatest(0, dl_base - owed) / el);
    eta := case when pace > 0 then ceil(need / pace)::int end;
    verdict := case when need <= 0 then '🏆 Maqsadga yetildi!'
      when pace >= perday then '🟢 Sur’at yetarli — ' || coalesce(eta, 0) || ' ish kunida yetamiz'
      when pace >= perday * 0.8 then '🟡 Biroz orqada — kuniga +' || crm_fmt(perday - pace) || ' qo‘shish kerak'
      else '🔴 ORQADA — joriy sur’atda ' || coalesce(eta::text, '∞') || ' ish kuni kerak, bizda ' || wd || ' kun. Kuniga +' || crm_fmt(perday - pace) || ' kerak' end;
    s_goal := E'\n\n🏁 STRATEGIK MAQSAD: ' || extract(day from dl_date)::int || '-' || mon[extract(month from dl_date)::int] || 'gacha ' || dl_pct::int || '%'
      || E'\n   ' || repeat('▓', least(10, floor(closed / 10)::int)) || repeat('░', 10 - least(10, floor(closed / 10)::int)) || ' ' || round(closed, 1) || '% yopildi'
      || E'\n   Qoldi: ' || crm_fmt(need) || ' · ' || wd || ' ish kuni'
      || E'\n   Kerakli sur’at: ' || crm_fmt(perday) || '/kun · haqiqiy: ' || crm_fmt(pace) || '/kun'
      || E'\n   ' || verdict;
  end if;

  -- 🎯 Ertangi reja
  ri := ri + 1; plan := plan || E'\n' || ri || ') Kamida ' || crm_fmt(greatest(coalesce(perday, 0), goal)) || ' yig‘ish' || case when perday > 0 then ' (' || dl_pct::int || '% sur’ati)' else '' end;
  if ndue > 0 then ri := ri + 1; plan := plan || E'\n' || ri || ') Muddati keladigan ' || ndue || ' ta va’da (' || crm_fmt(ndue_s) || ') — ertalab 10:00 gacha eslatish'; end if;
  if pbroken > 0 then ri := ri + 1; plan := plan || E'\n' || ri || ') Buzilgan ' || pbroken || ' ta va’da — yangi aniq sana olish'; end if;
  if late_c > 0 then ri := ri + 1; plan := plan || E'\n' || ri || ') Kechikkan ' || late_c || ' ta (' || crm_fmt(late_s) || ') — birinchi navbatda qo‘ng‘iroq'; end if;
  if soon > 0 then ri := ri + 1; plan := plan || E'\n' || ri || ') 5 kunda balansi tugaydigan ' || soon || ' ta — oldindan ogohlantirish'; end if;

  return '📊 MOLIYA · ' || extract(day from td)::int || '-' || mon[extract(month from td)::int] || ' kun yakuni'
    || s_goal
    || E'\n\n💰 BUGUN: Edutizimda ' || epaid || ' ta o‘quvchi to‘ladi' || crm_delta(epaid, eypaid)
    || E'\n   CRM orqali yopildi: ' || crm_fmt(tot) || ' so‘m · ' || cnt || ' ta'
    || case when goal > 0 then E'\n   🎯 Kunlik maqsad ' || crm_fmt(goal) || ' — ' || crm_pct(tot, goal) || '%' || case when tot >= goal then ' ✅' else ' (yana ' || crm_fmt(goal - tot) || ')' end else '' end
    || E'\n   Kecha: ' || eypaid || ' ta o‘quvchi · CRM ' || crm_fmt(ytot)
    || E'\n\n👥 JAMOA' || coalesce(E'\n' || ppl, E'\n   CRM orqali to‘lov yopilmadi')
    || E'\n   📞 Qo‘ng‘iroq: ' || calls || ' ta (' || cstud || ' o‘quvchi)'
    || E'\n\n🤝 VA’DALAR: bugun ' || pdue || ' ta (' || crm_fmt(pdue_s) || ') · bajarildi ' || pkept || ' ta (' || crm_fmt(pkept_s) || ') · kecha buzildi ' || pbroken
    || E'\n\n⚠️ RISKLAR'
    || E'\n   🔴 Qarzdor: ' || dcnt || ' ta · ' || crm_fmt(dsum) || ' so‘m'
    || E'\n   ⏰ Kechikkan: ' || late_c || ' ta · ' || crm_fmt(late_s) || case when heavy_c > 0 then ' · og‘ir ' || heavy_c || ' ta' else '' end
    || E'\n   🔔 5 kunda balansi tugaydi: ' || soon || ' ta'
    || E'\n\n📈 OY (CRM orqali): yig‘ildi ' || crm_fmt(mcol) || ' · prognoz ' || crm_fmt(fc) || ' · o‘rtacha ' || crm_fmt(mcol / wp) || '/kun'
    || E'\n\n🎯 ERTANGI REJA (' || extract(day from nd)::int || '-' || mon[extract(month from nd)::int] || ')' || plan;
end $function$;

-- 📞 CALL CRM: strategik kunlik hisobot
create or replace function public.crm_call_report_text()
returns text language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare
  td date := (now() at time zone 'Asia/Tashkent')::date;
  yd date := td - case when extract(dow from td) = 1 then 2 else 1 end;
  nd date := td + case when extract(dow from td) = 6 then 2 else 1 end;
  t0 timestamptz := td::timestamp at time zone 'Asia/Tashkent';
  t1 timestamptz := t0 + interval '1 day';
  y0 timestamptz := yd::timestamp at time zone 'Asia/Tashkent';
  w0 timestamptz := (td - 7)::timestamp at time zone 'Asia/Tashkent';
  n0 timestamptz := nd::timestamp at time zone 'Asia/Tashkent';
  m0 timestamptz := date_trunc('month', td)::timestamp at time zone 'Asia/Tashkent';
  mon text[] := array['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
  T record; Y record; W record; O record; M record; ppl text; tw int; rec text := ''; ri int := 0;
  gg jsonb := (select value from public.crm_settings where key = 'callGrowGoal'); g_done int; g_rem int; g_days int; g_el int; g_show numeric; g_conv numeric; g_pace numeric; g_per numeric; g_txt text := '';
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  select count(*) filter (where k <> 'bonus') n, count(*) filter (where k in ('talk','trial','came','no')) talk, count(*) filter (where k = 'noans') noans,
         count(*) filter (where k = 'trial') trial, coalesce(sum(xp), 0) xp,
         sum((qc->>'total')::numeric) filter (where (qc->>'talk')::boolean) q, sum((qc->>'score')::numeric) filter (where (qc->>'talk')::boolean) qs
    into T from crm_call_log where at >= t0 and at < t1;
  select count(*) filter (where k <> 'bonus') n, count(*) filter (where k = 'trial') trial into Y from crm_call_log where at >= y0 and at < y0 + interval '1 day';
  select count(*) filter (where k <> 'bonus') / 6.0 n, count(*) filter (where k = 'trial') / 6.0 trial into W from crm_call_log where at >= w0 and at < t0;
  select string_agg('   • ' || op || ': 📞' || n || ' · ko‘tardi ' || crm_pct(talk, n) || '% · 🎓' || trial || ' (' || crm_pct(trial, talk) || '%) · ⭐' || xp
      || case when q > 0 then ' · 🧪' || crm_pct(qs, q) || '%' else '' end || case when nq > 0 then ' · ⚠️ ' || nq || ' ta savolsiz' else '' end, E'\n' order by trial desc, n desc)
    into ppl from (
      select op, count(*) filter (where k <> 'bonus') n, count(*) filter (where k in ('talk','trial','came','no')) talk,
             count(*) filter (where k = 'trial') trial, coalesce(sum(xp), 0) xp,
             sum((qc->>'total')::numeric) filter (where (qc->>'talk')::boolean) q, sum((qc->>'score')::numeric) filter (where (qc->>'talk')::boolean) qs, count(*) filter (where k in ('talk','trial','came','no') and qc is null) nq
      from crm_call_log where at >= t0 and at < t1 and op is not null group by op) x;
  select count(*) filter (where trial_at >= t0 and trial_at < t1) today,
         count(*) filter (where trial_at >= t0 and trial_at < t1 and status in ('came','enrolled')) came,
         count(*) filter (where trial_at >= t0 and trial_at < t1 and status = 'no_show') noshow,
         count(*) filter (where trial_at >= t0 and trial_at < t1 and status = 'new') pend,
         count(*) filter (where updated_at >= t0 and status = 'enrolled') enr
    into O from crm_call_orders;
  select count(*) filter (where created_at >= m0) booked, count(*) filter (where trial_at >= m0 and trial_at < t1 and status in ('came','enrolled')) came,
         count(*) filter (where trial_at >= m0 and trial_at < t1 and status = 'no_show') noshow, count(*) filter (where status = 'enrolled' and updated_at >= m0) enr
    into M from crm_call_orders;
  select count(*) into tw from crm_call_orders where trial_at >= n0 and trial_at < n0 + interval '1 day' and status = 'new';
  if gg ? 'date' and not coalesce((gg->>'off')::boolean, false) and (gg->>'date')::date >= td then
    select count(*) into g_done from crm_call_orders where status = 'enrolled' and updated_at >= ((gg->>'from')::date::timestamp at time zone 'Asia/Tashkent');
    g_rem := greatest(0, (gg->>'n')::int - g_done);
    select greatest(1, count(*)) into g_days from generate_series(td, (gg->>'date')::date, interval '1 day') d where extract(dow from d) <> 0;
    select greatest(1, count(*)) into g_el from generate_series((gg->>'from')::date, td, interval '1 day') d where extract(dow from d) <> 0;
    select case when count(*) >= 5 then greatest(0.15, count(*) filter (where status in ('came','enrolled'))::numeric / count(*)) else 0.6 end into g_show
      from crm_call_orders where trial_at < t0 and trial_at > now() - interval '60 days' and status <> 'cancelled';
    select case when count(*) filter (where status in ('came','enrolled')) >= 3 then least(1, greatest(0.15, count(*) filter (where status = 'enrolled')::numeric / count(*) filter (where status in ('came','enrolled')))) else 0.5 end into g_conv
      from crm_call_orders where created_at > now() - interval '60 days';
    g_per := g_rem::numeric / g_days; g_pace := g_done::numeric / g_el;
    g_txt := E'\n\n🏁 STRATEGIK MAQSAD: ' || extract(day from (gg->>'date')::date)::int || '-' || mon[extract(month from (gg->>'date')::date)::int] || 'gacha +' || (gg->>'n') || ' o‘quvchi'
      || E'\n   ' || repeat('▓', least(10, g_done * 10 / greatest(1, (gg->>'n')::int))) || repeat('░', 10 - least(10, g_done * 10 / greatest(1, (gg->>'n')::int))) || ' ' || g_done || '/' || (gg->>'n') || ' · qoldi ' || g_rem || ' · ' || g_days || ' ish kuni'
      || E'\n   Kuniga kerak: 🎓' || round(g_per, 1) || ' o‘quvchi = ✅' || round(g_per / g_conv, 1) || ' kelishi = 📝' || round(g_per / g_conv / g_show, 1) || ' sinovga yozish'
      || E'\n   Voronka: kelish ' || round(g_show * 100) || '% · o‘qishga ' || round(g_conv * 100) || '% · sur’at ' || round(g_pace, 1) || '/kun'
      || E'\n   ' || case when g_rem = 0 then '🏆 Maqsadga yetildi!' when g_pace >= g_per then '🟢 Reja bo‘yicha' when g_pace >= g_per * 0.8 then '🟡 Biroz orqada' else '🔴 ORQADA — kuniga +' || round(g_per - g_pace, 1) || ' o‘quvchi qo‘shish kerak' end;
    if g_rem > 0 then ri := ri + 1; rec := rec || E'\n' || ri || ') 🏁 Maqsad uchun ertaga kamida ' || ceil(g_per / g_conv / g_show) || ' ta sinovga yozish va ' || ceil(g_per) || ' ta o‘qishga yozilish'; end if;
  end if;

  if T.n > 0 and crm_pct(T.talk, T.n) < 40 then ri := ri + 1; rec := rec || E'\n' || ri || ') 📵 Ko‘tarish past (' || crm_pct(T.talk, T.n) || '%) — qo‘ng‘iroqlarni 17:00–20:00 ga suring, ko‘tarmaganlarni qayta tering'; end if;
  if T.talk > 0 and crm_pct(T.trial, T.talk) < 25 then ri := ri + 1; rec := rec || E'\n' || ri || ') 🗣 Sinovga yozish past (' || crm_pct(T.trial, T.talk) || '%) — skriptdagi e’tiroz javoblari va vaucher taklifini kuchaytiring'; end if;
  if T.q > 0 and crm_pct(T.qs, T.q) < 70 then ri := ri + 1; rec := rec || E'\n' || ri || ') 🧪 Skript sifati ' || crm_pct(T.qs, T.q) || '% — 1–2 yozuvni birga tinglab tahlil qiling'; end if;
  if O.noshow > 0 or O.pend > 0 then ri := ri + 1; rec := rec || E'\n' || ri || ') 🙈 Bugun kelmagan ' || (O.noshow + O.pend) || ' ta — ertaga qayta yozib, yangi vaqt bering'; end if;
  if tw > 0 then ri := ri + 1; rec := rec || E'\n' || ri || ') 🔔 Ertangi ' || tw || ' ta sinov — bugun kechqurun va ertalab eslatma'; end if;
  if T.n < W.n * 0.8 then ri := ri + 1; rec := rec || E'\n' || ri || ') 📉 Qo‘ng‘iroq hajmi o‘rtachadan past — ertaga kamida ' || ceil(W.n) || ' ta'; end if;
  if ri = 0 then rec := E'\n✅ Ko‘rsatkichlar yaxshi — sur’atni ushlab turing'; end if;

  return '📞 CALL CRM · ' || extract(day from td)::int || '-' || mon[extract(month from td)::int] || ' kun yakuni'
    || g_txt
    || E'\n\n🔻 VORONKA (bugun)'
    || E'\n   📞 Qo‘ng‘iroq: ' || T.n || crm_delta(T.n, W.n)
    || E'\n   🗣 Ko‘tardi/gaplashdi: ' || T.talk || ' (' || crm_pct(T.talk, T.n) || '%) · ko‘tarmadi ' || T.noans
    || E'\n   🎓 Sinovga yozildi: ' || T.trial || ' (' || crm_pct(T.trial, T.talk) || '%)'
    || E'\n   🏫 Sinovga keldi: ' || O.came || '/' || O.today || ' (' || crm_pct(O.came, O.today) || '%)'
    || E'\n   🎉 O‘qishga yozildi: ' || O.enr
    || E'\n   Kecha: 📞' || Y.n || ' · 🎓' || Y.trial || ' · 7 kun o‘rtacha: 📞' || round(W.n) || ' · 🎓' || round(W.trial, 1)
    || case when T.q > 0 then E'\n   🧪 Skript sifati: ' || crm_pct(T.qs, T.q) || '%' else '' end
    || E'\n\n👥 OPERATORLAR' || coalesce(E'\n' || ppl, E'\n   Bugun qo‘ng‘iroq bo‘lmadi')
    || E'\n\n📅 OY BO‘YICHA: sinovga yozildi ' || M.booked || ' · keldi ' || M.came || ' · kelmadi ' || M.noshow || ' · o‘qishga ' || M.enr
    || ' · konversiya ' || crm_pct(M.enr, M.came) || '%'
    || E'\n\n🎯 ERTANGI REJA (' || extract(day from nd)::int || '-' || mon[extract(month from nd)::int] || ')'
    || E'\n   Sinov darslari: ' || tw || ' ta' || rec;
end $function$;

create or replace function public.crm_fin_daily_report()
returns bigint language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  return public.crm_edu_bot_send(public.crm_fin_report_text(), array['director','finance','service']);
end $$;

create or replace function public.crm_call_daily_report()
returns bigint language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  return public.crm_edu_bot_send(public.crm_call_report_text(), array['director']);
end $$;

revoke all on function public.crm_fin_report_text(), public.crm_call_report_text(), public.crm_call_daily_report() from public, anon;

select cron.unschedule('crm-fin-daily-report');
select cron.schedule('crm-reports-1900', '0 14 * * 1-6', 'select public.crm_fin_daily_report(); select public.crm_call_daily_report();');
