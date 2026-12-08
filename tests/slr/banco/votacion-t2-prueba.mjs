// El modo prueba del admin (#agujero-prueba): la votación entera, pero el voto no sale del móvil.
//   node tests/slr/banco/votacion-t2-prueba.mjs   (servidor en http://localhost:3000)
// Con la fase real en «agujero», como estará hasta abrir la votación.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { crearGas, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from '../gas-falso.mjs';

let ok = 0, mal = 0;
const check = (c, que, det = '') => { c ? ok++ : mal++; console.log(`${c ? '  ✔' : '  ✖'} ${que}${!c && det ? ` → ${det}` : ''}`); };
const dormir = ms => new Promise(r => setTimeout(r, ms));
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = cuerpo => ({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) });

const gas = crearGas({ Jugadores: [CAB_JUGADORES], Jornadas: [CAB_JORNADAS], Votaciones: [CAB_VOTACIONES], MVPs: [CAB_MVPS] }, { enCurso: '24-26' });
gas.fijarAgujero({ fase: 'agujero', pregunta: '¿Quieres temporada 26/27?' });
gas.fijarHuellaJugador('codigo-marcos', 'Marcos');

const navegador = await chromium.launch();
try {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  const posts = [];
  // El modo prueba pide el permiso de Temporada (el de la lista de cuentas guardada y la de Supabase)
  const cuentas = [{ nombre: 'Marcos', huella: createHash('sha256').update('codigo-marcos').digest('hex'), foto: '', permisos: ['temporada'] }];
  await ctx.addInitScript(l => {
    if (window !== window.top || sessionStorage.getItem('__listo')) return;
    sessionStorage.setItem('__listo', '1');
    localStorage.setItem('SESSION_PLAYER', 'Marcos');
    localStorage.setItem('SESSION_CODE', 'codigo-marcos');
    localStorage.setItem('SL_CUENTAS', JSON.stringify(l));
  }, cuentas);
  await ctx.route('**/sheets.googleapis.com/**', r => r.fulfill({ status: 400, contentType: 'application/json', headers: CORS, body: '{}' }));
  for (const sitio of ['**/www.googleapis.com/**', '**/res.cloudinary.com/**', '**/onesignal.com/**', '**/*youtube*.com/**', '**/i.ytimg.com/**']) await ctx.route(sitio, r => r.abort());
  await ctx.route('**/*.supabase.co/**', r => {
    const url = r.request().url();
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (url.includes('rpc/sl_cuentas')) return r.fulfill(json(cuentas));
    if (url.includes('clave=eq.agujero')) return r.fulfill(json([{ valor: gas.estado.agujero }]));
    if (url.includes('clave=eq.temporada_en_curso')) return r.fulfill(json([{ valor: '24-26' }]));
    return r.abort();
  });
  await ctx.route('**/script.google.com/**', r => {
    const texto = r.request().postData();
    posts.push(JSON.parse(texto).action);
    r.fulfill(json(gas.post(texto)));
  });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await page.goto('http://localhost:3000/#agujero-prueba', { waitUntil: 'load' });
  await page.waitForSelector('.agujero-capa [data-ag-accion]', { timeout: 15000 });
  check(await page.$eval('.agujero-modo-prueba', e => e.textContent).catch(() => '') === 'Modo prueba · no cuenta', 'el agujero en votación, con la marca de prueba');
  await page.click('[data-ag-accion]');
  await page.waitForSelector('.vt-scroll', { timeout: 15000 });
  for (let k = 1; k <= 3; k++) { await page.$eval('.vt-scroll', (el, n) => el.scrollTo({ top: el.clientHeight * n, behavior: 'instant' }), k); await dormir(450); }
  await page.waitForSelector('[data-voto="si"]:not([disabled])');
  await page.click('[data-voto="si"]');
  await page.click('[data-votar]');
  await page.waitForSelector('.vt-resultados', { timeout: 15000 });
  await dormir(12000);   // y pasa un refresco de los resultados en directo
  check(!posts.includes('votarAgujero') && !posts.includes('agujeroEstado'), 'el voto no se envía al servidor (ni se lee el estado real)', posts.join());
  check(!Object.keys(gas.estado.propiedades).some(k => k.startsWith('agv:')), 'en el Apps Script no hay ningún voto');
  check(await page.evaluate(() => localStorage.getItem('SL_AGUJERO')?.includes('"recuento":{') !== true), 'ni se guardan resultados inventados en el móvil');
  check(errores.length === 0, 'sin errores', errores.join(' | '));
} finally {
  await navegador.close();
}
console.log(`\n${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
