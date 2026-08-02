import {
  buildExtractorUrl,
  getExtractorServiceUrls,
} from "@/lib/extractorService";
import {
  buildUrl,
  needsImdb,
  rankedProviders,
  recordAttempt,
} from "@/lib/providers";
import { getImdbId } from "@/lib/tmdb";
import { markRealPlayback } from "@/lib/extractorLoad";
import { validateStream } from "@/lib/streamValidation";
import { getWyzieSubs } from "@/lib/getSubs";
import { limitSubtitles } from "@/lib/subtitleSelection";
import { NextRequest } from "next/server";

type Subtitle = {
  url: string;
  lang: string;
};

type PlayResult = {
  success: true;
  stream: string;
  subtitles: Subtitle[];
  provider: string;
};

type ExtractorResponse = {
  stream?: string;
  referer?: string | null;
  isMaster?: boolean;
  subtitles?: string[];
};

type CacheEntry = {
  data: PlayResult;
  expiresAt: number;
};

// 10 min: las URLs firmadas de los proveedores caducan pronto, y una entrada
// vieja deja la pelicula rota hasta que expire.
const CACHE_TTL_MS = 1000 * 60 * 10;

// 🔥 cache simple con TTL (puedes cambiar a Redis después)
const cache = new Map<string, CacheEntry>();

// Barrido al mismo ritmo que el TTL: las entradas vencidas no se quedan
// ocupando memoria hasta media hora despues.
setInterval(() => {
  const now = Date.now();

  for (const [key, value] of cache.entries()) {
    if (now >= value.expiresAt) {
      cache.delete(key);
    }
  }

  console.log("🧹 cache cleaned:", cache.size);
}, CACHE_TTL_MS);

type PlayFailure = { success: false; error?: string };

/**
 * Extracciones en curso, por tmdbId.
 *
 * Hace falta por el precalentado: al abrir la ficha se dispara una extraccion
 * en segundo plano, y si le das a Reproducir antes de que acabe, sin esto se
 * lanzaria una SEGUNDA extraccion compitiendo por el unico Chromium. Asi la
 * segunda peticion se cuelga de la primera.
 */
const inFlight = new Map<string, Promise<PlayResult | PlayFailure>>();

export async function GET(req: NextRequest) {
  const tmdbId = req.nextUrl.searchParams.get("tmdbId");

  if (!tmdbId) {
    return Response.json({ success: false });
  }

  // ⚡ CACHE HIT
  const cached = cache.get(tmdbId);

  if (cached) {
    if (Date.now() < cached.expiresAt) {
      console.log("⚡ cache hit:", tmdbId);
      return Response.json(cached.data);
    }

    console.log("🗑️ cache expired:", tmdbId);
    cache.delete(tmdbId);
  }

  // Ya se esta extrayendo este titulo: esperamos ese mismo resultado.
  const pending = inFlight.get(tmdbId);

  if (pending) {
    console.log("⏳ enganchado a extraccion en curso:", tmdbId);
    return Response.json(await pending);
  }

  const work = resolvePlay(tmdbId);
  inFlight.set(tmdbId, work);

  try {
    return Response.json(await work);
  } finally {
    inFlight.delete(tmdbId);
  }
}

async function resolvePlay(tmdbId: string): Promise<PlayResult | PlayFailure> {
  const extractorServiceUrls = getExtractorServiceUrls();

  console.log("🧩 extractor env raw:", process.env.EXTRACTOR_SERVICE_URL ?? "(unset)");
  console.log("🧩 extractor candidates:", extractorServiceUrls);

  // El orden ya no esta en el codigo: sale de DynamoDB, ordenado por lo que
  // se aprendio de intentos reales y de las verificaciones programadas.
  const providers = await rankedProviders();

  if (providers.length === 0) {
    console.log("⚠️ no hay proveedores habilitados en la tabla");
    return { success: false, error: "sin proveedores" };
  }

  // Presupuesto global: CloudFront corta a los 60s. Mejor devolver el error
  // bonito con boton de reintentar que quemarse y entregar un 504 pelon.
  // La verificacion programada cede el paso mientras haya gente viendo.
  markRealPlayback();

  // CloudFront corta el origen a los 60s: 52 deja margen para responder el
  // error bonito en vez de que el usuario reciba un 504 pelon.
  const deadline = Date.now() + 52000;

  // Algunos proveedores solo aceptan id de IMDB. Se resuelve una vez, y solo
  // si de verdad hace falta: es una peticion extra a TMDB.
  const imdbId = providers.some((p) => needsImdb(p, "movie"))
    ? await getImdbId(tmdbId)
    : null;

  for (const provider of providers) {
    if (Date.now() > deadline) {
      console.log("⏱️ presupuesto agotado, quedan sin probar");
      break;
    }

        // Sin el id que pide, la URL saldria incompleta y el fallo seria del
    // proveedor sin serlo.
    if (needsImdb(provider, "movie") && !imdbId) {
      console.log("⏭️ requiere id de IMDB y no lo tenemos:", provider.name);
      continue;
    }

    const url = buildUrl(provider, "movie", tmdbId, undefined, undefined, imdbId);
    const startedAt = Date.now();

    console.log("🔍 probando:", provider.name, url);

    try {
      const controller = new AbortController();

      // El limite por proveedor sale del presupuesto que queda, no de un
      // numero fijo. Estaba en 25s mientras la extraccion tarda de 12 a 28,
      // asi que cancelabamos justo antes de que funcionara.
      const remaining = deadline - Date.now();
      const attemptTimeout = Math.max(Math.min(remaining, 35000), 8000);

      setTimeout(() => controller.abort(), attemptTimeout);

      console.log("⏱️ esperando extractor...");

      let data: ExtractorResponse | null = null;

      for (const extractorServiceUrl of extractorServiceUrls) {
        // Corto a proposito: los proveedores que funcionan resuelven entre 4
        // y 21 segundos. Darles mas solo hace que un proveedor muerto se coma
        // el presupuesto y no alcancemos a probar el siguiente.
        const extractorUrl = buildExtractorUrl(
          extractorServiceUrl,
          url,
          Math.min(Math.max(attemptTimeout - 3000, 10000), 25000),
        );

        try {
          console.log("🛰️ extractor:", extractorUrl);

          const response = await fetch(extractorUrl, {
            signal: controller.signal,
          });

          if (!response.ok) {
            const errorBody = await response.text().catch(() => "");
            console.log(
              "❌ extractor status:",
              response.status,
              response.statusText,
              extractorUrl,
            );
            if (errorBody) {
              console.log("❌ extractor body:", errorBody.slice(0, 500));
            }
            continue;
          }

          data = (await response.json()) as ExtractorResponse;
          break;
        } catch (extractorError: unknown) {
          if (
            extractorError instanceof Error &&
            extractorError.name === "AbortError"
          ) {
            throw extractorError;
          }

          console.log(
            "💀 extractor fetch failed:",
            extractorUrl,
            extractorError instanceof Error
              ? extractorError.message
              : extractorError,
          );
          if (extractorError instanceof Error && extractorError.stack) {
            console.log("💀 extractor stack:", extractorError.stack);
          }
        }
      }

      if (!data) {
        // El extractor no contesto: eso NO es culpa del proveedor. Anotarlo
        // como fallo suyo hundia en el ranking a proveedores perfectamente
        // buenos cada vez que Chromium estaba saturado.
        console.log("❌ extractor no disponible (no se culpa al proveedor):", url);
        continue;
      }

      console.log("📦 extractor response:", data);

      if (!data.stream) {
        console.log("❌ sin stream:", url);
        void recordAttempt(provider.name, { ok: false });
        continue;
      }

      // Ultima linea de defensa: aunque la verificacion programada lo haya
      // marcado bueno, puede haberse descompuesto desde entonces. Cuesta un
      // par de peticiones con Range y evita mandarle PNG al reproductor.
      const valid = await validateStream(data.stream, data.referer);

      if (!valid.ok) {
        console.log("🚫 stream no reproducible:", provider.name, valid.detail);
        void recordAttempt(provider.name, { ok: false });
        continue;
      }

      console.log("🏆 ganador:", provider.name, valid.detail, url);

      // Cada reproduccion real alimenta el ranking: no hacen falta pruebas
      // sinteticas para los proveedores que ya estamos usando.
      void recordAttempt(provider.name, {
        ok: true,
        ms: Date.now() - startedAt,
        cdn: (() => {
          try {
            return new URL(data.stream).hostname;
          } catch {
            return undefined;
          }
        })(),
        isMaster: data.isMaster,
      });

      // 🎬 SUBS
      let wyzieSubs: Subtitle[] = [];

      try {
        wyzieSubs = await getWyzieSubs(tmdbId);
      } catch {
        console.log("⚠️ wyzie fallback");
      }

      const finalSubs =
        wyzieSubs.length > 0
          ? wyzieSubs
          : (data.subtitles || []).map((s: string) => ({
              url: s,
              lang: "unknown",
            }));

      const selectedSubtitles = limitSubtitles(finalSubs);

      const result: PlayResult = {
        success: true,
        stream: `/api/stream?url=${encodeURIComponent(data.stream)}` +
          (data.referer ? `&ref=${encodeURIComponent(data.referer)}` : "") +
          "&v=2",
        subtitles: selectedSubtitles.map((s) => ({
          url: `/api/subtitle?url=${encodeURIComponent(s.url)}`,
          lang: s.lang,
        })),
        provider: provider.name,
      };

      // 💾 guardar cache
      cache.set(tmdbId, {
        data: result,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });

      return result;
    } catch (e: unknown) {
      if (e instanceof Error && e.name === "AbortError") {
        // Timeout nuestro, no negativa del proveedor: no cuenta como fallo.
        console.log("⏱️ timeout propio, sin penalizar:", url);
      } else {
        console.log("💀 error:", url, e instanceof Error ? e.message : e);
        void recordAttempt(provider.name, { ok: false });
      }
    }
  }

  return { success: false, error: "no provider worked" };
}
