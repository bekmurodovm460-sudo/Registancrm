-- Dars jadvali: guruh turi qoidasi (rahbariyat belgilaydi), ustoz bo'yicha.
-- Guruh boshlanish soati split_hour dan oldin bo'lsa — morning, keyin — afternoon (masalan: Kids / Katta guruh).
-- Bot va PDF darajani "<tur> · <ustoz kiritgan daraja>" ko'rinishida chiqaradi; ustoz yozuvi o'zgarmaydi.
create table if not exists public.crm_dj_level_rules (
  teacher_id text primary key,          -- Edutizim employee id
  teacher_name text,
  morning text,
  afternoon text,
  split_hour int not null default 13,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.crm_dj_level_rules enable row level security;
