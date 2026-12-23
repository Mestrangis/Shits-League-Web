// ═══════════════════════════════════════════════════════════════════════════
// SHITS LEAGUE — Edge Function cartas-subir
// Sube una carta hecha en el portal (sección Cartas) y, si es nueva, su foto. Aquí:
//   1. Se mira que sean WebP de verdad y su tamaño (la carta, 720 × 823; la foto, 1200 px como mucho).
//   2. carta_permiso(token): la sesión tiene el permiso de Temporada. Solo la puede ejecutar la
//      clave de servicio, que no sale de Supabase.
//   3. Se guardan en el almacén público «cartas», en <tema>/, cada vez con un nombre distinto: ningún
//      móvil se queda con la de antes. No se borra ni se cambia ninguna: la hoja dice cuál es la de cada uno.
// Se despliega con --no-verify-jwt, como cuentas-foto: autoriza el token de sesión.
//   POST { token, tema, id, carta: 'data:image/webp;base64,…', foto?: igual } → { carta, foto } o { error, code }
// ═══════════════════════════════════════════════════════════════════════════

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const CLAVE_SERVICIO = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ALMACEN = 'cartas';
const MAX_BYTES = 2 * 1024 * 1024;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (datos: unknown, status = 200) =>
  new Response(JSON.stringify(datos), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

class ErrorApi extends Error {
  constructor(mensaje: string, public status = 400, public code: string | null = null) { super(mensaje); }
}

const cabeceras = (extra: Record<string, string> = {}) => ({ apikey: CLAVE_SERVICIO, Authorization: `Bearer ${CLAVE_SERVICIO}`, ...extra });

async function exigirPermiso(token: string) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/carta_permiso`, {
    method: 'POST', headers: cabeceras({ 'Content-Type': 'application/json' }), body: JSON.stringify({ token }),
  });
  if (r.ok) return;
  const datos = await r.json().catch(() => null);
  const sinPermiso = datos?.code === '42501' || datos?.code === '28000';
  throw new ErrorApi(datos?.message ?? 'No se ha podido comprobar tu permiso', sinPermiso ? 403 : 400, datos?.code ?? null);
}

// Ancho y alto de un WebP (con pérdida, sin ella o extendido); null si no lo es
export function medidasWebp(b: Uint8Array): [number, number] | null {
  const texto = (i: number) => String.fromCharCode(...b.subarray(i, i + 4));
  if (b.length < 30 || texto(0) !== 'RIFF' || texto(8) !== 'WEBP') return null;
  const tipo = texto(12);
  if (tipo === 'VP8X') return [1 + (b[24] | b[25] << 8 | b[26] << 16), 1 + (b[27] | b[28] << 8 | b[29] << 16)];
  if (tipo === 'VP8 ') return [(b[26] | b[27] << 8) & 0x3fff, (b[28] | b[29] << 8) & 0x3fff];
  if (tipo === 'VP8L') return [1 + ((b[21] | b[22] << 8) & 0x3fff), 1 + ((b[22] >> 6 | b[23] << 2 | b[24] << 10) & 0x3fff)];
  return null;
}

function leerImagen(dato: unknown, que: string, vale: (w: number, h: number) => boolean) {
  const m = typeof dato === 'string' ? /^data:image\/webp;base64,([A-Za-z0-9+/]+=*)$/.exec(dato) : null;
  if (!m) throw new ErrorApi(`${que} no es una imagen WebP`);
  if (m[1].length > MAX_BYTES * 4 / 3 + 4) throw new ErrorApi(`${que} pesa demasiado`);
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)); } catch { throw new ErrorApi(`${que} no es una imagen WebP`); }
  const medidas = medidasWebp(bytes);
  if (!medidas) throw new ErrorApi(`${que} no es una imagen WebP`);
  if (!vale(...medidas)) throw new ErrorApi(`${que} no tiene el tamaño que toca`);
  return bytes;
}

async function guardar(ruta: string, bytes: Uint8Array, que: string) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${ALMACEN}/${ruta}`, {
    method: 'POST', headers: cabeceras({ 'Content-Type': 'image/webp', 'cache-control': '31536000' }), body: bytes,
  });
  if (!r.ok) throw new ErrorApi(`No se ha podido guardar ${que} (${r.status})`, 502);
  return `${SUPABASE_URL}/storage/v1/object/public/${ALMACEN}/${ruta}`;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);
  try {
    const { token, tema, id, carta, foto } = (await req.json().catch(() => null)) ?? {};
    if (typeof token !== 'string' || typeof tema !== 'string' || typeof id !== 'string') throw new ErrorApi('Faltan datos');
    if (!/^[a-z0-9-]{1,30}$/.test(tema) || !/^[a-z0-9-]{1,40}$/.test(id)) throw new ErrorApi('Datos no válidos');
    const bytesCarta = leerImagen(carta, 'La carta', (w, h) => w === 720 && h === 823);
    const bytesFoto = foto ? leerImagen(foto, 'La foto', (w, h) => w > 0 && h > 0 && Math.max(w, h) <= 1200) : null;
    await exigirPermiso(token);
    const marca = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const urlFoto = bytesFoto ? await guardar(`${tema}/${id}-foto-${marca}.webp`, bytesFoto, 'la foto') : null;
    return responder({ carta: await guardar(`${tema}/${id}-${marca}.webp`, bytesCarta, 'la carta'), foto: urlFoto });
  } catch (e) {
    const status = e instanceof ErrorApi ? e.status : 500;
    return responder({ error: e instanceof ErrorApi ? e.message : 'Error al guardar la carta', code: e instanceof ErrorApi ? e.code : null }, status);
  }
});
