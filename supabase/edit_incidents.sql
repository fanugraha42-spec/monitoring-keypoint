begin;

alter table public.incidents drop constraint if exists incidents_operation_check;
alter table public.incidents add constraint incidents_operation_check
  check (operation in ('Open','Close','Open + Close','Open dan Close','Belum tercatat'));

create or replace function public.edit_dcc_incident(entry jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  saved public.incidents%rowtype;
  event_time timestamptz := (entry->>'occurred_at')::timestamptz;
  asset_id bigint := (entry->>'keypoint_id')::bigint;
  command text := entry->>'operation';
begin
  select * into saved from public.incidents where id = (entry->>'id')::uuid for update;
  if not found then return false; end if;

  if event_time > now() + interval '2 minutes' then
    raise exception 'Waktu kejadian melebihi waktu sekarang.';
  end if;
  if event_time > saved.restored_at then
    raise exception 'Waktu kejadian harus sebelum atau sama dengan waktu SCADA pulih.';
  end if;
  if not exists(select 1 from public.keypoints where id = asset_id and active) then
    raise exception 'Keypoint tidak aktif.';
  end if;
  if command is null or command not in ('Open','Close','Open + Close') then
    raise exception 'Pilih Open, Close, atau Open + Close.';
  end if;

  update public.incidents set
    keypoint_id = asset_id, occurred_at = event_time, operation = command,
    symptom = entry->>'symptom', cause = entry->>'cause',
    local_method = entry->>'local_method', local_result = entry->>'local_result',
    note = coalesce(entry->>'note',''),
    local_updated_at = case when (saved.local_method, saved.local_result)
      is distinct from (entry->>'local_method', entry->>'local_result') then now() else saved.local_updated_at end,
    local_updated_by = case when (saved.local_method, saved.local_result)
      is distinct from (entry->>'local_method', entry->>'local_result') then null else saved.local_updated_by end
  where id = saved.id;
  return true;
end;
$$;

revoke all on function public.edit_dcc_incident(jsonb) from public, anon, authenticated;
grant execute on function public.edit_dcc_incident(jsonb) to anon, authenticated, service_role;
notify pgrst, 'reload schema';

commit;
