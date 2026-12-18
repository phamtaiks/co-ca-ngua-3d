import { io } from 'socket.io-client';
import { authClient } from './authClient.js';

const RAW_SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
export const SERVER_URL = String(RAW_SERVER_URL).trim().replace(/\/+$/, '');

class SocketClient {
  constructor() {
    this.socket = io(SERVER_URL, {
      autoConnect: true,
      transports: ['polling', 'websocket'],
      auth: {
        token: authClient.getToken() || '',
      },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 5000,
    });
  }

  syncAuth(token = '') {
    this.socket.auth = { token: token || '' };
    return this.emitWithAck('auth:sync', { token: token || '' });
  }

  get id() {
    return this.socket.id;
  }

  get connected() {
    return this.socket.connected;
  }

  on(event, handler) {
    this.socket.on(event, handler);
  }

  off(event, handler) {
    this.socket.off(event, handler);
  }

  emitWithAck(event, payload = {}) {
    return new Promise((resolve) => {
      if (!this.socket.connected) {
        resolve({ ok: false, error: 'Chưa kết nối tới server (cổng 3001).' });
        return;
      }
      this.socket.timeout(5000).emit(event, payload, (err, response) => {
        if (err) {
          resolve({ ok: false, error: 'Server không phản hồi kịp thời.' });
          return;
        }
        resolve(response || { ok: false, error: 'Phản hồi không hợp lệ.' });
      });
    });
  }

  createRoom({ playerName, factionId, balancedMode = false, isPublic = true, isRanked = false }) {
    return this.emitWithAck('room:create', {
      playerName,
      factionId,
      balancedMode,
      isPublic,
      isRanked,
    });
  }

  joinRoom({ roomCode, playerName, factionId, autoPickFaction = false }) {
    return this.emitWithAck('room:join', {
      roomCode,
      playerName,
      factionId,
      autoPickFaction,
    });
  }

  fetchPublicRooms() {
    return this.emitWithAck('rooms:list');
  }

  joinMatchmaking({ mode = 'casual', playerName, factionId }) {
    return this.emitWithAck('matchmaking:join', { mode, playerName, factionId });
  }

  cancelMatchmaking() {
    return this.emitWithAck('matchmaking:cancel');
  }

  fillBots() {
    return this.emitWithAck('room:fill_bots');
  }

  leaveRoom() {
    return this.emitWithAck('room:leave');
  }

  startGame() {
    return this.emitWithAck('room:start');
  }

  rollDice() {
    return this.emitWithAck('game:roll');
  }

  movePiece(pieceId) {
    return this.emitWithAck('game:move', { pieceId });
  }

  castSkill(payload = {}) {
    if (typeof payload === 'string' || payload === null) {
      return this.emitWithAck('skill:cast', { skillSlot: 1, targetPieceId: payload });
    }
    return this.emitWithAck('skill:cast', payload);
  }

  devFillRage() {
    return this.emitWithAck('dev:fillRage');
  }

  sendEmoji(emoji) {
    return this.emitWithAck('chat:emoji', { emoji });
  }

  sendWorldMessage(content) {
    return this.emitWithAck('world:send', { content });
  }

  sendDirectMessage(receiverId, content) {
    return this.emitWithAck('dm:send', { receiverId, content });
  }

  inviteFriendToRoom(targetPlayerId, roomId) {
    return this.emitWithAck('social:invite_room', { targetPlayerId, roomId });
  }

  sendMatchEmote({ roomId, kind, value }) {
    return this.emitWithAck('match:emote', { roomId, kind, value });
  }
}

export const socketClient = new SocketClient();
