import crypto from 'node:crypto';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { FACTIONS, FACTION_IDS } from '../../shared/factions.js';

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

function serializeRoom(room) {
  const currentTurnPlayer =
    room.status === 'playing' && room.players[room.turnIndex]
      ? room.players[room.turnIndex]
      : null;

  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    turnIndex: room.turnIndex,
    currentTurnPlayerId: currentTurnPlayer ? currentTurnPlayer.id : null,
    currentTurnFactionId: currentTurnPlayer ? currentTurnPlayer.factionId : null,
    lastRoll: room.lastRoll,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      factionId: p.factionId,
      factionName: FACTIONS[p.factionId]?.name || p.factionId,
      isHost: p.id === room.hostId,
    })),
  };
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

  if (room.players.length === 0) {
    rooms.delete(roomCode);
    console.log(`[Room ${roomCode}] Đã đóng phòng do không còn người chơi.`);
    return;
  }

  // Chuyển quyền chủ phòng nếu chủ phòng rời đi
  if (room.hostId === removed.id) {
    room.hostId = room.players[0].id;
  }

  // Điều chỉnh lượt chơi nếu đang trong trận
  if (room.status === 'playing') {
    if (room.players.length < 2) {
      room.status = 'waiting';
      room.turnIndex = 0;
      room.lastRoll = null;
      io.to(roomCode).emit('room:notice', {
        message: `${removed.name} đã ${reason === 'disconnect' ? 'mất kết nối' : 'rời phòng'}. Trận đấu tạm quay về phòng chờ.`,
      });
    } else {
      if (playerIdx < room.turnIndex) {
        room.turnIndex -= 1;
      } else if (room.turnIndex >= room.players.length) {
        room.turnIndex = 0;
      }
      io.to(roomCode).emit('room:notice', {
        message: `${removed.name} đã ${reason === 'disconnect' ? 'mất kết nối' : 'rời phòng'}.`,
      });
    }
  } else {
    io.to(roomCode).emit('room:notice', {
      message: `${removed.name} đã ${reason === 'disconnect' ? 'mất kết nối' : 'rời phòng'}.`,
    });
  }

  io.to(roomCode).emit('room:update', serializeRoom(room));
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
    };

    const room = {
      code,
      hostId: socket.id,
      status: 'waiting',
      turnIndex: 0,
      lastRoll: null,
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
      return reply({ ok: false, error: 'Cần ít nhất 2 người chơi để bắt đầu trận.' });
    }

    room.status = 'playing';
    room.turnIndex = 0;
    room.lastRoll = null;

    const serialized = serializeRoom(room);
    console.log(`[Room ${roomCode}] Trận đấu bắt đầu với ${room.players.length} người chơi.`);
    io.to(roomCode).emit('game:started', serialized);
    io.to(roomCode).emit('room:update', serialized);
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

    // Tung 2 xúc xắc công bằng bằng crypto.randomInt(1, 7) phía server
    const dice1 = crypto.randomInt(1, 7);
    const dice2 = crypto.randomInt(1, 7);
    const total = dice1 + dice2;
    const isDouble = dice1 === dice2;
    const bonusTurn = isDouble;

    if (!bonusTurn) {
      room.turnIndex = (room.turnIndex + 1) % room.players.length;
    }

    const rollResult = {
      playerId: currentPlayer.id,
      playerName: currentPlayer.name,
      factionId: currentPlayer.factionId,
      dice: [dice1, dice2],
      total,
      isDouble,
      bonusTurn,
      timestamp: Date.now(),
    };

    room.lastRoll = rollResult;
    const serialized = serializeRoom(room);

    console.log(
      `[Room ${roomCode}] ${currentPlayer.name} đổ [${dice1}, ${dice2}] (Tổng ${total}${bonusTurn ? ' - ĐÔI! Thêm lượt' : ''})`
    );

    io.to(roomCode).emit('game:rolled', {
      ...rollResult,
      room: serialized,
    });
    io.to(roomCode).emit('room:update', serialized);
    reply({ ok: true, roll: rollResult, room: serialized });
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
