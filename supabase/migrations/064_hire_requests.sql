-- Markaz boti: "🧑‍💼 Yangi xodim so'rovi" — Google Form ("Jamoaga yangi qabul qilingan xodim ma'lumotlari") ga yuborilgan arizalar nusxasi
create table if not exists crm_edu_hire_requests (
  id bigserial primary key,
  by_tg bigint,
  by_name text,
  data jsonb not null default '{}'::jsonb,
  form_status int,
  form_ok boolean not null default false,
  created_at timestamptz not null default now()
);
alter table crm_edu_hire_requests enable row level security;
