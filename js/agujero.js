// Agujero negro de la temporada «???».
// montarAgujero(contenedor, {fase:'agujero'|'votacion'|'cerrada', pregunta, sesion, votado, onLogin, onPasar,
//   beta, onEntrar, resultadoHtml})
//   votacion: sin sesión, «Iniciar sesión» (onLogin); con sesión, «Entrar» (onPasar).
//   llamas: con una etapa en llamas en curso y la votación cerrada, su nombre: dos botones, «Ir a …» (onLlamas)
//     y «Ver la votación» (onVerVotacion). volver: en el resultado, la vuelta a esos botones (onVolver).
//   resultadoHtml: el resultado ya pintado (votacion-t2.js → htmlResultados), en el sitio de la votación.
//   cargando: empieza con «Cargando» en vez de «Toca el vacío», hasta cargando(false) (la entrada de En llamas).
// Devuelve {entrar(), alejar(ms), silenciar(si), cargando(si), destruir()}. alejar(ms): el agujero se va hacia el fondo hasta
// ser un punto, con las estrellas y el disco cayendo detrás; lo usa js/llamas-transicion.js. La promesa, al acabar. silenciar(true) suspende el sonido (el vídeo encima) y false lo reanuda. entrar(): la cámara se mete en el agujero, que crece hasta llenar la
// pantalla de negro; la promesa se cumple al acabar. Todo procedural: canvas 2D + Web Audio (sin archivos).
export function montarAgujero(raiz, op = {}) {
  const VERDE = [31, 224, 101];
  raiz.innerHTML = '';
  raiz.classList.add('ag');
  const cv = document.createElement('canvas');
  raiz.appendChild(cv);
  const ui = document.createElement('div');
  ui.className = 'ag-ui';
  raiz.appendChild(ui);
  const c = cv.getContext('2d');
  let W, H, R, cx, cy, dpr, t0 = performance.now(), raf, vivo = true;
  let pulso = 0;           // golpe al tocar
  let tirones = [];        // estrellas absorbidas

  // ---------- partículas ----------
  const DISCO = 1400, ESTRELLAS = 260;
  const disco = Array.from({ length: DISCO }, () => nuevaDisco());
  function nuevaDisco() {
    const r = 1.25 + Math.pow(Math.random(), 1.8) * 2.4;   // radio en unidades de R
    return { r, a: Math.random() * Math.PI * 2, v: 0.9 / Math.pow(r, 1.5), z: (Math.random() - .5) * .05, s: .6 + Math.random() * 1.4, k: Math.random() };
  }
  const estrellas = Array.from({ length: ESTRELLAS }, () => ({ x: Math.random(), y: Math.random(), s: Math.random(), tw: Math.random() * 6 }));

  function medir() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = raiz.clientWidth; H = raiz.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    R = Math.min(W, H) * (op.fase === 'votacion' ? .165 : op.resultadoHtml ? .13 : .17);
    cx = W / 2; cy = H * (op.fase === 'votacion' ? .42 : op.resultadoHtml ? .33 : .46);
  }
  medir();
  const ro = new ResizeObserver(medir); ro.observe(raiz);

  const TILT = .22; // inclinación del disco (0 = de canto)
  function proy(p, rr) { // posición en pantalla de una partícula del disco
    return [cx + Math.cos(p.a) * rr, cy + Math.sin(p.a) * rr * TILT + p.z * R];
  }

  // La entrada: el radio crece (cada vez más rápido) hasta tapar toda la pantalla
  let entrada = null;   // { t0, dur, fin, hecho }
  let lejos = null;     // { t0, dur, fin, hecho }: alejarse
  function crecer(now) {
    if (lejos) {
      const p = Math.min(1, (now - lejos.t0) / lejos.dur);
      if (p >= 1 && !lejos.hecho) { lejos.hecho = true; lejos.fin(); }
      // coge un poco de aire y se va, cada vez más deprisa
      const q = Math.max(0, (p - .16) / .84);
      return Math.max(.002, (1 + .06 * Math.sin(Math.min(1, p / .16) * Math.PI)) * Math.pow(1 - q, 2.2) );
    }
    if (!entrada) return 1;
    const p = Math.min(1, (now - entrada.t0) / entrada.dur);
    if (p >= 1 && !entrada.hecho) { entrada.hecho = true; entrada.fin(); }
    return 1 + Math.pow(p, 3) * (Math.hypot(W, H) * 1.3 / R);
  }

  function frame(now) {
    if (!vivo) return;
    const t = (now - t0) / 1000;
    const dt = 1 / 60;
    pulso *= .94;
    const respira = 1 + Math.sin(t * .7) * .015 + pulso * .08;
    const RR = R * respira * crecer(now);
    const cae = lejos ? Math.min(1, (now - lejos.t0) / lejos.dur) : 0;   // 0 → 1 mientras se aleja

    // fondo con estela (deja rastro suave)
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(3,5,4,0.34)';
    c.fillRect(0, 0, W, H);

    // estrellas: caen en espiral hacia el centro
    c.globalCompositeOperation = 'lighter';
    for (const e of estrellas) {
      let dx = e.x * W - cx, dy = e.y * H - cy;
      const d = Math.hypot(dx, dy) || 1;
      const tirón = (R * R * 6) / (d * d) * (1 + pulso * 3);
      const ang = Math.atan2(dy, dx) + .002 * (R * 3 / d) * (1 + pulso);
      const nd = Math.max(0, d - tirón * .35 - .05 - cae * cae * (6 + d * .075));
      const nx = cx + Math.cos(ang) * nd, ny = cy + Math.sin(ang) * nd;
      const largo = Math.min(40, tirón * 4) + cae * cae * d * .22;
      const a = (.25 + .6 * e.s) * (.6 + .4 * Math.sin(t * 2 + e.tw)) * Math.min(1, (nd - RR) / (R * .8)) * (1 - cae * cae * cae);
      if (nd < RR * 1.05) { // tragada: vuelve a nacer en el borde (alejándose, ya no)
        if (cae > .3) { e.x = e.y = -9; continue; }
        const b = Math.random() * Math.PI * 2, rr = Math.hypot(W, H) * .55;
        e.x = (cx + Math.cos(b) * rr) / W; e.y = (cy + Math.sin(b) * rr) / H; continue;
      }
      e.x = nx / W; e.y = ny / H;
      if (a <= 0) continue;
      c.strokeStyle = `rgba(${d < R * 4 ? '160,255,190' : '220,235,225'},${a})`;
      c.lineWidth = e.s < .85 ? .8 : 1.4;
      c.beginPath(); c.moveTo(nx, ny);
      c.lineTo(nx + Math.cos(ang) * largo * .5, ny + Math.sin(ang) * largo * .5); c.stroke();
    }

    const tam = lejos ? Math.max(.35, Math.min(1, RR / R)) : 1;   // los granos del disco, también más pequeños de lejos
    // halo exterior
    let g = c.createRadialGradient(cx, cy, RR * .9, cx, cy, RR * 4.2);
    g.addColorStop(0, `rgba(${VERDE},${.22 + pulso * .2})`);
    g.addColorStop(.35, `rgba(${VERDE},.06)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, RR * 4.2, 0, 7); c.fill();

    // disco: mitad de atrás (detrás del agujero) + su imagen curvada por la gravedad encima
    for (const p of disco) {
      p.a += p.v * dt * (1 + pulso * 2.5);
      p.r -= dt * .004 * (1 + pulso * 8) / p.r; // cae despacio hacia dentro
      if (p.r < 1.12) Object.assign(p, nuevaDisco(), { r: 3.4 + Math.random() * .3 });
    }
    const pinta = (p, x, y, alfa, tam) => {
      const cerca = Math.max(0, 1 - (p.r - 1.1) / 2.6);       // 1 = borde interior
      const doppler = .55 + .45 * Math.cos(p.a + .4);          // un lado más brillante
      const al = alfa * (.25 + .75 * cerca) * doppler;
      if (al < .02) return;
      const blanco = Math.floor(120 * cerca * cerca);
      c.fillStyle = `rgba(${31 + blanco + 60 * cerca},${224 + 31 * cerca},${101 + blanco + 40 * cerca},${al})`;
      c.fillRect(x - tam / 2, y - tam / 2, tam, tam);
    };
    for (const p of disco) {
      if (Math.sin(p.a) >= 0) continue; // atrás
      const [x, y] = proy(p, p.r * RR);
      pinta(p, x, y, .8, p.s * 1.6 * tam);
      // imagen lenteada: arco por encima del agujero
      const lr = RR * (1.05 + (p.r - 1.1) * .32);
      const la = Math.PI + (p.a - Math.PI);           // misma longitud
      const lx = cx + Math.cos(la) * lr, ly = cy - Math.abs(Math.sin(la)) * lr * .95 - RR * .05;
      pinta(p, lx, ly, .85, p.s * 1.3 * tam);
    }

    // anillo de fotones
    c.globalCompositeOperation = 'lighter';
    g = c.createRadialGradient(cx, cy, RR * .96, cx, cy, RR * 1.22);
    g.addColorStop(0, 'rgba(230,255,240,0)');
    g.addColorStop(.18, `rgba(220,255,235,${.85 + pulso * .15})`);
    g.addColorStop(.35, `rgba(${VERDE},.55)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, RR * 1.22, 0, 7); c.fill();

    // horizonte de sucesos
    c.globalCompositeOperation = 'source-over';
    g = c.createRadialGradient(cx, cy, 0, cx, cy, RR);
    g.addColorStop(0, '#000'); g.addColorStop(.92, '#000'); g.addColorStop(1, 'rgba(0,0,0,.6)');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, RR * 1.0, 0, 7); c.fill();

    // disco: mitad delantera (tapa el agujero)
    c.globalCompositeOperation = 'lighter';
    for (const p of disco) {
      if (Math.sin(p.a) < 0) continue;
      const [x, y] = proy(p, p.r * RR);
      pinta(p, x, y, 1, p.s * 1.8 * tam);
    }
    c.globalCompositeOperation = 'source-over';

    // viñeta
    g = c.createRadialGradient(cx, cy, Math.min(W, H) * .3, cx, cy, Math.hypot(W, H) * .65);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);

    if (lejos?.hecho) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); return; }
    // Dentro: todo negro, y ya no hace falta seguir dibujando
    if (entrada?.hecho) { c.fillStyle = '#030504'; c.fillRect(0, 0, W, H); return; }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  // ---------- sonido: zumbido grave del vacío ----------
  let ctx, master;
  function sonido() {
    if (ctx) { ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    master.gain.linearRampToValueAtTime(.22, ctx.currentTime + 4);
    // ruido marrón muy filtrado
    const n = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), d = n.getChannelData(0);
    let u = 0; for (let i = 0; i < d.length; i++) { u = (u + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = u * 3.2; }
    const ns = ctx.createBufferSource(); ns.buffer = n; ns.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140; lp.Q.value = 4;
    const lfo = ctx.createOscillator(); lfo.frequency.value = .07; const lg = ctx.createGain(); lg.gain.value = 60;
    lfo.connect(lg); lg.connect(lp.frequency);
    ns.connect(lp); lp.connect(master); ns.start(); lfo.start();
    // dos tonos graves desafinados (batido inquietante)
    for (const [f, v] of [[41, .35], [41.6, .3], [82.4, .06]]) {
      const o = ctx.createOscillator(); o.frequency.value = f; const og = ctx.createGain(); og.gain.value = v;
      o.connect(og); og.connect(master); o.start();
    }
  }
  function golpe() { // al tocar: el agujero «traga» con un golpe sordo
    pulso = 1;
    if (!ctx) return;
    const o = ctx.createOscillator(), gg = ctx.createGain(), t = ctx.currentTime;
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.4);
    gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(.5, t + .05); gg.gain.exponentialRampToValueAtTime(.001, t + 1.6);
    o.connect(gg); gg.connect(master); o.start(t); o.stop(t + 1.7);
  }
  const alTocar = e => { if (e.target.closest('button,a')) return; sonido(); golpe(); if (!espera) pista.classList.add('fuera'); };
  raiz.addEventListener('pointerdown', alTocar);
  const visib = () => { if (!ctx) return; document.hidden || callado ? ctx.suspend() : ctx.resume(); };
  document.addEventListener('visibilitychange', visib);

  // ---------- interfaz ----------
  const votacion = op.fase === 'votacion';
  const conBeta = op.beta && !votacion && !op.llamas;
  ui.innerHTML = `
    <div class="ag-marca">???</div>
    ${votacion ? `<div class="ag-voto ag-voto--abajo">
        <div class="ag-preg">Shits League · Temporada 2</div>
        <div class="ag-botones"><button class="ag-si" type="button" data-ag-accion>${op.sesion ? 'Entrar' : 'Iniciar sesión'}</button></div>
        <div class="ag-nota">${!op.sesion ? 'Si no tienes el código, pídeselo al Dictador (Marcos)' : op.votado ? 'Ya has votado. Entra para ver los resultados.' : ''}</div>
      </div>` : ''}
    ${op.llamas ? `<div class="ag-voto ag-voto--abajo">
        <div class="ag-botones ag-botones--dos"><button class="ag-si" type="button" data-ag-llamas>Ir a ${op.llamas}</button><button class="ag-no" type="button" data-ag-votacion>Ver la votación</button></div>
      </div>` : ''}
    ${op.resultadoHtml ? `<div class="ag-voto ag-resultado${op.beta || op.volver ? ' con-beta' : ''}">${op.resultadoHtml}</div>` : ''}
    <div class="ag-pista">${op.cargando ? '' : 'Toca el vacío'}</div>
    <div class="ag-pie">${op.volver ? '<button class="ag-beta" type="button" data-ag-volver>Volver</button>' : ''}${conBeta ? '<button class="ag-beta" type="button" data-ag-beta>Entrar a la temporada</button>' : ''}</div>`;
  const pista = ui.querySelector('.ag-pista');
  // «Cargando» sale solo si tarda: con todo ya guardado no llega a verse
  let espera = !!op.cargando;
  const relojEspera = espera && setTimeout(() => { if (espera) pista.textContent = 'Cargando'; }, 300);
  function cargando(si) { espera = si; clearTimeout(relojEspera); pista.textContent = si ? 'Cargando' : 'Toca el vacío'; }
  const alPulsar = (q, f) => { const b = ui.querySelector(q); if (b) b.onclick = f; };
  alPulsar('[data-ag-beta]', () => op.onEntrar?.());
  alPulsar('[data-ag-volver]', () => op.onVolver?.());
  alPulsar('[data-ag-votacion]', () => op.onVerVotacion?.());
  // Como al tocar el vacío (sonido y golpe), con los botones desvaneciéndose
  alPulsar('[data-ag-llamas]', () => {
    sonido(); golpe();
    pista.classList.add('fuera');
    ui.inert = true; ui.style.transition = 'opacity .5s'; ui.style.opacity = '0';
    op.onLlamas?.();
  });
  const accion = ui.querySelector('[data-ag-accion]');
  if (accion) accion.onclick = () => (op.sesion ? op.onPasar && op.onPasar() : op.onLogin && op.onLogin());

  function entrar() {
    if (entrada) return entrada.promesa;
    sonido(); golpe();
    pista.classList.add('fuera');
    ui.inert = true;
    ui.style.transition = 'opacity .35s';
    ui.style.opacity = '0';
    const dur = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 300 : 1200;
    let fin;
    const promesa = new Promise(r => { fin = r; });
    entrada = { t0: performance.now(), dur, fin, promesa, hecho: false };
    setTimeout(fin, dur + 800);   // si la pestaña se esconde a mitad, no se queda a medias
    return promesa;
  }

  function alejar(ms = 2000) {
    if (lejos) return lejos.promesa;
    pista.classList.add('fuera');
    ui.inert = true; ui.style.transition = 'opacity .5s'; ui.style.opacity = '0';
    if (master) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(0, ctx.currentTime + ms / 2000, ms / 5000); }
    let fin; const promesa = new Promise(r => { fin = r; });
    lejos = { t0: performance.now(), dur: ms, fin, promesa, hecho: false };
    setTimeout(fin, ms + 800);
    return promesa;
  }

  let callado = false;
  return {
    alejar,
    cargando,
    entrar,
    silenciar(si) { callado = si; if (ctx) (si ? ctx.suspend() : ctx.resume()).catch?.(() => {}); },
    destruir() { clearTimeout(relojEspera); entrada?.fin(); lejos?.fin(); vivo = false; cancelAnimationFrame(raf); ro.disconnect(); raiz.removeEventListener('pointerdown', alTocar); document.removeEventListener('visibilitychange', visib); ctx && ctx.close(); raiz.innerHTML = ''; raiz.classList.remove('ag'); }
  };
}