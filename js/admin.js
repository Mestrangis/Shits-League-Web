/* ═══════════════════════════════════════════════
   SHITS LEAGUE — admin.js (el portal de admin, admin.html)
   Página aparte de la app, pensada para el ordenador (en el móvil, las secciones van en
   pestañas arriba). Cada sección, solo con su permiso (usuarios.permisos en Supabase):
   · Temporada: la votación de la Temporada 2 (fases, recuento con nombres, modo prueba), la
     etapa en curso (24/26, En llamas o la temporada nueva), lo que se cambia de En llamas (la
     frase, los días y las pestañas) y crear la hoja de una temporada nueva.
   · Cartas: las cartas de la etapa con tema (js/admin-cartas.js; el dibujo, js/carta.js).
   · Partidos: fechas propuestas y partidos jugados, en la hoja (js/admin-partidos.js).
   · Usuarios: las cuentas y sus permisos (js/cuentas.js).
   · Notificaciones: enviar una, los próximos avisos automáticos, los últimos enviados, quién
     tiene la app y el diagnóstico de este dispositivo.
   · Estado del sistema (con cualquier permiso): semáforos, solo lectura.
   Aquí solo se enseña: cada acción la comprueba el servidor con el permiso de su sección.
   Supabase, con tu sesión de Rush; el Apps Script, con la huella de tu código.
═══════════════════════════════════════════════ */

// Lo que la app tiene y aquí no: postScript (sheets.js) manda la temporada que se ve
var STATE = { season: temporadaEnCursoId };
const escaparApp = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const esAdminLiga = () => tienePermiso();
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
// permiso: el de usuarios.permisos que hace falta ('': cualquiera)
const SECCIONES = [
  { id: 'temporada', titulo: 'Temporada', permiso: 'temporada' },
  { id: 'cartas', titulo: 'Cartas', permiso: 'temporada' },
  { id: 'partidos', titulo: 'Partidos', permiso: 'partidos' },
  { id: 'usuarios', titulo: 'Usuarios', permiso: 'usuarios' },
  { id: 'notificaciones', titulo: 'Notificaciones', permiso: 'notificaciones' },
  { id: 'estado', titulo: 'Estado del sistema', permiso: '' },
];
const seccionesVisibles = () => SECCIONES.filter(s => tienePermiso(s.permiso));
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
  const visibles = seccionesVisibles();
  if (!visibles.length) return;
  if (seccionActual === 'cartas' && !dejarCarta()) return;   // con cambios sin guardar, pregunta
  if (!visibles.some(s => s.id === id)) id = visibles[0].id;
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
const nombreTemporada = t => (t.tema ? `etapa ${t.etiqueta}` : `temporada ${t.id.replace('-', '/')}`);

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

// Las que pueden ser la de todos, de la más vieja a la más nueva
const etapas = () => TEMPORADAS.filter(t => !t.imagenes).reverse();
const nombreEtapa = t => (t.id === TEMPORADA_AGUJERO && !/\d/.test(t.etiqueta) ? 'Temporada nueva' : t.corta);

function htmlEtapa() {
  return `${nota('La que ve todo el mundo al abrir la app. Se puede cambiar y volver atrás cuando quieras.')}
    <div class="pa-acciones">${etapas().map(t => {
      const actual = t.id === temporadaEnCursoId;
      return `<button class="pa-boton${actual ? ' pa-boton--principal' : ''}" type="button" data-pa-etapa="${t.id}" aria-pressed="${actual}"${actual || !t.hoja ? ' disabled' : ''}>${escaparApp(nombreEtapa(t))}${actual ? ' (ahora)' : t.hoja ? '' : ' (sin hoja)'}</button>`;
    }).join('')}</div>
    ${salida('etapa')}`;
}
// Qué pasa al elegirla, para la confirmación
function efectoEtapa(t) {
  const i = x => TEMPORADAS.indexOf(x), curso = temporadaPorId(temporadaEnCursoId);
  return [
    `La ${nombreTemporada(t)} pasa a ser la de todos.`,
    i(t) < i(curso) ? `La ${nombreTemporada(curso)} queda de archivo: se ve entera, pero no se vota nada.` : '',
    t.rush ? 'Rush se abre a todo el mundo.' : 'Rush no se abre: solo para los beta.',
    t.id === TEMPORADA_AGUJERO ? 'El agujero desaparece.' : temporadaAgujero() && t.tema ? 'El agujero ya no sale solo: se entra desde «???» en el selector.' : '',
  ].filter(Boolean).join(' ');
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

async function cambiarEtapa(id) {
  const t = temporadaPorId(id);
  const s = salidaDe('etapa');
  s.textContent = 'Un momento…';
  try {
    await conSesion(async token => {
      const liga = await ligaPrincipal(token);
      // Rush se abre a todos solo si la temporada lo tiene (rush: true en ajustes.js)
      await rpcPortal('slr_admin_empezar_temporada', { token, liga_id: liga.id, temporada: t.id, rush_publico: t.rush === true });
    });
    guardarTemporadaEnCurso(t.id);
    STATE.season = t.id;
    ir('temporada');
    salidaDe('etapa').textContent = `Hecho: ahora es la ${nombreTemporada(t)}.`;
  } catch (e) {
    s.textContent = e.message;
  }
}

/* ── En llamas: lo que se cambia sin tocar el código ─────────────────────── */
// La etapa con tema que está en curso o por empezar (de archivo ya no se cambia nada)
const etapaConTema = () => TEMPORADAS.find(t => t.tema && t.hoja && modoTemporada(t) !== 'archivo') ?? null;
const scriptEtapa = datos => script({ temporada: etapaConTema()?.id, ...datos });
const VER_ETAPA = [['ver_clasificacion', 'Clasificación'], ['ver_goleadores', 'Goleadores'], ['ver_asistentes', 'Asistentes'], ['ver_mvp', 'MVP']];

async function pintarAjustesEtapa() {
  const caja = document.querySelector('[data-pa-ajustes-etapa]');
  if (!caja) return;
  try {
    const { ajustes: a } = await scriptEtapa({ action: 'etapaAdmin' });
    caja.innerHTML = `<form class="pa-form" data-pa-form-etapa>
        <label>Tu frase <span class="pa-opcional">(pequeña, debajo del estado; vacía, no sale)</span><input type="text" name="frase" maxlength="120" value="${escaparApp(a.frase)}" autocomplete="off"></label>
        <label>Arde con el partido más cercano a estos días o menos <input type="number" name="dias_arde" min="1" max="365" value="${escaparApp(a.dias_arde)}" required></label>
        <label>Se apaga hasta estos días <span class="pa-opcional">(con más, quedan brasas)</span><input type="number" name="dias_apaga" min="1" max="365" value="${escaparApp(a.dias_apaga)}" required></label>
        <fieldset class="pa-radios"><legend>Pestañas encendidas <span class="pa-opcional">(Inicio, Resumen y Plantilla, siempre)</span></legend>
          ${VER_ETAPA.map(([k, titulo]) => `<label><input type="checkbox" name="${k}"${/^s[ií]$/i.test(a[k]) ? ' checked' : ''}> ${titulo}</label>`).join('')}
        </fieldset>
        <fieldset class="pa-radios"><legend>Amistosos <span class="pa-opcional">(en la clasificación y los puntos no cuentan nunca)</span></legend>
          <label><input type="checkbox" name="cuentan_amistosos"${/^s[ií]$/i.test(a.cuentan_amistosos) ? ' checked' : ''}> Suman en la ficha del jugador, Goleadores y Asistentes</label>
        </fieldset>
        <fieldset class="pa-radios"><legend>Resultado del partido</legend>
          <label><input type="checkbox" name="cartas_resultado"${/^s[ií]$/i.test(a.cartas_resultado) ? ' checked' : ''}> Cartas de los goleadores en Inicio</label>
          <label><input type="checkbox" name="fuego_cartas"${/^s[ií]$/i.test(a.fuego_cartas) ? ' checked' : ''}> Fuego en las cartas de Plantilla</label>
        </fieldset>
        <button class="pa-boton pa-boton--principal" type="submit">Guardar</button>
      </form>
      <div class="pa-fila">
        <a class="pa-boton" href="./#resultado-prueba">Ver un resultado de prueba</a>
        ${nota('Abre la app con un resultado inventado en Inicio. Solo lo ves tú: no se guarda ni se avisa a nadie.')}
      </div>`;
  } catch (e) {
    caja.textContent = e.message;
  }
}

async function guardarAjustesDeEtapa(form) {
  const s = salidaDe('ajustes-etapa');
  const campo = n => form.elements.namedItem(n);
  s.textContent = 'Guardando…';
  try {
    const r = await scriptEtapa({ action: 'guardarAjustesEtapa', ajustes: { frase: campo('frase').value, dias_arde: campo('dias_arde').value, dias_apaga: campo('dias_apaga').value,
      ...Object.fromEntries([...VER_ETAPA, ['cuentan_amistosos'], ['cartas_resultado'], ['fuego_cartas']].map(([k]) => [k, campo(k).checked ? 'si' : 'no'])) } });
    s.textContent = r.mensaje;
  } catch (e) {
    s.textContent = e.message;
  }
}

// La siguiente a la más nueva: 26-27 → 27-28
function temporadaSiguiente() {
  const ids = TEMPORADAS.map(t => t.id).filter(id => /^\d{2}-\d{2}$/.test(id)).sort();
  const b = Number(ids.at(-1)?.slice(3) ?? 0);
  const dos = n => String(n % 100).padStart(2, '0');
  return { id: `${dos(b)}-${dos(b + 1)}`, nombre: `Temporada ${dos(b)}/${dos(b + 1)}` };
}

function htmlCrearHoja() {
  // Si hay una etapa en ajustes.js esperando su hoja, esa; si no, la siguiente temporada
  const sinHoja = etapas().find(t => t.tema && !t.hoja);
  const t = sinHoja ? { id: sinHoja.id, nombre: sinHoja.etiqueta } : temporadaSiguiente();
  return `${nota('Copia la hoja de la última temporada normal con las mismas pestañas y columnas, pero sin filas, y la comparte como «cualquiera con el enlace: lector» (así la lee la app). Luego solo hay que añadir una línea en ajustes.js. La de En llamas sale ya con sus jugadores y sus cartas.')}
    <form class="pa-form pa-form--fila" data-pa-crear-hoja>
      <label>Temporada <input type="text" name="id" value="${t.id}" pattern="\\d{2}-\\d{2}" required autocomplete="off"></label>
      <label>Nombre <input type="text" name="nombre" value="${t.nombre}" maxlength="40" required autocomplete="off"></label>
      <button class="pa-boton pa-boton--principal" type="submit">Crear hoja</button>
    </form>
    ${salida('crear-hoja')}`;
}

async function crearHoja(form) {
  const s = salidaDe('crear-hoja');
  const boton = form.querySelector('[type="submit"]');
  boton.disabled = true;
  s.textContent = 'Copiando la hoja… (puede tardar un poco)';
  try {
    const campo = n => form.elements.namedItem(n).value.trim();
    const r = await script({ action: 'crearHojaTemporada', id: campo('id'), nombre: campo('nombre') });
    s.innerHTML = `<div class="pa-confirmar pa-confirmar--ok">
        <p><b>Hoja creada</b> (copia de la ${escaparApp(r.base.replace('-', '/'))}, con ${r.pestanas.map(escaparApp).join(', ')}): <a href="${escaparApp(r.url)}" target="_blank" rel="noopener">abrirla</a></p>
        <p>ID: <code>${escaparApp(r.id)}</code></p>
        <p>Añade esta línea en <code>ajustes.js</code>, dentro de <code>temporadas: [</code>, ${temporadaPorId(campo('id')) ? 'en el sitio de la que ya hay con ese id' : 'la primera de la lista'}:</p>
        <pre class="pa-codigo" data-pa-linea>${escaparApp(r.linea)}</pre>
        <div class="pa-acciones"><button class="pa-boton" type="button" data-pa-copiar-linea>Copiar la línea</button></div>
      </div>`;
  } catch (e) {
    s.textContent = e.message;
  } finally {
    boton.disabled = false;
  }
}

/* ── Estado del sistema ──────────────────────────────────────────────────── */
// Cada semáforo: { nombre, color: 'verde' | 'ambar' | 'rojo' | 'gris', linea, hacer }
const preguntarWorker = (datos, ms = 3000) => new Promise(res => {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) { res(null); return; }
  const canal = new MessageChannel();
  const t = setTimeout(() => res(null), ms);
  canal.port1.onmessage = e => { clearTimeout(t); res(e.data); };
  sw.postMessage(datos, [canal.port2]);
});
const conTiempo = (promesa, ms = 8000) => Promise.race([promesa, new Promise((_, mal) => setTimeout(() => mal(new Error('No responde (más de 8 s)')), ms))]);

async function semaforos() {
  const [remota, local, supabase, gas] = await Promise.allSettled([
    conTiempo(fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : Promise.reject(new Error(`error ${r.status}`)))),
    preguntarWorker({ tipo: 'estado' }),
    conTiempo((async () => {
      const { url, key } = SUPABASE_PUBLICO;
      const inicio = performance.now();
      const r = await fetch(`${url}/rest/v1/ajustes?clave=eq.temporada_en_curso&select=valor`, { headers: { apikey: key }, cache: 'no-store' });
      if (!r.ok) throw new Error(`error ${r.status}`);
      return { temporada: (await r.json())?.[0]?.valor ?? null, ms: Math.round(performance.now() - inicio) };
    })()),
    conTiempo(script({ action: 'estadoSistema' }), 20000),
  ]);
  const lista = [];
  const poner = (nombre, color, linea, hacer = '') => lista.push({ nombre, color, linea, hacer });

  // Versión publicada frente a la de este dispositivo
  const v = remota.status === 'fulfilled' ? remota.value : null;
  const activa = local.status === 'fulfilled' ? local.value?.activa : null;
  if (!v) poner('Versión publicada', 'rojo', 'No se puede leer version.json.', 'Mira en GitHub → Actions si el último «Deploy static content to Pages» ha fallado; si es así, vuelve a lanzarlo.');
  else if (!activa) poner('Versión publicada', 'ambar', `Publicada: ${v.commit} (${v.fecha.slice(0, 16).replace('T', ' ')}). Este dispositivo no tiene la app guardada (sin service worker).`, 'Normal en el ordenador. En el móvil, abre la app una vez con conexión.');
  else if (activa.version === v.version) poner('Versión publicada', 'verde', `${v.commit} (${v.fecha.slice(0, 16).replace('T', ' ')}): la misma que tiene este dispositivo.`);
  else poner('Versión publicada', 'ambar', `Publicada: ${v.commit}; este dispositivo tiene ${activa.commit}.`, 'Recarga la app (se actualiza sola al abrirla); si no cambia, «Reparar la app» en el pie de Inicio.');

  // El Apps Script y lo que solo él ve
  const r = gas.status === 'fulfilled' ? gas.value : null;
  if (!r) {
    poner('Apps Script', 'rojo', `No responde: ${gas.reason?.message || 'error'}.`, 'Mira en GitHub → Actions el último «Publicar Apps Script». Si está bien, abre el editor del Apps Script → Ejecuciones para ver el error.');
  } else {
    poner('Apps Script', 'verde', 'Responde.');
    if (r.activador === true) poner('Activador de los avisos', 'verde', 'comprobarAvisos está instalado (cada 15 minutos).');
    else if (r.activador === false) poner('Activador de los avisos', 'rojo', 'No hay activador: no sale ningún aviso automático.', 'Abre el editor del Apps Script y ejecuta «instalarActivador» una vez.');
    else poner('Activador de los avisos', 'gris', 'No se ha podido comprobar.', 'Abre el editor del Apps Script → Activadores.');
    const m = r.minutosDesdePasada;
    if (m === null) poner('Última pasada de avisos', 'rojo', 'No consta ninguna.', 'Comprueba el activador. En el editor del Apps Script → Ejecuciones verás si da error.');
    else poner('Última pasada de avisos', m <= 20 ? 'verde' : m <= 60 ? 'ambar' : 'rojo', `${r.ultimaPasada} (hace ${m} min).`,
      m <= 20 ? '' : 'Debería ser cada 15 minutos: en el editor del Apps Script → Ejecuciones verás si comprobarAvisos falla.');
    const d = r.dispositivos;
    if (d.activos === null) poner('Notificaciones activas', 'gris', 'No se ha podido leer la pestaña Dispositivos.');
    else poner('Notificaciones activas', d.activos ? 'verde' : 'ambar', `${d.activos} de ${d.cuentas} cuentas las tienen activas en algún móvil (${d.conDatos} con datos).`,
      d.activos ? '' : 'Que cada uno abra la app instalada y active las notificaciones desde su perfil.');
  }

  // Supabase y la temporada en curso
  const sb = supabase.status === 'fulfilled' ? supabase.value : null;
  if (!sb) poner('Supabase', 'rojo', `No responde: ${supabase.reason?.message || 'error'}.`, 'Mira el panel de Supabase (¿proyecto pausado?) o status.supabase.com.');
  else poner('Supabase', sb.ms < 1500 ? 'verde' : 'ambar', `Responde en ${sb.ms} ms.`, sb.ms < 1500 ? '' : 'Va lento; si sigue así, mira status.supabase.com.');
  const id = sb?.temporada;
  if (!id) poner('Temporada en curso', 'rojo', 'No se sabe cuál es.', 'Comprueba Supabase; la temporada en curso se cambia en Temporada → «Etapa en curso».');
  else {
    const t = TEMPORADAS.find(x => x.id === id);
    const enWeb = !!t?.hoja, enScript = r ? r.hojaTemporada : null;
    const ok = enWeb && enScript !== false;
    poner('Temporada en curso', ok ? 'verde' : 'rojo', `${t?.etiqueta ?? id} (${id})${enWeb ? '' : ': sin hoja en ajustes.js'}${enScript === false ? ': el Apps Script no le encuentra hoja' : ''}.`,
      ok ? '' : 'Añade su hoja en ajustes.js (Temporada → «Crear hoja para una temporada nueva» te da la línea). El Apps Script la lee en 10 minutos.');
  }
  return lista;
}

const ICONO_SEMAFORO = { verde: '●', ambar: '●', rojo: '●', gris: '○' };
async function pintarEstado() {
  const caja = document.querySelector('[data-pa-estado]');
  if (!caja) return;
  caja.innerHTML = nota('Comprobando…');
  const lista = await semaforos();
  if (!document.contains(caja)) return;
  caja.innerHTML = `<ul class="pa-semaforos">${lista.map(x => `
      <li class="pa-semaforo pa-semaforo--${x.color}">
        <span class="pa-semaforo__luz" aria-hidden="true">${ICONO_SEMAFORO[x.color]}</span>
        <div><b>${escaparApp(x.nombre)}</b> <span>${escaparApp(x.linea)}</span>
          ${x.hacer ? `<p class="pa-semaforo__hacer">Qué hacer: ${escaparApp(x.hacer)}</p>` : ''}</div>
      </li>`).join('')}</ul>
    <p class="pa-nota">Comprobado a las ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.</p>`;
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
      + tarjeta('Etapa en curso', htmlEtapa())
      + (etapaConTema() ? tarjeta(escaparApp(etapaConTema().etiqueta), `<div data-pa-ajustes-etapa>Mirando…</div>${salida('ajustes-etapa')}`) : '')
      + tarjeta('Crear hoja para una temporada nueva', htmlCrearHoja()),
    despues: () => {
      pintarRecuento();
      pintarAjustesEtapa();
      clearInterval(recuentoTimer);
      recuentoTimer = setInterval(() => { if (seccionActual === 'temporada' && !document.hidden) pintarRecuento(); }, 15000);
      leerFase().then(() => {
        if (seccionActual !== 'temporada') return;
        const tarjetaVot = document.querySelector('.pa-tarjeta');
        if (tarjetaVot && !document.querySelector('[data-pa-salida="fase"]')?.textContent) tarjetaVot.innerHTML = `<h2>Votación de la Temporada 2</h2>${htmlVotacion()}`;
      });
    },
  },
  cartas: SECCION_CARTAS,
  partidos: SECCION_PARTIDOS,
  usuarios: {
    html: () => tarjeta('Cuentas', `${nota('Quién puede entrar en la app. El código no se guarda nunca: solo su huella.')}<div data-admin-usuarios></div>`),
    despues: () => { pintarUsuariosAdmin(); pedirCuentas().then(l => { if (l && seccionActual === 'usuarios') pintarUsuariosAdmin(); }); },
  },
  estado: {
    html: () => tarjeta('Estado del sistema', `${nota('Solo lectura. Verde: bien; ámbar: mirar; rojo: algo no funciona (con qué hacer).')}
        <button class="pa-boton" type="button" data-pa-estado-ver>Volver a comprobar</button><div data-pa-estado></div>`),
    despues: () => { pintarEstado(); },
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
function bloquear(mensaje, boton = true) {
  seccionActual = null;
  document.querySelector('[data-pa-menu]').hidden = true;
  document.querySelector('[data-pa-main]').innerHTML = `<div class="pa-bloqueo"><h1 class="pa-h1">Portal de admin</h1><p>${mensaje}</p>
    ${boton ? '<a class="pa-boton pa-boton--principal" href="./#inicio">Ir a la app</a>' : ''}</div>`;
}

// Qué se enseña según tus permisos. Se repite al llegar la lista de cuentas de Supabase y cuando
// cambian (también los tuyos desde Usuarios)
let cuentasDelServidor = false;
function decidirPortal() {
  pintarQuien();
  if (!getSessionPlayer() || !getSessionCode()) { bloquear('Entra en la app con tu código y vuelve aquí desde tu perfil.'); return; }
  if (!tienePermiso()) {
    if (!cuentasDelServidor) bloquear('Comprobando tus permisos…', false);
    else bloquear('No tienes ningún permiso de admin. Pídeselo a quien lleve los usuarios.');
    return;
  }
  const visibles = seccionesVisibles();
  const menu = document.querySelector('[data-pa-menu]');
  menu.hidden = false;
  menu.innerHTML = visibles.map(s => `<button type="button" data-pa-ir="${s.id}">${s.titulo}</button>`).join('');
  if (seccionActual && visibles.some(s => s.id === seccionActual)) {
    menu.querySelectorAll('[data-pa-ir]').forEach(b => b.setAttribute('aria-current', b.dataset.paIr === seccionActual ? 'page' : 'false'));
    return;
  }
  let inicial = location.hash.slice(1);
  if (!inicial) { try { inicial = localStorage.getItem(SECCION_KEY) || ''; } catch { /* sin almacenamiento */ } }
  ir(inicial);
}
function appCambioPermisos() { decidirPortal(); }

/* ── Claro, oscuro o el del sistema (guardado en este dispositivo) ───────── */
const TEMA_KEY = 'SL_PORTAL_TEMA';
function ponerTema(tema) {
  if (!['claro', 'oscuro', 'sistema'].includes(tema)) tema = 'sistema';
  document.documentElement.dataset.tema = tema;
  try { localStorage.setItem(TEMA_KEY, tema); } catch { /* sin persistencia */ }
  const sel = document.querySelector('[data-pa-tema]');
  if (sel) sel.value = tema;
}

function initPortal() {
  let tema = 'sistema';
  try { tema = localStorage.getItem(TEMA_KEY) || 'sistema'; } catch { /* sin almacenamiento */ }
  ponerTema(tema);
  document.querySelector('[data-pa-tema]')?.addEventListener('change', e => ponerTema(e.target.value));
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
    const etapa = e.target.closest('[data-pa-etapa]');
    if (etapa) {
      const t = temporadaPorId(etapa.dataset.paEtapa);
      salidaDe('etapa').innerHTML = `<div class="pa-confirmar"><p><b>¿Cambiar a la ${escaparApp(nombreTemporada(t))}?</b> ${escaparApp(efectoEtapa(t))}</p>
        <div class="pa-acciones"><button class="pa-boton pa-boton--principal" type="button" data-pa-etapa-si="${t.id}">Cambiar para todos</button>
        <button class="pa-boton" type="button" data-pa-cancelar="etapa">Cancelar</button></div></div>`;
      return;
    }
    const etapaSi = e.target.closest('[data-pa-etapa-si]');
    if (etapaSi) { etapaSi.disabled = true; cambiarEtapa(etapaSi.dataset.paEtapaSi); return; }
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
    if (e.target.closest('[data-pa-reparar]')) { salidaDe('reparar').textContent = 'Reparando…'; pushReiniciar(); return; }
    if (e.target.closest('[data-pa-estado-ver]')) { pintarEstado(); return; }
    if (e.target.closest('[data-pa-copiar-linea]')) {
      const linea = document.querySelector('[data-pa-linea]')?.textContent ?? '';
      navigator.clipboard?.writeText(linea).then(() => avisoApp('Línea copiada', 'ok'), () => avisoApp('No se ha podido copiar: selecciónala a mano.'));
    }
  });
  document.addEventListener('submit', e => {
    if (e.target.matches('[data-pa-enviar]')) { e.preventDefault(); enviarNotificacion(e.target); return; }
    if (e.target.matches('[data-pa-crear-hoja]')) { e.preventDefault(); crearHoja(e.target); return; }
    if (e.target.matches('[data-pa-form-etapa]')) { e.preventDefault(); guardarAjustesDeEtapa(e.target); }
  });
  initCuentas();
  initPartidos();
  initCartas();
  initPush();
  // Con lo guardado en el móvil, ya; con la lista de Supabase (permisos al día), otra vez
  cuentasDelServidor = false;
  decidirPortal();
  pedirCuentas().finally(() => { cuentasDelServidor = true; decidirPortal(); });
}

initPortal();
