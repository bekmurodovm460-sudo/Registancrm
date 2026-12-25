-- Do'kon.uz: do'konlar, ilova ↔ Telegram bot sinxronlash
-- Modda: ilova — yagona yozuvchi (holat nusxasi), bot — voqealar (dokon_events) qo'shadi,
-- ilova ularni qo'llaydi va tasdiqlaydi (ack). Jadvallarga to'g'ridan-to'g'ri kirish yo'q (RLS), faqat RPC orqali.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.dokon_shops (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null,                 -- botga ulanish kodi (6 belgi)
  secret_hash text not null,                        -- qurilma kaliti (sha256)
  name        text not null default '',
  state       jsonb not null default '{}'::jsonb,   -- ilovadan kelgan oxirgi holat
  rev         bigint not null default 0,
  chats       bigint[] not null default '{}',       -- ulangan Telegram chatlar
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.dokon_events (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.dokon_shops(id) on delete cascade,
  kind       text not null,
  payload    jsonb not null default '{}'::jsonb,
  by_name    text not null default '',
  created_at timestamptz not null default now(),
  applied    boolean not null default false
);
create index if not exists dokon_events_pending on public.dokon_events (shop_id) where not applied;

create table if not exists public.dokon_chats (
  chat_id    bigint primary key,
  shop_id    uuid not null references public.dokon_shops(id) on delete cascade,
  step       text not null default '',
  data       jsonb not null default '{}'::jsonb,
  name       text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.dokon_shops  enable row level security;
alter table public.dokon_events enable row level security;
alter table public.dokon_chats  enable row level security;
revoke all on public.dokon_shops, public.dokon_events, public.dokon_chats from anon, authenticated;

-- Yangi do'kon: id, maxfiy kalit va ulanish kodini qaytaradi (kalit faqat bir marta ko'rinadi)
create or replace function public.dokon_register(p_name text default '')
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_secret text := gen_random_uuid()::text; v_code text; v_id uuid;
begin
  loop
    v_code := upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
    exit when not exists (select 1 from public.dokon_shops where code = v_code);
  end loop;
  insert into public.dokon_shops (code, secret_hash, name)
  values (v_code, encode(digest(v_secret, 'sha256'), 'hex'), left(coalesce(p_name, ''), 80))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'secret', v_secret, 'code', v_code);
end $$;

-- Sinxronlash: holatni yuborish (ixtiyoriy), qo'llangan voqealarni tasdiqlash, kutayotganlarini olish
create or replace function public.dokon_sync(p_id uuid, p_secret text, p_state jsonb default null, p_ack uuid[] default '{}', p_name text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v public.dokon_shops; v_ev jsonb;
begin
  select * into v from public.dokon_shops where id = p_id and secret_hash = encode(digest(coalesce(p_secret, ''), 'sha256'), 'hex');
  if not found then return jsonb_build_object('ok', false, 'error', 'auth'); end if;
  if coalesce(array_length(p_ack, 1), 0) > 0 then
    update public.dokon_events set applied = true where shop_id = v.id and id = any(p_ack);
  end if;
  if p_state is not null then
    update public.dokon_shops
       set state = p_state, rev = rev + 1, updated_at = now(), name = coalesce(left(p_name, 80), name)
     where id = v.id returning * into v;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'payload', e.payload, 'by', e.by_name, 'created_at', e.created_at) order by e.created_at), '[]'::jsonb)
    into v_ev from (select * from public.dokon_events where shop_id = v.id and not applied order by created_at limit 200) e;
  return jsonb_build_object('ok', true, 'rev', v.rev, 'code', v.code, 'chats', coalesce(array_length(v.chats, 1), 0), 'events', v_ev);
end $$;

grant execute on function public.dokon_register(text), public.dokon_sync(uuid, text, jsonb, uuid[], text) to anon, authenticated;
