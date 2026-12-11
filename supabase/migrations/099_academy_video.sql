-- 🎬 Akademiya video darslari: navbat qoidalari.
--  • TTS limiti tugasa dars navbatda qoladi va video_after vaqtigacha olinmaydi (ovoz keshi saqlanadi).
--  • Video ssenariysi (slides) bo'sh bo'limlar navbatga tushmaydi (masalan, Ilovalar).
-- Bu faylda kontent yo'q — faqat sxema va funksiyalar.

alter table public.crm_academy_lessons add column if not exists video_after timestamptz;

-- GitHub Actions → edu-app (service role): bitta darsni atomik olish
create or replace function public.crm_academy_render_next()
returns setof public.crm_academy_lessons language sql security definer set search_path = public as $$
  update crm_academy_lessons set video_status = 'rendering', attempts = attempts + 1, started_at = now(), updated_at = now()
  where id = (
    select id from crm_academy_lessons
    where jsonb_array_length(slides) > 0
      and ((video_status = 'queued' and (video_after is null or video_after <= now()))
        or (video_status = 'rendering' and started_at < now() - interval '40 minutes' and attempts < 6))
    order by no, id limit 1 for update skip locked)
  returning *;
$$;
revoke all on function public.crm_academy_render_next() from public, anon, authenticated;

-- Admin: videoni (qayta) navbatga qo'yish
create or replace function public.crm_academy_video_queue(p_lesson text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(crm_role(), '') <> 'admin' or crm_academy_is_kiosk() then raise exception 'forbidden'; end if;
  update crm_academy_lessons set video_status = 'queued', attempts = 0, video_error = null, video_after = null, updated_at = now()
   where id = p_lesson and jsonb_array_length(slides) > 0;
  if not found then raise exception 'Bu bo‘lim uchun video ssenariysi yo‘q'; end if;
end $$;
revoke all on function public.crm_academy_video_queue(text) from public, anon;
grant execute on function public.crm_academy_video_queue(text) to authenticated;
