-- Maktab o'quvchilari (crm_students) ↔ Edutizim o'quvchilari (crm_edu_students).
-- Bog'lash: 1) telefon (o'quvchi/ota/ona, oxirgi 9 raqam) yoki
--           2) familiya + ism (otasining ismisiz, tartibsiz) — Edutizim'da yagona bo'lsa.
-- Faqat o'qish: hech narsa yozmaydi.

create or replace function public.crm_name_key2(n text)
returns text language sql immutable as $$
  select array_to_string(array(
    select w from unnest((string_to_array(
      regexp_replace(translate(lower(coalesce(n, '')), 'ʻʼ‘’`''ʹ', ''), '[^a-zа-яёўқғҳ ]', '', 'g'), ' '))[1:2]) w
    where w <> '' order by w), ' ')
$$;

create or replace function public.crm_school_edu_links()
returns table (
  crm_id text, edu_id text, edu_name text, edu_state text, groups text,
  balance numeric, match text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce((select public.crm_role()), '') not in ('admin', 'operator') then
    raise exception 'forbidden';
  end if;
  return query
  with sp as (
    select s.id::text sid, right(regexp_replace(v, '\D', '', 'g'), 9) p
    from crm_students s,
      lateral (values (s.data->>'phone'), (s.data->>'studentPhone'),
                      (s.data->>'fatherPhone'), (s.data->>'motherPhone')) x(v)
    where v is not null
  ), ep as (
    select e.id::text eid, right(regexp_replace(v, '\D', '', 'g'), 9) p
    from crm_edu_students e,
      lateral (values (e.phone_digits), (e.data->'parent'->>'motherPhoneNumber'),
                      (e.data->'parent'->>'fatherPhoneNumber')) x(v)
    where v is not null
  ), by_phone as (
    select distinct on (sp.sid) sp.sid, ep.eid, 'phone'::text m
    from sp join ep on ep.p = sp.p and length(sp.p) = 9
    order by sp.sid, ep.eid
  ), ek as (
    select e.id::text eid, public.crm_name_key2(e.full_name) k from crm_edu_students e
  ), eu as (
    select k, min(eid) eid from ek where position(' ' in k) > 0 group by k having count(*) = 1
  ), by_name as (
    select s.id::text sid, eu.eid, 'name'::text m
    from crm_students s join eu on eu.k = public.crm_name_key2(s.data->>'fullName')
    where not exists (select 1 from by_phone b where b.sid = s.id::text)
  ), l as (select * from by_phone union all select * from by_name)
  select l.sid, l.eid, e.full_name,
    coalesce(e.data->>'_state', ''),
    coalesce(e.groups, ''),
    nullif(e.data->>'balance', '')::numeric,
    l.m
  from l join crm_edu_students e on e.id::text = l.eid;
end $$;

revoke all on function public.crm_school_edu_links() from public, anon;
grant execute on function public.crm_school_edu_links() to authenticated;
