-- 🎮 Darsda ustoz boshlagan o'yin (ka-games) — o'quvchilar dars holatida ko'rib qo'shiladi
alter table public.ka_meetings add column if not exists play jsonb;
