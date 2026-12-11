begin;

create table public.operators (
  user_id uuid primary key references auth.users(id),
  operator_name text not null check (length(operator_name) between 1 and 100),
  enabled boolean not null default true
);

create table public.keypoints (
  id bigint generated always as identity primary key,
  name text not null,
  ulp text not null,
  feeder text not null,
  media text not null check (media in ('Modem','FO','Belum integrasi SCADA')),
  active boolean not null default true,
  unique (name, ulp, feeder)
);

create table public.incidents (
  id uuid primary key,
  keypoint_id bigint not null references public.keypoints(id),
  occurred_at timestamptz not null default now(),
  recorded_at timestamptz not null default now(),
  recorded_by uuid not null references auth.users(id) default auth.uid(),
  operator_name text not null,
  operation text not null check (operation in ('Open','Close','Belum tercatat')),
  symptom text not null check (symptom in ('Offline','Gagal kontrol','Tidak ada umpan balik','Lainnya')),
  cause text not null check (cause in ('Belum diketahui','Modem mati','FO mati','Suplai AC 220 V padam','Baterai rusak / tidak backup','Baterai habis setelah AC padam','Baterai rectifier drop','Gangguan kontrol','Lainnya')),
  local_method text not null check (local_method in ('Belum dilakukan','Tombol panel','Tuas PMT','Stik','Lainnya')),
  local_result text not null check (local_result in ('Belum diketahui','Berhasil','Gagal')),
  note text not null default '' check (length(note) <= 1000),
  local_updated_at timestamptz,
  local_updated_by uuid references auth.users(id),
  restored_at timestamptz,
  restored_by uuid references auth.users(id),
  resolution text check (length(resolution) <= 500),
  check ((restored_at is null and restored_by is null) or (restored_at >= occurred_at and restored_by is not null)),
  check (local_method <> 'Belum dilakukan' or local_result = 'Belum diketahui')
);

create index incidents_occurred_idx on public.incidents (occurred_at desc, id);
create index incidents_keypoint_idx on public.incidents (keypoint_id, occurred_at desc);
create index incidents_open_idx on public.incidents (occurred_at desc) where restored_at is null;
alter table public.operators enable row level security;
alter table public.keypoints enable row level security;
alter table public.incidents enable row level security;

revoke all on public.operators, public.keypoints, public.incidents from anon, authenticated;
grant select on public.operators, public.keypoints, public.incidents to authenticated;
grant insert (id,keypoint_id,occurred_at,operation,symptom,cause,local_method,local_result,note)
on public.incidents to authenticated;

create policy operator_self on public.operators for select to authenticated using (user_id = (select auth.uid()));
create policy keypoint_read on public.keypoints for select to authenticated using (
  exists (select 1 from public.operators where user_id = (select auth.uid()) and enabled)
);
create policy incident_read on public.incidents for select to authenticated using (
  exists (select 1 from public.operators where user_id = (select auth.uid()) and enabled)
);
create policy incident_write on public.incidents for insert to authenticated with check (
  recorded_by = (select auth.uid()) and occurred_at <= now() + interval '2 minutes'
  and exists (select 1 from public.operators where user_id = (select auth.uid()) and enabled)
  and exists (select 1 from public.keypoints where id = keypoint_id and active)
);

create function public.set_incident_operator()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.operator_name := (
    select operator_name from public.operators where user_id = auth.uid() and enabled
  );
  return new;
end;
$$;
revoke all on function public.set_incident_operator() from public, anon, authenticated;
create trigger assign_incident_operator before insert on public.incidents
for each row execute function public.set_incident_operator();

create function public.mark_scada_restored(incident_id uuid, recovery_note text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.operators where user_id = auth.uid() and enabled) then
    raise exception 'Operator belum memiliki akses' using errcode = '42501';
  end if;
  if length(trim(coalesce(recovery_note, ''))) not between 1 and 500 then
    raise exception 'Catatan hasil uji wajib diisi (maksimum 500 karakter)';
  end if;
  update public.incidents
    set restored_at = now(), restored_by = auth.uid(), resolution = trim(recovery_note)
    where id = incident_id and restored_at is null and occurred_at <= now();
  return found;
end;
$$;
revoke all on function public.mark_scada_restored(uuid,text) from public, anon;
grant execute on function public.mark_scada_restored(uuid,text) to authenticated;
create function public.record_local_control(incident_id uuid, method text, result text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.operators where user_id = auth.uid() and enabled) then
    raise exception 'Operator belum memiliki akses' using errcode = '42501';
  end if;
  update public.incidents
    set local_method = method, local_result = result,
        local_updated_at = now(), local_updated_by = auth.uid()
    where id = incident_id;
  return found;
end;
$$;
revoke all on function public.record_local_control(uuid,text,text) from public, anon;
grant execute on function public.record_local_control(uuid,text,text) to authenticated;
commit;
