"use client";

import Link from "next/link";
import { User } from "lucide-react";

/**
 * Cara redonda que lleva a la ficha de la persona. La usan el reparto de una
 * pelicula y los resultados de busqueda, para que se vean igual en los dos.
 */
export function PersonCard({
  id,
  name,
  subtitle,
  profilePath,
}: {
  id: number;
  name: string;
  subtitle?: string;
  profilePath?: string | null;
}) {
  return (
    <Link
      href={`/person/${id}`}
      data-card
      className="group block w-[92px] shrink-0 text-center focus:outline-none"
    >
      <div className="mx-auto h-[92px] w-[92px] overflow-hidden rounded-full bg-[#0d0d0d] transition-all duration-300 group-hover:-translate-y-0.5 group-hover:ring-2 group-hover:ring-white/25 group-focus-visible:ring-2 group-focus-visible:ring-amber-400">
        {profilePath ? (
          <img
            src={`https://image.tmdb.org/t/p/w185${profilePath}`}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <User size={26} className="text-white/20" />
          </div>
        )}
      </div>

      <p className="mt-2 line-clamp-2 text-[12px] leading-tight font-medium text-white">
        {name}
      </p>
      {subtitle && (
        <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-white/45">
          {subtitle}
        </p>
      )}
    </Link>
  );
}
