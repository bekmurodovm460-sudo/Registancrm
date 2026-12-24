-- 🏆 Ustoz reytingi: oyda belgilangan darslar soni (guruh + kun) — davomat nusxasidan (crm_att_log)
create or replace function public.crm_kpi_lessons(p_from date, p_to date)
returns table(teacher_id text, lessons int) language sql stable security definer set search_path = public as $$
  select teacher_id, count(distinct (group_id, day))::int
  from public.crm_att_log
  where day between p_from and p_to and teacher_id is not null
  group by teacher_id;
$$;
revoke execute on function public.crm_kpi_lessons(date, date) from public, anon, authenticated;
