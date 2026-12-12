-- 🔍 Aktiv o'quvchilar orasidan qidiruv: ism (apostrofsiz ham), guruh, o'quvchi/ota-ona telefoni
-- Faqat admin va moliyachi; moliyachiga Imperial filiali ko'rinmaydi. Natijada parol/izoh yo'q.
create or replace function public.crm_student_search(p_q text)
returns table(id text, full_name text, phone text, groups text, state text, balance numeric, branch_id text, branch_name text)
language sql stable security definer set search_path = public as $$
  with q as (
    select lower(translate(coalesce(p_q, ''), 'ʻʼ‘’''`ʹ', '')) as t, regexp_replace(coalesce(p_q, ''), '\D', '', 'g') as dg, (select public.crm_role()) as r
  ), w as (
    select array_remove(regexp_split_to_array(trim(q.t), '\s+'), '') as words from q
  )
  select s.id, s.full_name, s.phone, s.groups, s.data->>'_state', nullif(s.data->>'balance', '')::numeric,
         s.data->'_branch'->>'id', s.data->'_branch'->>'name'
  from public.crm_edu_students s, q, w
  where q.r in ('admin', 'finance')
    and (length(trim(q.t)) >= 2 or length(q.dg) >= 3)
    and s.data->>'_state' = 'active'
    and not (q.r = 'finance' and coalesce(s.data->'_branch'->>'id', '') = '62e3d02744add00a582f1c27')
    and (
      (length(q.dg) >= 3 and (
        coalesce(s.phone_digits, '') like '%' || q.dg || '%'
        or regexp_replace(coalesce(s.data->>'phoneNumber', ''), '\D', '', 'g') like '%' || q.dg || '%'
        or regexp_replace(coalesce(s.data->'parent'->>'fatherPhoneNumber', ''), '\D', '', 'g') like '%' || q.dg || '%'
        or regexp_replace(coalesce(s.data->'parent'->>'motherPhoneNumber', ''), '\D', '', 'g') like '%' || q.dg || '%'))
      or (cardinality(w.words) > 0 and not exists (
        select 1 from unnest(w.words) x
        where lower(translate(coalesce(s.full_name, '') || ' ' || coalesce(s.groups, ''), 'ʻʼ‘’''`ʹ', '')) not like '%' || x || '%'))
    )
  order by s.full_name
  limit 30
$$;
revoke all on function public.crm_student_search(text) from public, anon;
grant execute on function public.crm_student_search(text) to authenticated;
