// Acceso compartido a TMDB. El token vive hardcodeado en las rutas viejas;
// aqui se lee de env con ese mismo valor como respaldo, para poder migrarlo
// sin romper nada.
const TMDB_TOKEN =
  process.env.TMDB_TOKEN ||
  "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiI3Zjk5N2VmNWEzMDE5YTk0YzZmOGM5MDBhNzE0YzQ3ZSIsIm5iZiI6MTc3NTIwMzQ2Ni40NTksInN1YiI6IjY5Y2Y3NDhhMjFlYzhlZDRmNDJmNzRhNyIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.7lQHC9AKPP32GEqQpbq1xd5WdXhnYC5Z34lHPOY1hPE";

const BASE = "https://api.themoviedb.org/3";

/** Forma que consume la UI. Se puede importar con `import type` desde el cliente. */
export type Movie = {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  vote_average?: number;
};

export type TmdbMovie = Movie;

export type Series = {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date?: string;
  vote_average?: number;
};

export async function tmdbFetch<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${TMDB_TOKEN}`,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      console.error("tmdb error", path, res.status);
      return null;
    }

    return (await res.json()) as T;
  } catch (e) {
    console.error("tmdb fetch failed", path, e);
    return null;
  }
}

/** Solo los campos que la UI usa: el payload al browser baja bastante. */
export function toMovie(raw: TmdbMovie) {
  return {
    id: raw.id,
    title: raw.title,
    overview: raw.overview,
    poster_path: raw.poster_path,
    backdrop_path: raw.backdrop_path,
    release_date: raw.release_date,
    vote_average: raw.vote_average,
  };
}

export async function fetchList(path: string) {
  const data = await tmdbFetch<{ results?: TmdbMovie[] }>(path);
  return (data?.results || []).map(toMovie);
}

export async function fetchSeriesList(path: string): Promise<Series[]> {
  const data = await tmdbFetch<{ results?: Series[] }>(path);

  return (data?.results || []).map((raw) => ({
    id: raw.id,
    name: raw.name,
    overview: raw.overview,
    poster_path: raw.poster_path,
    backdrop_path: raw.backdrop_path,
    first_air_date: raw.first_air_date,
    vote_average: raw.vote_average,
  }));
}

/**
 * TMDB -> IMDB. Algunos proveedores solo aceptan tt1375666.
 * Se cachea porque un id nunca cambia.
 */
const imdbCache = new Map<string, string | null>();

export async function getImdbId(tmdbId: string): Promise<string | null> {
  if (imdbCache.has(tmdbId)) return imdbCache.get(tmdbId) ?? null;

  const data = await tmdbFetch<{ imdb_id?: string | null }>(`/movie/${tmdbId}`);
  const imdb = data?.imdb_id ?? null;

  imdbCache.set(tmdbId, imdb);
  return imdb;
}
