import { NextRequest } from "next/server";
import { upstreamHeaders } from "@/lib/streamValidation";

/**
 * Proxy de playlists y segmentos.
 *
 * La deteccion de playlist va por CONTENIDO, no por extension ni content-type:
 * varios proveedores sirven sus .m3u8 disfrazados de .jpg. Confiar en la
 * extension hacia que el playlist se entregara sin reescribir, y el navegador
 * acababa pidiendo init.mp4 y los segmentos a un dominio donde no existen —
 * con el video mostrando la duracion pero cargando para siempre.
 */

const PLAYLIST_MARKER = "#EXTM3U";

/**
 * Cambiar esto invalida de golpe todo lo cacheado por el proxy.
 *
 * Hizo falta porque una version anterior entrego playlists disfrazados de .jpg
 * por la rama de segmentos, con Cache-Control immutable a un ano. Quedaron
 * guardados sin reescribir tanto en CloudFront como en el navegador de quien
 * los cargo, y el navegador no se puede invalidar desde el servidor: la unica
 * salida es que la URL cambie.
 */
const PROXY_VERSION = "2";

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");

  if (!url) {
    return new Response("Missing url", { status: 400 });
  }

  // Referer que exige el CDN de ESTE proveedor. Viaja en la URL porque el
  // proxy es sin estado y cada playlist puede venir de un origen distinto.
  const referer = req.nextUrl.searchParams.get("ref");

  const range = req.headers.get("range");

  const res = await fetch(url, { headers: upstreamHeaders(range, referer) });

  if (!res.ok || !res.body) {
    return new Response("Upstream error", { status: res.status || 502 });
  }

  // Se lee el primer trozo para saber que es. Si resulta ser un segmento, se
  // vuelve a poner al frente del flujo y no se descarga nada de mas.
  const reader = res.body.getReader();
  const first = await reader.read();
  const firstChunk = first.value ?? new Uint8Array();

  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(firstChunk.slice(0, 32))
    .trimStart();

  // =========================
  // 🎯 PLAYLIST
  // =========================
  if (head.startsWith(PLAYLIST_MARKER)) {
    const parts: Uint8Array[] = [firstChunk];

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) parts.push(value);
    }

    const total = parts.reduce((n, p) => n + p.length, 0);
    const joined = new Uint8Array(total);
    let offset = 0;
    for (const p of parts) {
      joined.set(p, offset);
      offset += p.length;
    }

    const text = new TextDecoder("utf-8", { fatal: false }).decode(joined);
    const base = new URL(url);

    // El referer se arrastra a variantes y segmentos: si se pierde a mitad de
    // la cadena, el CDN rechaza justo los segmentos.
    const refSuffix = referer ? `&ref=${encodeURIComponent(referer)}` : "";

    const proxied = (target: string) =>
      `/api/stream?url=${encodeURIComponent(new URL(target, base).href)}` +
      `${refSuffix}&v=${PROXY_VERSION}`;

    const rewritten = text
      .split("\n")
      .map((rawLine) => {
        const line = rawLine.replace(/\r$/, "");

        if (line.trim() === "") return line;

        // Varios tags llevan la URL dentro de un atributo URI="..." —
        // #EXT-X-MAP (init de fMP4), #EXT-X-KEY (cifrado), #EXT-X-MEDIA
        // (audio alterno). Sin reescribirlos, el navegador los pide directo
        // al origen y truena por CORS o por Referer.
        if (line.startsWith("#")) {
          return line.replace(
            /URI="([^"]+)"/g,
            (_match, target: string) => `URI="${proxied(target)}"`,
          );
        }

        // Linea suelta: variante (en master) o segmento (en media playlist).
        return proxied(line);
      })
      .join("\n");

    return new Response(rewritten, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      },
    });
  }

  // =========================
  // 🎯 SEGMENTO
  // =========================
  const headers = new Headers();

  const passHeaders = [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "etag",
  ];

  passHeaders.forEach((h) => {
    const value = res.headers.get(h);
    if (value) headers.set(h, value);
  });

  headers.set("Access-Control-Allow-Origin", "*");

  if (!headers.has("accept-ranges")) {
    headers.set("Accept-Ranges", "bytes");
  }

  // 🚀 CACHE: el segmento es inmutable y la cache key ya incluye la URL
  // firmada del origen, asi que una URL nueva = entrada nueva. Ignoramos el
  // Cache-Control del origen (suele ser no-cache) para que CloudFront pueda
  // servir los segmentos sin volver a pegarle a la EC2.
  // Solo los segmentos de verdad se cachean para siempre. Si algo llega aqui
  // sin ser video (un playlist mal detectado, un error del origen), cachearlo
  // un ano convierte un fallo momentaneo en uno permanente.
  const looksLikeMedia =
    firstChunk[0] === 0x47 || // MPEG-TS
    (firstChunk.length >= 8 &&
      ["ftyp", "styp", "moof", "sidx"].includes(
        String.fromCharCode(...firstChunk.slice(4, 8)),
      ));

  headers.set(
    "Cache-Control",
    looksLikeMedia
      ? "public, max-age=31536000, immutable"
      : "no-store",
  );

  // El primer trozo ya se leyo para identificar el contenido: se reinyecta
  // antes de seguir con el resto del flujo.
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      if (firstChunk.length > 0) controller.enqueue(firstChunk);
      if (first.done) controller.close();
    },
    async pull(controller) {
      const { done, value } = await reader.read();

      if (done) {
        controller.close();
        return;
      }

      if (value) controller.enqueue(value);
    },
    cancel(reason) {
      void reader.cancel(reason);
    },
  });

  return new Response(body, {
    status: res.status,
    headers,
  });
}
