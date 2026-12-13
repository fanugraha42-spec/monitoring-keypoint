begin;

create or replace function public.set_incident_operator()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is null then
    new.operator_name := coalesce(nullif(trim(new.operator_name),''),'DCC (tanpa akun)');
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
declare
  recorder text := trim(coalesce(entry->>'operator_name',''));
begin
  if entry ? 'operator_name' and length(recorder) not between 1 and 100 then
    raise exception 'Isi Petugas Catat (maksimum 100 karakter).';
  end if;
  if (entry->>'occurred_at')::timestamptz > now() + interval '2 minutes' then
    raise exception 'Waktu kejadian melebihi waktu sekarang';
  end if;
  if not exists(select 1 from public.keypoints where id = (entry->>'keypoint_id')::bigint and active) then
    raise exception 'Keypoint tidak aktif';
  end if;
  insert into public.incidents(id,keypoint_id,occurred_at,operation,symptom,cause,local_method,local_result,note,selected_feeder,operator_name)
  values ((entry->>'id')::uuid,(entry->>'keypoint_id')::bigint,(entry->>'occurred_at')::timestamptz,
    entry->>'operation',entry->>'symptom',entry->>'cause',entry->>'local_method',entry->>'local_result',coalesce(entry->>'note',''),
    private.validate_incident_feeder((entry->>'keypoint_id')::bigint,entry->>'selected_feeder'),nullif(recorder,''));
end;
$$;

create or replace function private.keep_incident_recorder()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.operator_name is distinct from old.operator_name then
    raise exception 'Petugas Catat tidak dapat diubah setelah kejadian disimpan.';
  end if;
  return new;
end;
$$;

drop trigger if exists keep_incident_recorder on public.incidents;
create trigger keep_incident_recorder before update of operator_name on public.incidents
for each row execute function private.keep_incident_recorder();

create or replace function public.dcc_recorder_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function public.dcc_recorder_enabled() from public;
grant execute on function public.dcc_recorder_enabled() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
