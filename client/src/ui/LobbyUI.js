import { FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';

export class LobbyUI {
  constructor(rootEl, handlers) {
    this.rootEl = rootEl;
    this.handlers = handlers;
    this.selectedFactionId = FACTION_LIST[0].id;
    this.graphicsLevel = handlers.initialGraphicsLevel || 'medium';

    this.renderShell();
    this.bindEvents();
    this.renderFactionCards();
    this.syncGraphicsButtons(this.graphicsLevel);
  }

  renderShell() {
    this.rootEl.innerHTML = `
      <div class="glass lobby-shell">
        <div class="lobby-header">
          <div class="lobby-title-wrap">
            <h1>⚔️ CỜ CÁ NGỰA 3D: TỨ GIỚI ĐẠI CHIẾN</h1>
            <p>Đấu trường chiến thuật 4 thế giới • Xúc xắc 3D vật lý • Chơi Online & Bot AI</p>
          </div>
          <div class="lobby-header-right">
            <span id="lobby-conn-badge" class="conn-badge">Đang kết nối...</span>
            <div class="seg-group" id="lobby-graphics-switcher" title="Mức đồ họa 3D">
              <button type="button" class="seg-btn" data-level="low">Thấp</button>
              <button type="button" class="seg-btn" data-level="medium">Trung bình</button>
              <button type="button" class="seg-btn" data-level="high">Cao</button>
            </div>
          </div>
        </div>

        <div id="lobby-wakeup-banner" class="lobby-wakeup-banner">
          <span class="wakeup-spinner"></span>
          <span>Đang đánh thức máy chủ (có thể mất 30–50 giây lần đầu)...</span>
        </div>

        <div id="lobby-profile-slot"></div>

        <!-- Bước 1: Chọn phe & Tạo/Vào phòng -->
        <div id="lobby-setup-section" style="display:flex; flex-direction:column; gap:14px;">
          <div id="lobby-faction-grid" class="faction-cards-grid"></div>

          <div class="lobby-controls-row">
            <div class="field-group">
              <label class="field-label" for="lobby-player-name">Tên chiến binh</label>
              <input id="lobby-player-name" class="text-input" type="text" maxlength="20" placeholder="Nhập tên hiển thị..." />
            </div>

            <div class="field-group">
              <span class="field-label">Mở bàn đấu mới</span>
              <button id="lobby-btn-create" type="button" class="btn btn-gold" style="width:100%;">
                ✨ Tạo phòng mới
              </button>
              <label class="balanced-toggle">
                <input id="lobby-balanced-mode" type="checkbox" />
                <span>⚖️ Chế độ Cân Bằng (Khóa Skill Lv.1)</span>
              </label>
            </div>

            <div class="field-group">
              <label class="field-label" for="lobby-room-code">Hoặc vào phòng bằng mã (5 ký tự)</label>
              <div class="inline-join">
                <input id="lobby-room-code" class="text-input" type="text" maxlength="5" placeholder="VD: AB23X" style="text-transform:uppercase;" />
                <button id="lobby-btn-join" type="button" class="btn btn-primary" style="white-space:nowrap;">
                  Vào phòng
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Bước 2: Phòng chờ trước khi khai chiến -->
        <div id="lobby-waiting-section" class="waiting-room-panel hidden">
          <div class="waiting-top-bar">
            <div>
              <div class="field-label">
                Mã phòng chiến đấu
                <span id="waiting-balanced-badge" class="balanced-badge hidden">⚖️ Cân Bằng (Lv.1)</span>
              </div>
              <div id="waiting-room-code" class="room-code-big">-----</div>
            </div>
            <div style="display:flex; gap:8px;">
              <button id="waiting-btn-copy" type="button" class="btn btn-ghost">📋 Sao chép mã</button>
              <button id="waiting-btn-leave" type="button" class="btn btn-ghost">🚪 Rời phòng</button>
            </div>
          </div>

          <div id="waiting-slots-grid" class="waiting-slots-grid"></div>

          <div class="waiting-actions">
            <button id="waiting-btn-fill-bots" type="button" class="btn btn-bot hidden">
              🤖 Lấp đầy Bot (đủ 4 phe)
            </button>
            <button id="waiting-btn-start" type="button" class="btn btn-success hidden">
              ⚔️ Bắt đầu trận
            </button>
          </div>
        </div>

        <div id="lobby-error" class="lobby-error"></div>
      </div>
    `;

    this.connBadge = this.rootEl.querySelector('#lobby-conn-badge');
    this.wakeupBanner = this.rootEl.querySelector('#lobby-wakeup-banner');
    this.profileSlot = this.rootEl.querySelector('#lobby-profile-slot');
    this.graphicsSwitcher = this.rootEl.querySelector('#lobby-graphics-switcher');
    this.setupSection = this.rootEl.querySelector('#lobby-setup-section');
    this.waitingSection = this.rootEl.querySelector('#lobby-waiting-section');
    this.factionGrid = this.rootEl.querySelector('#lobby-faction-grid');
    this.nameInput = this.rootEl.querySelector('#lobby-player-name');
    this.codeInput = this.rootEl.querySelector('#lobby-room-code');
    this.balancedCheckbox = this.rootEl.querySelector('#lobby-balanced-mode');
    this.waitingBalancedBadge = this.rootEl.querySelector('#waiting-balanced-badge');
    this.btnCreate = this.rootEl.querySelector('#lobby-btn-create');
    this.btnJoin = this.rootEl.querySelector('#lobby-btn-join');
    this.waitingCodeEl = this.rootEl.querySelector('#waiting-room-code');
    this.waitingSlotsGrid = this.rootEl.querySelector('#waiting-slots-grid');
    this.btnCopy = this.rootEl.querySelector('#waiting-btn-copy');
    this.btnLeave = this.rootEl.querySelector('#waiting-btn-leave');
    this.btnFillBots = this.rootEl.querySelector('#waiting-btn-fill-bots');
    this.btnStart = this.rootEl.querySelector('#waiting-btn-start');
    this.errorEl = this.rootEl.querySelector('#lobby-error');
  }

  bindEvents() {
    this.graphicsSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      this.handlers.onChangeGraphics?.(btn.dataset.level);
    });

    this.btnCreate.addEventListener('click', () => {
      this.setError('');
      this.handlers.onCreateRoom?.({
        playerName: this.nameInput.value,
        factionId: this.selectedFactionId,
        balancedMode: Boolean(this.balancedCheckbox?.checked),
      });
    });

    this.btnJoin.addEventListener('click', () => {
      this.setError('');
      this.handlers.onJoinRoom?.({
        roomCode: this.codeInput.value,
        playerName: this.nameInput.value,
        factionId: this.selectedFactionId,
      });
    });

    this.btnCopy.addEventListener('click', () => {
      this.handlers.onCopyCode?.();
    });

    this.btnLeave.addEventListener('click', () => {
      this.setError('');
      this.handlers.onLeaveRoom?.();
    });

    this.btnFillBots.addEventListener('click', () => {
      this.setError('');
      this.handlers.onFillBots?.();
    });

    this.btnStart.addEventListener('click', () => {
      this.setError('');
      this.handlers.onStartGame?.();
    });
  }

  renderFactionCards() {
    this.factionGrid.innerHTML = '';

    for (const f of FACTION_LIST) {
      const isSelected = this.selectedFactionId === f.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `faction-card ${isSelected ? 'selected' : ''}`;
      card.title = `${f.name} — ${f.ultimateName}: ${f.ultimateDesc}`;
      card.style.setProperty('--faction-color', f.hexColor);
      card.style.setProperty('--faction-glow', `${f.hexColor}88`);

      card.innerHTML = `
        <div class="faction-card-poster" style="background: linear-gradient(145deg, ${f.hexColor}44, #090e1c 88%);">
          <img src="${f.cardImage}" alt="${f.name} - ${f.ultimateName}" loading="eager" />
          <span class="faction-card-check" aria-hidden="true">✓</span>
        </div>
      `;

      card.addEventListener('click', () => {
        this.selectedFactionId = f.id;
        this.renderFactionCards();
      });

      this.factionGrid.appendChild(card);
    }
  }

  setConnectionState(status, text) {
    this.connBadge.textContent = text;
    this.connBadge.className = `conn-badge ${status}`;
    if (this.wakeupBanner) {
      this.wakeupBanner.classList.toggle('hidden', status === 'online');
    }
  }

  syncGraphicsButtons(level) {
    this.graphicsLevel = level;
    this.graphicsSwitcher.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.level === level);
    });
  }

  getProfileSlot() {
    return this.profileSlot;
  }

  setDefaultPlayerName(name) {
    if (name && this.nameInput) {
      this.nameInput.value = name;
    }
  }

  setError(msg = '') {
    this.errorEl.textContent = msg;
  }

  update(room, mySocketId) {
    // Ẩn hoàn toàn Lobby khi trận đang diễn ra hoặc đã kết thúc
    if (room && (room.status === 'playing' || room.status === 'finished')) {
      this.rootEl.classList.add('hidden');
      return;
    }

    this.rootEl.classList.remove('hidden');

    if (!room) {
      this.setupSection.classList.remove('hidden');
      this.waitingSection.classList.add('hidden');
      return;
    }

    // Đang ở phòng chờ
    this.setupSection.classList.add('hidden');
    this.waitingSection.classList.remove('hidden');
    this.waitingCodeEl.textContent = room.code;
    this.waitingBalancedBadge?.classList.toggle('hidden', !room.balancedMode);

    const isHost = room.hostId === mySocketId;
    this.waitingSlotsGrid.innerHTML = '';

    for (let i = 0; i < 4; i++) {
      const p = room.players[i];
      const slot = document.createElement('div');
      if (!p) {
        slot.className = 'waiting-slot empty';
        slot.textContent = `Ô trống #${i + 1}`;
      } else {
        const f = FACTIONS[p.factionId];
        const tier = getCosmeticTierByLevel(p.accountLevel || 1);
        slot.className = 'waiting-slot';
        slot.style.borderColor = f?.hexColor || '';
        const tags = [
          p.id === mySocketId ? '(Bạn)' : '',
          p.isHost ? '👑 Chủ phòng' : '',
          p.isBot ? '🤖 Bot AI' : tier.title,
        ]
          .filter(Boolean)
          .join(' • ');

        slot.innerHTML = `
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="avatar-frame avatar-frame-sm ${tier.cssClass}" title="${tier.frameName}">
              <span class="avatar-frame-icon">${p.isBot ? '🤖' : tier.icon}</span>
            </div>
            <div>
              <div style="font-size:13px; font-weight:800;">${p.name} <span style="font-size:10px; color:${tier.accentHex};">Lv.${p.accountLevel || 1}</span></div>
              <div style="font-size:11px; font-weight:700; color:${f?.hexColor || '#fff'}">
                ${f?.icon || ''} ${f?.name || p.factionId}
              </div>
            </div>
          </div>
          <div style="font-size:11px; color:#94a3b8;">${tags}</div>
        `;
      }
      this.waitingSlotsGrid.appendChild(slot);
    }

    if (isHost) {
      this.btnFillBots.classList.toggle('hidden', room.players.length >= 4);
      this.btnStart.classList.remove('hidden');
      this.btnStart.disabled = room.players.length < 2;
      this.btnStart.textContent =
        room.players.length < 2
          ? '⏳ Cần ≥ 2 phe (hoặc Lấp đầy Bot)'
          : `⚔️ Bắt đầu trận (${room.players.length} phe)`;
    } else {
      this.btnFillBots.classList.add('hidden');
      this.btnStart.classList.add('hidden');
    }
  }
}
