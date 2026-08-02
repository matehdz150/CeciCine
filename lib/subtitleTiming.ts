/**
 * Verificacion de sincronia por duracion.
 *
 * El filtro por titulo confirma que el subtitulo es de la obra correcta, pero
 * no del corte correcto. Midiendo archivos reales: el "Interstellar" con 41
 * min de dialogos era un documental del Discovery Channel, y el "Godfather
 * part1" de 94 min era el CD1 de un rip partido en dos. Ambos pasaban el
 * filtro de titulo. Donde cae el ultimo dialogo contra la duracion real los
 * delata a los dos.
 */

const TIMESTAMP = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/g;

/** Segundos del ultimo timestamp de un SRT/VTT, o null si no parece uno. */
export function lastCueSeconds(text: string): number | null {
  let last: number | null = null;

  for (const match of text.matchAll(TIMESTAMP)) {
    const [, h, m, s, ms] = match;
    const seconds =
      Number(h) * 3600 +
      Number(m) * 60 +
      Number(s) +
      Number(ms.padEnd(3, "0")) / 1000;

    if (last === null || seconds > last) last = seconds;
  }

  return last;
}

/**
 * ¿El ultimo dialogo cae donde deberia?
 *
 * Los creditos empiezan antes del final, asi que lo normal medido es 97-101%.
 * El margen inferior es generoso porque algunas peliculas cierran con minutos
 * de creditos; 90% ya solo lo cruzan archivos de otro corte u otra obra.
 */
export function durationMatches(
  lastCue: number,
  runtimeSeconds: number,
): boolean {
  if (runtimeSeconds <= 0) return true;

  const ratio = lastCue / runtimeSeconds;
  return ratio >= 0.82 && ratio <= 1.05;
}

/**
 * Etiqueta corta y legible para el menu del player, sacada del release.
 * "Interstellar.2014.720p.BluRay.x264.DTS-WiKi" -> "720p BluRay DTS-WiKi".
 * Sin esto, dos opciones en espanol se muestran identicas y elegir la
 * segunda es una loteria.
 */
export function releaseLabel(release?: string, fileName?: string): string {
  const raw = (release || fileName || "").trim();
  if (!raw) return "";

  const tokens = raw
    .replace(/\.(srt|vtt|sub|ssa|ass)$/i, "")
    .split(/[.\s_\-[\]()]+/)
    .filter(Boolean);

  const KEEP =
    /^(480p|720p|1080p|2160p|4k|bluray|brrip|bdrip|blu|web|webrip|web-dl|webdl|hdtv|dvd|dvdrip|dvdscr|cam|hdcam|ts|imax|extended|unrated|remastered|director'?s|proper|repack|yify|yts|rarbg|axxo|maxspeed|klaxxon|wiki|daa|sparks|amiable|geckos|drones|fgt|cm8|evo|ntb|ion10|reward|flawl3ss)$/i;

  const kept: string[] = [];

  for (const token of tokens) {
    if (KEEP.test(token) && !kept.some((k) => k.toLowerCase() === token.toLowerCase())) {
      kept.push(token);
    }
    if (kept.length >= 3) break;
  }

  // Sin tokens reconocibles, los ultimos pedazos del nombre distinguen mas
  // que los primeros (que suelen ser el titulo repetido).
  if (kept.length === 0 && tokens.length > 0) {
    return tokens.slice(-2).join(" ").slice(0, 24);
  }

  return kept.join(" ");
}
