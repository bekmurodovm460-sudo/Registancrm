-- Murabbiy rasmlari: gym-photos (ommaviy o'qish) bucket, faqat xodimlar yuklaydi.
alter table gym_trainers add column if not exists photo_url text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gym-photos', 'gym-photos', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy gym_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gym-photos' and public.gym_role() in ('admin','operator'));
create policy gym_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'gym-photos' and public.gym_role() in ('admin','operator'));
create policy gym_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gym-photos' and public.gym_role() = 'admin');
