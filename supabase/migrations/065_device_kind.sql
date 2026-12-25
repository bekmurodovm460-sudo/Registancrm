-- Registan OS endi telefonlarda ham, kompyuterlarda ham ishlaydi. "kind" ikkisini ajratadi.
alter table public.crm_devices add column if not exists kind text not null default 'phone' check (kind in ('phone','computer'));
alter table public.crm_device_codes add column if not exists kind text not null default 'phone' check (kind in ('phone','computer'));
