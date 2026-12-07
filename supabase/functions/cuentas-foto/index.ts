// ═══════════════════════════════════════════════════════════════════════════
// SHITS LEAGUE — Edge Function cuentas-foto
// Sube la foto de una cuenta desde el panel de admin. La web ya la manda recortada y
// reducida (cuadrada, ~512 px). Aquí:
//   1. cuenta_foto_permiso(token, nombre): la sesión es de un admin y la cuenta existe.
//   2. La guarda en el almacén público fotos-cuentas, en <id de la cuenta>/<hora>.<ext>.
//   3. cuenta_fijar_foto(token, nombre, url): se la pone a la cuenta (comprobando otra vez).
// Las dos funciones solo las puede ejecutar la clave de servicio, que no sale de Supabase.
// Se despliega con --no-verify-jwt: la web no usa JWT de Supabase Auth; autoriza el token
// de sesión (comprobado en la base de datos).
//   POST { token, nombre, imagen: 'data:image/jpeg;base64,…' } → { url } o { error }
// ═══════════════════════════════════════════════════════════════════════════

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const CLAVE_SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ALMACEN = 'fotos-cuentas';
const MAX_BYTES = 1024 * 1024;
const TIPOS: Record<string, string> = { jpeg: 'jpg', webp: 'webp', png: 'png' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (datos: unknown, status = 200) =>
  new Response(JSON.stringify(datos), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

class ErrorApi extends Error {
  constructor(mensaje: string, public status = 400) { super(mensaje); }
}

const cabeceras = (extra: Record<string, string> = {}) => ({ apikey: CLAVE_SERVICIO, Authorization: `Bearer ${CLAVE_SERVICIO}`, ...extra });

async function rpc(funcion: string, args: Record<string, unknown>) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${funcion}`, {
    method: 'POST',
    headers: cabeceras({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(args),
  });
  const texto = await r.text();
  const datos = texto ? JSON.parse(texto) : null;
  if (!r.ok) throw new ErrorApi(datos?.message ?? `Error en ${funcion}`, datos?.code === '42501' || datos?.code === '28000' ? 403 : 400);
  return datos;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);
  try {
    const cuerpo = await req.json().catch(() => null);
    const { token, nombre, imagen } = cuerpo ?? {};
    if (typeof token !== 'string' || typeof nombre !== 'string' || typeof imagen !== 'string') throw new ErrorApi('Faltan datos');
    const m = /^data:image\/(jpeg|webp|png);base64,([A-Za-z0-9+/]+=*)$/.exec(imagen);
    if (!m) throw new ErrorApi('La foto no es una imagen');
    const bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
    if (bytes.length > MAX_BYTES) throw new ErrorApi('La foto es demasiado grande');

    const usuario = await rpc('cuenta_foto_permiso', { token, nombre });
    const ruta = `${usuario}/${Date.now()}.${TIPOS[m[1]]}`;
    const subida = await fetch(`${SUPABASE_URL}/storage/v1/object/${ALMACEN}/${ruta}`, {
      method: 'POST',
      headers: cabeceras({ 'Content-Type': `image/${m[1]}`, 'cache-control': '31536000' }),
      body: bytes,
    });
    if (!subida.ok) throw new ErrorApi(`No se ha podido guardar la foto (${subida.status})`, 502);
    const url = `${SUPABASE_URL}/storage/v1/object/public/${ALMACEN}/${ruta}`;
    await rpc('cuenta_fijar_foto', { token, nombre, url });
    return responder({ url });
  } catch (e) {
    const status = e instanceof ErrorApi ? e.status : 500;
    return responder({ error: e instanceof Error ? e.message : 'Error' }, status);
  }
});
