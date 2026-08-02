import { NextRequest } from "next/server";
import { discoverProviders } from "@/lib/providerDiscovery";
import { listProviders, upsertDiscovered } from "@/lib/providers";

/**
 * Refresca el catalogo desde vidsrc.win. Lo llama el cron una vez por semana.
 *
 * Regla importante: si el raspado falla o vuelve vacio, NO se toca nada. Mejor
 * quedarse con la lista de la semana pasada que quedarse sin proveedores
 * porque ellos tuvieron un mal dia.
 */

// Trabajo caro y endpoint adivinable: sin secreto, una llamada cada 10 min.
const MIN_INTERVAL_MS = 1000 * 60 * 10;
let lastRun = 0;

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;

  if (secret && req.headers.get("x-cron-secret") === secret) return true;

  return Date.now() - lastRun > MIN_INTERVAL_MS;
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return Response.json(
      { success: false, error: "demasiado seguido, espera unos minutos" },
      { status: 429 },
    );
  }

  lastRun = Date.now();

  try {
    const discovered = await discoverProviders();

    if (discovered.length === 0) {
      return Response.json(
        { success: false, error: "descubrimiento vacio, no se toco nada" },
        { status: 502 },
      );
    }

    const before = new Set((await listProviders()).map((p) => p.name));

    for (const p of discovered) {
      await upsertDiscovered(p);
    }

    const added = discovered.filter((p) => !before.has(p.name)).map((p) => p.name);

    return Response.json({
      success: true,
      found: discovered.length,
      added,
      addedCount: added.length,
    });
  } catch (e) {
    console.error("discover error", e);
    return Response.json(
      { success: false, error: e instanceof Error ? e.message : "fallo" },
      { status: 502 },
    );
  }
}
