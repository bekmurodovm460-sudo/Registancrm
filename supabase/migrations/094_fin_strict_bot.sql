-- 🔒 Qattiq rejim: 08:30 shaxsiy reja, 13:00/16:00 ogohlantirish (markaz boti), 19:00 hisobotda va'da/fakt
create or replace function public.crm_fin_people()
returns table(who text, tg_id text, owed numeric, perday numeric, got numeric, promised bigint, days int, need_all numeric, closed numeric, dl_date date, dl_pct numeric)
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  td date := (now() at time zone 'Asia/Tashkent')::date;
  t0 timestamptz := td::timestamp at time zone 'Asia/Tashkent';
  dl jsonb := (select value->'deadline' from crm_settings where key = 'debtDayGoal');
  v_date date; v_pct numeric; v_base numeric; v_owed numeric; v_need numeric; v_days int;
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  v_date := nullif(dl->>'date', '')::date; v_pct := coalesce(nullif(dl->>'pct', '')::numeric, 90); v_base := nullif(dl->'base'->>'', '')::numeric;
  if v_date is null or v_date < td or coalesce(v_base, 0) <= 0 then return; end if;
  select coalesce(sum(m.must_pay), 0) into v_owed from crm_edu_must m where coalesce(m.branch_id, '') <> '62e3d02744add00a582f1c27';
  v_need := greatest(0, v_owed - (1 - v_pct / 100) * v_base);
  select greatest(1, count(*)) into v_days from generate_series(td, v_date, interval '1 day') d where extract(dow from d) <> 0;
  return query
  select p.full_name::text,
    (select b.tg_id::text from crm_edu_bot_users b where coalesce(p.edu_phone, '') <> '' and right(regexp_replace(coalesce(b.phone, ''), '\D', '', 'g'), 9) = right(regexp_replace(p.edu_phone, '\D', '', 'g'), 9) limit 1),
    o.owed, case when v_owed > 0 then v_need * o.owed / v_owed / v_days else 0 end,
    (select coalesce(sum(amount), 0) from crm_edu_payments x where x.by_name = p.full_name and x.created_at >= t0),
    (select c.amount from crm_fin_commit c where c.day = td and c.who = p.full_name),
    v_days, v_need, greatest(0, v_base - v_owed) * 100 / v_base, v_date, v_pct
  from crm_profiles p
  cross join lateral (select coalesce(sum(m.must_pay), 0) owed from crm_debt_assign a join crm_edu_must m on m.student_id = a.student_id where a.who = p.full_name and coalesce(m.branch_id, '') <> '62e3d02744add00a582f1c27') o
  where p.role = 'finance';
end $$;
revoke all on function public.crm_fin_people() from public, anon, authenticated;

create or replace function public.crm_fin_strict_tick(p_kind text, p_dry boolean default false)
returns text language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  tok text; r record; msg text; top text; boss text := ''; out text := ''; pct int; thr numeric;
  mon text[] := array['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
  ytd date := (now() at time zone 'Asia/Tashkent')::date - case when extract(dow from (now() at time zone 'Asia/Tashkent')::date) = 1 then 2 else 1 end;
  ycommit bigint; ygot numeric;
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  select value into tok from crm_secrets where key = 'edu_bot_token';
  thr := case p_kind when 'warn13' then 0.3 when 'warn16' then 0.6 else 0 end;
  for r in select * from crm_fin_people() loop
    pct := crm_pct(r.got, r.perday);
    if p_kind = 'morning' then
      select string_agg('   • ' || coalesce(s.full_name, m.student_id) || ' — ' || crm_fmt(m.must_pay), E'\n' order by m.must_pay desc) into top
        from (select m.* from crm_debt_assign a join crm_edu_must m on m.student_id = a.student_id where a.who = r.who and m.must_pay > 0 order by m.must_pay desc limit 5) m
        left join crm_edu_students s on s.id = m.student_id;
      select c.amount into ycommit from crm_fin_commit c where c.day = ytd and c.who = r.who;
      select coalesce(sum(amount), 0) into ygot from crm_edu_payments x where x.by_name = r.who
        and x.created_at >= (ytd::timestamp at time zone 'Asia/Tashkent') and x.created_at < ((ytd + 1)::timestamp at time zone 'Asia/Tashkent');
      msg := '☀️ ' || r.who || E' — bugungi reja\n\n🏁 ' || extract(day from r.dl_date)::int || '-' || mon[extract(month from r.dl_date)::int] || 'gacha ' || r.dl_pct::int || '% · hozir ' || round(r.closed, 1) || '% · ' || r.days || ' ish kuni'
        || E'\n🎯 Bugun SIZNING ulushingiz: ' || crm_fmt(r.perday) || ' so‘m'
        || E'\n📊 Kecha: va’da ' || coalesce(crm_fmt(ycommit), '—') || ' → fakt ' || crm_fmt(ygot) || case when ycommit > 0 then ' (' || crm_pct(ygot, ycommit) || '%)' else '' end
        || coalesce(E'\n\n💰 Eng katta 5 ta:\n' || top, '')
        || E'\n\n🔒 CRM’ga kirib bugungi va’dangizni tasdiqlang.';
    elsif r.got < r.perday * thr then
      msg := '⚠️ ' || r.who || ' · ' || case p_kind when 'warn13' then '13:00' else '16:00' end || E' — ORQADA\n\n💰 Bugun: ' || crm_fmt(r.got) || ' / ' || crm_fmt(r.perday) || ' (' || pct || '%)'
        || coalesce(E'\n✍️ Ertalabki va’dangiz: ' || crm_fmt(r.promised), E'\n✍️ Bugungi va’da tasdiqlanmagan!')
        || E'\n🎯 Kun oxirigacha yana ' || crm_fmt(r.perday - r.got) || ' kerak.';
      boss := boss || E'\n• ' || r.who || ': ' || crm_fmt(r.got) || ' / ' || crm_fmt(r.perday) || ' (' || pct || '%)' || case when r.promised is null then ' · va’da yo‘q' else '' end;
    else msg := null; end if;
    if msg is not null then
      out := out || E'\n---\n' || coalesce(r.tg_id, '(tg yo‘q)') || E'\n' || msg;
      if not p_dry and tok is not null and r.tg_id is not null then
        perform net.http_post(url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
          body := jsonb_build_object('chat_id', r.tg_id, 'text', msg), headers := jsonb_build_object('Content-Type', 'application/json'));
      end if;
    end if;
  end loop;
  if boss <> '' then
    msg := '⚠️ Moliya · ' || case p_kind when 'warn13' then '13:00' else '16:00' end || E' — orqada qolganlar:' || boss;
    out := out || E'\n--- DIREKTOR\n' || msg;
    if not p_dry then perform crm_edu_bot_send(msg, array['director']); end if;
  end if;
  return out;
end $$;
revoke all on function public.crm_fin_strict_tick(text, boolean) from public, anon, authenticated;

select cron.schedule('crm-fin-strict-0830', '30 3 * * 1-6', $c$select public.crm_fin_strict_tick('morning')$c$);
select cron.schedule('crm-fin-strict-1300', '0 8 * * 1-6', $c$select public.crm_fin_strict_tick('warn13')$c$);
select cron.schedule('crm-fin-strict-1600', '0 11 * * 1-6', $c$select public.crm_fin_strict_tick('warn16')$c$);

-- 095: Edutizimdagi to'lovlar ham sanalsin — ertalabki "to'lanishi kerak" snapshot, kun davomida kamaygani = yig'ilgan
create table if not exists public.crm_fin_owed_snap (day date not null, who text not null, owed numeric not null, at timestamptz default now(), primary key (day, who));
alter table public.crm_fin_owed_snap enable row level security;
create policy crm_fin_owed_snap_select on public.crm_fin_owed_snap for select to authenticated using ((select public.crm_role()) = any (array['admin', 'finance']));
-- crm_fin_people.got = greatest(CRM to'lovlari, snapshot.owed - hozirgi owed); tick('morning') snapshot yozadi;
-- crm_fin_my_got() — UI uchun; crm_fin_report_text() ga "VA'DA → FAKT" bloki (bazada pg_get_functiondef+replace bilan qo'llangan)
create or replace function public.crm_fin_my_got()
returns numeric language plpgsql security definer set search_path to 'public' as $$
declare me text := (select full_name from crm_profiles where id = auth.uid()); td date := (now() at time zone 'Asia/Tashkent')::date; s numeric; o numeric;
begin
  if coalesce(public.crm_role(), '') not in ('admin', 'finance') or me is null then return null; end if;
  select owed into s from crm_fin_owed_snap where day = td and who = me; if s is null then return null; end if;
  select coalesce(sum(m.must_pay), 0) into o from crm_debt_assign a join crm_edu_must m on m.student_id = a.student_id where a.who = me and coalesce(m.branch_id, '') <> '62e3d02744add00a582f1c27';
  return greatest(0, s - o);
end $$;
grant execute on function public.crm_fin_my_got() to authenticated;
