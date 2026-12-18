import { FACTIONS, FACTION_LIST } from '../../shared/factions.js';
import { SceneManager } from './scene/SceneManager.js';
import { socketClient } from './network/socketClient.js';

const canvasContainer = document.getElementById('canvas-container');
const sceneManager = new SceneManager(canvasContainer);

let selectedFactionId = FACTION_LIST[0].id;
let currentRoom = null;
let lastRollTimestamp = 0;

// Phần tử DOM
const connBadge = document.getElementById('conn-badge');
const turnBanner = document.getElementById('turn-banner');
const graphicsSwitcher = document.getElementById('graphics-switcher');
const lobbyView = document.getElementById('lobby-view');
const roomView = document.getElementById('room-view');
const playerNameInput = document.getElementById('player-name');
const factionGrid = document.getElementById('faction-grid');
const btnCreateRoom = document.getElementById('btn-create-room');
const roomCodeInput = document.getElementById('room-code-input');
const btnJoinRoom = document.getElementById('btn-join-room');
const roomCodeDisplay = document.getElementById('room-code-display');
const btnCopyCode = document.getElementById('btn-copy-code');
const btnLeaveRoom = document.getElementById('btn-leave-room');
const playerCountEl = document.getElementById('player-count');
const playerListEl = document.getElementById('player-list');
const hostLobbyActions = document.getElementById('host-lobby-actions');
const btnFillBots = document.getElementById('btn-fill-bots');
const btnStartGame = document.getElementById('btn-start-game');
const victoryCard = document.getElementById('victory-card');
const victoryTitle = document.getElementById('victory-title');
const victorySub = document.getElementById('victory-sub');
const btnRematch = document.getElementById('btn-rematch');
const gameControls = document.getElementById('game-controls');
const turnLabel = document.getElementById('turn-label');
const die1El = document.getElementById('die-1');
const die2El = document.getElementById('die-2');
const diceTotalEl = document.getElementById('dice-total');
const diceDetailEl = document.getElementById('dice-detail');
const btnRollDice = document.getElementById('btn-roll-dice');
const movesContainer = document.getElementById('moves-container');
const validMovesList = document.getElementById('valid-moves-list');
const emojiBar = document.getElementById('emoji-bar');
const toastStage = document.getElementById('toast-stage');
const errorMsgEl = document.getElementById('error-msg');
const logBox = document.getElementById('log-box');

// Bản đồ chấm xúc xắc trên lưới 3x3 (index 0..8)
const DIE_PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function renderDieFace(el, value, animate = false) {
  const active = new Set(DIE_PIPS[value] || []);
  el.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const pip = document.createElement('span');
    const isRed = value === 1 || value === 4;
    pip.className = `pip ${active.has(i) ? 'on' : ''} ${isRed ? 'red' : ''}`;
    el.appendChild(pip);
  }
  if (animate) {
    el.classList.remove('rolling');
    void el.offsetWidth;
    el.classList.add('rolling');
  }
}

function setError(message = '') {
  errorMsgEl.textContent = message;
}

function appendLog(message, type = '') {
  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;
  const time = new Date().toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  entry.textContent = `[${time}] ${message}`;
  logBox.prepend(entry);
  while (logBox.children.length > 40) {
    logBox.removeChild(logBox.lastChild);
  }
}

function showFloatingToast(text, { borderColor = '', extraClass = '' } = {}) {
  const toast = document.createElement('div');
  toast.className = `floating-toast ${extraClass}`;
  if (borderColor) toast.style.borderColor = borderColor;
  toast.textContent = text;
  const randomOffset = (Math.random() - 0.5) * 140;
  toast.style.left = `calc(50% + ${randomOffset}px)`;
  toastStage.appendChild(toast);
  setTimeout(() => toast.remove(), 2350);
}

function renderFactionButtons() {
  factionGrid.innerHTML = '';
  for (const faction of FACTION_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `faction-btn ${selectedFactionId === faction.id ? 'selected' : ''}`;
    btn.style.borderColor = selectedFactionId === faction.id ? faction.hexColor : '';
    btn.innerHTML = `
      <span class="faction-btn-title">
        <span style="color:${faction.hexColor}">${faction.icon}</span>
        <span>${faction.shortName}</span>
      </span>
      <span class="faction-btn-ult">${faction.ultimateName}</span>
    `;
    btn.addEventListener('click', () => {
      selectedFactionId = faction.id;
      renderFactionButtons();
    });
    factionGrid.appendChild(btn);
  }
}

function syncGraphicsButtons(activeLevel) {
  const buttons = graphicsSwitcher.querySelectorAll('.seg-btn');
  buttons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.level === activeLevel);
  });
}

graphicsSwitcher.addEventListener('click', (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  const preset = sceneManager.setGraphicsLevel(btn.dataset.level);
  syncGraphicsButtons(preset.id);
  appendLog(`Đã chuyển mức đồ họa sang: ${preset.label}`);
});

async function submitMove(pieceId) {
  if (!currentRoom || currentRoom.status !== 'playing') return;
  if (currentRoom.currentTurnPlayerId !== socketClient.id) return;
  if (currentRoom.turnPhase !== 'waiting_move') return;

  setError('');
  sceneManager.setValidMoves([]);
  movesContainer.classList.add('hidden');

  const res = await socketClient.movePiece(pieceId);
  if (!res.ok) {
    setError(res.error);
    if (currentRoom) renderRoom(currentRoom);
  }
}

sceneManager.setMoveSelectionHandler((move) => {
  submitMove(move.pieceId);
});

function renderRoom(room) {
  currentRoom = room;

  if (!room) {
    lobbyView.classList.remove('hidden');
    roomView.classList.add('hidden');
    turnBanner.classList.add('hidden');
    sceneManager.setActiveFaction(null);
    sceneManager.setValidMoves([]);
    sceneManager.syncPieces([], false);
    return;
  }

  lobbyView.classList.add('hidden');
  roomView.classList.remove('hidden');
  roomCodeDisplay.textContent = room.code;
  playerCountEl.textContent = String(room.players.length);

  const myId = socketClient.id;
  const isHost = room.hostId === myId;
  const isWaiting = room.status === 'waiting';
  const isPlaying = room.status === 'playing';
  const isFinished = room.status === 'finished';
  const isMyTurn = isPlaying && room.currentTurnPlayerId === myId;

  // Đồng bộ vị trí quân trên bàn cờ 3D
  sceneManager.syncPieces(room.pieces, !isWaiting);

  // Danh sách người chơi kèm số quân đã vào chuồng đích
  playerListEl.innerHTML = '';
  for (const p of room.players) {
    const faction = FACTIONS[p.factionId];
    const homeCount = (room.pieces || []).filter(
      (pc) => pc.factionId === p.factionId && pc.state === 'home'
    ).length;

    const li = document.createElement('li');
    li.className = `player-item ${isPlaying && p.id === room.currentTurnPlayerId ? 'active-turn' : ''}`;

    const left = document.createElement('span');
    left.style.display = 'flex';
    left.style.alignItems = 'center';
    left.style.gap = '6px';

    const dot = document.createElement('span');
    dot.className = 'player-dot';
    dot.style.background = faction?.hexColor || '#fff';

    const label = document.createElement('span');
    const youTag = p.id === myId ? ' (Bạn)' : '';
    const hostTag = p.isHost ? ' 👑' : '';
    const botTag = p.isBot ? ' 🤖' : '';
    label.textContent = `${p.name}${youTag}${hostTag}${botTag}`;
    left.append(dot, label);

    const right = document.createElement('span');
    right.style.color = faction?.hexColor || '#94a3b8';
    right.style.fontWeight = '600';
    const progressTag = !isWaiting ? ` [${homeCount}/4]` : '';
    right.textContent = `${faction ? faction.icon : ''} ${faction?.shortName || p.factionId}${progressTag}`;

    li.append(left, right);
    playerListEl.appendChild(li);
  }

  // Nút điều khiển của chủ phòng ở sảnh chờ
  if (isWaiting && isHost) {
    hostLobbyActions.classList.remove('hidden');
    btnFillBots.classList.toggle('hidden', room.players.length >= 4);
    btnStartGame.disabled = room.players.length < 2;
    btnStartGame.textContent =
      room.players.length < 2
        ? '⏳ Cần ≥ 2 phe (hoặc bấm Lấp đầy Bot)'
        : `⚔️ Bắt đầu trận (${room.players.length} phe)`;
  } else {
    hostLobbyActions.classList.add('hidden');
  }

  // Màn hình chiến thắng
  if (isFinished && room.winner) {
    victoryCard.classList.remove('hidden');
    const wf = FACTIONS[room.winner.factionId];
    victoryTitle.textContent = `🏆 ${room.winner.playerName} CHIẾN THẮNG!`;
    victorySub.textContent = `Phe ${wf?.name || room.winner.factionId} đã đưa đủ 4 chiến mã về đích!`;
    btnRematch.classList.toggle('hidden', !isHost);
  } else {
    victoryCard.classList.add('hidden');
  }

  // Khu vực điều khiển khi trận đang diễn ra
  if (isPlaying) {
    gameControls.classList.remove('hidden');
    const activePlayer = room.players.find((p) => p.id === room.currentTurnPlayerId);
    const activeFaction = FACTIONS[room.currentTurnFactionId];

    let phaseHint = '';
    if (room.turnPhase === 'waiting_roll') {
      phaseHint = isMyTurn ? 'Hãy bấm Đổ xúc xắc!' : 'Đang đổ xúc xắc...';
    } else if (room.turnPhase === 'waiting_move') {
      phaseHint = isMyTurn ? 'Click quân phát sáng trên bàn 3D để đi!' : 'Đang chọn nước đi...';
    } else {
      phaseHint = 'Đang di chuyển quân cờ...';
    }

    turnBanner.classList.remove('hidden');
    turnBanner.style.borderColor = activeFaction?.hexColor || '#facc15';
    turnBanner.innerHTML = `
      <span style="color:${activeFaction?.hexColor || '#fde047'}">${activeFaction?.icon || '⚔️'}</span>
      <span>${isMyTurn ? 'LƯỢT CỦA BẠN' : `Lượt: ${activePlayer?.name || '...'}`}</span>
      <span style="color:#94a3b8; font-weight:500">• ${phaseHint}</span>
    `;

    turnLabel.textContent = isMyTurn
      ? `🔥 LƯỢT BẠN — ${phaseHint}`
      : `⏳ ${activePlayer?.name || '...'} — ${phaseHint}`;
    turnLabel.style.color = isMyTurn ? '#fde047' : '#94a3b8';

    btnRollDice.disabled = !(isMyTurn && room.turnPhase === 'waiting_roll');
    sceneManager.setActiveFaction(room.currentTurnFactionId);

    if (room.lastRoll) {
      const [d1, d2] = room.lastRoll.dice;
      const isNewRoll = room.lastRoll.timestamp !== lastRollTimestamp;
      if (isNewRoll) {
        lastRollTimestamp = room.lastRoll.timestamp;
        renderDieFace(die1El, d1, true);
        renderDieFace(die2El, d2, true);
      }
      const bonusNote = room.lastRoll.bonusTurn ? ' • ĐÔI / 1-6 (Thưởng lượt!)' : '';
      diceTotalEl.textContent = `Tổng: ${room.lastRoll.total}${bonusNote}`;
      diceDetailEl.textContent = `${room.lastRoll.playerName} vừa tung [${d1}, ${d2}]`;
    } else {
      lastRollTimestamp = 0;
      renderDieFace(die1El, 1, false);
      renderDieFace(die2El, 6, false);
      diceTotalEl.textContent = 'Sẵn sàng đổ xúc xắc';
      diceDetailEl.textContent = 'Đổ Đôi hoặc cặp 1-6 để xuất quân & thêm lượt';
    }

    // Hiển thị các nước đi hợp lệ cho người chơi đang tới lượt
    if (isMyTurn && room.turnPhase === 'waiting_move' && room.validMoves?.length > 0) {
      sceneManager.setValidMoves(room.validMoves);
      movesContainer.classList.remove('hidden');
      validMovesList.innerHTML = '';

      for (const move of room.validMoves) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `move-option-btn ${move.kickTarget ? 'kick' : ''}`;
        btn.textContent = move.description;
        btn.addEventListener('click', () => submitMove(move.pieceId));
        validMovesList.appendChild(btn);
      }
    } else {
      sceneManager.setValidMoves([]);
      movesContainer.classList.add('hidden');
    }
  } else {
    gameControls.classList.add('hidden');
    turnBanner.classList.add('hidden');
    sceneManager.setValidMoves([]);
    sceneManager.setActiveFaction(null);
  }
}

// Sự kiện nút HUD
btnCreateRoom.addEventListener('click', async () => {
  setError('');
  const res = await socketClient.createRoom({
    playerName: playerNameInput.value,
    factionId: selectedFactionId,
  });
  if (!res.ok) {
    setError(res.error);
    return;
  }
  appendLog(`Đã tạo phòng ${res.room.code}`);
  renderRoom(res.room);
});

btnJoinRoom.addEventListener('click', async () => {
  setError('');
  const res = await socketClient.joinRoom({
    roomCode: roomCodeInput.value,
    playerName: playerNameInput.value,
    factionId: selectedFactionId,
  });
  if (!res.ok) {
    setError(res.error);
    return;
  }
  appendLog(`Đã vào phòng ${res.room.code}`);
  renderRoom(res.room);
});

btnFillBots.addEventListener('click', async () => {
  setError('');
  const res = await socketClient.fillBots();
  if (!res.ok) {
    setError(res.error);
    return;
  }
  renderRoom(res.room);
});

btnCopyCode.addEventListener('click', async () => {
  if (!currentRoom) return;
  try {
    await navigator.clipboard.writeText(currentRoom.code);
    appendLog(`Đã sao chép mã phòng: ${currentRoom.code}`);
  } catch {
    appendLog(`Mã phòng hiện tại: ${currentRoom.code}`);
  }
});

btnLeaveRoom.addEventListener('click', async () => {
  setError('');
  await socketClient.leaveRoom();
  appendLog('Bạn đã rời phòng.');
  renderRoom(null);
});

async function handleStartOrRematch() {
  setError('');
  const res = await socketClient.startGame();
  if (!res.ok) {
    setError(res.error);
  }
}

btnStartGame.addEventListener('click', handleStartOrRematch);
btnRematch.addEventListener('click', handleStartOrRematch);

btnRollDice.addEventListener('click', async () => {
  setError('');
  btnRollDice.disabled = true;
  const res = await socketClient.rollDice();
  if (!res.ok) {
    setError(res.error);
    if (currentRoom) renderRoom(currentRoom);
  }
});

emojiBar.addEventListener('click', async (e) => {
  const btn = e.target.closest('.emoji-btn');
  if (!btn) return;
  const res = await socketClient.sendEmoji(btn.dataset.emoji);
  if (!res.ok) setError(res.error);
});

// Sự kiện Socket.io từ Server
socketClient.on('connect', () => {
  connBadge.textContent = 'Đã kết nối';
  connBadge.className = 'conn-badge online';
  appendLog('Kết nối thành công tới server.');
});

socketClient.on('disconnect', () => {
  connBadge.textContent = 'Mất kết nối';
  connBadge.className = 'conn-badge offline';
  appendLog('Mất kết nối với server.');
  renderRoom(null);
});

socketClient.on('connect_error', () => {
  connBadge.textContent = 'Lỗi server';
  connBadge.className = 'conn-badge offline';
});

socketClient.on('room:update', (room) => {
  renderRoom(room);
});

socketClient.on('room:notice', ({ message }) => {
  if (message) appendLog(message);
});

socketClient.on('game:started', (room) => {
  appendLog('⚔️ Trận đấu Tứ Giới Đại Chiến đã bắt đầu!', 'win');
  renderRoom(room);
});

socketClient.on('game:rolled', (data) => {
  const [d1, d2] = data.dice;
  sceneManager.pulseDiceEffect(data.factionId);

  const extra = data.bonusTurn ? ' (ĐÔI/1-6 - Thưởng lượt!)' : '';
  const noMoveText = data.noMoves ? ' — Hết nước đi!' : '';
  appendLog(`🎲 ${data.playerName} tung [${d1}, ${d2}] = ${data.total}${extra}${noMoveText}`);
  if (data.room) {
    renderRoom(data.room);
  }
});

socketClient.on('piece:moved', (data) => {
  sceneManager.setValidMoves([]);
  sceneManager.playMoveAnimation(data.move);
  appendLog(`🐴 ${data.playerName}: ${data.move.description}`);
});

socketClient.on('piece:kicked', (data) => {
  sceneManager.playKickAnimation(data);
  const text = `💥 ${data.attackerName} ĐÁ bay chiến mã của ${data.victimName} về chuồng!`;
  appendLog(text, 'kick');
  showFloatingToast(text, { extraClass: 'kick-toast' });
});

socketClient.on('game:finished', (data) => {
  const text = `🏆 ${data.winner.playerName} (${data.winner.factionName}) ĐÃ CHIẾN THẮNG!`;
  appendLog(text, 'win');
  showFloatingToast(text, { borderColor: '#facc15' });
  if (data.room) {
    renderRoom(data.room);
  }
});

socketClient.on('chat:emoji', (data) => {
  const faction = FACTIONS[data.factionId];
  showFloatingToast(`${data.emoji} ${data.playerName}`, {
    borderColor: faction?.hexColor || '',
  });
  appendLog(`${data.playerName} thả ${data.emoji}`);
});

// Khởi tạo ban đầu
renderFactionButtons();
syncGraphicsButtons(sceneManager.graphicsLevel);
renderDieFace(die1El, 1, false);
renderDieFace(die2El, 6, false);
appendLog(`Mức đồ họa mặc định: ${sceneManager.preset.label}`);
