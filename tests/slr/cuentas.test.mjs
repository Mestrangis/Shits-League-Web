// Las cuentas desde Supabase: js/cuentas.js (el login de la web) y cuentasLiga() en apps-script/votos.gs.
// Lo importante: una lista mala nunca deja a nadie sin poder entrar, y sin conexión sigue el login.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { crearGas, CAB_JUGADORES, CAB_JORNADAS, CAB_VOTACIONES, CAB_MVPS } from './gas-falso.mjs';

const raiz = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const sha = t => createHash('sha256').update(t).digest('hex');
const ZETA = { nombre: 'Zeta', huella: sha('codigo-zeta'), foto: 'https://x/zeta.jpg' };

// La web: lector-ajustes.js + temporadas.js (SUPABASE_PUBLICO) + cuentas.js, con un localStorage y un fetch de mentira
function web({ guardada = null, responde = null } = {}) {
  const almacen = new Map(guardada ? [['SL_CUENTAS', JSON.stringify(guardada)]] : []);
  const ctx = vm.createContext({
    console: { warn() {}, error() {} },
    localStorage: { getItem: k => almacen.get(k) ?? null, setItem: (k, v) => almacen.set(k, String(v)), removeItem: k => almacen.delete(k) },
    fetch: async () => {
      if (responde instanceof Error) throw responde;
      return { ok: true, json: async () => responde };
    },
    AbortController, setTimeout, clearTimeout,
  });
  for (const f of ['ajustes.js', 'js/lector-ajustes.js', 'js/temporadas.js', 'js/cuentas.js']) vm.runInContext(raiz(f), ctx);
  return { almacen, ev: c => vm.runInContext(c, ctx), pedir: () => vm.runInContext('pedirCuentas()', ctx) };
}
const entra = (w, codigo) => w.ev(`JUGADORES_CODIGOS[${JSON.stringify(sha(codigo))}] ?? null`);

test('sin nada guardado ni conexión: las 18 de siempre', async () => {
  const w = web({ responde: new Error('sin red') });
  assert.equal(w.ev('Object.keys(JUGADORES_CODIGOS).length'), 18);
  assert.equal(await w.pedir(), null);
  assert.equal(w.ev('Object.keys(JUGADORES_CODIGOS).length'), 18, 'sin red no se toca nada');
  assert.ok(w.ev('Object.values(JUGADORES_CODIGOS)').includes('Marcos'));
});

test('la lista del servidor se aplica, se guarda y vale sin conexión la próxima vez', async () => {
  const lista = [{ nombre: 'Marcos', huella: sha('codigo-marcos'), foto: '' }, ZETA];
  const w = web({ responde: lista });
  assert.deepEqual(await w.pedir(), lista);
  assert.equal(entra(w, 'codigo-zeta'), 'Zeta');
  assert.equal(w.ev("JUGADORES_FOTOS.Zeta"), 'https://x/zeta.jpg');
  assert.equal(w.ev('Object.keys(JUGADORES_CODIGOS).length'), 2, 'las que ya no están, fuera');
  // Otra apertura, sin conexión: la guardada, desde el primer momento
  const otra = web({ guardada: JSON.parse(w.almacen.get('SL_CUENTAS')), responde: new Error('sin red') });
  assert.equal(entra(otra, 'codigo-zeta'), 'Zeta');
});

for (const [que, mala] of [
  ['vacía', []], ['sin huella', [{ nombre: 'X' }]], ['una huella rara', [{ nombre: 'X', huella: 'abc' }]],
  ['un error del servidor', { message: 'error' }], ['nada', null],
]) {
  test(`una lista ${que} no se aplica: el login sigue con la de antes`, async () => {
    const w = web({ responde: mala });
    assert.equal(await w.pedir(), null);
    assert.equal(w.ev('Object.keys(JUGADORES_CODIGOS).length'), 18);
    assert.equal(w.almacen.has('SL_CUENTAS'), false, 'ni se guarda');
  });
}

test('una lista guardada estropeada se ignora', () => {
  const w = web({ guardada: [{ nombre: 'X', huella: 'mal' }] });
  assert.equal(w.ev('Object.keys(JUGADORES_CODIGOS).length'), 18);
});

/* ── El Apps Script ── */
function script() {
  const g = crearGas({ Jugadores: [CAB_JUGADORES], Jornadas: [CAB_JORNADAS], Votaciones: [CAB_VOTACIONES], MVPs: [CAB_MVPS] }, { enCurso: '24-26' });
  g.fijarAgujero({ fase: 'votacion', pregunta: 'x' });
  g.fijarHuellaAdmin('codigo-marcos');
  return g;
}

test('el script usa las cuentas de Supabase: una cuenta nueva puede votar y cuenta en el total', () => {
  const g = script();
  g.fijarCuentas([{ nombre: 'Marcos', huella: sha('codigo-marcos'), foto: '' }, ZETA]);
  const r = g.votar({ action: 'votarAgujero', codigo: 'codigo-zeta', voto: true });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.recuento, { si: 1, no: 0, votantes: 1, total: 2 });
  assert.deepEqual(g.votar({ action: 'agujeroRecuento', codigo: 'codigo-marcos' }).faltan, ['Marcos']);
});

test('sin respuesta de Supabase, o con una lista rara, el script sigue con sus cuentas de siempre', () => {
  for (const cuentas of [null, [], [{ nombre: 'X', huella: 'mal' }]]) {
    const g = script();
    g.fijarCuentas(cuentas);
    g.fijarHuellaJugador('codigo-hugo', 'Hugo');
    assert.equal(g.votar({ action: 'votarAgujero', codigo: 'codigo-hugo', voto: false }).recuento.total, 18, JSON.stringify(cuentas));
    assert.equal(g.votar({ action: 'votarAgujero', codigo: 'codigo-zeta', voto: true }).ok, false);
  }
});
