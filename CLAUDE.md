## Cuánto probar según el cambio
- Cambios pequeños (aspecto, textos, iconos, colores, márgenes, ajustes, cosas sueltas de una pantalla): NO hagas pruebas, ni bancos, ni capturas, ni medidas. Haz el cambio, revisa el código y súbelo. Ya lo miro yo en el móvil y, si algo va mal, te lo digo.
- Solo pruebas cuando cambie la lógica de verdad (motor, servidor, Supabase, Apps Script, service worker, carga de datos, dinero de Rush) y, en ese caso, solo las de lo que has tocado.
- Batería completa y medidas de rendimiento: solo si yo lo pido.
- Al terminar, dime en una línea si has probado algo y qué.

## Cómo trabajar conmigo
- Responde en español, corto y claro.
- Tú haces los despliegues, las migraciones, los push y la comprobación de los Actions. No me pidas pasos manuales salvo los imprescindibles (por ejemplo, autorizar un permiso con mi cuenta de Google); entonces, muy detallados, uno a uno.
- El contenido tiene que poder cambiarlo yo sin ti: desde el portal, el Excel o `ajustes.js`. Si añades algo que yo querría cambiar, ponlo ahí y dímelo.
- Si algo no se puede hacer como lo pido, dímelo antes de cambiarlo.
- Las decisiones de fondo se apuntan en `docs/slr/DECISIONES.md`: léelo antes de tocar algo que no conozcas. Mandan sobre las especificaciones.

## Diseño
- Sin emojis en la interfaz ni en las notificaciones: iconos propios de `img/iconos/`. Si falta uno, dímelo, no lo inventes. (Los de Rush siguen pendientes: `docs/slr/EMOJIS-RUSH.md`.)
- Los textos del Excel son míos (como la copa de un nombre): no los toques.
- Lo que viene del chat de diseño se integra tal cual, sin cambiar dibujo, textos ni tiempos: `js/alarma.js`, `js/agujero.js`, `js/votacion-t2-animaciones.js`, `js/llamas-transicion.js` y sus CSS, `wrapped-24-26/` y las animaciones de los partidos de Rush.
- El verde de la liga es `var(--verde)`; `#3ddc84` es el de Rush.
- Sin vibraciones (`navigator.vibrate`).

## Seguridad y datos reales
- El repo es público y se publica entero en la web: nada secreto en él, ni códigos en claro (solo su huella). Al repo solo van la URL de Supabase y la clave pública. Lo local, en `.env.local`. Repasa los secretos antes de cada commit.
- `CLASPRC_JSON` es un secreto de GitHub; `ONESIGNAL_API_KEY`, una propiedad del Apps Script.
- Las pruebas, con datos falsos o ligas de prueba. No escribas en el Excel real ni toques la liga principal de Rush sin mi permiso.
- La fase del agujero (`agujero` en Supabase) solo se cambia cuando yo lo diga.
- Los permisos los comprueba siempre el servidor, no solo la web.
- Migraciones: `--dry-run`, prueba dentro de `BEGIN … ROLLBACK` y después `db push --linked --yes`. Una aplicada no se edita: se corrige con otra. RLS en todas las tablas.
- Un motor de Rush publicado no se modifica: versión nueva (`motor-vX.Y.Z.js`).

## Mapa del proyecto
JavaScript sin frameworks ni compilación. Dos partes: la Shits League (la liga real) y Rush (juego de cartas).

**Carpetas y archivos**
- `index.html`, `js/`, `css/`: la app. `js/app.js` arranca y lleva las pestañas; `sheets.js` lee el Excel y habla con el Apps Script; `session.js` y `cuentas.js`, login, cuentas y permisos; `temporadas.js`, las temporadas; `inicio.js`, `mvp.js`, `votacion.js`, `calendar.js`, sus pantallas; `instalar-app.js` y `push.js`, instalar y notificaciones; `agujero-app.js` y `votacion-t2.js`, el agujero y la votación de la Temporada 2; `llamas.js` (y `css/llamas.css`), la etapa En llamas (las temporadas con `tema: 'llamas'`).
- `admin.html`, `js/admin.js`, `js/admin-partidos.js`, `js/admin-cartas.js` (y `js/carta.js`, el dibujo), `css/admin.css`: el portal de admin. No carga la app.
- `ajustes.js`: lo que edito a mano. Lo lee `js/lector-ajustes.js`, con valores por defecto: un ajuste nuevo va en los dos.
- `js/rush-panel.js` (la pestaña) y `js/slr/` (Rush: `rush.js`, `pantallas/`, `partido/`, motores).
- `apps-script/votos.gs`: votos, MVP, avisos automáticos (`comprobarAvisos`, cada 15 min) y lo que el portal escribe en el Excel.
- `supabase/`: `migrations/`, `functions/` (`slr-simular` juega las jornadas; `cuentas-foto`; `cartas-subir`, las cartas del portal) y `seed/` (generadores).
- `wrapped-24-26/`: página aparte. `sw.js` y `js/version.js`: instalación y versiones.
- `tests/slr/`: `*.test.mjs` sin navegador (`node --test "tests/slr/*.test.mjs"`), `api-*.mjs` contra Supabase y `banco/` con navegador (servidor `shits-league` de `.claude/launch.json`, puerto 3000). `gas-falso.mjs` ejecuta el Apps Script con hojas falsas. No cortes un banco a medias: deja restos.

**Dónde vive cada dato**
- Excel (una hoja de Google por temporada): Jugadores, Jornadas, Votaciones, MVPs y Dispositivos. Es la verdad de la liga; el portal escribe en él y yo también lo edito a mano.
- Hoja de En llamas: además, Convocatorias (quién va a cada partido) y Ajustes (la frase, los días y las pestañas); se cambian en el portal o a mano.
- Supabase: cuentas, huellas y permisos (`usuarios`, `codigos`), temporada en curso y fase del agujero (`ajustes`), y todo Rush.
- `ajustes.js`: temporadas (id, hoja, puntuación), textos, vídeos, documentos e interruptores. El Apps Script también lee de aquí las temporadas.
- Propiedades del Apps Script: votos de la Temporada 2 (`agv:`), avisos enviados (`av:`) y su registro.
- Cloudinary: fotos de cartas y partidos. Google Calendar: próximos partidos (su id está en `ajustes.js` y también en `CALENDARIO_ID` de `votos.gs`: si cambia, en los dos). OneSignal: envío de notificaciones.

**Cómo se publica** (todo con un push a `main`)
- Web: `static.yml` genera `version.json` con `herramientas/precarga.mjs` (no está en el repo) y publica en GitHub Pages. Los móviles se actualizan solos comparando huellas; no hace falta subir `CACHE_NAME`. Una página aparte nueva va también en `PAGINAS_APARTE` de `sw.js` y en `precarga.mjs`.
- Apps Script: si cambia `apps-script/`, `apps-script.yml` lo publica con clasp sin cambiar la URL. Comprueba tú que termina bien (`gh run watch`). Si necesita un permiso de Google nuevo: primero `clasp push` sin publicar, después yo ejecuto `autorizar` en el editor y al final el push; si no, se paran la web app y los avisos.
- Supabase: no se publica con el push. Migraciones y funciones, con la CLI.

**Documentos de apoyo**
- `docs/slr/DECISIONES.md` (por qué está hecho así) y `docs/slr/CARTAS.md` (cómo crear cartas).
- `docs/manual/capturas/`: capturas del manual. Se repiten con `node herramientas/capturas-manual.mjs` (servidor local en marcha; datos falsos).
- `herramientas/huella-codigo.html`: calcula la huella de un código.
