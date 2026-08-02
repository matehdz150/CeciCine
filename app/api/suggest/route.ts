import { NextRequest } from "next/server";
import { suggest } from "@/lib/catalog";

/**
 * Sugerencias para el desplegable del buscador.
 *
 * Se pega en cada tecla (con debounce del lado del cliente), asi que responde
 * poco y rapido: solo lo que se dibuja en la lista.
 */
export async function GET(req: NextRequest) {
  const query = req.nextUrl.searchParams.get("q")?.trim();

  // Con una sola letra TMDB devuelve cualquier cosa; no vale el viaje.
  if (!query || query.length < 2) {
    return Response.json(
      { success: true, suggestions: [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const suggestions = await suggest(query);

  return Response.json(
    { success: true, suggestions },
    { headers: { "Cache-Control": "no-store" } },
  );
}
