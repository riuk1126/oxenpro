-- ArkiPro · Escaleras compartidas con otras cuentas RAIKI (mismo modelo que flexio_compartidos)
create table if not exists public.esc_compartidos (
  dueno text not null, esc_id text not null, nombre text, version text,
  actualizado timestamptz not null default now(), editado_por text, para text[] not null default '{}',
  primary key (dueno, esc_id));
alter table public.esc_compartidos enable row level security;
revoke all on public.esc_compartidos from anon;
revoke insert, update, delete, truncate on public.esc_compartidos from authenticated;
grant select on public.esc_compartidos to authenticated;
create policy "esc: dueño y elegidos ven" on public.esc_compartidos for select to authenticated
  using (dueno = (select public.flexio_yo()) or (select public.flexio_yo()) = any (para));

create or replace function public.esc_puede(p_dueno text, p_esc text) returns boolean
language sql stable security definer set search_path to '' as $$
  select lower(auth.jwt() ->> 'email') = lower(p_dueno)
      or exists (select 1 from public.esc_compartidos c where c.dueno = lower(p_dueno) and c.esc_id = p_esc
                 and lower(auth.jwt() ->> 'email') = any (c.para));
$$;

create or replace function public.esc_compartir(p_esc text, p_nombre text, p_version text, p_para text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_yo text := lower(auth.jwt() ->> 'email'); p text; v_para text[] := '{}'; r public.esc_compartidos;
begin
  if v_yo is null then raise exception 'sin sesión'; end if;
  foreach p in array coalesce(p_para, '{}') loop
    p := lower(trim(p));
    if p = '' or p = v_yo or p = any (v_para) then continue; end if;
    if not exists (select 1 from auth.users u where lower(u.email) = p) then raise exception 'sin_cuenta:%', p; end if;
    v_para := array_append(v_para, p);
  end loop;
  if array_length(v_para, 1) is null then raise exception 'sin_personas'; end if;
  insert into public.esc_compartidos as c (dueno, esc_id, nombre, version, actualizado, editado_por, para)
  values (v_yo, p_esc, p_nombre, p_version, now(), v_yo, v_para)
  on conflict (dueno, esc_id) do update set para = excluded.para, nombre = excluded.nombre,
    version = coalesce(excluded.version, c.version),
    actualizado = case when excluded.version is distinct from c.version then now() else c.actualizado end,
    editado_por = case when excluded.version is distinct from c.version then v_yo else c.editado_por end
  returning * into r;
  return to_jsonb(r);
end; $$;

create or replace function public.esc_publicar(p_dueno text, p_esc text, p_nombre text, p_version text, p_base text, p_forzar boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_yo text := lower(auth.jwt() ->> 'email'); r public.esc_compartidos;
begin
  select * into r from public.esc_compartidos where dueno = lower(p_dueno) and esc_id = p_esc for update;
  if not found then return jsonb_build_object('error', 'no_compartido'); end if;
  if not (v_yo = r.dueno or v_yo = any (r.para)) then return jsonb_build_object('error', 'sin_permiso'); end if;
  if not p_forzar and p_base is not null and r.version <> p_base then
    return jsonb_build_object('conflicto', true, 'version', r.version, 'editado_por', r.editado_por, 'actualizado', r.actualizado);
  end if;
  update public.esc_compartidos set version = p_version, nombre = coalesce(nullif(p_nombre, ''), nombre), actualizado = now(), editado_por = v_yo
    where dueno = r.dueno and esc_id = r.esc_id returning * into r;
  return to_jsonb(r);
end; $$;

create or replace function public.esc_dejar(p_esc text) returns void
language sql security definer set search_path to '' as $$
  delete from public.esc_compartidos where dueno = lower(auth.jwt() ->> 'email') and esc_id = p_esc;
$$;

create or replace function public.esc_salir(p_dueno text, p_esc text) returns void
language sql security definer set search_path to '' as $$
  update public.esc_compartidos set para = array_remove(para, lower(auth.jwt() ->> 'email'))
   where dueno = lower(p_dueno) and esc_id = p_esc;
$$;

create or replace function public.esc_companeros() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_yo text := lower(auth.jwt() ->> 'email'); v_eq text;
begin
  v_eq := public.flexio_equipo_de(v_yo);
  return coalesce((select jsonb_agg(e order by e) from (
      select v_eq as e where v_eq <> v_yo
      union select m.miembro from public.equipo_miembros m where m.dueno = v_eq and m.miembro <> v_yo
      union select unnest(c.para) from public.esc_compartidos c where c.dueno = v_yo
      union select c.dueno from public.esc_compartidos c where v_yo = any (c.para)
      union select unnest(c.para) from public.flexio_compartidos c where c.dueno = v_yo
      union select c.dueno from public.flexio_compartidos c where v_yo = any (c.para)
    ) t where e is not null and e <> v_yo), '[]'::jsonb);
end; $$;

revoke execute on function public.esc_puede(text,text), public.esc_compartir(text,text,text,text[]), public.esc_publicar(text,text,text,text,text,boolean), public.esc_dejar(text), public.esc_salir(text,text), public.esc_companeros() from public, anon;
grant execute on function public.esc_puede(text,text), public.esc_compartir(text,text,text,text[]), public.esc_publicar(text,text,text,text,text,boolean), public.esc_dejar(text), public.esc_salir(text,text), public.esc_companeros() to authenticated;

-- archivos: escaleras/{dueño}/{escalera}/{versión}/escalera.json (con sus fotos adentro)
insert into storage.buckets (id, name, public, file_size_limit) values ('escaleras', 'escaleras', false, 52428800) on conflict (id) do nothing;
create policy "escaleras archivos: leen" on storage.objects for select to authenticated
  using (bucket_id = 'escaleras' and (select public.esc_puede((storage.foldername(name))[1], (storage.foldername(name))[2])));
create policy "escaleras archivos: suben" on storage.objects for insert to authenticated
  with check (bucket_id = 'escaleras' and (select public.esc_puede((storage.foldername(name))[1], (storage.foldername(name))[2])));
create policy "escaleras archivos: reemplazan" on storage.objects for update to authenticated
  using (bucket_id = 'escaleras' and (select public.esc_puede((storage.foldername(name))[1], (storage.foldername(name))[2])));
create policy "escaleras archivos: borran" on storage.objects for delete to authenticated
  using (bucket_id = 'escaleras' and (select public.esc_puede((storage.foldername(name))[1], (storage.foldername(name))[2])));
