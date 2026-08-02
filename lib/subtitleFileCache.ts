/**
 * Cache en memoria de archivos de subtitulos ya descargados.
 *
 * La verificacion por duracion baja los mejores candidatos de OpenSubtitles;
 * segundos despues el proxy pedia el mismo archivo otra vez desde la misma
 * IP, y ese segundo viaje era el que el rate limit mataba: la pelicula abria
 * con "Subtitle unavailable". Guardando los bytes del primer viaje, el proxy
 * sirve sin volver a salir.
 */

/**
 * Cabeceras para bajar de OpenSubtitles.
 *
 * El Referer NO es decorativo: medido contra dl.opensubtitles.org desde la
 * EC2, con el da 200 y sin el da 403 al instante. La verificacion las pedia
 * sin el, se comia doce 403 seguidos, y ese estallido desde una sola IP
 * tumbaba tambien las peticiones legitimas del proxy. Viven aqui para que los
 * dos caminos no se vuelvan a desincronizar.
 */
export function subtitleFetchHeaders(): Record<string, string> {
  return {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36",
    Accept: "*/*",
    Referer: "https://sub.wyzie.io/",
  };
}

// Una hora: tiene que cubrir la pelicula entera. Si los bytes se vencen a la
// mitad, un cambio de subtitulo obliga a volver a OpenSubtitles y ahi es
// donde aparecen los 403 aleatorios. Un .srt pesa ~100 KB, asi que 150
// entradas son ~15 MB: nada para la instancia.
const TTL_MS = 1000 * 60 * 60;
const MAX_ENTRIES = 150;

const cache = new Map<string, { buffer: ArrayBuffer; expiresAt: number }>();

/** ¿Tenemos los bytes de este archivo? Lo que esta en cache no puede fallar. */
export function hasSubtitleFile(url: string): boolean {
  const hit = cache.get(url);
  return Boolean(hit && Date.now() < hit.expiresAt);
}

export function cacheSubtitleFile(url: string, buffer: ArrayBuffer) {
  // Map itera en orden de insercion: borrar el primero es borrar el mas viejo.
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }

  cache.set(url, { buffer, expiresAt: Date.now() + TTL_MS });
}

export function getCachedSubtitleFile(url: string): ArrayBuffer | null {
  const hit = cache.get(url);

  if (!hit) return null;

  if (Date.now() >= hit.expiresAt) {
    cache.delete(url);
    return null;
  }

  return hit.buffer;
}
