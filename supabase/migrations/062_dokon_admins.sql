-- Do'kon.uz asoschi (admin) chatlari: botda /asoschi buyrug'i faqat shularga ishlaydi
create table if not exists public.dokon_admins (chat_id bigint primary key, note text, created_at timestamptz default now());
alter table public.dokon_admins enable row level security;
-- asoschini qo'shish: insert into public.dokon_admins(chat_id, note) values (<telegram chat id>, 'asoschi');
