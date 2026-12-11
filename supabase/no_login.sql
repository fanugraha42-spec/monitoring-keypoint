begin;

-- Keep old incident history and publish only the supported incident operations.
alter table public.incidents alter column recorded_by drop not null;
alter table public.incidents alter column recorded_by drop default;

do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.incidents'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%restored_by%'
  loop
    execute format('alter table public.incidents drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.incidents add constraint incidents_recovery_time
check ((restored_at is null and restored_by is null) or (restored_at is not null and restored_at >= occurred_at));

create or replace function public.set_incident_operator()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is null then
    new.operator_name := 'DCC (tanpa akun)';
  else
    new.recorded_by := auth.uid();
    new.operator_name := (select operator_name from public.operators where user_id = auth.uid() and enabled);
  end if;
  return new;
end;
$$;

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
  insert into public.incidents(id,keypoint_id,occurred_at,operation,symptom,cause,local_method,local_result,note)
  values ((entry->>'id')::uuid,(entry->>'keypoint_id')::bigint,(entry->>'occurred_at')::timestamptz,
    entry->>'operation',entry->>'symptom',entry->>'cause',entry->>'local_method',entry->>'local_result',coalesce(entry->>'note',''));
end;
$$;

create or replace function public.update_dcc_local_control(incident_id uuid, method text, result text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.incidents set local_method=method, local_result=result, local_updated_at=now(),local_updated_by=null
  where id=incident_id;
  return found;
end;
$$;

create or replace function public.restore_dcc_incident(incident_id uuid, recovery_note text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if length(trim(coalesce(recovery_note,''))) not between 1 and 500 then
    raise exception 'Catatan hasil uji wajib diisi';
  end if;
  update public.incidents set restored_at=now(), resolution=trim(recovery_note)
  where id=incident_id and restored_at is null and occurred_at <= now();
  return found;
end;
$$;

revoke all on function public.create_dcc_incident(jsonb),
  public.update_dcc_local_control(uuid,text,text), public.restore_dcc_incident(uuid,text) from public,anon,authenticated;
grant execute on function public.create_dcc_incident(jsonb),
  public.update_dcc_local_control(uuid,text,text), public.restore_dcc_incident(uuid,text) to anon, authenticated, service_role;
drop policy if exists public_keypoint_read on public.keypoints;
drop policy if exists public_incident_read on public.incidents;
create policy public_keypoint_read on public.keypoints for select to anon, authenticated using (true);
create policy public_incident_read on public.incidents for select to anon, authenticated using (true);
grant select (id,name,ulp,feeder,media,active) on public.keypoints to anon;
grant select (id,keypoint_id,occurred_at,operation,symptom,cause,local_method,local_result,note,operator_name,restored_at,resolution) on public.incidents to anon;
grant select on public.keypoints, public.incidents to service_role;
grant insert, update on public.incidents to service_role;
commit;
