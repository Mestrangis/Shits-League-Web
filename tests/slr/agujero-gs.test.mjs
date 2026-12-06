// apps-script/votos.gs: la votación de la temporada «???» (Temporada 2). Un voto por cuenta y
// definitivo, el recuento anónimo solo para quien ya ha votado (o al cierre) y los nombres, solo el admin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearGas, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from './gas-falso.mjs';

function montar(fase = 'votacion') {
  const g = crearGas({ Jugadores: [CAB_JUGADORES], Jornadas: [CAB_JORNADAS], Votaciones: [CAB_VOTACIONES], MVPs: [CAB_MVPS] }, { enCurso: '24-26' });
  g.fijarAgujero({ fase, pregunta: '¿Temporada 2?' });
  g.fijarHuellaJugador('codigo-hugo', 'Hugo');
  g.fijarHuellaJugador('codigo-luis', 'Luis');
  g.fijarHuellaJugador('codigo-pelayo', 'Pelayo');
  g.fijarHuellaAdmin('codigo-marcos');
  return g;
}
const votar = (g, codigo, voto) => g.votar({ action: 'votarAgujero', codigo, voto });
const estado = (g, codigo) => g.votar({ action: 'agujeroEstado', codigo });

test('un voto por cuenta: el primero se queda y el segundo se rechaza', () => {
  const g = montar();
  const r = votar(g, 'codigo-hugo', true);
  assert.equal(r.ok, true);
  assert.deepEqual(r.recuento, { si: 1, no: 0, votantes: 1, total: 18 });
  const otra = votar(g, 'codigo-hugo', false);
  assert.equal(otra.ok, false);
  assert.equal(otra.yaVotado, true);
  assert.match(otra.error, /Ya has votado/);
  assert.equal(g.estado.propiedades['agv:Hugo'], 'si', 'sigue el primero');
  assert.equal(votar(g, '  CODIGO-HUGO ', true).ok, false, 'el mismo código escrito de otra forma, también');
});

test('sin sesión, con un código que no es de nadie o fuera de la votación, no se vota', () => {
  const g = montar();
  assert.equal(votar(g, '', true).ok, false);
  assert.equal(votar(g, 'inventado', true).ok, false);
  assert.equal(votar(g, 'codigo-hugo', 'si').ok, false, 'el voto tiene que ser sí o no');
  for (const fase of ['agujero', 'cerrada']) {
    g.fijarAgujero({ fase, pregunta: 'x' });
    assert.equal(votar(g, 'codigo-luis', true).ok, false, fase);
  }
  assert.equal(Object.keys(g.estado.propiedades).filter(k => k.startsWith('agv:')).length, 0);
});

test('el recuento, anónimo y solo para quien ya ha votado', () => {
  const g = montar();
  votar(g, 'codigo-hugo', true);
  votar(g, 'codigo-luis', false);
  const sinVotar = estado(g, 'codigo-pelayo');
  assert.deepEqual([sinVotar.voto, sinVotar.recuento, sinVotar.fase], [null, null, 'votacion'], 'sin votar no ve nada');
  assert.equal(estado(g, '').recuento, null, 'sin sesión tampoco');
  const hugo = estado(g, 'codigo-hugo');
  assert.equal(hugo.voto, true);
  assert.deepEqual(hugo.recuento, { si: 1, no: 1, votantes: 2, total: 18 });
  assert.ok(!JSON.stringify(hugo).includes('Luis'), 'sin nombres');
});

test('al cierre, todos ven el recuento anónimo; los nombres, solo el admin', () => {
  const g = montar();
  votar(g, 'codigo-hugo', true);
  votar(g, 'codigo-luis', true);
  votar(g, 'codigo-pelayo', false);
  g.fijarAgujero({ fase: 'cerrada', pregunta: '¿Temporada 2?' });
  const sinSesion = estado(g, '');
  assert.deepEqual(sinSesion.recuento, { si: 2, no: 1, votantes: 3, total: 18 });
  assert.ok(!/Hugo|Luis|Pelayo/.test(JSON.stringify(sinSesion)));
  assert.equal(g.votar({ action: 'agujeroRecuento', codigo: 'codigo-hugo' }).ok, false, 'un jugador no ve los nombres');
  const admin = g.votar({ action: 'agujeroRecuento', codigo: 'codigo-marcos' });
  assert.deepEqual([admin.si, admin.no], [['Hugo', 'Luis'], ['Pelayo']]);
  assert.equal(admin.faltan.length, 15);
});
