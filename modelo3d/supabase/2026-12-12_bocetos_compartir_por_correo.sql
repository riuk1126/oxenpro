-- ArkiPro / OXEN PRO · 12 dic 2026
-- Bocetos: compartir con cualquier cuenta RAIKI por correo (antes solo con personas de "Mi equipo";
-- sin equipo, el boceto no le llegaba a nadie). Igual que Escaleras y Modelo 3D.

-- 1) quien está en "para" ve la fila aunque no sea del equipo
drop policy if exists "compartidos: dueño y asignados ven" on public.compartidos;
create policy "compartidos: dueño y asignados ven" on public.compartidos for select to authenticated
  using (
    dueno = lower((select auth.jwt()) ->> 'email')
    or (para is not null and lower((select auth.jwt()) ->> 'email') = any (para))
    or ((select public.ve_equipo_de(compartidos.dueno)) and para is null)
    or (select public.es_admin())
  );

-- 2) archivos y comentarios: lo mismo
create or replace function public.ve_compartido(p_dueno text, p_dibujo text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select lower(auth.jwt() ->> 'email') = lower(p_dueno)
      or exists (
        select 1 from public.compartidos c
        where c.dueno = lower(p_dueno) and c.dibujo_id = p_dibujo
          and (lower(auth.jwt() ->> 'email') = any (c.para)
               or (c.para is null and exists (select 1 from public.equipo_miembros m
                                              where m.dueno = c.dueno and m.miembro = lower(auth.jwt() ->> 'email')))));
$function$;

-- 3) antes de compartir: revisa que cada correo tenga cuenta RAIKI (devuelve la lista limpia)
create or replace function public.oxen_validar_para(p_para text[]) returns text[]
language plpgsql stable security definer set search_path to '' as $$
declare v_yo text := lower(auth.jwt() ->> 'email'); p text; v text[] := '{}';
begin
  if v_yo is null then raise exception 'sin sesión'; end if;
  foreach p in array coalesce(p_para, '{}') loop
    p := lower(trim(p));
    if p = '' or p = v_yo or p = any (v) then continue; end if;
    if not exists (select 1 from auth.users u where lower(u.email) = p) then raise exception 'sin_cuenta:%', p; end if;
    v := array_append(v, p);
  end loop;
  if array_length(v, 1) is null then raise exception 'sin_personas'; end if;
  return v;
end; $$;

-- 4) personas sugeridas: equipo + con quienes ya compartí o me compartieron (bocetos, escaleras, 3D)
create or replace function public.oxen_companeros() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_yo text := lower(auth.jwt() ->> 'email'); v_eq text;
begin
  v_eq := public.flexio_equipo_de(v_yo);
  return coalesce((select jsonb_agg(e order by e) from (
      select v_eq as e where v_eq <> v_yo
      union select m.miembro from public.equipo_miembros m where m.dueno in (v_eq, v_yo) and m.miembro <> v_yo
      union select unnest(c.para) from public.compartidos c where c.dueno = v_yo
      union select c.dueno from public.compartidos c where v_yo = any (c.para)
      union select unnest(c.para) from public.esc_compartidos c where c.dueno = v_yo
      union select c.dueno from public.esc_compartidos c where v_yo = any (c.para)
      union select unnest(c.para) from public.flexio_compartidos c where c.dueno = v_yo
      union select c.dueno from public.flexio_compartidos c where v_yo = any (c.para)
    ) t where e is not null and e <> v_yo), '[]'::jsonb);
end; $$;

revoke execute on function public.oxen_validar_para(text[]), public.oxen_companeros() from public, anon;
grant execute on function public.oxen_validar_para(text[]), public.oxen_companeros() to authenticated;
