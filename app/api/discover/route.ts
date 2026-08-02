import { NextRequest } from "next/server";
import { discoverByGenre, isCatalogKind } from "@/lib/catalog";

/**
 * Titulos de un genero.
 *
 * Las pestanas de arriba son listas curadas (tendencias, populares...). Esto es
 * lo que permite decir "quiero terror" sin depender de que TMDB lo haya puesto
 * en alguna de esas listas.
 */
export async function GET(req: NextRequest) {
  const kind = req.nextUrl.searchParams.get("kind");
  const genre = Number(req.nextUrl.searchParams.get("genre"));

  if (!isCatalogKind(kind) || !Number.isInteger(genre) || genre <= 0) {
    return Response.json(
      { success: false, results: [] },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const results = await discoverByGenre(kind, genre);

  return Response.json(
    { success: true, results },
    { headers: { "Cache-Control": "no-store" } },
  );
}
