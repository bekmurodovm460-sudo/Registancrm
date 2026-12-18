-- Sinov tanlovi: Sektor bosqichi olib tashlandi (andoza), Tuman bosqichiga yangi shart turlari
--  voiceqa  — ⚡🎙 Tezkor savol-javob: bot savolni ovozli yuboradi, ishtirokchi 30 soniyada ovozli javob beradi, hakam ✅/❌
--  bookdraw — 🎲 Badiiy asarlar bilimdoni: tasodifiy asar, 2 daqiqalik ovozli sharh, hakam ball qo'yadi
alter table public.ka_sim_rounds drop constraint if exists ka_sim_rounds_kind_check;
alter table public.ka_sim_rounds add constraint ka_sim_rounds_kind_check check (kind in ('test', 'blitz', 'audio', 'voiceqa', 'bookdraw'));
alter table public.ka_sim_results add column if not exists drawn text;   -- bookdraw: tushgan asar
