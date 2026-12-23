/* ═══════════════════════════════════════════════════════════════════════════
   AJUSTES DE LA SHITS LEAGUE

   Qué es: lo que se puede cambiar a mano, sin tocar nada más.
   Cómo cambiar algo: edita este archivo y haz push. Los móviles lo reciben solos
   la siguiente vez que abran la app. No hace falta subir CACHE_NAME.
   Si algo está mal escrito o falta, la web no se rompe: usa el valor por defecto y lo
   avisa en la consola del navegador.
   Los textos van entre comillas 'así' (si llevan un apóstrofo, entre "comillas dobles").
   true / false van sin comillas.

   Lo más usado está arriba del todo. Debajo, cada sección con su explicación y un ejemplo.
   Los ajustes de las animaciones de Rush están en js/slr/partido/ajustes.js.

   El repo es público: aquí NO va ninguna clave secreta ni ningún código en claro.
═══════════════════════════════════════════════════════════════════════════ */

var AJUSTES = {

  /* ══════════════ INTERRUPTORES Y TEXTOS RÁPIDOS ══════════════════════════
     Lo que más se cambia. true = se ve; false = no se ve.  */
  mostrar: {
    videoDestacado: true,   // Inicio: la tarjeta del vídeo destacado, debajo del Wrapped (el vídeo, en VÍDEOS)
    videoAgujero:   true,   // Agujero «???»: la píldora para ver el vídeo (el vídeo, en VÍDEOS)
    wrapped:        true,   // Inicio (menos en En llamas): la tarjeta «Wrapped 24/26» de cada jugador
    documentos:     true,   // Inicio, abajo del todo: los botones de los PDF (los PDF, en DOCUMENTOS)
  },

  textos: {
    eslogan:      'La liga que nunca debió existir —',                               // Inicio: encima de SHITS LEAGUE
    frase:        'Es una mierda! Es la mayor mierda que he visto en toda mi vida.', // Inicio: debajo de SHITS LEAGUE
    sinEmpezar:   'La temporada aún no ha empezado',                                 // una temporada sin partidos: en su cabecera y sus pestañas
    videoAgujero: '¿No viniste al partido? Mira el vídeo',                           // Agujero «???»: el texto de la píldora del vídeo
  },

  /* ── TEMPORADAS ──────────────────────────────────────────────────────────
     Las temporadas del selector, de la más nueva a la más vieja: el orden importa.
       id:       corto y sin espacios. No lo cambies en una temporada que ya existe.
       nombre:   el que se ve. Lo de después («26/27») es lo que sale en el móvil.
       jornadas: las previstas, para la barra de Inicio. null: sin decidir.
       hoja:     el ID de su hoja de cálculo. '': temporada vacía.
       rush:     true si Rush existe en esta temporada. Si no, no lo pongas.
       tema:     'llamas' le da el estilo de En llamas: su Inicio con el medallón, su Resumen, su
                 Plantilla y sus pestañas (lo que se cambia, en el portal). Si no, no lo pongas.
       puntuacion: cuánto suma cada partido en la clasificación de ESTA temporada.
                 victoria, empate y derrota, y lo del capitán. Lo que no pongas: 0 (y el
                 capitán, lo mismo que el resto). null: sin puntuación; la clasificación se
                 ordena por partidos ganados y luego por goles, sin columna de puntos.
       imagenes: solo para las de antes de la web, en vez de hoja y jornadas.
     El Apps Script lee de aquí las temporadas y sus hojas: no hay que tocarlo.
     Cuál está en curso NO se decide aquí: es «Etapa en curso», en el portal de admin.
     Ejemplo, para añadir una (arriba del todo):
       { id: '27-28', nombre: 'Temporada 27/28', jornadas: 18, hoja: 'ID-de-la-hoja', rush: true },  */
  temporadas: [
    { id: '26-27', nombre: '???', jornadas: null, hoja: '1UW3JRsjC8DHPsMwz9LjyRrqPo2SVTBUtiLkpL8LqCIg', rush: true,
      // Por definir. Puede ser una puntuación totalmente distinta (sin capitanes, sin empates…). Cuando se sepa, se programa aquí
      puntuacion: null,
    },
    // En llamas: la etapa de partidos sueltos entre la 24/26 y la siguiente temporada
    { id: '00-01', nombre: 'En llamas', jornadas: null, hoja: '1k2-hp-RIiYTy-3g5cti7l_YZENmnRmIvJPmBfsbqxk0', tema: 'llamas', puntuacion: null },
    { id: '24-26', nombre: 'Temporada 24/26', jornadas: 16, hoja: '1EHGrFt2Y3QDCOdSV3fVgWvspzXYcir4SmDxOezdSLRY',
      // Puntuación de la 24/26
      puntuacion: {
        victoria: 3, empate: 1, derrota: 0,
        capitanVictoria: 7, capitanEmpate: 4, capitanDerrota: 2,
      },
    },
    { id: '23-24', nombre: 'Temporada 23/24', imagenes: [
      { src: 'assets/clasificación23-24.png', alt: 'Clasificación 23-24' },
      { src: 'assets/goles23-24.png',         alt: 'Goleadores 23-24' },
      { src: 'assets/Draft 2024.jpg',         alt: 'Draft 2024' },
    ] },
  ],

  /* ── DOCUMENTOS ──────────────────────────────────────────────────────────
     Los PDF que se descargan desde Inicio, abajo del todo: un botón por cada uno, en este orden.
       titulo:  lo que pone el botón.
       archivo: dónde está. Sube el PDF a la carpeta assets/ con un nombre sin tildes ni
                espacios y ponlo aquí. También vale una dirección completa (https://…).
     Ejemplo, para añadir uno:
       { titulo: 'Calendario', archivo: 'assets/calendario.pdf' },  */
  documentos: [
    { titulo: 'Acta',                        archivo: 'assets/acta.pdf' },
    { titulo: 'Reglamento',                  archivo: 'assets/reglamento.pdf' },
    { titulo: 'Exención de responsabilidad', archivo: 'assets/exencion-responsabilidad.pdf' },
  ],

  /* ── ENLACES ─────────────────────────────────────────────────────────────
     Enlaces de fuera. Uno vacío ('') hace que su botón no salga.
       spotify: el botón «Playlist en Spotify» de Inicio, abajo del todo.
       youtube: «Lista completa en YouTube», debajo de los resúmenes en vídeo.  */
  enlaces: {
    spotify: 'https://open.spotify.com/playlist/4ED3CETGtGm8VYAhcC4Ok5?si=TRYceS8WTd-7zoKMXp3-Gg',
    youtube: 'https://youtube.com/playlist?list=PLTptgVdQcUSUE0YFK4LhRHxyxqTH96nJh&si=cMLi67cImjm7jOeQ',
  },

  /* ── INICIO ──────────────────────────────────────────────────────────────
     Números de la pestaña Inicio.  */
  inicio: {
    tusPartidosALaVista: 5,   // «Tu temporada»: filas de «Tus partidos» antes de «Ver todos»
    segundosCarrusel: 5,      // «Líderes» en el móvil: cada cuántos segundos pasa de tarjeta
  },

  /* ── VÍDEOS ──────────────────────────────────────────────────────────────
     Los vídeos de YouTube aparte de los resúmenes. Para que no salgan, pon su interruptor
     (arriba, en «mostrar») a false; o aquí, null.
       videoDestacado: la tarjeta de Inicio. titulo: lo que se lee en ella; url: el enlace.
       videoAgujero:   el vídeo de la píldora del agujero «???» (no lo ve quien ya ha votado).
     Ejemplo: videoDestacado: { titulo: 'Resumen de la temporada', url: 'https://youtu.be/…' },  */
  videoDestacado: { titulo: 'Propuesta: Temporada 2', url: 'https://youtu.be/A30ku8VNdqg' },
  videoAgujero: { url: 'https://youtu.be/A30ku8VNdqg' },

  /* ── CALENDARIO ──────────────────────────────────────────────────────────
     El ID del Google Calendar del que sale «Próximo partido» en Inicio. Si lo cambias, cámbialo
     también en CALENDARIO_ID de apps-script/votos.gs (los avisos de partidos salen de ahí).  */
  calendario: '38a5afd4c120a661ffbf3e4392af235b395891931485fb16ebca3e152524e5c0@group.calendar.google.com',

  /* ── SUBIR IMÁGENES ──────────────────────────────────────────────────────
     Dónde sube el portal de admin (Partidos) las fotos de los partidos y de las fechas: tu
     Cloudinary. nube: el «cloud name»; preset: un «upload preset» sin firma (Unsigned) creado
     en Cloudinary con este mismo nombre. Los dos son públicos: no hay ninguna clave aquí.
     Con preset: '' no se sube nada y se pega el enlace a mano.  */
  cloudinary: { nube: 'dnd3g3zgm', preset: 'shits-league-portal' },

  /* ── USUARIOS Y ADMINS ───────────────────────────────────────────────────
     Ya no están aquí: las cuentas y sus permisos (Temporada, Partidos, Usuarios,
     Notificaciones, Rush) se gestionan en el portal de admin (Usuarios), que los guarda en
     Supabase. El código nunca se guarda, solo su huella.  */
};
