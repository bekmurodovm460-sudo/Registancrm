-- Supabase muhitining kichik nusxasi
create role anon; create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
\i schema.sql
grant select, insert, update, delete on all tables in schema public to authenticated;
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c');

create function check_(ok boolean, msg text) returns void language plpgsql as
$$ begin if ok is not true then raise exception 'XATO: %', msg; end if; raise notice 'OK: %', msg; end $$;
create function denied(q text, msg text) returns void language plpgsql as
$$ begin
  begin execute q; exception when others then raise notice 'OK: %', msg; return; end;
  raise exception 'XATO: %', msg;
end $$;

set role authenticated;
-- A markaz
set test.uid = '00000000-0000-0000-0000-00000000000a';
select mz_create_center('A markaz', '1', 'Ali');
insert into mz_teachers(id, name) values ('11111111-1111-1111-1111-111111111111', 'Ustoz');
insert into mz_groups(id, name, fee, teacher_id) values ('22222222-2222-2222-2222-222222222222', 'G1', 300000, '11111111-1111-1111-1111-111111111111');
insert into mz_students(id, name) values ('33333333-3333-3333-3333-333333333333', 'Vali'), ('44444444-4444-4444-4444-444444444444', 'Guruhsiz');
insert into mz_enrollments(student_id, group_id) values ('33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222');
select check_(mz_charge_month(current_date) = 1, 'oylik hisoblandi');
select check_(mz_charge_month(current_date) = 0, 'ikkinchi marta yozilmadi');
insert into mz_payments(student_id, amount) values ('33333333-3333-3333-3333-333333333333', 100000);
select check_((select balance from mz_balances where student_id = '33333333-3333-3333-3333-333333333333') = -200000, 'qarz 200 000');
insert into mz_invites(code, role, teacher_id) values ('T1', 'teacher', '11111111-1111-1111-1111-111111111111');

-- B markaz
set test.uid = '00000000-0000-0000-0000-00000000000b';
select mz_create_center('B markaz', '2', 'Bobur');
select check_((select count(*) from mz_students) = 0 and (select count(*) from mz_payments) = 0 and (select count(*) from mz_balances) = 0, 'B boshqa markazni ko''rmaydi');
select denied($$insert into mz_payments(student_id, amount) values ('33333333-3333-3333-3333-333333333333', 1)$$, 'B begona o''quvchiga to''lov yoza olmaydi');
select denied($$insert into mz_students(center_id, name) select id, 'x' from (select '00000000-0000-0000-0000-000000000001'::uuid id) q$$, 'begona center_id rad etildi');
select denied($$select mz_platform_centers()$$, 'platforma paneli yopiq');
select denied($$insert into mz_members values (auth.uid(), mz_center(), 'owner', '', null)$$, 'a''zolikni qo''lda yozib bo''lmaydi');

-- O'qituvchi
set test.uid = '00000000-0000-0000-0000-00000000000c';
select mz_join('t1', 'Ustoz');
select check_((select count(*) from mz_students) = 1, 'o''qituvchi faqat o''z o''quvchisini ko''radi');
select check_((select count(*) from mz_payments) = 0 and (select count(*) from mz_charges) = 0, 'o''qituvchi pulni ko''rmaydi');
insert into mz_attendance(group_id, student_id, day, present) values ('22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333', current_date, true);
select denied($$insert into mz_attendance(group_id, student_id, day, present) values ('22222222-2222-2222-2222-222222222222', '44444444-4444-4444-4444-444444444444', current_date, true)$$, 'guruhda yo''q o''quvchiga davomat yo''q');
select denied($$insert into mz_students(name) values ('x')$$, 'o''qituvchi o''quvchi qo''sha olmaydi');
select denied($$select mz_charge_month(current_date)$$, 'o''qituvchi oylik hisoblay olmaydi');

-- Obuna tugadi
reset role;
update mz_centers set paid_until = current_date - 1 where name = 'A markaz';
set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000a';
select check_((select count(*) from mz_students) = 2, 'obuna tugasa ham o''qish mumkin');
select denied($$insert into mz_students(name) values ('x')$$, 'obuna tugasa yozib bo''lmaydi');
