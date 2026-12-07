/* ═══════════════════════════════════════════════
   SHITS LEAGUE — votacion-t2-animaciones.js
   Lo que se MUEVE y SUENA en la votación de la Temporada 2. La lógica está en
   js/votacion-t2.js y js/agujero-app.js; aquí no se decide nada.
   · entrar: la cámara cruza el agujero (estrellas en hiperespacio + zumbido que sube).
   · fondo: dentro del agujero, polvo verde que gira despacio hacia el centro.
   · condiciones: cada una aparece palabra a palabra, con un latido grave.
   · la decisión: el título cae letra a letra; latido de fondo hasta que votas.
   · al elegir: SÍ → el logo sube latiendo; NO → un cuchillo cae con un corte.
   · votado: el logo sale disparado hacia arriba (SÍ) o el cuchillo atraviesa la pantalla (NO).
   · resultados: las barras se llenan con chorros de partículas y los números cuentan.
   Todo procedural (canvas 2D + Web Audio), sin archivos.
═══════════════════════════════════════════════ */

const VERDE = [31, 224, 101];
const BLANCO = [242, 245, 243];
const quieto = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const espera = ms => new Promise(r => setTimeout(r, ms));

/* ─────────────── Sonido ─────────────── */
let ac = null, salida = null, latido = 0;
function audio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    salida = ac.createGain();
    salida.gain.value = 0.9;
    // un eco corto y oscuro que da cuerpo a los golpes
    const eco = ac.createDelay(1), vuelta = ac.createGain(), oscuro = ac.createBiquadFilter();
    eco.delayTime.value = 0.19; vuelta.gain.value = 0.32; oscuro.type = 'lowpass'; oscuro.frequency.value = 900;
    salida.connect(ac.destination);
    salida.connect(eco); eco.connect(oscuro); oscuro.connect(vuelta); vuelta.connect(eco); vuelta.connect(ac.destination);
    document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function ruido(seg) {
  const a = audio(), b = a.createBuffer(1, Math.ceil(a.sampleRate * seg), a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(); s.buffer = b; return s;
}
function env(g, t, ataque, pico, caida) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(pico, t + ataque);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ataque + caida);
}
// Un latido de verdad: «pum-pum», grave y redondo (sin chasquido)
function pum(t, fuerza, base) {
  const a = ac;
  const o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 160; lp.Q.value = 0.7;
  o.frequency.setValueAtTime(base * 1.5, t); o.frequency.exponentialRampToValueAtTime(base, t + 0.09);
  o2.frequency.setValueAtTime(base * 3, t); o2.frequency.exponentialRampToValueAtTime(base * 2, t + 0.09);
  const g2 = a.createGain(); g2.gain.value = 0.25;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.9 * fuerza, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp); lp.connect(salida);
  o.start(t); o2.start(t); o.stop(t + 0.4); o2.stop(t + 0.4);
}
function corazon(fuerza = 1) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  pum(t, fuerza, 48);
  pum(t + 0.27, fuerza * 0.7, 42);
}
// el filo: «shiiing» metálico que sube, y un aire cortado
function cuchillo() {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const n = ruido(0.7), f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'bandpass'; f.Q.value = 9;
  f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(8500, t + 0.32);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
  n.connect(f); f.connect(g); g.connect(salida); n.start(t);
  const n2 = ruido(0.25), f2 = a.createBiquadFilter(), g2 = a.createGain();
  f2.type = 'highpass'; f2.frequency.value = 1800;
  g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(0.45, t + 0.01); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  n2.connect(f2); f2.connect(g2); g2.connect(salida); n2.start(t);
}
// aire que sube (el logo despegando)
function subida(seg = 1.2) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const n = ruido(seg + 0.2), f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'bandpass'; f.Q.value = 1.6;
  f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(2600, t + seg);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + seg * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + seg);
  n.connect(f); f.connect(g); g.connect(salida); n.start(t);
}
// zumbido que sube (el viaje) y acaba en un latido fuerte
function viaje(seg) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const n = ruido(seg + 0.3), f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'bandpass'; f.Q.value = 2.5;
  f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(3200, t + seg);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + seg * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + seg + 0.25);
  n.connect(f); f.connect(g); g.connect(salida); n.start(t);
  for (const [base, v] of [[48, 0.3], [72.3, 0.15]]) {
    const o = a.createOscillator(), go = a.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * 4, t + seg);
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    go.gain.setValueAtTime(0.0001, t); go.gain.exponentialRampToValueAtTime(v, t + seg * 0.85); go.gain.exponentialRampToValueAtTime(0.0001, t + seg + 0.1);
    o.connect(lp); lp.connect(go); go.connect(salida); o.start(t); o.stop(t + seg + 0.2);
  }
  setTimeout(() => corazon(1.3), seg * 1000);
}
// latido de fondo mientras se decide
function empezarLatido() {
  if (latido || !audio()) return;
  corazon(0.8);
  latido = setInterval(() => { if (!document.querySelector('.vt-final [data-voto]')) pararLatido(); else corazon(0.8); }, 1150);
}
function pararLatido() { clearInterval(latido); latido = 0; }

/* ─────────────── Siluetas: el logo (SÍ) y el cuchillo (NO) ─────────────── */
const LOGO = 'm419.16,542.41c-35.83.14-71.42-2.46-106.51-10.08-13.39-2.91-26.56-6.73-39.16-12.18-3.61-1.56-6.92-1.6-10.59-.47-25.31,7.82-50.99,14.14-77.15,18.41-23.65,3.86-47.51,5.95-71.37,4.23-35.21-2.53-64.38-17.86-87.07-45.07C6.47,472.27-2.16,443.29.45,411.09c2.42-29.81,15.54-54.65,36.87-75.36,9.15-8.88,19.58-15.92,30.91-21.64,2.61-1.32,3.3-2.29,1.79-5.1-18.09-33.76-11.64-72.26,14.58-99.37,10.96-11.33,24.24-19.28,39.18-24.39,5.85-2,5.84-2.03,2.52-7.23-17.18-26.92-7.74-63.82,20.38-78.81,14.13-7.53,29.79-10.33,45.21-13.77,4.3-.96,8.6-1.99,12.96-2.65,3.49-.53,5.08-2.06,4.84-5.71-.59-9.08,1.11-17.93,3.48-26.59,5.86-21.42,18.94-37.46,37.43-49.36,2.23-1.44,3.97-1.73,5.81.71,17.61,23.26,42.21,34.5,69.81,40.69,7.11,1.59,14.12,3.71,21.09,5.89,27.01,8.47,33.84,34.5,29.16,53.22-1.18,4.74.14,5.75,4.36,6.92,38.75,10.81,63.5,35.12,71.43,75.25,1.88,9.53,1.7,19.1-.65,28.53-.9,3.58-.23,5.74,2.99,8,38.81,27.17,56.72,64.68,54.76,111.85-.13,3.03-.12,6.24-1.12,9.03-2.18,6.13.35,9.92,4.58,14.2,33.41,33.83,40.6,88.27,17.13,129.66-19.01,33.54-47.86,52.77-86.17,57.23-8.11.94-16.42.14-24.63.14Zm-150.28-80.95c15.99-.17,35.42-3.25,53.97-10.83,22.66-9.26,40.73-23.83,51.01-46.5,10.21-22.52,12.35-46.26,8.42-70.54-2.97-18.32-12.51-32.71-27.21-43.86-11.67-8.85-24.81-14.75-38.6-19.3-12.42-4.1-24.93-7.91-37.37-11.95-6.7-2.17-13.03-5.09-18.37-9.86-11.32-10.11-10.63-26.04,1.62-35.03,8.04-5.9,17.13-8.14,27.05-7.94,17.61.37,32.83,7.1,46.77,17.21,3.07,2.22,4.51,2.36,6.37-1.34,9.03-17.94,18.29-35.77,27.55-53.59,1.2-2.3,1.35-3.6-1.38-4.93-36.21-17.55-74.05-27.22-114.4-21.2-34.94,5.22-59.89,24.79-74.63,56.94-7.6,16.56-8.95,34.21-8.27,52.22,1.19,31.52,17.11,54.3,46.44,65.71,11.93,4.64,24.29,7.9,36.49,11.68,12.64,3.92,25.46,7.47,36.37,15.43,6.7,4.88,11.22,11.15,11.51,19.77.47,13.76-6.17,23.47-20.03,28.87-15.94,6.21-31.74,3.77-47.21-1.78-14.96-5.36-27.77-14.38-39.68-24.72-1.81-1.57-2.88-2.34-4.37.49-10.1,19.27-20.31,38.49-30.58,57.67-1.21,2.25-.77,3.41,1.29,4.8,31.22,21.08,65.47,32.49,107.23,32.58Z';
const SVG_LOGO = `<svg viewBox="0 0 544 543" aria-hidden="true"><path d="${LOGO}" fill="currentColor" fill-rule="evenodd"/></svg>`;
const SVG_CUCHILLO = '<svg viewBox="0 0 100 300" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M40 6h22a6 6 0 0 1 6 6v84H34V12a6 6 0 0 1 6-6Zm11 22a5 5 0 1 0 0 .1Zm0 34a5 5 0 1 0 0 .1ZM26 96h50a4 4 0 0 1 0 12H26a4 4 0 0 1 0-12Zm10 16h30v104q0 50-30 82Z"/></svg>';

/* ─────────────── Partículas (un único canvas detrás de la votación) ─────────────── */
let fondo = null;
function montarFondo(vt) {
  if (fondo && fondo.vt === vt && document.contains(fondo.cv)) return fondo;
  fondo?.parar();
  const capa = vt.parentNode;
  const cv = document.createElement('canvas');
  cv.className = 'vt-fondo';
  capa.insertBefore(cv, vt);
  const c = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, raf = 0, vivo = true, t0 = performance.now();
  const medir = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = capa.clientWidth; H = capa.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  medir();
  const ro = new ResizeObserver(medir); ro.observe(capa);

  const N = quieto() ? 50 : 170;
  const polvo = Array.from({ length: N }, () => nuevoPolvo(true));
  function nuevoPolvo(alAzar) {
    const r = alAzar ? 0.15 + Math.random() * 0.9 : 0.75 + Math.random() * 0.35;
    return { r, a: Math.random() * 7, v: (0.05 + Math.random() * 0.08) / (0.3 + r), s: 0.6 + Math.random() * 1.6, k: Math.random() };
  }
  const chispas = [];          // {x,y,vx,vy,vida,max,col,s,tx,ty}
  const ondas = [];            // {x,y,t0,dur,col}
  let destello = null;         // {col,t0,dur}
  let atraer = null;           // {x,y,fuerza}

  function frame(now) {
    if (!vivo) return;
    if (!document.contains(vt)) { parar(); return; }
    const t = (now - t0) / 1000;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(3,5,4,0.42)';
    c.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H * 0.46, R = Math.hypot(W, H) * 0.55;
    // resplandor del centro, respirando
    let g = c.createRadialGradient(cx, cy, 0, cx, cy, R * 0.9);
    g.addColorStop(0, `rgba(${VERDE},${0.07 + Math.sin(t * 0.8) * 0.02})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    // polvo en espiral hacia el centro
    for (const p of polvo) {
      p.a += p.v / 60;
      p.r -= 0.0007 * (1.2 - p.r);
      if (p.r < 0.05) Object.assign(p, nuevoPolvo(false));
      let x = cx + Math.cos(p.a) * p.r * R, y = cy + Math.sin(p.a) * p.r * R * 0.8;
      if (atraer) { x += (atraer.x - x) * atraer.fuerza * (0.4 + p.k * 0.6); y += (atraer.y - y) * atraer.fuerza * (0.4 + p.k * 0.6); }
      const al = Math.min(1, p.r * 1.6) * (0.25 + 0.5 * p.k);
      c.fillStyle = `rgba(${p.k > 0.85 ? '200,255,220' : VERDE},${al})`;
      c.fillRect(x, y, p.s, p.s);
    }
    // chispas
    for (let i = chispas.length - 1; i >= 0; i--) {
      const s = chispas[i];
      s.vida += 1 / 60;
      if (s.tx != null) { s.vx += (s.tx - s.x) * 0.012; s.vy += (s.ty - s.y) * 0.012; s.vx *= 0.86; s.vy *= 0.86; }
      else { s.vx *= 0.965; s.vy = s.vy * 0.965 + 0.04; }
      s.x += s.vx; s.y += s.vy;
      const k = 1 - s.vida / s.max;
      if (k <= 0 || (s.tx != null && Math.hypot(s.tx - s.x, s.ty - s.y) < 3)) { chispas.splice(i, 1); continue; }
      c.strokeStyle = `rgba(${s.col},${k})`;
      c.lineWidth = s.s;
      c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - s.vx * 2.2, s.y - s.vy * 2.2); c.stroke();
    }
    // ondas
    for (let i = ondas.length - 1; i >= 0; i--) {
      const o = ondas[i], k = Math.max(0, (now - o.t0) / o.dur);
      if (k >= 1) { ondas.splice(i, 1); continue; }
      const e = 1 - Math.pow(1 - k, 3);
      c.strokeStyle = `rgba(${o.col},${(1 - k) * 0.9})`;
      c.lineWidth = 1.5 + (1 - k) * 6;
      c.beginPath(); c.arc(o.x, o.y, e * Math.hypot(W, H) * 0.8, 0, 7); c.stroke();
    }
    // destello de pantalla
    if (destello) {
      const k = Math.max(0, (now - destello.t0) / destello.dur);
      if (k >= 1) destello = null;
      else { c.fillStyle = `rgba(${destello.col},${Math.pow(1 - k, 2) * destello.fuerza})`; c.fillRect(0, 0, W, H); }
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  function parar() { vivo = false; cancelAnimationFrame(raf); ro.disconnect(); cv.remove(); pararLatido(); if (fondo?.cv === cv) fondo = null; }

  const local = el => { const r = el.getBoundingClientRect(), b = capa.getBoundingClientRect(); return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2, w: r.width, h: r.height }; };
  fondo = {
    vt, cv, parar, local,
    chispa(x, y, n, col = VERDE, fuerza = 6) {
      if (quieto()) n = Math.min(n, 12);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 7, v = fuerza * (0.3 + Math.random());
        chispas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - fuerza * 0.2, vida: 0, max: 0.8 + Math.random() * 0.9, col, s: 1 + Math.random() * 1.6 });
      }
    },
    chorro(x0, y0, x1, y1, n, col = VERDE) { // partículas que vuelan hasta un punto
      for (let i = 0; i < n; i++) {
        setTimeout(() => chispas.push({ x: x0 + (Math.random() - 0.5) * 60, y: y0 + (Math.random() - 0.5) * 30, vx: (Math.random() - 0.5) * 9, vy: -2 - Math.random() * 6, vida: 0, max: 3, col, s: 1.2 + Math.random() * 1.5, tx: x1 + (Math.random() - 0.5) * 8, ty: y1 + (Math.random() - 0.5) * 6 }), i * 14);
      }
    },
    onda(x, y, col = VERDE, dur = 1100) { ondas.push({ x, y, t0: performance.now(), dur, col }); },
    destello(col = VERDE, dur = 700, fuerza = 0.85) { destello = { col, t0: performance.now(), dur, fuerza }; },
    atraer(x, y, fuerza) { atraer = fuerza ? { x, y, fuerza } : null; },
  };
  return fondo;
}

/* ─────────────── Texto que aparece palabra a palabra ─────────────── */
function trocear(el) {
  if (el.dataset.troceado) return [...el.querySelectorAll('.vt-palabra')];
  el.dataset.troceado = '1';
  el.innerHTML = el.textContent.split(/(\s+)/).map(w => (/^\s+$/.test(w) ? w : `<span class="vt-palabra">${w}</span>`)).join('');
  return [...el.querySelectorAll('.vt-palabra')];
}
function letras(el) {
  if (el.dataset.troceado) return [...el.querySelectorAll('.vt-letra')];
  el.dataset.troceado = '1';
  el.innerHTML = el.textContent.split(' ').map(w => `<span class="vt-trozo">${[...w].map(ch => `<span class="vt-letra">${ch}</span>`).join('')}</span>`).join(' ');
  return [...el.querySelectorAll('.vt-letra')];
}

/* ─────────────── Pantallas ─────────────── */
function condiciones(scroll, f) {
  const vistas = new WeakSet();
  const revelar = sec => {
    if (vistas.has(sec)) return;
    vistas.add(sec);
    sec.classList.add('vt-viva');
    const texto = sec.querySelector('.vt-texto');
    const palabras = trocear(texto);
    const paso = quieto() ? 0 : Math.min(70, 1600 / palabras.length);
    palabras.forEach((p, i) => { p.style.animationDelay = `${0.35 + (i * paso) / 1000}s`; });
    // número grande de fondo, como en el vídeo
    if (!sec.querySelector('.vt-num')) sec.insertAdjacentHTML('afterbegin', `<span class="vt-num" aria-hidden="true">0${sec.dataset.condicion}</span>`);
    if (!sec.querySelector('.vt-firma')) sec.querySelector('.vt-centro').insertAdjacentHTML('beforeend', '<i class="vt-firma" aria-hidden="true"></i>');
    corazon(0.7);
    setTimeout(() => {
      const r = f.local(texto);
      f.chispa(r.x - r.w / 2 + 6, r.y - r.h / 2, 26, VERDE, 4);
      f.onda(r.x, r.y, VERDE, 900);
    }, 150);
  };
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    if (e.target.classList.contains('vt-final')) final(e.target, f);
    else if (e.target.classList.contains('vt-resultados')) resultados(e.target, f);
    else revelar(e.target);
  }), { root: scroll, threshold: 0.4 });
  scroll.querySelectorAll('.vt-condicion, .vt-final, .vt-resultados').forEach(s => io.observe(s));
}

function final(sec, f) {
  if (sec.dataset.visto) return;
  sec.dataset.visto = '1';
  sec.classList.add('vt-viva');
  const titulo = sec.querySelector('.vt-titulo');
  const ls = letras(titulo);
  ls.forEach((l, i) => { l.style.animationDelay = `${0.2 + i * 0.055}s`; });
  const fin = 200 + ls.length * 55;
  setTimeout(() => {
    corazon(1.2);
    f.destello(BLANCO, 420, 0.25);
    const r = f.local(titulo);
    f.onda(r.x, r.y, BLANCO, 1300);
    f.chispa(r.x, r.y, 60, BLANCO, 7);
  }, fin);
  setTimeout(() => {
    const p = sec.querySelector('.vt-pregunta');
    if (p) { const r = f.local(p); f.chispa(r.x, r.y, 30, VERDE, 4); }
    const b = sec.querySelector('.vt-botones');
    if (b) { const r = f.local(b); f.atraer(r.x, r.y, 0.18); }
    if (sec.querySelector('[data-voto]')) empezarLatido();
  }, fin + 700);
}

function resultados(el, f) {
  if (el.dataset.animado) return;
  el.dataset.animado = '1';
  const animarBarras = () => {
    const barras = [...el.querySelectorAll('.vt-barra')];
    if (!barras.length) return false;
    barras.forEach((b, i) => {
      const i_ = b.querySelector('.vt-barra__fondo i'), objetivo = i_.style.width;
      i_.style.transition = 'none'; i_.style.width = '0%';
      const cab = b.querySelector('.vt-barra__cab span');
      const [n, pct] = (cab?.textContent || '').match(/\d+/g)?.map(Number) || [0, 0];
      setTimeout(() => {
        i_.style.transition = 'width 1.6s cubic-bezier(.2,.8,.2,1)';
        i_.style.width = objetivo;
        const r = f.local(b.querySelector('.vt-barra__fondo'));
        const col = b.classList.contains('vt-barra--si') ? VERDE : BLANCO;
        f.chorro(r.x, r.y + 220, r.x - r.w / 2 + (r.w * pct) / 100, r.y, 18 + Math.min(40, n * 4), col);
        const t0 = performance.now();
        const contar = now => {
          const k = Math.max(0, Math.min(1, (now - t0) / 1500)), e = 1 - Math.pow(1 - k, 3);
          if (cab) cab.textContent = `${Math.round(n * e)} · ${Math.round(pct * e)} %`;
          if (k < 1) requestAnimationFrame(contar);
          else { f.chispa(r.x - r.w / 2 + (r.w * pct) / 100, r.y, 14, col, 3); }
        };
        requestAnimationFrame(contar);
      }, 500 + i * 450);
    });
    return true;
  };
  pararLatido();
  f.atraer(0, 0, 0);
  if (!animarBarras()) {
    const hueco = el.querySelector('[data-hueco-recuento]');
    if (hueco) {
      const mo = new MutationObserver(() => { if (animarBarras()) mo.disconnect(); });
      mo.observe(hueco, { childList: true });
    }
  }
}

/* ─────────────── Lo que usa votacion-t2.js ─────────────── */
export const animaciones = {
  // Del agujero a la votación: estrellas en hiperespacio mientras el agujero crece
  async entrar(control) {
    const capa = document.querySelector('.agujero-capa') || document.body;
    const dur = quieto() ? 400 : 1700;
    if (!quieto()) viaje(dur / 1000);
    const cv = document.createElement('canvas');
    cv.className = 'vt-hiper';
    capa.appendChild(cv);
    const c = cv.getContext('2d'), dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = capa.clientWidth || innerWidth, H = capa.clientHeight || innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cx = W / 2, cy = H * 0.46;
    const est = Array.from({ length: 320 }, () => ({ a: Math.random() * 7, d: 10 + Math.random() * Math.hypot(W, H) * 0.5, v: 1 + Math.random() * 2.2 }));
    const t0 = performance.now();
    const control_ = control.entrar();
    await new Promise(fin => {
      const frame = now => {
        const k = Math.max(0, Math.min(1, (now - t0) / dur)), acel = Math.pow(k, 2.4);
        c.globalCompositeOperation = 'source-over';
        c.clearRect(0, 0, W, H);   // transparente: detrás se ve el agujero creciendo
        c.globalCompositeOperation = 'lighter';
        for (const s of est) {
          const d0 = s.d, d1 = s.d + s.v * (1.5 + acel * 55) * (0.4 + s.d / 300);
          s.d = d1;
          if (d1 > Math.hypot(W, H)) { s.d = 4 + Math.random() * 30; continue; }
          const al = Math.min(1, d1 / 80) * (0.55 + acel * 0.45);
          c.strokeStyle = `rgba(${d1 < 160 ? '200,255,220' : VERDE},${al})`;
          c.lineWidth = 0.8 + acel * 2.2;
          c.beginPath();
          const dc = Math.max(0, d1 - (d1 - d0) * 5);
          c.moveTo(cx + Math.cos(s.a) * dc, cy + Math.sin(s.a) * dc);
          c.lineTo(cx + Math.cos(s.a) * d1, cy + Math.sin(s.a) * d1);
          c.stroke();
        }
        if (k > 0.82) { c.globalCompositeOperation = 'source-over'; c.fillStyle = `rgba(${VERDE},${(k - 0.82) / 0.18 * 0.55})`; c.fillRect(0, 0, W, H); }
        if (k < 1) requestAnimationFrame(frame); else fin();
      };
      requestAnimationFrame(frame);
    });
    await control_;
    cv.classList.add('vt-hiper--fuera');   // se funde con el destello verde
    setTimeout(() => cv.remove(), 900);
  },

  // Cada pantalla nueva del flujo
  mostrar(el) {
    const vt = el.closest('.vt');
    if (!vt) return;
    const f = montarFondo(vt);
    if (el.classList.contains('vt-confirmar')) {
      // Antes de la confirmación: SÍ → el logo sube latiendo; NO → cae un cuchillo con un corte
      const si = !!el.querySelector('.es-si');
      el.classList.add('vt-aparece-caja', si ? 'vt-elige-si' : 'vt-elige-no');
      el.insertAdjacentHTML('afterbegin', `<div class="vt-icono" aria-hidden="true">${si ? SVG_LOGO : SVG_CUCHILLO}</div>${si ? '' : '<i class="vt-tajo" aria-hidden="true"></i>'}`);
      if (si) { corazon(1); setTimeout(() => corazon(0.8), 1150); }
      else setTimeout(cuchillo, 180);
      setTimeout(() => {
        const ic = el.querySelector('.vt-icono');
        if (!ic) return;
        const r = f.local(ic);
        f.chispa(r.x, si ? r.y : r.y + r.h / 2, si ? 40 : 30, si ? VERDE : BLANCO, si ? 5 : 7);
      }, si ? 350 : 420);
      return;
    }
    el.classList.add('vt-aparece');
    if (el.classList.contains('vt-scroll')) condiciones(el, f);
    else if (el.classList.contains('vt-resultados')) resultados(el, f);
  },

  // Con el voto ya guardado, antes de los resultados
  async votado(el, si) {
    pararLatido();
    const f = fondo;
    const caja = el.querySelector('.vt-caja') || el;
    const r = f ? f.local(caja) : null;
    el.classList.remove('vt-elige-si', 'vt-elige-no');
    el.innerHTML = `<div class="vt-despedida ${si ? 'es-si' : 'es-no'}" aria-live="polite">
        <div class="vt-icono">${si ? SVG_LOGO : SVG_CUCHILLO}</div>
        ${si ? '' : '<i class="vt-tajo vt-tajo--grande"></i>'}
        <p>Voto registrado</p>
      </div>`;
    if (si) {
      corazon(1.4);
      setTimeout(() => subida(1.1), 500);
      if (f && r) {
        f.atraer(0, 0, 0);
        f.onda(r.x, r.y, VERDE, 1500);
        setTimeout(() => { f.destello(VERDE, 900, 0.35); f.chorro(r.x, r.y + 120, r.x, -80, quieto() ? 20 : 90, VERDE); }, 600);
      }
    } else {
      setTimeout(cuchillo, 300);
      setTimeout(() => corazon(0.9), 620);
      if (f && r) {
        f.atraer(0, 0, 0);
        setTimeout(() => { f.destello(BLANCO, 500, 0.3); f.chispa(r.x, r.y, quieto() ? 20 : 80, BLANCO, 9); }, 620);
      }
    }
    await espera(quieto() ? 600 : 2100);
  },
};
