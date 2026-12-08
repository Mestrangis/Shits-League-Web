/* ═══════════════════════════════════════════════
   SHITS LEAGUE — cuentas.js
   Las cuentas (nombre, huella del código y foto) salen de Supabase (sl_cuentas), que es
   donde las gestiona el panel de admin (sección Usuarios). El login sigue igual que
   siempre: el código se pasa a huella SHA-256 en el móvil y se compara con la lista, así
   que también funciona sin conexión:
     1. al cargar, la última lista guardada en el móvil;
     2. si no hay ninguna, la que trae la app (js/lector-ajustes.js, la de siempre);
     3. en cuanto responde Supabase, la suya, que se guarda para la próxima vez.
   Una lista que no se entiende o vacía no se aplica nunca: el login no se rompe.
   La sesión es el nombre (SESSION_PLAYER): nadie la pierde porque cambie la lista.
═══════════════════════════════════════════════ */

const CUENTAS_KEY = 'SL_CUENTAS';
let cuentasActuales = null;   // la última lista aplicada [{ nombre, huella, foto, permisos }]

// Los permisos del portal de admin (usuarios.permisos en Supabase). Aquí solo se enseñan: cada
// operación la comprueba el servidor (Supabase o el Apps Script) con el permiso de su sección
const PERMISOS_LIGA = [
  { id: 'temporada', titulo: 'Temporada' },
  { id: 'partidos', titulo: 'Partidos' },
  { id: 'usuarios', titulo: 'Usuarios' },
  { id: 'notificaciones', titulo: 'Notificaciones' },
  { id: 'rush', titulo: 'Rush' },
];
const permisosDe = nombre => {
  const c = (cuentasActuales || []).find(x => x.nombre === nombre);
  return Array.isArray(c?.permisos) ? c.permisos.filter(p => PERMISOS_LIGA.some(x => x.id === p)) : [];
};
// Sin sección: alguno (el botón «Portal de admin»)
const tienePermiso = (seccion = '') => { const p = permisosDe(getSessionPlayer()); return seccion ? p.includes(seccion) : p.length > 0; };

function cuentasValidas(lista) {
  return Array.isArray(lista) && lista.length > 0 && lista.every(c => c && typeof c.nombre === 'string' && c.nombre.trim()
    && typeof c.huella === 'string' && /^[0-9a-f]{64}$/.test(c.huella) && (c.foto === undefined || c.foto === null || typeof c.foto === 'string')
    && (c.permisos === undefined || Array.isArray(c.permisos)));
}

// Cambia JUGADORES_CODIGOS y JUGADORES_FOTOS (los de lector-ajustes.js) sin crear otros
function aplicarCuentas(lista) {
  if (!cuentasValidas(lista)) return false;
  for (const k of Object.keys(JUGADORES_CODIGOS)) delete JUGADORES_CODIGOS[k];
  for (const k of Object.keys(JUGADORES_FOTOS)) delete JUGADORES_FOTOS[k];
  for (const c of lista) {
    JUGADORES_CODIGOS[c.huella] = c.nombre;
    JUGADORES_FOTOS[c.nombre] = c.foto || '';
  }
  cuentasActuales = lista;
  return true;
}

// 1. La guardada, ya (antes de que nadie intente entrar)
try { aplicarCuentas(JSON.parse(localStorage.getItem(CUENTAS_KEY) || 'null')); } catch { /* sin almacenamiento */ }

// 3. La del servidor. Devuelve la lista aplicada, o null si no se ha podido (se queda la que había)
async function pedirCuentas(ms = 6000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const { url, key } = SUPABASE_PUBLICO;
    const r = await fetch(`${url}/rest/v1/rpc/sl_cuentas`, {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: '{}', signal: c.signal,
    });
    if (!r.ok) return null;
    const lista = await r.json();
    if (!aplicarCuentas(lista)) return null;
    try { localStorage.setItem(CUENTAS_KEY, JSON.stringify(lista)); } catch { /* sin persistencia */ }
    return lista;
  } catch { return null; } finally { clearTimeout(t); }
}

/* ── El panel de admin: sección Usuarios ─────────────────────────────────── */
// Quien comprueba el permiso de Usuarios es el servidor (usuarios.permisos), con tu sesión de Rush
async function tokenAdminCuentas() {
  if (await rushReautenticar() !== 'ok') throw new Error('No se ha podido abrir tu sesión. Vuelve a entrar con tu código.');
  return rushToken();
}

// Del código, solo la huella (como en el login): el código en claro no sale del móvil
async function huellaDeCodigo(codigo) {
  const limpio = String(codigo || '').trim().toLowerCase();
  if (limpio.length < 4) throw new Error('El código tiene que tener al menos 4 letras o números.');
  return sha256(limpio);
}

// La foto, cuadrada (recortando lo que sobra por el centro) y de 512 px como mucho, en JPEG
async function fotoCuadrada(archivo, lado = 512) {
  if (!archivo || !/^image\//.test(archivo.type)) throw new Error('Eso no es una foto.');
  let img;
  try {
    img = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  } catch {
    img = await new Promise((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error('No se ha podido leer la foto.'));
      i.src = URL.createObjectURL(archivo);
    });
  }
  const ancho = img.width, alto = img.height, s = Math.min(ancho, alto);
  const l = Math.min(lado, s);
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = l;
  const c = lienzo.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(img, (ancho - s) / 2, (alto - s) / 2, s, s, 0, 0, l, l);
  img.close?.();
  return lienzo.toDataURL('image/jpeg', 0.85);
}

async function subirFotoCuenta(token, nombre, archivo) {
  const imagen = await fotoCuadrada(archivo);
  const { url, key } = SUPABASE_PUBLICO;
  const r = await fetch(`${url}/functions/v1/cuentas-foto`, {
    method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ token, nombre, imagen }),
  });
  const datos = await r.json().catch(() => null);
  if (!r.ok || !datos?.url) throw new Error(datos?.error || 'No se ha podido subir la foto.');
  return datos.url;
}

const listaCuentasPanel = () => cuentasActuales ?? Object.keys(JUGADORES_FOTOS).map(nombre => ({ nombre, foto: JUGADORES_FOTOS[nombre] }));

function pintarUsuariosAdmin() {
  const caja = document.querySelector('[data-admin-usuarios]');
  // Sin borrar lo que se está escribiendo
  if (!caja || (caja.contains(document.activeElement) && document.activeElement.matches('input[type="text"]'))) return;
  caja.innerHTML = `<ul class="cuentas-lista">${listaCuentasPanel().map(c => `
      <li data-cuenta="${escaparApp(c.nombre)}">
        <div class="cuentas-lista__fila">
          <span class="avatar cuentas-lista__foto"></span>
          <b>${escaparApp(c.nombre)}</b>
          <span class="cuentas-lista__acciones">
            <label class="cuentas-btn">Foto<input type="file" accept="image/*" data-cuenta-foto hidden></label>
            <button class="cuentas-btn" type="button" data-cuenta-codigo>Código</button>
            <button class="cuentas-btn cuentas-btn--mal" type="button" data-cuenta-quitar>Quitar</button>
          </span>
        </div>
        <fieldset class="cuentas-permisos"><legend>Permisos</legend>${PERMISOS_LIGA.map(p => `
          <label><input type="checkbox" value="${p.id}" data-cuenta-permiso${(c.permisos || []).includes(p.id) ? ' checked' : ''}> ${p.titulo}</label>`).join('')}
        </fieldset>
        <div class="cuentas-lista__salida" data-cuenta-salida></div>
      </li>`).join('')}
    </ul>
    <h4 class="perfil-admin__subtitulo perfil-admin__subtitulo--aparte">Añadir cuenta</h4>
    <input class="dialog-box__input" type="text" maxlength="30" placeholder="Nombre" data-nueva-nombre autocomplete="off">
    <input class="dialog-box__input" type="text" placeholder="Código" data-nueva-codigo autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
    <label class="cuentas-foto-nueva">Foto (opcional) <input type="file" accept="image/*" data-nueva-foto></label>
    <button class="dialog-box__btn" type="button" data-nueva-crear>AÑADIR CUENTA</button>
    <p class="perfil-admin__nota">El código no se guarda: solo su huella, como siempre. Apúntalo antes de dárselo.</p>
    <div class="perfil-admin__salida" data-salida-de="cuentas"></div>`;
  caja.querySelectorAll('[data-cuenta]').forEach(li => renderAvatar(li.querySelector('.avatar'), li.dataset.cuenta));
}

// Tras cada cambio: la lista nueva en el móvil (login, fotos, panel y el botón de sesión)
async function trasCambioCuentas(lista) {
  if (!aplicarCuentas(lista)) await pedirCuentas();
  else try { localStorage.setItem(CUENTAS_KEY, JSON.stringify(lista)); } catch { /* sin persistencia */ }
  renderSessionButton(getSessionPlayer());
  pintarUsuariosAdmin();
  if (typeof appCambioPermisos === 'function') appCambioPermisos();
}

// El resultado sale en la fila de esa cuenta (o abajo, si la fila ya no está): la lista se acaba
// de pintar otra vez, así que se busca de nuevo
async function accionCuenta(nombreFila, salida, accion) {
  salida.textContent = 'Un momento…';
  let texto;
  try { texto = await accion(); } catch (e) { texto = e.message; }
  const fila = nombreFila && [...document.querySelectorAll('[data-admin-usuarios] [data-cuenta]')].find(li => li.dataset.cuenta === nombreFila);
  const destino = fila?.querySelector('[data-cuenta-salida]') ?? document.querySelector('[data-admin-usuarios] [data-salida-de="cuentas"]') ?? salida;
  destino.textContent = texto;
}

function initCuentas() {
  document.addEventListener('click', e => {
    const li = e.target.closest('[data-cuenta]');
    const nombre = li?.dataset.cuenta;
    const salida = li?.querySelector('[data-cuenta-salida]');
    if (e.target.closest('[data-cuenta-codigo]')) {
      salida.innerHTML = `<input class="dialog-box__input" type="text" placeholder="Código nuevo" data-codigo-nuevo autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
        <button class="dialog-box__btn" type="button" data-codigo-guardar>GUARDAR CÓDIGO</button>
        <button class="dialog-box__btn dialog-box__btn--ghost" type="button" data-cuenta-cancelar>CANCELAR</button>
        <p class="perfil-admin__nota">Con el código viejo ya no podrá entrar. Si tiene la sesión abierta, tendrá que entrar con el nuevo.</p>`;
      salida.querySelector('[data-codigo-nuevo]').focus();
      return;
    }
    if (e.target.closest('[data-codigo-guardar]')) {
      const codigo = salida.querySelector('[data-codigo-nuevo]').value;
      accionCuenta(nombre, salida, async () => {
        const huella = await huellaDeCodigo(codigo);
        const lista = await rushRpc('sl_admin_cambiar_codigo', { token: await tokenAdminCuentas(), nombre, huella });
        await trasCambioCuentas(lista);
        return `Código de ${nombre} cambiado.`;
      });
      return;
    }
    if (e.target.closest('[data-cuenta-quitar]')) {
      salida.innerHTML = `<p><b>¿Quitar la cuenta de ${escaparApp(nombre)}?</b></p>
        <p class="perfil-admin__nota">No podrá entrar más. Su equipo de Rush y sus datos se quedan: si vuelves a crear la cuenta con ese nombre, lo recupera.</p>
        <button class="dialog-box__btn" type="button" data-quitar-si>QUITAR</button>
        <button class="dialog-box__btn dialog-box__btn--ghost" type="button" data-cuenta-cancelar>CANCELAR</button>`;
      return;
    }
    if (e.target.closest('[data-quitar-si]')) {
      accionCuenta(null, salida, async () => {
        const lista = await rushRpc('sl_admin_quitar_cuenta', { token: await tokenAdminCuentas(), nombre });
        await trasCambioCuentas(lista);
        return `Cuenta de ${nombre} quitada.`;
      });
      return;
    }
    if (e.target.closest('[data-cuenta-cancelar]')) { salida.innerHTML = ''; return; }
    if (e.target.closest('[data-nueva-crear]')) {
      const caja = document.querySelector('[data-admin-usuarios]');
      const nuevo = caja.querySelector('[data-nueva-nombre]').value.trim();
      const codigo = caja.querySelector('[data-nueva-codigo]').value;
      const foto = caja.querySelector('[data-nueva-foto]').files[0];
      const salidaNueva = caja.querySelector('[data-salida-de="cuentas"]');
      accionCuenta(null, salidaNueva, async () => {
        if (!nuevo) throw new Error('Falta el nombre.');
        const huella = await huellaDeCodigo(codigo);
        const token = await tokenAdminCuentas();
        let lista = await rushRpc('sl_admin_crear_cuenta', { token, nombre: nuevo, huella });
        let aviso = '';
        if (foto) {
          try { await subirFotoCuenta(token, nuevo, foto); lista = null; } catch (err) { aviso = ` La foto no se ha podido subir: ${err.message}`; }
        }
        document.activeElement?.blur();
        await trasCambioCuentas(lista);
        return `Cuenta de ${nuevo} creada.${aviso}`;
      });
    }
  });
  // Marcar o desmarcar un permiso lo guarda al momento (con los de esa fila); si no se puede, vuelve atrás
  document.addEventListener('change', e => {
    if (!e.target.matches?.('[data-cuenta-permiso]')) return;
    const li = e.target.closest('[data-cuenta]');
    const permisos = [...li.querySelectorAll('[data-cuenta-permiso]:checked')].map(x => x.value);
    li.querySelectorAll('[data-cuenta-permiso]').forEach(x => { x.disabled = true; });
    accionCuenta(li.dataset.cuenta, li.querySelector('[data-cuenta-salida]'), async () => {
      try {
        const lista = await rushRpc('sl_admin_permisos', { token: await tokenAdminCuentas(), nombre: li.dataset.cuenta, permisos });
        await trasCambioCuentas(lista);
        return `Permisos de ${li.dataset.cuenta}: ${permisos.length ? PERMISOS_LIGA.filter(p => permisos.includes(p.id)).map(p => p.titulo).join(', ') : 'ninguno'}.`;
      } catch (err) {
        pintarUsuariosAdmin();
        throw err;
      }
    });
  });
  // Elegir una foto la sube directamente
  document.addEventListener('change', e => {
    if (!e.target.matches?.('[data-cuenta-foto]')) return;
    const li = e.target.closest('[data-cuenta]');
    const archivo = e.target.files[0];
    if (!archivo) return;
    accionCuenta(li.dataset.cuenta, li.querySelector('[data-cuenta-salida]'), async () => {
      await subirFotoCuenta(await tokenAdminCuentas(), li.dataset.cuenta, archivo);
      await trasCambioCuentas(null);
      return 'Foto cambiada.';
    });
  });
}
