// ═══════════════════════════════════════════════
// En llamas: el fuego de las cartas de Plantilla. Arden más las de quien más viene, y lo reciente pesa
// más; ninguna se apaga del todo. Un solo vídeo (cartas-fuego.mp4) con los cinco niveles uno al lado de
// otro, de casi apagado a muy encendido, en dos filas (la misma llama a destiempo, para que dos vecinas no
// ardan igual); cada carta pinta el suyo en su <canvas>, y solo las que se ven.
// ═══════════════════════════════════════════════
const NIVEL_LL = { ancho: 288, alto: 384, cuantos: 5 };
const MITAD_FUEGO_DIAS = 60;   // a los 60 días, un partido pesa la mitad; a los 120, la cuarta parte
const FUEGO_ANTERIOR_KEY = 'SL_LLAMAS_ANTERIOR';

// partidos: [{ fecha, jugadores }] ya jugados. Devuelve { nombre: 0…4 }
// Va por puestos, no por la cifra: así nunca arden todas a tope. Los empatados comparten puesto
function nivelesFuego(nombres, partidos, hoy, resolver = resolverNombre) {
  const peso = Object.fromEntries(nombres.map(n => [n, 0]));
  for (const p of partidos) {
    const dias = (Date.parse(hoy) - Date.parse(p.fecha)) / 864e5;
    if (!(dias >= 0)) continue;
    new Set(p.jugadores.map(resolver)).forEach(n => { if (n in peso) peso[n] += 0.5 ** (dias / MITAD_FUEGO_DIAS); });
  }
  const igual = (a, b) => Math.abs(a - b) < 1e-9;
  return Object.fromEntries(nombres.map(n => {
    if (!peso[n]) return [n, 0];
    const menos = nombres.filter(m => peso[m] < peso[n] && !igual(peso[m], peso[n])).length;
    const mismos = nombres.filter(m => igual(peso[m], peso[n])).length;
    const puesto = (menos + mismos / 2) / nombres.length;   // 0, el que menos; 1, el que más
    return [n, puesto > .8 ? 4 : puesto > .58 ? 3 : puesto > .3 ? 2 : 1];
  }));
}

const jugadosPara = l => l.filter(j => j.fecha && j.con_resultado).map(j => ({ fecha: j.fecha, jugadores: [...j.jugadores_local, ...j.jugadores_visitante] }));

// Los partidos de la temporada de antes: cuentan para el fuego y se van apagando solos. Una vez al día
async function partidosAnterior() {
  const t = TEMPORADAS[TEMPORADAS.findIndex(x => x.id === STATE.season) + 1];
  if (!t?.hoja) return [];
  const hoy = fechaDeHoy();
  try {
    const g = JSON.parse(localStorage.getItem(FUEGO_ANTERIOR_KEY));
    if (g?.id === t.id && g.dia === hoy) return g.partidos;
  } catch { /* se vuelve a pedir */ }
  try {
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${t.hoja}/values/${SHEET_JORNADAS}?key=${SHEETS_KEY}`, { cache: 'no-store' });
    if (!r.ok) return [];
    const partidos = parseSheet(await r.json()).filter(f => f.goles_local !== '' && f.goles_visitante !== '')
      .map(f => ({ fecha: normalizarFecha(f.fecha), jugadores: [...splitNombres(f.jugadores_local), ...splitNombres(f.jugadores_visitante)] }));
    try { localStorage.setItem(FUEGO_ANTERIOR_KEY, JSON.stringify({ id: t.id, dia: hoy, partidos })); } catch { /* sin sitio */ }
    return partidos;
  } catch { return []; }
}

// Las páginas que no se ven están ocultas, pero en su sitio: no basta con el IntersectionObserver
const cartasALaVista = () => fuegoCartas.vistas.size > 0 && !document.hidden && !!fuegoCartas.panel?.isConnected && getComputedStyle(fuegoCartas.panel).visibility !== 'hidden';

const fuegoCartas = { panel: null, video: null, ojo: null, vistas: new Set(), niveles: {}, marco: 0, hora: -1 };

function videoCartas() {
  if (fuegoCartas.video) return fuegoCartas.video;
  const v = fuegoCartas.video = document.createElement('video');
  v.muted = v.loop = v.playsInline = true;
  v.preload = 'auto';
  v.src = `${RUTA_LL}cartas-fuego.mp4`;
  // En móviles, en la página pero sin verse: alguno no reproduce un vídeo suelto. Con ratón, fuera (Opera)
  if (!conLienzo()) {
    v.className = 'll-cartas-video';
    v.setAttribute('aria-hidden', 'true');
    document.body.append(v);
  }
  v.addEventListener('loadeddata', () => { if (quietoLl()) v.currentTime = 1; });
  v.addEventListener('seeked', () => { if (quietoLl()) pintarFuegoCartas(); });
  return v;
}

function pintarFuegoCartas() {
  const { video: v, vistas, niveles } = fuegoCartas, { ancho, alto } = NIVEL_LL;
  if (!v || v.readyState < 2) return;
  vistas.forEach(c => c.getContext('2d').drawImage(v, (niveles[c.dataset.llFuego] ?? 0) * ancho, c.dataset.fila * alto, ancho, alto, 0, 0, ancho, alto));
}

function pasoFuegoCartas() {
  const F = fuegoCartas;
  F.marco = 0;
  if (!cartasALaVista()) { F.video.pause(); return; }
  if (F.video.currentTime !== F.hora) { F.hora = F.video.currentTime; pintarFuegoCartas(); }
  F.marco = requestAnimationFrame(pasoFuegoCartas);
}

// Solo en marcha con alguna carta a la vista: al salir de Plantilla se para sola, y js/paginas.js avisa al volver
function moverFuegoCartas() {
  const F = fuegoCartas;
  if (!cartasALaVista()) return;
  const v = videoCartas();
  if (quietoLl()) { pintarFuegoCartas(); return; }
  if (v.paused) v.play().catch(() => { /* ahorro de batería: se quedan sin fuego */ });
  if (!F.marco) F.marco = requestAnimationFrame(pasoFuegoCartas);
}

// Al pintar la Plantilla
function montarFuegoCartas(panel) {
  const F = fuegoCartas;
  F.ojo?.disconnect();
  F.vistas.clear();
  F.panel = panel;
  const lienzos = [...panel.querySelectorAll('[data-ll-fuego]')];
  if (!lienzos.length) return;
  lienzos.forEach((c, i) => { c.dataset.fila = (i >> 1) % 2; });
  const nombres = lienzos.map(c => c.dataset.llFuego), suyos = jugadosPara(STATE.jornadas), hoy = fechaDeHoy();
  const repartir = antes => { F.niveles = nivelesFuego(nombres, [...antes, ...suyos], hoy); if (quietoLl()) pintarFuegoCartas(); };
  repartir([]);
  partidosAnterior().then(repartir);
  F.ojo = new IntersectionObserver(l => {
    // En la pestaña de al lado, las cartas tocan el borde de la pantalla: cuenta como verse, con área cero
    l.forEach(e => (e.intersectionRatio >= .01 ? F.vistas.add(e.target) : F.vistas.delete(e.target)));
    moverFuegoCartas();
  }, { rootMargin: '60px 0px', threshold: [0, .01] });
  lienzos.forEach(c => F.ojo.observe(c));
}
document.addEventListener('visibilitychange', moverFuegoCartas);
