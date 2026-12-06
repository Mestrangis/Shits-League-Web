/* ═══════════════════════════════════════════════
   SHITS LEAGUE — votacion-t2.js
   La votación de la Temporada 2, dentro del agujero (la monta js/agujero-app.js):
   · las tres condiciones, una por pantalla, avanzando hacia abajo;
   · la decisión: hasta haber pasado las tres no se puede votar;
   · la confirmación (el voto es definitivo, y también lo comprueba el Apps Script);
   · los resultados en directo, anónimos: dos barras y cuántos han votado.
   Aquí solo está la lógica y el marcado. Lo que se mueve, en votacion-t2-animaciones.js;
   el aspecto, en css/votacion-t2.css.
═══════════════════════════════════════════════ */
import { animaciones } from './votacion-t2-animaciones.js';

export const CONDICIONES = [
  'Acepto que en la nueva temporada tendré las dos equipaciones oficiales, la verde y la negra, y que, si me falta alguna, la compraré.',
  'Acepto que pagaré mi parte de las pistas por adelantado, antes de cada mes. Ese dinero es solo para las pistas y se me devolverá si no se llega a usar, pero si no vengo por mi culpa, lo pierdo.',
  'Acepto que se jugará una jornada al mes, probablemente un viernes a las 21:00, y que si ese día tengo entrenamiento me lo saltaré: es solo una vez al mes.',
];
const PREGUNTA = '¿Temporada 2?';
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

  function limpiar() {
    clearInterval(temporizador);
    temporizador = 0;
    observador?.disconnect();
    observador = null;
  }
  function pantalla(html) {
    limpiar();
    raiz.innerHTML = html;
    const el = raiz.firstElementChild;
    animaciones.mostrar(el);
    return el;
  }

  /* ── Las condiciones y la decisión ── */
  function condiciones() {
    const yaVotado = voto !== null;
    const caja = pantalla(`<div class="vt-scroll" tabindex="-1">
      ${CONDICIONES.map((texto, i) => `
        <section class="vt-pantalla vt-condicion" data-condicion="${i + 1}">
          <div class="vt-centro">
            <p class="vt-etq">Condición ${i + 1} de ${CONDICIONES.length}</p>
            <p class="vt-texto">${texto}</p>
          </div>
          <p class="vt-sigue" aria-hidden="true">Desliza hacia abajo</p>
        </section>`).join('')}
      <section class="vt-pantalla vt-final">
        <div class="vt-centro">
          <h2 class="vt-titulo">La decisión es tuya.</h2>
          <p class="vt-pregunta">${PREGUNTA}</p>
          ${yaVotado
    ? `<p class="vt-tuyo">Ya has votado ${voto ? 'SÍ' : 'NO'}.</p>
             <button class="vt-enlace" type="button" data-ver-resultados>Ver los resultados</button>`
    : `<div class="vt-botones">
               <button class="vt-si" type="button" data-voto="si" disabled>SÍ</button>
               <button class="vt-no" type="button" data-voto="no" disabled>NO</button>
             </div>
             <p class="vt-nota" data-falta>Lee las tres condiciones para poder votar.</p>`}
        </div>
      </section>
    </div>`);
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
      if (e.target.closest('[data-ver-resultados]')) resultados();
    });
    caja.focus({ preventScroll: true });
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
        if (vivo) resultados();
      } catch (e) {
        if (!vivo) return;
        // Ya había un voto (otro móvil, o la respuesta se perdió): el que cuenta es ese
        if (e.yaVotado) {
          const r = await op.leerEstado().catch(() => null);
          if (vivo && r && r.voto !== null) { voto = r.voto; recuento = r.recuento; resultados(); return; }
        }
        error.textContent = e.message;
        error.hidden = false;
        ocupado(false);
      }
    };
    votar.focus();
  }

  /* ── Los resultados, en directo ── */
  function resultados() {
    const el = pantalla(`<div class="vt-pantalla vt-resultados">
      <div class="vt-centro">
        <p class="vt-etq">Resultados en directo</p>
        <h2 class="vt-titulo">${PREGUNTA}</h2>
        <div data-hueco-recuento>${recuento ? htmlResultados(recuento, { voto }) : '<p class="vt-nota">Cargando el recuento…</p>'}</div>
        <button class="vt-enlace" type="button" data-ver-condiciones>Ver otra vez las condiciones</button>
      </div>
    </div>`);
    el.querySelector('[data-ver-condiciones]').addEventListener('click', condiciones);
    const refrescar = async () => {
      if (document.hidden) return;
      const r = await op.leerEstado().catch(() => null);
      if (!vivo || !r?.recuento) return;
      recuento = r.recuento;
      const hueco = raiz.querySelector('[data-hueco-recuento]');
      if (hueco) hueco.innerHTML = htmlResultados(recuento, { voto });
    };
    if (!recuento) refrescar();
    temporizador = setInterval(refrescar, REFRESCO_MS);
  }

  if (voto === null) condiciones();
  else resultados();

  return {
    destruir() {
      vivo = false;
      limpiar();
      raiz.innerHTML = '';
      raiz.classList.remove('vt');
    },
  };
}
