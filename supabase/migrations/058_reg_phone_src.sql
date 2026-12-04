-- Kids Mock arizasi: ota-ona ustunidagi raqam manbai — 'parent' (Edutizim ota-ona), 'student' (ota-ona raqami yo'q → o'quvchi raqami), 'manual' (qo'lda)
alter table public.crm_mock_registrations add column if not exists phone_src text;
