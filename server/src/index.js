import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { FACTIONS, FACTION_IDS } from '../../shared/factions.js';
import { isEmoteUnlocked, isQuickChatValid } from '../../shared/social.js';
import {
  applyMove,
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
import { createSocialRouter } from './socialRoutes.js';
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
app.use(express.json());
app.use('/api', authRoutes);
app.use('/api', skillRoutes);
app.use('/api', missionRoutes);

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: corsOriginHandler,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

app.use('/api', createSocialRouter(io));

/** @type {Map<string, object>} */
const rooms = new Map();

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

  return {
    code: room.code,
    hostId: room.hostId,
    balancedMode: Boolean(room.balancedMode),
    status: room.status,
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
  const roll = rollDicePair();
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

  if (player.isBot) {
    scheduleRoomTimer(
      room,
      () => {
        if (room.status !== 'playing' || room.turnPhase !== 'waiting_move') return;
        const current = room.players[room.turnIndex];
        if (!current || current.id !== player.id) return;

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

    scheduleRoomTimer(
      room,
      async () => {
        io.to(room.code).emit('game:finished', {
          winner: room.winner,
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
            }
          }
        }

        for (const p of room.players) {
          if (!p.isBot && p.playerId) {
            setPlayerPresenceState(p.playerId, 'online', room.code);
            broadcastFriendPresence(io, p.playerId);
          }
        }

        // Cộng EXP, lên cấp & cập nhật tiến độ Nhiệm Vụ + Thống kê trọn đời cho người chơi đã đăng nhập
        for (const p of room.players) {
          if (p.isBot) continue;
          const isWinner = p.factionId === result.winnerFactionId;
          const kicksCount = p.kicksCount || 0;
          const skillsCastCount = p.skillsCastCount || 0;

          if (p.playerId) {
            const prog = await awardPlayerMatchProgression(p.playerId, {
              isWinner,
              kicksCount,
            });
            const missionSummary = await recordMatchMissions(p.playerId, {
              isWinner,
              kicksCount,
              skillsCastCount,
            });
            if (prog) {
              io.to(p.id).emit('progression:updated', {
                isGuest: false,
                ...prog,
                unclaimedMissions: missionSummary?.unclaimedCount ?? 0,
              });
            }
          } else {
            const potential = calculateMatchExp({ isWinner, kicksCount });
            io.to(p.id).emit('progression:updated', {
              isGuest: true,
              isWinner,
              kicksCount,
              baseExp: potential.baseExp,
              kickBonus: potential.kickBonus,
              gainedExp: potential.totalGained,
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

function maybeScheduleBotTurn(room) {
  if (room.status !== 'playing' || room.turnPhase !== 'waiting_roll') return;
  const current = room.players[room.turnIndex];
  if (!current || !current.isBot) return;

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
  socket.data.lastWorldMsgAt = 0;
  socket.data.lastMatchEmoteAt = 0;

  if (socket.data.playerId) {
    registerPlayerSocket(socket.data.playerId, socket.id);
    broadcastFriendPresence(io, socket.data.playerId);
  }

  console.log(
    `[Socket] Kết nối mới: ${socket.id}${socket.data.playerId ? ` (playerId=${socket.data.playerId})` : ' (Khách)'}`
  );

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
    }
    reply({ ok: true, playerId: socket.data.playerId });
  });

  socket.on('room:create', async (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const { playerName, factionId, balancedMode = false } = payload;

    if (!FACTION_IDS.includes(factionId)) {
      return reply({ ok: false, error: 'Phe đã chọn không hợp lệ.' });
    }

    leaveCurrentRoom(socket);

    const skillData = socket.data.playerId
      ? await loadPlayerSkillData(socket.data.playerId)
      : { level: 1, skillLevels: { [factionId]: { 1: 1, 2: 1 } } };

    const code = generateRoomCode();
    const player = {
      id: socket.id,
      playerId: socket.data.playerId || null,
      accountLevel: skillData.level || 1,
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
      balancedMode: Boolean(balancedMode),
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
      players: [player],
    };

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;

    const serialized = serializeRoom(room);
    console.log(
      `[Room ${code}] ${player.name} (${factionId}, Lv.${player.accountLevel}) tạo phòng${
        room.balancedMode ? ' [Chế độ Cân Bằng]' : ''
      }.`
    );
    io.to(code).emit('room:update', serialized);
    reply({ ok: true, room: serialized });
  });

  socket.on('room:join', async (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = String(payload.roomCode || '').trim().toUpperCase();
    const { playerName, factionId } = payload;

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
      return reply({ ok: false, error: 'Phe đã chọn không hợp lệ.' });
    }

    const factionTaken = room.players.some((p) => p.factionId === factionId);
    if (factionTaken) {
      const takenName = FACTIONS[factionId]?.name || factionId;
      return reply({
        ok: false,
        error: `Phe "${takenName}" đã có người chọn trong phòng. Vui lòng chọn phe khác!`,
      });
    }

    leaveCurrentRoom(socket);

    const skillData = socket.data.playerId
      ? await loadPlayerSkillData(socket.data.playerId)
      : { level: 1, skillLevels: { [factionId]: { 1: 1, 2: 1 } } };

    const player = {
      id: socket.id,
      playerId: socket.data.playerId || null,
      accountLevel: skillData.level || 1,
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
    reply({ ok: true, room: serialized });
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
        accountLevel: 5,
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
    reply({ ok: true, room: serialized });
  });

  socket.on('room:leave', (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    leaveCurrentRoom(socket, 'left');
    reply({ ok: true });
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

    // Nạp lại cấp độ kỹ năng mới nhất từ Supabase trước khi bắt đầu trận (nếu không phải balancedMode)
    for (const p of room.players) {
      if (!p.isBot && p.playerId) {
        const fresh = await loadPlayerSkillData(p.playerId);
        p.accountLevel = fresh.level;
        p.skillLevels = fresh.skillLevels?.[p.factionId] || { 1: 1, 2: 1 };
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
    console.log(`[Room ${roomCode}] Trận đấu bắt đầu với ${room.players.length} phe.`);
    io.to(roomCode).emit('game:started', serialized);
    io.to(roomCode).emit('room:update', serialized);
    maybeScheduleBotTurn(room);
    reply({ ok: true, room: serialized });
  });

  socket.on('skill:cast', (payload = {}, callback) => {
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

    const kind = payload.kind === 'text' ? 'text' : 'emote';
    const value = String(payload.value || '').trim();

    if (kind === 'text') {
      if (!isQuickChatValid(value)) {
        return reply({ ok: false, error: 'Câu chat nhanh không hợp lệ.' });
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

  socket.on('disconnect', () => {
    console.log(`[Socket] Ngắt kết nối: ${socket.id}`);
    const pid = socket.data.playerId;
    leaveCurrentRoom(socket, 'disconnect');
    if (pid) {
      unregisterPlayerSocket(pid, socket.id);
      broadcastFriendPresence(io, pid);
    }
  });
});

httpServer.listen(PORT, () => {
  console.log(`🚀 Server Cờ Cá Ngựa 3D: Tứ Giới Đại Chiến đang chạy tại http://localhost:${PORT}`);
});
