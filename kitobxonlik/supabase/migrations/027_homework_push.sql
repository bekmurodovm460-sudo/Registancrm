-- 📚 Uyga vazifaga undash: ball (reyting), eslatmalar jurnali
alter table public.ka_completions drop constraint if exists ka_completions_kind_check;
alter table public.ka_completions add constraint ka_completions_kind_check check (kind in ('book', 'contest', 'course', 'mix', 'hw'));

-- Har bir eslatma bir marta: (vazifa, kitobxon, tur) — tur: d:YYYY-MM-DD | pre3 | pre1 | parent | nudge:<vaqt>
create table if not exists public.ka_hw_reminders (
  homework_id bigint not null references public.ka_homework(id) on delete cascade,
  member_id bigint not null references public.ka_members(id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now(),
  primary key (homework_id, member_id, kind)
);
alter table public.ka_hw_reminders enable row level security;
