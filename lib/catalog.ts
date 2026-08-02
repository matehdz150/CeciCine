import {
  fetchList,
  fetchSeriesList,
  tmdbFetch,
  type Movie,
  type Series,
} from "@/lib/tmdb";

/**
 * Catalogo del lado del servidor.
 *
 * Antes cada lista vivia dentro de su route handler, asi que la pagina solo
 * podia conseguirla pegandole a su propia API desde el browser: negro,
 * esqueleto, contenido. Aqui las funciones se pueden llamar igual desde el
 * route handler que desde un server component, y ambos comparten el cache.
 */

/** Estas listas cambian de un dia a otro, no de un minuto a otro. */
const CATALOG_TTL_MS = 1000 * 60 * 30;

/** Los generos de TMDB cambian una vez cada varios anos. */
const GENRE_TTL_MS = 1000 * 60 * 60 * 24;

const cache = new Map<string, { data: unknown; expiresAt: number }>();

/**
 * Memoiza por llave con TTL.
 *
 * `keep` decide si el resultado merece guardarse: sin eso, un error momentaneo
 * de TMDB congelaba media hora de listas vacias.
 */
async function cached<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
  keep: (data: T) => boolean,
): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() < hit.expiresAt) return hit.data as T;

  const data = await load();
  if (keep(data)) cache.set(key, { data, expiresAt: Date.now() + ttlMs });

  return data;
}

// ============================ PELICULAS ============================

export type HomeLists = {
  trending: Movie[];
  nowPlaying: Movie[];
  topRated: Movie[];
  popular: Movie[];
};

export const EMPTY_HOME: HomeLists = {
  trending: [],
  nowPlaying: [],
  topRated: [],
  popular: [],
};

export function getHomeLists(): Promise<HomeLists> {
  return cached(
    "home",
    CATALOG_TTL_MS,
    async () => {
      const [trending, nowPlaying, topRated, popular] = await Promise.all([
        fetchList("/trending/movie/week?language=es-MX"),
        fetchList("/movie/now_playing?language=es-MX"),
        fetchList("/movie/top_rated?language=es-MX"),
        fetchList("/movie/popular?language=es-MX"),
      ]);

      return { trending, nowPlaying, topRated, popular };
    },
    (d) => d.trending.length > 0 || d.popular.length > 0,
  );
}

// ============================= SERIES =============================

export type SeriesLists = {
  trending: Series[];
  onTheAir: Series[];
  topRated: Series[];
  popular: Series[];
};

export const EMPTY_SERIES: SeriesLists = {
  trending: [],
  onTheAir: [],
  topRated: [],
  popular: [],
};

export function getSeriesLists(): Promise<SeriesLists> {
  return cached(
    "series",
    CATALOG_TTL_MS,
    async () => {
      const [trending, onTheAir, topRated, popular] = await Promise.all([
        fetchSeriesList("/trending/tv/week?language=es-MX"),
        fetchSeriesList("/tv/on_the_air?language=es-MX"),
        fetchSeriesList("/tv/top_rated?language=es-MX"),
        fetchSeriesList("/tv/popular?language=es-MX"),
      ]);

      return { trending, onTheAir, topRated, popular };
    },
    (d) => d.trending.length > 0 || d.popular.length > 0,
  );
}

// ============================= GENEROS =============================

export type Genre = { id: number; name: string };

export type CatalogKind = "movie" | "tv";

export function isCatalogKind(value: string | null): value is CatalogKind {
  return value === "movie" || value === "tv";
}

export function getGenres(kind: CatalogKind): Promise<Genre[]> {
  return cached(
    `genres:${kind}`,
    GENRE_TTL_MS,
    async () => {
      const data = await tmdbFetch<{ genres?: Genre[] }>(
        `/genre/${kind}/list?language=es-MX`,
      );

      return (data?.genres || []).map((g) => ({ id: g.id, name: g.name }));
    },
    (d) => d.length > 0,
  );
}

// ============================= BUSQUEDA =============================

export type MultiResult = {
  id: number;
  media_type: "movie" | "tv" | "person";
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  profile_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  popularity?: number;
  known_for_department?: string;
  known_for?: { title?: string; name?: string }[];
};

/** Peliculas, series y personas de un jalon. */
export async function searchMulti(query: string): Promise<MultiResult[]> {
  const data = await tmdbFetch<{ results?: MultiResult[] }>(
    `/search/multi?language=es-MX&query=${encodeURIComponent(query)}`,
  );

  return data?.results || [];
}

export type Suggestion = {
  id: number;
  kind: "movie" | "tv" | "person";
  title: string;
  subtitle?: string;
  imagePath: string | null;
  href: string;
};

function toSuggestion(raw: MultiResult): Suggestion {
  if (raw.media_type === "person") {
    // "Interstellar · Origen" ubica a la persona mucho mejor que "Acting".
    const knownFor = (raw.known_for || [])
      .map((k) => k.title || k.name)
      .filter(Boolean)
      .slice(0, 2)
      .join(" · ");

    return {
      id: raw.id,
      kind: "person",
      title: raw.name || "",
      subtitle: knownFor || raw.known_for_department || undefined,
      imagePath: raw.profile_path ?? null,
      href: `/person/${raw.id}`,
    };
  }

  const isTv = raw.media_type === "tv";

  return {
    id: raw.id,
    kind: isTv ? "tv" : "movie",
    title: (isTv ? raw.name : raw.title) || "",
    subtitle: (isTv ? raw.first_air_date : raw.release_date)?.slice(0, 4),
    imagePath: raw.poster_path ?? null,
    href: isTv ? `/series/${raw.id}` : `/watch/${raw.id}`,
  };
}

/**
 * Lo que se dibuja bajo la barra mientras se escribe.
 *
 * Se piden pocas y ordenadas por popularidad: la lista tiene que caber sin
 * scroll para poder recorrerla con las flechas.
 */
export async function suggest(query: string, limit = 8): Promise<Suggestion[]> {
  const results = await searchMulti(query);

  return results
    .filter((r) => {
      if (r.media_type === "person") {
        // Una persona sin foto casi siempre es un homonimo sin creditos.
        return Boolean(r.profile_path);
      }

      return r.media_type === "movie" || r.media_type === "tv";
    })
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
    .slice(0, limit)
    .map(toSuggestion)
    .filter((s) => s.title.length > 0);
}

// ============================= PERSONAS =============================

export type Person = {
  id: number;
  name: string;
  biography: string;
  profile_path: string | null;
  known_for_department?: string;
  birthday?: string | null;
  deathday?: string | null;
  place_of_birth?: string | null;
};

export type PersonCredit = {
  id: number;
  kind: "movie" | "tv";
  title: string;
  year?: string;
  posterPath: string | null;
  backdropPath: string | null;
  rating?: number;
  /** Personaje si actuo, puesto si estuvo detras de camara. */
  role?: string;
};

type RawCredit = MultiResult & { character?: string; job?: string };

export type PersonPage = { person: Person; credits: PersonCredit[] };

/** Puestos que vale la pena mostrar: el resto llenaria la pagina de ruido. */
const CREW_JOBS = new Set(["Director", "Writer", "Screenplay", "Creator"]);

export function getPerson(id: string): Promise<PersonPage | null> {
  return cached(
    `person:${id}`,
    GENRE_TTL_MS,
    async () => {
      const data = await tmdbFetch<
        Person & {
          combined_credits?: { cast?: RawCredit[]; crew?: RawCredit[] };
        }
      >(`/person/${id}?language=es-MX&append_to_response=combined_credits`);

      if (!data?.id) return null;

      // TMDB casi no tiene biografias en espanol; sin este respaldo la ficha
      // se ve vacia para la mayoria de la gente.
      let biography = data.biography || "";
      if (!biography) {
        const en = await tmdbFetch<{ biography?: string }>(
          `/person/${id}?language=en-US`,
        );
        biography = en?.biography || "";
      }

      const cast = (data.combined_credits?.cast || []).map((c) => ({
        raw: c,
        role: c.character,
      }));

      const crew = (data.combined_credits?.crew || [])
        .filter((c) => c.job && CREW_JOBS.has(c.job))
        .map((c) => ({ raw: c, role: c.job }));

      // Sale la misma pelicula si dirigio y actuo: se queda una sola entrada.
      const byKey = new Map<string, { credit: PersonCredit; popularity: number }>();

      for (const { raw, role } of [...cast, ...crew]) {
        if (raw.media_type !== "movie" && raw.media_type !== "tv") continue;
        // La cuadricula necesita imagen; sin ella la tarjeta se ve rota.
        if (!raw.poster_path && !raw.backdrop_path) continue;

        const isTv = raw.media_type === "tv";
        const key = `${raw.media_type}:${raw.id}`;
        const existing = byKey.get(key);

        if (existing) {
          // Conservar ambos papeles: "Director · Guionista".
          if (role && existing.credit.role && !existing.credit.role.includes(role)) {
            existing.credit.role = `${existing.credit.role} · ${role}`;
          }
          continue;
        }

        byKey.set(key, {
          popularity: raw.popularity ?? 0,
          credit: {
            id: raw.id,
            kind: isTv ? "tv" : "movie",
            title: (isTv ? raw.name : raw.title) || "",
            year: (isTv ? raw.first_air_date : raw.release_date)?.slice(0, 4),
            posterPath: raw.poster_path ?? null,
            backdropPath: raw.backdrop_path ?? null,
            rating: raw.vote_average,
            role: role || undefined,
          },
        });
      }

      const credits = [...byKey.values()]
        .sort((a, b) => b.popularity - a.popularity)
        .map((e) => e.credit)
        .filter((c) => c.title.length > 0);

      return {
        person: {
          id: data.id,
          name: data.name,
          biography,
          profile_path: data.profile_path ?? null,
          known_for_department: data.known_for_department,
          birthday: data.birthday ?? null,
          deathday: data.deathday ?? null,
          place_of_birth: data.place_of_birth ?? null,
        },
        credits,
      };
    },
    (d) => d !== null,
  );
}

/**
 * Titulos de un genero, de mas a menos popular.
 *
 * El minimo de votos importa: ordenar solo por popularidad trae mucha basura
 * sin caratula ni sinopsis, y los proveedores no la tienen de todos modos.
 */
export function discoverByGenre(
  kind: CatalogKind,
  genreId: number,
): Promise<Movie[] | Series[]> {
  return kind === "movie"
    ? cached(
        `discover:movie:${genreId}`,
        CATALOG_TTL_MS,
        () =>
          fetchList(
            `/discover/movie?language=es-MX&sort_by=popularity.desc` +
              `&vote_count.gte=100&with_genres=${genreId}`,
          ),
        (d) => d.length > 0,
      )
    : cached(
        `discover:tv:${genreId}`,
        CATALOG_TTL_MS,
        () =>
          fetchSeriesList(
            `/discover/tv?language=es-MX&sort_by=popularity.desc` +
              `&vote_count.gte=50&with_genres=${genreId}`,
          ),
        (d) => d.length > 0,
      );
}
