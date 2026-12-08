-- ═══════════════════════════════════════════════════════════════════════════
-- SHITS LEAGUE — permisos por secciones (sustituye al «admin» todo o nada)
-- usuarios.permisos es la única fuente de verdad: temporada, partidos, usuarios,
-- notificaciones y rush. Quien tiene alguno ve el portal de admin y en él solo sus secciones.
--   · Supabase comprueba el de cada operación con la sesión (sl_exigir_permiso):
--     Usuarios (cuentas, fotos, permisos) y Temporada (fase del agujero y pistoletazo).
--   · El Apps Script lo lee de sl_cuentas (pública, como ya lo era la lista de cuentas) con
--     la huella del código que le llega: Temporada, Partidos y Notificaciones.
--   · usuarios.es_admin (el admin de Rush) pasa a salir del permiso «rush»: lo pone un disparador.
--   · Salvaguarda: siempre queda al menos una cuenta activa con el permiso de Usuarios.
-- Situación de partida: Marcos (el único admin) con todos.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.usuarios add column permisos text[] not null default '{}'
  constraint usuarios_permisos_validos check (permisos <@ array['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush']::text[]);

update public.usuarios u set permisos = array['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush']
 where u.es_admin and not u.es_bot;

-- es_admin = tiene el permiso «rush» (lo siguen leyendo slr_yo y la creación de la liga)
create function public.sl_es_admin_de_permisos() returns trigger
language plpgsql as $$
begin
  new.es_admin := 'rush' = any(new.permisos);
  return new;
end $$;
create trigger usuarios_es_admin_de_permisos before insert or update on public.usuarios
  for each row execute function public.sl_es_admin_de_permisos();

-- La lista pública de cuentas, ahora con sus permisos (el login sigue usando nombre y huella)
create or replace function public.sl_cuentas() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('nombre', u.nombre, 'huella', c.codigo_hash, 'foto', coalesce(u.avatar_url, ''),
                                               'permisos', to_jsonb(u.permisos))
                            order by u.creado_en, u.nombre), '[]'::jsonb)
  from usuarios u join codigos c on c.usuario_id = u.id
  where not u.es_bot and u.baja is null
$$;

-- El usuario de la sesión, si tiene el permiso de esa sección. Si no, error (también con la sesión caducada)
create function public.sl_exigir_permiso(p_token text, p_seccion text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_usuario uuid := sesion_sin_acceso(p_token);
begin
  if not exists (select 1 from usuarios u where u.id = v_usuario and p_seccion = any(u.permisos) and not u.es_bot and u.baja is null) then
    raise exception 'No tienes permiso para esto (%)', p_seccion using errcode = '42501';
  end if;
  return v_usuario;
end $$;
revoke all on function public.sl_exigir_permiso(text, text) from public, anon, authenticated;

-- Las cuentas (crear, código, baja, fotos): el permiso de Usuarios
create or replace function public.sl_exigir_admin(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  return sl_exigir_permiso(p_token, 'usuarios');
end $$;
revoke all on function public.sl_exigir_admin(text) from public, anon, authenticated;

-- Cambiar los permisos de una cuenta (permiso de Usuarios). Nunca deja sin nadie con Usuarios
create function public.sl_admin_permisos(token text, nombre text, permisos text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_usuario  uuid;
  v_permisos text[];
begin
  perform sl_exigir_permiso(sl_admin_permisos.token, 'usuarios');
  select coalesce(array_agg(distinct p order by p), '{}') into v_permisos from unnest(coalesce(sl_admin_permisos.permisos, '{}')) p;
  if not v_permisos <@ array['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush']::text[] then
    raise exception 'Permiso desconocido' using errcode = 'P0001';
  end if;
  -- Uno detrás de otro: dos quitando a la vez el de Usuarios no se cuelan
  perform pg_advisory_xact_lock(hashtext('sl_permisos'));
  v_usuario := sl_cuenta_por_nombre(sl_admin_permisos.nombre);
  if not ('usuarios' = any(v_permisos)) and not exists (
    select 1 from usuarios u join codigos c on c.usuario_id = u.id
     where u.id <> v_usuario and 'usuarios' = any(u.permisos) and not u.es_bot and u.baja is null) then
    raise exception 'Tiene que quedar al menos una cuenta con el permiso de Usuarios' using errcode = 'P0001';
  end if;
  update usuarios u set permisos = v_permisos where u.id = v_usuario;
  return sl_cuentas();
end $$;
revoke all on function public.sl_admin_permisos(text, text, text[]) from public;
grant execute on function public.sl_admin_permisos(text, text, text[]) to anon, authenticated;

-- Dar de baja tampoco puede dejar sin nadie con Usuarios (la propia ya no se puede quitar)
create or replace function public.sl_admin_quitar_cuenta(token text, nombre text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_admin   uuid := sl_exigir_admin(sl_admin_quitar_cuenta.token);
  v_usuario uuid := sl_cuenta_por_nombre(sl_admin_quitar_cuenta.nombre);
begin
  if v_usuario = v_admin then
    raise exception 'No puedes quitar tu propia cuenta' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('sl_permisos'));
  update usuarios u set baja = now() where u.id = v_usuario;
  delete from codigos c where c.usuario_id = v_usuario;
  delete from sesiones s where s.usuario_id = v_usuario;
  return sl_cuentas();
end $$;

-- Temporada: la fase del agujero y el pistoletazo, con el permiso de Temporada (antes, admin de la
-- liga con el modo pruebas). La liga se sigue recibiendo, pero ya no decide nada
create or replace function public.slr_admin_agujero(token text, liga_id uuid, fase text, pregunta text)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_valor jsonb;
begin
  perform sl_exigir_permiso(slr_admin_agujero.token, 'temporada');
  if slr_admin_agujero.fase not in ('agujero', 'votacion', 'cerrada') then
    raise exception 'Fase no válida' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(slr_admin_agujero.pregunta, ''))) not between 1 and 120 then
    raise exception 'La pregunta tiene que tener entre 1 y 120 letras' using errcode = 'P0001';
  end if;
  v_valor := jsonb_build_object('fase', slr_admin_agujero.fase, 'pregunta', btrim(slr_admin_agujero.pregunta));
  update ajustes a set valor = v_valor, actualizado_en = now() where a.clave = 'agujero';
  return v_valor;
end $$;

create or replace function public.slr_admin_empezar_temporada(token text, liga_id uuid, temporada text, rush_publico boolean)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform sl_exigir_permiso(slr_admin_empezar_temporada.token, 'temporada');
  if slr_admin_empezar_temporada.temporada !~ '^\d{2}-\d{2}$' then
    raise exception 'Temporada no válida' using errcode = 'P0001';
  end if;
  update ajustes a set valor = to_jsonb(slr_admin_empezar_temporada.temporada), actualizado_en = now()
   where a.clave = 'temporada_en_curso';
  update ajustes a set valor = to_jsonb(slr_admin_empezar_temporada.rush_publico), actualizado_en = now()
   where a.clave = 'rush_publico';
  return jsonb_build_object('temporada', slr_admin_empezar_temporada.temporada, 'rush_publico', slr_admin_empezar_temporada.rush_publico);
end $$;
