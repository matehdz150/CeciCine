import express from "express";
import { extractVideoData } from "./extractM3U8.js";

const inFlight = new Map();

const app = express();

app.get("/extract", async (req, res) => {
  try {
    const { url, tmdbId } = req.query;

    if (!url) {
      return res.status(400).json({ error: "missing url" });
    }

    const start = Date.now();
    const inFlightKey = tmdbId ? `${tmdbId}:${url}` : null;

    // ⏳ evitar duplicados
    if (inFlightKey && inFlight.has(inFlightKey)) {
      console.log("⏳ esperando:", inFlightKey);
      return res.json(await inFlight.get(inFlightKey));
    }

    console.log("🎬 extracting:", url);

    const promise = (async () => {
      const data = await extractVideoData(url);

      const result = {
        stream: data.stream,
        subtitles: data.subtitles,
      };

      return result;
    })();

    if (inFlightKey) {
      inFlight.set(inFlightKey, promise);
    }

    const result = await promise;

    if (inFlightKey) {
      inFlight.delete(inFlightKey);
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
