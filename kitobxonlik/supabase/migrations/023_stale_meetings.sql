-- Tashlab ketilgan jonli darslarni yopish: 20 daqiqadan oshgan va 10 daqiqa ichida
-- hech kim (ustoz ham, o'quvchi ham) davomat signali yubormagan dars — yakunlangan.
create or replace function public.ka_close_stale_meetings() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with s as (
    select m.id from ka_meetings m
    where m.status = 'live' and coalesce(m.started_at, m.starts_at) < now() - interval '20 minutes'
      and not exists (select 1 from ka_attendance a where a.meeting_id = m.id and a.last_seen > now() - interval '10 minutes')
  ), u as (
    update ka_meetings set status = 'ended', ended_at = now() where id in (select id from s) returning id
  ), a as (
    update ka_attendance set left_at = now() where meeting_id in (select id from u) and left_at is null returning 1
  )
  select count(*) into n from u;
  return n;
end $$;
revoke all on function public.ka_close_stale_meetings() from public, anon, authenticated;
