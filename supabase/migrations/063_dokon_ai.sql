-- Do'kon.uz: rasm orqali tovar tanish (edge function dokon-ai) uchun kunlik limit hisobi
create table if not exists public.dokon_ai_usage (shop_id uuid not null references public.dokon_shops(id) on delete cascade, day date not null, n int not null default 0, primary key (shop_id, day));
alter table public.dokon_ai_usage enable row level security;
revoke all on public.dokon_ai_usage from anon, authenticated;
create or replace function public.dokon_ai_hit(p_shop uuid, p_limit int) returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into public.dokon_ai_usage(shop_id, day, n) values (p_shop, (now() at time zone 'Asia/Tashkent')::date, 0) on conflict do nothing;
  update public.dokon_ai_usage set n = n + 1 where shop_id = p_shop and day = (now() at time zone 'Asia/Tashkent')::date and n < p_limit returning n into v;
  return coalesce(v, -1);
end $$;
revoke all on function public.dokon_ai_hit(uuid, int) from public, anon, authenticated;
