import { Suspense } from "react";
import SeriesPageClient from "./SeriesPageClient";
import { EMPTY_SERIES, getGenres, getSeriesLists } from "@/lib/catalog";
import { listContinueWatching } from "@/lib/continueWatching";

export const dynamic = "force-dynamic";

/** Igual que el inicio: la cuadricula ya viene en el HTML. */
export default async function SeriesPage() {
  const [lists, genres, continueWatching] = await Promise.all([
    getSeriesLists().catch(() => EMPTY_SERIES),
    getGenres("tv").catch(() => []),
    listContinueWatching().catch(() => []),
  ]);

  return (
    <Suspense fallback={<div className="min-h-screen bg-[#000000]" />}>
      <SeriesPageClient
        initialLists={lists}
        initialContinueWatching={continueWatching}
        genres={genres}
      />
    </Suspense>
  );
}
