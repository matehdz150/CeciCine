export type WatchRoomSubtitle = {
  url: string;
  lang: string;
};

export type WatchRoomState = {
  roomId: string;
  tmdbId: string;
  currentTime: number;
  isPlaying: boolean;
  activeSubtitle: WatchRoomSubtitle | null;
  lastUpdatedAt: number;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
  hostId: string | null;
  users: string[];
  userCount: number;
};

export type WatchRoomAck =
  | {
      success: true;
      room: WatchRoomState;
    }
  | {
      success: false;
      error: string;
    };
