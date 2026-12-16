-- 015: Kutubxonada (botsiz) ochilgan formulyarlar — tg_user_id keyin, botga kirganda telefon orqali bog'lanadi
alter table public.ka_members alter column tg_user_id drop not null;
