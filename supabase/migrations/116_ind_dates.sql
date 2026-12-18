-- 116: 👤 Individual — o'qishni boshlash sanasi va oyma-oy to'lov muddati.
-- To'lov muddati = start_date + (to'lovlar oylari yig'indisi). Har to'lov o'z "months" qiymatini saqlaydi
-- (to'lov paytidagi amount ÷ monthly_price), shuning uchun narx keyin o'zgarsa ham eski muddat siljimaydi.
alter table public.crm_ind_students add column if not exists start_date date;
update public.crm_ind_students set start_date = (created_at at time zone 'Asia/Tashkent')::date where start_date is null;
alter table public.crm_ind_students alter column start_date set default ((now() at time zone 'Asia/Tashkent')::date);
alter table public.crm_ind_students alter column start_date set not null;

alter table public.crm_ind_payments add column if not exists months numeric;
update public.crm_ind_payments p set months = round(p.amount / s.monthly_price, 4)
  from public.crm_ind_students s where s.id = p.student_id and p.months is null and s.monthly_price > 0;

create or replace view public.crm_ind_balance with (security_invoker = true) as
select s.id as student_id,
  coalesce((select sum(p.amount) from public.crm_ind_payments p where p.student_id = s.id and p.cancelled_at is null), 0) as paid,
  coalesce((select sum(l.charge) from public.crm_ind_lessons l where l.student_id = s.id and l.cancelled_at is null), 0) as charged,
  coalesce((select count(*) from public.crm_ind_lessons l where l.student_id = s.id and l.cancelled_at is null), 0)::int as lessons,
  (select max(l.lesson_date) from public.crm_ind_lessons l where l.student_id = s.id and l.cancelled_at is null) as last_lesson,
  (select max(p.paid_at) from public.crm_ind_payments p where p.student_id = s.id and p.cancelled_at is null) as last_paid,
  coalesce((select sum(p.months) from public.crm_ind_payments p where p.student_id = s.id and p.cancelled_at is null), 0) as months
from public.crm_ind_students s;
revoke all on public.crm_ind_balance from anon, authenticated;
