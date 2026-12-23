/* ═══════════════════════════════════════════════
   SHITS LEAGUE — admin-partidos.js (portal de admin, sección «Partidos»)
   La hoja de la temporada en curso sigue siendo la fuente de la verdad: aquí solo se prepara
   lo que se escribe, y lo escribe el Apps Script (votos.gs: partidosAdmin, guardarPartido,
   borrarPartido, proponerFecha, quitarFecha), que comprueba que eres el admin y el formato.
   · Convocatoria (En llamas, pestaña Convocatorias): quién va al próximo partido del calendario,
     también invitados (un nombre que no es de la liga). Al registrar ese partido salen los primeros.
   · Fechas propuestas (pestaña Votaciones): con su recuento; proponer una y quitarla.
   · Registrar partido (pestaña Jornadas): Verdes contra Negros con las fotos de las cuentas,
     goles y asistencias con + y −, el resultado sale de los goles (o a mano), imagen a
     Cloudinary y vista previa de la fila antes de guardar. Sin puntos: los calcula la app.
   · Partidos registrados: editar y borrar.
   El borrador se guarda en este navegador hasta que se guarda en la hoja o se vacía.
   Usa lo de admin.js: script, tarjeta, nota, salida, salidaDe, escaparApp, avisoApp, ir.
═══════════════════════════════════════════════ */

const LADOS = { local: 'Verdes', visitante: 'Negros' };
const BORRADOR_KEY = 'SL_PORTAL_PARTIDO';
let datosPartidos = null;    // lo último de partidosAdmin
let borrador = null;
let previa = null;           // la vista previa que ha dado el servidor (para «Guardar»)

const claveJugador = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const hoyTexto = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const fechaCorta = f => {
  const d = new Date(`${f}T12:00:00Z`);
  return isNaN(d) ? f : new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
};
const cuentasPortal = () => listaCuentasPanel();
const fotoDe = nombre => cuentasPortal().find(c => claveJugador(c.nombre) === claveJugador(nombre))?.foto || '';
const avatarDe = nombre => {
  const foto = fotoDe(nombre);
  return `<span class="avatar">${foto ? `<img src="${escaparApp(foto)}" alt="" loading="lazy">` : escaparApp(String(nombre).trim().charAt(0).toUpperCase())}</span>`;
};

/* ── El borrador ─────────────────────────────────────────────────────────── */
const equipoVacio = () => ({ nombre: '', capitan: '', jugadores: [] });
function borradorNuevo() {
  return { fila: null, antes: null, amistoso: !!temaEnCurso(), numero: datosPartidos?.siguienteNumero ?? '', fecha: hoyTexto(),
    manual: false, goles_local: 0, goles_visitante: 0, mensaje: '', video_url: '', imagen_url: '',
    activo: 'local', invitados: [], local: equipoVacio(), visitante: equipoVacio() };
}
function guardarBorrador() { try { localStorage.setItem(BORRADOR_KEY, JSON.stringify(borrador)); } catch { /* sin almacenamiento */ } }
function leerBorrador() {
  try {
    const b = JSON.parse(localStorage.getItem(BORRADOR_KEY) || 'null');
    if (b && b.local && b.visitante) return b;
  } catch { /* nada guardado */ }
  return null;
}
const enEquipo = nombre => Object.keys(LADOS).find(l => borrador[l].jugadores.some(j => claveJugador(j.nombre) === claveJugador(nombre)));
const sumaGoles = lado => borrador[lado].jugadores.reduce((s, j) => s + j.goles, 0);
function resultado(lado) { return borrador.manual ? Number(borrador[`goles_${lado}`]) || 0 : sumaGoles(lado); }

// Mete a alguien en un equipo (o lo saca, con 'banquillo'); conserva sus goles al cambiar de equipo
function mover(nombre, destino) {
  const desde = enEquipo(nombre);
  let jugador = { nombre, goles: 0, asistencias: 0 };
  if (desde) {
    const e = borrador[desde];
    jugador = e.jugadores.find(j => claveJugador(j.nombre) === claveJugador(nombre));
    e.jugadores = e.jugadores.filter(j => j !== jugador);
    if (claveJugador(e.capitan) === claveJugador(nombre)) e.capitan = '';
  }
  if (destino !== 'banquillo') borrador[destino].jugadores.push(jugador);
}

// Lo que se manda al servidor
function partidoDelBorrador() {
  const equipo = lado => {
    const e = borrador[lado];
    return { nombre: e.nombre.trim() || e.capitan || LADOS[lado], capitan: e.capitan, jugadores: e.jugadores.map(j => ({ ...j })) };
  };
  return { amistoso: borrador.amistoso, numero: borrador.amistoso ? '' : Number(borrador.numero) || '', fecha: borrador.fecha,
    goles_local: resultado('local'), goles_visitante: resultado('visitante'),
    mensaje: borrador.mensaje, video_url: borrador.video_url.trim(), imagen_url: borrador.imagen_url.trim(),
    local: equipo('local'), visitante: equipo('visitante') };
}

// Un partido de la hoja, en el borrador (para editarlo)
function borradorDeFila(j) {
  const lista = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
  const pares = s => new Map(lista(s).map(p => { const [n, c] = p.split(':'); return [claveJugador(n), parseInt(c, 10) || 0]; }));
  const goles = pares(j.goleadores), asist = pares(j.asistentes);
  const cuentas = new Set(cuentasPortal().map(c => claveJugador(c.nombre)));
  const b = { ...borradorNuevo(), fila: j.fila, antes: { fecha: j.fecha, numero: j.numero }, amistoso: j.amistoso === 'TRUE',
    numero: j.numero, fecha: j.fecha, mensaje: j.mensaje, video_url: j.video_url, imagen_url: j.imagen_url };
  for (const [lado, cJug, cCap] of [['local', 'jugadores_local', 'capitan_local'], ['visitante', 'jugadores_visitante', 'capitan_visitante']]) {
    b[lado] = {
      nombre: j[lado] && j[lado] !== j[cCap] && j[lado] !== LADOS[lado] ? j[lado] : '',
      capitan: j[cCap],
      jugadores: lista(j[cJug]).map(nombre => ({ nombre, goles: goles.get(claveJugador(nombre)) || 0, asistencias: asist.get(claveJugador(nombre)) || 0 })),
    };
    b[lado].jugadores.forEach(x => { if (!cuentas.has(claveJugador(x.nombre))) b.invitados.push(x.nombre); });
  }
  b.goles_local = parseInt(j.goles_local, 10) || 0;
  b.goles_visitante = parseInt(j.goles_visitante, 10) || 0;
  b.manual = b.goles_local !== b.local.jugadores.reduce((s, x) => s + x.goles, 0) || b.goles_visitante !== b.visitante.jugadores.reduce((s, x) => s + x.goles, 0);
  return b;
}

/* ── Las tarjetas ────────────────────────────────────────────────────────── */
function htmlPartidos() {
  return (etapaConTema() ? tarjeta('Convocatoria del próximo partido', `${nota('Quién va: sale en la app al tocar el partido. La primera vez vienen marcados los que votaron que sí a esa fecha. Un invitado es solo un nombre: no sale en la Plantilla. No se guarda hasta que pulses Guardar.')}
      <div data-pp-convocatoria>Mirando…</div>${salida('convocatoria')}`) : '')
    + tarjeta('Fechas propuestas', `${nota('Las de la pestaña Votaciones: salen como tarjeta en la app para que cada uno diga si puede ir.')}
      <div data-pp-fechas>Mirando…</div>
      <h3 class="pp-h3">Proponer fecha</h3>
      <form class="pp-proponer" data-pp-proponer>
        <label>Día <input type="date" name="fecha" required min="${hoyTexto()}"></label>
        <label>Hora <input type="time" name="hora" value="18:00"></label>
        <label>Lugar <input type="text" name="lugar" maxlength="60" autocomplete="off"></label>
        <div class="pp-campo"><span>Imagen <span class="pa-opcional">(opcional)</span></span>${campoImagen('fecha')}</div>
        <button class="pa-boton pa-boton--principal" type="submit">Proponer fecha</button>
      </form>
      ${nota('Al proponerla, la siguiente pasada de los avisos (cada 15 minutos; de noche, a las 9:00) avisa a todos: «Nueva votación de asistencia: …», y al día siguiente se lo recuerda a quien no haya contestado.')}
      ${salida('fechas')}`)
    + tarjeta('<span data-pp-titulo>Registrar partido</span>', '<div data-pp-form></div>', ' data-pp-tarjeta-form')
    + tarjeta('Partidos registrados', `${nota('Los de la pestaña Jornadas, del más nuevo al más viejo.')}<div data-pp-lista>Mirando…</div>${salida('lista')}`);
}

/* ── La convocatoria (En llamas) ─────────────────────────────────────────── */
let convocatoria = null;   // { partidos, jugadores, fecha, van: Set }: lo del servidor y lo marcado
const marcadosDe = p => new Set(p.guardada ?? p.si);
// Para comparar nombres: sin tildes, mayúsculas ni adornos (la copa de «De la Mano»)
const claveSuelta = s => claveJugador(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// El de la liga que se llama así (en la hoja, su alias o su cuenta); null si nadie
function deLaLiga(nombre) {
  const k = claveSuelta(nombre);
  const j = convocatoria.jugadores.find(x => [x.nombre, x.cuenta, ...(x.alias ?? [])].some(n => n && claveSuelta(n) === k));
  return j?.nombre ?? cuentasPortal().find(c => claveSuelta(c.nombre) === k)?.nombre ?? null;
}
const invitadosDe = van => [...van].filter(n => !convocatoria.jugadores.some(j => j.nombre === n));
// Añade un invitado a los marcados; devuelve qué decir ('' si va bien)
function convocarInvitado(escrito) {
  const nombre = String(escrito ?? '').replace(/[,:]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[=+]+/, '').trim().slice(0, 40);
  if (!nombre) return 'Escribe el nombre del invitado.';
  const suyo = deLaLiga(nombre);
  if (suyo) return `«${nombre}» es de la liga (${suyo}): márcalo en la lista o ponle otro nombre al invitado.`;
  if (invitadosDe(convocatoria.van).some(n => claveSuelta(n) === claveSuelta(nombre))) return `Ya hay un invitado que se llama ${nombre}.`;
  convocatoria.van.add(nombre);
  return '';
}
// Los convocados de un día, con el nombre de su cuenta (el que se apunta en el partido); null si no hay
function convocadosDelDia(fecha) {
  const c = temaEnCurso() && convocatoria?.convocatorias?.find(x => x.fecha === fecha);
  return c ? c.jugadores.map(n => convocatoria.jugadores.find(j => j.nombre === n)?.cuenta || n) : null;
}
async function cargarConvocatoria() {
  const caja = document.querySelector('[data-pp-convocatoria]');
  if (!caja) return;
  try {
    const r = await scriptEtapa({ action: 'etapaAdmin' });
    const p = r.partidos[0];
    convocatoria = { ...r, fecha: p?.fecha ?? null, van: p ? marcadosDe(p) : new Set() };
    pintarConvocatoria();
    pintarBanquillo();
  } catch (e) {
    caja.textContent = e.message;
  }
}
function pintarConvocatoria() {
  const caja = document.querySelector('[data-pp-convocatoria]');
  if (!caja || !convocatoria) return;
  const { partidos, jugadores, fecha, van, calendario } = convocatoria;
  if (!partidos.length) { caja.innerHTML = `<p>${calendario ? 'No hay ningún partido por jugar en el calendario.' : 'No se ha podido leer el calendario.'}</p>`; return; }
  const p = partidos.find(x => x.fecha === fecha);
  const invitados = invitadosDe(van);
  const escrito = caja.querySelector('[data-pp-conv-invitado]')?.value ?? '';   // a medias, no se pierde
  const texto = x => `${fechaCorta(x.fecha)} · ${[x.titulo, x.hora, x.lugar].filter(Boolean).join(' · ')}`;
  caja.innerHTML = `${partidos.length > 1
    ? `<label class="pp-convocatoria__partido">Partido <select data-pp-conv-partido>${partidos.map(x => `<option value="${x.fecha}"${x.fecha === fecha ? ' selected' : ''}>${escaparApp(texto(x))}</option>`).join('')}</select></label>`
    : `<p><b>${escaparApp(texto(p))}</b></p>`}
    <p>Van <b>${van.size}</b>${p.guardada ? '' : ' · sin guardar todavía'}</p>
    <div class="pp-convocatoria">${jugadores.map(j => `<button class="pp-chip pp-chip--marca" type="button" data-pp-convocar="${escaparApp(j.nombre)}" aria-pressed="${van.has(j.nombre)}">${avatarDe(j.cuenta || j.nombre)}${escaparApp(j.nombre)}</button>`).join('')}
      ${invitados.map(n => `<button class="pp-chip pp-chip--marca" type="button" data-pp-convocar="${escaparApp(n)}" aria-pressed="true" aria-label="Quitar a ${escaparApp(n)}, invitado">${avatarDe(n)}${escaparApp(n)} <small>Invitado</small></button>`).join('')}</div>
    <div class="pp-invitado">
      <input type="text" maxlength="40" placeholder="Invitado (nombre)" value="${escaparApp(escrito)}" data-pp-conv-invitado autocomplete="off">
      <button class="pa-boton" type="button" data-pp-conv-invitado-anadir>Añadir invitado</button>
    </div>
    ${invitados.length ? nota('Toca a un invitado para quitarlo.') : ''}
    <button class="pa-boton pa-boton--principal" type="button" data-pp-conv-guardar>Guardar convocatoria</button>`;
}
async function guardarConvocatoria() {
  const s = salidaDe('convocatoria'), { fecha, van, jugadores, partidos } = convocatoria;
  const orden = n => { const i = jugadores.findIndex(j => j.nombre === n); return i < 0 ? jugadores.length : i; };
  const lista = [...van].sort((a, b) => orden(a) - orden(b));
  s.textContent = 'Guardando…';
  try {
    const r = await scriptEtapa({ action: 'guardarConvocatoria', fecha, jugadores: lista });
    partidos.find(p => p.fecha === fecha).guardada = lista;
    convocatoria.convocatorias = [...(convocatoria.convocatorias ?? []).filter(c => c.fecha !== fecha), { fecha, jugadores: lista }];
    pintarConvocatoria();
    pintarBanquillo();
    s.textContent = r.mensaje;
  } catch (e) {
    s.textContent = e.message;
  }
}
function anadirInvitadoConvocatoria() {
  const campo = document.querySelector('[data-pp-conv-invitado]');
  const mal = convocarInvitado(campo.value);
  salidaDe('convocatoria').textContent = mal;
  if (!mal) { campo.value = ''; pintarConvocatoria(); }
  document.querySelector('[data-pp-conv-invitado]')?.focus();
}
function initConvocatoria() {
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-pp-conv-invitado]')) { e.preventDefault(); anadirInvitadoConvocatoria(); } });
  document.addEventListener('click', e => {
    const chip = e.target.closest('[data-pp-convocar]');
    if (chip) {
      const n = chip.dataset.ppConvocar;
      if (!convocatoria.van.delete(n)) convocatoria.van.add(n);
      salidaDe('convocatoria').textContent = '';
      pintarConvocatoria();
      document.querySelector(`[data-pp-convocar="${CSS.escape(n)}"]`)?.focus();
      return;
    }
    if (e.target.closest('[data-pp-conv-invitado-anadir]')) { anadirInvitadoConvocatoria(); return; }
    if (e.target.closest('[data-pp-conv-guardar]')) guardarConvocatoria();
  });
  document.addEventListener('change', e => {
    if (!e.target.matches('[data-pp-conv-partido]')) return;
    convocatoria.fecha = e.target.value;
    convocatoria.van = marcadosDe(convocatoria.partidos.find(p => p.fecha === e.target.value));
    salidaDe('convocatoria').textContent = '';
    pintarConvocatoria();
  });
}

// Subir a Cloudinary o pegar el enlace. para: 'fecha' | 'partido'
function campoImagen(para, valor = '') {
  const { preset } = AJUSTES_LIGA.cloudinary;
  return `<span class="pp-imagen">
      ${preset ? `<input type="file" accept="image/*" data-pp-subir="${para}">` : ''}
      <input type="url" placeholder="${preset ? 'o pega el enlace' : 'Enlace de la imagen (https://…)'}" value="${escaparApp(valor)}" data-pp-imagen="${para}">
      <img class="pp-miniatura" alt="" data-pp-miniatura="${para}"${valor ? ` src="${escaparApp(valor)}"` : ' hidden'}>
    </span>`;
}

function pintarFechas() {
  const caja = document.querySelector('[data-pp-fechas]');
  if (!caja || !datosPartidos) return;
  const futuras = datosPartidos.votaciones.filter(v => !v.pasada).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const pasadas = datosPartidos.votaciones.length - futuras.length;
  const nombres = l => l.length ? `<span class="pp-nombres">${l.map(escaparApp).join(', ')}</span>` : '';
  caja.innerHTML = (futuras.length ? `<div class="pp-tabla-caja"><table class="pa-tabla pp-fechas"><thead><tr><th>Fecha</th><th>Puede</th><th>No puede</th><th>Falta</th><th></th></tr></thead><tbody>
      ${futuras.map(v => `<tr>
        <td><b>${escaparApp(fechaCorta(v.fecha))}</b><br><span class="pa-fecha">${escaparApp([v.hora, v.lugar].filter(Boolean).join(' · '))}</span></td>
        <td><b class="pp-n pp-n--si">${v.si.length}</b> ${nombres(v.si)}</td>
        <td><b class="pp-n pp-n--no">${v.no.length}</b> ${nombres(v.no)}</td>
        <td><b class="pp-n">${v.faltan.length}</b> ${nombres(v.faltan)}</td>
        <td><button class="cuentas-btn cuentas-btn--mal" type="button" data-pp-quitar-fecha="${escaparApp(v.id)}">Quitar</button></td>
      </tr>`).join('')}
    </tbody></table></div>` : '<p>No hay ninguna fecha propuesta.</p>')
    + (pasadas ? nota(`Y ${pasadas} ya pasada${pasadas === 1 ? '' : 's'} (se quedan en la hoja).`) : '');
}

function pintarLista() {
  const caja = document.querySelector('[data-pp-lista]');
  if (!caja || !datosPartidos) return;
  const lista = [...datosPartidos.jornadas].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.fila - a.fila);
  if (!lista.length) { caja.innerHTML = '<p>Aún no hay ninguno.</p>'; return; }
  caja.innerHTML = `<div class="pp-tabla-caja"><table class="pa-tabla"><thead><tr><th>Fecha</th><th>Partido</th><th>Resultado</th><th></th></tr></thead><tbody>
    ${lista.map(j => `<tr${borrador?.fila === j.fila ? ' class="es-editando"' : ''}>
      <td class="pa-fecha">${escaparApp(fechaCorta(j.fecha))}</td>
      <td>${j.amistoso === 'TRUE' ? 'Amistoso' : `Jornada ${escaparApp(j.numero)}`}</td>
      <td>${escaparApp(j.local)} <b>${escaparApp(j.goles_local)}–${escaparApp(j.goles_visitante)}</b> ${escaparApp(j.visitante)}</td>
      <td class="pp-botones"><button class="cuentas-btn" type="button" data-pp-editar="${j.fila}">Editar</button>
        <button class="cuentas-btn cuentas-btn--mal" type="button" data-pp-borrar="${j.fila}">Borrar</button></td>
    </tr>`).join('')}
  </tbody></table></div>`;
}

function htmlJugador(lado, j) {
  const e = borrador[lado];
  const cap = claveJugador(e.capitan) === claveJugador(j.nombre);
  const n = escaparApp(j.nombre);
  const contador = (que, titulo) => `<span class="pp-contador" title="${titulo}">
      <button type="button" data-pp-menos="${que}" data-pp-de="${n}" aria-label="${titulo} de ${n}: uno menos"${j[que] ? '' : ' disabled'}>−</button>
      <b data-pp-valor="${que}">${j[que]}</b>
      <button type="button" data-pp-mas="${que}" data-pp-de="${n}" aria-label="${titulo} de ${n}: uno más">+</button></span>`;
  return `<li class="pp-jugador" draggable="true" data-pp-arrastrar="${n}">
      ${avatarDe(j.nombre)}<span class="pp-jugador__nombre">${n}</span>
      <button class="pp-cap${cap ? ' is-on' : ''}" type="button" data-pp-capitan="${n}" aria-pressed="${cap}" title="Capitán">C</button>
      ${contador('goles', 'Goles')}${contador('asistencias', 'Asist.')}
      <button class="pp-icono" type="button" data-pp-cambiar="${n}" title="Al otro equipo">⇄</button>
      <button class="pp-icono" type="button" data-pp-sacar="${n}" title="Quitar del equipo">×</button>
    </li>`;
}

// Los que aún no están en un equipo: primero los convocados de ese día (con sus invitados)
function htmlBanquillo() {
  const chip = n => `<button type="button" class="pp-chip" draggable="true" data-pp-chip="${escaparApp(n)}" data-pp-arrastrar="${escaparApp(n)}">${avatarDe(n)}<span>${escaparApp(n)}</span></button>`;
  const van = convocadosDelDia(borrador.fecha);
  const libres = [...(van ?? []), ...cuentasPortal().map(c => c.nombre), ...borrador.invitados].filter((n, i, l) => !enEquipo(n) && l.findIndex(x => claveJugador(x) === claveJugador(n)) === i);
  if (!libres.length) return '<span class="pa-nota">Ya están todos en un equipo.</span>';
  if (!van) return libres.map(chip).join('');
  const va = n => van.some(x => claveJugador(x) === claveJugador(n));
  const [si, no] = [libres.filter(va), libres.filter(n => !va(n))];
  return si.map(chip).join('') + (no.length ? `<span class="pp-banquillo__resto">No convocados</span>${no.map(chip).join('')}` : '');
}
function pintarBanquillo() { const b = document.querySelector('.pp-banquillo'); if (b) b.innerHTML = htmlBanquillo(); }

function pintarFormulario() {
  const caja = document.querySelector('[data-pp-form]');
  if (!caja) return;
  const b = borrador;
  const mensaje = salidaDe('partido')?.innerHTML ?? '';   // lo que se estaba diciendo se queda
  document.querySelector('[data-pp-titulo]').textContent = b.fila ? `Editar partido (${b.amistoso ? 'amistoso' : `Jornada ${b.antes.numero}`} del ${fechaCorta(b.antes.fecha)})` : 'Registrar partido';
  const equipo = lado => {
    const e = b[lado];
    return `<section class="pp-equipo pp-equipo--${lado}${b.activo === lado ? ' is-activo' : ''}" data-pp-zona="${lado}">
        <header class="pp-equipo__cabeza">
          <button type="button" class="pp-equipo__titulo" data-pp-activar="${lado}" aria-pressed="${b.activo === lado}">${LADOS[lado]}</button>
          <span class="pp-equipo__pista">${b.activo === lado ? 'Las fotos que toques van aquí' : 'Toca para añadir aquí'}</span>
          <b class="pp-equipo__goles">${resultado(lado)}</b>
        </header>
        <label class="pp-equipo__nombre">Nombre en la hoja <input type="text" maxlength="40" value="${escaparApp(e.nombre)}" placeholder="${escaparApp(e.capitan || LADOS[lado])}" data-pp-nombre-equipo="${lado}" autocomplete="off"></label>
        <ul class="pp-jugadores">${e.jugadores.length ? `<li class="pp-jugador pp-jugador--cabeza" aria-hidden="true"><span></span><span>Jugador</span><span>Cap.</span><span>Goles</span><span>Asist.</span></li>
          ${e.jugadores.map(j => htmlJugador(lado, j)).join('')}` : '<li class="pp-vacio">Arrastra o toca fotos para meter jugadores</li>'}</ul>
      </section>`;
  };
  caja.innerHTML = `
    <div class="pp-cabeza">
      <label>Fecha <input type="date" value="${escaparApp(b.fecha)}" data-pp-campo="fecha" required></label>
      <fieldset class="pa-radios"><legend>Tipo</legend>
        <label><input type="radio" name="pp-tipo" value="liga"${b.amistoso ? '' : ' checked'} data-pp-tipo> Liga</label>
        <label><input type="radio" name="pp-tipo" value="amistoso"${b.amistoso ? ' checked' : ''} data-pp-tipo> Amistoso</label>
      </fieldset>
      ${b.amistoso ? '' : `<label>Jornada nº <input type="number" min="1" max="999" value="${escaparApp(b.numero)}" data-pp-campo="numero"></label>`}
    </div>
    <h3 class="pp-h3">Jugadores</h3>
    ${nota(`Toca una foto para meterla en los <b>${LADOS[b.activo]}</b> (toca el nombre de un equipo para cambiar), o arrástrala. «C»: capitán.`)}
    <div class="pp-banquillo" data-pp-zona="banquillo">
      ${htmlBanquillo()}
    </div>
    <div class="pp-invitado">
      <input type="text" maxlength="40" placeholder="Invitado (nombre)" data-pp-invitado autocomplete="off">
      <button class="pa-boton" type="button" data-pp-invitado-anadir>Añadir invitado</button>
    </div>
    <div class="pp-equipos">${equipo('local')}${equipo('visitante')}</div>
    <h3 class="pp-h3">Resultado</h3>
    <div class="pp-resultado">
      <span>Verdes</span>
      <input type="number" min="0" max="99" value="${resultado('local')}" data-pp-campo="goles_local"${b.manual ? '' : ' disabled'} aria-label="Goles de los Verdes">
      <span>–</span>
      <input type="number" min="0" max="99" value="${resultado('visitante')}" data-pp-campo="goles_visitante"${b.manual ? '' : ' disabled'} aria-label="Goles de los Negros">
      <span>Negros</span>
      <label class="pp-manual"><input type="checkbox" data-pp-manual${b.manual ? ' checked' : ''}> Corregir a mano <span class="pa-opcional">(goles en propia, alguno sin apuntar…)</span></label>
    </div>
    ${b.manual ? '' : nota('Sale de sumar los goles de cada uno.')}
    <div class="pa-form pp-extras">
      <label><span>Mensaje <span class="pa-opcional">(opcional)</span></span><textarea rows="2" maxlength="500" data-pp-campo="mensaje">${escaparApp(b.mensaje)}</textarea></label>
      <label><span>Vídeo <span class="pa-opcional">(enlace de YouTube, opcional)</span></span><input type="url" placeholder="https://youtu.be/…" value="${escaparApp(b.video_url)}" data-pp-campo="video_url"></label>
      <div class="pp-campo"><span>Imagen <span class="pa-opcional">(opcional)</span></span>${campoImagen('partido', b.imagen_url)}</div>
    </div>
    <div class="pa-acciones pp-acciones">
      <button class="pa-boton pa-boton--principal" type="button" data-pp-revisar>Revisar antes de guardar</button>
      <button class="pa-boton" type="button" data-pp-vaciar>${b.fila ? 'Dejar de editar' : 'Empezar de cero'}</button>
    </div>
    ${salida('partido')}`;
  salidaDe('partido').innerHTML = mensaje;
}

// La fila tal como quedará en la hoja (la da el servidor) y el botón de guardar
function pintarPrevia(r) {
  previa = r;
  const s = salidaDe('partido');
  s.innerHTML = `<div class="pa-confirmar pp-previa">
      <p><b>${r.nueva ? 'Así quedará la fila nueva' : 'Así quedará la fila'} en la pestaña Jornadas:</b></p>
      <div class="pp-previa__tabla"><table class="pa-tabla pp-fila-hoja"><thead><tr>${r.cabecera.map(c => `<th>${escaparApp(c)}</th>`).join('')}</tr></thead>
        <tbody><tr>${r.fila.map(v => `<td>${escaparApp(v)}</td>`).join('')}</tr></tbody></table></div>
      ${r.avisos.length ? `<ul class="pp-avisos">${r.avisos.map(a => `<li>${escaparApp(a)}</li>`).join('')}</ul>` : ''}
      <div class="pa-acciones"><button class="pa-boton pa-boton--principal" type="button" data-pp-guardar>${r.nueva ? 'Guardar en la hoja' : 'Guardar los cambios'}</button>
        <button class="pa-boton" type="button" data-pa-cancelar="partido">Seguir editando</button></div>
    </div>`;
  s.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ── Con el servidor ─────────────────────────────────────────────────────── */
async function cargarPartidos() {
  try {
    datosPartidos = await script({ action: 'partidosAdmin' });
    if (seccionActual !== 'partidos') return;
    if (!borrador.fila && !borrador.local.jugadores.length && !borrador.visitante.jugadores.length) borrador.numero = datosPartidos.siguienteNumero;
    pintarFechas();
    pintarLista();
    pintarFormulario();
  } catch (e) {
    for (const sel of ['[data-pp-fechas]', '[data-pp-lista]']) { const c = document.querySelector(sel); if (c) c.textContent = e.message; }
  }
}

async function revisar() {
  const s = salidaDe('partido');
  s.textContent = 'Comprobando…';
  try {
    pintarPrevia(await script({ action: 'guardarPartido', partido: partidoDelBorrador(), fila: borrador.fila, antes: borrador.antes }));
  } catch (e) {
    s.innerHTML = `<p class="pp-error">${escaparApp(e.message)}</p>`;
  }
}

async function guardar(boton) {
  boton.disabled = true;
  const s = salidaDe('partido');
  try {
    const r = await script({ action: 'guardarPartido', partido: partidoDelBorrador(), fila: borrador.fila, antes: borrador.antes, guardar: true });
    borrador = borradorNuevo();
    guardarBorrador();
    previa = null;
    pintarFormulario();
    salidaDe('partido').textContent = r.mensaje;
    avisoApp(r.mensaje, 'ok');
    cargarPartidos();
  } catch (e) {
    boton.disabled = false;
    s.insertAdjacentHTML('beforeend', `<p class="pp-error">${escaparApp(e.message)}</p>`);
  }
}

async function subirImagen(archivo) {
  const { nube, preset } = AJUSTES_LIGA.cloudinary;
  if (!nube || !preset) throw new Error('Falta el preset de Cloudinary en ajustes.js: pega el enlace a mano.');
  const datos = new FormData();
  datos.append('file', archivo);
  datos.append('upload_preset', preset);
  let r;
  try {
    r = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(nube)}/image/upload`, { method: 'POST', body: datos });
  } catch { throw new Error('No se ha podido subir: revisa la conexión.'); }
  const d = await r.json().catch(() => null);
  if (r.ok && d?.secure_url) return d.secure_url;
  const motivo = d?.error?.message || `error ${r.status}`;
  throw new Error(/preset/i.test(motivo) ? `Cloudinary no deja subir con el preset «${preset}»: tiene que existir y ser Unsigned (${motivo}).` : `No se ha podido subir: ${motivo}`);
}

function ponerImagen(para, url) {
  const campo = document.querySelector(`[data-pp-imagen="${para}"]`);
  if (campo) campo.value = url;
  const mini = document.querySelector(`[data-pp-miniatura="${para}"]`);
  if (mini) { mini.hidden = !url; if (url) mini.src = url; else mini.removeAttribute('src'); }
  if (para === 'partido') { borrador.imagen_url = url; guardarBorrador(); }
}

/* ── Lo que se toca ──────────────────────────────────────────────────────── */
function repintar() { guardarBorrador(); previa = null; const s = salidaDe('partido'); if (s) s.innerHTML = ''; pintarFormulario(); }
const jugadorDe = nombre => { const l = enEquipo(nombre); return l && borrador[l].jugadores.find(j => claveJugador(j.nombre) === claveJugador(nombre)); };

function clicPartidos(e) {
  if (seccionActual !== 'partidos') return false;
  const t = e.target;
  const chip = t.closest('[data-pp-chip]');
  if (chip) { mover(chip.dataset.ppChip, borrador.activo); repintar(); return true; }
  const activar = t.closest('[data-pp-activar]');
  if (activar) { borrador.activo = activar.dataset.ppActivar; repintar(); return true; }
  const mas = t.closest('[data-pp-mas]'), menos = t.closest('[data-pp-menos]');
  if (mas || menos) {
    const b = mas || menos, j = jugadorDe(b.dataset.ppDe), que = mas ? b.dataset.ppMas : b.dataset.ppMenos;
    if (j) j[que] = Math.max(0, Math.min(50, j[que] + (mas ? 1 : -1)));
    repintar();
    return true;
  }
  const cap = t.closest('[data-pp-capitan]');
  if (cap) {
    const lado = enEquipo(cap.dataset.ppCapitan);
    if (lado) borrador[lado].capitan = claveJugador(borrador[lado].capitan) === claveJugador(cap.dataset.ppCapitan) ? '' : jugadorDe(cap.dataset.ppCapitan).nombre;
    repintar();
    return true;
  }
  const cambiar = t.closest('[data-pp-cambiar]');
  if (cambiar) { mover(cambiar.dataset.ppCambiar, enEquipo(cambiar.dataset.ppCambiar) === 'local' ? 'visitante' : 'local'); repintar(); return true; }
  const sacar = t.closest('[data-pp-sacar]');
  if (sacar) { mover(sacar.dataset.ppSacar, 'banquillo'); repintar(); return true; }
  if (t.closest('[data-pp-invitado-anadir]')) { anadirInvitado(); return true; }
  if (t.closest('[data-pp-revisar]')) { revisar(); return true; }
  if (t.closest('[data-pp-guardar]')) { if (previa) guardar(t.closest('[data-pp-guardar]')); return true; }
  if (t.closest('[data-pp-vaciar]')) {
    const vacio = !borrador.fila && !borrador.local.jugadores.length && !borrador.visitante.jugadores.length;
    if (vacio || confirm(borrador.fila ? '¿Dejar de editar? Los cambios sin guardar se pierden.' : '¿Vaciar el formulario?')) { borrador = borradorNuevo(); repintar(); pintarLista(); }
    return true;
  }
  const editar = t.closest('[data-pp-editar]');
  if (editar) {
    const j = datosPartidos.jornadas.find(x => x.fila === Number(editar.dataset.ppEditar));
    if (!j) return true;
    const ocupado = borrador.fila !== j.fila && (borrador.fila || borrador.local.jugadores.length || borrador.visitante.jugadores.length);
    if (ocupado && !confirm('Tienes un partido a medias en el formulario. ¿Cambiarlo por este?')) return true;
    borrador = borradorDeFila(j);
    repintar();
    pintarLista();
    document.querySelector('[data-pp-tarjeta-form]')?.scrollIntoView({ behavior: 'smooth' });
    return true;
  }
  const borrar = t.closest('[data-pp-borrar]');
  if (borrar) {
    const j = datosPartidos.jornadas.find(x => x.fila === Number(borrar.dataset.ppBorrar));
    if (!j) return true;
    const que = j.amistoso === 'TRUE' ? `el amistoso del ${fechaCorta(j.fecha)}` : `la Jornada ${j.numero} (${fechaCorta(j.fecha)})`;
    salidaDe('lista').innerHTML = `<div class="pa-confirmar"><p><b>¿Borrar ${escaparApp(que)}?</b> Se quita su fila de la pestaña Jornadas: deja de contar en la clasificación, las estadísticas y el Wrapped. Desde aquí no se puede deshacer.</p>
      <div class="pa-acciones"><button class="pa-boton pa-boton--peligro" type="button" data-pp-borrar-si="${j.fila}">Borrar el partido</button>
      <button class="pa-boton" type="button" data-pa-cancelar="lista">Cancelar</button></div></div>`;
    salidaDe('lista').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return true;
  }
  const borrarSi = t.closest('[data-pp-borrar-si]');
  if (borrarSi) {
    const j = datosPartidos.jornadas.find(x => x.fila === Number(borrarSi.dataset.ppBorrarSi));
    borrarSi.disabled = true;
    script({ action: 'borrarPartido', fila: j.fila, antes: { fecha: j.fecha, numero: j.numero } }).then(r => {
      if (borrador.fila) { borrador = borradorNuevo(); repintar(); }
      salidaDe('lista').textContent = r.mensaje;
      cargarPartidos();
    }, err => { salidaDe('lista').textContent = err.message; });
    return true;
  }
  const quitar = t.closest('[data-pp-quitar-fecha]');
  if (quitar) {
    const v = datosPartidos.votaciones.find(x => String(x.id) === quitar.dataset.ppQuitarFecha);
    if (!v) return true;
    const votos = v.si.length + v.no.length;
    salidaDe('fechas').innerHTML = `<div class="pa-confirmar"><p><b>¿Quitar la fecha del ${escaparApp(fechaCorta(v.fecha))}?</b> Deja de salir en la app.
      ${votos ? `<b>Ya tiene ${votos} voto${votos === 1 ? '' : 's'}: se pierden.</b>` : 'Aún no la ha votado nadie.'}</p>
      <div class="pa-acciones"><button class="pa-boton pa-boton--peligro" type="button" data-pp-quitar-si="${escaparApp(v.id)}">Quitar la fecha</button>
      <button class="pa-boton" type="button" data-pa-cancelar="fechas">Cancelar</button></div></div>`;
    return true;
  }
  const quitarSi = t.closest('[data-pp-quitar-si]');
  if (quitarSi) {
    const v = datosPartidos.votaciones.find(x => String(x.id) === quitarSi.dataset.ppQuitarSi);
    quitarSi.disabled = true;
    script({ action: 'quitarFecha', id: v.id, fila: v.fila }).then(r => { salidaDe('fechas').textContent = r.mensaje; cargarPartidos(); },
      err => { salidaDe('fechas').textContent = err.message; });
    return true;
  }
  return false;
}

function anadirInvitado() {
  const campo = document.querySelector('[data-pp-invitado]');
  const nombre = campo.value.replace(/[,:]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!nombre) return;
  const ya = [...cuentasPortal().map(c => c.nombre), ...borrador.invitados].find(n => claveJugador(n) === claveJugador(nombre));
  if (ya) { if (!enEquipo(ya)) mover(ya, borrador.activo); }
  else { borrador.invitados.push(nombre); mover(nombre, borrador.activo); }
  repintar();
  document.querySelector('[data-pp-invitado]')?.focus();
}

// Lo que se escribe después de revisar deja la vista previa vieja: hay que volver a revisar
function invalidarPrevia() { if (!previa) return; previa = null; const s = salidaDe('partido'); if (s) s.innerHTML = ''; }

function entradaPartidos(e) {
  const t = e.target;
  if (t.closest('[data-pp-form]')) invalidarPrevia();
  if (t.matches('[data-pp-campo]')) {
    const c = t.dataset.ppCampo;
    borrador[c] = t.value;
    guardarBorrador();
    if (c === 'fecha') pintarBanquillo();   // los convocados son los de ese día
    if (c === 'goles_local' || c === 'goles_visitante') document.querySelector(`.pp-equipo--${c.slice(6)} .pp-equipo__goles`).textContent = resultado(c.slice(6));
    return;
  }
  if (t.matches('[data-pp-nombre-equipo]')) { borrador[t.dataset.ppNombreEquipo].nombre = t.value; guardarBorrador(); return; }
  if (t.matches('[data-pp-imagen]')) { const url = t.value.trim(); ponerImagen(t.dataset.ppImagen, /^https:\/\//.test(url) ? url : ''); t.value = url; }
}

function cambioPartidos(e) {
  const t = e.target;
  if (t.matches('[data-pp-tipo]')) { borrador.amistoso = t.value === 'amistoso'; if (!borrador.amistoso && !borrador.numero) borrador.numero = datosPartidos?.siguienteNumero ?? ''; repintar(); return; }
  if (t.matches('[data-pp-manual]')) {
    if (t.checked) { borrador.goles_local = sumaGoles('local'); borrador.goles_visitante = sumaGoles('visitante'); }
    borrador.manual = t.checked;
    repintar();
    return;
  }
  if (t.matches('[data-pp-subir]') && t.files?.[0]) {
    const para = t.dataset.ppSubir, s = salidaDe(para === 'fecha' ? 'fechas' : 'partido');
    s.textContent = 'Subiendo la imagen…';
    subirImagen(t.files[0]).then(url => { ponerImagen(para, url); s.textContent = 'Imagen subida.'; },
      err => { s.innerHTML = `<p class="pp-error">${escaparApp(err.message)}</p>`; }).finally(() => { t.value = ''; });
  }
}

async function proponer(form) {
  const s = salidaDe('fechas');
  const boton = form.querySelector('[type="submit"]');
  boton.disabled = true;
  s.textContent = 'Un momento…';
  try {
    const r = await script({ action: 'proponerFecha', fecha: form.fecha.value, hora: form.hora.value, lugar: form.lugar.value.trim(),
      imagen_url: form.querySelector('[data-pp-imagen="fecha"]').value.trim() });
    form.reset();
    ponerImagen('fecha', '');
    s.textContent = r.mensaje;
    cargarPartidos();
  } catch (e) {
    s.textContent = e.message;
  } finally {
    boton.disabled = false;
  }
}

// Arrastrar: del banquillo a un equipo, de un equipo a otro o de vuelta al banquillo
function initArrastrar() {
  document.addEventListener('dragstart', e => {
    const el = e.target.closest?.('[data-pp-arrastrar]');
    if (!el) return;
    e.dataTransfer.setData('text/plain', el.dataset.ppArrastrar);
    e.dataTransfer.effectAllowed = 'move';
  });
  document.addEventListener('dragover', e => {
    const zona = e.target.closest?.('[data-pp-zona]');
    if (!zona) return;
    e.preventDefault();
    document.querySelectorAll('.is-encima').forEach(z => { if (z !== zona) z.classList.remove('is-encima'); });
    zona.classList.add('is-encima');
  });
  document.addEventListener('dragleave', e => { const zona = e.target.closest?.('[data-pp-zona]'); if (zona && !zona.contains(e.relatedTarget)) zona.classList.remove('is-encima'); });
  document.addEventListener('drop', e => {
    const zona = e.target.closest?.('[data-pp-zona]');
    if (!zona) return;
    e.preventDefault();
    const nombre = e.dataTransfer.getData('text/plain');
    if (nombre && enEquipo(nombre) !== zona.dataset.ppZona) { mover(nombre, zona.dataset.ppZona); repintar(); }
    zona.classList.remove('is-encima');
  });
}

const SECCION_PARTIDOS = {
  html: () => { borrador = borrador || leerBorrador() || borradorNuevo(); return htmlPartidos(); },
  despues: () => { pintarFormulario(); cargarPartidos(); cargarConvocatoria(); },
};

function initPartidos() {
  document.addEventListener('click', e => { clicPartidos(e); });
  document.addEventListener('input', entradaPartidos);
  document.addEventListener('change', cambioPartidos);
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-pp-invitado]')) { e.preventDefault(); anadirInvitado(); } });
  document.addEventListener('submit', e => { if (e.target.matches('[data-pp-proponer]')) { e.preventDefault(); proponer(e.target); } });
  initArrastrar();
  initConvocatoria();
}
