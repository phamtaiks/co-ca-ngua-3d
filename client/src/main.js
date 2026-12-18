import { FACTIONS, FACTION_LIST } from '../../shared/factions.js';
import { SceneManager } from './scene/SceneManager.js';
import { socketClient } from './network/socketClient.js';

const canvasContainer = document.getElementById('canvas-container');
const sceneManager = new SceneManager(canvasContainer);

// Trạng thái HUD
let selectedFactionId = FACTION_LIST[0].id;
let currentRoom = null;

// Phần tử DOM
const connBadge = document.getElementById('conn-badge');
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
const btnStartGame = document.getElementById('btn-start-game');
const gameControls = document.getElementById('game-controls');
const turnLabel = document.getElementById('turn-label');
const diceValues = document.getElementById('dice-values');
const diceDetail = document.getElementById('dice-detail');
const btnRollDice = document.getElementById('btn-roll-dice');
const emojiBar = document.getElementById('emoji-bar');
const emojiStage = document.getElementById('emoji-stage');
const errorMsgEl = document.getElementById('error-msg');
const logBox = document.getElementById('log-box');

function setError(message = '') {
  errorMsgEl.textContent = message;
}

function appendLog(message) {
  const entry = document.createElement('div');
  const time = new Date().toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  entry.textContent = `[${time}] ${message}`;
  logBox.prepend(entry);
  while (logBox.children.length > 25) {
    logBox.removeChild(logBox.lastChild);
  }
}

function showFloatingEmoji({ playerName, factionId, emoji }) {
  const faction = FACTIONS[factionId];
  const toast = document.createElement('div');
  toast.className = 'emoji-toast';
  if (faction) {
    toast.style.borderColor = faction.hexColor;
  }
  toast.textContent = `${emoji} ${playerName}`;
  const randomOffset = (Math.random() - 0.5) * 180;
  toast.style.left = `calc(50% + ${randomOffset}px)`;
  emojiStage.appendChild(toast);
  setTimeout(() => toast.remove(), 2250);
}

// Khởi tạo danh sách nút chọn 4 phe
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

// Đồng bộ nút chuyển mức đồ họa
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

function renderRoom(room) {
  currentRoom = room;

  if (!room) {
    lobbyView.classList.remove('hidden');
    roomView.classList.add('hidden');
    sceneManager.setActiveFaction(null);
    return;
  }

  lobbyView.classList.add('hidden');
  roomView.classList.remove('hidden');
  roomCodeDisplay.textContent = room.code;
  playerCountEl.textContent = String(room.players.length);

  const myId = socketClient.id;
  const isHost = room.hostId === myId;
  const isPlaying = room.status === 'playing';
  const isMyTurn = isPlaying && room.currentTurnPlayerId === myId;

  playerListEl.innerHTML = '';
  for (const p of room.players) {
    const faction = FACTIONS[p.factionId];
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
    label.textContent = `${p.name}${youTag}${hostTag}`;

    left.append(dot, label);

    const right = document.createElement('span');
    right.style.color = faction?.hexColor || '#94a3b8';
    right.style.fontWeight = '600';
    right.textContent = faction ? `${faction.icon} ${faction.shortName}` : p.factionId;

    li.append(left, right);
    playerListEl.appendChild(li);
  }

  // Nút bắt đầu cho chủ phòng khi phòng đang chờ
  if (!isPlaying && isHost) {
    btnStartGame.classList.remove('hidden');
    btnStartGame.disabled = room.players.length < 2;
    btnStartGame.textContent =
      room.players.length < 2 ? '⏳ Cần ít nhất 2 người để bắt đầu' : '⚔️ Bắt đầu trận';
  } else {
    btnStartGame.classList.add('hidden');
  }

  // Khu vực tung xúc xắc khi trận đã bắt đầu
  if (isPlaying) {
    gameControls.classList.remove('hidden');
    const activePlayer = room.players.find((p) => p.id === room.currentTurnPlayerId);
    const activeFaction = FACTIONS[room.currentTurnFactionId];

    turnLabel.textContent = isMyTurn
      ? '🔥 ĐẾN LƯỢT CỦA BẠN!'
      : `⏳ Đang chờ lượt của ${activePlayer?.name || '...'} (${activeFaction?.shortName || ''})`;
    turnLabel.style.color = isMyTurn ? '#fde047' : '#94a3b8';

    btnRollDice.disabled = !isMyTurn;
    sceneManager.setActiveFaction(room.currentTurnFactionId);

    if (room.lastRoll) {
      const [d1, d2] = room.lastRoll.dice;
      diceValues.textContent = `🎲 ${d1}  |  ${d2}`;
      diceDetail.textContent = `${room.lastRoll.playerName} tung được tổng ${room.lastRoll.total}${
        room.lastRoll.bonusTurn ? ' (ĐÔI! Thưởng thêm lượt)' : ''
      }`;
    } else {
      diceValues.textContent = '🎲 - | -';
      diceDetail.textContent = 'Sẵn sàng đổ 2 xúc xắc từ Server';
    }
  } else {
    gameControls.classList.add('hidden');
    sceneManager.setActiveFaction(null);
  }
}

// Sự kiện người dùng trên HUD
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

btnStartGame.addEventListener('click', async () => {
  setError('');
  const res = await socketClient.startGame();
  if (!res.ok) {
    setError(res.error);
  }
});

btnRollDice.addEventListener('click', async () => {
  setError('');
  btnRollDice.disabled = true;
  const res = await socketClient.rollDice();
  if (!res.ok) {
    setError(res.error);
    if (currentRoom && currentRoom.currentTurnPlayerId === socketClient.id) {
      btnRollDice.disabled = false;
    }
  }
});

emojiBar.addEventListener('click', async (e) => {
  const btn = e.target.closest('.emoji-btn');
  if (!btn) return;
  const res = await socketClient.sendEmoji(btn.dataset.emoji);
  if (!res.ok) {
    setError(res.error);
  }
});

// Sự kiện từ Socket.io server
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
  appendLog('⚔️ Trận đấu Tứ Giới Đại Chiến đã bắt đầu!');
  renderRoom(room);
});

socketClient.on('game:rolled', (data) => {
  const [d1, d2] = data.dice;
  sceneManager.pulseDiceEffect(data.factionId);
  appendLog(
    `🎲 ${data.playerName} tung [${d1}, ${d2}] = ${data.total}${data.bonusTurn ? ' (ĐÔI - Thêm lượt!)' : ''}`
  );
  if (data.room) {
    renderRoom(data.room);
  }
});

socketClient.on('chat:emoji', (data) => {
  showFloatingEmoji(data);
  appendLog(`${data.playerName} thả ${data.emoji}`);
});

// Khởi tạo ban đầu
renderFactionButtons();
syncGraphicsButtons(sceneManager.graphicsLevel);
appendLog(`Mức đồ họa mặc định: ${sceneManager.preset.label}`);
