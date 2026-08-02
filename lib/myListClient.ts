"use client";

import type { MyListItem } from "@/lib/myList";

export type FavoritePayload = {
  kind: "movie" | "tv";
  tmdbId: string;
  title: string;
  posterPath?: string;
  backdropPath?: string;
  year?: string;
  rating?: number;
};

export function buildFavoriteId(kind: "movie" | "tv", tmdbId: string) {
  return `${kind}:${tmdbId}`;
}

export async function fetchMyList(): Promise<MyListItem[]> {
  try {
    const res = await fetch("/api/my-list", { cache: "no-store" });

    if (!res.ok) return [];

    const data = await res.json();
    return data.items || [];
  } catch {
    return [];
  }
}

export async function addToMyList(payload: FavoritePayload) {
  try {
    const res = await fetch("/api/my-list", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    return res.ok;
  } catch {
    return false;
  }
}

export async function removeFromMyList(mediaId: string) {
  try {
    const res = await fetch(
      `/api/my-list?mediaId=${encodeURIComponent(mediaId)}`,
      { method: "DELETE" },
    );

    return res.ok;
  } catch {
    return false;
  }
}
