import { NextRequest } from "next/server";
import { searchMulti } from "@/lib/catalog";

/**
 * Busqueda unificada.
 *
 * Antes buscar desde Peliculas no encontraba series y viceversa: escribir
 * "Breaking Bad" en el inicio no devolvia nada. `search/multi` de TMDB busca
 * en los tres de una sola vez.
 */
export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q")?.trim();

  if (!query) {
    return Response.json({ success: true, movies: [], series: [], people: [] });
  }

  const results = await searchMulti(query);

  const byPopularity = (a: { popularity?: number }, b: { popularity?: number }) =>
    (b.popularity ?? 0) - (a.popularity ?? 0);

  const pick = (kind: "movie" | "tv") =>
    results
      .filter((r) => r.media_type === kind)
      .sort(byPopularity)
      .map((r) => ({
        id: r.id,
        title: r.title || r.name || "",
        overview: r.overview,
        poster_path: r.poster_path ?? null,
        backdrop_path: r.backdrop_path ?? null,
        year: (r.release_date || r.first_air_date || "").slice(0, 4),
        vote_average: r.vote_average,
      }));

  // Ahora que existe /person/[id], las personas ya no son un callejon sin
  // salida. Sin foto casi siempre son homonimos sin creditos.
  const people = results
    .filter((r) => r.media_type === "person" && r.profile_path && r.name)
    .sort(byPopularity)
    .slice(0, 12)
    .map((r) => ({
      id: r.id,
      name: r.name || "",
      profile_path: r.profile_path ?? null,
      knownFor: (r.known_for || [])
        .map((k) => k.title || k.name)
        .filter(Boolean)
        .slice(0, 2)
        .join(" · "),
    }));

  return Response.json(
    { success: true, movies: pick("movie"), series: pick("tv"), people },
    { headers: { "Cache-Control": "no-store" } },
  );
}
