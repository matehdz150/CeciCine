import { Suspense } from "react";
import HomePageClient from "./HomePageClient";
import { LoadingDots } from "./components/LoadingDots";
import { EMPTY_HOME, getGenres, getHomeLists } from "@/lib/catalog";
import { listContinueWatching } from "@/lib/continueWatching";

export const dynamic = "force-dynamic";

/**
 * El inicio se arma en el servidor.
 *
 * Antes montaba vacio, pedia /api/home desde el browser y pasaba por negro ->
 * esqueleto -> contenido. TMDB se consulta desde la EC2 de todos modos, asi
 * que el HTML ya sale con la primera cuadricula puesta.
 */
export default async function Page() {
  // En paralelo: el primer pintado no espera tres viajes en fila. Cada uno cae
  // en su propio catch para que un servicio caido no tumbe la pagina entera.
  const [lists, genres, continueWatching] = await Promise.all([
    getHomeLists().catch(() => EMPTY_HOME),
    getGenres("movie").catch(() => []),
    listContinueWatching().catch(() => []),
  ]);

  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#000000] text-white/70">
          <LoadingDots size="lg" />
        </div>
      }
    >
      <HomePageClient
        initialLists={lists}
        initialContinueWatching={continueWatching}
        genres={genres}
      />
    </Suspense>
  );
}
