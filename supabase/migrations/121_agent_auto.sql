-- 🛡 Agent avtomatik amallari (3-dars himoyasi) jurnalda ko'rinishi uchun: source = 'auto'
alter table public.crm_agent_tasks drop constraint if exists crm_agent_tasks_source_check;
alter table public.crm_agent_tasks add constraint crm_agent_tasks_source_check check (source in ('group', 'private', 'daily', 'auto'));
