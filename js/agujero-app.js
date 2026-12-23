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
   · Con En llamas en curso y la votación cerrada, dos botones: «Ir a En llamas» (la entrada de
     js/llamas.js, con este mismo agujero) y «Ver la votación» (el resultado, con vuelta).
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
let agujeroSinPedirlo = false;   // lo ha abierto la app, no el jugador
let agujeroAbiertoSolo = false;  // lo ha abierto la app por la fase guardada (que puede ser vieja)
let agujeroTrasSalir = null;     // lo que queda por hacer cuando el historial haya vuelto atrás
let agujeroSaliendo = false;     // la salida ya está decidida (confirmada, o la hace la app): sin preguntar
let agujeroHash = '#agujero';    // con el que se ha entrado (el modo prueba tiene el suyo)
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
    pintarBannerAgujero();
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
  if (agujeroVoto !== null) quitarVideoAgujero();   // a quien ya ha votado, no
  return { voto: agujeroVoto, recuento: agujeroAjuste.recuento };
}

/* ── El vídeo de la propuesta, en el agujero (ajustes.js → videoAgujero) ─────
   A los 2 s baja una píldora; a los 10 s se encoge a un botón redondo arriba a la derecha.
   Al tocarla, el vídeo encima, con el sonido del agujero suspendido. Solo en la pantalla del
   agujero (fases agujero y votación) y no a quien ya ha votado. */
const VIDEO_AGUJERO_A_LOS_MS = 2000;
const VIDEO_AGUJERO_MINI_MS = 10000;
const ICONO_PLAY_AGUJERO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.2-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6z"/></svg>';

function idVideoAgujero() {
  const v = AJUSTES_LIGA.mostrar.videoAgujero ? AJUSTES_LIGA.videoAgujero : null;
  return v ? ytId(v.url) : null;
}
const yaVotoAgujero = () => (agujeroPrueba ? pruebaVoto : agujeroVoto) !== null;

function programarVideoAgujero() {
  const vista = agujeroVista;
  if (!vista || !idVideoAgujero()) return;
  vista.video = { temporizadores: [setTimeout(() => mostrarVideoAgujero(vista), VIDEO_AGUJERO_A_LOS_MS)], pildora: null, ventana: null };
}

function mostrarVideoAgujero(vista) {
  if (vista !== agujeroVista || !vista.video || vista.flujo || agujeroEntrando) return;
  if (!['agujero', 'votacion'].includes(agujeroPrueba ? 'votacion' : agujeroAjuste.fase) || yaVotoAgujero()) return;
  const pildora = document.createElement('button');
  pildora.type = 'button';
  pildora.className = 'agujero-video';
  pildora.setAttribute('aria-label', 'Ver el vídeo de la propuesta');
  pildora.innerHTML = `<span class="agujero-video__play">${ICONO_PLAY_AGUJERO}</span>
    <span class="agujero-video__texto">${escaparApp(AJUSTES_LIGA.textos.videoAgujero)}</span>
    <i class="agujero-video__barra" aria-hidden="true"></i>`;
  pildora.addEventListener('click', () => abrirVideoAgujero(vista));
  vista.capa.appendChild(pildora);
  vista.video.pildora = pildora;
  requestAnimationFrame(() => requestAnimationFrame(() => pildora.classList.add('es-visible')));
  vista.video.temporizadores.push(setTimeout(() => pildora.classList.add('es-mini'), VIDEO_AGUJERO_MINI_MS));
}

function abrirVideoAgujero(vista) {
  const id = idVideoAgujero();
  if (!id || vista !== agujeroVista || vista.video?.ventana) return;
  const ventana = document.createElement('div');
  ventana.className = 'agujero-video-ventana';
  ventana.setAttribute('role', 'dialog');
  ventana.setAttribute('aria-modal', 'true');
  ventana.setAttribute('aria-label', 'Vídeo de la propuesta');
  ventana.innerHTML = `<div class="agujero-video-ventana__caja">
      <button class="agujero-video-ventana__cerrar" type="button" aria-label="Cerrar el vídeo">${icono('cerrar')}</button>
      <div class="agujero-video-ventana__marco">
        <iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1" title="Vídeo de la propuesta"
          allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
      </div>
      <a class="agujero-video-ventana__enlace" href="https://youtu.be/${id}" target="_blank" rel="noopener">Abrir en YouTube</a>
    </div>`;
  const cerrar = () => {
    ventana.remove();
    if (vista.video) vista.video.ventana = null;
    vista.control?.silenciar?.(false);
  };
  ventana.querySelector('.agujero-video-ventana__cerrar').addEventListener('click', cerrar);
  ventana.addEventListener('click', e => { if (e.target === ventana) cerrar(); });   // tocar fuera también cierra
  vista.capa.appendChild(ventana);
  vista.video.ventana = ventana;
  vista.control?.silenciar?.(true);
}

function quitarVideoAgujero() {
  const v = agujeroVista?.video;
  if (!v) return;
  v.temporizadores.forEach(clearTimeout);
  v.pildora?.remove();
  if (v.ventana) { v.ventana.remove(); agujeroVista.control?.silenciar?.(false); }
  agujeroVista.video = null;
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
  const dos = !agujeroPrueba && fase === 'cerrada' && temaEnCurso() === 'llamas';
  const viendo = !dos || !!agujeroVista?.verResultado;   // el resultado, o los dos botones
  return {
    fase,
    pregunta: escaparApp(agujeroPrueba ? '¿Temporada 2?' : pregunta),
    sesion: !!getSessionPlayer(),
    votado: (agujeroPrueba ? pruebaVoto : agujeroVoto) !== null,
    llamas: viendo ? '' : escaparApp(temporadaPorId(temporadaEnCursoId).etiqueta),
    volver: dos && viendo,
    resultadoHtml: fase !== 'cerrada' || !viendo ? '' : recuento ? votacion.htmlResultados(recuento, { final: true })
      : dos ? '<p class="vt-nota">Cargando el recuento…</p>' : '',
    onLlamas: irAEnLlamas,
    onVerVotacion: () => verResultadoAgujero(true),
    onVolver: () => verResultadoAgujero(false),
    beta: !!t && puedeAbrirTemporada(t),
    onLogin: () => openSessionModal(),
    onPasar: entrarEnVotacion,
    onEntrar: () => { const id = temporadaAgujero()?.id; volverDelAgujero(() => { if (id) switchSeason(id); }); },
  };
}
// Lo que obliga a montarlo otra vez
const firmaAgujero = o => JSON.stringify([o.fase, o.pregunta, o.sesion, o.votado, o.resultadoHtml, o.beta, o.llamas, o.volver]);

function verResultadoAgujero(si) {
  if (!agujeroVista || agujeroEntrando) return;
  agujeroVista.verResultado = si;
  pintarAgujero().catch(e => console.warn('[agujero]', e.message));
  if (si && !agujeroAjuste.recuento) actualizarAgujero();
}

// «Ir a En llamas»: este mismo agujero pasa a la entrada, que empieza ya; debajo, se sale a la etapa
function irAEnLlamas() {
  const vista = agujeroVista;
  if (!vista?.control || agujeroEntrando) return;
  agujeroEntrando = true;   // ya no se repinta
  entradaDesdeAgujero({
    agujero: { raiz: vista.raiz, control: vista.control },
    alTapar: () => { vista.control = null; salirDelAgujero(ponerInicioDebajo); },
    siFalla: () => salirDelAgujero(ponerInicioDebajo),
  });
}

async function pintarAgujero() {
  const m = await cargarModulosAgujero();
  if (!agujeroPedido || !agujeroVista || agujeroVista.flujo || agujeroEntrando) return;
  const o = opcionesAgujero(m.votacion);
  if (o.llamas) prepararEntradaLlamas();   // el vídeo y el sonido, por si pulsa «Ir a En llamas»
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
  quitarVideoAgujero();   // es de la pantalla del agujero, no de la votación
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
  moverLlamas();   // con el agujero encima, el fuego de En llamas se para
  if (agujeroVista) return;
  // El modo prueba, solo con el permiso de Temporada; para los demás, #agujero-prueba es el agujero de siempre
  agujeroPrueba = location.hash === HASH_PRUEBA && tienePermiso('temporada');
  agujeroHash = esHashAgujero(location.hash) ? location.hash : '#agujero';
  pruebaVoto = null;
  const capa = document.createElement('div');
  capa.className = 'agujero-capa';
  capa.innerHTML = `<div class="agujero-raiz"></div>
    <button class="agujero-cerrar" type="button" aria-label="Cerrar">${icono('cerrar')}</button>
    ${agujeroPrueba ? '<div class="agujero-modo-prueba">Modo prueba · no cuenta</div>' : ''}`;
  document.body.appendChild(capa);
  capa.querySelector('.agujero-cerrar').addEventListener('click', pedirSalirDelAgujero);
  agujeroVista = { capa, raiz: capa.querySelector('.agujero-raiz'), control: null, firma: '', flujo: null, flujoRaiz: null, video: null, verResultado: false };
  programarVideoAgujero();
  pintarAgujero().catch(e => console.warn('[agujero] No se ha podido montar:', e.message));
  actualizarAgujero();
}

// Lo para todo (animación, sonido, votación). Lo que estaba debajo sigue igual
function cerrarAgujero() {
  quitarVideoAgujero();
  agujeroPedido = false;
  agujeroCerradoAqui = true;
  agujeroAbiertoSolo = false;
  agujeroSinPedirlo = false;
  agujeroVista?.flujo?.destruir();
  agujeroVista?.control?.destruir();
  agujeroVista?.capa.remove();
  agujeroVista = null;
  agujeroEntrando = false;
  soltarEntradaLlamas();
  agujeroPrueba = false;
  pruebaVoto = null;
  agujeroSaliendo = false;
  if (esHashAgujero(location.hash)) history.replaceState(history.state, '', `#${STATE.activeTab}`);
  moverLlamas();
}

// La X: fuera del agujero, a la app normal en la temporada en curso
function salirDelAgujero(despues = null) {
  const aLaEnCurso = () => {
    if (STATE.season !== temporadaEnCursoId) switchSeason(temporadaEnCursoId, { elegida: false });
    despues?.();
  };
  if (esHashAgujero(location.hash)) volverDelAgujero(aLaEnCurso);
  else { cerrarAgujero(); aLaEnCurso(); }   // el historial ya no está en el agujero
}

/* ── El banner de Inicio: mientras se vota o hay resultado, lleva al agujero ── */
function pintarBannerAgujero() {
  const el = document.getElementById('bannerAgujero');
  if (!el) return;
  const fase = agujeroAjuste.fase;
  const ver = !!temporadaAgujero() && modoTemporada(temporadaPorId(STATE.season)) !== 'archivo' && (fase === 'votacion' || fase === 'cerrada');
  el.hidden = !ver;
  el.innerHTML = ver ? `<button class="banner-t2" type="button" data-abrir-agujero>
      <span class="banner-t2__agujero" aria-hidden="true"></span>
      <span class="banner-t2__texto"><b>TEMPORADA 2</b><span>${fase === 'cerrada' ? 'Mira el resultado' : 'Entra y vota'}</span></span>
      <span class="banner-t2__flecha" aria-hidden="true"></span>
    </button>` : '';
}

// Desde el selector o al abrir la app: con entrada en el historial, para que el botón atrás lo cierre
function abrirAgujero(hash = '#agujero') {
  if (location.hash !== hash) history.pushState(history.state, '', hash);
  mostrarAgujero();
}

// Como el botón atrás. Lo cierra alCambiarHistorial, abajo
function volverDelAgujero(despues = null) {
  agujeroTrasSalir = despues;
  agujeroSaliendo = true;
  history.back();
}

// La X y el botón atrás: antes, la confirmación de la app (no la del navegador)
function pedirSalirDelAgujero() {
  const capa = agujeroVista?.capa;
  if (!capa || capa.querySelector('.agujero-salir')) return;
  const enCurso = temporadaPorId(temporadaEnCursoId);
  const caja = document.createElement('div');
  caja.className = 'agujero-salir';
  caja.setAttribute('role', 'dialog');
  caja.setAttribute('aria-modal', 'true');
  caja.innerHTML = `<div class="agujero-salir__caja">
      <p class="agujero-salir__titulo">¿Salir del agujero?</p>
      <p class="agujero-salir__texto">${enCurso?.tema ? `Irás a ${escaparApp(enCurso.etiqueta)}. Puedes volver cuando quieras desde «???», arriba.` : `Irás a la temporada ${enCurso?.corta ?? ''}. Puedes volver cuando quieras desde Inicio.`}</p>
      <div class="agujero-salir__acciones">
        <button class="agujero-salir__si" type="button" data-salir-si>Salir</button>
        <button class="agujero-salir__no" type="button" data-salir-no>Quedarme</button>
      </div>
    </div>`;
  capa.appendChild(caja);
  caja.querySelector('[data-salir-no]').addEventListener('click', () => caja.remove());
  caja.querySelector('[data-salir-si]').addEventListener('click', () => { caja.remove(); salirDelAgujero(); });
  caja.querySelector('[data-salir-no]').focus();
}

// popstate y hashchange: con cualquiera de los dos (la app puede haber cambiado el hash del agujero)
function alCambiarHistorial() {
  if (esHashAgujero(location.hash)) { if (!agujeroPedido) mostrarAgujero(); return; }
  if (!agujeroPedido) return;
  // El botón atrás sin haber confirmado: se queda en el agujero y lo pregunta
  if (!agujeroSaliendo) {
    history.pushState(history.state, '', agujeroHash);
    pedirSalirDelAgujero();
    return;
  }
  const despues = agujeroTrasSalir;
  agujeroTrasSalir = null;
  cerrarAgujero();
  despues?.();
}

// Con la votación abierta, el agujero sale solo (con En llamas en curso, nunca). deGuardada: por la fase de la última vez
function abrirSiVotacion(deGuardada = false) {
  if (agujeroPedido || agujeroCerradoAqui || agujeroAjuste.fase !== 'votacion' || !temporadaAgujero() || temaEnCurso()) return;
  if (resultadoPrueba || location.hash === HASH_RESULTADO) return;   // viendo el resultado de prueba (llamas.js)
  agujeroSinPedirlo = true;
  agujeroAbiertoSolo = deGuardada;
  abrirAgujero();
}

function initAgujero() {
  document.addEventListener('click', e => { if (e.target.closest('[data-abrir-agujero]')) abrirAgujero(); });
  pintarBannerAgujero();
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
