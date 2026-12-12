-- 🧩 Qisman to'lov: qolgan qism uchun va'da (kind = 'rest')
-- Bu va'da faqat UNDAN KEYIN tushgan to'lov bilan bajariladi (uni yaratgan qisman to'lov hisobga olinmaydi).
alter table public.crm_edu_promises
  add column if not exists kind text not null default 'promise',
  add column if not exists part_paid integer;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'crm_edu_promises_kind_check') then
    alter table public.crm_edu_promises add constraint crm_edu_promises_kind_check check (kind in ('promise', 'rest'));
  end if;
end $$;

create or replace function public.crm_edu_promise_paid() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  delta numeric := coalesce((new.data->>'balance')::numeric, 0) - coalesce((old.data->>'balance')::numeric, 0);
  paid_new timestamptz := nullif(new.data->>'lastPaidAt', '')::timestamptz;
  paid_old timestamptz := nullif(old.data->>'lastPaidAt', '')::timestamptz;
  paid_at timestamptz;
  paid_day date;
begin
  if paid_new is not null and (paid_old is null or paid_new > paid_old) then paid_at := paid_new;
  elsif delta > 0 then paid_at := now();
  else return new; end if;
  paid_day := (paid_at at time zone 'Asia/Tashkent')::date;
  update public.crm_edu_promises p set
    status = case when paid_day <= p.due_date then 'kept' else 'late' end,
    kept_at = paid_at,
    paid_amount = greatest(delta, 0)::int
  where p.student_id = new.id and p.status in ('pending', 'broken')
    and paid_at >= case when p.kind = 'rest' then p.created_at else p.created_at - interval '5 minutes' end;
  return new;
end $$;
