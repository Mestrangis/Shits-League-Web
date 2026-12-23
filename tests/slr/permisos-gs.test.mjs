// apps-script/votos.gs: los permisos por secciones (los de Supabase, en el momento), las temporadas
// leídas de ajustes.js (con la última copia buena), «Estado del sistema» y «Crear hoja para una
// temporada nueva». Sobre la hoja de mentira de gas-falso.mjs: nunca toca nada de verdad.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { crearGas, fila, PERMISOS, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from './gas-falso.mjs';

const NO = 'No tienes permiso para esto';
function montar(opciones = {}) {
  const g = crearGas({
    Jugadores: [CAB_JUGADORES], MVPs: [CAB_MVPS], Dispositivos: [['usuario', 'dispositivo', 'plataforma', 'instalada', 'permiso', 'suscrito', 'fecha'],
      ['Marcos', 'd1', 'android', 'si', 'granted', 'si', '2026-12-01 10:00:00'], ['Hugo', 'd2', 'ios', 'no', 'denied', 'no', '2026-12-01 10:00:00']],
    Jornadas: [CAB_JORNADAS, fila(CAB_JORNADAS, { numero: '1', fecha: '2026-01-01', goles_local: '1', goles_visitante: '0', jugadores_local: 'Marcos', jugadores_visitante: 'Hugo', amistoso: 'FALSE' })],
    Votaciones: [CAB_VOTACIONES],
  }, { enCurso: '24-26', ...opciones });
  return g;
}
const pedir = (g, action, codigo, datos = {}) => g.votar({ action, codigo, temporada: '24-26', ...datos });

// Una acción de cada sección (sin datos: si pasa el permiso, el error es otro)
const DE_CADA = { temporada: 'agujeroRecuento', partidos: 'partidosAdmin', notificaciones: 'ultimosAvisos' };

test('cada acción, solo con el permiso de su sección', () => {
  const g = montar();
  g.fijarHuellaAdmin('codigo-ana', ['partidos'], 'Ana');
  g.fijarHuellaAdmin('codigo-marcos');
  for (const [seccion, action] of Object.entries(DE_CADA)) {
    assert.equal(pedir(g, action, 'codigo-marcos').error === NO, false, `Marcos: ${action}`);
    assert.equal(pedir(g, action, 'codigo-ana').error === NO, seccion !== 'partidos', `Ana: ${action}`);
    assert.equal(pedir(g, action, '').error, NO, `sin código: ${action}`);
    assert.equal(pedir(g, action, 'inventado').error, NO, `código de nadie: ${action}`);
  }
  for (const action of ['crearHojaTemporada', 'avisarAgujero']) assert.equal(pedir(g, action, 'codigo-ana').error, NO, action);
  for (const action of ['enviarNotificacionAdmin', 'notificacionPrueba', 'listaDispositivos', 'simulacroAvisos']) assert.equal(pedir(g, action, 'codigo-ana').error, NO, action);
  for (const action of ['guardarPartido', 'borrarPartido', 'proponerFecha', 'quitarFecha']) assert.notEqual(pedir(g, action, 'codigo-ana').error, NO, action);
});

test('un jugador sin permisos no hace nada; el estado del sistema, con cualquier permiso', () => {
  const g = montar();
  g.fijarHuellaJugador('codigo-hugo', 'Hugo');
  g.fijarHuellaAdmin('codigo-ana', ['rush'], 'Ana');
  for (const action of [...Object.values(DE_CADA), 'estadoSistema']) assert.equal(pedir(g, action, 'codigo-hugo').error, NO, action);
  assert.equal(pedir(g, 'estadoSistema', 'codigo-ana').ok, true, 'con uno cualquiera (Rush), sí');
});

test('quitar un permiso vale al momento (sin la caché) y sin Supabase no entra nadie', () => {
  const g = montar();
  g.fijarHuellaAdmin('codigo-ana', ['partidos'], 'Ana');
  assert.equal(pedir(g, 'partidosAdmin', 'codigo-ana').ok, true);
  g.fijarHuellaAdmin('codigo-ana', [], 'Ana');
  g.fijarHuellaAdmin('codigo-marcos');
  assert.equal(pedir(g, 'partidosAdmin', 'codigo-ana').error, NO, 'en la siguiente petición ya no');
  g.estado.registradas = [];
  g.fijarCuentas(null);
  assert.equal(pedir(g, 'partidosAdmin', 'codigo-marcos').error, NO, 'sin Supabase: nadie');
});

test('las notificaciones «a mí» van a la cuenta del código', () => {
  const g = montar();
  g.fijarHuellaAdmin('codigo-ana', ['notificaciones'], 'Ana');
  const r = pedir(g, 'notificacionPrueba', 'codigo-ana');
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(g.envios.at(-1).include_aliases, { external_id: ['Ana'] });
});

test('las temporadas salen de ajustes.js de la web; una nueva se reconoce sin tocar el script', () => {
  const g = montar();
  g.fijarHuellaAdmin('codigo-marcos');
  assert.equal(pedir(g, 'partidosAdmin', 'codigo-marcos').ok, true, 'la 24/26 con su hoja');
  assert.ok(g.estado.pedidasAjustes >= 1, 'lo ha pedido a la web');
  assert.match(g.votar({ action: 'partidosAdmin', codigo: 'codigo-marcos', temporada: '23-24' }).error, /no tiene hoja/, 'la de archivo, sin hoja');
  // Una temporada nueva en ajustes.js (y en curso)
  g.fijarAjustes(`var AJUSTES = { temporadas: [ { id: '27-28', nombre: 'T', hoja: 'copia-nueva' }, { id: '24-26', hoja: 'hoja-principal' } ] };`);
  g.estado.enCurso = '27-28';
  g.nuevaEjecucion();
  const r = g.votar({ action: 'estadoSistema', codigo: 'codigo-marcos' });
  assert.deepEqual(r.temporadas, ['24-26', '27-28']);
  assert.equal(r.temporada, '27-28');
  assert.equal(r.hojaTemporada, true);
});

test('si la web no responde o ajustes.js está roto, la última copia buena', () => {
  const g = montar();
  g.fijarHuellaAdmin('codigo-marcos');
  assert.equal(pedir(g, 'partidosAdmin', 'codigo-marcos').ok, true);
  for (const romper of [() => g.caerAjustes(true), () => { g.caerAjustes(false); g.fijarAjustes("var AJUSTES = { temporadas: [ { id: '24-26' hoja: 'x' } ] };"); },
    () => g.fijarAjustes('var AJUSTES = { temporadas: [] };')]) {
    romper();
    g.nuevaEjecucion();
    const r = pedir(g, 'partidosAdmin', 'codigo-marcos');
    assert.equal(r.ok, true, r.error);
  }
  assert.deepEqual(JSON.parse(g.estado.propiedades['ajustes:temporadas']).map(t => t.id), ['24-26', '26-27']);
});

test('sin web y sin copia (la primera vez), no se adivina ninguna hoja', () => {
  const g = montar();
  g.fijarHuellaAdmin('codigo-marcos');
  g.caerAjustes(true);
  assert.match(pedir(g, 'partidosAdmin', 'codigo-marcos').error, /no tiene hoja/);
  assert.equal(g.votar({ action: 'votar', id: '1', nombre: 'Hugo', voto: 'si', temporada: '24-26' }).error, 'Esa temporada no existe');
});

test('el ajustes.js de verdad: el script ve las mismas temporadas con hoja que la web', () => {
  const texto = readFileSync(new URL('../../ajustes.js', import.meta.url), 'utf8');
  const g = montar({ ajustes: texto });
  g.fijarHuellaAdmin('codigo-marcos');
  const r = g.votar({ action: 'estadoSistema', codigo: 'codigo-marcos' });
  const web = vm.runInNewContext(`${texto}\n;AJUSTES.temporadas.filter(t => typeof t.hoja === 'string').map(t => t.id).reverse()`);
  assert.deepEqual(r.temporadas, [...web]);
  assert.ok(r.temporadas.includes('24-26') && r.temporadas.includes('26-27'));
});

test('estado del sistema: activador, última pasada, notificaciones activas y temporada', () => {
  const g = montar();
  g.fijarHuellaAdmin('codigo-marcos');
  let r = pedir(g, 'estadoSistema', 'codigo-marcos');
  assert.equal(r.activador, true);
  assert.equal(r.ultimaPasada, '', 'aún ninguna pasada');
  assert.equal(r.dispositivos.activos, 1);
  assert.equal(r.dispositivos.conDatos, 2);
  g.avisos(Date.now());
  g.estado.activadores = [];
  r = pedir(g, 'estadoSistema', 'codigo-marcos');
  assert.notEqual(r.ultimaPasada, '');
  assert.equal(r.minutosDesdePasada, 0);
  assert.equal(r.activador, false);
  g.simulacro(Date.now());
  assert.equal(g.estado.propiedades['avisos:ultimaPasada'] !== undefined, true, 'el simulacro no cuenta como pasada (no la cambia)');
});

test('crear hoja para una temporada nueva: copia sin filas, compartida y con la línea de ajustes.js', () => {
  const g = montar();
  g.fijarHuellaAdmin('codigo-marcos');
  g.fijarHuellaAdmin('codigo-ana', ['partidos'], 'Ana');
  assert.equal(pedir(g, 'crearHojaTemporada', 'codigo-ana', { id: '27-28', nombre: 'Temporada 27/28' }).error, NO);
  assert.match(pedir(g, 'crearHojaTemporada', 'codigo-marcos', { id: '2027', nombre: 'x' }).error, /como 27-28/);
  assert.match(pedir(g, 'crearHojaTemporada', 'codigo-marcos', { id: '24-26', nombre: 'x' }).error, /ya tiene hoja/);
  const r = pedir(g, 'crearHojaTemporada', 'codigo-marcos', { id: '27-28', nombre: "Temporada 27/28'" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.id, 'copia-1');
  assert.equal(r.base, '24-26');
  assert.equal(r.url, 'https://docs.google.com/spreadsheets/d/copia-1/edit');
  assert.equal(r.linea, "{ id: '27-28', nombre: 'Temporada 27/28', jornadas: null, hoja: 'copia-1', puntuacion: null },");
  const copia = g.libros['copia-1'];
  assert.equal(copia.nombre, 'Shits League 27/28');
  assert.deepEqual(Object.keys(copia.hojas).sort(), ['Dispositivos', 'Jornadas', 'Jugadores', 'MVPs', 'Votaciones']);
  for (const [n, filas] of Object.entries(copia.hojas)) assert.equal(filas.length, 1, `${n}: solo la cabecera`);
  assert.deepEqual(copia.hojas.Jornadas[0], CAB_JORNADAS);
  assert.equal(g.hojas.Jornadas.length, 2, 'la de la temporada en curso, intacta');
  assert.deepEqual(g.estado.compartidas, [{ id: 'copia-1', acceso: 'ANYONE_WITH_LINK', permiso: 'VIEW' }]);
});

/* ── En llamas ───────────────────────────────────────────────────────────── */
const AJUSTES_LLAMAS = hoja => `var AJUSTES = { temporadas: [ { id: '26-27', nombre: '???', hoja: 'h2627', rush: true },
  { id: '00-01', nombre: 'En llamas', hoja: '${hoja}', tema: 'llamas' }, { id: '24-26', nombre: 'T', hoja: 'hoja-principal' } ] };`;
const manana = new Date(Date.now() + 86400000);
const diaDe = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d);
// La 24/26 con una votación mañana y la hoja de En llamas recién creada desde el portal
function montarLlamas() {
  const g = montar({ ajustes: AJUSTES_LLAMAS(''), eventos: [{ id: 'e1', inicio: manana.getTime(), titulo: 'Amistoso', lugar: 'Codema' }] });
  g.fijarHuellaAdmin('codigo-marcos');
  g.fijarHuellaAdmin('codigo-ana', ['partidos'], 'Ana');
  const j = d => fila(CAB_JUGADORES, { rating: '80', pos: 'MC', carta_url: 'vieja.png', ...d });
  g.hojas.Jugadores.push(j({ nombre: 'Junquera', alias: 'Hugo' }), j({ nombre: 'De la Mano 🏆', alias: 'Jorge' }), j({ nombre: 'Markis', alias: 'Marcos, Marquis' }));
  g.hojas.Votaciones.push(fila(CAB_VOTACIONES, { id: '1', fecha: diaDe(manana), hora: '18:00', jugadores_si: 'Marcos, Hugo', jugadores_no: 'Jorge' }));
  const antes = JSON.stringify(g.hojas);
  const r = pedir(g, 'crearHojaTemporada', 'codigo-marcos', { id: '00-01', nombre: 'En llamas' });
  assert.equal(r.ok, true, r.error);
  g.fijarAjustes(AJUSTES_LLAMAS(r.id));
  g.nuevaEjecucion();
  return { g, r, antes, hojas: g.libros[r.id].hojas };
}
const etapa = (g, action, codigo, datos = {}) => g.votar({ action, codigo, temporada: '00-01', ...datos });

test('el orden de las temporadas es el de ajustes.js: con En llamas en curso, la 24/26 ya no se vota', () => {
  const { g } = montarLlamas();
  assert.deepEqual(pedir(g, 'estadoSistema', 'codigo-marcos').temporadas, ['24-26', '00-01', '26-27']);
  g.estado.enCurso = '00-01';
  assert.match(g.votar({ action: 'votar', id: '1', nombre: 'Hugo', voto: 'si', temporada: '24-26' }).error, /ya ha terminado/);
});

test('crear la hoja de En llamas: los mismos jugadores con su carta, los que faltaban y sus dos pestañas', () => {
  const { r, g, antes, hojas } = montarLlamas();
  assert.match(r.linea, /hoja: 'copia-1', tema: 'llamas', puntuacion: null/);
  const [cab, ...filas] = hojas.Jugadores;
  const js = filas.map(f => Object.fromEntries(cab.map((c, i) => [c, f[i]])));
  assert.equal(js.length, 18);
  assert.deepEqual(js[1], { nombre: 'De la Mano 🏆', rating: '0', pos: 'DFC', bandera: '', carta_url: 'assets/jugadores/llamas/delamano.webp', alias: 'Jorge' });
  assert.deepEqual([js[2].nombre, js[2].alias, js[2].carta_url], ['Marcos', 'Markis, Marquis', 'assets/jugadores/llamas/marcos.webp']);
  assert.deepEqual(js.filter(p => /^v[ií]c/i.test(p.nombre)).map(p => [p.nombre, p.alias, p.pos]), [['Vicu', 'Víctor', 'POR']], 'uno solo');
  assert.equal(etapa(g, 'etapaAdmin', 'codigo-marcos').jugadores.find(p => p.nombre === 'Vicu').cuenta, 'Víctor', 'es la cuenta Víctor');
  assert.equal(new Set(js.map(p => p.carta_url)).size, 18, 'una carta cada uno');
  for (const n of ['Jornadas', 'Votaciones', 'MVPs', 'Dispositivos']) assert.equal(hojas[n].length, 1, n);
  assert.equal(JSON.stringify(g.hojas), antes, 'la de la 24/26, intacta');
});

test('hoja de una temporada normal con En llamas creada: siempre de la última sin tema, vacía y con las pestañas de siempre', () => {
  for (const enCurso of ['24-26', '00-01']) {
    const { g, antes, hojas } = montarLlamas();
    g.estado.enCurso = enCurso;
    const llamasAntes = JSON.stringify(hojas);
    const r = pedir(g, 'crearHojaTemporada', 'codigo-marcos', { id: '27-28', nombre: 'Temporada 27/28' });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.base, '26-27', enCurso);   // la última normal con hoja, como en el ajustes.js de verdad
    assert.doesNotMatch(r.linea, /tema/);
    const nuevas = g.libros[r.id].hojas;
    assert.deepEqual(Object.keys(nuevas).sort(), ['Dispositivos', 'Jornadas', 'Jugadores', 'MVPs', 'Votaciones'], enCurso);
    for (const [n, filas] of Object.entries(nuevas)) assert.equal(filas.length, 1, `${n}: solo la cabecera`);
    assert.equal(JSON.stringify(g.hojas) + JSON.stringify(hojas), antes + llamasAntes, 'las demás, intactas');
  }
});

test('convocatoria: empieza con los síes de la 24/26 y se guarda en la hoja de la etapa, una por fecha', () => {
  const { g, antes, hojas } = montarLlamas();
  let p = etapa(g, 'etapaAdmin', 'codigo-ana').partidos[0];
  assert.equal(p.fecha, diaDe(manana));
  assert.equal(p.guardada, null);
  assert.deepEqual(p.si, ['Marcos', 'Junquera'], 'con los nombres de la hoja');
  assert.equal(etapa(g, 'guardarConvocatoria', 'codigo-nadie', { fecha: p.fecha, jugadores: [] }).error, NO);
  assert.equal(etapa(g, 'guardarConvocatoria', 'codigo-ana', { fecha: p.fecha, jugadores: ['Markis', 'De la Mano 🏆', 'Markis'] }).ok, true, 'antes de activarla también');
  g.estado.enCurso = '00-01';
  assert.equal(etapa(g, 'guardarConvocatoria', 'codigo-ana', { fecha: p.fecha, jugadores: ['Vicu', 'De la Mano 🏆'] }).ok, true);
  assert.equal(JSON.stringify(hojas.Convocatorias), JSON.stringify([['fecha', 'jugadores'], [p.fecha, 'Vicu, De la Mano 🏆']]));
  p = etapa(g, 'etapaAdmin', 'codigo-ana').partidos[0];
  assert.deepEqual(p.guardada, ['Vicu', 'De la Mano 🏆']);
  // Con un invitado, y sin él después; y las de partidos ya jugados también llegan al portal
  const guardar = jugadores => etapa(g, 'guardarConvocatoria', 'codigo-ana', { fecha: p.fecha, jugadores });
  assert.match(guardar(['Vicu', 'Primo de Nacho']).mensaje, /van 2/);
  assert.deepEqual(etapa(g, 'etapaAdmin', 'codigo-ana').partidos[0].guardada, ['Vicu', 'Primo de Nacho']);
  assert.equal(guardar(['Vicu']).ok, true);
  g.fijarEventos([]);
  assert.deepEqual(etapa(g, 'etapaAdmin', 'codigo-ana').convocatorias, [{ fecha: p.fecha, jugadores: ['Vicu'] }]);
  assert.match(etapa(g, 'guardarConvocatoria', 'codigo-ana', { fecha: '', jugadores: [] }).error, /fecha/);
  // En la 24/26, nunca; y terminada la etapa, tampoco
  assert.match(pedir(g, 'guardarConvocatoria', 'codigo-ana', { fecha: p.fecha, jugadores: ['Vicu'] }).error, /no tiene convocatorias/);
  g.estado.enCurso = '26-27';
  assert.match(etapa(g, 'guardarConvocatoria', 'codigo-ana', { fecha: p.fecha, jugadores: ['Vicu'] }).error, /en curso/);
  assert.equal(JSON.stringify(g.hojas), antes, 'la hoja de la 24/26, intacta');
});

test('ajustes de la etapa: con el permiso de Temporada, solo los que existen y con valores que valen', () => {
  const { g, hojas } = montarLlamas();
  const guardar = (ajustes, codigo = 'codigo-marcos') => etapa(g, 'guardarAjustesEtapa', codigo, { ajustes });
  assert.equal(guardar({ frase: 'x' }, 'codigo-ana').error, NO);
  assert.match(guardar({ otra: 'x' }).error, /no existe/);
  assert.match(guardar({ dias_arde: 'diez' }).error, /número/);
  assert.match(guardar({ dias_arde: 40 }).error, /menos/, 'más que los de «se apaga» (30)');
  assert.equal(guardar({ frase: '', dias_arde: '12', ver_mvp: 'si' }).ok, true);
  const a = etapa(g, 'etapaAdmin', 'codigo-marcos').ajustes;
  assert.deepEqual([a.frase, a.dias_arde, a.dias_apaga, a.ver_mvp, a.ver_goleadores], ['', '12', '30', 'si', 'no']);
  assert.equal(hojas.Ajustes.length, 10, 'en su fila, sin repetir');
  // Una hoja de antes de este ajuste: sin la fila es «si», y al guardar se crea
  hojas.Ajustes.splice(-2);
  const cuentan = () => etapa(g, 'etapaAdmin', 'codigo-marcos').ajustes.cuentan_amistosos;
  assert.equal(cuentan(), 'si');
  assert.equal(guardar({ cuentan_amistosos: 'no' }).ok, true);
  assert.deepEqual([cuentan(), hojas.Ajustes.length, hojas.Ajustes.at(-1)[0]], ['no', 9, 'cuentan_amistosos']);
  assert.equal(etapa(g, 'etapaAdmin', 'codigo-marcos').ajustes.cartas_resultado, 'si');
});

test('ningún admin escrito en el script: solo los permisos de Supabase', () => {
  const gs = readFileSync(new URL('../../apps-script/votos.gs', import.meta.url), 'utf8');
  assert.ok(!gs.includes('HUELLAS_ADMIN'));
  assert.ok(!/const HOJAS\b/.test(gs));
  for (const seccion of ['temporada', 'partidos', 'notificaciones']) assert.ok(gs.includes(`'${seccion}'`), seccion);
  assert.deepEqual(PERMISOS, ['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush']);
});
