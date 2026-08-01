"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Star } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Episode = {
  id: number;
  name: string;
  episode_number: number;
  still_path: string | null;
};

type Season = {
  season_number: number;
  name: string;
  episodes: Episode[];
};

type SeasonSummary = {
  id: number;
  season_number: number;
  name: string;
};

type Series = {
  name: string;
  overview: string;
  backdrop_path: string | null;
  vote_average?: number;
  seasons: SeasonSummary[];
};

export default function SeriesDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const seriesId = Array.isArray(id) ? id[0] : id;

  const [series, setSeries] = useState<Series | null>(null);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);

  // =========================
  // 📺 cargar temporada
  // =========================
  const loadSeason = useCallback(async (seasonNumber: number) => {
    if (!seriesId) return;

    setSelectedSeason(seasonNumber);

    try {
      const res = await fetch(
        `https://api.themoviedb.org/3/tv/${seriesId}/season/${seasonNumber}`,
        {
          headers: {
            Authorization: `Bearer eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiI3Zjk5N2VmNWEzMDE5YTk0YzZmOGM5MDBhNzE0YzQ3ZSIsIm5iZiI6MTc3NTIwMzQ2Ni40NTksInN1YiI6IjY5Y2Y3NDhhMjFlYzhlZDRmNDJmNzRhNyIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.7lQHC9AKPP32GEqQpbq1xd5WdXhnYC5Z34lHPOY1hPE`,
          },
        }
      );

      const data = await res.json();

      setSeasons((prev) => {
        const exists = prev.find(
          (s) => s.season_number === seasonNumber
        );

        if (exists) return prev;

        return [...prev, data];
      });
    } catch (e) {
      console.error("season error", e);
    }
  }, [seriesId]);

  // =========================
  // 🎬 fetch serie
  // =========================
  useEffect(() => {
    if (!seriesId) return;

    const fetchSeries = async () => {
      setLoading(true);

      try {
        const res = await fetch(
          `https://api.themoviedb.org/3/tv/${seriesId}`,
          {
            headers: {
              Authorization: `Bearer eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiI3Zjk5N2VmNWEzMDE5YTk0YzZmOGM5MDBhNzE0YzQ3ZSIsIm5iZiI6MTc3NTIwMzQ2Ni40NTksInN1YiI6IjY5Y2Y3NDhhMjFlYzhlZDRmNDJmNzRhNyIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.7lQHC9AKPP32GEqQpbq1xd5WdXhnYC5Z34lHPOY1hPE`,
            },
          }
        );

        const data = (await res.json()) as Series;
        setSeries(data);

        const first = data.seasons?.find(
          (season) => season.season_number > 0,
        );

        if (first) {
          void loadSeason(first.season_number);
        }
      } catch (e) {
        console.error("error series", e);
      }

      setLoading(false);
    };

    void fetchSeries();
  }, [loadSeason, seriesId]);

  if (loading || !series) {
    return (
      <div className="h-screen flex items-center justify-center bg-black text-white">
        Cargando...
      </div>
    );
  }

  const currentSeason = seasons.find(
    (s) => s.season_number === selectedSeason
  );
  const availableSeasons = series.seasons.filter(
    (season) => season.season_number > 0,
  );

  return (
    <div className="bg-black min-h-screen text-white">
      {/* HERO */}
      <div className="relative h-[60vh]">
        <img
          src={`https://image.tmdb.org/t/p/original${series.backdrop_path}`}
          alt={series.name}
          className="w-full h-full object-cover"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-transparent" />

        {/* BACK */}
        <button
          onClick={() => router.back()}
          className="absolute top-4 left-4 text-white/80 text-sm flex items-center gap-2"
        >
          <ArrowLeft size={18} />
          Back
        </button>

        {/* INFO */}
        <div className="absolute bottom-6 left-6 right-6">
          <h1 className="text-3xl font-bold">
            {series.name}
          </h1>

          <p className="text-gray-300 mt-2 max-w-2xl text-sm">
            {series.overview}
          </p>

          <div className="flex items-center gap-3 mt-3 text-sm">
            <Star size={16} className="text-yellow-400" />
            {series.vote_average?.toFixed(1)}
          </div>
        </div>
      </div>

      {/* SEASONS */}
      <div className="px-6 mt-6">
        <h2 className="text-lg font-semibold mb-3">
          Temporadas
        </h2>

        <div className="max-w-xs">
          <Select
            value={selectedSeason ? String(selectedSeason) : undefined}
            onValueChange={(value) => loadSeason(Number(value))}
          >
            <SelectTrigger>
              <SelectValue placeholder="Selecciona una temporada" />
            </SelectTrigger>
            <SelectContent>
              {availableSeasons.map((season) => (
                <SelectItem key={season.id} value={String(season.season_number)}>
                  {season.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* EPISODES */}
      <div className="px-6 mt-6 pb-10">
        <h2 className="text-lg font-semibold mb-4">
          Episodios
        </h2>

        {!currentSeason ? (
          <div className="text-gray-400 text-sm">
            Selecciona una temporada
          </div>
        ) : (
          <div className="space-y-4">
            {currentSeason.episodes.map((ep) => (
              <div
                key={ep.id}
                className="flex gap-4 items-center bg-white/5 rounded-xl p-3 hover:bg-white/10 transition cursor-pointer"
                onClick={() =>
                  router.push(
                    `/watch/tv/${id}/${selectedSeason}/${ep.episode_number}`
                  )
                }
              >
                {/* THUMB */}
                <div className="w-32 h-20 bg-gray-800 rounded overflow-hidden">
                  {ep.still_path && (
                    <img
                      src={`https://image.tmdb.org/t/p/w300${ep.still_path}`}
                      alt={ep.name}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>

                {/* INFO */}
                <div>
                  <p className="text-sm font-semibold">
                    {ep.episode_number}. {ep.name}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
