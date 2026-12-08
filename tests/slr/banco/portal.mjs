// Prueba en el navegador del portal de admin (admin.html) y de quién puede entrar.
//   node tests/slr/banco/portal.mjs   (servidor en http://localhost:3000)
// El Apps Script es el de verdad (apps-script/votos.gs) en gas-falso.mjs; Supabase, de mentira.
// Nada toca la hoja, OneSignal ni Supabase de verdad.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { crearGas, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from '../gas-falso.mjs';

let ok = 0, mal = 0;
const check = (c, que, det = '') => { c ? ok++ : mal++; console.log(`${c ? '  ✔' : '  ✖'} ${que}${!c && det ? ` → ${det}` : ''}`); };
const sha = t => createHash('sha256').update(t).digest('hex');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (cuerpo, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(cuerpo) });
const URL_APP = 'http://localhost:3000/';
const TODOS_PERMISOS = ['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush'];

const gas = crearGas({ Jugadores: [CAB_JUGADORES], Jornadas: [CAB_JORNADAS], Votaciones: [CAB_VOTACIONES], MVPs: [CAB_MVPS] }, { enCurso: '24-26' });
gas.fijarAgujero({ fase: 'agujero', pregunta: '¿Temporada 2?' });
// Los permisos, en Supabase (sl_cuentas): Marcos todos, Ana solo Partidos, Hugo ninguno. El Apps Script lee la misma lista
const TODOS = ['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush'];
const CUENTAS = [{ nombre: 'Marcos', huella: sha('codigo-marcos'), foto: '', permisos: [...TODOS] },
  { nombre: 'Hugo', huella: sha('codigo-hugo'), foto: '', permisos: [] }, { nombre: 'Ana', huella: sha('codigo-ana'), foto: '', permisos: ['partidos'] }];
gas.fijarCuentas(CUENTAS);
const cuentaDeToken = t => CUENTAS.find(c => `tok-${c.nombre}` === t);
const conPermiso = (t, p) => cuentaDeToken(t)?.permisos.includes(p);
const red = { rpc: [] };

async function abrir(navegador, { jugador = null, codigo = null, ancho = 1280, alto = 860, ruta = 'admin.html' } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: ancho, height: alto }, serviceWorkers: 'block' });
  await ctx.addInitScript(([j, c]) => {
    if (window !== window.top || sessionStorage.getItem('__listo')) return;
    sessionStorage.setItem('__listo', '1');
    if (j) { localStorage.setItem('SESSION_PLAYER', j); localStorage.setItem('SESSION_CODE', c); }
  }, [jugador, codigo]);
  await ctx.route('**/sheets.googleapis.com/**', r => r.fulfill({ status: 400, contentType: 'application/json', headers: CORS, body: '{}' }));
  for (const sitio of ['**/www.googleapis.com/**', '**/res.cloudinary.com/**', '**/onesignal.com/**', '**/*youtube*.com/**', '**/i.ytimg.com/**']) await ctx.route(sitio, r => r.abort());
  await ctx.route('**/*.supabase.co/**', r => {
    const req = r.request(), url = req.url();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const cuerpo = req.postData() ? JSON.parse(req.postData()) : null;
    if (url.includes('/rpc/')) red.rpc.push({ fn: url.split('/rpc/')[1], cuerpo });
    if (url.includes('rpc/sl_cuentas')) return r.fulfill(json(CUENTAS));
    if (url.includes('rpc/slr_login')) {
      const quien = CUENTAS.find(c => c.huella === sha(String(cuerpo.codigo).trim().toLowerCase()));
      return quien ? r.fulfill(json({ tiene_acceso: true, token: `tok-${quien.nombre}`, usuario: { nombre: quien.nombre } })) : r.fulfill(json({ message: 'Código incorrecto' }, 403));
    }
    if (url.includes('rpc/slr_yo')) return r.fulfill(json({ liga_principal: { id: 'liga-1' }, ligas: [] }));
    if (url.includes('rpc/sl_admin_permisos')) {
      // Como el servidor: permiso de Usuarios y siempre queda alguien con él
      if (!conPermiso(cuerpo.token, 'usuarios')) return r.fulfill(json({ message: 'No tienes permiso para esto (usuarios)', code: '42501' }, 403));
      const c = CUENTAS.find(x => x.nombre === cuerpo.nombre);
      if (!cuerpo.permisos.includes('usuarios') && !CUENTAS.some(x => x !== c && x.permisos.includes('usuarios'))) {
        return r.fulfill(json({ message: 'Tiene que quedar al menos una cuenta con el permiso de Usuarios', code: 'P0001' }, 400));
      }
      c.permisos = [...new Set(cuerpo.permisos)].sort();
      return r.fulfill(json(CUENTAS));
    }
    if (url.includes('rpc/slr_admin_agujero')) {
      // Como el servidor: con el permiso de Temporada
      if (!conPermiso(cuerpo.token, 'temporada')) return r.fulfill(json({ message: 'No tienes permiso para esto (temporada)', code: '42501' }, 403));
      gas.fijarAgujero({ fase: cuerpo.fase, pregunta: cuerpo.pregunta });
      return r.fulfill(json({ fase: cuerpo.fase, pregunta: cuerpo.pregunta }));
    }
    if (url.includes('clave=eq.agujero')) return r.fulfill(json([{ valor: gas.estado.agujero }]));
    if (url.includes('clave=eq.temporada_en_curso')) return r.fulfill(json([{ valor: '24-26' }]));
    return r.abort();
  });
  await ctx.route('**/script.google.com/**', r => r.fulfill(json(gas.post(r.request().postData()))));
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await page.goto(URL_APP + ruta, { waitUntil: 'load' });
  return { ctx, page, errores };
}
const texto = (page, sel) => page.$eval(sel, e => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);
const esperar = (page, sel, valor, ms = 10000) => page.waitForFunction(([s, v]) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim().includes(v), [sel, valor], { timeout: ms }).then(() => true, () => false);
const paginas = [];

const navegador = await chromium.launch();
try {
  console.log('\n== En la app: el perfil');
  {
    const A = await abrir(navegador, { jugador: 'Marcos', codigo: 'codigo-marcos', ancho: 390, ruta: '' });
    paginas.push(['app Marcos', A]);
    const { page } = A;
    await page.waitForSelector('#sessionBtn.session-btn--logged');
    await page.click('#sessionBtn');
    await page.waitForSelector('#sessionModal.open');
    check(await page.$('#sessionAdmin:not([hidden]) a[href="admin.html"][data-portal-admin]') !== null, 'el admin ve «Portal de admin» en su perfil');
    check(await page.$('#sessionAdmin [data-admin-seccion]') === null, 'y ya no el panel dentro del perfil');
    await page.click('[data-portal-admin]');
    await page.waitForURL('**/admin.html', { timeout: 10000 }).catch(() => {});
    // (el servidor local quita el .html; GitHub Pages, no)
    check(/\/admin(\.html)?(#.*)?$/.test(page.url()) && await page.$('[data-pa-ir]') !== null, 'el botón lleva al portal', page.url());
    const B = await abrir(navegador, { jugador: 'Hugo', codigo: 'codigo-hugo', ancho: 390, ruta: '' });
    paginas.push(['app Hugo', B]);
    await B.page.waitForSelector('#sessionBtn.session-btn--logged');
    await B.page.click('#sessionBtn');
    await B.page.waitForSelector('#sessionModal.open');
    check(await B.page.$eval('#sessionAdmin', e => e.hidden), 'un jugador no lo ve');
  }

  console.log('\n== Quién puede entrar en el portal');
  {
    const S = await abrir(navegador);
    paginas.push(['sin sesión', S]);
    check((await texto(S.page, '.pa-bloqueo')).includes('Entra en la app con tu código'), 'sin sesión: «Entra en la app con tu código…»');
    const H = await abrir(navegador, { jugador: 'Hugo', codigo: 'codigo-hugo' });
    paginas.push(['portal Hugo', H]);
    check(await esperar(H.page, '.pa-bloqueo', 'No tienes ningún permiso de admin'), 'un jugador sin permisos: «No tienes ningún permiso de admin»', await texto(H.page, '.pa-bloqueo'));
    check(await H.page.$('[data-pa-ir]') === null, 'sin secciones');
    // Aunque se salte la página, el servidor no le deja
    const r = await H.page.evaluate(() => postScript({ action: 'enviarNotificacionAdmin', codigo: getSessionCode(), titulo: 'x', a: 'todos' }).then(() => 'enviada', e => e.message));
    check(r === 'No tienes permiso para esto', 'y el Apps Script rechaza su envío', r);
    const s = await H.page.evaluate(() => fetch(`${SUPABASE_PUBLICO.url}/rest/v1/rpc/slr_admin_agujero`, { method: 'POST', headers: { apikey: SUPABASE_PUBLICO.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'tok-Hugo', liga_id: 'liga-1', fase: 'votacion', pregunta: 'x' }) }).then(r => r.status));
    check(s === 403 && gas.estado.agujero.fase === 'agujero', 'y Supabase, su cambio de fase');
  }

  console.log('\n== Solo con el permiso de Partidos');
  {
    const A = await abrir(navegador, { jugador: 'Ana', codigo: 'codigo-ana', ruta: 'admin.html#usuarios' });
    paginas.push(['portal Ana', A]);
    await A.page.waitForSelector('[data-pa-ir]');
    const menu = await A.page.$$eval('[data-pa-ir]', b => b.map(x => x.textContent));
    check(menu.join() === 'Partidos,Estado del sistema', 've solo Partidos (y el estado del sistema)', menu.join());
    check(A.page.url().endsWith('#partidos') && await A.page.$('[data-pp-form]') !== null, 'pedir #usuarios la lleva a Partidos', A.page.url());
    check(await esperar(A.page, '[data-pp-lista]', 'Aún no hay ninguno'), 'y Partidos funciona con su permiso');
    const r = await A.page.evaluate(() => postScript({ action: 'enviarNotificacionAdmin', codigo: getSessionCode(), titulo: 'x', a: 'todos' }).then(() => 'enviada', e => e.message));
    check(r === 'No tienes permiso para esto', 'el Apps Script no le deja enviar notificaciones', r);
    const s = await A.page.evaluate(p => fetch(`${SUPABASE_PUBLICO.url}/rest/v1/rpc/sl_admin_permisos`, { method: 'POST', headers: { apikey: SUPABASE_PUBLICO.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'tok-Ana', nombre: 'Ana', permisos: p }) }).then(r => r.status).catch(() => 0), TODOS_PERMISOS);
    check(s === 403, 'ni darse permisos en Supabase', String(s));
    const B = await abrir(navegador, { jugador: 'Ana', codigo: 'codigo-ana', ancho: 390, ruta: '' });
    paginas.push(['app Ana', B]);
    await B.page.waitForSelector('#sessionBtn.session-btn--logged');
    await B.page.click('#sessionBtn');
    await B.page.waitForSelector('#sessionModal.open');
    check(await B.page.waitForFunction(() => !document.getElementById('sessionAdmin').hidden, null, { timeout: 8000 }).then(() => true, () => false), 'en la app, con un permiso, ve «Portal de admin» en el perfil');
  }

  console.log('\n== El portal, en el ordenador');
  const P = await abrir(navegador, { jugador: 'Marcos', codigo: 'codigo-marcos' });
  paginas.push(['portal Marcos', P]);
  {
    const { page } = P;
    const menu = await page.$$eval('[data-pa-ir]', b => b.map(x => x.textContent));
    check(menu.join() === 'Temporada,Partidos,Usuarios,Notificaciones,Estado del sistema', 'con todos los permisos: las cinco secciones', menu.join());
    const lados = await page.evaluate(() => { const m = document.querySelector('.pa-menu').getBoundingClientRect(), p = document.querySelector('.pa-main').getBoundingClientRect(); return m.right <= p.left + 1; });
    check(lados, 'en el ordenador, la barra lateral a la izquierda');

    // Temporada
    check(await esperar(page, '[data-pa-fase]', 'Solo agujero'), 'Temporada: el estado actual, «Solo agujero»', await texto(page, '[data-pa-fase]'));
    check(await page.$eval('[data-pa-fase-pedir="agujero"]', b => b.disabled), 'el botón de la fase actual, desactivado');
    check(await esperar(page, '[data-pa-recuento]', 'Faltan por votar'), 'el recuento con nombres');
    check(await page.$('a[href="./#agujero-prueba"]') !== null, 'el modo prueba');
    check(await page.$('[data-pa-temporada="empezar"]') !== null, 'el pistoletazo, aparte');
    await page.click('[data-pa-fase-pedir="votacion"]');
    check((await texto(page, '[data-pa-salida="fase"]')).includes('¿Abrir la votación?'), 'abrir la votación pide confirmación');
    check(gas.estado.agujero.fase === 'agujero', 'sin confirmar, nada cambia');
    const antes = gas.envios.length;
    await page.click('[data-pa-fase-si="votacion"]');
    check(await esperar(page, '[data-pa-salida="fase"]', 'Notificación enviada a todos'), 'confirmada: «Hecho… Notificación enviada a todos.»', await texto(page, '[data-pa-salida="fase"]'));
    const cambio = red.rpc.filter(x => x.fn === 'slr_admin_agujero').at(-1)?.cuerpo;
    check(cambio?.token === 'tok-Marcos' && cambio?.liga_id === 'liga-1' && cambio?.fase === 'votacion', 'con la sesión de admin y la liga', JSON.stringify(cambio));
    check(gas.envios.slice(antes).some(e => e.contents.es === 'Algo se mueve en el vacío…'), 'la notificación de la votación, enviada');
    check(await esperar(page, '[data-pa-fase]', 'Votación abierta'), 'y el estado: «Votación abierta»');

    // Usuarios
    await page.click('[data-pa-ir="usuarios"]');
    await page.waitForSelector('[data-admin-usuarios] [data-cuenta]');
    check((await page.$$eval('[data-admin-usuarios] [data-cuenta]', l => l.map(x => x.dataset.cuenta))).join() === 'Marcos,Hugo,Ana', 'Usuarios: la lista de cuentas');
    check(await page.$('[data-nueva-crear]') !== null, 'y el formulario para añadir');
    const marcadas = nombre => page.$$eval(`[data-cuenta="${nombre}"] [data-cuenta-permiso]:checked`, l => l.map(x => x.value).join());
    check(await marcadas('Marcos') === TODOS.join() && await marcadas('Ana') === 'partidos' && await marcadas('Hugo') === '', 'cada cuenta con sus casillas de permiso');
    await page.check('[data-cuenta="Hugo"] [data-cuenta-permiso][value="notificaciones"]');
    check(await esperar(page, '[data-cuenta="Hugo"] [data-cuenta-salida]', 'Permisos de Hugo: Notificaciones'), 'marcar una casilla lo guarda', await texto(page, '[data-cuenta="Hugo"] [data-cuenta-salida]'));
    const pedido = red.rpc.filter(x => x.fn === 'sl_admin_permisos').at(-1)?.cuerpo;
    check(pedido?.token === 'tok-Marcos' && pedido?.nombre === 'Hugo' && pedido?.permisos.join() === 'notificaciones', 'con tu sesión y los permisos de esa fila', JSON.stringify(pedido));
    check(gas.votar({ action: 'ultimosAvisos', codigo: 'codigo-hugo' }).ok === true, 'y el Apps Script ya le deja (Notificaciones)');
    await page.uncheck('[data-cuenta="Marcos"] [data-cuenta-permiso][value="usuarios"]');
    check(await esperar(page, '[data-cuenta="Marcos"] [data-cuenta-salida]', 'Tiene que quedar al menos una cuenta con el permiso de Usuarios'), 'quitar Usuarios al último que lo tiene: no', await texto(page, '[data-cuenta="Marcos"] [data-cuenta-salida]'));
    check(await page.$eval('[data-cuenta="Marcos"] [data-cuenta-permiso][value="usuarios"]', x => x.checked) && CUENTAS[0].permisos.includes('usuarios'), 'y la casilla vuelve a estar marcada');

    // Notificaciones
    await page.click('[data-pa-ir="notificaciones"]');
    check((await texto(page, '.pa-main')).includes('Los avisos del calendario se envían en pasadas cada 15 minutos. Aquí ves lo que saldrá en la próxima pasada, todavía sin enviar.'), '«Próximos avisos automáticos» con su explicación');
    check(await esperar(page, '[data-pa-proximos]', 'Temporada 24-26'), 'y lo que saldría');
    check(await page.waitForFunction(n => document.querySelectorAll('[data-pa-dispositivos] tbody tr').length === n, CUENTAS.length, { timeout: 10000 }).then(() => true, () => false), 'quién tiene la app: todas las cuentas');

    await page.fill('[data-pa-enviar] [name="titulo"]', 'Prueba del portal');
    await page.fill('[data-pa-enviar] [name="texto"]', 'Solo para mí');
    await page.click('[data-pa-enviar] button[type="submit"]');
    check(await esperar(page, '[data-pa-salida="enviar"]', 'Enviada a ti'), 'enviar «Solo a mí»: «Enviada a ti»', await texto(page, '[data-pa-salida="enviar"]'));
    const yo = gas.envios.at(-1);
    check(JSON.stringify(yo.include_aliases?.external_id) === '["Marcos"]' && yo.headings.es === 'Prueba del portal' && yo.web_url.endsWith('#inicio') && yo.chrome_web_icon.endsWith('icon-192.png'), 'solo a ti, con el título, el icono y abriendo Inicio');

    const n = gas.envios.length;
    await page.fill('[data-pa-enviar] [name="titulo"]', 'Partido el viernes');
    await page.fill('[data-pa-enviar] [name="texto"]', 'A las 21:00');
    await page.check('[data-pa-enviar] [name="a"][value="todos"]');
    await page.click('[data-pa-enviar] button[type="submit"]');
    check((await texto(page, '.pa-previa b')) === 'Partido el viernes' && (await texto(page, '.pa-previa span')) === 'A las 21:00', 'a todos: primero la vista previa');
    check(gas.envios.length === n, 'sin confirmar, no se envía');
    await page.click('[data-pa-cancelar="enviar"]');
    check(gas.envios.length === n && (await texto(page, '[data-pa-salida="enviar"]')) === '', 'cancelar no envía');
    await page.click('[data-pa-enviar] button[type="submit"]');
    await page.click('[data-pa-enviar-si]');
    check(await esperar(page, '[data-pa-salida="enviar"]', 'Enviada a todos'), 'confirmado: «Enviada a todos»');
    check(gas.envios.length === n + 1 && gas.envios.at(-1).included_segments?.length > 0, 'a todos, una sola vez');
    check(await page.waitForFunction(() => document.querySelector('[data-pa-ultimos] tbody tr td:nth-child(2)')?.textContent.includes('Partido el viernes'), null, { timeout: 10000 }).then(() => true, () => false), '«Últimos avisos enviados»: el último, arriba');
    const filas = await page.$$eval('[data-pa-ultimos] tbody tr', l => l.length);
    check(filas === 3, 'con fecha, título y a quién (la de la votación, la tuya y la de todos)', String(filas));
    await page.click('[data-pa-prueba]');
    check(await esperar(page, '[data-pa-salida="prueba"]', 'Enviada'), 'la notificación de prueba');
    check(await page.$('[data-pa-reparar]') !== null && await page.$('[data-pa-diagnostico]') !== null, 'este dispositivo: reparar y diagnóstico');
  }

  console.log('\n== El portal, en el móvil');
  const M = await abrir(navegador, { jugador: 'Marcos', codigo: 'codigo-marcos', ancho: 390, alto: 844 });
  paginas.push(['portal móvil', M]);
  {
    const { page } = M;
    await page.waitForSelector('[data-pa-ir]');
    const arriba = await page.evaluate(() => { const m = document.querySelector('.pa-menu').getBoundingClientRect(), p = document.querySelector('.pa-main').getBoundingClientRect(); return m.bottom <= p.top + 1 && m.width > 300; });
    check(arriba, 'en el móvil, las secciones en pestañas arriba');
    for (const s of ['temporada', 'usuarios', 'notificaciones']) {
      await page.click(`[data-pa-ir="${s}"]`);
      await page.waitForTimeout(1500);
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${s}: sin scroll lateral`);
    }
  }

  for (const [n, v] of paginas) check(v.errores.length === 0, `sin errores de la página (${n})`, v.errores.join(' | '));
} finally {
  await navegador.close();
}
console.log(`\n${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
