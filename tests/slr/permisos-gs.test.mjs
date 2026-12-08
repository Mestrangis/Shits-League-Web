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
  const web = vm.runInNewContext(`${texto}\n;AJUSTES.temporadas.filter(t => typeof t.hoja === 'string').map(t => t.id).sort()`);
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

test('ningún admin escrito en el script: solo los permisos de Supabase', () => {
  const gs = readFileSync(new URL('../../apps-script/votos.gs', import.meta.url), 'utf8');
  assert.ok(!gs.includes('HUELLAS_ADMIN'));
  assert.ok(!/const HOJAS\b/.test(gs));
  for (const seccion of ['temporada', 'partidos', 'notificaciones']) assert.ok(gs.includes(`'${seccion}'`), seccion);
  assert.deepEqual(PERMISOS, ['temporada', 'partidos', 'usuarios', 'notificaciones', 'rush']);
});
