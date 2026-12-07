/* ═══════════════════════════════════════════════
   SHITS LEAGUE — votacion-t2.js
   La votación de la Temporada 2, dentro del agujero (la monta js/agujero-app.js).
   Todo en un solo scroll: las tres condiciones y, debajo, la decisión o, si ya has
   votado, los resultados en su lugar.
   · Hasta haber pasado las tres condiciones no se puede votar.
   · La confirmación es definitiva (y también lo comprueba el Apps Script).
   · Los resultados, en directo y anónimos: dos barras y cuántos han votado.
   Aquí solo está la lógica y el marcado. Lo que se mueve, en votacion-t2-animaciones.js
   (que detecta solo la sección de resultados al verse); el aspecto, en css/votacion-t2.css
   y css/votacion-t2-animaciones.css.
═══════════════════════════════════════════════ */
import { animaciones } from './votacion-t2-animaciones.js';

export const CONDICIONES = [
  'Acepto que en la nueva temporada tendré las dos equipaciones oficiales, la verde y la negra, y que, si me falta alguna, la compraré.',
  'Acepto que pagaré mi parte de las pistas por adelantado, antes de cada mes. Ese dinero es solo para las pistas y se me devolverá si no se llega a usar, pero si no vengo por mi culpa, lo pierdo.',
  'Acepto que se jugará una jornada al mes, probablemente un viernes a las 21:00, y que si ese día tengo entrenamiento me lo saltaré: es solo una vez al mes.',
];
export const PREGUNTA = 'Shits League · Temporada 2';
const REFRESCO_MS = 10000;   // los resultados, en directo

const porcentaje = (n, de) => (de ? Math.round((100 * n) / de) : 0);

// El recuento anónimo { si, no, votantes, total }. final: con la votación cerrada, con el ganador.
// voto: el tuyo (true/false), o null para no decirlo. También lo usa el agujero cerrado
export function htmlResultados(r, { final = false, voto = null } = {}) {
  const votos = r.si + r.no;
  const gana = r.si === r.no ? null : r.si > r.no ? 'si' : 'no';
  const barra = (lado, titulo, n) => `
    <div class="vt-barra vt-barra--${lado}${final && gana === lado ? ' es-ganador' : ''}">
      <div class="vt-barra__cab"><b>${titulo}</b><span>${n} · ${porcentaje(n, votos)} %</span></div>
      <div class="vt-barra__fondo"><i style="width:${porcentaje(n, votos)}%"></i></div>
    </div>`;
  return `<div class="vt-recuento">
    ${final ? `<p class="vt-ganador${gana === 'no' ? ' vt-ganador--no' : ''}">${gana ? `Gana el ${gana === 'si' ? 'SÍ' : 'NO'}` : 'Empate'}</p>` : ''}
    ${barra('si', 'SÍ', r.si)}${barra('no', 'NO', r.no)}
    <p class="vt-cuantos">${r.votantes} de ${r.total} han votado</p>
    ${voto === null ? '' : `<p class="vt-tuyo">Has votado ${voto ? 'SÍ' : 'NO'}</p>`}
  </div>`;
}

// op: { voto: true/false/null, recuento, onVotar(si) → { voto, recuento } (o un error, con
// yaVotado si el servidor dice que ya había voto), leerEstado() → { voto, recuento } }
export function montarVotacion(raiz, op) {
  let voto = op.voto ?? null;
  let recuento = op.recuento ?? null;
  let vivo = true, temporizador = 0, observador = null;
  raiz.classList.add('vt');

  const yaVotado = voto !== null;
  raiz.innerHTML = `<div class="vt-scroll" tabindex="-1">
    ${CONDICIONES.map((texto, i) => `
      <section class="vt-pantalla vt-condicion" data-condicion="${i + 1}">
        <div class="vt-centro">
          <p class="vt-etq">Condición ${i + 1} de ${CONDICIONES.length}</p>
          <p class="vt-texto">${texto}</p>
        </div>
        <p class="vt-sigue" aria-hidden="true">Desliza hacia abajo</p>
      </section>`).join('')}
    ${yaVotado ? '' : `
      <section class="vt-pantalla vt-final">
        <div class="vt-centro">
          <h2 class="vt-titulo">Llegó la hora de escoger.</h2>
          <p class="vt-pregunta">${PREGUNTA}</p>
          <div class="vt-botones">
            <button class="vt-si" type="button" data-voto="si" disabled>SÍ</button>
            <button class="vt-no" type="button" data-voto="no" disabled>NO</button>
          </div>
          <p class="vt-nota" data-falta>Lee las tres condiciones para poder votar.</p>
        </div>
      </section>`}
    <section class="vt-pantalla vt-resultados"${yaVotado ? '' : ' hidden'}>
      <div class="vt-centro">
        <p class="vt-etq">Resultados en directo</p>
        <h2 class="vt-titulo">${PREGUNTA}</h2>
        <div data-hueco-recuento>${recuento ? htmlResultados(recuento, { voto }) : '<p class="vt-nota">Cargando el recuento…</p>'}</div>
        <button class="vt-enlace" type="button" data-ver-condiciones>Ver otra vez las condiciones</button>
      </div>
    </section>
  </div>`;
  const caja = raiz.querySelector('.vt-scroll');
  const seccionResultados = caja.querySelector('.vt-resultados');
  const irAResultados = (suave = false) => caja.scrollTo({ top: seccionResultados.offsetTop, behavior: suave ? 'smooth' : 'instant' });
  animaciones.mostrar(caja);

  // Se puede votar cuando las tres han estado en pantalla (saltar al final no vale)
  if (!yaVotado) {
    const vistas = new Set();
    observador = new IntersectionObserver(entradas => {
      entradas.forEach(e => { if (e.isIntersecting) vistas.add(e.target.dataset.condicion); });
      if (vistas.size < CONDICIONES.length) return;
      caja.querySelectorAll('[data-voto]').forEach(b => { b.disabled = false; });
      caja.querySelector('[data-falta]')?.remove();
      observador?.disconnect();
      observador = null;
    }, { root: caja, threshold: 0.6 });
    caja.querySelectorAll('[data-condicion]').forEach(s => observador.observe(s));
  }
  caja.addEventListener('click', e => {
    const b = e.target.closest('[data-voto]');
    if (b && !b.disabled) { confirmar(b.dataset.voto === 'si'); return; }
    if (e.target.closest('[data-ver-condiciones]')) caja.scrollTo({ top: 0, behavior: 'smooth' });
  });

  /* ── Los resultados, en directo (en su sección del scroll) ── */
  function pintarRecuento() {
    const hueco = caja.querySelector('[data-hueco-recuento]');
    if (hueco && recuento) hueco.innerHTML = htmlResultados(recuento, { voto });
  }
  async function refrescar() {
    if (document.hidden) return;
    const r = await op.leerEstado().catch(() => null);
    if (!vivo || !r?.recuento) return;
    recuento = r.recuento;
    pintarRecuento();
  }
  function enDirecto() {
    if (temporizador) return;
    if (!recuento) refrescar();
    temporizador = setInterval(refrescar, REFRESCO_MS);
  }
  // Tras votar: la decisión desaparece y en su lugar, los resultados
  function mostrarResultados() {
    caja.querySelector('.vt-final')?.remove();
    pintarRecuento();
    seccionResultados.hidden = false;
    irAResultados();
    enDirecto();
  }

  /* ── La confirmación (la de la app, no la del navegador) ── */
  function confirmar(si) {
    const capa = document.createElement('div');
    capa.className = 'vt-confirmar';
    capa.setAttribute('role', 'dialog');
    capa.setAttribute('aria-modal', 'true');
    capa.innerHTML = `<div class="vt-caja">
        <p class="vt-caja__texto">Vas a votar <b class="${si ? 'es-si' : ''}">${si ? 'SÍ' : 'NO'}</b>. Tu voto es definitivo y no se puede cambiar.</p>
        <p class="vt-error" data-error hidden></p>
        <div class="vt-acciones">
          <button class="vt-votar" type="button" data-votar>Votar</button>
          <button class="vt-cancelar" type="button" data-cancelar>Cancelar</button>
        </div>
      </div>`;
    raiz.appendChild(capa);
    animaciones.mostrar(capa);
    const votar = capa.querySelector('[data-votar]');
    const cancelar = capa.querySelector('[data-cancelar]');
    const error = capa.querySelector('[data-error]');
    const ocupado = si2 => { votar.disabled = cancelar.disabled = si2; votar.textContent = si2 ? 'Guardando…' : 'Votar'; };
    cancelar.onclick = () => capa.remove();
    votar.onclick = async () => {
      ocupado(true);
      error.hidden = true;
      try {
        const r = await op.onVotar(si);
        voto = r.voto;
        recuento = r.recuento;
        await animaciones.votado(capa, si);
        capa.remove();
        if (vivo) mostrarResultados();
      } catch (e) {
        if (!vivo) return;
        // Ya había un voto (otro móvil, o la respuesta se perdió): el que cuenta es ese
        if (e.yaVotado) {
          const r = await op.leerEstado().catch(() => null);
          if (vivo && r && r.voto !== null) { voto = r.voto; recuento = r.recuento; capa.remove(); mostrarResultados(); return; }
        }
        error.textContent = e.message;
        error.hidden = false;
        ocupado(false);
      }
    };
    votar.focus();
  }

  // Ya votado: se abre directamente en los resultados
  if (yaVotado) {
    irAResultados();
    enDirecto();
  }
  caja.focus({ preventScroll: true });

  return {
    destruir() {
      vivo = false;
      clearInterval(temporizador);
      observador?.disconnect();
      raiz.innerHTML = '';
      raiz.classList.remove('vt');
    },
  };
}
