-- Mehmonlar (havola orqali kirganlar): davomat ism bo'yicha bitta qator
create or replace function public.ka_attend(p_meeting bigint, p_member bigint, p_staff uuid, p_name text, p_event text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.ka_attendance;
begin
  if p_member is not null then
    select * into a from public.ka_attendance where meeting_id = p_meeting and member_id = p_member;
  elsif p_staff is not null then
    select * into a from public.ka_attendance where meeting_id = p_meeting and staff_id = p_staff;
  else
    select * into a from public.ka_attendance where meeting_id = p_meeting and member_id is null and staff_id is null and source = 'guest' and name = p_name limit 1;
  end if;
  if a.id is null then
    if p_event = 'leave' then return; end if;
    insert into public.ka_attendance (meeting_id, member_id, staff_id, name, source)
    values (p_meeting, p_member, p_staff, p_name, case when p_member is null and p_staff is null then 'guest' else 'app' end);
    return;
  end if;
  update public.ka_attendance set
    seconds = seconds + case when left_at is null then least(120, greatest(0, extract(epoch from now() - last_seen)::int)) else 0 end,
    joins = joins + case when p_event = 'join' and left_at is not null then 1 else 0 end,
    last_seen = now(),
    left_at = case when p_event = 'leave' then now() else null end
  where id = a.id;
end $$;
revoke all on function public.ka_attend(bigint, bigint, uuid, text, text) from public, anon, authenticated;
