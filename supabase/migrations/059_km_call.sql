-- Kids Mock: operator qo'ng'irog'i natijasi (confirm: 'Boraman' = keladi, 'Bora olmayman' = kela olmaydi) — kim va qachon belgiladi
alter table public.crm_mock_registrations
  add column if not exists called_at timestamptz,
  add column if not exists called_by text,
  add column if not exists confirmed_at timestamptz;
