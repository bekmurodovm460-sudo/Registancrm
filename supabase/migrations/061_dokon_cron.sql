-- Do'kon.uz: kunlik hisobot (har kuni 21:00 Toshkent vaqti = 16:00 UTC)
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.dokon_cfg (key text primary key, value text not null);
alter table public.dokon_cfg enable row level security;
revoke all on public.dokon_cfg from anon, authenticated;
insert into public.dokon_cfg (key, value)
values ('cron_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create or replace function public.dokon_run_daily()
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare k text;
begin
  select value into k from public.dokon_cfg where key = 'cron_key';
  return net.http_post(
    url := 'https://bbnakgvgoydahagiwltn.supabase.co/functions/v1/dokon-bot?job=daily',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', k),
    timeout_milliseconds := 60000
  );
end $$;
revoke all on function public.dokon_run_daily() from public, anon, authenticated;

select cron.unschedule('dokon-daily') where exists (select 1 from cron.job where jobname = 'dokon-daily');
select cron.schedule('dokon-daily', '0 16 * * *', $$select public.dokon_run_daily()$$);
