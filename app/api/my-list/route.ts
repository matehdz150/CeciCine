import { NextRequest } from "next/server";
import {
  addFavorite,
  buildFavoriteId,
  listFavorites,
  removeFavorite,
} from "@/lib/myList";

// Mi lista: global para toda la app, sin usuarios ni sesiones.

function badRequest(error: string) {
  return Response.json({ success: false, error }, { status: 400 });
}

export async function GET() {
  try {
    const items = await listFavorites();
    return Response.json(
      { success: true, items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("my-list list error", e);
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

  const rating = Number(body.rating);

  try {
    await addFavorite({
      mediaId: buildFavoriteId(kind, tmdbId),
      tmdbId,
      kind,
      title: String(body.title || "").slice(0, 200),
      posterPath: body.posterPath ? String(body.posterPath) : undefined,
      backdropPath: body.backdropPath ? String(body.backdropPath) : undefined,
      year: body.year ? String(body.year).slice(0, 4) : undefined,
      rating: Number.isFinite(rating) && rating > 0 ? rating : undefined,
    });

    return Response.json({ success: true });
  } catch (e) {
    console.error("my-list add error", e);
    return Response.json({ success: false }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const mediaId = req.nextUrl.searchParams.get("mediaId");
  if (!mediaId) return badRequest("falta mediaId");

  try {
    await removeFavorite(mediaId);
    return Response.json({ success: true });
  } catch (e) {
    console.error("my-list delete error", e);
    return Response.json({ success: false }, { status: 500 });
  }
}
