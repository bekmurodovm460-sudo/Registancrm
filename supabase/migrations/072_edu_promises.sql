-- 🤝 To'lov va'dalari: qarzdor qachon to'lashini aytadi; Edutizimda to'lov tushsa avtomatik "bajarildi"
create table if not exists public.crm_edu_promises (
  id bigint generated always as identity primary key,
  student_id text not null,
  branch_id text,
  full_name text,
  amount integer not null default 0,
  due_date date not null,
  note text,
  by_name text,
  by_phone text,
  status text not null default 'pending' check (status in ('pending', 'kept', 'late', 'broken', 'replaced')),
  created_at timestamptz not null default now(),
  kept_at timestamptz,
  paid_amount integer,
  edu_date_ok boolean,
  edu_error text
);
create index if not exists crm_edu_promises_student_idx on public.crm_edu_promises (student_id, status);
create index if not exists crm_edu_promises_due_idx on public.crm_edu_promises (due_date);

alter table public.crm_edu_promises enable row level security;
drop policy if exists crm_edu_promises_admin on public.crm_edu_promises;
create policy crm_edu_promises_admin on public.crm_edu_promises for select to authenticated
  using ((select public.crm_role()) = 'admin');
-- Yozish faqat edge function (service role) va trigger orqali.

-- Edutizim'da to'lov tushdi (lastPaidAt yangilandi yoki balans oshdi) → va'da bajarildi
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
    and paid_at >= p.created_at - interval '5 minutes';
  return new;
end $$;

drop trigger if exists crm_edu_promise_paid on public.crm_edu_students;
create trigger crm_edu_promise_paid after update on public.crm_edu_students
  for each row
  when (new.data->>'lastPaidAt' is distinct from old.data->>'lastPaidAt' or new.data->>'balance' is distinct from old.data->>'balance')
  execute function public.crm_edu_promise_paid();

-- Muddati o'tgan va'dalar → buzildi
create or replace function public.crm_edu_promises_overdue() returns integer
language sql security definer set search_path = public as $$
  with u as (
    update public.crm_edu_promises set status = 'broken'
    where status = 'pending' and due_date < (now() at time zone 'Asia/Tashkent')::date
    returning 1)
  select count(*)::int from u;
$$;
revoke all on function public.crm_edu_promises_overdue() from public, anon;
grant execute on function public.crm_edu_promises_overdue() to authenticated, service_role;
