/**
 * El extractor tiene UNA sola instancia de Chromium, compartida entre las
 * reproducciones reales y la verificacion programada.
 *
 * Sin coordinacion pasa lo peor de los dos mundos: al usuario se le encola la
 * pelicula y ademas los proveedores buenos quedan marcados como fallidos por
 * un timeout que no fue culpa suya.
 */

let lastRealPlayback = 0;

/** La llama /api/play en cada intento real. */
export function markRealPlayback() {
  lastRealPlayback = Date.now();
}

/** Minutos de gracia tras el ultimo uso real antes de permitir verificar. */
const QUIET_PERIOD_MS = 1000 * 60 * 3;

export function isBusyWithRealTraffic() {
  return Date.now() - lastRealPlayback < QUIET_PERIOD_MS;
}

export function minutesUntilQuiet() {
  const remaining = QUIET_PERIOD_MS - (Date.now() - lastRealPlayback);
  return Math.max(Math.ceil(remaining / 60000), 0);
}
