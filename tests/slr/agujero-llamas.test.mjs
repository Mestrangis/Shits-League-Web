// El agujero de «???» con En llamas en curso: qué botones salen en cada caso, que «Ir a En llamas»
// acaba en el Inicio de En llamas, y quién ve «Volver a ver la entrada» en Inicio.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const raiz = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const RECUENTO = { si: 9, no: 4, votantes: 13, total: 18 };
function cargar({ enCurso = '00-01', season = enCurso, fase = 'cerrada', recuento = RECUENTO, permisos = [] } = {}) {
  const nodo = () => ({ addEventListener() {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, dataset: {}, style: {} });
  const almacen = new Map([['SL_TEMPORADA_EN_CURSO', enCurso], ['SL_AGUJERO', JSON.stringify({ fase, recuento })]]);
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams,
    localStorage: { getItem: k => almacen.get(k) ?? null, setItem: (k, v) => almacen.set(k, String(v)), removeItem: k => almacen.delete(k) },
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, body: nodo() },
    window: { matchMedia: () => ({ matches: false }), addEventListener() {} }, location: { hash: '#agujero' }, history: { replaceState() {} },
    STATE: { season, activeTab: 'resumen', jornadas: [], proximosPartidos: [], votaciones: [] },
    escaparApp: s => String(s), getSessionPlayer: () => 'Marcos', rushAccesoGuardado: () => false, votacionesFuturas: () => [],
    tienePermiso: p => permisos.includes(p),
  });
  for (const f of ['ajustes.js', 'js/lector-ajustes.js', 'js/temporadas.js', 'js/llamas.js', 'js/agujero-app.js']) vm.runInContext(raiz(f), ctx);
  return { ctx, ev: c => vm.runInContext(c, ctx) };
}
// Lo que se le pide al agujero: los dos botones, el resultado y la vuelta
const que = (a, ver = false) => JSON.parse(a.ev(`agujeroVista = { verResultado: ${ver} };
  (o => JSON.stringify([o.fase, o.llamas, !!o.resultadoHtml, o.volver]))(opcionesAgujero({ htmlResultados: () => '<p>' }))`));

test('En llamas en curso y votación cerrada: los dos botones, y el resultado con vuelta', () => {
  assert.deepEqual(que(cargar()), ['cerrada', 'En llamas', false, false]);
  assert.deepEqual(que(cargar(), true), ['cerrada', '', true, true]);
  assert.deepEqual(que(cargar({ recuento: null }), true), ['cerrada', '', true, true], 'sin recuento aún: «Cargando», también con vuelta');
});

test('en los demás casos, el agujero de siempre', () => {
  assert.deepEqual(que(cargar({ fase: 'votacion' })), ['votacion', '', false, false], 'votación abierta');
  assert.deepEqual(que(cargar({ fase: 'agujero' })), ['agujero', '', false, false]);
  assert.deepEqual(que(cargar({ enCurso: '24-26' })), ['cerrada', '', true, false], 'En llamas sin activar: el resultado directo');
  assert.deepEqual(que(cargar({ enCurso: '24-26', season: '00-01', permisos: ['temporada'] })), ['cerrada', '', true, false], 'tampoco mirándola el admin');
  const prueba = cargar();
  prueba.ev('agujeroPrueba = true');
  assert.deepEqual(que(prueba), ['votacion', '', false, false], 'modo prueba');
});

test('«Ir a En llamas»: empieza sola con ese mismo agujero y se acaba en el Inicio de En llamas, se venga de donde se venga', () => {
  for (const season of ['00-01', '24-26']) {
    const a = cargar({ season });
    const pasos = a.ctx.pasos = [];
    a.ctx.document.createElement = () => ({ className: '', isConnected: false, remove() { pasos.push('fuera la capa'); } });
    a.ctx.document.body.appendChild = e => { e.isConnected = true; };
    Object.assign(a.ctx, {
      pintarBannerAgujero() {}, switchSeason: id => { a.ctx.STATE.season = id; a.ctx.STATE.activeTab = 'resumen'; },
      switchTab: t => { a.ctx.STATE.activeTab = t; }, paginaDe: () => ({}),
      volver: null, control: { destruir() { pasos.push('destruido por el agujero'); } },
    });
    a.ev(`history.back = () => { location.hash = '#resumen'; alCambiarHistorial(); };
      var opciones; preparadaLl = { cosas: { soltar() {} }, t: { montarTransicion(capa, op) { opciones = op; return { empezar() { pasos.push('empieza'); }, destruir() {} }; } } };
      agujeroPedido = true; agujeroVista = { raiz: { es: 'el mismo' }, control, capa: { remove() { pasos.push('fuera el agujero'); } } };
      irAEnLlamas(); irAEnLlamas();`);
    assert.equal(a.ev('opciones.agujero.raiz.es + (opciones.agujero.control === control) + opciones.espera'), 'el mismotrue1500');
    assert.deepEqual([...pasos], ['empieza', 'fuera el agujero'], 'una sola vez, y el agujero no lo destruye nadie más');
    a.ev('opciones.alRevelar(); opciones.alAcabar();');
    assert.deepEqual([a.ctx.STATE.season, a.ctx.STATE.activeTab, a.ev('agujeroPedido'), a.ev('entradaLl')], ['00-01', 'inicio', false, null]);
  }
});

test('«Volver a ver la entrada» en Inicio: solo con el permiso de Temporada y antes de activarla', () => {
  const sale = o => cargar(o).ev('renderInicioLlamas()').includes('data-ll-entrada');
  assert.equal(sale({ enCurso: '24-26', season: '00-01', permisos: ['temporada'] }), true);
  assert.equal(sale({ enCurso: '24-26', season: '00-01', permisos: ['partidos'] }), false);
  assert.equal(sale({ permisos: ['temporada'] }), false, 'activada: tampoco el admin');
  assert.equal(sale({}), false);
});
