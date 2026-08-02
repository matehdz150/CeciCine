"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Player from "@/app/player";
import { pickSubtitleSource } from "@/lib/subtitleSelection";
import { markWatched } from "@/lib/continueWatchingClient";
import { MyListButton } from "@/app/components/MyListButton";
import { LoadingDots } from "@/app/components/LoadingDots";
import { CastRow, type CastMember } from "@/app/components/CastRow";
import { SimilarRow } from "@/app/components/SimilarRow";
import {
  TrailerModal,
  pickTrailer,
  type TmdbVideo,
} from "@/app/components/TrailerModal";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Film,
  Globe,
  Play,
  RotateCw,
  Star,
} from "lucide-react";

type Genre = { id: number; name: string };

type Movie = {
  title: string;
  original_title?: string;
  release_date?: string;
  backdrop_path?: string;
  poster_path?: string;
  overview?: string;
  vote_average?: number;
  original_language?: string;
  runtime?: number;
  tagline?: string;
  genres?: Genre[];
  videos?: { results?: TmdbVideo[] };
  credits?: { cast?: CastMember[] };
  similar?: { results?: Parameters<typeof SimilarRow>[0]["items"] };
};

// La extraccion tarda ~10s y antes era una pantalla muerta. Ir contando lo que
// pasa hace que la espera se sienta mucho mas corta.
const LOADING_STEPS = [
  "Buscando fuentes disponibles...",
  "Probando proveedores...",
  "Verificando la calidad del video...",
  "Preparando los subtítulos...",
  "Casi listo...",
];

function formatRuntime(minutes?: number) {
  if (!minutes) return null;

  const h = Math.floor(minutes / 60);
  const m = minutes % 60;

  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

export default function WatchClient({ id }: { id: string }) {
  const router = useRouter();

  const [movie, setMovie] = useState<Movie | null>(null);
  const [stream, setStream] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<{ url: string; lang: string }[]>([]);
  const [loadingStream, setLoadingStream] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);

  const stepTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const prewarmed = useRef(false);

  useEffect(() => {
    fetch(`/api/movie?id=${id}`)
      .then((r) => r.json())
      .then((data) => setMovie(data))
      .catch(() => setMovie(null));
  }, [id]);

  /**
   * Precalentado: mientras lees la sinopsis, el stream ya se esta extrayendo.
   *
   * Extraer tarda de 6 a 19 segundos y era la peor espera de la app. Aqui se
   * gasta ese tiempo en algo que el usuario ya iba a pasar leyendo, y como el
   * resultado queda en cache 10 minutos, al darle Reproducir arranca de una.
   *
   * Si le da antes de que termine, la peticion se engancha a esta misma
   * extraccion en vez de lanzar otra.
   */
  useEffect(() => {
    if (prewarmed.current) return;
    prewarmed.current = true;

    const controller = new AbortController();

    // Sin await ni manejo de error: es puramente especulativo. Si falla, el
    // intento de verdad al darle Reproducir mostrara el error como siempre.
    void fetch(`/api/play?tmdbId=${id}`, { signal: controller.signal }).catch(
      () => {},
    );

    return () => controller.abort();
  }, [id]);

  // Limpiar el intervalo si el componente se va a media extraccion.
  useEffect(() => {
    return () => {
      if (stepTimer.current) clearInterval(stepTimer.current);
    };
  }, []);

  const handleWatched = useCallback(() => {
    if (!movie) return;

    void markWatched({
      kind: "movie",
      tmdbId: id,
      title: movie.title,
      posterPath: movie.poster_path,
      backdropPath: movie.backdrop_path,
    });
  }, [id, movie]);

  const handlePlay = async () => {
    if (!movie) return;

    setLoadingStream(true);
    setError(null);
    setLoadingStep(0);

    stepTimer.current = setInterval(() => {
      setLoadingStep((prev) => Math.min(prev + 1, LOADING_STEPS.length - 1));
    }, 3500);

    try {
      const [playRes, subsRes] = await Promise.all([
        fetch(`/api/play?tmdbId=${id}`),
        fetch(
          `/api/subtitles?tmdbId=${id}&title=${encodeURIComponent(
            movie.title,
          )}&originalTitle=${encodeURIComponent(
            movie.original_title || "",
          )}&year=${movie.release_date?.slice(0, 4)}&runtime=${movie.runtime || ""}`,
        ),
      ]);

      const playData = await playRes.json();
      const subsData = await subsRes.json();

      // Antes esto era `setStream(undefined)` en silencio: le dabas a
      // reproducir, esperabas, y no pasaba absolutamente nada.
      if (!playData?.stream) {
        setError(
          "No encontramos ninguna fuente para esta película. Puede que los proveedores estén caídos o que no esté disponible todavía.",
        );
        return;
      }

      setStream(playData.stream);
      setSubtitles(
        pickSubtitleSource(subsData.subtitles || [], playData.subtitles || []),
      );
    } catch (e) {
      console.error("play error", e);
      setError("Algo falló al preparar el video. Intenta de nuevo.");
    } finally {
      if (stepTimer.current) clearInterval(stepTimer.current);
      setLoadingStream(false);
    }
  };

  // ======================= CARGANDO METADATA =======================
  if (!movie) {
    return (
      <div className="min-h-screen bg-[#000000]">
        <div className="h-[420px] animate-pulse bg-white/5 sm:h-[520px]" />
        <div className="mx-auto max-w-6xl animate-pulse px-4 py-8 sm:px-6">
          <div className="h-4 w-1/3 rounded bg-white/5" />
          <div className="mt-3 h-3 w-2/3 rounded bg-white/5" />
        </div>
      </div>
    );
  }

  // ======================= PLAYER =======================
  if (stream) {
    return (
      <Player
        src={stream}
        subtitles={subtitles}
        onWatched={handleWatched}
        onBack={() => setStream(null)}
        title={movie.title}
        syncKey={`movie:${id}`}
      />
    );
  }

  const year = movie.release_date?.slice(0, 4);
  const runtime = formatRuntime(movie.runtime);
  const showRating =
    typeof movie.vote_average === "number" && movie.vote_average > 0;
  const trailer = pickTrailer(movie.videos);

  // ======================= DETALLE =======================
  return (
    <div className="min-h-screen bg-[#000000] text-white">
      {/* HERO */}
      <div className="relative h-[520px] w-full sm:h-[580px]">
        {movie.backdrop_path ? (
          <img
            src={`https://image.tmdb.org/t/p/w1280${movie.backdrop_path}`}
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

        <div className="animate-fade-up absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-8 sm:px-6 sm:pb-12">
          {movie.tagline && (
            <p className="mb-2 text-xs text-amber-300/80 italic sm:text-sm">
              {movie.tagline}
            </p>
          )}

          <h1 className="text-3xl leading-tight font-bold sm:text-5xl">
            {movie.title}
          </h1>

          {/* Metadata en una sola linea, separada por puntos. */}
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-300 sm:text-sm">
            {showRating && (
              <span className="flex items-center gap-1">
                <Star size={14} className="fill-amber-400 text-amber-400" />
                {movie.vote_average!.toFixed(1)}
              </span>
            )}
            {year && <span>{year}</span>}
            {runtime && (
              <span className="flex items-center gap-1">
                <Clock size={13} />
                {runtime}
              </span>
            )}
            {movie.original_language && (
              <span className="flex items-center gap-1">
                <Globe size={13} />
                {movie.original_language.toUpperCase()}
              </span>
            )}
          </div>

          {/* Generos como chips: mucho mas util que el numero de popularidad. */}
          {movie.genres && movie.genres.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {movie.genres.slice(0, 4).map((g) => (
                <span
                  key={g.id}
                  className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/70"
                >
                  {g.name}
                </span>
              ))}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={handlePlay}
              disabled={loadingStream}
              className="flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-black transition hover:bg-white/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-60"
            >
              <Play size={18} fill="currentColor" />
              {loadingStream ? (
                <>
                  Preparando
                  <LoadingDots size="sm" label="Preparando" />
                </>
              ) : (
                "Reproducir"
              )}
            </button>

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
                kind: "movie",
                tmdbId: id,
                title: movie.title,
                posterPath: movie.poster_path,
                backdropPath: movie.backdrop_path,
                year,
                rating: movie.vote_average,
              }}
            />
          </div>
        </div>
      </div>

      {/* INFO */}
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-10 sm:px-6 md:grid-cols-[200px_1fr] md:gap-10">
        <div className="mx-auto w-[160px] md:mx-0 md:w-full">
          {movie.poster_path ? (
            <img
              src={`https://image.tmdb.org/t/p/w342${movie.poster_path}`}
              alt={`Póster de ${movie.title}`}
              className="w-full rounded-xl border border-white/10"
            />
          ) : (
            <div className="flex aspect-[2/3] w-full items-center justify-center rounded-xl border border-white/10 bg-white/5">
              <Film size={28} className="text-white/25" />
            </div>
          )}
        </div>

        <div>
          <h2 className="mb-3 text-lg font-semibold sm:text-xl">Sinopsis</h2>
          <p className="text-sm leading-relaxed text-gray-400">
            {movie.overview || "No hay sinopsis disponible para este título."}
          </p>

          {/* Los datos con su etiqueta: antes era una llama con un numero. */}
          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:max-w-md">
            {movie.original_title &&
              movie.original_title !== movie.title && (
                <div className="col-span-2">
                  <dt className="text-xs text-gray-500">Título original</dt>
                  <dd className="mt-0.5 text-gray-300">{movie.original_title}</dd>
                </div>
              )}
            {movie.release_date && (
              <div>
                <dt className="text-xs text-gray-500">Estreno</dt>
                <dd className="mt-0.5 text-gray-300">{movie.release_date}</dd>
              </div>
            )}
            {runtime && (
              <div>
                <dt className="text-xs text-gray-500">Duración</dt>
                <dd className="mt-0.5 text-gray-300">{runtime}</dd>
              </div>
            )}
            {showRating && (
              <div>
                <dt className="text-xs text-gray-500">Calificación</dt>
                <dd className="mt-0.5 text-gray-300">
                  {movie.vote_average!.toFixed(1)} / 10
                </dd>
              </div>
            )}
            {movie.original_language && (
              <div>
                <dt className="text-xs text-gray-500">Idioma original</dt>
                <dd className="mt-0.5 text-gray-300 uppercase">
                  {movie.original_language}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
        <CastRow cast={movie.credits?.cast} />
        <SimilarRow items={movie.similar?.results} kind="movie" />
      </div>

      {trailer && trailerOpen && (
        <TrailerModal video={trailer} onClose={() => setTrailerOpen(false)} />
      )}

      {/* CARGANDO EL STREAM */}
      {loadingStream && (
        <div className="animate-fade-in fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/90 px-6 text-center">
          <LoadingDots size="lg" className="text-amber-400" />
          <p className="text-sm text-white/90">{LOADING_STEPS[loadingStep]}</p>
          <p className="text-xs text-white/40">Esto puede tardar unos segundos</p>
        </div>
      )}

      {/* ERROR */}
      {error && (
        <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/90 px-6">
          <div className="animate-pop w-full max-w-sm rounded-2xl border border-white/10 bg-[#0a0a0a] p-6 text-center">
            <AlertCircle size={30} className="mx-auto text-amber-400" />
            <h3 className="mt-3 text-base font-semibold">No se pudo reproducir</h3>
            <p className="mt-2 text-sm leading-relaxed text-gray-400">{error}</p>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setError(null)}
                className="flex-1 rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/80 transition hover:bg-white/10"
              >
                Cerrar
              </button>
              <button
                onClick={() => {
                  setError(null);
                  void handlePlay();
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90"
              >
                <RotateCw size={15} />
                Reintentar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
