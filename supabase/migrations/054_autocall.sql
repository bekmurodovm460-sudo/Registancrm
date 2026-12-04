-- 📞 Avto-qo'ng'iroq (robot): kampaniyalar, qo'ng'iroqlar, "qo'ng'iroq qilmang" ro'yxati
create table if not exists public.crm_autocall_campaigns (
  id bigserial primary key,
  kind text not null default 'custom' check (kind in ('debt', 'absence', 'lead', 'custom', 'test')),
  title text not null,
  template text not null,
  branch_id text,
  created_by text,
  created_tg bigint,
  status text not null default 'draft' check (status in ('draft', 'running', 'paused', 'done', 'cancelled')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  finished_at timestamptz,
  stats jsonb not null default '{}'::jsonb
);

create table if not exists public.crm_autocalls (
  id bigserial primary key,
  campaign_id bigint not null references public.crm_autocall_campaigns (id) on delete cascade,
  ref_kind text,            -- 'edu' | 'crm'
  ref_id text,              -- Edutizim o'quvchi id yoki crm_students.id
  name text,
  phone text not null,      -- +998XXXXXXXXX
  vars jsonb not null default '{}'::jsonb,
  text text not null,
  status text not null default 'queued'
    check (status in ('queued', 'calling', 'answered', 'no_answer', 'busy', 'failed', 'done', 'cancelled')),
  dtmf text,
  duration int,
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),
  session_id text,
  result_note text,
  called_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists crm_autocalls_queue on public.crm_autocalls (status, next_try_at);
create index if not exists crm_autocalls_campaign on public.crm_autocalls (campaign_id);
create index if not exists crm_autocalls_phone on public.crm_autocalls (phone, called_at desc);

create table if not exists public.crm_autocall_dnc (
  phone9 text primary key,
  reason text,
  created_at timestamptz not null default now()
);

alter table public.crm_autocall_campaigns enable row level security;
alter table public.crm_autocalls enable row level security;
alter table public.crm_autocall_dnc enable row level security;
drop policy if exists crm_autocall_campaigns_read on public.crm_autocall_campaigns;
create policy crm_autocall_campaigns_read on public.crm_autocall_campaigns for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));
drop policy if exists crm_autocalls_read on public.crm_autocalls;
create policy crm_autocalls_read on public.crm_autocalls for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));
drop policy if exists crm_autocall_dnc_read on public.crm_autocall_dnc;
create policy crm_autocall_dnc_read on public.crm_autocall_dnc for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));

-- Ovoz fayllari (Voximplant ochiq URL orqali o'qiydi; ichida faqat xabar matni ovozi)
insert into storage.buckets (id, name, public) values ('autocall', 'autocall', true) on conflict (id) do nothing;

-- Navbatdan qo'ng'iroqlarni atomar olish (ikki tick bir qo'ng'iroqni ikki marta olmasin)
create or replace function public.crm_autocall_claim(p_limit int)
returns setof public.crm_autocalls language sql security definer set search_path = public as $$
  update crm_autocalls a set status = 'calling', attempts = a.attempts + 1, called_at = now()
   where a.id in (
     select c.id from crm_autocalls c join crm_autocall_campaigns k on k.id = c.campaign_id
      where c.status = 'queued' and c.next_try_at <= now() and k.status = 'running'
      order by c.next_try_at, c.id
      limit greatest(0, p_limit)
      for update of c skip locked)
  returning a.*;
$$;
revoke all on function public.crm_autocall_claim(int) from public, anon, authenticated;

-- Har daqiqa: faqat ish bo'lsa (ketayotgan kampaniya yoki ochiq qo'ng'iroq) autocall tick chaqiriladi
create or replace function public.crm_run_autocall_tick()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare s text;
begin
  if not exists (select 1 from public.crm_autocall_campaigns where status = 'running')
     and not exists (select 1 from public.crm_autocalls where status = 'calling') then
    return null;
  end if;
  select value into s from public.crm_secrets where key = 'cron_secret';
  return net.http_post(
    url := 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/autocall',
    body := '{"action":"tick"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', s),
    timeout_milliseconds := 60000
  );
end $$;
revoke all on function public.crm_run_autocall_tick() from public, anon, authenticated;

select cron.unschedule('crm-autocall-tick') where exists (select 1 from cron.job where jobname = 'crm-autocall-tick');
select cron.schedule('crm-autocall-tick', '* * * * *', $$select public.crm_run_autocall_tick()$$);
