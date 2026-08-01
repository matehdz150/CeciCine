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
  subtitles?: string[];
};

type ExtractionWinner = {
  data: ExtractorResponse & { stream: string };
  provider: string;
};

const EXTRACTOR_TIMEOUT_MS = 45_000;
const EXTRACTOR_URLS = [
  "http://extractor-a:3005",
  "http://extractor-b:3005",
  "http://extractor-c:3005",
] as const;

export const dynamic = "force-dynamic";

const noStoreHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

const inFlight = new Map<string, Promise<PlayResult | null>>();

function getStreamRequestHeaders(streamUrl: string) {
  const origin = new URL(streamUrl).origin;

  return {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
    Referer: `${origin}/`,
    Accept: "*/*",
  };
}

function getValidStreamUrl(stream?: string) {
  if (!stream) return null;

  try {
    const parsed = new URL(stream);

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    return stream;
  } catch {
    return null;
  }
}

async function canProxyStream(streamUrl: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);

  try {
    const response = await fetch(streamUrl, {
      cache: "no-store",
      headers: getStreamRequestHeaders(streamUrl),
      signal: controller.signal,
    });

    if (!response.ok) return false;

    const contentType = response.headers.get("content-type") || "";

    if (contentType.includes("mpegurl") || streamUrl.includes(".m3u8")) {
      const text = await response.text();
      return text.trimStart().startsWith("#EXTM3U");
    }

    return !contentType.includes("text/html");
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function tryProviderWithExtractor(
  providerUrl: string,
  extractorUrl: string,
  tmdbId: string,
  raceSignal: AbortSignal,
): Promise<ExtractionWinner> {
  const attemptController = new AbortController();
  const abortAttempt = () => attemptController.abort(raceSignal.reason);
  const timeout = setTimeout(
    () => attemptController.abort(new Error("extractor timeout")),
    EXTRACTOR_TIMEOUT_MS,
  );

  raceSignal.addEventListener("abort", abortAttempt, { once: true });

  try {
    const requestUrl = new URL("/extract", extractorUrl);
    requestUrl.searchParams.set("url", providerUrl);
    requestUrl.searchParams.set("tmdbId", tmdbId);

    console.log("🛰️ extractor attempt:", extractorUrl, providerUrl);

    const response = await fetch(requestUrl, {
      signal: attemptController.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");

      console.log(
        "❌ extractor status:",
        response.status,
        response.statusText,
        extractorUrl,
        providerUrl,
      );

      if (errorBody) {
        console.log("❌ extractor body:", errorBody.slice(0, 500));
      }

      throw new Error(`extractor returned ${response.status}`);
    }

    const data = (await response.json()) as ExtractorResponse;
    const stream = getValidStreamUrl(data.stream);

    if (!stream) {
      throw new Error("extractor returned no valid stream");
    }

    return {
      data: {
        ...data,
        stream,
      },
      provider: providerUrl,
    };
  } finally {
    clearTimeout(timeout);
    raceSignal.removeEventListener("abort", abortAttempt);
  }
}

export async function GET(req: NextRequest) {
  const tmdbId = req.nextUrl.searchParams.get("tmdbId");

  if (!tmdbId) {
    return Response.json({ success: false }, { headers: noStoreHeaders });
  }

  const current = inFlight.get(tmdbId);

  if (current) {
    console.log("⏳ play in-flight:", tmdbId);
    const result = await current;

    if (result) {
      return Response.json(result, { headers: noStoreHeaders });
    }

    return Response.json(
      {
        success: false,
        error: "no provider worked",
      },
      { headers: noStoreHeaders },
    );
  }

  const extraction = resolvePlayResult(tmdbId, req.signal).finally(() => {
    inFlight.delete(tmdbId);
  });

  inFlight.set(tmdbId, extraction);

  const result = await extraction;

  if (result) {
    return Response.json(result, { headers: noStoreHeaders });
  }

  return Response.json(
    {
      success: false,
      error: "no provider worked",
    },
    { headers: noStoreHeaders },
  );
}

async function resolvePlayResult(
  tmdbId: string,
  requestSignal: AbortSignal,
): Promise<PlayResult | null> {

  // 🥇 mejor ordenados (más rápidos primero)
  const providers = [
    // 🥇 los que ya sabes que jalan
    (id: string) => `https://www.vidking.net/embed/movie/${id}`,
    (id: string) => `https://vidsrc.xyz/embed/movie/${id}`,
    (id: string) => `https://player.vidplus.to/embed/movie/${id}`,

    // 🟢 buenos alternativos
    (id: string) => `https://vidsrc.me/embed/movie/${id}`,
    (id: string) => `https://vidsrc.to/embed/movie/${id}`,
    (id: string) => `https://vidsrc.dev/embed/movie/${id}`,

    // 🟡 funcionan a veces
    (id: string) => `https://multiembed.mov/?video_id=${id}&tmdb=1`,
    (id: string) => `https://embed.su/embed/movie/${id}`,
    (id: string) => `https://moviesapi.club/movie/${id}`,

    // 🟡 clones (a veces redirigen a bueno)
    (id: string) => `https://vidsrc.pm/embed/movie/${id}`,
    (id: string) => `https://vidsrc.net/embed/movie/${id}`,

    // 🔴 fallback agresivo
    (id: string) => `https://autoembed.cc/embed/movie/${id}`,
  ];

  const providerUrls = providers.map((buildUrl) => buildUrl(tmdbId));
  const raceController = new AbortController();
  const abortRace = () => raceController.abort(requestSignal.reason);
  let nextProviderIndex = 0;

  requestSignal.addEventListener("abort", abortRace, { once: true });

  const wyzieSubsPromise = getWyzieSubs(tmdbId).catch((error: unknown) => {
    console.log(
      "⚠️ wyzie fallback:",
      error instanceof Error ? error.message : error,
    );
    return [] as Subtitle[];
  });

  const runExtractorWorker = async (
    extractorUrl: string,
  ): Promise<ExtractionWinner> => {
    while (!raceController.signal.aborted) {
      const providerIndex = nextProviderIndex;
      nextProviderIndex += 1;

      const providerUrl = providerUrls[providerIndex];

      if (!providerUrl) {
        throw new Error(`${extractorUrl} exhausted provider queue`);
      }

      try {
        const winner = await tryProviderWithExtractor(
          providerUrl,
          extractorUrl,
          tmdbId,
          raceController.signal,
        );

        console.log("🏆 ganador:", providerUrl, "extractor:", extractorUrl);
        raceController.abort(new Error("extractor winner found"));
        return winner;
      } catch (error: unknown) {
        if (raceController.signal.aborted) {
          throw error;
        }

        const isTimeout =
          error instanceof Error &&
          (error.name === "AbortError" ||
            error.message === "extractor timeout");

        console.log(
          isTimeout ? "⏱️ extractor timeout:" : "❌ provider failed:",
          extractorUrl,
          providerUrl,
          error instanceof Error ? error.message : error,
        );
      }
    }

    throw new Error(`${extractorUrl} worker aborted`);
  };

  let winner: ExtractionWinner;

  try {
    winner = await Promise.any(
      EXTRACTOR_URLS.map((extractorUrl) => runExtractorWorker(extractorUrl)),
    );
  } catch {
    return null;
  } finally {
    raceController.abort();
    requestSignal.removeEventListener("abort", abortRace);
  }

  const wyzieSubs = await wyzieSubsPromise;
  const finalSubs =
    wyzieSubs.length > 0
      ? wyzieSubs
      : (winner.data.subtitles || []).map((url) => ({
          url,
          lang: "unknown",
        }));

  const selectedSubtitles = limitSubtitles(finalSubs);

  const proxyable = await canProxyStream(winner.data.stream);
  const stream = proxyable
    ? `/api/stream?url=${encodeURIComponent(winner.data.stream)}`
    : winner.data.stream;

  if (!proxyable) {
    console.log("⚠️ proxy blocked, returning direct stream:", winner.provider);
  }

  const result: PlayResult = {
    success: true,
    stream,
    subtitles: selectedSubtitles.map((subtitle) => ({
      url: `/api/subtitle?url=${encodeURIComponent(subtitle.url)}`,
      lang: subtitle.lang,
    })),
    provider: winner.provider,
  };

  return result;
}
