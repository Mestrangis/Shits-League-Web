-- ═══════════════════════════════════════════════════════════════════════════
-- SHITS LEAGUE — las cartas hechas en el portal (sección Cartas, permiso de Temporada)
-- El almacén público «cartas» (solo escribe la clave de servicio) y el permiso que comprueba la
-- Edge Function cartas-subir. La carta de cada uno está en la hoja (carta_url y carta_datos), no aquí.
-- ═══════════════════════════════════════════════════════════════════════════

create function public.carta_permiso(token text) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  return sl_exigir_permiso(carta_permiso.token, 'temporada');
end $$;
revoke all on function public.carta_permiso(text) from public, anon, authenticated;
grant execute on function public.carta_permiso(text) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cartas', 'cartas', true, 2097152, array['image/webp'])
on conflict (id) do nothing;
