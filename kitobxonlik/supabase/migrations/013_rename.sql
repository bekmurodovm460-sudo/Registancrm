-- Nom: «Kitobxonlik Akademiyasi» (bazadagi matnlar)
create or replace function public.ka_course_accept()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare gid bigint; tok text; chat bigint; gname text;
begin
  if new.status = 'Qabul qilindi' and (tg_op = 'INSERT' or old.status is distinct from 'Qabul qilindi') and new.member_id is not null then
    gid := coalesce(new.group_id, nullif((select value from ka_settings where key = 'courseGroupId')::text, 'null')::bigint);
    if gid is not null and exists (select 1 from ka_groups where id = gid) then
      insert into ka_group_members (group_id, member_id) values (gid, new.member_id) on conflict do nothing;
      new.group_id := gid;
      select name into gname from ka_groups where id = gid;
    end if;
    select value into tok from ka_secrets where key = 'telegram_bot_token';
    select chat_id into chat from ka_members where id = new.member_id;
    if tok is not null and chat is not null then
      perform net.http_post(url := 'https://api.telegram.org/bot' || tok || '/sendMessage',
        body := jsonb_build_object('chat_id', chat, 'parse_mode', 'HTML',
          'text', '🎓 Tabriklaymiz! Kitobxonlik Akademiyasi tayyorlov kurslariga arizangiz (№ ' || new.id || ') <b>qabul qilindi</b>.'
                  || case when gname is not null then E'\n👥 Siz «' || gname || '» guruhiga qo‘shildingiz. Dars jadvali: “👥 Guruhlarim”.' else '' end));
    end if;
  end if;
  return new;
end $$;
update public.ka_settings set value = replace(replace(value::text, 'Laylo Pardayeva kitobxonlik tayyorlov', 'Kitobxonlik Akademiyasi tayyorlov'), 'Laylo Pardayeva Kitobxonlik Akademiyasi', 'Kitobxonlik Akademiyasi')::jsonb where value::text ilike '%Laylo%';
