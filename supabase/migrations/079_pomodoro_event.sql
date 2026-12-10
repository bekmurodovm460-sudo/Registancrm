-- 🍅 Pomidoro: tugagan har bir ish sessiyasi = +XP (crm_fin_events.kind = 'pomodoro')
alter table public.crm_fin_events drop constraint if exists crm_fin_events_kind_check;
alter table public.crm_fin_events add constraint crm_fin_events_kind_check check (kind in ('mission', 'chest', 'wheel', 'streak', 'pomodoro'));
