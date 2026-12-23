// El editor de cartas del portal, de punta a punta y sin nada real: la Edge Function (cartas-subir) y el
// Apps Script (gas-falso.mjs) son los de verdad; Supabase, el almacén y las hojas, de mentira.
//   node --experimental-transform-types tests/slr/banco/cartas.mjs   (servidor local en el puerto 3000)
// Con el Chrome instalado, en Windows: hace falta la Bahnschrift del sistema. FOTOS=carpeta guarda capturas.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { crearGas, fila, CAB_JUGADORES, CAB_JORNADAS } from '../gas-falso.mjs';

const RAIZ = 'http://localhost:3000/', SB = 'https://vtqhefwspnqsjskqkxqg.supabase.co', LLAMAS = '1k2-hp-RIiYTy-3g5cti7l_YZENmnRmIvJPmBfsbqxk0';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
const json = (d, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(d) });
const originales = JSON.parse(readFileSync(new URL('../../../assets/jugadores/llamas/capas/cartas.json', import.meta.url), 'utf8'));
const { createHash } = await import('node:crypto');
const HUELLA = createHash('sha256').update('codigo-marcos').digest('hex');

// La Edge Function de verdad, con un almacén en memoria
const almacen = new Map();
const falla = { subir: false, sesion: false };
let funcion;
globalThis.Deno = { env: { get: k => ({ SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: 'servicio' })[k] }, serve: f => { funcion = f; } };
const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  if (!String(url).startsWith(SB)) return fetchReal(url, o);
  if (url.endsWith('rpc/carta_permiso')) {
    const { token } = JSON.parse(o.body);
    if (falla.sesion) { falla.sesion = false; return Response.json({ code: '28000', message: 'Sesión caducada' }, { status: 403 }); }
    return token === 'tok' ? Response.json('id') : Response.json({ code: '42501', message: 'No tienes permiso para esto (temporada)' }, { status: 403 });
  }
  if (falla.subir) return new Response('', { status: 500 });
  almacen.set(url.replace('/object/cartas/', '/object/public/cartas/'), Buffer.from(o.body));
  return Response.json({});
};
await import('../../../supabase/functions/cartas-subir/index.ts');
const llamar = async cuerpo => { const r = await funcion(new Request('http://x', { method: 'POST', body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) })); return { status: r.status, cuerpo: await r.text() }; };

const filas = originales.map(o => fila(CAB_JUGADORES, { nombre: o.nombre[0] + o.nombre.slice(1).toLowerCase(), rating: '0', pos: o.pos, carta_url: `assets/jugadores/llamas/${o.id}.webp`, alias: o.id === 'marcos' ? 'Markis' : '' }));
filas.push(fila(CAB_JUGADORES, { nombre: 'Nuevo Fichaje', rating: '7', pos: 'DC' }));
const hojas = { Jugadores: [[...CAB_JUGADORES], ...filas], Jornadas: [[...CAB_JORNADAS]], Ajustes: [['clave', 'valor', 'que_es']] };
const gas = crearGas({ Jugadores: [[...CAB_JUGADORES]] }, { otra: { id: LLAMAS, hojas }, enCurso: '00-01', ajustes: readFileSync(new URL('../../../ajustes.js', import.meta.url), 'utf8') });
gas.fijarHuellaAdmin('codigo-marcos', ['temporada']);
const filaDe = n => { const f = hojas.Jugadores.find(x => x[0] === n); return Object.fromEntries(hojas.Jugadores[0].map((h, i) => [h, f[i] ?? ''])); };

const nav = await chromium.launch({ channel: 'chrome' });
async function abrir({ sinLetra = false, movil = false } = {}) {
  const ctx = await nav.newContext({ viewport: movil ? { width: 390, height: 844 } : { width: 1360, height: 900 }, serviceWorkers: 'block', locale: 'es-ES' });
  await ctx.addInitScript(([huella, sin]) => {
    localStorage.setItem('SESSION_PLAYER', 'Marcos'); localStorage.setItem('SESSION_CODE', 'codigo-marcos'); localStorage.setItem('SL_TEMPORADA_EN_CURSO', '00-01');
    localStorage.setItem('SL_LLAMAS_ENTRADA', '1'); localStorage.setItem('SL_PORTAL_TEMA', 'claro');
    localStorage.setItem('SL_CUENTAS', JSON.stringify([{ nombre: 'Marcos', huella, foto: '', permisos: ['temporada'] }]));
    if (sin) { const F = window.FontFace; window.FontFace = class extends F { constructor(n, o, d) { super(n, typeof o === 'string' ? 'local("No existe")' : o, d); } }; }
  }, [HUELLA, sinLetra]);
  await ctx.route(/googleapis\.com/, r => {
    const m = decodeURIComponent(r.request().url()).match(/spreadsheets\/([^/]+)\/values\/(\w+)/);
    r.fulfill(json(m ? { values: (m[1] === LLAMAS && hojas[m[2]]) || [['fecha']] } : { items: [] }));
  });
  await ctx.route(/cloudinary|onesignal|youtube|ytimg/, r => r.abort());
  await ctx.route(/script\.google/, r => r.fulfill(json(gas.post(r.request().postData()))));
  await ctx.route(/supabase\.co/, async r => {
    const q = r.request(), u = q.url();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (u.includes('/functions/v1/cartas-subir')) { const x = await llamar(q.postData()); return r.fulfill({ status: x.status, contentType: 'application/json', headers: CORS, body: x.cuerpo }); }
    if (u.includes('/object/public/cartas/')) return almacen.has(u) ? r.fulfill({ status: 200, contentType: 'image/webp', headers: CORS, body: almacen.get(u) }) : r.fulfill({ status: 404, headers: CORS });
    if (u.includes('rpc/slr_login')) return r.fulfill(json({ token: 'tok', usuario: { nombre: 'Marcos' } }));
    if (u.includes('rpc/sl_cuentas')) return r.fulfill(json([{ nombre: 'Marcos', huella: HUELLA, foto: '', permisos: ['temporada'] }]));
    if (u.includes('temporada_en_curso')) return r.fulfill(json([{ valor: '00-01' }]));
    return r.fulfill(json(u.includes('/rest/v1/') ? [] : { message: 'no' }, u.includes('/rpc/') ? 400 : 200));
  });
  const p = await ctx.newPage(), errores = [];
  p.on('pageerror', e => errores.push(e.message));
  p.on('dialog', d => d.accept());
  return { ctx, p, errores };
}
const lista = async p => { await p.goto(`${RAIZ}admin.html#cartas`); await p.waitForSelector('[data-pc-jugador]'); await p.waitForFunction(() => cartas.im.fondo); };
const elige = async (p, n) => { await p.click(`[data-pc-jugador]:has-text("${n}")`); await p.waitForFunction(x => cartas.sel === x && cartas.im.fondo, n); };
const salida = p => p.textContent('[data-pc="salida"]');
const guarda = async p => { await p.click('[data-pc-guardar]'); await p.waitForFunction(() => !cartas.guardando && !/Guardando/.test(document.querySelector('[data-pc="salida"]').textContent)); return salida(p); };
const foto = (p, n, o) => (process.env.FOTOS ? p.screenshot({ path: `${process.env.FOTOS}/${n}.png`, ...o }) : null);
// Una foto grande hecha en la página: con fondo o recortada
const hacerFoto = (p, fondo) => p.evaluate(async f => { const c = document.createElement('canvas'); c.width = 1500; c.height = 2400; const x = c.getContext('2d'); if (f) { x.fillStyle = '#48a'; x.fillRect(0, 0, 1500, 2400); }
  x.fillStyle = '#e8b48c'; x.beginPath(); x.arc(750, 800, 420, 0, 7); x.fill(); x.fillStyle = '#2a6'; x.fillRect(300, 1200, 900, 1200); return c.toDataURL('image/png').split(',')[1]; }, fondo).then(b => ({ name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(b, 'base64') }));
const hecho = t => console.log(`  ✔ ${t}`);

try {
  const { ctx, p, errores } = await abrir();
  await lista(p);
  assert.equal(await p.locator('[data-pc-jugador]').count(), 19);
  assert.ok(await p.locator('[data-pc="letra"]').isHidden(), 'la letra de Windows vale');
  // Las 18, dibujadas aquí, son las de ahora
  const dif = await p.evaluate(async () => { const r = {}; for (const j of cartas.jugadores.slice(0, 18)) { const D = disenoCarta(), d = paraEditar(j), a = document.createElement('canvas'); dibujarCarta(a, D, d, await capasDe(D, d), 720, cartas.letra);
    const b = document.createElement('canvas'); b.width = 720; b.height = 823; b.getContext('2d').drawImage(await traerImagen(j.carta_url), 0, 0);
    const x = a.getContext('2d').getImageData(0, 0, 720, 823).data, y = b.getContext('2d').getImageData(0, 0, 720, 823).data; let s = 0, n = 0; for (let i = 0; i < x.length; i += 4) if (x[i + 3] > 200 && y[i + 3] > 200) { s += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); n += 3; } r[j.nombre] = s / n; } return r; });
  const peor = Object.entries(dif).sort((a, b) => b[1] - a[1])[0];
  assert.ok(peor[1] < 4, `${peor}`);
  hecho(`las 18 salen iguales (la peor, ${peor[0]}: ${peor[1].toFixed(2)} de 255)`);

  await elige(p, 'Marcos');
  assert.ok(await p.locator('[data-pc-guardar]').isDisabled(), 'sin cambios');
  await p.fill('[name="media"]', '75'); await p.fill('[name="nombre"]', 'El Jefe');
  falla.sesion = true;   // la sesión caduca: se abre otra sola
  assert.match(await guarda(p), /^Guardada/);
  let m = filaDe('Marcos');
  assert.deepEqual([m.rating, m.pos, m.alias, JSON.parse(m.carta_datos).nombre], ['75', 'MC', 'Markis', 'EL JEFE']);
  assert.ok(almacen.has(m.carta_url));
  assert.ok(await p.evaluate(async u => { const i = await traerImagen(u), c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return c.width === 720 && c.height === 823 && x.getImageData(2, 2, 1, 1).data[3] === 0; }, m.carta_url), '720 × 823 y transparente');
  hecho('media y nombre: guardados, sin tocar nombre ni alias (y con la sesión caducada)');
  await foto(p, 'editor');

  await p.setInputFiles('[data-pc-foto]', await hacerFoto(p, true));
  await p.waitForFunction(() => /tiene fondo/.test(document.querySelector('[data-pc="salida"]').textContent));
  await p.setInputFiles('[data-pc-foto]', await hacerFoto(p, false));
  await p.waitForFunction(() => document.querySelector('[data-pc="salida"]').textContent === '');
  const caja = await p.evaluate(() => [...cartas.d.caja]), cv = await p.locator('[data-pc="lienzo"]').boundingBox();
  await p.mouse.move(cv.x + 200, cv.y + 150); await p.mouse.down(); await p.mouse.move(cv.x + 220, cv.y + 160, { steps: 4 }); await p.mouse.up();
  const movida = await p.evaluate(() => [...cartas.d.caja]);
  assert.ok(movida[0] > caja[0] + 20 && movida[1] > caja[1] + 8);
  await foto(p, 'editor-foto');
  assert.match(await guarda(p), /^Guardada/);
  m = filaDe('Marcos');
  const urlFoto = JSON.parse(m.carta_datos).foto;
  assert.deepEqual(await p.evaluate(async u => { const i = await traerImagen(u); return [i.naturalWidth, i.naturalHeight]; }, urlFoto), [750, 1200]);
  hecho('foto nueva: avisa si tiene fondo, se mueve, se reduce a 1200 px y se guarda');

  // Fallos: la carta de antes, y se dice cuál
  const antes = JSON.stringify(hojas.Jugadores);
  await p.fill('[name="media"]', '80'); falla.subir = true;
  assert.match(await guarda(p), /No se ha podido subir la imagen .*Sigue la carta de antes/); falla.subir = false;
  gas.estado.fallarHoja = true;
  assert.match(await guarda(p), /no se ha podido apuntar en la hoja .*Sigue la carta de antes/);
  assert.equal(JSON.stringify(hojas.Jugadores), antes);
  await p.click('[data-pc-deshacer]');
  hecho('si falla la subida o la hoja, queda la de antes y lo dice');

  // Cambios en el Excel: las marca y las rehace
  hojas.Jugadores.find(f => f[0] === 'Nico')[1] = '82'; hojas.Jugadores.find(f => f[0] === 'Javi')[2] = 'DC';
  await lista(p);
  assert.match(await p.textContent('[data-pc="distintas"]'), /2 cartas no coinciden.*Nico, Javi/);
  await foto(p, 'distintas');
  await p.click('[data-pc-rehacer]');
  await p.waitForFunction(() => !cartas.guardando && document.querySelector('[data-pc="distintas"]').hidden);
  assert.deepEqual(['Nico', 'Javi'].map(n => { const d = JSON.parse(filaDe(n).carta_datos); return [d.media, d.pos]; }), [['82', 'EI'], ['00', 'DC']]);
  hecho('las que no coinciden con la hoja, marcadas y rehechas a la vez');

  await elige(p, 'Nuevo Fichaje');
  await p.setInputFiles('[data-pc-foto]', await hacerFoto(p, false));
  await p.waitForFunction(() => cartas.fotoNueva && cartas.im.foto && document.querySelector('[data-pc="salida"]').textContent === '');
  await p.selectOption('[name="bandera"]', 'es-ga'); await p.waitForTimeout(300);
  assert.match(await guarda(p), /^Guardada/);
  assert.match(filaDe('Nuevo Fichaje').carta_url, /llamas\/nuevo-fichaje-\d+-/);
  hecho('uno sin carta: se le hace');

  // En la app: Plantilla y ficha, con la carta nueva
  await p.goto(RAIZ); await p.waitForFunction(() => STATE.jugadoresBase.length === 19);
  await p.evaluate(() => switchTab('plantilla'));
  const suya = filaDe('Marcos').carta_url;
  await p.waitForFunction(u => [...document.querySelectorAll('.card-wrap__img')].some(i => i.src === u && i.naturalWidth === 720), suya);
  await p.click('.card-wrap[data-nombre="Marcos"]');
  await p.waitForFunction(u => [...document.querySelectorAll('img')].filter(i => i.src === u).length === 2, suya);
  assert.ok(await p.evaluate(u => { const j = partidoDePrueba('5 - 3'); return renderJugadoLl(j).includes(u); }, suya), 'y en el resultado de Inicio');
  hecho('la app enseña la carta nueva en Plantilla, en la ficha y en el resultado');
  assert.deepEqual(errores, []);
  await ctx.close();

  // Sin la letra: se avisa y no se guarda; con el archivo, sí, y se queda en el navegador
  const s = await abrir({ sinLetra: true });
  await lista(s.p);
  await elige(s.p, 'Luis'); await s.p.fill('[name="media"]', '70');
  assert.ok(await s.p.locator('[data-pc="letra"]').isVisible() && await s.p.locator('[data-pc-guardar]').isDisabled());
  await foto(s.p, 'sin-letra');
  await s.p.setInputFiles('[data-pc-letra]', 'C:/Windows/Fonts/arial.ttf');
  await s.p.waitForFunction(() => /no es la letra/.test(document.querySelector('[data-pc="salida"]').textContent));
  assert.ok(await s.p.locator('[data-pc-guardar]').isDisabled(), 'otra letra no vale');
  await s.p.setInputFiles('[data-pc-letra]', 'C:/Windows/Fonts/bahnschrift.ttf');
  await s.p.waitForFunction(() => !document.querySelector('[data-pc-guardar]').disabled);
  await lista(s.p);
  assert.ok(await s.p.locator('[data-pc="letra"]').isHidden(), 'recordada al recargar');
  assert.deepEqual(s.errores, []);
  await s.ctx.close();
  hecho('sin la letra no se guarda; otra letra no vale; con el archivo sí, y se recuerda');

  // La función, a mano: lo que no puede pasar
  const webp = `data:image/webp;base64,${almacen.get(suya).toString('base64')}`, base = { token: 'tok', tema: 'llamas', id: 'x', carta: webp }, cuantas = almacen.size;
  for (const [d, status] of [[{ token: 'otro' }, 403], [{ tema: '../x' }, 400], [{ id: 'a/b' }, 400], [{ carta: `data:image/webp;base64,${almacen.get(urlFoto).toString('base64')}` }, 400], [{ carta: 'data:image/webp;base64,aaaa' }, 400], [{ carta: 'data:image/png;base64,aaaa' }, 400], [{ foto: 'x' }, 400]]) {
    assert.equal((await llamar({ ...base, ...d })).status, status, JSON.stringify(d).slice(0, 60));
  }
  assert.equal((await llamar('no es json')).status, 400);
  assert.equal(almacen.size, cuantas);
  hecho('la función rechaza sin permiso, otros tamaños y lo que no es WebP');

  const mv = await abrir({ movil: true }); await lista(mv.p); await foto(mv.p, 'movil');
  assert.ok(await mv.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'en el móvil no se sale'); await mv.ctx.close();
  console.log('\nTodo bien');
} finally { await nav.close(); }
