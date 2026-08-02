"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Calendar, Check, Film, Play, Star, Tv } from "lucide-react";
import { MyListButton } from "@/app/components/MyListButton";
import { fetchContinueWatching } from "@/lib/continueWatchingClient";
import { CastRow, type CastMember } from "@/app/components/CastRow";
import { SimilarRow } from "@/app/components/SimilarRow";
import {
  TrailerModal,
  pickTrailer,
  type TmdbVideo,
} from "@/app/components/TrailerModal";

type Episode = {
  id: number;
  name: string;
  overview?: string;
  episode_number: number;
  air_date?: string;
  runtime?: number;
  still_path: string | null;
};

type SeasonSummary = {
  id: number;
  name: string;
  season_number: number;
  episode_count?: number;
};

type SeasonDetail = {
  season_number: number;
  episodes: Episode[];
};

type SeriesDetail = {
  name: string;
  overview?: string;
  backdrop_path?: string | null;
  poster_path?: string | null;
  vote_average?: number;
  first_air_date?: string;
  number_of_seasons?: number;
  genres?: { id: number; name: string }[];
  seasons?: SeasonSummary[];
  videos?: { results?: TmdbVideo[] };
  credits?: { cast?: CastMember[] };
  similar?: { results?: Parameters<typeof SimilarRow>[0]["items"] };
};

export default function SeriesDetailPage() {
  const { id } = useParams();
  const router = useRouter();

  const [series, setSeries] = useState<SeriesDetail | null>(null);
  const [seasons, setSeasons] = useState<SeasonDetail[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null);
  const [loadingSeason, setLoadingSeason] = useState(false);
  const [loading, setLoading] = useState(true);
  const [trailerOpen, setTrailerOpen] = useState(false);
  /** mediaId de los episodios que ya se vieron, para marcarlos en la lista. */
  const [watched, setWatched] = useState<Set<string>>(new Set());

  // Las llamadas a TMDB salen del servidor: antes el token iba en el bundle.
  const loadSeason = useCallback(
    async (seasonNumber: number) => {
      setSelectedSeason(seasonNumber);

      // Ya la tenemos cacheada en memoria, no hay por que volver a pedirla.
      if (seasons.some((s) => s.season_number === seasonNumber)) return;

      setLoadingSeason(true);

      try {
        const res = await fetch(`/api/tv/season?id=${id}&season=${seasonNumber}`);
        const data = await res.json();

        if (data?.episodes) {
          setSeasons((prev) =>
            prev.some((s) => s.season_number === seasonNumber)
              ? prev
              : [...prev, data],
          );
        }
      } catch (e) {
        console.error("season error", e);
      } finally {
        setLoadingSeason(false);
      }
    },
    [id, seasons],
  );

  // Ya guardamos que episodios se vieron en Seguir viendo; solo faltaba
  // mostrarlo aqui para no perder la cuenta.
  useEffect(() => {
    let cancelled = false;

    void fetchContinueWatching().then((items) => {
      if (cancelled) return;
      setWatched(
        new Set(
          items
            .filter((i) => i.kind === "tv" && i.tmdbId === String(id))
            .map((i) => i.mediaId),
        ),
      );
    });

    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;

    let cancelled = false;
    setLoading(true);

    fetch(`/api/tv?id=${id}`)
      .then((r) => r.json())
      .then((data: SeriesDetail) => {
        if (cancelled) return;

        setSeries(data);

        // Los "season_number: 0" son especiales; arrancamos en la primera real.
        const first = data.seasons?.find((s) => s.season_number > 0);
        if (first) void loadSeason(first.season_number);
      })
      .catch(() => {
        if (!cancelled) setSeries(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // loadSeason se omite a proposito: solo debe correr al cambiar de serie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#000000]">
        <div className="h-[440px] animate-pulse bg-white/5 sm:h-[520px]" />
        <div className="mx-auto max-w-6xl animate-pulse px-4 py-8 sm:px-6">
          <div className="h-4 w-1/3 rounded bg-white/5" />
          <div className="mt-3 h-3 w-2/3 rounded bg-white/5" />
        </div>
      </div>
    );
  }

  if (!series) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#000000] px-6 text-center">
        <Tv size={32} className="text-white/25" />
        <p className="text-sm text-gray-400">No pudimos cargar esta serie.</p>
        <button
          onClick={() => router.back()}
          className="mt-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/80 transition hover:bg-white/10"
        >
          Volver
        </button>
      </div>
    );
  }

  const currentSeason = seasons.find((s) => s.season_number === selectedSeason);
  const realSeasons = (series.seasons || []).filter((s) => s.season_number > 0);
  const year = series.first_air_date?.slice(0, 4);
  const showRating =
    typeof series.vote_average === "number" && series.vote_average > 0;
  const trailer = pickTrailer(series.videos);

  return (
    <div className="min-h-screen bg-[#000000] text-white">
      {/* HERO */}
      <div className="relative h-[460px] w-full sm:h-[520px]">
        {series.backdrop_path ? (
          <img
            src={`https://image.tmdb.org/t/p/w1280${series.backdrop_path}`}
            alt=""
            fetchPriority="high"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="h-full w-full bg-white/5" />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#000000] via-[#000000]/75 to-transparent" />

        <button
          onClick={() => router.back()}
          aria-label="Volver"
          className="absolute top-4 left-4 z-10 flex items-center gap-2 rounded-full bg-black/50 px-3.5 py-2 text-sm text-white/90 backdrop-blur transition hover:bg-black/70 active:scale-95 sm:left-6"
        >
          <ArrowLeft size={18} />
          Volver
        </button>

        <div className="animate-fade-up absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-8 sm:px-6 sm:pb-10">
          <h1 className="text-3xl leading-tight font-bold sm:text-5xl">
            {series.name}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-300 sm:text-sm">
            {showRating && (
              <span className="flex items-center gap-1">
                <Star size={14} className="fill-amber-400 text-amber-400" />
                {series.vote_average!.toFixed(1)}
              </span>
            )}
            {year && <span>{year}</span>}
            {series.number_of_seasons && (
              <span className="flex items-center gap-1">
                <Tv size={13} />
                {series.number_of_seasons}{" "}
                {series.number_of_seasons === 1 ? "temporada" : "temporadas"}
              </span>
            )}
          </div>

          {series.genres && series.genres.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {series.genres.slice(0, 4).map((g) => (
                <span
                  key={g.id}
                  className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/70"
                >
                  {g.name}
                </span>
              ))}
            </div>
          )}

          {series.overview && (
            <p className="mt-4 line-clamp-3 max-w-2xl text-xs text-gray-300 sm:text-sm">
              {series.overview}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {trailer && (
              <button
                onClick={() => setTrailerOpen(true)}
                className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-5 py-3 text-sm font-medium text-white backdrop-blur transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <Film size={17} />
                Tráiler
              </button>
            )}

            <MyListButton
              item={{
                kind: "tv",
                tmdbId: String(id),
                title: series.name,
                posterPath: series.poster_path ?? undefined,
                backdropPath: series.backdrop_path ?? undefined,
                year,
                rating: series.vote_average,
              }}
            />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
        {/* TEMPORADAS */}
        {realSeasons.length > 0 && (
          <section className="pt-8">
            <h2 className="mb-3 text-sm font-semibold sm:text-base">Temporadas</h2>

            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
              {realSeasons.map((s) => (
                <button
                  key={s.id}
                  onClick={() => void loadSeason(s.season_number)}
                  aria-pressed={selectedSeason === s.season_number}
                  className={`shrink-0 rounded-full px-4 py-2 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    selectedSeason === s.season_number
                      ? "bg-white font-medium text-black"
                      : "border border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {s.name}
                  {s.episode_count ? (
                    <span
                      className={
                        selectedSeason === s.season_number
                          ? "text-black/50"
                          : "text-white/35"
                      }
                    >
                      {" "}
                      · {s.episode_count}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* EPISODIOS */}
        <section className="pt-8">
          <h2 className="mb-4 text-sm font-semibold sm:text-base">Episodios</h2>

          {loadingSeason ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="flex animate-pulse gap-4 rounded-xl bg-white/5 p-3"
                >
                  <div className="h-[76px] w-[135px] shrink-0 rounded-lg bg-white/5" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3 w-1/3 rounded bg-white/5" />
                    <div className="h-2.5 w-2/3 rounded bg-white/5" />
                  </div>
                </div>
              ))}
            </div>
          ) : !currentSeason || currentSeason.episodes.length === 0 ? (
            <p className="py-10 text-center text-sm text-gray-500">
              Esta temporada no tiene episodios disponibles.
            </p>
          ) : (
            <div key={selectedSeason} className="stagger space-y-3">
              {currentSeason.episodes.map((ep) => {
                const seen = watched.has(
                  `tv:${id}:${selectedSeason}:${ep.episode_number}`,
                );

                return (
                <button
                  key={ep.id}
                  onClick={() =>
                    router.push(
                      `/watch/tv/${id}/${selectedSeason}/${ep.episode_number}`,
                    )
                  }
                  className="group flex w-full items-start gap-4 rounded-xl border border-white/5 bg-white/[0.03] p-3 text-left transition hover:border-white/15 hover:bg-white/[0.07] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  <div className="relative h-[76px] w-[135px] shrink-0 overflow-hidden rounded-lg bg-[#0d0d0d]">
                    {ep.still_path ? (
                      <img
                        src={`https://image.tmdb.org/t/p/w300${ep.still_path}`}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Film size={18} className="text-white/20" />
                      </div>
                    )}

                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-black">
                        <Play size={15} fill="currentColor" />
                      </span>
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 py-0.5">
                    <p
                      className={`text-sm font-medium ${seen ? "text-white/50" : "text-white"}`}
                    >
                      <span className="text-white/40">{ep.episode_number}.</span>{" "}
                      {ep.name}
                    </p>

                    <div className="mt-1 flex items-center gap-3 text-[11px] text-gray-500">
                      {ep.air_date && (
                        <span className="flex items-center gap-1">
                          <Calendar size={11} />
                          {ep.air_date}
                        </span>
                      )}
                      {ep.runtime ? <span>{ep.runtime} min</span> : null}
                    </div>

                    {ep.overview && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-gray-400">
                        {ep.overview}
                      </p>
                    )}
                  </div>
                </button>
                );
              })}
            </div>
          )}
        </section>

        <CastRow cast={series.credits?.cast} />
        <SimilarRow items={series.similar?.results} kind="tv" />
      </div>

      {trailer && trailerOpen && (
        <TrailerModal video={trailer} onClose={() => setTrailerOpen(false)} />
      )}
    </div>
  );
}
