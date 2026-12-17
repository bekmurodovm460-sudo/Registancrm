-- 037 (onlayn to'lov, promokod, referal) bekor qilindi — kerak emas. Ma'lumot yo'q edi.
drop trigger if exists ka_payments_after on public.ka_payments;
drop function if exists public.ka_payment_after();
drop function if exists public.ka_growth_report();
drop table if exists public.ka_promos;
alter table public.ka_payments drop column if exists promo_code, drop column if exists charge_id, drop column if exists ref_for;
alter table public.ka_payments drop constraint if exists ka_payments_method_check;
alter table public.ka_payments add constraint ka_payments_method_check check (method in ('naqd', 'karta', 'o‘tkazma', 'boshqa'));
alter table public.ka_completions drop constraint if exists ka_completions_kind_check;
alter table public.ka_completions add constraint ka_completions_kind_check check (kind in ('book', 'contest', 'course', 'mix', 'hw', 'chapter'));
drop index if exists public.ka_members_referred_idx;
alter table public.ka_members drop column if exists referred_by, drop column if exists source;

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
  if p_key in ('tg_api_id', 'tg_api_hash', 'telegram_bot_token') then delete from public.ka_secrets where key = 'tg_mtp_session'; end if;
end $$;
