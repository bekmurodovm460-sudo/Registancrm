-- Qo'ng'iroqdan keyingi sifat savollari natijasi
alter table public.crm_call_log add column if not exists qc jsonb;

-- operator o'z yangi qo'ng'iroqiga (6 soat ichida, bir marta) qc yoza oladi
create or replace function public.crm_call_set_qc(p_id bigint, p_qc jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(crm_role(),'') not in ('admin','operator') then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_qc) <> 'object' or octet_length(p_qc::text) > 2000 then raise exception 'bad qc'; end if;
  update crm_call_log set qc = p_qc
   where id = p_id and (crm_role() = 'admin' or (qc is null and at > now() - interval '6 hours'));
end $$;
revoke all on function public.crm_call_set_qc(bigint, jsonb) from public, anon;
grant execute on function public.crm_call_set_qc(bigint, jsonb) to authenticated;
