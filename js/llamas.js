/* ═══════════════════════════════════════════════
   SHITS LEAGUE — llamas.js
   La etapa «En llamas» (las temporadas con tema: 'llamas' en ajustes.js): partidos sueltos.
   · Inicio: el medallón que arde, se apaga o queda en brasas según los días que faltan o han
     pasado del partido más cercano, y que se aviva al tocarlo; el próximo partido del
     calendario con sus convocados o, si no hay, el último jugado.
   · Resumen y Plantilla con su dibujo, y la ficha de un partido (la misma en Inicio y Resumen).
   · La entrada del agujero negro (js/llamas-transicion.js): una vez por dispositivo, la primera
     vez que se abre la app con la etapa en curso. Se repite desde el agujero de «???», con la
     votación cerrada («Ir a En llamas», js/agujero-app.js), y con el botón del final de Inicio.
   Lo que maneja el admin (la frase, los días, las pestañas y la convocatoria) está en las
   pestañas Ajustes y Convocatorias de la hoja de la etapa; se cambia en el portal o en el Excel.
   El dibujo, los textos y los tiempos son del chat de diseño: se copian tal cual.
═══════════════════════════════════════════════ */

/* ── Lo que se ajusta desde el portal ────────────────────────────────────── */
const AJUSTES_ETAPA_DEFECTO = { frase: '', dias_arde: 10, dias_apaga: 30, ver_clasificacion: false, ver_goleadores: false, ver_asistentes: false, ver_mvp: false, cuentan_amistosos: true };

// filas: las de la pestaña Ajustes, [{ clave, valor }]. Lo que falta o no vale, lo de por defecto
function leerAjustesEtapa(filas) {
  const escrito = Object.fromEntries((filas || []).map(f => [String(f.clave ?? '').trim().toLowerCase(), String(f.valor ?? '').trim()]));
  const a = { ...AJUSTES_ETAPA_DEFECTO };
  if (escrito.frase) a.frase = escrito.frase;
  for (const k of ['dias_arde', 'dias_apaga']) { const n = Number(escrito[k]); if (escrito[k] && Number.isInteger(n) && n > 0) a[k] = n; }
  if (a.dias_apaga < a.dias_arde) a.dias_apaga = a.dias_arde;
  for (const k of Object.keys(a)) if (/^(ver|cuentan)_/.test(k) && escrito[k]) a[k] = /^(s[ií]|true|verdadero|1|x)$/i.test(escrito[k]);
  return a;
}
const ajustesEtapa = () => leerAjustesEtapa(STATE.ajustesEtapa);
// Para la ficha del jugador, Goleadores y Asistentes: en la etapa, también con los amistosos (si el
// ajuste lo dice). La clasificación y los puntos usan siempre STATE.jugadores, sin ellos
const jugadoresParaFicha = () => (temaVisto() && ajustesEtapa().cuentan_amistosos
  ? calcularStats(STATE.jugadoresBase, STATE.jornadas, true) : STATE.jugadores);

// Inicio, Resumen y Plantilla; Partidos si hay alguna fecha que votar; el resto, las encendidas
function tabsLlamas() {
  const a = ajustesEtapa();
  return ['inicio', ...(votacionesFuturas().length ? ['votacion'] : []), 'resumen',
    ...['clasificacion', 'goleadores', 'asistentes', 'mvp'].filter(t => a[`ver_${t}`]), 'plantilla'];
}

/* ── Fechas (texto AAAA-MM-DD: una fecha de partido no tiene zona horaria) ── */
const SEMANA_LL = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES_LL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const enUTC = f => Date.parse(`${f}T12:00:00Z`);
const esFechaLl = f => /^\d{4}-\d{2}-\d{2}$/.test(f || '') && !Number.isNaN(enUTC(f));
const diasEntre = (desde, hasta) => Math.round((enUTC(hasta) - enUTC(desde)) / 86400000);
function fechaDeHoy(d = new Date()) {
  const dos = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}
function partesFecha(f) {
  const d = new Date(enUTC(f)), mes = MESES_LL[d.getUTCMonth()];
  return { semana: SEMANA_LL[d.getUTCDay()], dia: d.getUTCDate(), mes, corto: mes.slice(0, 3) };
}
const fechaLargaLl = f => { const p = partesFecha(f); return `${p.semana} ${p.dia} de ${p.mes}`; };

/* ── Los partidos: por jugar, jugados y jugados sin resultado ────────────── */
// De un evento del calendario. Uno de todo el día empieza a las 00:00 de aquí, no de Londres
function eventoLl(p) {
  const [fecha, tiempo = ''] = String(p.fecha || '').split('T');
  const inicio = new Date(tiempo ? p.fecha : `${fecha}T00:00`).getTime();
  const [diaFin, tiempoFin = ''] = String(p.fin || '').split('T');
  const fin = p.fin ? new Date(tiempoFin ? p.fin : `${diaFin}T00:00`).getTime() : inicio + 2 * 3600000;
  return { titulo: p.titulo || 'Partido', fecha, hora: tiempo.slice(0, 5), lugar: p.lugar || '', inicio, fin };
}
function partidosLlamas(ahora = Date.now()) {
  const eventos = (STATE.proximosPartidos || []).map(eventoLl).filter(e => esFechaLl(e.fecha));
  const jugados = STATE.jornadas.filter(j => esFechaLl(j.fecha) && j.con_resultado !== false).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const conResultado = new Set(jugados.map(j => j.fecha));
  return {
    proximos: eventos.filter(e => e.fin > ahora && !conResultado.has(e.fecha)).sort((a, b) => a.inicio - b.inicio),
    jugados,
    sinResultado: eventos.filter(e => e.fin <= ahora && !conResultado.has(e.fecha)).sort((a, b) => b.inicio - a.inicio),
  };
}

// El estado del fuego: { llama, dias, jugado, fecha } según el partido más cercano, jugado o por
// jugar. Con el mismo número de días, el que está por jugar
function estadoLlamas({ proximos, jugados, sinResultado }, hoy, a = AJUSTES_ETAPA_DEFECTO) {
  const lista = [
    ...proximos.map(p => ({ fecha: p.fecha, dias: Math.max(0, diasEntre(hoy, p.fecha)), jugado: false })),
    ...[...jugados, ...sinResultado].map(p => ({ fecha: p.fecha, dias: Math.max(0, diasEntre(p.fecha, hoy)), jugado: true })),
  ].sort((x, y) => x.dias - y.dias || x.jugado - y.jugado);
  const c = lista[0];
  if (!c) return { llama: 'brasas', dias: null, jugado: false, fecha: null };
  return { llama: c.dias <= a.dias_arde ? 'arde' : c.dias <= a.dias_apaga ? 'apaga' : 'brasas', ...c };
}

function lineaLlamas({ llama, dias, jugado, fecha }) {
  const como = { arde: 'Arde.', apaga: 'Se apaga.', brasas: 'Quedan brasas.' }[llama];
  if (dias === null) return como;
  const semana = partesFecha(fecha).semana.toLowerCase();
  const n = `${dias} ${dias === 1 ? 'día' : 'días'}`;
  if (!jugado) return `${como} ${dias === 0 ? 'Hoy se juega.' : dias === 1 ? 'Mañana se juega.' : dias <= 6 ? `El ${semana} se juega.` : `Faltan ${n} para jugar.`}`;
  if (llama !== 'arde') return `${como} ${n} sin jugar.`;
  return `${como} ${dias === 0 ? 'Se ha jugado hoy.' : dias === 1 ? 'Se jugó ayer.' : dias <= 6 ? `Se jugó el ${semana}.` : `Se jugó hace ${n}.`}`;
}
const estadoVisto = () => estadoLlamas(partidosLlamas(), fechaDeHoy(), ajustesEtapa());

/* ── El panel de Inicio ──────────────────────────────────────────────────── */
const FLECHA_LL = '<svg viewBox="0 0 8 12" aria-hidden="true"><path d="M1.500 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const PLAY_LL = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="#c8102e"/><path d="M41 32v36l31-18z" fill="#fff"/></svg>';
const datosLl = p => [p.titulo, p.hora, p.lugar].filter(Boolean).map(escaparApp).join(' · ');
const queEs = j => (j.amistoso ? 'Amistoso' : `Jornada ${j.numero ?? '—'}`);

function convocadosDe(fecha) {
  const c = (STATE.convocatorias || []).find(x => x.fecha === fecha);
  return c ? c.jugadores.map(nombreCanonico) : [];
}

// Alguien que no es de la liga: no está en Jugadores, ni por su alias
const esInvitado = n => STATE.jugadoresBase.length > 0 && !resolverNombre(n);
const nombreFichaLl = n => `<span>${escaparApp(n)}${esInvitado(n) ? ' <small>Invitado</small>' : ''}</span>`;

// El día en grande. Los nombres más largos que «Domingo», un poco más pequeños, para que quepan
function diaGrande(fecha) {
  const p = partesFecha(fecha), k = Math.min(1, 7 / p.semana.length);
  const talla = k < 1 ? ` style="font-size:min(${(25.6 * k).toFixed(1)}vw,${Math.round(146 * k)}px)"` : '';
  return `<span class="ll-anton ll-dia"${talla}>${p.semana}<br><em>${p.dia}</em> ${p.corto}</span>`;
}

function marcadorLl(j, clase) {
  const pierde = (a, b) => (a < b ? ' class="ll-p"' : '');
  const [v, n] = [pierde(j.goles_local, j.goles_visitante), pierde(j.goles_visitante, j.goles_local)];
  return `<span class="ll-anton ${clase}"><span${v}>Verde</span><span${v}>${j.goles_local}</span><span${n}>Negro</span><span${n}>${j.goles_visitante}</span></span>`;
}

function videoLl(j) {
  if (!j.video_url) return '';
  const id = ytId(j.video_url), titulo = `Resumen ${j.amistoso ? 'del amistoso' : `de la Jornada ${j.numero ?? '—'}`}`;
  const dentro = `${PLAY_LL}<b class="ll-anton">${titulo}</b>`;
  return id
    ? `<div class="ll-video" data-ll-video="${id}" data-ll-titulo="${titulo}"><button type="button" data-ll-play aria-label="Reproducir: ${titulo}">${dentro}</button></div>`
    : `<div class="ll-video"><a href="${escaparApp(j.video_url)}" target="_blank" rel="noopener">${dentro}</a></div>`;
}

function renderProximoLl(p) {
  const van = convocadosDe(p.fecha).length;
  return `<button class="ll-toca" type="button" data-ll-ficha="${p.fecha}">${diaGrande(p.fecha)}
      <span class="ll-datos">${datosLl(p)}</span>
      <span class="ll-anton ll-cuenta" data-ll-cuenta="${p.inicio}" data-ll-fin="${p.fin}"></span><span class="ll-ver">${van ? `Van ${van}` : 'Ver el partido'} ${FLECHA_LL}</span></button>`;
}
function renderSinResultadoLl(p) {
  return `<button class="ll-toca" type="button" data-ll-ficha="${p.fecha}">${diaGrande(p.fecha)}
      <span class="ll-datos">${escaparApp(p.titulo)} · Falta el resultado</span><span class="ll-ver">Ver el partido ${FLECHA_LL}</span></button>`;
}
function renderJugadoLl(j) {
  const lista = l => l.filter(p => p.nombre).map(p => escaparApp(nombreCanonico(p.nombre)) + (p.cantidad > 1 ? ` ${p.cantidad}` : '')).join(', ');
  const linea = (que, l) => (l.length ? `<span class="ll-goles">${icono(que, que === 'gol' ? 'Goles' : 'Asistencias')}<span>${lista(l)}</span></span>` : '');
  return `<button class="ll-toca" type="button" ${abrirPartido(j)}>${marcadorLl(j, 'll-marc')}
      <span class="ll-datos">${queEs(j)} · ${fechaLargaLl(j.fecha)}</span>
      ${linea('gol', j.goleadores)}${linea('asistencia', j.asistentes)}
      <span class="ll-ver">Ver el partido ${FLECHA_LL}</span></button>${videoLl(j)}`;
}

function renderInicioLlamas() {
  const { proximos, jugados, sinResultado } = partidosLlamas();
  const ultimo = jugados[0], falta = sinResultado[0];
  let que;
  if (proximos.length) que = renderProximoLl(proximos[0]);
  else if (falta && (!ultimo || falta.fecha > ultimo.fecha)) que = renderSinResultadoLl(falta);
  else if (ultimo) que = renderJugadoLl(ultimo);
  else que = '<p class="ll-nota">Aún no se ha jugado ningún partido.</p>';
  return `<div class="ll-inicio">${que}<button class="ll-otra-vez" type="button" data-ll-entrada>Volver a ver la entrada</button></div>`;
}

// La cuenta atrás. Al acabar la hora del partido, Inicio cambia solo
let relojLl = 0;
function relojLlamas() {
  clearInterval(relojLl);
  relojLl = 0;
  const el = document.querySelector('#panel-inicio [data-ll-cuenta]');
  if (!el) return;
  const meta = Number(el.dataset.llCuenta), fin = Number(el.dataset.llFin);
  const tic = () => {
    if (Date.now() >= fin) { clearInterval(relojLl); rerenderPanel('inicio'); actualizarLlamas(); return; }
    const s = Math.floor((meta - Date.now()) / 1000);
    el.innerHTML = s <= 0 ? '¡Ya!' : [[Math.floor(s / 86400), 'días'], [Math.floor(s / 3600) % 24, 'h'], [Math.floor(s / 60) % 60, 'min'], [s % 60, 's']]
      .map(([n, t]) => `${n}<small>${t}</small>`).join('');
  };
  relojLl = setInterval(tic, 1000);
  tic();
}

/* ── Resumen y Plantilla ─────────────────────────────────────────────────── */
// casillas: las de goleador y MVP de siempre (ui.js), solo si hay partidos oficiales
function renderResumenLlamas(casillas) {
  const { jugados } = partidosLlamas();
  const pierde = (a, b, n) => (a < b ? `<i>${n}</i>` : n);
  const fila = j => {
    const f = partesFecha(j.fecha), [v, n] = [j.goles_local, j.goles_visitante];
    return `<button class="ll-rr${j.amistoso ? ' ll-rr--ami' : ''}" type="button" ${abrirPartido(j)}>${j.amistoso ? '' : `<span><b>J${j.numero ?? ''}</b></span>`}<span>Verde - Negro<small>${f.dia} ${f.corto} ${j.fecha.slice(0, 4)}</small></span><b>${pierde(v, n, v)} ${pierde(n, v, n)}</b></button>`;
  };
  const grupo = (titulo, l) => (l.length ? `<h3 class="ll-grupo">${titulo}</h3><div>${l.map(fila).join('')}</div>` : '');
  return `<h2 class="ll-h2">Resumen</h2>${casillas ? `<div class="stat-tiles">${casillas}</div>` : ''}
    ${jugados.length ? grupo('Partidos oficiales', jugados.filter(j => !j.amistoso)) + grupo('Amistosos', jugados.filter(j => j.amistoso))
      : '<p class="ll-nota">Aún no se ha jugado ningún partido.</p>'}`;
}

/* ── La ficha de un partido: la misma desde Inicio y desde Resumen ───────── */
function abrirFichaLl(html, etiqueta) {
  let d = document.getElementById('llFicha');
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'llFicha';
    d.className = 'll-ficha';
    document.body.appendChild(d);
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('.ll-x')) d.close(); });
    d.addEventListener('close', () => { d.innerHTML = ''; });   // y el vídeo, que no siga sonando
  }
  d.setAttribute('aria-label', etiqueta);
  d.innerHTML = `<div>${html}</div>`;
  if (!d.open) d.showModal();
  ajustarImagenes(d);
  d.scrollTop = 0;
}
const cabezaFicha = t => `<div class="ll-cab"><div class="ll-anton">${t}</div><button class="ll-x" type="button" aria-label="Cerrar"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 2l14 14M16 2L2 16" stroke="currentColor" stroke-width="2.600"/></svg></button></div>`;
const quienLl = l => `<ul class="ll-quien">${l.join('')}</ul>`;

// Uno del calendario, por jugar o sin resultado: los convocados
function abrirFichaCalendario(fecha) {
  const { proximos, sinResultado } = partidosLlamas();
  const p = [...proximos, ...sinResultado].find(x => x.fecha === fecha);
  if (!p) return;
  const f = partesFecha(fecha), van = convocadosDe(fecha);
  abrirFichaLl(`${cabezaFicha(`${f.semana} ${f.dia} ${f.corto}`)}<p>${datosLl(p)}</p>${van.length
    ? `<h3>Van ${van.length}</h3>${quienLl(van.map(n => `<li>${nombreFichaLl(n)}</li>`))}`
    : '<p class="ll-nota">Aún no hay convocatoria.</p>'}`, 'Ficha del partido');
}

function abrirFichaPartido(j) {
  const cuantos = (lista, n) => lista.filter(p => nombreCanonico(p.nombre) === n).reduce((s, p) => s + p.cantidad, 0);
  const marca = (que, etiqueta, n) => (n ? icono(que, etiqueta) + (n > 1 ? `<b>${n}</b>` : '') : '');
  const equipo = l => quienLl(l.map(nombreCanonico).map(n => `<li>${nombreFichaLl(n)}${marca('gol', 'Goles', cuantos(j.goleadores, n))}${marca('asistencia', 'Asistencias', cuantos(j.asistentes, n))}</li>`));
  const foto = j.imagen ? `<img class="ll-foto" ${attrsImagen(escaparApp(j.imagen), 'c_fill,ar_16:9,')} alt="Foto del partido" onerror="this.remove()">` : '';
  abrirFichaLl(`${foto}${cabezaFicha(queEs(j))}<p>${fechaLargaLl(j.fecha)}</p>${marcadorLl(j, 'll-fm')}
    <div class="ll-dos"><div><h3>Verde</h3>${equipo(j.jugadores_local)}</div><div><h3>Negro</h3>${equipo(j.jugadores_visitante)}</div></div>
    ${j.mensaje ? `<p class="ll-nota">${fmtMsg(escaparApp(j.mensaje))}</p>` : ''}${videoLl(j)}`, 'Ficha del partido');
}

/* ── El fuego ────────────────────────────────────────────────────────────── */
const RUTA_LL = 'video/llamas/';
// Lo más que se llega a ver al avivar es el estado siguiente; el máximo, solo si ya arde
const SIGUE_LL = { brasas: 'med-apaga', apaga: 'med-arde', arde: 'aviva' };
const ALTOPE_LL = { arde: 'Más no puede arder.', apaga: 'Se anima, pero hace falta un partido.', brasas: 'No prende. Hay que jugar.' };
const TITULO_LL = '<svg viewBox="0 0 640 384" aria-hidden="true"><path fill="#f4f1ec" d="M28 354.9V233.4H76.6V256.9H52.7V280.5H75.6V303.4H52.7V331.2H78.2V354.9ZM87.4 354.9V233.4H112.4L123.6 291.6V233.4H147.1V354.9H123.3L111.2 294.1V354.9ZM193.5 354.9V233.4H217.8V334.2H242.8V354.9ZM250.9 354.9V233.4H275.2V334.2H300.2V354.9ZM305.1 354.9 316.8 233.4H358L369.5 354.9H346.5L344.8 335.3H330.2L328.7 354.9ZM331.9 315.9H343L337.6 254.1H336.5ZM378.2 354.9V233.4H415.2L425.5 307.5L435.6 233.4H473V354.9H450.7V267.4L436.8 354.9H415L400.2 267.4V354.9ZM481.7 354.9 493.4 233.4H534.6L546.1 354.9H523.1L521.4 335.3H506.8L505.3 354.9ZM508.5 315.9H519.6L514.2 254.1H513.1ZM583.7 356Q567.1 356 559.7 347.7Q552.4 339.4 552.4 321.3V309.5H576.4V324.7Q576.4 328.9 577.7 331.2Q578.9 333.6 582.1 333.6Q585.4 333.6 586.7 331.7Q588 329.8 588 325.3Q588 319.8 586.9 316Q585.8 312.2 583 308.8Q580.3 305.4 575.5 300.8L564.6 290.5Q552.4 279 552.4 264.1Q552.4 248.6 559.6 240.4Q566.8 232.3 580.4 232.3Q597.2 232.3 604.2 241.2Q611.2 250.1 611.2 268.3H586.5V259.9Q586.5 257.4 585 256Q583.6 254.7 581.2 254.7Q578.3 254.7 577 256.3Q575.6 257.9 575.6 260.5Q575.6 263 577 266Q578.4 268.9 582.5 272.8L596.5 286.3Q600.7 290.3 604.2 294.7Q607.7 299.2 609.9 305.1Q612 311 612 319.5Q612 336.6 605.7 346.3Q599.4 356 583.7 356Z"/></svg>';

const fuego = { llama: null, forzada: false, calor: 0, ve: 0, golpe: 0, avisado: false, chispas: [], marco: 0, ant: 0, aLaVista: true, tapado: false, ojo: null, funde: false, W: 0, H: 0, c: null };
const elLl = id => document.getElementById(id);
const quietoLl = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const tocarVideo = v => { v?.play().catch(() => { /* bloqueado: siguen las brasas y arranca al primer toque */ }); };

/* ── La carga: por orden y sin huecos ──
   Primero el medallón del estado, después el suelo y el título y, al final, el vídeo de avivar. Cada
   uno se baja entero (queda guardado: sw.js) y entonces se pone; se ve cuando de verdad se mueve.
   Mientras no hay medallón, las brasas fijas con un latido; si ya estaba guardado, ni salen. */
const RESCOLDO_LL_MS = 400;        // guardado en el móvil, lo que se le da antes de sacar las brasas
const bajadosLl = new Map();       // ruta → promesa de true/false (nunca falla)
function traerLl(ruta) {
  if (!bajadosLl.has(ruta)) {
    bajadosLl.set(ruta, fetch(ruta).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(() => true)
      .catch(() => { bajadosLl.delete(ruta); return false; }));   // la próxima vez, otra vez
  }
  return bajadosLl.get(ruta);
}
const videoDe = f => `${RUTA_LL}${f}.mp4`;
// El fuego de un estado, en su orden, sin ponerlo todavía
async function cargarFuegoLl(llama) {
  await traerLl(videoDe(`med-${llama}`));
  if (llama !== 'brasas') await Promise.all([traerLl(videoDe(`suelo-${llama}`)), traerLl(videoDe('titulo'))]);
}
async function guardadoLl(f) {
  try { return !!await (await caches.open('sl-llamas')).match(new URL(videoDe(f), document.baseURI).href); } catch { return false; }
}

// Las brasas fijas debajo del medallón: ya, o en un momento si ese vídeo está guardado
function sacarRescoldo() {
  const toca = elLl('llToca');
  if (!toca || fuego.tapado || toca.classList.contains('es-prendido')) return;   // tapado: al destaparse
  toca.classList.add('es-rescoldo');
  fuego.funde = true;
}
function alDestapar() {
  fuego.tapado = false;
  if (quietoLl()) return;
  if (elLl('llMed')?.dataset.f) setTimeout(sacarRescoldo, RESCOLDO_LL_MS); else sacarRescoldo();
}
async function esperarMedallon(f) {
  if (await guardadoLl(f)) setTimeout(sacarRescoldo, RESCOLDO_LL_MS);
  else sacarRescoldo();
}

// Pone un vídeo cuando ha bajado. opacidad: la suya al verse, en alMoverseLl
async function prenderLl(id, f, opacidad) {
  const v = elLl(id);
  if (!v) return;
  v.dataset.quiere = f;
  v.dataset.op = opacidad;
  if (v.dataset.f === f) { if (v.dataset.va) v.style.opacity = opacidad; return; }
  await traerLl(videoDe(f));
  if (elLl(id) !== v || v.dataset.quiere !== f || v.dataset.f === f) return;   // ya no es el que toca
  if (id === 'llMed' && v.dataset.f) { elLl('llToca').classList.remove('es-prendido'); sacarRescoldo(); }
  v.style.transition = 'none';
  v.style.opacity = 0;
  delete v.dataset.va;
  v.dataset.f = f;
  v.src = videoDe(f);
  moverLlamas();
}
function alMoverseLl(e) {
  const v = e.target;
  if (v.dataset.va || !v.dataset.f) return;
  v.dataset.va = '1';
  v.style.transition = fuego.funde ? '' : 'none';   // el fundido, solo si se ha estado esperando
  v.style.opacity = v.dataset.op;
  if (v.id === 'llMed') elLl('llToca')?.classList.add('es-prendido');
}
async function encenderLl(llama) {
  const sigue = () => fuego.llama === llama;
  await prenderLl('llMed', `med-${llama}`, 1);
  if (!sigue()) return;
  if (llama !== 'brasas') {
    await Promise.all([prenderLl('llSuelo', `suelo-${llama}`, { arde: .7, apaga: .6 }[llama]), prenderLl('llTit', 'titulo', { arde: 1, apaga: .45 }[llama])]);
    if (!sigue()) return;
  }
  // El de avivar no se ve hasta que se toca: su opacidad la lleva pasoLl
  await traerLl(videoDe(SIGUE_LL[llama]));
  const aviva = elLl('llAviva');
  if (!sigue() || !aviva) return;
  if (aviva.dataset.f !== SIGUE_LL[llama]) { aviva.dataset.f = SIGUE_LL[llama]; aviva.src = videoDe(SIGUE_LL[llama]); }
  if (fuego.calor > 0 && llamasActivas()) tocarVideo(aviva);
  if (fuego.forzada) traerLl(videoDe(`med-${estadoVisto().llama}`));   // el de verdad, para después de la llamarada
}

// El suelo en llamas y las chispas van fijos en la pantalla, no en la página
function montarFondoLl() {
  if (elLl('llSuelo')) return;
  document.body.insertAdjacentHTML('beforeend', `<div class="ll-fondo" aria-hidden="true"><video id="llSuelo" muted loop playsinline preload="auto"></video></div><canvas class="ll-brasas" id="llBrasas" aria-hidden="true"></canvas>`);
  elLl('llSuelo').muted = true;
  elLl('llSuelo').addEventListener('playing', alMoverseLl);
  medirLl();
}
function medirLl() {
  const cv = elLl('llBrasas');
  if (!cv) return;
  const d = Math.min(2, window.devicePixelRatio || 1);
  fuego.W = innerWidth; fuego.H = innerHeight;
  cv.width = fuego.W * d; cv.height = fuego.H * d;
  fuego.c = cv.getContext('2d');
  fuego.c.setTransform(d, 0, 0, d, 0, 0);
}

// La cabecera de Inicio. Si ya está, solo se actualiza: repintarla cortaría los vídeos
function pintarHeroLlamas(el) {
  if (!elLl('llToca')) {
    el.innerHTML = `
      <button class="ll-med" id="llToca" type="button" aria-label="Avivar el fuego"><i class="ll-rescoldo"></i><video id="llMed" muted loop playsinline preload="auto"></video><video id="llAviva" muted loop playsinline preload="auto"></video></button>
      <h1 class="ll-titulo" aria-label="En llamas"><video id="llTit" muted loop playsinline preload="none"></video>${TITULO_LL}</h1>
      <p class="ll-estado" id="llEstado" aria-live="polite"></p>
      <p class="ll-situ" id="llSitu"></p>
      <div class="instalar-aviso" id="instalarAviso" hidden></div>`;
    el.querySelectorAll('video').forEach(v => { v.muted = true; });
    for (const id of ['llMed', 'llTit']) elLl(id).addEventListener('playing', alMoverseLl);
    montarFondoLl();
    fuego.funde = false;
    if (!quietoLl()) esperarMedallon('med-arde');   // antes de saber el estado
    fuego.llama = null;
    fuego.aLaVista = true;
    fuego.ojo?.disconnect();
    fuego.ojo = new IntersectionObserver(([e]) => { fuego.aLaVista = e.isIntersecting; moverLlamas(); });
    fuego.ojo.observe(elLl('llToca'));
  }
  actualizarLlamas();
}

// Al salir de la etapa: los vídeos, sueltos (quitados de la página, seguirían descargándose)
function apagarLlamas() {
  fuego.ojo?.disconnect();
  fuego.ojo = null;
  fuego.llama = null;
  for (const id of ['llMed', 'llAviva', 'llTit', 'llSuelo']) {
    const v = elLl(id);
    if (!v) continue;
    v.pause();
    v.removeAttribute('src');
    for (const k of ['f', 'quiere', 'va']) delete v.dataset[k];
    v.style.opacity = 0;
    v.load();
  }
  document.getElementById('hero-section').innerHTML = '';
  moverLlamas();
}

// El estado, su línea y la frase del admin, con los datos de ahora
function actualizarLlamas() {
  if (!temaVisto() || !elLl('llToca')) return;
  // Sin datos todavía no se sabe el estado: pintar las brasas bajaría vídeos que no tocan
  if (!fuego.forzada && !STATE.ultimaCarga && !STATE.jornadas.length && !STATE.proximosPartidos.length) { moverLlamas(); return; }
  const e = estadoVisto(), frase = ajustesEtapa().frase;
  const llama = fuego.forzada ? 'arde' : e.llama;
  if (llama !== fuego.llama) pintarFuego(llama);
  if (!fuego.avisado) ponerEstadoLl(lineaLlamas(e));
  elLl('llSitu').textContent = frase;
  elLl('llSitu').hidden = !frase;
  moverLlamas();
}
function ponerEstadoLl(texto) { const el = elLl('llEstado'); if (el && el.textContent !== texto) el.textContent = texto; }

function pintarFuego(llama) {
  const med = elLl('llMed'), aviva = elLl('llAviva'), tit = elLl('llTit'), suelo = elLl('llSuelo');
  Object.assign(fuego, { llama, calor: 0, ve: 0, avisado: false });
  aviva.style.opacity = 0;
  aviva.pause();
  aviva.style.mixBlendMode = llama === 'arde' ? 'screen' : 'normal';
  if (quietoLl()) {   // sin movimiento: solo las imágenes fijas
    med.poster = `${RUTA_LL}med-${llama}.jpg`;
    med.style.opacity = 1;
    suelo.style.opacity = { arde: .7, apaga: .6, brasas: 0 }[llama];
    tit.style.opacity = { arde: 1, apaga: .45, brasas: 0 }[llama];
    if (llama !== 'brasas') { suelo.poster = `${RUTA_LL}suelo-${llama}.jpg`; tit.poster = `${RUTA_LL}titulo.jpg`; }
    return;
  }
  // El de avivar del estado anterior ya no vale
  if (aviva.dataset.f && aviva.dataset.f !== SIGUE_LL[llama]) { aviva.removeAttribute('src'); delete aviva.dataset.f; aviva.load(); }
  if (llama === 'brasas') for (const v of [suelo, tit]) { delete v.dataset.quiere; v.dataset.op = 0; v.style.transition = ''; v.style.opacity = 0; }
  if (!med.dataset.f) esperarMedallon(`med-${llama}`);
  encenderLl(llama);
}

// Se mueve solo si se ve: en Inicio, con la app delante y sin nada encima
const llamasActivas = () => !!temaVisto() && !!elLl('llToca') && STATE.activeTab === 'inicio' && !document.hidden
  && !fuego.tapado && !agujeroPedido;
function moverLlamas() {
  const activa = llamasActivas();
  document.body.classList.toggle('llamas-activas', activa);
  if (quietoLl()) return;
  const mover = (id, si) => { const v = elLl(id); if (!v?.dataset.f) return; if (si) { if (v.paused) tocarVideo(v); } else v.pause(); };
  const conTitulo = fuego.llama !== 'brasas';
  mover('llMed', activa && fuego.aLaVista);
  mover('llTit', activa && fuego.aLaVista && conTitulo);
  mover('llSuelo', activa && conTitulo);
  if (!activa) elLl('llAviva')?.pause();
  if (activa && !fuego.marco) { fuego.ant = performance.now(); fuego.marco = requestAnimationFrame(pasoLl); }
  if (!activa && fuego.marco) { cancelAnimationFrame(fuego.marco); fuego.marco = 0; fuego.c?.clearRect(0, 0, fuego.W, fuego.H); }
}

const nuevaLl = y => ({ x: Math.random() * fuego.W, y: y ?? fuego.H + 8, v: 22 + Math.random() * 55, r: .5 + Math.random() * 1.1, f: Math.random() * 7, a: .3 + Math.random() * .55 });
const chispaLl = (x, y) => { const a = -Math.PI / 2 + (Math.random() - .5) * 2.5, v = 130 + Math.random() * 330; return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: .6 + Math.random() * 1.3, t: 0, d: .5 + Math.random() * .8 }; };

// Avivar: cada toque sube el calor, que se enfría solo; el tope depende del estado
function avivarLl(e) {
  const F = fuego;
  if (!F.llama) return;
  F.calor = Math.min(1, F.calor + .055);
  F.golpe = 1;
  if (quietoLl()) { ponerEstadoLl(ALTOPE_LL[F.llama]); return; }
  if (e) { const n = 8 + F.calor * 16 | 0; for (let i = 0; i < n; i++) F.chispas.push(chispaLl(e.clientX, e.clientY)); }
  const aviva = elLl('llAviva');
  if (aviva.paused) tocarVideo(aviva);
  if (F.calor >= .8 && !F.avisado) { F.avisado = true; ponerEstadoLl(ALTOPE_LL[F.llama]); }
}

function pasoLl(t) {
  const F = fuego, { c, W, H } = F;
  const toca = elLl('llToca'), med = elLl('llMed'), aviva = elLl('llAviva');
  if (!toca) { F.marco = 0; return; }
  const dt = Math.max(0, Math.min(.05, (t - F.ant) / 1000));
  F.ant = t;
  if (F.calor > 0 || F.ve > 0 || F.golpe > .01) {
    F.calor = Math.max(0, F.calor - dt * (.1 + .2 * F.calor));
    F.golpe *= Math.exp(-dt * 9);
    F.ve += (F.calor - F.ve) * Math.min(1, dt * 5);
    if (F.calor === 0 && F.ve < .004) F.ve = 0;
    aviva.style.opacity = Math.min(1, F.ve * 7).toFixed(3);
    aviva.style.setProperty('--m', (-12 + F.ve * 112).toFixed(1) + '%');
    toca.style.transform = `scale(${(1 + F.golpe * .022).toFixed(4)})`;
    if (med.dataset.f) med.playbackRate = 1 + F.calor * .35;
    if (F.ve === 0) {
      aviva.pause();
      F.avisado = false;
      F.forzada = false;   // tras la llamarada de la entrada, el estado de verdad
      actualizarLlamas();
    }
  }
  const n = { arde: 26, apaga: 14, brasas: 7 }[F.llama] + (F.calor * 30 | 0);
  let vivas = 0;
  for (const p of F.chispas) if (!p.d) vivas++;
  while (vivas < n) { F.chispas.push(nuevaLl(F.calor > .1 ? undefined : Math.random() * H)); vivas++; }
  c.clearRect(0, 0, W, H);
  c.globalCompositeOperation = 'lighter';
  F.chispas = F.chispas.filter(p => {
    if (p.d) {
      p.t += dt;
      if (p.t > p.d) return false;
      p.vy += 260 * dt; p.vx *= 1 - 1.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const k = 1 - p.t / p.d;
      c.strokeStyle = `rgba(255,${120 + 110 * k | 0},${30 + 110 * k | 0},${k})`;
      c.lineWidth = p.r; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * .028, p.y - p.vy * .028); c.stroke();
      return true;
    }
    p.y -= p.v * dt * (1 + F.calor); p.x += Math.sin(t / 900 + p.f) * 14 * dt;
    const k = p.y / H, al = Math.max(0, p.a * Math.min(1, k * 1.5) * (.7 + .3 * Math.sin(t / 130 + p.f * 9)));
    if (p.y < -5) { if (vivas > n) { vivas--; return false; } Object.assign(p, nuevaLl()); return true; }
    c.fillStyle = `rgba(255,${140 + 70 * k | 0},${50 + 50 * k | 0},${al})`;
    c.beginPath(); c.ellipse(p.x, p.y, p.r * .7, p.r * (1 + p.v / 50), Math.sin(t / 900 + p.f) * .3, 0, 7); c.fill();
    return true;
  });
  if (F.marco) F.marco = requestAnimationFrame(pasoLl);
}

// El final de la entrada: el medallón sale en plena llamarada
function llamarada() {
  if (quietoLl() || !elLl('llToca')) { fuego.forzada = false; actualizarLlamas(); return; }
  fuego.forzada = true;
  actualizarLlamas();
  Object.assign(fuego, { calor: 1, ve: 1, avisado: true });
  tocarVideo(elLl('llAviva'));
}

/* ── El aspecto de la app en la etapa ────────────────────────────────────── */
function aplicarTema() {
  const llamas = temaVisto() === 'llamas';
  document.body.classList.toggle('tema-llamas', llamas);
  document.querySelector('.topbar__logo-icon')?.setAttribute('src', llamas ? 'assets/logo-llamas.png' : 'assets/logo-s-green.png');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', llamas ? '#000000' : '#06140D');
  document.getElementById('hero-section')?.classList.toggle('hero-section--llamas', llamas);
  if (!llamas && fuego.llama) apagarLlamas();
}

/* ── La entrada del agujero negro ────────────────────────────────────────── */
const ENTRADA_LL_KEY = 'SL_LLAMAS_ENTRADA';
// En qué segundo del mp3 está la explosión, mirado en su onda: hay un bajón en 1,00 y el
// buscador automático se queda ahí (1,02); el golpe arranca en 0,80
const GOLPE_LL = 0.8;
const hashConcreto = h => !['', '#', '#inicio'].includes(h);
// Abierta desde una notificación (o un enlace) a algo concreto: esta vez no sale; la próxima, sí
let abiertaEnConcreto = hashConcreto(location.hash);
let entradaLl = null;                      // { capa, control, fin }: la que se está viendo
let enCursoSabida = Promise.resolve();     // init: cuando se sabe por el servidor qué etapa está en curso
const entradaVista = () => { try { return localStorage.getItem(ENTRADA_LL_KEY) === '1'; } catch { return true; } };

function quizaEntradaLlamas() {
  if (temaEnCurso() !== 'llamas' || STATE.season !== temporadaEnCursoId || entradaLl || entradaVista()) return;
  if (abiertaEnConcreto || document.hidden || agujeroPedido || estaEnRush()) return;
  if (document.querySelector('.modal.open, dialog[open], .al')) return;
  abrirEntradaLlamas();
}

const MATERIAL_LL = { video: `${RUTA_LL}bum.mp4`, sonido: 'audio/llamas/explosion.mp3', traer: traerLl };
const ESPERA_SONIDO_LL = 1500;   // con el botón del agujero: lo más que se espera al mp3
const ESPERA_CARGA_LL = 10000;   // la primera vez, el agujero es la pantalla de carga: lo más que dice «Cargando»
// Cuando se puede tocar: con bum, el sonido, el medallón, el suelo y el título, o a los 10 segundos
const cargaEntrada = cosas => Promise.race([
  Promise.all([cosas.lista, cargarFuegoLl('arde')]),
  new Promise(r => setTimeout(r, ESPERA_CARGA_LL)),
]);

function nuevaEntrada() {
  const capa = document.createElement('div');
  capa.className = 'lt';
  let acabar;
  const esta = entradaLl = { capa, control: null, pulsada: false, fin: new Promise(r => { acabar = r; }), cerrar: null };
  fuego.tapado = true;
  fuego.forzada = true;   // el fuego de la llamarada se va cargando debajo
  esta.cerrar = () => {
    if (entradaLl !== esta) return;
    entradaLl = null;
    esta.control?.destruir();
    capa.remove();
    if (fuego.tapado) { alDestapar(); fuego.forzada = false; actualizarLlamas(); }
    moverLlamas();
    acabar();
  };
  return esta;
}
function ponerInicioDebajo() {
  if (STATE.activeTab !== 'inicio') switchTab('inicio', { animar: false });
  paginaDe('inicio').scrollTop = 0;
  actualizarLlamas();
  moverLlamas();
}
function montarEntrada(esta, t, op) {
  esta.control = t.montarTransicion(esta.capa, {
    ...MATERIAL_LL,
    golpe: GOLPE_LL,
    ...op,
    alRevelar() { alDestapar(); llamarada(); moverLlamas(); },
    alAcabar() {
      // Vista: al acabar, y solo si es la de verdad (no la del admin mirándola antes de activarla)
      if (temaEnCurso() === 'llamas') { try { localStorage.setItem(ENTRADA_LL_KEY, '1'); } catch { /* saldrá otra vez */ } }
      esta.cerrar();
    },
  });
}

async function abrirEntradaLlamas() {
  if (entradaLl) return;
  const esta = nuevaEntrada();
  esta.capa.style.background = '#000';
  document.body.appendChild(esta.capa);
  ponerInicioDebajo();
  try {
    const [a, t] = await Promise.all([import('./agujero.js'), import('./llamas-transicion.js')]);
    if (entradaLl !== esta) return;
    esta.capa.removeAttribute('style');
    const preparado = t.prepararTransicion(MATERIAL_LL);
    montarEntrada(esta, t, { montarAgujero: a.montarAgujero, preparado, esperar: quietoLl() ? undefined : cargaEntrada(preparado) });
  } catch (e) {
    console.warn('[llamas] No se ha podido abrir la entrada:', e);
    esta.cerrar();
  }
}

/* ── La misma entrada, desde el agujero de «???» ── */
let preparadaLl = null;   // { t: el módulo, cosas: el vídeo y el sonido cargándose, lista }
function prepararEntradaLlamas() {
  if (preparadaLl) return preparadaLl;
  const p = preparadaLl = { t: null, cosas: null, lista: null, suelta: false };
  p.lista = import('./llamas-transicion.js').then(t => { p.t = t; if (!p.suelta) p.cosas = t.prepararTransicion(MATERIAL_LL); });
  if (!quietoLl()) cargarFuegoLl('arde');   // y el fuego de debajo
  p.lista.catch(() => { if (preparadaLl === p) preparadaLl = null; });
  return p;
}
function soltarEntradaLlamas() {   // se cierra el agujero sin usarla, o antes de que haya cargado
  if (entradaLl?.pulsada && !entradaLl.capa.isConnected) entradaLl.cerrar();
  if (!preparadaLl) return;
  preparadaLl.suelta = true;
  preparadaLl.cosas?.soltar();
  preparadaLl = null;
}

// Con el agujero que ya se está viendo ({ raiz, control }): pasa entero a la capa de la entrada, así
// que no cambia de sitio ni de tamaño, y empieza sin otro toque. alTapar(): ya está encima; toca salir
// del agujero. Todo seguido dentro del toque si está cargado: el iPhone solo deja sonar así
function entradaDesdeAgujero({ agujero, alTapar, siFalla }) {
  if (entradaLl) return;
  const p = prepararEntradaLlamas();
  preparadaLl = null;
  const esta = nuevaEntrada();
  esta.pulsada = true;
  const empezar = () => {
    if (entradaLl !== esta) { p.cosas?.soltar(); return; }
    document.body.appendChild(esta.capa);
    montarEntrada(esta, p.t, { agujero, preparado: p.cosas, espera: ESPERA_SONIDO_LL });
    esta.control.empezar();
    alTapar();
  };
  if (p.cosas) { empezar(); return; }
  p.lista.then(empezar).catch(e => {
    console.warn('[llamas] No se ha podido abrir la entrada:', e);
    esta.cerrar();
    siFalla();
  });
}

// La alarma de instalar la app no sale encima de la entrada: espera a que acabe
async function esperarEntradaLlamas() {
  await Promise.race([enCursoSabida, new Promise(r => setTimeout(r, 5000))]);
  await entradaLl?.fin;
}

/* ── Lo que se toca ──────────────────────────────────────────────────────── */
function initLlamas() {
  document.addEventListener('pointerdown', e => {
    if (e.target.closest?.('#llToca')) avivarLl(e);
    // Un vídeo que el móvil haya bloqueado arranca con el primer toque
    if (llamasActivas()) moverLlamas();
  }, { passive: true });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'llToca') avivarLl(null);
  });
  document.addEventListener('click', e => {
    const ficha = e.target.closest?.('[data-ll-ficha]');
    if (ficha) { abrirFichaCalendario(ficha.dataset.llFicha); return; }
    if (e.target.closest?.('[data-ll-entrada]')) { abrirEntradaLlamas(); return; }
    const caja = e.target.closest?.('[data-ll-play]')?.closest('[data-ll-video]');
    if (caja) {
      caja.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${caja.dataset.llVideo}?autoplay=1&rel=0&playsinline=1"
        title="${caja.dataset.llTitulo}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
      caja.dataset.llSonando = '1';
    }
  });
  window.addEventListener('resize', medirLl);
  // Una notificación a algo concreto mientras la entrada espera el toque: se quita, sin contar como vista
  window.addEventListener('hashchange', () => {
    if (!hashConcreto(location.hash)) return;
    abiertaEnConcreto = true;
    if (entradaLl && !entradaLl.pulsada && !entradaLl.capa.matches('.es-colapso, .es-bum')) entradaLl.cerrar();
  });
  document.addEventListener('visibilitychange', () => {
    moverLlamas();
    if (!document.hidden && temaVisto()) { rerenderPanel('inicio'); actualizarLlamas(); }   // ha podido cambiar el día
  });
}
// Al salir de Inicio, el vídeo del partido no sigue sonando
function pararVideoLl() {
  if (!document.querySelector('#panel-inicio [data-ll-sonando]')) return;
  htmlInicio = null;
  rerenderPanel('inicio');
}
