-- Call CRM buyurtmasi -> Edutizim (sinov darsiga yozish) natijasi
alter table public.crm_call_orders
  add column if not exists edu_order_id text,
  add column if not exists edu_student_id text,
  add column if not exists edu_pushed_at timestamptz,
  add column if not exists edu_error text;
