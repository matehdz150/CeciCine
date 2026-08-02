import { getHomeLists } from "@/lib/catalog";

/**
 * Las cuatro listas de peliculas en una sola respuesta.
 *
 * El inicio ya llega pintado desde el servidor, asi que esta ruta quedo para
 * quien la quiera consumir aparte; el fetch y el cache viven en lib/catalog,
 * compartidos con la pagina.
 */
export async function GET() {
  const lists = await getHomeLists();

  return Response.json(
    { success: true, ...lists },
    { headers: { "Cache-Control": "no-store" } },
  );
}
