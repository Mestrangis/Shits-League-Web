// Un Google Sheet de mentira y el apps-script/votos.gs de verdad corriendo encima: lo usan
// votos-gs.test.mjs y banco/mvp.mjs. Nunca toca la hoja real.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const RUTA = new URL('../../apps-script/votos.gs', import.meta.url);
// Las cuentas de siempre (las de reserva de js/lector-ajustes.js), para las pruebas con un admin y sin lista propia
const USUARIOS_POR_DEFECTO = [...readFileSync(new URL('../../js/lector-ajustes.js', import.meta.url), 'utf8')
  .matchAll(/\{ nombre: '([^']+)',\s*huella: '([0-9a-f]{64})'/g)].map(m => ({ nombre: m[1], huella: m[2], foto: '' }));
export const PERMISOS = ['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush'];

export const CAB_JUGADORES = ['nombre', 'rating', 'pos', 'bandera', 'carta_url', 'alias'];
export const CAB_JORNADAS = ['numero', 'fecha', 'local', 'goles_local', 'visitante', 'goles_visitante', 'jugadores_local', 'capitan_local',
  'jugadores_visitante', 'capitan_visitante', 'goleadores', 'asistentes', 'mensaje', 'video_url', 'amistoso', 'imagen_url', 'mvp'];
export const CAB_VOTACIONES = ['id', 'fecha', 'hora', 'lugar', 'imagen_url', 'jugadores_si', 'jugadores_no'];
export const CAB_MVPS = ['fecha_partido', 'jornada', 'votante', 'voto_1', 'puntos_1', 'voto_2', 'puntos_2', 'voto_3', 'puntos_3', 'fecha_voto'];

export const fila = (cabecera, datos) => cabecera.map(c => String(datos[c] ?? ''));

// Fecha (AAAA-MM-DD) a tantos días de hoy, en Madrid
export function dia(desplazamiento = 0) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
  const [y, m, d] = hoy.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + desplazamiento)).toISOString().slice(0, 10);
}

// hojas: { nombre: [[cabecera], [fila]…] } (todo texto, como lo ve la web)
// opciones: otra: { id, hojas } la hoja de la 26/27; enCurso: lo que responde Supabase
// ajustes: el texto de ajustes.js que sirve la web (por defecto, la 24/26 con la hoja principal y la
// 26/27 con la de «otra» o sin hoja)
// eventos: los del calendario, { id, inicio (ms), lugar }; sinCalendario: sin acceso a él
export function crearGas(principal, { otra = null, enCurso = null, eventos = [], sinCalendario = false, ajustes = null } = {}) {
  const formatos = {};
  const libros = {};   // los creados en la prueba (copias), por id
  const libroDe = (hojas, id = 'hoja-principal') => {
  const hoja = nombre => ({
    getDataRange: () => ({
      getValues: () => hojas[nombre].map(f => [...f]),
      getDisplayValues: () => hojas[nombre].map(f => f.map(String)),
    }),
    getMaxRows: () => 1000,
    getMaxColumns: () => estado.maxColumnas ?? 26,
    insertColumnAfter: () => { estado.maxColumnas = (estado.maxColumnas ?? 26) + 1; },
    getLastRow: () => hojas[nombre].length,
    getRange: (f, c) => ({
      setValue: v => {
        while (hojas[nombre].length < f) hojas[nombre].push([]);
        hojas[nombre][f - 1][c - 1] = String(v);
      },
      setValues: filas => filas.forEach((r, i) => r.forEach((v, k) => { hojas[nombre][f - 1 + i][c - 1 + k] = String(v); })),
      // El formato de cada celda, para comprobar que las fechas van como texto ('@')
      setNumberFormat: formato => { formatos[`${nombre}!${f},${c}`] = formato; },
    }),
    deleteRow: f => { hojas[nombre].splice(f - 1, 1); },
    deleteRows: (f, n) => { hojas[nombre].splice(f - 1, n); },
    getName: () => nombre,
    insertColumnBefore: () => { hojas[nombre].forEach(f => f.unshift('')); },
    appendRow: valores => { hojas[nombre].push(valores.map(String)); },
  });
  return {
    getSheetByName: n => (hojas[n] ? hoja(n) : null),
    insertSheet: n => { hojas[n] = []; return hoja(n); },
    getSheets: () => Object.keys(hojas).map(hoja),
    getId: () => id,
    getUrl: () => `https://docs.google.com/spreadsheets/d/${id}/edit`,
    // Una copia entera (filas incluidas), como hace Sheets
    copy: nombreNuevo => {
      const nuevo = `copia-${Object.keys(libros).length + 1}`;
      const copiadas = Object.fromEntries(Object.entries(hojas).map(([n, filas]) => [n, filas.map(f => [...f])]));
      libros[nuevo] = { hojas: copiadas, nombre: nombreNuevo };
      estado.creadas.push(nuevo);
      return libroDe(copiadas, nuevo);
    },
  };
  };
  const libro = libroDe(principal);
  const estado = { enCurso, eventos, sinCalendario, fallar: false, agujero: null, propiedades: { ONESIGNAL_API_KEY: 'clave-de-prueba' },
    registradas: [], ajustesCaido: false, activadores: ['comprobarAvisos'], pedidasAjustes: 0, creadas: [], compartidas: [],
    ajustes: ajustes ?? `var AJUSTES = {
  temporadas: [
    { id: '26-27', nombre: '???', hoja: '${otra?.id ?? ''}' },
    { id: '24-26', nombre: 'Temporada 24/26', hoja: 'hoja-principal' },
    { id: '23-24', nombre: 'Temporada 23/24', imagenes: [] },
  ],
};
` };
  // Lo que responde sl_cuentas: la lista fijada (o, con un admin y sin lista, la de siempre) con las
  // cuentas registradas en la prueba y sus permisos. null: sin red
  const listaCuentas = () => {
    const conAdmin = estado.registradas.some(r => r.permisos.length);
    if (!conAdmin) return estado.cuentas ?? null;   // tal cual (también una lista rara)
    const base = (Array.isArray(estado.cuentas) && estado.cuentas.length ? estado.cuentas : USUARIOS_POR_DEFECTO).map(c => ({ ...c }));
    for (const r of estado.registradas) {
      const i = base.findIndex(c => c.nombre === r.nombre);
      const e = { foto: '', ...(i >= 0 ? base[i] : {}), nombre: r.nombre, huella: r.huella, permisos: r.permisos.length ? r.permisos : base[i]?.permisos ?? [] };
      if (i >= 0) base[i] = e; else if (estado.cuentas || r.permisos.length) base.push(e);
    }
    return base;
  };
  const envios = [];
  const contexto = vm.createContext({
    SpreadsheetApp: { openById: id => (libros[id] ? libroDe(libros[id].hojas, id) : otra && id === otra.id ? libroDe(otra.hojas, id) : libro), getActiveSpreadsheet: () => null,
      flush: () => { if (estado.fallarHoja) { estado.fallarHoja = false; throw new Error('La hoja no responde'); } } },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
      getRootFolder: () => ({}),
      getFileById: id => ({
        setSharing: (acceso, permiso) => { estado.compartidas.push({ id, acceso, permiso }); },
        getParents: () => ({ hasNext: () => false }),
        moveTo() {},
      }),
    },
    ScriptApp: { getProjectTriggers: () => estado.activadores.map(f => ({ getHandlerFunction: () => f })) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: texto => ({ setMimeType: () => texto }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, texto) => [...createHash(alg).update(texto).digest()].map(b => (b > 127 ? b - 256 : b)),
      formatDate: (fecha, zona, formato) => {
        const dia = new Intl.DateTimeFormat('en-CA', { timeZone: zona }).format(fecha);
        const hora = new Intl.DateTimeFormat('en-GB', { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(fecha);
        if (formato === "yyyy-MM-dd'T'HH:mm") return `${dia}T${hora}`;
        return formato === 'yyyy-MM-dd' ? dia : `${dia} 12:00:00`;
      },
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => estado.propiedades[k] ?? null,
      getProperties: () => ({ ...estado.propiedades }),
      setProperty: (k, v) => { estado.propiedades[k] = String(v); },
      deleteProperty: k => { delete estado.propiedades[k]; },
    }) },
    CalendarApp: {
      getCalendarById: () => (estado.sinCalendario ? null : {
        getEvents: (desde, hasta) => estado.eventos.filter(e => e.inicio >= desde.getTime() && e.inicio <= hasta.getTime()).map(e => ({
          getId: () => e.id, getTitle: () => e.titulo ?? 'Partido', getLocation: () => e.lugar ?? '',
          getStartTime: () => new Date(e.inicio), isAllDayEvent: () => !!e.todoElDia,
        })),
      }),
      subscribeToCalendar: () => null,
    },
    UrlFetchApp: { fetch(url, opciones) {
      if (url.includes('onesignal.com')) {
        if (estado.fallar) return { getResponseCode: () => 500, getContentText: () => 'error' };
        const cuerpo = JSON.parse(opciones.payload);
        envios.push(cuerpo);
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ id: `n${envios.length}` }) };
      }
      if (url.includes('rpc/sl_cuentas')) {
        const lista = listaCuentas();
        if (!lista) throw new Error('sin red en las pruebas');
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(lista) };
      }
      if (url.includes('/ajustes.js')) {
        estado.pedidasAjustes++;
        if (estado.ajustesCaido) throw new Error('la web no responde');
        return { getResponseCode: () => 200, getContentText: () => estado.ajustes };
      }
      if (url.includes('clave=eq.agujero')) return { getResponseCode: () => 200, getContentText: () => JSON.stringify(estado.agujero ? [{ valor: estado.agujero }] : []) };
      if (!estado.enCurso) throw new Error('sin red en las pruebas');
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify([{ valor: estado.enCurso }]) };
    } },
  });
  const codigo = readFileSync(RUTA, 'utf8').replace(/\r\n/g, '\n');
  // La 26/27 con la hoja de mentira, o sin hoja: nunca la de verdad
  vm.runInContext(codigo, contexto);
  const doPost = contexto.doPost;
  return {
    hojas: principal,
    libros,
    formatos,
    estado,
    envios,
    avisos: ms => contexto.ejecutarAvisos(ms),
    simulacro: ms => contexto.ejecutarAvisos(ms, true),
    fijarEventos: e => { estado.eventos = e; estado.sinCalendario = false; },
    fallarEnvios: si => { estado.fallar = si; },
    // Un admin de mentira, con un código de prueba: el de verdad no se conoce aquí
    // Su cuenta, en lo que responde Supabase, con esos permisos (por defecto, todos)
    fijarHuellaAdmin: (codigo, permisos = PERMISOS, nombre = 'Marcos') => {
      const huella = createHash('sha256').update(codigo).digest('hex');
      estado.registradas = estado.registradas.filter(r => r.huella !== huella && r.nombre !== nombre);
      estado.registradas.push({ nombre, huella, permisos: [...permisos] });
    },
    // El ajustes.js de la web: otro texto, o que no responda
    fijarAjustes: texto => { estado.ajustes = texto; },
    caerAjustes: si => { estado.ajustesCaido = si; },
    // Una pasada nueva del script (otra ejecución: sin lo leído en esta)
    nuevaEjecucion: () => vm.runInContext('temporadasDeEstaPasada = null; cuentasDeEstaPasada = undefined;', contexto),
    // Un jugador de mentira con un código de prueba (los de verdad no se conocen)
    fijarHuellaJugador: (codigo, nombre) => {
      contexto.__huella = createHash('sha256').update(codigo).digest('hex');
      contexto.__nombre = nombre;
      vm.runInContext('HUELLAS_JUGADORES[__huella] = __nombre', contexto);
      estado.registradas = estado.registradas.filter(r => r.nombre !== nombre);
      estado.registradas.push({ nombre, huella: contexto.__huella, permisos: [] });
    },
    // La fase del agujero que responde Supabase: { fase, pregunta } o null
    fijarAgujero: v => { estado.agujero = v; },
    // Las cuentas que responde Supabase (sl_cuentas): [{ nombre, huella, foto }] o null (sin red)
    fijarCuentas: l => { estado.cuentas = l; },
    // Lo que recibe el Apps Script: el texto del POST. Devuelve el JSON que respondería
    post: texto => JSON.parse(doPost({ postData: { contents: texto } })),
    votar: datos => JSON.parse(doPost({ postData: { contents: JSON.stringify({ secret: 'pissleague', ...datos }) } })),
  };
}
