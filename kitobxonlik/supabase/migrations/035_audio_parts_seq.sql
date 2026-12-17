-- 🎧 Botga bir yo'la ko'p fayl yuborilganda qismlar tartibi buzilmasligi uchun:
-- raqamsiz fayllar Telegram xabar tartibi (seq = message_id) bo'yicha joylashadi, kitob qatori qulflanadi.
alter table public.ka_audio_parts add column if not exists seq bigint;
alter table public.ka_audio_parts add column if not exists auto boolean not null default false;

create or replace function public.ka_audio_add_part(
  p_book bigint, p_idx int, p_title text, p_file text, p_path text, p_dur int, p_size bigint, p_seq bigint
) returns int
language plpgsql security definer set search_path = public as $$
declare v_idx int; r record; slots int[]; i int := 0;
begin
  perform 1 from ka_books where id = p_book for update;   -- bitta kitobga parallel qo'shishlar navbat bilan
  if p_idx is not null and p_idx > 0 then
    insert into ka_audio_parts(book_id, idx, title, file_id, path, duration, size, seq, auto)
      values (p_book, p_idx, p_title, p_file, p_path, p_dur, p_size, p_seq, false)
    on conflict (book_id, idx) do update set title = excluded.title, file_id = excluded.file_id, path = excluded.path,
      duration = excluded.duration, size = excluded.size, seq = excluded.seq, auto = false;
    return p_idx;
  end if;
  select coalesce(max(idx), 0) + 1 into v_idx from ka_audio_parts where book_id = p_book;
  insert into ka_audio_parts(book_id, idx, title, file_id, path, duration, size, seq, auto)
    values (p_book, v_idx, p_title, p_file, p_path, p_dur, p_size, p_seq, true);
  if p_seq is null then return v_idx; end if;
  -- So'nggi 3 soatda raqamsiz qo'shilganlarni yuborilgan tartibda qayta joylash (o'z o'rinlari ichida)
  select array_agg(idx order by idx) into slots from ka_audio_parts
    where book_id = p_book and auto and seq is not null and created_at > now() - interval '3 hours';
  update ka_audio_parts set idx = -idx
    where book_id = p_book and auto and seq is not null and created_at > now() - interval '3 hours';
  for r in select id from ka_audio_parts where book_id = p_book and idx < 0 order by seq, id loop
    i := i + 1;
    update ka_audio_parts set idx = slots[i] where id = r.id;
  end loop;
  select idx into v_idx from ka_audio_parts where book_id = p_book and seq = p_seq order by id desc limit 1;
  return v_idx;
end $$;
revoke all on function public.ka_audio_add_part(bigint, int, text, text, text, int, bigint, bigint) from public, anon, authenticated;
