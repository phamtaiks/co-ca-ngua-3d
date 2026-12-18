import './ui/styles.css';
import { FACTIONS } from '../../shared/factions.js';
import { SceneManager } from './scene/SceneManager.js';
import { socketClient } from './network/socketClient.js';
import { LobbyUI } from './ui/LobbyUI.js';
import { HudUI } from './ui/HudUI.js';

const canvasContainer = document.getElementById('canvas-container');
const toastStageEl = document.getElementById('toast-stage');
const lobbyOverlayEl = document.getElementById('lobby-overlay');
const arenaHudEl = document.getElementById('arena-hud');

const sceneManager = new SceneManager(canvasContainer);
let currentRoom = null;

function applyGraphicsChange(level) {
  const preset = sceneManager.setGraphicsLevel(level);
  lobbyUI.syncGraphicsButtons(preset.id);
  hudUI.syncGraphicsButtons(preset.id);
  hudUI.appendLog(`Đồ họa chuyển sang mức: ${preset.label}`);
}

async function submitMove(pieceId) {
  if (!currentRoom || currentRoom.status !== 'playing') return;
  if (currentRoom.currentTurnPlayerId !== socketClient.id) return;
  if (currentRoom.turnPhase !== 'waiting_move') return;

  sceneManager.setValidMoves([]);
  const res = await socketClient.movePiece(pieceId);
  if (!res.ok) {
    hudUI.showFloatingToast(res.error);
    if (currentRoom) syncAllUI(currentRoom);
  }
}

const lobbyUI = new LobbyUI(lobbyOverlayEl, {
  initialGraphicsLevel: sceneManager.graphicsLevel,
  onChangeGraphics: applyGraphicsChange,
  onCreateRoom: async ({ playerName, factionId }) => {
    const res = await socketClient.createRoom({ playerName, factionId });
    if (!res.ok) {
      lobbyUI.setError(res.error);
      return;
    }
    hudUI.appendLog(`Đã tạo phòng ${res.room.code}`);
    syncAllUI(res.room);
  },
  onJoinRoom: async ({ roomCode, playerName, factionId }) => {
    const res = await socketClient.joinRoom({ roomCode, playerName, factionId });
    if (!res.ok) {
      lobbyUI.setError(res.error);
      return;
    }
    hudUI.appendLog(`Đã vào phòng ${res.room.code}`);
    syncAllUI(res.room);
  },
  onCopyCode: async () => {
    if (!currentRoom) return;
    try {
      await navigator.clipboard.writeText(currentRoom.code);
      hudUI.showFloatingToast(`📋 Đã sao chép mã phòng: ${currentRoom.code}`);
    } catch {
      hudUI.showFloatingToast(`Mã phòng: ${currentRoom.code}`);
    }
  },
  onLeaveRoom: async () => {
    await socketClient.leaveRoom();
    hudUI.appendLog('Bạn đã rời phòng.');
    syncAllUI(null);
  },
  onFillBots: async () => {
    const res = await socketClient.fillBots();
    if (!res.ok) {
      lobbyUI.setError(res.error);
      return;
    }
    syncAllUI(res.room);
  },
  onStartGame: async () => {
    const res = await socketClient.startGame();
    if (!res.ok) {
      lobbyUI.setError(res.error);
    }
  },
});

const hudUI = new HudUI(arenaHudEl, toastStageEl, {
  initialGraphicsLevel: sceneManager.graphicsLevel,
  onChangeGraphics: applyGraphicsChange,
  onResetCamera: () => {
    sceneManager.resetCamera();
    hudUI.showFloatingToast('🎥 Đã đặt lại góc nhìn chuẩn');
  },
  onLeaveRoom: async () => {
    await socketClient.leaveRoom();
    hudUI.appendLog('Bạn đã rời trận.');
    syncAllUI(null);
  },
  onRematch: async () => {
    const res = await socketClient.startGame();
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
  onRollDice: async () => {
    const res = await socketClient.rollDice();
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
  onSelectMove: (pieceId) => submitMove(pieceId),
  onSendEmoji: async (emoji) => {
    const res = await socketClient.sendEmoji(emoji);
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
});

sceneManager.setMoveSelectionHandler((move) => submitMove(move.pieceId));

function syncAllUI(room) {
  currentRoom = room;
  const myId = socketClient.id;

  lobbyUI.update(room, myId);
  hudUI.update(room, myId);

  if (!room || room.status === 'waiting') {
    sceneManager.setActiveFaction(null);
    sceneManager.setValidMoves([]);
    sceneManager.syncPieces([], false);
    return;
  }

  sceneManager.syncPieces(room.pieces, true);
  sceneManager.setActiveFaction(room.status === 'playing' ? room.currentTurnFactionId : null);

  const isMyMovePhase =
    room.status === 'playing' &&
    room.currentTurnPlayerId === myId &&
    room.turnPhase === 'waiting_move';

  sceneManager.setValidMoves(isMyMovePhase ? room.validMoves || [] : []);
}

// Sự kiện Socket.io (giữ nguyên toàn bộ giao thức Giai đoạn 3)
socketClient.on('connect', () => {
  lobbyUI.setConnectionState('online', 'Đã kết nối Server');
  hudUI.appendLog('Kết nối thành công tới server.');
});

socketClient.on('disconnect', () => {
  lobbyUI.setConnectionState('offline', 'Mất kết nối');
  hudUI.appendLog('Mất kết nối với server.');
  syncAllUI(null);
});

socketClient.on('connect_error', () => {
  lobbyUI.setConnectionState('offline', 'Chưa mở Server :3001');
});

socketClient.on('room:update', (room) => {
  syncAllUI(room);
});

socketClient.on('room:notice', ({ message }) => {
  if (message) hudUI.appendLog(message);
});

socketClient.on('game:started', (room) => {
  hudUI.appendLog('⚔️ Trận đấu Tứ Giới Đại Chiến đã bắt đầu!', 'win');
  sceneManager.resetCamera();
  syncAllUI(room);
});

socketClient.on('game:rolled', (data) => {
  const [d1, d2] = data.dice;
  sceneManager.playDiceRoll(d1, d2, data.factionId);

  const extra = data.bonusTurn ? ' (ĐÔI / 1-6 - Thưởng lượt!)' : '';
  const noMoveText = data.noMoves ? ' — Hết nước đi!' : '';
  hudUI.appendLog(`🎲 ${data.playerName} tung [${d1}, ${d2}] = ${data.total}${extra}${noMoveText}`);
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('piece:moved', (data) => {
  sceneManager.setValidMoves([]);
  sceneManager.playMoveAnimation(data.move);
  hudUI.appendLog(`🐴 ${data.playerName}: ${data.move.description}`);
});

socketClient.on('piece:kicked', (data) => {
  sceneManager.playKickAnimation(data);
  const text = `💥 ${data.attackerName} ĐÁ bay chiến mã của ${data.victimName} về chuồng!`;
  hudUI.appendLog(text, 'kick');
  hudUI.showFloatingToast(text, { extraClass: 'kick-toast' });
});

socketClient.on('game:finished', (data) => {
  const text = `🏆 ${data.winner.playerName} (${data.winner.factionName}) ĐÃ CHIẾN THẮNG!`;
  hudUI.appendLog(text, 'win');
  hudUI.showFloatingToast(text, { borderColor: '#f5d061' });
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('chat:emoji', (data) => {
  const faction = FACTIONS[data.factionId];
  hudUI.showFloatingToast(`${data.emoji} ${data.playerName}`, {
    borderColor: faction?.hexColor || '',
  });
  hudUI.appendLog(`${data.playerName} thả ${data.emoji}`);
});

hudUI.appendLog(`Mức đồ họa khởi động: ${sceneManager.preset.label}`);
