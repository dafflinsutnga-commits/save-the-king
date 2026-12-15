import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { GameSimulation, PlayerInput } from './src/game/simulation.ts';
import {
  ArenaId,
  Difficulty,
  LobbyPlayer,
  RoomLobbyState,
  TeamId,
} from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS_PER_ROOM = 8;
const MAX_ROOMS = 40;
const TICK_MS = 33;

interface ConnectedPlayer {
  clientId: string;
  name: string;
  team: TeamId;
  slotIndex: number;
  ws: WebSocket;
  input: PlayerInput;
  pendingDash: boolean;
  pendingTag: boolean;
}

interface GameRoom {
  code: string;
  hostClientId: string;
  difficulty: Difficulty;
  arena: ArenaId;
  status: 'lobby' | 'playing';
  players: Map<string, ConnectedPlayer>;
  sim: GameSimulation;
  tickTimer: ReturnType<typeof setInterval> | null;
  lastTickMs: number;
  broadcastCounter: number;
}

const rooms = new Map<string, GameRoom>();
const socketMeta = new Map<WebSocket, { clientId: string; roomCode: string | null }>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `K${Math.floor(100 + Math.random() * 899)}`;
}

function generateClientId(): string {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeName(raw: unknown, fallbackIndex: number): string {
  if (typeof raw !== 'string') return `Player ${fallbackIndex}`;
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 14);
  return cleaned.length > 0 ? cleaned : `Player ${fallbackIndex}`;
}

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sanitizeDifficulty(raw: unknown): Difficulty {
  if (raw === 'easy' || raw === 'medium' || raw === 'hard') return raw;
  return 'medium';
}

function sanitizeArena(raw: unknown): ArenaId {
  if (raw === 'schoolyard' || raw === 'rainy' || raw === 'gully') return raw;
  return 'schoolyard';
}

function findAvailableSlot(room: GameRoom, preferredTeam?: TeamId): { team: TeamId; slotIndex: number } | null {
  const usedSlots = (team: TeamId) => {
    const used = new Set<number>();
    for (const p of room.players.values()) {
      if (p.team === team) used.add(p.slotIndex);
    }
    return used;
  };

  const blueUsed = usedSlots('blue');
  const redUsed = usedSlots('red');

  const pickTeam: TeamId =
    preferredTeam && (preferredTeam === 'blue' ? blueUsed.size < 4 : redUsed.size < 4)
      ? preferredTeam
      : blueUsed.size <= redUsed.size
        ? 'blue'
        : 'red';

  const targetUsed = pickTeam === 'blue' ? blueUsed : redUsed;
  for (let s = 0; s < 4; s++) {
    if (!targetUsed.has(s)) return { team: pickTeam, slotIndex: s };
  }
  const altTeam: TeamId = pickTeam === 'blue' ? 'red' : 'blue';
  const altUsed = altTeam === 'blue' ? blueUsed : redUsed;
  for (let s = 0; s < 4; s++) {
    if (!altUsed.has(s)) return { team: altTeam, slotIndex: s };
  }
  return null;
}

function buildLobbyState(room: GameRoom): RoomLobbyState {
  const players: LobbyPlayer[] = [];
  for (const p of room.players.values()) {
    players.push({
      clientId: p.clientId,
      name: p.name,
      team: p.team,
      slotIndex: p.slotIndex,
      isHost: p.clientId === room.hostClientId,
    });
  }
  players.sort((a, b) => {
    if (a.team !== b.team) return a.team === 'blue' ? -1 : 1;
    return a.slotIndex - b.slotIndex;
  });
  return {
    roomCode: room.code,
    hostClientId: room.hostClientId,
    difficulty: room.difficulty,
    arena: room.arena,
    status: room.status,
    players,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
  };
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: GameRoom, payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const p of room.players.values()) {
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(serialized);
    }
  }
}

function syncAgentOwners(room: GameRoom): void {
  for (const a of room.sim.agents) {
    a.ownerClientId = null;
    a.ownerName = null;
  }
  for (const p of room.players.values()) {
    const agent = room.sim.getAgent(`${p.team}-${p.slotIndex}`);
    if (agent) {
      agent.ownerClientId = p.clientId;
      agent.ownerName = p.name;
    }
  }
}

function stopRoomLoop(room: GameRoom): void {
  if (room.tickTimer) {
    clearInterval(room.tickTimer);
    room.tickTimer = null;
  }
}

function startRoomMatch(room: GameRoom): void {
  stopRoomLoop(room);
  room.status = 'playing';
  syncAgentOwners(room);
  room.sim.startNewMatch(room.difficulty, room.arena);
  room.lastTickMs = Date.now();
  room.broadcastCounter = 0;

  broadcastRoom(room, { type: 'lobby_state', lobby: buildLobbyState(room) });
  const initEvents = room.sim.drainEvents();
  broadcastRoom(room, {
    type: 'match_state',
    state: room.sim.toNetSnapshot(initEvents),
  });

  room.tickTimer = setInterval(() => {
    if (room.players.size === 0) {
      stopRoomLoop(room);
      rooms.delete(room.code);
      return;
    }

    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.008, (now - room.lastTickMs) / 1000));
    room.lastTickMs = now;

    const inputMap = new Map<string, PlayerInput>();
    for (const p of room.players.values()) {
      const agentId = `${p.team}-${p.slotIndex}`;
      inputMap.set(agentId, {
        mx: p.input.mx,
        mz: p.input.mz,
        dash: p.pendingDash,
        tag: p.pendingTag,
      });
      p.pendingDash = false;
      p.pendingTag = false;
    }

    room.sim.step(dt, inputMap);
    const events = room.sim.drainEvents();
    room.broadcastCounter += 1;

    if (events.length > 0 || room.broadcastCounter % 2 === 0) {
      broadcastRoom(room, {
        type: 'match_state',
        state: room.sim.toNetSnapshot(events),
      });
    }
  }, TICK_MS);
}

function removePlayerFromRoom(ws: WebSocket): void {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomCode) return;

  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;

  room.players.delete(meta.clientId);

  if (room.players.size === 0) {
    stopRoomLoop(room);
    rooms.delete(room.code);
    return;
  }

  if (room.hostClientId === meta.clientId) {
    const firstRemaining = room.players.values().next().value;
    if (firstRemaining) room.hostClientId = firstRemaining.clientId;
  }

  syncAgentOwners(room);
  broadcastRoom(room, { type: 'lobby_state', lobby: buildLobbyState(room) });
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  wss.on('connection', (ws) => {
    const clientId = generateClientId();
    socketMeta.set(ws, { clientId, roomCode: null });
    sendJson(ws, { type: 'welcome', clientId });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;

      const msgType = typeof msg.type === 'string' ? msg.type : '';

      if (msgType === 'create_room') {
        removePlayerFromRoom(ws);
        if (rooms.size >= MAX_ROOMS) {
          sendJson(ws, { type: 'error', message: 'Server rooms are full. Please try again shortly.' });
          return;
        }
        const code = generateRoomCode();
        const difficulty = sanitizeDifficulty(msg.difficulty);
        const arena = sanitizeArena(msg.arena);
        const sim = new GameSimulation();
        sim.setArena(arena);
        const room: GameRoom = {
          code,
          hostClientId: meta.clientId,
          difficulty,
          arena,
          status: 'lobby',
          players: new Map(),
          sim,
          tickTimer: null,
          lastTickMs: Date.now(),
          broadcastCounter: 0,
        };
        const player: ConnectedPlayer = {
          clientId: meta.clientId,
          name: sanitizeName(msg.name, 1),
          team: 'blue',
          slotIndex: 0,
          ws,
          input: { mx: 0, mz: 0, dash: false, tag: false },
          pendingDash: false,
          pendingTag: false,
        };
        room.players.set(meta.clientId, player);
        rooms.set(code, room);
        meta.roomCode = code;

        sendJson(ws, {
          type: 'room_joined',
          clientId: meta.clientId,
          agentId: 'blue-0',
          lobby: buildLobbyState(room),
        });
        return;
      }

      if (msgType === 'join_room') {
        removePlayerFromRoom(ws);
        const code = sanitizeRoomCode(msg.roomCode);
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'error', message: `Room "${code || '----'}" not found.` });
          return;
        }
        if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
          sendJson(ws, { type: 'error', message: `Room "${code}" is full (8/8 players).` });
          return;
        }

        const slot = findAvailableSlot(room);
        if (!slot) {
          sendJson(ws, { type: 'error', message: `Room "${code}" has no open slots.` });
          return;
        }

        const player: ConnectedPlayer = {
          clientId: meta.clientId,
          name: sanitizeName(msg.name, room.players.size + 1),
          team: slot.team,
          slotIndex: slot.slotIndex,
          ws,
          input: { mx: 0, mz: 0, dash: false, tag: false },
          pendingDash: false,
          pendingTag: false,
        };
        room.players.set(meta.clientId, player);
        meta.roomCode = code;
        syncAgentOwners(room);

        const lobby = buildLobbyState(room);
        sendJson(ws, {
          type: 'room_joined',
          clientId: meta.clientId,
          agentId: `${player.team}-${player.slotIndex}`,
          lobby,
        });
        broadcastRoom(room, { type: 'lobby_state', lobby });

        if (room.status === 'playing') {
          sendJson(ws, {
            type: 'match_state',
            state: room.sim.toNetSnapshot([]),
          });
        }
        return;
      }

      if (msgType === 'leave_room') {
        removePlayerFromRoom(ws);
        return;
      }

      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const player = room.players.get(meta.clientId);
      if (!player) return;

      if (msgType === 'switch_team' && room.status === 'lobby') {
        const targetTeam: TeamId = player.team === 'blue' ? 'red' : 'blue';
        const used = new Set<number>();
        for (const p of room.players.values()) {
          if (p.team === targetTeam) used.add(p.slotIndex);
        }
        let freeSlot = -1;
        for (let s = 0; s < 4; s++) {
          if (!used.has(s)) {
            freeSlot = s;
            break;
          }
        }
        if (freeSlot !== -1) {
          player.team = targetTeam;
          player.slotIndex = freeSlot;
          sendJson(ws, {
            type: 'slot_updated',
            agentId: `${player.team}-${player.slotIndex}`,
          });
          broadcastRoom(room, { type: 'lobby_state', lobby: buildLobbyState(room) });
        }
        return;
      }

      if (msgType === 'set_difficulty' && meta.clientId === room.hostClientId) {
        room.difficulty = sanitizeDifficulty(msg.difficulty);
        room.sim.setDifficulty(room.difficulty);
        broadcastRoom(room, { type: 'lobby_state', lobby: buildLobbyState(room) });
        return;
      }

      if (msgType === 'set_arena' && meta.clientId === room.hostClientId) {
        room.arena = sanitizeArena(msg.arena);
        room.sim.setArena(room.arena);
        broadcastRoom(room, { type: 'lobby_state', lobby: buildLobbyState(room) });
        return;
      }

      if (msgType === 'start_match' && meta.clientId === room.hostClientId) {
        startRoomMatch(room);
        return;
      }

      if (msgType === 'return_lobby' && meta.clientId === room.hostClientId) {
        stopRoomLoop(room);
        room.status = 'lobby';
        room.sim.startMenuAttract(room.arena);
        broadcastRoom(room, { type: 'lobby_state', lobby: buildLobbyState(room) });
        broadcastRoom(room, { type: 'returned_to_lobby' });
        return;
      }

      if (msgType === 'input' && room.status === 'playing') {
        const mx = typeof msg.mx === 'number' && Number.isFinite(msg.mx) ? Math.max(-1, Math.min(1, msg.mx)) : 0;
        const mz = typeof msg.mz === 'number' && Number.isFinite(msg.mz) ? Math.max(-1, Math.min(1, msg.mz)) : 0;
        player.input.mx = mx;
        player.input.mz = mz;
        if (msg.dash === true) player.pendingDash = true;
        if (msg.tag === true) player.pendingTag = true;
      }
    });

    ws.on('close', () => {
      removePlayerFromRoom(ws);
      socketMeta.delete(ws);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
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

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Save the King server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
