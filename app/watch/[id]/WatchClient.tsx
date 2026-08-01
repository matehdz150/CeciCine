"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Player, { type PlayerHandle } from "@/app/player";
import { useWatchRoom } from "@/hooks/useWatchRoom";
import { pickSubtitleSource } from "@/lib/subtitleSelection";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Flame,
  Globe,
  LogOut,
  Star,
  Users,
} from "lucide-react";

type Movie = {
  title: string;
  original_title?: string;
  release_date?: string;
  backdrop_path?: string;
  poster_path?: string;
  overview?: string;
  vote_average?: number;
  original_language?: string;
  popularity?: number;
  runtime?: number;
};

export default function WatchClient({ id }: { id: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomId = searchParams.get("room");
  const playerRef = useRef<PlayerHandle>(null);

  const [movie, setMovie] = useState<Movie | null>(null);
  const [stream, setStream] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<{ url: string; lang: string }[]>(
    [],
  );
  const [loadingStream, setLoadingStream] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [copiedRoomLink, setCopiedRoomLink] = useState(false);

  const {
    room,
    error: roomError,
    connectionState,
    createRoom,
    leaveRoom,
    syncPlayer,
    onPlayerPlay,
    onPlayerPause,
    onPlayerSeek,
    onPlayerSubtitleChange,
    onPlayerEnded,
  } = useWatchRoom({
    roomId,
    tmdbId: id,
    playerRef,
  });

  useEffect(() => {
    fetch(`/api/movie?id=${id}`)
      .then((r) => r.json())
      .then((data) => setMovie(data));
  }, [id]);

  const handlePlay = useCallback(async () => {
    if (!movie || loadingStream || stream) return;

    setLoadingStream(true);

    try {
      const [playRes, subsRes] = await Promise.all([
        fetch(`/api/play?tmdbId=${id}`),
        fetch(
          `/api/subtitles?tmdbId=${id}&title=${encodeURIComponent(
            movie.title,
          )}&originalTitle=${encodeURIComponent(
            movie.original_title || "",
          )}&year=${movie.release_date?.slice(0, 4)}`,
        ),
      ]);

      const playData = await playRes.json();
      const subsData = await subsRes.json();

      console.log("SUBS FILTRADOS:", subsData);

      if (!playData.success || !playData.stream) {
        throw new Error(playData.error || "stream unavailable");
      }

      setStream(playData.stream);
      setSubtitles(
        pickSubtitleSource(
          subsData.subtitles || [],
          playData.subtitles || [],
        ),
      );
    } catch (e) {
      console.error("play error", e);
    } finally {
      setLoadingStream(false);
    }
  }, [id, loadingStream, movie, stream]);

  useEffect(() => {
    if (movie && roomId && !stream && !loadingStream) {
      void handlePlay();
    }
  }, [handlePlay, loadingStream, movie, roomId, stream]);

  const handleCreateRoom = async () => {
    if (!movie || creatingRoom) return;

    setCreatingRoom(true);

    try {
      const createdRoom = await createRoom(
        movie.runtime ? movie.runtime * 60 : undefined,
      );
      const params = new URLSearchParams(searchParams.toString());
      params.set("room", createdRoom.roomId);
      router.replace(`/watch/${id}?${params.toString()}`);
    } catch (error) {
      console.error("room creation failed", error);
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleCopyRoomLink = async () => {
    if (!roomId) return;

    const link = `${window.location.origin}/watch/${id}?room=${encodeURIComponent(
      roomId,
    )}`;

    await navigator.clipboard.writeText(link);
    setCopiedRoomLink(true);
    window.setTimeout(() => setCopiedRoomLink(false), 2_000);
  };

  const handleLeaveRoom = () => {
    leaveRoom();
    const params = new URLSearchParams(searchParams.toString());
    params.delete("room");
    const query = params.toString();
    router.replace(query ? `/watch/${id}?${query}` : `/watch/${id}`);
  };

  const roomPanel = roomId ? (
    <div className="rounded-xl border border-white/10 bg-black/80 px-4 py-3 text-white backdrop-blur">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium">
            <span
              className={`h-2 w-2 rounded-full ${
                room ? "bg-green-400" : "bg-yellow-400"
              }`}
            />
            {room ? "Sincronizado" : "Conectando al room"}
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-gray-300">
            <Users size={14} />
            {room?.userCount || 0} conectados
            <span className="text-gray-600">|</span>
            <span>{roomId}</span>
          </div>
          {roomError && (
            <p className="mt-1 text-xs text-red-300">{roomError}</p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyRoomLink}
            className="rounded-lg bg-white/10 p-2 hover:bg-white/20"
            aria-label="Copiar enlace del room"
          >
            {copiedRoomLink ? <Check size={17} /> : <Copy size={17} />}
          </button>
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="rounded-lg bg-red-500/20 p-2 text-red-200 hover:bg-red-500/30"
            aria-label="Salir del room"
          >
            <LogOut size={17} />
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (!movie) {
    return (
      <div className="h-screen flex items-center justify-center bg-black text-white">
        Cargando...
      </div>
    );
  }

  // 🎬 PLAYER
  if (stream) {
    return (
      <div className="bg-black min-h-screen">
        <button
          onClick={() => setStream(null)}
          className="absolute top-4 left-4 z-50 text-white bg-black/60 px-3 py-1.5 text-sm rounded-full backdrop-blur"
        >
          ← Volver
        </button>

        {roomPanel && (
          <div className="absolute right-4 top-4 z-[60] w-[min(28rem,calc(100%-6rem))]">
            {roomPanel}
          </div>
        )}

        <Player
          ref={playerRef}
          src={stream}
          subtitles={subtitles}
          autoPlay={!roomId}
          onReady={syncPlayer}
          onPlay={onPlayerPlay}
          onPause={onPlayerPause}
          onSeek={onPlayerSeek}
          onSubtitleChange={onPlayerSubtitleChange}
          onEnded={onPlayerEnded}
        />
      </div>
    );
  }

  return (
    <div className="bg-black min-h-screen text-white">
      {/* HERO */}
      <div className="relative w-full h-[55vh] sm:h-[70vh]">
        <img
          src={`https://image.tmdb.org/t/p/original${movie.backdrop_path}`}
          alt={movie.title}
          className="w-full h-full object-cover"
        />

        {/* overlay */}
        <div className="absolute inset-0 bg-gradient-to-t sm:bg-gradient-to-t from-black via-black/70 to-transparent" />

        {/* top bar */}
        <div className="absolute top-4 left-4 right-4 flex justify-between items-center">
          <button
            onClick={() => router.back()}
            className="text-white/80 text-sm flex gap-2 items-center"
          >
            <ArrowLeft size={18} />
            Back
          </button>

          <div className="text-xs sm:text-sm text-gray-300">Search Movie</div>
        </div>

        {/* PLAY */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <button
              onClick={handlePlay}
              className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-white/20 backdrop-blur flex items-center justify-center hover:scale-110 transition"
            >
              ▶
            </button>

            {!roomId && (
              <button
                type="button"
                onClick={handleCreateRoom}
                disabled={
                  creatingRoom || connectionState !== "connected"
                }
                className="rounded-full border border-white/20 bg-black/60 px-4 py-2 text-sm backdrop-blur disabled:cursor-not-allowed disabled:opacity-50"
              >
                {creatingRoom ? "Creando room..." : "Watch together"}
              </button>
            )}
          </div>
        </div>

        {/* TITLE */}
        <div className="absolute bottom-4 sm:bottom-10 left-4 sm:left-10 right-4 sm:right-auto">
          <h1 className="text-xl sm:text-4xl font-bold leading-tight">
            {movie.title} ({movie.release_date?.slice(0, 4)})
          </h1>

          <p className="text-gray-300 mt-2 text-xs sm:text-sm max-w-xl line-clamp-3 sm:line-clamp-none">
            {movie.overview}
          </p>
        </div>
      </div>

      {roomPanel && (
        <div className="fixed right-4 top-4 z-50 w-[min(28rem,calc(100%-2rem))]">
          {roomPanel}
        </div>
      )}

      {/* INFO */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-10">
        {/* POSTER */}
        <div className="flex justify-center md:block">
          <img
            src={`https://image.tmdb.org/t/p/w500${movie.poster_path}`}
            alt={movie.title}
            className="rounded-xl w-[180px] sm:w-full"
          />
        </div>

        {/* DETAILS */}
        <div className="md:col-span-2">
          <h2 className="text-lg sm:text-xl font-semibold mb-4">Details</h2>

          <div className="text-xs sm:text-sm text-gray-300 space-y-3">
            <div className="flex items-center gap-2">
              <Star size={16} className="text-yellow-400" />
              <span>{movie.vote_average?.toFixed(1)}</span>
            </div>

            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-blue-400" />
              <span>{movie.release_date}</span>
            </div>

            <div className="flex items-center gap-2">
              <Globe size={16} className="text-green-400" />
              <span className="uppercase">{movie.original_language}</span>
            </div>

            <div className="flex items-center gap-2">
              <Flame size={16} className="text-red-400" />
              <span>{Math.round(movie.popularity || 0)}</span>
            </div>
          </div>

          <h2 className="text-lg sm:text-xl font-semibold mt-6 sm:mt-8 mb-3 sm:mb-4">
            Storyline
          </h2>

          <p className="text-gray-400 text-sm leading-relaxed">
            {movie.overview}
          </p>
        </div>
      </div>

      {/* LOADING */}
      {loadingStream && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center text-white text-sm sm:text-base">
          Cargando video...
        </div>
      )}
    </div>
  );
}
