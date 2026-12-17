-- 💳 Exode'dan olingan funksiyalar: onlayn to'lov (Click/Payme — Telegram Payments), promokod, referal, manba (UTM)
alter table public.ka_members add column if not exists referred_by bigint references public.ka_members(id) on delete set null;
alter table public.ka_members add column if not exists source text;
create index if not exists ka_members_referred_idx on public.ka_members (referred_by);

alter table public.ka_payments drop constraint if exists ka_payments_method_check;
alter table public.ka_payments add constraint ka_payments_method_check check (method in ('naqd', 'karta', 'o‘tkazma', 'boshqa', 'onlayn', 'bonus'));
alter table public.ka_payments add column if not exists promo_code text;
alter table public.ka_payments add column if not exists charge_id text unique;      -- Telegram to'lov ID (ikki marta yozilmasin)
alter table public.ka_payments add column if not exists ref_for bigint;            -- referal bonusi: qaysi do'st to'lagani uchun

alter table public.ka_completions drop constraint if exists ka_completions_kind_check;
alter table public.ka_completions add constraint ka_completions_kind_check check (kind in ('book', 'contest', 'course', 'mix', 'hw', 'chapter', 'referral'));

-- 🎟 Promokodlar
create table if not exists public.ka_promos (
  id bigint generated always as identity primary key,
  code text not null unique check (code = upper(code) and length(code) between 3 and 30),
  percent int not null default 0 check (percent between 0 and 100),
  days_bonus int not null default 0 check (days_bonus between 0 and 365),
  max_uses int,                                   -- null — cheksiz
  used int not null default 0,
  until date,                                     -- null — muddatsiz
  active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);
alter table public.ka_promos enable row level security;
drop policy if exists ka_promos_staff on public.ka_promos;
create policy ka_promos_staff on public.ka_promos for all to authenticated
  using (public.ka_is(array['admin', 'kassir'])) with check (public.ka_is(array['admin', 'kassir']));

-- To'lov tasdiqlangach: promokod hisoblagichi va referal bonusi (do'stning birinchi to'lovi uchun)
create or replace function public.ka_payment_after()
returns trigger language plpgsql security definer set search_path = public as $$
declare ref bigint; ms jsonb; d int; nm text;
begin
  if new.status <> 'Tasdiqlandi' or (tg_op = 'UPDATE' and old.status = 'Tasdiqlandi') then return null; end if;
  if new.method = 'bonus' then return null; end if;
  if new.promo_code is not null then update ka_promos set used = used + 1 where code = new.promo_code; end if;
  select referred_by, full_name into ref, nm from ka_members where id = new.member_id;
  if ref is null or new.amount <= 0 then return null; end if;
  -- faqat birinchi pullik to'lov
  if exists (select 1 from ka_payments where member_id = new.member_id and status = 'Tasdiqlandi' and amount > 0 and method <> 'bonus' and id <> new.id) then return null; end if;
  if exists (select 1 from ka_payments where ref_for = new.member_id) then return null; end if;
  select value into ms from ka_settings where key = 'membership';
  d := coalesce((ms->>'refDays')::int, 7);
  if d <= 0 then return null; end if;
  insert into ka_payments(member_id, amount, days, method, status, note, ref_for, created_by)
    values (ref, 0, d, 'bonus', 'Tasdiqlandi', '🎁 Referal bonusi: ' || coalesce(nm, 'do‘st') || ' a’zo bo‘ldi', new.member_id, null);
  return null;
end $$;
drop trigger if exists ka_payments_after on public.ka_payments;
create trigger ka_payments_after after insert or update on public.ka_payments
  for each row execute function public.ka_payment_after();

-- Kalitlar: Telegram Payments provayder tokeni (BotFather → Payments → Click / Payme)
create or replace function public.ka_set_secret(p_key text, p_value text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ka_is(array['admin']) then raise exception 'faqat admin'; end if;
  if p_key not in ('telegram_bot_token', 'telegram_admin_chat_id', 'jaas_app_id', 'jaas_kid', 'jaas_private_key',
                   'tg_api_id', 'tg_api_hash', 'r2_account_id', 'r2_access_key_id', 'r2_secret_access_key', 'r2_bucket',
                   'tg_payment_token') then
    raise exception 'noma''lum kalit';
  end if;
  if coalesce(p_value, '') = '' then delete from public.ka_secrets where key = p_key;
  else insert into public.ka_secrets(key, value) values (p_key, p_value)
       on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
  if p_key in ('tg_api_id', 'tg_api_hash', 'telegram_bot_token') then delete from public.ka_secrets where key = 'tg_mtp_session'; end if;
end $$;

-- 📈 Manba va referal hisoboti (CRM)
create or replace function public.ka_growth_report()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.ka_is(array['admin', 'kassir', 'moderator']) then raise exception 'ruxsat yo''q'; end if;
  return jsonb_build_object(
    'sources', coalesce((select jsonb_agg(x order by x.members desc) from (
        select coalesce(m.source, case when m.referred_by is not null then 'referal' else 'to‘g‘ridan' end) src,
               count(*) members,
               count(*) filter (where m.created_at > now() - interval '30 days') last30,
               count(*) filter (where exists (select 1 from ka_payments p where p.member_id = m.id and p.status = 'Tasdiqlandi' and p.amount > 0)) paid
        from ka_members m where m.tg_user_id is not null group by 1) x), '[]'::jsonb),
    'referrers', coalesce((select jsonb_agg(x order by x.invited desc) from (
        select r.id, r.full_name, r.phone, count(m.id) invited,
               count(m.id) filter (where exists (select 1 from ka_payments p where p.member_id = m.id and p.status = 'Tasdiqlandi' and p.amount > 0)) paid,
               (select coalesce(sum(days), 0) from ka_payments b where b.member_id = r.id and b.method = 'bonus') bonus_days
        from ka_members m join ka_members r on r.id = m.referred_by group by r.id order by 4 desc limit 50) x), '[]'::jsonb),
    'promos', coalesce((select jsonb_agg(x) from (
        select p.promo_code code, count(*) uses, sum(p.amount) revenue from ka_payments p
        where p.status = 'Tasdiqlandi' and p.promo_code is not null group by 1 order by 2 desc) x), '[]'::jsonb)
  );
end $$;
revoke all on function public.ka_growth_report() from public, anon;
grant execute on function public.ka_growth_report() to authenticated;
