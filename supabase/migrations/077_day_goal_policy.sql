-- 🎯 Kunlik yig'ish maqsadi (crm_settings.debtDayGoal = { default, days: { 'YYYY-MM-DD': summa } }) — moliyachi ham o'qiydi
drop policy if exists crm_settings_select_finance on public.crm_settings;
create policy crm_settings_select_finance on public.crm_settings for select to authenticated
  using ((select public.crm_role()) = 'finance' and key in ('debtStages', 'debtDailyTarget', 'finWeekGoal', 'debtDayGoal'));
