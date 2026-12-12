-- ⚔️ Duelga chaqirish: moliyachi raqibini chaqiradi → raqib qabul qiladi → taymerli jang yoki 🏁 poyga (birinchi bo'lib N)
-- O'lchov: 🤝 va'da (bir o'quvchi bir marta), 📞 qo'ng'iroq natijasi, 💰 haqiqiy pul (crm_fin_duel, soatlik).
-- G'olibga +40 XP (crm_fin_events.kind='duel'), kuniga ko'pi bilan 1 marta. Jadvalni faqat RPC'lar o'qiydi/yozadi.
create table if not exists public.crm_fin_challenges (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  a text not null,
  b text not null,
  metric text not null check (metric in ('money', 'prom', 'call')),
  mode text not null check (mode in ('time', 'race')),
  minutes int not null default 0,
  target numeric,
  status text not null default 'pending' check (status in ('pending', 'active', 'declined', 'cancelled', 'done', 'expired')),
  starts_at timestamptz,
  ends_at timestamptz,
  a_base numeric not null default 0,
  b_base numeric not null default 0,
  a_score numeric,
  b_score numeric,
  winner text,
  answered_at timestamptz,
  done_at timestamptz
);
create index if not exists crm_fin_challenges_created_idx on public.crm_fin_challenges (created_at desc);
alter table public.crm_fin_challenges enable row level security;

create or replace function public.crm_fin_ch_me()
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce(nullif(p.full_name, ''), 'Moliyachi') from crm_profiles p where p.id = auth.uid() and p.role = 'finance';
$$;
revoke all on function public.crm_fin_ch_me() from public, anon, authenticated;

-- Bitta o'yinchining oynadagi natijasi (money: crm_fin_duel bugungi hisobi − boshlanishdagi qiymat)
create or replace function public.crm_fin_ch_score(p_metric text, p_who text, p_from timestamptz, p_to timestamptz, p_money jsonb, p_base numeric)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select case p_metric
    when 'prom' then (select count(distinct p.student_id) from crm_edu_promises p where p.by_name = p_who and p.created_at >= p_from and p.created_at < p_to)::numeric
    when 'call' then (select count(*) from crm_debt_calls c where c.by_name = p_who and c.created_at >= p_from and c.created_at < p_to)::numeric
    else greatest(0, coalesce((p_money->>p_who)::numeric, 0) - coalesce(p_base, 0)) end;
$$;
revoke all on function public.crm_fin_ch_score(text, text, timestamptz, timestamptz, jsonb, numeric) from public, anon, authenticated;

-- 🏁 Poyga: N-chi natijaga qachon yetgan (va'da/qo'ng'iroq uchun aniq vaqt; pul uchun null)
create or replace function public.crm_fin_ch_reached(p_metric text, p_who text, p_from timestamptz, p_to timestamptz, p_n int)
returns timestamptz language sql stable security definer set search_path to 'public' as $$
  select case p_metric
    when 'prom' then (select t from (select min(p.created_at) t from crm_edu_promises p where p.by_name = p_who and p.created_at >= p_from and p.created_at < p_to group by p.student_id) x order by t offset greatest(p_n - 1, 0) limit 1)
    when 'call' then (select c.created_at from crm_debt_calls c where c.by_name = p_who and c.created_at >= p_from and c.created_at < p_to order by c.created_at offset greatest(p_n - 1, 0) limit 1)
  end;
$$;
revoke all on function public.crm_fin_ch_reached(text, text, timestamptz, timestamptz, int) from public, anon, authenticated;

create or replace function public.crm_fin_ch_create(p_rival text, p_metric text, p_mode text, p_minutes int default 0, p_target numeric default null)
returns bigint language plpgsql security definer set search_path to 'public' as $$
declare me text := public.crm_fin_ch_me(); id bigint;
  t0 timestamptz := ((now() at time zone 'Asia/Tashkent')::date)::timestamp at time zone 'Asia/Tashkent';
begin
  if me is null then raise exception 'Duelga faqat moliyachi chaqira oladi'; end if;
  if p_rival is null or p_rival = me or not exists (select 1 from crm_profiles p where p.role = 'finance' and coalesce(nullif(p.full_name, ''), 'Moliyachi') = p_rival) then raise exception 'Raqib topilmadi'; end if;
  if p_metric not in ('money', 'prom', 'call') or p_mode not in ('time', 'race') then raise exception 'Noto‘g‘ri tanlov'; end if;
  if p_mode = 'time' and coalesce(p_minutes, 0) not in (0, 30, 60, 120, 240) then raise exception 'Vaqtni tanlang'; end if;
  if p_mode = 'time' and p_metric = 'money' and coalesce(p_minutes, 0) between 1 and 119 then raise exception 'Pul soatlik yangilanadi — kamida 2 soat yoki kun oxirigacha tanlang'; end if;
  if p_mode = 'race' and (p_target is null or p_target <= 0 or p_target > case p_metric when 'money' then 50000000 when 'call' then 200 else 50 end) then raise exception 'Marrani tanlang'; end if;
  if exists (select 1 from crm_fin_challenges c where c.status in ('pending', 'active') and ((c.a = me and c.b = p_rival) or (c.a = p_rival and c.b = me))) then raise exception 'Sizlar o‘rtasida duel allaqachon bor'; end if;
  if (select count(*) from crm_fin_challenges c where c.a = me and c.created_at >= t0) >= 6 then raise exception 'Bugun yetarlicha chaqirdingiz — ertaga davom etamiz'; end if;
  insert into crm_fin_challenges(a, b, metric, mode, minutes, target) values (me, p_rival, p_metric, p_mode, case when p_mode = 'time' then coalesce(p_minutes, 0) else 0 end, case when p_mode = 'race' then p_target end)
  returning crm_fin_challenges.id into id;
  return id;
end $$;
revoke all on function public.crm_fin_ch_create(text, text, text, int, numeric) from public, anon;
grant execute on function public.crm_fin_ch_create(text, text, text, int, numeric) to authenticated;

create or replace function public.crm_fin_ch_answer(p_id bigint, p_accept boolean)
returns text language plpgsql security definer set search_path to 'public' as $$
declare me text := public.crm_fin_ch_me(); c crm_fin_challenges; g jsonb; td date := (now() at time zone 'Asia/Tashkent')::date; eod timestamptz;
begin
  select * into c from crm_fin_challenges where id = p_id for update;
  if c.id is null or me is null or (c.b <> me and not (c.a = me and not p_accept)) then raise exception 'Ruxsat yo‘q'; end if;
  if c.status <> 'pending' then return c.status; end if;
  if c.created_at < now() - interval '4 hours' or (c.created_at at time zone 'Asia/Tashkent')::date <> td then
    update crm_fin_challenges set status = 'expired', answered_at = now() where id = p_id; return 'expired'; end if;
  if not p_accept then update crm_fin_challenges set status = case when c.a = me then 'cancelled' else 'declined' end, answered_at = now() where id = p_id; return 'declined'; end if;
  -- kun oxiri: 20:00 (keyin bo'lsa 23:59)
  eod := (td::timestamp + interval '20 hours') at time zone 'Asia/Tashkent';
  if now() > eod - interval '15 minutes' then eod := (td::timestamp + interval '23 hours 59 minutes') at time zone 'Asia/Tashkent'; end if;
  if c.metric = 'money' then select jsonb_object_agg(d.who, d.got_today) into g from public.crm_fin_duel() d; end if;
  update crm_fin_challenges set status = 'active', answered_at = now(), starts_at = now(),
    ends_at = case when c.mode = 'time' and c.minutes > 0 then least(now() + make_interval(mins => c.minutes), (td::timestamp + interval '23 hours 59 minutes') at time zone 'Asia/Tashkent') else eod end,
    a_base = coalesce((g->>c.a)::numeric, 0), b_base = coalesce((g->>c.b)::numeric, 0)
  where id = p_id;
  return 'active';
end $$;
revoke all on function public.crm_fin_ch_answer(bigint, boolean) from public, anon;
grant execute on function public.crm_fin_ch_answer(bigint, boolean) to authenticated;

-- Ro'yxat + jonli hisob + tugaganlarini yakunlash (g'olibga +40 XP, kuniga 1 marta)
create or replace function public.crm_fin_ch_list()
returns table(id bigint, created_at timestamptz, a text, b text, metric text, mode text, minutes int, target numeric, status text,
              starts_at timestamptz, ends_at timestamptz, a_score numeric, b_score numeric, winner text, server_now timestamptz)
language plpgsql security definer set search_path to 'public' as $$
declare r crm_fin_challenges; g jsonb; sa numeric; sb numeric; up timestamptz; ta timestamptz; tb timestamptz; w text; fin boolean;
  td date := (now() at time zone 'Asia/Tashkent')::date;
begin
  if coalesce(public.crm_role(), '') not in ('admin', 'finance') then return; end if;
  update crm_fin_challenges c set status = 'expired', answered_at = now()
    where c.status = 'pending' and (c.created_at < now() - interval '4 hours' or (c.created_at at time zone 'Asia/Tashkent')::date <> td);
  if exists (select 1 from crm_fin_challenges c where c.status = 'active' and c.metric = 'money') then
    select jsonb_object_agg(d.who, d.got_today) into g from public.crm_fin_duel() d;
  end if;
  for r in select * from crm_fin_challenges c where c.status = 'active' for update loop
    up := least(now(), r.ends_at);
    sa := public.crm_fin_ch_score(r.metric, r.a, r.starts_at, up, g, r.a_base);
    sb := public.crm_fin_ch_score(r.metric, r.b, r.starts_at, up, g, r.b_base);
    fin := now() >= r.ends_at; w := null;
    if r.mode = 'race' and (sa >= r.target or sb >= r.target) then
      fin := true;
      if sa >= r.target and sb >= r.target then
        ta := public.crm_fin_ch_reached(r.metric, r.a, r.starts_at, up, r.target::int);
        tb := public.crm_fin_ch_reached(r.metric, r.b, r.starts_at, up, r.target::int);
        w := case when ta is not null and tb is not null then case when ta <= tb then r.a else r.b end when sa > sb then r.a when sb > sa then r.b end;
      else w := case when sa >= r.target then r.a else r.b end; end if;
    elsif fin then w := case when sa > sb then r.a when sb > sa then r.b end;
    end if;
    if fin then
      update crm_fin_challenges c set status = 'done', done_at = now(), a_score = sa, b_score = sb, winner = w where c.id = r.id;
      if w is not null then
        insert into crm_fin_events(who, kind, xp, meta, day) values (w, 'duel', 40, jsonb_build_object('key', 'ch-' || td, 'ch', r.id), td) on conflict do nothing;
      end if;
    else
      update crm_fin_challenges c set a_score = sa, b_score = sb where c.id = r.id;
    end if;
  end loop;
  return query select c.id, c.created_at, c.a, c.b, c.metric, c.mode, c.minutes, c.target, c.status, c.starts_at, c.ends_at, c.a_score, c.b_score, c.winner, now()
    from crm_fin_challenges c where c.created_at >= now() - interval '3 days' or c.status in ('pending', 'active')
    order by c.created_at desc limit 30;
end $$;
revoke all on function public.crm_fin_ch_list() from public, anon;
grant execute on function public.crm_fin_ch_list() to authenticated;
