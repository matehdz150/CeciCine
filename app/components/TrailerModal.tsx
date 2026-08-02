"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

export type TmdbVideo = {
  key: string;
  name: string;
  site: string;
  type: string;
  official?: boolean;
  iso_639_1?: string;
};

/**
 * TMDB devuelve todo revuelto: clips, featurettes, detras de camaras. Aqui se
 * puntea para quedarnos con el trailer de verdad, en espanol si existe.
 */
export function pickTrailer(videos?: { results?: TmdbVideo[] }) {
  const candidates = (videos?.results || []).filter(
    (v) => v.site === "YouTube" && v.key,
  );

  if (candidates.length === 0) return null;

  const score = (v: TmdbVideo) => {
    let points = 0;

    if (v.type === "Trailer") points += 100;
    else if (v.type === "Teaser") points += 60;
    else if (v.type === "Clip") points += 10;

    if (v.official) points += 20;

    if (v.iso_639_1 === "es") points += 15;

    return points;
  };

  const best = [...candidates].sort((a, b) => score(b) - score(a))[0];

  // Un featurette o un "detras de camaras" no es un trailer: mejor no ofrecerlo.
  return score(best) >= 60 ? best : null;
}

export function TrailerModal({
  video,
  onClose,
}: {
  video: TmdbVideo;
  onClose: () => void;
}) {
  // Escape para cerrar, y bloquear el scroll del fondo mientras esta abierto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      className="animate-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={video.name}
    >
      <button
        onClick={onClose}
        aria-label="Cerrar tráiler"
        className="absolute top-4 right-4 rounded-full bg-white/10 p-2.5 text-white/80 backdrop-blur transition hover:bg-white/20 hover:text-white"
      >
        <X size={20} />
      </button>

      <div
        className="animate-pop w-full max-w-5xl overflow-hidden rounded-xl bg-black shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative aspect-video">
          <iframe
            src={`https://www.youtube.com/embed/${video.key}?autoplay=1&rel=0&modestbranding=1`}
            title={video.name}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  );
}
