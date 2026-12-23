/* ═══════════════════════════════════════════════
   SHITS LEAGUE — admin-cartas.js (sección Cartas del portal, permiso de Temporada)
   Edita las cartas de la etapa con tema: nombre de la carta, media, posición, bandera y foto. Al guardar:
   el navegador hace la imagen (js/carta.js), la Edge Function cartas-subir la guarda en Supabase y el Apps
   Script la apunta en la fila del jugador (rating, pos, carta_url y carta_datos). Hasta ese último paso
   sigue la carta de antes. El nombre de la carta es solo un dibujo: ni el nombre ni el alias cambian.
═══════════════════════════════════════════════ */
const BANDERAS_PROPIAS = ['es', 'mx', 'fr', 'ng', 'sa', 'no', 'republica'];   // las de Marcos, en PNG y a su medida
const BANDERAS_OTRAS = 'ad ar at au be bo br ca ch cl cm cn co cr cu cz de dk do dz ec eg fi gb gh gr gq hr hu ie il in ir is it jp kr ma ml pa pe ph pl pt py ro rs ru se sn tn tr ua us uy ve za gb-eng gb-sct gb-wls es-ga es-ct es-pv'.split(' ');
const BANDERAS_NOMBRE = { republica: 'España (República)', 'gb-eng': 'Inglaterra', 'gb-sct': 'Escocia', 'gb-wls': 'Gales', 'es-ga': 'Galicia', 'es-ct': 'Cataluña', 'es-pv': 'País Vasco' };
const POSICIONES_CARTA = 'POR DFC LD LI CAD CAI MCD MC MCO MD MI ED EI SD DC'.split(' ');
const ANCHO_CARTA = 720, LADO_FOTO = 1200;

const disenoCarta = () => DISENOS_CARTA[etapaConTema()?.tema] ?? null;
const cartas = {
  jugadores: [], originales: [],
  sel: null, d: null, im: {}, base: 1, fotoNueva: null,   // la que se edita
  letra: null, guardando: false, vez: 0,
};
const elCarta = q => document.querySelector(`[data-pc="${q}"]`);

/* ── Lo que hay en la hoja ───────────────────────────────────────────────── */
// Los datos de la carta que se ve: los guardados con ella o, si es de las de antes del editor, los suyos.
// null: no tiene, o es una imagen de otro sitio
function datosDeCarta(j) {
  try {
    const d = JSON.parse(j.carta_datos);
    if (d?.carta === j.carta_url && Array.isArray(d.caja) && d.caja.length === 4) return d;
  } catch { /* sin datos */ }
  const D = disenoCarta();
  const o = cartas.originales.find(x => j.carta_url === `${D.originales}${x.id}.webp`);
  return o ? { nombre: o.nombre, media: o.media, pos: o.pos, bandera: o.bandera, foto: `${D.carpeta}foto-${o.id}.webp`, caja: o.foto } : null;
}
const mediaDeHoja = j => { const n = parseInt(j.rating, 10); return Number.isNaN(n) ? '' : n === 0 ? '00' : String(n); };
const posDeHoja = j => String(j.pos || '').trim().toUpperCase();
// ¿La carta dice otra cosa que la hoja? (se cambió la media o la posición en el Excel)
function noCoincide(j) {
  const d = datosDeCarta(j);
  return !!d && ((parseInt(d.media, 10) || 0) !== (parseInt(j.rating, 10) || 0) || d.pos !== posDeHoja(j));
}
// Para editar: lo de la carta, con la media y la posición de la hoja, que mandan
function paraEditar(j) {
  const d = datosDeCarta(j);
  const nueva = { nombre: j.nombre.toUpperCase().slice(0, 18), media: mediaDeHoja(j), pos: posDeHoja(j), bandera: 'es', foto: '', caja: null };
  if (!d) return nueva;
  return { ...nueva, nombre: d.nombre, bandera: d.bandera, foto: d.foto, caja: [...d.caja], ...((parseInt(d.media, 10) || 0) === (parseInt(j.rating, 10) || 0) ? { media: d.media } : {}) };
}

async function leerCartas() {
  const D = disenoCarta();
  if (!cartas.originales.length) {
    const r = await fetch(`${D.carpeta}cartas.json`);
    if (!r.ok) throw new Error('No se han podido leer los datos de las cartas.');
    cartas.originales = await r.json();
  }
  cartas.jugadores = (await scriptEtapa({ action: 'cartasAdmin' })).jugadores;
}

/* ── La letra: la de Windows, o el archivo que se elija (se queda en este navegador) ─────── */
const LETRA_ARCHIVO = 'letra-carta';
function almacenLetra(modo, accion) {
  return new Promise((ok, no) => {
    const a = indexedDB.open('sl-cartas', 1);
    a.onupgradeneeded = () => a.result.createObjectStore('letras');
    a.onerror = () => no(a.error);
    a.onsuccess = () => {
      const t = a.result.transaction('letras', modo), p = accion(t.objectStore('letras'));
      t.oncomplete = () => { a.result.close(); ok(p.result); };
      t.onerror = t.onabort = () => { a.result.close(); no(t.error); };
    };
  });
}
// origen: local("…") o los bytes del archivo. Devuelve el nombre con el que se usa, o null si no es la buena
let letrasProbadas = 0;
async function probarLetra(D, origen) {
  const nombre = `Carta${++letrasProbadas}`;
  try {
    const f = await new FontFace(nombre, origen, { weight: D.letra.peso, stretch: D.letra.ancho }).load();
    document.fonts.add(f);
    if (letraBien(D, nombre)) return nombre;
    document.fonts.delete(f);
  } catch { /* no está o no es una letra */ }
  return null;
}
async function buscarLetra() {
  if (cartas.letra) return;
  const D = disenoCarta();
  // Con local() y sus márgenes de peso y ancho: pedida solo por su nombre, el navegador no la estrecha
  cartas.letra = await probarLetra(D, `local("${D.letra.nombre}")`);
  if (cartas.letra) return;
  const guardada = await almacenLetra('readonly', s => s.get(D.letra.nombre)).catch(() => null);
  if (guardada) cartas.letra = await probarLetra(D, guardada);
}
async function elegirLetra(archivo) {
  const D = disenoCarta(), bytes = await archivo.arrayBuffer();
  const nombre = await probarLetra(D, bytes);
  if (!nombre) { decirCarta(`Ese archivo no es la letra ${D.letra.nombre} completa. En Windows es bahnschrift.ttf.`, true); return; }
  cartas.letra = nombre;
  await almacenLetra('readwrite', s => s.put(bytes, D.letra.nombre)).catch(() => {});
  decirCarta('Letra lista. Se queda en este navegador.');
  trasLetra();
}
function trasLetra() {
  const aviso = elCarta('letra');
  if (aviso) aviso.hidden = !!cartas.letra;
  alCambiarCarta();
  pintarDistintas();
}

/* ── Las imágenes ────────────────────────────────────────────────────────── */
const imagenesCarta = new Map();
function traerImagen(src) {
  if (!imagenesCarta.has(src)) {
    imagenesCarta.set(src, new Promise((ok, no) => {
      const i = new Image();
      if (/^https:/.test(src)) i.crossOrigin = 'anonymous';   // de Supabase: sin esto, el lienzo no se puede guardar
      i.onload = () => ok(i);
      i.onerror = () => { imagenesCarta.delete(src); no(new Error('No se ha podido cargar una de las imágenes de la carta.')); };
      i.src = src;
    }));
  }
  return imagenesCarta.get(src);
}
// Una bandera de otra proporción se recorta por los lados o por arriba, sin deformarla
function banderaAMedida(i, [, , w0, h0]) {
  const c = document.createElement('canvas'), R = w0 / h0;
  c.width = 454;
  c.height = 310;
  const r = (i.naturalWidth || 640) / (i.naturalHeight || 480), w = r > R ? 310 * r : 454, h = r > R ? 310 : 454 / r;
  c.getContext('2d').drawImage(i, (454 - w) / 2, (310 - h) / 2, w, h);
  return c;
}
async function capasDe(D, d) {
  const propia = BANDERAS_PROPIAS.includes(d.bandera);
  const im = {};
  await Promise.all(D.capas.map(async ({ que, archivo, caja }) => {
    if (archivo) im[que] = await traerImagen(D.carpeta + archivo);
    else if (que === 'foto') im.foto = d.foto ? await traerImagen(d.foto) : null;
    else if (que === 'bandera') {
      const i = await traerImagen(`${D.carpeta}bandera-${d.bandera}.${propia ? 'png' : 'svg'}`);
      im.bandera = propia ? i : banderaAMedida(i, caja);
    }
  }));
  return im;
}
const aBlob = (lienzo, calidad) => new Promise((ok, no) => lienzo.toBlob(b => (b?.type === 'image/webp' ? ok(b)
  : no(new Error('Este navegador no sabe hacer imágenes WebP. Usa Chrome o Edge.'))), 'image/webp', calidad));
const aDataUrl = blob => new Promise((ok, no) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = () => no(l.error); l.readAsDataURL(blob); });
// La foto elegida, a 1200 px de lado como mucho y con su transparencia
async function reducirFoto(archivo) {
  const i = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const k = Math.min(1, LADO_FOTO / Math.max(i.width, i.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(i.width * k));
  c.height = Math.max(1, Math.round(i.height * k));
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  x.drawImage(i, 0, 0, c.width, c.height);
  i.close?.();
  return aBlob(c, .9);
}
// Colocarla sola: lo que no es transparente, dentro del hueco de la foto y apoyado abajo. Devuelve la parte vacía
function colocarFoto(D, i) {
  const W = 160, H = Math.max(1, Math.round(W * i.naturalHeight / i.naturalWidth)), c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(i, 0, 0, W, H);
  const p = x.getImageData(0, 0, W, H).data;
  let x0 = W, x1 = 0, y0 = H, y1 = 0, vacio = 0;
  for (let y = 0; y < H; y++) for (let z = 0; z < W; z++) {
    if (p[(y * W + z) * 4 + 3] > 40) { x0 = Math.min(x0, z); x1 = Math.max(x1, z + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); } else vacio++;
  }
  if (x1 <= x0) { [x0, x1, y0, y1] = [0, W, 0, H]; }   // toda transparente: como si fuera entera
  const q = D.hueco, r = H / W, bw = (x1 - x0) / W, bh = (y1 - y0) / H;
  const w = Math.max(q.ancho / bw, q.alto / (bh * r)), h = w * r;
  return { caja: [q.centro - w * (x0 / W + bw / 2), h * bh > q.tope ? q.arriba - h * y0 / H : q.abajo - h * y1 / H, w, h], vacio: vacio / (W * H) };
}

/* ── La pantalla ─────────────────────────────────────────────────────────── */
function nombresBanderas() {
  const pais = new Intl.DisplayNames('es', { type: 'region' });
  return [...BANDERAS_PROPIAS, ...BANDERAS_OTRAS].map(b => [b, BANDERAS_NOMBRE[b] || pais.of(b.toUpperCase())]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
}
function htmlCartas() {
  const t = etapaConTema(), D = disenoCarta();
  if (!t || !D) return tarjeta('Cartas', nota('Solo tienen editor las etapas con diseño propio, y ahora no hay ninguna abierta. Las cartas de las temporadas anteriores no se tocan.'));
  return `${nota(`Las cartas de ${escaparApp(t.etiqueta)}. Al guardar, cambia la imagen y también su media y su posición en la hoja. El nombre de la carta es solo lo que pone en el dibujo: el jugador se sigue llamando igual.`)}
    <div class="pa-confirmar pc-aviso" data-pc="letra" hidden><p>Este ordenador no tiene la letra <b>${D.letra.nombre}</b>, que es la de las cartas. Puedes mirar, pero no guardar, para no publicar una carta con otra letra. En Windows viene de serie; si no, elige aquí su archivo (bahnschrift.ttf). No se sube a ningún sitio: se queda en este navegador.</p>
      <label class="pa-boton">Elegir el archivo de la letra<input type="file" accept=".ttf,.otf" data-pc-letra class="pc-oculto"></label></div>
    <div class="pa-confirmar pc-aviso" data-pc="distintas" hidden></div>
    <div class="pc-columnas">
      <div class="pa-tarjeta pc-lista" data-pc="lista" aria-label="Jugadores">Mirando…</div>
      <div class="pa-tarjeta" data-pc="editor"><p class="pa-nota">Elige un jugador.</p></div>
    </div>`;
}
const htmlEditorCarta = () => `<div class="pc-editor">
    <div class="pc-lienzo"><canvas data-pc="lienzo" width="720" height="823" role="img" aria-label="Vista previa de la carta"></canvas>
      <small>Arrastra la foto para moverla. Con la rueda, más grande o más pequeña.</small></div>
    <form class="pc-campos" data-pc="form">
      <label class="pc-todo">Nombre en la carta<input type="text" name="nombre" maxlength="18" autocomplete="off"></label>
      <label>Media<input type="text" name="media" maxlength="2" inputmode="numeric" autocomplete="off"></label>
      <label>Posición<input type="text" name="pos" maxlength="3" list="pcPosiciones" autocomplete="off"></label>
      <datalist id="pcPosiciones">${POSICIONES_CARTA.map(p => `<option value="${p}">`).join('')}</datalist>
      <label class="pc-todo">Bandera<select name="bandera">${nombresBanderas().map(([b, n]) => `<option value="${b}">${n}</option>`).join('')}</select></label>
      <fieldset class="pc-todo"><legend>Foto</legend>
        <div class="pa-acciones"><label class="pa-boton">Cambiar la foto<input type="file" accept="image/png,image/webp,image/jpeg" data-pc-foto class="pc-oculto"></label>
          <button class="pa-boton" type="button" data-pc-colocar>Colocarla sola</button></div>
        <label class="pc-tamano">Tamaño<input type="range" name="zoom" min="20" max="300" step="1" value="100"></label>
      </fieldset>
      <div class="pc-todo pa-acciones"><button class="pa-boton pa-boton--principal" type="submit" data-pc-guardar>Guardar</button>
        <button class="pa-boton" type="button" data-pc-deshacer>Deshacer cambios</button></div>
    </form></div>
    <p class="pc-salida" data-pc="salida" role="status"></p>`;

function decirCarta(texto, mal = false) {
  const s = elCarta('salida');
  if (!s) { if (texto) avisoApp(texto, mal ? 'error' : 'ok'); return; }
  s.textContent = texto;
  s.classList.toggle('es-mal', mal);
}
function pintarListaCartas() {
  const caja = elCarta('lista');
  if (!caja) return;
  caja.innerHTML = cartas.jugadores.map((j, i) => {
    const marca = !j.carta_url ? 'Sin carta' : noCoincide(j) ? 'No coincide con la hoja' : '';
    return `<button type="button" data-pc-jugador="${i}" aria-current="${j.nombre === cartas.sel}">
      ${j.carta_url ? `<img src="${escaparApp(j.carta_url)}" alt="" width="34" height="39" loading="lazy">` : '<i class="pc-sin" aria-hidden="true"></i>'}
      <span>${escaparApp(j.nombre)}${marca ? `<small>${marca}</small>` : ''}</span></button>`;
  }).join('') || nota('No hay jugadores en la hoja.');
}
function pintarDistintas() {
  const caja = elCarta('distintas');
  if (!caja) return;
  const l = cartas.jugadores.filter(noCoincide);
  caja.hidden = !l.length;
  if (l.length) {
    caja.innerHTML = `<p><b>${l.length === 1 ? 'Una carta no coincide' : `${l.length} cartas no coinciden`} con la hoja</b> (media o posición): ${l.map(j => escaparApp(j.nombre)).join(', ')}.</p>
      <button class="pa-boton" type="button" data-pc-rehacer${cartas.letra && !cartas.guardando ? '' : ' disabled'}>${l.length === 1 ? 'Rehacerla' : 'Rehacerlas todas'}</button>`;
  }
}

const jugadorCarta = () => cartas.jugadores.find(j => j.nombre === cartas.sel) ?? null;
const huellaCarta = d => JSON.stringify([d.nombre, d.media, d.pos, d.bandera, d.foto, (d.caja || []).map(n => Math.round(n * 10))]);
function hayCambiosCarta() {
  const j = jugadorCarta();
  return !!j && !!cartas.d && huellaCarta(cartas.d) !== huellaCarta(paraEditar(j));
}
// Antes de irse a otro jugador o a otra sección
const dejarCarta = () => !cartas.guardando && (!hayCambiosCarta() || confirm('Hay cambios sin guardar en esta carta. ¿Salir sin guardarlos?'));

function dibujarEditor() {
  const cv = elCarta('lienzo');
  if (cv && cartas.d && cartas.im.fondo) dibujarCarta(cv, disenoCarta(), cartas.d, cartas.im, ANCHO_CARTA, cartas.letra ?? 'sans-serif');
}
function alCambiarCarta() {
  dibujarEditor();
  const f = elCarta('form');
  if (!f) return;
  const j = jugadorCarta(), cambios = hayCambiosCarta();
  // También se puede guardar sin tocar nada si la carta no coincide con la hoja: es rehacerla
  f.querySelector('[data-pc-guardar]').disabled = cartas.guardando || !cartas.letra || !(cambios || noCoincide(j));
  f.querySelector('[data-pc-deshacer]').disabled = cartas.guardando || !cambios;
  f.querySelector('[data-pc-colocar]').disabled = cartas.guardando || !cartas.im.foto;
  f.elements.zoom.disabled = cartas.guardando || !cartas.im.foto;
  for (const n of ['nombre', 'media', 'pos', 'bandera']) f.elements[n].disabled = cartas.guardando;
  f.querySelector('[data-pc-foto]').disabled = cartas.guardando;
}
function soltarFotoNueva() {
  if (cartas.fotoNueva) { imagenesCarta.delete(cartas.fotoNueva.url); URL.revokeObjectURL(cartas.fotoNueva.url); }
  cartas.fotoNueva = null;
}
async function elegirCarta(nombre) {
  const j = cartas.jugadores.find(x => x.nombre === nombre);
  if (!j) return;
  const vez = ++cartas.vez;
  soltarFotoNueva();
  Object.assign(cartas, { sel: nombre, d: paraEditar(j), im: {} });
  cartas.base = cartas.d.caja ? cartas.d.caja[2] / 100 : 1;
  pintarListaCartas();
  if (!elCarta('form')) elCarta('editor').innerHTML = htmlEditorCarta();
  const f = elCarta('form');
  for (const n of ['nombre', 'media', 'pos', 'bandera']) f.elements[n].value = cartas.d[n];
  f.elements.zoom.value = 100;
  decirCarta(!cartas.d.foto ? (j.carta_url ? 'Esta carta no se hizo aquí. Elige una foto para hacerle una nueva.' : 'Aún no tiene carta. Elige una foto para hacérsela.')
    : noCoincide(j) ? 'La media o la posición de la hoja no son las de la carta. Aquí ya salen las de la hoja: guarda para rehacerla.' : '');
  await ponerCapas(vez);
}
async function ponerCapas(vez = cartas.vez) {
  try {
    const im = await capasDe(disenoCarta(), cartas.d);
    if (vez !== cartas.vez) return false;   // ya se está con otra
    cartas.im = im;
    alCambiarCarta();
    return true;
  } catch (e) {
    if (vez === cartas.vez) { decirCarta(e.message, true); alCambiarCarta(); }
    return false;
  }
}
function escalarFoto(ancho) {
  const [x, y, w, h] = cartas.d.caja, k = ancho / w;
  cartas.d.caja = [x + w / 2 - ancho / 2, y + h / 2 - h * k / 2, ancho, h * k];
  alCambiarCarta();
}
function ponerSola() {
  const { caja, vacio } = colocarFoto(disenoCarta(), cartas.im.foto);
  cartas.d.caja = caja;
  cartas.base = caja[2] / 100;
  elCarta('form').elements.zoom.value = 100;
  alCambiarCarta();
  return vacio;
}
async function cambiarFoto(archivo) {
  const vez = cartas.vez, antes = { foto: cartas.d.foto, caja: cartas.d.caja };
  try {
    const blob = await reducirFoto(archivo).catch(e => { throw /WebP/.test(e.message) ? e : new Error('No se ha podido abrir esa imagen.'); });
    if (vez !== cartas.vez) return;
    const vieja = cartas.fotoNueva, url = URL.createObjectURL(blob);
    cartas.fotoNueva = { url, blob };
    cartas.d.foto = url;
    cartas.d.caja = [0, 0, 1, 1];
    if (!await ponerCapas(vez)) { if (vez === cartas.vez) { Object.assign(cartas.d, antes); cartas.fotoNueva = vieja; await ponerCapas(vez); } return; }
    if (vieja) { imagenesCarta.delete(vieja.url); URL.revokeObjectURL(vieja.url); }
    decirCarta(ponerSola() < .02 ? 'Esta foto tiene fondo. Quítaselo antes para que se vea la carta por detrás.' : '', true);
  } catch (e) {
    if (vez === cartas.vez) decirCarta(e.message, true);
  }
}

/* ── Guardar ─────────────────────────────────────────────────────────────── */
function fallosCarta(d) {
  if (!cartas.letra) return `Falta la letra ${disenoCarta().letra.nombre}.`;
  if (!d.nombre.trim()) return 'Falta el nombre de la carta.';
  if (!/^\d{1,2}$/.test(d.media)) return 'La media tiene que ser un número de 0 a 99.';
  if (!/^[A-ZÑ]{1,3}$/.test(d.pos)) return 'La posición tiene que tener de una a tres letras.';
  if (!d.foto || !d.caja) return 'Falta la foto.';
  return '';
}
const idCarta = nombre => nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'jugador';
const subirCarta = datos => conSesion(async token => {
  const { url, key } = SUPABASE_PUBLICO;
  const r = await fetch(`${url}/functions/v1/cartas-subir`, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ token, ...datos }) });
  const res = await r.json().catch(() => null);
  if (!r.ok || !res?.carta) throw Object.assign(new Error(res?.error || 'el servidor no responde'), { code: res?.code });
  return res;
});

// Una carta, de principio a fin. Si algo falla, sigue la de antes y el error dice qué
async function guardarUnaCarta(j, d, im, fotoNueva) {
  const D = disenoCarta(), t = etapaConTema(), falta = fallosCarta(d);
  if (falta) throw new Error(falta);
  const lienzo = document.createElement('canvas');
  dibujarCarta(lienzo, D, d, im, ANCHO_CARTA, cartas.letra);
  const carta = await aDataUrl(await aBlob(lienzo, .92));
  let subida;
  try {
    subida = await subirCarta({ tema: t.tema, id: idCarta(j.nombre), carta, foto: fotoNueva ? await aDataUrl(fotoNueva.blob) : undefined });
  } catch (e) { throw new Error(`No se ha podido subir la imagen (${e.message}). Sigue la carta de antes.`); }
  const datos = { nombre: d.nombre.trim(), media: d.media, pos: d.pos, bandera: d.bandera, foto: subida.foto || d.foto, caja: d.caja };
  try {
    await scriptEtapa({ action: 'guardarCarta', jugador: j.nombre, antes: j.carta_url, carta_url: subida.carta, datos });
  } catch (e) {
    // Puede haberse escrito aunque la respuesta no haya llegado: se mira
    await leerCartas().catch(() => {});
    if (cartas.jugadores.find(x => x.nombre === j.nombre)?.carta_url !== subida.carta) throw new Error(`La imagen se ha subido, pero no se ha podido apuntar en la hoja (${e.message}). Sigue la carta de antes.`);
  }
}
async function mientrasGuarda(accion) {
  cartas.guardando = true;
  alCambiarCarta();
  pintarDistintas();
  try { return await accion(); } finally { cartas.guardando = false; alCambiarCarta(); pintarDistintas(); }
}
async function guardarLaCarta() {
  const j = jugadorCarta();
  if (!j || cartas.guardando) return;
  const falta = fallosCarta(cartas.d);
  if (falta) { decirCarta(falta, true); return; }
  await mientrasGuarda(async () => {
    decirCarta('Guardando…');
    try {
      await guardarUnaCarta(j, cartas.d, cartas.im, cartas.fotoNueva);
      const leida = await leerCartas().then(() => true, () => false);
      if (leida) await elegirCarta(j.nombre);
      decirCarta(leida ? 'Guardada. Ya sale así en la app.' : 'Guardada, pero no se ha podido volver a leer la hoja. Recarga el portal antes de seguir.');
    } catch (e) { decirCarta(e.message, true); }
  });
  pintarListaCartas();
  pintarDistintas();
}
async function rehacerDistintas() {
  if (cartas.guardando || !cartas.letra || !dejarCarta()) return;
  const l = cartas.jugadores.filter(noCoincide), fallos = [];
  await mientrasGuarda(async () => {
    for (const [i, j] of l.entries()) {
      decirRehacer(`Rehaciendo ${i + 1} de ${l.length}: ${j.nombre}…`);
      try {
        const d = paraEditar(j);
        await guardarUnaCarta(j, d, await capasDe(disenoCarta(), d), null);
      } catch (e) { fallos.push(`${j.nombre}: ${e.message}`); }
    }
    await leerCartas().catch(() => {});
    if (cartas.sel) await elegirCarta(cartas.sel);
  });
  pintarListaCartas();
  pintarDistintas();
  if (fallos.length) decirRehacer(fallos.join(' '), true);
  else avisoApp(l.length === 1 ? 'Carta rehecha' : `${l.length} cartas rehechas`, 'ok');
}
function decirRehacer(texto, mal = false) {
  const caja = elCarta('distintas');
  if (!caja) return;
  caja.hidden = false;
  let p = caja.querySelector('[data-pc-progreso]');
  if (!p) { p = document.createElement('p'); p.dataset.pcProgreso = ''; caja.append(p); }
  p.className = `pc-salida${mal ? ' es-mal' : ''}`;
  p.textContent = texto;
}

/* ── La sección ──────────────────────────────────────────────────────────── */
async function abrirCartas() {
  if (!disenoCarta()) return;
  Object.assign(cartas, { sel: null, d: null, im: {} });
  soltarFotoNueva();
  try {
    await Promise.all([leerCartas(), buscarLetra()]);
  } catch (e) {
    if (elCarta('lista')) elCarta('lista').textContent = e.message;
    return;
  }
  if (seccionActual !== 'cartas') return;
  pintarListaCartas();
  if (cartas.jugadores.length) await elegirCarta(cartas.jugadores[0].nombre);
  trasLetra();
}
const SECCION_CARTAS = { html: htmlCartas, despues: () => { abrirCartas(); } };

function initCartas() {
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-pc-jugador]');
    if (b) { const n = cartas.jugadores[b.dataset.pcJugador].nombre; if (n !== cartas.sel && dejarCarta()) elegirCarta(n); return; }
    if (e.target.closest('[data-pc-rehacer]')) { rehacerDistintas(); return; }
    if (e.target.closest('[data-pc-deshacer]')) { elegirCarta(cartas.sel); return; }
    if (e.target.closest('[data-pc-colocar]')) ponerSola();
  });
  document.addEventListener('input', e => {
    if (!e.target.closest('[data-pc="form"]')) return;
    const { name, value } = e.target;
    if (name === 'zoom') { if (cartas.d.caja) escalarFoto(cartas.base * value); return; }
    if (['nombre', 'media', 'pos'].includes(name)) { cartas.d[name] = value.toUpperCase(); decirCarta(''); alCambiarCarta(); }
  });
  document.addEventListener('change', e => {
    if (e.target.matches('[data-pc-letra]')) { if (e.target.files[0]) elegirLetra(e.target.files[0]); e.target.value = ''; return; }
    if (e.target.matches('[data-pc-foto]')) { if (e.target.files[0]) cambiarFoto(e.target.files[0]); e.target.value = ''; return; }
    if (e.target.matches('[data-pc="form"] [name="bandera"]')) { cartas.d.bandera = e.target.value; decirCarta(''); ponerCapas(); }
  });
  document.addEventListener('submit', e => { if (e.target.matches('[data-pc="form"]')) { e.preventDefault(); guardarLaCarta(); } });
  // Mover la foto con el ratón o el dedo, y su tamaño con la rueda
  const enLienzo = e => e.target.matches?.('[data-pc="lienzo"]') && cartas.im.foto && !cartas.guardando;
  let agarre = null;
  document.addEventListener('pointerdown', e => {
    if (!enLienzo(e)) return;
    agarre = { x: e.clientX, y: e.clientY, caja: [...cartas.d.caja] };
    e.target.setPointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove', e => {
    if (!agarre || !enLienzo(e)) return;
    const k = disenoCarta().ancho / e.target.clientWidth, [x, y, w, h] = agarre.caja;
    cartas.d.caja = [x + (e.clientX - agarre.x) * k, y + (e.clientY - agarre.y) * k, w, h];
    alCambiarCarta();
  });
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { agarre = null; });
  document.addEventListener('wheel', e => {
    if (!enLienzo(e)) return;
    e.preventDefault();
    const z = elCarta('form').elements.zoom;
    z.value = Math.min(300, Math.max(20, z.value * (e.deltaY < 0 ? 1.04 : .96)));
    escalarFoto(cartas.base * z.value);
  }, { passive: false });
  window.addEventListener('beforeunload', e => { if (seccionActual === 'cartas' && (cartas.guardando || hayCambiosCarta())) e.preventDefault(); });
}
