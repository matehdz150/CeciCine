"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark } from "lucide-react";
import type { MyListItem } from "@/lib/myList";
import { fetchMyList, removeFromMyList } from "@/lib/myListClient";
import {
  MediaCard,
  MediaCardSkeleton,
  MEDIA_GRID,
  type MediaCardData,
} from "../components/MediaCard";
import { LoadingDots } from "../components/LoadingDots";

function toCard(item: MyListItem): MediaCardData {
  return {
    href: item.kind === "tv" ? `/series/${item.tmdbId}` : `/watch/${item.tmdbId}`,
    title: item.title,
    subtitle: item.year
      ? `${item.kind === "tv" ? "Serie" : "Película"} · ${item.year}`
      : item.kind === "tv"
        ? "Serie"
        : "Película",
    backdropPath: item.backdropPath,
    posterPath: item.posterPath,
    rating: item.rating,
  };
}

export default function MyListPage() {
  const router = useRouter();

  const [items, setItems] = useState<MyListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    fetchMyList()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleRemove = useCallback((mediaId: string) => {
    // Optimista: se quita de la UI y se borra en segundo plano.
    setItems((prev) => prev.filter((i) => i.mediaId !== mediaId));
    void removeFromMyList(mediaId);
  }, []);

  return (
    <div className="px-4 py-6 sm:px-8">
      <h1 className="text-xl font-semibold text-white sm:text-2xl">Mi lista</h1>
      <p className="mt-1 mb-7 text-[13px] text-white/45">
        {loading
          ? <LoadingDots size="sm" />
          : items.length === 0
            ? "Todavía no has guardado nada"
            : `${items.length} ${items.length === 1 ? "título guardado" : "títulos guardados"}`}
      </p>

      {loading ? (
        <div className={MEDIA_GRID}>
          {Array.from({ length: 10 }).map((_, i) => (
            <MediaCardSkeleton key={i} />
          ))}
        </div>
      ) : items.length > 0 ? (
        <div className={MEDIA_GRID}>
          {items.map((item) => (
            <MediaCard
              key={item.mediaId}
              item={toCard(item)}
              onRemove={() => handleRemove(item.mediaId)}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-24 text-center">
          <Bookmark size={30} className="text-white/20" />
          <p className="text-sm text-white/60">Tu lista está vacía</p>
          <p className="max-w-xs text-xs text-white/35">
            Abre una película o una serie y toca “Mi lista” para guardarla aquí.
          </p>
          <button
            onClick={() => router.push("/")}
            className="mt-3 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-white/90"
          >
            Explorar películas
          </button>
        </div>
      )}
    </div>
  );
}
