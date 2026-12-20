import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { FACTIONS, FACTION_IDS } from '../../shared/factions.js';
import { calculateMatchGold, getRankTier } from '../../shared/rank.js';
import { getDiceSkinConfig } from '../../shared/shop.js';
import { isAnimeStickerValid, isEmoteUnlocked, isQuickChatValid } from '../../shared/social.js';
import {
  applyMove,
  computeMatchStandings,
  computeValidMoves,
  createInitialGameState,
  decayFactionLocks,
  rollDicePair,
} from './gameEngine.js';
import {
  addRage,
  canPlayerCastSkill,
  castFactionSkill,
  checkAndTriggerBoardTrap,
  expireOldBoardTraps,
  getEffectiveSkillLevel,
  getSkillTargets,
  isSkillSlotUnlockedForPlayer,
  RAGE_GAIN,
  triggerRandomGlobalEvent,
} from './skillEngine.js';
import { chooseBestMove, chooseBotSkillAction } from './botAI.js';
import authRoutes, { verifyAuthToken } from './authRoutes.js';
import skillRoutes, { loadPlayerSkillData } from './skillRoutes.js';
import missionRoutes from './missionRoutes.js';
import shopRoutes, { getActiveEquippedDiceForPlayer } from './shopRoutes.js';
import leaderboardRoutes from './leaderboardRoutes.js';
import profileRoutes, { recordMatchHistoryEntry } from './profileRoutes.js';
import checkinRoutes from './checkinRoutes.js';
import rewardsRoutes from './rewardsRoutes.js';
import { createSocialRouter } from './socialRoutes.js';
import { checkAndSettleRankedSeason } from './rankedSeasonEngine.js';
import tournamentRoutes, {
  configureTournamentHooks,
  handleTournamentMatchFinished,
  syncActiveTournamentCycle,
} from './tournamentEngine.js';
import {
  awardMatchMultiverseRewards,
  getWorldWormholeState,
  startWormholeScheduler,
} from './multiverseEngine.js';
import { createMultiverseRouter } from './multiverseRoutes.js';
import tutienRoutes from './tutienRoutes.js';
import { createRobotRouter } from './robotRoutes.js';
import { createSuthiRouter } from './suthiRoutes.js';
import { createVutruRouter } from './vutruRoutes.js';
import {
  getActiveRaidPlayersList,
  getBossPublicState,
  getOrCreateSuthiProfile,
  loadWorldBossFromDb,
  moveRaiderPosition,
  recordAoeStun3D,
  recordPerfectDodge3D,
  registerRaiderSocket,
  startSuthiBossLoop,
  unregisterRaiderSocket,
  updateRaiderTransform3D,
} from './suthiBossEngine.js';
import {
  extractClientIp,
  hashIp,
  sanitizeFingerprint,
} from './antiCheat.js';
import {
  recordActivePlayTick,
  resetContinuousPlay,
  settleMatchRewardStake,
} from './rewardsEngine.js';
import {
  awardPlayerMatchProgression,
  calculateMatchExp,
} from './progressionEngine.js';
import { recordMatchMissions } from './missionEngine.js';
import {
  broadcastFriendPresence,
  emitToPlayer,
  getPlayerPresence,
  registerPlayerSocket,
  saveDirectMessage,
  saveWorldChatMessage,
  setPlayerPresenceState,
  touchFriendshipStreak,
  unregisterPlayerSocket,
} from './socialEngine.js';

const PORT = Number(process.env.PORT) || 3001;
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_EMOJIS = new Set(['😂', '🔥', '👏', '😡', '😎', '💀', '🎉', '🐴']);

function parseAllowedOrigins(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed === '*') {
    return '*';
  }
  const list = trimmed
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return list.length > 0 ? list : '*';
}

const allowedOrigins = parseAllowedOrigins(process.env.CLIENT_URL);

const corsOriginHandler =
  allowedOrigins === '*'
    ? '*'
    : (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.trim().replace(/\/+$/, '');
        if (allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin không được phép bởi CORS: ${origin}`));
      };

const app = express();
app.use(cors({ origin: corsOriginHandler, credentials: true }));
app.use(express.json({ limit: '512kb' }));

// Bộ nhớ tạm Tin Nhắn Thoại (Voice Notes 1-10s cho Chat Thế Giới & Chat 1-1, tự dọn sau 2 giờ)
const voiceNotesStore = new Map(); // id -> { buffer, mimeType, createdAt }
const MAX_VOICE_NOTES = 240;

app.post('/api/voice-notes', (req, res) => {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    return res.status(401).json({ ok: false, error: 'Hãy đăng nhập để gửi tin nhắn thoại!' });
  }
  const base64 = String(req.body?.audioBase64 || '');
  const mimeType = String(req.body?.mimeType || 'audio/webm').slice(0, 48);
  const durationSec = Math.max(1, Math.min(15, Math.round(Number(req.body?.durationSec) || 1)));
  if (!base64 || base64.length > 340000) {
    return res.status(400).json({ ok: false, error: 'Đoạn ghi âm quá dài hoặc trống (tối đa 10 giây).' });
  }
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length < 100 || buffer.length > 260000) {
    return res.status(400).json({ ok: false, error: 'Dung lượng tệp thoại không hợp lệ.' });
  }
  const id = `vn_${crypto.randomBytes(7).toString('hex')}`;
  voiceNotesStore.set(id, { buffer, mimeType, createdAt: Date.now() });
  while (voiceNotesStore.size > MAX_VOICE_NOTES) {
    const oldestKey = voiceNotesStore.keys().next().value;
    voiceNotesStore.delete(oldestKey);
  }
  return res.status(201).json({ ok: true, id, durationSec });
});

app.get('/api/voice-notes/:id', (req, res) => {
  const entry = voiceNotesStore.get(String(req.params.id || ''));
  if (!entry) return res.status(404).end();
  res.setHeader('Content-Type', entry.mimeType || 'audio/webm');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.send(entry.buffer);
});
app.use('/api', authRoutes);
app.use('/api', profileRoutes);
app.use('/api', checkinRoutes);
app.use('/api', skillRoutes);
app.use('/api', missionRoutes);
app.use('/api', shopRoutes);
app.use('/api', leaderboardRoutes);
app.use('/api', rewardsRoutes);
app.use('/api', tournamentRoutes);

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: corsOriginHandler,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

app.use('/api', createSocialRouter(io));
app.use('/api', createMultiverseRouter(io));
app.use('/api', tutienRoutes);
app.use('/api', createRobotRouter(io));
app.use('/api/suthi', createSuthiRouter(io));
app.use('/api/vutru', createVutruRouter(io));

/** @type {Map<string, object>} */
const rooms = new Map();

const MATCHMAKING_TIMEOUT_MS = 15000;
const DISCONNECTED_BOT_DELAY_MS = 8000;
const ABANDONED_ROOM_TTL_MS = 120000;
const matchmakingQueues = {
  casual: [],
  ranked: [],
};

function getPublicRoomsList() {
  const list = [];
  for (const room of rooms.values()) {
    if (!room.isPublic) continue;
    const isJoinable = room.status === 'waiting' && room.players.length < 4;
    const isSpectatable = room.status === 'playing';
    if (!isJoinable && !isSpectatable) continue;

    const host = room.players.find((p) => p.id === room.hostId) || room.players[0];
    list.push({
      code: room.code,
      status: room.status,
      canJoin: isJoinable,
      canSpectate: isSpectatable,
      spectatorCount: room.spectators ? room.spectators.size : 0,
      hostName: host?.name || 'Chủ phòng',
      hostLevel: host?.accountLevel || 1,
      playerCount: room.players.length,
      maxPlayers: 4,
      isRanked: Boolean(room.isRanked),
      balancedMode: Boolean(room.balancedMode),
      factionsTaken: room.players.map((p) => p.factionId),
    });
  }
  return list;
}

function findActiveMatchForSocket(socket, preferredRoomCode = null) {
  const pid = socket.data.playerId || null;
  const rTok = socket.data.reconnectToken || null;
  if (!pid && !rTok) return null;

  const candidates = preferredRoomCode
    ? [rooms.get(preferredRoomCode)].filter(Boolean)
    : Array.from(rooms.values());

  for (const room of candidates) {
    if (room.status !== 'playing') continue;
    const matchPlayer = room.players.find(
      (p) => !p.isBot && ((pid && p.playerId === pid) || (rTok && p.reconnectToken === rTok))
    );
    if (matchPlayer) {
      return { room, player: matchPlayer };
    }
  }
  return null;
}

function emitActiveSessionIfAny(socket) {
  const found = findActiveMatchForSocket(socket);
  if (!found) return;
  const { room, player } = found;
  if (player.id === socket.id && !player.disconnected) return;

  socket.emit('match:active_session', {
    roomCode: room.code,
    factionId: player.factionId,
    playerName: player.name,
    isRanked: Boolean(room.isRanked),
    roundNumber: room.roundNumber || 1,
    reconnectToken: player.reconnectToken,
  });
}

function leaveSpectatingRoom(socket) {
  const specCode = socket.data.spectatingRoomCode;
  if (!specCode) return false;
  socket.leave(specCode);
  socket.data.spectatingRoomCode = null;
  socket.emit('wormhole:state', getWorldWormholeState());
  const room = rooms.get(specCode);
  if (room && room.spectators?.has(socket.id)) {
    room.spectators.delete(socket.id);
    broadcastRoom(room);
    broadcastPublicRooms();
    return true;
  }
  return false;
}

function broadcastPublicRooms() {
  io.emit('rooms:updated', { rooms: getPublicRoomsList() });
}

function removeSocketFromMatchmaking(socketId) {
  let changedModes = [];
  for (const mode of ['casual', 'ranked']) {
    const q = matchmakingQueues[mode];
    const idx = q.findIndex((entry) => entry.socketId === socketId);
    if (idx !== -1) {
      q.splice(idx, 1);
      changedModes.push(mode);
    }
  }
  for (const mode of changedModes) {
    notifyQueueStatus(mode);
  }
  return changedModes.length > 0;
}

function notifyQueueStatus(mode) {
  const q = matchmakingQueues[mode];
  if (!q || q.length === 0) return;
  const now = Date.now();
  const oldestAt = q[0].joinedAt;
  const waitSeconds = Math.floor((now - oldestAt) / 1000);
  const remainingSeconds = Math.max(0, Math.ceil((MATCHMAKING_TIMEOUT_MS - (now - oldestAt)) / 1000));
  for (const entry of q) {
    io.to(entry.socketId).emit('matchmaking:status', {
      inQueue: true,
      mode,
      count: q.length,
      maxPlayers: 4,
      waitSeconds,
      remainingSeconds,
    });
  }
}

async function startRoomMatch(room) {
  for (const p of room.players) {
    if (!p.isBot && p.playerId) {
      const fresh = await loadPlayerSkillData(p.playerId);
      p.accountLevel = fresh.level;
      p.factionLevel = fresh.factions?.[p.factionId]?.level || 1;
      p.skillLevels = fresh.skillLevels?.[p.factionId] || { 1: 1, 2: 1 };
      p.rankPoints = fresh.profile?.rankPoints || 0;
      p.equippedDice = await getActiveEquippedDiceForPlayer(
        p.playerId,
        fresh.profile?.equippedDice || 'classic'
      );
      p.equippedTrail = fresh.profile?.equippedTrail || 'none';
    }
  }

  clearRoomTimers(room);
  room.status = 'playing';
  room.roundNumber = 1;
  room.activeEvent = null;
  room.boardTraps = [];
  room.turnIndex = 0;
  room.turnPhase = 'waiting_roll';
  room.lastRoll = null;
  room.validMoves = [];
  room.winner = null;
  for (const p of room.players) {
    p.rage = 0;
    p.silencedTurns = 0;
    p.kicksCount = 0;
    p.skillsCastCount = 0;
  }
  room.gameState = createInitialGameState(room.players);

  for (const p of room.players) {
    if (!p.isBot && p.playerId) {
      setPlayerPresenceState(p.playerId, 'in_match', room.code);
      broadcastFriendPresence(io, p.playerId);
    }
  }

  const serialized = serializeRoom(room);
  console.log(
    `[Room ${room.code}] Trận đấu ${room.isRanked ? '[Đấu Hạng] ' : ''}bắt đầu với ${room.players.length} phe.`
  );
  broadcastPublicRooms();
  io.to(room.code).emit('game:started', serialized);
  io.to(room.code).emit('room:update', serialized);
  maybeScheduleBotTurn(room);
  return serialized;
}

async function launchMatchmakingRoom(mode, entries) {
  if (!entries || entries.length === 0) return;

  const isRanked = mode === 'ranked';
  const code = generateRoomCode();
  const usedFactions = new Set();
  const players = [];
  const connectedSockets = [];

  for (const entry of entries) {
    const sock = io.sockets.sockets.get(entry.socketId);
    if (!sock) continue;
    leaveCurrentRoom(sock, 'matchmaking');

    let factionId = FACTION_IDS.includes(entry.factionId) ? entry.factionId : FACTION_IDS[0];
    if (usedFactions.has(factionId)) {
      factionId = FACTION_IDS.find((id) => !usedFactions.has(id)) || factionId;
    }
    usedFactions.add(factionId);

    const skillData = sock.data.playerId
      ? await loadPlayerSkillData(sock.data.playerId)
      : { level: 1, skillLevels: { [factionId]: { 1: 1, 2: 1 } }, profile: null };

    players.push({
      id: sock.id,
      playerId: sock.data.playerId || null,
      ipHash: sock.data.ipHash || null,
      deviceFingerprint: sock.data.deviceFingerprint || null,
      reconnectToken: sock.data.reconnectToken || crypto.randomUUID(),
      disconnected: false,
      disconnectedAt: null,
      accountLevel: skillData.level || 1,
      rankPoints: skillData.profile?.rankPoints || 0,
      equippedDice: skillData.profile?.equippedDice || 'classic',
      equippedTrail: skillData.profile?.equippedTrail || 'none',
      skillLevels: skillData.skillLevels?.[factionId] || { 1: 1, 2: 1 },
      name: sanitizeName(entry.playerName),
      factionId,
      rage: 0,
      silencedTurns: 0,
      kicksCount: 0,
      isBot: false,
    });
    connectedSockets.push(sock);
  }

  if (players.length === 0) return;

  // Lấp Bot cho các phe còn trống để đủ 4 phe
  for (const factionId of FACTION_IDS) {
    if (!usedFactions.has(factionId)) {
      usedFactions.add(factionId);
      players.push({
        id: `bot_${factionId}`,
        playerId: null,
        accountLevel: isRanked ? 10 : 5,
        rankPoints: isRanked ? 300 : 0,
        equippedDice: 'classic',
        equippedTrail: 'none',
        skillLevels: { 1: 1, 2: 1 },
        name: `Bot ${FACTIONS[factionId].shortName}`,
        factionId,
        rage: 0,
        silencedTurns: 0,
        kicksCount: 0,
        isBot: true,
      });
    }
  }

  const room = {
    code,
    hostId: players[0].id,
    isPublic: false,
    isRanked,
    balancedMode: isRanked,
    status: 'waiting',
    roundNumber: 1,
    activeEvent: null,
    boardTraps: [],
    turnIndex: 0,
    turnPhase: 'waiting_roll',
    lastRoll: null,
    validMoves: [],
    winner: null,
    gameState: null,
    timers: new Set(),
    abandonTimer: null,
    spectators: new Map(),
    players,
  };

  rooms.set(code, room);
  for (const sock of connectedSockets) {
    sock.join(code);
    sock.data.roomCode = code;
    sock.emit('matchmaking:matched', {
      roomCode: code,
      mode,
      isRanked,
      humanCount: connectedSockets.length,
    });
  }

  await startRoomMatch(room);
}

setInterval(() => {
  const now = Date.now();
  for (const mode of ['casual', 'ranked']) {
    const q = matchmakingQueues[mode];
    if (q.length === 0) continue;

    // Loại bỏ socket đã ngắt kết nối
    for (let i = q.length - 1; i >= 0; i--) {
      if (!io.sockets.sockets.get(q[i].socketId)) {
        q.splice(i, 1);
      }
    }
    if (q.length === 0) continue;

    if (q.length >= 4) {
      const batch = q.splice(0, 4);
      launchMatchmakingRoom(mode, batch).catch((err) =>
        console.error('[Matchmaking] launch error:', err)
      );
      continue;
    }

    if (now - q[0].joinedAt >= MATCHMAKING_TIMEOUT_MS) {
      const batch = q.splice(0, Math.min(4, q.length));
      launchMatchmakingRoom(mode, batch).catch((err) =>
        console.error('[Matchmaking] timeout launch error:', err)
      );
      continue;
    }

    notifyQueueStatus(mode);
  }
}, 1000);

function generateRoomCode() {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += ROOM_CODE_CHARS[crypto.randomInt(0, ROOM_CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function sanitizeName(name) {
  const cleaned = String(name || '').trim().slice(0, 20);
  return cleaned || `Chiến Binh ${crypto.randomInt(100, 999)}`;
}

function clearRoomTimers(room) {
  if (!room?.timers) return;
  for (const timer of room.timers) {
    clearTimeout(timer);
  }
  room.timers.clear();
}

function scheduleRoomTimer(room, fn, delayMs) {
  const timer = setTimeout(() => {
    room.timers.delete(timer);
    if (!rooms.has(room.code)) return;
    fn();
  }, delayMs);
  room.timers.add(timer);
  return timer;
}

function getMoveRuleOptions(room) {
  const eventId = room.activeEvent?.id || null;
  return {
    moveBonusSteps: eventId === 'gale_boost' ? 2 : 0,
    shieldActive: eventId === 'sanctuary_shield',
  };
}

function serializeRoom(room) {
  const currentTurnPlayer =
    room.status === 'playing' && room.players[room.turnIndex]
      ? room.players[room.turnIndex]
      : null;

  const canCheckSkills =
    room.status === 'playing' &&
    room.turnPhase === 'waiting_roll' &&
    currentTurnPlayer &&
    (currentTurnPlayer.silencedTurns || 0) <= 0;

  const skillTargetsBySlot = {
    1:
      canCheckSkills && (currentTurnPlayer.rage || 0) >= 100
        ? getSkillTargets(room, currentTurnPlayer, 1)
        : [],
    2:
      canCheckSkills &&
      isSkillSlotUnlockedForPlayer(currentTurnPlayer, 2) &&
      (currentTurnPlayer.rage || 0) >= 75
        ? getSkillTargets(room, currentTurnPlayer, 2)
        : [],
  };

  room.stateVersion = (room.stateVersion || 0) + 1;

  return {
    code: room.code,
    stateVersion: room.stateVersion,
    hostId: room.hostId,
    isPublic: room.isPublic !== false,
    isRanked: Boolean(room.isRanked),
    balancedMode: Boolean(room.balancedMode),
    tournamentLabel: room.tournamentMeta?.label || null,
    status: room.status,
    spectatorCount: room.spectators ? room.spectators.size : 0,
    roundNumber: room.roundNumber || 1,
    activeEvent: room.activeEvent || null,
    boardTraps: room.boardTraps || [],
    turnIndex: room.turnIndex,
    turnPhase: room.turnPhase,
    currentTurnPlayerId: currentTurnPlayer ? currentTurnPlayer.id : null,
    currentTurnFactionId: currentTurnPlayer ? currentTurnPlayer.factionId : null,
    lastRoll: room.lastRoll,
    validMoves: room.validMoves || [],
    skillTargets: skillTargetsBySlot[1],
    skillTargetsBySlot,
    winner: room.winner || null,
    pieces: room.gameState ? room.gameState.pieces : [],
    players: room.players.map((p) => ({
      id: p.id,
      playerId: p.playerId || null,
      accountLevel: p.accountLevel || 1,
      factionLevel: p.factionLevel || 1,
      rankPoints: p.rankPoints || 0,
      rankTier: getRankTier(p.rankPoints || 0),
      equippedDice: p.equippedDice || 'classic',
      equippedTrail: p.equippedTrail || 'none',
      name: p.name,
      factionId: p.factionId,
      factionName: FACTIONS[p.factionId]?.name || p.factionId,
      rage: p.rage || 0,
      silencedTurns: p.silencedTurns || 0,
      skillLevels: {
        1: getEffectiveSkillLevel(room, p, 1),
        2: getEffectiveSkillLevel(room, p, 2),
      },
      skill2Unlocked: isSkillSlotUnlockedForPlayer(p, 2),
      kicksCount: p.kicksCount || 0,
      isHost: p.id === room.hostId,
      isBot: Boolean(p.isBot),
      disconnected: Boolean(p.disconnected),
    })),
  };
}

function broadcastRoom(room) {
  io.to(room.code).emit('room:update', serializeRoom(room));
}

function advanceTurn(room, keepSamePlayer = false) {
  if (room.status !== 'playing') return;

  const finishedPlayer = room.players[room.turnIndex];

  if (!keepSamePlayer) {
    // Hết lượt của người vừa đi -> giải khóa chân, giảm lượt khiên phản đòn & câm lặng EMP
    if (finishedPlayer && room.gameState) {
      decayFactionLocks(room.gameState, finishedPlayer.factionId);
      if ((finishedPlayer.silencedTurns || 0) > 0) {
        finishedPlayer.silencedTurns = Math.max(0, finishedPlayer.silencedTurns - 1);
      }
    }

    const nextIndex = (room.turnIndex + 1) % room.players.length;
    const wrappedRound = nextIndex === 0;
    room.turnIndex = nextIndex;

    if (wrappedRound) {
      room.roundNumber = (room.roundNumber || 1) + 1;
      expireOldBoardTraps(room);

      // Hết hiệu lực sự kiện vòng cũ
      if (room.activeEvent && room.roundNumber > room.activeEvent.endRound) {
        room.activeEvent = null;
      }

      // Mỗi 4 vòng đấu kích hoạt 1 Sự Kiện Toàn Bản Đồ ngẫu nhiên
      if (room.roundNumber % 4 === 0) {
        const evt = triggerRandomGlobalEvent(room);
        console.log(`[Room ${room.code}] 🌟 Sự kiện vòng ${room.roundNumber}: ${evt.name}`);
        io.to(room.code).emit('event:triggered', {
          event: evt,
          roundNumber: room.roundNumber,
          room: serializeRoom(room),
        });
      }
    }
  }

  room.turnPhase = 'waiting_roll';
  room.validMoves = [];
  broadcastRoom(room);
  maybeScheduleBotTurn(room);
}

function performSkillCast(room, player, payload = {}) {
  const res = castFactionSkill(room, player, payload);
  if (!res.ok) return res;

  player.skillsCastCount = (player.skillsCastCount || 0) + 1;
  room.turnPhase = 'animating';
  const serialized = serializeRoom(room);

  console.log(`[Room ${room.code}] ${res.event.summary}`);
  io.to(room.code).emit('skill:cast', {
    ...res.event,
    room: serialized,
  });

  if (res.event.kicked) {
    player.kicksCount = (player.kicksCount || 0) + 1;
    io.to(room.code).emit('piece:kicked', {
      ...res.event.kicked,
      fromSkill: res.event.skillId,
      timestamp: Date.now(),
    });
  }

  if (res.event.trapTriggered) {
    io.to(room.code).emit('trap:triggered', {
      ...res.event.trapTriggered,
      room: serializeRoom(room),
    });
  }

  broadcastRoom(room);

  scheduleRoomTimer(
    room,
    () => {
      if (room.status !== 'playing') return;
      room.turnPhase = 'waiting_roll';
      broadcastRoom(room);
      maybeScheduleBotTurn(room);
    },
    1550
  );

  return { ok: true, event: res.event, room: serialized };
}

function performRoll(room, player) {
  const diceCfg = !room.balancedMode ? getDiceSkinConfig(player.equippedDice || 'classic') : null;
  const doubleChance = diceCfg?.stats?.doubleChance || 0;
  const roll = rollDicePair({ doubleChance });
  // +20 Nộ mỗi lần đổ xúc xắc
  addRage(player, RAGE_GAIN.ROLL);

  const validMoves = computeValidMoves(
    room.gameState,
    player.factionId,
    roll,
    getMoveRuleOptions(room)
  );

  const rollEvent = {
    playerId: player.id,
    playerName: player.name,
    factionId: player.factionId,
    equippedDice: player.equippedDice || 'classic',
    isBot: Boolean(player.isBot),
    ...roll,
    validMoves,
    noMoves: validMoves.length === 0,
    timestamp: Date.now(),
  };

  room.lastRoll = rollEvent;
  room.validMoves = validMoves;

  console.log(
    `[Room ${room.code}] ${player.name} đổ [${roll.dice[0]}, ${roll.dice[1]}] = ${roll.total} | ${validMoves.length} nước hợp lệ | Nộ: ${player.rage}`
  );

  if (validMoves.length === 0) {
    room.turnPhase = 'animating';
    io.to(room.code).emit('game:rolled', {
      ...rollEvent,
      room: serializeRoom(room),
    });
    broadcastRoom(room);

    scheduleRoomTimer(
      room,
      () => {
        if (room.status !== 'playing') return;
        io.to(room.code).emit('room:notice', {
          message: `${player.name} không có nước đi hợp lệ, tự động chuyển lượt.`,
        });
        advanceTurn(room, false);
      },
      1200
    );
    return rollEvent;
  }

  room.turnPhase = 'waiting_move';
  io.to(room.code).emit('game:rolled', {
    ...rollEvent,
    room: serializeRoom(room),
  });
  broadcastRoom(room);

  if (player.isBot || player.disconnected) {
    scheduleRoomTimer(
      room,
      () => {
        if (room.status !== 'playing' || room.turnPhase !== 'waiting_move') return;
        const current = room.players[room.turnIndex];
        if (!current || current.id !== player.id) return;
        if (!current.isBot && !current.disconnected) return;

        const chosen = chooseBestMove(room.gameState, player.factionId, room.validMoves);
        if (chosen) {
          performMove(room, player, chosen);
        } else {
          advanceTurn(room, false);
        }
      },
      900
    );
  }

  return rollEvent;
}

function performMove(room, player, move) {
  room.turnPhase = 'animating';
  room.validMoves = [];

  const result = applyMove(room.gameState, move);
  const bonusTurn = Boolean(room.lastRoll?.bonusTurn);

  // Kiểm tra bẫy Địa Liệt Dung Nham sau khi quân di chuyển xong
  const movedPieceObj = room.gameState.pieces.find((p) => p.id === move.pieceId);
  const trapTriggered = !result.countered
    ? checkAndTriggerBoardTrap(room, movedPieceObj, player)
    : null;

  if (result.countered) {
    const defenderPlayer = room.players.find(
      (p) => p.factionId === result.countered.defenderFactionId
    );
    const counterPayload = {
      ...result.countered,
      defenderName: defenderPlayer?.name || FACTIONS[result.countered.defenderFactionId]?.shortName,
      attackerName: player.name,
      summary: `☯️ Bát Quái Hộ Thể của ${
        defenderPlayer?.name || result.countered.defenderFactionId
      } chặn đòn và hất lùi ${player.name} ${result.countered.pushedSteps} ô!`,
    };
    io.to(room.code).emit('piece:moved', {
      playerId: player.id,
      playerName: player.name,
      factionId: player.factionId,
      equippedTrail: player.equippedTrail || 'none',
      move,
      movedPiece: result.movedPiece,
      kicked: null,
      countered: counterPayload,
      bonusTurn,
      room: serializeRoom(room),
    });
    io.to(room.code).emit('skill:counter', {
      ...counterPayload,
      room: serializeRoom(room),
    });
  } else if (result.kicked) {
    player.kicksCount = (player.kicksCount || 0) + 1;
    // +30 Nộ cho kẻ đá, +35 Nộ cho nạn nhân bị đá
    addRage(player, RAGE_GAIN.KICK_ENEMY);
    const victimPlayer = room.players.find((p) => p.factionId === result.kicked.victimFactionId);
    if (victimPlayer) {
      addRage(victimPlayer, RAGE_GAIN.BEING_KICKED);
    }

    const kickPayload = {
      ...result.kicked,
      attackerName: player.name,
      victimName: victimPlayer?.name || FACTIONS[result.kicked.victimFactionId]?.shortName,
      timestamp: Date.now(),
    };

    const movePayload = {
      playerId: player.id,
      playerName: player.name,
      factionId: player.factionId,
      equippedTrail: player.equippedTrail || 'none',
      move,
      movedPiece: result.movedPiece,
      kicked: kickPayload,
      bonusTurn,
      room: serializeRoom(room),
    };

    io.to(room.code).emit('piece:moved', movePayload);
    console.log(
      `[Room ${room.code}] 💥 ${kickPayload.attackerName} ĐÁ bay quân của ${kickPayload.victimName} tại ô ${result.kicked.atTrackIndex}!`
    );
    io.to(room.code).emit('piece:kicked', kickPayload);
  } else {
    io.to(room.code).emit('piece:moved', {
      playerId: player.id,
      playerName: player.name,
      factionId: player.factionId,
      equippedTrail: player.equippedTrail || 'none',
      move,
      movedPiece: result.movedPiece,
      kicked: null,
      bonusTurn,
      room: serializeRoom(room),
    });
  }

  if (trapTriggered) {
    console.log(`[Room ${room.code}] ${trapTriggered.summary}`);
    io.to(room.code).emit('trap:triggered', {
      ...trapTriggered,
      room: serializeRoom(room),
    });
  }

  const animDurationMs = Math.min(
    2800,
    Math.max(
      700,
      move.path.length * 165 + (result.kicked || result.countered || trapTriggered ? 900 : 320)
    )
  );

  if (result.winnerFactionId) {
    room.status = 'finished';
    room.turnPhase = 'finished';
    room.winner = {
      playerId: player.id,
      playerName: player.name,
      factionId: player.factionId,
      factionName: FACTIONS[player.factionId]?.name || player.factionId,
    };

    const standings = computeMatchStandings(room.gameState, room.players, result.winnerFactionId);
    const placementBySocketId = new Map(standings.map((s) => [s.playerId, s.placement]));

    scheduleRoomTimer(
      room,
      async () => {
        io.to(room.code).emit('game:finished', {
          winner: room.winner,
          standings,
          isRanked: Boolean(room.isRanked),
          room: serializeRoom(room),
        });
        broadcastRoom(room);

        // Cập nhật Giữ Chuỗi Bạn Bè khi cùng hoàn thành 1 ván cờ & trả trạng thái Presence về online
        const loggedInHumans = room.players.filter((p) => !p.isBot && p.playerId);
        for (let i = 0; i < loggedInHumans.length; i++) {
          for (let j = i + 1; j < loggedInHumans.length; j++) {
            const pA = loggedInHumans[i];
            const pB = loggedInHumans[j];
            const streak = await touchFriendshipStreak(pA.playerId, pB.playerId);
            if (streak) {
              emitToPlayer(io, pA.playerId, 'social:streak_updated', {
                friendId: pB.playerId,
                ...streak,
              });
              emitToPlayer(io, pB.playerId, 'social:streak_updated', {
                friendId: pA.playerId,
                ...streak,
              });
              if (streak.streakFrozen) {
                emitToPlayer(io, pA.playerId, 'social:streak_frozen', {
                  friendId: pB.playerId,
                  ...streak.streakFrozen,
                });
                emitToPlayer(io, pB.playerId, 'social:streak_frozen', {
                  friendId: pA.playerId,
                  ...streak.streakFrozen,
                });
              }
            }
          }
        }

        for (const p of room.players) {
          if (!p.isBot && p.playerId) {
            setPlayerPresenceState(p.playerId, 'online', room.code);
            broadcastFriendPresence(io, p.playerId);
          }
        }

        // Nếu là trận Giải Đấu Loại Trực Tiếp -> tự tiến nhánh Bán Kết -> Chung Kết -> Trao 5k
        if (room.tournamentMeta) {
          const playerBySocketId = new Map(room.players.map((rp) => [rp.id, rp]));
          const enrichedStandings = standings.map((st) => {
            const rp = playerBySocketId.get(st.playerId);
            return {
              ...st,
              accountPlayerId: rp?.playerId || null,
              isBot: Boolean(rp?.isBot),
            };
          });
          handleTournamentMatchFinished(room.tournamentMeta, enrichedStandings).catch((err) =>
            console.error('[Tournament] finish hook error:', err)
          );
        }

        // Thanh toán cược điểm thưởng Thắng/Thua 500đ & giới hạn 10 lượt/ngày (bỏ qua nếu là trận Giải Đấu)
        const stakeMap = room.tournamentMeta
          ? new Map()
          : await settleMatchRewardStake(room, standings);

        // Cộng EXP (tài khoản + cày riêng từng Giới), Vàng, Điểm Rank, lên cấp & cập nhật tiến độ Nhiệm Vụ
        for (const p of room.players) {
          if (p.isBot) continue;
          const isWinner = p.factionId === result.winnerFactionId;
          const placement = placementBySocketId.get(p.id) || (isWinner ? 1 : 4);
          const kicksCount = p.kicksCount || 0;
          const skillsCastCount = p.skillsCastCount || 0;

          if (p.playerId) {
            const prog = await awardPlayerMatchProgression(p.playerId, {
              isWinner,
              placement,
              kicksCount,
              isRanked: Boolean(room.isRanked),
              factionId: p.factionId,
            });
            const missionSummary = await recordMatchMissions(p.playerId, {
              isWinner,
              kicksCount,
              skillsCastCount,
            });
            const multiverseReward = await awardMatchMultiverseRewards(p.playerId, {
              placement,
              factionId: p.factionId,
              isWinner,
            });
            const stakeInfo = stakeMap.get(p.playerId) || { rewardDelta: 0, note: '', quota: null };
            if (prog) {
              io.to(p.id).emit('progression:updated', {
                isGuest: false,
                ...prog,
                rewardDelta: stakeInfo.rewardDelta || 0,
                rewardNote: stakeInfo.note || '',
                dailyQuota: stakeInfo.quota || prog.profile?.dailyQuota || null,
                unclaimedMissions: missionSummary?.unclaimedCount ?? 0,
                multiverseReward,
              });
            }
            recordMatchHistoryEntry({
              playerId: p.playerId,
              roomCode: room.code,
              faction: p.factionId,
              placement,
              isRanked: Boolean(room.isRanked),
              kicks: kicksCount,
              skillsCast: skillsCastCount,
              expGained: prog?.gainedExp || 0,
              goldGained: prog?.gainedGold || 0,
              rankDelta: prog?.rankDelta || 0,
            });
          } else {
            const potential = calculateMatchExp({ isWinner, kicksCount });
            const potentialGold = calculateMatchGold({ placement, kicksCount });
            io.to(p.id).emit('progression:updated', {
              isGuest: true,
              isWinner,
              placement,
              kicksCount,
              baseExp: potential.baseExp,
              kickBonus: potential.kickBonus,
              gainedExp: potential.totalGained,
              gainedGold: potentialGold.totalGold,
              isRanked: Boolean(room.isRanked),
              rankDelta: 0,
              levelUp: false,
            });
          }
        }
      },
      animDurationMs
    );
    return result;
  }

  broadcastRoom(room);

  scheduleRoomTimer(
    room,
    () => {
      if (room.status !== 'playing') return;
      if (bonusTurn) {
        io.to(room.code).emit('room:notice', {
          message: `✨ ${player.name} được thưởng thêm 1 lượt đổ xúc xắc!`,
        });
      }
      advanceTurn(room, bonusTurn);
    },
    animDurationMs
  );

  return result;
}

function scheduleDisconnectedBotTakeover(room, player) {
  if (!room || room.status !== 'playing' || !player || !player.disconnected) return;

  scheduleRoomTimer(
    room,
    () => {
      if (room.status !== 'playing') return;
      const active = room.players[room.turnIndex];
      if (!active || active.id !== player.id || !active.disconnected) return;

      io.to(room.code).emit('room:notice', {
        message: `🤖 Bot tạm đánh thay lượt của ${active.name} (đang mất kết nối).`,
      });

      if (room.turnPhase === 'waiting_roll') {
        const skillDecision = chooseBotSkillAction(room, active);
        if (skillDecision.shouldCast) {
          const castRes = performSkillCast(room, active, skillDecision);
          if (castRes.ok) return;
        }
        performRoll(room, active);
      } else if (room.turnPhase === 'waiting_move') {
        const chosen = chooseBestMove(room.gameState, active.factionId, room.validMoves);
        if (chosen) {
          performMove(room, active, chosen);
        } else {
          advanceTurn(room, false);
        }
      }
    },
    DISCONNECTED_BOT_DELAY_MS
  );
}

function maybeScheduleBotTurn(room) {
  if (room.status !== 'playing' || room.turnPhase !== 'waiting_roll') return;
  const current = room.players[room.turnIndex];
  if (!current) return;

  if (!current.isBot) {
    if (current.disconnected) {
      scheduleDisconnectedBotTakeover(room, current);
    }
    return;
  }

  scheduleRoomTimer(
    room,
    () => {
      if (room.status !== 'playing' || room.turnPhase !== 'waiting_roll') return;
      const active = room.players[room.turnIndex];
      if (!active || active.id !== current.id) return;

      // Bot kiểm tra tung Skill 1 (100 Nộ) hoặc Skill 2 (75 Nộ) trước khi đổ xúc xắc
      const skillDecision = chooseBotSkillAction(room, active);
      if (skillDecision.shouldCast) {
        const castRes = performSkillCast(room, active, skillDecision);
        if (castRes.ok) return;
      }

      performRoll(room, active);
    },
    900
  );
}

function handleDisconnectFromPlayingRoom(socket) {
  const roomCode = socket.data.roomCode;
  if (!roomCode) return false;
  const room = rooms.get(roomCode);
  if (!room || room.status !== 'playing') return false;

  const player = room.players.find((p) => p.id === socket.id);
  if (!player || player.isBot) return false;

  socket.leave(roomCode);
  socket.data.roomCode = null;
  player.disconnected = true;
  player.disconnectedAt = Date.now();

  io.to(roomCode).emit('room:notice', {
    message: `⚠️ ${player.name} tạm mất kết nối — đang giữ chỗ (Bot sẽ đánh thay nếu quá 8 giây).`,
  });
  broadcastRoom(room);

  // Nếu đang tới lượt người bị rớt mạng -> 8 giây sau Bot đánh thay
  const current = room.players[room.turnIndex];
  if (current && current.id === player.id) {
    scheduleDisconnectedBotTakeover(room, player);
  }

  // Nếu không còn người thật nào kết nối -> đặt hẹn giờ dọn phòng sau 120s
  const connectedHumans = room.players.filter((p) => !p.isBot && !p.disconnected);
  if (connectedHumans.length === 0 && !room.abandonTimer) {
    room.abandonTimer = setTimeout(() => {
      const stillConnected = room.players.filter((p) => !p.isBot && !p.disconnected);
      if (stillConnected.length === 0 && rooms.has(roomCode)) {
        clearRoomTimers(room);
        rooms.delete(roomCode);
        console.log(`[Room ${roomCode}] Đã đóng phòng do toàn bộ người chơi không quay lại sau 120s.`);
        broadcastPublicRooms();
      }
    }, ABANDONED_ROOM_TTL_MS);
  }

  return true;
}

function leaveCurrentRoom(socket, reason = 'left') {
  const roomCode = socket.data.roomCode;
  if (!roomCode) return;

  const room = rooms.get(roomCode);
  socket.leave(roomCode);
  socket.data.roomCode = null;

  if (!room) return;

  const playerIdx = room.players.findIndex((p) => p.id === socket.id);
  if (playerIdx === -1) return;

  const [removed] = room.players.splice(playerIdx, 1);
  if (removed?.playerId) {
    setPlayerPresenceState(removed.playerId, 'online', null);
    broadcastFriendPresence(io, removed.playerId);
  }
  const humanPlayers = room.players.filter((p) => !p.isBot);

  if (humanPlayers.length === 0) {
    clearRoomTimers(room);
    rooms.delete(roomCode);
    console.log(`[Room ${roomCode}] Đã đóng phòng do không còn người chơi thật.`);
    broadcastPublicRooms();
    return;
  }

  if (room.hostId === removed.id) {
    room.hostId = humanPlayers[0].id;
  }

  if (room.status === 'playing') {
    if (room.players.length < 2) {
      clearRoomTimers(room);
      room.status = 'waiting';
      room.turnPhase = 'waiting_roll';
      room.turnIndex = 0;
      room.roundNumber = 1;
      room.activeEvent = null;
      room.lastRoll = null;
      room.validMoves = [];
      room.gameState = null;
      io.to(roomCode).emit('room:notice', {
        message: `${removed.name} đã ${reason === 'disconnect' ? 'mất kết nối' : 'rời phòng'}. Trận đấu tạm quay về phòng chờ.`,
      });
    } else {
      if (room.gameState) {
        room.gameState.pieces = room.gameState.pieces.filter(
          (p) => p.factionId !== removed.factionId
        );
      }
      const wasCurrentTurn = playerIdx === room.turnIndex;
      if (playerIdx < room.turnIndex) {
        room.turnIndex -= 1;
      } else if (room.turnIndex >= room.players.length) {
        room.turnIndex = 0;
      }

      io.to(roomCode).emit('room:notice', {
        message: `${removed.name} đã ${reason === 'disconnect' ? 'mất kết nối' : 'rời phòng'}.`,
      });

      if (wasCurrentTurn) {
        clearRoomTimers(room);
        room.turnPhase = 'waiting_roll';
        room.validMoves = [];
        maybeScheduleBotTurn(room);
      }
    }
  } else {
    io.to(roomCode).emit('room:notice', {
      message: `${removed.name} đã ${reason === 'disconnect' ? 'mất kết nối' : 'rời phòng'}.`,
    });
  }

  broadcastRoom(room);
  broadcastPublicRooms();
}

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'co-ca-ngua-3d-server',
    activeRooms: rooms.size,
  });
});

io.on('connection', (socket) => {
  const initialToken = socket.handshake.auth?.token;
  const decodedAuth = verifyAuthToken(initialToken);
  socket.data.playerId = decodedAuth?.playerId || null;
  socket.data.ipHash = hashIp(extractClientIp(socket));
  socket.data.deviceFingerprint = sanitizeFingerprint(socket.handshake.auth?.deviceFingerprint);
  socket.data.lastGameActionAt = Date.now();
  const rawReconnect = String(socket.handshake.auth?.reconnectToken || '').trim();
  socket.data.reconnectToken = rawReconnect || crypto.randomUUID();
  socket.data.spectatingRoomCode = null;
  socket.emit('wormhole:state', getWorldWormholeState());
  socket.data.lastWorldMsgAt = 0;
  socket.data.lastMatchEmoteAt = 0;

  if (socket.data.playerId) {
    registerPlayerSocket(socket.data.playerId, socket.id);
    broadcastFriendPresence(io, socket.data.playerId);
  }

  console.log(
    `[Socket] Kết nối mới: ${socket.id}${socket.data.playerId ? ` (playerId=${socket.data.playerId})` : ' (Khách)'}`
  );

  // Kiểm tra nếu người chơi có trận đang đánh dở -> báo client để tự nối lại hoặc hiện banner
  emitActiveSessionIfAny(socket);

  socket.on('auth:sync', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const prevPlayerId = socket.data.playerId;
    const decoded = verifyAuthToken(payload.token);
    const nextPlayerId = decoded?.playerId || null;

    if (prevPlayerId && prevPlayerId !== nextPlayerId) {
      unregisterPlayerSocket(prevPlayerId, socket.id);
      broadcastFriendPresence(io, prevPlayerId);
    }

    socket.data.playerId = nextPlayerId;
    if (nextPlayerId) {
      registerPlayerSocket(nextPlayerId, socket.id);
      broadcastFriendPresence(io, nextPlayerId);
    }

    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;
    if (room) {
      const p = room.players.find((item) => item.id === socket.id);
      if (p) {
        p.playerId = socket.data.playerId;
        broadcastRoom(room);
      }
    } else {
      emitActiveSessionIfAny(socket);
    }
    reply({ ok: true, playerId: socket.data.playerId });
  });

  socket.on('room:create', async (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const {
      playerName,
      factionId,
      balancedMode = false,
      isPublic = true,
      isRanked = false,
    } = payload;

    if (!FACTION_IDS.includes(factionId)) {
      return reply({ ok: false, error: 'Phe đã chọn không hợp lệ.' });
    }

    removeSocketFromMatchmaking(socket.id);
    leaveSpectatingRoom(socket);
    leaveCurrentRoom(socket);

    const skillData = socket.data.playerId
      ? await loadPlayerSkillData(socket.data.playerId)
      : { level: 1, skillLevels: { [factionId]: { 1: 1, 2: 1 } }, profile: null };

    const code = generateRoomCode();
    const rankedFlag = Boolean(isRanked);
    const effectiveBalanced = rankedFlag ? true : Boolean(balancedMode);

    const player = {
      id: socket.id,
      playerId: socket.data.playerId || null,
      ipHash: socket.data.ipHash || null,
      deviceFingerprint: socket.data.deviceFingerprint || null,
      reconnectToken: socket.data.reconnectToken,
      disconnected: false,
      disconnectedAt: null,
      accountLevel: skillData.level || 1,
      rankPoints: skillData.profile?.rankPoints || 0,
      equippedDice: skillData.profile?.equippedDice || 'classic',
      equippedTrail: skillData.profile?.equippedTrail || 'none',
      skillLevels: skillData.skillLevels?.[factionId] || { 1: 1, 2: 1 },
      name: sanitizeName(playerName),
      factionId,
      rage: 0,
      silencedTurns: 0,
      kicksCount: 0,
      isBot: false,
    };

    const room = {
      code,
      hostId: socket.id,
      isPublic: isPublic !== false,
      isRanked: rankedFlag,
      balancedMode: effectiveBalanced,
      status: 'waiting',
      roundNumber: 1,
      activeEvent: null,
      boardTraps: [],
      turnIndex: 0,
      turnPhase: 'waiting_roll',
      lastRoll: null,
      validMoves: [],
      winner: null,
      gameState: null,
      timers: new Set(),
      abandonTimer: null,
      spectators: new Map(),
      players: [player],
    };

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;

    const serialized = serializeRoom(room);
    console.log(
      `[Room ${code}] ${player.name} (${factionId}, Lv.${player.accountLevel}) tạo phòng${
        room.isRanked ? ' [Đấu Hạng]' : room.balancedMode ? ' [Chế độ Cân Bằng]' : ''
      }${room.isPublic ? ' [Công Khai]' : ' [Riêng Tư]'}.`
    );
    io.to(code).emit('room:update', serialized);
    broadcastPublicRooms();
    reply({ ok: true, room: serialized });
  });

  socket.on('room:join', async (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = String(payload.roomCode || '').trim().toUpperCase();
    const { playerName, autoPickFaction = false } = payload;
    let factionId = payload.factionId;

    if (!roomCode || roomCode.length !== 5) {
      return reply({ ok: false, error: 'Mã phòng phải gồm đúng 5 ký tự.' });
    }

    const room = rooms.get(roomCode);
    if (!room) {
      return reply({ ok: false, error: `Không tìm thấy phòng "${roomCode}".` });
    }

    if (room.status !== 'waiting') {
      return reply({ ok: false, error: 'Phòng này đã bắt đầu trận đấu.' });
    }

    if (room.players.length >= 4) {
      return reply({ ok: false, error: 'Phòng đã đủ tối đa 4 người chơi.' });
    }

    if (!FACTION_IDS.includes(factionId)) {
      factionId = FACTION_IDS[0];
    }

    const factionTaken = room.players.some((p) => p.factionId === factionId);
    if (factionTaken) {
      if (autoPickFaction) {
        const freeFaction = FACTION_IDS.find((id) => !room.players.some((p) => p.factionId === id));
        if (!freeFaction) {
          return reply({ ok: false, error: 'Phòng đã đủ tối đa 4 người chơi.' });
        }
        factionId = freeFaction;
      } else {
        const takenName = FACTIONS[factionId]?.name || factionId;
        return reply({
          ok: false,
          error: `Phe "${takenName}" đã có người chọn trong phòng. Vui lòng chọn phe khác!`,
        });
      }
    }

    removeSocketFromMatchmaking(socket.id);
    leaveSpectatingRoom(socket);
    leaveCurrentRoom(socket);

    const skillData = socket.data.playerId
      ? await loadPlayerSkillData(socket.data.playerId)
      : { level: 1, skillLevels: { [factionId]: { 1: 1, 2: 1 } }, profile: null };

    const player = {
      id: socket.id,
      playerId: socket.data.playerId || null,
      ipHash: socket.data.ipHash || null,
      deviceFingerprint: socket.data.deviceFingerprint || null,
      reconnectToken: socket.data.reconnectToken,
      disconnected: false,
      disconnectedAt: null,
      accountLevel: skillData.level || 1,
      rankPoints: skillData.profile?.rankPoints || 0,
      equippedDice: skillData.profile?.equippedDice || 'classic',
      equippedTrail: skillData.profile?.equippedTrail || 'none',
      skillLevels: skillData.skillLevels?.[factionId] || { 1: 1, 2: 1 },
      name: sanitizeName(playerName),
      factionId,
      rage: 0,
      silencedTurns: 0,
      kicksCount: 0,
      isBot: false,
    };

    room.players.push(player);
    socket.join(roomCode);
    socket.data.roomCode = roomCode;

    const serialized = serializeRoom(room);
    console.log(`[Room ${roomCode}] ${player.name} (${factionId}) đã vào phòng.`);
    io.to(roomCode).emit('room:update', serialized);
    io.to(roomCode).emit('room:notice', {
      message: `${player.name} (${FACTIONS[factionId].shortName}) đã tham gia phòng!`,
    });
    broadcastPublicRooms();
    reply({ ok: true, room: serialized });
  });

  socket.on('rooms:list', (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    reply({ ok: true, rooms: getPublicRoomsList() });
  });

  socket.on('matchmaking:join', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const mode = payload.mode === 'ranked' ? 'ranked' : 'casual';
    const playerName = sanitizeName(payload.playerName);
    const factionId = FACTION_IDS.includes(payload.factionId) ? payload.factionId : FACTION_IDS[0];

    const existingRoomCode = socket.data.roomCode;
    const existingRoom = existingRoomCode ? rooms.get(existingRoomCode) : null;
    if (existingRoom && existingRoom.status === 'playing') {
      return reply({ ok: false, error: 'Bạn đang ở trong một trận đấu!' });
    }

    leaveSpectatingRoom(socket);
    leaveCurrentRoom(socket, 'matchmaking');
    removeSocketFromMatchmaking(socket.id);

    const queue = matchmakingQueues[mode];
    queue.push({
      socketId: socket.id,
      playerId: socket.data.playerId || null,
      playerName,
      factionId,
      mode,
      joinedAt: Date.now(),
    });

    console.log(
      `[Matchmaking] ${playerName} vào hàng chờ ${mode === 'ranked' ? 'Đấu Hạng' : 'Đấu Thường'} (${queue.length}/4)`
    );

    if (queue.length >= 4) {
      const batch = queue.splice(0, 4);
      launchMatchmakingRoom(mode, batch).catch((err) =>
        console.error('[Matchmaking] instant launch error:', err)
      );
      return reply({ ok: true, matchedImmediately: true, mode });
    }

    notifyQueueStatus(mode);
    return reply({
      ok: true,
      inQueue: true,
      mode,
      count: queue.length,
      maxPlayers: 4,
      remainingSeconds: Math.ceil(MATCHMAKING_TIMEOUT_MS / 1000),
    });
  });

  socket.on('matchmaking:cancel', (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    removeSocketFromMatchmaking(socket.id);
    socket.emit('matchmaking:status', { inQueue: false });
    reply({ ok: true });
  });

  socket.on('room:fill_bots', (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room) return reply({ ok: false, error: 'Bạn chưa ở trong phòng nào.' });
    if (room.hostId !== socket.id) {
      return reply({ ok: false, error: 'Chỉ chủ phòng mới có quyền thêm Bot.' });
    }
    if (room.status !== 'waiting') {
      return reply({ ok: false, error: 'Chỉ có thể thêm Bot khi đang ở phòng chờ.' });
    }

    const takenFactions = new Set(room.players.map((p) => p.factionId));
    const missingFactions = FACTION_IDS.filter((id) => !takenFactions.has(id));
    if (missingFactions.length === 0) {
      return reply({ ok: false, error: 'Phòng đã đủ cả 4 phe!' });
    }

    for (const factionId of missingFactions) {
      room.players.push({
        id: `bot_${factionId}`,
        playerId: null,
        accountLevel: room.isRanked ? 10 : 5,
        rankPoints: room.isRanked ? 300 : 0,
        equippedDice: 'classic',
        equippedTrail: 'none',
        skillLevels: { 1: 1, 2: 1 },
        name: `Bot ${FACTIONS[factionId].shortName}`,
        factionId,
        rage: 0,
        silencedTurns: 0,
        kicksCount: 0,
        isBot: true,
      });
    }

    const serialized = serializeRoom(room);
    console.log(`[Room ${roomCode}] Đã lấp đầy ${missingFactions.length} Bot.`);
    io.to(roomCode).emit('room:notice', {
      message: `🤖 Chủ phòng đã thêm ${missingFactions.length} Bot lấp đầy Tứ Giới!`,
    });
    io.to(roomCode).emit('room:update', serialized);
    broadcastPublicRooms();
    reply({ ok: true, room: serialized });
  });

  socket.on('room:leave', (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    if (leaveSpectatingRoom(socket)) {
      return reply({ ok: true, wasSpectator: true });
    }
    leaveCurrentRoom(socket, 'left');
    reply({ ok: true });
  });

  // ===== PHASE 12: TỰ ĐỘNG KẾT NỐI LẠI TRẬN (AUTO-RECONNECT) =====
  socket.on('room:reconnect', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const requestedCode = String(payload.roomCode || '').trim().toUpperCase() || null;
    if (payload.reconnectToken) {
      socket.data.reconnectToken = String(payload.reconnectToken).trim();
    }

    const found = findActiveMatchForSocket(socket, requestedCode);
    if (!found) {
      return reply({ ok: false, error: 'Trận đấu đã kết thúc hoặc không còn tồn tại.' });
    }

    const { room, player } = found;
    leaveSpectatingRoom(socket);
    removeSocketFromMatchmaking(socket.id);

    if (room.abandonTimer) {
      clearTimeout(room.abandonTimer);
      room.abandonTimer = null;
    }

    const oldSocketId = player.id;
    player.id = socket.id;
    player.disconnected = false;
    player.disconnectedAt = null;
    if (room.hostId === oldSocketId) {
      room.hostId = socket.id;
    }

    socket.join(room.code);
    socket.data.roomCode = room.code;

    if (player.playerId) {
      setPlayerPresenceState(player.playerId, 'in_match', room.code);
      broadcastFriendPresence(io, player.playerId);
    }

    const serialized = serializeRoom(room);
    console.log(`[Room ${room.code}] ⚡ ${player.name} đã kết nối lại trận đấu!`);
    io.to(room.code).emit('room:notice', {
      message: `⚡ ${player.name} đã kết nối lại trận đấu!`,
    });
    io.to(room.code).emit('room:update', serialized);
    return reply({ ok: true, room: serialized, reconnected: true });
  });

  // ===== PHASE 12: CHẾ ĐỘ KHÁN GIẢ (SPECTATE) =====
  socket.on('room:spectate', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = String(payload.roomCode || '').trim().toUpperCase();
    const room = rooms.get(roomCode);

    if (!room) {
      return reply({ ok: false, error: `Không tìm thấy phòng "${roomCode}".` });
    }
    if (room.status !== 'playing') {
      return reply({ ok: false, error: 'Phòng này chưa bắt đầu trận đấu để xem trực tiếp.' });
    }

    removeSocketFromMatchmaking(socket.id);
    leaveSpectatingRoom(socket);
    leaveCurrentRoom(socket, 'spectate');

    if (!room.spectators) room.spectators = new Map();
    room.spectators.set(socket.id, {
      id: socket.id,
      name: sanitizeName(payload.viewerName || 'Khán giả'),
    });

    socket.join(roomCode);
    socket.data.spectatingRoomCode = roomCode;

    const serialized = serializeRoom(room);
    console.log(`[Room ${roomCode}] 👁️ Khán giả tham gia xem (${room.spectators.size} người xem).`);
    broadcastRoom(room);
    broadcastPublicRooms();
    return reply({ ok: true, room: serialized, spectating: true });
  });

  socket.on('room:start', async (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room) return reply({ ok: false, error: 'Bạn chưa ở trong phòng nào.' });
    if (room.hostId !== socket.id) {
      return reply({ ok: false, error: 'Chỉ chủ phòng mới có quyền bắt đầu trận.' });
    }
    if (room.status === 'playing') {
      return reply({ ok: false, error: 'Trận đấu đã bắt đầu.' });
    }
    if (room.players.length < 2) {
      return reply({ ok: false, error: 'Cần ít nhất 2 người chơi (hoặc bấm Lấp đầy Bot).' });
    }

    const serialized = await startRoomMatch(room);
    reply({ ok: true, room: serialized });
  });

  socket.on('skill:cast', (payload = {}, callback) => {
    socket.data.lastGameActionAt = Date.now();
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room || room.status !== 'playing') {
      return reply({ ok: false, error: 'Trận đấu không hoạt động.' });
    }

    const currentPlayer = room.players[room.turnIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) {
      return reply({ ok: false, error: 'Chưa tới lượt của bạn!' });
    }

    const slot = Number(payload.skillSlot) === 2 ? 2 : 1;
    const check = canPlayerCastSkill(room, currentPlayer, slot);
    if (!check.ok) {
      return reply({ ok: false, error: check.reason });
    }

    const res = performSkillCast(room, currentPlayer, {
      skillSlot: slot,
      targetPieceId: payload.targetPieceId || null,
      targetTrackIndex: payload.targetTrackIndex ?? null,
      targetPlayerId: payload.targetPlayerId || null,
    });
    reply(res);
  });

  socket.on('dev:fillRage', (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room || room.status !== 'playing') {
      return reply({ ok: false, error: 'Cần đang trong trận đấu để test Nộ 100%.' });
    }

    const player = room.players.find((p) => p.id === socket.id);
    if (!player) {
      return reply({ ok: false, error: 'Không tìm thấy người chơi.' });
    }

    player.rage = 100;
    const serialized = serializeRoom(room);
    console.log(`[Room ${roomCode}] ⚡ [DEV] ${player.name} đã nạp nhanh 100% Nộ.`);
    io.to(roomCode).emit('room:update', serialized);
    reply({ ok: true, room: serialized });
  });

  socket.on('game:roll', (_payload, callback) => {
    socket.data.lastGameActionAt = Date.now();
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room) return reply({ ok: false, error: 'Bạn chưa ở trong phòng nào.' });
    if (room.status !== 'playing') {
      return reply({ ok: false, error: 'Trận đấu chưa bắt đầu.' });
    }

    const currentPlayer = room.players[room.turnIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) {
      return reply({ ok: false, error: 'Chưa tới lượt của bạn!' });
    }

    if (room.turnPhase !== 'waiting_roll') {
      return reply({ ok: false, error: 'Bạn đã đổ xúc xắc rồi, hãy chọn quân để đi!' });
    }

    const rollEvent = performRoll(room, currentPlayer);
    reply({ ok: true, roll: rollEvent, room: serializeRoom(room) });
  });

  socket.on('game:move', (payload = {}, callback) => {
    socket.data.lastGameActionAt = Date.now();
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room || room.status !== 'playing') {
      return reply({ ok: false, error: 'Trận đấu không hoạt động.' });
    }

    const currentPlayer = room.players[room.turnIndex];
    if (!currentPlayer || currentPlayer.id !== socket.id) {
      return reply({ ok: false, error: 'Chưa tới lượt của bạn!' });
    }

    if (room.turnPhase !== 'waiting_move') {
      return reply({ ok: false, error: 'Hãy đổ xúc xắc trước khi chọn quân!' });
    }

    const { pieceId } = payload;
    const move = (room.validMoves || []).find((m) => m.pieceId === pieceId);
    if (!move) {
      return reply({ ok: false, error: 'Nước đi không hợp lệ cho quân cờ này.' });
    }

    const result = performMove(room, currentPlayer, move);
    reply({ ok: true, result, room: serializeRoom(room) });
  });

  socket.on('chat:emoji', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room) return reply({ ok: false, error: 'Bạn cần vào phòng để thả emoji.' });

    const emoji = String(payload.emoji || '').trim();
    if (!ALLOWED_EMOJIS.has(emoji)) {
      return reply({ ok: false, error: 'Emoji không được hỗ trợ.' });
    }

    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return reply({ ok: false, error: 'Không tìm thấy người chơi.' });

    io.to(roomCode).emit('chat:emoji', {
      playerId: player.id,
      playerName: player.name,
      factionId: player.factionId,
      emoji,
      timestamp: Date.now(),
    });
    reply({ ok: true });
  });

  // ===== PHASE 10 REALTIME SOCIAL SOCKETS =====

  // 1. Chat Thế Giới (yêu cầu đăng nhập, chống spam 3s, tối đa 200 ký tự)
  socket.on('world:send', async (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    if (!socket.data.playerId) {
      return reply({ ok: false, error: 'Hãy đăng nhập tài khoản để nhắn Chat Thế Giới!' });
    }

    const now = Date.now();
    if (now - (socket.data.lastWorldMsgAt || 0) < 3000) {
      return reply({ ok: false, error: 'Nhắn chậm lại chút nhé (3 giây/tin)!' });
    }
    socket.data.lastWorldMsgAt = now;

    const saved = await saveWorldChatMessage(socket.data.playerId, payload.content);
    if (!saved.ok) return reply(saved);

    io.emit('world:message', saved.message);
    return reply({ ok: true, message: saved.message });
  });

  // 2. Chat Riêng 1-1 & Cập nhật Chuỗi Lửa 🔥
  socket.on('dm:send', async (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const senderId = socket.data.playerId;
    const receiverId = String(payload.receiverId || '').trim();
    if (!senderId) {
      return reply({ ok: false, error: 'Vui lòng đăng nhập để nhắn tin riêng.' });
    }

    const saved = await saveDirectMessage(senderId, receiverId, payload.content);
    if (!saved.ok) return reply(saved);

    const dmPayload = {
      message: saved.message,
      streak: saved.streak,
    };

    emitToPlayer(io, senderId, 'dm:receive', dmPayload);
    emitToPlayer(io, receiverId, 'dm:receive', dmPayload);

    if (saved.streak) {
      emitToPlayer(io, senderId, 'social:streak_updated', {
        friendId: receiverId,
        ...saved.streak,
      });
      emitToPlayer(io, receiverId, 'social:streak_updated', {
        friendId: senderId,
        ...saved.streak,
      });
      if (saved.streak.streakFrozen) {
        emitToPlayer(io, senderId, 'social:streak_frozen', {
          friendId: receiverId,
          ...saved.streak.streakFrozen,
        });
        emitToPlayer(io, receiverId, 'social:streak_frozen', {
          friendId: senderId,
          ...saved.streak.streakFrozen,
        });
      }
    }

    return reply({ ok: true, ...dmPayload });
  });

  // 3. Mời bạn bè vào phòng trực tiếp
  socket.on('social:invite_room', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const senderId = socket.data.playerId;
    const targetPlayerId = String(payload.targetPlayerId || '').trim();
    const roomCode = String(payload.roomId || socket.data.roomCode || '').trim().toUpperCase();

    if (!senderId) {
      return reply({ ok: false, error: 'Vui lòng đăng nhập để mời bạn bè.' });
    }
    const room = rooms.get(roomCode);
    if (!room || room.status !== 'waiting') {
      return reply({ ok: false, error: 'Phòng chờ không hợp lệ hoặc đã bắt đầu trận.' });
    }
    const targetPres = getPlayerPresence(targetPlayerId);
    if (targetPres.status === 'offline') {
      return reply({ ok: false, error: 'Người bạn này hiện đang Offline.' });
    }

    const meInRoom = room.players.find((p) => p.id === socket.id);
    emitToPlayer(io, targetPlayerId, 'social:room_invite', {
      roomCode: room.code,
      balancedMode: Boolean(room.balancedMode),
      fromPlayerId: senderId,
      fromName: meInRoom?.name || 'Bạn bè',
      playersCount: room.players.length,
      timestamp: Date.now(),
    });
    return reply({ ok: true });
  });

  // 4. Chat Nhanh & Emote theo Level trong trận (chống spam 2s/lần)
  socket.on('match:emote', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = String(payload.roomId || socket.data.roomCode || '').trim().toUpperCase();
    const room = roomCode ? rooms.get(roomCode) : null;
    if (!room) {
      return reply({ ok: false, error: 'Bạn chưa ở trong phòng đấu.' });
    }

    const player = room.players.find((p) => p.id === socket.id);
    if (!player) {
      return reply({ ok: false, error: 'Không tìm thấy người chơi trong phòng.' });
    }

    const now = Date.now();
    if (now - (socket.data.lastMatchEmoteAt || 0) < 2000) {
      return reply({ ok: false, error: 'Chờ 2 giây trước khi gửi tiếp!' });
    }

    const kind = payload.kind === 'text' ? 'text' : payload.kind === 'sticker' ? 'sticker' : 'emote';
    const value = String(payload.value || '').trim();

    if (kind === 'text') {
      if (!isQuickChatValid(value)) {
        return reply({ ok: false, error: 'Câu chat nhanh không hợp lệ.' });
      }
    } else if (kind === 'sticker') {
      if (!isAnimeStickerValid(value)) {
        return reply({ ok: false, error: 'Sticker Anime không hợp lệ.' });
      }
    } else {
      if (!isEmoteUnlocked(value, player.accountLevel || 1)) {
        return reply({ ok: false, error: 'Bạn chưa đủ Level để mở khóa Emote này!' });
      }
    }

    socket.data.lastMatchEmoteAt = now;
    const evt = {
      roomCode: room.code,
      playerId: player.id,
      playerName: player.name,
      factionId: player.factionId,
      accountLevel: player.accountLevel || 1,
      kind,
      value,
      timestamp: now,
    };

    io.to(room.code).emit('match:emote', evt);
    return reply({ ok: true, event: evt });
  });

  // 5. Voice Chat WebRTC Signaling trực tiếp trong phòng đấu
  socket.on('voice:join', (_payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;
    if (!room) return reply({ ok: false, error: 'Bạn chưa ở trong phòng.' });
    if (!room.voicePeers) room.voicePeers = new Set();

    const existingPeers = Array.from(room.voicePeers).filter((sid) => sid !== socket.id);
    room.voicePeers.add(socket.id);
    socket.to(room.code).emit('voice:peer_joined', { socketId: socket.id });
    return reply({ ok: true, peers: existingPeers });
  });

  socket.on('voice:leave', () => {
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;
    if (room?.voicePeers?.has(socket.id)) {
      room.voicePeers.delete(socket.id);
      socket.to(room.code).emit('voice:peer_left', { socketId: socket.id });
    }
  });

  socket.on('voice:signal', (payload = {}) => {
    const targetSocketId = String(payload.targetSocketId || '').trim();
    if (!targetSocketId || !payload.data) return;
    io.to(targetSocketId).emit('voice:signal', {
      fromSocketId: socket.id,
      data: payload.data,
    });
  });

  socket.on('voice:speaking', (payload = {}) => {
    const roomCode = socket.data.roomCode;
    if (!roomCode) return;
    socket.to(roomCode).emit('voice:speaking', {
      playerId: socket.id,
      speaking: Boolean(payload.speaking),
    });
  });

  socket.on('suthi:join', async (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    await loadWorldBossFromDb();
    if (socket.data.playerId) {
      await getOrCreateSuthiProfile(socket.data.playerId);
    }
    socket.join('suthi:raid');
    const name = String(payload?.displayName || socket.data.displayName || 'Chiến Binh').slice(0, 32);
    registerRaiderSocket(socket.id, socket.data.playerId || null, name);
    const nowMs = Date.now();
    const snapshot = getBossPublicState(nowMs);
    const players = getActiveRaidPlayersList(nowMs);
    io.to('suthi:raid').emit('suthi:boss_state', snapshot);
    io.to('suthi:raid').emit('suthi:players_update', players);
    return reply({ ok: true, boss: snapshot, players });
  });

  socket.on('suthi:move', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const pid = socket.data.playerId || socket.id;
    const players = moveRaiderPosition(io, pid, payload?.x, payload?.y);
    return reply({ ok: true, players });
  });

  socket.on('suthi:player_move', (payload = {}) => {
    const pid = socket.data.playerId || socket.id;
    updateRaiderTransform3D(socket, pid, payload);
  });

  socket.on('suthi:perfect_dodge', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const pid = socket.data.playerId || socket.id;
    const res = recordPerfectDodge3D(io, pid, payload?.aoeId);
    return reply(res);
  });

  socket.on('suthi:aoe_stun', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const pid = socket.data.playerId || socket.id;
    const res = recordAoeStun3D(io, pid, payload?.aoeId);
    return reply(res);
  });

  socket.on('suthi:leave', (_payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    socket.leave('suthi:raid');
    if (unregisterRaiderSocket(socket.id)) {
      const nowMs = Date.now();
      io.to('suthi:raid').emit('suthi:boss_state', getBossPublicState(nowMs));
      io.to('suthi:raid').emit('suthi:players_update', getActiveRaidPlayersList(nowMs));
    }
    return reply({ ok: true });
  });

  socket.on('disconnect', () => {
    if (unregisterRaiderSocket(socket.id)) {
      const nowMs = Date.now();
      io.to('suthi:raid').emit('suthi:boss_state', getBossPublicState(nowMs));
      io.to('suthi:raid').emit('suthi:players_update', getActiveRaidPlayersList(nowMs));
    }
    const voiceRoom = socket.data.roomCode ? rooms.get(socket.data.roomCode) : null;
    if (voiceRoom?.voicePeers?.has(socket.id)) {
      voiceRoom.voicePeers.delete(socket.id);
      socket.to(voiceRoom.code).emit('voice:peer_left', { socketId: socket.id });
    }
    console.log(`[Socket] Ngắt kết nối: ${socket.id}`);
    const pid = socket.data.playerId;
    removeSocketFromMatchmaking(socket.id);
    leaveSpectatingRoom(socket);
    const keptInPlayingMatch = handleDisconnectFromPlayingRoom(socket);
    if (!keptInPlayingMatch) {
      leaveCurrentRoom(socket, 'disconnect');
    }
    if (pid) {
      unregisterPlayerSocket(pid, socket.id);
      broadcastFriendPresence(io, pid);
      if (!keptInPlayingMatch) {
        resetContinuousPlay(pid).catch(() => {});
      }
    }
  });
});

// Bộ đếm thời gian chơi liên tiếp thật (30s/nhịp, chống AFK) cho mốc Link Ref 30 phút & Nhiệm vụ 15 phút
setInterval(async () => {
  const now = Date.now();
  const tickedIds = new Set();
  for (const room of rooms.values()) {
    if (room.status !== 'playing') continue;
    for (const p of room.players) {
      if (p.isBot || p.disconnected || !p.playerId || tickedIds.has(p.playerId)) continue;
      const sock = io.sockets.sockets.get(p.id);
      if (!sock) continue;
      // Chỉ tính chơi thật nếu có tương tác trong 150s gần nhất (chống treo tab AFK)
      const idleMs = now - (sock.data.lastGameActionAt || 0);
      if (idleMs > 150000) continue;
      tickedIds.add(p.playerId);
      recordActivePlayTick(p.playerId, 30, (paidInfo) => {
        emitToPlayer(io, paidInfo.referrerId, 'rewards:ref_paid', paidInfo);
      }).catch(() => {});
    }
  }
}, 30000);

// Kết nối Hook tạo phòng đấu tự động cho Giải Đấu Loại Trực Tiếp 3 Ngày (5k)
async function spawnTournamentMatchRoom({ tournamentId, stage, label, participants }) {
  const code = generateRoomCode();
  const room = {
    code,
    hostId: null,
    isPublic: true,
    isRanked: false,
    balancedMode: true, // Giải đấu luôn Cân Bằng tuyệt đối (tắt buff xúc xắc, khóa Skill Lv.1)
    tournamentMeta: { tournamentId, stage, label },
    status: 'waiting',
    spectators: new Set(),
    roundNumber: 1,
    activeEvent: null,
    boardTraps: [],
    turnIndex: 0,
    turnPhase: 'waiting_roll',
    lastRoll: null,
    validMoves: [],
    winner: null,
    gameState: null,
    timers: new Set(),
    players: [],
  };

  const usedFactions = new Set();
  const attachedSockets = [];

  for (let i = 0; i < participants.length && i < 4; i++) {
    const part = participants[i];
    const preferred = FACTION_IDS.includes(part.faction) && !usedFactions.has(part.faction)
      ? part.faction
      : FACTION_IDS.find((id) => !usedFactions.has(id));
    if (!preferred) break;
    usedFactions.add(preferred);

    if (part.isBot) {
      room.players.push({
        id: `bot_${preferred}_${code}`,
        playerId: null,
        accountLevel: 10,
        factionLevel: 5,
        rankPoints: 0,
        equippedDice: 'classic',
        equippedTrail: 'none',
        skillLevels: { 1: 1, 2: 1 },
        name: part.displayName || `Bot ${FACTIONS[preferred].shortName}`,
        factionId: preferred,
        rage: 0,
        silencedTurns: 0,
        kicksCount: 0,
        skillsCastCount: 0,
        isBot: true,
      });
      continue;
    }

    // Tìm socket đang online của thí sinh
    let foundSock = null;
    for (const s of io.sockets.sockets.values()) {
      if (s.data?.playerId === part.playerId) {
        foundSock = s;
        break;
      }
    }

    const rTok = foundSock?.data?.reconnectToken || crypto.randomBytes(8).toString('hex');
    const seatId = foundSock ? foundSock.id : `tour_seat_${part.playerId}`;
    if (!room.hostId) room.hostId = seatId;

    room.players.push({
      id: seatId,
      playerId: part.playerId,
      reconnectToken: rTok,
      accountLevel: 1,
      factionLevel: 1,
      rankPoints: 0,
      equippedDice: 'classic',
      equippedTrail: 'none',
      skillLevels: { 1: 1, 2: 1 },
      name: part.displayName || 'Chiến Binh',
      factionId: preferred,
      rage: 0,
      silencedTurns: 0,
      kicksCount: 0,
      skillsCastCount: 0,
      isBot: false,
      disconnected: !foundSock,
    });

    if (foundSock) {
      leaveCurrentRoom(foundSock, 'tournament_transfer');
      leaveSpectatingRoom(foundSock);
      removeSocketFromMatchmaking(foundSock.id);
      foundSock.join(code);
      foundSock.data.roomCode = code;
      attachedSockets.push(foundSock);
    }
  }

  if (!room.hostId && room.players[0]) {
    room.hostId = room.players[0].id;
  }

  rooms.set(code, room);
  for (const s of attachedSockets) {
    s.emit('tournament:match_ready', { roomCode: code, stage, label });
  }
  await startRoomMatch(room);
  return room;
}

configureTournamentHooks({
  io,
  emitToPlayer,
  spawnTournamentMatchRoom,
});

// Kiểm tra tự động chốt mùa Đấu Hạng 2 tuần & chu kỳ Giải Đấu 3 ngày mỗi 5 phút
setInterval(() => {
  checkAndSettleRankedSeason({
    onSettled: (res) => {
      if (res?.settled) {
        io.emit('ranked:season_settled', {
          seasonNumber: res.settledSeasonNumber,
          payouts: res.payouts,
        });
      }
    },
  }).catch(() => {});
  syncActiveTournamentCycle().catch(() => {});
}, 5 * 60 * 1000);

httpServer.listen(PORT, () => {
  console.log(`🚀 Server Cờ Cá Ngựa 3D: Tứ Giới Đại Chiến đang chạy tại http://localhost:${PORT}`);
  checkAndSettleRankedSeason().catch(() => {});
  syncActiveTournamentCycle().catch(() => {});
  startWormholeScheduler(io);
  startSuthiBossLoop(io);
});
