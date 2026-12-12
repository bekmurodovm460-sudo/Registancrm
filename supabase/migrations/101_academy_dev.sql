-- 🌱 Akademiya: kunlik «Rivojlanish vaqti» (📖 kitob + 🎬 video), ⌨️ typing.com mashg'uloti va sertifikati.
-- Faqat sxema va funksiyalar (kontent yo'q).
--   • O'qish/video vaqti serverda yig'iladi (brauzer ~60 s da bir yuboradi). Real vaqtdan tez yig'ilmaydi:
--     har yuborish oxirgi yuborishdan o'tgan vaqt bilan cheklanadi (bir nechta oyna ochsa ham).
--   • Typing.com — tashqi sayt: «Boshlash» → typing.com ochiladi → «Tugatdim» (WPM, aniqlik).
--     CRM oynasi ochiq (faol) turgan vaqt hisoblanmaydi; bitta mashg'ulot ≤ 60 daqiqa.
--   • Kunlik me'yor (daqiqa): crm_settings.key = 'academyDev' → {"call":{"dev":30,"typing":0},"moliya":{"dev":30,"typing":10}}
--   • Sertifikat fayli: yopiq bucket 'academy-certs', <auth.uid>/... papkasi; admin tasdiqlaydi.

insert into public.crm_settings (key, value)
values ('academyDev', '{"call":{"dev":30,"typing":0},"moliya":{"dev":30,"typing":10}}'::jsonb)
on conflict (key) do nothing;

create table if not exists public.crm_academy_daily (
  op_name text not null,
  day date not null,
  track text not null check (track in ('call', 'moliya')),
  read_sec int not null default 0,
  video_sec int not null default 0,
  typing_sec int not null default 0,
  typing_n int not null default 0,
  wpm int,
  acc numeric(5,2),
  typing_started_at timestamptz,
  last_tick_at timestamptz,
  user_id uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (op_name, day, track)
);
create index if not exists crm_academy_daily_track_day on public.crm_academy_daily (track, day desc);
alter table public.crm_academy_daily enable row level security;

create table if not exists public.crm_academy_certs (
  id bigserial primary key,
  user_id uuid default auth.uid(),
  op_name text not null,
  track text not null default 'moliya' check (track in ('call', 'moliya')),
  kind text not null default 'typing_adv' check (kind in ('typing_adv')),
  file_path text,
  link text,
  wpm int check (wpm between 1 and 300),
  accuracy numeric(5,2) check (accuracy between 0 and 100),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
create index if not exists crm_academy_certs_op on public.crm_academy_certs (track, op_name, created_at desc);
alter table public.crm_academy_certs enable row level security;
-- Ikkala jadvalga ham to'g'ridan-to'g'ri ruxsat yo'q — faqat quyidagi RPC'lar orqali.

-- 📖/🎬 vaqt (heartbeat): p_read, p_video — oxirgi yuborishdan beri yig'ilgan soniyalar
create or replace function public.crm_academy_tick(p_name text, p_lesson text, p_read int default 0, p_video int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := crm_academy_name(p_name);
  v_day date := (now() at time zone 'Asia/Tashkent')::date;
  v_track text; r crm_academy_daily; v_cap int;
  v_r int := least(greatest(coalesce(p_read, 0), 0), 90);
  v_v int := least(greatest(coalesce(p_video, 0), 0), 90);
begin
  select track into v_track from crm_academy_lessons where id = p_lesson;
  if v_track is null or not crm_academy_track_ok(v_track) then raise exception 'forbidden'; end if;
  insert into crm_academy_daily (op_name, day, track) values (v_name, v_day, v_track) on conflict do nothing;
  select * into r from crm_academy_daily where op_name = v_name and day = v_day and track = v_track for update;
  -- real vaqtdan tez emas: oxirgi yuborishdan o'tgan vaqt (+3 s tarmoq farqi), bir martada ≤ 90 s
  v_cap := least(90, case when r.last_tick_at is null then 90 else floor(extract(epoch from now() - r.last_tick_at))::int + 3 end);
  if v_r + v_v > v_cap then v_r := least(v_r, v_cap); v_v := least(v_v, v_cap - v_r); end if;
  update crm_academy_daily set read_sec = read_sec + v_r, video_sec = video_sec + v_v,
         last_tick_at = now(), updated_at = now(), user_id = auth.uid()
   where op_name = v_name and day = v_day and track = v_track
  returning * into r;
  return jsonb_build_object('day', v_day, 'read', r.read_sec, 'video', r.video_sec, 'typing', r.typing_sec, 'credited', v_r + v_v);
end $$;

-- ⌨️ Typing.com mashg'uloti: start → (typing.com) → finish (WPM, aniqlik) | cancel
create or replace function public.crm_academy_typing(p_name text, p_track text, p_action text,
  p_wpm int default null, p_acc numeric default null, p_away int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := crm_academy_name(p_name);
  v_day date := (now() at time zone 'Asia/Tashkent')::date;
  r crm_academy_daily; v_sec int; v_cred int := 0;
begin
  if coalesce(p_track, '') not in ('call', 'moliya') or not crm_academy_track_ok(p_track) then raise exception 'forbidden'; end if;
  if coalesce(p_action, '') not in ('start', 'finish', 'cancel') then raise exception 'bad action'; end if;
  insert into crm_academy_daily (op_name, day, track) values (v_name, v_day, p_track) on conflict do nothing;
  select * into r from crm_academy_daily where op_name = v_name and day = v_day and track = p_track for update;
  if p_action = 'start' then
    if r.typing_started_at is null or r.typing_started_at < now() - interval '3 hours' then
      update crm_academy_daily set typing_started_at = now(), updated_at = now(), user_id = auth.uid()
       where op_name = v_name and day = v_day and track = p_track returning * into r;
    end if;
  elsif p_action = 'cancel' then
    update crm_academy_daily set typing_started_at = null, updated_at = now()
     where op_name = v_name and day = v_day and track = p_track returning * into r;
  else
    if r.typing_started_at is null then raise exception 'Mashg‘ulot boshlanmagan — avval «Typing.com’da mashq qilish» tugmasini bosing'; end if;
    if p_wpm is null or p_wpm < 1 or p_wpm > 300 then raise exception 'Tezlikni (WPM) kiriting: 1–300'; end if;
    if p_acc is null or p_acc < 1 or p_acc > 100 then raise exception 'Aniqlikni kiriting: 1–100 %%'; end if;
    v_sec := floor(extract(epoch from now() - r.typing_started_at))::int;
    if v_sec < 60 then raise exception 'Kamida 1 daqiqa mashq qiling'; end if;
    v_cred := least(v_sec, 3600, case when p_away is null then v_sec else greatest(p_away, 0) + 30 end);
    update crm_academy_daily set typing_sec = typing_sec + v_cred, typing_n = typing_n + 1, wpm = p_wpm, acc = round(p_acc, 2),
           typing_started_at = null, updated_at = now(), user_id = auth.uid()
     where op_name = v_name and day = v_day and track = p_track returning * into r;
  end if;
  return jsonb_build_object('day', v_day, 'typing', r.typing_sec, 'n', r.typing_n, 'wpm', r.wpm, 'acc', r.acc,
    'started', r.typing_started_at, 'credited', v_cred, 'now', now());
end $$;

-- 🌱 Holat: me'yor, bugungi vaqtim, 7 kun, sertifikatim; admin — hamma (p_days kun), ro'yxat, sertifikatlar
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
    'day', v_day, 'now', now(), 'all', v_all, 'from', v_from,
    'cfg', jsonb_build_object('dev', coalesce((v_cfg ->> 'dev')::int, 30),
                              'typing', coalesce((v_cfg ->> 'typing')::int, case when v_t = 'moliya' then 10 else 0 end)),
    'me', (select jsonb_build_object('read', read_sec, 'video', video_sec, 'typing', typing_sec, 'n', typing_n, 'wpm', wpm, 'acc', acc, 'started', typing_started_at)
             from crm_academy_daily where op_name = v_me and day = v_day and track = v_t),
    'week', coalesce((select jsonb_agg(jsonb_build_object('d', day, 'dev', read_sec + video_sec, 'typing', typing_sec) order by day)
             from crm_academy_daily where op_name = v_me and track = v_t and day > v_day - 7), '[]'::jsonb),
    'cert', (select jsonb_build_object('id', id, 'status', status, 'wpm', wpm, 'acc', accuracy, 'link', link, 'path', file_path, 'note', note, 'at', created_at, 'rev', reviewed_at)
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
               'link', link, 'path', file_path, 'note', note, 'at', created_at, 'rev', reviewed_at) order by (status = 'pending') desc, created_at desc)
             from crm_academy_certs where track = v_t), '[]'::jsonb) end);
end $$;

-- ⌨️ Sertifikat yuborish (fayl yoki havola + WPM, aniqlik). Tasdiqlangan bo'lsa qayta yuborilmaydi.
create or replace function public.crm_academy_cert_submit(p_name text, p_track text, p_path text, p_link text, p_wpm int, p_acc numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := crm_academy_name(p_name); v_id bigint;
  v_path text := nullif(trim(coalesce(p_path, '')), '');
  v_link text := nullif(trim(coalesce(p_link, '')), '');
begin
  if coalesce(p_track, '') not in ('call', 'moliya') or not crm_academy_track_ok(p_track) then raise exception 'forbidden'; end if;
  if v_path is null and v_link is null then raise exception 'Sertifikat faylini yuklang yoki havolasini kiriting'; end if;
  if v_path is not null and (v_path not like auth.uid()::text || '/%' or length(v_path) > 300 or v_path like '%..%') then raise exception 'Fayl yo‘li noto‘g‘ri'; end if;
  if v_link is not null and (v_link !~* '^https?://\S+$' or length(v_link) > 500) then raise exception 'Havola https:// bilan boshlanishi kerak'; end if;
  if p_wpm is null or p_wpm < 1 or p_wpm > 300 then raise exception 'Tezlikni (WPM) kiriting: 1–300'; end if;
  if p_acc is null or p_acc < 1 or p_acc > 100 then raise exception 'Aniqlikni kiriting: 1–100 %%'; end if;
  if exists (select 1 from crm_academy_certs where op_name = v_name and track = p_track and kind = 'typing_adv' and status = 'approved') then
    raise exception 'Sertifikat allaqachon tasdiqlangan ✅';
  end if;
  update crm_academy_certs set file_path = v_path, link = v_link, wpm = p_wpm, accuracy = round(p_acc, 2), created_at = now(), user_id = auth.uid(), note = null
   where op_name = v_name and track = p_track and kind = 'typing_adv' and status = 'pending'
  returning id into v_id;
  if v_id is null then
    insert into crm_academy_certs (user_id, op_name, track, kind, file_path, link, wpm, accuracy)
    values (auth.uid(), v_name, p_track, 'typing_adv', v_path, v_link, p_wpm, round(p_acc, 2)) returning id into v_id;
  end if;
  return jsonb_build_object('id', v_id, 'status', 'pending');
end $$;

-- Admin: sertifikatni tasdiqlash / rad etish (izoh bilan) — umumiy (kiosk) hisobdan emas
create or replace function public.crm_academy_cert_review(p_id bigint, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(crm_role(), '') <> 'admin' or crm_academy_is_kiosk() then raise exception 'forbidden'; end if;
  if coalesce(p_status, '') not in ('approved', 'rejected', 'pending') then raise exception 'bad status'; end if;
  update crm_academy_certs set status = p_status, note = nullif(left(trim(coalesce(p_note, '')), 300), ''),
         reviewed_at = case when p_status = 'pending' then null else now() end,
         reviewed_by = case when p_status = 'pending' then null else auth.uid() end
   where id = p_id;
  if not found then raise exception 'Sertifikat topilmadi'; end if;
end $$;

-- Admin: kunlik me'yor (daqiqa) — yo'nalish bo'yicha
create or replace function public.crm_academy_dev_cfg(p_track text, p_dev int, p_typing int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb := jsonb_build_object(p_track, jsonb_build_object('dev', p_dev, 'typing', p_typing));
begin
  if coalesce(crm_role(), '') <> 'admin' or crm_academy_is_kiosk() then raise exception 'forbidden'; end if;
  if coalesce(p_track, '') not in ('call', 'moliya') then raise exception 'bad track'; end if;
  if p_dev is null or p_dev < 0 or p_dev > 240 or p_typing is null or p_typing < 0 or p_typing > 120 then
    raise exception 'Daqiqalar: rivojlanish 0–240, typing 0–120';
  end if;
  insert into crm_settings (key, value) values ('academyDev', v)
  on conflict (key) do update set value = case when jsonb_typeof(crm_settings.value) = 'object' then crm_settings.value else '{}'::jsonb end || excluded.value,
                                  updated_at = now(), updated_by = auth.uid()
  returning value into v;
  return v;
end $$;

revoke all on function public.crm_academy_tick(text, text, int, int) from public, anon;
revoke all on function public.crm_academy_typing(text, text, text, int, numeric, int) from public, anon;
revoke all on function public.crm_academy_dev(text, text, int) from public, anon;
revoke all on function public.crm_academy_cert_submit(text, text, text, text, int, numeric) from public, anon;
revoke all on function public.crm_academy_cert_review(bigint, text, text) from public, anon;
revoke all on function public.crm_academy_dev_cfg(text, int, int) from public, anon;
grant execute on function public.crm_academy_tick(text, text, int, int) to authenticated;
grant execute on function public.crm_academy_typing(text, text, text, int, numeric, int) to authenticated;
grant execute on function public.crm_academy_dev(text, text, int) to authenticated;
grant execute on function public.crm_academy_cert_submit(text, text, text, text, int, numeric) to authenticated;
grant execute on function public.crm_academy_cert_review(bigint, text, text) to authenticated;
grant execute on function public.crm_academy_dev_cfg(text, int, int) to authenticated;

-- Yopiq bucket: sertifikatlar (<auth.uid>/typing-<vaqt>.<ext>). Egasi o'z papkasini, admin hammasini ko'radi.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('academy-certs', 'academy-certs', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists acad_cert_select on storage.objects;
create policy acad_cert_select on storage.objects for select to authenticated
  using (bucket_id = 'academy-certs' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.crm_role()) = 'admin'));
drop policy if exists acad_cert_insert on storage.objects;
create policy acad_cert_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'academy-certs' and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.crm_role()) in ('admin', 'operator', 'finance'));
drop policy if exists acad_cert_update on storage.objects;
create policy acad_cert_update on storage.objects for update to authenticated
  using (bucket_id = 'academy-certs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'academy-certs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists acad_cert_delete on storage.objects;
create policy acad_cert_delete on storage.objects for delete to authenticated
  using (bucket_id = 'academy-certs' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.crm_role()) = 'admin'));
