-- O'quv markazlar uchun CRM (ko'p markazli). ALOHIDA Supabase loyihasiga qo'llang:
-- Registan bazasiga qo'ymang (auth.users umumiy bo'lib qoladi).

create table mz_centers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  phone text,
  paid_until date not null default (current_date + 14),  -- 14 kun bepul sinov
  created_at timestamptz not null default now()
);

create table mz_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  center_id uuid not null references mz_centers(id) on delete cascade,
  role text not null check (role in ('owner','admin','teacher')),
  full_name text not null default '',
  teacher_id uuid
);

-- Dastur egasi (siz). SQL Editor orqali qo'shiladi.
create table mz_platform_admins (user_id uuid primary key references auth.users(id) on delete cascade);

create function mz_center() returns uuid language sql stable security definer set search_path = public as
$$ select center_id from mz_members where user_id = auth.uid() $$;
create function mz_role() returns text language sql stable security definer set search_path = public as
$$ select role from mz_members where user_id = auth.uid() $$;
create function mz_my_teacher() returns uuid language sql stable security definer set search_path = public as
$$ select teacher_id from mz_members where user_id = auth.uid() $$;
create function mz_is_staff() returns boolean language sql stable as $$ select mz_role() in ('owner','admin') $$;
create function mz_active() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select paid_until >= current_date from mz_centers where id = mz_center()), false) $$;
create function mz_is_platform() returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from mz_platform_admins where user_id = auth.uid()) $$;

create table mz_teachers (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  name text not null, phone text,
  salary_percent numeric not null default 0 check (salary_percent between 0 and 100),
  salary_fixed bigint not null default 0 check (salary_fixed >= 0),
  unique (center_id, id)
);
create table mz_groups (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  name text not null, course text, teacher_id uuid,
  days text, start_time text, room text,
  fee bigint not null default 0 check (fee >= 0),
  archived boolean not null default false,
  unique (center_id, id),
  foreign key (center_id, teacher_id) references mz_teachers(center_id, id)
);
create table mz_students (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  name text not null, phone text, parent_phone text, note text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (center_id, id)
);
create table mz_enrollments (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  student_id uuid not null, group_id uuid not null,
  fee bigint check (fee >= 0),            -- chegirmali narx; bo'sh = guruh narxi
  joined date not null default current_date,
  left_at date,
  unique (student_id, group_id),
  foreign key (center_id, student_id) references mz_students(center_id, id) on delete cascade,
  foreign key (center_id, group_id) references mz_groups(center_id, id) on delete cascade
);
create table mz_attendance (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  group_id uuid not null, student_id uuid not null,
  day date not null, present boolean not null,
  unique (group_id, student_id, day),
  foreign key (center_id, student_id) references mz_students(center_id, id) on delete cascade,
  foreign key (center_id, group_id) references mz_groups(center_id, id) on delete cascade
);
create table mz_charges (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  student_id uuid not null, group_id uuid not null,
  month date not null, amount bigint not null check (amount >= 0),
  unique (student_id, group_id, month),
  foreign key (center_id, student_id) references mz_students(center_id, id),
  foreign key (center_id, group_id) references mz_groups(center_id, id)
);
create table mz_payments (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  student_id uuid not null,
  amount bigint not null check (amount > 0),
  method text not null default 'Naqd', day date not null default current_date, note text,
  foreign key (center_id, student_id) references mz_students(center_id, id)
);
create table mz_expenses (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  amount bigint not null check (amount > 0),
  category text not null, day date not null default current_date, note text
);
create table mz_leads (
  id uuid primary key default gen_random_uuid(),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  name text not null, phone text, course text, source text, note text,
  status text not null default 'yangi' check (status in ('yangi','boglanildi','sinov','yozildi','rad')),
  created_at timestamptz not null default now()
);
create table mz_invites (
  code text primary key default upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),
  center_id uuid not null default mz_center() references mz_centers(id) on delete cascade,
  role text not null check (role in ('admin','teacher')),
  teacher_id uuid,
  created_at timestamptz not null default now(),
  foreign key (center_id, teacher_id) references mz_teachers(center_id, id) on delete cascade,
  check (role <> 'teacher' or teacher_id is not null)
);

create function mz_teaches_group(g uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from mz_groups where id = g and center_id = mz_center() and teacher_id = mz_my_teacher()) $$;
create function mz_teaches_student(s uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from mz_enrollments e join mz_groups g on g.id = e.group_id
   where e.student_id = s and e.left_at is null and g.center_id = mz_center() and g.teacher_id = mz_my_teacher()) $$;

-- RLS --------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['mz_centers','mz_members','mz_platform_admins','mz_teachers','mz_groups','mz_students',
    'mz_enrollments','mz_attendance','mz_charges','mz_payments','mz_expenses','mz_leads','mz_invites'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
  -- Rahbar/administrator: o'z markazida o'qish har doim, yozish faqat obuna faol bo'lsa
  foreach t in array array['mz_teachers','mz_groups','mz_students','mz_enrollments','mz_attendance',
    'mz_charges','mz_payments','mz_expenses','mz_leads','mz_invites'] loop
    execute format('create policy staff_read on %I for select using (center_id = mz_center() and mz_is_staff())', t);
    execute format('create policy staff_insert on %I for insert with check (center_id = mz_center() and mz_is_staff() and mz_active())', t);
    execute format('create policy staff_update on %I for update using (center_id = mz_center() and mz_is_staff() and mz_active()) with check (center_id = mz_center())', t);
    execute format('create policy staff_delete on %I for delete using (center_id = mz_center() and mz_is_staff() and mz_active())', t);
  end loop;
end $$;
-- Administrator taklif orqali o'ziga teng huquqli odam qo'sha olmaydi
create policy invites_owner_only on mz_invites as restrictive for all
  using (mz_role() = 'owner') with check (mz_role() = 'owner');

create policy center_read on mz_centers for select using (id = mz_center());
create policy member_read on mz_members for select using (user_id = auth.uid() or (center_id = mz_center() and mz_is_staff()));
create policy member_delete on mz_members for delete using (center_id = mz_center() and mz_role() = 'owner' and role <> 'owner');

-- O'qituvchi: faqat o'z guruhlari; to'lov, lid va xarajatlarni ko'rmaydi
create policy teacher_self on mz_teachers for select using (center_id = mz_center() and id = mz_my_teacher());
create policy teacher_groups on mz_groups for select using (center_id = mz_center() and teacher_id = mz_my_teacher());
create policy teacher_students on mz_students for select using (center_id = mz_center() and mz_teaches_student(id));
create policy teacher_enroll on mz_enrollments for select using (center_id = mz_center() and mz_teaches_group(group_id));
create policy teacher_att_read on mz_attendance for select using (center_id = mz_center() and mz_teaches_group(group_id));
create policy teacher_att_insert on mz_attendance for insert with check
  (center_id = mz_center() and mz_active() and mz_teaches_group(group_id) and mz_teaches_student(student_id));
create policy teacher_att_update on mz_attendance for update
  using (center_id = mz_center() and mz_active() and mz_teaches_group(group_id))
  with check (center_id = mz_center() and mz_teaches_group(group_id) and mz_teaches_student(student_id));

-- Balans: musbat = ortiqcha to'lov, manfiy = qarz
create view mz_balances with (security_invoker = true) as
select s.id as student_id, s.center_id,
  coalesce((select sum(amount) from mz_payments p where p.student_id = s.id), 0)::bigint
  - coalesce((select sum(amount) from mz_charges c where c.student_id = s.id), 0)::bigint as balance
from mz_students s;

-- RPC --------------------------------------------------------
create function mz_create_center(p_name text, p_phone text, p_full_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if auth.uid() is null then raise exception 'Avval kiring'; end if;
  if exists(select 1 from mz_members where user_id = auth.uid()) then raise exception 'Siz allaqachon markazga biriktirilgansiz'; end if;
  insert into mz_centers(name, phone) values (p_name, p_phone) returning id into c;
  insert into mz_members(user_id, center_id, role, full_name) values (auth.uid(), c, 'owner', p_full_name);
  return c;
end $$;

create function mz_join(p_code text, p_full_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i mz_invites;
begin
  if auth.uid() is null then raise exception 'Avval kiring'; end if;
  if exists(select 1 from mz_members where user_id = auth.uid()) then raise exception 'Siz allaqachon markazga biriktirilgansiz'; end if;
  delete from mz_invites where code = upper(trim(p_code)) and created_at > now() - interval '7 days' returning * into i;
  if i.code is null then raise exception 'Taklif kodi noto''g''ri yoki muddati o''tgan'; end if;
  insert into mz_members(user_id, center_id, role, full_name, teacher_id) values (auth.uid(), i.center_id, i.role, p_full_name, i.teacher_id);
  return i.center_id;
end $$;

-- Oylik hisoblash: qayta bosilsa ikki marta yozilmaydi
create function mz_charge_month(p_month date) returns int
language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', p_month)::date; n int;
begin
  if not coalesce(mz_is_staff(), false) or not mz_active() then raise exception 'Ruxsat yo''q yoki obuna tugagan'; end if;
  insert into mz_charges(center_id, student_id, group_id, month, amount)
  select e.center_id, e.student_id, e.group_id, m, coalesce(e.fee, g.fee)
  from mz_enrollments e
  join mz_groups g on g.id = e.group_id and not g.archived
  join mz_students s on s.id = e.student_id and not s.archived
  where e.center_id = mz_center() and e.joined < m + interval '1 month' and (e.left_at is null or e.left_at >= m)
  on conflict (student_id, group_id, month) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create function mz_platform_centers() returns table(id uuid, name text, phone text, paid_until date, created_at timestamptz, students bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not mz_is_platform() then raise exception 'Ruxsat yo''q'; end if;
  return query select c.id, c.name, c.phone, c.paid_until, c.created_at,
    (select count(*) from mz_students s where s.center_id = c.id and not s.archived)
  from mz_centers c order by c.created_at desc;
end $$;

create function mz_platform_extend(p_center uuid, p_until date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not mz_is_platform() then raise exception 'Ruxsat yo''q'; end if;
  update mz_centers set paid_until = p_until where id = p_center;
end $$;

revoke execute on function mz_create_center(text,text,text), mz_join(text,text), mz_charge_month(date),
  mz_platform_centers(), mz_platform_extend(uuid,date) from public, anon;
grant execute on function mz_create_center(text,text,text), mz_join(text,text), mz_charge_month(date),
  mz_platform_centers(), mz_platform_extend(uuid,date) to authenticated;
