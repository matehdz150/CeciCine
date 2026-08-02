"use client";

import type { ContinueWatchingItem } from "@/lib/continueWatching";

/**
 * Lista global compartida por toda la app: no hay identidad de usuario ni nada
 * guardado en el navegador.
 */

export type WatchedPayload = {
  kind: "movie" | "tv";
  tmdbId: string;
  title: string;
  posterPath?: string;
  backdropPath?: string;
  season?: number;
  episode?: number;
};

export async function fetchContinueWatching(): Promise<ContinueWatchingItem[]> {
  try {
    const res = await fetch("/api/continue-watching", { cache: "no-store" });

    if (!res.ok) return [];

    const data = await res.json();
    return data.items || [];
  } catch {
    return [];
  }
}

export async function markWatched(payload: WatchedPayload) {
  try {
    await fetch("/api/continue-watching", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      // keepalive deja que el request sobreviva al cierre de la pestaña.
      keepalive: true,
    });
  } catch {
    // Registrar la vista nunca debe romper la reproduccion.
  }
}

export async function removeContinueWatching(mediaId: string) {
  try {
    await fetch(`/api/continue-watching?mediaId=${encodeURIComponent(mediaId)}`, {
      method: "DELETE",
    });
  } catch {
    // idem
  }
}
