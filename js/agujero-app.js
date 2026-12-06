/* ═══════════════════════════════════════════════
   SHITS LEAGUE — agujero-app.js
   La temporada «???» mientras es la próxima: en vez de la temporada, el agujero a
   pantalla completa (js/agujero.js), encima de todo salvo los modales. No cambia la
   temporada que se está viendo: al salir, todo sigue donde estaba.
   La fase la dice el ajuste «agujero» de Supabase (panel de admin). Los votos están
   en el Apps Script, que es quien sabe el recuento y no deja votar dos veces.
   · Con la votación abierta, el agujero es lo primero que se ve al abrir la app (y al
     volver a ella tras un buen rato), para todos. La X lo cierra.
   · «Entrar» mete la cámara en el agujero y monta la votación (js/votacion-t2.js):
     las condiciones y el voto o, si ya has votado, los resultados.
   Se entra por #agujero, con su entrada en el historial: la X y el botón atrás hacen lo
   mismo, y abren las notificaciones.
   · Modo prueba, solo para el admin: #agujero-prueba (o el botón del panel) abre la votación
     entera, pero el voto no sale del móvil: se simula, con resultados inventados. Nada se
     guarda ni se envía, ni cambia nada para los demás.
═══════════════════════════════════════════════ */

const AGUJERO_KEY = 'SL_AGUJERO';
const AGUJERO_DEFECTO = { fase: 'agujero', pregunta: '¿Temporada 2?', recuento: null };
const FASES_AGUJERO = ['agujero', 'votacion', 'cerrada'];
const AGUJERO_REAPERTURA_MS = 30 * 60000;   // tanto tiempo fuera cuenta como abrir la app otra vez

function leerAgujeroGuardado() {
  try { return { ...AGUJERO_DEFECTO, ...JSON.parse(localStorage.getItem(AGUJERO_KEY) || '{}') }; } catch { return { ...AGUJERO_DEFECTO }; }
}
let agujeroAjuste = leerAgujeroGuardado();   // { fase, pregunta, recuento }
let agujeroVoto = null;          // el tuyo: true/false, o null sin votar (o sin sesión)
let agujeroVista = null;         // { capa, raiz, control, firma, flujo, flujoRaiz }
let agujeroPedido = false;
let agujeroEntrando = false;     // la cámara entrando: no se repinta nada debajo
let agujeroCerradoAqui = false;  // lo ha cerrado en esta apertura de la app: no se le abre solo otra vez
let agujeroAbiertoSolo = false;  // lo ha abierto la app por la fase guardada (que puede ser vieja)
let agujeroTrasSalir = null;     // lo que queda por hacer cuando el historial haya vuelto atrás
let modulosAgujero = null;
let agujeroPrueba = false;       // el modo prueba del admin: nada se envía
let pruebaVoto = null;           // el voto simulado del modo prueba

const HASH_PRUEBA = '#agujero-prueba';
const esHashAgujero = h => h === '#agujero' || h === HASH_PRUEBA;
// Números inventados para el modo prueba, con el voto simulado sumado
const recuentoPrueba = () => ({
  si: 9 + (pruebaVoto === true ? 1 : 0),
  no: 4 + (pruebaVoto === false ? 1 : 0),
  votantes: 13 + (pruebaVoto === null ? 0 : 1),
  total: 18,
});

function guardarAgujero() {
  try { localStorage.setItem(AGUJERO_KEY, JSON.stringify(agujeroAjuste)); } catch { /* la próxima vez, del servidor */ }
}

// El agujero, la votación y sus animaciones: se cargan al abrirlo por primera vez
function cargarModulosAgujero() {
  modulosAgujero ??= Promise.all([import('./agujero.js'), import('./votacion-t2.js'), import('./votacion-t2-animaciones.js')])
    .then(([a, v, an]) => ({ montarAgujero: a.montarAgujero, votacion: v, animaciones: an.animaciones }))
    .catch(e => { modulosAgujero = null; throw e; });
  return modulosAgujero;
}

// La fase y la pregunta del servidor; false si no se ha podido saber
async function pedirAjusteAgujero(ms = 4000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const { url, key } = SUPABASE_PUBLICO;
    const r = await fetch(`${url}/rest/v1/ajustes?clave=eq.agujero&select=valor`, { headers: { apikey: key }, signal: c.signal });
    if (!r.ok) return false;
    const v = (await r.json())?.[0]?.valor;
    if (!FASES_AGUJERO.includes(v?.fase)) return false;
    agujeroAjuste = { ...agujeroAjuste, fase: v.fase, pregunta: v.pregunta || AGUJERO_DEFECTO.pregunta };
    guardarAgujero();
    return true;
  } catch { return false; } finally { clearTimeout(t); }
}

// Tu voto y el recuento anónimo (que el servidor solo da si ya has votado o con la votación cerrada)
async function leerEstadoAgujero() {
  if (agujeroPrueba) return { voto: pruebaVoto, recuento: pruebaVoto === null ? null : recuentoPrueba() };
  const r = await postScript({ action: 'agujeroEstado', codigo: getSessionCode() || '' });
  agujeroVoto = getSessionPlayer() && typeof r.voto === 'boolean' ? r.voto : null;
  agujeroAjuste.recuento = r.recuento ?? null;
  guardarAgujero();
  return { voto: agujeroVoto, recuento: agujeroAjuste.recuento };
}

// El voto, una sola vez. El servidor también lo comprueba: si ya había uno, error con yaVotado
async function votarAgujero(si) {
  if (agujeroPrueba) {
    if (pruebaVoto !== null) throw Object.assign(new Error('Ya has votado. Tu voto es definitivo.'), { yaVotado: true });
    await new Promise(r => setTimeout(r, 600));   // como si fuera al servidor, sin ir
    pruebaVoto = si;
    return { voto: si, recuento: recuentoPrueba() };
  }
  try {
    const r = await postScript({ action: 'votarAgujero', codigo: getSessionCode(), voto: si });
    agujeroVoto = r.voto;
    agujeroAjuste.recuento = r.recuento ?? null;
    guardarAgujero();
    return { voto: r.voto, recuento: agujeroAjuste.recuento };
  } catch (e) {
    throw Object.assign(new Error(e.message), { yaVotado: !!e.respuesta?.yaVotado });
  }
}

function opcionesAgujero(votacion) {
  const { pregunta, recuento } = agujeroAjuste;
  const fase = agujeroPrueba ? 'votacion' : agujeroAjuste.fase;
  const t = temporadaAgujero();
  return {
    fase,
    pregunta: escaparApp(agujeroPrueba ? '¿Temporada 2?' : pregunta),
    sesion: !!getSessionPlayer(),
    votado: (agujeroPrueba ? pruebaVoto : agujeroVoto) !== null,
    resultadoHtml: fase === 'cerrada' && recuento ? votacion.htmlResultados(recuento, { final: true }) : '',
    beta: !!t && puedeAbrirTemporada(t),
    onLogin: () => openSessionModal(),
    onPasar: entrarEnVotacion,
    onEntrar: () => { const id = temporadaAgujero()?.id; volverDelAgujero(() => { if (id) switchSeason(id); }); },
  };
}
// Lo que obliga a montarlo otra vez
const firmaAgujero = o => JSON.stringify([o.fase, o.pregunta, o.sesion, o.votado, o.resultadoHtml, o.beta]);

async function pintarAgujero() {
  const m = await cargarModulosAgujero();
  if (!agujeroPedido || !agujeroVista || agujeroVista.flujo || agujeroEntrando) return;
  const o = opcionesAgujero(m.votacion);
  agujeroVista.control?.destruir();
  agujeroVista.control = m.montarAgujero(agujeroVista.raiz, o);
  agujeroVista.firma = firmaAgujero(o);
}

// El estado real: al abrirlo, al volver a primer plano y al cambiar de sesión
async function actualizarAgujero() {
  if (!agujeroPedido) return;
  await pedirAjusteAgujero();
  if (!agujeroPedido) return;
  if (!temporadaAgujero()) { cerrarAgujero(); return; }   // ya ha empezado
  // Abierto por una fase guardada que ya no es la de votar
  if (agujeroAbiertoSolo && !agujeroPrueba && agujeroAjuste.fase !== 'votacion') { agujeroAbiertoSolo = false; salirDelAgujero(); return; }
  if (agujeroPrueba || agujeroAjuste.fase !== 'agujero') {
    try { await leerEstadoAgujero(); } catch (e) { console.warn('[agujero] No se ha podido leer el estado:', e.message); }
  }
  if (!agujeroPedido || !agujeroVista || agujeroVista.flujo || agujeroEntrando) return;
  const m = await cargarModulosAgujero().catch(() => null);
  if (m && agujeroVista && agujeroVista.firma !== firmaAgujero(opcionesAgujero(m.votacion))) await pintarAgujero();
}

// «Entrar»: la cámara se mete en el agujero y, dentro, la votación (o los resultados si ya has votado)
async function entrarEnVotacion() {
  if (!agujeroVista || agujeroVista.flujo || agujeroEntrando) return;
  agujeroEntrando = true;
  try {
    const m = await cargarModulosAgujero();
    const estado = leerEstadoAgujero().catch(() => null);   // a la vez que la animación
    await m.animaciones.entrar(agujeroVista.control);
    await estado;
    if (!agujeroVista) return;
    const flujoRaiz = document.createElement('div');
    agujeroVista.capa.insertBefore(flujoRaiz, agujeroVista.capa.querySelector('.agujero-cerrar'));
    agujeroVista.flujoRaiz = flujoRaiz;
    agujeroVista.flujo = m.votacion.montarVotacion(flujoRaiz, {
      voto: agujeroPrueba ? pruebaVoto : agujeroVoto,
      recuento: agujeroPrueba ? (pruebaVoto === null ? null : recuentoPrueba()) : agujeroAjuste.recuento,
      onVotar: votarAgujero,
      leerEstado: leerEstadoAgujero,
    });
  } catch (e) {
    console.warn('[agujero] No se ha podido entrar:', e.message);
    avisoApp('No se ha podido abrir la votación. Inténtalo otra vez.');
    if (agujeroVista && !agujeroVista.flujo) { agujeroEntrando = false; await pintarAgujero().catch(() => {}); }
  } finally {
    agujeroEntrando = false;
  }
}

function mostrarAgujero() {
  if (!temporadaAgujero()) {
    if (esHashAgujero(location.hash)) history.replaceState(history.state, '', `#${STATE.activeTab}`);
    return;
  }
  agujeroPedido = true;
  if (agujeroVista) return;
  // El modo prueba, solo para el admin; para los demás, #agujero-prueba es el agujero de siempre
  agujeroPrueba = location.hash === HASH_PRUEBA && esAdminLiga();
  pruebaVoto = null;
  const capa = document.createElement('div');
  capa.className = 'agujero-capa';
  capa.innerHTML = `<div class="agujero-raiz"></div>
    <button class="agujero-cerrar" type="button" aria-label="Cerrar">${icono('cerrar')}</button>
    ${agujeroPrueba ? '<div class="agujero-modo-prueba">Modo prueba · no cuenta</div>' : ''}`;
  document.body.appendChild(capa);
  capa.querySelector('.agujero-cerrar').addEventListener('click', salirDelAgujero);
  agujeroVista = { capa, raiz: capa.querySelector('.agujero-raiz'), control: null, firma: '', flujo: null, flujoRaiz: null };
  pintarAgujero().catch(e => console.warn('[agujero] No se ha podido montar:', e.message));
  actualizarAgujero();
}

// Lo para todo (animación, sonido, votación). Lo que estaba debajo sigue igual
function cerrarAgujero() {
  agujeroPedido = false;
  agujeroCerradoAqui = true;
  agujeroAbiertoSolo = false;
  agujeroVista?.flujo?.destruir();
  agujeroVista?.control?.destruir();
  agujeroVista?.capa.remove();
  agujeroVista = null;
  agujeroPrueba = false;
  pruebaVoto = null;
  if (esHashAgujero(location.hash)) history.replaceState(history.state, '', `#${STATE.activeTab}`);
}

// La X: fuera del agujero, a la app normal en la temporada en curso
function salirDelAgujero() {
  const aLaEnCurso = () => { if (STATE.season !== temporadaEnCursoId) switchSeason(temporadaEnCursoId, { elegida: false }); };
  if (esHashAgujero(location.hash)) volverDelAgujero(aLaEnCurso);
  else { cerrarAgujero(); aLaEnCurso(); }   // el historial ya no está en el agujero
}

// Desde el selector o al abrir la app: con entrada en el historial, para que el botón atrás lo cierre
function abrirAgujero(hash = '#agujero') {
  if (location.hash !== hash) history.pushState(history.state, '', hash);
  mostrarAgujero();
}

// Como el botón atrás. Lo cierra alCambiarHistorial, abajo
function volverDelAgujero(despues = null) {
  agujeroTrasSalir = despues;
  history.back();
}

// popstate y hashchange: con cualquiera de los dos (la app puede haber cambiado el hash del agujero)
function alCambiarHistorial() {
  if (esHashAgujero(location.hash)) { if (!agujeroPedido) mostrarAgujero(); return; }
  if (!agujeroPedido) return;
  const despues = agujeroTrasSalir;
  agujeroTrasSalir = null;
  cerrarAgujero();
  despues?.();
}

// Con la votación abierta, el agujero sale solo. deGuardada: por la fase de la última vez
function abrirSiVotacion(deGuardada = false) {
  if (agujeroPedido || agujeroCerradoAqui || agujeroAjuste.fase !== 'votacion' || !temporadaAgujero()) return;
  agujeroAbiertoSolo = deGuardada;
  abrirAgujero();
}

function initAgujero() {
  window.addEventListener('hashchange', alCambiarHistorial);
  window.addEventListener('popstate', alCambiarHistorial);
  let ocultaDesde = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { ocultaDesde = Date.now(); return; }
    const reapertura = ocultaDesde && Date.now() - ocultaDesde >= AGUJERO_REAPERTURA_MS;
    ocultaDesde = 0;
    if (reapertura && !agujeroPedido) {
      agujeroCerradoAqui = false;
      pedirAjusteAgujero().then(() => abrirSiVotacion());
    }
    actualizarAgujero();
  });
  // Abierta directamente en el agujero (una notificación): debajo, la app, para poder volver
  if (esHashAgujero(location.hash)) {
    const hash = location.hash;
    history.replaceState(history.state, '', `#${STATE.activeTab}`);
    abrirAgujero(hash);
  } else {
    abrirSiVotacion(true);
  }
  // Y la fase del servidor: si se acaba de abrir la votación, también sale
  pedirAjusteAgujero().then(() => abrirSiVotacion());
}
