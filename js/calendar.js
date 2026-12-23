/* ═══════════════════════════════════════════════
   SHITS LEAGUE — calendar.js
   Lee próximos partidos desde Google Calendar API pública.
   El calendario debe estar compartido públicamente.
═══════════════════════════════════════════════ */

// TODO: reemplaza con tu Calendar ID y API Key
const CALENDAR_ID  = AJUSTES_LIGA.calendario;
const CALENDAR_KEY = 'AIzaSyC5TLnk-zGTAia4HZNvv77PgY2FtXYfhdc';

// Devuelve los próximos N eventos del calendario; con diasAtras, también los de esos días
async function fetchProximosPartidos(maxResults = 5, diasAtras = 0) {
  if (CALENDAR_ID.startsWith('TU_')) return null;
  try {
    const now = new Date(Date.now() - diasAtras * 86400000).toISOString();
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CALENDAR_ID)}/events`
      + `?key=${CALENDAR_KEY}`
      + `&timeMin=${now}`
      + `&maxResults=${maxResults}`
      + `&singleEvents=true`
      + `&orderBy=startTime`;
    const res  = await fetch(url);
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message || `HTTP ${res.status}`);   // sin leer: se queda lo que había
    return (json.items || []).map(ev => ({
      titulo:  ev.summary || '',
      fecha:   ev.start?.dateTime || ev.start?.date || '',
      fin:     ev.end?.dateTime || ev.end?.date || '',
      lugar:   ev.location || '',
      desc:    ev.description || '',
    }));
  } catch (e) {
    console.warn('[calendar] No se pudo cargar el calendario:', e);
    return null;
  }
}
