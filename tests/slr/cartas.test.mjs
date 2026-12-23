// El editor de cartas del portal: lo que el Apps Script deja escribir en Jugadores (guardarCarta), lo que
// comprueba la Edge Function y qué cartas se marcan como distintas de la hoja (js/admin-cartas.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { crearGas, fila, CAB_JUGADORES, CAB_JORNADAS } from './gas-falso.mjs';

const raiz = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const ALMACEN = 'https://vtqhefwspnqsjskqkxqg.supabase.co/storage/v1/object/public/cartas/';
const CAPAS = 'assets/jugadores/llamas/capas/';
const VIEJA = 'assets/jugadores/llamas/marcos.webp';
const datos = d => ({ nombre: 'Marcos', media: '75', pos: 'mc', bandera: 'es', foto: `${CAPAS}foto-marcos.webp`, caja: [422.61, 70.1, 200.9, 281.2], ...d });

function montar(enCurso = '00-01') {
  const J = d => fila(CAB_JUGADORES, d);
  const hojas = { Jugadores: [[...CAB_JUGADORES], J({ nombre: 'Marcos', rating: '0', pos: 'MC', carta_url: VIEJA, alias: 'Markis' }), J({ nombre: 'Nuevo', alias: 'Nu' })], Jornadas: [CAB_JORNADAS] };
  const g = crearGas({ Jugadores: [[...CAB_JUGADORES]] }, { otra: { id: 'hoja-llamas', hojas }, enCurso,
    ajustes: `var AJUSTES = {\n  temporadas: [\n    { id: '26-27', nombre: '???', hoja: '' },\n    { id: '00-01', nombre: 'En llamas', hoja: 'hoja-llamas', tema: 'llamas' },\n    { id: '24-26', nombre: 'Temporada 24/26', hoja: 'hoja-principal' },\n  ],\n};\n` });
  g.fijarHuellaAdmin('codigo-marcos', ['temporada']);
  g.fijarHuellaAdmin('codigo-ana', ['partidos'], 'Ana');
  const pide = (action, d = {}, codigo = 'codigo-marcos') => g.votar({ action, codigo, temporada: '00-01', ...d });
  const guardar = (d = {}, codigo) => pide('guardarCarta', { jugador: 'Marcos', antes: VIEJA, carta_url: `${ALMACEN}llamas/marcos-1.webp`, datos: datos(), ...d }, codigo);
  return { g, hojas, pide, guardar };
}

test('guardar una carta: su fila, con carta_datos creada, y ni el nombre ni el alias ni los demás cambian', () => {
  const { hojas, pide, guardar } = montar();
  const r = guardar({ datos: datos({ nombre: 'El Jefe' }) });
  assert.equal(r.ok, true, r.error);
  const [cab, marcos, nuevo] = hojas.Jugadores;
  assert.deepEqual([...cab], [...CAB_JUGADORES, 'carta_datos']);
  assert.deepEqual(marcos.slice(0, 6), ['Marcos', '75', 'MC', '', `${ALMACEN}llamas/marcos-1.webp`, 'Markis']);
  assert.deepEqual(JSON.parse(marcos[6]), { nombre: 'El Jefe', media: '75', pos: 'MC', bandera: 'es', foto: `${CAPAS}foto-marcos.webp`, caja: [422.6, 70.1, 200.9, 281.2], carta: `${ALMACEN}llamas/marcos-1.webp` });
  assert.equal(nuevo.filter(Boolean).join(), 'Nuevo,Nu');
  // Otra vez, con la columna ya hecha; y a uno que no tenía carta
  assert.equal(guardar({ antes: `${ALMACEN}llamas/marcos-1.webp`, carta_url: `${ALMACEN}llamas/marcos-2.webp` }).ok, true);
  assert.equal(guardar({ jugador: 'Nuevo', antes: '', carta_url: `${ALMACEN}llamas/nuevo-1.webp`, datos: datos({ foto: `${ALMACEN}llamas/nuevo-foto-1.webp` }) }).ok, true);
  assert.equal(hojas.Jugadores[0].length, 7, 'la columna, una sola vez');
  assert.deepEqual(pide('cartasAdmin').jugadores.map(j => [j.nombre, j.rating, j.carta_url.slice(ALMACEN.length)]), [['Marcos', '75', 'llamas/marcos-2.webp'], ['Nuevo', '75', 'llamas/nuevo-1.webp']]);
});

test('sin permiso, con datos que no valen o con la hoja cambiada no se escribe nada', () => {
  const { g, hojas, pide, guardar } = montar();
  const antes = JSON.stringify(hojas);
  assert.match(guardar({}, 'codigo-ana').error, /permiso/);
  assert.match(pide('cartasAdmin', {}, 'codigo-ana').error, /permiso/);
  for (const [d, que] of [
    [{ carta_url: 'https://otro.com/x.webp' }, /dirección/], [{ carta_url: `${ALMACEN}llamas/x".webp` }, /dirección/],
    [{ antes: 'otra.webp' }, /ha cambiado/], [{ jugador: 'Nadie' }, /ya no está/],
    ...[{ media: '100' }, { media: '' }, { pos: 'MCDX' }, { bandera: '../x' }, { nombre: ' ' }, { foto: 'https://otro.com/x.webp' }, { foto: '' }, { caja: [1, 2, 3] }, { caja: [1, 2, 0, 4] }, { caja: [1, 2, 'x', 4] }]
      .map(x => [{ datos: datos(x) }, /datos de la carta/]),
  ]) assert.match(guardar(d).error ?? 'SE HA GUARDADO', que, JSON.stringify(d));
  assert.equal(JSON.stringify(hojas), antes);
  // La de una temporada normal, nunca
  assert.ok(guardar({ temporada: '24-26' }).error);
  assert.equal(g.hojas.Jugadores.length, 1);
  assert.equal(JSON.stringify(hojas), antes);
});

test('si la hoja falla a medias, queda la carta de antes', () => {
  const { g, hojas, guardar } = montar();
  g.estado.fallarHoja = true;
  assert.match(guardar().error, /escribir en la hoja/);
  assert.deepEqual(hojas.Jugadores[1].slice(0, 6), ['Marcos', '0', 'MC', '', VIEJA, 'Markis']);
  assert.equal(hojas.Jugadores[1][6], '');
});

test('el portal: datos de cada carta, y cuáles no coinciden con la hoja', () => {
  const ctx = vm.createContext({ console, document: {}, window: {}, etapaConTema: () => ({ tema: 'llamas' }) });
  for (const f of ['js/carta.js', 'js/admin-cartas.js']) vm.runInContext(raiz(f), ctx);
  const originales = JSON.parse(raiz(`${CAPAS}cartas.json`));
  ctx.__o = originales;
  vm.runInContext('cartas.originales = __o', ctx);
  const ev = (f, j) => { ctx.__j = { nombre: 'X', rating: '0', pos: '', carta_url: '', carta_datos: '', ...j }; return JSON.parse(vm.runInContext(`JSON.stringify(${f}(__j))`, ctx)); };
  assert.equal(originales.length, 18);
  for (const o of originales) {
    const j = { rating: '0', pos: o.pos, carta_url: `assets/jugadores/llamas/${o.id}.webp` };
    assert.equal(ev('noCoincide', j), false, o.id);
    assert.equal(ev('paraEditar', j).media, '00');
  }
  const m = { nombre: 'Marcos', pos: 'MC', carta_url: VIEJA };
  assert.equal(ev('noCoincide', { ...m, rating: '80' }), true);
  assert.equal(ev('noCoincide', { ...m, pos: 'DC' }), true);
  assert.deepEqual([ev('paraEditar', { ...m, rating: '80', pos: 'DC' }).media, ev('paraEditar', { ...m, rating: '80', pos: 'DC' }).pos], ['80', 'DC'], 'manda la hoja');
  // Sus datos son de otra imagen (se cambió carta_url a mano): no valen
  const suyos = JSON.stringify({ ...datos(), carta: `${ALMACEN}a.webp` });
  assert.equal(ev('datosDeCarta', { carta_url: `${ALMACEN}a.webp`, carta_datos: suyos }).media, '75');
  assert.equal(ev('datosDeCarta', { carta_url: 'https://res.cloudinary.com/x.png', carta_datos: suyos }), null);
  assert.deepEqual([ev('noCoincide', { carta_url: '' }), ev('paraEditar', { nombre: 'Nuevo' }).foto], [false, '']);
});

test('las capas están todas, las banderas con su licencia y la letra no está en el repo', () => {
  const hay = new Set(readdirSync(new URL(`../../${CAPAS}`, import.meta.url)));
  const ctx = vm.createContext({ document: {}, window: {} });
  for (const f of ['js/carta.js', 'js/admin-cartas.js']) vm.runInContext(raiz(f), ctx);
  const [propias, otras] = ['BANDERAS_PROPIAS', 'BANDERAS_OTRAS'].map(n => vm.runInContext(n, ctx));
  for (const f of ['fondo.webp', 'marco.webp', 'escudo.webp', 'LICENCIA-flag-icons.txt', ...propias.map(b => `bandera-${b}.png`), ...otras.map(b => `bandera-${b}.svg`),
    ...JSON.parse(raiz(`${CAPAS}cartas.json`)).map(o => `foto-${o.id}.webp`)]) assert.ok(hay.has(f), f);
  assert.ok(![...hay].some(f => /\.(ttf|otf|woff2?)$/.test(f)));
});
