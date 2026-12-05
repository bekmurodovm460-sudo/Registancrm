-- 🖨 Print-bot: fayl aylantirish (Word→PDF, PDF→Word) — Windows agent bajaradi
alter table public.crm_print_requests add column if not exists convert_to text;
