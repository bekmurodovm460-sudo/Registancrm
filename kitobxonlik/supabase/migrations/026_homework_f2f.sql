-- 📚 Uyga vazifa (007 dagi jadvallar) — darsga kirish sharti sifatida:
-- ochiq darsda ham berish mumkin (group_id bo'sh), qaysi darsda berilgani / qaysi darsga ekanligi
alter table public.ka_homework alter column group_id drop not null;
alter table public.ka_homework add column if not exists source_meeting_id bigint references public.ka_meetings(id) on delete set null;
alter table public.ka_homework add column if not exists meeting_id bigint references public.ka_meetings(id) on delete cascade;
alter table public.ka_homework enable row level security;
alter table public.ka_hw_submissions enable row level security;
drop policy if exists ka_homework_staff on public.ka_homework;
create policy ka_homework_staff on public.ka_homework for select to authenticated using ((select public.ka_role()) in ('admin','moderator'));
drop policy if exists ka_hw_sub_staff on public.ka_hw_submissions;
create policy ka_hw_sub_staff on public.ka_hw_submissions for select to authenticated using ((select public.ka_role()) in ('admin','moderator'));

-- Shu darsda tekshiriladigan vazifalar: shu darsga biriktirilgan yoki oldingi darsda berilib,
-- o'shandan beri (shu auditoriyada, qatnashchisi bo'lgan) boshqa dars o'tmagan
create or replace function public.ka_lesson_homework(p_meeting bigint) returns setof public.ka_homework
language sql stable security definer set search_path = public as $$
  select h.* from public.ka_homework h join public.ka_meetings m on m.id = p_meeting
  where h.created_at > now() - interval '21 days'
    and (h.meeting_id = m.id
      or (h.meeting_id is null and m.invite_member_id is null
        and h.source_meeting_id is distinct from m.id
        and h.group_id is not distinct from m.group_id
        and h.created_at < coalesce(m.started_at, now())
        and not exists (
          select 1 from public.ka_meetings m2
          where m2.id <> m.id and m2.id is distinct from h.source_meeting_id and m2.invite_member_id is null
            and m2.group_id is not distinct from h.group_id
            and m2.started_at > h.created_at and m2.started_at < coalesce(m.started_at, now())
            and exists (select 1 from public.ka_attendance a where a.meeting_id = m2.id and a.member_id is not null))));
$$;
-- O'quvchi bajarmagan vazifalar (ochiq darsda — faqat vazifa berilgan darsda qatnashganlarga)
create or replace function public.ka_pending_homework(p_meeting bigint, p_member bigint) returns setof public.ka_homework
language sql stable security definer set search_path = public as $$
  select h.* from public.ka_lesson_homework(p_meeting) h
  where not exists (select 1 from public.ka_hw_submissions s where s.homework_id = h.id and s.member_id = p_member)
    and (h.group_id is not null or h.meeting_id is not null
      or exists (select 1 from public.ka_attendance a where a.meeting_id = h.source_meeting_id and a.member_id = p_member));
$$;
revoke all on function public.ka_lesson_homework(bigint) from public, anon, authenticated;
revoke all on function public.ka_pending_homework(bigint, bigint) from public, anon, authenticated;

-- 🎙 Yuzma-yuz savol-javob: joriy suhbat va 5 daqiqalik navbatlar
alter table public.ka_meetings add column if not exists f2f jsonb;
alter table public.ka_meetings add column if not exists slots jsonb not null default '[]'::jsonb;
alter table public.ka_meetings add column if not exists slots_open boolean not null default true;
