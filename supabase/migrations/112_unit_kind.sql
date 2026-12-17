-- 112: Dars jadvali — "qayergacha keldi" o'lchovi: unit | dars | mavzu | bob (null = fanga qarab: ingliz → unit, tillar → dars, fanlar → mavzu)
alter table public.crm_lesson_progress add column if not exists unit_kind text;
alter table public.crm_lesson_progress_log add column if not exists unit_kind text;
