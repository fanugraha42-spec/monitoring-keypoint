begin;

alter table public.incidents drop constraint if exists incidents_operation_check;
alter table public.incidents add constraint incidents_operation_check
  check (operation in ('Open','Close','Open + Close','Kontrol Lain','Open dan Close','Belum tercatat'));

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
  if length(recorder) not between 1 and 100 then
    raise exception 'Isi Petugas Catat (maksimum 100 karakter).';
  end if;
  if coalesce(entry->>'local_method','') not in ('Tombol panel','Tuas PMT','Stik','Lainnya') then
    raise exception 'Isi Kontrol lokal.';
  end if;
  if coalesce(entry->>'local_result','') not in ('Berhasil','Gagal') then
    raise exception 'Isi Hasil kontrol lokal.';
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
  if command is null or command not in ('Open','Close','Open + Close','Kontrol Lain') then
    raise exception 'Pilih perintah SCADA yang tersedia.';
  end if;

  if entry ? 'operator_name' and length(operator_label) not between 1 and 100 then
    raise exception 'Isi operator pencatat (maksimum 100 karakter).';
  end if;

  if coalesce(entry->>'local_method','') not in ('Tombol panel','Tuas PMT','Stik','Lainnya') then
    raise exception 'Isi Kontrol lokal.';
  end if;
  if coalesce(entry->>'local_result','') not in ('Berhasil','Gagal') then
    raise exception 'Isi Hasil kontrol lokal.';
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

create or replace function public.dcc_other_control_enabled()
returns boolean language sql stable set search_path = ''
as $$ select true $$;
revoke all on function public.dcc_other_control_enabled() from public;
grant execute on function public.dcc_other_control_enabled() to anon, authenticated, service_role;

notify pgrst, 'reload schema';
commit;
