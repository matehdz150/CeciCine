"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Hls, { type Level } from "hls.js";
import {
  ArrowLeft,
  Check,
  Gauge,
  Languages,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Airplay,
  Settings,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LoadingDots } from "@/app/components/LoadingDots";
import { ShortcutsOverlay } from "./components/ShortcutsOverlay";

// =========================================================
// Utilidades
// =========================================================

/** 2:07:45 pasando la hora, 7:45 si no. Antes daba "127:45". */
function formatTime(seconds: number) {
  if (!seconds || !Number.isFinite(seconds)) return "0:00";

  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;

  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);

  return h > 0
    ? `${h}:${mm}:${String(s).padStart(2, "0")}`
    : `${mm}:${String(s).padStart(2, "0")}`;
}

function getLangLabel(lang: string) {
  const normalized = (lang || "").toLowerCase();

  if (normalized.includes("es")) return "Español";
  if (normalized.includes("en")) return "Inglés";

  return lang?.toUpperCase() || "Desconocido";
}

function getTrackLangCode(lang: string) {
  const normalized = lang.toLowerCase();

  if (normalized.includes("es")) return "es";
  if (normalized.includes("en")) return "en";

  return "und";
}

function normalizeSubtitleUrl(url: string) {
  if (url.startsWith("/api/subtitle")) return url;
  return `/api/subtitle?url=${encodeURIComponent(url)}`;
}

type SubtitleItem = { url: string; lang: string; label?: string };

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

/**
 * Reproducir en otra pantalla.
 *
 * Safari (iPhone, iPad, Mac) lo expone con las APIs `webkit*` de AirPlay; el
 * resto de navegadores con la Remote Playback API estandar. Ninguna de las dos
 * viene en los tipos de TypeScript, asi que se declaran aqui.
 */
type RemoteVideo = HTMLVideoElement & {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
  remote?: {
    watchAvailability: (cb: (available: boolean) => void) => Promise<number>;
    cancelWatchAvailability: (id?: number) => Promise<void>;
    prompt: () => Promise<void>;
  };
};

// Segundos reproducidos antes de contar el titulo como "visto".
const WATCHED_THRESHOLD_SECONDS = 30;
const SKIP_SECONDS = 10;
const HIDE_DELAY_MS = 2800;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const VOLUME_KEY = "ceci:volume";
const SUBTITLE_LANG_KEY = "ceci:subtitleLang";
/** Prefijo del ajuste de sincronia guardado por titulo. */
const SUBTITLE_OFFSET_PREFIX = "ceci:subOffset:";
/** Paso del ajuste de sincronia. Los de OpenSubtitles suelen ir desfasados. */
const SUBTITLE_STEP = 0.5;

// =========================================================
// Player
// =========================================================

export default function Player({
  src,
  subtitles = [],
  onWatched,
  onBack,
  title,
  onEnded,
  nextLabel,
  onNext,
  syncKey,
}: {
  src: string;
  subtitles?: SubtitleItem[];
  /** Se llama una vez, cuando el titulo lleva suficiente tiempo reproducido. */
  onWatched?: () => void;
  /**
   * Salir del player. Va dentro de la capa de controles: el player es
   * `fixed inset-0 z-50`, asi que cualquier boton por fuera queda tapado.
   */
  onBack?: () => void;
  /** Se muestra junto al boton de volver, para saber que estas viendo. */
  title?: string;
  /** Se llama cuando el video termina. */
  onEnded?: () => void;
  /** Texto del siguiente episodio; si falta, no se ofrece continuar. */
  nextLabel?: string;
  onNext?: () => void;
  /**
   * Identidad del titulo (p. ej. "movie:603"). Con ella, el ajuste de
   * sincronia se guarda y se restaura: acomodas los subtitulos una vez y
   * queda para la proxima.
   */
  syncKey?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLTrackElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const isSeekingRef = useRef(false);
  const hideTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef(0);
  /** URLs que ya fallaron: no volver a caer en ellas al reintentar. */
  const failedSubtitles = useRef(new Set<string>());

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true); // arranca en silencio por autoplay
  const [volume, setVolume] = useState(1);
  const [buffering, setBuffering] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  const [levels, setLevels] = useState<Level[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1);
  const [autoLevel, setAutoLevel] = useState(true);
  const [speed, setSpeed] = useState(1);

  const [selectedSubtitleUrl, setSelectedSubtitleUrl] = useState<string | null>(
    null,
  );
  const [openMenu, setOpenMenu] = useState<null | "quality" | "subs" | "speed">(
    null,
  );
  // Desfase en segundos: positivo = los subtitulos aparecen mas tarde.
  const [subtitleOffset, setSubtitleOffset] = useState(0);
  /** Hay una tele o Apple TV a la que mandar la reproduccion. */
  const [remoteAvailable, setRemoteAvailable] = useState(false);
  /** La reproduccion ya esta saliendo en esa otra pantalla. */
  const [remoteConnected, setRemoteConnected] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);

  const selectedSubtitle = subtitles.find((s) => s.url === selectedSubtitleUrl);
  const progress = duration > 0 ? currentTime / duration : 0;

  /** Aviso breve al centro: sin esto los atajos no dan ninguna señal. */
  const flash = useCallback((message: string) => {
    setToast(message);
    if (toastTimeout.current) clearTimeout(toastTimeout.current);
    toastTimeout.current = setTimeout(() => setToast(null), 900);
  }, []);

  // El ajuste de sincronia se restaura por titulo: acomodarlo una vez basta.
  useEffect(() => {
    if (!syncKey) return;

    try {
      const saved = Number(localStorage.getItem(SUBTITLE_OFFSET_PREFIX + syncKey));
      if (saved && Number.isFinite(saved)) setSubtitleOffset(saved);
    } catch {
      // Storage bloqueado: arranca en 0, como siempre.
    }
  }, [syncKey]);

  useEffect(() => {
    if (!syncKey) return;

    try {
      if (subtitleOffset === 0) {
        localStorage.removeItem(SUBTITLE_OFFSET_PREFIX + syncKey);
      } else {
        localStorage.setItem(
          SUBTITLE_OFFSET_PREFIX + syncKey,
          String(subtitleOffset),
        );
      }
    } catch {
      // idem
    }
  }, [subtitleOffset, syncKey]);

  // =========================================================
  // HLS
  // =========================================================
  useEffect(() => {
    if (!videoRef.current) return;
    const video = videoRef.current;

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        // Buffer mas generoso que el default (30s): cada segmento pesa varios
        // MB y vamos detras de un proxy, asi conviene amortiguar los baches.
        maxBufferLength: 60,
        backBufferLength: 30,
      });

      hlsRef.current = hls;
      setEnded(false);
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        setLevels(data.levels || []);
        setCurrentLevel(hls.currentLevel);
        video.muted = true;
        video.play().catch(() => {});
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
        setCurrentLevel(data.level);
        setAutoLevel(hls.autoLevelEnabled);
      });

      // hls.js NO se recupera solo de los errores fatales. Sin esto, cualquier
      // bache de red dejaba el video congelado en negro para siempre.
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;

        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            console.warn("hls: error de red, reintentando", data.details);
            hls.startLoad();
            break;
          case Hls.ErrorTypes.MEDIA_ERROR:
            console.warn("hls: error de media, recuperando", data.details);
            hls.recoverMediaError();
            break;
          default:
            console.error("hls: error irrecuperable", data.details);
            hls.destroy();
        }
      });

      return () => {
        hlsRef.current = null;
        hls.destroy();
      };
    }

    video.src = src;
  }, [src]);

  // =========================================================
  // Estado del video
  // =========================================================
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onTime = () => {
      if (!isSeekingRef.current) setCurrentTime(video.currentTime);

      // Fin del rango bufereado que contiene el punto actual: es lo que le
      // dice al usuario si va a alcanzar a seguir o se va a trabar.
      const ranges = video.buffered;
      for (let i = 0; i < ranges.length; i++) {
        if (ranges.start(i) <= video.currentTime && video.currentTime <= ranges.end(i)) {
          setBuffered(ranges.end(i));
          break;
        }
      }
    };

    const onMeta = () => setDuration(video.duration || 0);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onWaiting = () => setBuffering(true);
    const onPlaying = () => setBuffering(false);
    const onVolume = () => {
      setMuted(video.muted);
      setVolume(video.volume);
    };
    const onRate = () => setSpeed(video.playbackRate);
    const onEnd = () => {
      setEnded(true);
      onEnded?.();
    };

    video.addEventListener("timeupdate", onTime);
    video.addEventListener("progress", onTime);
    video.addEventListener("loadedmetadata", onMeta);
    video.addEventListener("durationchange", onMeta);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("playing", onPlaying);
    video.addEventListener("canplay", onPlaying);
    video.addEventListener("volumechange", onVolume);
    video.addEventListener("ratechange", onRate);
    video.addEventListener("ended", onEnd);

    return () => {
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("progress", onTime);
      video.removeEventListener("loadedmetadata", onMeta);
      video.removeEventListener("durationchange", onMeta);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("canplay", onPlaying);
      video.removeEventListener("volumechange", onVolume);
      video.removeEventListener("ratechange", onRate);
      video.removeEventListener("ended", onEnd);
    };
  }, [onEnded]);

  // Volumen recordado entre sesiones.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VOLUME_KEY);
      if (saved !== null && videoRef.current) {
        videoRef.current.volume = Math.min(Math.max(Number(saved), 0), 1);
      }
    } catch {
      // Storage bloqueado: se queda con el volumen por defecto.
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onWatchedCheck = () => {
      if (!onWatched) return;
      if (video.currentTime < WATCHED_THRESHOLD_SECONDS) return;
      onWatched();
      video.removeEventListener("timeupdate", onWatchedCheck);
    };

    video.addEventListener("timeupdate", onWatchedCheck);
    return () => video.removeEventListener("timeupdate", onWatchedCheck);
  }, [onWatched]);

  useEffect(() => {
    const fsDoc = document as FullscreenDocument;

    const onChange = () =>
      setIsFullscreen(
        Boolean(document.fullscreenElement || fsDoc.webkitFullscreenElement),
      );

    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);

    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  // =========================================================
  // Acciones
  // =========================================================
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      video.play().catch(() => {});
      flash("Reproduciendo");
    } else {
      video.pause();
      flash("Pausa");
    }
  }, [flash]);

  const skip = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video?.duration) return;

      video.currentTime = Math.min(
        Math.max(video.currentTime + delta, 0),
        video.duration,
      );
      setCurrentTime(video.currentTime);
      flash(delta > 0 ? `+${delta} s` : `${delta} s`);
    },
    [flash],
  );

  const changeVolume = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;

      const next = Math.min(Math.max(video.volume + delta, 0), 1);
      video.volume = next;
      // Subir el volumen desde cero implica querer oir.
      if (next > 0) video.muted = false;

      try {
        localStorage.setItem(VOLUME_KEY, String(next));
      } catch {
        // idem
      }

      flash(`Volumen ${Math.round(next * 100)} %`);
    },
    [flash],
  );

  /** Alterna de verdad: antes este boton solo sabia quitar el silencio. */
  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    const next = !video.muted;
    video.muted = next;

    // Si estaba en cero, dale volumen audible al desmutear.
    if (!next && video.volume === 0) video.volume = 1;

    flash(next ? "Silenciado" : "Sonido activado");
  }, [flash]);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current as FullscreenElement | null;
    const video = videoRef.current as FullscreenVideo | null;
    const fsDoc = document as FullscreenDocument;

    if (!el) return;

    try {
      if (document.fullscreenElement || fsDoc.webkitFullscreenElement) {
        if (document.exitFullscreen) return void (await document.exitFullscreen());
        if (fsDoc.webkitExitFullscreen) return void (await fsDoc.webkitExitFullscreen());
        return;
      }

      if (el.requestFullscreen) return void (await el.requestFullscreen());
      if (el.webkitRequestFullscreen) return void (await el.webkitRequestFullscreen());

      // iPhone no permite fullscreen de un div: solo del <video>.
      video?.webkitEnterFullscreen?.();
    } catch (error) {
      console.error("fullscreen error", error);
    }
  }, []);

  /** Abre el selector de pantallas del sistema (AirPlay o Cast). */
  const showRemotePicker = useCallback(() => {
    const video = videoRef.current as RemoteVideo | null;
    if (!video) return;

    if (typeof video.webkitShowPlaybackTargetPicker === "function") {
      video.webkitShowPlaybackTargetPicker();
      return;
    }

    video.remote?.prompt().catch(() => {
      // El usuario cerro el selector sin elegir: no es un error.
    });
  }, []);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
      }
    } catch {
      flash("Picture in picture no disponible");
    }
  }, [flash]);

  const chooseSubtitle = useCallback((url: string | null, lang?: string) => {
    setSelectedSubtitleUrl(url);
    // Desfase por pista: el de la anterior no aplica a la nueva.
    setSubtitleOffset(0);
    setOpenMenu(null);

    try {
      if (url && lang) localStorage.setItem(SUBTITLE_LANG_KEY, getTrackLangCode(lang));
      else if (!url) localStorage.removeItem(SUBTITLE_LANG_KEY);
    } catch {
      // idem
    }
  }, []);

  const nudgeSubtitles = useCallback(
    (delta: number) => {
      if (!selectedSubtitleUrl) {
        flash("Sin subtítulos activos");
        return;
      }

      setSubtitleOffset((prev) => {
        const next = Math.round((prev + delta) * 10) / 10;
        flash(
          next === 0
            ? "Subtítulos sincronizados"
            : `Subtítulos ${next > 0 ? "+" : ""}${next.toFixed(1)} s`,
        );
        return next;
      });
    },
    [flash, selectedSubtitleUrl],
  );

  const cycleSubtitles = useCallback(() => {
    if (subtitles.length === 0) {
      flash("Sin subtítulos");
      return;
    }

    const index = subtitles.findIndex((s) => s.url === selectedSubtitleUrl);

    // Desde apagado, el primer C activa el idioma recordado (la pelicula ya
    // no arranca con subtitulos preseleccionados). Despues cicla normal.
    let next: SubtitleItem | null = null;

    if (index === -1) {
      let preferred: string | null = null;
      try {
        preferred = localStorage.getItem(SUBTITLE_LANG_KEY);
      } catch {
        // Storage bloqueado: cae al primero.
      }

      next =
        (preferred &&
          subtitles.find((s) => getTrackLangCode(s.lang) === preferred)) ||
        subtitles[0];
    } else if (index + 1 < subtitles.length) {
      next = subtitles[index + 1];
    }

    chooseSubtitle(next?.url ?? null, next?.lang);
    flash(next ? `Subtítulos: ${getLangLabel(next.lang)}` : "Subtítulos apagados");
  }, [chooseSubtitle, flash, selectedSubtitleUrl, subtitles]);

  const changeSpeed = useCallback(
    (value: number) => {
      const video = videoRef.current;
      if (!video) return;

      video.playbackRate = value;
      setSpeed(value);
      setOpenMenu(null);
      flash(`Velocidad ${value}×`);
    },
    [flash],
  );

  const selectLevel = useCallback((level: number) => {
    setOpenMenu(null);

    const hls = hlsRef.current;
    if (!hls) return;

    hls.currentLevel = level;
    hls.loadLevel = level;
    setCurrentLevel(level);
    setAutoLevel(level === -1);
  }, []);

  const seekToRatio = useCallback((ratio: number) => {
    const video = videoRef.current;
    if (!video?.duration) return;

    const clamped = Math.min(Math.max(ratio, 0), 1);
    video.currentTime = clamped * video.duration;
    setCurrentTime(video.currentTime);
  }, []);

  // =========================================================
  // Auto-ocultado
  // =========================================================
  const revealControls = useCallback(() => {
    setShowControls(true);

    if (hideTimeout.current) clearTimeout(hideTimeout.current);

    // Con un menu abierto o en pausa, ocultar seria molesto.
    if (openMenu || showHelp) return;

    hideTimeout.current = setTimeout(() => {
      if (!videoRef.current?.paused) setShowControls(false);
    }, HIDE_DELAY_MS);
  }, [openMenu, showHelp]);

  useEffect(() => {
    revealControls();
    return () => {
      if (hideTimeout.current) clearTimeout(hideTimeout.current);
    };
  }, [revealControls]);

  // =========================================================
  // Teclado
  // =========================================================
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // No secuestrar el teclado si el foco esta en un campo de texto.
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;

      const key = e.key;
      let handled = true;

      switch (key) {
        case " ":
        case "k":
        case "K":
          togglePlay();
          break;
        case "ArrowLeft":
        case "j":
        case "J":
          skip(-SKIP_SECONDS);
          break;
        case "ArrowRight":
        case "l":
        case "L":
          skip(SKIP_SECONDS);
          break;
        case "ArrowUp":
          changeVolume(0.05);
          break;
        case "ArrowDown":
          changeVolume(-0.05);
          break;
        case "m":
        case "M":
          toggleMute();
          break;
        case "f":
        case "F":
          void toggleFullscreen();
          break;
        case "c":
        case "C":
          cycleSubtitles();
          break;
        case "p":
        case "P":
          void togglePip();
          break;
        case "Escape":
          if (showHelp) setShowHelp(false);
          else if (openMenu) setOpenMenu(null);
          else if (!document.fullscreenElement && onBack) onBack();
          else handled = false;
          break;
        case "?":
          setShowHelp((prev) => !prev);
          break;
        case "g":
        case "G":
          nudgeSubtitles(-SUBTITLE_STEP);
          break;
        case "h":
        case "H":
          nudgeSubtitles(SUBTITLE_STEP);
          break;
        case "<":
        case ",": {
          const i = Math.max(SPEEDS.indexOf(speed) - 1, 0);
          changeSpeed(SPEEDS[i]);
          break;
        }
        case ">":
        case ".": {
          const i = Math.min(SPEEDS.indexOf(speed) + 1, SPEEDS.length - 1);
          changeSpeed(SPEEDS[i]);
          break;
        }
        default:
          if (/^[0-9]$/.test(key)) {
            seekToRatio(Number(key) / 10);
            flash(`${Number(key) * 10} %`);
          } else {
            handled = false;
          }
      }

      if (handled) {
        // Sin esto, Espacio hace scroll y las flechas mueven la pagina.
        e.preventDefault();
        revealControls();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    changeSpeed,
    changeVolume,
    cycleSubtitles,
    flash,
    nudgeSubtitles,
    onBack,
    openMenu,
    revealControls,
    seekToRatio,
    showHelp,
    skip,
    speed,
    toggleFullscreen,
    toggleMute,
    togglePip,
    togglePlay,
  ]);

  // =========================================================
  // Barra de progreso
  // =========================================================
  const ratioFromClientX = (clientX: number) => {
    const bar = progressBarRef.current;
    if (!bar) return 0;

    const rect = bar.getBoundingClientRect();
    return Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
  };

  const onBarPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    isSeekingRef.current = true;
    setCurrentTime(ratioFromClientX(e.clientX) * duration);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onBarPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = ratioFromClientX(e.clientX);
    setHoverRatio(ratio);

    // Mientras se arrastra solo se mueve la aguja; el salto real va al soltar,
    // para no pedir mil segmentos distintos durante el arrastre.
    if (isSeekingRef.current) setCurrentTime(ratio * duration);
  };

  const onBarPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSeekingRef.current) {
      seekToRatio(ratioFromClientX(e.clientX));
      isSeekingRef.current = false;
    }
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  // =========================================================
  // Reproducir en la tele
  // =========================================================
  useEffect(() => {
    const video = videoRef.current as RemoteVideo | null;
    if (!video) return;

    // --- Safari: AirPlay ---
    if (typeof video.webkitShowPlaybackTargetPicker === "function") {
      const onAvailability = (e: Event) => {
        // "available" en cuanto hay un Apple TV o una tele compatible en la
        // red. Sin esto el boton saldria siempre, incluso sin nada a que
        // mandar, que es peor que no tenerlo.
        const availability = (e as Event & { availability?: string }).availability;
        setRemoteAvailable(availability === "available");
      };

      const onWireless = () => {
        setRemoteConnected(Boolean(video.webkitCurrentPlaybackTargetIsWireless));
      };

      video.addEventListener(
        "webkitplaybacktargetavailabilitychanged",
        onAvailability,
      );
      video.addEventListener(
        "webkitcurrentplaybacktargetiswirelesschanged",
        onWireless,
      );

      return () => {
        video.removeEventListener(
          "webkitplaybacktargetavailabilitychanged",
          onAvailability,
        );
        video.removeEventListener(
          "webkitcurrentplaybacktargetiswirelesschanged",
          onWireless,
        );
      };
    }

    // --- Chrome y demas: Remote Playback API ---
    const remote = video.remote;
    if (!remote?.watchAvailability) return;

    let cancelled = false;
    let watchId: number | undefined;

    remote
      .watchAvailability((available) => {
        if (!cancelled) setRemoteAvailable(available);
      })
      .then((id) => {
        watchId = id;
        // Si el efecto se limpio mientras se registraba, cancelar ya.
        if (cancelled) remote.cancelWatchAvailability(watchId).catch(() => {});
      })
      .catch(() => {
        // Algunos navegadores lo rechazan sin gesto del usuario: sin boton.
      });

    return () => {
      cancelled = true;
      if (watchId !== undefined) {
        remote.cancelWatchAvailability(watchId).catch(() => {});
      }
    };
  }, [src]);

  // =========================================================
  // Toque en movil
  // =========================================================
  /**
   * Se engancha a `pointerup`, no a `click`.
   *
   * iOS Safari no despacha `click` de forma fiable sobre un `<div>` que no es
   * interactivo por naturaleza. Comprobado en un iPhone 16 Pro: con el video
   * andando, tocar la pantalla no hacia absolutamente nada — no habia forma de
   * pausar, buscar ni salir sin usar el boton de atras del navegador. Los
   * eventos de puntero si llegan siempre.
   */
  const onSurfaceClick = (e: React.PointerEvent) => {
    if (openMenu) {
      setOpenMenu(null);
      return;
    }

    const now = Date.now();
    const isDoubleTap = now - lastTapRef.current < 300;
    lastTapRef.current = now;

    if (isDoubleTap) {
      // Doble toque: adelanta o retrocede segun el lado de la pantalla.
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const isLeft = e.clientX - rect.left < rect.width / 2;
      skip(isLeft ? -SKIP_SECONDS : SKIP_SECONDS);
      return;
    }

    if (showControls) setShowControls(false);
    else revealControls();
  };

  // La pelicula arranca sin subtitulos. Antes se preseleccionaba el idioma
  // recordado en cuanto cargaba el video, y esa carrera (track montado
  // mientras HLS aun se acomoda, proxy a medio responder) era la receta del
  // "no aparece nada". El idioma se sigue recordando: la tecla C activa el
  // preferido directo, sin pasar por el menu.

  // =========================================================
  // Subtitulos
  // =========================================================
  useEffect(() => {
    if (!trackRef.current || !videoRef.current) return;

    const track = trackRef.current;
    const video = videoRef.current;

    if (!selectedSubtitleUrl) return;

    Array.from(video.textTracks).forEach((t) => (t.mode = "disabled"));

    /**
     * ¿Este subtitulo es del corte que estamos viendo?
     *
     * El ultimo dialogo tiene que caer cerca del final. Medido en archivos
     * reales: el "Interstellar" de 41 min era un documental del Discovery, y
     * el "Godfather part1" de 94 min era el CD1 de un rip partido en dos.
     * Aqui sale gratis — el archivo ya se bajo para pintarlo — y se compara
     * contra la duracion real del stream, no contra el dato de TMDB.
     */
    const durationLooksWrong = () => {
      const cues = track.track.cues;
      if (!cues || cues.length === 0) return false;

      // `Number.isFinite` y no `!video.duration`: HLS reporta Infinity hasta
      // que termina de leer el manifiesto, e Infinity es un valor "verdadero".
      // Con el, ultimo/Infinity daba 0, quedaba debajo del minimo y se
      // rechazaban TODOS los subtitulos uno por uno hasta quedarse sin
      // ninguno. En la duda no se descarta nada.
      if (!Number.isFinite(video.duration) || video.duration <= 0) return false;

      const last = cues[cues.length - 1].startTime;
      const ratio = last / video.duration;

      // Rango sacado de medir archivos reales, no de intuicion. Los buenos
      // cayeron entre 95.3% y 100.9% (el ultimo dialogo va antes de los
      // creditos). Los malos: 79%, 73%, 53.9% (CD1 de un rip partido), 24.3%
      // (un documental sobre la pelicula) y 168% (la trilogia entera en un
      // archivo). 0.82 los separa con holgura por los dos lados.
      return ratio < 0.82 || ratio > 1.15;
    };

    const enable = () => {
      if (durationLooksWrong()) {
        // Se trata igual que un fallo de carga: el onError de abajo salta al
        // siguiente candidato.
        track.dispatchEvent(new Event("error"));
        return;
      }

      try {
        track.track.mode = "showing";

        // Chrome: si el track termina de cargar con el video ya andando, la
        // lista de cues activas no se recalcula hasta una pausa o un seek —
        // los subtitulos "no aparecian" hasta darle pausa y play. Este
        // micro-seek imperceptible fuerza el recalculo.
        if (video.readyState >= 2 && !video.seeking) {
          video.currentTime = video.currentTime + 0.001;
        }
      } catch (error) {
        console.error("subtitle track enable error", error);
      }
    };

    // Un subtitulo puede no servir por dos motivos: no cargo (OpenSubtitles
    // 403ea de vez en cuando) o es de otro corte. En los dos casos, pedirle al
    // usuario que "pruebe otro" es hacerle a mano algo que el player puede
    // resolver solo: se salta al siguiente del mismo idioma.
    const onError = () => {
      failedSubtitles.current.add(selectedSubtitleUrl);

      const fallback = subtitles.find(
        (s) =>
          !failedSubtitles.current.has(s.url) &&
          getTrackLangCode(s.lang) ===
            getTrackLangCode(selectedSubtitle?.lang || ""),
      );

      if (fallback) {
        flash(`Cambiando a ${fallback.label || getLangLabel(fallback.lang)}`);
        setSelectedSubtitleUrl(fallback.url);
        return;
      }

      // El mensaje viejo decia "no hay subtitulos para este titulo", que es
      // falso y confunde: los hay, listados y todo, lo que fallo fue bajarlos.
      flash(
        subtitles.length > 0
          ? "No se pudieron cargar los subtítulos, intenta más tarde"
          : "Este título no tiene subtítulos",
      );
      setSelectedSubtitleUrl(null);
    };

    track.addEventListener("load", enable);
    track.addEventListener("error", onError);

    // Si el archivo ya esta cargado (readyState 2 = LOADED) el evento load no
    // volvera a disparar: activar de una vez.
    if (track.readyState === 2) enable();
    else track.track.mode = "hidden"; // arranca la descarga sin mostrar nada

    return () => {
      track.removeEventListener("load", enable);
      track.removeEventListener("error", onError);
      Array.from(video.textTracks).forEach((t) => (t.mode = "disabled"));
    };
  }, [selectedSubtitleUrl, flash, subtitles, selectedSubtitle?.lang]);

  // =========================================================
  // Sincronia de subtitulos
  // =========================================================
  useEffect(() => {
    const track = trackRef.current?.track;
    if (!track) return;

    // Se guardan los tiempos originales una sola vez: aplicar el desfase sobre
    // los ya desplazados iria acumulando el error en cada ajuste.
    const apply = () => {
      const cues = track.cues;
      if (!cues) return;

      for (let i = 0; i < cues.length; i++) {
        const cue = cues[i] as VTTCue & { _baseStart?: number; _baseEnd?: number };

        if (cue._baseStart === undefined) {
          cue._baseStart = cue.startTime;
          cue._baseEnd = cue.endTime;
        }

        cue.startTime = Math.max(cue._baseStart + subtitleOffset, 0);
        cue.endTime = Math.max(cue._baseEnd! + subtitleOffset, 0.1);
      }
    };

    apply();

    // Las cues llegan despues de que el archivo carga.
    const el = trackRef.current;
    el?.addEventListener("load", apply);
    return () => el?.removeEventListener("load", apply);
  }, [subtitleOffset, selectedSubtitleUrl]);

  // =========================================================
  // UI
  // =========================================================
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const hoverTime = hoverRatio !== null ? hoverRatio * duration : null;

  const menuButton = (
    key: "quality" | "subs" | "speed",
    label: string,
    icon: React.ReactNode,
  ) => (
    <button
      onClick={(e) => {
        e.stopPropagation();
        setOpenMenu((prev) => (prev === key ? null : key));
      }}
      aria-label={label}
      aria-expanded={openMenu === key}
      className={`rounded-lg p-1.5 transition hover:bg-white/15 ${
        openMenu === key ? "bg-white/15 text-white" : "text-white/80"
      }`}
    >
      {icon}
    </button>
  );

  return (
    <div
      ref={containerRef}
      // `svh` y no `inset-0` ni `dvh`.
      //
      // En iOS Safari un elemento fixed se mide contra el viewport completo,
      // que incluye lo que tapa la barra del navegador. Medido en un iPhone 16
      // Pro: el contenedor se extendia ~200 px por debajo de esa barra, justo
      // donde vive la barra de controles. Tocar la pantalla parecia "no hacer
      // nada" — los controles estaban ahi, fuera de la vista.
      //
      // `dvh` tampoco basta: en la practica Safari lo resolvio al viewport
      // grande y quedaban ~140 px de sobra. `svh` es el viewport MAS PEQUENO
      // (con la barra visible), asi que los controles caen dentro de la
      // pantalla pase lo que pase con la barra.
      className={`fixed inset-x-0 top-0 z-50 h-[100svh] bg-black ${
        showControls ? "" : "cursor-none"
      }`}
      onMouseMove={revealControls}
      onPointerUp={onSurfaceClick}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        // Sin este atributo iOS no ofrece AirPlay para el video, por mas que
        // haya un Apple TV enfrente. No viene en los tipos de React.
        {...{ "x-webkit-airplay": "allow" }}
        className="h-full w-full object-contain"
      >
        {selectedSubtitleUrl && (
          <track
            key={selectedSubtitleUrl}
            ref={trackRef}
            src={normalizeSubtitleUrl(selectedSubtitleUrl)}
            kind="subtitles"
            srcLang={getTrackLangCode(selectedSubtitle?.lang || "")}
            label={getLangLabel(selectedSubtitle?.lang || "Subtítulos")}
            // Sin `default`: el modo lo maneja el efecto de arriba, y dejar
            // que el navegador tambien lo maneje era pelear por el control.
          />
        )}
      </video>

      {/* Cargando. Mientras se ve en la tele el video local queda en negro a
          proposito, asi que un indicador de carga ahi solo confundiria. */}
      {buffering && !remoteConnected && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <LoadingDots size="lg" label="Cargando video" className="text-white/70" />
        </div>
      )}

      {/* En la tele: sin esto el telefono se queda en negro y parece roto. */}
      {remoteConnected && (
        <div className="animate-fade-in pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <Airplay size={40} className="text-amber-400" strokeWidth={1.6} />
          <p className="text-base font-medium text-white">
            Reproduciendo en la tele
          </p>
          <p className="text-sm text-white/45">
            Los controles de aquí siguen funcionando
          </p>
        </div>
      )}

      {/* Aviso de accion (atajos) */}
      {toast && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="animate-pop rounded-xl bg-black/70 px-5 py-2.5 text-sm font-medium text-white backdrop-blur">
            {toast}
          </span>
        </div>
      )}

      {/* Play grande al pausar */}
      {!playing && !buffering && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="animate-pop flex h-20 w-20 items-center justify-center rounded-full bg-black/50 backdrop-blur">
            <Play size={34} className="ml-1 text-white" fill="currentColor" />
          </span>
        </div>
      )}

      {/* Sonido silenciado: aviso hasta que el usuario decida */}
      {muted && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleMute();
          }}
          className="animate-fade-in absolute top-1/2 left-1/2 z-20 flex -translate-x-1/2 translate-y-16 items-center gap-2 rounded-full bg-white/15 px-4 py-2.5 text-sm text-white backdrop-blur transition hover:bg-white/25"
        >
          <VolumeX size={16} />
          Toca para activar el sonido
        </button>
      )}

      {showHelp && <ShortcutsOverlay onClose={() => setShowHelp(false)} />}

      {/* CONTROLES */}
      <div
        className={`absolute inset-0 transition-opacity duration-200 ${
          // Oculto tambien significa no clickeable: si no, los botones
          // invisibles siguen interceptando taps.
          showControls ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        {/* Barra superior */}
        <div
          className="absolute inset-x-0 top-0 flex items-center gap-3 bg-gradient-to-b from-black/85 via-black/40 to-transparent pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-4 pl-[max(1rem,env(safe-area-inset-left))]"
          // Sin esto, tocar "Volver" tambien cerraria los controles.
          onPointerUp={(e) => e.stopPropagation()}
        >
          {onBack && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onBack();
              }}
              aria-label="Volver"
              className="flex shrink-0 items-center gap-2 rounded-full bg-black/50 px-3.5 py-2 text-sm text-white backdrop-blur transition hover:bg-black/75 active:scale-95"
            >
              <ArrowLeft size={18} />
              Volver
            </button>
          )}

          {title && (
            <span className="line-clamp-1 text-sm font-medium text-white/90">
              {title}
            </span>
          )}

          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowHelp(true);
            }}
            aria-label="Atajos de teclado"
            title="Atajos de teclado"
            className="ml-auto hidden shrink-0 rounded-lg px-2 py-1 font-mono text-sm text-white/50 transition hover:bg-white/10 hover:text-white md:block"
          >
            ?
          </button>
        </div>

        {/* Barra inferior */}
        <div
          // El padding respeta el indicador de inicio y, en horizontal, el
          // notch: sin esto los controles quedan debajo del hardware.
          className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent pt-10 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]"
          onClick={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          {/* Progreso: el contenedor es alto para poder agarrarlo, la linea es fina. */}
          <div
            ref={progressBarRef}
            className="group relative -mx-1 cursor-pointer px-1 py-2.5"
            onPointerDown={onBarPointerDown}
            onPointerMove={onBarPointerMove}
            onPointerUp={onBarPointerUp}
            onPointerCancel={onBarPointerUp}
            onPointerLeave={() => setHoverRatio(null)}
            style={{ touchAction: "none" }}
            role="slider"
            aria-label="Progreso"
            aria-valuemin={0}
            aria-valuemax={Math.floor(duration)}
            aria-valuenow={Math.floor(currentTime)}
            tabIndex={0}
          >
            <div className="relative h-1 w-full rounded-full bg-white/25 transition-all group-hover:h-1.5">
              {/* Bufereado */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-white/30"
                style={{
                  width: `${duration > 0 ? Math.min((buffered / duration) * 100, 100) : 0}%`,
                }}
              />
              {/* Reproducido */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-amber-400"
                style={{ width: `${progress * 100}%` }}
              />
              {/* Aguja */}
              <span
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 opacity-0 transition group-hover:opacity-100"
                style={{ left: `${progress * 100}%` }}
              />
            </div>

            {/* Vista previa del tiempo al pasar el mouse */}
            {hoverTime !== null && (
              <span
                className="pointer-events-none absolute bottom-7 -translate-x-1/2 rounded-md bg-black/85 px-2 py-1 text-[11px] text-white tabular-nums"
                style={{ left: `${(hoverRatio ?? 0) * 100}%` }}
              >
                {formatTime(hoverTime)}
              </span>
            )}
          </div>

          {/* Botones */}
          <div className="mt-1 flex items-center gap-1 text-white sm:gap-2">
            <button
              onClick={togglePlay}
              aria-label={playing ? "Pausar" : "Reproducir"}
              className="rounded-lg p-1.5 transition hover:bg-white/15"
            >
              {playing ? <Pause size={24} /> : <Play size={24} fill="currentColor" />}
            </button>

            <button
              onClick={() => skip(-SKIP_SECONDS)}
              aria-label="Retroceder 10 segundos"
              className="hidden rounded-lg p-1.5 transition hover:bg-white/15 sm:block"
            >
              <RotateCcw size={20} />
            </button>

            <button
              onClick={() => skip(SKIP_SECONDS)}
              aria-label="Avanzar 10 segundos"
              className="hidden rounded-lg p-1.5 transition hover:bg-white/15 sm:block"
            >
              <RotateCw size={20} />
            </button>

            {/* Siguiente episodio. El player recibia `nextLabel` y `onNext`
                desde hacia rato pero nunca los dibujaba: la unica forma de
                cambiar de episodio era esperar a que terminara o salirse. */}
            {onNext && (
              <button
                onClick={onNext}
                aria-label={nextLabel ? `Siguiente: ${nextLabel}` : "Siguiente episodio"}
                title={nextLabel}
                className="rounded-lg p-1.5 transition hover:bg-white/15"
              >
                <SkipForward size={20} />
              </button>
            )}

            {/* Volumen: el deslizador aparece al acercarse. */}
            <div className="group/vol flex items-center">
              <button
                onClick={toggleMute}
                aria-label={muted ? "Activar sonido" : "Silenciar"}
                className="rounded-lg p-1.5 transition hover:bg-white/15"
              >
                <VolumeIcon size={20} />
              </button>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const video = videoRef.current;
                  if (!video) return;
                  const next = Number(e.target.value);
                  video.volume = next;
                  video.muted = next === 0;
                  try {
                    localStorage.setItem(VOLUME_KEY, String(next));
                  } catch {
                    // idem
                  }
                }}
                aria-label="Volumen"
                className="ml-1 hidden h-1 w-0 cursor-pointer appearance-none rounded-full bg-white/30 transition-all outline-none group-hover/vol:w-20 sm:block [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
              />
            </div>

            <span className="ml-1 text-[12px] tabular-nums text-white/80 sm:text-[13px]">
              {formatTime(currentTime)}
              <span className="text-white/40"> / {formatTime(duration)}</span>
            </span>

            <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
              {/* Velocidad */}
              <div className="relative">
                {menuButton(
                  "speed",
                  "Velocidad",
                  <span className="flex items-center gap-1">
                    <Gauge size={19} />
                    {speed !== 1 && (
                      <span className="text-[11px] font-medium">{speed}×</span>
                    )}
                  </span>,
                )}

                {openMenu === "speed" && (
                  <div className="animate-rise absolute right-0 bottom-11 w-32 overflow-hidden rounded-xl border border-white/10 bg-black/95 py-1 shadow-2xl shadow-black/60">
                    {SPEEDS.map((value) => (
                      <button
                        key={value}
                        onClick={() => changeSpeed(value)}
                        className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-white/10"
                      >
                        {value === 1 ? "Normal" : `${value}×`}
                        {speed === value && <Check size={14} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Calidad: solo si el master trajo varias variantes. */}
              {levels.length > 1 && (
                <div className="relative">
                  {menuButton("quality", "Calidad", <Settings size={19} />)}

                  {openMenu === "quality" && (
                    <div className="animate-rise absolute right-0 bottom-11 w-40 overflow-hidden rounded-xl border border-white/10 bg-black/95 py-1 shadow-2xl shadow-black/60">
                      <button
                        onClick={() => selectLevel(-1)}
                        className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-white/10"
                      >
                        <span>
                          Auto
                          {autoLevel && currentLevel >= 0 && levels[currentLevel] && (
                            <span className="ml-1 text-white/40">
                              {levels[currentLevel].height}p
                            </span>
                          )}
                        </span>
                        {autoLevel && <Check size={14} />}
                      </button>

                      {levels
                        .map((level, index) => ({ level, index }))
                        .sort((a, b) => b.level.height - a.level.height)
                        .map(({ level, index }) => (
                          <button
                            key={index}
                            onClick={() => selectLevel(index)}
                            className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-white/10"
                          >
                            {level.height}p
                            {!autoLevel && currentLevel === index && (
                              <Check size={14} />
                            )}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* Subtitulos */}
              <div className="relative">
                {menuButton(
                  "subs",
                  "Subtítulos",
                  <Languages
                    size={19}
                    className={selectedSubtitleUrl ? "text-amber-400" : undefined}
                  />,
                )}

                {openMenu === "subs" && (
                  <div className="animate-rise absolute right-0 bottom-11 max-h-64 w-48 overflow-y-auto rounded-xl border border-white/10 bg-black/95 py-1 shadow-2xl shadow-black/60">
                    <button
                      onClick={() => chooseSubtitle(null)}
                      className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-white/10"
                    >
                      Desactivados
                      {!selectedSubtitleUrl && <Check size={14} />}
                    </button>

                    {subtitles.length === 0 && (
                      <p className="px-3 py-2 text-[12px] text-white/35">
                        No hay subtítulos
                      </p>
                    )}

                    {subtitles.map((s, i) => (
                      <button
                        key={i}
                        onClick={() => chooseSubtitle(s.url, s.lang)}
                        className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-white/10"
                      >
                        <span className="flex min-w-0 flex-col items-start">
                          {getLangLabel(s.lang)}
                          {/* El release distingue dos opciones del mismo
                              idioma: si una no cuadra, la otra deja de ser
                              una loteria. */}
                          {s.label && (
                            <span className="max-w-[180px] truncate text-[10.5px] text-white/40">
                              {s.label}
                            </span>
                          )}
                        </span>
                        {selectedSubtitleUrl === s.url && <Check size={14} />}
                      </button>
                    ))}

                    {/* Sincronia: los subtitulos de OpenSubtitles suelen ir
                        desfasados respecto al corte del video. */}
                    {selectedSubtitleUrl && (
                      <div className="mt-1 border-t border-white/10 px-3 py-2.5">
                        <p className="mb-2 text-[11px] text-white/40">
                          Sincronía
                        </p>
                        <div className="flex items-center justify-between gap-2">
                          <button
                            onClick={() => nudgeSubtitles(-SUBTITLE_STEP)}
                            aria-label="Adelantar subtítulos medio segundo"
                            className="rounded-md bg-white/10 px-2.5 py-1 text-sm hover:bg-white/20"
                          >
                            −
                          </button>
                          <span className="text-[12px] tabular-nums text-white/70">
                            {subtitleOffset > 0 ? "+" : ""}
                            {subtitleOffset.toFixed(1)} s
                          </span>
                          <button
                            onClick={() => nudgeSubtitles(SUBTITLE_STEP)}
                            aria-label="Retrasar subtítulos medio segundo"
                            className="rounded-md bg-white/10 px-2.5 py-1 text-sm hover:bg-white/20"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Solo aparece si de verdad hay una pantalla disponible. */}
              {remoteAvailable && (
                <button
                  onClick={showRemotePicker}
                  aria-label="Reproducir en la tele"
                  title="Reproducir en la tele"
                  className={`rounded-lg p-1.5 transition hover:bg-white/15 ${
                    remoteConnected ? "text-amber-400" : "text-white/80"
                  }`}
                >
                  <Airplay size={19} />
                </button>
              )}

              <button
                onClick={togglePip}
                aria-label="Picture in picture"
                className="hidden rounded-lg p-1.5 text-white/80 transition hover:bg-white/15 sm:block"
              >
                <PictureInPicture2 size={19} />
              </button>

              <button
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
                className="rounded-lg p-1.5 transition hover:bg-white/15"
              >
                {isFullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
