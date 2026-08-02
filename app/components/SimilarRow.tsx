"use client";

import { MediaCard, type MediaCardData } from "./MediaCard";

type SimilarItem = {
  id: number;
  title?: string;
  name?: string;
  backdrop_path?: string | null;
  poster_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
};

export function SimilarRow({
  items,
  kind,
}: {
  items?: SimilarItem[];
  kind: "movie" | "tv";
}) {
  // Sin imagen la tarjeta no comunica nada, y aqui es contenido secundario:
  // mejor mostrar pocas buenas que rellenar con huecos.
  const shown = (items || [])
    .filter((i) => (i.title || i.name) && (i.backdrop_path || i.poster_path))
    .slice(0, 12);

  if (shown.length === 0) return null;

  const toCard = (item: SimilarItem): MediaCardData => ({
    href: kind === "tv" ? `/series/${item.id}` : `/watch/${item.id}`,
    title: item.title || item.name || "",
    subtitle: (item.release_date || item.first_air_date)?.slice(0, 4),
    backdropPath: item.backdrop_path,
    posterPath: item.poster_path,
    rating: item.vote_average,
  });

  return (
    <section className="mt-10">
      <h2 className="mb-4 text-lg font-semibold text-white sm:text-xl">
        Títulos similares
      </h2>

      <div className="no-scrollbar stagger -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
        {shown.map((item) => (
          <div key={item.id} className="w-[210px] shrink-0 sm:w-[240px]">
            <MediaCard item={toCard(item)} />
          </div>
        ))}
      </div>
    </section>
  );
}
