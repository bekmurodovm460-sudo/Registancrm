-- Imtihon boti: Excel importlari jurnali va bekor qilish (undo).
create table if not exists public.crm_bot_imports (
  id bigserial primary key,
  kind text not null check (kind in ('roster', 'results')),
  chat_id bigint,
  tg_id bigint,
  by_name text,
  file text,
  school_id text,
  summary text,
  undo jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by text,
  undo_result jsonb
);
create index if not exists crm_bot_imports_created_idx on public.crm_bot_imports (created_at desc);
alter table public.crm_bot_imports enable row level security;
drop policy if exists crm_bot_imports_read on public.crm_bot_imports;
create policy crm_bot_imports_read on public.crm_bot_imports for select to authenticated
  using ((select public.crm_role()) in ('admin', 'operator'));

-- Ro'yxat importi: nima yaratilgani/o'zgargani ham qaytariladi (undo uchun)
create or replace function public.crm_bot_import_roster(p_rows jsonb, p_by text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; sid bigint; nm text; cls text; sch text; ph text;
  created int := 0; existed int := 0; phones int := 0; new_classes int := 0; new_schools int := 0;
  created_ids jsonb := '[]'; phone_ids jsonb := '[]'; cls_list jsonb := '[]'; sch_list jsonb := '[]';
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    nm := regexp_replace(trim(coalesce(r->>'name', '')), '\s+', ' ', 'g');
    cls := trim(coalesce(r->>'cls', ''));
    sch := trim(coalesce(r->>'school', ''));
    ph := nullif(trim(coalesce(r->>'phone', '')), '');
    if nm = '' or cls = '' or sch = '' then continue; end if;
    if not exists (select 1 from crm_schools where id = sch) then
      insert into crm_schools (id, data) values (sch, jsonb_build_object('id', sch, 'name', coalesce(r->>'schoolName', sch), 'shortName', coalesce(r->>'schoolName', sch), 'city', ''));
      new_schools := new_schools + 1;
      sch_list := sch_list || to_jsonb(sch);
    end if;
    if not exists (select 1 from crm_classes where school_id = sch and name = cls) then
      insert into crm_classes (name, data) values (cls, jsonb_build_object('name', cls, 'schoolId', sch, 'teacher', '', 'phone', '', 'expected', 0));
      new_classes := new_classes + 1;
      cls_list := cls_list || jsonb_build_object('school', sch, 'name', cls);
    end if;
    select s.id into sid from crm_students s
     where s.school_id = sch and s.class_name = cls and crm_norm_name(s.data->>'fullName') = crm_norm_name(nm)
     order by s.id limit 1;
    if sid is not null then
      existed := existed + 1;
      if ph is not null then
        update crm_students set data = data || jsonb_build_object('phone', ph) where id = sid and coalesce(data->>'phone', '') = '';
        if found then phones := phones + 1; phone_ids := phone_ids || jsonb_build_object('id', sid, 'phone', ph); end if;
      end if;
    else
      sid := nextval('crm_bot_student_seq');
      insert into crm_students (id, data) values (sid, jsonb_build_object(
        'id', sid, 'fullName', nm, 'className', cls, 'schoolId', sch, 'phone', coalesce(ph, ''),
        'q1', null, 'q2', null, 'score', null, 'callStatus', case when ph is null then 'Raqamsiz' else 'Yangi' end,
        'note', 'Telegram bot: Excel ro‘yxatdan' || coalesce(' · ' || p_by, ''), 'source', 'telegram-roster'));
      created := created + 1;
      created_ids := created_ids || to_jsonb(sid);
    end if;
  end loop;
  return jsonb_build_object('created', created, 'existed', existed, 'phones', phones, 'newClasses', new_classes, 'newSchools', new_schools,
    'createdIds', created_ids, 'phoneIds', phone_ids, 'classes', cls_list, 'schools', sch_list);
end $$;
revoke all on function public.crm_bot_import_roster(jsonb, text) from public, anon, authenticated;

-- Bekor qilish: faqat shu import qilgan o'zgarishlar, keyin tahrir qilinganlar tegilmaydi
create or replace function public.crm_bot_undo_import(p_id bigint, p_by text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  imp crm_bot_imports; u jsonb; e jsonb; sid bigint; d jsonb; limit_at timestamptz;
  deleted int := 0; kept int := 0; restored int := 0; skipped int := 0; phones_cleared int := 0;
  subs int := 0; classes int := 0; schools int := 0; kept_names text[] := '{}';
begin
  select * into imp from crm_bot_imports where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if imp.undone_at is not null then return jsonb_build_object('ok', false, 'error', 'already', 'at', imp.undone_at, 'by', imp.undone_by); end if;
  u := imp.undo;
  limit_at := imp.created_at + interval '2 minutes';

  -- natija yozuvlari
  delete from crm_omr_submissions where id in (select (x)::bigint from jsonb_array_elements_text(coalesce(u->'subs', '[]')) x);
  get diagnostics subs = row_count;

  -- yaratilgan o'quvchilar (keyin tegilmagan bo'lsa)
  for sid in select (x)::bigint from jsonb_array_elements_text(coalesce(u->'created', '[]')) x loop
    delete from crm_students where id = sid and updated_at <= limit_at;
    if found then deleted := deleted + 1;
    else
      select data into d from crm_students where id = sid;
      if d is not null then kept := kept + 1; if array_length(kept_names, 1) is null or array_length(kept_names, 1) < 10 then kept_names := kept_names || (d->>'fullName'); end if; end if;
    end if;
  end loop;

  -- bo'sh telefoniga fayldagi raqam qo'shilganlar
  for e in select * from jsonb_array_elements(coalesce(u->'phones', '[]')) loop
    update crm_students set data = data || jsonb_build_object('phone', '')
      || case when data->>'callStatus' = 'Yangi' then jsonb_build_object('callStatus', 'Raqamsiz') else '{}'::jsonb end
     where id = (e->>'id')::bigint and data->>'phone' = e->>'phone';
    if found then phones_cleared := phones_cleared + 1; end if;
  end loop;

  -- natija yozilgan bor o'quvchilar: eski qiymatlar (lastExam hali shu importniki bo'lsa)
  for e in select * from jsonb_array_elements(coalesce(u->'before', '[]')) loop
    update crm_students set data = (data - 'q1' - 'q2' - 'score' - 'lastExam' - 'phone' - 'callStatus')
        || jsonb_strip_nulls(jsonb_build_object('q1', e->'q1', 'q2', e->'q2', 'score', e->'score', 'lastExam', e->'lastExam', 'phone', e->'phone', 'callStatus', e->'callStatus'))
     where id = (e->>'id')::bigint
       and data->'lastExam'->>'at' = (u->>'at');
    if found then restored := restored + 1; else skipped := skipped + 1; end if;
  end loop;

  -- import yaratgan, endi bo'sh sinf va maktablar
  for e in select * from jsonb_array_elements(coalesce(u->'classes', '[]')) loop
    delete from crm_classes c where c.school_id = e->>'school' and c.name = e->>'name'
      and not exists (select 1 from crm_students s where s.school_id = c.school_id and s.class_name = c.name);
    if found then classes := classes + 1; end if;
  end loop;
  for e in select * from jsonb_array_elements(coalesce(u->'schools', '[]')) loop
    delete from crm_schools sc where sc.id = e #>> '{}'
      and not exists (select 1 from crm_students s where s.school_id = sc.id)
      and not exists (select 1 from crm_classes c where c.school_id = sc.id);
    if found then schools := schools + 1; end if;
  end loop;

  update crm_bot_imports set undone_at = now(), undone_by = p_by,
    undo_result = jsonb_build_object('deleted', deleted, 'kept', kept, 'restored', restored, 'skipped', skipped, 'phonesCleared', phones_cleared, 'subs', subs, 'classes', classes, 'schools', schools)
   where id = p_id;
  return jsonb_build_object('ok', true, 'kind', imp.kind, 'deleted', deleted, 'kept', kept, 'keptNames', to_jsonb(kept_names), 'restored', restored, 'skipped', skipped,
    'phonesCleared', phones_cleared, 'subs', subs, 'classes', classes, 'schools', schools);
end $$;
revoke all on function public.crm_bot_undo_import(bigint, text) from public, anon, authenticated;
