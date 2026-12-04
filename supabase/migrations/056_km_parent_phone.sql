-- Kids Mock: arizada ota-ona raqami (phone) va o'quvchi raqami alohida
-- phone — faqat ota-ona raqami (CRM, eslatmalar, SMS, avto-qo'ng'iroq shu raqamga)
alter table public.crm_mock_registrations add column if not exists student_phone text;
alter table public.crm_mock_registrations add column if not exists parent_name text;

-- Eski arizalarni Edutizim'dan to'ldirish (ona raqami ustun, bo'lmasa ota)
with src as (
  select r.id,
         case when length(regexp_replace(coalesce(s.phone, ''), '\D', '', 'g')) >= 9
              then '+998' || right(regexp_replace(s.phone, '\D', '', 'g'), 9) end as sp,
         (select '+998' || right(regexp_replace(p, '\D', '', 'g'), 9)
            from unnest(array[s.data->'parent'->>'motherPhoneNumber', s.data->'parent'->>'fatherPhoneNumber']) with ordinality as u(p, o)
           where length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) >= 9 order by o limit 1) as pp,
         coalesce(nullif(trim(s.data->'parent'->>'motherName'), ''), nullif(trim(s.data->'parent'->>'fatherName'), '')) as pn
    from public.crm_mock_registrations r
    join public.crm_edu_students s on s.id = r.edu_student_id
)
update public.crm_mock_registrations r
   set student_phone = coalesce(r.student_phone, src.sp),
       parent_name = coalesce(r.parent_name, src.pn),
       phone = case
         when src.pp is not null and (r.phone is null or r.phone = '' or right(regexp_replace(r.phone, '\D', '', 'g'), 9) = right(coalesce(src.sp, ''), 9)) then src.pp
         when src.pp is null and src.sp is not null and right(regexp_replace(coalesce(r.phone, ''), '\D', '', 'g'), 9) = right(src.sp, 9) then null
         else r.phone end
  from src
 where src.id = r.id;
