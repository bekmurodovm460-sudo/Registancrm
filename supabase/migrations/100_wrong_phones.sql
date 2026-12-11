-- =========================================================
-- 📵 Xato raqamlar: Moliya → mas'ul menejer
--   Moliyachi o'quvchi kartasida yoki "🎯 Bugungi ish"da 📵 bosadi va qaysi raqam xatoligini tanlaydi
--   (o'quvchi / ota / ona). Yozuv shu jadvalga tushadi, bot-jobs (wrongphone) Edutizim'dagi mas'ul
--   menejerga (moderator) markaz boti orqali shaxsiy xabar yuboradi. Menejer Edutizim'da to'g'irlab,
--   "✅ To'g'irladim" bosadi: bot Edutizim'dan raqamni o'qib tekshiradi. Bundan tashqari sinxron
--   nusxada raqam o'zgarsa, yozuv avtomatik yopiladi (crm_wrong_phones_check).
--   Telefon raqamlari faqat CRM'da (admin/finance) va menejerga shaxsiy xabarda ko'rinadi.
--   Edutizim'ga hech narsa yozilmaydi.
-- =========================================================
create table if not exists public.crm_wrong_phones (
  id bigint generated always as identity primary key,
  student_id text not null,
  full_name text,
  branch_id text,
  groups text,
  which text not null check (which in ('student', 'father', 'mother')),
  phone text not null,
  note text,
  by_name text,
  by_user uuid,
  manager_id text,          -- Edutizim moderator._id
  manager_name text,
  status text not null default 'open' check (status in ('open', 'sent', 'fixed', 'cancelled')),
  sent_at timestamptz,
  sent_to jsonb,            -- [{tg, name}] — kimga yetdi
  fallback boolean,         -- menejer botda yo'q → top/katta menejerlarga ketdi
  send_error text,
  mgr_done_at timestamptz,  -- menejer "✅ To'g'irladim" bosdi (Edutizim o'qilmagan bo'lsa — sinxron tekshiradi)
  mgr_done_by text,
  fixed_at timestamptz,
  fixed_by text,
  new_phone text,
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Bitta o'quvchining bitta raqami uchun bir vaqtda faqat bitta ochiq yozuv
create unique index if not exists crm_wrong_phones_open_uq on public.crm_wrong_phones (student_id, which) where status in ('open', 'sent');
create index if not exists crm_wrong_phones_status_idx on public.crm_wrong_phones (status, created_at desc);
create index if not exists crm_wrong_phones_student_idx on public.crm_wrong_phones (student_id);

alter table public.crm_wrong_phones enable row level security;
drop policy if exists crm_wrong_phones_select on public.crm_wrong_phones;
create policy crm_wrong_phones_select on public.crm_wrong_phones for select to authenticated
  using ((select crm_role()) = any (array['admin', 'finance']));
drop policy if exists crm_wrong_phones_insert on public.crm_wrong_phones;
create policy crm_wrong_phones_insert on public.crm_wrong_phones for insert to authenticated
  with check ((select crm_role()) = any (array['admin', 'finance']));
-- O'zgartirish faqat RPC (crm_wrong_phone_set) va service role (bot-jobs, edu-bot) orqali

-- Yangi yozuv: raqam, ism, guruh, filial va mas'ul menejer sinxron nusxadan olinadi (mijoz yuborganiga ishonilmaydi)
create or replace function public.crm_wrong_phones_fill() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record; ph text;
begin
  select id, full_name, groups, data into s from crm_edu_students where id = new.student_id;
  if not found then raise exception 'O‘quvchi topilmadi'; end if;
  ph := case new.which
    when 'student' then s.data->>'phoneNumber'
    when 'father' then s.data->'parent'->>'fatherPhoneNumber'
    else s.data->'parent'->>'motherPhoneNumber' end;
  if coalesce(btrim(ph), '') = '' then raise exception 'Bu raqam Edutizim’da kiritilmagan'; end if;
  new.phone := btrim(ph);
  new.full_name := s.full_name;
  new.groups := s.groups;
  new.branch_id := coalesce(nullif(s.data->'_branch'->>'id', ''), new.branch_id);
  new.manager_id := nullif(s.data->'moderator'->>'_id', '');
  new.manager_name := nullif(btrim(coalesce(nullif(s.data->'moderator'->>'fullName', ''),
    concat_ws(' ', s.data->'moderator'->>'firstName', s.data->'moderator'->>'lastName'))), '');
  new.note := nullif(btrim(left(coalesce(new.note, ''), 300)), '');
  new.by_user := auth.uid();
  new.by_name := coalesce(nullif(btrim(new.by_name), ''), (select full_name from crm_profiles where id = auth.uid()), 'Moliya');
  new.status := 'open';
  new.sent_at := null; new.sent_to := null; new.fallback := null; new.send_error := null;
  new.mgr_done_at := null; new.mgr_done_by := null; new.fixed_at := null; new.fixed_by := null; new.new_phone := null; new.reminded_at := null;
  new.created_at := now(); new.updated_at := now();
  return new;
end $$;
drop trigger if exists crm_wrong_phones_fill on public.crm_wrong_phones;
create trigger crm_wrong_phones_fill before insert on public.crm_wrong_phones for each row execute function public.crm_wrong_phones_fill();
revoke all on function public.crm_wrong_phones_fill() from public, anon, authenticated;

-- Moliya: qo'lda ✅ to'g'irlandi (ixtiyoriy yangi raqam bilan) yoki ✖️ bekor
create or replace function public.crm_wrong_phone_set(p_id bigint, p_status text, p_new_phone text default null)
returns public.crm_wrong_phones language plpgsql security definer set search_path = public as $$
declare r public.crm_wrong_phones; nm text;
begin
  if coalesce(crm_role(), '') not in ('admin', 'finance') then raise exception 'Ruxsat yo‘q'; end if;
  if p_status not in ('fixed', 'cancelled') then raise exception 'Noto‘g‘ri holat'; end if;
  nm := coalesce((select full_name from crm_profiles where id = auth.uid()), 'Moliya');
  update crm_wrong_phones set status = p_status,
    fixed_at = case when p_status = 'fixed' then now() end,
    fixed_by = nm,
    new_phone = case when p_status = 'fixed' then nullif(btrim(left(coalesce(p_new_phone, ''), 40)), '') end,
    updated_at = now()
  where id = p_id and status in ('open', 'sent')
  returning * into r;
  if r.id is null then raise exception 'Yozuv topilmadi yoki allaqachon yopilgan'; end if;
  return r;
end $$;
revoke all on function public.crm_wrong_phone_set(bigint, text, text) from public, anon;
grant execute on function public.crm_wrong_phone_set(bigint, text, text) to authenticated;

-- Avto-tekshiruv: sinxron nusxada (crm_edu_students) raqam o'zgargan bo'lsa → ✅ to'g'irlandi.
-- bot-jobs cron (har 10 daqiqada) va Moliya → 📵 Xato raqamlar ochilganda chaqiriladi.
create or replace function public.crm_wrong_phones_check() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' and coalesce(crm_role(), '') not in ('admin', 'finance') then
    raise exception 'Ruxsat yo‘q';
  end if;
  with cur as (
    select w.id, nullif(btrim(case w.which
        when 'student' then s.data->>'phoneNumber'
        when 'father' then s.data->'parent'->>'fatherPhoneNumber'
        else s.data->'parent'->>'motherPhoneNumber' end), '') ph
    from crm_wrong_phones w join crm_edu_students s on s.id = w.student_id
    where w.status in ('open', 'sent')
  )
  update crm_wrong_phones w set status = 'fixed', fixed_at = now(),
    fixed_by = coalesce(w.mgr_done_by, 'Edutizim (sinxron)'), new_phone = cur.ph, updated_at = now()
  from cur
  where cur.id = w.id
    and right(regexp_replace(coalesce(cur.ph, ''), '\D', '', 'g'), 9) <> right(regexp_replace(w.phone, '\D', '', 'g'), 9);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.crm_wrong_phones_check() from public, anon;
grant execute on function public.crm_wrong_phones_check() to authenticated, service_role;
