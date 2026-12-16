-- 014: Kutubxona ishini tizimlashtirish
--   * Inventar daftari (har bir nusxa: inv. №, kelib tushish manbai, narx, holat, hisobdan chiqarish)
--   * Kundalik tashriflar hisobi (kitobxon toifasi va maqsadi bo'yicha)
--   * Ommaviy tadbirlar jurnali (taqdimot, uchrashuv, davra suhbati...)
--   * Kitob bron qilish (botdan) — kutubxonachi tayyorlaydi, botga xabar ketadi
--   * Kengaytirilgan oylik/yillik hisobot

-- ---------- Inventar (nusxalar) ----------
create table if not exists public.ka_copies (
  id bigserial primary key,
  book_id bigint not null references public.ka_books(id) on delete cascade,
  inv_no text not null unique,
  status text not null default 'fond' check (status in ('fond', 'berilgan', 'yoqolgan', 'chiqarilgan')),
  source text not null default 'sotib olish' check (source in ('sotib olish', 'sovga', 'homiylik', 'almashinuv', 'boshqa')),
  price numeric(12, 2),
  act_no text,
  acquired_at date not null default current_date,
  written_off_at date,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists ka_copies_book_idx on public.ka_copies (book_id);

alter table public.ka_loans add column if not exists copy_id bigint references public.ka_copies(id) on delete set null;

-- Nusxa holatini kitob berish/qaytarish bilan sinxron saqlash
create or replace function public.ka_loan_copy_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.copy_id is not null then
    update ka_copies set status = case when new.returned_at is null then 'berilgan' else 'fond' end
      where id = new.copy_id and status in ('fond', 'berilgan');
  end if;
  if tg_op = 'UPDATE' and old.copy_id is not null and old.copy_id is distinct from new.copy_id then
    update ka_copies set status = 'fond' where id = old.copy_id and status = 'berilgan';
  end if;
  return new;
end $$;
drop trigger if exists ka_loan_copy_sync on public.ka_loans;
create trigger ka_loan_copy_sync after insert or update of returned_at, copy_id on public.ka_loans
  for each row execute function public.ka_loan_copy_sync();

-- Nusxalar soni (ka_books.copies) inventardan avtomatik hisoblansin
create or replace function public.ka_copies_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare b bigint := coalesce(new.book_id, old.book_id);
begin
  update ka_books set copies = (select count(*) from ka_copies where book_id = b and status in ('fond', 'berilgan')) where id = b;
  if tg_op = 'UPDATE' and old.book_id <> new.book_id then
    update ka_books set copies = (select count(*) from ka_copies where book_id = old.book_id and status in ('fond', 'berilgan')) where id = old.book_id;
  end if;
  return null;
end $$;
drop trigger if exists ka_copies_count on public.ka_copies;
create trigger ka_copies_count after insert or update or delete on public.ka_copies
  for each row execute function public.ka_copies_count();

-- Keyingi inventar raqami (faqat raqamli inv. № lar ichidan)
create or replace function public.ka_next_inv() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(max(inv_no::bigint), 0) + 1 from ka_copies where inv_no ~ '^[0-9]{1,15}$'
$$;

-- ---------- Tashriflar ----------
create table if not exists public.ka_visits (
  id bigserial primary key,
  day date not null default current_date,
  kind text not null default 'kattalar' check (kind in ('maktab', 'talaba', 'kattalar', 'bola', 'boshqa')),
  purpose text not null default 'kitob' check (purpose in ('kitob', 'oqish_zali', 'tadbir', 'internet', 'maslahat')),
  cnt int not null default 1 check (cnt between 1 and 1000),
  member_id bigint references public.ka_members(id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ka_visits_day_idx on public.ka_visits (day);

-- ---------- Tadbirlar ----------
create table if not exists public.ka_events (
  id bigserial primary key,
  title text not null,
  kind text not null default 'uchrashuv' check (kind in ('taqdimot', 'uchrashuv', 'davra', 'kitobxonlik_soati', 'korgazma', 'tanlov', 'boshqa')),
  held_at timestamptz not null default now(),
  place text,
  audience int not null default 0 check (audience >= 0),
  partner text,
  description text,
  photo_paths text[] not null default '{}',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ka_events_held_idx on public.ka_events (held_at);

-- ---------- Bron ----------
create table if not exists public.ka_reservations (
  id bigserial primary key,
  book_id bigint not null references public.ka_books(id) on delete cascade,
  member_id bigint not null references public.ka_members(id) on delete cascade,
  status text not null default 'new' check (status in ('new', 'ready', 'done', 'cancelled')),
  note text,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  closed_at timestamptz
);
create unique index if not exists ka_reservations_active_uq on public.ka_reservations (book_id, member_id) where status in ('new', 'ready');

-- ---------- RLS ----------
do $$
declare t text;
begin
  foreach t in array array['ka_copies', 'ka_visits', 'ka_events', 'ka_reservations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format($p$create policy %I_select on public.%I for select to authenticated
      using ((select public.ka_role()) in ('admin','moderator','kassir'))$p$, t, t);
    execute format('drop policy if exists %I_write on public.%I', t, t);
    execute format($p$create policy %I_write on public.%I for all to authenticated
      using ((select public.ka_role()) in ('admin','moderator','kassir')) with check ((select public.ka_role()) in ('admin','moderator','kassir'))$p$, t, t);
  end loop;
  foreach t in array array['ka_reservations', 'ka_visits'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
revoke all on function public.ka_next_inv() from public;
grant execute on function public.ka_next_inv() to authenticated;

-- ---------- Kengaytirilgan hisobot ----------
create or replace function public.ka_library_report(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.ka_is(array['admin','moderator','kassir']) then raise exception 'ruxsat yo''q'; end if;
  select jsonb_build_object(
    'issued', (select count(*) from ka_loans where issued_at >= p_from and issued_at < p_to),
    'returned', (select count(*) from ka_loans where returned_at >= p_from and returned_at < p_to),
    'on_hand', (select count(*) from ka_loans where returned_at is null),
    'overdue', (select count(*) from ka_loans where returned_at is null and due_at < now()),
    'readers', (select count(distinct coalesce(member_id::text, reader_name || coalesce(reader_phone, ''))) from ka_loans where issued_at >= p_from and issued_at < p_to),
    'new_members', (select count(*) from ka_members where created_at >= p_from and created_at < p_to),
    'active_members', (select count(*) from ka_members where last_active_at >= p_from and last_active_at < p_to),
    'opens', (select count(*) from ka_book_opens where created_at >= p_from and created_at < p_to),
    'completions', (select count(*) from ka_completions where kind = 'book' and created_at >= p_from and created_at < p_to),
    'fund_titles', (select count(*) from ka_books where active),
    'fund_copies', (select coalesce(sum(copies), 0) from ka_books),
    'e_titles', (select count(*) from ka_books where active and (pdf_path is not null or pdf_file_id is not null or audio_path is not null or audio_file_id is not null)),
    'parents', (select count(*) from ka_relatives where linked_at is not null),
    'visits', (select coalesce(sum(cnt), 0) from ka_visits where day >= p_from::date and day < p_to::date),
    'visits_by_kind', coalesce((select jsonb_object_agg(kind, n) from (select kind, sum(cnt) n from ka_visits where day >= p_from::date and day < p_to::date group by kind) v), '{}'::jsonb),
    'visits_by_purpose', coalesce((select jsonb_object_agg(purpose, n) from (select purpose, sum(cnt) n from ka_visits where day >= p_from::date and day < p_to::date group by purpose) v), '{}'::jsonb),
    'events', (select count(*) from ka_events where held_at >= p_from and held_at < p_to),
    'events_audience', (select coalesce(sum(audience), 0) from ka_events where held_at >= p_from and held_at < p_to),
    'events_by_kind', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from ka_events where held_at >= p_from and held_at < p_to group by kind) v), '{}'::jsonb),
    'reservations', (select count(*) from ka_reservations where created_at >= p_from and created_at < p_to),
    'acquired', (select count(*) from ka_copies where acquired_at >= p_from::date and acquired_at < p_to::date),
    'acquired_sum', (select coalesce(sum(price), 0) from ka_copies where acquired_at >= p_from::date and acquired_at < p_to::date),
    'written_off', (select count(*) from ka_copies where written_off_at >= p_from::date and written_off_at < p_to::date),
    'lost', (select count(*) from ka_copies where status = 'yoqolgan'),
    'inventory', (select count(*) from ka_copies where status in ('fond', 'berilgan')),
    'top_books', coalesce((select jsonb_agg(x) from (
        select b.title, count(*) n from (
          select book_id from ka_loans where issued_at >= p_from and issued_at < p_to
          union all select book_id from ka_book_opens where created_at >= p_from and created_at < p_to) u
        join ka_books b on b.id = u.book_id group by b.title order by n desc limit 10) x), '[]'::jsonb),
    'top_readers', coalesce((select jsonb_agg(x) from (
        select coalesce(m.full_name, l.reader_name) name, count(*) n from ka_loans l left join ka_members m on m.id = l.member_id
        where l.issued_at >= p_from and l.issued_at < p_to group by 1 order by n desc limit 10) x), '[]'::jsonb),
    'by_section', coalesce((select jsonb_object_agg(s, n) from (
        select split_part(x, ':', 1) s, count(*) n from ka_books, unnest(sections) x where active group by 1) y), '{}'::jsonb)
  ) into r;
  return r;
end $$;
revoke all on function public.ka_library_report(timestamptz, timestamptz) from public;
grant execute on function public.ka_library_report(timestamptz, timestamptz) to authenticated;
