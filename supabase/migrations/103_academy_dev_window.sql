-- 🌱 Rivojlanish soati: vaqt faqat belgilangan oraliqda yig'iladi (Toshkent vaqti).
--   crm_settings.academyDev.<track> = {dev, typing, from:"HH:MM"|null, to, by, at, ops:{"Ism":{from,to}|{all:true}}, ops_by, ops_at}
--   • Bo'lim soati (from–to) — hamma uchun; xodimga alohida soat (ops) ustun turadi; {all:true} — o'sha xodimga kun bo'yi.
--   • Soat belgilanmagan bo'lsa — kun bo'yi yig'iladi.
--   • Me'yor va soatni admin (umumiy kirish ham) o'zgartiradi — kim o'zgartirgani ism bilan yoziladi.
--   • ⌨️ Typing.com mashqi soatga bog'lanmaydi.
-- Faqat sxema va funksiyalar (kontent yo'q).

-- Kim o'zgartiryapti: umumiy kirishda (kiosk) yozilgan ism, shaxsiy hisobda — profil ismi
create or replace function public.crm_academy_actor(p_by text)
returns text language sql stable security definer set search_path = public as $$
  select left(case when crm_academy_is_kiosk() or coalesce(trim(p.full_name), '') = '' then nullif(trim(coalesce(p_by, '')), '')
                   else trim(p.full_name) end, 80)
    from (select 1) x left join crm_profiles p on p.id = auth.uid();
$$;

-- "9" → "09:00", "9.30" → "09:30"; bo'sh → null; noto'g'ri → xato
create or replace function public.crm_academy_hhmm(p text)
returns text language plpgsql immutable set search_path = public as $$
declare v text := replace(replace(nullif(trim(coalesce(p, '')), ''), '.', ':'), ' ', '');
begin
  if v is null then return null; end if;
  if v ~ '^\d{1,2}$' then v := v || ':00'; end if;
  if v !~ '^([01]?\d|2[0-3]):[0-5]\d$' then raise exception 'Soat formati: SS:DD (masalan 09:00)'; end if;
  return to_char(v::time, 'HH24:MI');
end $$;

-- Oraliqni tekshirish: ikkalasi bo'sh → null (kun bo'yi); aks holda {from,to}
create or replace function public.crm_academy_win_check(p_from text, p_to text, p_dev int)
returns jsonb language plpgsql immutable set search_path = public as $$
declare f text := crm_academy_hhmm(p_from); t text := crm_academy_hhmm(p_to);
begin
  if f is null and t is null then return null; end if;
  if f is null or t is null then
    raise exception 'Soatni to‘liq yozing: «dan» va «gacha» (masalan 09:00 – 10:00) yoki ikkalasini bo‘sh qoldiring';
  end if;
  if f::time >= t::time then raise exception '«dan» soati «gacha»dan oldin bo‘lsin'; end if;
  if extract(epoch from (t::time - f::time)) / 60 < coalesce(p_dev, 0) then
    raise exception 'Oraliq juda qisqa: kamida % daqiqa bo‘lsin (kunlik me’yor)', p_dev;
  end if;
  return jsonb_build_object('from', f, 'to', t);
end $$;

-- Xodimning bugungi oralig'i: alohida soati → bo'lim soati → kun bo'yi (from = null)
create or replace function public.crm_academy_win(p_track text, p_op text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c jsonb; o jsonb;
begin
  select value -> p_track into c from crm_settings where key = 'academyDev';
  if jsonb_typeof(c) is distinct from 'object' then c := '{}'::jsonb; end if;
  o := c -> 'ops' -> trim(coalesce(p_op, ''));
  if jsonb_typeof(o) = 'object' then
    if coalesce(o ->> 'all', '') = 'true' then return jsonb_build_object('from', null, 'to', null, 'own', true); end if;
    if coalesce(o ->> 'from', '') <> '' and coalesce(o ->> 'to', '') <> '' then
      return jsonb_build_object('from', o ->> 'from', 'to', o ->> 'to', 'own', true);
    end if;
  end if;
  if coalesce(c ->> 'from', '') <> '' and coalesce(c ->> 'to', '') <> '' then
    return jsonb_build_object('from', c ->> 'from', 'to', c ->> 'to', 'own', false);
  end if;
  return jsonb_build_object('from', null, 'to', null, 'own', false);
end $$;

-- Yo'nalish xodimlari (umumiy kirish hisobisiz): Call — operator profillari + callOperators; Moliya — finance profillari
create or replace function public.crm_academy_roster(p_track text)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct q.n order by q.n), '{}'::text[]) from (
    select trim(full_name) n from crm_profiles
     where role = case when p_track = 'moliya' then 'finance' else 'operator' end
       and coalesce(trim(full_name), '') <> '' and id <> '00000000-0000-4000-a000-00000000c0de'::uuid
    union
    select trim(x) from crm_settings s,
           jsonb_array_elements_text(case when jsonb_typeof(s.value) = 'array' then s.value else '[]'::jsonb end) x
     where s.key = 'callOperators' and p_track = 'call' and trim(x) <> '') q;
$$;

-- 📖/🎬 vaqt (heartbeat) — endi soat oralig'i bilan: tashqarida yozilmaydi (credited 0, outside true)
create or replace function public.crm_academy_tick(p_name text, p_lesson text, p_read int default 0, p_video int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := crm_academy_name(p_name);
  v_now timestamp := now() at time zone 'Asia/Tashkent';
  v_day date := v_now::date;
  v_track text; r crm_academy_daily; v_cap int; v_win jsonb; v_in int;
  v_r int := least(greatest(coalesce(p_read, 0), 0), 90);
  v_v int := least(greatest(coalesce(p_video, 0), 0), 90);
begin
  select track into v_track from crm_academy_lessons where id = p_lesson;
  if v_track is null or not crm_academy_track_ok(v_track) then raise exception 'forbidden'; end if;
  v_win := crm_academy_win(v_track, v_name);
  if v_win ->> 'from' is not null then
    v_in := floor(extract(epoch from (v_now::time - (v_win ->> 'from')::time)))::int;     -- oraliq boshidan beri, s
    if v_in < 0 or (v_now::time - (v_win ->> 'to')::time) > interval '2 minutes' then   -- oxirgi bo'lak uchun 2 daqiqa
      select * into r from crm_academy_daily where op_name = v_name and day = v_day and track = v_track;
      return jsonb_build_object('day', v_day, 'read', coalesce(r.read_sec, 0), 'video', coalesce(r.video_sec, 0),
        'typing', coalesce(r.typing_sec, 0), 'credited', 0, 'outside', true, 'win', v_win, 'now', now());
    end if;
  end if;
  insert into crm_academy_daily (op_name, day, track) values (v_name, v_day, v_track) on conflict do nothing;
  select * into r from crm_academy_daily where op_name = v_name and day = v_day and track = v_track for update;
  -- real vaqtdan tez emas: oxirgi yuborishdan (va oraliq boshidan) o'tgan vaqt (+3 s), bir martada ≤ 90 s
  v_cap := least(90, case when r.last_tick_at is null then 90 else floor(extract(epoch from now() - r.last_tick_at))::int + 3 end);
  if v_in is not null then v_cap := least(v_cap, v_in + 3); end if;
  if v_r + v_v > v_cap then v_r := least(v_r, v_cap); v_v := least(v_v, v_cap - v_r); end if;
  update crm_academy_daily set read_sec = read_sec + v_r, video_sec = video_sec + v_v,
         last_tick_at = now(), updated_at = now(), user_id = auth.uid()
   where op_name = v_name and day = v_day and track = v_track
  returning * into r;
  return jsonb_build_object('day', v_day, 'read', r.read_sec, 'video', r.video_sec, 'typing', r.typing_sec,
    'credited', v_r + v_v, 'outside', false, 'win', v_win, 'now', now());
end $$;

-- Admin: kunlik me'yor + bo'lim soati. Umumiy kirishdan ham — ism majburiy. Xodimlarning alohida soatlari saqlanadi.
drop function if exists public.crm_academy_dev_cfg(text, int, int);
create or replace function public.crm_academy_dev_cfg(p_track text, p_dev int, p_typing int,
  p_from text default null, p_to text default null, p_by text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_by text; v_win jsonb; v_cur jsonb;
begin
  if coalesce(crm_role(), '') <> 'admin' then raise exception 'forbidden'; end if;
  if coalesce(p_track, '') not in ('call', 'moliya') then raise exception 'bad track'; end if;
  if p_dev is null or p_dev < 0 or p_dev > 240 or p_typing is null or p_typing < 0 or p_typing > 120 then
    raise exception 'Daqiqalar: rivojlanish 0–240, typing 0–120';
  end if;
  v_by := crm_academy_actor(p_by);
  if v_by is null then raise exception 'Kim o‘zgartirayotganini yozing (ismingiz)'; end if;
  v_win := crm_academy_win_check(p_from, p_to, p_dev);
  insert into crm_settings (key, value) values ('academyDev', '{}'::jsonb) on conflict (key) do nothing;
  select case when jsonb_typeof(value -> p_track) = 'object' then value -> p_track else '{}'::jsonb end
    into v_cur from crm_settings where key = 'academyDev' for update;
  v_cur := v_cur || jsonb_build_object('dev', p_dev, 'typing', p_typing, 'from', v_win ->> 'from', 'to', v_win ->> 'to',
                                       'by', v_by, 'at', now());
  update crm_settings set value = (case when jsonb_typeof(value) = 'object' then value else '{}'::jsonb end) || jsonb_build_object(p_track, v_cur),
         updated_at = now(), updated_by = auth.uid()
   where key = 'academyDev';
  return v_cur;
end $$;

-- Admin: xodimga alohida soat. p_from = '*' — kun bo'yi; ikkalasi bo'sh — bo'lim soatiga qaytadi.
create or replace function public.crm_academy_dev_win(p_track text, p_op text, p_from text default null, p_to text default null, p_by text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_by text; v_op text := left(trim(coalesce(p_op, '')), 80); v_win jsonb; v_cur jsonb; v_ops jsonb;
begin
  if coalesce(crm_role(), '') <> 'admin' then raise exception 'forbidden'; end if;
  if coalesce(p_track, '') not in ('call', 'moliya') then raise exception 'bad track'; end if;
  if v_op = '' then raise exception 'Xodim tanlanmagan'; end if;
  v_by := crm_academy_actor(p_by);
  if v_by is null then raise exception 'Kim o‘zgartirayotganini yozing (ismingiz)'; end if;
  insert into crm_settings (key, value) values ('academyDev', '{}'::jsonb) on conflict (key) do nothing;
  select case when jsonb_typeof(value -> p_track) = 'object' then value -> p_track else '{}'::jsonb end
    into v_cur from crm_settings where key = 'academyDev' for update;
  v_ops := case when jsonb_typeof(v_cur -> 'ops') = 'object' then v_cur -> 'ops' else '{}'::jsonb end;
  if trim(coalesce(p_from, '')) = '*' then
    v_ops := v_ops || jsonb_build_object(v_op, jsonb_build_object('all', true, 'by', v_by, 'at', now()));
  else
    v_win := crm_academy_win_check(p_from, p_to, coalesce((v_cur ->> 'dev')::int, 30));
    if v_win is null then v_ops := v_ops - v_op;
    else v_ops := v_ops || jsonb_build_object(v_op, v_win || jsonb_build_object('by', v_by, 'at', now()));
    end if;
  end if;
  v_cur := v_cur || jsonb_build_object('ops', v_ops, 'ops_by', v_by, 'ops_at', now());
  update crm_settings set value = (case when jsonb_typeof(value) = 'object' then value else '{}'::jsonb end) || jsonb_build_object(p_track, v_cur),
         updated_at = now(), updated_by = auth.uid()
   where key = 'academyDev';
  return v_cur;
end $$;

-- 🌱 Holat: + bo'lim soati (kim, qachon), mening oralig'im (win); admin — xodimlarning alohida soatlari (ops)
create or replace function public.crm_academy_dev(p_name text default null, p_track text default 'call', p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_t text := coalesce(nullif(p_track, ''), 'call');
  v_all boolean := coalesce(crm_role(), '') = 'admin';
  v_kiosk boolean := crm_academy_is_kiosk();
  v_day date := (now() at time zone 'Asia/Tashkent')::date;
  v_from date; v_me text; v_cfg jsonb;
begin
  if v_t not in ('call', 'moliya') or not crm_academy_track_ok(v_t) then raise exception 'forbidden'; end if;
  select case when v_kiosk or coalesce(trim(full_name), '') = '' then nullif(trim(coalesce(p_name, '')), '') else trim(full_name) end
    into v_me from crm_profiles where id = auth.uid();
  v_from := v_day - (least(greatest(coalesce(p_days, 14), 1), 62) - 1);
  select value -> v_t into v_cfg from crm_settings where key = 'academyDev';
  if jsonb_typeof(v_cfg) is distinct from 'object' then v_cfg := '{}'::jsonb; end if;
  return jsonb_build_object(
    'day', v_day, 'now', now(), 'all', v_all, 'realAdmin', v_all and not v_kiosk, 'kiosk', v_kiosk, 'from', v_from,
    'cfg', jsonb_build_object('dev', coalesce((v_cfg ->> 'dev')::int, 30),
                              'typing', coalesce((v_cfg ->> 'typing')::int, case when v_t = 'moliya' then 10 else 0 end),
                              'from', v_cfg ->> 'from', 'to', v_cfg ->> 'to', 'by', v_cfg ->> 'by', 'at', v_cfg ->> 'at',
                              'ops_by', v_cfg ->> 'ops_by', 'ops_at', v_cfg ->> 'ops_at'),
    'win', crm_academy_win(v_t, coalesce(v_me, '')),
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
    'roster', case when v_all then to_jsonb(crm_academy_roster(v_t)) end,
    'ops', case when v_all then case when jsonb_typeof(v_cfg -> 'ops') = 'object' then v_cfg -> 'ops' else '{}'::jsonb end end,
    'certs', case when v_all then coalesce((select jsonb_agg(jsonb_build_object('id', id, 'op', op_name, 'status', status, 'wpm', wpm, 'acc', accuracy,
               'link', link, 'path', file_path, 'note', note, 'at', created_at, 'rev', reviewed_at, 'by', reviewer)
               order by (status = 'pending') desc, created_at desc)
             from crm_academy_certs where track = v_t), '[]'::jsonb) end);
end $$;

-- 🤖 Bot (20:00 hisobot) uchun: har yo'nalish — me'yor, soat, xodimlar va bugungi daqiqalar. Faqat service_role.
create or replace function public.crm_academy_dev_report(p_day date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_day date := coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date);
  v_cfg jsonb; c jsonb; v_t text; v_out jsonb := '[]'::jsonb;
begin
  select value into v_cfg from crm_settings where key = 'academyDev';
  foreach v_t in array array['call', 'moliya'] loop
    c := case when jsonb_typeof(v_cfg -> v_t) = 'object' then v_cfg -> v_t else '{}'::jsonb end;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'track', v_t,
      'dev', coalesce((c ->> 'dev')::int, 30),
      'typing', coalesce((c ->> 'typing')::int, case when v_t = 'moliya' then 10 else 0 end),
      'from', c ->> 'from', 'to', c ->> 'to',
      'people', coalesce((select jsonb_agg(jsonb_build_object('op', p.n, 'dev', coalesce(d.read_sec + d.video_sec, 0),
                          'typing', coalesce(d.typing_sec, 0), 'win', crm_academy_win(v_t, p.n)) order by p.n)
                 from (select unnest(crm_academy_roster(v_t)) n
                       union
                       select op_name from crm_academy_daily
                        where track = v_t and day = v_day and read_sec + video_sec + typing_sec > 0) p
                 left join crm_academy_daily d on d.op_name = p.n and d.day = v_day and d.track = v_t), '[]'::jsonb)));
  end loop;
  return jsonb_build_object('day', v_day, 'dow', extract(isodow from v_day)::int, 'tracks', v_out);
end $$;

revoke all on function public.crm_academy_actor(text) from public, anon, authenticated;
revoke all on function public.crm_academy_hhmm(text) from public, anon, authenticated;
revoke all on function public.crm_academy_win_check(text, text, int) from public, anon, authenticated;
revoke all on function public.crm_academy_win(text, text) from public, anon, authenticated;
revoke all on function public.crm_academy_roster(text) from public, anon, authenticated;
revoke all on function public.crm_academy_dev_report(date) from public, anon, authenticated;
grant execute on function public.crm_academy_dev_report(date) to service_role;
revoke all on function public.crm_academy_dev_cfg(text, int, int, text, text, text) from public, anon;
revoke all on function public.crm_academy_dev_win(text, text, text, text, text) from public, anon;
grant execute on function public.crm_academy_dev_cfg(text, int, int, text, text, text) to authenticated;
grant execute on function public.crm_academy_dev_win(text, text, text, text, text) to authenticated;
