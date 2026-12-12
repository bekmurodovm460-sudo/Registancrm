-- ⌨️ Sertifikatni umumiy kirish (kiosk) admin hisobidan ham tasdiqlash mumkin — kim tasdiqlagani ism bilan yoziladi.
-- (Kunlik me'yorni o'zgartirish esa faqat shaxsiy admin hisobidan — crm_academy_dev_cfg o'zgarmaydi.)

alter table public.crm_academy_certs add column if not exists reviewer text;

drop function if exists public.crm_academy_cert_review(bigint, text, text);
create or replace function public.crm_academy_cert_review(p_id bigint, p_status text, p_note text default null, p_by text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_by text;
begin
  if coalesce(crm_role(), '') <> 'admin' then raise exception 'forbidden'; end if;
  if coalesce(p_status, '') not in ('approved', 'rejected', 'pending') then raise exception 'bad status'; end if;
  select case when crm_academy_is_kiosk() or coalesce(trim(full_name), '') = '' then nullif(trim(coalesce(p_by, '')), '') else trim(full_name) end
    into v_by from crm_profiles where id = auth.uid();
  if p_status <> 'pending' and v_by is null then raise exception 'Kim tekshirayotganini yozing (ismingiz)'; end if;
  update crm_academy_certs set status = p_status, note = nullif(left(trim(coalesce(p_note, '')), 300), ''),
         reviewed_at = case when p_status = 'pending' then null else now() end,
         reviewed_by = case when p_status = 'pending' then null else auth.uid() end,
         reviewer = case when p_status = 'pending' then null else left(v_by, 80) end
   where id = p_id;
  if not found then raise exception 'Sertifikat topilmadi'; end if;
end $$;
revoke all on function public.crm_academy_cert_review(bigint, text, text, text) from public, anon;
grant execute on function public.crm_academy_cert_review(bigint, text, text, text) to authenticated;

-- Holat: sertifikatlarda kim tekshirgani ham; realAdmin — me'yorni o'zgartira oladimi
create or replace function public.crm_academy_dev(p_name text default null, p_track text default 'call', p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_t text := coalesce(nullif(p_track, ''), 'call');
  v_all boolean := coalesce(crm_role(), '') = 'admin';
  v_day date := (now() at time zone 'Asia/Tashkent')::date;
  v_from date; v_me text; v_cfg jsonb;
begin
  if v_t not in ('call', 'moliya') or not crm_academy_track_ok(v_t) then raise exception 'forbidden'; end if;
  select case when crm_academy_is_kiosk() or coalesce(trim(full_name), '') = '' then nullif(trim(coalesce(p_name, '')), '') else trim(full_name) end
    into v_me from crm_profiles where id = auth.uid();
  v_from := v_day - (least(greatest(coalesce(p_days, 14), 1), 62) - 1);
  v_cfg := coalesce((select value -> v_t from crm_settings where key = 'academyDev'), '{}'::jsonb);
  return jsonb_build_object(
    'day', v_day, 'now', now(), 'all', v_all, 'realAdmin', v_all and not crm_academy_is_kiosk(), 'from', v_from,
    'cfg', jsonb_build_object('dev', coalesce((v_cfg ->> 'dev')::int, 30),
                              'typing', coalesce((v_cfg ->> 'typing')::int, case when v_t = 'moliya' then 10 else 0 end)),
    'me', (select jsonb_build_object('read', read_sec, 'video', video_sec, 'typing', typing_sec, 'n', typing_n, 'wpm', wpm, 'acc', acc, 'started', typing_started_at)
             from crm_academy_daily where op_name = v_me and day = v_day and track = v_t),
    'week', coalesce((select jsonb_agg(jsonb_build_object('d', day, 'dev', read_sec + video_sec, 'typing', typing_sec) order by day)
             from crm_academy_daily where op_name = v_me and track = v_t and day > v_day - 7), '[]'::jsonb),
    'cert', (select jsonb_build_object('id', id, 'status', status, 'wpm', wpm, 'acc', accuracy, 'link', link, 'path', file_path, 'note', note,
               'at', created_at, 'rev', reviewed_at, 'by', reviewer)
             from crm_academy_certs where op_name = v_me and track = v_t order by (status = 'approved') desc, created_at desc limit 1),
    'rows', case when v_all then coalesce((select jsonb_agg(jsonb_build_object('op', op_name, 'd', day, 'read', read_sec, 'video', video_sec,
               'typing', typing_sec, 'n', typing_n, 'wpm', wpm, 'acc', acc))
             from crm_academy_daily where track = v_t and day >= v_from), '[]'::jsonb) end,
    'roster', case when v_all then coalesce((select jsonb_agg(distinct q.n) from (
               select trim(full_name) n from crm_profiles
                where role = case when v_t = 'moliya' then 'finance' else 'operator' end
                  and coalesce(trim(full_name), '') <> '' and id <> '00000000-0000-4000-a000-00000000c0de'::uuid
               union
               select trim(x) from crm_settings s,
                      jsonb_array_elements_text(case when jsonb_typeof(s.value) = 'array' then s.value else '[]'::jsonb end) x
                where s.key = 'callOperators' and v_t = 'call' and trim(x) <> '') q), '[]'::jsonb) end,
    'certs', case when v_all then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'op', op_name, 'status', status, 'wpm', wpm, 'acc', accuracy,
               'link', link, 'path', file_path, 'note', note, 'at', created_at, 'rev', reviewed_at, 'by', reviewer)
               order by (status = 'pending') desc, created_at desc)
             from crm_academy_certs where track = v_t), '[]'::jsonb) end);
end $$;
