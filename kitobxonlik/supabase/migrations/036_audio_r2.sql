-- 🎧 Katta audio fayllar (>20 MB): Telegramdan (MTProto) Cloudflare R2 omboriga bir marta ko'chiriladi,
-- Mini App pleyeri R2'dan (vaqtinchalik imzolangan havola orqali) ijro etadi.
alter table public.ka_audio_parts add column if not exists r2_key text;
alter table public.ka_audio_parts add column if not exists sync text;            -- null | copying | done | error
alter table public.ka_audio_parts add column if not exists sync_err text;
alter table public.ka_audio_parts add column if not exists sync_at timestamptz;
alter table public.ka_audio_parts add column if not exists sync_state jsonb;     -- davom ettirish: uploadId, offset, etags

-- Kalitlar: Telegram API (my.telegram.org) va Cloudflare R2
create or replace function public.ka_set_secret(p_key text, p_value text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.ka_is(array['admin']) then raise exception 'faqat admin'; end if;
  if p_key not in ('telegram_bot_token', 'telegram_admin_chat_id', 'jaas_app_id', 'jaas_kid', 'jaas_private_key',
                   'tg_api_id', 'tg_api_hash', 'r2_account_id', 'r2_access_key_id', 'r2_secret_access_key', 'r2_bucket') then
    raise exception 'noma''lum kalit';
  end if;
  if coalesce(p_value, '') = '' then delete from public.ka_secrets where key = p_key;
  else insert into public.ka_secrets(key, value) values (p_key, p_value)
       on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
  -- API kalitlari o'zgarsa — eski MTProto sessiyasi yaroqsiz
  if p_key in ('tg_api_id', 'tg_api_hash', 'telegram_bot_token') then delete from public.ka_secrets where key = 'tg_mtp_session'; end if;
end $$;

-- Navbatdagi ko'chiriladigan qismni band qilish (bir vaqtda bittadan)
create or replace function public.ka_audio_claim()
returns setof public.ka_audio_parts
language plpgsql security definer set search_path = public as $$
begin
  -- Yagona Telegram audiosi bor kitoblar ham 1 qismli bo'lib navbatga tushadi
  insert into ka_audio_parts(book_id, idx, file_id)
    select b.id, 1, b.audio_file_id from ka_books b
    where b.audio_file_id is not null and b.audio_path is null
      and not exists (select 1 from ka_audio_parts p where p.book_id = b.id)
  on conflict (book_id, idx) do nothing;
  -- Boshqa nusxa ishlayotgan bo'lsa (3 daqiqa ichida yangilangan) — kutamiz
  if exists (select 1 from ka_audio_parts where sync = 'copying' and sync_at > now() - interval '3 minutes') then return; end if;
  return query
    update ka_audio_parts set sync = 'copying', sync_at = now()
    where id = (
      select id from ka_audio_parts
      where file_id is not null and r2_key is null
        and (sync is null or sync = 'copying' or (sync = 'error' and sync_at < now() - interval '30 minutes'))
      order by (sync = 'copying') desc nulls last, book_id desc, idx
      limit 1 for update skip locked)
    returning *;
end $$;
revoke all on function public.ka_audio_claim() from public, anon, authenticated;
