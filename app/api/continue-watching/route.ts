import { NextRequest } from "next/server";
import {
  buildMediaId,
  listContinueWatching,
  markWatched,
  removeContinueWatching,
} from "@/lib/continueWatching";

// Lista global de "Seguir viendo": sin usuarios, sin sesiones y sin posicion.

function badRequest(error: string) {
  return Response.json({ success: false, error }, { status: 400 });
}

export async function GET() {
  try {
    const items = await listContinueWatching();
    return Response.json(
      { success: true, items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("continue-watching list error", e);
    return Response.json({ success: false, items: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return badRequest("body invalido");
  }

  const kind = body.kind === "tv" ? "tv" : "movie";
  const tmdbId = String(body.tmdbId || "").trim();

  if (!tmdbId) return badRequest("falta tmdbId");

  const season = body.season == null ? undefined : Number(body.season);
  const episode = body.episode == null ? undefined : Number(body.episode);

  try {
    await markWatched({
      mediaId: buildMediaId({ kind, tmdbId, season, episode }),
      tmdbId,
      kind,
      // Recortado para no guardar titulos absurdamente largos.
      title: String(body.title || "").slice(0, 200),
      posterPath: body.posterPath ? String(body.posterPath) : undefined,
      backdropPath: body.backdropPath ? String(body.backdropPath) : undefined,
      season,
      episode,
    });

    return Response.json({ success: true });
  } catch (e) {
    console.error("continue-watching save error", e);
    return Response.json({ success: false }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const mediaId = req.nextUrl.searchParams.get("mediaId");
  if (!mediaId) return badRequest("falta mediaId");

  try {
    await removeContinueWatching(mediaId);
    return Response.json({ success: true });
  } catch (e) {
    console.error("continue-watching delete error", e);
    return Response.json({ success: false }, { status: 500 });
  }
}
