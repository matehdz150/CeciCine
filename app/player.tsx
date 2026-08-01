"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import Hls from "hls.js";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Languages,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function formatTime(seconds: number) {
  if (!seconds || isNaN(seconds)) return "00:00";

  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);

  return `${m}:${s.toString().padStart(2, "0")}`;
}

function getLangLabel(lang: string) {
  const normalized = (lang || "").toLowerCase();

  if (normalized.includes("es")) return "Español";
  if (normalized.includes("en")) return "English";

  return lang?.toUpperCase() || "Unknown";
}

export type SubtitleItem = {
  url: string;
  lang: string;
};

export type PlayerSnapshot = {
  currentTime: number;
  isPlaying: boolean;
  activeSubtitle: SubtitleItem | null;
};

export type PlayerHandle = {
  playAt: (currentTime: number) => void;
  pauseAt: (currentTime: number) => void;
  seekTo: (currentTime: number) => void;
  setSubtitle: (subtitle: SubtitleItem | null) => void;
  getSnapshot: () => PlayerSnapshot;
};

type PlayerProps = {
  src: string;
  subtitles?: SubtitleItem[];
  autoPlay?: boolean;
  onReady?: () => void;
  onPlay?: (currentTime: number) => void;
  onPause?: (currentTime: number) => void;
  onSeek?: (currentTime: number) => void;
  onSubtitleChange?: (subtitle: SubtitleItem | null) => void;
  onEnded?: (currentTime: number) => void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
};

type FullscreenDocument = Document & {
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenElement?: Element | null;
};

function normalizeSubtitleUrl(url: string) {
  if (url.startsWith("/api/subtitle")) return url;
  return `/api/subtitle?url=${encodeURIComponent(url)}`;
}

function getTrackLangCode(lang: string) {
  const normalized = lang.toLowerCase();

  if (normalized.includes("es")) return "es";
  if (normalized.includes("en")) return "en";

  return "und";
}

const Player = forwardRef<PlayerHandle, PlayerProps>(function Player(
  {
    src,
    subtitles = [],
    autoPlay = true,
    onReady,
    onPlay,
    onPause,
    onSeek,
    onSubtitleChange,
    onEnded,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLTrackElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const isSeekingRef = useRef(false);
  const readySentRef = useRef(false);

  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true); // 🔥 START MUTED
  const [showControls, setShowControls] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [selectedSubtitleUrl, setSelectedSubtitleUrl] = useState<string | null>(
    null,
  );
  const selectedSubtitle = subtitles.find(
    (subtitle) => subtitle.url === selectedSubtitleUrl,
  );

  const hideTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setRemoteTime = (video: HTMLVideoElement, nextTime: number) => {
    if (
      video.readyState === 0 ||
      !Number.isFinite(nextTime) ||
      Math.abs(video.currentTime - nextTime) < 1
    ) {
      return;
    }

    video.currentTime = Math.max(0, nextTime);
  };

  useImperativeHandle(
    ref,
    () => ({
      playAt(nextTime) {
        const video = videoRef.current;
        if (!video || video.readyState === 0) return;

        setRemoteTime(video, nextTime);

        if (video.paused) {
          video.play().catch(() => {});
        }
      },
      pauseAt(nextTime) {
        const video = videoRef.current;
        if (!video || video.readyState === 0) return;

        setRemoteTime(video, nextTime);

        if (!video.paused) {
          video.pause();
        }
      },
      seekTo(nextTime) {
        const video = videoRef.current;
        if (!video) return;
        setRemoteTime(video, nextTime);
      },
      setSubtitle(subtitle) {
        setSelectedSubtitleUrl(subtitle?.url || null);
      },
      getSnapshot() {
        const video = videoRef.current;

        return {
          currentTime: video?.currentTime || 0,
          isPlaying: Boolean(video && !video.paused),
          activeSubtitle: selectedSubtitle || null,
        };
      },
    }),
    [selectedSubtitle],
  );

  // =========================
  // 🎬 HLS + AUTOPLAY FIX
  // =========================
  useEffect(() => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    readySentRef.current = false;

    const notifyReady = () => {
      if (readySentRef.current) return;
      readySentRef.current = true;
      onReady?.();
    };

    if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true });
      video.addEventListener("loadedmetadata", notifyReady, { once: true });
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (autoPlay) {
          video.muted = true;
          video.play().catch(() => {});
        }
      });

      return () => {
        video.removeEventListener("loadedmetadata", notifyReady);
        hls.destroy();
      };
    }

    video.src = src;
    video.addEventListener("loadedmetadata", notifyReady, { once: true });

    if (autoPlay) {
      video.play().catch(() => {});
    }

    return () => video.removeEventListener("loadedmetadata", notifyReady);
  }, [autoPlay, onReady, src]);

  useEffect(() => {
    const fullscreenDocument = document as FullscreenDocument;

    const handleFullscreenChange = () => {
      setIsFullscreen(
        Boolean(
          document.fullscreenElement || fullscreenDocument.webkitFullscreenElement,
        ),
      );
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  // =========================
  // ⏱️ TIME
  // =========================
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const update = () => {
      setCurrentTime(video.currentTime);
      setProgress(video.duration ? video.currentTime / video.duration : 0);
      setPlaying(!video.paused);
    };

    const handlePlay = () => {
      setPlaying(true);
    };

    const handlePause = () => {
      setPlaying(false);
    };

    const handleEnded = () => {
      setPlaying(false);
      onEnded?.(video.currentTime);
    };

    video.addEventListener("timeupdate", update);
    video.addEventListener("loadedmetadata", update);
    video.addEventListener("durationchange", update);
    video.addEventListener("play", handlePlay);
    video.addEventListener("pause", handlePause);
    video.addEventListener("ended", handleEnded);

    return () => {
      video.removeEventListener("timeupdate", update);
      video.removeEventListener("loadedmetadata", update);
      video.removeEventListener("durationchange", update);
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("ended", handleEnded);
    };
  }, [onEnded]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const updateDuration = () => setDuration(video.duration || 0);
    video.addEventListener("loadedmetadata", updateDuration);
    video.addEventListener("durationchange", updateDuration);

    return () => {
      video.removeEventListener("loadedmetadata", updateDuration);
      video.removeEventListener("durationchange", updateDuration);
    };
  }, []);

  // =========================
  // 🔊 UNMUTE FIX (🔥 CLAVE)
  // =========================
  const handleUnmute = () => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = false;
    video.volume = 1;
    setMuted(false);
  };

  // =========================
  // 🎮 CONTROLS
  // =========================
  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      video.play().then(() => onPlay?.(video.currentTime)).catch(() => {});
      return;
    }

    video.pause();
    onPause?.(video.currentTime);
  };

  const seekToClientX = (clientX: number) => {
    const video = videoRef.current;
    const progressBar = progressBarRef.current;

    if (!video?.duration || !progressBar) return;

    const rect = progressBar.getBoundingClientRect();
    const percent = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    const nextTime = percent * video.duration;

    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    setProgress(percent);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isSeekingRef.current) return;
    seekToClientX(event.clientX);
  };

  const stopSeeking = (event: React.PointerEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    isSeekingRef.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);

    if (video) {
      onSeek?.(video.currentTime);
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    isSeekingRef.current = true;
    seekToClientX(event.clientX);
    setShowControls(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current as FullscreenElement | null;
    const video = videoRef.current as FullscreenVideo | null;
    const fullscreenDocument = document as FullscreenDocument;

    if (!el) return;

    try {
      if (
        document.fullscreenElement ||
        fullscreenDocument.webkitFullscreenElement
      ) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
          return;
        }

        if (fullscreenDocument.webkitExitFullscreen) {
          await fullscreenDocument.webkitExitFullscreen();
        }
        return;
      }

      if (el.requestFullscreen) {
        await el.requestFullscreen();
        return;
      }

      if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        return;
      }

      video?.webkitEnterFullscreen?.();
    } catch (error) {
      console.error("fullscreen error", error);
    }
  };

  // =========================
  // 📱 TAP TOGGLE CONTROLS
  // =========================
  const handleTap = () => {
    setShowControls(true);
  };

  // =========================
  // ⏳ AUTOHIDE (solo desktop)
  // =========================
  const handleMouseMove = () => {
    if (window.innerWidth < 768) return; // 🔥 disable mobile

    setShowControls(true);

    if (hideTimeout.current) {
      clearTimeout(hideTimeout.current);
    }
    hideTimeout.current = setTimeout(() => {
      setShowControls(false);
    }, 2500);
  };

  // =========================
  // 🔤 SUBS
  // =========================
  useEffect(() => {
    if (!trackRef.current || !videoRef.current) return;

    const track = trackRef.current;
    const video = videoRef.current;

    if (!selectedSubtitleUrl) return;

    Array.from(video.textTracks).forEach((textTrack) => {
      textTrack.mode = "disabled";
    });

    const enableTrack = () => {
      try {
        track.track.mode = "showing";
      } catch (error) {
        console.error("subtitle track enable error", error);
      }
    };

    track.addEventListener("load", enableTrack);
    enableTrack();

    return () => {
      track.removeEventListener("load", enableTrack);
      Array.from(video.textTracks).forEach((textTrack) => {
        textTrack.mode = "disabled";
      });
    };
  }, [selectedSubtitleUrl]);

  // =========================
  // UI
  // =========================
  return (
    <div
      ref={containerRef}
      className="fixed inset-0 bg-black z-50"
      onMouseMove={handleMouseMove}
      onClick={handleTap}
    >
      {/* VIDEO */}
      <video
        ref={videoRef}
        autoPlay={autoPlay}
        muted={muted}
        playsInline
        className="w-full h-full object-contain"
      >
        {selectedSubtitleUrl && (
          <track
            key={selectedSubtitleUrl} // 🔥 fuerza re-render REAL
            ref={trackRef}
            src={normalizeSubtitleUrl(selectedSubtitleUrl)}
            kind="subtitles"
            srcLang={getTrackLangCode(selectedSubtitle?.lang || "")}
            label={getLangLabel(selectedSubtitle?.lang || "Subtitles")}
            default
          />
        )}
      </video>

      {/* 🔊 UNMUTE BUTTON */}
      {muted && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleUnmute();
          }}
          className="absolute bottom-24 left-1/2 -translate-x-1/2 bg-white/20 backdrop-blur px-4 py-2 rounded-full text-white text-sm"
        >
          Tap to unmute 🔊
        </button>
      )}

      {/* CONTROLS */}
      <div
        className={`absolute inset-0 transition ${
          showControls ? "opacity-100" : "opacity-0"
        }`}
      >
        {/* PROGRESS */}
        <div
          ref={progressBarRef}
          className="absolute bottom-16 left-4 right-4 h-2 bg-white/30 rounded-full"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopSeeking}
          onPointerCancel={stopSeeking}
          style={{ touchAction: "none" }}
        >
          <div
            className="h-full bg-white rounded-full"
            style={{ width: `${progress * 100}%` }}
          />
        </div>

        {/* BOTTOM BAR */}
        <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-4">
            <button onClick={togglePlay}>
              {playing ? <Pause size={26} /> : <Play size={26} />}
            </button>

            <span className="text-xs">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-4">
            {/* VOLUME */}
            <button onClick={handleUnmute}>
              {muted ? <VolumeX size={22} /> : <Volume2 size={22} />}
            </button>

            {/* FULLSCREEN */}
            <button onClick={toggleFullscreen}>
              {isFullscreen ? <Minimize size={22} /> : <Maximize size={22} />}
            </button>

            {/* SUBS */}
            <div className="w-40" onClick={(e) => e.stopPropagation()}>
              <Select
                value={selectedSubtitleUrl || "__off__"}
                onValueChange={(value) => {
                  if (value === "__off__") {
                    setSelectedSubtitleUrl(null);
                    onSubtitleChange?.(null);
                    return;
                  }

                  const subtitle = subtitles.find((item) => item.url === value);
                  setSelectedSubtitleUrl(value);
                  onSubtitleChange?.(subtitle || null);
                }}
              >
                <SelectTrigger className="h-9 rounded-full bg-black/60 px-3">
                  <div className="flex items-center gap-2 truncate">
                    <Languages size={18} />
                    <SelectValue placeholder="Subtítulos" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__off__">Off</SelectItem>
                  {subtitles.map((subtitle, index) => (
                    <SelectItem key={`${subtitle.url}-${index}`} value={subtitle.url}>
                      {getLangLabel(subtitle.lang)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

Player.displayName = "Player";

export default Player;
