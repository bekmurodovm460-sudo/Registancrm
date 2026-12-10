-- Oy oxirigacha qolgan darslar summasi (pay_plan: 1 dars narxi × qolgan dars kunlari, bugun ham kiradi).
-- "Dekabr oxirigacha to'lashi kerak" = qarz + shu summa - (musbat balans).
create or replace function public.crm_edu_month_left()
returns table(student_id text, left_sum bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  td date := (now() at time zone 'Asia/Tashkent')::date;
  me date := (date_trunc('month', (now() at time zone 'Asia/Tashkent')) + interval '1 month - 1 day')::date;
begin
  if coalesce(public.crm_role(), '') not in ('admin', 'finance') then return; end if;
  return query
  select p.student_id, coalesce(sum((g->>'price')::numeric), 0)::bigint
  from public.crm_edu_pay_plan p
  cross join lateral jsonb_array_elements(p.groups) g
  cross join lateral generate_series(td, me, interval '1 day') d
  where coalesce(nullif(g->>'price', '')::numeric, 0) > 0
    and (g->'days') @> to_jsonb((extract(dow from d)::int + 1))
    and (g->>'endsAt' is null or d::date <= left(g->>'endsAt', 10)::date)
  group by p.student_id;
end $$;
revoke all on function public.crm_edu_month_left() from public, anon;
grant execute on function public.crm_edu_month_left() to authenticated;
