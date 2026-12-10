-- Brauzer (eski kesh) begona sozlamalarni o'chirib yubormasin: debtDayGoal, finShop, bot kalitlari va h.k.
create or replace function public.crm_settings_del_guard()
returns trigger language plpgsql as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon')
     and not (old.key like 'schoolRules@%' or old.key = any(array['schoolRules','mockRules','gformsConfig','kidsMockFormConfig','gdriveConfig','mockSessions','mockRooms','centerInfo','eduLeadDefaults','mockSchedule','botAdmins','directorSmsPhones','callOperators','callDailyGoal','studentTag','eduTrialStatusId','callScript','callGrowGoal'])) then
    raise exception 'Bu sozlamani o‘chirib bo‘lmaydi: %', old.key using errcode = '42501';
  end if;
  return old;
end $$;
drop trigger if exists crm_settings_del_guard on public.crm_settings;
create trigger crm_settings_del_guard before delete on public.crm_settings for each row execute function public.crm_settings_del_guard();
