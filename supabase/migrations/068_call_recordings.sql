-- 🎙 Call CRM: qo'ng'iroq ovoz yozuvlari (operator mikrofoni orqali) — private bucket
alter table public.crm_call_log add column if not exists audio text;
alter table public.crm_call_log add column if not exists audio_sec int;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('call-recordings', 'call-recordings', false, 26214400, array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav'])
on conflict (id) do nothing;
drop policy if exists call_rec_insert on storage.objects;
create policy call_rec_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'call-recordings' and (select public.crm_role()) in ('admin', 'operator'));
drop policy if exists call_rec_select on storage.objects;
create policy call_rec_select on storage.objects for select to authenticated
  using (bucket_id = 'call-recordings' and (select public.crm_role()) in ('admin', 'operator'));
drop policy if exists call_rec_delete on storage.objects;
create policy call_rec_delete on storage.objects for delete to authenticated
  using (bucket_id = 'call-recordings' and (select public.crm_role()) = 'admin');
