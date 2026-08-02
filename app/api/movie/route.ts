// /api/movie/route.ts — detalle de una pelicula.
import { NextRequest, NextResponse } from "next/server";
import { tmdbFetch } from "@/lib/tmdb";

// append_to_response trae trailers, reparto y similares en la MISMA llamada:
// no cuesta una peticion extra a TMDB.
// include_video_language amplia los trailers: pidiendo solo es-MX casi nunca
// hay, asi que aceptamos tambien espanol generico, ingles y sin idioma.
const APPEND =
  "append_to_response=videos,credits,similar" +
  "&include_video_language=es-MX,es,en,null";

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");

  if (!id) return NextResponse.json({});

  const data = await tmdbFetch<unknown>(`/movie/${id}?language=es-MX&${APPEND}`);

  return NextResponse.json(data ?? {});
}
