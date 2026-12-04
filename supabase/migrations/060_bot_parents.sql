-- 👨‍👩‍👧 Imtihon botida ota-ona roli: Telegram raqami orqali Edutizim'dagi farzandlar
create table if not exists public.crm_bot_parents (
  tg_id bigint primary key,
  chat_id bigint not null,
  phone text,
  phone_digits text,
  student_ids text[] not null default '{}',
  full_name text,
  linked_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_bot_parents_digits on public.crm_bot_parents (phone_digits);
alter table public.crm_bot_parents enable row level security;
-- Faqat service_role (bot) yozadi; CRM xodimlari o'qiy oladi
drop policy if exists crm_bot_parents_read on public.crm_bot_parents;
create policy crm_bot_parents_read on public.crm_bot_parents for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));
