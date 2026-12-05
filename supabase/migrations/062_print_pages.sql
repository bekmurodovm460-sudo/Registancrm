-- pages: bitta nusxadagi bet soni; sheets: jami sarflangan varaq (nusxa va 2-up hisobga olingan)
alter table public.crm_print_requests add column if not exists pages int, add column if not exists sheets int;
