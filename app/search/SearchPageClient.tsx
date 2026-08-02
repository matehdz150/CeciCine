"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search as SearchIcon } from "lucide-react";
import {
  MediaCard,
  MediaCardSkeleton,
  MEDIA_GRID,
  type MediaCardData,
} from "../components/MediaCard";
import { MediaGrid } from "../components/MediaGrid";
import { PersonCard } from "../components/PersonCard";
import { EmptyState, ErrorState } from "../components/StateViews";
import { LoadingDots } from "../components/LoadingDots";

type Hit = {
  id: number;
  title: string;
  poster_path: string | null;
  backdrop_path: string | null;
  year?: string;
  vote_average?: number;
};

type PersonHit = {
  id: number;
  name: string;
  profile_path: string | null;
  knownFor?: string;
};

export default function SearchPageClient() {
  const searchParams = useSearchParams();
  const query = (searchParams.get("q") || "").trim();

  const [movies, setMovies] = useState<Hit[]>([]);
  const [series, setSeries] = useState<Hit[]>([]);
  const [people, setPeople] = useState<PersonHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!query) {
      setMovies([]);
      setSeries([]);
      setPeople([]);
      return;
    }

    setLoading(true);
    setFailed(false);

    try {
      const res = await fetch(`/api/search-all?q=${encodeURIComponent(query)}`, {
        cache: "no-store",
      });
      const data = await res.json();

      if (!res.ok || !data.success) throw new Error("busqueda fallida");

      setMovies(data.movies || []);
      setSeries(data.series || []);
      setPeople(data.people || []);
    } catch {
      setFailed(true);
      setMovies([]);
      setSeries([]);
      setPeople([]);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  const toCard = (hit: Hit, kind: "movie" | "tv"): MediaCardData => ({
    href: kind === "tv" ? `/series/${hit.id}` : `/watch/${hit.id}`,
    title: hit.title,
    subtitle: hit.year,
    backdropPath: hit.backdrop_path,
    posterPath: hit.poster_path,
    rating: hit.vote_average,
  });

  const total = movies.length + series.length + people.length;

  if (!query) {
    return (
      <div className="px-4 py-6 sm:px-8">
        <EmptyState
          icon={SearchIcon}
          title="Busca una película o una serie"
          hint="Escribe en la barra de arriba para buscar en ambos catálogos a la vez."
        />
      </div>
    );
  }

  return (
    <div className="px-4 py-6 sm:px-8">
      <h1 className="text-xl font-semibold text-white sm:text-2xl">
        Resultados para “{query}”
      </h1>
      <p className="mt-1 mb-7 text-[13px] text-white/45">
        {loading
          ? <LoadingDots size="sm" label="Buscando" />
          : failed
            ? "No se pudo completar la búsqueda"
            : [
                `${movies.length} ${movies.length === 1 ? "película" : "películas"}`,
                `${series.length} ${series.length === 1 ? "serie" : "series"}`,
                people.length > 0
                  ? `${people.length} ${people.length === 1 ? "persona" : "personas"}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
      </p>

      {loading ? (
        <div className={MEDIA_GRID}>
          {Array.from({ length: 10 }).map((_, i) => (
            <MediaCardSkeleton key={i} />
          ))}
        </div>
      ) : failed ? (
        <ErrorState message="La búsqueda no respondió." onRetry={load} />
      ) : total === 0 ? (
        <EmptyState
          title={`No encontramos nada para “${query}”`}
          hint="Revisa la ortografía o prueba con el título original."
        />
      ) : (
        <div className="space-y-10">
          {/* Las personas van primero y en una sola fila: ocupan poco y son la
              via rapida cuando lo que buscabas era el actor, no el titulo. */}
          {people.length > 0 && (
            <section>
              <h2 className="mb-4 text-sm font-semibold text-white sm:text-base">
                Personas
              </h2>
              <div className="no-scrollbar stagger -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-8 sm:px-8">
                {people.map((p) => (
                  <PersonCard
                    key={p.id}
                    id={p.id}
                    name={p.name}
                    subtitle={p.knownFor}
                    profilePath={p.profile_path}
                  />
                ))}
              </div>
            </section>
          )}

          {movies.length > 0 && (
            <section>
              <h2 className="mb-4 text-sm font-semibold text-white sm:text-base">
                Películas
              </h2>
              <MediaGrid resetKey={`m-${query}`}>
                {movies.map((m) => (
                  <MediaCard key={m.id} item={toCard(m, "movie")} />
                ))}
              </MediaGrid>
            </section>
          )}

          {series.length > 0 && (
            <section>
              <h2 className="mb-4 text-sm font-semibold text-white sm:text-base">
                Series
              </h2>
              <MediaGrid resetKey={`s-${query}`}>
                {series.map((s) => (
                  <MediaCard key={s.id} item={toCard(s, "tv")} />
                ))}
              </MediaGrid>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
