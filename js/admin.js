/* ═══════════════════════════════════════════════
   SHITS LEAGUE — admin.js (el portal de admin, admin.html)
   Página aparte de la app, pensada para el ordenador (en el móvil, las secciones van en
   pestañas arriba). Cuatro secciones:
   · Temporada: la votación de la Temporada 2 (fases, recuento con nombres, modo prueba) y el
     pistoletazo.
   · Partidos: fechas propuestas y partidos jugados, en la hoja (js/admin-partidos.js).
   · Usuarios: las cuentas (js/cuentas.js).
   · Notificaciones: enviar una, los próximos avisos automáticos, los últimos enviados, quién
     tiene la app y el diagnóstico de este dispositivo.
   Aquí solo se enseña: cada acción la comprueba el servidor. Supabase, con tu sesión de Rush
   (usuarios.es_admin o el modo pruebas de la liga); el Apps Script, con tu código (HUELLAS_ADMIN).
═══════════════════════════════════════════════ */

// Lo que la app tiene y aquí no: postScript (sheets.js) manda la temporada que se ve
var STATE = { season: temporadaEnCursoId };
const escaparApp = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const esAdminLiga = () => AJUSTES_LIGA.admins.includes(getSessionPlayer());
const ES_LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

function avisoApp(texto, tipo = 'error') {
  const el = document.querySelector('[data-pa-aviso]');
  el.textContent = texto;
  el.className = `pa-aviso pa-aviso--${tipo}`;
  el.hidden = false;
  clearTimeout(avisoApp.t);
  avisoApp.t = setTimeout(() => { el.hidden = true; }, 4000);
}

/* ── El servidor ─────────────────────────────────────────────────────────── */
async function rpcPortal(funcion, args) {
  const { url, key } = SUPABASE_PUBLICO;
  const r = await fetch(`${url}/rest/v1/rpc/${funcion}`, {
    method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  });
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(datos?.message || `Error en ${funcion}`), { status: r.status, code: datos?.code });
  return datos;
}

// Una sesión de Rush con tu código (como hace la app), para las acciones de Supabase
let tokenPortal = null;
const mismoNombre = (a, b) => (a || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  === (b || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
async function tokenAdmin() {
  if (tokenPortal) return tokenPortal;
  const codigo = getSessionCode();
  const r = codigo ? await rpcPortal('slr_login', { codigo }).catch(() => null) : null;
  if (!r?.token || !mismoNombre(r.usuario?.nombre, getSessionPlayer())) {
    throw new Error('No se ha podido abrir tu sesión. Vuelve a entrar en la app con tu código.');
  }
  return (tokenPortal = r.token);
}
// Una acción con la sesión; si ha caducado, se abre otra y se repite una vez
async function conSesion(accion) {
  try { return await accion(await tokenAdmin()); } catch (e) {
    if (e.code !== '28000') throw e;
    tokenPortal = null;
    return accion(await tokenAdmin());
  }
}
async function ligaPrincipal(token) {
  const yo = await rpcPortal('slr_yo', { token });
  const liga = (ES_LOCAL && yo.ligas?.find(l => l.es_prueba)) || yo.liga_principal;
  if (!liga) throw new Error('No hay liga');
  return liga;
}
const script = datos => postScript({ codigo: getSessionCode(), ...datos });

// Lo que usa js/cuentas.js (en la app lo da rush-panel.js) y js/push.js (en la app, instalar-app.js)
async function rushReautenticar() { try { await tokenAdmin(); return 'ok'; } catch { return 'perdida'; } }
const rushToken = () => tokenPortal;
const rushRpc = rpcPortal;
function renderSessionButton() { pintarQuien(); }
function appCambioPush() { if (seccionActual === 'notificaciones') pintarDiagnostico(); }
function pintarPerfilAdmin() { if (seccionActual === 'notificaciones') pintarDiagnostico(); }

/* ── El esqueleto ────────────────────────────────────────────────────────── */
const SECCIONES = [
  { id: 'temporada', titulo: 'Temporada' },
  { id: 'partidos', titulo: 'Partidos' },
  { id: 'usuarios', titulo: 'Usuarios' },
  { id: 'notificaciones', titulo: 'Notificaciones' },
];
const SECCION_KEY = 'SL_PORTAL_SECCION';
let seccionActual = null;

const tarjeta = (titulo, cuerpo, extra = '') => `<section class="pa-tarjeta"${extra}><h2>${titulo}</h2>${cuerpo}</section>`;
const nota = texto => `<p class="pa-nota">${texto}</p>`;
const salida = id => `<div class="pa-salida" data-pa-salida="${id}"></div>`;
const salidaDe = id => document.querySelector(`[data-pa-salida="${id}"]`);

function pintarQuien() {
  const el = document.querySelector('[data-pa-quien]');
  if (el) el.textContent = getSessionPlayer() ? `Sesión: ${getSessionPlayer()}` : '';
}

function ir(id) {
  if (!SECCIONES.some(s => s.id === id)) id = 'temporada';
  seccionActual = id;
  try { localStorage.setItem(SECCION_KEY, id); } catch { /* sin persistencia */ }
  history.replaceState(null, '', `#${id}`);
  document.querySelectorAll('[data-pa-ir]').forEach(b => b.setAttribute('aria-current', b.dataset.paIr === id ? 'page' : 'false'));
  const main = document.querySelector('[data-pa-main]');
  main.innerHTML = `<h1 class="pa-h1">${SECCIONES.find(s => s.id === id).titulo}</h1>${PINTAR[id].html()}`;
  PINTAR[id].despues?.();
}

/* ── Temporada ───────────────────────────────────────────────────────────── */
const FASES = {
  agujero: { boton: 'Solo agujero', estado: 'Solo agujero', linea: 'Se ve el agujero, pero nadie puede votar.',
    pregunta: '¿Volver a solo agujero?', detalle: 'Nadie podrá votar. Los votos ya hechos se quedan.' },
  votacion: { boton: 'Abrir votación', estado: 'Votación abierta', linea: 'Todos ven el agujero al abrir la app y pueden votar. Se envía la notificación.',
    pregunta: '¿Abrir la votación?', detalle: 'Todos verán el agujero al abrir la app y podrán votar. Se envía la notificación a todos.' },
  cerrada: { boton: 'Cerrar y mostrar resultado', estado: 'Votación cerrada', linea: 'Nadie más puede votar y todos ven el resultado.',
    pregunta: '¿Cerrar la votación?', detalle: 'Nadie más podrá votar y todos verán el resultado.' },
};
let faseActual = null;   // la del servidor
const nombreTemporada = t => `temporada ${t.id.replace('-', '/')}`;

async function leerFase() {
  try {
    const { url, key } = SUPABASE_PUBLICO;
    const r = await fetch(`${url}/rest/v1/ajustes?clave=eq.agujero&select=valor`, { headers: { apikey: key } });
    faseActual = r.ok ? (await r.json())?.[0]?.valor?.fase ?? null : null;
  } catch { faseActual = null; }
}

function htmlVotacion() {
  if (!temporadaAgujero()) return nota('La temporada «???» ya ha empezado: no hay votación.');
  const estado = faseActual ? FASES[faseActual]?.estado ?? faseActual : 'Leyendo…';
  return `<p class="pa-estado">Ahora: <b data-pa-fase>${escaparApp(estado)}</b></p>
    <div class="pa-opciones">${Object.entries(FASES).map(([fase, f]) => `
      <div class="pa-opcion">
        <button class="pa-boton${fase === 'votacion' ? ' pa-boton--principal' : ''}" type="button" data-pa-fase-pedir="${fase}"${fase === faseActual ? ' disabled' : ''}>${f.boton}</button>
        ${nota(f.linea)}
      </div>`).join('')}
    </div>
    ${salida('fase')}
    <div class="pa-fila">
      <a class="pa-boton" href="./#agujero-prueba">Probar la votación (no cuenta)</a>
      ${nota('Abre la app con el flujo entero; el voto no se envía.')}
    </div>`;
}

function htmlPistoletazo() {
  const proxima = temporadaProxima(), anterior = temporadaAnteriorAlCurso();
  if (!proxima && !(anterior && !anterior.imagenes)) return nota('No hay ninguna temporada que empezar.');
  return `${proxima ? `<div class="pa-opcion">
      <button class="pa-boton pa-boton--principal" type="button" data-pa-temporada="empezar">Empezar la ${nombreTemporada(proxima)}</button>
      ${nota(`La ${nombreTemporada(proxima)} pasa a ser la de todos y Rush se abre a todo el mundo. El agujero desaparece. Se puede deshacer.`)}
    </div>` : ''}
    ${anterior && !anterior.imagenes ? `<div class="pa-opcion">
      <button class="pa-boton" type="button" data-pa-temporada="deshacer">Deshacer: volver a la ${nombreTemporada(anterior)}</button>
      ${nota(`Vuelve a ser la de todos la ${nombreTemporada(anterior)}, y Rush, solo para los beta.`)}
    </div>` : ''}
    ${salida('pistoletazo')}`;
}

let recuentoTimer = 0;
async function pintarRecuento() {
  const caja = document.querySelector('[data-pa-recuento]');
  if (!caja) return;
  if (!temporadaAgujero()) { caja.innerHTML = nota('Sin votación.'); return; }
  try {
    const r = await script({ action: 'agujeroRecuento' });
    const fila = (clase, titulo, nombres) => `<tr class="${clase}"><th>${titulo}</th><td class="pa-num">${nombres.length}</td><td>${nombres.map(escaparApp).join(', ') || '—'}</td></tr>`;
    caja.innerHTML = `<table class="pa-tabla"><tbody>
      ${fila('es-si', 'SÍ', r.si)}${fila('es-no', 'NO', r.no)}${fila('es-falta', 'Faltan por votar', r.faltan)}
    </tbody></table>`;
  } catch (e) {
    caja.textContent = e.message;
  }
}

async function cambiarFase(fase) {
  const s = salidaDe('fase');
  s.textContent = 'Un momento…';
  try {
    await conSesion(async token => {
      const liga = await ligaPrincipal(token);
      await rpcPortal('slr_admin_agujero', { token, liga_id: liga.id, fase, pregunta: '¿Temporada 2?' });
    });
    faseActual = fase;
    let texto = `Hecho: ${FASES[fase].estado.toLowerCase()}.`;
    if (fase === 'votacion') {
      // La notificación la envía el script, una sola vez. Si ahora no puede, la siguiente pasada de los avisos
      try {
        const r = await script({ action: 'avisarAgujero' });
        texto += r.enviado ? ' Notificación enviada a todos.' : ' La notificación ya se había enviado.';
      } catch { texto += ' La notificación saldrá con la siguiente pasada de los avisos.'; }
    }
    ir('temporada');
    salidaDe('fase').textContent = texto;
  } catch (e) {
    s.textContent = e.message;
  }
}

async function pistoletazo(accion) {
  const empezar = accion === 'empezar';
  const t = empezar ? temporadaProxima() : temporadaAnteriorAlCurso();
  const s = salidaDe('pistoletazo');
  s.textContent = 'Un momento…';
  try {
    await conSesion(async token => {
      const liga = await ligaPrincipal(token);
      await rpcPortal('slr_admin_empezar_temporada', { token, liga_id: liga.id, temporada: t.id, rush_publico: empezar });
    });
    guardarTemporadaEnCurso(t.id);
    STATE.season = t.id;
    ir('temporada');
    salidaDe('pistoletazo').textContent = empezar ? `La ${nombreTemporada(t)} ha empezado.` : `De vuelta en la ${nombreTemporada(t)}.`;
  } catch (e) {
    s.textContent = e.message;
  }
}

/* ── Notificaciones ──────────────────────────────────────────────────────── */
function htmlEnviar() {
  return `<form class="pa-form" data-pa-enviar>
      <label>Título <input type="text" name="titulo" maxlength="80" required autocomplete="off"></label>
      <label>Texto <span class="pa-opcional">(opcional)</span><textarea name="texto" maxlength="300" rows="3"></textarea></label>
      <fieldset class="pa-radios"><legend>A quién</legend>
        <label><input type="radio" name="a" value="yo" checked> Solo a mí <span class="pa-opcional">(para probar)</span></label>
        <label><input type="radio" name="a" value="todos"> A todos</label>
      </fieldset>
      <button class="pa-boton pa-boton--principal" type="submit">Enviar</button>
      ${nota('Con el icono de la app. Al tocarla, abre la app en Inicio.')}
    </form>
    ${salida('enviar')}`;
}

// La vista previa, como la verá cada uno
function htmlVistaPrevia(titulo, texto) {
  return `<div class="pa-previa">
      <img src="assets/icon-192.png" alt="" width="40" height="40">
      <div><b>${escaparApp(texto ? titulo : 'Shits League')}</b><span>${escaparApp(texto || titulo)}</span></div>
    </div>`;
}

async function enviarNotificacion(form, confirmado = false) {
  const titulo = form.titulo.value.trim(), texto = form.texto.value.trim(), a = form.a.value;
  const s = salidaDe('enviar');
  if (!titulo) { s.textContent = 'Falta el título.'; return; }
  if (a === 'todos' && !confirmado) {
    s.innerHTML = `<div class="pa-confirmar"><p><b>¿Enviar a todos?</b> Así la verán:</p>${htmlVistaPrevia(titulo, texto)}
      <div class="pa-acciones"><button class="pa-boton pa-boton--principal" type="button" data-pa-enviar-si>Enviar a todos</button>
      <button class="pa-boton" type="button" data-pa-cancelar="enviar">Cancelar</button></div></div>`;
    return;
  }
  s.textContent = 'Enviando…';
  try {
    const r = await script({ action: 'enviarNotificacionAdmin', titulo, texto, a });
    s.textContent = r.mensaje;
    if (a === 'todos') form.reset();
    pintarUltimos();
  } catch (e) {
    s.textContent = e.message;
  }
}

async function pintarProximos() {
  const caja = document.querySelector('[data-pa-proximos]');
  if (!caja) return;
  caja.textContent = 'Mirando…';
  try {
    const r = await script({ action: 'simulacroAvisos' });
    const cabeza = `<p class="pa-nota">Temporada ${escaparApp(r.temporada)} · calendario: ${escaparApp(r.calendario)}${r.noche ? ' · es de noche: lo que no es urgente espera a las 9:00' : ''}</p>`;
    if (r.primeraVez) { caja.innerHTML = `${cabeza}<p>Es la primera pasada de la temporada: solo apuntará lo que ya hay, sin enviar nada.</p>`; return; }
    if (!r.avisos.length) { caja.innerHTML = `${cabeza}<p>En la próxima pasada no saldría nada.</p>`; return; }
    caja.innerHTML = `${cabeza}<table class="pa-tabla"><thead><tr><th>Aviso</th><th>A quién</th><th></th></tr></thead><tbody>
      ${r.avisos.map(x => `<tr><td>${x.titulo ? `<b>${escaparApp(x.titulo)}</b> · ` : ''}${escaparApp(x.cuerpo)}</td>
        <td>${x.a === 'todos' ? 'Todos' : escaparApp(x.a.join(', '))}</td><td>${x.espera ? 'Espera a las 9:00' : ''}</td></tr>`).join('')}
    </tbody></table>`;
  } catch (e) {
    caja.textContent = e.message;
  }
}

async function pintarUltimos() {
  const caja = document.querySelector('[data-pa-ultimos]');
  if (!caja) return;
  try {
    const { avisos } = await script({ action: 'ultimosAvisos' });
    caja.innerHTML = !avisos.length ? nota('Aún no hay ninguno apuntado (se apuntan desde este cambio).')
      : `<table class="pa-tabla"><thead><tr><th>Fecha</th><th>Aviso</th><th>A quién</th></tr></thead><tbody>
        ${avisos.map(x => `<tr><td class="pa-fecha">${escaparApp(x.fecha)}</td>
          <td>${x.titulo && x.titulo !== 'Shits League' ? `<b>${escaparApp(x.titulo)}</b> · ` : ''}${escaparApp(x.cuerpo)}</td>
          <td>${x.a === 'todos' ? 'Todos' : escaparApp(x.a.join(', '))}</td></tr>`).join('')}
      </tbody></table>`;
  } catch (e) {
    caja.textContent = e.message;
  }
}

async function pintarDispositivos() {
  const caja = document.querySelector('[data-pa-dispositivos]');
  if (!caja) return;
  caja.textContent = 'Mirando…';
  try {
    const { usuarios } = await script({ action: 'listaDispositivos' });
    caja.innerHTML = `<table class="pa-tabla"><thead><tr><th>Cuenta</th><th>App</th><th>Notificaciones</th><th>Última vez</th></tr></thead><tbody>
      ${usuarios.map(u => {
        const sinDatos = u.notificaciones === 'sin datos';
        const clase = sinDatos ? 'es-gris' : u.notificaciones === 'activadas' ? '' : 'es-mal';
        return `<tr class="${clase}"><th>${escaparApp(u.nombre)}</th>
          <td>${sinDatos ? '—' : u.instalada ? 'Instalada' : 'Sin instalar'}</td>
          <td>${sinDatos ? 'Sin datos (no ha entrado desde el cambio)' : escaparApp(u.notificaciones)}</td>
          <td class="pa-fecha">${escaparApp(u.ultima || '—')}</td></tr>`;
      }).join('')}
    </tbody></table>`;
  } catch (e) {
    caja.textContent = e.message;
  }
}

async function pintarDiagnostico() {
  const caja = document.querySelector('[data-pa-diagnostico]');
  if (!caja) return;
  const d = await pushDiagnostico();
  const fila = (nombre, valor) => `<tr><th>${nombre}</th><td>${escaparApp(valor)}</td></tr>`;
  if (!document.contains(caja)) return;
  caja.innerHTML = `<table class="pa-tabla pa-tabla--datos"><tbody>
    ${fila('Notification.permission', d.permiso)}
    ${fila('App instalada (standalone)', d.standalone ? 'sí' : 'no')}
    ${fila('OneSignal cargado', d.onesignal ? 'sí' : 'no')}
    ${fila('optedIn', d.optedIn)}
    ${fila('PushSubscription.id', d.id)}
    ${fila('Token', d.token ? 'sí' : 'no')}
    ${fila('external_id', d.externalId)}
    ${fila('Suscripción del navegador', d.navegador)}
    ${fila('Service workers', d.workers.join('\n') || 'ninguno')}
    ${fila('Último error de la reparación', d.error)}
  </tbody></table>`;
}

/* ── Las secciones ───────────────────────────────────────────────────────── */
const PINTAR = {
  temporada: {
    html: () => tarjeta('Votación de la Temporada 2', htmlVotacion())
      + tarjeta('Recuento en vivo', `${nota('Con nombres: solo lo ves tú. Se actualiza solo cada 15 segundos.')}<div data-pa-recuento>Mirando…</div>`)
      + tarjeta('Pistoletazo', htmlPistoletazo()),
    despues: () => {
      pintarRecuento();
      clearInterval(recuentoTimer);
      recuentoTimer = setInterval(() => { if (seccionActual === 'temporada' && !document.hidden) pintarRecuento(); }, 15000);
      leerFase().then(() => {
        if (seccionActual !== 'temporada') return;
        const tarjetaVot = document.querySelector('.pa-tarjeta');
        if (tarjetaVot && !document.querySelector('[data-pa-salida="fase"]')?.textContent) tarjetaVot.innerHTML = `<h2>Votación de la Temporada 2</h2>${htmlVotacion()}`;
      });
    },
  },
  partidos: SECCION_PARTIDOS,
  usuarios: {
    html: () => tarjeta('Cuentas', `${nota('Quién puede entrar en la app. El código no se guarda nunca: solo su huella.')}<div data-admin-usuarios></div>`),
    despues: () => { pintarUsuariosAdmin(); pedirCuentas().then(l => { if (l && seccionActual === 'usuarios') pintarUsuariosAdmin(); }); },
  },
  notificaciones: {
    html: () => tarjeta('Enviar notificación', htmlEnviar())
      + tarjeta('Próximos avisos automáticos', `${nota('Los avisos del calendario se envían en pasadas cada 15 minutos. Aquí ves lo que saldrá en la próxima pasada, todavía sin enviar.')}
          <button class="pa-boton" type="button" data-pa-proximos-ver>Actualizar</button><div data-pa-proximos></div>`)
      + tarjeta('Últimos avisos enviados', `${nota('Los 10 últimos, automáticos o enviados desde aquí.')}<div data-pa-ultimos>Mirando…</div>`)
      + tarjeta('Quién tiene la app y las notificaciones', `<button class="pa-boton" type="button" data-pa-dispositivos-ver>Actualizar</button><div data-pa-dispositivos></div>`)
      + tarjeta('Notificación de prueba', `<button class="pa-boton" type="button" data-pa-prueba>Enviarme una notificación de prueba</button>${salida('prueba')}`)
      + tarjeta('Este dispositivo', `<button class="pa-boton" type="button" data-pa-reparar>Reparar notificaciones</button>
          ${nota('Reinicia OneSignal en este dispositivo (recarga la página). Úsalo si las notificaciones no llegan.')}${salida('reparar')}
          <details class="pa-detalles"><summary>Diagnóstico</summary><div data-pa-diagnostico>Mirando…</div></details>`),
    despues: () => { pintarProximos(); pintarUltimos(); pintarDispositivos(); pintarDiagnostico(); },
  },
};

/* ── Arranque ────────────────────────────────────────────────────────────── */
function bloquear(mensaje) {
  document.querySelector('[data-pa]').innerHTML = `<div class="pa-bloqueo"><h1 class="pa-h1">Portal de admin</h1><p>${mensaje}</p>
    <a class="pa-boton pa-boton--principal" href="./#inicio">Ir a la app</a></div>`;
}

function initPortal() {
  pintarQuien();
  if (!getSessionPlayer() || !getSessionCode()) { bloquear('Entra en la app con tu código y vuelve aquí desde tu perfil.'); return; }
  if (!esAdminLiga()) { bloquear('Solo para admins.'); return; }
  document.querySelector('[data-pa-menu]').innerHTML = SECCIONES.map(s => `<button type="button" data-pa-ir="${s.id}">${s.titulo}</button>`).join('');
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-pa-ir]');
    if (b) { ir(b.dataset.paIr); return; }
    const pedir = e.target.closest('[data-pa-fase-pedir]');
    if (pedir) {
      const f = FASES[pedir.dataset.paFasePedir];
      salidaDe('fase').innerHTML = `<div class="pa-confirmar"><p><b>${f.pregunta}</b> ${f.detalle}</p>
        <div class="pa-acciones"><button class="pa-boton pa-boton--principal" type="button" data-pa-fase-si="${pedir.dataset.paFasePedir}">${f.boton}</button>
        <button class="pa-boton" type="button" data-pa-cancelar="fase">Cancelar</button></div></div>`;
      return;
    }
    const faseSi = e.target.closest('[data-pa-fase-si]');
    if (faseSi) { faseSi.disabled = true; cambiarFase(faseSi.dataset.paFaseSi); return; }
    const temporada = e.target.closest('[data-pa-temporada]');
    if (temporada) {
      const empezar = temporada.dataset.paTemporada === 'empezar';
      const t = empezar ? temporadaProxima() : temporadaAnteriorAlCurso();
      salidaDe('pistoletazo').innerHTML = `<div class="pa-confirmar"><p><b>${empezar ? `¿Empezar la ${nombreTemporada(t)}?` : `¿Volver a la ${nombreTemporada(t)}?`}</b>
        ${empezar ? 'Pasa a ser la de todos y Rush se abre a todo el mundo. La anterior queda de archivo.' : 'Vuelve a ser la de todos y Rush, solo para los beta.'}</p>
        <div class="pa-acciones"><button class="pa-boton pa-boton--principal" type="button" data-pa-temporada-si="${temporada.dataset.paTemporada}">${empezar ? 'Empezar la temporada' : 'Deshacer'}</button>
        <button class="pa-boton" type="button" data-pa-cancelar="pistoletazo">Cancelar</button></div></div>`;
      return;
    }
    const temporadaSi = e.target.closest('[data-pa-temporada-si]');
    if (temporadaSi) { temporadaSi.disabled = true; pistoletazo(temporadaSi.dataset.paTemporadaSi); return; }
    const cancelar = e.target.closest('[data-pa-cancelar]');
    if (cancelar) { salidaDe(cancelar.dataset.paCancelar).innerHTML = ''; return; }
    if (e.target.closest('[data-pa-enviar-si]')) { e.target.disabled = true; enviarNotificacion(document.querySelector('[data-pa-enviar]'), true); return; }
    if (e.target.closest('[data-pa-proximos-ver]')) { pintarProximos(); return; }
    if (e.target.closest('[data-pa-dispositivos-ver]')) { pintarDispositivos(); return; }
    if (e.target.closest('[data-pa-prueba]')) {
      const s = salidaDe('prueba');
      s.textContent = 'Enviando…';
      script({ action: 'notificacionPrueba' }).then(r => { s.textContent = r.mensaje; pintarUltimos(); }, err => { s.textContent = err.message; });
      return;
    }
    if (e.target.closest('[data-pa-reparar]')) { salidaDe('reparar').textContent = 'Reparando…'; pushReiniciar(); }
  });
  document.addEventListener('submit', e => {
    if (!e.target.matches('[data-pa-enviar]')) return;
    e.preventDefault();
    enviarNotificacion(e.target);
  });
  initCuentas();
  initPartidos();
  initPush();
  pedirCuentas();
  let inicial = location.hash.slice(1);
  if (!inicial) { try { inicial = localStorage.getItem(SECCION_KEY) || ''; } catch { /* sin almacenamiento */ } }
  ir(inicial);
}

initPortal();
