-- Kids Mock: ota-onaga imtihon vaqti/xonasi SMS'i (Edutizim orqali) — qachon yuborilgani va xato
alter table public.crm_mock_registrations add column if not exists sms_at timestamptz;
alter table public.crm_mock_registrations add column if not exists sms_err text;
