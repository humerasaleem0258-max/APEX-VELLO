import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_TRACK_IDS = new Set([
  'solara', 'kurogane', 'redstone', 'nordring', 'ardenne',
  'obsidian', 'monaco_bay', 'shibuya_dock', 'sahara_ridge', 'valkyrie_pass',
  'kyoto_maple', 'etna_loop', 'amalfi_cliff', 'metro_circuit', 'mojave_speed',
  'matterhorn', 'silver_pines', 'cinder_bay', 'canyon_apex', 'aurora_ice', 'shizuoka_fuji',
]);
type TrackId = string;

interface CarUpgrades {
  engine: number;
  turbo: number;
  tires: number;
  brakes: number;
  suspension: number;
  nitro: number;
}

interface PlayerEntry {
  id: string;
  name: string;
  color: string;
  accentColor: string;
  wingStyle: 'lip' | 'gt' | 'timeAttack';
  rimStyle: 'turbine' | 'mesh' | 'fiveSpoke';
  underglowHex: string | null;
  ready: boolean;
  isHost: boolean;
  upgrades: CarUpgrades;
  ws: WebSocket;
  lastTelemetryAt: number;
}

interface Room {
  code: string;
  trackId: TrackId;
  laps: number;
  status: 'lobby' | 'countdown' | 'racing' | 'finished';
  hostId: string;
  players: Map<string, PlayerEntry>;
  createdAt: number;
}

const rooms = new Map<string, Room>();
const socketMeta = new WeakMap<WebSocket, { roomCode: string; playerId: string }>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function serializeRoom(room: Room) {
  return {
    code: room.code,
    trackId: room.trackId,
    laps: room.laps,
    status: room.status,
    hostId: room.hostId,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      accentColor: p.accentColor,
      wingStyle: p.wingStyle,
      rimStyle: p.rimStyle,
      underglowHex: p.underglowHex,
      ready: p.ready,
      isHost: p.isHost,
      upgrades: p.upgrades,
    })),
  };
}

function broadcast(room: Room, payload: unknown, excludeId?: string) {
  const text = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (player.id === excludeId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(text);
    }
  }
}

function sanitizeTrack(raw: unknown): TrackId {
  if (typeof raw === 'string' && VALID_TRACK_IDS.has(raw)) return raw;
  return 'solara';
}

function sanitizeString(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function leaveCurrentRoom(ws: WebSocket) {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const room = rooms.get(meta.roomCode);
  if (!room) return;
  room.players.delete(meta.playerId);

  if (room.players.size === 0) {
    rooms.delete(meta.roomCode);
    return;
  }

  if (room.hostId === meta.playerId) {
    const nextHost = room.players.values().next().value;
    if (nextHost) {
      nextHost.isHost = true;
      room.hostId = nextHost.id;
    }
  }

  broadcast(room, { type: 'room:state', room: serializeRoom(room) });
  broadcast(room, { type: 'player:left', playerId: meta.playerId });
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const openRooms = Array.from(rooms.values())
      .filter((r) => r.status === 'lobby' && r.players.size < 6)
      .map((r) => ({
        code: r.code,
        trackId: r.trackId,
        players: r.players.size,
        maxPlayers: 6,
      }));
    res.json({ rooms: openRooms });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const playerId = `p-${Math.random().toString(36).slice(2, 10)}`;

    ws.send(JSON.stringify({ type: 'welcome', playerId }));

    ws.on('message', (data) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;

      if (type === 'room:create') {
        leaveCurrentRoom(ws);
        const code = generateRoomCode();
        const trackId = sanitizeTrack(msg.trackId);
        const profile = (msg.profile ?? {}) as Record<string, unknown>;
        const entry: PlayerEntry = {
          id: playerId,
          name: sanitizeString(profile.name, 'DRIVER', 16),
          color: sanitizeString(profile.color, '#d92626', 12),
          accentColor: sanitizeString(profile.accentColor, '#f5f7fa', 12),
          wingStyle: profile.wingStyle === 'lip' || profile.wingStyle === 'timeAttack' ? profile.wingStyle : 'gt',
          rimStyle: profile.rimStyle === 'mesh' || profile.rimStyle === 'turbine' ? profile.rimStyle : 'fiveSpoke',
          underglowHex: typeof profile.underglowHex === 'string' ? profile.underglowHex.slice(0, 12) : null,
          ready: true,
          isHost: true,
          upgrades: (profile.upgrades as CarUpgrades) || {
            engine: 1,
            turbo: 1,
            tires: 1,
            brakes: 1,
            suspension: 1,
            nitro: 1,
          },
          ws,
          lastTelemetryAt: 0,
        };
        const room: Room = {
          code,
          trackId,
          laps: 3,
          status: 'lobby',
          hostId: playerId,
          players: new Map([[playerId, entry]]),
          createdAt: Date.now(),
        };
        rooms.set(code, room);
        socketMeta.set(ws, { roomCode: code, playerId });
        ws.send(JSON.stringify({ type: 'room:joined', room: serializeRoom(room), selfId: playerId }));
        return;
      }

      if (type === 'room:join') {
        const code = sanitizeString(msg.code, '', 8).toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          ws.send(JSON.stringify({ type: 'error', message: `Room "${code}" not found.` }));
          return;
        }
        if (room.players.size >= 6) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room is full (max 6 drivers).' }));
          return;
        }
        if (room.status !== 'lobby') {
          ws.send(JSON.stringify({ type: 'error', message: 'Race already in progress.' }));
          return;
        }
        leaveCurrentRoom(ws);
        const profile = (msg.profile ?? {}) as Record<string, unknown>;
        const entry: PlayerEntry = {
          id: playerId,
          name: sanitizeString(profile.name, 'RIVAL', 16),
          color: sanitizeString(profile.color, '#1d56d8', 12),
          accentColor: sanitizeString(profile.accentColor, '#f5f7fa', 12),
          wingStyle: profile.wingStyle === 'lip' || profile.wingStyle === 'timeAttack' ? profile.wingStyle : 'gt',
          rimStyle: profile.rimStyle === 'mesh' || profile.rimStyle === 'turbine' ? profile.rimStyle : 'fiveSpoke',
          underglowHex: typeof profile.underglowHex === 'string' ? profile.underglowHex.slice(0, 12) : null,
          ready: false,
          isHost: false,
          upgrades: (profile.upgrades as CarUpgrades) || {
            engine: 1,
            turbo: 1,
            tires: 1,
            brakes: 1,
            suspension: 1,
            nitro: 1,
          },
          ws,
          lastTelemetryAt: 0,
        };
        room.players.set(playerId, entry);
        socketMeta.set(ws, { roomCode: code, playerId });
        ws.send(JSON.stringify({ type: 'room:joined', room: serializeRoom(room), selfId: playerId }));
        broadcast(room, { type: 'room:state', room: serializeRoom(room) }, playerId);
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(ws);
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const player = room.players.get(meta.playerId);
      if (!player) return;

      if (type === 'player:ready') {
        player.ready = Boolean(msg.ready);
        broadcast(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:track') {
        if (room.hostId !== player.id || room.status !== 'lobby') return;
        room.trackId = sanitizeTrack(msg.trackId);
        broadcast(room, { type: 'room:state', room: serializeRoom(room) });
        return;
      }

      if (type === 'race:start') {
        if (room.hostId !== player.id) return;
        room.status = 'racing';
        broadcast(room, {
          type: 'race:started',
          trackId: room.trackId,
          laps: room.laps,
          startTs: Date.now() + 500,
          room: serializeRoom(room),
        });
        return;
      }

      if (type === 'car:telemetry') {
        const now = Date.now();
        if (now - player.lastTelemetryAt < 35) return; // clamp max ~28 Hz
        player.lastTelemetryAt = now;
        const d = (msg.data ?? {}) as Record<string, unknown>;
        broadcast(
          room,
          {
            type: 'car:telemetry',
            data: {
              id: player.id,
              x: Number(d.x) || 0,
              y: Number(d.y) || 0,
              z: Number(d.z) || 0,
              vx: Number(d.vx) || 0,
              vz: Number(d.vz) || 0,
              heading: Number(d.heading) || 0,
              steerAngle: Number(d.steerAngle) || 0,
              speed: Number(d.speed) || 0,
              pitch: Number(d.pitch) || 0,
              roll: Number(d.roll) || 0,
              isNitroActive: Boolean(d.isNitroActive),
              isDrifting: Boolean(d.isDrifting),
              lap: Number(d.lap) || 1,
              totalProgress: Number(d.totalProgress) || 0,
              finished: Boolean(d.finished),
              finishTime: Number(d.finishTime) || 0,
              bestLap: Number(d.bestLap) || 0,
              topSpeedReached: Number(d.topSpeedReached) || 0,
              ts: now,
            },
          },
          player.id,
        );
        return;
      }

      if (type === 'race:resetLobby' && room.hostId === player.id) {
        room.status = 'lobby';
        broadcast(room, { type: 'room:state', room: serializeRoom(room) });
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws);
    });
  });

  // Periodic stale room cleanup
  setInterval(() => {
    const cutoff = Date.now() - 1000 * 60 * 60 * 2;
    for (const [code, room] of rooms.entries()) {
      if (room.players.size === 0 || room.createdAt < cutoff) {
        rooms.delete(code);
      }
    }
  }, 60_000);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`APEX VELO server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
