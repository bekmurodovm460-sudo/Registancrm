-- Globus ↔ Imperial: faqat umumiy statistik taqqoslash (o'quvchilar aralashmaydi)
create or replace function public.crm_branch_compare(p_from date default '2026-11-18')
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with td as (select (now() at time zone 'Asia/Tashkent')::date d)
  select jsonb_build_object('from', p_from, 'at', max(synced_at), 'branches', jsonb_object_agg(bid, j))
  from (
    select data->'_branch'->>'id' bid, max(synced_at) synced_at, jsonb_build_object(
      'name', max(data->'_branch'->>'name'),
      'active', count(*) filter (where data->>'_state' in ('active', 'new')),
      'new', count(*) filter (where data->>'_state' = 'new'),
      'debtors', count(*) filter (where data->>'_state' in ('active', 'new') and (data->>'balance')::numeric < 0),
      'debt', coalesce(sum(-(data->>'balance')::numeric) filter (where data->>'_state' in ('active', 'new') and (data->>'balance')::numeric < 0), 0),
      'joined', count(*) filter (where data->>'_state' in ('active', 'new') and (data->>'createdAt') >= p_from::text),
      'left', count(*) filter (where data->>'_state' not in ('active', 'new') and (data->>'archiveDate') >= p_from::text),
      'paidMonth', count(*) filter (where data->>'_state' in ('active', 'new') and (data->>'lastPaidAt') >= date_trunc('month', (select d from td))::date::text),
      'paidToday', count(*) filter (where data->>'_state' in ('active', 'new') and ((data->>'lastPaidAt')::timestamptz at time zone 'Asia/Tashkent')::date = (select d from td)),
      'absent', count(*) filter (where data->>'_state' in ('active', 'new') and coalesce((data->>'absenceStreakDays')::numeric, 0) >= 3)
    ) j
    from crm_edu_students where data->'_branch'->>'id' is not null and data->>'_state' is not null
    group by 1
  ) t
  where coalesce(public.crm_role(), '') <> '' or current_user in ('postgres', 'service_role', 'supabase_admin');
$$;
revoke all on function public.crm_branch_compare(date) from public, anon;
grant execute on function public.crm_branch_compare(date) to authenticated, service_role;
