-- Arenda (ijara) to'lovlari: har oy belgilangan sanagacha (sozlama finRent)
create table if not exists public.crm_fin_rent (
  id bigserial primary key,
  month text not null,                 -- 'YYYY-MM' — qaysi oy uchun
  amount numeric not null,             -- to'langan summa (sozlamadagi valyutada)
  currency text not null default 'USD',
  amount_uzs numeric,                  -- ixtiyoriy: so'mdagi qiymati
  paid_on date not null,
  method text,                         -- naqd / karta / bank
  note text,
  by_tg bigint,
  by_name text,
  created_at timestamptz not null default now()
);
create index if not exists crm_fin_rent_month on public.crm_fin_rent (month);
alter table public.crm_fin_rent enable row level security;
