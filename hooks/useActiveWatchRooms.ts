"use client";

import { io, type Socket } from "socket.io-client";
import { useEffect, useState } from "react";

export type ActiveWatchRoom = {
  roomId: string;
  tmdbId: string;
  isPlaying: boolean;
  createdAt: number;
  updatedAt: number;
  userCount: number;
};

type RoomListResponse =
  | {
      success: true;
      rooms: ActiveWatchRoom[];
    }
  | {
      success: false;
      error: string;
    };

export function useActiveWatchRooms() {
  const [rooms, setRooms] = useState<ActiveWatchRoom[]>([]);

  useEffect(() => {
    const configuredUrl = process.env.NEXT_PUBLIC_WATCH_ROOM_URL?.trim();
    const socket: Socket = io(configuredUrl || undefined, {
      path: "/socket.io",
      transports: ["websocket", "polling"],
    });

    const loadRooms = () => {
      socket.emit("room:list", (response: RoomListResponse) => {
        if (response.success) {
          setRooms(response.rooms);
        }
      });
    };

    socket.on("connect", loadRooms);
    socket.on("rooms:changed", loadRooms);

    const interval = window.setInterval(loadRooms, 15_000);

    return () => {
      window.clearInterval(interval);
      socket.disconnect();
    };
  }, []);

  return rooms;
}
