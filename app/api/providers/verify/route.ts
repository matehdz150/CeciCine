import { NextRequest } from "next/server";
import {
  buildUrl,
  listProviders,
  needsImdb,
  recordAttempt,
  type Provider,
} from "@/lib/providers";
import { getImdbId } from "@/lib/tmdb";
import { isBusyWithRealTraffic, minutesUntilQuiet } from "@/lib/extractorLoad";
import { EXTRACTOR_SERVICE_URL } from "@/lib/extractorService";
import { validateStream } from "@/lib/streamValidation";

/**
 * Prueba proveedores contra el extractor real y guarda el resultado.
 *
 * Su lista publica 39 fuentes pero solo ~8 entregan stream, asi que no basta
 * con descubrirlas: hay que llamarlas para saber cuales sirven de verdad.
 *
 * Va por lotes, tomando siempre los menos verificados recientemente. Probar
 * los 39 de golpe son ~15 min de Chromium en una t3.micro.
 */

// Titulo popular y bien distribuido: si un proveedor no lo tiene, no sirve.
const PROBE_TMDB_ID = "27205";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 40;
const PER_PROVIDER_TIMEOUT_MS = 70000;
/** Lo que se le concede a Chromium: nadie esta esperando esta medicion. */
const EXTRACTOR_TIMEOUT_MS = 55000;

const MIN_INTERVAL_MS = 1000 * 60 * 10;
let lastRun = 0;

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;

  if (secret && req.headers.get("x-cron-secret") === secret) return true;

  return Date.now() - lastRun > MIN_INTERVAL_MS;
}

async function probe(provider: Provider, imdbId: string | null) {
  const target = buildUrl(
    provider,
    "movie",
    PROBE_TMDB_ID,
    undefined,
    undefined,
    imdbId,
  );
  const url = `${EXTRACTOR_SERVICE_URL}/extract?url=${encodeURIComponent(target)}&timeout=${EXTRACTOR_TIMEOUT_MS}`;

  const start = Date.now();

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(PER_PROVIDER_TIMEOUT_MS),
    });

    if (!res.ok) {
      // Fallo del extractor, no del proveedor: no se le anota nada.
      return { name: provider.name, ok: false, reason: "extractor no disponible" };
    }

    const data = (await res.json()) as {
      stream?: string;
      referer?: string | null;
      isMaster?: boolean;
    };

    const ms = Date.now() - start;

    if (!data.stream) {
      await recordAttempt(provider.name, { ok: false });
      return { name: provider.name, ok: false, ms };
    }

    let cdn: string | undefined;
    try {
      cdn = new URL(data.stream).hostname;
    } catch {
      // Stream con URL rara: lo contamos igual, solo sin CDN.
    }

    // Tener URL no basta: hay proveedores que devuelven PNG o paginas de
    // Cloudflare con HTTP 200. Solo cuentan los bytes de video reales.
    const valid = await validateStream(data.stream, data.referer);

    if (!valid.ok) {
      await recordAttempt(provider.name, { ok: false });
      return { name: provider.name, ok: false, ms, cdn, reason: valid.detail };
    }

    await recordAttempt(provider.name, {
      ok: true,
      ms,
      cdn,
      isMaster: data.isMaster,
    });

    return {
      name: provider.name,
      ok: true,
      ms,
      cdn,
      isMaster: data.isMaster,
      format: valid.detail,
    };
  } catch {
    // Timeout o error de red hacia el extractor: tampoco es culpa del
    // proveedor, asi que su historial se queda como estaba.
    return { name: provider.name, ok: false, reason: "no se pudo consultar" };
  }
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return Response.json(
      { success: false, error: "demasiado seguido, espera unos minutos" },
      { status: 429 },
    );
  }

  // Con gente viendo algo, verificar les roba el unico Chromium y ademas
  // ensucia las estadisticas con timeouts que no son culpa de nadie.
  if (isBusyWithRealTraffic()) {
    return Response.json({
      success: false,
      skipped: true,
      error: `hay reproduccion en curso, reintenta en ~${minutesUntilQuiet()} min`,
    });
  }

  lastRun = Date.now();

  const requested = Number(req.nextUrl.searchParams.get("limit"));
  const limit = Math.min(
    Number.isFinite(requested) && requested > 0 ? requested : DEFAULT_LIMIT,
    MAX_LIMIT,
  );

  try {
    const all = await listProviders();

    // Los que llevan mas tiempo sin revisarse van primero, para que con varias
    // corridas del cron se cubra el catalogo completo.
    const batch = all
      .filter((p) => p.enabled)
      .sort((a, b) => (a.lastCheckedAt ?? 0) - (b.lastCheckedAt ?? 0))
      .slice(0, limit);

    // En serie a proposito: el extractor comparte una sola instancia de
    // Chromium y la instancia tiene 916 MB.
    // Se resuelve una vez para todo el lote.
    const imdbId = batch.some((p) => needsImdb(p, "movie"))
      ? await getImdbId(PROBE_TMDB_ID)
      : null;

    const results = [];
    for (const provider of batch) {
      results.push(await probe(provider, imdbId));
    }

    const working = results.filter((r) => r.ok);

    return Response.json({
      success: true,
      checked: results.length,
      working: working.length,
      results,
    });
  } catch (e) {
    console.error("verify error", e);
    return Response.json({ success: false }, { status: 500 });
  }
}
