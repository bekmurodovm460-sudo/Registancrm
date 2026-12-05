-- 📱 Telefon agenti (kompyuter + SIM): avto-qo'ng'iroq navbatini Voximplant o'rniga shu agent oladi.
-- provider='phone' bo'lsa `autocall` funksiyasi o'zi qo'ng'iroq boshlamaydi, navbatni `phone-queue` orqali agent oladi.
insert into public.crm_settings (key, value)
values ('autocall', '{"provider":"phone"}'::jsonb)
on conflict (key) do update set value = coalesce(public.crm_settings.value, '{}'::jsonb) || '{"provider":"phone"}'::jsonb;

-- Agent kaliti (kompyuterdagi agent shu kalit bilan kiradi). Markaz botida (Avto-qo'ng'iroq) "top" rolga ko'rinadi.
insert into public.crm_secrets (key, value)
values ('phone_agent_key', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;
