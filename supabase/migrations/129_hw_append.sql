-- 📚 Uy vazifasi: albom (bir nechta rasm) bir vaqtda kelganda yo'qolmasligi uchun atomik qo'shish
create or replace function public.crm_hw_append(p_id bigint, p_key boolean, p_file jsonb, p_text text)
returns int language sql security definer set search_path = public as $$
  update public.crm_hw set
    files = case when not p_key and p_file is not null and jsonb_array_length(files) < 10 then files || jsonb_build_array(p_file) else files end,
    key_files = case when p_key and p_file is not null and jsonb_array_length(key_files) < 10 then key_files || jsonb_build_array(p_file) else key_files end,
    text = case when not p_key and coalesce(p_text, '') <> '' then left(coalesce(text || E'\n', '') || p_text, 3000) else text end,
    key_text = case when p_key and coalesce(p_text, '') <> '' then left(coalesce(key_text || E'\n', '') || p_text, 3000) else key_text end
  where id = p_id and sent_at is null
  returning (case when p_key then jsonb_array_length(key_files) else jsonb_array_length(files) end);
$$;
create or replace function public.crm_hw_sub_append(p_id bigint, p_file jsonb, p_text text)
returns int language sql security definer set search_path = public as $$
  update public.crm_hw_sub set
    files = case when p_file is not null and jsonb_array_length(files) < 10 then files || jsonb_build_array(p_file) else files end,
    text = case when coalesce(p_text, '') <> '' then left(coalesce(text || E'\n', '') || p_text, 3000) else text end,
    updated_at = now()
  where id = p_id and status = 'draft'
  returning jsonb_array_length(files);
$$;
revoke execute on function public.crm_hw_append(bigint, boolean, jsonb, text) from public, anon, authenticated;
revoke execute on function public.crm_hw_sub_append(bigint, jsonb, text) from public, anon, authenticated;
