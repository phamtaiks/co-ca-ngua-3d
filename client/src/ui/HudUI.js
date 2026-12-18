import { FACTIONS } from '../../../shared/factions.js';

export class HudUI {
  constructor(rootEl, toastStageEl, handlers) {
    this.rootEl = rootEl;
    this.toastStageEl = toastStageEl;
    this.handlers = handlers;
    this.graphicsLevel = handlers.initialGraphicsLevel || 'medium';
    this.isMuted = Boolean(handlers.initialMuted);
    this.isTargetingSkill = false;

    this.renderShell();
    this.bindEvents();
    this.syncGraphicsButtons(this.graphicsLevel);
    this.syncAudioButton(this.isMuted);
  }

  renderShell() {
    this.rootEl.innerHTML = `
      <!-- Thanh trên cùng: Mã phòng + Vòng đấu + 4 người chơi -->
      <div style="display:flex; flex-direction:column; gap:4px;">
        <div class="hud-top-row">
          <div class="glass hud-room-pill">
            <span>Phòng</span>
            <strong id="hud-room-code">-----</strong>
            <span style="color:#64748b;">•</span>
            <span id="hud-round-label" style="color:#38bdf8; font-weight:700;">Vòng 1</span>
            <button id="hud-btn-leave" type="button" class="btn btn-ghost" style="padding:4px 8px; font-size:11px;">
              Rời
            </button>
          </div>

          <div id="hud-players-strip" class="hud-players-strip"></div>
        </div>

        <!-- Banner Sự Kiện Toàn Bản Đồ -->
        <div id="hud-event-banner" class="glass hud-event-banner hidden"></div>
      </div>

      <!-- Góc phải: 5 Emoji nhanh + Âm thanh + Nhật ký + Cài đặt -->
      <div class="hud-right-rail">
        <div class="glass hud-rail-box" id="hud-emoji-rail">
          <button type="button" class="rail-icon-btn" data-emoji="😂" title="Cười lớn">😂</button>
          <button type="button" class="rail-icon-btn" data-emoji="🔥" title="Cháy lên">🔥</button>
          <button type="button" class="rail-icon-btn" data-emoji="👏" title="Vỗ tay">👏</button>
          <button type="button" class="rail-icon-btn" data-emoji="😡" title="Căng thẳng">😡</button>
          <button type="button" class="rail-icon-btn" data-emoji="😎" title="Quá ngầu">😎</button>
        </div>

        <div class="glass hud-rail-box">
          <button id="hud-btn-audio" type="button" class="rail-icon-btn" title="Bật / Tắt âm thanh">🔊</button>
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
          <button id="hud-btn-test-rage" type="button" class="btn btn-gold hidden" style="width:100%;">
            ⚡ Test Nộ 100%
          </button>
        </div>
      </div>

      <!-- Góc dưới giữa: Trạng thái lượt, chọn mục tiêu/nước đi nhanh, Đổ Xúc Xắc + Thẻ Tuyệt Kỹ -->
      <div class="hud-bottom-area">
        <div id="hud-status-strip" class="glass hud-status-strip"></div>
        <div id="hud-moves-bar" class="hud-moves-bar hidden"></div>

        <div class="hud-bottom-dock">
          <button id="hud-btn-roll" type="button" class="roll-btn-hero">
            <span>🎲 ĐỔ XÚC XẮC</span>
            <small id="hud-roll-sub">Chờ tới lượt...</small>
          </button>

          <button type="button" class="skill-card-hud" id="hud-skill-slot">
            <div class="skill-tooltip" id="hud-skill-tooltip"></div>
            <div class="skill-card-frame">
              <img id="hud-skill-img" src="/cards/skill_tutien.png" alt="Thẻ Tuyệt Kỹ" />
            </div>
            <div class="skill-card-footer">
              <div class="rage-bar-track">
                <div id="hud-skill-rage-fill" class="rage-bar-fill" style="width:0%"></div>
              </div>
              <div class="skill-card-meta">
                <span id="hud-skill-status">Nộ</span>
                <span id="hud-skill-rage-text" class="skill-rage-label">0%</span>
              </div>
            </div>
          </button>
        </div>
      </div>

      <!-- Màn hình Chiến Thắng -->
      <div id="hud-victory-modal" class="victory-modal hidden">
        <div class="glass victory-box">
          <h2 id="hud-victory-title">🏆 CHIẾN THẮNG!</h2>
          <p id="hud-victory-sub" style="font-size:13px; color:#cbd5e1;"></p>
          <div id="hud-victory-exp" class="victory-exp-card hidden"></div>
          <div style="display:flex; gap:10px; justify-content:center; margin-top:6px;">
            <button id="hud-btn-rematch" type="button" class="btn btn-success hidden">🔄 Đấu lại trận mới</button>
            <button id="hud-btn-victory-leave" type="button" class="btn btn-ghost">🚪 Về Sảnh Chờ</button>
          </div>
        </div>
      </div>
    `;

    this.roomCodeEl = this.rootEl.querySelector('#hud-room-code');
    this.roundLabelEl = this.rootEl.querySelector('#hud-round-label');
    this.eventBannerEl = this.rootEl.querySelector('#hud-event-banner');
    this.btnLeave = this.rootEl.querySelector('#hud-btn-leave');
    this.playersStrip = this.rootEl.querySelector('#hud-players-strip');
    this.emojiRail = this.rootEl.querySelector('#hud-emoji-rail');
    this.btnAudio = this.rootEl.querySelector('#hud-btn-audio');
    this.btnLog = this.rootEl.querySelector('#hud-btn-log');
    this.btnSettings = this.rootEl.querySelector('#hud-btn-settings');
    this.logPopover = this.rootEl.querySelector('#hud-log-popover');
    this.logScroll = this.rootEl.querySelector('#hud-log-scroll');
    this.settingsPopover = this.rootEl.querySelector('#hud-settings-popover');
    this.graphicsSwitcher = this.rootEl.querySelector('#hud-graphics-switcher');
    this.btnResetCam = this.rootEl.querySelector('#hud-btn-reset-cam');
    this.btnTestRage = this.rootEl.querySelector('#hud-btn-test-rage');
    const isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';
    this.btnTestRage.classList.toggle('hidden', !isDevMode);
    this.statusStrip = this.rootEl.querySelector('#hud-status-strip');
    this.movesBar = this.rootEl.querySelector('#hud-moves-bar');
    this.btnRoll = this.rootEl.querySelector('#hud-btn-roll');
    this.rollSub = this.rootEl.querySelector('#hud-roll-sub');
    this.skillSlot = this.rootEl.querySelector('#hud-skill-slot');
    this.skillImgEl = this.rootEl.querySelector('#hud-skill-img');
    this.skillTooltip = this.rootEl.querySelector('#hud-skill-tooltip');
    this.skillRageText = this.rootEl.querySelector('#hud-skill-rage-text');
    this.skillRageFill = this.rootEl.querySelector('#hud-skill-rage-fill');
    this.skillStatusEl = this.rootEl.querySelector('#hud-skill-status');
    this.victoryModal = this.rootEl.querySelector('#hud-victory-modal');
    this.victoryTitle = this.rootEl.querySelector('#hud-victory-title');
    this.victorySub = this.rootEl.querySelector('#hud-victory-sub');
    this.victoryExpEl = this.rootEl.querySelector('#hud-victory-exp');
    this.btnRematch = this.rootEl.querySelector('#hud-btn-rematch');
    this.btnVictoryLeave = this.rootEl.querySelector('#hud-btn-victory-leave');
  }

  bindEvents() {
    this.btnLeave.addEventListener('click', () => this.handlers.onLeaveRoom?.());
    this.btnVictoryLeave.addEventListener('click', () => this.handlers.onLeaveRoom?.());
    this.btnRematch.addEventListener('click', () => this.handlers.onRematch?.());
    this.btnRoll.addEventListener('click', () => this.handlers.onRollDice?.());
    this.skillSlot.addEventListener('click', () => this.handlers.onClickSkillCard?.());

    this.btnAudio.addEventListener('click', () => {
      this.handlers.onToggleAudio?.();
    });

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

    this.btnTestRage.addEventListener('click', () => {
      this.handlers.onTestFillRage?.();
      this.settingsPopover.classList.add('hidden');
    });
  }

  syncGraphicsButtons(level) {
    this.graphicsLevel = level;
    this.graphicsSwitcher.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.level === level);
    });
  }

  syncAudioButton(muted) {
    this.isMuted = Boolean(muted);
    this.btnAudio.textContent = this.isMuted ? '🔇' : '🔊';
    this.btnAudio.title = this.isMuted ? 'Âm thanh đang tắt (Bấm để bật)' : 'Âm thanh đang bật (Bấm để tắt)';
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
    const randomOffset = (Math.random() - 0.5) * 140;
    toast.style.left = `calc(50% + ${randomOffset}px)`;
    this.toastStageEl.appendChild(toast);
    setTimeout(() => toast.remove(), 2350);
  }

  setProgressionSummary(data) {
    if (!this.victoryExpEl) return;
    if (!data) {
      this.victoryExpEl.classList.add('hidden');
      this.victoryExpEl.innerHTML = '';
      return;
    }

    this.victoryExpEl.classList.remove('hidden');

    if (data.isGuest) {
      this.victoryExpEl.innerHTML = `
        <div class="exp-summary-head">👤 Chế độ Khách (Không lưu EXP)</div>
        <div class="exp-breakdown">
          <span>Thưởng trận: +${data.baseExp} EXP</span>
          <span>Đá ngựa (${data.kicksCount}): +${data.kickBonus} EXP</span>
        </div>
        <div style="font-size:11px; color:#94a3b8;">
          Đăng nhập tại Sảnh Chờ để tích <strong>+${data.gainedExp} EXP</strong>, tăng cấp và mở khóa Background 3D!
        </div>
      `;
      return;
    }

    const p = data.profile;
    const pct = Math.min(100, Math.round((p.exp / Math.max(1, p.nextLevelExp)) * 100));
    const unlocksHtml =
      data.newlyUnlockedBackgrounds?.length > 0
        ? `<div class="exp-unlock-note">🌌 Mở khóa không gian mới: ${data.newlyUnlockedBackgrounds
            .map((b) => `${b.icon} <strong>${b.name}</strong>`)
            .join(', ')}</div>`
        : '';

    this.victoryExpEl.innerHTML = `
      <div class="exp-summary-head">
        <span>✨ Nhận thưởng trận đấu</span>
        <strong style="color:#fde047;">+${data.gainedExp} EXP</strong>
      </div>
      <div class="exp-breakdown">
        <span>${data.isWinner ? '🏆 Về Nhất' : '⚔️ Hoàn thành'}: +${data.baseExp} EXP</span>
        <span>💥 Đá ngựa (${data.kicksCount}): +${data.kickBonus} EXP</span>
      </div>
      ${
        data.levelUp
          ? `<div class="levelup-banner">🎉 CHÚC MỪNG LÊN CẤP! Lv.${data.prevLevel} → Lv.${data.newLevel} (+${data.levelsGained} Điểm Kỹ Năng)</div>`
          : ''
      }
      ${unlocksHtml}
      <div class="profile-exp-row" style="margin-top:4px;">
        <span class="level-badge" style="font-size:11px; padding:2px 8px;">Lv.${p.level}</span>
        <div class="profile-exp-track">
          <div class="profile-exp-fill" style="width:${pct}%"></div>
        </div>
        <span class="profile-exp-text">${p.exp}/${p.nextLevelExp}</span>
      </div>
    `;
  }

  update(room, mySocketId, { targetingSkill = false } = {}) {
    this.isTargetingSkill = targetingSkill;

    if (!room || room.status === 'waiting') {
      this.rootEl.classList.add('hidden');
      this.victoryModal.classList.add('hidden');
      return;
    }

    this.rootEl.classList.remove('hidden');
    this.roomCodeEl.textContent = room.code;
    this.roundLabelEl.textContent = `Vòng ${room.roundNumber || 1}`;

    // Banner Sự Kiện Toàn Bản Đồ
    if (room.activeEvent && room.status === 'playing') {
      this.eventBannerEl.classList.remove('hidden');
      this.eventBannerEl.style.borderColor = room.activeEvent.color || '#38bdf8';
      this.eventBannerEl.innerHTML = `
        <span>${room.activeEvent.icon}</span>
        <span style="color:${room.activeEvent.color || '#38bdf8'}">${room.activeEvent.name}:</span>
        <span style="color:#e2e8f0; font-weight:500;">${room.activeEvent.description}</span>
      `;
    } else {
      this.eventBannerEl.classList.add('hidden');
    }

    const isHost = room.hostId === mySocketId;
    const isPlaying = room.status === 'playing';
    const isFinished = room.status === 'finished';
    const isMyTurn = isPlaying && room.currentTurnPlayerId === mySocketId;

    // Thanh 4 người chơi trên cùng + thanh Nộ mini
    this.playersStrip.innerHTML = '';
    for (const p of room.players) {
      const f = FACTIONS[p.factionId];
      const homeCount = (room.pieces || []).filter(
        (pc) => pc.factionId === p.factionId && pc.state === 'home'
      ).length;
      const isActive = isPlaying && p.id === room.currentTurnPlayerId;
      const rageVal = Math.min(100, Math.max(0, p.rage || 0));

      const chip = document.createElement('div');
      chip.className = `glass hud-player-chip ${isActive ? 'active-turn' : ''}`;
      if (!isActive && f) {
        chip.style.borderColor = `${f.hexColor}55`;
      }

      const tag = `${p.id === mySocketId ? ' (Bạn)' : ''}${p.isBot ? ' 🤖' : ''}`;
      chip.innerHTML = `
        <div class="hud-player-meta" style="flex:1; min-width:0;">
          <span class="hud-player-name">${p.name}${tag}</span>
          <span class="hud-player-faction" style="color:${f?.hexColor || '#fff'}">
            ${f?.icon || ''} ${f?.shortName || p.factionId} • Nộ ${rageVal}%
          </span>
          <div class="hud-mini-rage">
            <div class="hud-mini-rage-fill" style="width:${rageVal}%"></div>
          </div>
        </div>
        <div class="hud-home-score" title="Số quân đã vào chuồng đích">${homeCount}/4</div>
      `;
      this.playersStrip.appendChild(chip);
    }

    // Cập nhật Thẻ Tuyệt Kỹ góc dưới
    const me = room.players.find((p) => p.id === mySocketId);
    const myFaction = me ? FACTIONS[me.factionId] : null;
    const myRage = Math.min(100, Math.max(0, me?.rage || 0));
    const hasTargets = (room.skillTargets || []).length > 0;
    const canCastSkillNow =
      isMyTurn && room.turnPhase === 'waiting_roll' && myRage >= 100 && hasTargets;

    if (myFaction) {
      if (this.skillImgEl.getAttribute('src') !== myFaction.cardImage) {
        this.skillImgEl.setAttribute('src', myFaction.cardImage);
        this.skillImgEl.setAttribute('alt', `${myFaction.name} - ${myFaction.ultimateName}`);
      }
      this.skillSlot.style.setProperty('--faction-color', myFaction.hexColor);
      this.skillSlot.style.setProperty('--faction-glow', `${myFaction.hexColor}aa`);
      this.skillTooltip.innerHTML = `
        <strong style="color:${myFaction.hexColor}">${myFaction.ultimateName}</strong><br/>
        ${myFaction.ultimateDesc}<br/>
        <span style="color:#94a3b8;">(Dùng khi đủ 100 Nộ, trước khi đổ xúc xắc)</span>
      `;
    }
    this.skillRageText.textContent = `${myRage}%`;
    this.skillRageFill.style.width = `${myRage}%`;

    this.skillSlot.classList.toggle('skill-ready', canCastSkillNow && !targetingSkill);
    this.skillSlot.classList.toggle('skill-targeting', targetingSkill);
    this.skillSlot.disabled = !canCastSkillNow && !targetingSkill;

    if (targetingSkill) {
      this.skillStatusEl.textContent = '🎯 Chọn đích';
      this.skillStatusEl.style.color = '#fb7185';
    } else if (canCastSkillNow) {
      this.skillStatusEl.textContent = '⚡ SẴN SÀNG';
      this.skillStatusEl.style.color = '#fde047';
    } else if (myRage >= 100) {
      this.skillStatusEl.textContent = '⚡ Đầy Nộ';
      this.skillStatusEl.style.color = '#fbbf24';
    } else {
      this.skillStatusEl.textContent = 'Nộ';
      this.skillStatusEl.style.color = '#94a3b8';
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
    } else if (targetingSkill) {
      phaseText = `🎯 Chọn quân mục tiêu phát sáng đỏ cho ${myFaction?.ultimateName || 'Tuyệt Kỹ'}!`;
    } else if (room.turnPhase === 'waiting_roll') {
      phaseText = isMyTurn ? '🔥 Tới lượt bạn đổ xúc xắc!' : `Lượt của ${activePlayer?.name || '...'}`;
    } else if (room.turnPhase === 'waiting_move') {
      phaseText = isMyTurn
        ? '✨ Click quân phát sáng trên bàn 3D để đi!'
        : `${activePlayer?.name || '...'} đang chọn quân...`;
    } else {
      phaseText = 'Đang thi triển hiệu ứng...';
    }

    this.statusStrip.style.borderColor = targetingSkill
      ? '#f43f5e'
      : activeFaction?.hexColor || 'rgba(148,163,184,0.25)';
    this.statusStrip.innerHTML = `
      <span style="color:${targetingSkill ? '#fb7185' : isMyTurn ? '#fde047' : '#f1f5f9'}">${phaseText}</span>
      <span style="color:#94a3b8;">|</span>
      <span style="color:#38bdf8;">${rollText}</span>
    `;

    // Nút Đổ Xúc Xắc lớn
    const canRoll = isMyTurn && room.turnPhase === 'waiting_roll' && !targetingSkill;
    this.btnRoll.disabled = !canRoll;
    this.btnRoll.classList.toggle('pulse-ready', canRoll);
    this.rollSub.textContent = targetingSkill
      ? 'Đang chọn mục tiêu Tuyệt Kỹ'
      : canRoll
        ? 'Bấm để tung 2 xúc xắc 3D (+20 Nộ)'
        : isMyTurn && room.turnPhase === 'waiting_move'
          ? 'Hãy chọn quân phát sáng'
          : `Chờ ${activePlayer?.name || '...'}`;

    // Dải nút chọn nhanh: mục tiêu Tuyệt Kỹ HOẶC nước đi hợp lệ
    if (targetingSkill && (room.skillTargets || []).length > 0) {
      this.movesBar.classList.remove('hidden');
      this.movesBar.innerHTML = '';

      for (const target of room.skillTargets) {
        const tf = FACTIONS[target.factionId];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'move-chip kick';
        btn.textContent = `🎯 ${tf?.icon || ''} ${tf?.shortName || target.factionId} (ô #${target.trackIndex + 1})`;
        btn.addEventListener('click', () => this.handlers.onSelectSkillTarget?.(target.pieceId));
        this.movesBar.appendChild(btn);
      }

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'move-chip';
      cancelBtn.textContent = '✖ Hủy chọn chiêu';
      cancelBtn.addEventListener('click', () => this.handlers.onCancelSkillTarget?.());
      this.movesBar.appendChild(cancelBtn);
    } else if (isMyTurn && room.turnPhase === 'waiting_move' && room.validMoves?.length > 0) {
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
