import { NextRequest } from "next/server";
import { tmdbFetch } from "@/lib/tmdb";

// Episodios de una temporada. Igual que /api/series: la llamada a TMDB sale
// del servidor para que el token no acabe en el bundle del cliente.

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  const season = req.nextUrl.searchParams.get("season");

  if (!id || season == null) {
    return Response.json({ success: false, error: "faltan id o season" }, { status: 400 });
  }

  const data = await tmdbFetch<unknown>(
    `/tv/${id}/season/${season}?language=es-MX`,
  );

  if (!data) {
    return Response.json({ success: false }, { status: 502 });
  }

  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
