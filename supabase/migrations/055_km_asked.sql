-- Kids Mock: ikkinchi fan ustoziga "darajani belgilang" so'rovi qachon va kim tomonidan yuborilgani
-- (endi avtomatik emas — ro'yxatga olgan ustoz/menejer "📨 Ustozga yuborish" tugmasini bosadi)
alter table public.crm_mock_registrations add column if not exists asked jsonb not null default '{}'::jsonb;

-- Menejerlar (bot adminlari, Markaz botidagi top/senior/director) ham ro'yxatga oladi:
-- qaysi Kids ustozi ro'yxati bilan ishlayotgani shu yerda turadi
create table if not exists public.crm_km_managers (
  tg_id bigint primary key,
  acting_teacher text,
  acting_name text,
  session text,
  updated_at timestamptz not null default now()
);
alter table public.crm_km_managers enable row level security;
