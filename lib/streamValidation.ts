/**
 * Valida que un stream sea REPRODUCIBLE, no solo que exista.
 *
 * Nace de un caso real: un proveedor devolvia HTTP 200 con un playlist de 2223
 * segmentos, y cada segmento era un PNG de verdad (bytes 89 50 4E 47). Otro
 * devolvia la pagina de desafio de Cloudflare donde iba el playlist. Los dos
 * pasaban cualquier prueba basada en "responde 200 y hay URL".
 *
 * Lo unico que no se puede falsear son los bytes del contenedor de video.
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/**
 * Las mismas cabeceras que usa /api/stream. Tienen que ser identicas: si se
 * valida con unas y se reproduce con otras, la validacion no predice nada.
 */
export function upstreamHeaders(
  range?: string | null,
  referer?: string | null,
): Record<string, string> {
  // Cada CDN valida el Referer contra SU dominio. Mandarle el de otro
  // proveedor devuelve 403 o 404 aunque el stream este perfectamente vivo.
  const ref = referer || "https://www.vidking.net/";

  let origin = ref.replace(/\/$/, "");
  try {
    origin = new URL(ref).origin;
  } catch {
    // Referer con formato raro: se usa tal cual.
  }

  return {
    "User-Agent": UA,
    Referer: ref,
    Origin: origin,
    Accept: "*/*",
    Connection: "keep-alive",
    ...(range ? { Range: range } : {}),
  };
}

const PLAYLIST_MARKER = "#EXTM3U";
const MAX_DEPTH = 3;
const TIMEOUT_MS = 12000;

export type ValidationResult = {
  ok: boolean;
  /** Que se encontro: mpeg-ts, fmp4, o el motivo del rechazo. */
  detail: string;
};

function looksLikeMpegTs(bytes: Uint8Array) {
  // Byte de sincronia del contenedor MPEG-TS.
  return bytes.length > 0 && bytes[0] === 0x47;
}

/**
 * Un MP4 empieza con [tamano de 4 bytes][tipo de caja de 4 bytes].
 *
 * Solo buscar "ftyp" no basta: esa caja va en el segmento de INICIALIZACION.
 * Los segmentos de media de un MP4 fragmentado arrancan con "styp", "moof" o
 * "sidx", asi que exigir ftyp descartaba streams perfectamente reproducibles.
 */
const MP4_BOXES = ["ftyp", "styp", "moof", "sidx", "moov", "emsg"];

function looksLikeFmp4(bytes: Uint8Array) {
  if (bytes.length < 8) return false;

  const box = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);

  return MP4_BOXES.includes(box);
}

/**
 * Lee solo el principio del cuerpo y corta la descarga.
 *
 * NO se usa la cabecera Range: varios de estos CDN responden 404 a un Range
 * sobre un playlist, asi que la "optimizacion" acababa rechazando streams
 * sanos. Cancelar el lector logra lo mismo — no bajar 12MB — sin pedir nada
 * raro que el origen pueda rechazar.
 */
async function fetchHead(url: string, referer?: string | null) {
  const res = await fetch(url, {
    headers: upstreamHeaders(null, referer),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok || !res.body) {
    return { status: res.status, bytes: new Uint8Array() };
  }

  const reader = res.body.getReader();

  try {
    const { value } = await reader.read();
    return { status: res.status, bytes: value ?? new Uint8Array() };
  } finally {
    // Corta la transferencia: no queremos el segmento entero.
    await reader.cancel().catch(() => {});
  }
}

async function fetchFull(url: string, referer?: string | null) {
  const res = await fetch(url, {
    headers: upstreamHeaders(null, referer),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) return { status: res.status, bytes: new Uint8Array() };

  const buffer = await res.arrayBuffer();
  return { status: res.status, bytes: new Uint8Array(buffer) };
}

/**
 * Sigue la cadena playlist -> variante -> segmento y revisa los bytes del
 * primer segmento real.
 */
export async function validateStream(
  streamUrl: string,
  referer?: string | null,
  depth = 0,
): Promise<ValidationResult> {
  if (depth > MAX_DEPTH) {
    return { ok: false, detail: "demasiados niveles de playlist" };
  }

  let sniff;
  try {
    sniff = await fetchHead(streamUrl, referer);
  } catch {
    return { ok: false, detail: "no respondio" };
  }

  if (sniff.bytes.length === 0) {
    return { ok: false, detail: `HTTP ${sniff.status} o cuerpo vacio` };
  }

  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(sniff.bytes.slice(0, 64))
    .trimStart();

  // ¿Es un playlist? Entonces hay que bajar un nivel.
  if (head.startsWith(PLAYLIST_MARKER)) {
    let body: string;
    try {
      // Ahora si completo: necesitamos la lista entera para sacar la 1a entrada.
      const full = await fetchFull(streamUrl, referer);
      body = new TextDecoder("utf-8", { fatal: false }).decode(full.bytes);
    } catch {
      return { ok: false, detail: "playlist ilegible" };
    }

    const firstEntry = body
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#"));

    if (!firstEntry) {
      return { ok: false, detail: "playlist sin entradas" };
    }

    let next: string;
    try {
      next = new URL(firstEntry, streamUrl).href;
    } catch {
      return { ok: false, detail: "entrada de playlist invalida" };
    }

    return validateStream(next, referer, depth + 1);
  }

  if (looksLikeMpegTs(sniff.bytes)) return { ok: true, detail: "mpeg-ts" };
  if (looksLikeFmp4(sniff.bytes)) return { ok: true, detail: "fmp4" };

  // Aqui caen los PNG disfrazados y las paginas de desafio de Cloudflare.
  const isHtml = head.toLowerCase().startsWith("<!doctype") || head.startsWith("<html");
  const magic = Array.from(sniff.bytes.slice(0, 4))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");

  return {
    ok: false,
    detail: isHtml ? "devolvio HTML, no video" : `no es video (bytes: ${magic})`,
  };
}
