import { NextRequest } from "next/server";
import iconv from "iconv-lite";
import {
  cacheSubtitleFile,
  getCachedSubtitleFile,
  subtitleFetchHeaders,
} from "@/lib/subtitleFileCache";
import { getStoredSubtitle, storeSubtitle } from "@/lib/subtitleStore";

const TIMEOUT = 8000;

// =========================
// 🔤 SRT → VTT
// =========================
function srtToVtt(srt: string) {
  return (
    "WEBVTT\n\n" +
    srt
      .replace(/\r+/g, "")
      .replace(
        /(\d{2}):(\d{2}):(\d{2}),(\d{3})/g,
        (_, h, m, s, ms) => `${h}:${m}:${s}.${ms}`,
      )
  );
}

// =========================
// 🔍 detectar encoding roto
// =========================
function isBrokenEncoding(text: string) {
  return /Ã|�/.test(text);
}

// =========================
// 🧠 decode
// =========================
function decodeBuffer(buffer: ArrayBuffer) {
  const uint8 = new Uint8Array(buffer);

  const text = new TextDecoder("utf-8", { fatal: false }).decode(uint8);
  if (!isBrokenEncoding(text) && text.length > 50) return text;

  const encodings = ["windows-1252", "latin1", "iso-8859-1", "ascii"];

  for (const enc of encodings) {
    try {
      const decoded = iconv.decode(Buffer.from(uint8), enc);

      if (!isBrokenEncoding(decoded) && decoded.length > 50) {
        return decoded;
      }
    } catch {}
  }

  return text;
}

// =========================
// 🔓 decode URL
// =========================
function safeDecode(url: string) {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

// =========================
// 🧠 validar contenido
// =========================
function isValidSubtitle(text: string) {
  return text.includes("-->") || text.includes("WEBVTT");
}

// =========================
// 🚀 MAIN
// =========================
export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url");

  if (!rawUrl) {
    return new Response("missing url", { status: 400 });
  }

  if (rawUrl.includes("/api/subtitle")) {
    return new Response("recursive blocked", { status: 400 });
  }

  let url: string;

  try {
    url = safeDecode(rawUrl);
    new URL(url);
  } catch {
    return new Response("invalid url", { status: 400 });
  }

  // 1) Memoria: lo mas rapido, pero se pierde en cada redeploy.
  const cached = getCachedSubtitleFile(url);
  if (cached) {
    return respondWithVtt(cached);
  }

  // 2) DynamoDB: permanente. Cada archivo se baja una sola vez en la vida, y
  // eso es lo unico que mantiene el consumo debajo de las ~200 descargas
  // diarias que permite OpenSubtitles.
  const stored = await getStoredSubtitle(url);
  if (stored) {
    return vttResponse(stored);
  }

  // OpenSubtitles devuelve 403 con una pagina HTML de "limite de descargas"
  // de forma intermitente: medido desde la instancia, 1 de cada 12 peticiones
  // identicas. No es la URL ni las cabeceras, es aleatorio — asi que se
  // reintenta antes de darlo por muerto.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 350 * attempt));
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT);

    try {
      const res = await fetch(url, {
        signal: controller.signal,
        redirect: "follow",
        headers: subtitleFetchHeaders(),
      });

      clearTimeout(timeout);

      if (!res.ok) continue;

      const buffer = await res.arrayBuffer();

      // El 403 llega con cuerpo (5.8 KB de HTML), asi que un status 200 no
      // basta: hay que mirar los bytes.
      const preview = new TextDecoder("utf-8", { fatal: false })
        .decode(buffer.slice(0, 400))
        .trimStart();

      if (!isValidSubtitle(preview) && !preview.startsWith("1")) continue;

      cacheSubtitleFile(url, buffer);

      const vtt = toVtt(buffer);
      // Se guarda para siempre: es la ultima vez que este archivo cuesta una
      // descarga. No se espera a que termine, no debe retrasar la respuesta.
      void storeSubtitle(url, vtt);

      return vttResponse(vtt);
    } catch {
      // timeout o red: lo intenta otra vez
    } finally {
      clearTimeout(timeout);
    }
  }

  console.error("❌ subtitle proxy: 3 intentos fallidos", url.slice(-40));

  // Antes aqui se fabricaba un VTT falso con "Subtitle unavailable" y status
  // 200: el navegador lo trataba como subtitulo valido, lo mostraba en el
  // segundo 0 y lo cacheaba. Un fallo debe verse como fallo.
  return new Response("subtitle fetch failed", { status: 404 });
}

function toVtt(buffer: ArrayBuffer) {
  let text = decodeBuffer(buffer);

  if (!isValidSubtitle(text)) {
    text = new TextDecoder().decode(buffer);
  }

  return text.startsWith("WEBVTT") ? text : srtToVtt(text);
}

function respondWithVtt(buffer: ArrayBuffer) {
  return vttResponse(toVtt(buffer));
}

function vttResponse(vtt: string) {
  return new Response(vtt, {
    status: 200,
    headers: {
      "Content-Type": "text/vtt",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=3600",
    },
  });
}