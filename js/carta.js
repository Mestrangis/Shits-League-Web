/* ═══════════════════════════════════════════════
   SHITS LEAGUE — carta.js: el dibujo de una carta, para el editor del portal (js/admin-cartas.js)
   Un diseño por tema. Las medidas de «llamas» son las del PowerPoint de Marcos, en puntos, contadas
   desde el recuadro de la carta (x0, y0). Otro diseño: otra entrada aquí, con sus capas y sus medidas,
   y sus imágenes en su carpeta.
═══════════════════════════════════════════════ */
const DISENOS_CARTA = {
  llamas: {
    carpeta: 'assets/jugadores/llamas/capas/',
    originales: 'assets/jugadores/llamas/',        // las cartas de antes del editor: <id>.webp (sus datos, en cartas.json)
    ancho: 459.57, alto: 525.1, x0: 240.43, y0: 6.56,
    // De abajo arriba. Con archivo, siempre el mismo; sin él, los de cada carta. dentro: no se sale de lo ya pintado
    capas: [
      { que: 'fondo', archivo: 'fondo.webp', caja: [254.3, 14.9, 431.9, 508.4] },
      { que: 'foto', dentro: true },
      { que: 'marco', archivo: 'marco.webp', caja: [261.0, 15.8, 416.1, 508.4] },
      { que: 'escudo', archivo: 'escudo.webp', caja: [349.1, 209.0, 47.3, 44.4] },
      { que: 'bandera', caja: [344.4, 280.7, 56.8, 38.7] },
    ],
    textos: {
      media: { cx: 371.3, base: 150.2, talla: 66, peso: 700, ancho: 'semi-condensed', aire: -1.5 },
      pos: { cx: 374.0, base: 182.6, talla: 32, peso: 300, ancho: 'condensed', aire: 0 },
      nombre: { cx: 474.1, base: 403.0, talla: 40, peso: 600, ancho: 'condensed', aire: 0, max: 212 },
    },
    // Dónde se coloca sola una foto nueva: el centro y el ancho del hueco, lo que mide de alto como poco y
    // como mucho, y dónde se apoya (o dónde empieza, si es muy alta)
    hueco: { centro: 522, ancho: 202, alto: 190, tope: 272, arriba: 80, abajo: 354 },
    // La letra no se puede repartir (es de Windows): se usa la del ordenador. Lo que miden estos textos a
    // 100 px con cada peso y ancho dice si es ella y si sale bien
    letra: { nombre: 'Bahnschrift', peso: '300 700', ancho: '75% 100%',
      medidas: [[700, 'semi-condensed', 'MWQ019', 317.3], [300, 'condensed', 'PORDFCMCO', 392.1], [600, 'condensed', 'FERNANDO', 339.6]] },
  },
};

// d: { nombre, media, pos, caja: [x, y, w, h] de la foto }; im: { fondo, foto, marco, escudo, bandera }
function dibujarCarta(cv, D, d, im, ancho, letra) {
  const k = ancho / D.ancho;
  cv.width = ancho;
  cv.height = Math.round(D.alto * k);
  const c = cv.getContext('2d');
  c.setTransform(k, 0, 0, k, -D.x0 * k, -D.y0 * k);
  c.imageSmoothingQuality = 'high';
  for (const { que, caja, dentro } of D.capas) {
    c.globalCompositeOperation = dentro ? 'source-atop' : 'source-over';
    if (im[que]) c.drawImage(im[que], ...(caja ?? d.caja));
  }
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#fff';
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  for (const [que, e] of Object.entries(D.textos)) {
    const t = String(d[que] ?? '').toUpperCase();
    let talla = e.talla;
    const poner = () => { c.font = `${e.peso} ${talla}px "${letra}"`; c.fontStretch = e.ancho; c.letterSpacing = `${e.aire}px`; };
    poner();
    let w = c.measureText(t).width;
    if (e.max && w > e.max) { talla *= e.max / w; poner(); w = c.measureText(t).width; }   // un nombre muy largo se encoge
    c.fillText(t, e.cx - w / 2, e.base);
  }
}

// ¿Esa letra es la del diseño, con sus pesos y sus anchos? (la instalada, pedida por su nombre, no se estrecha)
function letraBien(D, letra) {
  const c = document.createElement('canvas').getContext('2d');
  if (!('fontStretch' in c)) return false;
  return D.letra.medidas.every(([peso, ancho, texto, mide]) => {
    c.font = `${peso} 100px "${letra}", monospace`;
    c.fontStretch = ancho;
    return Math.abs(c.measureText(texto).width - mide) < mide * .01;
  });
}
