// Prueba en el navegador de la sección «Partidos» del portal de admin.
//   node tests/slr/banco/partidos.mjs   (servidor en http://localhost:3000)
// El Apps Script es el de verdad (apps-script/votos.gs) sobre la hoja de mentira de gas-falso.mjs;
// Supabase y Cloudinary, de mentira. Nada toca la hoja, Cloudinary ni Supabase de verdad.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { crearGas, fila, dia, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from '../gas-falso.mjs';

let ok = 0, mal = 0;
const check = (c, que, det = '') => { c ? ok++ : mal++; console.log(`${c ? '  ✔' : '  ✖'} ${que}${!c && det ? ` → ${det}` : ''}`); };
const sha = t => createHash('sha256').update(t).digest('hex');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (cuerpo, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) });
const URL_PORTAL = 'http://localhost:3000/admin.html#partidos';
const CAPTURAS = process.env.CAPTURAS || null;

const J16 = { numero: '16', fecha: '2026-07-24', local: 'Javi', goles_local: '2', visitante: 'Marcos', goles_visitante: '4',
  jugadores_local: 'Javi,Mateo,Nico', capitan_local: 'Javi', jugadores_visitante: 'Marcos,Jorge, Carlos ', capitan_visitante: 'Marcos',
  goleadores: 'Marcos:2,Carlos:1,Mateo:1,Nico:1,Jorge:1', asistentes: 'Marcos:1,Nico:1', mensaje: 'Se acabó', video_url: '', amistoso: 'FALSE', imagen_url: '', mvp: 'Marcos' };
const gas = crearGas({
  Jugadores: [CAB_JUGADORES, fila(CAB_JUGADORES, { nombre: 'Markis', alias: 'Marcos' }), fila(CAB_JUGADORES, { nombre: 'Nico', alias: 'Nicolás' })],
  Jornadas: [CAB_JORNADAS, fila(CAB_JORNADAS, { numero: '', fecha: '2024-07-02', local: 'Chads', goles_local: '10', visitante: 'Choppeds', goles_visitante: '9', amistoso: 'TRUE', jugadores_local: 'Nico', jugadores_visitante: 'Marcos' }),
    fila(CAB_JORNADAS, J16)],
  Votaciones: [CAB_VOTACIONES, fila(CAB_VOTACIONES, { id: '1', fecha: dia(20), hora: '18:00', lugar: 'Codema', jugadores_si: 'Nico, Marcos', jugadores_no: 'Hugo' })],
  MVPs: [CAB_MVPS],
}, { enCurso: '24-26' });
// Marcos, con el permiso de Partidos (y nada más: no hace falta otro); el resto, sin permisos
const CUENTAS = ['Marcos', 'Hugo', 'Nicolás', 'Enzo', 'Mateo', 'Jorge'].map(nombre => ({ nombre, huella: sha(`codigo-${nombre.toLowerCase()}`), foto: '',
  permisos: nombre === 'Marcos' ? ['partidos'] : [] }));
gas.fijarCuentas(CUENTAS);
const subidas = [];

async function abrir(navegador, { jugador = 'Marcos', ancho = 1280 } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(j => {
    if (window !== window.top || sessionStorage.getItem('__listo')) return;
    sessionStorage.setItem('__listo', '1');
    localStorage.setItem('SESSION_PLAYER', j);
    localStorage.setItem('SESSION_CODE', `codigo-${j.toLowerCase()}`);
  }, jugador);
  await ctx.route('**/sheets.googleapis.com/**', r => r.fulfill({ status: 400, contentType: 'application/json', headers: CORS, body: '{}' }));
  for (const sitio of ['**/www.googleapis.com/**', '**/res.cloudinary.com/**', '**/onesignal.com/**', '**/*youtube*.com/**']) await ctx.route(sitio, r => r.abort());
  await ctx.route('**/api.cloudinary.com/**', r => {
    subidas.push({ url: r.request().url(), cuerpo: r.request().postData() || '' });
    if (subidas.length === 1) return r.fulfill(json({ error: { message: 'Upload preset not found' } }, 400));
    return r.fulfill(json({ secure_url: 'https://res.cloudinary.com/dnd3g3zgm/image/upload/v1/partido.jpg' }));
  });
  await ctx.route('**/*.supabase.co/**', r => {
    const req = r.request(), url = req.url();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (url.includes('rpc/sl_cuentas')) return r.fulfill(json(CUENTAS));
    if (url.includes('clave=eq.temporada_en_curso')) return r.fulfill(json([{ valor: '24-26' }]));
    if (url.includes('clave=eq.agujero')) return r.fulfill(json([]));
    return r.abort();
  });
  await ctx.route('**/script.google.com/**', r => r.fulfill(json(gas.post(r.request().postData()))));
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(URL_PORTAL, { waitUntil: 'load' });
  return { ctx, page, errores };
}
const texto = (page, sel) => page.$eval(sel, e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);
const esperar = (page, sel, valor, ms = 10000) => page.waitForFunction(([s, v]) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim().includes(v), [sel, valor], { timeout: ms }).then(() => true, () => false);
const filaHoja = (n) => Object.fromEntries(CAB_JORNADAS.map((c, i) => [c, gas.hojas.Jornadas[n - 1]?.[i] ?? '']));

const navegador = await chromium.launch();
let A;
try {
  A = await abrir(navegador);
  const { page } = A;

  console.log('\n== La sección');
  await page.waitForSelector('[data-pa-ir]');
  const menu = await page.$$eval('[data-pa-ir]', b => b.map(x => x.textContent));
  check(menu.join() === 'Partidos,Estado del sistema', 'con solo el permiso de Partidos, solo Partidos (y el estado)', menu.join());
  check(await esperar(page, '[data-pp-fechas]', 'Codema'), 'fechas propuestas con su recuento');
  const recuento = await texto(page, '[data-pp-fechas] tbody tr');
  check(recuento.includes('2 Nicolás, Marcos') && recuento.includes('1 Hugo') && recuento.includes('Enzo'), 'puede / no puede / falta, con nombres', recuento);
  check(await esperar(page, '[data-pp-lista]', 'Jornada 16'), 'la lista de partidos');
  check(await page.$eval('[data-pp-campo="numero"]', i => i.value) === '17', 'la jornada que toca: la 17');

  console.log('\n== Proponer y quitar una fecha');
  await page.fill('[data-pp-proponer] [name="fecha"]', dia(9));
  await page.fill('[data-pp-proponer] [name="lugar"]', 'Codema');
  await page.click('[data-pp-proponer] [type="submit"]');
  check(await esperar(page, '[data-pa-salida="fechas"]', 'Fecha propuesta'), 'propuesta', await texto(page, '[data-pa-salida="fechas"]'));
  check(gas.hojas.Votaciones.length === 3 && gas.hojas.Votaciones[2][1] === dia(9) && gas.hojas.Votaciones[2][2] === '18:00', 'en la hoja: id 2, fecha y hora', JSON.stringify(gas.hojas.Votaciones[2]));
  await page.waitForFunction(() => document.querySelectorAll('[data-pp-fechas] tbody tr').length === 2);
  await page.click('[data-pp-quitar-fecha="1"]');
  check((await texto(page, '[data-pa-salida="fechas"]')).includes('Ya tiene 3 votos: se pierden'), 'quitar una con votos avisa de que se pierden');
  await page.click('[data-pa-cancelar="fechas"]');
  check(gas.hojas.Votaciones.length === 3, 'cancelar no quita nada');
  await page.click('[data-pp-quitar-fecha="2"]');
  check((await texto(page, '[data-pa-salida="fechas"]')).includes('Aún no la ha votado nadie'), 'sin votos, lo dice');
  await page.click('[data-pp-quitar-si="2"]');
  check(await esperar(page, '[data-pa-salida="fechas"]', 'Fecha quitada'), 'quitada');
  check(gas.hojas.Votaciones.length === 2, 'y fuera de la hoja');

  console.log('\n== Registrar un partido');
  await page.fill('[data-pp-campo="fecha"]', '2026-12-20');
  await page.click('[data-pp-chip="Marcos"]');
  await page.click('[data-pp-chip="Nicolás"]');
  await page.click('[data-pp-activar="visitante"]');
  await page.click('[data-pp-chip="Hugo"]');
  // Arrastrar: Enzo, del banquillo a los Negros
  await page.dragAndDrop('[data-pp-chip="Enzo"]', '.pp-equipo--visitante');
  check(await page.$('.pp-equipo--visitante [data-pp-arrastrar="Enzo"]') !== null, 'arrastrar una foto la mete en el equipo');
  await page.fill('[data-pp-invitado]', 'Borja');
  await page.press('[data-pp-invitado]', 'Enter');
  check(await page.$('.pp-equipo--visitante [data-pp-arrastrar="Borja"]') !== null, 'un invitado, al equipo marcado');
  await page.click('[data-pp-mas="goles"][data-pp-de="Marcos"]');
  await page.click('[data-pp-mas="goles"][data-pp-de="Marcos"]');
  await page.click('[data-pp-mas="goles"][data-pp-de="Nicolás"]');
  await page.click('[data-pp-mas="asistencias"][data-pp-de="Nicolás"]');
  await page.click('[data-pp-mas="goles"][data-pp-de="Borja"]');
  await page.click('[data-pp-capitan="Marcos"]');
  await page.click('[data-pp-capitan="Hugo"]');
  check(await texto(page, '.pp-equipo--local .pp-equipo__goles') === '3' && await texto(page, '.pp-equipo--visitante .pp-equipo__goles') === '1', 'el resultado sale de los goles: 3–1');
  await page.click('[data-pp-cambiar="Enzo"]');
  check(await page.$('.pp-equipo--local [data-pp-arrastrar="Enzo"]') !== null, '⇄ lo pasa al otro equipo');
  await page.click('[data-pp-sacar="Enzo"]');
  check(await page.$('.pp-banquillo [data-pp-chip="Enzo"]') !== null, '× lo devuelve al banquillo');
  // Corregir a mano: un gol en propia
  await page.check('[data-pp-manual]');
  await page.fill('[data-pp-campo="goles_visitante"]', '2');
  // La imagen: el primer intento, sin preset en Cloudinary
  const archivo = { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) };
  await page.setInputFiles('[data-pp-subir="partido"]', archivo);
  check(await esperar(page, '[data-pa-salida="partido"]', 'tiene que existir y ser Unsigned'), 'sin preset: lo explica', await texto(page, '[data-pa-salida="partido"]'));
  await page.setInputFiles('[data-pp-subir="partido"]', archivo);
  check(await esperar(page, '[data-pa-salida="partido"]', 'Imagen subida'), 'con preset: subida');
  check(subidas[1].url.includes('/v1_1/dnd3g3zgm/image/upload') && subidas[1].cuerpo.includes('shits-league-portal'), 'a la nube y con el preset de ajustes.js');
  check(await page.$eval('[data-pp-imagen="partido"]', i => i.value) === 'https://res.cloudinary.com/dnd3g3zgm/image/upload/v1/partido.jpg', 'y el enlace, en el campo');

  // Recargar: el borrador sigue ahí
  await page.reload();
  await page.waitForSelector('.pp-equipo--visitante [data-pp-arrastrar="Borja"]');
  check(await page.$eval('[data-pp-campo="goles_visitante"]', i => i.value) === '2', 'al recargar, el borrador sigue (también el resultado a mano)');

  await page.click('[data-pp-revisar]');
  check(await esperar(page, '[data-pa-salida="partido"]', 'Así quedará la fila nueva'), 'revisar: la vista previa');
  const previa = await page.$$eval('.pp-fila-hoja tbody td', t => t.map(x => x.textContent));
  const o = Object.fromEntries(CAB_JORNADAS.map((c, i) => [c, previa[i]]));
  check(o.numero === '17' && o.fecha === '2026-12-20' && o.local === 'Marcos' && o.visitante === 'Hugo' && o.goles_local === '3' && o.goles_visitante === '2',
    'la fila: jornada 17, fecha, equipos con el nombre del capitán, 3–2', JSON.stringify(o));
  check(o.jugadores_local === 'Marcos,Nicolás' && o.jugadores_visitante === 'Hugo,Borja' && o.goleadores === 'Marcos:2,Nicolás:1,Borja:1' && o.asistentes === 'Nicolás:1' && o.amistoso === 'FALSE',
    'nombres y goles como los lee la app', JSON.stringify(o));
  check((await texto(page, '.pp-avisos')).includes('suman 1 y su resultado es 2'), 'avisa del gol que no está apuntado');
  check((await texto(page, '.pp-avisos')).includes('votación del MVP'), 'y de las notificaciones que saldrán');
  check(gas.hojas.Jornadas.length === 3, 'revisar no escribe');
  // Cambiar algo después de revisar quita la vista previa
  await page.fill('[data-pp-campo="mensaje"]', 'Partidazo');
  check(await page.$('[data-pp-guardar]') === null, 'cambiar algo obliga a revisar otra vez');
  await page.click('[data-pp-revisar]');
  await page.waitForSelector('[data-pp-guardar]');
  if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/partidos-previa.png`, fullPage: true });
  await page.click('[data-pp-guardar]');
  check(await esperar(page, '[data-pa-salida="partido"]', 'Partido apuntado en la hoja'), 'guardado');
  const nueva = filaHoja(4);
  check(nueva.fecha === '2026-12-20' && nueva.mensaje === 'Partidazo' && nueva.imagen_url.endsWith('partido.jpg'), 'en la hoja, la fila nueva', JSON.stringify(nueva));
  check(gas.formatos[`Jornadas!4,${CAB_JORNADAS.indexOf('fecha') + 1}`] === '@', 'la fecha, como texto');
  check(await esperar(page, '[data-pp-lista]', 'Jornada 17'), 'sale en la lista');
  check(await page.$$eval('.pp-equipo .pp-jugador', l => l.length) === 0 && await page.$eval('[data-pp-campo="numero"]', i => i.value) === '18', 'el formulario, vacío y con la 18');

  console.log('\n== Editar y borrar');
  await page.click('[data-pp-editar="3"]');
  check((await texto(page, '[data-pp-titulo]')).includes('Editar partido (Jornada 16'), 'editar carga el partido', await texto(page, '[data-pp-titulo]'));
  check(await page.$('.pp-equipo--visitante [data-pp-arrastrar="Carlos"]') !== null, 'con sus jugadores (también los que no tienen cuenta)');
  check(await texto(page, '.pp-equipo--local .pp-equipo__goles') === '2', 'y su resultado');
  await page.click('[data-pp-mas="goles"][data-pp-de="Javi"]');
  await page.click('[data-pp-revisar]');
  await page.waitForSelector('[data-pp-guardar]');
  const previa2 = await page.$$eval('.pp-fila-hoja tbody td', t => t.map(x => x.textContent));
  check(previa2[CAB_JORNADAS.indexOf('mvp')] === 'Marcos' && previa2[CAB_JORNADAS.indexOf('local')] === 'Javi', 'el mvp y el nombre del equipo se quedan', previa2.join('|'));
  await page.click('[data-pp-guardar]');
  check(await esperar(page, '[data-pa-salida="partido"]', 'Partido cambiado'), 'cambiado');
  check(filaHoja(3).goles_local === '3' && filaHoja(3).goleadores.startsWith('Javi:1') && gas.hojas.Jornadas.length === 4, 'en su misma fila', JSON.stringify(filaHoja(3)));
  await page.waitForSelector('[data-pp-borrar="2"]');
  await page.click('[data-pp-borrar="2"]');
  check((await texto(page, '[data-pa-salida="lista"]')).includes('¿Borrar el amistoso'), 'borrar pide confirmación');
  await page.click('[data-pp-borrar-si="2"]');
  check(await esperar(page, '[data-pa-salida="lista"]', 'Partido borrado'), 'borrado');
  check(gas.hojas.Jornadas.length === 3 && !gas.hojas.Jornadas.some(f => f[1] === '2024-07-02'), 'y fuera de la hoja');

  console.log('\n== Permisos');
  const H = await abrir(navegador, { jugador: 'Hugo' });
  check(await esperar(H.page, '.pa-bloqueo', 'No tienes ningún permiso'), 'un jugador sin permisos no ve el portal');
  const r = await H.page.evaluate(() => postScript({ action: 'guardarPartido', codigo: getSessionCode(), guardar: true, partido: {} }).then(() => 'guardado', e => e.message));
  check(r === 'No tienes permiso para esto', 'y el Apps Script no le deja escribir', r);
  await H.ctx.close();

  console.log('\n== En el móvil');
  const M = await abrir(navegador, { ancho: 390 });
  await M.page.waitForSelector('.pp-equipo');
  await M.page.click('[data-pp-chip="Marcos"]');
  const ancho = await M.page.evaluate(() => document.documentElement.scrollWidth);
  const anchos = await M.page.evaluate(() => [...document.querySelectorAll('[data-pa-main] *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map(e => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)}`).join(' · '));
  check(ancho <= 390, 'sin scroll de lado', `${ancho}: ${anchos}`);
  if (CAPTURAS) await M.page.screenshot({ path: `${CAPTURAS}/partidos-movil.png`, fullPage: true });
  await M.ctx.close();

  check(A.errores.length === 0, 'sin errores en la página', A.errores.join(' | '));
  if (CAPTURAS) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `${CAPTURAS}/partidos.png`, fullPage: true }); }
} catch (e) {
  mal++;
  console.log('  ✖ el banco se ha parado:', e.message);
  if (A) console.log('    errores de la página:', A.errores.join(' | '));
} finally {
  await navegador.close();
}
console.log(`\n${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
