// La entrada de «Shits League en llamas»: el agujero negro se colapsa y estalla en llamas.
// montarTransicion(capa, { montarAgujero, video, alRevelar, alAcabar })
//   capa:          un elemento vacío, a pantalla completa (llamas-transicion.css → .lt)
//   montarAgujero: el de js/agujero.js, sin cambios
//   video:         la ruta de bum.mp4
//   sonido:        la ruta del mp3 de la explosión (opcional)
//   golpe:         en qué segundo del mp3 está el golpe (opcional: si no se pone, lo busca solo)
//   alRevelar():   la sección tiene que estar ya pintada debajo: empieza a verse
//   alAcabar():    se ha terminado; aquí se quita la capa y se apunta como vista
//   agujero:       { raiz, control } de un agujero ya montado (opcional): se usa ese mismo, tal como está en la
//                  pantalla, en vez de montar otro. Lo que quede suyo se destruye aquí
//   preparado:     lo de prepararTransicion, si ya se ha cargado antes (opcional)
//   esperar:       una promesa (opcional): hasta que se cumpla, el agujero dice «Cargando» y no se empieza al tocar
//   espera:        cuánto se espera al sonido, en ms, si al empezar aún no ha llegado (0 si no se pone)
// Devuelve { empezar(), destruir() }. Empieza sola al tocar la pantalla.
const COLAPSO = 2100, SILENCIO = 520, REVELAR = 420, FIN = 2900;

// El vídeo y el sonido, cargándose (lista: cuando están los dos). Lo usa una sola transición; si al final no hay
// ninguna, soltar(). traer(ruta): baja el vídeo entero antes de ponerlo (opcional): el iPhone no lo carga hasta el play
export function prepararTransicion({ video, sonido, traer }) {
  // Con ratón, pintado en un lienzo (js/lienzo-video.js): sin el botón que pone Opera sobre los vídeos
  const bum = typeof conLienzo === 'function' && conLienzo() ? lienzoDeVideo(document.createElement('canvas')) : document.createElement('video');
  bum.className = 'lt-bum'; bum.muted = true; bum.loop = false; bum.playsInline = true; bum.preload = 'auto';
  let puesto = false;
  const p = { bum, ctx: null, pista: null, carga: Promise.resolve(), lista: null,
    poner() { if (!puesto) { puesto = true; bum.src = video; } },
    soltar() { puesto = true; bum.removeAttribute('src'); bum.load(); if (p.ctx && p.ctx.state !== 'closed') p.ctx.close(); } };
  const AC = sonido && (window.AudioContext || window.webkitAudioContext);
  if (AC) {
    p.ctx = new AC();
    p.carga = fetch(sonido).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); })
      .then(b => new Promise((si, no) => p.ctx.decodeAudioData(b, si, no)))
      .then(b => { p.pista = b; }).catch(e => console.warn('[llamas] sin sonido:', e));
  }
  const traido = traer ? traer(video) : null;
  if (traido) traido.then(p.poner); else p.poner();
  p.lista = Promise.all([traido, p.carga]);
  return p;
}

export function montarTransicion(capa, op) {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  capa.className = 'lt';
  capa.innerHTML = `<div class="lt-hueco"><div class="lt-ag"></div></div><i class="lt-punto"></i><i class="lt-luz"></i>`;
  const negro = document.createElement('div');
  negro.className = 'lt-negro';
  capa.before(negro);
  const $ = q => capa.querySelector(q);
  const hueco = $('.lt-hueco'), punto = $('.lt-punto'), luz = $('.lt-luz');
  const listo = op.preparado ?? prepararTransicion(op), { bum, ctx } = listo;
  luz.before(bum);
  if (op.agujero) $('.lt-ag').appendChild(op.agujero.raiz);
  let ag = op.agujero ? op.agujero.control : op.montarAgujero($('.lt-ag'), { fase: 'agujero', cargando: !!op.esperar });
  let puede = !op.esperar;
  op.esperar?.then(() => { if (vivo) { puede = true; ag?.cargando?.(false); } });
  let en = false, vivo = true, relojes = [];
  const luego = (ms, f) => relojes.push(setTimeout(() => vivo && f(), ms));

  // ── sonido: un archivo de verdad (op.sonido). Su golpe cae justo en la explosión, tenga el silencio o la
  // subida que tenga delante: lo que va antes del golpe suena durante el colapso. Sin archivo, en silencio ──
  // En qué segundo empieza el golpe: el tramo más fuerte del archivo y, desde ahí, hacia atrás hasta donde arranca
  function buscarGolpe(b) {
    const d = b.getChannelData(0), n = Math.round(b.sampleRate * .02), v = [];
    for (let i = 0; i + n <= d.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) s += d[j] * d[j]; v.push(Math.sqrt(s / n)); }
    let k = v.indexOf(Math.max(...v));
    const suelo = v[k] * .4;
    while (k > 0 && v[k - 1] > suelo) k--;
    return k * .02;
  }
  function sonar() {   // con el toque: programa el archivo para que el golpe caiga en la explosión
    if (!ctx) return;
    const { pista } = listo;
    if (!pista) return;
    const golpe = op.golpe ?? buscarGolpe(pista), falta = (COLAPSO + SILENCIO) / 1000 - golpe;
    const s = ctx.createBufferSource();
    s.buffer = pista; s.connect(ctx.destination);
    s.start(ctx.currentTime + Math.max(0, falta), Math.max(0, -falta));
    s.onended = () => ctx.close();   // si dura más que la animación, termina de sonar
    capa.dataset.golpe = golpe.toFixed(2);
    sonando = true;
  }
  // Mientras el agujero se aleja: una aspiración que sube, hasta el silencio de antes de la explosión. No lleva archivo
  function aspirar() {
    if (!ctx || ctx.state === 'closed') return;
    const t0 = ctx.currentTime + .02, dur = COLAPSO / 1000, fin = t0 + dur;
    const sale = ctx.createGain();
    sale.gain.setValueAtTime(.8, t0); sale.gain.setValueAtTime(.8, fin - .03); sale.gain.linearRampToValueAtTime(0, fin);
    sale.connect(ctx.destination);
    const ruido = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate), d = ruido.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const aire = ctx.createBufferSource(), filtro = ctx.createBiquadFilter(), ga = ctx.createGain();
    aire.buffer = ruido; filtro.type = 'bandpass'; filtro.Q.value = 1.6;
    filtro.frequency.setValueAtTime(180, t0); filtro.frequency.exponentialRampToValueAtTime(2600, fin);
    ga.gain.setValueAtTime(.01, t0); ga.gain.exponentialRampToValueAtTime(.5, fin);
    aire.connect(filtro); filtro.connect(ga); ga.connect(sale);
    const tono = ctx.createOscillator(), gt = ctx.createGain();
    tono.frequency.setValueAtTime(48, t0); tono.frequency.exponentialRampToValueAtTime(210, fin);
    gt.gain.setValueAtTime(.02, t0); gt.gain.exponentialRampToValueAtTime(.32, fin);
    tono.connect(gt); gt.connect(sale);
    aire.start(t0); aire.stop(fin); tono.start(t0); tono.stop(fin);
  }
  let sonando = false;

  function acabar() { if (vivo) op.alAcabar?.(); }

  function empezar() {
    if (en || !puede) return;
    en = true;
    listo.poner();   // si aún no ha llegado, que venga ya
    if (quieto) {
      op.alRevelar?.();
      capa.style.transition = 'opacity .5s'; capa.style.opacity = '0'; negro.classList.add('es-fuera');
      luego(550, acabar);
      return;
    }
    ctx?.resume();   // con el toque, aunque el archivo aún no haya llegado
    // con este toque se desbloquea también el vídeo (iPhone), que espera parado en el principio
    bum.play().then(() => { if (!capa.classList.contains('es-bum')) { bum.pause(); bum.currentTime = 0; } }).catch(() => {});
    if (ctx && !listo.pista && op.espera) Promise.race([listo.carga, new Promise(r => setTimeout(r, op.espera))]).then(() => { if (vivo) colapsar(); });
    else colapsar();
  }
  function colapsar() {
    aspirar();
    sonar();
    capa.classList.add('es-colapso');
    ag.alejar(COLAPSO);
    punto.animate([
      { opacity: 0, transform: 'scale(.2)', offset: 0 }, { opacity: 0, transform: 'scale(.3)', offset: .66 },
      { opacity: 1, transform: 'scale(1)', offset: .8 }, { opacity: 1, transform: 'scale(.35)', offset: .96 }, { opacity: 0, transform: 'scale(.1)' },
    ], { duration: COLAPSO + SILENCIO, fill: 'forwards' });
    luego(COLAPSO, () => { ag?.destruir(); ag = null; hueco.remove(); });
    luego(COLAPSO + SILENCIO, () => {
      capa.classList.add('es-bum');
      bum.play().catch(() => {});
      bum.animate([{ transform: 'scale(1.15)' }, { transform: 'scale(1.75)' }], { duration: FIN, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' });
      luz.animate([{ opacity: 1 }, { opacity: 1, offset: .22 }, { opacity: 0 }], { duration: 700, easing: 'ease-out', fill: 'forwards' });
      luego(REVELAR, () => { op.alRevelar?.(); negro.classList.add('es-fuera'); });
      luego(FIN, acabar);
    });
  }
  capa.addEventListener('pointerdown', empezar);
  const tecla = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); empezar(); } };
  addEventListener('keydown', tecla);

  return {
    empezar,
    destruir() {
      vivo = false; relojes.forEach(clearTimeout); removeEventListener('keydown', tecla);
      ag?.destruir(); ag = null; if (sonando) { bum.removeAttribute('src'); bum.load(); } else listo.soltar(); negro.remove(); capa.remove();
    },
  };
}
