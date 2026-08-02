import { NextRequest } from "next/server";
import {
  buildExtractorUrl,
  getExtractorServiceUrls,
} from "@/lib/extractorService";
import { getWyzieSubs } from "@/lib/getSubs";
import { limitSubtitles } from "@/lib/subtitleSelection";

type Subtitle = {
  url: string;
  lang: string;
};

type PlayTvResult = {
  success: true;
  stream: string;
  subtitles: Subtitle[];
  provider: string;
};

type ExtractorResponse = {
  stream?: string;
  referer?: string | null;
  subtitles?: string[];
};

type CacheEntry = {
  data: PlayTvResult;
  expiresAt: number;
};

// 10 min, igual que /api/play. Antes este Map no expiraba nunca: cuando la URL
// firmada del proveedor caducaba, el episodio quedaba roto hasta redesplegar.
const CACHE_TTL_MS = 1000 * 60 * 10;

const cache = new Map<string, CacheEntry>();

setInterval(() => {
  const now = Date.now();

  for (const [key, value] of cache.entries()) {
    if (now >= value.expiresAt) {
      cache.delete(key);
    }
  }

  console.log("🧹 cache TV cleaned:", cache.size);
}, CACHE_TTL_MS);

type PlayTvFailure = { success: false; error?: string };

/**
 * Extracciones en curso. El episodio siguiente se precalienta mientras ves el
 * actual, asi que al saltar hay que engancharse a esa extraccion en vez de
 * lanzar otra contra el unico Chromium.
 */
const inFlight = new Map<string, Promise<PlayTvResult | PlayTvFailure>>();

export async function GET(req: NextRequest) {
  const tmdbId = req.nextUrl.searchParams.get("tmdbId");
  const season = req.nextUrl.searchParams.get("season");
  const episode = req.nextUrl.searchParams.get("episode");

  if (!tmdbId || !season || !episode) {
    return Response.json({ success: false, error: "missing params" }, { status: 400 });
  }

  const cacheKey = `${tmdbId}-${season}-${episode}`;

  // ⚡ cache
  const cached = cache.get(cacheKey);

  if (cached) {
    if (Date.now() < cached.expiresAt) {
      console.log("⚡ cache hit:", cacheKey);
      return Response.json(cached.data);
    }

    console.log("🗑️ cache expired:", cacheKey);
    cache.delete(cacheKey);
  }

  const pending = inFlight.get(cacheKey);

  if (pending) {
    console.log("⏳ enganchado a extraccion en curso:", cacheKey);
    return Response.json(await pending);
  }

  const work = resolveEpisode(tmdbId, season, episode, cacheKey);
  inFlight.set(cacheKey, work);

  try {
    return Response.json(await work);
  } finally {
    inFlight.delete(cacheKey);
  }
}

async function resolveEpisode(
  tmdbId: string,
  season: string,
  episode: string,
  cacheKey: string,
): Promise<PlayTvResult | PlayTvFailure> {
  const extractorServiceUrls = getExtractorServiceUrls();

  console.log("🧩 extractor TV env raw:", process.env.EXTRACTOR_SERVICE_URL ?? "(unset)");
  console.log("🧩 extractor TV candidates:", extractorServiceUrls);

  // 🔥 providers TV (adaptados)
  const providers = [
    (id: string, s: string, e: string) => `https://www.vidking.net/embed/tv/${id}/${s}/${e}`,
    (id: string, s: string, e: string) => `https://vidsrc.xyz/embed/tv/${id}/${s}/${e}`,
    (id: string, s: string, e: string) => `https://vidsrc.to/embed/tv/${id}/${s}/${e}`,
    (id: string, s: string, e: string) => `https://vidsrc.dev/embed/tv/${id}/${s}/${e}`,
    (id: string, s: string, e: string) => `https://vidsrc.me/embed/tv/${id}/${s}/${e}`,
    (id: string, s: string, e: string) => `https://multiembed.mov/?video_id=${id}&tmdb=1&s=${s}&e=${e}`,
  ];

  for (const buildUrl of providers) {
    const url = buildUrl(tmdbId, season, episode);

    console.log("🔍 probando TV:", url);

    try {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 25000);

      let data: ExtractorResponse | null = null;

      for (const extractorServiceUrl of extractorServiceUrls) {
        const extractorUrl = buildExtractorUrl(extractorServiceUrl, url);

        try {
          console.log("🛰️ extractor TV:", extractorUrl);

          const response = await fetch(extractorUrl, {
            signal: controller.signal,
          });

          if (!response.ok) {
            const errorBody = await response.text().catch(() => "");
            console.log(
              "❌ extractor TV status:",
              response.status,
              response.statusText,
              extractorUrl,
            );
            if (errorBody) {
              console.log("❌ extractor TV body:", errorBody.slice(0, 500));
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
            "💀 extractor TV fetch failed:",
            extractorUrl,
            extractorError instanceof Error
              ? extractorError.message
              : extractorError,
          );
          if (extractorError instanceof Error && extractorError.stack) {
            console.log("💀 extractor TV stack:", extractorError.stack);
          }
        }
      }

      if (!data) {
        console.log("❌ extractor TV unavailable para:", url);
        continue;
      }

      console.log("📦 extractor TV:", data);

      if (!data.stream) {
        console.log("❌ sin stream:", url);
        continue;
      }

      console.log("🏆 ganador TV:", url);

      // 🎬 SUBS
      let wyzieSubs: Subtitle[] = [];

      try {
        wyzieSubs = await getWyzieSubs(tmdbId);
      } catch {
        console.log("⚠️ subs fallback");
      }

      const finalSubs =
        wyzieSubs.length > 0
          ? wyzieSubs
          : (data.subtitles || []).map((s: string) => ({
              url: s,
              lang: "unknown",
            }));

      const selectedSubtitles = limitSubtitles(finalSubs);

      const result: PlayTvResult = {
        success: true,
        stream: `/api/stream?url=${encodeURIComponent(data.stream)}` +
          (data.referer ? `&ref=${encodeURIComponent(data.referer)}` : "") +
          "&v=2",
        subtitles: selectedSubtitles.map((s) => ({
          url: `/api/subtitle?url=${encodeURIComponent(s.url)}`,
          lang: s.lang,
        })),
        provider: url,
      };

      cache.set(cacheKey, {
        data: result,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });

      return result;
    } catch (e: unknown) {
      if (e instanceof Error && e.name === "AbortError") {
        console.log("⏱️ timeout:", url);
      } else {
        console.log("💀 error:", url, e instanceof Error ? e.message : e);
      }
    }
  }

  return { success: false, error: "no provider worked" };
}
