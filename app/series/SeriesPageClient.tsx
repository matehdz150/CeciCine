"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SearchX } from "lucide-react";
import type { Series } from "@/lib/tmdb";
import type { Genre, SeriesLists } from "@/lib/catalog";
import type { ContinueWatchingItem } from "@/lib/continueWatching";
import { removeContinueWatching } from "@/lib/continueWatchingClient";
import {
  MediaCard,
  MediaCardSkeleton,
  MEDIA_GRID,
  type MediaCardData,
} from "../components/MediaCard";
import { MediaGrid } from "../components/MediaGrid";
import { ErrorState } from "../components/StateViews";
import { CategoryTabs, GENRE_TAB, type Tab } from "../components/CategoryTabs";
import { LoadingDots } from "../components/LoadingDots";

function toCard(series: Series): MediaCardData {
  return {
    href: `/series/${series.id}`,
    title: series.name,
    subtitle: series.first_air_date?.slice(0, 4),
    backdropPath: series.backdrop_path,
    posterPath: series.poster_path,
    rating: series.vote_average,
  };
}

export default function SeriesPageClient({
  initialLists,
  initialContinueWatching,
  genres,
}: {
  initialLists: SeriesLists;
  initialContinueWatching: ContinueWatchingItem[];
  genres: Genre[];
}) {
  const searchParams = useSearchParams();
  const activeSearch = (searchParams.get("q") || "").trim();

  // Las listas llegan pintadas desde el servidor: no hay estado de carga
  // inicial. Vacio en las dos listas grandes solo pasa si TMDB fallo.
  const lists = initialLists;
  const failed =
    initialLists.trending.length === 0 && initialLists.popular.length === 0;

  const [continueWatching, setContinueWatching] = useState(
    initialContinueWatching,
  );

  const [results, setResults] = useState<Series[]>([]);
  const [searching, setSearching] = useState(false);

  const [activeTab, setActiveTab] = useState("trending");

  // ---------------------------- GENEROS ----------------------------
  const [genreId, setGenreId] = useState<number | null>(null);
  const [genreItems, setGenreItems] = useState<Series[]>([]);
  const [genreLoading, setGenreLoading] = useState(false);
  const [genreFailed, setGenreFailed] = useState(false);
  const [genreAttempt, setGenreAttempt] = useState(0);

  const selectGenre = useCallback((id: number | null) => {
    setGenreId(id);
    setActiveTab(id === null ? "trending" : GENRE_TAB);
  }, []);

  const selectTab = useCallback((id: string) => {
    setActiveTab(id);
    // Elegir una lista curada sale del genero: no pueden estar los dos activos.
    setGenreId(null);
  }, []);

  useEffect(() => {
    if (genreId === null) return;

    let cancelled = false;

    setGenreLoading(true);
    setGenreFailed(false);

    fetch(`/api/discover?kind=tv&genre=${genreId}`)
      .then((r) => {
        if (!r.ok) throw new Error("fallo");
        return r.json();
      })
      .then((data) => {
        if (!cancelled) setGenreItems(data.results || []);
      })
      .catch(() => {
        if (cancelled) return;
        setGenreItems([]);
        setGenreFailed(true);
      })
      .finally(() => {
        if (!cancelled) setGenreLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [genreId, genreAttempt]);

  // Solo episodios: las peliculas viven en la seccion de Películas.
  const continueEpisodes = useMemo(
    () => continueWatching.filter((item) => item.kind === "tv"),
    [continueWatching],
  );

  const handleRemove = useCallback((mediaId: string) => {
    setContinueWatching((prev) => prev.filter((i) => i.mediaId !== mediaId));
    void removeContinueWatching(mediaId);
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (!activeSearch) {
      setResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);

    fetch(`/api/search-tv?q=${encodeURIComponent(activeSearch)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setResults(data.results || []);
      })
      .catch(() => {
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSearch]);

  const tabs: Tab[] = useMemo(() => {
    const base: Tab[] = [
      { id: "trending", label: "Tendencias" },
      { id: "onTheAir", label: "Al aire" },
      { id: "topRated", label: "Mejor calificadas" },
      { id: "popular", label: "Populares" },
    ];

    return continueEpisodes.length > 0
      ? [{ id: "continue", label: "Seguir viendo" }, ...base]
      : base;
  }, [continueEpisodes]);

  const cards: MediaCardData[] =
    activeTab === "continue"
      ? continueEpisodes.map((item) => ({
          href: `/watch/tv/${item.tmdbId}/${item.season ?? 1}/${item.episode ?? 1}`,
          title: item.title,
          subtitle: `Temporada ${item.season} · Episodio ${item.episode}`,
          backdropPath: item.backdropPath,
          posterPath: item.posterPath,
        }))
      : activeTab === GENRE_TAB
        ? genreItems.map(toCard)
        : (lists[activeTab as keyof SeriesLists] || []).map(toCard);

  // ======================= BUSQUEDA =======================
  if (activeSearch) {
    return (
      <div className="px-4 py-6 sm:px-8">
        <h1 className="text-xl font-semibold text-white sm:text-2xl">
          Resultados para “{activeSearch}”
        </h1>
        <p className="mt-1 mb-7 text-[13px] text-white/45">
          {searching
            ? <LoadingDots size="sm" label="Buscando" />
            : `${results.length} ${results.length === 1 ? "serie" : "series"}`}
        </p>

        {searching ? (
          <div className={MEDIA_GRID}>
            {Array.from({ length: 10 }).map((_, i) => (
              <MediaCardSkeleton key={i} />
            ))}
          </div>
        ) : results.length > 0 ? (
          <div className={MEDIA_GRID}>
            {results.map((s) => (
              <MediaCard key={s.id} item={toCard(s)} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 py-24 text-center">
            <SearchX size={30} className="text-white/20" />
            <p className="text-sm text-white/60">
              No encontramos series para “{activeSearch}”
            </p>
            <p className="text-xs text-white/35">
              Revisa la ortografía o prueba con el título original.
            </p>
          </div>
        )}
      </div>
    );
  }

  // ======================= CATEGORIAS =======================
  const showingGenre = activeTab === GENRE_TAB;

  return (
    <div className="px-4 sm:px-8">
      <CategoryTabs
        tabs={tabs}
        active={activeTab}
        onChange={selectTab}
        genres={genres}
        activeGenre={genreId}
        onGenreChange={selectGenre}
      />

      <div className="py-7">
        {showingGenre && genreLoading ? (
          <div className={MEDIA_GRID}>
            {Array.from({ length: 10 }).map((_, i) => (
              <MediaCardSkeleton key={i} />
            ))}
          </div>
        ) : showingGenre && genreFailed ? (
          <ErrorState
            message="No pudimos cargar este género."
            onRetry={() => setGenreAttempt((n) => n + 1)}
          />
        ) : !showingGenre && failed ? (
          <ErrorState
            message="No pudimos cargar el catálogo."
            onRetry={() => window.location.reload()}
          />
        ) : cards.length > 0 ? (
          // key por tab: al cambiar de categoria se remonta y la entrada
          // escalonada se reproduce otra vez.
          <MediaGrid resetKey={showingGenre ? `genre-${genreId}` : activeTab}>
            {cards.map((card) => (
              <MediaCard
                key={card.href + card.title}
                item={card}
                onRemove={
                  activeTab === "continue"
                    ? () => {
                        const match = continueEpisodes.find(
                          (i) =>
                            `/watch/tv/${i.tmdbId}/${i.season ?? 1}/${i.episode ?? 1}` ===
                            card.href,
                        );
                        if (match) handleRemove(match.mediaId);
                      }
                    : undefined
                }
              />
            ))}
          </MediaGrid>
        ) : (
          <p className="py-24 text-center text-sm text-white/40">
            No hay series en esta categoría.
          </p>
        )}
      </div>
    </div>
  );
}
