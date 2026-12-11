-- 🎓 Akademiya yo'nalishlari: 'call' (Call CRM — operatorlar) va 'moliya' (Moliya — moliyachilar).
-- Faqat sxema va funksiyalar; kontent (matn, savollar, kalitlar) repoga yozilmaydi.
--   call   — bob testlari b01..b16, 'narx', 'vaziyat', 'final'
--   moliya — modul testlari m01..m99, 'mfinal'
-- Ruxsat: admin — hammasi; operator — call; finance — moliya.

alter table public.crm_academy_lessons add column if not exists track text not null default 'call';
do $$ begin
  alter table public.crm_academy_lessons add constraint crm_academy_lessons_track_chk check (track in ('call', 'moliya'));
exception when duplicate_object then null; end $$;

create or replace function public.crm_academy_track_ok(p_track text)
returns boolean language sql stable security definer set search_path = public as $$
  select case coalesce(crm_role(), '')
    when 'admin' then true
    when 'operator' then p_track = 'call'
    when 'finance' then p_track = 'moliya'
    else false end
$$;

create or replace function public.crm_academy_exam_track(p_exam text)
returns text language sql immutable as $$
  select case when p_exam ~ '^m[0-9]{2}$' or p_exam = 'mfinal' then 'moliya' else 'call' end
$$;

drop policy if exists acad_lessons_read on public.crm_academy_lessons;
create policy acad_lessons_read on public.crm_academy_lessons for select to authenticated
  using (public.crm_academy_track_ok(track));

-- Kim topshiryapti (moliyachi ham)
create or replace function public.crm_academy_name(p_name text)
returns text language plpgsql stable security definer set search_path = public as $$
declare r text; n text;
begin
  select role, full_name into r, n from crm_profiles where id = auth.uid();
  if coalesce(r, '') not in ('admin', 'operator', 'finance') then raise exception 'forbidden'; end if;
  if crm_academy_is_kiosk() or coalesce(trim(n), '') = '' then n := p_name; end if;
  n := left(trim(coalesce(n, '')), 80);
  if n = '' then raise exception 'Ism tanlanmagan — yuqorida "Men kimman?" dan ismingizni tanlang'; end if;
  return n;
end $$;

create or replace function public.crm_academy_cfg(p_exam text)
returns jsonb language sql immutable as $$
  select case
    when p_exam ~ '^[bm][0-9]{2}$' then '{"n":10,"min":10,"pass":80,"title":"Bob testi"}'::jsonb
    when p_exam = 'narx' then '{"n":15,"min":15,"pass":90,"title":"Markaz va narxlar"}'::jsonb
    when p_exam = 'vaziyat' then '{"n":15,"min":20,"pass":80,"title":"Vaziyatlar"}'::jsonb
    when p_exam = 'final' then '{"n":30,"min":40,"pass":80,"title":"Yakuniy imtihon"}'::jsonb
    when p_exam = 'mfinal' then '{"n":30,"min":40,"pass":80,"title":"Moliya yakuniy imtihoni"}'::jsonb
  end
$$;

-- Testni boshlash (yo'nalish ruxsati bilan). Yakuniy imtihonda har bobdan teng ulush olinadi.
create or replace function public.crm_academy_start(p_exam text, p_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := crm_academy_name(p_name);
  v_admin boolean := crm_role() = 'admin' and not crm_academy_is_kiosk();
  cfg jsonb := crm_academy_cfg(p_exam);
  v_final boolean := p_exam in ('final', 'mfinal');
  v_re text := case when p_exam = 'mfinal' then '^m[0-9]{2}$' else '^b[0-9]{2}$' end;
  v_cap int;
  v_title text;
  v_items jsonb;
  v_passed int;
  v_need int;
  a crm_academy_attempts;
begin
  if cfg is null then raise exception 'Noma''lum imtihon'; end if;
  if not crm_academy_track_ok(crm_academy_exam_track(p_exam)) then raise exception 'forbidden'; end if;
  if p_exam ~ '^[bm][0-9]{2}$' then
    select title into v_title from crm_academy_lessons where id = p_exam;
    if v_title is null then raise exception 'Bob topilmadi'; end if;
  else
    v_title := cfg ->> 'title';
  end if;

  select * into a from crm_academy_attempts
   where op_name = v_name and exam = p_exam and finished_at is null and deadline > now()
   order by started_at desc limit 1;

  if a.id is null then
    if v_final and not v_admin then
      select count(*) into v_need from crm_academy_lessons where id ~ v_re;
      select count(distinct exam) into v_passed from crm_academy_attempts
       where op_name = v_name and passed and exam ~ v_re;
      if v_passed < v_need then
        raise exception 'Yakuniy imtihon barcha bob testlaridan o''tilgach ochiladi (% / %)', v_passed, v_need;
      end if;
      if exists (select 1 from crm_academy_attempts where op_name = v_name and exam = p_exam
                  and (started_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date) then
        raise exception 'Yakuniy imtihonni kuniga 1 marta topshirish mumkin — ertaga qayta urinib ko''ring';
      end if;
    end if;
    select ceil((cfg ->> 'n')::numeric / greatest(1, count(distinct lesson_id)))::int into v_cap
      from crm_academy_questions where active and lesson_id ~ v_re;

    with pool as (
      select q.id, q.options, q.lesson_id from crm_academy_questions q
      where q.active and case
        when p_exam ~ '^[bm][0-9]{2}$' then q.lesson_id = p_exam
        when p_exam = 'narx' then q.lesson_id in ('b02', 'b10')
        when p_exam = 'vaziyat' then q.kind = 'case' and q.lesson_id ~ '^b[0-9]{2}$'
        else q.lesson_id ~ v_re end
    ), ranked as (
      select p.*, row_number() over (partition by case when v_final then p.lesson_id else '' end order by random()) rn from pool p
    ), pick as (
      select * from ranked where not v_final or rn <= v_cap order by random() limit (cfg ->> 'n')::int
    )
    select jsonb_agg(jsonb_build_object('q', id,
             'o', (select jsonb_agg(g order by random()) from generate_series(0, jsonb_array_length(options) - 1) g)))
      into v_items from pick;
    if v_items is null then raise exception 'Bu test uchun savollar hali qo''shilmagan'; end if;

    insert into crm_academy_attempts (user_id, op_name, exam, items, total, deadline)
    values (auth.uid(), v_name, p_exam, v_items, jsonb_array_length(v_items), now() + make_interval(mins => (cfg ->> 'min')::int))
    returning * into a;
  end if;

  return jsonb_build_object('attempt', a.id, 'exam', p_exam, 'title', v_title, 'name', v_name,
    'pass', (cfg ->> 'pass')::int, 'minutes', (cfg ->> 'min')::int, 'total', a.total,
    'deadline', a.deadline, 'now', now(), 'questions', crm_academy_items_public(a.items));
end $$;

-- Topshirish (moliyachi ham; urinish egasi tekshiriladi)
create or replace function public.crm_academy_submit(p_attempt uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a crm_academy_attempts;
  cfg jsonb;
  v_score int;
  v_review jsonb;
  v_late boolean;
  v_pct int;
  v_passed boolean;
begin
  if coalesce(crm_role(), '') not in ('admin', 'operator', 'finance') then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'Javoblar noto''g''ri'; end if;
  select * into a from crm_academy_attempts where id = p_attempt for update;
  if a.id is null or a.user_id is distinct from auth.uid() then raise exception 'Urinish topilmadi'; end if;
  if a.finished_at is not null then raise exception 'Bu test allaqachon topshirilgan'; end if;
  cfg := crm_academy_cfg(a.exam);
  v_late := now() > a.deadline + interval '2 minutes';

  with x as (
    select (it.ord - 1)::int as i, q.q, q.kind, q.lesson_id, q.options, q.answer, q.explain, q.page, it.v -> 'o' as perm,
           case when jsonb_typeof(p_answers -> (it.ord::int - 1)) = 'number' then (p_answers ->> (it.ord::int - 1))::int end as your
    from jsonb_array_elements(a.items) with ordinality it(v, ord)
    join crm_academy_questions q on q.id = (it.v ->> 'q')::bigint
  ), y as (
    select x.*,
      (select (o.ord - 1)::int from jsonb_array_elements(x.perm) with ordinality o(v, ord) where (o.v #>> '{}')::int = x.answer) as correct,
      (select jsonb_agg(x.options -> ((o.v #>> '{}')::int) order by o.ord) from jsonb_array_elements(x.perm) with ordinality o(v, ord)) as shown
    from x
  )
  select count(*) filter (where your = correct)::int,
         coalesce(jsonb_agg(jsonb_build_object('i', i, 'q', q, 'kind', kind, 'lesson', lesson_id, 'options', shown,
           'your', your, 'correct', correct, 'ok', coalesce(your = correct, false), 'explain', explain, 'page', page) order by i), '[]'::jsonb)
    into v_score, v_review from y;

  v_pct := round(v_score * 100.0 / greatest(a.total, 1));
  v_passed := not v_late and v_pct >= (cfg ->> 'pass')::int;
  update crm_academy_attempts set answers = p_answers, score = v_score, pct = v_pct, passed = v_passed, late = v_late, finished_at = now()
   where id = a.id;
  return jsonb_build_object('exam', a.exam, 'score', v_score, 'total', a.total, 'pct', v_pct, 'passed', v_passed,
    'pass', (cfg ->> 'pass')::int, 'late', v_late, 'review', v_review);
end $$;

create or replace function public.crm_academy_mark(p_name text, p_lesson text, p_kind text, p_pct int default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text := crm_academy_name(p_name); v_pct int := least(100, greatest(0, coalesce(p_pct, 0))); v_track text;
begin
  select track into v_track from crm_academy_lessons where id = p_lesson;
  if v_track is null then raise exception 'Bob topilmadi'; end if;
  if not crm_academy_track_ok(v_track) then raise exception 'forbidden'; end if;
  insert into crm_academy_progress (op_name, lesson_id, user_id) values (v_name, p_lesson, auth.uid()) on conflict do nothing;
  if p_kind = 'read' then
    update crm_academy_progress set read_at = coalesce(read_at, now()), user_id = auth.uid(), updated_at = now()
     where op_name = v_name and lesson_id = p_lesson;
  elsif p_kind = 'video' then
    update crm_academy_progress set video_pct = greatest(video_pct, v_pct),
           video_done_at = case when v_pct >= 90 then coalesce(video_done_at, now()) else video_done_at end,
           user_id = auth.uid(), updated_at = now()
     where op_name = v_name and lesson_id = p_lesson;
  else
    raise exception 'Noma''lum belgi';
  end if;
end $$;

-- Natijalar (yo'nalish bo'yicha): admin hammani, operator/moliyachi faqat o'zini ko'radi
drop function if exists public.crm_academy_board(text);
create or replace function public.crm_academy_board(p_name text default null, p_track text default 'call')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := crm_role(); v_me text; v_all boolean; v_t text := coalesce(nullif(p_track, ''), 'call');
begin
  if not crm_academy_track_ok(v_t) then raise exception 'forbidden'; end if;
  select case when crm_academy_is_kiosk() or coalesce(trim(full_name), '') = '' then nullif(trim(coalesce(p_name, '')), '') else trim(full_name) end
    into v_me from crm_profiles where id = auth.uid();
  v_all := r = 'admin';
  return jsonb_build_object(
    'me', v_me, 'all', v_all, 'realAdmin', v_all and not crm_academy_is_kiosk(), 'track', v_t,
    'exams', case when v_t = 'moliya'
      then jsonb_build_object('lesson', crm_academy_cfg('m01'), 'mfinal', crm_academy_cfg('mfinal'))
      else jsonb_build_object('lesson', crm_academy_cfg('b01'), 'narx', crm_academy_cfg('narx'), 'vaziyat', crm_academy_cfg('vaziyat'), 'final', crm_academy_cfg('final')) end,
    'pool', coalesce((select jsonb_object_agg(k, n) from (
        select q.lesson_id k, count(*) n from crm_academy_questions q join crm_academy_lessons l on l.id = q.lesson_id
         where q.active and l.track = v_t group by 1
        union all
        select 'case', count(*) from crm_academy_questions q join crm_academy_lessons l on l.id = q.lesson_id
         where q.active and q.kind = 'case' and l.track = v_t) t), '{}'::jsonb),
    'progress', coalesce((select jsonb_agg(jsonb_build_object('op', p.op_name, 'l', p.lesson_id, 'read', p.read_at, 'vp', p.video_pct, 'vd', p.video_done_at))
        from crm_academy_progress p join crm_academy_lessons l on l.id = p.lesson_id
       where l.track = v_t and (v_all or p.op_name = v_me)), '[]'::jsonb),
    'best', coalesce((select jsonb_agg(jsonb_build_object('op', op_name, 'exam', exam, 'best', best, 'passed', passed, 'tries', tries, 'last', last))
        from (select op_name, exam, max(pct) best, bool_or(coalesce(passed, false)) passed, count(*) tries, max(finished_at) last
                from crm_academy_attempts
               where finished_at is not null and crm_academy_exam_track(exam) = v_t and (v_all or op_name = v_me) group by 1, 2) t), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by (x ->> 'at') desc) from (
        select jsonb_build_object('op', op_name, 'exam', exam, 'pct', pct, 'passed', passed, 'at', finished_at) x
          from crm_academy_attempts
         where finished_at is not null and crm_academy_exam_track(exam) = v_t and (v_all or op_name = v_me)
         order by finished_at desc limit 60) t), '[]'::jsonb),
    'open', coalesce((select jsonb_agg(jsonb_build_object('exam', exam, 'deadline', deadline))
        from crm_academy_attempts
       where op_name = v_me and finished_at is null and deadline > now() and crm_academy_exam_track(exam) = v_t), '[]'::jsonb),
    'triedToday', coalesce((select jsonb_agg(distinct exam)
        from crm_academy_attempts
       where op_name = v_me and exam in ('final', 'mfinal') and crm_academy_exam_track(exam) = v_t
         and (started_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date), '[]'::jsonb));
end $$;

-- Admin: noto'g'ri savolni nofaol qilish / qaytarish (umumiy hisob emas)
create or replace function public.crm_academy_question_active(p_id bigint, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(crm_role(), '') <> 'admin' or crm_academy_is_kiosk() then raise exception 'forbidden'; end if;
  update crm_academy_questions set active = p_active where id = p_id;
end $$;

-- Admin: videoni (qayta) navbatga qo'yish
create or replace function public.crm_academy_video_queue(p_lesson text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(crm_role(), '') <> 'admin' or crm_academy_is_kiosk() then raise exception 'forbidden'; end if;
  update crm_academy_lessons set video_status = 'queued', attempts = 0, video_error = null, updated_at = now() where id = p_lesson;
  if not found then raise exception 'Bob topilmadi'; end if;
end $$;

revoke all on function public.crm_academy_track_ok(text) from public, anon;
revoke all on function public.crm_academy_board(text, text) from public, anon;
revoke all on function public.crm_academy_question_active(bigint, boolean) from public, anon;
revoke all on function public.crm_academy_video_queue(text) from public, anon;
grant execute on function public.crm_academy_track_ok(text) to authenticated;
grant execute on function public.crm_academy_board(text, text) to authenticated;
grant execute on function public.crm_academy_question_active(bigint, boolean) to authenticated;
grant execute on function public.crm_academy_video_queue(text) to authenticated;

-- Bucket: moliyachi ham o'qiydi (video/<id>.mp4, pdf/<track>.pdf)
drop policy if exists call_acad_select on storage.objects;
create policy call_acad_select on storage.objects for select to authenticated
  using (bucket_id = 'call-academy' and (select public.crm_role()) in ('admin', 'operator', 'finance'));
