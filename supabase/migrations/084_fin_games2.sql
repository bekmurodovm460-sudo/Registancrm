-- 🎪 Yangi o'yinlar: nishonlar, kun challenji, jekpot soati, duel, bingo (crm_fin_events.kind)
alter table public.crm_fin_events drop constraint if exists crm_fin_events_kind_check;
alter table public.crm_fin_events add constraint crm_fin_events_kind_check
  check (kind in ('mission', 'chest', 'wheel', 'streak', 'pomodoro', 'badge', 'challenge', 'jackpot', 'duel', 'bingo'));
-- Har mukofot bir marta (kalit bo'yicha)
create unique index if not exists crm_fin_events_once2 on public.crm_fin_events (who, kind, (meta->>'key'))
  where kind in ('badge', 'challenge', 'jackpot', 'duel', 'bingo');
