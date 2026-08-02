import WatchClient from "./WatchClient";
import { tmdbFetch } from "@/lib/tmdb";

type PageProps = {
  params: Promise<{ id: string }>;
};

type MovieMeta = {
  title?: string;
  overview?: string;
  backdrop_path?: string | null;
};

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;

  const movie = await tmdbFetch<MovieMeta>(`/movie/${id}?language=es-MX`);

  if (!movie?.title) {
    return { title: "Ceci+" };
  }

  return {
    title: movie.title,
    description: movie.overview,
    openGraph: {
      title: movie.title,
      description: movie.overview,
      images: movie.backdrop_path
        ? [`https://image.tmdb.org/t/p/original${movie.backdrop_path}`]
        : [],
    },
  };
}

export default async function Page({ params }: PageProps) {
  const { id } = await params;

  return <WatchClient id={id} />;
}
