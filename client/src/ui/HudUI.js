import { FACTIONS } from '../../../shared/factions.js';

export class HudUI {
  constructor(rootEl, toastStageEl, handlers) {
    this.rootEl = rootEl;
    this.toastStageEl = toastStageEl;
    this.handlers = handlers;
    this.graphicsLevel = handlers.initialGraphicsLevel || 'medium';

    this.renderShell();
    this.bindEvents();
    this.syncGraphicsButtons(this.graphicsLevel);
  }

  renderShell() {
    this.rootEl.innerHTML = `
      <!-- Thanh trên cùng: Mã phòng + 4 người chơi -->
      <div class="hud-top-row">
        <div class="glass hud-room-pill">
          <span>Phòng</span>
          <strong id="hud-room-code">-----</strong>
          <button id="hud-btn-leave" type="button" class="btn btn-ghost" style="padding:4px 8px; font-size:11px;">
            Rời
          </button>
        </div>

        <div id="hud-players-strip" class="hud-players-strip"></div>
      </div>

      <!-- Góc phải: 5 Emoji nhanh + Nhật ký + Cài đặt -->
      <div class="hud-right-rail">
        <div class="glass hud-rail-box" id="hud-emoji-rail">
          <button type="button" class="rail-icon-btn" data-emoji="😂" title="Cười lớn">😂</button>
          <button type="button" class="rail-icon-btn" data-emoji="🔥" title="Cháy lên">🔥</button>
          <button type="button" class="rail-icon-btn" data-emoji="👏" title="Vỗ tay">👏</button>
          <button type="button" class="rail-icon-btn" data-emoji="😡" title="Căng thẳng">😡</button>
          <button type="button" class="rail-icon-btn" data-emoji="😎" title="Quá ngầu">😎</button>
        </div>

        <div class="glass hud-rail-box">
          <button id="hud-btn-log" type="button" class="rail-icon-btn" title="Nhật ký trận đấu">📜</button>
          <button id="hud-btn-settings" type="button" class="rail-icon-btn" title="Cài đặt đồ họa & camera">⚙️</button>
        </div>

        <div id="hud-log-popover" class="glass log-popover hidden">
          <div class="field-label">Nhật ký trận đấu</div>
          <div id="hud-log-scroll" class="log-scroll"></div>
        </div>

        <div id="hud-settings-popover" class="glass settings-popover hidden">
          <div class="field-label">Mức đồ họa (tối ưu 60fps)</div>
          <div class="seg-group" id="hud-graphics-switcher" style="justify-content:space-between;">
            <button type="button" class="seg-btn" data-level="low">Thấp</button>
            <button type="button" class="seg-btn" data-level="medium">Trung bình</button>
            <button type="button" class="seg-btn" data-level="high">Cao</button>
          </div>
          <button id="hud-btn-reset-cam" type="button" class="btn btn-ghost" style="width:100%;">
            🎥 Đặt lại góc camera
          </button>
        </div>
      </div>

      <!-- Góc dưới giữa: Trạng thái lượt, nước đi nhanh, Nút Đổ Xúc Xắc lớn + Khung Tuyệt Kỹ -->
      <div class="hud-bottom-area">
        <div id="hud-status-strip" class="glass hud-status-strip"></div>
        <div id="hud-moves-bar" class="hud-moves-bar hidden"></div>

        <div class="hud-bottom-dock">
          <button id="hud-btn-roll" type="button" class="roll-btn-hero">
            <span>🎲 ĐỔ XÚC XẮC</span>
            <small id="hud-roll-sub">Chờ tới lượt...</small>
          </button>

          <div class="glass skill-card-slot" id="hud-skill-slot">
            <div class="skill-card-head">
              <span id="hud-skill-name" class="skill-card-name">✦ Tuyệt Kỹ</span>
              <span class="skill-lock-tag">🔒 Khóa</span>
            </div>
            <div id="hud-skill-status" class="skill-card-status">Đang khóa - Giai đoạn 5</div>
          </div>
        </div>
      </div>

      <!-- Màn hình Chiến Thắng -->
      <div id="hud-victory-modal" class="victory-modal hidden">
        <div class="glass victory-box">
          <h2 id="hud-victory-title">🏆 CHIẾN THẮNG!</h2>
          <p id="hud-victory-sub" style="font-size:13px; color:#cbd5e1;"></p>
          <div style="display:flex; gap:10px; justify-content:center; margin-top:6px;">
            <button id="hud-btn-rematch" type="button" class="btn btn-success hidden">🔄 Đấu lại trận mới</button>
            <button id="hud-btn-victory-leave" type="button" class="btn btn-ghost">🚪 Về Sảnh Chờ</button>
          </div>
        </div>
      </div>
    `;

    this.roomCodeEl = this.rootEl.querySelector('#hud-room-code');
    this.btnLeave = this.rootEl.querySelector('#hud-btn-leave');
    this.playersStrip = this.rootEl.querySelector('#hud-players-strip');
    this.emojiRail = this.rootEl.querySelector('#hud-emoji-rail');
    this.btnLog = this.rootEl.querySelector('#hud-btn-log');
    this.btnSettings = this.rootEl.querySelector('#hud-btn-settings');
    this.logPopover = this.rootEl.querySelector('#hud-log-popover');
    this.logScroll = this.rootEl.querySelector('#hud-log-scroll');
    this.settingsPopover = this.rootEl.querySelector('#hud-settings-popover');
    this.graphicsSwitcher = this.rootEl.querySelector('#hud-graphics-switcher');
    this.btnResetCam = this.rootEl.querySelector('#hud-btn-reset-cam');
    this.statusStrip = this.rootEl.querySelector('#hud-status-strip');
    this.movesBar = this.rootEl.querySelector('#hud-moves-bar');
    this.btnRoll = this.rootEl.querySelector('#hud-btn-roll');
    this.rollSub = this.rootEl.querySelector('#hud-roll-sub');
    this.skillNameEl = this.rootEl.querySelector('#hud-skill-name');
    this.skillSlot = this.rootEl.querySelector('#hud-skill-slot');
    this.victoryModal = this.rootEl.querySelector('#hud-victory-modal');
    this.victoryTitle = this.rootEl.querySelector('#hud-victory-title');
    this.victorySub = this.rootEl.querySelector('#hud-victory-sub');
    this.btnRematch = this.rootEl.querySelector('#hud-btn-rematch');
    this.btnVictoryLeave = this.rootEl.querySelector('#hud-btn-victory-leave');
  }

  bindEvents() {
    this.btnLeave.addEventListener('click', () => this.handlers.onLeaveRoom?.());
    this.btnVictoryLeave.addEventListener('click', () => this.handlers.onLeaveRoom?.());
    this.btnRematch.addEventListener('click', () => this.handlers.onRematch?.());
    this.btnRoll.addEventListener('click', () => this.handlers.onRollDice?.());

    this.emojiRail.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-emoji]');
      if (!btn) return;
      this.handlers.onSendEmoji?.(btn.dataset.emoji);
    });

    this.btnSettings.addEventListener('click', () => {
      this.settingsPopover.classList.toggle('hidden');
      this.logPopover.classList.add('hidden');
    });

    this.btnLog.addEventListener('click', () => {
      this.logPopover.classList.toggle('hidden');
      this.settingsPopover.classList.add('hidden');
    });

    this.graphicsSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      this.handlers.onChangeGraphics?.(btn.dataset.level);
    });

    this.btnResetCam.addEventListener('click', () => {
      this.handlers.onResetCamera?.();
      this.settingsPopover.classList.add('hidden');
    });
  }

  syncGraphicsButtons(level) {
    this.graphicsLevel = level;
    this.graphicsSwitcher.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.level === level);
    });
  }

  appendLog(message, type = '') {
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    const time = new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    entry.textContent = `[${time}] ${message}`;
    this.logScroll.prepend(entry);
    while (this.logScroll.children.length > 45) {
      this.logScroll.removeChild(this.logScroll.lastChild);
    }
  }

  showFloatingToast(text, { borderColor = '', extraClass = '' } = {}) {
    const toast = document.createElement('div');
    toast.className = `floating-toast ${extraClass}`;
    if (borderColor) toast.style.borderColor = borderColor;
    toast.textContent = text;
    const randomOffset = (Math.random() - 0.5) * 160;
    toast.style.left = `calc(50% + ${randomOffset}px)`;
    this.toastStageEl.appendChild(toast);
    setTimeout(() => toast.remove(), 2350);
  }

  update(room, mySocketId) {
    if (!room || room.status === 'waiting') {
      this.rootEl.classList.add('hidden');
      this.victoryModal.classList.add('hidden');
      return;
    }

    this.rootEl.classList.remove('hidden');
    this.roomCodeEl.textContent = room.code;

    const isHost = room.hostId === mySocketId;
    const isPlaying = room.status === 'playing';
    const isFinished = room.status === 'finished';
    const isMyTurn = isPlaying && room.currentTurnPlayerId === mySocketId;

    // Cập nhật thẻ Tuyệt Kỹ theo phe của người chơi hiện tại
    const me = room.players.find((p) => p.id === mySocketId);
    const myFaction = me ? FACTIONS[me.factionId] : null;
    if (myFaction) {
      this.skillNameEl.textContent = `${myFaction.icon} ${myFaction.ultimateName}`;
      this.skillSlot.style.borderColor = `${myFaction.hexColor}66`;
    }

    // Thanh 4 người chơi trên cùng
    this.playersStrip.innerHTML = '';
    for (const p of room.players) {
      const f = FACTIONS[p.factionId];
      const homeCount = (room.pieces || []).filter(
        (pc) => pc.factionId === p.factionId && pc.state === 'home'
      ).length;
      const isActive = isPlaying && p.id === room.currentTurnPlayerId;

      const chip = document.createElement('div');
      chip.className = `glass hud-player-chip ${isActive ? 'active-turn' : ''}`;
      if (!isActive && f) {
        chip.style.borderColor = `${f.hexColor}55`;
      }

      const tag = `${p.id === mySocketId ? ' (Bạn)' : ''}${p.isBot ? ' 🤖' : ''}`;
      chip.innerHTML = `
        <div class="hud-player-meta">
          <span class="hud-player-name">${p.name}${tag}</span>
          <span class="hud-player-faction" style="color:${f?.hexColor || '#fff'}">
            ${f?.icon || ''} ${f?.shortName || p.factionId}${isActive ? ' • ĐANG ĐÁNH' : ''}
          </span>
        </div>
        <div class="hud-home-score" title="Số quân đã vào chuồng đích">${homeCount}/4</div>
      `;
      this.playersStrip.appendChild(chip);
    }

    // Dòng trạng thái lượt & kết quả xúc xắc gần nhất
    const activePlayer = room.players.find((p) => p.id === room.currentTurnPlayerId);
    const activeFaction = FACTIONS[room.currentTurnFactionId];
    const rollText = room.lastRoll
      ? `🎲 [${room.lastRoll.dice[0]} + ${room.lastRoll.dice[1]} = ${room.lastRoll.total}]${
          room.lastRoll.bonusTurn ? ' • Thưởng lượt!' : ''
        }`
      : 'Đổ Đôi hoặc 1-6 để xuất quân';

    let phaseText = '';
    if (isFinished) {
      phaseText = 'Trận đấu đã kết thúc';
    } else if (room.turnPhase === 'waiting_roll') {
      phaseText = isMyTurn ? '🔥 Tới lượt bạn đổ xúc xắc!' : `Lượt của ${activePlayer?.name || '...'}`;
    } else if (room.turnPhase === 'waiting_move') {
      phaseText = isMyTurn
        ? '✨ Click quân phát sáng trên bàn 3D để đi!'
        : `${activePlayer?.name || '...'} đang chọn quân...`;
    } else {
      phaseText = 'Quân cờ đang di chuyển...';
    }

    this.statusStrip.style.borderColor = activeFaction?.hexColor || 'rgba(148,163,184,0.25)';
    this.statusStrip.innerHTML = `
      <span style="color:${isMyTurn ? '#fde047' : '#f1f5f9'}">${phaseText}</span>
      <span style="color:#94a3b8;">|</span>
      <span style="color:#38bdf8;">${rollText}</span>
    `;

    // Nút Đổ Xúc Xắc lớn
    const canRoll = isMyTurn && room.turnPhase === 'waiting_roll';
    this.btnRoll.disabled = !canRoll;
    this.btnRoll.classList.toggle('pulse-ready', canRoll);
    this.rollSub.textContent = canRoll
      ? 'Bấm để tung 2 xúc xắc 3D!'
      : isMyTurn && room.turnPhase === 'waiting_move'
        ? 'Hãy chọn quân phát sáng'
        : `Chờ ${activePlayer?.name || '...'}`;

    // Dải nút chọn nhanh nước đi khi tới lượt đi
    if (isMyTurn && room.turnPhase === 'waiting_move' && room.validMoves?.length > 0) {
      this.movesBar.classList.remove('hidden');
      this.movesBar.innerHTML = '';
      for (const move of room.validMoves) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `move-chip ${move.kickTarget ? 'kick' : ''}`;
        btn.textContent = move.description;
        btn.addEventListener('click', () => this.handlers.onSelectMove?.(move.pieceId));
        this.movesBar.appendChild(btn);
      }
    } else {
      this.movesBar.classList.add('hidden');
      this.movesBar.innerHTML = '';
    }

    // Màn hình chiến thắng
    if (isFinished && room.winner) {
      this.victoryModal.classList.remove('hidden');
      const wf = FACTIONS[room.winner.factionId];
      this.victoryTitle.textContent = `🏆 ${room.winner.playerName} CHIẾN THẮNG!`;
      this.victorySub.textContent = `Phe ${wf?.name || room.winner.factionId} đã chinh phục Thánh Điện Tứ Giới (4/4 quân về đích).`;
      this.btnRematch.classList.toggle('hidden', !isHost);
    } else {
      this.victoryModal.classList.add('hidden');
    }
  }
}
