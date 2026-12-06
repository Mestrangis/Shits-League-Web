/* ═══════════════════════════════════════════════
   SHITS LEAGUE — votacion-t2-animaciones.js
   Lo que se MUEVE en la votación de la Temporada 2, aparte de la lógica
   (js/votacion-t2.js y js/agujero-app.js no deciden nada aquí). Para poner las
   animaciones definitivas basta con cambiar este archivo (y css/votacion-t2.css):
   cada función recibe el elemento y devuelve una promesa, o nada, cuando acaba.
═══════════════════════════════════════════════ */

export const animaciones = {
  // Del agujero a la votación: la cámara se mete en el agujero. control: lo que devuelve
  // montarAgujero (js/agujero.js); control.entrar() hace crecer el agujero hasta llenar la pantalla
  entrar: control => control.entrar(),

  // Cada pantalla nueva del flujo: las condiciones, los resultados y la confirmación del voto
  mostrar: el => { el.classList.add('vt-aparece'); },

  // Con el voto ya guardado, antes de pasar a los resultados. el: la confirmación; si: true/false
  votado: () => Promise.resolve(),
};
