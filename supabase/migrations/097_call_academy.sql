-- 🎓 Call CRM Akademiya: darslik (kitob), video darslar, bob testlari va imtihonlar.
-- Bu faylda FAQAT sxema va funksiyalar bor. Kontent (kitob matni, savollar, javob kalitlari,
-- video ssenariylari) repoga yozilmaydi — u bazaga (RLS) va yopiq 'call-academy' bucket'iga joylanadi.

-- =========================================================
-- Jadvallar
-- =========================================================
create table if not exists public.crm_academy_lessons (
  id text primary key,                         -- 'k00' kirish, 'b01'..'b16' boblar, 'ilova'
  no int not null,                             -- tartib raqami
  title text not null,
  subtitle text,
  pages text,                                  -- kitobdagi betlar, masalan '6–9'
  body_md text,                                -- mini-markup (brauzerda HTML'ga aylanadi)
  key_points jsonb not null default '[]',
  slides jsonb not null default '[]',          -- video ssenariysi: [{title, bullets[], narration}]
  video_path text,
  video_sec int,
  video_status text not null default 'none' check (video_status in ('none','queued','rendering','done','error')),
  video_error text,
  attempts int not null default 0,
  started_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_academy_questions (
  id bigserial primary key,
  lesson_id text not null references public.crm_academy_lessons(id) on delete cascade,
  kind text not null default 'test' check (kind in ('test','calc','case')),
  q text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  answer smallint not null,
  explain text,
  page int,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (answer >= 0 and answer < jsonb_array_length(options))
);
create index if not exists crm_academy_questions_lesson on public.crm_academy_questions (lesson_id, kind) where active;

create table if not exists public.crm_academy_progress (
  op_name text not null,
  lesson_id text not null references public.crm_academy_lessons(id) on delete cascade,
  user_id uuid,
  read_at timestamptz,
  video_pct int not null default 0,
  video_done_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (op_name, lesson_id)
);

create table if not exists public.crm_academy_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  op_name text not null,
  exam text not null,                          -- 'b01'..'b16', 'narx', 'vaziyat', 'final'
  items jsonb not null,                        -- [{q: savol id, o: [ko'rsatilgan tartib → asl variant indeksi]}]
  answers jsonb,
  score int,
  total int not null,
  pct int,
  passed boolean,
  late boolean,
  started_at timestamptz not null default now(),
  deadline timestamptz not null,
  finished_at timestamptz
);
create index if not exists crm_academy_attempts_op on public.crm_academy_attempts (op_name, exam, started_at desc);

-- Darslarni admin/operator o'qiydi; savollar, progress va urinishlar faqat funksiyalar orqali (javob kaliti brauzerga chiqmaydi)
alter table public.crm_academy_lessons enable row level security;
alter table public.crm_academy_questions enable row level security;
alter table public.crm_academy_progress enable row level security;
alter table public.crm_academy_attempts enable row level security;
drop policy if exists acad_lessons_read on public.crm_academy_lessons;
create policy acad_lessons_read on public.crm_academy_lessons for select to authenticated
  using ((select public.crm_role()) in ('admin','operator'));

-- =========================================================
-- Yordamchilar
-- =========================================================
create or replace function public.crm_academy_is_kiosk()
returns boolean language sql stable as $$
  select auth.uid() is not distinct from '00000000-0000-4000-a000-00000000c0de'::uuid
$$;

-- Kim topshiryapti: shaxsiy kirishda — profil ismi, umumiy (kiosk) hisobda — "Men kimman?" dan tanlangan ism
create or replace function public.crm_academy_name(p_name text)
returns text language plpgsql stable security definer set search_path = public as $$
declare r text; n text;
begin
  select role, full_name into r, n from crm_profiles where id = auth.uid();
  if coalesce(r, '') not in ('admin','operator') then raise exception 'forbidden'; end if;
  if crm_academy_is_kiosk() or coalesce(trim(n), '') = '' then n := p_name; end if;
  n := left(trim(coalesce(n, '')), 80);
  if n = '' then raise exception 'Ism tanlanmagan — yuqorida "Men kimman?" dan ismingizni tanlang'; end if;
  return n;
end $$;

-- Imtihon sozlamalari: savollar soni, daqiqa, o'tish foizi
create or replace function public.crm_academy_cfg(p_exam text)
returns jsonb language sql immutable as $$
  select case
    when p_exam ~ '^b[0-9]{2}$' then '{"n":10,"min":10,"pass":80,"title":"Bob testi"}'::jsonb
    when p_exam = 'narx' then '{"n":15,"min":15,"pass":90,"title":"Markaz va narxlar"}'::jsonb
    when p_exam = 'vaziyat' then '{"n":15,"min":20,"pass":80,"title":"Vaziyatlar"}'::jsonb
    when p_exam = 'final' then '{"n":30,"min":40,"pass":80,"title":"Yakuniy imtihon"}'::jsonb
  end
$$;

-- Urinishdagi savollarni (kalitsiz, aralashtirilgan variantlar bilan) qaytaradi
create or replace function public.crm_academy_items_public(p_items jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'i', it.ord - 1, 'q', q.q, 'kind', q.kind, 'lesson', q.lesson_id,
      'options', (select jsonb_agg(q.options -> ((o.v #>> '{}')::int) order by o.ord) from jsonb_array_elements(it.v -> 'o') with ordinality o(v, ord))
    ) order by it.ord), '[]'::jsonb)
  from jsonb_array_elements(p_items) with ordinality it(v, ord)
  join crm_academy_questions q on q.id = (it.v ->> 'q')::bigint
$$;
revoke all on function public.crm_academy_items_public(jsonb) from public, anon, authenticated;

-- =========================================================
-- Testni boshlash: tasodifiy savollar, variantlar aralashtiriladi, javob kaliti qaytarilmaydi.
-- Tugallanmagan urinish bo'lsa — o'sha davom ettiriladi (taymer to'xtamaydi).
-- =========================================================
create or replace function public.crm_academy_start(p_exam text, p_name text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := crm_academy_name(p_name);
  v_admin boolean := crm_role() = 'admin' and not crm_academy_is_kiosk();
  cfg jsonb := crm_academy_cfg(p_exam);
  v_title text;
  v_items jsonb;
  v_passed int;
  v_need int;
  a crm_academy_attempts;
begin
  if cfg is null then raise exception 'Noma''lum imtihon'; end if;
  if p_exam ~ '^b[0-9]{2}$' then
    select title into v_title from crm_academy_lessons where id = p_exam;
    if v_title is null then raise exception 'Bob topilmadi'; end if;
  else
    v_title := cfg ->> 'title';
  end if;

  select * into a from crm_academy_attempts
   where op_name = v_name and exam = p_exam and finished_at is null and deadline > now()
   order by started_at desc limit 1;

  if a.id is null then
    if p_exam = 'final' and not v_admin then
      select count(*) into v_need from crm_academy_lessons where id ~ '^b[0-9]{2}$';
      select count(distinct exam) into v_passed from crm_academy_attempts
       where op_name = v_name and passed and exam ~ '^b[0-9]{2}$';
      if v_passed < v_need then
        raise exception 'Yakuniy imtihon barcha bob testlaridan o''tilgach ochiladi (% / %)', v_passed, v_need;
      end if;
      if exists (select 1 from crm_academy_attempts where op_name = v_name and exam = 'final'
                  and (started_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date) then
        raise exception 'Yakuniy imtihonni kuniga 1 marta topshirish mumkin — ertaga qayta urinib ko''ring';
      end if;
    end if;

    with pool as (
      select q.id, q.options, q.lesson_id from crm_academy_questions q
      where q.active and case
        when p_exam ~ '^b[0-9]{2}$' then q.lesson_id = p_exam
        when p_exam = 'narx' then q.lesson_id in ('b02','b10')
        when p_exam = 'vaziyat' then q.kind = 'case'
        else q.lesson_id ~ '^b[0-9]{2}$' end
    ), ranked as (
      select p.*, row_number() over (partition by case when p_exam = 'final' then p.lesson_id else '' end order by random()) rn from pool p
    ), pick as (
      select * from ranked where p_exam <> 'final' or rn <= 2 order by random() limit (cfg ->> 'n')::int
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

-- =========================================================
-- Topshirish: serverda baholanadi; natija + har savol bo'yicha to'g'ri javob, izoh va kitob beti
-- =========================================================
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
  if coalesce(crm_role(), '') not in ('admin','operator') then raise exception 'forbidden'; end if;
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

-- O'qildi / video ko'rildi belgisi
create or replace function public.crm_academy_mark(p_name text, p_lesson text, p_kind text, p_pct int default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text := crm_academy_name(p_name); v_pct int := least(100, greatest(0, coalesce(p_pct, 0)));
begin
  if not exists (select 1 from crm_academy_lessons where id = p_lesson) then raise exception 'Bob topilmadi'; end if;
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

-- Natijalar: admin hammani, operator faqat o'zini ko'radi
create or replace function public.crm_academy_board(p_name text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r text := crm_role(); v_me text; v_all boolean;
begin
  if coalesce(r, '') not in ('admin','operator') then raise exception 'forbidden'; end if;
  select case when crm_academy_is_kiosk() or coalesce(trim(full_name), '') = '' then nullif(trim(coalesce(p_name, '')), '') else trim(full_name) end
    into v_me from crm_profiles where id = auth.uid();
  v_all := r = 'admin';
  return jsonb_build_object(
    'me', v_me, 'all', v_all, 'realAdmin', v_all and not crm_academy_is_kiosk(),
    'exams', jsonb_build_object('lesson', crm_academy_cfg('b01'), 'narx', crm_academy_cfg('narx'), 'vaziyat', crm_academy_cfg('vaziyat'), 'final', crm_academy_cfg('final')),
    'pool', coalesce((select jsonb_object_agg(k, n) from (
        select lesson_id k, count(*) n from crm_academy_questions where active group by 1
        union all select 'case', count(*) from crm_academy_questions where active and kind = 'case') t), '{}'::jsonb),
    'progress', coalesce((select jsonb_agg(jsonb_build_object('op', op_name, 'l', lesson_id, 'read', read_at, 'vp', video_pct, 'vd', video_done_at))
        from crm_academy_progress where v_all or op_name = v_me), '[]'::jsonb),
    'best', coalesce((select jsonb_agg(jsonb_build_object('op', op_name, 'exam', exam, 'best', best, 'passed', passed, 'tries', tries, 'last', last))
        from (select op_name, exam, max(pct) best, bool_or(coalesce(passed, false)) passed, count(*) tries, max(finished_at) last
                from crm_academy_attempts where finished_at is not null and (v_all or op_name = v_me) group by 1, 2) t), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by (x ->> 'at') desc) from (
        select jsonb_build_object('op', op_name, 'exam', exam, 'pct', pct, 'passed', passed, 'at', finished_at) x
          from crm_academy_attempts where finished_at is not null and (v_all or op_name = v_me) order by finished_at desc limit 60) t), '[]'::jsonb));
end $$;

-- Savollarni ko'rib chiqish (javoblari bilan) — faqat haqiqiy admin, umumiy hisob emas
create or replace function public.crm_academy_questions_admin(p_lesson text default null)
returns setof public.crm_academy_questions language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(crm_role(), '') <> 'admin' or crm_academy_is_kiosk() then raise exception 'forbidden'; end if;
  return query select * from crm_academy_questions where p_lesson is null or lesson_id = p_lesson order by lesson_id, kind, id;
end $$;

-- Video render navbati (GitHub Actions → edu-app, service role): bitta darsni atomik olish
create or replace function public.crm_academy_render_next()
returns setof public.crm_academy_lessons language sql security definer set search_path = public as $$
  update crm_academy_lessons set video_status = 'rendering', attempts = attempts + 1, started_at = now(), updated_at = now()
  where id = (
    select id from crm_academy_lessons
    where video_status = 'queued' or (video_status = 'rendering' and started_at < now() - interval '40 minutes' and attempts < 6)
    order by no limit 1 for update skip locked)
  returning *;
$$;

revoke all on function public.crm_academy_name(text) from public, anon;
revoke all on function public.crm_academy_start(text, text) from public, anon;
revoke all on function public.crm_academy_submit(uuid, jsonb) from public, anon;
revoke all on function public.crm_academy_mark(text, text, text, int) from public, anon;
revoke all on function public.crm_academy_board(text) from public, anon;
revoke all on function public.crm_academy_questions_admin(text) from public, anon;
revoke all on function public.crm_academy_render_next() from public, anon, authenticated;
grant execute on function public.crm_academy_start(text, text) to authenticated;
grant execute on function public.crm_academy_submit(uuid, jsonb) to authenticated;
grant execute on function public.crm_academy_mark(text, text, text, int) to authenticated;
grant execute on function public.crm_academy_board(text) to authenticated;
grant execute on function public.crm_academy_questions_admin(text) to authenticated;

-- =========================================================
-- Yopiq bucket: video/<id>.mp4, tts/<id>/<n>-<hash>.wav (ovoz keshi), book.pdf
-- =========================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('call-academy', 'call-academy', false, 52428800, array['video/mp4','audio/wav','audio/x-wav','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists call_acad_select on storage.objects;
create policy call_acad_select on storage.objects for select to authenticated
  using (bucket_id = 'call-academy' and (select public.crm_role()) in ('admin', 'operator'));
drop policy if exists call_acad_insert on storage.objects;
create policy call_acad_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'call-academy' and (select public.crm_role()) = 'admin');
drop policy if exists call_acad_update on storage.objects;
create policy call_acad_update on storage.objects for update to authenticated
  using (bucket_id = 'call-academy' and (select public.crm_role()) = 'admin');
drop policy if exists call_acad_delete on storage.objects;
create policy call_acad_delete on storage.objects for delete to authenticated
  using (bucket_id = 'call-academy' and (select public.crm_role()) = 'admin');
