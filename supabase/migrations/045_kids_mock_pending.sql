-- Kids Mock: ustoz ro'yxatga olgan ariza ikkala fan darajasi belgilanguncha
-- "Daraja kutilmoqda" holatida turadi va CRM'da ko'rinmaydi (bot service role bilan ishlaydi).
drop policy if exists crm_mock_registrations_select on public.crm_mock_registrations;
create policy crm_mock_registrations_select on public.crm_mock_registrations
  for select to authenticated
  using (
    (select crm_role()) = any (array['admin', 'operator', 'teacher'])
    and status is distinct from 'Daraja kutilmoqda'
  );
