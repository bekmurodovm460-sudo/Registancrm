-- page_range: chop etiladigan betlar (masalan 1-3,5); ask: bot hozir nimani kutayapti (range)
alter table public.crm_print_requests add column if not exists page_range text, add column if not exists ask text;
