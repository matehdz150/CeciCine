"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useActiveWatchRooms } from "@/hooks/useActiveWatchRooms";
import {
  Cat,
  CirclePlay,
  Flower2,
  Leaf,
  Search,
  Sparkles,
  Stars,
  Users,
} from "lucide-react";

type Movie = {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
};

export default function HomePageClient() {
  const searchParams = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState<Movie[]>([]);
  const [recommend, setRecommend] = useState<Movie[]>([]);
  const [roomMovies, setRoomMovies] = useState<Record<string, Movie>>({});
  const activeRooms = useActiveWatchRooms();

  const router = useRouter();
  const activeSearch = (searchParams.get("q") || "").trim();

  useEffect(() => {
    fetch("/api/recommend")
      .then((r) => r.json())
      .then((d) => {
        console.log("RECOMMEND RAW:", d);
        setRecommend(d.results || []);
      });
  }, []);

  useEffect(() => {
    let cancelled = false;

    const runSearch = async () => {
      if (!activeSearch) {
        if (!cancelled) {
          setResults([]);
        }
        return;
      }

      const res = await fetch(`/api/search?q=${encodeURIComponent(activeSearch)}`);
      const data = await res.json();

      if (!cancelled) {
        setResults(data.results || []);
      }
    };

    void runSearch();

    return () => {
      cancelled = true;
    };
  }, [activeSearch]);

  useEffect(() => {
    const missingTmdbIds = [
      ...new Set(
        activeRooms
          .map((room) => room.tmdbId)
          .filter((tmdbId) => !roomMovies[tmdbId]),
      ),
    ];

    if (missingTmdbIds.length === 0) return;

    let cancelled = false;

    void Promise.all(
      missingTmdbIds.map(async (tmdbId) => {
        const response = await fetch(`/api/movie?id=${tmdbId}`);
        return [tmdbId, await response.json()] as const;
      }),
    ).then((movies) => {
      if (cancelled) return;

      setRoomMovies((current) => ({
        ...current,
        ...Object.fromEntries(movies),
      }));
    });

    return () => {
      cancelled = true;
    };
  }, [activeRooms, roomMovies]);

  const search = async () => {
    const trimmedQuery = searchInputRef.current?.value.trim() || "";
    const target = trimmedQuery ? `/?q=${encodeURIComponent(trimmedQuery)}` : "/";

    if (trimmedQuery !== activeSearch) {
      router.push(target);
      return;
    }

    if (!trimmedQuery) {
      setResults([]);
      return;
    }

    const res = await fetch(`/api/search?q=${encodeURIComponent(trimmedQuery)}`);
    const data = await res.json();
    setResults(data.results || []);
  };

  const moviesToShow = activeSearch ? results : recommend ?? [];

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0f0f14] text-white px-4 py-4 sm:p-6">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <Flower2 className="absolute top-16 left-6 h-16 w-16 rotate-12 text-white/5 sm:h-24 sm:w-24" />
        <Leaf className="absolute top-40 right-10 h-14 w-14 -rotate-12 text-white/5 sm:h-20 sm:w-20" />
        <Sparkles className="absolute top-24 right-1/3 h-12 w-12 text-white/5 sm:h-16 sm:w-16" />
        <Stars className="absolute bottom-32 left-10 h-10 w-10 text-white/5 sm:h-14 sm:w-14" />
        <Cat className="absolute top-[20%] right-[0%] h-14 w-14 text-white/5 sm:h-20 sm:w-20" />

        <div className="absolute top-0 left-0 h-56 w-56 rounded-full bg-fuchsia-500/10 blur-3xl sm:h-72 sm:w-72" />
        <div className="absolute right-0 bottom-0 h-64 w-64 rounded-full bg-amber-400/10 blur-3xl sm:h-80 sm:w-80" />
      </div>

      <div className="relative mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-4 overflow-x-auto text-xs text-gray-400 sm:text-sm">
            <span className="whitespace-nowrap text-white">Movie</span>
            <button
              onClick={() => router.push("/series")}
              className="cursor-pointer whitespace-nowrap hover:text-white"
            >
              TV Series
            </button>
            <span className="cursor-pointer whitespace-nowrap hover:text-white">
              Variety
            </span>
            <span className="cursor-pointer whitespace-nowrap hover:text-white">
              Music
            </span>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <input
              key={activeSearch}
              ref={searchInputRef}
              className="w-full rounded-full border border-white/10 bg-[#1a1a22]/90 px-4 py-2 text-sm outline-none backdrop-blur sm:w-[260px]"
              placeholder="Search..."
              defaultValue={activeSearch}
              onKeyDown={(e) => e.key === "Enter" && search()}
            />
            <button
              onClick={search}
              className="shrink-0 rounded-full border border-white/10 bg-[#1a1a22]/90 p-2.5 text-white/80 hover:text-white"
            >
              <Search size={18} />
            </button>
          </div>
        </div>

        {!activeSearch && activeRooms.length > 0 && (
          <section className="mb-8 sm:mb-10">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold sm:text-xl">
                  Salas activas
                </h2>
                <p className="text-xs text-gray-400 sm:text-sm">
                  Únete y mira la película sincronizada con los demás.
                </p>
              </div>
              <span className="rounded-full bg-green-400/10 px-3 py-1 text-xs text-green-300">
                {activeRooms.length} activas
              </span>
            </div>

            <div className="flex gap-4 overflow-x-auto pb-2">
              {activeRooms.map((room) => {
                const movie = roomMovies[room.tmdbId];

                return (
                  <button
                    key={room.roomId}
                    type="button"
                    onClick={() =>
                      router.push(
                        `/watch/${room.tmdbId}?room=${encodeURIComponent(
                          room.roomId,
                        )}`,
                      )
                    }
                    className="group relative min-h-36 w-72 shrink-0 overflow-hidden rounded-2xl border border-green-400/20 bg-[#1a1a22] text-left"
                  >
                    {movie?.backdrop_path && (
                      <img
                        src={`https://image.tmdb.org/t/p/w780${movie.backdrop_path}`}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover opacity-45 transition group-hover:scale-105"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-transparent" />
                    <div className="relative flex min-h-36 flex-col justify-between p-4">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 rounded-full bg-green-400/15 px-2.5 py-1 text-xs text-green-200 backdrop-blur">
                          <span className="h-2 w-2 rounded-full bg-green-400" />
                          En vivo
                        </span>
                        <span className="flex items-center gap-1 text-xs text-gray-200">
                          <Users size={14} />
                          {room.userCount}
                        </span>
                      </div>

                      <div>
                        <p className="line-clamp-1 font-semibold">
                          {movie?.title || `Película ${room.tmdbId}`}
                        </p>
                        <span className="mt-1 flex items-center gap-1.5 text-xs text-gray-300">
                          <CirclePlay size={14} />
                          Entrar a la sala
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {recommend.length > 0 &&
          !results.length &&
          !activeSearch &&
          (() => {
            const hero = recommend[0];

            return (
              <div
                className="relative mb-8 cursor-pointer overflow-hidden rounded-2xl border border-white/10 sm:mb-10 sm:rounded-3xl"
                onClick={() => router.push(`/watch/${hero.id}`)}
              >
                <img
                  src={`https://image.tmdb.org/t/p/original${hero.backdrop_path}`}
                  alt={hero.title}
                  className="h-[200px] w-full object-cover sm:h-[300px]"
                />

                <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/90 via-black/70 to-transparent p-4 sm:bg-gradient-to-r sm:p-8">
                  <h1 className="text-xl font-bold sm:text-3xl">{hero.title}</h1>

                  <p className="mt-2 line-clamp-3 text-xs text-gray-300 sm:w-[50%] sm:line-clamp-none sm:text-sm">
                    {hero.overview}
                  </p>
                </div>
              </div>
            );
          })()}

        <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-4 lg:grid-cols-5 sm:grid-cols-3">
          {moviesToShow.map((m) => (
            <div
              key={m.id}
              onClick={() => router.push(`/watch/${m.id}`)}
              className="group cursor-pointer"
            >
              <div className="overflow-hidden rounded-xl border border-white/5 bg-[#1a1a22] sm:rounded-2xl">
                <img
                  src={`https://image.tmdb.org/t/p/w300${m.poster_path}`}
                  alt={m.title}
                  className="h-[200px] w-full object-cover transition duration-300 group-hover:scale-105 sm:h-[260px]"
                />
              </div>

              <p className="mt-2 line-clamp-1 text-xs text-gray-300 sm:text-sm">
                {m.title}
              </p>
            </div>
          ))}
        </div>

        {activeSearch && moviesToShow.length === 0 && (
          <div className="py-10 text-center text-sm text-gray-400">
            No se encontraron peliculas para &quot;{activeSearch}&quot;.
          </div>
        )}
      </div>
    </div>
  );
}
