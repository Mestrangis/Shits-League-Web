// js/llamas.js: el estado del fuego según los días, su línea, qué pestañas y qué partido salen, y
// los ajustes de la etapa. Y qué se ve en la 24/26 antes y después de pasar a En llamas.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const raiz = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
function cargar({ enCurso = '00-01', season = enCurso } = {}) {
  const nodo = () => ({ addEventListener() {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false }, dataset: {} });
  const almacen = new Map([['SL_TEMPORADA_EN_CURSO', enCurso]]);
  const ctx = vm.createContext({
    console, Intl, setTimeout, clearTimeout, setInterval, clearInterval, URLSearchParams,
    localStorage: { getItem: k => almacen.get(k) ?? null, setItem: (k, v) => almacen.set(k, String(v)), removeItem: k => almacen.delete(k), key: i => [...almacen.keys()][i], get length() { return almacen.size; } },
    document: { addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, body: nodo(), visibilityState: 'visible' },
    window: { matchMedia: () => ({ matches: false }), addEventListener() {} }, navigator: {},
    location: { hash: '' }, history: { replaceState() {} },
  });
  for (const f of ['ajustes.js', 'js/lector-ajustes.js', 'js/cuentas.js', 'js/temporadas.js', 'js/ui.js', 'js/sheets.js', 'js/session.js', 'js/votacion.js', 'js/mvp.js', 'js/inicio.js', 'js/paginas.js', 'js/llamas.js', 'js/app.js']) vm.runInContext(raiz(f), ctx);
  vm.runInContext(`STATE.season = '${season}'; var rushAccesoGuardado = () => null;`, ctx);
  return { ev: c => vm.runInContext(c, ctx), poner(d) { ctx.__d = d; vm.runInContext('Object.assign(STATE, __d)', ctx); } };
}
const HOY = '2026-12-23';
const estado = (a, d) => a.ev(`(() => { const e = estadoLlamas(${JSON.stringify({ proximos: [], jugados: [], sinResultado: [], ...d })}, '${HOY}'); return e.llama + '|' + lineaLlamas(e); })()`);
const f = fecha => [{ fecha }];

test('el estado y su línea, según los días hasta el partido más cercano, jugado o por jugar', () => {
  const a = cargar();
  for (const [d, sale] of [
    [{ proximos: f('2026-12-27') }, 'arde|Arde. El domingo se juega.'],
    [{ proximos: f('2026-12-23') }, 'arde|Arde. Hoy se juega.'],
    [{ proximos: f('2026-12-24') }, 'arde|Arde. Mañana se juega.'],
    [{ proximos: f('2027-01-02') }, 'arde|Arde. Faltan 10 días para jugar.'],
    [{ proximos: f('2027-01-03') }, 'apaga|Se apaga. Faltan 11 días para jugar.'],
    [{ jugados: f('2026-12-13') }, 'arde|Arde. Se jugó hace 10 días.'],
    [{ jugados: f('2026-12-05') }, 'apaga|Se apaga. 18 días sin jugar.'],
    [{ jugados: f('2026-11-23') }, 'apaga|Se apaga. 30 días sin jugar.'],
    [{ jugados: f('2026-11-08') }, 'brasas|Quedan brasas. 45 días sin jugar.'],
    [{ jugados: f('2026-11-08'), proximos: f('2026-12-27') }, 'arde|Arde. El domingo se juega.'],
    [{ jugados: f('2026-12-21'), proximos: f('2026-12-25') }, 'arde|Arde. El viernes se juega.'],
    [{ jugados: f('2026-12-21'), proximos: f('2026-12-26') }, 'arde|Arde. Se jugó el lunes.'],
    [{ sinResultado: f('2026-12-22') }, 'arde|Arde. Se jugó ayer.'],
    [{}, 'brasas|Quedan brasas.'],
  ]) assert.equal(estado(a, d), sale, JSON.stringify(d));
});

test('ajustes de la etapa: lo escrito en la hoja, y lo que falta o no vale, por defecto', () => {
  const a = cargar();
  const leer = filas => a.ev(`JSON.stringify(leerAjustesEtapa(${JSON.stringify(filas)}))`);
  assert.deepEqual(JSON.parse(leer([])), { frase: '', dias_arde: 10, dias_apaga: 30, ver_clasificacion: false, ver_goleadores: false, ver_asistentes: false, ver_mvp: false });
  const r = JSON.parse(leer([{ clave: 'Frase ', valor: ' Hola ' }, { clave: 'dias_arde', valor: 'x' }, { clave: 'dias_apaga', valor: '20' }, { clave: 'ver_mvp', valor: 'Sí' }, { clave: 'ver_goleadores', valor: 'no' }]));
  assert.deepEqual([r.frase, r.dias_arde, r.dias_apaga, r.ver_mvp, r.ver_goleadores], ['Hola', 10, 20, true, false]);
});

test('las pestañas: Inicio, Resumen y Plantilla, más las encendidas en el portal', () => {
  const a = cargar();
  assert.equal(a.ev('ordenTabs().join()'), 'inicio,resumen,plantilla');
  a.poner({ ajustesEtapa: [{ clave: 'ver_mvp', valor: 'si' }, { clave: 'ver_clasificacion', valor: 'si' }] });
  assert.equal(a.ev('ordenTabs().join()'), 'inicio,resumen,clasificacion,mvp,plantilla');
});

test('la 24/26: antes, con Partidos; de archivo, todo su historial y nada que votar', () => {
  const antes = cargar({ enCurso: '24-26' });
  antes.poner({ votaciones: [{ id: '1', fecha: '2099-12-27', si: [], no: [] }] });
  assert.ok(antes.ev('ordenTabs().join()').includes('votacion'), antes.ev('ordenTabs().join()'));
  const a = cargar({ enCurso: '00-01', season: '24-26' });
  assert.equal(a.ev('ordenTabs().join()'), 'inicio,resumen,clasificacion,goleadores,asistentes,mvp,plantilla');
  assert.equal(a.ev('tabPorDefecto()'), 'inicio');
  assert.equal(a.ev(`conCalendario(temporadaPorId('24-26'))`), false);
});

test('próximos, jugados y jugados sin resultado', () => {
  const a = cargar();
  a.poner({
    proximosPartidos: [
      { titulo: 'Pasado con resultado', fecha: '2026-12-06T16:00:00+01:00', fin: '2026-12-06T18:00:00+01:00' },
      { titulo: 'Recién jugado', fecha: '2026-12-20T16:00:00+01:00', fin: '2026-12-20T18:00:00+01:00' },
      { titulo: 'En marcha', fecha: '2026-12-23T16:00:00+01:00', fin: '2026-12-23T18:00:00+01:00' },
      { titulo: 'El siguiente', fecha: '2026-12-27T16:00:00+01:00', fin: '2026-12-27T18:00:00+01:00' },
    ],
    jornadas: [{ fecha: '2026-12-06', con_resultado: true }, { fecha: '2026-12-24', con_resultado: false }],
  });
  const r = JSON.parse(a.ev(`JSON.stringify(partidosLlamas(Date.parse('2026-12-23T17:00:00+01:00')))`));
  assert.deepEqual(r.proximos.map(p => p.titulo), ['En marcha', 'El siguiente']);
  assert.deepEqual(r.sinResultado.map(p => p.titulo), ['Recién jugado']);
  assert.deepEqual(r.jugados.map(p => p.fecha), ['2026-12-06']);
});

test('Rush se abre a todos solo si la temporada tiene rush: true (portal)', () => {
  assert.match(raiz('js/admin.js'), /rush_publico: t\.rush === true/);
  const a = cargar();
  assert.equal(a.ev(`TEMPORADAS.filter(t => t.rush === true).map(t => t.id).join()`), '26-27');
});
