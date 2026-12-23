// Apps Script de las votaciones de la Shits League: se pega entero en el editor de Apps Script.
// La clave privada de OneSignal NO está aquí: va en las propiedades del script (ONESIGNAL_API_KEY).
const SECRET   = 'pissleague';
const ZONA     = 'Europe/Madrid';
// Las temporadas y su hoja salen de ajustes.js, el publicado en la web: una temporada nueva solo
// se añade allí. Se guardan 10 minutos en la caché del script y, si la web no responde o el archivo
// tiene un error, se usa la última copia buena (propiedad ajustes:temporadas).
const URL_AJUSTES = 'https://mestrangis.github.io/Shits-League-Web/ajustes.js';
const COPIA_TEMPORADAS = 'ajustes:temporadas';
let temporadasDeEstaPasada = null;

// [{ id, hoja, tema }] de la más vieja a la más nueva, a partir del texto de ajustes.js; null si no
// vale. El orden es el de la lista de ajustes.js (allí, la más nueva la primera), no el del id: En
// llamas (00-01) va entre la 24/26 y la 26/27. tema: solo si lo tiene.
// Solo las que tienen hoja (las de archivo, con imágenes, no)
function temporadasDeAjustes(texto) {
  let ajustes = null;
  try {
    ajustes = new Function(`"use strict";\n${texto}\n;return typeof AJUSTES === 'undefined' ? null : AJUSTES;`)();
  } catch (err) {
    console.warn('ajustes.js no se puede leer: ' + err.message);
    return null;
  }
  if (!ajustes || !Array.isArray(ajustes.temporadas)) return null;
  const lista = ajustes.temporadas
    .filter(t => t && typeof t.id === 'string' && /^\d{2}-\d{2}$/.test(t.id.trim()) && typeof t.hoja === 'string' && /^[\w-]*$/.test(t.hoja.trim()))
    .map(t => ({ id: t.id.trim(), hoja: t.hoja.trim(), ...(t.tema ? { tema: String(t.tema) } : {}) }))
    .reverse();
  return lista.some(t => t.hoja) ? lista : null;
}

// Las temporadas con hoja: la caché, la web o la última copia buena (en ese orden); [] si nada
function temporadasConHoja() {
  if (temporadasDeEstaPasada) return temporadasDeEstaPasada;
  const cache = typeof CacheService !== 'undefined' ? CacheService.getScriptCache() : null;
  try {
    const guardadas = cache && cache.get(COPIA_TEMPORADAS);
    if (guardadas) return (temporadasDeEstaPasada = JSON.parse(guardadas));
  } catch (err) { /* sin caché */ }
  const props = PropertiesService.getScriptProperties();
  let leidas = null;
  try {
    const r = UrlFetchApp.fetch(`${URL_AJUSTES}?v=${Date.now()}`, { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) leidas = temporadasDeAjustes(r.getContentText());
  } catch (err) { console.warn('ajustes.js no responde: ' + err.message); }
  if (leidas) {
    const texto = JSON.stringify(leidas);
    if (cache) cache.put(COPIA_TEMPORADAS, texto, 600);
    if (props.getProperty(COPIA_TEMPORADAS) !== texto) props.setProperty(COPIA_TEMPORADAS, texto);
    props.setProperty(COPIA_TEMPORADAS + ':leidas', String(Date.now()));
    return (temporadasDeEstaPasada = leidas);
  }
  try {
    const copia = JSON.parse(props.getProperty(COPIA_TEMPORADAS) || 'null');
    if (Array.isArray(copia)) return (temporadasDeEstaPasada = copia);
  } catch (err) { /* copia rota */ }
  return (temporadasDeEstaPasada = []);
}
// La hoja de esa temporada: su id, '' si aún no tiene, undefined si no existe
const hojaDe = id => { const t = temporadasConHoja().find(x => x.id === id); return t ? t.hoja : undefined; };
const temaDe = id => (temporadasConHoja().find(x => x.id === id) || {}).tema || '';
const ordenTemporadas = () => temporadasConHoja().map(t => t.id);
// De dónde sale la temporada en curso: la lectura pública de Supabase, sin nada secreto
const SUPABASE_URL = 'https://vtqhefwspnqsjskqkxqg.supabase.co';
const SUPABASE_KEY = 'sb_publishable_VOrswpNPw1A9U4QoKEWdGQ_Rwr0DR4H';
const CABECERA_MVPS = ['fecha_partido', 'jornada', 'votante', 'voto_1', 'puntos_1', 'voto_2', 'puntos_2', 'voto_3', 'puntos_3', 'fecha_voto'];

// La temporada en curso; null si no se ha podido saber
function temporadaEnCurso() {
  try {
    const r = UrlFetchApp.fetch(`${SUPABASE_URL}/rest/v1/ajustes?clave=eq.temporada_en_curso&select=valor`, {
      headers: { apikey: SUPABASE_KEY }, muteHttpExceptions: true,
    });
    if (r.getResponseCode() !== 200) return null;
    const id = JSON.parse(r.getContentText())[0]?.valor;
    return hojaDe(id) !== undefined ? id : null;
  } catch (err) {
    return null;
  }
}

// El libro en el que se vota; { error } si esa temporada no admite votos. Sin temporada en el
// mensaje es una app de antes de las temporadas: la 24/26. Una de archivo ya no se vota.
function libroDeVotos(body) {
  const id = body.temporada || '24-26';
  if (hojaDe(id) === undefined) return { error: 'Esa temporada no existe' };
  if (!hojaDe(id)) return { error: 'Esa temporada aún no tiene hoja' };
  const orden = ordenTemporadas();
  const curso = temporadaEnCurso();
  if (curso && orden.indexOf(id) < orden.indexOf(curso)) return { error: 'Esa temporada ya ha terminado: no se puede votar' };
  return { libro: SpreadsheetApp.openById(hojaDe(id)) };
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.secret !== SECRET) return json({ ok: false, error: 'Unauthorized' });
    if (body.action === 'votar') return json(votar(body));
    if (body.action === 'votarMVP') return json(votarMVP(body));
    if (body.action === 'estadoDispositivo') return json(estadoDispositivo(body));
    if (body.action === 'votarAgujero') return json(votarAgujero(body));
    if (body.action === 'agujeroEstado') return json(agujeroEstado(body));
    if (SECCION_DE_ACCION[body.action] !== undefined) {
      // Cada acción, con el permiso de su sección (el de la cuenta del código, en Supabase)
      const admin = permisoDe(body, SECCION_DE_ACCION[body.action]);
      if (!admin) return json({ ok: false, error: 'No tienes permiso para esto' });
      if (body.action === 'estadoSistema') return json(estadoSistema());
      if (body.action === 'crearHojaTemporada') return json(crearHojaTemporada(body));
      if (body.action === 'listaDispositivos') return json(listaDispositivos());
      if (body.action === 'notificacionPrueba') return json(notificacionPrueba(admin));
      if (body.action === 'agujeroRecuento') return json({ ok: true, ...recuentoAgujero() });
      if (body.action === 'avisarAgujero') return json(avisarAgujero());
      if (body.action === 'enviarNotificacionAdmin') return json(enviarNotificacionAdmin(admin, body));
      if (body.action === 'ultimosAvisos') return json({ ok: true, avisos: ultimosAvisos() });
      if (body.action === 'partidosAdmin') return json(partidosAdmin(body));
      if (body.action === 'guardarPartido') return json(guardarPartido(body));
      if (body.action === 'borrarPartido') return json(borrarPartido(body));
      if (body.action === 'proponerFecha') return json(proponerFecha(body));
      if (body.action === 'quitarFecha') return json(quitarFecha(body));
      if (body.action === 'etapaAdmin') return json(etapaAdmin(body));
      if (body.action === 'guardarConvocatoria') return json(guardarConvocatoria(body));
      if (body.action === 'guardarAjustesEtapa') return json(guardarAjustesEtapa(body));
      if (body.action === 'cartasAdmin') return json(cartasAdmin(body));
      if (body.action === 'guardarCarta') return json(guardarCarta(body));
      return json(ejecutarAvisos(Date.now(), true));
    }
    return json({ ok: false, error: 'Acción desconocida' });
  } catch (err) {
    return json({ ok: false, error: 'No se ha podido guardar. Inténtalo otra vez.' });
  }
}

function votar(body) {
  if (body.voto !== 'si' && body.voto !== 'no') return { ok: false, error: 'Voto inválido' };
  if (!body.nombre) return { ok: false, error: 'Falta el nombre' };
  const { libro, error } = libroDeVotos(body);
  if (error) return { ok: false, error };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh   = libro.getSheetByName('Votaciones');
    if (!sh) return { ok: false, error: 'Esa temporada aún no tiene votaciones' };
    const data = sh.getDataRange().getValues();
    const head = data[0].map(h => String(h).trim());
    const cId = head.indexOf('id'), cSi = head.indexOf('jugadores_si'), cNo = head.indexOf('jugadores_no');
    if (cId < 0 || cSi < 0 || cNo < 0) return { ok: false, error: 'Faltan columnas en Votaciones' };

    const i = data.findIndex((r, k) => k > 0 && String(r[cId]).trim() === String(body.id).trim());
    if (i < 0) return { ok: false, error: 'Votación no encontrada' };

    const norm   = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const quitar = str => String(str || '').split(',').map(s => s.trim())
                            .filter(s => s && norm(s) !== norm(body.nombre));
    const si = quitar(data[i][cSi]);
    const no = quitar(data[i][cNo]);
    (body.voto === 'si' ? si : no).push(body.nombre);

    sh.getRange(i + 1, cSi + 1).setValue(si.join(', '));
    sh.getRange(i + 1, cNo + 1).setValue(no.join(', '));
    return { ok: true, mensaje: 'Voto guardado' };
  } finally {
    lock.releaseLock();
  }
}

/* ── MVP ─────────────────────────────────────────────────────────────────── */
// Cada votación es la de la FECHA de un partido oficial: los números de jornada se repiten
// entre temporadas. No hay relojes: solo se comparan fechas como texto AAAA-MM-DD.

// Sin tildes, mayúsculas ni emojis: «De la Mano 🏆» y «De la Mano» son el mismo jugador
function claveNombre(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
}

// AAAA-MM-DD a partir de AAAA-M-D o D/M/AAAA, con hora detrás o sin ella; '' si no es una fecha
function normalizarFecha(valor) {
  const s = String(valor || '').trim();
  const dos = n => String(n).padStart(2, '0');
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${dos(m[2])}-${dos(m[3])}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${dos(m[2])}-${dos(m[1])}` : '';
}

// Filas de una hoja como objetos, con los valores tal como se ven (los mismos que lee la web)
function filasDe(sh) {
  const [cabecera, ...filas] = sh.getDataRange().getDisplayValues();
  const head = (cabecera || []).map(h => String(h).trim());
  return filas.map(f => Object.fromEntries(head.map((h, i) => [h, String(f[i] ?? '').trim()])));
}

const conResultado = j => j.goles_local !== '' && j.goles_visitante !== '';
const nombresDe = j => (j.jugadores_local + ',' + j.jugadores_visitante).split(',').map(s => s.trim()).filter(Boolean);

// La hoja MVPs lista para escribir: la crea si no está y le pone la cabecera si está vacía. La de
// antes (sin fecha_partido) gana esa columna, rellena por el número de jornada de cada fila.
// La fecha va como texto: si no, Sheets la convierte y la enseña según el idioma de la hoja.
function hojaMVPs(libro, oficiales) {
  const sh = libro.getSheetByName('MVPs') || libro.insertSheet('MVPs');
  const valores = sh.getDataRange().getDisplayValues();
  const vacia = !valores.length || valores[0].every(c => String(c).trim() === '');
  if (vacia) {
    sh.getRange(1, 1, sh.getMaxRows(), 1).setNumberFormat('@');
    sh.appendRow(CABECERA_MVPS);
  } else if (String(valores[0][0]).trim() !== 'fecha_partido') {
    sh.insertColumnBefore(1);
    sh.getRange(1, 1, sh.getMaxRows(), 1).setNumberFormat('@');
    sh.getRange(1, 1).setValue('fecha_partido');
    valores.slice(1).forEach((f, i) => {
      const j = oficiales.find(x => x.numero === String(f[0]).trim());
      sh.getRange(i + 2, 1).setValue(j ? j.fecha : '');
    });
  }
  return sh;
}

function votarMVP(body) {
  const { libro, error } = libroDeVotos(body);
  if (error) return { ok: false, error };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    // Los que tienen ficha en Jugadores, por nombre o alias → su nombre canónico
    const fichas = {};
    filasDe(libro.getSheetByName('Jugadores')).forEach(p => {
      [p.nombre, ...String(p.alias || '').split(',')].forEach(a => { if (claveNombre(a)) fichas[claveNombre(a)] = p.nombre; });
    });
    const ficha = n => fichas[claveNombre(n)] || null;

    const jornadas = filasDe(libro.getSheetByName('Jornadas')).map(x => ({ ...x, fecha: normalizarFecha(x.fecha) }));
    const oficiales = jornadas.filter(x => x.amistoso !== 'TRUE' && x.fecha);
    const fecha = normalizarFecha(body.fecha);
    const j = fecha && oficiales.find(x => x.fecha === fecha);
    if (!j) {
      const amistoso = fecha && jornadas.some(x => x.amistoso === 'TRUE' && x.fecha === fecha);
      return { ok: false, error: amistoso ? 'Los amistosos no tienen MVP' : 'Ese partido no existe' };
    }

    // Abierta: el último partido oficial jugado. Si todos han votado, el votante ya es uno de ellos
    if (!conResultado(j)) return { ok: false, error: 'Ese partido aún no tiene resultado' };
    if (oficiales.some(x => x.fecha > fecha && conResultado(x))) return { ok: false, error: 'La votación de ese partido ya está cerrada' };

    // Solo los jugadores del partido con ficha
    const jugaron = new Set(nombresDe(j).map(ficha).filter(Boolean).map(claveNombre));
    const votante = ficha(body.votante);
    if (!votante || !jugaron.has(claveNombre(votante))) return { ok: false, error: 'Solo votan los jugadores con ficha que jugaron ese partido' };

    const votos = Array.isArray(body.votos) ? body.votos : [];
    if (!votos.length || votos.length > 3) return { ok: false, error: 'Hay que votar a entre uno y tres jugadores' };
    const votados = votos.map(v => ficha(v.nombre));
    const claves = votados.map(claveNombre);
    if (new Set(claves).size !== claves.length) return { ok: false, error: 'No se puede votar dos veces al mismo jugador' };
    if (claves.includes(claveNombre(votante))) return { ok: false, error: 'No puedes votarte a ti mismo' };
    if (votados.some(n => !n || !jugaron.has(claveNombre(n)))) return { ok: false, error: 'Solo se puede votar a jugadores con ficha que jugaron ese partido' };
    if (votos.some(v => ![1, 2, 3].includes(v.puntos))) return { ok: false, error: 'Cada votado lleva 1, 2 o 3 puntos' };
    if (votos.reduce((s, v) => s + v.puntos, 0) !== 3) return { ok: false, error: 'Los puntos tienen que sumar exactamente 3' };

    const sh = hojaMVPs(libro, oficiales);
    const repetido = filasDe(sh).some(f => normalizarFecha(f.fecha_partido) === fecha && claveNombre(ficha(f.votante) || f.votante) === claveNombre(votante));
    if (repetido) return { ok: false, error: 'Ya has votado en este partido' };

    const ordenados = votos.map((v, i) => [votados[i], v.puntos]).sort((a, b) => b[1] - a[1]);
    const celdas = [0, 1, 2].flatMap(i => ordenados[i] || ['', '']);
    sh.appendRow([fecha, j.numero, votante, ...celdas, Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd HH:mm:ss')]);
    return { ok: true, mensaje: 'Voto guardado' };
  } finally {
    lock.releaseLock();
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ── Dispositivos: quién tiene la app instalada y las notificaciones ─────────────────── */
const ONESIGNAL_APP_ID = 'c3052327-e9b2-4f3a-8a86-964ab853ec62';
const URL_APP = 'https://mestrangis.github.io/Shits-League-Web/';
const ICONO_APP = URL_APP + 'assets/icon-192.png';
const INSIGNIA_APP = URL_APP + 'assets/insignia-96.png';   // la de la barra de estado en Android
// El mismo que ajustes.js (calendario): este script no puede leer ese archivo
const CALENDARIO_ID = '38a5afd4c120a661ffbf3e4392af235b395891931485fb16ebca3e152524e5c0@group.calendar.google.com';
// Qué permiso pide cada acción del portal de admin ('': cualquiera de ellos)
const SECCION_DE_ACCION = {
  agujeroRecuento: 'temporada', avisarAgujero: 'temporada', crearHojaTemporada: 'temporada',
  partidosAdmin: 'partidos', guardarPartido: 'partidos', borrarPartido: 'partidos', proponerFecha: 'partidos', quitarFecha: 'partidos',
  guardarConvocatoria: 'partidos', guardarAjustesEtapa: 'temporada', cartasAdmin: 'temporada', guardarCarta: 'temporada',
  listaDispositivos: 'notificaciones', notificacionPrueba: 'notificaciones', simulacroAvisos: 'notificaciones',
  enviarNotificacionAdmin: 'notificaciones', ultimosAvisos: 'notificaciones',
  estadoSistema: '', etapaAdmin: '',
};

// Lista de todos los jugadores registrados (nombre canónico = el del login, igual que en ajustes.js)
const TODOS_LOS_JUGADORES = [
  'Marcos','Alberto','Puebla','Carlos','David','Enzo','Fernando',
  'Gonzalo','Hugo','Nacho','Javier','Jorge','Luis','Mateo',
  'Nicolás','Pablo','Pelayo','Víctor'
];
// Las cuentas de verdad: las de Supabase (sl_cuentas), que gestiona el panel de admin. Se guardan 5
// minutos en la caché del script; si Supabase no responde, las de arriba (TODOS_LOS_JUGADORES,
// HUELLAS_JUGADORES). Una lista vacía o rara no se usa nunca.
// fresca: sin la caché (para los permisos, que se acaban de poder cambiar)
let cuentasDeEstaPasada = undefined;
function cuentasLiga(fresca = false) {
  if (!fresca && cuentasDeEstaPasada !== undefined) return cuentasDeEstaPasada;
  const valida = l => Array.isArray(l) && l.length > 0 && l.every(c => c && typeof c.nombre === 'string' && /^[0-9a-f]{64}$/.test(c.huella));
  const cache = typeof CacheService !== 'undefined' ? CacheService.getScriptCache() : null;
  try {
    const guardada = !fresca && cache && cache.get('sl_cuentas');
    if (guardada && valida(JSON.parse(guardada))) return (cuentasDeEstaPasada = JSON.parse(guardada));
  } catch (err) { /* sin caché */ }
  try {
    const r = UrlFetchApp.fetch(`${SUPABASE_URL}/rest/v1/rpc/sl_cuentas`, {
      method: 'post', contentType: 'application/json', payload: '{}', headers: { apikey: SUPABASE_KEY }, muteHttpExceptions: true,
    });
    const lista = r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : null;
    if (valida(lista)) {
      if (cache) cache.put('sl_cuentas', JSON.stringify(lista), 300);
      return (cuentasDeEstaPasada = lista);
    }
  } catch (err) { /* sin red: las de siempre */ }
  return (cuentasDeEstaPasada = null);
}
const todosLosJugadores = () => { const l = cuentasLiga(); return l ? l.map(c => c.nombre) : TODOS_LOS_JUGADORES; };
const huellasJugadores = () => { const l = cuentasLiga(); return l ? Object.fromEntries(l.map(c => [c.huella, c.nombre])) : HUELLAS_JUGADORES; };

const CABECERA_DISPOSITIVOS = ['usuario', 'dispositivo', 'plataforma', 'instalada', 'permiso', 'suscrito', 'fecha'];

const fechaHoraMadrid = d => Utilities.formatDate(d, ZONA, 'yyyy-MM-dd HH:mm:ss');

// La hoja de la temporada en curso; si no se puede saber, la más nueva que tenga hoja
function libroActual() {
  const curso = temporadaEnCurso();
  const id = curso && hojaDe(curso) ? curso : ordenTemporadas().filter(k => hojaDe(k)).pop();
  return id ? SpreadsheetApp.openById(hojaDe(id)) : null;
}

function hojaDispositivos(libro) {
  const sh = libro.getSheetByName('Dispositivos') || libro.insertSheet('Dispositivos');
  const valores = sh.getDataRange().getDisplayValues();
  if (!valores.length || valores[0].every(c => String(c).trim() === '')) {
    sh.getRange(1, 7, sh.getMaxRows(), 1).setNumberFormat('@');   // la fecha, como texto
    sh.appendRow(CABECERA_DISPOSITIVOS);
  }
  return sh;
}

function estadoDispositivo(body) {
  const usuario = todosLosJugadores().find(n => claveNombre(n) === claveNombre(body.nombre));
  if (!usuario) return { ok: false, error: 'Ese usuario no existe' };
  const dispositivo = String(body.dispositivo || '').slice(0, 64);
  if (!dispositivo) return { ok: false, error: 'Falta el dispositivo' };
  const libro = libroActual();
  if (!libro) return { ok: false, error: 'No hay hoja' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = hojaDispositivos(libro);
    const fila = [usuario, dispositivo, String(body.plataforma || '').slice(0, 16), body.instalada ? 'si' : 'no',
      String(body.permiso || '').slice(0, 16), body.suscrito ? 'si' : 'no', fechaHoraMadrid(new Date())];
    const i = sh.getDataRange().getDisplayValues().findIndex((f, k) => k > 0 && f[0] === usuario && f[1] === dispositivo);
    if (i < 0) sh.appendRow(fila);
    else sh.getRange(i + 1, 1, 1, fila.length).setValues([fila]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// La huella del código, como en el login; '' sin código
function huellaDe(body) {
  const texto = String(body.codigo || '').trim().toLowerCase();
  if (!texto) return '';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8);
  return bytes.map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');
}
// El nombre de la cuenta del código si tiene el permiso de esa sección ('': alguno); null si no.
// Los permisos, los de Supabase en este momento (sl_cuentas). Sin Supabase, nadie
function permisoDe(body, seccion) {
  const huella = huellaDe(body);
  if (!huella) return null;
  const cuenta = (cuentasLiga(true) || []).find(c => c.huella === huella);
  const permisos = cuenta && Array.isArray(cuenta.permisos) ? cuenta.permisos : [];
  return (seccion ? permisos.includes(seccion) : permisos.length > 0) ? cuenta.nombre : null;
}

// Cada usuario: instalada en algún móvil, las notificaciones de su mejor móvil y la última vez
function listaDispositivos() {
  const libro = libroActual();
  const sh = libro && libro.getSheetByName('Dispositivos');
  const filas = sh ? filasDe(sh) : [];
  const usuarios = todosLosJugadores().map(nombre => {
    const suyas = filas.filter(f => f.usuario === nombre);
    const activas = suyas.some(f => f.permiso === 'granted' && f.suscrito === 'si');
    return {
      nombre,
      dispositivos: suyas.length,
      instalada: suyas.some(f => f.instalada === 'si'),
      notificaciones: !suyas.length ? 'sin datos' : activas ? 'activadas' : suyas.some(f => f.permiso === 'denied') ? 'bloqueadas' : 'desactivadas',
      ultima: suyas.map(f => f.fecha).sort().pop() || '',
    };
  });
  return { ok: true, usuarios };
}

/* ── Notificaciones ──────────────────────────────────────────────────────────────────── */
const SEGMENTOS_TODOS = ['Subscribed Users', 'Total Subscriptions'];   // según la cuenta, se llama de una forma u otra
const AVISOS_POR_PASADA = 12;   // tope de seguridad: el resto, en la siguiente pasada

function postOneSignal(payload) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('ONESIGNAL_API_KEY');
  if (!apiKey) return { error: 'Falta la propiedad del script ONESIGNAL_API_KEY' };
  const r = UrlFetchApp.fetch('https://api.onesignal.com/notifications?c=push', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Key ' + apiKey },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  let datos = {};
  try { datos = JSON.parse(r.getContentText()); } catch (err) { /* sin cuerpo */ }
  if (r.getResponseCode() >= 300) return { error: `OneSignal ${r.getResponseCode()}: ${r.getContentText().slice(0, 200)}` };
  return datos;
}

// a: 'todos' o una lista de nombres del login. ok: enviado, o nadie a quien enviárselo con esos nombres
function enviarNotificacion(aviso) {
  const url = URL_APP + (aviso.url || '');
  const payload = {
    app_id: ONESIGNAL_APP_ID,
    target_channel: 'push',
    headings: { en: aviso.titulo || 'Shits League', es: aviso.titulo || 'Shits League' },
    contents: { en: aviso.cuerpo, es: aviso.cuerpo },
    web_url: url,
    chrome_web_icon: ICONO_APP,
    chrome_web_badge: INSIGNIA_APP,
    firefox_icon: ICONO_APP,
  };
  if (aviso.imagen) payload.chrome_web_image = aviso.imagen;
  if (aviso.a !== 'todos') {
    const r = postOneSignal({ ...payload, include_aliases: { external_id: aviso.a } });
    if (r.error) return { ok: false, error: r.error };
    if (r.id) registrarEnvio(aviso);
    return { ok: true, id: r.id || '' };
  }
  let ultimo = '';
  for (const segmento of SEGMENTOS_TODOS) {
    const r = postOneSignal({ ...payload, included_segments: [segmento] });
    if (r.id) { registrarEnvio(aviso); return { ok: true, id: r.id }; }
    ultimo = r.error || JSON.stringify(r.errors || r).slice(0, 200);
  }
  return { ok: false, error: ultimo };
}

/* ── El registro de lo enviado (para el portal de admin: «Últimos avisos enviados») ── */
// En las propiedades del script, los más nuevos primero. Una propiedad aguanta 9 KB: los textos, recortados
const REGISTRO_AVISOS = 'log:avisos';
const REGISTRO_MAX = 20;
function registrarEnvio(aviso) {
  try {
    const props = PropertiesService.getScriptProperties();
    let lista = [];
    try { lista = JSON.parse(props.getProperty(REGISTRO_AVISOS) || '[]'); } catch (err) { lista = []; }
    lista.unshift({
      fecha: fechaHoraMadrid(new Date()),
      titulo: String(aviso.titulo || 'Shits League').slice(0, 80),
      cuerpo: String(aviso.cuerpo || '').slice(0, 160),
      a: aviso.a === 'todos' ? 'todos' : (aviso.a || []).slice(0, 20),
    });
    props.setProperty(REGISTRO_AVISOS, JSON.stringify(lista.slice(0, REGISTRO_MAX)));
  } catch (err) {
    console.warn('No se ha podido apuntar el envío: ' + err.message);
  }
}
const ultimosAvisos = () => {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(REGISTRO_AVISOS) || '[]').slice(0, 10); } catch (err) { return []; }
};

// Desde el portal de admin: título y texto (opcional), a ti o a todos. Abre la app en Inicio
function enviarNotificacionAdmin(admin, body) {
  const titulo = String(body.titulo || '').trim();
  const texto = String(body.texto || '').trim();
  if (!titulo || titulo.length > 80) return { ok: false, error: 'El título tiene que tener entre 1 y 80 letras' };
  if (texto.length > 300) return { ok: false, error: 'El texto puede tener 300 letras como mucho' };
  if (body.a !== 'yo' && body.a !== 'todos') return { ok: false, error: 'Elige a quién: a ti o a todos' };
  // Sin texto, el título va de texto (OneSignal no envía una notificación sin texto)
  const r = enviarNotificacion({ a: body.a === 'yo' ? [admin] : 'todos', titulo: texto ? titulo : '', cuerpo: texto || titulo, url: '#inicio' });
  if (!r.ok) return { ok: false, error: r.error };
  if (body.a === 'yo' && !r.id) return { ok: false, error: 'OneSignal no conoce ningún móvil tuyo suscrito' };
  return { ok: true, mensaje: body.a === 'yo' ? 'Enviada a ti' : 'Enviada a todos' };
}

function notificacionPrueba(admin) {
  const r = enviarNotificacion({ a: [admin], cuerpo: 'Notificación de prueba: te llegan bien.', url: '#inicio' });
  if (!r.ok) return { ok: false, error: r.error };
  return r.id ? { ok: true, mensaje: 'Enviada' } : { ok: false, error: 'OneSignal no conoce ningún móvil tuyo suscrito' };
}

/* ── Estado del sistema y temporadas nuevas (portal de admin) ────────────── */
const ULTIMA_PASADA = 'avisos:ultimaPasada';

// Lo que el portal no puede ver desde fuera: el activador, la última pasada de los avisos, los
// móviles con notificaciones y de dónde salen las temporadas
function estadoSistema() {
  const props = PropertiesService.getScriptProperties();
  const curso = temporadaEnCurso();
  let activador = null;
  try { activador = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'comprobarAvisos'); } catch (err) { /* sin permiso */ }
  const ultima = Number(props.getProperty(ULTIMA_PASADA)) || 0;
  let activos = null, conDatos = null;
  try {
    const usuarios = listaDispositivos().usuarios;
    activos = usuarios.filter(u => u.notificaciones === 'activadas').length;
    conDatos = usuarios.filter(u => u.notificaciones !== 'sin datos').length;
  } catch (err) { /* sin hoja */ }
  const temporadas = temporadasConHoja();
  const leidas = Number(props.getProperty(COPIA_TEMPORADAS + ':leidas')) || 0;
  return {
    ok: true,
    activador,
    ultimaPasada: ultima ? fechaHoraMadrid(new Date(ultima)) : '',
    minutosDesdePasada: ultima ? Math.round((Date.now() - ultima) / MIN) : null,
    dispositivos: { activos, conDatos, cuentas: todosLosJugadores().length },
    temporada: curso, hojaTemporada: !!(curso && hojaDe(curso)),
    temporadas: temporadas.map(t => t.id),
    ajustesLeidos: leidas ? fechaHoraMadrid(new Date(leidas)) : '',
  };
}

// Una hoja para una temporada nueva: copia la última sin tema (la de En llamas tiene pestañas solo
// suyas), aunque no sea la que está en curso, con las mismas pestañas y columnas, pero sin filas, y la comparte como «cualquiera con el enlace: lector» (así la lee la web).
// Devuelve la línea que hay que añadir en ajustes.js. Necesita el permiso de Google Drive (autorizar)
// Una etapa con tema (En llamas) sale de la que está en curso, con sus jugadores y sus pestañas ya puestas (prepararHojaLlamas).
function crearHojaTemporada(body) {
  // ajustes.js, recién leído: si la temporada se acaba de añadir, la copia de 10 minutos no la tiene
  temporadasDeEstaPasada = null;
  if (typeof CacheService !== 'undefined') CacheService.getScriptCache().remove(COPIA_TEMPORADAS);
  const id = String(body.id || '').trim();
  const nombre = String(body.nombre || '').replace(/['\\\r\n]/g, '').trim().slice(0, 40);
  if (!/^\d{2}-\d{2}$/.test(id)) return { ok: false, error: 'La temporada tiene que ser como 27-28' };
  if (!nombre) return { ok: false, error: 'Falta el nombre de la temporada' };
  if (hojaDe(id)) return { ok: false, error: `La ${id} ya tiene hoja en ajustes.js` };
  const curso = temporadaEnCurso();
  const normales = ordenTemporadas().filter(k => hojaDe(k) && !temaDe(k));
  const base = temaDe(id) && normales.includes(curso) ? curso : normales.pop();
  if (!base) return { ok: false, error: 'No hay ninguna hoja de la que copiar' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const original = SpreadsheetApp.openById(hojaDe(base));
    const tema = temaDe(id);
    const copia = original.copy(tema ? `Shits League - ${nombre}` : `Shits League ${id.replace('-', '/')}`);
    const jugadores = tema ? filasDe(copia.getSheetByName('Jugadores')) : [];
    copia.getSheets().forEach(sh => {
      const ultima = sh.getLastRow();
      if (ultima <= 1) return;
      if (sh.getMaxRows() === ultima) sh.insertRowAfter(ultima);   // Sheets no deja borrar todas las filas
      sh.deleteRows(2, ultima - 1);
    });
    if (tema) prepararHojaLlamas(copia, jugadores);
    const archivo = DriveApp.getFileById(copia.getId());
    archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    // Junto a la copiada, si se puede
    try {
      const carpetas = DriveApp.getFileById(original.getId()).getParents();
      if (carpetas.hasNext()) archivo.moveTo(carpetas.next());
    } catch (err) { /* se queda en Mi unidad */ }
    const hoja = copia.getId();
    return {
      ok: true, id: hoja, url: copia.getUrl(), base,
      pestanas: copia.getSheets().map(sh => sh.getName()),
      linea: `{ id: '${id}', nombre: '${nombre}', jornadas: null, hoja: '${hoja}',${tema ? ` tema: '${tema}',` : ''} puntuacion: null },`,
    };
  } catch (err) {
    if (/autoriz|authoriz|permission|permiso/i.test(err.message)) return { ok: false, error: 'Falta dar permiso de Google Drive al Apps Script: abre el editor y ejecuta «autorizar» una vez.' };
    return { ok: false, error: 'No se ha podido crear la hoja: ' + err.message };
  } finally {
    lock.releaseLock();
  }
}

// Ejecútala UNA vez a mano desde el editor cuando el script pida permisos nuevos (Google Drive para
// crear hojas). No cambia nada: solo hace que Google pregunte
function autorizar() {
  DriveApp.getRootFolder();
  SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.getProjectTriggers();
  console.log('Permisos dados. Temporadas leídas de ajustes.js: ' + temporadasConHoja().map(t => t.id).join(', '));
}

/* ── Partidos desde el portal de admin ───────────────────────────────────── */
// La sección «Partidos» de admin.html escribe aquí en la hoja de la temporada en curso, con el
// mismo formato que lee la app (js/sheets.js): fechas y horas como texto (AAAA-MM-DD, HH:MM),
// nombres separados por comas sin espacios, goles y asistencias «Nombre:n» y amistoso TRUE o
// FALSE, también como texto. Sin puntos: la puntuación la calcula la app. Con el permiso de Partidos.
// Los avisos (nueva fecha, resultado, MVP, resumen) no se envían aquí: salen solos en la
// siguiente pasada de comprobarAvisos, como si se hubiera escrito a mano en la hoja.
const COLUMNAS_JORNADA = ['numero', 'fecha', 'local', 'goles_local', 'visitante', 'goles_visitante', 'jugadores_local', 'capitan_local',
  'jugadores_visitante', 'capitan_visitante', 'goleadores', 'asistentes', 'mensaje', 'video_url', 'amistoso', 'imagen_url'];
const COLUMNAS_VOTACION = ['id', 'fecha', 'hora', 'lugar', 'imagen_url', 'jugadores_si', 'jugadores_no'];
const COLUMNAS_NUMERO = ['numero', 'goles_local', 'goles_visitante', 'id', 'rating'];
const ULTIMA_VOTACION = 'portal:ultimaVotacion:';   // + temporada: el último id dado (no se reutiliza al quitar una)

// Una pestaña de la temporada en curso, con sus filas (los valores como se ven) y su número de fila
// deLaEtapa: la convocatoria y los ajustes de una etapa con tema se pueden preparar antes de que
// empiece (nunca después), y sus pestañas se crean si faltan
function hojaDelPortal(body, nombre, columnas, deLaEtapa = false) {
  const id = body.temporada;
  if (!id || !hojaDe(id)) return { error: 'Esa temporada aún no tiene hoja' };
  if (deLaEtapa && !temaDe(id)) return { error: 'Esa temporada no tiene convocatorias ni ajustes propios' };
  const curso = temporadaEnCurso();
  const orden = ordenTemporadas();
  const antesDeEmpezar = deLaEtapa && orden.includes(curso) && orden.indexOf(id) > orden.indexOf(curso);
  if (curso && curso !== id && !antesDeEmpezar) return { error: 'Solo se puede cambiar la temporada en curso. Recarga el portal.' };
  const libro = SpreadsheetApp.openById(hojaDe(id));
  let sh = libro.getSheetByName(nombre);
  if (!sh && deLaEtapa) { sh = libro.insertSheet(nombre); sh.appendRow(columnas); }
  if (!sh) return { error: `La hoja no tiene la pestaña ${nombre}` };
  const valores = sh.getDataRange().getDisplayValues();
  const head = (valores[0] || []).map(h => String(h).trim());
  const falta = columnas.filter(c => !head.includes(c));
  if (falta.length) return { error: `Faltan columnas en ${nombre}: ${falta.join(', ')}` };
  const filas = valores.slice(1).map((f, i) => ({ fila: i + 2, ...Object.fromEntries(head.map((h, k) => [h, String(f[k] ?? '').trim()])) }))
    .filter(f => head.some(h => f[h] !== ''));
  return { libro, sh, head, filas };
}

// Escribe celda a celda solo las columnas dadas (el mvp y las columnas de más se quedan como
// estaban). Lo que no es un número, como texto: así Sheets no convierte la fecha ni la hora.
function escribirFila(sh, head, fila, valores) {
  head.forEach((h, i) => {
    if (!(h in valores)) return;
    const celda = sh.getRange(fila, i + 1);
    if (!COLUMNAS_NUMERO.includes(h)) celda.setNumberFormat('@');
    celda.setValue(valores[h]);
  });
}

const hoyMadrid = () => Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd');
// Una fecha AAAA-MM-DD que existe; '' si no
function fechaExacta(valor) {
  const s = String(valor ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const d = new Date(s + 'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : '';
}
// Sin comas ni dos puntos (separan los nombres y los goles) y sin «=» delante (sería una fórmula)
const nombreLimpio = s => String(s ?? '').replace(/[,:\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[=+]+/, '').trim().slice(0, 40);
const textoLimpio = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/^[=+]+/, '').trim().slice(0, max);
const enteroEntre = (v, min, max) => { const n = Number(v); return v !== '' && v !== null && Number.isInteger(n) && n >= min && n <= max ? n : null; };
const enlaceValido = s => s === '' || /^https:\/\/\S+$/i.test(s);
const esAmistoso = j => String(j.amistoso).toUpperCase() === 'TRUE';

// Lo que necesita el portal: los partidos, las fechas propuestas con su recuento y la jornada que toca
function partidosAdmin(body) {
  const J = hojaDelPortal(body, 'Jornadas', COLUMNAS_JORNADA);
  if (J.error) return { ok: false, error: J.error };
  const V = hojaDelPortal(body, 'Votaciones', COLUMNAS_VOTACION);
  if (V.error) return { ok: false, error: V.error };
  const shJ = J.libro.getSheetByName('Jugadores');
  const login = resolvedorDeLogin(shJ ? filasDe(shJ) : []);
  const unicos = l => { const m = new Map(); l.map(n => login(n) || n).forEach(n => { if (!m.has(claveNombre(n))) m.set(claveNombre(n), n); }); return [...m.values()]; };
  const hoy = hoyMadrid();
  const votaciones = V.filas.filter(v => v.id).map(v => {
    const si = unicos(listaNombres(v.jugadores_si)), no = unicos(listaNombres(v.jugadores_no));
    const votaron = new Set([...si, ...no].map(claveNombre));
    const fecha = normalizarFecha(v.fecha) || v.fecha;
    return { fila: v.fila, id: v.id, fecha, hora: v.hora, lugar: v.lugar, imagen_url: v.imagen_url, si, no,
      faltan: todosLosJugadores().filter(n => !votaron.has(claveNombre(n))), pasada: fecha < hoy };
  });
  const jornadas = J.filas.map(j => ({ ...Object.fromEntries([...COLUMNAS_JORNADA, 'mvp'].map(c => [c, j[c] ?? ''])),
    fila: j.fila, fecha: normalizarFecha(j.fecha) || j.fecha, amistoso: esAmistoso(j) ? 'TRUE' : 'FALSE' }));
  const siguienteNumero = 1 + Math.max(0, ...jornadas.filter(j => !esAmistoso(j)).map(j => parseInt(j.numero, 10) || 0));
  return { ok: true, temporada: body.temporada, jornadas, votaciones, siguienteNumero, cuentas: todosLosJugadores() };
}

// La fila de Jornadas a partir de lo que manda el portal; { error } si algo no cuadra.
// p: { amistoso, numero, fecha, goles_local, goles_visitante, mensaje, video_url, imagen_url,
//      local: { nombre, capitan, jugadores: [{ nombre, goles, asistencias }] }, visitante: { … } }
function construirPartido(p, filas, editada) {
  if (!p || typeof p !== 'object') return { error: 'Faltan los datos del partido' };
  const fecha = fechaExacta(p.fecha);
  if (!fecha) return { error: 'Falta la fecha (AAAA-MM-DD)' };
  const amistoso = p.amistoso === true;
  const otras = filas.filter(f => f.fila !== editada);
  if (otras.some(f => normalizarFecha(f.fecha) === fecha)) return { error: `Ya hay un partido apuntado el ${fecha}` };
  let numero = '';
  if (!amistoso) {
    numero = enteroEntre(p.numero, 1, 999);
    if (numero === null) return { error: 'Falta el número de jornada' };
    if (otras.some(f => !esAmistoso(f) && parseInt(f.numero, 10) === numero)) return { error: `Ya hay una Jornada ${numero}` };
  }
  const vistos = new Set(), equipos = {};
  for (const lado of ['local', 'visitante']) {
    const e = p[lado] && typeof p[lado] === 'object' ? p[lado] : {};
    const quien = lado === 'local' ? 'Verdes' : 'Negros';
    const jugadores = [];
    for (const x of Array.isArray(e.jugadores) ? e.jugadores : []) {
      const nombre = nombreLimpio(x && x.nombre);
      if (!nombre) continue;
      if (vistos.has(claveNombre(nombre))) return { error: `${nombre} está apuntado dos veces` };
      vistos.add(claveNombre(nombre));
      const goles = enteroEntre(x.goles ?? 0, 0, 50), asistencias = enteroEntre(x.asistencias ?? 0, 0, 50);
      if (goles === null || asistencias === null) return { error: `Los goles o las asistencias de ${nombre} no son un número` };
      jugadores.push({ nombre, goles, asistencias });
    }
    if (!jugadores.length) return { error: `Faltan los jugadores de los ${quien}` };
    const capitan = nombreLimpio(e.capitan);
    if (capitan && !jugadores.some(j => j.nombre === capitan)) return { error: `El capitán de los ${quien} (${capitan}) no juega con ellos` };
    const goles = enteroEntre(p['goles_' + lado], 0, 99);
    if (goles === null) return { error: `Falta el resultado de los ${quien}` };
    equipos[lado] = { nombre: nombreLimpio(e.nombre) || capitan || quien, capitan, jugadores, goles, quien };
  }
  const mensaje = textoLimpio(p.mensaje, 500);
  const video_url = String(p.video_url ?? '').trim(), imagen_url = String(p.imagen_url ?? '').trim();
  if (!enlaceValido(video_url)) return { error: 'El enlace del vídeo tiene que empezar por https://' };
  if (!enlaceValido(imagen_url)) return { error: 'El enlace de la imagen tiene que empezar por https://' };
  const todos = [...equipos.local.jugadores, ...equipos.visitante.jugadores];
  const pares = c => todos.filter(j => j[c] > 0).map(j => `${j.nombre}:${j[c]}`).join(',');
  const { local: L, visitante: V } = equipos;
  const valores = {
    numero, fecha, local: L.nombre, goles_local: L.goles, visitante: V.nombre, goles_visitante: V.goles,
    jugadores_local: L.jugadores.map(j => j.nombre).join(','), capitan_local: L.capitan,
    jugadores_visitante: V.jugadores.map(j => j.nombre).join(','), capitan_visitante: V.capitan,
    goleadores: pares('goles'), asistentes: pares('asistencias'), mensaje, video_url, amistoso: amistoso ? 'TRUE' : 'FALSE', imagen_url,
  };
  const avisos = [];
  [L, V].forEach(e => {
    const suma = e.jugadores.reduce((s, j) => s + j.goles, 0);
    if (suma !== e.goles) avisos.push(`Los goles apuntados de los ${e.quien} suman ${suma} y su resultado es ${e.goles} (¿algún gol en propia?)`);
  });
  if (!amistoso && (!L.capitan || !V.capitan)) avisos.push('Falta algún capitán: en la liga, los capitanes puntúan distinto');
  return { valores, avisos };
}

// La fila que se va a cambiar sigue siendo la que vio el portal
const mismaFila = (f, antes) => !!f && !!antes && (normalizarFecha(f.fecha) || f.fecha) === String(antes.fecha ?? '') && String(f.numero ?? '') === String(antes.numero ?? '');

// guardar: false → solo la vista previa, la fila tal como quedará en la hoja
function guardarPartido(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const J = hojaDelPortal(body, 'Jornadas', COLUMNAS_JORNADA);
    if (J.error) return { ok: false, error: J.error };
    let antes = null;
    if (body.fila) {
      antes = J.filas.find(f => f.fila === Number(body.fila));
      if (!mismaFila(antes, body.antes)) return { ok: false, error: 'Ese partido ha cambiado en la hoja. Vuelve a cargar la lista.' };
    }
    const r = construirPartido(body.partido, J.filas, antes ? antes.fila : null);
    if (r.error) return { ok: false, error: r.error };
    const v = r.valores;
    if (!body.guardar) {
      const avisos = r.avisos.slice();
      const nuevoResultado = !antes || (normalizarFecha(antes.fecha) || antes.fecha) !== v.fecha || esAmistoso(antes) !== (v.amistoso === 'TRUE');
      if (nuevoResultado && v.amistoso !== 'TRUE') avisos.push('Al guardarlo, en la siguiente pasada de los avisos (cada 15 minutos; de noche, a las 9:00) se avisa a todos del resultado y se abre la votación del MVP.');
      if (v.video_url && (!antes || !antes.video_url)) avisos.push('Con el vídeo, también se avisa a todos de que ya está el resumen.');
      return { ok: true, cabecera: J.head, fila: J.head.map(h => (h in v ? String(v[h]) : antes ? String(antes[h] ?? '') : '')), avisos, nueva: !antes };
    }
    escribirFila(J.sh, J.head, antes ? antes.fila : J.sh.getLastRow() + 1, v);
    return { ok: true, mensaje: antes ? 'Partido cambiado en la hoja.' : 'Partido apuntado en la hoja.' };
  } finally {
    lock.releaseLock();
  }
}

function borrarPartido(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const J = hojaDelPortal(body, 'Jornadas', COLUMNAS_JORNADA);
    if (J.error) return { ok: false, error: J.error };
    const f = J.filas.find(x => x.fila === Number(body.fila));
    if (!mismaFila(f, body.antes)) return { ok: false, error: 'Ese partido ha cambiado en la hoja. Vuelve a cargar la lista.' };
    J.sh.deleteRow(f.fila);
    return { ok: true, mensaje: 'Partido borrado de la hoja.' };
  } finally {
    lock.releaseLock();
  }
}

// Una fecha nueva en Votaciones (sale como tarjeta en la app). El id, uno que no se haya usado
// nunca en la temporada: los avisos y los votos de la app van por id
function proponerFecha(body) {
  const fecha = fechaExacta(body.fecha);
  if (!fecha) return { ok: false, error: 'Falta la fecha' };
  if (fecha < hoyMadrid()) return { ok: false, error: 'Esa fecha ya ha pasado' };
  const hora = String(body.hora ?? '').trim();
  if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { ok: false, error: 'La hora tiene que ser HH:MM' };
  const lugar = textoLimpio(body.lugar, 60);
  const imagen_url = String(body.imagen_url ?? '').trim();
  if (!enlaceValido(imagen_url)) return { ok: false, error: 'El enlace de la imagen tiene que empezar por https://' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const V = hojaDelPortal(body, 'Votaciones', COLUMNAS_VOTACION);
    if (V.error) return { ok: false, error: V.error };
    if (V.filas.some(v => normalizarFecha(v.fecha) === fecha && String(v.hora) === hora)) return { ok: false, error: 'Esa fecha ya está propuesta' };
    const props = PropertiesService.getScriptProperties();
    const clave = ULTIMA_VOTACION + body.temporada;
    const id = 1 + Math.max(Number(props.getProperty(clave)) || 0, ...V.filas.map(v => parseInt(v.id, 10) || 0));
    escribirFila(V.sh, V.head, V.sh.getLastRow() + 1, { id, fecha, hora, lugar, imagen_url, jugadores_si: '', jugadores_no: '' });
    props.setProperty(clave, String(id));
    return { ok: true, id, mensaje: 'Fecha propuesta. Ya sale en la app.' };
  } finally {
    lock.releaseLock();
  }
}

function quitarFecha(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const V = hojaDelPortal(body, 'Votaciones', COLUMNAS_VOTACION);
    if (V.error) return { ok: false, error: V.error };
    const v = V.filas.find(x => x.fila === Number(body.fila));
    if (!v || String(v.id) !== String(body.id)) return { ok: false, error: 'Esa fecha ha cambiado en la hoja. Vuelve a cargar la lista.' };
    V.sh.deleteRow(v.fila);
    return { ok: true, mensaje: 'Fecha quitada.' };
  } finally {
    lock.releaseLock();
  }
}

/* ── En llamas: la hoja, la convocatoria y los ajustes de la etapa ───────────────────────── */
// Dos pestañas suyas, que también se pueden editar a mano en el Excel. La web las lee (js/llamas.js)
const COLUMNAS_CONVOCATORIA = ['fecha', 'jugadores'];
const COLUMNAS_AJUSTES_ETAPA = ['clave', 'valor', 'que_es'];
// clave: [con qué empieza, qué es]
const AJUSTES_ETAPA = {
  frase: ['Seguimos buscando pista. Se aceptan milagros.', 'La frase pequeña de Inicio. Vacía, no sale'],
  dias_arde: ['10', 'Arde si el partido más cercano, jugado o por jugar, está a estos días o menos'],
  dias_apaga: ['30', 'Se apaga hasta estos días; con más, quedan brasas'],
  ver_clasificacion: ['no', 'Pestaña Clasificación: si o no'],
  ver_goleadores: ['no', 'Pestaña Goleadores: si o no'],
  ver_asistentes: ['no', 'Pestaña Asistentes: si o no'],
  ver_mvp: ['no', 'Pestaña MVP: si o no'],
  cuentan_amistosos: ['si', 'Los amistosos suman en la ficha del jugador, Goleadores y Asistentes: si o no'],
  cartas_resultado: ['si', 'Cartas de los goleadores en Inicio, con el resultado: si o no'],
  fuego_cartas: ['si', 'Fuego en las cartas de Plantilla, más a quien más viene: si o no'],
};
// La carta de cada uno (assets/jugadores/llamas/) y su posición, por su nombre o su alias en la hoja.
// El tercero: su otro nombre, que pasa a ser su alias (en En llamas se llama como su carta). Vicu es la
// cuenta Víctor, que entra igual que siempre
const CARTAS_LLAMAS = {
  alberto: ['Alberto', 'MCO'], carlos: ['Carlos', 'ED'], david: ['David', 'MCO'], delamano: ['De la Mano', 'DFC'], enzo: ['Enzo', 'MCD'],
  fernando: ['Fernando', 'POR'], gonzalo: ['Gonzalo', 'MCO'], javi: ['Javi', 'ED'], junquera: ['Junquera', 'DC'], luis: ['Luis', 'MCD'],
  marcos: ['Marcos', 'MC', 'Markis'], mateo: ['Mateo', 'DC'], nacho: ['Nacho', 'DFC'], nico: ['Nico', 'EI'], pablin: ['Pablín', 'MC'],
  pelayo: ['Pelayo', 'MD'], puebla: ['Puebla', 'EI'], vicu: ['Vicu', 'POR', 'Víctor'],
};

// jugadores: los de la hoja copiada. Los mismos, con sus nombres y alias (salvo los de otro nombre), su carta, la
// media a 0 y la posición de su carta; y los que falten de los que tienen carta
function prepararHojaLlamas(libro, jugadores) {
  const sh = libro.getSheetByName('Jugadores');
  const head = sh.getDataRange().getDisplayValues()[0].map(h => String(h).trim());
  const ruta = archivo => (archivo ? `assets/jugadores/llamas/${archivo}.webp` : '');
  const suya = p => {
    const suyos = [p.nombre, ...listaNombres(p.alias)].map(claveNombre);
    return Object.keys(CARTAS_LLAMAS).find(a => [CARTAS_LLAMAS[a][0], CARTAS_LLAMAS[a][2]].some(n => n && suyos.includes(claveNombre(n)))) || '';
  };
  // Los que tienen otro nombre, con el de su carta; el que tenían en la hoja, de alias
  const conSuNombre = (p, a) => {
    const [nombre, , otro] = CARTAS_LLAMAS[a] || [];
    if (!otro) return p;
    const alias = new Map([otro, p.nombre, ...listaNombres(p.alias)].map(n => [claveNombre(n), n]));
    alias.delete(claveNombre(nombre));
    return { ...p, nombre, alias: [...alias.values()].join(', ') };
  };
  const deCarta = a => ({ rating: 0, pos: a ? CARTAS_LLAMAS[a][1] : '', carta_url: ruta(a) });
  const filas = jugadores.filter(p => p.nombre).map(p => ({ ...conSuNombre(p, suya(p)), ...deCarta(suya(p)) }));
  const puestas = new Set(filas.map(p => p.carta_url));
  Object.keys(CARTAS_LLAMAS).filter(a => !puestas.has(ruta(a)))
    .forEach(a => filas.push({ ...conSuNombre({ nombre: CARTAS_LLAMAS[a][0], alias: '' }, a), ...deCarta(a) }));
  filas.forEach(p => sh.appendRow(head.map(h => p[h] ?? '')));
  libro.insertSheet('Convocatorias').appendRow(COLUMNAS_CONVOCATORIA);
  const ajustes = libro.insertSheet('Ajustes');
  ajustes.appendRow(COLUMNAS_AJUSTES_ETAPA);
  Object.keys(AJUSTES_ETAPA).forEach(k => ajustes.appendRow([k, ...AJUSTES_ETAPA[k]]));
}

// Lo que necesita el portal: los jugadores, los próximos partidos del calendario con su convocatoria
// (null si aún no se ha guardado) y los síes de la votación de ese día, y los ajustes
function etapaAdmin(body) {
  const id = body.temporada;
  if (!hojaDe(id) || !temaDe(id)) return { ok: false, error: 'Esa etapa aún no tiene hoja' };
  const libro = SpreadsheetApp.openById(hojaDe(id));
  const filas = (l, n) => { const sh = l.getSheetByName(n); return sh ? filasDe(sh) : []; };
  const jugadores = filas(libro, 'Jugadores').filter(p => p.nombre);
  const login = resolvedorDeLogin(jugadores);
  // Del nombre de su cuenta (el de los votos) al de la hoja
  const deHoja = n => {
    const j = jugadores.find(p => [p.nombre, ...listaNombres(p.alias)].some(a => claveNombre(a) === claveNombre(n)))
      || (login(n) && jugadores.find(p => login(p.nombre) === login(n)));
    return j ? j.nombre : n;
  };
  // Los votos, en la hoja de la etapa o en la de la temporada anterior (la del 27 de diciembre está en la 24/26)
  const orden = ordenTemporadas();
  const anterior = orden[orden.indexOf(id) - 1];
  const votaciones = [libro, ...(anterior && hojaDe(anterior) ? [SpreadsheetApp.openById(hojaDe(anterior))] : [])]
    .flatMap(l => filas(l, 'Votaciones')).map(v => ({ ...v, fecha: normalizarFecha(v.fecha) }));
  const convocatorias = filas(libro, 'Convocatorias').map(c => ({ fecha: normalizarFecha(c.fecha), jugadores: listaNombres(c.jugadores) }));
  const eventos = leerCalendario(new Date());
  const partidos = (eventos || []).map(e => {
    const fecha = Utilities.formatDate(e.inicio, ZONA, 'yyyy-MM-dd');
    const voto = votaciones.find(v => v.fecha === fecha);
    const c = convocatorias.find(x => x.fecha === fecha);
    return { fecha, hora: e.todoElDia ? '' : Utilities.formatDate(e.inicio, ZONA, "yyyy-MM-dd'T'HH:mm").slice(11), titulo: e.titulo || 'Partido', lugar: e.lugar || '',
      guardada: c ? c.jugadores.map(deHoja) : null, si: voto ? [...new Set(listaNombres(voto.jugadores_si).map(deHoja))] : [] };
  }).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const escrito = Object.fromEntries(filas(libro, 'Ajustes').map(f => [f.clave, f.valor]));
  return {
    ok: true, calendario: !!eventos, partidos,
    jugadores: jugadores.map(p => ({ nombre: p.nombre, cuenta: login(p.nombre) || '', alias: listaNombres(p.alias) })),
    // Todas, también las de partidos ya jugados: para registrarlos con sus convocados
    convocatorias: convocatorias.map(c => ({ fecha: c.fecha, jugadores: c.jugadores.map(deHoja) })),
    ajustes: Object.fromEntries(Object.keys(AJUSTES_ETAPA).map(k => [k, k === 'frase' ? escrito[k] ?? '' : escrito[k] || AJUSTES_ETAPA[k][0]])),
  };
}

function guardarConvocatoria(body) {
  const fecha = fechaExacta(body.fecha);
  if (!fecha) return { ok: false, error: 'Falta la fecha del partido' };
  if (!Array.isArray(body.jugadores) || body.jugadores.length > 60) return { ok: false, error: 'La lista de jugadores no vale' };
  const jugadores = [...new Set(body.jugadores.map(nombreLimpio).filter(Boolean))];
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const C = hojaDelPortal(body, 'Convocatorias', COLUMNAS_CONVOCATORIA, true);
    if (C.error) return { ok: false, error: C.error };
    const ya = C.filas.find(f => normalizarFecha(f.fecha) === fecha);
    escribirFila(C.sh, C.head, ya ? ya.fila : C.sh.getLastRow() + 1, { fecha, jugadores: jugadores.join(', ') });
    return { ok: true, mensaje: `Convocatoria guardada: van ${jugadores.length}.` };
  } finally {
    lock.releaseLock();
  }
}

// body.ajustes: { clave: valor }, solo los que cambian
function guardarAjustesEtapa(body) {
  const nuevos = {};
  for (const [k, v] of Object.entries(body.ajustes || {})) {
    if (!Object.prototype.hasOwnProperty.call(AJUSTES_ETAPA, k)) return { ok: false, error: 'Ese ajuste no existe' };
    if (k === 'frase') nuevos[k] = textoLimpio(v, 120);
    else if (k.startsWith('dias_')) {
      const n = enteroEntre(v, 1, 365);
      if (n === null) return { ok: false, error: 'Los días tienen que ser un número entre 1 y 365' };
      nuevos[k] = String(n);
    } else nuevos[k] = v === true || v === 'si' ? 'si' : 'no';
  }
  if (!Object.keys(nuevos).length) return { ok: false, error: 'No hay nada que guardar' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const A = hojaDelPortal(body, 'Ajustes', COLUMNAS_AJUSTES_ETAPA.slice(0, 2), true);
    if (A.error) return { ok: false, error: A.error };
    const queda = k => Number(nuevos[k] ?? (A.filas.find(f => f.clave === k) || {}).valor) || Number(AJUSTES_ETAPA[k][0]);
    if (queda('dias_apaga') < queda('dias_arde')) return { ok: false, error: 'Los días de «se apaga» no pueden ser menos que los de «arde»' };
    let ultima = A.sh.getLastRow();
    for (const [clave, valor] of Object.entries(nuevos)) {
      const ya = A.filas.find(f => f.clave === clave);
      escribirFila(A.sh, A.head, ya ? ya.fila : ++ultima, ya ? { valor } : { clave, valor, que_es: AJUSTES_ETAPA[clave][1] });
    }
    return { ok: true, mensaje: 'Guardado. Ya se ve en la app.' };
  } finally {
    lock.releaseLock();
  }
}

/* ── Las cartas de una etapa con tema (sección Cartas del portal) ────────────────────────── */
// carta_datos: lo necesario para volver a editar la carta (JSON). La crea la primera carta que se guarda
const COLUMNAS_CARTA = ['nombre', 'rating', 'pos', 'carta_url'];
const ALMACEN_CARTAS = `${SUPABASE_URL}/storage/v1/object/public/cartas/`;
const RUTA_CAPAS = /^assets\/jugadores\/[a-z0-9-]+\/capas\/[a-z0-9-]+\.webp$/;

function cartasAdmin(body) {
  const J = hojaDelPortal(body, 'Jugadores', COLUMNAS_CARTA, true);
  if (J.error) return { ok: false, error: J.error };
  return { ok: true, jugadores: J.filas.filter(p => p.nombre)
    .map(p => ({ nombre: p.nombre, rating: p.rating, pos: p.pos, carta_url: p.carta_url, carta_datos: p.carta_datos || '' })) };
}

// Los datos de la carta, limpios; null si algo no vale
function datosDeCarta(d, url) {
  const nombre = textoLimpio(d?.nombre, 18), media = String(d?.media ?? '').trim(), pos = String(d?.pos ?? '').trim().toUpperCase();
  const foto = String(d?.foto ?? ''), caja = Array.isArray(d?.caja) ? d.caja.map(Number) : [];
  if (!nombre || !/^\d{1,2}$/.test(media) || !/^[A-ZÑ]{1,3}$/.test(pos) || !/^[a-z-]{2,12}$/.test(String(d?.bandera ?? ''))) return null;
  if (!(foto.startsWith(ALMACEN_CARTAS) && /^[\w./-]+$/.test(foto.slice(ALMACEN_CARTAS.length))) && !RUTA_CAPAS.test(foto)) return null;
  if (caja.length !== 4 || caja.some(n => !isFinite(n) || Math.abs(n) > 5000) || caja[2] <= 0 || caja[3] <= 0) return null;
  return { nombre, media, pos, bandera: d.bandera, foto, caja: caja.map(n => Math.round(n * 10) / 10), carta: url };
}

// body: { jugador, antes (la carta_url que se veía), carta_url, datos }. El nombre y el alias no se tocan nunca
function guardarCarta(body) {
  const url = String(body.carta_url ?? '');
  if (!url.startsWith(ALMACEN_CARTAS) || !/^[\w./-]+\.webp$/.test(url.slice(ALMACEN_CARTAS.length))) return { ok: false, error: 'La dirección de la carta no vale' };
  const datos = datosDeCarta(body.datos, url);
  if (!datos) return { ok: false, error: 'Los datos de la carta no valen' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const J = hojaDelPortal(body, 'Jugadores', COLUMNAS_CARTA, true);
    if (J.error) return { ok: false, error: J.error };
    const suyas = J.filas.filter(p => p.nombre === body.jugador);
    if (suyas.length !== 1) return { ok: false, error: suyas.length ? 'Ese nombre está repetido en la hoja' : 'Ese jugador ya no está en la hoja. Vuelve a cargar la lista.' };
    const p = suyas[0];
    if (p.carta_url !== String(body.antes ?? '')) return { ok: false, error: 'Esa carta ha cambiado en la hoja. Vuelve a cargar la lista.' };
    if (!J.head.includes('carta_datos')) {
      const col = J.head.length + 1;
      if (J.sh.getMaxColumns() < col) J.sh.insertColumnAfter(col - 1);
      J.sh.getRange(1, col).setValue('carta_datos');
      J.head.push('carta_datos');
    }
    try {
      escribirFila(J.sh, J.head, p.fila, { rating: Number(datos.media), pos: datos.pos, carta_url: url, carta_datos: JSON.stringify(datos) });
      SpreadsheetApp.flush();
    } catch (err) {   // a medias, no: como estaba
      escribirFila(J.sh, J.head, p.fila, { rating: p.rating, pos: p.pos, carta_url: p.carta_url, carta_datos: p.carta_datos || '' });
      return { ok: false, error: 'No se ha podido escribir en la hoja' };
    }
    return { ok: true, mensaje: 'Carta guardada. Ya sale en la app.' };
  } finally {
    lock.releaseLock();
  }
}

/* ── La votación del agujero (temporada «???») ───────────────────────────────────────── */
// La cuenta sale del código, no de un nombre que venga en el mensaje: así es un voto por cuenta y
// nadie lee el de otro. Los votos, en las propiedades del script y no en una pestaña: las hojas se
// pueden leer con la clave pública. Los nombres solo los ve el admin (agujeroRecuento); los demás,
// el recuento anónimo, y solo si ya han votado o con la votación cerrada.
// El voto es definitivo: el primero que llega se queda, y con el bloqueo no se pueden colar dos a la vez.
const HUELLAS_JUGADORES = {
  '52e617dd6d2f75cb3bd76ca2eced4c582d83b6198ceb13a2ba6f6239164e51d2': 'Marcos',
  '6ad5b293d45a59fb605bb5555c2f1abb80463cacd7046dee9fbd161fa0c3eb9e': 'Alberto',
  'a662bf96c60de6f68c3772bf36a5d922b2ff6d039d776fe1abafc65a8327785b': 'Puebla',
  '0d0b9410216b3406881bddffcefd6babb1f96aa19719769e8ae63eed86e24444': 'Carlos',
  '23c069f629c80803552eb3e0f10a5481b1a41d09ddb7199d010accd1905c4bca': 'David',
  '26c0b5509c547b71161a295bbd759fcb6b2ec0fb776af9b2600943ceb163c82c': 'Enzo',
  '43745fe52a3546971a01544920739623969434c9f9beaca11e8100d5ffd37f4c': 'Fernando',
  '173cd8246dfac4269ee0e673f26756a03501ee2ccf7400bf7479f491c31b3111': 'Gonzalo',
  '2b72d3756802cffd53fad1e07da805e541294bf4d03f35bea19ed1d4ac10d3d6': 'Hugo',
  '38579e0cb7462626ac97dce05058c92b1533d77e0f28ae984d52917f4fb7b8e0': 'Nacho',
  'a3d6d6994972d54c31de9c8e9a75b7412fbabd884ff93bfa17da4025f75c9644': 'Javier',
  '45d09ae39c7cadf013dc1e6b8ec35cc61cae18c855110fbc04e724af62cdce8f': 'Jorge',
  '85eb7d8e2ed8c2bef9c0fdd1834d8432ca86abe82f03bd170ed557a3503d4089': 'Luis',
  '373286b822b86542cdb57ef5d2920e6988e6846f38bf733ac978ae4a730252f7': 'Mateo',
  'e76a092c92cc697a7f9b0783f6f00f8ec845f1d284f72d6f28da44ad02102013': 'Nicolás',
  '88180852b6a0cfcd3094d1794f63892b4d0918defac49b3f3f6e8ffb51d0dbd2': 'Pablo',
  '7b3762adf5389fc70848e60c00208af6768bd03877bc199549aec5254737d753': 'Pelayo',
  '327bef5f4505da8ef5b97fed057a33a6c4376efc9b07daee6086cbe69f202af7': 'Víctor',
};
const PREFIJO_VOTO_AGUJERO = 'agv:';
const AVISO_AGUJERO = 'agujero:votacion';
const TEXTO_AVISO_AGUJERO = 'Algo se mueve en el vacío…';

// { fase, pregunta } del ajuste de Supabase; null si no se ha podido saber
function ajusteAgujero() {
  try {
    const r = UrlFetchApp.fetch(`${SUPABASE_URL}/rest/v1/ajustes?clave=eq.agujero&select=valor`, {
      headers: { apikey: SUPABASE_KEY }, muteHttpExceptions: true,
    });
    if (r.getResponseCode() !== 200) return null;
    return JSON.parse(r.getContentText())[0]?.valor || null;
  } catch (err) {
    return null;
  }
}

// Los nombres de cada lado, en el orden de la lista. Solo lo ven el admin y, al cierre, todos
function recuentoAgujero() {
  const todas = PropertiesService.getScriptProperties().getProperties();
  const voto = n => todas[PREFIJO_VOTO_AGUJERO + n];
  const todos = todosLosJugadores();
  return {
    si: todos.filter(n => voto(n) === 'si'),
    no: todos.filter(n => voto(n) === 'no'),
    faltan: todos.filter(n => !voto(n)),
  };
}

// Sin nombres: cuántos SÍ, cuántos NO, cuántos han votado y de cuántas cuentas
function recuentoAnonimo() {
  const { si, no } = recuentoAgujero();
  return { si: si.length, no: no.length, votantes: si.length + no.length, total: todosLosJugadores().length };
}

function votarAgujero(body) {
  const jugador = huellasJugadores()[huellaDe(body)];
  if (!jugador) return { ok: false, error: 'Inicia sesión para votar' };
  if (typeof body.voto !== 'boolean') return { ok: false, error: 'Voto inválido' };
  if (ajusteAgujero()?.fase !== 'votacion') return { ok: false, error: 'La votación no está abierta' };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const clave = PREFIJO_VOTO_AGUJERO + jugador;
    if (props.getProperty(clave) !== null) return { ok: false, yaVotado: true, error: 'Ya has votado. Tu voto es definitivo.' };
    props.setProperty(clave, body.voto ? 'si' : 'no');
    return { ok: true, voto: body.voto, recuento: recuentoAnonimo() };
  } finally {
    lock.releaseLock();
  }
}

// Tu voto y la fase. El recuento (anónimo), solo si ya has votado o con la votación cerrada
function agujeroEstado(body) {
  const jugador = huellasJugadores()[huellaDe(body)];
  const guardado = jugador ? PropertiesService.getScriptProperties().getProperty(PREFIJO_VOTO_AGUJERO + jugador) : null;
  const voto = guardado === null ? null : guardado === 'si';
  const fase = ajusteAgujero()?.fase || null;
  const ver = fase === 'cerrada' || (fase === 'votacion' && voto !== null);
  return { ok: true, fase, voto, recuento: ver ? recuentoAnonimo() : null };
}

// Al abrir la votación, desde el panel. Si no se puede, lo envía la siguiente pasada (calcularAvisos)
function avisarAgujero() {
  if (ajusteAgujero()?.fase !== 'votacion') return { ok: true, enviado: false };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(PREFIJO_AVISO + AVISO_AGUJERO)) return { ok: true, enviado: false };
    const r = enviarNotificacion({ a: 'todos', url: '#agujero', cuerpo: TEXTO_AVISO_AGUJERO });
    if (!r.ok) return { ok: false, error: r.error };
    props.setProperty(PREFIJO_AVISO + AVISO_AGUJERO, String(Date.now()));
    return { ok: true, enviado: true };
  } finally {
    lock.releaseLock();
  }
}

/* ── Qué toca avisar ─────────────────────────────────────────────────────────────────── */
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MIN = 60000, HORA = 60 * MIN, DIA = 24 * HORA;

const sinEmojis = s => String(s || '').replace(/[^\p{L}\p{N} .,:'’()\-–]/gu, '').replace(/\s+/g, ' ').trim();
// 'viernes 27 nov' a partir de AAAA-MM-DD
function fechaEnTexto(fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  return `${DIAS_SEMANA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MESES_CORTOS[m - 1]}`;
}
function relojMadrid(fecha) {
  const [dia, hora] = Utilities.formatDate(fecha, ZONA, "yyyy-MM-dd'T'HH:mm").split('T');
  return { dia, hora, h: Number(hora.slice(0, 2)) };
}
const sumaDias = (fecha, n) => {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const hayNoche = ahora => { const { h } = relojMadrid(ahora); return h >= 23 || h < 9; };
// «Sábado 14 nov · 18:00 · Polideportivo X»
function textoPartido(inicio, todoElDia, lugar) {
  const { dia, hora } = relojMadrid(inicio);
  const fecha = fechaEnTexto(dia);
  return [fecha.charAt(0).toUpperCase() + fecha.slice(1), todoElDia ? '' : hora, sinEmojis(lugar)].filter(Boolean).join(' · ');
}

// El nombre del login de quien sale en la hoja: por su ficha (nombre o alias) o directamente
function resolvedorDeLogin(jugadores) {
  const login = {};
  todosLosJugadores().forEach(n => { login[claveNombre(n)] = n; });
  jugadores.forEach(p => {
    const todos = [p.nombre, ...String(p.alias || '').split(',')];
    const suyo = todos.map(a => login[claveNombre(a)]).find(Boolean);
    if (suyo) todos.forEach(a => { if (claveNombre(a)) login[claveNombre(a)] = suyo; });
  });
  return n => login[claveNombre(n)] || null;
}

const listaNombres = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

// Las reglas del MVP, las mismas que js/mvp.js
function reglasMVP(jugadores, oficiales, mvps) {
  const fichas = {};
  jugadores.forEach(p => { [p.nombre, ...String(p.alias || '').split(',')].forEach(a => { if (claveNombre(a)) fichas[claveNombre(a)] = p.nombre; }); });
  const ficha = n => fichas[claveNombre(n)] || null;
  const plantilla = j => {
    const vistos = new Map();
    nombresDe(j).map(ficha).filter(Boolean).forEach(n => { if (!vistos.has(claveNombre(n))) vistos.set(claveNombre(n), n); });
    return [...vistos.values()];
  };
  const votosDe = j => {
    const enPlantilla = new Set(plantilla(j).map(claveNombre));
    const vistos = new Set(), votos = [];
    mvps.forEach(f => {
      const fecha = normalizarFecha(f.fecha_partido) || (oficiales.find(o => o.numero === f.jornada) || {}).fecha;
      const votante = ficha(f.votante);
      if (fecha !== j.fecha || !votante || !enPlantilla.has(claveNombre(votante)) || vistos.has(claveNombre(votante))) return;
      vistos.add(claveNombre(votante));
      votos.push({ votante, puntos: [1, 2, 3].map(i => [ficha(f['voto_' + i]), Number(f['puntos_' + i]) || 0]).filter(x => x[0] && x[1]) });
    });
    return votos;
  };
  const abierta = j => !oficiales.some(o => o.fecha > j.fecha && conResultado(o)) && votosDe(j).length < plantilla(j).length;
  // El nombre del MVP si ya está decidido; '' si sigue abierta, sin votos o empatado
  const ganador = j => {
    if (j.mvp) return ficha(j.mvp) || j.mvp;
    if (abierta(j)) return '';
    const filas = new Map(plantilla(j).map(n => [claveNombre(n), { nombre: n, puntos: 0, votantes: 0, tres: 0 }]));
    votosDe(j).forEach(v => v.puntos.forEach(([n, p]) => {
      const f = filas.get(claveNombre(n));
      if (!f) return;
      f.puntos += p; f.votantes++; if (p === 3) f.tres++;
    }));
    const r = [...filas.values()].sort((a, b) => b.puntos - a.puntos || b.votantes - a.votantes || b.tres - a.tres);
    if (!r[0] || !r[0].puntos) return '';
    if (r[1] && r[1].puntos === r[0].puntos && r[1].votantes === r[0].votantes && r[1].tres === r[0].tres) return '';
    return r[0].nombre;
  };
  return { plantilla, votosDe, abierta, ganador };
}

// Los eventos futuros del calendario; null si no se ha podido leer. Con CalendarApp, porque la
// clave de la web solo vale desde la web. Si no lo tiene añadido, se suscribe a él una vez.
function leerCalendario(ahora) {
  try {
    const cal = CalendarApp.getCalendarById(CALENDARIO_ID) || CalendarApp.subscribeToCalendar(CALENDARIO_ID);
    if (!cal) return null;
    return cal.getEvents(ahora, new Date(ahora.getTime() + 90 * DIA)).map(e => ({
      id: e.isRecurringEvent && e.isRecurringEvent() ? `${e.getId()}@${e.getStartTime().getTime()}` : e.getId(), titulo: e.getTitle(), lugar: e.getLocation(), inicio: e.getStartTime(), todoElDia: e.isAllDayEvent(),
    }));
  } catch (err) {
    console.warn('Calendario: ' + err.message);
    return null;
  }
}

function leerDatosAvisos(ahora) {
  const temporada = temporadaEnCurso();
  if (!temporada || !hojaDe(temporada)) return null;   // si no se sabe, no se avisa de nada dudoso
  const libro = SpreadsheetApp.openById(hojaDe(temporada));
  const filas = n => { const sh = libro.getSheetByName(n); return sh ? filasDe(sh) : []; };
  return {
    temporada,
    jugadores: filas('Jugadores'),
    jornadas: filas('Jornadas').map(x => ({ ...x, fecha: normalizarFecha(x.fecha) })).filter(x => x.fecha),
    votaciones: filas('Votaciones').map(x => ({ ...x, fecha: normalizarFecha(x.fecha) })).filter(x => x.fecha),
    mvps: filas('MVPs'),
    eventos: leerCalendario(ahora),
    agujero: ajusteAgujero(),
  };
}

// Todo lo que toca avisar según los datos. enviados: { clave: cuándo se envió, en ms }. Cada aviso:
// { clave, grupo, a, titulo, cuerpo, url, imagen, urgente, tambien, fijar, borrar }. tambien: claves que
// quedan cubiertas al enviarlo; fijar ({ clave: valor }) y borrar ([clave]): lo que se apunta al enviarlo,
// o ya, si estaba enviado (calfecha:<id> es la hora con la que se anunció cada partido, en ms)
const PLAZOS_RECORDATORIO = { semana: 7 * DIA, dia: DIA, hora: HORA };
function calcularAvisos(ahora, datos, enviados) {
  const avisos = [];
  const { jugadores, jornadas, votaciones, mvps, eventos, temporada } = datos;
  const { dia: hoy } = relojMadrid(ahora);
  const login = resolvedorDeLogin(jugadores);
  const logins = nombres => [...new Set(nombres.map(login).filter(Boolean))];
  const noVotaron = v => {
    const votaron = new Set(logins([...listaNombres(v.jugadores_si), ...listaNombres(v.jugadores_no)]));
    return todosLosJugadores().filter(n => !votaron.has(n));
  };
  const nuevo = (clave, resto) => { if (!enviados[clave]) avisos.push({ clave, grupo: 'hoja', ...resto }); };

  /* El calendario */
  (eventos || []).forEach(ev => {
    const inicio = ev.inicio.getTime();
    const falta = inicio - ahora.getTime();
    if (falta <= 0) return;
    const { dia, hora } = relojMadrid(ev.inicio);
    const horaTexto = ev.todoElDia ? '' : hora;
    const detalles = [horaTexto, sinEmojis(ev.lugar)].filter(Boolean).join(', ');
    const votacion = votaciones.find(v => v.fecha === dia);
    const url = '#inicio';   // todo lo del calendario abre Inicio, haya votación o no

    const tipo = !ev.todoElDia && falta <= HORA ? 'hora' : falta > 12 * HORA && falta <= DIA ? 'dia' : falta > 6 * DIA && falta <= 7 * DIA ? 'semana' : null;
    const claveRec = t => `rec:${t}:${ev.id}:${inicio}`;
    const claveNuevo = `cal:${ev.id}`, claveFecha = `calfecha:${ev.id}`;
    // Con esta hora, los recordatorios cuyo momento ya ha pasado (a 3 días, el de la semana) no se
    // envían: quedan como enviados. Los que aún no han llegado, normales
    const pasados = Object.keys(PLAZOS_RECORDATORIO).filter(t => falta <= PLAZOS_RECORDATORIO[t]).map(claveRec);
    const fijar = { [claveFecha]: inicio };
    if (!enviados[claveNuevo]) {
      avisos.push({ clave: claveNuevo, grupo: 'cal', a: 'todos', url: '#inicio', tambien: pasados, fijar,
        titulo: 'Partido nuevo', cuerpo: textoPartido(ev.inicio, ev.todoElDia, ev.lugar) });
      return;
    }
    const anunciada = enviados[claveFecha];
    // Uno anunciado antes de apuntar su hora: se apunta, sin avisar
    if (!anunciada) { avisos.push({ clave: claveNuevo, grupo: 'cal', a: 'todos', fijar }); return; }
    if (anunciada !== inicio) {
      // Hasta que se avise del cambio, nada de recordatorios con la hora nueva
      avisos.push({ clave: `calcambio:${ev.id}:${inicio}`, grupo: 'cal', a: 'todos', url: '#inicio', tambien: pasados, fijar,
        titulo: 'Cambio de hora', cuerpo: textoPartido(ev.inicio, ev.todoElDia, ev.lugar) });
      return;
    }
    if (!tipo || enviados[claveRec(tipo)]) return;

    const cuando = tipo === 'hora' ? 'En una hora' : dia === hoy ? 'Hoy' : dia === sumaDias(hoy, 1) ? 'Mañana' : `El ${fechaEnTexto(dia)}`;
    const deCuando = dia === hoy ? 'de hoy' : dia === sumaDias(hoy, 1) ? 'de mañana' : `del ${fechaEnTexto(dia)}`;
    const hayPartido = `${cuando} hay partido${detalles ? `: ${detalles}` : ''}`;
    const urgente = tipo === 'hora';
    if (!votacion) {
      avisos.push({ clave: claveRec(tipo), grupo: 'cal', a: 'todos', url, urgente, cuerpo: hayPartido });
      return;
    }
    const si = logins(listaNombres(votacion.jugadores_si)), pendientes = noVotaron(votacion);
    if (si.length) avisos.push({ clave: `${claveRec(tipo)}:si`, grupo: 'cal', a: si, url, urgente, cuerpo: hayPartido, tambien: [claveRec(tipo)] });
    if (pendientes.length) avisos.push({ clave: `${claveRec(tipo)}:pend`, grupo: 'cal', a: pendientes, url, urgente, cuerpo: `¿Vienes al partido ${deCuando}?`, tambien: [claveRec(tipo)] });
  });

  // Anunciado, aún por jugar y ya no está en el calendario: cancelado. Sin calendario leído, nada
  if (eventos) {
    const siguen = new Set(eventos.map(ev => ev.id));
    Object.keys(enviados).filter(k => k.startsWith('calfecha:')).forEach(k => {
      const id = k.slice('calfecha:'.length), inicio = enviados[k];
      if (siguen.has(id) || inicio <= ahora.getTime()) return;
      const cuando = new Date(inicio);
      avisos.push({ clave: `calcancel:${id}:${inicio}`, grupo: 'cal', a: 'todos', url: '#inicio', borrar: [k],
        titulo: 'Partido cancelado', cuerpo: textoPartido(cuando, relojMadrid(cuando).hora === '00:00', '') });
    });
  }

  /* El agujero */
  if (datos.agujero?.fase === 'votacion') nuevo(AVISO_AGUJERO, { a: 'todos', url: '#agujero', cuerpo: TEXTO_AVISO_AGUJERO });

  /* Votaciones de asistencia */
  votaciones.filter(v => v.fecha >= hoy && v.id).forEach(v => {
    const clave = `${temporada}:vot:${v.id}`;
    const detalles = [fechaEnTexto(v.fecha), v.hora, sinEmojis(v.lugar)].filter(Boolean).join(', ');
    nuevo(clave, { a: 'todos', url: '#votacion', cuerpo: `Nueva votación de asistencia: ${detalles}` });
    if (enviados[clave] && ahora.getTime() - enviados[clave] >= DIA) {
      const pendientes = noVotaron(v);
      if (pendientes.length) nuevo(`${temporada}:votrec:${v.id}`, { a: pendientes, url: '#votacion', cuerpo: `Aún no has dicho si vienes al partido del ${fechaEnTexto(v.fecha)}` });
    }
  });

  /* Resultados y resúmenes */
  const oficiales = jornadas.filter(j => j.amistoso !== 'TRUE');
  const nombreJornada = j => (j.amistoso === 'TRUE' ? 'el amistoso' : `la Jornada ${j.numero}`);
  oficiales.filter(conResultado).forEach(j => {
    nuevo(`${temporada}:res:${j.fecha}`, { a: 'todos', url: `#partido=${j.fecha}`, imagen: j.imagen_url || '',
      cuerpo: `Jornada ${j.numero}: ${sinEmojis(j.local)} ${j.goles_local}–${j.goles_visitante} ${sinEmojis(j.visitante)}` });
  });
  jornadas.filter(j => j.video_url).forEach(j => {
    nuevo(`${temporada}:vid:${j.fecha}`, { a: 'todos', url: `#partido=${j.fecha}`, cuerpo: `Ya está el resumen de ${nombreJornada(j)}` });
  });

  /* MVP */
  const mvp = reglasMVP(jugadores, oficiales, mvps);
  oficiales.filter(conResultado).forEach(j => {
    const url = `#mvp=${j.fecha}`;
    if (mvp.abierta(j)) {
      const clave = `${temporada}:mvpab:${j.fecha}`;
      const jugaron = logins(mvp.plantilla(j));
      if (jugaron.length) nuevo(clave, { a: jugaron, url, cuerpo: `Ya puedes votar al MVP de la Jornada ${j.numero}` });
      if (enviados[clave] && ahora.getTime() - enviados[clave] >= DIA) {
        const votaron = new Set(mvp.votosDe(j).map(v => claveNombre(v.votante)));
        const faltan = logins(mvp.plantilla(j).filter(n => !votaron.has(claveNombre(n))));
        if (faltan.length) nuevo(`${temporada}:mvprec:${j.fecha}`, { a: faltan, url, cuerpo: `Aún no has votado al MVP de la Jornada ${j.numero}` });
      }
    }
    const ganador = mvp.ganador(j);
    if (ganador) nuevo(`${temporada}:mvpdec:${j.fecha}`, { a: 'todos', url, cuerpo: `MVP de la Jornada ${j.numero}: ${sinEmojis(ganador)}` });
  });
  return avisos;
}

/* ── La pasada del activador ─────────────────────────────────────────────────────────── */
const PREFIJO_AVISO = 'av:';

function leerEnviados(props) {
  const todas = props.getProperties(), enviados = {};
  Object.keys(todas).forEach(k => { if (k.startsWith(PREFIJO_AVISO)) enviados[k.slice(PREFIJO_AVISO.length)] = Number(todas[k]) || 1; });
  return enviados;
}

// La primera vez con una temporada (o con el calendario) no se avisa de lo que ya había: se apunta
// Lo que apunta un aviso al enviarse (o ya enviado): su hora, sus partidos cancelados
function apuntarEstado(aviso, props, enviados) {
  Object.keys(aviso.fijar || {}).forEach(c => { props.setProperty(PREFIJO_AVISO + c, String(aviso.fijar[c])); enviados[c] = aviso.fijar[c]; });
  (aviso.borrar || []).forEach(c => { props.deleteProperty(PREFIJO_AVISO + c); delete enviados[c]; });
}

function apuntarLoQueYaHabia(avisos, props, enviados, datos, ahora) {
  const marcar = clave => { props.setProperty(PREFIJO_AVISO + clave, String(ahora)); enviados[clave] = ahora; };
  const inicial = { hoja: `iniciado:${datos.temporada}`, cal: 'iniciado:calendario' };
  const apuntados = [];
  Object.keys(inicial).forEach(grupo => {
    if (enviados[inicial[grupo]] || (grupo === 'cal' && !datos.eventos)) return;
    avisos.filter(a => a.grupo === grupo).forEach(a => {
      marcar(a.clave);
      (a.tambien || []).forEach(marcar);
      apuntarEstado(a, props, enviados);
      apuntados.push(a.clave);
    });
    marcar(inicial[grupo]);
  });
  return apuntados;
}

// simulacro: devuelve lo que se enviaría ahora, sin enviar ni apuntar nada
function ejecutarAvisos(ms, simulacro = false) {
  const ahora = new Date(ms);
  const datos = leerDatosAvisos(ahora);
  if (!datos) return { ok: false, error: 'No se sabe qué temporada está en curso' };
  const props = PropertiesService.getScriptProperties();
  const enviados = leerEnviados(props);
  const avisos = calcularAvisos(ahora, datos, enviados);
  const noche = hayNoche(ahora);

  if (simulacro) {
    const inicial = !enviados[`iniciado:${datos.temporada}`];
    return {
      ok: true, noche, temporada: datos.temporada, calendario: datos.eventos ? 'leído' : 'sin acceso',
      primeraVez: inicial,
      avisos: inicial ? [] : avisos.filter(a => !enviados[a.clave] && (a.grupo !== 'cal' || enviados['iniciado:calendario'])).map(a => ({
        titulo: a.titulo || '', cuerpo: a.cuerpo, a: a.a, url: a.url, imagen: a.imagen || '', espera: noche && !a.urgente,
      })),
    };
  }

  props.setProperty(ULTIMA_PASADA, String(Date.now()));   // para «Estado del sistema»
  const apuntados = apuntarLoQueYaHabia(avisos, props, enviados, datos, ms);
  avisos.filter(a => enviados[a.clave]).forEach(a => apuntarEstado(a, props, enviados));
  const pendientes = avisos.filter(a => !enviados[a.clave] && (a.urgente || !noche)).slice(0, AVISOS_POR_PASADA);
  const resultado = [];
  pendientes.forEach(a => {
    const r = enviarNotificacion(a);
    if (r.ok) {
      [a.clave, ...(a.tambien || [])].forEach(c => props.setProperty(PREFIJO_AVISO + c, String(ms)));
      apuntarEstado(a, props, enviados);
    } else console.warn(`No se ha podido enviar «${a.cuerpo}»: ${r.error}`);
    resultado.push({ cuerpo: a.cuerpo, ok: r.ok });
  });
  return { ok: true, enviados: resultado, apuntados: apuntados.length };
}

// Lo que llama el activador
function comprobarAvisos() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;   // otra pasada en marcha
  try {
    console.log(JSON.stringify(ejecutarAvisos(Date.now())));
  } finally {
    lock.releaseLock();
  }
}

// Por si queda el activador de antes: ahora el recordatorio va dentro de comprobarAvisos
function recordatorioVotacion() {
  comprobarAvisos();
}

// Ejecútala UNA vez a mano desde el editor: pide los permisos y deja un solo activador, cada 15 minutos
function instalarActivador() {
  ScriptApp.getProjectTriggers()
    .filter(t => ['comprobarAvisos', 'recordatorioVotacion'].includes(t.getHandlerFunction()))
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('comprobarAvisos').timeBased().everyMinutes(15).create();
  console.log('Activador creado. Calendario: ' + (leerCalendario(new Date()) ? 'leído' : 'SIN ACCESO'));
}
