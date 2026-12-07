// Prueba en el navegador de la votación de la Temporada 2 (el agujero de la temporada «???»), de punta a punta.
//   node tests/slr/banco/votacion-t2.mjs   (servidor en http://localhost:3000; npm install en tests/slr/banco)
// El Apps Script es el de verdad (apps-script/votos.gs) corriendo en gas-falso.mjs, y la fase del agujero la
// responde un Supabase de mentira: ni la hoja, ni las propiedades del script, ni Supabase de verdad se tocan.
// SALIDA=carpeta guarda capturas.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { crearGas, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from '../gas-falso.mjs';

const URL_APP = 'http://localhost:3000/';
const SALIDA = process.env.SALIDA;
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, mal = 0;
const check = (c, que, det = '') => { c ? ok++ : mal++; console.log(`${c ? '  ✔' : '  ✖'} ${que}${!c && det ? ` → ${det}` : ''}`); };
const sha = t => createHash('sha256').update(t).digest('hex');

const TODOS = ['Marcos', 'Alberto', 'Puebla', 'Carlos', 'David', 'Enzo', 'Fernando', 'Gonzalo', 'Hugo', 'Nacho', 'Javier', 'Jorge', 'Luis', 'Mateo', 'Nicolás', 'Pablo', 'Pelayo', 'Víctor'];
const CONDICIONES = [
  'Acepto que en la nueva temporada tendré las dos equipaciones oficiales, la verde y la negra, y que, si me falta alguna, la compraré.',
  'Acepto que pagaré mi parte de las pistas por adelantado, antes de cada mes. Ese dinero es solo para las pistas y se me devolverá si no se llega a usar, pero si no vengo por mi culpa, lo pierdo.',
  'Acepto que se jugará una jornada al mes, probablemente un viernes a las 21:00, y que si ese día tengo entrenamiento me lo saltaré: es solo una vez al mes.',
];

const gas = crearGas({ Jugadores: [CAB_JUGADORES], Jornadas: [CAB_JORNADAS], Votaciones: [CAB_VOTACIONES], MVPs: [CAB_MVPS] }, { enCurso: '24-26' });
gas.fijarAgujero({ fase: 'votacion', pregunta: '¿Temporada 2?' });
const CODIGOS = { Hugo: 'codigo-hugo', Luis: 'codigo-luis', Pelayo: 'codigo-pelayo' };
for (const [n, c] of Object.entries(CODIGOS)) gas.fijarHuellaJugador(c, n);
gas.fijarHuellaAdmin('codigo-marcos');

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = cuerpo => ({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) });

async function abrir(navegador, { jugador = null, ancho = 390, alto = 844 } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: alto }, hasTouch: true, serviceWorkers: 'block', deviceScaleFactor: 2 });
  const red = { votos: 0 };
  await ctx.addInitScript(([j, c]) => {
    if (window !== window.top) return;   // el marco de YouTube (bloqueado) no
    if (sessionStorage.getItem('__listo')) return;
    sessionStorage.setItem('__listo', '1');
    if (j) { localStorage.setItem('SESSION_PLAYER', j); localStorage.setItem('SESSION_CODE', c); }
  }, [jugador, CODIGOS[jugador] ?? '']);
  await ctx.route('**/sheets.googleapis.com/**', r => {
    const hoja = decodeURIComponent(new URL(r.request().url()).pathname.split('/values/')[1]);
    if (!gas.hojas[hoja]) return r.fulfill({ status: 400, contentType: 'application/json', headers: CORS, body: '{"error":{"code":400}}' });
    return r.fulfill(json({ values: gas.hojas[hoja] }));
  });
  await ctx.route('**/www.googleapis.com/calendar/**', r => r.fulfill(json({ items: [] })));
  for (const sitio of ['**/res.cloudinary.com/**', '**/onesignal.com/**', '**/*youtube*.com/**', '**/i.ytimg.com/**', '**/img.youtube.com/**']) await ctx.route(sitio, r => r.abort());
  // Supabase: solo los dos ajustes públicos. Lo demás (Rush) no: el código de la sesión es inventado
  await ctx.route('**/*.supabase.co/**', r => {
    const url = r.request().url();
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (url.includes('clave=eq.agujero')) return r.fulfill(json([{ valor: gas.estado.agujero }]));
    if (url.includes('clave=eq.temporada_en_curso')) return r.fulfill(json([{ valor: '24-26' }]));
    return r.abort();
  });
  await ctx.route('**/script.google.com/**', r => {
    const texto = r.request().postData();
    if (JSON.parse(texto).action === 'votarAgujero') red.votos++;
    r.fulfill(json(gas.post(texto)));
  });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await page.goto(URL_APP, { waitUntil: 'load' });
  // Con las animaciones de entrada ya acabadas
  const foto = async (n, ms = 900) => { if (!SALIDA) return; await dormir(ms); await page.screenshot({ path: `${SALIDA}/vt-${n}.png` }); };
  return { ctx, page, red, errores, foto };
}
const texto = (page, sel) => page.$eval(sel, e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);
const hayAgujero = page => page.$('.agujero-capa').then(Boolean);
const accion = page => page.waitForSelector('.agujero-capa [data-ag-accion]', { timeout: 15000 });
const sinNombres = async page => {
  const t = await page.$eval('.agujero-capa', e => e.innerText).catch(() => '');
  return TODOS.filter(n => t.includes(n));
};
// Espera a que un texto llegue a su valor (las barras y números cuentan desde cero al verse)
const esperarTexto = (page, sel, valor) => page.waitForFunction(([s, v]) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() === v, [sel, valor], { timeout: 8000 }).then(() => true, () => false);
// La sección de resultados, en pantalla dentro del scroll único
const resultadosEnPantalla = page => page.evaluate(() => {
  const c = document.querySelector('.vt-scroll'), r = document.querySelector('.vt-resultados');
  return !!c && !!r && !r.hidden && Math.abs(c.scrollTop - r.offsetTop) < 4;
});
const irA = (page, n) => page.$eval('.vt-scroll', (el, k) => el.scrollTo({ top: el.clientHeight * k, behavior: 'instant' }), n);
const votarConCondiciones = async (page, lado, { dobleToque = false } = {}) => {
  for (let k = 1; k <= 3; k++) { await irA(page, k); await dormir(450); }
  await page.waitForSelector(`[data-voto="${lado}"]:not([disabled])`, { timeout: 5000 });
  await page.click(`[data-voto="${lado}"]`);
  await page.waitForSelector('.vt-confirmar');
  if (dobleToque) await page.dblclick('[data-votar]');
  else await page.click('[data-votar]');
  await page.waitForSelector('.vt-resultados', { timeout: 15000 });
};

const navegador = await chromium.launch();
try {
  /* ── 1. Sin sesión: el agujero es lo primero, y se inicia sesión desde él ── */
  console.log('\n== Sin sesión → iniciar sesión → condiciones → votar SÍ');
  const A = await abrir(navegador);
  {
    const { page, red, foto } = A;
    await accion(page);
    check(await page.evaluate(() => location.hash) === '#agujero', 'al abrir la app sale el agujero (#agujero)');
    check(await texto(page, '[data-ag-accion]') === 'Iniciar sesión', 'sin sesión: «Iniciar sesión»', await texto(page, '[data-ag-accion]'));
    check(await texto(page, '.ag-voto .ag-nota') === 'Si no tienes el código, pídeselo al Dictador (Marcos)', 'debajo, lo del Dictador');
    check(await page.$('.agujero-cerrar') !== null, 'la X arriba a la izquierda');
    const x = await (await page.$('.agujero-cerrar')).boundingBox();
    check(x.x < 30 && x.y < 40, 'la X está arriba a la izquierda', JSON.stringify(x));
    await foto('1-agujero-sin-sesion', 3800);

    await page.click('[data-ag-accion]');
    await page.waitForSelector('#sessionModal.open');
    check(await page.evaluate(() => { const r = document.getElementById('sessionCode').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id === 'sessionCode'; }), 'el login sale encima del agujero');
    await page.evaluate(h => { JUGADORES_CODIGOS[h] = 'Hugo'; }, sha('codigo-hugo'));
    await page.fill('#sessionCode', 'codigo-hugo');
    await page.press('#sessionCode', 'Enter');
    await page.waitForSelector('#sessionModal:not(.open)');
    await page.waitForFunction(() => document.querySelector('[data-ag-accion]')?.textContent === 'Entrar', null, { timeout: 15000 });
    check(await hayAgujero(page), 'tras iniciar sesión, de vuelta en el agujero, con «Entrar»');

    const t0 = Date.now();
    await page.click('[data-ag-accion]');
    await page.waitForSelector('.vt-scroll', { timeout: 15000 });
    const dur = Date.now() - t0;
    check(dur >= 1000 && dur < 4000, 'la cámara entra en el agujero (~1,2 s) y salen las condiciones', `${dur} ms`);
    const etiquetas = await page.$$eval('.vt-condicion .vt-etq', e => e.map(x => x.textContent));
    check(JSON.stringify(etiquetas) === JSON.stringify(['Condición 1 de 3', 'Condición 2 de 3', 'Condición 3 de 3']), '«Condición 1 de 3»…', etiquetas.join(' | '));
    const textos = await page.$$eval('.vt-condicion .vt-texto', e => e.map(x => x.textContent));
    check(JSON.stringify(textos) === JSON.stringify(CONDICIONES), 'los tres textos, exactos y en orden');
    check(await texto(page, '.vt-final .vt-titulo') === 'Llegó la hora de escoger.' && await texto(page, '.vt-final .vt-pregunta') === 'Shits League · Temporada 2', 'la pantalla final: «Llegó la hora de escoger.» y «Shits League · Temporada 2»');
    check(await page.$eval('.vt-resultados', r => r.hidden).catch(() => false), 'los resultados, escondidos hasta votar');
    await foto('2-condicion-1');
    check(await page.$$eval('[data-voto]', b => b.every(x => x.disabled)), 'sin pasar las condiciones no se puede votar');
    await irA(page, 3);
    await dormir(600);
    check(await page.$$eval('[data-voto]', b => b.every(x => x.disabled)), 'saltando directamente al final, tampoco');
    await irA(page, 0);
    await dormir(400);
    for (let k = 1; k <= 3; k++) { await irA(page, k); await dormir(450); }
    check(await page.$$eval('[data-voto]', b => b.every(x => !x.disabled)), 'tras pasar las tres, SÍ y NO activos');
    await foto('3-decision');

    await page.click('[data-voto="si"]');
    await page.waitForSelector('.vt-confirmar');
    check(await texto(page, '.vt-caja__texto') === 'Vas a votar SÍ. Tu voto es definitivo y no se puede cambiar.', 'confirmación propia con el texto exacto', await texto(page, '.vt-caja__texto'));
    check(await texto(page, '[data-votar]') === 'Votar' && await texto(page, '[data-cancelar]') === 'Cancelar', 'botones «Votar» y «Cancelar»');
    await foto('4-confirmar');
    await page.click('[data-cancelar]');
    check(await page.$('.vt-confirmar') === null && red.votos === 0, 'Cancelar no vota');
    await page.click('[data-voto="no"]');
    check(await texto(page, '.vt-caja__texto') === 'Vas a votar NO. Tu voto es definitivo y no se puede cambiar.', 'con NO, «Vas a votar NO»');
    await page.click('[data-cancelar]');
    await page.click('[data-voto="si"]');
    await page.click('[data-votar]');
    await page.waitForSelector('.vt-resultados', { timeout: 15000 });
    check(gas.estado.propiedades['agv:Hugo'] === 'si' && red.votos === 1, 'voto guardado en el Apps Script: SÍ');
    check(await page.$('.vt-final') === null && await page.$('.vt-scroll') !== null, 'un solo scroll: la decisión desaparece y en su lugar, los resultados');
    check(await resultadosEnPantalla(page), 'tras la animación, el scroll queda en los resultados');
    check(await texto(page, '.vt-resultados .vt-titulo') === 'Shits League · Temporada 2', 'título de resultados: «Shits League · Temporada 2»');
    check(await texto(page, '.vt-cuantos') === '1 de 18 han votado', '«1 de 18 han votado»', await texto(page, '.vt-cuantos'));
    check(await esperarTexto(page, '.vt-barra--si .vt-barra__cab span', '1 · 100 %') && await esperarTexto(page, '.vt-barra--no .vt-barra__cab span', '0 · 0 %'), 'barras con número y porcentaje');
    check(await texto(page, '.vt-recuento .vt-tuyo') === 'Has votado SÍ', '«Has votado SÍ»');
    check((await sinNombres(page)).length === 0, 'resultados sin ningún nombre', (await sinNombres(page)).join());
    await foto('5-resultados');

    const otra = await page.evaluate(() => postScript({ action: 'votarAgujero', codigo: getSessionCode(), voto: false }).then(() => 'guardado', e => e.message));
    check(/Ya has votado/.test(otra) && gas.estado.propiedades['agv:Hugo'] === 'si', 'votar otra vez (saltándose la app): el servidor lo rechaza y sigue el SÍ', otra);
  }

  /* ── 2. Otro jugador, con sesión, a 360 × 640: vota NO tocando dos veces «Votar» ── */
  console.log('\n== Con sesión (360 px) → condiciones → votar NO con doble toque');
  const B = await abrir(navegador, { jugador: 'Luis', ancho: 360, alto: 640 });
  {
    const { page, red, foto } = B;
    await accion(page);
    check(await texto(page, '[data-ag-accion]') === 'Entrar', 'con sesión: «Entrar»');
    check(await texto(page, '.ag-voto .ag-nota') === '', 'sin votar, sin nota');
    await page.click('[data-ag-accion]');
    await page.waitForSelector('.vt-scroll', { timeout: 15000 });
    const caben = await page.$$eval('.vt-condicion', (s, alto) => s.map(x => x.scrollHeight <= alto + 1), 640);
    check(caben.every(Boolean), 'cada condición cabe en una pantalla de 360 × 640', JSON.stringify(caben));
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sin scroll lateral');
    await foto('6-condicion-360');
    await votarConCondiciones(page, 'no', { dobleToque: true });
    check(red.votos === 1 && gas.estado.propiedades['agv:Luis'] === 'no', 'doble toque en «Votar»: un solo voto, NO', `${red.votos} envíos`);
    check(await texto(page, '.vt-cuantos') === '2 de 18 han votado', '«2 de 18 han votado»');
    check(await esperarTexto(page, '.vt-barra--si .vt-barra__cab span', '1 · 50 %'), 'SÍ 1 · 50 %');
    await foto('7-resultados-360');
  }

  /* ── 3. El primero ve el recuento en directo ── */
  console.log('\n== Resultados en directo');
  {
    const { page } = A;
    await page.waitForFunction(() => document.querySelector('.vt-cuantos')?.textContent === '2 de 18 han votado', null, { timeout: 15000 }).catch(() => {});
    check(await texto(page, '.vt-cuantos') === '2 de 18 han votado', 'el recuento se actualiza solo', await texto(page, '.vt-cuantos'));
    check((await sinNombres(page)).length === 0, 'y sigue sin nombres');
  }

  /* ── 4. Ya votado: al volver a abrir, directo a los resultados; y ver otra vez las condiciones ── */
  console.log('\n== Ya votado: volver a entrar');
  {
    const { page, red, foto } = A;
    const enviados = red.votos;
    await page.reload({ waitUntil: 'load' });
    await accion(page);
    await page.waitForFunction(() => document.querySelector('.ag-voto .ag-nota')?.textContent.includes('Ya has votado'), null, { timeout: 15000 }).catch(() => {});
    check((await texto(page, '.ag-voto .ag-nota') || '').includes('Ya has votado'), 'en el agujero, «Ya has votado»', await texto(page, '.ag-voto .ag-nota'));
    await page.click('[data-ag-accion]');
    await page.waitForSelector('.vt-resultados', { timeout: 15000 });
    await dormir(300);
    check(await resultadosEnPantalla(page), 'al entrar, el scroll se abre directamente en los resultados');
    check(await page.$('.vt-final') === null && await page.$('[data-voto]') === null, 'sin la pantalla de votar ni botones de voto');
    await page.click('[data-ver-condiciones]');
    await page.waitForFunction(() => document.querySelector('.vt-scroll').scrollTop < 2, null, { timeout: 5000 }).catch(() => {});
    check(await page.$eval('.vt-scroll', c => c.scrollTop) < 2, '«Ver otra vez las condiciones» sube hasta la condición 1');
    await irA(page, 3);
    await dormir(300);
    check(await resultadosEnPantalla(page), 'bajando, otra vez los resultados');
    check(red.votos === enviados, 'nada de votos nuevos', `${red.votos - enviados}`);
    await foto('8-ya-votado');

    // La X: primero pregunta; «Quedarme» no sale, «Salir» lleva a la app normal, en la 24/26
    await page.click('.agujero-cerrar');
    await page.waitForSelector('.agujero-salir');
    check(await texto(page, '.agujero-salir__titulo') === '¿Salir del agujero?' && await texto(page, '.agujero-salir__texto') === 'Irás a la temporada 24/26. Puedes volver cuando quieras desde Inicio.', 'la X pide confirmación con el texto pedido');
    check(await texto(page, '[data-salir-si]') === 'Salir' && await texto(page, '[data-salir-no]') === 'Quedarme', 'botones «Salir» y «Quedarme»');
    await foto('8b-salir');
    await page.click('[data-salir-no]');
    check(await hayAgujero(page) && await page.$('.agujero-salir') === null, '«Quedarme» se queda en el agujero');
    await page.click('.agujero-cerrar');
    await page.click('[data-salir-si]');
    await page.waitForFunction(() => !document.querySelector('.agujero-capa'));
    check(await page.evaluate(() => location.hash !== '#agujero' && STATE.season === '24-26'), 'la X cierra y deja la app en la 24/26');
    check(await page.evaluate(() => document.getElementById('seasonLabel').textContent.includes('24/26')), 'el selector dice 24/26');

    // Inicio: debajo del Wrapped, el vídeo de la propuesta
    const orden = await page.evaluate(() => [...document.querySelectorAll('#panel-inicio > section')].map(s => s.className.match(/inicio-(wrapped|destacado|proximo|videos)/)?.[1]).filter(Boolean));
    check(orden[0] === 'wrapped' && orden[1] === 'destacado', 'en Inicio, la tarjeta del vídeo justo debajo de la del Wrapped', orden.join());
    check(await texto(page, '.inicio-destacado .vid__titulo') === 'Propuesta: Temporada 2', 'titulada «Propuesta: Temporada 2»');
    await page.$eval('.inicio-destacado', s => s.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await foto('9-inicio-video');
    await page.click('[data-destacado-play]');
    check((await page.$eval('.inicio-destacado iframe', f => f.src).catch(() => '')).includes('A30ku8VNdqg'), 'al tocarla, el vídeo de YouTube');

    // El banner de Inicio lleva al agujero
    await page.$eval('.pagina--inicio', p => p.scrollTo({ top: 0, behavior: 'instant' }));
    check(await texto(page, '#bannerAgujero .banner-t2__texto') === 'TEMPORADA 2Entra y vota', 'banner arriba de Inicio: «TEMPORADA 2 · Entra y vota»', await texto(page, '#bannerAgujero .banner-t2__texto'));
    check(await page.evaluate(() => { const b = document.getElementById('bannerAgujero'), t = document.querySelector('.hero__title'); return b.getBoundingClientRect().bottom <= t.getBoundingClientRect().top; }), 'encima del título «Shits League»');
    await foto('9b-banner');
    await page.click('[data-abrir-agujero]');
    await page.waitForSelector('.agujero-capa [data-ag-accion]');
    check(await page.evaluate(() => location.hash) === '#agujero', 'el banner abre el agujero');
    // El botón atrás también pregunta
    await page.goBack();
    await page.waitForSelector('.agujero-salir', { timeout: 5000 }).catch(() => {});
    check(await hayAgujero(page) && await page.$('.agujero-salir') !== null, 'el botón atrás pregunta antes de salir');
    await page.click('[data-salir-si]');
    await page.waitForFunction(() => !document.querySelector('.agujero-capa'), null, { timeout: 5000 }).catch(() => {});
    check(!await hayAgujero(page), 'y con «Salir», sale');
    // Y desde «???» del selector, también se entra
    await page.click('#seasonToggle');
    await page.click('.season-dropdown__item[data-season="26-27"]');
    await page.waitForSelector('.agujero-capa [data-ag-accion]');
    check(await page.evaluate(() => location.hash) === '#agujero', 'desde «???» del selector, otra vez el agujero');
  }

  /* ── 5. El admin ve los nombres ── */
  console.log('\n== El admin');
  {
    const r = gas.votar({ action: 'agujeroRecuento', codigo: 'codigo-marcos' });
    check(JSON.stringify(r.si) === '["Hugo"]' && JSON.stringify(r.no) === '["Luis"]' && r.faltan.length === 16, 'el panel recibe quién ha votado qué y quién falta');
    check(gas.votar({ action: 'agujeroRecuento', codigo: 'codigo-hugo' }).ok === false, 'un jugador no');
    check(gas.votar({ action: 'agujeroEstado', codigo: 'codigo-pelayo' }).recuento === null, 'quien no ha votado no ve el recuento');
  }

  /* ── 6. Fase cerrada: el resultado anónimo para todos, con el ganador ── */
  console.log('\n== Fase cerrada');
  gas.votar({ action: 'votarAgujero', codigo: 'codigo-pelayo', voto: true });
  gas.fijarAgujero({ fase: 'cerrada', pregunta: '¿Temporada 2?' });
  const C = await abrir(navegador);
  {
    const { page, foto } = C;
    await dormir(2500);
    check(!await hayAgujero(page), 'cerrada: ya no sale solo al abrir');
    await page.click('#seasonToggle');
    await page.click('.season-dropdown__item[data-season="26-27"]');
    await page.waitForSelector('.ag-resultado .vt-ganador', { timeout: 15000 });
    check(await texto(page, '.vt-ganador') === 'Gana el SÍ', '«Gana el SÍ» destacado', await texto(page, '.vt-ganador'));
    check(await texto(page, '.vt-cuantos') === '3 de 18 han votado', '«3 de 18 han votado»');
    check(await page.$('.vt-barra--si.es-ganador') !== null, 'la barra del SÍ, destacada');
    check((await sinNombres(page)).length === 0, 'sin nombres, también sin sesión');
    check(await page.$('[data-ag-accion]') === null, 'sin botón de votar');
    await page.click('.agujero-cerrar');
    await page.click('[data-salir-si]');
    await page.waitForFunction(() => !document.querySelector('.agujero-capa'));
    check(await texto(page, '#bannerAgujero .banner-t2__texto') === 'TEMPORADA 2Mira el resultado', 'cerrada: el banner dice «Mira el resultado»');
    await foto('10-cerrada', 3800);
  }

  /* ── 7. Fase agujero: la app se abre normal ── */
  console.log('\n== Fase agujero');
  gas.fijarAgujero({ fase: 'agujero', pregunta: '¿Temporada 2?' });
  const D = await abrir(navegador, { jugador: 'Pelayo' });
  {
    await dormir(2500);
    check(!await hayAgujero(D.page), 'antes de abrir la votación, la app sale normal');
  }

  for (const [n, v] of Object.entries({ A, B, C, D })) check(v.errores.length === 0, `sin errores de la página (${n})`, v.errores.join(' | '));
} finally {
  await navegador.close();
}
console.log(`\n${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
