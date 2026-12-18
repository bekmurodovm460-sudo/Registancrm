-- Darsdagi o'yinlar: Kahoot PIN (o'quvchilarga tugma) va kitob savollaridan viktorina o'yini
alter table public.ka_meetings add column if not exists game_pin text;
alter table public.ka_meetings add column if not exists game jsonb;
