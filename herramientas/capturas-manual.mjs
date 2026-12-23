// Capturas para el manual de usuario, en docs/manual/capturas/.
//   node herramientas/capturas-manual.mjs   (con el servidor local en http://localhost:3000)
// Usa el Playwright de tests/slr/banco (npm install allí la primera vez).
// Todo es de mentira: las hojas, Supabase y el Apps Script (el de verdad, apps-script/votos.gs, corriendo
// en tests/slr/gas-falso.mjs). No se lee ni se escribe nada real y no sale ninguna notificación.
// SOLO=portal, SOLO=cartas o SOLO=app para hacer solo una parte. La de Cartas, en Windows (usa su letra).
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crearGas, fila, dia, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from '../tests/slr/gas-falso.mjs';

const require = createRequire(new URL('../tests/slr/banco/package.json', import.meta.url));
const { chromium } = require('playwright');

const RAIZ = 'http://localhost:3000/';
const SALIDA = new URL('../docs/manual/capturas/', import.meta.url);
mkdirSync(SALIDA, { recursive: true });
const ruta = n => fileURLToPath(new URL(`${n}.png`, SALIDA));
const dormir = ms => new Promise(r => setTimeout(r, ms));
const sha = t => createHash('sha256').update(t).digest('hex');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (cuerpo, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) });
const FOTO = readFileSync(new URL('../assets/logo-s-green.png', import.meta.url));
const H2426 = '1EHGrFt2Y3QDCOdSV3fVgWvspzXYcir4SmDxOezdSLRY';
const CARTAS = JSON.parse(readFileSync(new URL('../assets/jugadores/llamas/capas/cartas.json', import.meta.url), 'utf8'));
const hechas = [];

// ── Los datos de ejemplo ────────────────────────────────────────────────────
const NOMBRES = ['Marcos', 'Nicolás', 'Enzo', 'Pablo', 'Mateo', 'Hugo', 'Jorge', 'Carlos'];
const VERDES = 'Marcos, Nicolás, Enzo, Jorge', NEGROS = 'Pablo, Mateo, Hugo, Carlos';
const J = (numero, desfase, gl, gv, extra = {}) => fila(CAB_JORNADAS, { numero, fecha: dia(desfase), local: 'Marcos', visitante: 'Pablo',
  goles_local: gl, goles_visitante: gv, jugadores_local: VERDES, capitan_local: 'Marcos', jugadores_visitante: NEGROS, capitan_visitante: 'Pablo',
  amistoso: 'FALSE', ...extra });
const voto = (fecha, votante, ...p) => fila(CAB_MVPS, Object.assign({ fecha_partido: fecha, jornada: 0, votante, fecha_voto: `${dia(-30)} 12:00:00` },
  ...p.map(([nombre, puntos], i) => ({ [`voto_${i + 1}`]: nombre, [`puntos_${i + 1}`]: puntos }))));
const ULTIMO = dia(-2);   // el último partido: su votación del MVP, abierta
const hojas = () => ({
  Jugadores: [CAB_JUGADORES, ...NOMBRES.map((nombre, i) => fila(CAB_JUGADORES, { nombre, rating: 78 + (i * 3) % 12, pos: ['DEL', 'MC', 'DEF', 'POR'][i % 4],
    bandera: '🇪🇸', carta_url: `https://res.cloudinary.com/x/image/upload/v1/carta${i}.png` }))],
  Jornadas: [CAB_JORNADAS,
    J(1, -70, 3, 1, { goleadores: 'Marcos:2,Nicolás:1,Pablo:1', asistentes: 'Enzo:2', mvp: 'Marcos', mensaje: 'Empezamos fuerte' }),
    J(2, -56, 2, 2, { goleadores: 'Nicolás:1,Enzo:1,Pablo:1,Mateo:1', asistentes: 'Marcos:1,Hugo:1', mvp: 'Pablo' }),
    J(3, -42, 4, 5, { goleadores: 'Marcos:2,Jorge:2,Hugo:3,Carlos:2', asistentes: 'Nicolás:2,Mateo:2', mvp: 'Hugo' }),
    J(4, -28, 1, 0, { goleadores: 'Enzo:1', asistentes: 'Marcos:1', mvp: 'Enzo' }),
    J(5, -14, 3, 3, { goleadores: 'Marcos:1,Nicolás:2,Pablo:2,Carlos:1', asistentes: 'Jorge:1,Mateo:1', mvp: 'Nicolás' }),
    J(6, -2, 5, 2, { goleadores: 'Marcos:3,Jorge:1,Enzo:1,Mateo:2', asistentes: 'Nicolás:3,Hugo:1', mensaje: 'Hat-trick' }),
  ],
  Votaciones: [CAB_VOTACIONES,
    fila(CAB_VOTACIONES, { id: '1', fecha: dia(5), hora: '21:00', lugar: 'Codema', jugadores_si: 'Nicolás, Enzo, Pablo, Hugo', jugadores_no: 'Carlos' }),
    fila(CAB_VOTACIONES, { id: '2', fecha: dia(12), hora: '20:30', lugar: 'Polideportivo', jugadores_si: 'Mateo', jugadores_no: '' }),
  ],
  MVPs: [CAB_MVPS, voto(ULTIMO, 'Nicolás', ['Marcos', 3], ['Mateo', 2], ['Jorge', 1]), voto(ULTIMO, 'Hugo', ['Mateo', 3], ['Marcos', 2], ['Enzo', 1])],
  Dispositivos: [['usuario', 'dispositivo', 'plataforma', 'instalada', 'permiso', 'suscrito', 'fecha'],
    ...NOMBRES.slice(0, 6).map((n, i) => [n, `d${i}`, i % 2 ? 'iphone' : 'android', i < 5 ? 'si' : 'no', i < 4 ? 'granted' : 'default', i < 4 ? 'si' : 'no', `${dia(-1)} 10:00:00`])],
});

const gas = crearGas(hojas(), { enCurso: '24-26' });
gas.fijarAgujero({ fase: 'agujero', pregunta: '¿Temporada 2?' });
const CUENTAS = NOMBRES.map(nombre => ({ nombre, huella: sha(`codigo-${nombre.toLowerCase()}`), foto: '',
  permisos: { Marcos: ['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush'], Nicolás: ['partidos'], Enzo: ['notificaciones'] }[nombre] ?? [] }));
gas.fijarCuentas(CUENTAS);
gas.avisos(Date.now() - 4 * 60000);   // una pasada de avisos hace unos minutos (para «Estado del sistema»)

// ── Lo que responde «internet» ──────────────────────────────────────────────
async function rutas(ctx, { rush = false } = {}) {
  await ctx.route(`${RAIZ}ajustes.js*`, async r => {
    const res = await r.fetch();
    let texto = (await res.text()).replace(/videoDestacado:\s*true/, 'videoDestacado: false');
    // Para la captura de Rush: la temporada de ejemplo, con Rush
    if (rush) texto = texto.replace("{ id: '24-26',", "{ id: '24-26', rush: true,");
    r.fulfill({ response: res, body: texto });
  });
  await ctx.route('**/sheets.googleapis.com/**', r => {
    const [, id, h] = decodeURIComponent(new URL(r.request().url()).pathname).match(/spreadsheets\/([^/]+)\/values\/(.+)$/);
    const libro = id === H2426 ? gas.hojas : { Jugadores: [CAB_JUGADORES], Jornadas: [CAB_JORNADAS], Votaciones: [CAB_VOTACIONES], MVPs: [CAB_MVPS] };
    if (!libro[h]) return r.fulfill(json({ error: { code: 400 } }, 400));
    r.fulfill(json({ values: libro[h] }));
  });
  await ctx.route('**/www.googleapis.com/calendar/**', r => r.fulfill(json({ items: [] })));
  await ctx.route('**/res.cloudinary.com/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: FOTO }));
  for (const sitio of ['**/onesignal.com/**', '**/*youtube*.com/**', '**/i.ytimg.com/**', '**/open.spotify.com/**']) await ctx.route(sitio, r => r.abort());
  await ctx.route('**/*.supabase.co/**', r => {
    const req = r.request(), url = req.url();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const cuerpo = req.postData() ? JSON.parse(req.postData()) : null;
    if (url.includes('rpc/sl_cuentas')) return r.fulfill(json(CUENTAS));
    if (url.includes('rpc/slr_login')) {
      const quien = CUENTAS.find(c => c.huella === sha(String(cuerpo.codigo).trim().toLowerCase()));
      return quien ? r.fulfill(json({ tiene_acceso: true, token: `tok-${quien.nombre}`, usuario: { nombre: quien.nombre } })) : r.fulfill(json({ message: 'Código incorrecto' }, 403));
    }
    if (url.includes('rpc/slr_yo')) return r.fulfill(json({ liga_principal: null, ligas: [] }));
    if (url.includes('clave=eq.agujero')) return r.fulfill(json([{ valor: gas.estado.agujero }]));
    if (url.includes('clave=eq.temporada_en_curso')) return r.fulfill(json([{ valor: '24-26' }]));
    if (url.includes('/rest/v1/')) return r.fulfill(json([]));
    // Nada se escribe: cualquier otra cosa, rechazada
    return r.fulfill(json({ message: 'Captura: no disponible' }, 400));
  });
  await ctx.route('**/script.google.com/**', r => {
    const pedido = JSON.parse(r.request().postData() || '{}');
    // Las cartas de En llamas: las del repo
    if (pedido.action === 'cartasAdmin') return r.fulfill(json({ ok: true, jugadores: CARTAS.map(o => ({ nombre: o.nombre[0] + o.nombre.slice(1).toLowerCase(), rating: '0', pos: o.pos, carta_url: `assets/jugadores/llamas/${o.id}.webp`, carta_datos: '' })) }));
    // Por si acaso: ni notificaciones ni escrituras desde las capturas
    // (guardarPartido sin «guardar» solo revisa: es la vista previa)
    if (/^(enviarNotificacionAdmin|notificacionPrueba|borrarPartido|proponerFecha|quitarFecha|crearHojaTemporada|guardarCarta|votar\w*)$/.test(pedido.action)
      || (pedido.action === 'guardarPartido' && pedido.guardar)) {
      return r.fulfill(json({ error: 'Captura: no se envía nada' }));
    }
    r.fulfill(json(gas.post(r.request().postData())));
  });
}

async function contexto(navegador, { movil, sesion = 'Marcos', previo = {}, rush = false }) {
  const ctx = await navegador.newContext(movil
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block', locale: 'es-ES' }
    : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block', locale: 'es-ES' });
  await ctx.addInitScript(([s, p]) => {
    if (window !== window.top || sessionStorage.getItem('__listo')) return;
    sessionStorage.setItem('__listo', '1');
    if (s) { localStorage.setItem('SESSION_PLAYER', s); localStorage.setItem('SESSION_CODE', `codigo-${s.toLowerCase()}`); }
    for (const [k, v] of Object.entries(p)) localStorage.setItem(k, v);
  }, [sesion, previo]);
  await rutas(ctx, { rush });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log(`  (error en la página: ${e.message})`));
  return { ctx, page };
}

async function foto(page, nombre, opciones = {}) {
  await dormir(opciones.espera ?? 700);
  await page.screenshot({ path: ruta(nombre), fullPage: !!opciones.entera });
  hechas.push(`${nombre}.png`);
  console.log(`  ✔ ${nombre}.png`);
}

// ── La app, en el móvil ─────────────────────────────────────────────────────
async function app(navegador) {
  console.log('\n== App (390×844, escala 2)');
  const cargada = page => page.waitForFunction(() => STATE.ultimaCarga > 0 && !mvpLeyendo && !recargaEnCurso, null, { timeout: 30000 });
  const irTab = async (page, tab) => { await page.$eval(`.tab[data-tab="${tab}"]`, t => t.click()); await cargada(page); };

  let { ctx, page } = await contexto(navegador, { movil: true });
  await page.goto(RAIZ, { waitUntil: 'load' });
  await cargada(page);
  await foto(page, 'inicio', { espera: 1500 });
  await irTab(page, 'clasificacion');
  await foto(page, 'clasificacion');
  await irTab(page, 'votacion');
  await foto(page, 'partidos-cartas');
  await page.evaluate(f => abrirMVP(f), ULTIMO);
  await page.waitForSelector('.mvp-vista');
  await page.waitForFunction(() => !document.body.classList.contains('asentando'));
  await dormir(1200);
  await page.evaluate(() => scrollTo(0, 0));
  for (const n of ['Mateo', 'Jorge', 'Enzo']) await page.click(`.mvp-carta[data-nombre="${n}"]`).catch(() => {});
  await foto(page, 'votar-mvp');
  await page.evaluate(() => { history.replaceState(null, '', location.pathname); openSessionModal(); });
  await page.waitForSelector('#sessionModal.open');
  await foto(page, 'perfil');
  await ctx.close();

  ({ ctx, page } = await contexto(navegador, { movil: true, sesion: null }));
  await page.goto(RAIZ, { waitUntil: 'load' });
  await cargada(page);
  await page.evaluate(() => openSessionModal());
  await page.waitForSelector('#sessionModal.open');
  await foto(page, 'iniciar-sesion');
  await ctx.close();

  ({ ctx, page } = await contexto(navegador, { movil: true, rush: true, previo: { RUSH_ACCESO: JSON.stringify({ jugador: 'Marcos', acceso: true }) } }));
  await page.goto(RAIZ, { waitUntil: 'load' });
  await cargada(page);
  await page.waitForSelector('.tab[data-tab="rush"]:not([hidden])', { timeout: 10000 });
  await irTab(page, 'rush');
  await foto(page, 'rush', { espera: 1500 });
  await ctx.close();

  ({ ctx, page } = await contexto(navegador, { movil: true }));
  await page.goto(`${RAIZ}#agujero`, { waitUntil: 'load' });
  await page.waitForSelector('.agujero-capa', { timeout: 15000 });
  await foto(page, 'agujero', { espera: 2500 });
  await ctx.close();
}

// ── El portal, en el ordenador ──────────────────────────────────────────────
async function portal(navegador, tema) {
  console.log(`\n== Portal (1440×900, ${tema})`);
  const { ctx, page } = await contexto(navegador, { movil: false, previo: { SL_PORTAL_TEMA: tema } });
  page.on('dialog', d => d.dismiss());
  const sufijo = tema === 'oscuro' ? '-oscuro' : '';
  await page.goto(`${RAIZ}admin.html`, { waitUntil: 'load' });
  await page.waitForSelector('[data-pa-ir]');
  const ir = async id => {
    await page.click(`[data-pa-ir="${id}"]`);
    await page.waitForFunction(() => ![...document.querySelectorAll('[data-pa-main] *')].some(e => e.children.length === 0 && /^(Mirando|Comprobando)…$/.test(e.textContent.trim())), null, { timeout: 15000 }).catch(() => {});
  };

  await ir('temporada');
  await foto(page, `portal-temporada${sufijo}`, { entera: true });

  await ir('partidos');
  await page.waitForSelector('[data-pp-chip="Marcos"]');
  await foto(page, `portal-partidos${sufijo}`, { entera: true });
  // El formulario de registrar partido, relleno (sin guardar)
  await page.fill('[data-pp-campo="fecha"]', dia(5));
  for (const n of ['Marcos', 'Nicolás', 'Enzo', 'Jorge']) await page.click(`[data-pp-chip="${n}"]`);
  await page.click('[data-pp-activar="visitante"]');
  for (const n of ['Pablo', 'Mateo', 'Hugo', 'Carlos']) await page.click(`[data-pp-chip="${n}"]`);
  for (const [n, que, veces] of [['Marcos', 'goles', 2], ['Nicolás', 'goles', 1], ['Nicolás', 'asistencias', 2], ['Hugo', 'goles', 1], ['Enzo', 'asistencias', 1]]) {
    for (let i = 0; i < veces; i++) await page.click(`[data-pp-mas="${que}"][data-pp-de="${n}"]`);
  }
  await page.click('[data-pp-capitan="Marcos"]');
  await page.click('[data-pp-capitan="Pablo"]');
  await page.fill('[data-pp-campo="mensaje"]', 'Partidazo bajo la lluvia');
  await page.$eval('[data-pp-tarjeta-form]', e => e.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await foto(page, `portal-registrar-partido${sufijo}`);
  await page.click('[data-pp-revisar]');
  await page.waitForSelector('.pp-fila-hoja');
  await page.$eval('.pp-fila-hoja', e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await foto(page, `portal-registrar-partido-revisar${sufijo}`);
  // Que el borrador no se quede para las siguientes
  await page.evaluate(() => Object.keys(localStorage).filter(k => /borrador|pp_/i.test(k)).forEach(k => localStorage.removeItem(k)));

  await ir('usuarios');
  await page.waitForSelector('[data-cuenta-permiso]');
  await foto(page, `portal-usuarios${sufijo}`, { entera: true });

  await ir('notificaciones');
  await page.fill('[data-pa-enviar] [name="titulo"]', 'Partido el viernes');
  await page.fill('[data-pa-enviar] [name="texto"]', 'A las 21:00 en Codema. Vota si vienes en la pestaña Partidos.');
  await page.check('[data-pa-enviar] [name="a"][value="todos"]');
  await page.click('[data-pa-enviar] [type="submit"]');
  await page.waitForSelector('.pa-previa');
  await foto(page, `portal-notificaciones${sufijo}`, { entera: true });
  await page.$eval('.pa-previa', e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await foto(page, `portal-enviar-notificacion${sufijo}`);

  await ir('estado');
  await page.waitForSelector('.pa-semaforo', { timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector('[data-pa-main]').textContent.includes('Comprobando'), null, { timeout: 15000 }).catch(() => {});
  await foto(page, `portal-estado${sufijo}`, { entera: true });
  await ctx.close();
}

// La sección Cartas, con una carta a medio cambiar (sin guardar)
async function cartas(navegador, tema) {
  console.log(`\n== Cartas (1440×900, ${tema})`);
  const { ctx, page } = await contexto(navegador, { movil: false, previo: { SL_PORTAL_TEMA: tema } });
  await page.goto(`${RAIZ}admin.html#cartas`, { waitUntil: 'load' });
  await page.waitForSelector('[data-pc-jugador]', { timeout: 15000 });
  await page.click('[data-pc-jugador]:has-text("Marcos")');
  await page.waitForFunction(() => cartas.sel === 'Marcos' && cartas.im.foto && cartas.letra, null, { timeout: 15000 });
  await page.fill('[name="media"]', '87');
  await foto(page, `portal-cartas${tema === 'oscuro' ? '-oscuro' : ''}`);
  await ctx.close();
}

const navegador = await chromium.launch();
try {
  const toca = parte => !process.env.SOLO || process.env.SOLO === parte;
  if (toca('app')) await app(navegador);
  for (const tema of ['claro', 'oscuro']) {
    if (toca('portal')) await portal(navegador, tema);
    if (toca('cartas')) await cartas(navegador, tema);
  }
} finally {
  await navegador.close();
}
console.log(`\n${hechas.length} capturas en docs/manual/capturas/`);
