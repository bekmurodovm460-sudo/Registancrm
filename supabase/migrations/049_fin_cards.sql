-- To'lov kartochkalari (oylik to'lov PDF): Edutizim "To'lanishi kerak" surati, har o'quvchi × filial
create table if not exists public.crm_fin_cards (
  student_id text not null,
  branch_id text not null,
  branch_name text,
  name text,
  groups text,
  lessons int,
  left_amount numeric,
  balance numeric,
  must_pay numeric,
  at timestamptz not null default now(),
  primary key (student_id, branch_id)
);
alter table public.crm_fin_cards enable row level security;
