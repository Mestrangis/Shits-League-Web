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
  for (const f of ['ajustes.js', 'js/lector-ajustes.js', 'js/cuentas.js', 'js/temporadas.js', 'js/ui.js', 'js/sheets.js', 'js/session.js', 'js/votacion.js', 'js/mvp.js', 'js/inicio.js', 'js/paginas.js', 'js/lienzo-video.js', 'js/llamas.js', 'js/llamas-cartas.js', 'js/app.js']) vm.runInContext(raiz(f), ctx);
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
  assert.deepEqual(JSON.parse(leer([])), { frase: '', dias_arde: 10, dias_apaga: 30, ver_clasificacion: false, ver_goleadores: false, ver_asistentes: false, ver_mvp: false, cuentan_amistosos: true, cartas_resultado: true, fuego_cartas: true });
  const r = JSON.parse(leer([{ clave: 'Frase ', valor: ' Hola ' }, { clave: 'dias_arde', valor: 'x' }, { clave: 'dias_apaga', valor: '20' }, { clave: 'ver_mvp', valor: 'Sí' }, { clave: 'ver_goleadores', valor: 'no' }]));
  assert.deepEqual(['no', 'si', ''].map(valor => JSON.parse(leer([{ clave: 'cuentan_amistosos', valor }])).cuentan_amistosos), [false, true, true]);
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

/* ── La carga del fuego ── */
// Descargas de mentira que acaban cuando se dice. pedidas: en el orden en que salen
function conDescargas() {
  const a = cargar(), pedidas = [], fin = {};
  a.poner({});
  const red = { fetch: ruta => { const n = ruta.split('/').pop(); pedidas.push(n); return new Promise(r => { fin[n] = ok => r({ ok, status: 1, arrayBuffer: async () => 0 }); }); } };
  a.ev('(o => { globalThis.fetch = o.fetch; })')(red);
  return { ...a, pedidas, acaba: async (n, ok = true) => { fin[n](ok); await new Promise(r => setImmediate(r)); } };
}
const VIDEOS_LL = `(() => {
  const nodo = id => ({ id, dataset: {}, style: {}, paused: true, classList: { add() {}, remove() {}, contains: () => false }, play: () => Promise.resolve(), pause() {}, load() {}, removeAttribute() {} });
  const N = globalThis.N = Object.fromEntries(['llToca', 'llMed', 'llAviva', 'llTit', 'llSuelo'].map(i => [i, nodo(i)]));
  document.getElementById = i => N[i] ?? null; moverLlamas = () => {}; })()`;

test('el fuego se pide por orden: medallón, suelo y título, y al final el de avivar', async () => {
  for (const [llama, orden, ancho] of [['arde', ['med-arde.mp4', 'suelo-ancho-arde.mp4', 'titulo.mp4', 'aviva.mp4'], true], ['apaga', ['med-apaga.mp4', 'suelo-ancho-apaga.mp4', 'titulo.mp4', 'med-arde.mp4'], true], ['brasas', ['med-brasas.mp4', 'med-apaga.mp4'], true],
    // En el móvil, el fuego del título va en el vídeo del medallón
    ['arde', ['movil-arde.mp4', 'suelo-arde.mp4', 'movil-aviva.mp4']], ['apaga', ['movil-apaga.mp4', 'suelo-apaga.mp4', 'movil-arde.mp4']], ['brasas', ['movil-brasas.mp4', 'movil-apaga.mp4']]]) {
    const a = conDescargas();
    if (ancho) a.ev(`window.matchMedia = q => ({ matches: q.includes('min-width') })`);
    a.ev(VIDEOS_LL); a.ev(`pintarFuego('${llama}')`);
    assert.deepEqual(a.pedidas, orden.slice(0, 1), 'solo el medallón');
    assert.equal(a.ev('N.llMed.src'), undefined, 'no se pone hasta que ha bajado');
    await a.acaba(orden[0], llama !== 'apaga');   // aunque falle, sigue
    assert.equal(a.ev('N.llMed.src'), `video/llamas/${orden[0]}`);
    if (llama !== 'brasas') {
      const antes = orden.length - 1;
      assert.deepEqual(a.pedidas, orden.slice(0, antes));
      for (const n of orden.slice(1, antes)) { assert.equal(a.pedidas.length, antes, 'el de avivar espera a los demás'); await a.acaba(n); }
    }
    assert.deepEqual(a.pedidas, orden);
    await a.acaba(orden.at(-1));
    assert.equal(a.ev('N.llAviva.src'), `video/llamas/${orden.at(-1)}`);
  }
});

test('la primera entrada: se puede tocar con todo bajado o, si falta algo, a los 10 segundos', async () => {
  for (const tarde of [false, true]) {
    const a = conDescargas(), relojes = [];
    a.ev('(f => { globalThis.setTimeout = f; })')((f, ms) => relojes.push([f, ms]));
    let lista = false, bum;
    a.ev('cargaEntrada')({ lista: new Promise(r => { bum = r; }) }).then(() => { lista = true; });
    const pasa = () => new Promise(r => setImmediate(r));
    assert.equal(relojes[0][1], 10000);
    await a.acaba('movil-arde.mp4'); bum(); await pasa();
    assert.equal(lista, false, 'falta el suelo');
    if (tarde) relojes[0][0](); else await a.acaba('suelo-arde.mp4');
    await pasa();
    assert.equal(lista, true);
  }
});

test('mientras carga, tocar no empieza la entrada', async () => {
  const nodo = () => ({ style: {}, classList: { add() {} }, before() {}, addEventListener() {}, appendChild() {}, querySelector: nodo });
  Object.assign(globalThis, { matchMedia: () => ({ matches: true }), document: { createElement: nodo }, addEventListener() {}, removeEventListener() {} });
  const { montarTransicion } = await import('../../js/llamas-transicion.js');
  let abrir, veces = 0;
  const dichos = [];
  const t = montarTransicion(nodo(), { video: 'x', esperar: new Promise(r => { abrir = r; }), alRevelar: () => { veces++; },
    montarAgujero: (_, o) => { dichos.push(o.cargando); return { cargando: si => dichos.push(si), destruir() {} }; } });
  t.empezar();
  assert.equal(veces, 0);
  abrir(); await new Promise(r => setImmediate(r));
  t.empezar(); t.empezar();
  assert.equal(veces, 1);
  assert.deepEqual(dichos, [true, false], '«Cargando» y después «Toca el vacío»');
});

/* ── Amistosos, ceros, ficha del partido y Resumen ── */
const partido = d => ({ numero: '', goles_local: 2, goles_visitante: 1, jugadores_local: ['Hugo', 'Primo'], capitan_local: '', jugadores_visitante: ['Nacho'], capitan_visitante: 'Nacho',
  goleadores: [{ nombre: 'Hugo', cantidad: 2 }, { nombre: 'Primo', cantidad: 3 }], asistentes: [{ nombre: 'Nacho', cantidad: 1 }], mensaje: '', video_url: null, imagen: null, mvp: '', local: 'Verdes', visitante: 'Negros', con_resultado: true, amistoso: true, fecha: '2026-12-27', ...d });
function conPartidos(o, jornadas, ajustesEtapa = []) {
  const a = cargar(o);
  const jug = nombre => ({ nombre, alias: nombre === 'Junquera' ? ['Hugo'] : [], media: 0, bandera: '', pos: 'DC', img: '' });
  a.poner({ jugadoresBase: ['Junquera', 'Nacho', 'Luis'].map(jug), jornadas, ajustesEtapa, mvps: [] });
  a.ev('var escaparApp = String; STATE.alias = construirAlias(STATE.jugadoresBase); STATE.jugadores = calcularStats(STATE.jugadoresBase, STATE.jornadas)');
  const st = (lista, n) => JSON.parse(a.ev(`JSON.stringify(${lista}.find(j => j.nombre === '${n}').stats)`));
  return { ...a, st };
}
const CERO = { pj: 0, victorias: 0, empates: 0, derrotas: 0, pts: 0, mvp: 0, goles: 0, asistencias: 0 };

test('los amistosos suman en la ficha, Goleadores y Asistentes, pero no en la clasificación ni en los puntos', () => {
  const lista = [partido(), partido({ fecha: '2026-12-28', con_resultado: false })];
  const a = conPartidos({}, lista);
  assert.deepEqual(a.st('jugadoresParaFicha()', 'Junquera'), { ...CERO, pj: 1, victorias: 1, goles: 2 });
  assert.deepEqual(a.st('jugadoresParaFicha()', 'Nacho'), { ...CERO, pj: 1, derrotas: 1, asistencias: 1 });
  assert.deepEqual(a.st('STATE.jugadores', 'Junquera'), CERO, 'la clasificación');
  assert.doesNotMatch(a.ev('renderClasificacion(STATE.jugadores)'), /[1-9] PJ/);
  assert.match(a.ev('renderGoleadores(jugadoresParaFicha())'), /Junquera/);
  const no = conPartidos({}, lista, [{ clave: 'cuentan_amistosos', valor: 'no' }]);
  assert.deepEqual(no.st('jugadoresParaFicha()', 'Junquera'), CERO, 'apagado en el portal');
  // Con puntos, los del amistoso no suman
  const conPuntos = conPartidos({ season: '24-26' }, [partido({ amistoso: false, numero: '1' }), partido({ fecha: '2026-12-28' })]);
  const s = JSON.parse(conPuntos.ev(`JSON.stringify([false, true].map(x => calcularStats(STATE.jugadoresBase, STATE.jornadas, x)[0].stats))`));
  assert.deepEqual([s[0].pj, s[1].pj], [1, 2]);
  assert.ok(s[0].pts > 0 && s[0].pts === s[1].pts);
});

test('la ficha del jugador: sin ceros en En llamas; en la 24/26, como siempre', () => {
  const casillas = (a, n, lista = 'jugadoresParaFicha()') => [...a.ev(`buildModalJugador(${lista}.find(j => j.nombre === '${n}'))`).matchAll(/stat-val">(\d+)<\/div><div class="player-modal__stat-lbl">([^<]+)/g)].map(m => `${m[2]} ${m[1]}`);
  const a = conPartidos({}, [partido()]);
  assert.deepEqual(casillas(a, 'Junquera'), ['Partidos 1', 'Victorias 1', 'Goles 2']);
  assert.deepEqual(casillas(a, 'Luis'), []);
  const vacia = a.ev(`buildModalJugador(jugadoresParaFicha().find(j => j.nombre === 'Luis'))`);
  assert.doesNotMatch(vacia, /player-modal__stats/, 'sin hueco');
  assert.match(vacia, /player-modal__rating">00</);
  for (const enCurso of ['24-26', '00-01']) {
    const v = conPartidos({ enCurso, season: '24-26' }, [partido()]);
    assert.deepEqual(casillas(v, 'Junquera'), ['Partidos', 'Victorias', 'Empates', 'Derrotas', 'Goles', 'Asistencias', 'MVPs', 'Puntos'].map(x => `${x} 0`));
    assert.match(v.ev('renderResumen(STATE.jugadores, STATE.jornadas)'), /AMISTOSOS/);
  }
});

test('la ventana del partido: foto solo si la hay, el orden y los invitados', () => {
  const ficha = j => { const a = conPartidos({}, [j]); a.ev('var sale; abrirFichaLl = h => { sale = h; }; abrirFichaPartido(STATE.jornadas[0])'); return a.ev('sale'); };
  const h = ficha(partido({ imagen: 'https://x/foto.jpg', mensaje: 'Buen partido', video_url: 'https://youtu.be/abcdefghijk' }));
  const sitios = ['ll-foto', 'll-fm', 'll-dos', 'Buen partido', 'll-video'].map(x => h.indexOf(x));
  assert.ok(sitios[0] >= 0 && sitios.every((x, i) => !i || x > sitios[i - 1]), sitios.join());
  assert.match(h, /Primo <small>Invitado/);
  assert.equal(h.match(/Invitado/g).length, 1, 'Hugo es Junquera, por su alias');
  assert.doesNotMatch(ficha(partido()), /ll-foto|<img class="ll/);
});

test('el Resumen: oficiales y debajo amistosos; un grupo vacío no sale', () => {
  const grupos = l => [...conPartidos({}, l).ev('renderResumen(STATE.jugadores, STATE.jornadas)').matchAll(/ll-grupo">([^<]+)/g)].map(m => m[1]);
  const liga = partido({ amistoso: false, numero: '1', fecha: '2026-12-20' });
  assert.deepEqual(grupos([partido(), liga]), ['Partidos oficiales', 'Amistosos']);
  assert.deepEqual(grupos([partido()]), ['Amistosos']);
  assert.deepEqual(grupos([liga]), ['Partidos oficiales']);
  assert.deepEqual(grupos([]), []);
});

/* ── El portal: los invitados ── */
test('invitados en el portal: añadir, quitar, nombre repetido y el banquillo de ese día', () => {
  let tema = 'llamas';
  const caja = { innerHTML: '', querySelector: () => null };
  const ctx = vm.createContext({ console, Intl, nota: String, document: { querySelector: q => (q === '[data-pp-convocatoria]' ? caja : null), addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} },
    temaEnCurso: () => tema, escaparApp: String, listaCuentasPanel: () => ['Hugo', 'Víctor', 'Nacho'].map(nombre => ({ nombre })) });
  vm.runInContext(raiz('js/admin-partidos.js'), ctx);
  const ev = c => vm.runInContext(c, ctx);
  ev(`convocatoria = { jugadores: [{ nombre: 'Junquera 🏆', cuenta: 'Hugo', alias: ['Hugo'] }, { nombre: 'Vicu', cuenta: 'Víctor', alias: [] }], van: new Set(['Vicu']),
    convocatorias: [{ fecha: '2026-12-27', jugadores: ['Vicu', 'Primo'] }] }; borrador = { ...borradorNuevo(), fecha: '2026-12-27' }`);
  for (const n of ['junquera', 'HUGO', 'victor', 'Vicu', 'Nacho']) assert.match(ev(`convocarInvitado('${n}')`), /es de la liga/, n);
  assert.equal(ev(`convocarInvitado('  Primo,  de Luis ')`), '');
  assert.match(ev(`convocarInvitado('primo de luis')`), /Ya hay un invitado/);
  assert.match(ev(`convocarInvitado(' ')`), /Escribe/);
  assert.equal(ev('[...convocatoria.van].join("|")'), 'Vicu|Primo de Luis');
  ev(`Object.assign(convocatoria, { calendario: true, fecha: '2026-12-27', partidos: [{ fecha: '2026-12-27', titulo: 'Amistoso', guardada: null, si: [] }] }); pintarConvocatoria()`);
  assert.match(caja.innerHTML, /Van <b>2<\/b>/);
  assert.match(caja.innerHTML, /data-pp-convocar="Primo de Luis"[^>]*>.*Primo de Luis <small>Invitado/);
  ev(`convocatoria.van.delete('Primo de Luis'); pintarConvocatoria()`);
  assert.doesNotMatch(caja.innerHTML, /Primo de Luis/);
  assert.equal(ev('invitadosDe(convocatoria.van).length'), 0);
  const chips = () => [...ev('htmlBanquillo()').matchAll(/data-pp-chip="([^"]+)"|(No convocados)/g)].map(m => m[1] ?? m[2]);
  assert.deepEqual(chips(), ['Víctor', 'Primo', 'No convocados', 'Hugo', 'Nacho'], 'con el nombre de su cuenta');
  ev(`mover('Primo', 'local')`);
  assert.ok(!chips().includes('Primo'));
  ev(`borrador.fecha = '2026-12-28'`);
  assert.deepEqual(chips(), ['Hugo', 'Víctor', 'Nacho'], 'otro día: los de siempre');
  tema = null; ev(`borrador.fecha = '2026-12-27'`);
  assert.deepEqual(chips(), ['Hugo', 'Víctor', 'Nacho'], 'con la 24/26 en curso, nada');
});

/* ── El resultado en Inicio ── */
test('el resultado: arde solo el que gana, las cartas de sus goleadores y cada uno en su columna', () => {
  const ver = (d, ajustes) => {
    const h = conPartidos({}, [partido(d)], ajustes).ev('renderInicioLlamas()');
    const columnas = h.includes('ll-hechos') ? h.split('ll-hechos')[1].split('ll-ver')[0].split(/<span>(?=<span class="ll-hizo|<\/span>)/).slice(1).map(c => [...c.matchAll(/ll-hizo"><span>([^<]+)/g)].map(m => m[1])) : null;
    return { arden: [...h.matchAll(/data-ll-num="(\d)"/g)].map(m => m[1]).join(''), numeros: [...h.matchAll(/ll-num (es-\w+)( es-dos)?" role="img" aria-label="(\d+)"/g)].map(m => m[1].slice(3) + (m[2] ? '2' : '') + m[3]),
      cartas: [...h.matchAll(/Carta de ([^"]+)/g)].map(m => m[1]), columnas };
  };
  const g = (...l) => l.map(([nombre, cantidad]) => ({ nombre, cantidad }));
  // Gana Verde, con un invitado (Primo) que es el que más marca: sale en su columna, pero sin carta
  assert.deepEqual(ver({}), { arden: '2', numeros: ['gana2', 'pierde1'], cartas: ['Junquera'], columnas: [['Primo', 'Junquera'], ['Nacho']] });
  assert.deepEqual(ver({ goles_local: 0, goles_visitante: 1, goleadores: g(['Nacho', 1]), asistentes: [] }),
    { arden: '1', numeros: ['pierde0', 'gana1'], cartas: ['Nacho'], columnas: [[], ['Nacho']] }, 'gana Negro y Verde no tiene a nadie');
  assert.deepEqual(ver({ goles_local: 3, goles_visitante: 3, jugadores_local: ['Hugo', 'Luis'], goleadores: g(['Luis', 1], ['Hugo', 2], ['Nacho', 3]), asistentes: [] }),
    { arden: '', numeros: ['gana3', 'gana3'], cartas: ['Junquera', 'Nacho', 'Luis'], columnas: [['Junquera', 'Luis'], ['Nacho']] }, 'empate: de los dos, el primero en el centro');
  const doce = ver({ goles_local: 12, goles_visitante: 7 });
  assert.deepEqual([doce.arden, doce.numeros], ['12', ['gana212', 'pierde7']], 'dos cifras');
  assert.deepEqual(ver({ goleadores: [], asistentes: [] }), { arden: '2', numeros: ['gana2', 'pierde1'], cartas: [], columnas: null });
  const sin = ver({}, [{ clave: 'cartas_resultado', valor: 'no' }]);
  assert.deepEqual([sin.cartas, sin.columnas], [[], [['Primo', 'Junquera'], ['Nacho']]], 'apagadas en el portal');
});

test('el resultado de prueba: solo con el permiso de Temporada y sin tocar los datos', () => {
  const a = conPartidos({}, []);
  a.ev(`cuentasActuales = [{ nombre: 'Ana', permisos: [] }]; localStorage.setItem(SESSION_KEY, 'Ana'); resultadoPrueba = '12 - 7'`);
  assert.doesNotMatch(a.ev('renderInicioLlamas()'), /Prueba|ll-duelo/);
  a.ev(`cuentasActuales[0].permisos = ['temporada']`);
  assert.match(a.ev('renderInicioLlamas()'), /Prueba: solo lo ves tú[^]*data-ll-num="1"[^]*data-ll-num="2"/);
  assert.equal(a.ev('STATE.jornadas.length'), 0);
});

test('el número se pide después del medallón, el suelo y el título, y antes que el de avivar', async () => {
  const a = conDescargas();
  a.ev(VIDEOS_LL);
  a.ev(`N.num = { dataset: { llNum: '5' }, isConnected: true }; document.querySelectorAll = () => [N.num]; pintarFuego('arde')`);
  for (const n of ['movil-arde.mp4', 'suelo-arde.mp4']) { assert.ok(!a.pedidas.includes('num-5.mp4')); await a.acaba(n); }
  assert.equal(a.pedidas.at(-1), 'num-5.mp4');
  await a.acaba('num-5.mp4');
  assert.equal(a.ev('N.num.src'), 'video/llamas/num-5.mp4');
  assert.equal(a.pedidas.at(-1), 'movil-aviva.mp4');
});

test('el fuego de las cartas: más a quien más y más reciente viene, nunca todas a tope', () => {
  const a = cargar();
  const niveles = (n, p) => JSON.parse(a.ev(`JSON.stringify(nivelesFuego(${JSON.stringify(n)}, ${JSON.stringify(p)}, '${HOY}', x => x))`));
  const n = ['a', 'b', 'c', 'd', 'e'], p = (fecha, ...jugadores) => ({ fecha, jugadores });
  assert.deepEqual(niveles(n, []), { a: 0, b: 0, c: 0, d: 0, e: 0 });
  assert.deepEqual(niveles(n, [p('2026-12-20', ...n)]), { a: 2, b: 2, c: 2, d: 2, e: 2 });
  assert.deepEqual(niveles(n, [p('2026-12-20', 'a', 'b', 'c', 'nadie'), p('2026-11-20', 'a', 'b'), p('2026-06-01', 'd'), p('2026-12-27', 'e')]), { a: 3, b: 3, c: 2, d: 1, e: 0 });
  const r = niveles(n, [p('2026-12-20', 'a'), p('2026-10-01', 'b')]);
  assert.ok(r.a > r.b && r.b > r.c);
});
