-- 🤖 Call CRM: qo'ng'iroq yozuvining AI tahlili (call-ai edge funksiyasi yozadi)

alter table public.crm_call_log add column if not exists ai jsonb;
drop policy if exists crm_call_log_update on public.crm_call_log;
create policy crm_call_log_update on public.crm_call_log for update to authenticated
  using ((select public.crm_role()) = 'admin') with check ((select public.crm_role()) = 'admin');
