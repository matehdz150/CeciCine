"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, RotateCw, SkipForward, X } from "lucide-react";
import Player from "@/app/player";
import { LoadingDots } from "@/app/components/LoadingDots";
import { pickSubtitleSource } from "@/lib/subtitleSelection";
import { markWatched } from "@/lib/continueWatchingClient";

type Series = {
  name?: string;
  poster_path?: string;
  backdrop_path?: string;
  seasons?: { season_number: number; episode_count?: number }[];
};

type Episode = { episode_number: number; name: string };

/** Segundos de cuenta regresiva antes de saltar solo al siguiente episodio. */
const AUTOPLAY_SECONDS = 10;

export default function WatchTVPage() {
  const { id, season, episode } = useParams();
  const router = useRouter();

  const seasonNum = Number(season);
  const episodeNum = Number(episode);

  const [stream, setStream] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<{ url: string; lang: string }[]>([]);
  const [series, setSeries] = useState<Series | null>(null);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [ended, setEnded] = useState(false);
  const [countdown, setCountdown] = useState(AUTOPLAY_SECONDS);

  useEffect(() => {
    fetch(`/api/tv?id=${id}`)
      .then((r) => r.json())
      .then(setSeries)
      .catch(() => setSeries(null));
  }, [id]);

  // Los episodios de la temporada actual: hacen falta para saber si el que
  // sigue existe o si hay que cambiar de temporada.
  useEffect(() => {
    fetch(`/api/tv/season?id=${id}&season=${seasonNum}`)
      .then((r) => r.json())
      .then((d) => setEpisodes(d?.episodes || []))
      .catch(() => setEpisodes([]));
  }, [id, seasonNum]);

  /** Siguiente episodio, saltando de temporada cuando se acaba la actual. */
  const next = useMemo(() => {
    const hasNextInSeason = episodes.some(
      (e) => e.episode_number === episodeNum + 1,
    );

    if (hasNextInSeason) {
      const ep = episodes.find((e) => e.episode_number === episodeNum + 1);
      return {
        season: seasonNum,
        episode: episodeNum + 1,
        label: `T${seasonNum}:E${episodeNum + 1}${ep?.name ? ` · ${ep.name}` : ""}`,
      };
    }

    const nextSeason = (series?.seasons || []).find(
      (s) => s.season_number === seasonNum + 1 && (s.episode_count ?? 0) > 0,
    );

    if (nextSeason) {
      return {
        season: nextSeason.season_number,
        episode: 1,
        label: `Temporada ${nextSeason.season_number}, episodio 1`,
      };
    }

    return null;
  }, [episodes, episodeNum, seasonNum, series]);

  // El siguiente episodio se precalienta en cuanto sabemos cual es, para que
  // el salto automatico al terminar sea inmediato y no otra espera.
  useEffect(() => {
    if (!next || !stream) return;

    const controller = new AbortController();

    void fetch(
      `/api/play-tv?tmdbId=${id}&season=${next.season}&episode=${next.episode}`,
      { signal: controller.signal },
    ).catch(() => {});

    return () => controller.abort();
  }, [id, next, stream]);

  const goNext = useCallback(() => {
    if (!next) return;
    router.push(`/watch/tv/${id}/${next.season}/${next.episode}`);
  }, [id, next, router]);

  // Cuenta regresiva al terminar. Solo corre si hay a donde ir.
  useEffect(() => {
    if (!ended || !next) return;

    setCountdown(AUTOPLAY_SECONDS);

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          goNext();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [ended, next, goNext]);

  const handleWatched = useCallback(() => {
    void markWatched({
      kind: "tv",
      tmdbId: String(id),
      title: series?.name || `Serie ${id}`,
      posterPath: series?.poster_path,
      backdropPath: series?.backdrop_path,
      season: seasonNum,
      episode: episodeNum,
    });
  }, [episodeNum, id, seasonNum, series]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setError(null);
      setStream(null);
      setEnded(false);

      try {
        const [playRes, subsRes] = await Promise.all([
          fetch(`/api/play-tv?tmdbId=${id}&season=${seasonNum}&episode=${episodeNum}`),
          // season/episode son obligatorios: sin ellos el id de la serie se
          // interpretaba como id de pelicula y llegaban subtitulos de otra
          // obra (Breaking Bad recibia los de El Espejo, movie 1396).
          fetch(
            `/api/subtitles?tmdbId=${id}&season=${seasonNum}&episode=${episodeNum}`,
          ),
        ]);

        const playData = await playRes.json();
        const subsData = await subsRes.json();

        if (cancelled) return;

        // Sin esto, un fallo dejaba la pantalla cargando para siempre.
        if (!playData?.stream) {
          setError(
            "No encontramos ninguna fuente para este episodio. Puede que los proveedores estén caídos.",
          );
          return;
        }

        setStream(playData.stream);
        setSubtitles(
          pickSubtitleSource(subsData.subtitles || [], playData.subtitles || []),
        );
      } catch (e) {
        console.error(e);
        if (!cancelled) {
          setError("Algo falló al preparar el episodio. Intenta de nuevo.");
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [episodeNum, id, seasonNum, attempt]);

  const label = `${series?.name ? `${series.name} · ` : ""}T${seasonNum}:E${episodeNum}`;

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#000000] px-6">
        <div className="animate-pop w-full max-w-sm rounded-2xl border border-white/10 bg-[#0a0a0a] p-6 text-center">
          <AlertCircle size={30} className="mx-auto text-amber-400" />
          <h3 className="mt-3 text-base font-semibold text-white">
            No se pudo reproducir
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-gray-400">{error}</p>

          <div className="mt-6 flex gap-3">
            <button
              onClick={() => router.back()}
              className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/80 transition hover:bg-white/10"
            >
              <ArrowLeft size={15} />
              Volver
            </button>
            <button
              onClick={() => setAttempt((n) => n + 1)}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90"
            >
              <RotateCw size={15} />
              Reintentar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!stream) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#000000] px-6 text-center">
        <LoadingDots size="lg" className="text-amber-400" />
        <p className="text-sm text-white/90">Preparando el episodio...</p>
        <p className="text-xs text-white/40">Esto puede tardar unos segundos</p>
      </div>
    );
  }

  return (
    <>
      <Player
        src={stream}
        subtitles={subtitles}
        onWatched={handleWatched}
        onBack={() => router.push(`/series/${id}`)}
        title={label}
        onEnded={() => setEnded(true)}
        nextLabel={next?.label}
        onNext={next ? goNext : undefined}
        syncKey={`tv:${id}:${seasonNum}:${episodeNum}`}
      />

      {/* Al terminar: tarjeta con cuenta regresiva. Sin ella, la app se
          quedaba quieta y habia que volver atras y elegir a mano. */}
      {ended && next && (
        <div className="animate-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/85 px-6">
          <div className="animate-pop w-full max-w-md rounded-2xl border border-white/10 bg-[#0a0a0a] p-6">
            <p className="text-[12px] tracking-wide text-white/40 uppercase">
              A continuación
            </p>
            <h3 className="mt-2 text-lg font-semibold text-white">
              {next.label}
            </h3>
            <p className="mt-1 text-[13px] text-white/45">
              Empieza en {countdown} s
            </p>

            <div className="mt-5 flex gap-3">
              <button
                onClick={() => setEnded(false)}
                className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/80 transition hover:bg-white/10"
              >
                <X size={15} />
                Cancelar
              </button>
              <button
                onClick={goNext}
                autoFocus
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90"
              >
                <SkipForward size={15} />
                Ver ahora
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
