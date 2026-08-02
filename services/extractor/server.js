import express from "express";
import { extractVideoData } from "./extractM3U8.js";

// 10 min, igual que /api/play y /api/play-tv. Mas alto y este cache mandaba
// URLs firmadas viejas aunque las rutas de arriba ya hubieran expirado.
const CACHE_TTL_MS = 1000 * 60 * 10;

const cache = new Map();
const inFlight = new Map();

const app = express();

app.get("/extract", async (req, res) => {
  try {
    const { url, tmdbId, timeout } = req.query;

    if (!url) {
      return res.status(400).json({ error: "missing url" });
    }

    const start = Date.now();

    // ⚡ CACHE
    if (tmdbId && cache.has(tmdbId)) {
      console.log("⚡ cache hit:", tmdbId);
      return res.json(cache.get(tmdbId));
    }

    // ⏳ evitar duplicados
    if (tmdbId && inFlight.has(tmdbId)) {
      console.log("⏳ esperando:", tmdbId);
      return res.json(await inFlight.get(tmdbId));
    }

    console.log("🎬 extracting:", url);

    const promise = (async () => {
      const data = await extractVideoData(url, undefined, timeout);

      const result = {
        stream: data.stream,
        // Referer que exige el CDN de este proveedor.
        referer: data.referer || null,
        // Indica si el stream trae la escalera de calidades o es una sola.
        isMaster: Boolean(data.isMaster),
        subtitles: data.subtitles,
      };

      if (tmdbId && result.stream && result.stream.includes("http")) {
        cache.set(tmdbId, result);

        setTimeout(() => cache.delete(tmdbId), CACHE_TTL_MS);
      }

      return result;
    })();

    if (tmdbId) {
      inFlight.set(tmdbId, promise);
    }

    const result = await promise;

    if (tmdbId) {
      inFlight.delete(tmdbId);
    }

    console.log("⏱️ tiempo:", Date.now() - start, "ms");

    return res.json(result);
  } catch (e) {
    console.error("❌ extractor error", e);
    res.status(500).json({ stream: null, subtitles: [] });
  }
});

app.listen(3005, () => {
  console.log("🚀 extractor running on 3005");
});