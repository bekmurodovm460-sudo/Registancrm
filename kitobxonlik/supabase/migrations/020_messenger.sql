-- =========================================================
-- 020 · Messenger: guruh va shaxsiy chatlar, media, javob, video qo'ng'iroq
-- Ustoz ilovada yozadi; o'quvchiga shaxsiy xabar Telegram bot orqali boradi,
-- o'quvchining javobi botdan qaytib shu suhbatga tushadi.
-- =========================================================

-- Xabar: guruhga YOKI bitta kitobxon bilan shaxsiy suhbatga tegishli
alter table public.ka_messages alter column group_id drop not null;
alter table public.ka_messages
  add column if not exists dm_member_id bigint references public.ka_members(id) on delete cascade,
  add column if not exists kind text not null default 'text',
  add column if not exists file_url text,
  add column if not exists file_name text,
  add column if not exists file_size integer,
  add column if not exists duration_sec integer,
  add column if not exists reply_to bigint references public.ka_messages(id) on delete set null,
  add column if not exists meeting_id bigint references public.ka_meetings(id) on delete set null,
  add column if not exists edited_at timestamptz,
  add column if not exists tg_msg_id bigint,
  add column if not exists delivered boolean;

alter table public.ka_messages drop constraint if exists ka_messages_text_check;
alter table public.ka_messages drop constraint if exists ka_messages_text_len;
alter table public.ka_messages add constraint ka_messages_text_len
  check (length(text) <= 4000 and (kind <> 'text' or length(btrim(text)) >= 1));
alter table public.ka_messages drop constraint if exists ka_messages_kind_chk;
alter table public.ka_messages add constraint ka_messages_kind_chk check (kind in ('text', 'image', 'file', 'voice', 'call'));
alter table public.ka_messages drop constraint if exists ka_messages_target_chk;
alter table public.ka_messages add constraint ka_messages_target_chk check ((group_id is not null) <> (dm_member_id is not null));

create index if not exists ka_messages_dm_idx on public.ka_messages (dm_member_id, id desc) where dm_member_id is not null;
create index if not exists ka_messages_tg_idx on public.ka_messages (dm_member_id, tg_msg_id) where tg_msg_id is not null;

-- Shaxsiy video qo'ng'iroq: faqat taklif qilingan kitobxon kira oladi
alter table public.ka_meetings add column if not exists invite_member_id bigint references public.ka_members(id) on delete set null;

-- Ko'rish: guruh chatlari — barcha xodimlar; shaxsiy suhbatlar — admin va moderator
drop policy if exists ka_messages_select on public.ka_messages;
create policy ka_messages_select on public.ka_messages for select to authenticated
  using (
    (group_id is not null and (select public.ka_role()) in ('admin', 'moderator', 'kassir'))
    or (dm_member_id is not null and (select public.ka_role()) in ('admin', 'moderator'))
  );
-- Yozish: guruhga — moderator/admin to'g'ridan; shaxsiyga — faqat ka-admin funksiyasi (bot orqali yetkazadi)
drop policy if exists ka_messages_insert on public.ka_messages;
create policy ka_messages_insert on public.ka_messages for insert to authenticated
  with check (group_id is not null and public.ka_can_group(group_id) and staff_id = (select auth.uid()) and member_id is null);
drop policy if exists ka_messages_update on public.ka_messages;
create policy ka_messages_update on public.ka_messages for update to authenticated
  using ((group_id is not null and public.ka_can_group(group_id)) or staff_id = (select auth.uid()))
  with check ((group_id is not null and public.ka_can_group(group_id)) or staff_id = (select auth.uid()));

-- O'qilganlik: har xodim — har chat ('g:ID' yoki 'd:ID') bo'yicha oxirgi o'qilgan xabar
create table if not exists public.ka_chat_reads (
  staff_id uuid not null default auth.uid() references public.ka_staff(id) on delete cascade,
  chat text not null,
  last_id bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (staff_id, chat)
);
alter table public.ka_chat_reads enable row level security;
drop policy if exists ka_chat_reads_own on public.ka_chat_reads;
create policy ka_chat_reads_own on public.ka_chat_reads for all to authenticated
  using (staff_id = (select auth.uid())) with check (staff_id = (select auth.uid()));

-- Chatlar ro'yxati: oxirgi xabar, o'qilmaganlar soni, jonli qo'ng'iroq
create or replace function public.ka_chat_list()
returns table (chat text, ref_id bigint, title text, members integer, last_id bigint, last_text text, last_kind text,
               last_author text, last_mine boolean, last_at timestamptz, unread integer, live_meeting bigint, can_write boolean)
language sql stable security invoker set search_path = public as $$
  with r as (select chat, last_id from public.ka_chat_reads where staff_id = auth.uid()),
  grp as (
    select g.id, g.name, public.ka_can_group(g.id) can,
      (select count(*)::int from public.ka_group_members gm where gm.group_id = g.id) n
    from public.ka_groups g where g.active
  ),
  dms as (
    select distinct dm_member_id id from public.ka_messages where dm_member_id is not null
  )
  select 'g:' || grp.id, grp.id, grp.name, grp.n, l.id, l.text, l.kind, l.author_name, l.staff_id = auth.uid(), coalesce(l.created_at, '1970-01-01'),
    (select count(*)::int from public.ka_messages x where x.group_id = grp.id and not x.deleted
       and x.id > coalesce((select last_id from r where r.chat = 'g:' || grp.id), 0) and x.staff_id is distinct from auth.uid()),
    (select mt.id from public.ka_meetings mt where mt.group_id = grp.id and mt.status = 'live' order by mt.id desc limit 1),
    grp.can
  from grp left join lateral (
    select id, text, kind, author_name, staff_id, created_at from public.ka_messages where group_id = grp.id and not deleted order by id desc limit 1
  ) l on true
  union all
  select 'd:' || m.id, m.id, m.full_name, null::int, l.id, l.text, l.kind, l.author_name, l.staff_id = auth.uid(), l.created_at,
    (select count(*)::int from public.ka_messages x where x.dm_member_id = m.id and not x.deleted and x.member_id is not null
       and x.id > coalesce((select last_id from r where r.chat = 'd:' || m.id), 0)),
    (select mt.id from public.ka_meetings mt where mt.invite_member_id = m.id and mt.status = 'live' order by mt.id desc limit 1),
    public.ka_is(array['admin', 'moderator'])
  from dms join public.ka_members m on m.id = dms.id
  cross join lateral (
    select id, text, kind, author_name, staff_id, created_at from public.ka_messages where dm_member_id = m.id and not deleted order by id desc limit 1
  ) l
  where public.ka_is(array['admin', 'moderator']);
$$;
grant execute on function public.ka_chat_list() to authenticated;

-- Chat fayllari (rasm, ovozli xabar, hujjat). Telegram ham shu manzildan oladi,
-- shuning uchun ochiq bucket — fayl nomlari tasodifiy (uuid), ro'yxatini ko'rib bo'lmaydi.
insert into storage.buckets (id, name, public, file_size_limit)
values ('ka-chat', 'ka-chat', true, 20971520)
on conflict (id) do update set public = true, file_size_limit = 20971520;
drop policy if exists ka_chat_files_write on storage.objects;
create policy ka_chat_files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'ka-chat' and public.ka_is(array['admin', 'moderator']));
