/* ═══════════════════════════════════════════════════════════════════════════
   AJUSTES DE LA SHITS LEAGUE

   Qué es: lo que se puede cambiar a mano, sin tocar nada más.
   Cómo cambiar algo: edita este archivo y haz push. Los móviles lo reciben solos
   la siguiente vez que abran la app. No hace falta subir CACHE_NAME.
   Si algo está mal escrito, la web no se rompe: usa el valor por defecto y lo avisa
   en la consola del navegador.
   Los textos van entre comillas 'así' (si llevan un apóstrofo, entre "comillas dobles").

   Los ajustes de las animaciones de Rush están en js/slr/partido/ajustes.js.

   El repo es público: aquí NO va ninguna clave secreta ni ningún código en claro.
═══════════════════════════════════════════════════════════════════════════ */

var AJUSTES = {

  /* ── TEMPORADAS ──────────────────────────────────────────────────────────
     De la más nueva a la más vieja: el orden importa.
       id:       corto y sin espacios. No lo cambies en una temporada que ya existe.
       nombre:   el que se ve. Lo de después («26/27») es lo que sale en el móvil.
       jornadas: las previstas, para la barra de Inicio. null: sin decidir.
       hoja:     el ID de su hoja de cálculo. '': temporada vacía.
       rush:     true si Rush existe en esta temporada. Si no, no lo pongas.
       puntuacion: cuánto suma cada partido en la clasificación de ESTA temporada.
                 victoria, empate y derrota, y lo del capitán. Lo que no pongas: 0 (y el
                 capitán, lo mismo que el resto). null: sin puntuación; la clasificación se
                 ordena por partidos ganados y luego por goles, sin columna de puntos.
       imagenes: solo para las de antes de la web, en vez de hoja y jornadas.
     Ojo, una temporada nueva también hay que añadirla, con su hoja, a HOJAS en
     apps-script/votos.gs (y publicar el script), o no se podrá votar en ella.
     Cuál está en curso NO se decide aquí: es el botón «Empezar la temporada» del
     panel de admin, en tu perfil.
     Ejemplo: { id: '27-28', nombre: 'Temporada 27/28', jornadas: 18, hoja: 'ID-de-la-hoja', rush: true },  */
  temporadas: [
    { id: '26-27', nombre: '???', jornadas: null, hoja: '1UW3JRsjC8DHPsMwz9LjyRrqPo2SVTBUtiLkpL8LqCIg', rush: true,
      // Por definir. Puede ser una puntuación totalmente distinta (sin capitanes, sin empates…). Cuando se sepa, se programa aquí
      puntuacion: null,
    },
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

  /* ── ENLACES ─────────────────────────────────────────────────────────────
     Los de Inicio. Un enlace vacío ('') hace que ese botón no salga.
     Pueden ser una dirección completa o un archivo del repo ('assets/acta.pdf').  */
  enlaces: {
    spotify:    'https://open.spotify.com/playlist/4ED3CETGtGm8VYAhcC4Ok5?si=TRYceS8WTd-7zoKMXp3-Gg',
    youtube:    'https://youtube.com/playlist?list=PLTptgVdQcUSUE0YFK4LhRHxyxqTH96nJh&si=cMLi67cImjm7jOeQ',   // la lista de resúmenes
    acta:       'assets/acta.pdf',
    reglamento: 'assets/reglamento.pdf',
  },

  /* ── USUARIOS ────────────────────────────────────────────────────────────
     Ya no están aquí: se gestionan en el panel de admin (tu perfil → Usuarios), que las
     guarda en Supabase. El código nunca se guarda, solo su huella.  */

  /* ── TEXTOS ──────────────────────────────────────────────────────────────  */
  textos: {
    eslogan: 'La liga que nunca debió existir —',                                 // encima de SHITS LEAGUE
    frase: 'Es una mierda! Es la mayor mierda que he visto en toda mi vida.',     // debajo de SHITS LEAGUE
    sinEmpezar: 'La temporada aún no ha empezado',                                // cuando una temporada no tiene partidos
  },

  /* ── INICIO ──────────────────────────────────────────────────────────────  */
  inicio: {
    tusPartidosALaVista: 5,   // filas de «Tus partidos» antes de «Ver todos»
    segundosCarrusel: 5,      // cada cuánto pasa de tarjeta el carrusel de Líderes en el móvil
  },

  /* ── VÍDEO DESTACADO ─────────────────────────────────────────────────────
     Una tarjeta con un vídeo de YouTube en Inicio, debajo de la del Wrapped, aparte de
     los resúmenes. titulo: lo que se lee en la tarjeta; url: el enlace de YouTube.
     Para quitarla, pon:  videoDestacado: null,  */
  //videoDestacado: null,
  videoDestacado: { titulo: 'Propuesta: Temporada 2', url: 'https://youtu.be/A30ku8VNdqg' },
   
  /* ── VÍDEO EN EL AGUJERO ─────────────────────────────────────────────────
     Un acceso al vídeo dentro del agujero de la temporada «???» (no a quien ya ha votado).
     Aparte del vídeo destacado de Inicio. Para quitarlo, pon:  videoAgujero: null,  */
  videoAgujero: { url: 'https://youtu.be/A30ku8VNdqg' },

  /* ── CALENDARIO ──────────────────────────────────────────────────────────
     El ID del Google Calendar del que sale «Próximo partido». Si lo cambias, cámbialo
     también en CALENDARIO_ID de apps-script/votos.gs (los avisos de partidos salen de ahí).  */
  calendario: '38a5afd4c120a661ffbf3e4392af235b395891931485fb16ebca3e152524e5c0@group.calendar.google.com',

  /* ── ADMINS ──────────────────────────────────────────────────────────────
     A quién se le enseñan en su perfil los botones de admin: quién tiene las notificaciones
     activadas, la notificación de prueba y el simulacro. Esto solo los enseña: lo que da
     acceso de verdad es su huella en HUELLAS_ADMIN de apps-script/votos.gs.  */
  admins: ['Marcos'],
};
