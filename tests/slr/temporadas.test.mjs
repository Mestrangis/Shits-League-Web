// js/temporadas.js: la configuración y qué es cada temporada según la que está en curso
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const raiz = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

// conHoja: En llamas con una hoja de prueba o sin ella, diga lo que diga ajustes.js
function cargar({ sesion = null, acceso = null, enCurso = null, permisos = [], conHoja = true } = {}) {
  const ctx = vm.createContext({
    console, localStorage: { getItem: k => (k === 'SL_TEMPORADA_EN_CURSO' ? enCurso : null), setItem() {} },
    getSessionPlayer: () => sesion, rushAccesoGuardado: () => acceso, tienePermiso: p => permisos.includes(p), STATE: { season: null },
  });
  for (const f of ['ajustes.js', 'js/lector-ajustes.js', 'js/temporadas.js']) vm.runInContext(raiz(f), ctx);
  vm.runInContext(`temporadaPorId('00-01').hoja = '${conHoja ? 'hoja-de-prueba' : ''}'`, ctx);
  return { ev: c => vm.runInContext(c, ctx) };
}
const modos = a => a.ev(`TEMPORADAS.map(t => t.id + ':' + modoTemporada(t)).join()`);
const selector = a => a.ev(`TEMPORADAS.filter(temporadaEnSelector).map(t => t.id).join()`);

test('la URL y la clave pública son las de js/slr/config.js', () => {
  const config = raiz('js/slr/config.js');
  const a = cargar();
  assert.ok(config.includes(a.ev('SUPABASE_PUBLICO.url')));
  assert.ok(config.includes(a.ev('SUPABASE_PUBLICO.key')));
  assert.ok(a.ev('SUPABASE_PUBLICO.key').startsWith('sb_publishable_'), 'solo la clave pública');
});

test('antes del pistoletazo: 24/26 en curso, 26/27 próxima', () => {
  assert.equal(modos(cargar()), '26-27:proxima,00-01:proxima,24-26:en_curso,23-24:imagenes');
});

test('después: 26/27 en curso, 24/26 archivo', () => {
  const a = cargar({ enCurso: '26-27' });
  assert.equal(modos(a), '26-27:en_curso,00-01:archivo,24-26:archivo,23-24:imagenes');
});

test('En llamas en curso: la 24/26 de archivo y la 26/27 sigue de «???» con su agujero; sin Rush para nadie más', () => {
  const a = cargar({ enCurso: '00-01', sesion: 'Hugo', acceso: false });
  assert.equal(modos(a), '26-27:proxima,00-01:en_curso,24-26:archivo,23-24:imagenes');
  assert.equal(selector(a), '26-27,00-01,24-26,23-24');
  assert.equal(a.ev('temporadaAgujero().id'), '26-27');
  assert.equal(a.ev('temporadaConRush()'), null);
  assert.equal(a.ev(`temporadaPorId('00-01').rush === true`), false);
  assert.equal(a.ev('temaEnCurso()'), 'llamas');
  assert.equal(a.ev(`TEMPORADAS.filter(conCalendario).map(t => t.id).join()`), '00-01', 'el calendario, solo en la que está en curso');
});

test('antes de activarla, En llamas solo la ve quien tiene el permiso de Temporada', () => {
  const ve = o => cargar(o).ev(`temporadaEnSelector(temporadaPorId('00-01')) + ':' + puedeAbrirTemporada(temporadaPorId('00-01'))`);
  assert.equal(ve({ sesion: 'Marcos', permisos: ['temporada'] }), 'true:true');
  for (const o of [{}, { sesion: 'Hugo', acceso: true }, { sesion: 'Ana', permisos: ['partidos'] }]) assert.equal(ve(o), 'false:false', JSON.stringify(o));
  assert.equal(ve({ sesion: 'Marcos', permisos: ['temporada'], conHoja: false }), 'false:false', 'sin hoja no hay nada que ver');
});

test('una temporada guardada que no existe no vale', () => {
  assert.equal(cargar({ enCurso: '99-00' }).ev('temporadaEnCursoId'), '24-26');
});

test('quién ve la próxima', () => {
  assert.equal(selector(cargar()), '26-27,24-26,23-24', 'sin sesión sale, y al elegirla se pide el código');
  assert.equal(cargar().ev(`puedeAbrirTemporada(temporadaPorId('26-27'))`), false, 'pero no se abre');
  assert.equal(selector(cargar({ sesion: 'Hugo', acceso: false })), '26-27,24-26,23-24', 'sin beta sale, con el agujero');
  assert.equal(cargar({ sesion: 'Hugo', acceso: false }).ev(`puedeAbrirTemporada(temporadaPorId('26-27'))`), false, 'pero no se abre');
  assert.equal(cargar({ enCurso: '26-27' }).ev('temporadaAgujero()'), null, 'tras el pistoletazo ya no hay agujero');
  assert.equal(selector(cargar({ sesion: 'Marcos', acceso: true })), '26-27,24-26,23-24');
  assert.equal(cargar({ sesion: 'Marcos', acceso: true }).ev(`temporadaConRush().id`), '26-27');
  assert.equal(cargar({ sesion: 'Hugo', acceso: false }).ev(`temporadaConRush()`), null);
});

test('después del pistoletazo la ven todos', () => {
  assert.equal(selector(cargar({ enCurso: '26-27', sesion: 'Hugo', acceso: false })), '26-27,00-01,24-26,23-24');
  assert.equal(cargar({ enCurso: '26-27' }).ev(`temporadaConRush().id`), '26-27');
});
