import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { FACTIONS, FACTION_IDS } from '../../shared/factions.js';
import {
  applyMove,
  computeValidMoves,
  createInitialGameState,
  rollDicePair,
} from './gameEngine.js';
import { chooseBestMove } from './botAI.js';

const PORT = Number(process.env.PORT) || 3001;
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ALLOWED_EMOJIS = new Set(['😂', '🔥', '👏', '😡', '😎', '💀', '🎉', '🐴']);

const app = express();
app.use(cors());
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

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

function serializeRoom(room) {
  const currentTurnPlayer =
    room.status === 'playing' && room.players[room.turnIndex]
      ? room.players[room.turnIndex]
      : null;

  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status, // 'waiting' | 'playing' | 'finished'
    turnIndex: room.turnIndex,
    turnPhase: room.turnPhase, // 'waiting_roll' | 'waiting_move' | 'animating' | 'finished'
    currentTurnPlayerId: currentTurnPlayer ? currentTurnPlayer.id : null,
    currentTurnFactionId: currentTurnPlayer ? currentTurnPlayer.factionId : null,
    lastRoll: room.lastRoll,
    validMoves: room.validMoves || [],
    winner: room.winner || null,
    pieces: room.gameState ? room.gameState.pieces : [],
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      factionId: p.factionId,
      factionName: FACTIONS[p.factionId]?.name || p.factionId,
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

  if (!keepSamePlayer) {
    room.turnIndex = (room.turnIndex + 1) % room.players.length;
  }
  room.turnPhase = 'waiting_roll';
  room.validMoves = [];
  broadcastRoom(room);
  maybeScheduleBotTurn(room);
}

function performRoll(room, player) {
  const roll = rollDicePair();
  const validMoves = computeValidMoves(room.gameState, player.factionId, roll);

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
    `[Room ${room.code}] ${player.name} đổ [${roll.dice[0]}, ${roll.dice[1]}] = ${roll.total} | ${validMoves.length} nước hợp lệ`
  );

  if (validMoves.length === 0) {
    room.turnPhase = 'animating';
    io.to(room.code).emit('game:rolled', {
      ...rollEvent,
      room: serializeRoom(room),
    });
    broadcastRoom(room);

    // Không có nước đi hợp lệ -> tự chuyển lượt sau 1.2 giây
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

  // Nếu là Bot -> tự chọn nước đi thông minh sau 850ms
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
      850
    );
  }

  return rollEvent;
}

function performMove(room, player, move) {
  room.turnPhase = 'animating';
  room.validMoves = [];

  const result = applyMove(room.gameState, move);
  const bonusTurn = Boolean(room.lastRoll?.bonusTurn);

  const movePayload = {
    playerId: player.id,
    playerName: player.name,
    factionId: player.factionId,
    move,
    movedPiece: result.movedPiece,
    kicked: result.kicked,
    bonusTurn,
    room: serializeRoom(room),
  };

  io.to(room.code).emit('piece:moved', movePayload);

  if (result.kicked) {
    const victimPlayer = room.players.find((p) => p.factionId === result.kicked.victimFactionId);
    const kickPayload = {
      ...result.kicked,
      attackerName: player.name,
      victimName: victimPlayer?.name || FACTIONS[result.kicked.victimFactionId]?.shortName,
      timestamp: Date.now(),
    };
    console.log(
      `[Room ${room.code}] 💥 ${kickPayload.attackerName} ĐÁ bay quân của ${kickPayload.victimName} tại ô ${result.kicked.atTrackIndex}!`
    );
    io.to(room.code).emit('piece:kicked', kickPayload);
  }

  const animDurationMs = Math.min(2400, Math.max(650, move.path.length * 165 + 320));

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
      () => {
        io.to(room.code).emit('game:finished', {
          winner: room.winner,
          room: serializeRoom(room),
        });
        broadcastRoom(room);
      },
      animDurationMs
    );
    return result;
  }

  broadcastRoom(room);

  // Chờ hoạt ảnh nhảy hoàn tất rồi chuyển lượt (hoặc giữ lượt nếu thưởng lượt)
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
  const humanPlayers = room.players.filter((p) => !p.isBot);

  if (humanPlayers.length === 0) {
    clearRoomTimers(room);
    rooms.delete(roomCode);
    console.log(`[Room ${roomCode}] Đã đóng phòng do không còn người chơi thật.`);
    return;
  }

  // Chuyển quyền chủ phòng sang người chơi thật đầu tiên
  if (room.hostId === removed.id) {
    room.hostId = humanPlayers[0].id;
  }

  if (room.status === 'playing') {
    if (room.players.length < 2) {
      clearRoomTimers(room);
      room.status = 'waiting';
      room.turnPhase = 'waiting_roll';
      room.turnIndex = 0;
      room.lastRoll = null;
      room.validMoves = [];
      room.gameState = null;
      io.to(roomCode).emit('room:notice', {
        message: `${removed.name} đã ${reason === 'disconnect' ? 'mất kết nối' : 'rời phòng'}. Trận đấu tạm quay về phòng chờ.`,
      });
    } else {
      // Xóa quân của người rời khỏi bàn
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
  console.log(`[Socket] Kết nối mới: ${socket.id}`);

  socket.on('room:create', (payload = {}, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const { playerName, factionId } = payload;

    if (!FACTION_IDS.includes(factionId)) {
      return reply({ ok: false, error: 'Phe đã chọn không hợp lệ.' });
    }

    leaveCurrentRoom(socket);

    const code = generateRoomCode();
    const player = {
      id: socket.id,
      name: sanitizeName(playerName),
      factionId,
      isBot: false,
    };

    const room = {
      code,
      hostId: socket.id,
      status: 'waiting',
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
    console.log(`[Room ${code}] ${player.name} (${factionId}) đã tạo phòng.`);
    io.to(code).emit('room:update', serialized);
    reply({ ok: true, room: serialized });
  });

  socket.on('room:join', (payload = {}, callback) => {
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

    const player = {
      id: socket.id,
      name: sanitizeName(playerName),
      factionId,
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

    if (!room) {
      return reply({ ok: false, error: 'Bạn chưa ở trong phòng nào.' });
    }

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
        name: `Bot ${FACTIONS[factionId].shortName}`,
        factionId,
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

  socket.on('room:start', (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room) {
      return reply({ ok: false, error: 'Bạn chưa ở trong phòng nào.' });
    }

    if (room.hostId !== socket.id) {
      return reply({ ok: false, error: 'Chỉ chủ phòng mới có quyền bắt đầu trận.' });
    }

    if (room.status === 'playing') {
      return reply({ ok: false, error: 'Trận đấu đã bắt đầu.' });
    }

    if (room.players.length < 2) {
      return reply({ ok: false, error: 'Cần ít nhất 2 người chơi (hoặc bấm Lấp đầy Bot).' });
    }

    clearRoomTimers(room);
    room.status = 'playing';
    room.turnIndex = 0;
    room.turnPhase = 'waiting_roll';
    room.lastRoll = null;
    room.validMoves = [];
    room.winner = null;
    room.gameState = createInitialGameState(room.players);

    const serialized = serializeRoom(room);
    console.log(`[Room ${roomCode}] Trận đấu bắt đầu với ${room.players.length} phe.`);
    io.to(roomCode).emit('game:started', serialized);
    io.to(roomCode).emit('room:update', serialized);
    maybeScheduleBotTurn(room);
    reply({ ok: true, room: serialized });
  });

  socket.on('game:roll', (_payload, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const roomCode = socket.data.roomCode;
    const room = roomCode ? rooms.get(roomCode) : null;

    if (!room) {
      return reply({ ok: false, error: 'Bạn chưa ở trong phòng nào.' });
    }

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

    if (!room) {
      return reply({ ok: false, error: 'Bạn cần vào phòng để thả emoji.' });
    }

    const emoji = String(payload.emoji || '').trim();
    if (!ALLOWED_EMOJIS.has(emoji)) {
      return reply({ ok: false, error: 'Emoji không được hỗ trợ.' });
    }

    const player = room.players.find((p) => p.id === socket.id);
    if (!player) {
      return reply({ ok: false, error: 'Không tìm thấy thông tin người chơi.' });
    }

    const eventData = {
      playerId: player.id,
      playerName: player.name,
      factionId: player.factionId,
      emoji,
      timestamp: Date.now(),
    };

    io.to(roomCode).emit('chat:emoji', eventData);
    reply({ ok: true });
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Ngắt kết nối: ${socket.id}`);
    leaveCurrentRoom(socket, 'disconnect');
  });
});

httpServer.listen(PORT, () => {
  console.log(`🚀 Server Cờ Cá Ngựa 3D: Tứ Giới Đại Chiến đang chạy tại http://localhost:${PORT}`);
});
