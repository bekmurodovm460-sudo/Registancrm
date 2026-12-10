-- 👥 Moliyachi qarzdorlarni guruh / ustoz kesimida ko'rishi uchun guruhlarni o'qiy oladi (faqat o'qish)
drop policy if exists crm_edu_groups_select on public.crm_edu_groups;
create policy crm_edu_groups_select on public.crm_edu_groups for select to authenticated
  using ((select public.crm_role()) in ('admin','operator','teacher','finance'));
