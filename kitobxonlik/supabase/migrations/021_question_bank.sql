-- Savollar bazasi testlari: har urinishda bazadan tasodifiy N ta variantli + M ta yozma savol
alter table public.ka_tests add column if not exists draw_mcq int check (draw_mcq between 0 and 200);
alter table public.ka_tests add column if not exists draw_text int check (draw_text between 0 and 100);
comment on column public.ka_tests.draw_mcq is 'Baza testi: har urinishda nechta 4 variantli savol (questions = [{q, ans, w}])';
comment on column public.ka_tests.draw_text is 'Baza testi: har urinishda nechta yozma savol (w=true bo''lganlardan)';
-- Urinishga tanlangan savollar (baza testida)
alter table public.ka_attempts add column if not exists qset jsonb;
