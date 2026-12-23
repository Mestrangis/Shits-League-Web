// ═══════════════════════════════════════════════
// Un vídeo pintado en un <canvas>, para ordenadores: Opera (y otros) ponen encima de cada <video> de
// la página su botón de sacarlo a una ventana, y en el fuego salía en medio del logo. El <video> se
// queda fuera de la página y el lienzo hace de él: mismas propiedades, mismas funciones, evento playing.
// En móviles y tabletas no hace falta y sigue el <video>, que gasta menos.
// ═══════════════════════════════════════════════
const conLienzo = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// Lo que se escribe en el HTML: <canvas> con ratón, <video> en lo demás
const etiquetaVideo = atributos => conLienzo()
  ? `<canvas class="es-video" ${atributos}></canvas>` : `<video ${atributos} muted loop playsinline></video>`;

function lienzoDeVideo(lienzo) {
  if (lienzo.tagName !== 'CANVAS' || lienzo.play) return lienzo;
  const v = document.createElement('video'), c = lienzo.getContext('2d');
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  let marco = 0, hora = -1, imagen = null;
  const pintar = (que, w, h) => {
    if (!w || !h) return;
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    c.drawImage(que, 0, 0, w, h);   // los vídeos del fuego son opacos: no hace falta borrar antes
  };
  const paso = () => {
    marco = 0;
    if (v.paused) return;
    if (!lienzo.isConnected) { v.pause(); return; }   // quitado de la página: que no siga en marcha
    if (v.readyState >= 2 && v.currentTime !== hora) { hora = v.currentTime; pintar(v, v.videoWidth, v.videoHeight); }
    marco = requestAnimationFrame(paso);
  };
  v.addEventListener('playing', () => {
    hora = -1;
    pintar(v, v.videoWidth, v.videoHeight);
    if (!marco) marco = requestAnimationFrame(paso);
    lienzo.dispatchEvent(new Event('playing'));
  });
  for (const e of ['ended', 'error', 'timeupdate', 'canplaythrough', 'loadeddata']) v.addEventListener(e, () => lienzo.dispatchEvent(new Event(e)));
  // La imagen fija, hasta que hay vídeo
  const ponerImagen = ruta => {
    imagen = ruta;
    const i = new Image();
    i.onload = () => { if (imagen === ruta && !v.currentTime) pintar(i, i.naturalWidth, i.naturalHeight); };
    i.src = ruta;
  };
  for (const p of ['src', 'muted', 'loop', 'preload', 'playbackRate', 'currentTime']) {
    Object.defineProperty(lienzo, p, { get: () => v[p], set: x => { v[p] = x; } });
  }
  for (const p of ['paused', 'ended', 'readyState', 'duration', 'error']) Object.defineProperty(lienzo, p, { get: () => v[p] });
  Object.defineProperty(lienzo, 'poster', { get: () => imagen || '', set: ponerImagen });
  const quitar = lienzo.removeAttribute.bind(lienzo);
  Object.assign(lienzo, {
    play: () => v.play(), pause: () => v.pause(), load: () => v.load(),
    removeAttribute: a => (a === 'src' ? v.removeAttribute('src') : quitar(a)),
  });
  if (lienzo.getAttribute('poster')) ponerImagen(lienzo.getAttribute('poster'));
  return lienzo;
}
