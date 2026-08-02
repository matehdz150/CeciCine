// /api/tv/route.ts — detalle de una serie.
import { NextRequest, NextResponse } from "next/server";
import { tmdbFetch } from "@/lib/tmdb";

// Igual que /api/movie: trailers, reparto y similares sin peticiones extra.
const APPEND =
  "append_to_response=videos,credits,similar" +
  "&include_video_language=es-MX,es,en,null";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");

  if (!id) return NextResponse.json({});

  const data = await tmdbFetch<unknown>(`/tv/${id}?language=es-MX&${APPEND}`);

  return NextResponse.json(data ?? {});
}
