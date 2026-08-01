import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
import { Server } from "socket.io";

const PORT = Number(process.env.PORT || 3010);
const TABLE_NAME = process.env.WATCH_ROOMS_TABLE || "watchRooms";
const DEFAULT_TTL_SECONDS = Number(
  process.env.WATCH_ROOM_TTL_SECONDS || 6 * 60 * 60,
);
const ACTIVITY_TTL_SECONDS = Number(
  process.env.WATCH_ROOM_ACTIVITY_TTL_SECONDS || 2 * 60 * 60,
);
const ENDED_TTL_SECONDS = Number(
  process.env.WATCH_ROOM_ENDED_TTL_SECONDS || 60 * 60,
);
const SYNC_INTERVAL_MS = 10_000;

const dynamo = DynamoDBDocumentClient.from(
  new DynamoDBClient({
    region: process.env.AWS_REGION || "us-east-1",
  }),
  {
    marshallOptions: {
      removeUndefinedValues: true,
    },
  },
);

const rooms = new Map();
const persistQueues = new Map();

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

function calculateCurrentTime(room, now = Date.now()) {
  if (!room.isPlaying) return room.currentTime;

  return Math.max(
    0,
    room.currentTime + (now - room.lastUpdatedAt) / 1000,
  );
}

function serializeRoom(room) {
  const serializedAt = Date.now();

  return {
    roomId: room.roomId,
    tmdbId: room.tmdbId,
    currentTime: calculateCurrentTime(room, serializedAt),
    isPlaying: room.isPlaying,
    activeSubtitle: room.activeSubtitle,
    lastUpdatedAt: serializedAt,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    expiresAt: room.expiresAt,
    hostId: room.hostId,
    users: [...room.users.values()],
    userCount: room.users.size,
  };
}

function toDynamoItem(room) {
  return {
    roomId: room.roomId,
    tmdbId: room.tmdbId,
    currentTime: room.currentTime,
    isPlaying: room.isPlaying,
    activeSubtitle: room.activeSubtitle,
    lastUpdatedAt: room.lastUpdatedAt,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    expiresAt: room.expiresAt,
    hostId: room.hostId,
  };
}

function fromDynamoItem(item) {
  return {
    ...item,
    activeSubtitle: item.activeSubtitle || null,
    hostId: item.hostId || null,
    users: new Map(),
  };
}

function queuePersist(room) {
  const previous = persistQueues.get(room.roomId) || Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() =>
      dynamo.send(
        new PutCommand({
          TableName: TABLE_NAME,
          Item: toDynamoItem(room),
        }),
      ),
    )
    .catch((error) => {
      console.error("watch room persistence failed", room.roomId, error);
    })
    .finally(() => {
      if (persistQueues.get(room.roomId) === next) {
        persistQueues.delete(room.roomId);
      }
    });

  persistQueues.set(room.roomId, next);
  return next;
}

async function loadRoom(roomId) {
  const cached = rooms.get(roomId);

  if (cached) {
    if (cached.expiresAt <= nowSeconds()) {
      rooms.delete(roomId);
      return null;
    }

    return cached;
  }

  const response = await dynamo.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { roomId },
      ConsistentRead: true,
    }),
  );

  if (!response.Item || response.Item.expiresAt <= nowSeconds()) {
    return null;
  }

  const room = fromDynamoItem(response.Item);
  rooms.set(roomId, room);
  return room;
}

async function createRoom({ tmdbId, durationSeconds, hostId }) {
  const now = Date.now();
  const duration = Number(durationSeconds);
  const ttlSeconds =
    Number.isFinite(duration) && duration > 0
      ? Math.ceil(duration) + 2 * 60 * 60
      : DEFAULT_TTL_SECONDS;

  const room = {
    roomId: randomUUID().replaceAll("-", "").slice(0, 12),
    tmdbId: String(tmdbId),
    currentTime: 0,
    isPlaying: false,
    activeSubtitle: null,
    lastUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
    expiresAt: nowSeconds() + ttlSeconds,
    hostId: hostId || null,
    users: new Map(),
  };

  await dynamo.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: toDynamoItem(room),
      ConditionExpression: "attribute_not_exists(roomId)",
    }),
  );

  rooms.set(room.roomId, room);
  return room;
}

function applyPlaybackState(room, payload, isPlaying) {
  const now = Date.now();
  const currentTime = Number(payload.currentTime);

  room.currentTime = Number.isFinite(currentTime)
    ? Math.max(0, currentTime)
    : calculateCurrentTime(room, now);
  room.isPlaying = isPlaying;
  room.lastUpdatedAt = now;
  room.updatedAt = now;
  room.expiresAt = Math.max(
    room.expiresAt,
    nowSeconds() + ACTIVITY_TTL_SECONDS,
  );
}

function getJoinedRoom(socket, payload) {
  const roomId = payload?.roomId || socket.data.roomId;
  const room = roomId ? rooms.get(roomId) : null;

  if (!room || socket.data.roomId !== roomId) {
    return null;
  }

  return room;
}

function roomChannel(roomId) {
  return `watch-room:${roomId}`;
}

function listActiveRooms() {
  const now = nowSeconds();

  return [...rooms.values()]
    .filter((room) => room.expiresAt > now && room.users.size > 0)
    .map((room) => ({
      roomId: room.roomId,
      tmdbId: room.tmdbId,
      isPlaying: room.isPlaying,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      userCount: room.users.size,
    }))
    .sort((a, b) => b.userCount - a.userCount || b.updatedAt - a.updatedAt);
}

function notifyActiveRoomsChanged(io) {
  io.emit("rooms:changed");
}

function leaveCurrentRoom(io, socket) {
  const roomId = socket.data.roomId;
  if (!roomId) return;

  const room = rooms.get(roomId);
  socket.leave(roomChannel(roomId));
  socket.data.roomId = null;

  if (!room) return;

  room.users.delete(socket.id);
  io.to(roomChannel(roomId)).emit("room:user-left", {
    userId: socket.data.userId,
    users: [...room.users.values()],
    userCount: room.users.size,
  });
  notifyActiveRoomsChanged(io);
}

const httpServer = createServer(async (req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.url === "/ready") {
    try {
      await dynamo.send(
        new GetCommand({
          TableName: TABLE_NAME,
          Key: { roomId: "__watch_room_readiness__" },
          ConsistentRead: false,
        }),
      );
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ready: true }));
    } catch (error) {
      console.error("watch room readiness failed", error);
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ready: false }));
    }
    return;
  }

  res.writeHead(404);
  res.end();
});

const io = new Server(httpServer, {
  path: "/socket.io",
  cors: {
    origin: true,
    credentials: true,
  },
});

io.on("connection", (socket) => {
  socket.data.userId =
    typeof socket.handshake.auth?.userId === "string"
      ? socket.handshake.auth.userId.slice(0, 100)
      : randomUUID();

  socket.on("room:create", async (payload, acknowledge = () => {}) => {
    try {
      if (!payload?.tmdbId) {
        acknowledge({ success: false, error: "missing tmdbId" });
        return;
      }

      const room = await createRoom({
        tmdbId: payload.tmdbId,
        durationSeconds: payload.durationSeconds,
        hostId: socket.data.userId,
      });

      acknowledge({
        success: true,
        room: serializeRoom(room),
      });
      socket.emit("room:created", serializeRoom(room));
    } catch (error) {
      console.error("room:create failed", error);
      acknowledge({ success: false, error: "failed to create room" });
    }
  });

  socket.on("room:list", (acknowledge = () => {}) => {
    acknowledge({
      success: true,
      rooms: listActiveRooms(),
    });
  });

  socket.on("room:join", async (payload, acknowledge = () => {}) => {
    try {
      const roomId = String(payload?.roomId || "");
      const tmdbId = String(payload?.tmdbId || "");
      const room = await loadRoom(roomId);

      if (!room || room.tmdbId !== tmdbId) {
        acknowledge({ success: false, error: "room unavailable" });
        return;
      }

      leaveCurrentRoom(io, socket);
      socket.data.roomId = roomId;
      room.users.set(socket.id, socket.data.userId);
      socket.join(roomChannel(roomId));

      const state = serializeRoom(room);
      acknowledge({ success: true, room: state });
      socket.emit("room:state", state);
      socket.to(roomChannel(roomId)).emit("room:user-joined", {
        userId: socket.data.userId,
        users: state.users,
        userCount: state.userCount,
      });
      notifyActiveRoomsChanged(io);
    } catch (error) {
      console.error("room:join failed", error);
      acknowledge({ success: false, error: "failed to join room" });
    }
  });

  socket.on("player:play", (payload) => {
    const room = getJoinedRoom(socket, payload);
    if (!room) return;

    applyPlaybackState(room, payload, true);
    queuePersist(room);
    io.to(roomChannel(room.roomId)).emit("player:sync-play", {
      currentTime: calculateCurrentTime(room),
      lastUpdatedAt: room.lastUpdatedAt,
    });
  });

  socket.on("player:pause", (payload) => {
    const room = getJoinedRoom(socket, payload);
    if (!room) return;

    applyPlaybackState(room, payload, false);
    queuePersist(room);
    io.to(roomChannel(room.roomId)).emit("player:sync-pause", {
      currentTime: room.currentTime,
      lastUpdatedAt: room.lastUpdatedAt,
    });
  });

  socket.on("player:seek", (payload) => {
    const room = getJoinedRoom(socket, payload);
    if (!room) return;

    applyPlaybackState(room, payload, room.isPlaying);
    queuePersist(room);
    io.to(roomChannel(room.roomId)).emit("player:sync-seek", {
      currentTime: room.currentTime,
      isPlaying: room.isPlaying,
      lastUpdatedAt: room.lastUpdatedAt,
    });
  });

  socket.on("player:subtitle-change", (payload) => {
    const room = getJoinedRoom(socket, payload);
    if (!room) return;

    const now = Date.now();
    room.activeSubtitle = payload.activeSubtitle || null;
    room.updatedAt = now;
    room.expiresAt = Math.max(
      room.expiresAt,
      nowSeconds() + ACTIVITY_TTL_SECONDS,
    );
    queuePersist(room);
    io.to(roomChannel(room.roomId)).emit("player:sync-subtitle-change", {
      activeSubtitle: room.activeSubtitle,
    });
  });

  socket.on("player:ended", (payload) => {
    const room = getJoinedRoom(socket, payload);
    if (!room) return;

    const now = Date.now();
    room.currentTime = Math.max(0, Number(payload.currentTime) || 0);
    room.isPlaying = false;
    room.lastUpdatedAt = now;
    room.updatedAt = now;
    room.expiresAt = nowSeconds() + ENDED_TTL_SECONDS;
    queuePersist(room);
    io.to(roomChannel(room.roomId)).emit("player:sync-pause", {
      currentTime: room.currentTime,
      lastUpdatedAt: room.lastUpdatedAt,
    });
  });

  socket.on("room:leave", () => {
    leaveCurrentRoom(io, socket);
  });

  socket.on("disconnect", () => {
    leaveCurrentRoom(io, socket);
  });
});

setInterval(() => {
  const now = nowSeconds();

  for (const [roomId, room] of rooms.entries()) {
    if (room.expiresAt <= now) {
      io.to(roomChannel(roomId)).emit("room:unavailable");
      io.in(roomChannel(roomId)).socketsLeave(roomChannel(roomId));
      rooms.delete(roomId);
      notifyActiveRoomsChanged(io);
    }
  }
}, 60_000).unref();

setInterval(() => {
  for (const room of rooms.values()) {
    if (room.isPlaying && room.users.size > 0) {
      io.to(roomChannel(room.roomId)).emit("room:state", serializeRoom(room));
    }
  }
}, SYNC_INTERVAL_MS).unref();

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`watch room service running on ${PORT}`);
});

function shutdown() {
  io.close(() => process.exit(0));

  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
