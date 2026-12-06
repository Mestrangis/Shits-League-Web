/* ═══════════════════════════════════════════════
   SHITS LEAGUE — votacion-t2-animaciones.js
   Lo que se MUEVE y SUENA en la votación de la Temporada 2. La lógica está en
   js/votacion-t2.js y js/agujero-app.js; aquí no se decide nada.
   · entrar: la cámara cruza el agujero (estrellas en hiperespacio + zumbido que sube).
   · fondo: dentro del agujero, polvo verde que gira despacio hacia el centro.
   · condiciones: cada una aparece palabra a palabra, con un golpe grave y una chispa.
   · la decisión: el título cae letra a letra; latido de fondo hasta que votas.
   · votado: destello, onda expansiva, explosión de partículas y un golpe enorme.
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
// golpe grave: sub que cae + chasquido filtrado
function golpe(fuerza = 1, grave = 55) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const o = a.createOscillator(), g = a.createGain();
  o.frequency.setValueAtTime(grave * 2.2, t); o.frequency.exponentialRampToValueAtTime(grave * 0.55, t + 0.9);
  env(g, t, 0.008, 0.75 * fuerza, 1.1 + fuerza * 0.6);
  o.connect(g); g.connect(salida); o.start(t); o.stop(t + 2.5);
  const n = ruido(0.6), f = a.createBiquadFilter(), gn = a.createGain();
  f.type = 'lowpass'; f.frequency.setValueAtTime(2400 * fuerza + 400, t); f.frequency.exponentialRampToValueAtTime(120, t + 0.5);
  env(gn, t, 0.004, 0.35 * fuerza, 0.45);
  n.connect(f); f.connect(gn); gn.connect(salida); n.start(t);
}
// zumbido que sube (el viaje) y cae en un golpe
function viaje(seg) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  const n = ruido(seg + 0.3), f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'bandpass'; f.Q.value = 2.5;
  f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(4200, t + seg);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + seg * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + seg + 0.25);
  n.connect(f); f.connect(g); g.connect(salida); n.start(t);
  for (const [base, v] of [[48, 0.35], [72.3, 0.18]]) {
    const o = a.createOscillator(), go = a.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * 4, t + seg);
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    go.gain.setValueAtTime(0.0001, t); go.gain.exponentialRampToValueAtTime(v, t + seg * 0.85); go.gain.exponentialRampToValueAtTime(0.0001, t + seg + 0.1);
    o.connect(lp); lp.connect(go); go.connect(salida); o.start(t); o.stop(t + seg + 0.2);
  }
  setTimeout(() => golpe(1.3, 42), seg * 1000);
}
// brillo agudo y suave (las chispas)
function brillo(nota = 880, v = 0.08) {
  const a = audio(); if (!a) return;
  const t = a.currentTime;
  for (const m of [1, 1.5, 2]) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.value = nota * m;
    env(g, t, 0.02, v / m, 1.6);
    o.connect(g); g.connect(salida); o.start(t); o.stop(t + 1.8);
  }
}
// latido mientras se decide
function empezarLatido() {
  if (latido || !audio()) return;
  const lat = () => { golpe(0.32, 46); setTimeout(() => golpe(0.22, 44), 240); };
  lat();
  latido = setInterval(() => { if (!document.querySelector('.vt-final') || document.querySelector('.vt-resultados')) pararLatido(); else lat(); }, 1350);
}
function pararLatido() { clearInterval(latido); latido = 0; }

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
    golpe(0.55, 50);
    setTimeout(() => {
      const r = f.local(texto);
      f.chispa(r.x - r.w / 2 + 6, r.y - r.h / 2, 26, VERDE, 4);
      f.onda(r.x, r.y, VERDE, 900);
    }, 150);
  };
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    if (e.target.classList.contains('vt-final')) final(e.target, f);
    else revelar(e.target);
  }), { root: scroll, threshold: 0.55 });
  scroll.querySelectorAll('.vt-condicion, .vt-final').forEach(s => io.observe(s));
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
    golpe(1, 40);
    f.destello(BLANCO, 420, 0.3);
    const r = f.local(titulo);
    f.onda(r.x, r.y, BLANCO, 1300);
    f.chispa(r.x, r.y, 60, BLANCO, 7);
  }, fin);
  setTimeout(() => {
    const p = sec.querySelector('.vt-pregunta');
    if (p) { const r = f.local(p); f.chispa(r.x, r.y, 30, VERDE, 4); brillo(660, 0.06); }
    const b = sec.querySelector('.vt-botones');
    if (b) { const r = f.local(b); f.atraer(r.x, r.y, 0.18); }
    if (sec.querySelector('[data-voto]')) empezarLatido();
  }, fin + 700);
}

function resultados(el, f) {
  const animarBarras = () => {
    const barras = [...el.querySelectorAll('.vt-barra')];
    if (!barras.length) return false;
    golpe(0.6, 52);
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
          else { brillo(i ? 523 : 784, 0.05); f.chispa(r.x - r.w / 2 + (r.w * pct) / 100, r.y, 14, col, 3); }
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
      el.classList.add('vt-aparece-caja');
      golpe(0.4, 60);
      return;
    }
    el.classList.add('vt-aparece');
    if (el.classList.contains('vt-scroll')) condiciones(el, f);
    else if (el.classList.contains('vt-resultados')) resultados(el, f);
  },

  // Con el voto ya guardado, antes de los resultados: el momento épico
  async votado(el, si) {
    pararLatido();
    const f = fondo;
    const col = si ? VERDE : BLANCO;
    golpe(1.6, 36);
    setTimeout(() => brillo(si ? 523 : 392, 0.09), 250);
    if (f) {
      const caja = el.querySelector('.vt-caja') || el;
      const r = f.local(caja);
      f.atraer(0, 0, 0);
      f.destello(col, 900, 0.7);
      f.onda(r.x, r.y, col, 1400);
      setTimeout(() => f.onda(r.x, r.y, col, 1600), 180);
      f.chispa(r.x, r.y, quieto() ? 20 : 140, col, 11);
    }
    el.innerHTML = `<div class="vt-sello ${si ? 'es-si' : 'es-no'}"><span>Voto registrado</span><b>${si ? 'SÍ' : 'NO'}</b></div>`;
    await espera(quieto() ? 600 : 1900);
  },
};
