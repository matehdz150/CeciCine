"use client";

import type { PlayerHandle, SubtitleItem } from "@/app/player";
import type { WatchRoomAck, WatchRoomState } from "@/lib/watchRoom";
import { io, type Socket } from "socket.io-client";
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

type UseWatchRoomOptions = {
  roomId: string | null;
  tmdbId: string;
  playerRef: RefObject<PlayerHandle | null>;
};

type ConnectionState = "connecting" | "connected" | "disconnected";

function getUserId() {
  const storageKey = "watch-room-user-id";

  try {
    const existing = window.sessionStorage.getItem(storageKey);

    if (existing) return existing;
  } catch {}

  const next =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `guest-${Date.now().toString(36)}-${Math.random()
          .toString(36)
          .slice(2, 12)}`;

  try {
    window.sessionStorage.setItem(storageKey, next);
  } catch {}

  return next;
}

function calculateRoomTime(room: WatchRoomState) {
  if (!room.isPlaying) return room.currentTime;

  return (
    room.currentTime + Math.max(0, Date.now() - room.lastUpdatedAt) / 1000
  );
}

export function useWatchRoom({
  roomId,
  tmdbId,
  playerRef,
}: UseWatchRoomOptions) {
  const socketRef = useRef<Socket | null>(null);
  const latestRoomRef = useRef<WatchRoomState | null>(null);
  const joinedRoomRef = useRef<string | null>(null);
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("connecting");
  const [room, setRoom] = useState<WatchRoomState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applyRoomState = useCallback(
    (nextRoom: WatchRoomState) => {
      latestRoomRef.current = nextRoom;
      setRoom(nextRoom);

      const player = playerRef.current;
      if (!player) return;

      player.setSubtitle(nextRoom.activeSubtitle);

      const targetTime = calculateRoomTime(nextRoom);
      if (nextRoom.isPlaying) {
        player.playAt(targetTime);
      } else {
        player.pauseAt(targetTime);
      }
    },
    [playerRef],
  );

  const syncPlayer = useCallback(() => {
    if (latestRoomRef.current) {
      applyRoomState(latestRoomRef.current);
    }
  }, [applyRoomState]);

  useEffect(() => {
    const configuredUrl = process.env.NEXT_PUBLIC_WATCH_ROOM_URL?.trim();
    const socket = io(configuredUrl || undefined, {
      path: "/socket.io",
      transports: ["websocket", "polling"],
      auth: {
        userId: getUserId(),
      },
    });

    socketRef.current = socket;

    const handleConnect = () => {
      setConnectionState("connected");
      setError(null);
    };
    const handleDisconnect = () => {
      setConnectionState("disconnected");
      joinedRoomRef.current = null;
      setRoom(null);
    };
    const handleConnectError = () => {
      setConnectionState("disconnected");
      setError("No se pudo conectar al servicio de Watch Room");
    };
    const handleRoomState = (nextRoom: WatchRoomState) => {
      applyRoomState(nextRoom);
    };
    const handleSyncPlay = (payload: {
      currentTime: number;
      lastUpdatedAt: number;
    }) => {
      const current = latestRoomRef.current;
      if (!current) return;

      applyRoomState({
        ...current,
        currentTime: payload.currentTime,
        isPlaying: true,
        lastUpdatedAt: payload.lastUpdatedAt,
      });
    };
    const handleSyncPause = (payload: {
      currentTime: number;
      lastUpdatedAt: number;
    }) => {
      const current = latestRoomRef.current;
      if (!current) return;

      applyRoomState({
        ...current,
        currentTime: payload.currentTime,
        isPlaying: false,
        lastUpdatedAt: payload.lastUpdatedAt,
      });
    };
    const handleSyncSeek = (payload: {
      currentTime: number;
      isPlaying: boolean;
      lastUpdatedAt: number;
    }) => {
      const current = latestRoomRef.current;
      if (!current) return;

      applyRoomState({
        ...current,
        ...payload,
      });
    };
    const handleSyncSubtitle = (payload: {
      activeSubtitle: SubtitleItem | null;
    }) => {
      const current = latestRoomRef.current;
      if (!current) return;

      applyRoomState({
        ...current,
        activeSubtitle: payload.activeSubtitle,
      });
    };
    const handleUsersChanged = (payload: {
      users: string[];
      userCount: number;
    }) => {
      const current = latestRoomRef.current;
      if (!current) return;

      const next = {
        ...current,
        users: payload.users,
        userCount: payload.userCount,
      };
      latestRoomRef.current = next;
      setRoom(next);
    };
    const handleUnavailable = () => {
      joinedRoomRef.current = null;
      latestRoomRef.current = null;
      setRoom(null);
      setError("Este Watch Room ya no está disponible");
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("room:state", handleRoomState);
    socket.on("player:sync-play", handleSyncPlay);
    socket.on("player:sync-pause", handleSyncPause);
    socket.on("player:sync-seek", handleSyncSeek);
    socket.on("player:sync-subtitle-change", handleSyncSubtitle);
    socket.on("room:user-joined", handleUsersChanged);
    socket.on("room:user-left", handleUsersChanged);
    socket.on("room:unavailable", handleUnavailable);

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyRoomState]);

  useEffect(() => {
    const socket = socketRef.current;

    if (!socket?.connected || !roomId) return;

    let cancelled = false;

    socket.emit(
      "room:join",
      { roomId, tmdbId },
      (response: WatchRoomAck) => {
        if (cancelled) return;

        if (!response.success) {
          setError(response.error);
          return;
        }

        joinedRoomRef.current = roomId;
        setError(null);
        applyRoomState(response.room);
      },
    );

    return () => {
      cancelled = true;
      socket.emit("room:leave");
      joinedRoomRef.current = null;
    };
  }, [applyRoomState, connectionState, roomId, tmdbId]);

  const createRoom = useCallback(
    (durationSeconds?: number) =>
      new Promise<WatchRoomState>((resolve, reject) => {
        const socket = socketRef.current;

        if (!socket?.connected) {
          reject(new Error("Watch Room no está conectado"));
          return;
        }

        const timeout = window.setTimeout(() => {
          reject(new Error("Tiempo de espera agotado al crear el room"));
        }, 8_000);

        socket.emit(
          "room:create",
          { tmdbId, durationSeconds },
          (response: WatchRoomAck) => {
            window.clearTimeout(timeout);

            if (!response.success) {
              reject(new Error(response.error));
              return;
            }

            resolve(response.room);
          },
        );
      }),
    [tmdbId],
  );

  const leaveRoom = useCallback(() => {
    socketRef.current?.emit("room:leave");
    joinedRoomRef.current = null;
    latestRoomRef.current = null;
    setRoom(null);
    setError(null);
  }, []);

  const emitPlayerEvent = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      if (!roomId || joinedRoomRef.current !== roomId) return;
      socketRef.current?.emit(event, { roomId, ...payload });
    },
    [roomId],
  );

  const onPlayerPlay = useCallback(
    (currentTime: number) =>
      emitPlayerEvent("player:play", { currentTime }),
    [emitPlayerEvent],
  );
  const onPlayerPause = useCallback(
    (currentTime: number) =>
      emitPlayerEvent("player:pause", { currentTime }),
    [emitPlayerEvent],
  );
  const onPlayerSeek = useCallback(
    (currentTime: number) =>
      emitPlayerEvent("player:seek", { currentTime }),
    [emitPlayerEvent],
  );
  const onPlayerSubtitleChange = useCallback(
    (activeSubtitle: SubtitleItem | null) =>
      emitPlayerEvent("player:subtitle-change", { activeSubtitle }),
    [emitPlayerEvent],
  );
  const onPlayerEnded = useCallback(
    (currentTime: number) =>
      emitPlayerEvent("player:ended", { currentTime }),
    [emitPlayerEvent],
  );

  return {
    room,
    error,
    connectionState,
    createRoom,
    leaveRoom,
    syncPlayer,
    onPlayerPlay,
    onPlayerPause,
    onPlayerSeek,
    onPlayerSubtitleChange,
    onPlayerEnded,
  };
}
