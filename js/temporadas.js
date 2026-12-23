/* ═══════════════════════════════════════════════
   SHITS LEAGUE — temporadas.js
   Qué es cada temporada. La lista (TEMPORADAS) y los enlaces se editan en ajustes.js, en
   la raíz, y llegan por js/lector-ajustes.js.
   Qué es cada una lo dice el ajuste temporada_en_curso de Supabase («Etapa en curso», en el
   portal de admin):
     · la en curso: la de por defecto, con todas las pestañas;
     · las más nuevas: próximas, igual que una en curso pero solo para los usuarios beta;
       la «???» sale para todos en el selector, con el agujero (js/agujero-app.js);
     · las más viejas: archivo, todo su historial (también Inicio), sin nada que votar ni próximos.
   Una con «tema» (En llamas) tiene su propio estilo y, mientras es próxima, solo la ve quien
   tiene el permiso de Temporada: es la forma de mirarla antes de activarla.
═══════════════════════════════════════════════ */

// Lo mismo que js/slr/config.js (público), que es de Rush y no se carga hasta pulsar JUGAR.
// tests/slr/temporadas.test.mjs comprueba que coinciden.
const SUPABASE_PUBLICO = { url: 'https://vtqhefwspnqsjskqkxqg.supabase.co', key: 'sb_publishable_VOrswpNPw1A9U4QoKEWdGQ_Rwr0DR4H' };
const TEMPORADA_EN_CURSO_INICIAL = '24-26';
const TEMPORADA_EN_CURSO_KEY = 'SL_TEMPORADA_EN_CURSO';

const temporadaPorId = id => TEMPORADAS.find(t => t.id === id);
// La puntuación de la temporada que se está viendo; null si no tiene
const puntuacionVista = () => temporadaPorId(STATE.season)?.puntuacion ?? null;

function leerEnCursoGuardada() {
  try {
    const id = localStorage.getItem(TEMPORADA_EN_CURSO_KEY);
    return temporadaPorId(id) ? id : null;
  } catch { return null; }
}
// Si la inicial ya no está en ajustes.js, la más nueva con datos
const enCursoInicial = () => (temporadaPorId(TEMPORADA_EN_CURSO_INICIAL) ? TEMPORADA_EN_CURSO_INICIAL : (TEMPORADAS.find(t => !t.imagenes) ?? TEMPORADAS[0]).id);
let temporadaEnCursoId = leerEnCursoGuardada() ?? enCursoInicial();

// Lo que dice el servidor (null si no se ha podido saber). Una lectura pequeña, sin nada más de Rush
async function pedirTemporadaEnCurso(ms = 4000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const { url, key } = SUPABASE_PUBLICO;
    const r = await fetch(`${url}/rest/v1/ajustes?clave=eq.temporada_en_curso&select=valor`, { headers: { apikey: key }, signal: c.signal });
    if (!r.ok) return null;
    const id = (await r.json())?.[0]?.valor;
    return temporadaPorId(id) ? id : null;
  } catch { return null; } finally { clearTimeout(t); }
}

function guardarTemporadaEnCurso(id) {
  temporadaEnCursoId = id;
  try { localStorage.setItem(TEMPORADA_EN_CURSO_KEY, id); } catch { /* la próxima vez, otra vez del servidor */ }
}

// 'imagenes' | 'proxima' | 'en_curso' | 'archivo'
function modoTemporada(t) {
  if (t.imagenes) return 'imagenes';
  const i = TEMPORADAS.indexOf(t), curso = TEMPORADAS.findIndex(x => x.id === temporadaEnCursoId);
  return i < curso ? 'proxima' : i === curso ? 'en_curso' : 'archivo';
}

// La temporada «???» mientras no haya empezado: el selector abre el agujero, sea quien sea
const TEMPORADA_AGUJERO = '26-27';
const esAgujero = t => t.id === TEMPORADA_AGUJERO && modoTemporada(t) === 'proxima';
const temporadaAgujero = () => TEMPORADAS.find(esAgujero) ?? null;

// ¿Esta sesión puede abrir la temporada? Las próximas, solo los usuarios beta (las que tienen
// tema, solo el admin de Temporada)
function puedeAbrirTemporada(t) {
  if (t.tema && !t.hoja) return false;   // aún no hay nada que ver
  if (t.tema && modoTemporada(t) === 'proxima') return tienePermiso('temporada');
  return modoTemporada(t) !== 'proxima' || (!!getSessionPlayer() && rushAccesoGuardado() === true);
}
// ¿Sale en el selector? Sin sesión aún no se sabe si es beta: sale, y al elegirla se pide el código
const temporadaEnSelector = t => esAgujero(t) || puedeAbrirTemporada(t) || (!t.tema && modoTemporada(t) === 'proxima' && !getSessionPlayer());

// La temporada con Rush que puede abrir esta sesión
const temporadaConRush = () => TEMPORADAS.find(t => t.rush && puedeAbrirTemporada(t)) ?? null;

// Los próximos partidos del calendario, solo en la etapa en curso (y en la previa del admin de una con tema)
const conCalendario = t => modoTemporada(t) === 'en_curso' || (!!t.tema && modoTemporada(t) === 'proxima');
// El tema de la temporada que se está viendo, y el de la que está en curso
const temaVisto = () => temporadaPorId(STATE.season)?.tema ?? null;
const temaEnCurso = () => temporadaPorId(temporadaEnCursoId)?.tema ?? null;
