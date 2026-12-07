-- ═══════════════════════════════════════════════════════════════════════════
-- SHITS LEAGUE — las cuentas se gestionan desde el panel de admin
-- La fuente es la de Rush: usuarios (nombre, foto) + codigos (huella SHA-256 del código;
-- el código en claro no se guarda nunca). Antes la web las leía de ajustes.js, que tenía
-- las mismas 18 (mismas huellas y fotos): no hay nada que copiar.
--   · sl_cuentas(): la lista pública para el login de la web (nombre, huella, foto), lo
--     mismo que había en ajustes.js, que es un repo público. Sin bots ni bajas.
--   · sl_admin_*: crear, cambiar código y dar de baja. Solo un admin (usuarios.es_admin),
--     con su sesión: lo comprueba el servidor.
--   · La foto la sube la Edge Function cuentas-foto (con la clave de servicio, que no sale
--     de Supabase) al almacén público fotos-cuentas; cuenta_foto_* solo la puede llamar ella.
-- Dar de baja no borra al usuario (perdería su equipo de Rush): se quita su código y sus
-- sesiones, y deja de salir. Volver a crear una cuenta con ese nombre la reactiva.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.usuarios add column baja timestamptz;

create function public.sl_cuentas() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('nombre', u.nombre, 'huella', c.codigo_hash, 'foto', coalesce(u.avatar_url, ''))
                            order by u.creado_en, u.nombre), '[]'::jsonb)
  from usuarios u join codigos c on c.usuario_id = u.id
  where not u.es_bot and u.baja is null
$$;
revoke all on function public.sl_cuentas() from public;
grant execute on function public.sl_cuentas() to anon, authenticated;

-- El usuario de la sesión, si es admin. Si no, error (también con la sesión caducada)
create function public.sl_exigir_admin(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_usuario uuid := sesion_sin_acceso(p_token);
begin
  if not exists (select 1 from usuarios u where u.id = v_usuario and u.es_admin and not u.es_bot and u.baja is null) then
    raise exception 'Solo los admin pueden gestionar las cuentas' using errcode = '42501';
  end if;
  return v_usuario;
end $$;
revoke all on function public.sl_exigir_admin(text) from public, anon, authenticated;

create function public.sl_validar_cuenta(p_nombre text, p_huella text) returns void
language plpgsql immutable as $$
begin
  if p_nombre is not null and (char_length(p_nombre) not between 1 and 30 or p_nombre ~ '[<>"&[:cntrl:]]') then
    raise exception 'El nombre tiene que tener entre 1 y 30 letras, sin < > " ni &' using errcode = 'P0001';
  end if;
  if p_huella is not null and p_huella !~ '^[0-9a-f]{64}$' then
    raise exception 'Código no válido' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public.sl_validar_cuenta(text, text) from public, anon, authenticated;

-- La cuenta (activa y de persona) con ese nombre; si no, error
create function public.sl_cuenta_por_nombre(p_nombre text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  select u.id into v from usuarios u where u.nombre = btrim(p_nombre) and not u.es_bot and u.baja is null;
  if v is null then raise exception 'No hay ninguna cuenta con ese nombre' using errcode = 'P0001'; end if;
  return v;
end $$;
revoke all on function public.sl_cuenta_por_nombre(text) from public, anon, authenticated;

create function public.sl_exigir_codigo_libre(p_huella text, p_usuario uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if exists (select 1 from codigos c where c.codigo_hash = p_huella and c.usuario_id is distinct from p_usuario) then
    raise exception 'Ese código ya lo tiene otra cuenta. Elige otro.' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public.sl_exigir_codigo_libre(text, uuid) from public, anon, authenticated;

create function public.sl_admin_crear_cuenta(token text, nombre text, huella text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_nombre  text := btrim(sl_admin_crear_cuenta.nombre);
  v_usuario uuid;
  v_baja    timestamptz;
begin
  perform sl_exigir_admin(sl_admin_crear_cuenta.token);
  perform sl_validar_cuenta(v_nombre, sl_admin_crear_cuenta.huella);
  select u.id, u.baja into v_usuario, v_baja from usuarios u where lower(u.nombre) = lower(v_nombre) for update;
  if v_usuario is not null and (v_baja is null or exists (select 1 from usuarios u where u.id = v_usuario and u.es_bot)) then
    raise exception 'Ya hay una cuenta con ese nombre' using errcode = 'P0001';
  end if;
  perform sl_exigir_codigo_libre(sl_admin_crear_cuenta.huella, v_usuario);
  if v_usuario is null then
    insert into usuarios (nombre) values (v_nombre) returning id into v_usuario;
  else
    update usuarios u set baja = null where u.id = v_usuario;   -- la que se dio de baja, otra vez
  end if;
  insert into codigos (usuario_id, codigo_hash) values (v_usuario, sl_admin_crear_cuenta.huella)
  on conflict (usuario_id) do update set codigo_hash = excluded.codigo_hash;
  return sl_cuentas();
end $$;

create function public.sl_admin_cambiar_codigo(token text, nombre text, huella text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_usuario uuid;
begin
  perform sl_exigir_admin(sl_admin_cambiar_codigo.token);
  perform sl_validar_cuenta(null, sl_admin_cambiar_codigo.huella);
  v_usuario := sl_cuenta_por_nombre(sl_admin_cambiar_codigo.nombre);
  perform sl_exigir_codigo_libre(sl_admin_cambiar_codigo.huella, v_usuario);
  insert into codigos (usuario_id, codigo_hash) values (v_usuario, sl_admin_cambiar_codigo.huella)
  on conflict (usuario_id) do update set codigo_hash = excluded.codigo_hash;
  -- Con el código viejo ya no se entra: sus sesiones de Rush, fuera
  delete from sesiones s where s.usuario_id = v_usuario;
  return sl_cuentas();
end $$;

create function public.sl_admin_quitar_cuenta(token text, nombre text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_admin   uuid := sl_exigir_admin(sl_admin_quitar_cuenta.token);
  v_usuario uuid := sl_cuenta_por_nombre(sl_admin_quitar_cuenta.nombre);
begin
  if v_usuario = v_admin then
    raise exception 'No puedes quitar tu propia cuenta' using errcode = 'P0001';
  end if;
  update usuarios u set baja = now() where u.id = v_usuario;
  delete from codigos c where c.usuario_id = v_usuario;
  delete from sesiones s where s.usuario_id = v_usuario;
  return sl_cuentas();
end $$;

revoke all on function public.sl_admin_crear_cuenta(text, text, text) from public;
revoke all on function public.sl_admin_cambiar_codigo(text, text, text) from public;
revoke all on function public.sl_admin_quitar_cuenta(text, text) from public;
grant execute on function public.sl_admin_crear_cuenta(text, text, text) to anon, authenticated;
grant execute on function public.sl_admin_cambiar_codigo(text, text, text) to anon, authenticated;
grant execute on function public.sl_admin_quitar_cuenta(text, text) to anon, authenticated;

-- Las fotos: solo la Edge Function cuentas-foto (clave de servicio). Antes de subir, el permiso;
-- después, la dirección. Las dos vuelven a comprobar que la sesión es de un admin
create function public.cuenta_foto_permiso(token text, nombre text) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform sl_exigir_admin(cuenta_foto_permiso.token);
  return sl_cuenta_por_nombre(cuenta_foto_permiso.nombre);
end $$;

create function public.cuenta_fijar_foto(token text, nombre text, url text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_usuario uuid;
begin
  perform sl_exigir_admin(cuenta_fijar_foto.token);
  v_usuario := sl_cuenta_por_nombre(cuenta_fijar_foto.nombre);
  if cuenta_fijar_foto.url !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/fotos-cuentas/' then
    raise exception 'Foto no válida' using errcode = 'P0001';
  end if;
  update usuarios u set avatar_url = cuenta_fijar_foto.url where u.id = v_usuario;
  return sl_cuentas();
end $$;
revoke all on function public.cuenta_foto_permiso(text, text) from public, anon, authenticated;
revoke all on function public.cuenta_fijar_foto(text, text, text) from public, anon, authenticated;
grant execute on function public.cuenta_foto_permiso(text, text) to service_role;
grant execute on function public.cuenta_fijar_foto(text, text, text) to service_role;

-- El almacén de las fotos: público para leer; solo escribe la clave de servicio
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-cuentas', 'fotos-cuentas', true, 1048576, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;
