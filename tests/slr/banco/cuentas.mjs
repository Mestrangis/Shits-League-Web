// Prueba en el navegador de las cuentas desde Supabase: el login (con conexión, sin ella, con la lista
// guardada y sin ninguna), las sesiones que ya estaban y la sección Usuarios del panel de admin.
//   node tests/slr/banco/cuentas.mjs   (servidor en http://localhost:3000)
// Supabase es de mentira: nada toca las cuentas de verdad.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { deflateSync, crc32 } from 'node:zlib';

let ok = 0, mal = 0;
const check = (c, que, det = '') => { c ? ok++ : mal++; console.log(`${c ? '  ✔' : '  ✖'} ${que}${!c && det ? ` → ${det}` : ''}`); };
const sha = t => createHash('sha256').update(t).digest('hex');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (cuerpo, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) });

// Un PNG de 800 × 600 (para ver que se recorta cuadrado y se reduce a 512)
function png(ancho, alto) {
  const trozo = (tipo, datos) => {
    const t = Buffer.from(tipo), l = Buffer.alloc(4), c = Buffer.alloc(4);
    l.writeUInt32BE(datos.length); c.writeUInt32BE(crc32(Buffer.concat([t, datos])) >>> 0);
    return Buffer.concat([l, t, datos, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(ancho, 0); ihdr.writeUInt32BE(alto, 4); ihdr[8] = 8; ihdr[9] = 2;
  const filas = Buffer.alloc((ancho * 3 + 1) * alto);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) filas[y * (ancho * 3 + 1) + 1 + x * 3 + 1] = (x * 255 / ancho) | 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr), trozo('IDAT', deflateSync(filas)), trozo('IEND', Buffer.alloc(0))]);
}

const cuenta = (nombre, codigo, foto = '') => ({ nombre, huella: sha(codigo), foto });
// Marcos, con el permiso de Usuarios (el que pide la sección)
const BASE = () => [{ ...cuenta('Marcos', 'codigo-marcos'), permisos: ['usuarios'] }, cuenta('Hugo', 'codigo-hugo'), cuenta('Zeta', 'codigo-zeta', 'https://x.test/zeta.jpg')];

async function abrir(navegador, { sesion = null, codigo = null, red: redInicial = {} } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const red = { cuentas: BASE(), sinRed: false, cuerpos: [], ...redInicial };
  await ctx.addInitScript(([s, c]) => {
    if (window !== window.top || sessionStorage.getItem('__listo')) return;
    sessionStorage.setItem('__listo', '1');
    if (s) { localStorage.setItem('SESSION_PLAYER', s); localStorage.setItem('SESSION_CODE', c); }
  }, [sesion, codigo]);
  await ctx.route('**/sheets.googleapis.com/**', r => r.fulfill({ status: 400, contentType: 'application/json', headers: CORS, body: '{}' }));
  await ctx.route('**/x.test/**', r => r.fulfill({ status: 200, contentType: 'image/png', headers: CORS, body: png(40, 40) }));
  for (const sitio of ['**/www.googleapis.com/**', '**/res.cloudinary.com/**', '**/onesignal.com/**', '**/*youtube*.com/**', '**/i.ytimg.com/**', '**/script.google.com/**'])
    await ctx.route(sitio, r => r.abort());
  await ctx.route('**/*.supabase.co/**', async r => {
    const req = r.request(), url = req.url();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    if (red.sinRed) return r.abort();
    const cuerpo = req.postData() ? JSON.parse(req.postData()) : null;
    if (cuerpo) red.cuerpos.push({ url, cuerpo });
    if (url.includes('rpc/sl_cuentas')) return r.fulfill(json(red.cuentas));
    if (url.includes('rpc/slr_login')) {
      const quien = red.cuentas.find(c => c.huella === sha(String(cuerpo.codigo).trim().toLowerCase()));
      if (!quien) return r.fulfill(json({ message: 'Código incorrecto' }, 403));
      return r.fulfill(json({ tiene_acceso: true, token: `tok-${quien.nombre}`, usuario: { nombre: quien.nombre } }));
    }
    if (url.includes('rpc/sl_admin_crear_cuenta')) { red.cuentas = [...red.cuentas, { nombre: cuerpo.nombre, huella: cuerpo.huella, foto: '' }]; return r.fulfill(json(red.cuentas)); }
    if (url.includes('rpc/sl_admin_cambiar_codigo')) { red.cuentas = red.cuentas.map(c => (c.nombre === cuerpo.nombre ? { ...c, huella: cuerpo.huella } : c)); return r.fulfill(json(red.cuentas)); }
    if (url.includes('rpc/sl_admin_quitar_cuenta')) { red.cuentas = red.cuentas.filter(c => c.nombre !== cuerpo.nombre); return r.fulfill(json(red.cuentas)); }
    if (url.includes('functions/v1/cuentas-foto')) {
      const foto = `https://x.test/${encodeURIComponent(cuerpo.nombre)}.jpg`;
      red.cuentas = red.cuentas.map(c => (c.nombre === cuerpo.nombre ? { ...c, foto } : c));
      return r.fulfill(json({ url: foto }));
    }
    if (url.includes('clave=eq.agujero')) return r.fulfill(json([{ valor: { fase: 'agujero', pregunta: 'x' } }]));
    if (url.includes('clave=eq.temporada_en_curso')) return r.fulfill(json([{ valor: '24-26' }]));
    return r.abort();
  });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await page.goto('http://localhost:3000/', { waitUntil: 'load' });
  return { ctx, page, red, errores };
}
const entrar = async (page, codigo) => {
  await page.click('#sessionBtn');
  await page.waitForSelector('#sessionModal.open');
  await page.fill('#sessionCode', codigo);
  await page.click('#sessionLoginBtn');
  await page.waitForTimeout(400);
  return page.evaluate(() => getSessionPlayer());
};
const salir = async page => { await page.evaluate(() => { logout(); closeModal('sessionModal'); }); };
const cuentasCargadas = (page, n) => page.waitForFunction(k => Object.keys(JUGADORES_CODIGOS).length === k, n, { timeout: 8000 }).then(() => true, () => false);

const navegador = await chromium.launch();
try {
  console.log('\n== Login con la lista de Supabase');
  const A = await abrir(navegador);
  {
    const { page, red } = A;
    check(await cuentasCargadas(page, 3), 'la lista del servidor reemplaza a la de siempre');
    check(await entrar(page, '  CODIGO-zeta ') === 'Zeta', 'una cuenta que solo está en Supabase puede entrar (código con mayúsculas y espacios)');
    await salir(page);
    // Otra apertura sin conexión: la lista guardada en el móvil
    red.sinRed = true;
    await page.reload({ waitUntil: 'load' });
    check(await page.evaluate(() => Object.keys(JUGADORES_CODIGOS).length) === 3, 'sin conexión: la lista guardada, desde el primer momento');
    check(await entrar(page, 'codigo-zeta') === 'Zeta', 'y se entra igual, sin conexión');
  }

  console.log('\n== Un móvil nuevo y sin conexión');
  const B = await abrir(navegador, { red: { sinRed: true } });
  {
    const { page } = B;
    await page.waitForTimeout(800);
    check(await page.evaluate(() => Object.keys(JUGADORES_CODIGOS).length) === 18, 'sin nada guardado: las 18 de siempre');
    check(await page.evaluate(() => Object.values(JUGADORES_CODIGOS).includes('Marcos') && Object.values(JUGADORES_CODIGOS).includes('Víctor')), 'con sus nombres');
    check(await entrar(page, 'codigo-zeta') === null && await page.$eval('#sessionError', e => !e.hidden), 'un código que no es de nadie: «Código incorrecto»');
  }

  console.log('\n== Quien ya tenía la sesión abierta');
  const C = await abrir(navegador, { sesion: 'Hugo', codigo: 'codigo-hugo', red: { cuentas: BASE().map(c => (c.nombre === 'Hugo' ? { ...c, foto: 'https://x.test/hugo-nueva.jpg' } : c)) } });
  {
    const { page } = C;
    check(await cuentasCargadas(page, 3), 'llega la lista');
    await page.waitForTimeout(500);
    check(await page.evaluate(() => getSessionPlayer()) === 'Hugo', 'sigue con su sesión');
    check(await page.$eval('#sessionBtn .session-btn__name', e => e.textContent).catch(() => null) === 'Hugo', 'y su nombre arriba');
    check((await page.$eval('#sessionBtn img', i => i.getAttribute('src')).catch(() => '')) === 'https://x.test/hugo-nueva.jpg', 'con la foto nueva del servidor');
  }

  console.log('\n== Una respuesta mala del servidor');
  const D = await abrir(navegador, { red: { cuentas: [] } });
  {
    await D.page.waitForTimeout(1200);
    check(await D.page.evaluate(() => Object.keys(JUGADORES_CODIGOS).length) === 18, 'una lista vacía no se aplica: siguen las 18');
    check(await D.page.evaluate(() => localStorage.getItem('SL_CUENTAS')) === null, 'ni se guarda');
  }

  console.log('\n== Panel de admin: Usuarios');
  const E = await abrir(navegador, { sesion: 'Marcos', codigo: 'codigo-marcos' });
  {
    const { page, red } = E;
    await cuentasCargadas(page, 3);
    // La sección Usuarios está en el portal de admin
    await page.goto('http://localhost:3000/admin.html#usuarios', { waitUntil: 'load' });
    await page.waitForSelector('[data-admin-usuarios] [data-cuenta]');
    const nombres = await page.$$eval('[data-admin-usuarios] [data-cuenta]', l => l.map(x => x.dataset.cuenta));
    check(nombres.join() === 'Marcos,Hugo,Zeta', 'la lista de cuentas, con su nombre', nombres.join());
    check(await page.$$eval('[data-admin-usuarios] [data-cuenta] .avatar', l => l.length) === 3, 'y su foto (o su inicial)');

    // Añadir, con foto
    await page.fill('[data-nueva-nombre]', 'Omega');
    await page.fill('[data-nueva-codigo]', ' Codigo-Omega ');
    await page.setInputFiles('[data-nueva-foto]', { name: 'omega.png', mimeType: 'image/png', buffer: png(800, 600) });
    await page.click('[data-nueva-crear]');
    await page.waitForFunction(() => document.querySelector('[data-salida-de="cuentas"]')?.textContent.startsWith('Cuenta de Omega creada'), null, { timeout: 10000 }).catch(() => {});
    check((await page.$eval('[data-salida-de="cuentas"]', e => e.textContent)).startsWith('Cuenta de Omega creada'), 'añadir cuenta: «Cuenta de Omega creada.»', await page.$eval('[data-salida-de="cuentas"]', e => e.textContent));
    const crear = red.cuerpos.find(c => c.url.includes('sl_admin_crear_cuenta'))?.cuerpo;
    check(crear?.nombre === 'Omega' && crear?.huella === sha('codigo-omega') && crear?.token === 'tok-Marcos', 'se manda el nombre, la huella del código y la sesión de admin', JSON.stringify(crear));
    const foto = red.cuerpos.find(c => c.url.includes('cuentas-foto'))?.cuerpo;
    check(foto?.nombre === 'Omega' && /^data:image\/jpeg;base64,/.test(foto?.imagen ?? ''), 'la foto, en JPEG');
    const medidas = await page.evaluate(src => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = src; }), foto.imagen);
    check(medidas.join('×') === '512×512', 'recortada cuadrada y reducida a 512 px (de 800 × 600)', medidas.join('×'));
    check(await page.$('[data-admin-usuarios] [data-cuenta="Omega"]') !== null, 'Omega ya sale en la lista');
    check(await page.evaluate(h => JUGADORES_CODIGOS[h], sha('codigo-omega')) === 'Omega', 'y ya puede entrar en este móvil');

    // Cambiar el código de Hugo
    await page.click('[data-cuenta="Hugo"] [data-cuenta-codigo]');
    await page.fill('[data-cuenta="Hugo"] [data-codigo-nuevo]', 'Nuevo-Hugo');
    await page.click('[data-cuenta="Hugo"] [data-codigo-guardar]');
    await page.waitForFunction(() => document.querySelector('[data-cuenta="Hugo"] [data-cuenta-salida]')?.textContent.includes('cambiado'), null, { timeout: 10000 }).catch(() => {});
    check((await page.$eval('[data-cuenta="Hugo"] [data-cuenta-salida]', e => e.textContent)) === 'Código de Hugo cambiado.', 'el aviso sale en su fila');
    const cambio = red.cuerpos.find(c => c.url.includes('sl_admin_cambiar_codigo'))?.cuerpo;
    check(cambio?.nombre === 'Hugo' && cambio?.huella === sha('nuevo-hugo'), 'cambiar código: se manda la huella nueva', JSON.stringify(cambio));
    check(await page.evaluate(h => JUGADORES_CODIGOS[h], sha('nuevo-hugo')) === 'Hugo' && await page.evaluate(h => JUGADORES_CODIGOS[h] ?? null, sha('codigo-hugo')) === null, 'el código viejo ya no entra; el nuevo, sí');

    // Cambiar la foto de Zeta
    await page.setInputFiles('[data-cuenta="Zeta"] [data-cuenta-foto]', { name: 'z.png', mimeType: 'image/png', buffer: png(300, 500) });
    await page.waitForFunction(() => JUGADORES_FOTOS.Zeta === 'https://x.test/Zeta.jpg', null, { timeout: 10000 }).catch(() => {});
    const fotoZeta = red.cuerpos.filter(c => c.url.includes('cuentas-foto')).at(-1)?.cuerpo;
    const medidasZ = await page.evaluate(src => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = src; }), fotoZeta.imagen);
    check(fotoZeta?.nombre === 'Zeta' && medidasZ.join('×') === '300×300', 'cambiar foto: cuadrada (una pequeña no se agranda)', medidasZ.join('×'));
    check(await page.evaluate(() => JUGADORES_FOTOS.Zeta) === 'https://x.test/Zeta.jpg', 'y la foto nueva ya se usa');
    check((await page.$eval('[data-cuenta="Zeta"] [data-cuenta-salida]', e => e.textContent)) === 'Foto cambiada.', '«Foto cambiada.»');

    // Quitar a Zeta, con confirmación
    await page.click('[data-cuenta="Zeta"] [data-cuenta-quitar]');
    check((await page.$eval('[data-cuenta="Zeta"] [data-cuenta-salida]', e => e.textContent)).includes('¿Quitar la cuenta de Zeta?'), 'quitar pide confirmación');
    await page.click('[data-cuenta="Zeta"] [data-quitar-si]');
    await page.waitForFunction(() => !document.querySelector('[data-admin-usuarios] [data-cuenta="Zeta"]'), null, { timeout: 10000 }).catch(() => {});
    check(red.cuerpos.some(c => c.url.includes('sl_admin_quitar_cuenta') && c.cuerpo.nombre === 'Zeta'), 'se pide quitar a Zeta');
    check(await page.$('[data-admin-usuarios] [data-cuenta="Zeta"]') === null && await page.evaluate(h => JUGADORES_CODIGOS[h] ?? null, sha('codigo-zeta')) === null, 'Zeta desaparece y ya no puede entrar');
    check((await page.$eval('[data-salida-de="cuentas"]', e => e.textContent)) === 'Cuenta de Zeta quitada.', '«Cuenta de Zeta quitada.»');

    // El código en claro no sale del móvil nunca
    const todo = JSON.stringify(red.cuerpos.filter(c => !c.url.includes('slr_login'))).toLowerCase();
    check(!todo.includes('codigo-omega') && !todo.includes('nuevo-hugo'), 'ningún código en claro en lo que se envía (salvo el login de Rush, como siempre)');
    check(await page.evaluate(() => getSessionPlayer()) === 'Marcos', 'el admin sigue con su sesión');
  }

  for (const [n, v] of Object.entries({ A, B, C, D, E })) check(v.errores.length === 0, `sin errores de la página (${n})`, v.errores.join(' | '));
} finally {
  await navegador.close();
}
console.log(`\n${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
