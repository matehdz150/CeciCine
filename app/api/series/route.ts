import { getSeriesLists } from "@/lib/catalog";

/**
 * Las cuatro listas de series, igual que /api/home. El fetch y el cache viven
 * en lib/catalog, compartidos con la pagina que ya se pinta en el servidor.
 */
export async function GET() {
  const lists = await getSeriesLists();

  return Response.json(
    { success: true, ...lists },
    { headers: { "Cache-Control": "no-store" } },
  );
}
