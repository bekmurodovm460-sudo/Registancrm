-- 011: Arxiv (a'zolar, murabbiylar, tariflar). Ma'lumot o'chmaydi, faqat yashiriladi.
-- Tartib: 011 ni 010 dan OLDIN qo'llang (010 dagi ko'rinish archived ustuniga tayanadi).
alter table gym_members  add column if not exists archived boolean not null default false;
alter table gym_trainers add column if not exists archived boolean not null default false;
alter table gym_plans    add column if not exists archived boolean not null default false;

create or replace view gym_members_v with (security_invoker = true) as
 SELECT m.id, m.name, m.phone, m.tg_id, m.birth, m.note, m.qr_code, m.trainer_id, m.created_at,
    s.plan_name, s.start_date, s.end_date, s.visits_left,
    CASE WHEN s.id IS NULL THEN 'yangi'::text
         WHEN s.end_date >= gym_today() AND (s.visits_left IS NULL OR s.visits_left > 0) THEN 'faol'::text
         ELSE 'tugagan'::text END AS status,
    (SELECT max(v.at) FROM gym_visits v WHERE v.member_id = m.id) AS last_visit,
    m.archived
   FROM gym_members m
   LEFT JOIN LATERAL (SELECT x.id, x.member_id, x.plan_id, x.plan_name, x.start_date, x.end_date, x.visits_left, x.price, x.notified, x.created_at
           FROM gym_subs x WHERE x.member_id = m.id ORDER BY (x.end_date >= gym_today()) DESC, x.end_date DESC LIMIT 1) s ON true;

-- arxivdagi a'zo zalga kira olmaydi
create or replace function gym_checkin(p_member bigint default null, p_qr text default null, p_src text default 'crm') returns json
language plpgsql security definer set search_path = public as $$
declare m gym_members; sub gym_subs; left_ int;
begin
  perform gym_guard();
  select * into m from gym_members where (p_member is not null and id = p_member) or (p_qr is not null and qr_code = p_qr);
  if not found then return json_build_object('ok', false, 'error', 'A''zo topilmadi'); end if;
  if m.archived then return json_build_object('ok', false, 'name', m.name, 'error', 'A''zo arxivda'); end if;
  select * into sub from gym_subs where member_id = m.id and end_date >= gym_today() and (visits_left is null or visits_left > 0)
    order by end_date desc limit 1;
  if not found then return json_build_object('ok', false, 'name', m.name, 'error', 'Faol abonement yo''q yoki muddati tugagan'); end if;
  begin
    insert into gym_visits(member_id, src) values (m.id, p_src);
  exception when unique_violation then
    return json_build_object('ok', false, 'name', m.name, 'error', 'Bugun allaqachon qayd etilgan');
  end;
  if sub.visits_left is not null then
    update gym_subs set visits_left = visits_left - 1 where id = sub.id returning visits_left into left_;
  end if;
  return json_build_object('ok', true, 'name', m.name, 'end', sub.end_date, 'visits_left', left_);
end $$;
