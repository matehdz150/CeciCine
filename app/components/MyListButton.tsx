"use client";

import { useEffect, useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import {
  addToMyList,
  buildFavoriteId,
  fetchMyList,
  removeFromMyList,
  type FavoritePayload,
} from "@/lib/myListClient";

export function MyListButton({ item }: { item: FavoritePayload | null }) {
  const [saved, setSaved] = useState(false);
  // Hasta saber si ya esta guardado, el boton no debe mostrar un estado falso.
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  const mediaId = item ? buildFavoriteId(item.kind, item.tmdbId) : null;

  useEffect(() => {
    if (!mediaId) return;

    let cancelled = false;

    fetchMyList().then((list) => {
      if (cancelled) return;
      setSaved(list.some((f) => f.mediaId === mediaId));
      setReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, [mediaId]);

  if (!item || !mediaId) return null;

  const toggle = async () => {
    if (busy) return;

    setBusy(true);

    // Optimista: el boton responde al instante y se revierte si falla.
    const next = !saved;
    setSaved(next);

    const ok = next ? await addToMyList(item) : await removeFromMyList(mediaId);

    if (!ok) setSaved(!next);
    setBusy(false);
  };

  return (
    <button
      onClick={toggle}
      disabled={!ready || busy}
      aria-pressed={saved}
      className={`flex items-center gap-2 rounded-full border px-5 py-3 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-50 ${
        saved
          ? "border-amber-400/40 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25"
          : "border-white/15 bg-white/10 text-white backdrop-blur hover:bg-white/20"
      }`}
    >
      {saved ? (
        <BookmarkCheck size={17} className="fill-amber-400/30" />
      ) : (
        <Bookmark size={17} />
      )}
      {saved ? "En mi lista" : "Mi lista"}
    </button>
  );
}
