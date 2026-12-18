import './ui/styles.css';
import { FACTIONS } from '../../shared/factions.js';
import { getBackgroundById } from '../../shared/backgrounds.js';
import { SceneManager } from './scene/SceneManager.js';
import { socketClient } from './network/socketClient.js';
import { authClient } from './network/authClient.js';
import { audioManager } from './core/audioManager.js';
import { LobbyUI } from './ui/LobbyUI.js';
import { HudUI } from './ui/HudUI.js';
import { SkillCutIn } from './ui/SkillCutIn.js';
import { AuthUI } from './ui/AuthUI.js';
import { ProfileUI } from './ui/ProfileUI.js';

const canvasContainer = document.getElementById('canvas-container');
const toastStageEl = document.getElementById('toast-stage');
const lobbyOverlayEl = document.getElementById('lobby-overlay');
const arenaHudEl = document.getElementById('arena-hud');

const sceneManager = new SceneManager(canvasContainer);
const skillCutIn = new SkillCutIn();

let currentRoom = null;
let currentProfile = null;
let isTargetingSkill = false;

function applyGraphicsChange(level) {
  const preset = sceneManager.setGraphicsLevel(level);
  lobbyUI.syncGraphicsButtons(preset.id);
  hudUI.syncGraphicsButtons(preset.id);
  hudUI.appendLog(`Đồ họa chuyển sang mức: ${preset.label}`);
}

function applyProfileState(profile) {
  currentProfile = profile || null;
  const bgId = currentProfile ? currentProfile.selectedBg : authClient.getGuestBackground();
  sceneManager.setBackground(bgId);
  profileUI.setProfile(currentProfile, bgId);
  if (currentProfile?.displayName) {
    lobbyUI.setDefaultPlayerName(currentProfile.displayName);
  }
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

async function submitSkillCast(targetPieceId = null) {
  isTargetingSkill = false;
  sceneManager.setSkillTargets([]);
  if (!currentRoom) return;

  const res = await socketClient.castSkill(targetPieceId);
  if (!res.ok) {
    hudUI.showFloatingToast(res.error);
    if (currentRoom) syncAllUI(currentRoom);
  }
}

function cancelSkillTargeting() {
  if (!isTargetingSkill) return;
  isTargetingSkill = false;
  sceneManager.setSkillTargets([]);
  if (currentRoom) syncAllUI(currentRoom);
}

function handleClickSkillCard() {
  if (!currentRoom || currentRoom.status !== 'playing') return;
  if (currentRoom.currentTurnPlayerId !== socketClient.id) return;
  if (currentRoom.turnPhase !== 'waiting_roll') return;

  if (isTargetingSkill) {
    cancelSkillTargeting();
    return;
  }

  const me = currentRoom.players.find((p) => p.id === socketClient.id);
  const myFaction = me ? FACTIONS[me.factionId] : null;
  if (!me || !myFaction || (me.rage || 0) < 100) return;

  if (!myFaction.requiresTarget) {
    submitSkillCast(null);
    return;
  }

  const targets = currentRoom.skillTargets || [];
  if (targets.length === 0) {
    hudUI.showFloatingToast('Hiện chưa có mục tiêu hợp lệ trên đường đi chính.');
    return;
  }

  isTargetingSkill = true;
  syncAllUI(currentRoom);
}

const lobbyUI = new LobbyUI(lobbyOverlayEl, {
  initialGraphicsLevel: sceneManager.graphicsLevel,
  onChangeGraphics: applyGraphicsChange,
  onCreateRoom: async ({ playerName, factionId }) => {
    const finalName = playerName?.trim() || currentProfile?.displayName || '';
    const res = await socketClient.createRoom({ playerName: finalName, factionId });
    if (!res.ok) {
      lobbyUI.setError(res.error);
      return;
    }
    hudUI.appendLog(`Đã tạo phòng ${res.room.code}`);
    syncAllUI(res.room);
  },
  onJoinRoom: async ({ roomCode, playerName, factionId }) => {
    const finalName = playerName?.trim() || currentProfile?.displayName || '';
    const res = await socketClient.joinRoom({ roomCode, playerName: finalName, factionId });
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
    isTargetingSkill = false;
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

const authUI = new AuthUI({
  onLogin: async ({ username, password }) => {
    const res = await authClient.login({ username, password });
    if (res.ok && res.profile) {
      applyProfileState(res.profile);
      await socketClient.syncAuth(authClient.getToken());
      hudUI.showFloatingToast(`👋 Chào mừng trở lại, ${res.profile.displayName}!`);
    }
    return res;
  },
  onRegister: async ({ username, password, displayName }) => {
    const res = await authClient.register({ username, password, displayName });
    if (res.ok && res.profile) {
      applyProfileState(res.profile);
      await socketClient.syncAuth(authClient.getToken());
      hudUI.showFloatingToast(`🎉 Đăng ký thành công! Chào ${res.profile.displayName}!`);
    }
    return res;
  },
});

const profileUI = new ProfileUI(lobbyUI.getProfileSlot(), {
  onOpenAuth: (mode) => authUI.open(mode),
  onLogout: async () => {
    authClient.clearToken();
    applyProfileState(null);
    await socketClient.syncAuth('');
    hudUI.showFloatingToast('🚪 Đã đăng xuất (chuyển về Chế độ Khách).');
  },
  onSelectBackground: async (bgId) => {
    const bg = getBackgroundById(bgId);
    if (currentProfile) {
      const res = await authClient.updateBackground(bgId);
      if (!res.ok) return res;
      applyProfileState(res.profile);
      hudUI.showFloatingToast(`${bg.icon} Đã chuyển không gian: ${bg.name}`);
      return res;
    }

    // Chế độ Khách: lưu local cho các nền Lv.1
    authClient.setGuestBackground(bgId);
    sceneManager.setBackground(bgId);
    profileUI.setSelectedBackground(bgId);
    hudUI.showFloatingToast(`${bg.icon} Đã chuyển không gian: ${bg.name}`);
    return { ok: true };
  },
});

const hudUI = new HudUI(arenaHudEl, toastStageEl, {
  initialGraphicsLevel: sceneManager.graphicsLevel,
  initialMuted: audioManager.isMuted(),
  onChangeGraphics: applyGraphicsChange,
  onToggleAudio: () => {
    const muted = audioManager.toggleMute();
    hudUI.syncAudioButton(muted);
    hudUI.showFloatingToast(muted ? '🔇 Đã tắt âm thanh' : '🔊 Đã bật âm thanh');
  },
  onResetCamera: () => {
    sceneManager.resetCamera();
    hudUI.showFloatingToast('🎥 Đã đặt lại góc nhìn chuẩn');
  },
  onTestFillRage: async () => {
    const res = await socketClient.devFillRage();
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
      return;
    }
    audioManager.play('event');
    hudUI.showFloatingToast('⚡ [TEST] Đã nạp đầy 100% Nộ!', { extraClass: 'skill-toast' });
    if (res.room) syncAllUI(res.room);
  },
  onLeaveRoom: async () => {
    isTargetingSkill = false;
    hudUI.setProgressionSummary(null);
    await socketClient.leaveRoom();
    hudUI.appendLog('Bạn đã rời trận.');
    syncAllUI(null);
  },
  onRematch: async () => {
    hudUI.setProgressionSummary(null);
    const res = await socketClient.startGame();
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
  onRollDice: async () => {
    cancelSkillTargeting();
    const res = await socketClient.rollDice();
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
  onClickSkillCard: handleClickSkillCard,
  onSelectSkillTarget: (pieceId) => submitSkillCast(pieceId),
  onCancelSkillTarget: cancelSkillTargeting,
  onSelectMove: (pieceId) => submitMove(pieceId),
  onSendEmoji: async (emoji) => {
    const res = await socketClient.sendEmoji(emoji);
    if (!res.ok) {
      hudUI.showFloatingToast(res.error);
    }
  },
});

sceneManager.setMoveSelectionHandler((move) => submitMove(move.pieceId));
sceneManager.setSkillTargetHandler((pieceId) => submitSkillCast(pieceId));

function syncAllUI(room) {
  currentRoom = room;
  const myId = socketClient.id;

  if (
    !room ||
    room.status !== 'playing' ||
    room.currentTurnPlayerId !== myId ||
    room.turnPhase !== 'waiting_roll'
  ) {
    isTargetingSkill = false;
  }

  lobbyUI.update(room, myId);
  hudUI.update(room, myId, { targetingSkill: isTargetingSkill });

  if (!room || room.status === 'waiting') {
    sceneManager.setActiveFaction(null);
    sceneManager.setValidMoves([]);
    sceneManager.setSkillTargets([]);
    sceneManager.syncPieces([], false, false);
    return;
  }

  const shieldActive = room.activeEvent?.id === 'sanctuary_shield';
  sceneManager.syncPieces(room.pieces, true, shieldActive);
  sceneManager.setActiveFaction(room.status === 'playing' ? room.currentTurnFactionId : null);

  if (isTargetingSkill) {
    sceneManager.setValidMoves([]);
    sceneManager.setSkillTargets(room.skillTargets || []);
  } else {
    sceneManager.setSkillTargets([]);
    const isMyMovePhase =
      room.status === 'playing' &&
      room.currentTurnPlayerId === myId &&
      room.turnPhase === 'waiting_move';
    sceneManager.setValidMoves(isMyMovePhase ? room.validMoves || [] : []);
  }
}

async function restoreSavedSession() {
  // Áp dụng nền đã lưu local ngay lập tức trong lúc chờ API
  sceneManager.setBackground(authClient.getGuestBackground());
  profileUI.setProfile(null, authClient.getGuestBackground());

  if (!authClient.getToken()) return;
  const res = await authClient.fetchProfile();
  if (res.ok && res.profile) {
    applyProfileState(res.profile);
    if (socketClient.connected) {
      socketClient.syncAuth(authClient.getToken());
    }
  }
}

// Sự kiện Socket.io
socketClient.on('connect', () => {
  lobbyUI.setConnectionState('online', 'Đã kết nối Server');
  hudUI.appendLog('Kết nối thành công tới server.');
  const token = authClient.getToken();
  if (token) {
    socketClient.syncAuth(token);
  }
});

socketClient.on('disconnect', () => {
  isTargetingSkill = false;
  lobbyUI.setConnectionState('offline', 'Mất kết nối');
  hudUI.appendLog('Mất kết nối với server.');
  syncAllUI(null);
});

socketClient.on('connect_error', () => {
  lobbyUI.setConnectionState('offline', 'Đang đánh thức máy chủ...');
});

socketClient.on('room:update', (room) => {
  syncAllUI(room);
});

socketClient.on('room:notice', ({ message }) => {
  if (message) hudUI.appendLog(message);
});

socketClient.on('game:started', (room) => {
  isTargetingSkill = false;
  hudUI.setProgressionSummary(null);
  hudUI.appendLog('⚔️ Trận đấu Tứ Giới Đại Chiến đã bắt đầu!', 'win');
  sceneManager.resetCamera();
  syncAllUI(room);
});

socketClient.on('game:rolled', (data) => {
  const [d1, d2] = data.dice;
  audioManager.play('dice');
  sceneManager.playDiceRoll(d1, d2, data.factionId);

  const extra = data.bonusTurn ? ' (ĐÔI / 1-6 - Thưởng lượt!)' : '';
  const noMoveText = data.noMoves ? ' — Hết nước đi!' : '';
  hudUI.appendLog(`🎲 ${data.playerName} tung [${d1}, ${d2}] = ${data.total}${extra}${noMoveText}`);
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('skill:cast', (data) => {
  isTargetingSkill = false;
  sceneManager.setSkillTargets([]);

  skillCutIn.play(data.casterFactionId);
  audioManager.play(data.skillId);
  setTimeout(() => {
    sceneManager.playSkillCast(data);
  }, 220);

  hudUI.appendLog(data.summary, 'win');
  hudUI.showFloatingToast(data.summary, { extraClass: 'skill-toast' });
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('event:triggered', (data) => {
  const evt = data.event;
  audioManager.play('event');
  const text = `${evt.icon} SỰ KIỆN VÒNG ${data.roundNumber}: ${evt.name} — ${evt.description}`;
  hudUI.appendLog(text, 'win');
  hudUI.showFloatingToast(`${evt.icon} ${evt.name}! ${evt.description}`, {
    extraClass: 'event-toast',
  });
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
  audioManager.play('victory');
  const text = `🏆 ${data.winner.playerName} (${data.winner.factionName}) ĐÃ CHIẾN THẮNG!`;
  hudUI.appendLog(text, 'win');
  hudUI.showFloatingToast(text, { borderColor: '#f5d061' });
  if (data.room) {
    syncAllUI(data.room);
  }
});

socketClient.on('progression:updated', (data) => {
  hudUI.setProgressionSummary(data);
  if (!data.isGuest && data.profile) {
    applyProfileState(data.profile);
    if (data.levelUp) {
      audioManager.play('event');
      hudUI.showFloatingToast(
        `🎉 LÊN CẤP Lv.${data.newLevel}! (+${data.levelsGained} Điểm Kỹ Năng)`,
        { extraClass: 'skill-toast' }
      );
    }
  }
});

socketClient.on('chat:emoji', (data) => {
  const faction = FACTIONS[data.factionId];
  hudUI.showFloatingToast(`${data.emoji} ${data.playerName}`, {
    borderColor: faction?.hexColor || '',
  });
  hudUI.appendLog(`${data.playerName} thả ${data.emoji}`);
});

if (socketClient.connected) {
  lobbyUI.setConnectionState('online', 'Đã kết nối Server');
}
restoreSavedSession();
hudUI.appendLog(`Mức đồ họa khởi động: ${sceneManager.preset.label}`);
