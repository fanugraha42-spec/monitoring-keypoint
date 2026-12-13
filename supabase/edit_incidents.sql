begin;

alter table public.incidents drop constraint if exists incidents_operation_check;
alter table public.incidents add constraint incidents_operation_check
  check (operation in ('Open','Close','Open + Close','Open dan Close','Belum tercatat'));

alter table public.incidents add column if not exists selected_feeder text;
grant select (selected_feeder) on public.incidents to anon;

create schema if not exists private;
create or replace function private.validate_incident_feeder(asset_id bigint, selected text)
returns text language plpgsql stable set search_path = ''
as $$
declare
  feeders text[];
begin
  if selected is null then return null; end if;
  select array(select trim(feeder_name) from regexp_split_to_table(feeder, '[[:space:]]+/[[:space:]]+') as feeder_name
    where trim(feeder_name) not in ('','—')) into feeders
  from public.keypoints where id = asset_id;
  if cardinality(feeders) = 0 and selected = 'Penyulang belum tercatat' then
    return selected;
  end if;
  if coalesce(selected = any(feeders),false) then return selected; end if;
  raise exception 'Penyulang tidak sesuai dengan keypoint.';
end;
$$;

revoke all on function private.validate_incident_feeder(bigint,text) from public, anon, authenticated;

create or replace function public.create_dcc_incident(entry jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if (entry->>'occurred_at')::timestamptz > now() + interval '2 minutes' then
    raise exception 'Waktu kejadian melebihi waktu sekarang';
  end if;
  if not exists(select 1 from public.keypoints where id = (entry->>'keypoint_id')::bigint and active) then
    raise exception 'Keypoint tidak aktif';
  end if;
  insert into public.incidents(id,keypoint_id,occurred_at,operation,symptom,cause,local_method,local_result,note,selected_feeder)
  values ((entry->>'id')::uuid,(entry->>'keypoint_id')::bigint,(entry->>'occurred_at')::timestamptz,
    entry->>'operation',entry->>'symptom',entry->>'cause',entry->>'local_method',entry->>'local_result',coalesce(entry->>'note',''),
    private.validate_incident_feeder((entry->>'keypoint_id')::bigint,entry->>'selected_feeder'));
end;
$$;

create or replace function public.edit_dcc_incident(entry jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  saved public.incidents%rowtype;
  event_time timestamptz := (entry->>'occurred_at')::timestamptz;
  asset_id bigint := (entry->>'keypoint_id')::bigint;
  command text := entry->>'operation';
  operator_label text := trim(coalesce(entry->>'operator_name',''));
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

  if entry ? 'operator_name' and length(operator_label) not between 1 and 100 then
    raise exception 'Isi operator pencatat (maksimum 100 karakter).';
  end if;

  update public.incidents set
    keypoint_id = asset_id, occurred_at = event_time, operation = command,
    selected_feeder = case when entry ? 'selected_feeder' then private.validate_incident_feeder(asset_id,entry->>'selected_feeder')
      when asset_id = saved.keypoint_id then saved.selected_feeder end,
    operator_name = case when entry ? 'operator_name' then operator_label else saved.operator_name end,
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
