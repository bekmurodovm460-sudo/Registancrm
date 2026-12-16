-- 🎲 Aralash test: barcha kitob bazalaridan tasodifiy savollar
alter table public.ka_tests drop constraint if exists ka_tests_kind_check;
alter table public.ka_tests add constraint ka_tests_kind_check check (kind in ('book', 'contest', 'mix'));
alter table public.ka_completions drop constraint if exists ka_completions_kind_check;
alter table public.ka_completions add constraint ka_completions_kind_check check (kind in ('book', 'contest', 'course', 'mix'));
insert into public.ka_tests (kind, title, description, questions, pass_pct, max_attempts, draw_mcq, draw_text, premium, active)
select 'mix', 'Aralash test — 14 kitobdan', 'Barcha kitoblar savollar bazasidan tasodifiy 50 ta savol. Ishlangan savollar qaytib tushmaydi.', '[]'::jsonb, 70, 20, 35, 15, false, true
where not exists (select 1 from public.ka_tests where kind = 'mix');
