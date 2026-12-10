-- 🔔 Erta ogohlantirish: balansi yaqin kunlarda tugaydigan aktiv o'quvchilar (pay_plan bo'yicha, ertadan boshlab)
create or replace function public.crm_edu_soon_zero(p_days int default 5)
returns table(student_id text, zero_day date, need bigint)
language plpgsql stable security definer set search_path = public as $$
declare td date := (now() at time zone 'Asia/Tashkent')::date;
begin
  if coalesce(public.crm_role(), '') not in ('admin', 'finance') and session_user not in ('postgres', 'supabase_admin') then return; end if;
  return query
  with st as (
    select s.id, coalesce(m.balance, nullif(s.data->>'balance', '')::numeric, 0) bal
    from public.crm_edu_students s left join public.crm_edu_must m on m.student_id = s.id
    where s.data->>'_state' = 'active' and coalesce(s.data->'_branch'->>'id', '') <> '62e3d02744add00a582f1c27'
  ), ch as (
    select p.student_id, d::date as day, sum((g->>'price')::numeric) amt
    from public.crm_edu_pay_plan p
    cross join lateral jsonb_array_elements(p.groups) g
    cross join lateral generate_series(td + 1, td + greatest(1, least(p_days, 14)), interval '1 day') d
    where coalesce(nullif(g->>'price', '')::numeric, 0) > 0
      and (g->'days') @> to_jsonb((extract(dow from d)::int + 1))
      and (g->>'endsAt' is null or d::date <= left(g->>'endsAt', 10)::date)
    group by 1, 2
  ), cum as (
    select ch.student_id, ch.day, sum(ch.amt) over (partition by ch.student_id order by ch.day) c,
           sum(ch.amt) over (partition by ch.student_id) tot
    from ch
  )
  select st.id, min(cum.day), greatest(0, max(cum.tot) - max(st.bal))::bigint
  from st join cum on cum.student_id = st.id
  where st.bal >= 0 and cum.c > st.bal
  group by st.id;
end $$;
revoke all on function public.crm_edu_soon_zero(int) from public, anon;
grant execute on function public.crm_edu_soon_zero(int) to authenticated;

-- 📩 Shaxsiy SMS jurnali: yozish faqat server (edutizim-sync, service role) orqali
drop policy if exists crm_debt_sms_insert on public.crm_debt_sms;
alter table public.crm_debt_sms add column if not exists kind text;

-- 📊 Kunlik Telegram hisobot (19:00, dushanba–shanba) — faqat admin chatiga
create or replace function public.crm_fin_daily_report()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare
  td date := (now() at time zone 'Asia/Tashkent')::date;
  t0 timestamptz := (td::timestamp at time zone 'Asia/Tashkent');
  tok text; chat text; msg text; tot numeric; cnt int; goal numeric; ppl text;
  pdue int; pkept int; pbroken int; calls int; dcnt int; dsum numeric; soon int;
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
  msg := '📊 Moliya · ' || extract(day from td)::int || '-' || mon[extract(month from td)::int] || E'\n\n'
    || '💰 Bugun yig‘ildi: ' || replace(to_char(tot, f), ',', ' ') || ' so‘m (' || cnt || ' ta to‘lov)'
    || case when goal > 0 then E'\n🎯 Maqsad: ' || replace(to_char(goal, f), ',', ' ') || ' — ' || round(tot * 100 / goal) || '%' || case when tot >= goal then ' ✅' else '' end else '' end
    || coalesce(E'\n\n' || ppl, E'\n\nCRM orqali to‘lov yopilmadi')
    || E'\n\n🤝 Va’dalar: bugun muddati ' || pdue || ' ta · bajarildi ' || pkept || ' · kecha buzildi ' || pbroken
    || E'\n📞 Qo‘ng‘iroq natijalari: ' || calls
    || E'\n🔴 Qarzdorlar: ' || dcnt || ' ta · ' || replace(to_char(dsum, f), ',', ' ') || ' so‘m'
    || E'\n🔔 5 kunda balansi tugaydi: ' || soon || ' ta';
  return net.http_post(
    url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
    body := jsonb_build_object('chat_id', chat, 'text', msg, 'disable_web_page_preview', true),
    headers := jsonb_build_object('Content-Type', 'application/json'));
end $$;
revoke all on function public.crm_fin_daily_report() from public, anon;
grant execute on function public.crm_fin_daily_report() to authenticated;
select cron.unschedule('crm-fin-daily-report') where exists (select 1 from cron.job where jobname = 'crm-fin-daily-report');
select cron.schedule('crm-fin-daily-report', '3 14 * * 1-6', $$select public.crm_fin_daily_report()$$);
