-- 🤝 Duel 2.0: haqiqiy yig'ilgan pul (Edutizim bo'yicha) + kunlik olingan va'dalar
-- Har ish kuni 08:28 da biriktirilgan o'quvchilarning "to'lanishi kerak" va balansi suratga olinadi.
-- Kun davomida "to'lanishi kerak" kamaygan VA balansi oshgan (pul tushgan) o'quvchi — ertalab kimga biriktirilgan bo'lsa, o'shaning hisobiga.
-- Shu sabab yangi biriktirilgan qarzdor, chegirma yoki guruhdan chiqish duelni buzmaydi.
create table if not exists public.crm_fin_must_snap (
  day date not null,
  student_id text not null,
  who text not null,
  must_pay bigint not null,
  balance bigint not null,
  at timestamptz not null default now(),
  primary key (day, student_id)
);
alter table public.crm_fin_must_snap enable row level security;
-- siyosat yo'q: jadvalni faqat SECURITY DEFINER funksiyalar o'qiydi

create or replace function public.crm_fin_must_snap_take()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare td date := (now() at time zone 'Asia/Tashkent')::date; n int;
begin
  if coalesce(public.crm_role(), '') <> 'admin' and session_user not in ('postgres', 'supabase_admin') then raise exception 'faqat admin'; end if;
  insert into crm_fin_must_snap(day, student_id, who, must_pay, balance)
  select td, a.student_id, a.who, m.must_pay, m.balance
  from crm_debt_assign a join crm_edu_must m on m.student_id = a.student_id
  where coalesce(m.branch_id, '') <> '62e3d02744add00a582f1c27'
  on conflict do nothing;
  get diagnostics n = row_count;
  delete from crm_fin_must_snap where day < td - 70;
  return n;
end $$;
revoke all on function public.crm_fin_must_snap_take() from public, anon, authenticated;

select cron.unschedule('crm-fin-must-snap') where exists (select 1 from cron.job where jobname = 'crm-fin-must-snap');
select cron.schedule('crm-fin-must-snap', '28 3 * * 1-6', $c$select public.crm_fin_must_snap_take()$c$);

-- Duel ma'lumoti: har moliyachi uchun bugun / kecha (oldingi ish kuni) / shu hafta — pul va va'dalar.
-- Pul: o'quvchi surati bo'lgan kun — o'quvchi bo'yicha; bo'lmasa — xodim surati (crm_fin_owed_snap); CRM to'lovi kattaroq bo'lsa — o'shani.
-- Va'da: shu kuni CRM'da kim va'da olgan bo'lsa (bir o'quvchi bir marta sanaladi). Telefon va tg_id qaytarilmaydi.
create or replace function public.crm_fin_duel()
returns table(who text, got_today numeric, got_yday numeric, got_week numeric, n_today int,
              prom_today int, prom_yday int, prom_week int, commit_today bigint, days jsonb, upd timestamptz, src text)
language plpgsql stable security definer set search_path to 'public' as $$
declare
  td date := (now() at time zone 'Asia/Tashkent')::date;
  yd date := td - case when extract(dow from td - 1) = 0 then 2 else 1 end;
  ws date := date_trunc('week', td)::date;
  d0 date := least(date_trunc('week', td)::date, td - case when extract(dow from td - 1) = 0 then 2 else 1 end);
  t0 timestamptz := d0::timestamp at time zone 'Asia/Tashkent';
begin
  if coalesce(public.crm_role(), '') not in ('admin', 'finance') then return; end if;
  return query
  with staff as (
    select coalesce(nullif(p.full_name, ''), 'Moliyachi')::text nm, p.created_at ca from crm_profiles p where p.role = 'finance'),
  dd as (
    select g::date d from generate_series(d0, td, interval '1 day') g where extract(dow from g) <> 0 or g::date = td),
  sdays as (select distinct s.day from crm_fin_must_snap s where s.day >= d0),
  ps as (
    select x.d, s.who sw, s.must_pay m0, s.balance b0,
      case when nx.day is not null then nx.must_pay when x.d = td and n.nd is null then cm.must_pay end m1,
      case when nx.day is not null then nx.balance when x.d = td and n.nd is null then cm.balance end b1
    from dd x
    join crm_fin_must_snap s on s.day = x.d
    left join lateral (select min(y.day) nd from sdays y where y.day > x.d) n on true
    left join crm_fin_must_snap nx on nx.day = n.nd and nx.student_id = s.student_id
    left join crm_edu_must cm on cm.student_id = s.student_id),
  pg as (
    select ps.d, ps.sw, sum(case when ps.b1 > ps.b0 and ps.m0 > ps.m1 then ps.m0 - ps.m1 else 0 end)::numeric got,
      count(*) filter (where ps.b1 > ps.b0 and ps.m0 > ps.m1)::int n
    from ps where ps.m1 is not null group by ps.d, ps.sw),
  sg as (
    select x.d, o.who sw, greatest(0, o.owed - coalesce(o2.owed, case when x.d = td then cur.owed end))::numeric got
    from dd x
    join crm_fin_owed_snap o on o.day = x.d
    left join lateral (select min(y.day) nd from crm_fin_owed_snap y where y.day > x.d and y.who = o.who) n on true
    left join crm_fin_owed_snap o2 on o2.day = n.nd and o2.who = o.who
    left join lateral (select coalesce(sum(m.must_pay), 0)::numeric owed from crm_debt_assign a join crm_edu_must m on m.student_id = a.student_id
                       where a.who = o.who and coalesce(m.branch_id, '') <> '62e3d02744add00a582f1c27') cur on true
    where not exists (select 1 from sdays z where z.day = x.d) and (n.nd is not null or x.d = td)),
  cp as (
    select (x.created_at at time zone 'Asia/Tashkent')::date d, x.by_name sw, sum(x.amount)::numeric amt, count(*)::int n
    from crm_edu_payments x where x.created_at >= t0 group by 1, 2),
  pr as (
    select (p.created_at at time zone 'Asia/Tashkent')::date d, p.by_name sw, count(distinct p.student_id)::int n
    from crm_edu_promises p where p.created_at >= t0 group by 1, 2),
  pd as (
    select s.nm sw, x.d,
      greatest(coalesce(pg.got, sg.got, 0), coalesce(cp.amt, 0)) got,
      greatest(coalesce(pg.n, 0), coalesce(cp.n, 0)) n,
      coalesce(pr.n, 0) prom
    from staff s cross join dd x
    left join pg on pg.d = x.d and pg.sw = s.nm
    left join sg on sg.d = x.d and sg.sw = s.nm
    left join cp on cp.d = x.d and cp.sw = s.nm
    left join pr on pr.d = x.d and pr.sw = s.nm)
  select s.nm,
    coalesce(max(pd.got) filter (where pd.d = td), 0),
    coalesce(max(pd.got) filter (where pd.d = yd), 0),
    coalesce(sum(pd.got) filter (where pd.d >= ws), 0),
    coalesce(max(pd.n) filter (where pd.d = td), 0)::int,
    coalesce(max(pd.prom) filter (where pd.d = td), 0)::int,
    coalesce(max(pd.prom) filter (where pd.d = yd), 0)::int,
    coalesce(sum(pd.prom) filter (where pd.d >= ws), 0)::int,
    (select c.amount from crm_fin_commit c where c.day = td and c.who = s.nm),
    coalesce(jsonb_agg(jsonb_build_object('d', pd.d, 'got', pd.got, 'prom', pd.prom) order by pd.d) filter (where pd.d >= ws), '[]'::jsonb),
    (select max(m.at) from crm_edu_must m),
    case when exists (select 1 from sdays z where z.day = td) then 'student'
         when exists (select 1 from crm_fin_owed_snap o where o.day = td) then 'staff' else 'crm' end
  from staff s left join pd on pd.sw = s.nm
  group by s.nm, s.ca order by s.ca;
end $$;
revoke all on function public.crm_fin_duel() from public, anon;
grant execute on function public.crm_fin_duel() to authenticated;
