-- =========================================================
-- 🏢 Korporativ mutolaa: tashkilotlar xodimlari uchun kitobxonlik dasturi
-- (taklif kodi, bo'limlar, jamoaviy marafonlar, rahbarga analitika)
-- =========================================================
create table if not exists public.ka_orgs (
  id bigserial primary key,
  name text not null,
  kind text not null default 'korxona' check (kind in ('korxona','davlat','maktab','oliygoh','bank','boshqa')),
  inn text, contact_name text, phone text,
  seats int not null default 50 check (seats > 0),
  valid_until date,
  join_code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)),
  departments text[] not null default '{}',
  goal_min int not null default 15 check (goal_min between 5 and 240),
  manager_member_id bigint references public.ka_members(id) on delete set null,
  premium boolean not null default true,
  active boolean not null default true,
  report_month text,
  note text,
  created_at timestamptz not null default now()
);

alter table public.ka_members
  add column if not exists org_id bigint references public.ka_orgs(id) on delete set null,
  add column if not exists org_dept text,
  add column if not exists org_joined_at timestamptz;
create index if not exists ka_members_org_idx on public.ka_members(org_id) where org_id is not null;

create table if not exists public.ka_org_challenges (
  id bigserial primary key,
  org_id bigint references public.ka_orgs(id) on delete cascade, -- null = barcha tashkilotlar uchun
  title text not null,
  description text,
  book_ids bigint[] not null default '{}',
  goal_min int not null default 300 check (goal_min > 0),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  prize text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.ka_orgs enable row level security;
alter table public.ka_org_challenges enable row level security;
drop policy if exists ka_orgs_sel on public.ka_orgs;
create policy ka_orgs_sel on public.ka_orgs for select to authenticated using (public.ka_is(array['admin','moderator','kassir']));
drop policy if exists ka_orgs_all on public.ka_orgs;
create policy ka_orgs_all on public.ka_orgs for all to authenticated using (public.ka_is(array['admin','moderator'])) with check (public.ka_is(array['admin','moderator']));
drop policy if exists ka_orgch_sel on public.ka_org_challenges;
create policy ka_orgch_sel on public.ka_org_challenges for select to authenticated using (public.ka_is(array['admin','moderator','kassir']));
drop policy if exists ka_orgch_all on public.ka_org_challenges;
create policy ka_orgch_all on public.ka_org_challenges for all to authenticated using (public.ka_is(array['admin','moderator'])) with check (public.ka_is(array['admin','moderator']));

-- Xodimlar kesimida davr statistikasi (security invoker: RLS amal qiladi; edge funksiyalar service_role bilan chaqiradi)
create or replace function public.ka_org_stats(p_org bigint, p_from date, p_to date)
returns table (member_id bigint, full_name text, dept text, joined_at timestamptz, minutes int, days int, finished int, tests int, last_day date)
language sql stable security invoker set search_path = public as $$
  select m.id, m.full_name, m.org_dept, m.org_joined_at,
    coalesce((select round(sum(d.seconds) / 60.0)::int from ka_reading_days d where d.member_id = m.id and d.day between p_from and p_to), 0),
    coalesce((select count(*)::int from ka_reading_days d where d.member_id = m.id and d.day between p_from and p_to and d.seconds >= 60), 0),
    coalesce((select count(*)::int from ka_reading r where r.member_id = m.id and r.status = 'finished' and (r.finished_at at time zone 'Asia/Tashkent')::date between p_from and p_to), 0),
    coalesce((select count(*)::int from ka_completions c where c.member_id = m.id and c.kind = 'book' and (c.created_at at time zone 'Asia/Tashkent')::date between p_from and p_to), 0),
    (select max(d.day) from ka_reading_days d where d.member_id = m.id and d.seconds >= 60)
  from ka_members m
  where m.org_id = p_org and m.status <> 'blocked'
$$;
revoke all on function public.ka_org_stats(bigint, date, date) from public, anon;
grant execute on function public.ka_org_stats(bigint, date, date) to authenticated, service_role;

-- Tashkilotlar reytingi (davr bo'yicha, xodim boshiga o'rtacha daqiqa)
create or replace function public.ka_org_board(p_from date, p_to date)
returns table (org_id bigint, name text, kind text, members int, active int, minutes int, avg_min numeric, finished int)
language sql stable security invoker set search_path = public as $$
  with m as (select id, org_id from ka_members where org_id is not null and status <> 'blocked'),
  d as (select m.org_id, m.id, sum(x.seconds) s from m join ka_reading_days x on x.member_id = m.id and x.day between p_from and p_to group by 1, 2),
  f as (select m.org_id, count(*) n from m join ka_reading r on r.member_id = m.id and r.status = 'finished' and (r.finished_at at time zone 'Asia/Tashkent')::date between p_from and p_to group by 1)
  select o.id, o.name, o.kind,
    (select count(*)::int from m where m.org_id = o.id),
    (select count(*)::int from d where d.org_id = o.id and d.s >= 60),
    coalesce((select round(sum(d.s) / 60.0)::int from d where d.org_id = o.id), 0),
    round(coalesce((select sum(d.s) / 60.0 from d where d.org_id = o.id), 0) / greatest(1, (select count(*) from m where m.org_id = o.id)), 1),
    coalesce((select f.n::int from f where f.org_id = o.id), 0)
  from ka_orgs o where o.active
  order by 7 desc, 6 desc
$$;
revoke all on function public.ka_org_board(date, date) from public, anon;
grant execute on function public.ka_org_board(date, date) to authenticated, service_role;
