"use client";

import Link from "next/link";
import { Film, Play, Star, X } from "lucide-react";
import { useState } from "react";

export type MediaCardData = {
  href: string;
  title: string;
  /** Linea secundaria: año, o "Temporada 2 · Episodio 5". */
  subtitle?: string;
  backdropPath?: string | null;
  posterPath?: string | null;
  rating?: number;
};

export function MediaCard({
  item,
  onRemove,
}: {
  item: MediaCardData;
  onRemove?: () => void;
}) {
  const [failed, setFailed] = useState(false);

  // El backdrop es 16:9; si no hay, el poster recortado sirve mejor que nada.
  const image = item.backdropPath || item.posterPath;
  const showImage = Boolean(image) && !failed;

  const showRating = typeof item.rating === "number" && item.rating > 0;

  return (
    <div className="group relative">
      {/* Liga de verdad, no un boton con router.push: asi funcionan el clic con
          rueda, "abrir en pestaña nueva" y copiar la direccion. */}
      <Link
        href={item.href}
        data-card
        className="block w-full text-left focus:outline-none"
      >
        <div className="relative aspect-video overflow-hidden rounded-lg bg-[#0d0d0d] transition-all duration-300 group-hover:-translate-y-0.5 group-hover:shadow-xl group-hover:shadow-black/40 group-focus-visible:ring-2 group-focus-visible:ring-amber-400">
          {showImage ? (
            <img
              src={`https://image.tmdb.org/t/p/w500${image}`}
              alt=""
              loading="lazy"
              onError={() => setFailed(true)}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Film size={22} className="text-white/20" />
            </div>
          )}

          <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-black">
              <Play size={19} fill="currentColor" />
            </span>
          </div>
        </div>

        <p className="mt-3 line-clamp-1 text-[15px] font-medium text-white">
          {item.title}
        </p>
        {item.subtitle && (
          <p className="mt-0.5 line-clamp-1 text-[13px] text-white/55">
            {item.subtitle}
          </p>
        )}
        {showRating && (
          <p className="mt-0.5 flex items-center gap-1 text-[12px] text-white/40">
            <Star size={11} className="fill-amber-400/80 text-amber-400/80" />
            {item.rating!.toFixed(1)}
          </p>
        )}
      </Link>

      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Quitar ${item.title} de Seguir viendo`}
          className="absolute top-2 right-2 rounded-full bg-black/75 p-1.5 text-white/70 opacity-0 backdrop-blur transition hover:text-white focus:opacity-100 focus:outline-none group-hover:opacity-100"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function MediaCardSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="aspect-video rounded-lg bg-white/[0.06]" />
      <div className="mt-3 h-3.5 w-3/4 rounded bg-white/[0.06]" />
      <div className="mt-2 h-3 w-1/3 rounded bg-white/[0.06]" />
    </div>
  );
}

export const MEDIA_GRID =
  "stagger grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 xl:grid-cols-5";
