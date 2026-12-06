-- 🖨 Print-bot: ustozlar guruhi — so'rov guruhda bo'lsa chat_id = guruh, user_id = ustoz
alter table public.crm_print_requests add column if not exists user_id bigint;
create index if not exists crm_print_requests_user on public.crm_print_requests (user_id, id desc);
