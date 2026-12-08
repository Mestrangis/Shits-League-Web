// apps-script/votos.gs: la sección «Partidos» del portal (partidosAdmin, guardarPartido,
// borrarPartido, proponerFecha, quitarFecha), sobre una hoja de mentira. Nunca toca la de verdad.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearGas, fila, dia, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from './gas-falso.mjs';

const ADMIN = 'codigo-admin';
// Como en la hoja real: el amistoso como texto o como casilla (FALSE), nombres con espacios sueltos
const J16 = { numero: '16', fecha: '2026-07-24', local: 'Javi', goles_local: '2', visitante: 'Marcos', goles_visitante: '4',
  jugadores_local: 'Javi,Mateo,Nico,David,Pablín,Borja ', capitan_local: 'Javi', jugadores_visitante: 'Marcos,Jorge,Enzo,Pelayo,Puebla, Carlos ',
  capitan_visitante: 'Marcos', goleadores: 'Marcos:2,Carlos:1,Puebla:1,Mateo:1,Nico:1', asistentes: 'Marcos:1,David:1', mensaje: 'Se acabó',
  video_url: 'https://youtu.be/x', amistoso: 'FALSE', imagen_url: '', mvp: 'Marcos' };

function montar() {
  const g = crearGas({
    Jugadores: [CAB_JUGADORES, fila(CAB_JUGADORES, { nombre: 'Markis', alias: 'Marcos' }), fila(CAB_JUGADORES, { nombre: 'Nico', alias: 'Nicolás' })],
    Jornadas: [CAB_JORNADAS,
      fila(CAB_JORNADAS, { numero: '', fecha: '2024-07-02', local: 'Chads', goles_local: '10', visitante: 'Choppeds', goles_visitante: '9', amistoso: 'TRUE', jugadores_local: 'Nico', jugadores_visitante: 'Marcos' }),
      fila(CAB_JORNADAS, { ...J16, numero: '15', fecha: '2026-07-04', amistoso: 'FALSE' }),
      fila(CAB_JORNADAS, J16)],
    Votaciones: [CAB_VOTACIONES,
      fila(CAB_VOTACIONES, { id: '1', fecha: dia(20), hora: '18:00', lugar: 'Codema', jugadores_si: 'Nico, Marcos', jugadores_no: 'Hugo' }),
      fila(CAB_VOTACIONES, { id: '2', fecha: dia(-30), hora: '18:00', lugar: 'Codema' })],
    MVPs: [CAB_MVPS],
  }, { enCurso: '24-26' });
  g.fijarHuellaAdmin(ADMIN);
  g.fijarCuentas(['Marcos', 'Nicolás', 'Hugo', 'Enzo'].map((nombre, i) => ({ nombre, huella: String(i).repeat(64), foto: '' })));
  const pedir = (action, datos = {}) => g.votar({ action, codigo: ADMIN, temporada: '24-26', ...datos });
  return { g, pedir };
}

const partido = (d = {}) => ({
  amistoso: false, numero: 17, fecha: '2026-12-20', goles_local: 3, goles_visitante: 2, mensaje: 'Partidazo', video_url: '', imagen_url: '',
  local: { nombre: 'Verdes', capitan: 'Marcos', jugadores: [{ nombre: 'Marcos', goles: 2, asistencias: 1 }, { nombre: 'Nicolás', goles: 1, asistencias: 0 }] },
  visitante: { nombre: 'Negros', capitan: 'Hugo', jugadores: [{ nombre: 'Hugo', goles: 1, asistencias: 0 }, { nombre: 'Borja', goles: 1, asistencias: 1 }] },
  ...d,
});
const cabecera = g => g.hojas.Jornadas[0];
const comoObjeto = (g, f) => Object.fromEntries(cabecera(g).map((c, i) => [c, g.hojas.Jornadas[f - 1][i] ?? '']));

test('solo el admin: sin código o con el de otro, nada', () => {
  const { g } = montar();
  for (const action of ['partidosAdmin', 'guardarPartido', 'borrarPartido', 'proponerFecha', 'quitarFecha']) {
    assert.equal(g.votar({ action, temporada: '24-26' }).error, 'No tienes permiso para esto', action);
    assert.equal(g.votar({ action, temporada: '24-26', codigo: 'otro' }).error, 'No tienes permiso para esto', action);
  }
  assert.equal(g.hojas.Jornadas.length, 4);
});

test('partidosAdmin: los partidos, la jornada que toca y las fechas con su recuento', () => {
  const { pedir } = montar();
  const r = pedir('partidosAdmin');
  assert.equal(r.ok, true);
  assert.equal(r.siguienteNumero, 17, 'la siguiente a la 16; el amistoso no cuenta');
  assert.equal(r.jornadas.length, 3);
  assert.equal(r.jornadas[2].fila, 4);
  assert.equal(r.jornadas[2].mvp, 'Marcos');
  const v = r.votaciones.find(x => x.id === '1');
  assert.deepEqual(v.si, ['Nicolás', 'Marcos'], 'Nico de la hoja es la cuenta Nicolás');
  assert.deepEqual(v.no, ['Hugo']);
  assert.deepEqual(v.faltan, ['Enzo']);
  assert.equal(v.pasada, false);
  assert.equal(r.votaciones.find(x => x.id === '2').pasada, true);
});

test('otra temporada que no es la en curso: no se toca', () => {
  const { g } = montar();
  const r = g.votar({ action: 'partidosAdmin', codigo: ADMIN, temporada: '26-27' });
  assert.equal(r.ok, false);
});

test('vista previa: la fila exacta, sin escribir nada', () => {
  const { g, pedir } = montar();
  const r = pedir('guardarPartido', { partido: partido() });
  assert.equal(r.ok, true, r.error);
  assert.equal(g.hojas.Jornadas.length, 4, 'no escribe');
  assert.deepEqual(r.cabecera, CAB_JORNADAS);
  const o = Object.fromEntries(r.cabecera.map((c, i) => [c, r.fila[i]]));
  assert.deepEqual(o, {
    numero: '17', fecha: '2026-12-20', local: 'Verdes', goles_local: '3', visitante: 'Negros', goles_visitante: '2',
    jugadores_local: 'Marcos,Nicolás', capitan_local: 'Marcos', jugadores_visitante: 'Hugo,Borja', capitan_visitante: 'Hugo',
    goleadores: 'Marcos:2,Nicolás:1,Hugo:1,Borja:1', asistentes: 'Marcos:1,Borja:1', mensaje: 'Partidazo', video_url: '',
    amistoso: 'FALSE', imagen_url: '', mvp: '',
  });
  assert.ok(r.avisos.some(a => a.includes('suman 2 y su resultado es 2') === false));
  assert.ok(r.avisos.some(a => a.includes('votación del MVP')), 'avisa de las notificaciones');
});

test('guardar: una fila nueva al final, fecha y nombres como texto, números como números', () => {
  const { g, pedir } = montar();
  const r = pedir('guardarPartido', { partido: partido(), guardar: true });
  assert.equal(r.ok, true, r.error);
  assert.equal(g.hojas.Jornadas.length, 5);
  const o = comoObjeto(g, 5);
  assert.equal(o.fecha, '2026-12-20');
  assert.equal(o.jugadores_local, 'Marcos,Nicolás');
  assert.equal(o.goleadores, 'Marcos:2,Nicolás:1,Hugo:1,Borja:1');
  assert.equal(o.amistoso, 'FALSE');
  const col = c => CAB_JORNADAS.indexOf(c) + 1;
  assert.equal(g.formatos[`Jornadas!5,${col('fecha')}`], '@', 'la fecha, como texto');
  assert.equal(g.formatos[`Jornadas!5,${col('amistoso')}`], '@');
  assert.equal(g.formatos[`Jornadas!5,${col('goles_local')}`], undefined, 'los goles, número');
  assert.equal(g.formatos[`Jornadas!5,${col('mvp')}`], undefined, 'el mvp no se toca');
  // Y con lo que acaba de escribir, la siguiente jornada es la 18
  assert.equal(pedir('partidosAdmin').siguienteNumero, 18);
});

test('amistoso: sin número de jornada y TRUE', () => {
  const { g, pedir } = montar();
  const r = pedir('guardarPartido', { partido: partido({ amistoso: true, numero: 99 }), guardar: true });
  assert.equal(r.ok, true, r.error);
  const o = comoObjeto(g, 5);
  assert.equal(o.numero, '');
  assert.equal(o.amistoso, 'TRUE');
});

test('lo que no cuadra no se guarda', () => {
  const { g, pedir } = montar();
  const mal = [
    [partido({ fecha: '2026-02-30' }), 'Falta la fecha'],
    [partido({ fecha: '2026-07-24' }), 'Ya hay un partido apuntado el 2026-07-24'],
    [partido({ numero: 16 }), 'Ya hay una Jornada 16'],
    [partido({ numero: '' }), 'Falta el número de jornada'],
    [partido({ goles_local: '' }), 'Falta el resultado de los Verdes'],
    [partido({ visitante: { jugadores: [] } }), 'Faltan los jugadores de los Negros'],
    [partido({ visitante: { jugadores: [{ nombre: 'marcos' }] } }), 'marcos está apuntado dos veces'],
    [partido({ local: { capitan: 'Hugo', jugadores: [{ nombre: 'Marcos' }] } }), 'no juega con ellos'],
    [partido({ video_url: 'javascript:alert(1)' }), 'vídeo'],
    [partido({ local: { jugadores: [{ nombre: 'Marcos', goles: -1 }] } }), 'no son un número'],
  ];
  for (const [p, error] of mal) {
    const r = pedir('guardarPartido', { partido: p, guardar: true });
    assert.equal(r.ok, false, error);
    assert.ok(r.error.includes(error), `${r.error} ≠ ${error}`);
  }
  assert.equal(g.hojas.Jornadas.length, 4);
});

test('los nombres no rompen el formato: sin comas, dos puntos ni fórmulas', () => {
  const { g, pedir } = montar();
  const p = partido({ mensaje: '=HYPERLINK("x")', visitante: { jugadores: [{ nombre: 'Pe,pe:3', goles: 2 }, { nombre: '=1+1' }] }, goles_visitante: 2 });
  assert.equal(pedir('guardarPartido', { partido: p, guardar: true }).ok, true);
  const o = comoObjeto(g, 5);
  assert.equal(o.jugadores_visitante, 'Pe pe 3,1+1');
  assert.equal(o.goleadores, 'Marcos:2,Nicolás:1,Pe pe 3:2');
  assert.equal(o.mensaje, 'HYPERLINK("x")');
  assert.equal(o.local, 'Verdes');
  assert.equal(o.visitante, 'Negros', 'sin nombre de equipo ni capitán: Negros');
});

test('editar: cambia esa fila y deja el mvp; si la hoja ha cambiado, no', () => {
  const { g, pedir } = montar();
  const antes = { fecha: '2026-07-24', numero: '16' };
  const p = partido({ numero: 16, fecha: '2026-07-24' });
  assert.equal(pedir('guardarPartido', { partido: p, fila: 4, antes: { fecha: '2026-07-24', numero: '15' }, guardar: true }).ok, false);
  const ver = pedir('guardarPartido', { partido: p, fila: 4, antes });
  assert.equal(ver.ok, true, ver.error);
  assert.equal(ver.fila[CAB_JORNADAS.indexOf('mvp')], 'Marcos', 'la vista previa enseña el mvp que se queda');
  assert.ok(!ver.avisos.some(a => a.includes('MVP')), 'misma fecha: no hay aviso nuevo');
  assert.equal(pedir('guardarPartido', { partido: p, fila: 4, antes, guardar: true }).ok, true);
  assert.equal(g.hojas.Jornadas.length, 4);
  const o = comoObjeto(g, 4);
  assert.equal(o.goles_local, '3');
  assert.equal(o.mvp, 'Marcos');
});

test('borrar: solo si la fila sigue siendo la que se vio', () => {
  const { g, pedir } = montar();
  assert.equal(pedir('borrarPartido', { fila: 4, antes: { fecha: '2026-07-04', numero: '15' } }).ok, false);
  assert.equal(pedir('borrarPartido', { fila: 4, antes: { fecha: '2026-07-24', numero: '16' } }).ok, true);
  assert.equal(g.hojas.Jornadas.length, 3);
  assert.equal(g.hojas.Jornadas[2][1], '2026-07-04');
});

test('proponer una fecha: id nuevo, fecha y hora como texto; quitarla; el id no se reutiliza', () => {
  const { g, pedir } = montar();
  const f = dia(10);
  assert.equal(pedir('proponerFecha', { fecha: dia(-1) }).error, 'Esa fecha ya ha pasado');
  assert.equal(pedir('proponerFecha', { fecha: f, hora: '25:00' }).error, 'La hora tiene que ser HH:MM');
  const r = pedir('proponerFecha', { fecha: f, hora: '19:30', lugar: 'Codema' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.id, 3);
  assert.deepEqual(g.hojas.Votaciones[3].slice(0, 4), ['3', f, '19:30', 'Codema']);
  assert.equal(g.formatos['Votaciones!4,2'], '@');
  assert.equal(g.formatos['Votaciones!4,3'], '@');
  assert.equal(pedir('proponerFecha', { fecha: f, hora: '19:30' }).error, 'Esa fecha ya está propuesta');
  assert.equal(pedir('quitarFecha', { fila: 4, id: '2' }).ok, false, 'otro id en esa fila: no');
  assert.equal(pedir('quitarFecha', { fila: 4, id: '3' }).ok, true);
  assert.equal(g.hojas.Votaciones.length, 3);
  assert.equal(pedir('proponerFecha', { fecha: f }).id, 4, 'el 3 ya se usó: sus avisos y votos no se mezclan');
});

test('con la fecha propuesta, la siguiente pasada de los avisos la anuncia (sin aviso aparte)', () => {
  const { g, pedir } = montar();
  g.avisos(Date.now());   // primera pasada: apunta lo que ya había
  const antes = g.envios.length;
  pedir('proponerFecha', { fecha: dia(12), hora: '18:00', lugar: 'Codema' });
  g.avisos(Date.now() + 60000);
  const nuevos = g.envios.slice(antes).map(e => e.contents?.es ?? e.contents?.en ?? '');
  assert.ok(nuevos.some(t => t.startsWith('Nueva votación de asistencia')), nuevos.join(' | '));
});
