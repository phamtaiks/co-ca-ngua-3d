import { FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';
import { createDefaultFactionMastery } from '../../../shared/skills.js';
import { getRealmById, WORMHOLE_IMAGE } from '../../../shared/multiverse.js';

function formatWormholeClock(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export class LobbyUI {
  constructor(rootEl, handlers) {
    this.rootEl = rootEl;
    this.handlers = handlers;
    this.selectedFactionId = FACTION_LIST[0].id;
    this.factionMastery = createDefaultFactionMastery();
    this.worldWormhole = null;
    this.mvProfile = null;
    this.wormholeTickTimer = null;
    this.graphicsLevel = handlers.initialGraphicsLevel || 'medium';

    this.renderShell();
    this.bindEvents();
    this.renderFactionCards();
    this.renderWormholeCard();
    this.syncGraphicsButtons(this.graphicsLevel);
    this.wormholeTickTimer = setInterval(() => this.updateWormholeCountdownTick(), 1000);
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
            <button id="lobby-btn-audio" type="button" class="btn btn-ghost" style="padding:6px 10px; font-size:13px;" title="Bật / Tắt âm thanh">
              🔊
            </button>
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

        <div id="lobby-reconnect-banner" class="lobby-reconnect-banner hidden">
          <div style="display:flex; align-items:center; gap:8px;">
            <span>⚡</span>
            <span id="lobby-reconnect-text">Bạn đang có trận đấu dở!</span>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <button id="lobby-btn-reconnect" type="button" class="btn btn-gold" style="padding:6px 12px; font-size:12px;">
              ⚡ Vào lại trận ngay
            </button>
            <button id="lobby-btn-reconnect-dismiss" type="button" class="btn btn-ghost" style="padding:6px 8px; font-size:11px;" title="Ẩn thông báo">
              ✕
            </button>
          </div>
        </div>

        <div id="lobby-profile-slot"></div>

        <!-- Thẻ nổi Lỗ Giun Thời Không & Đa Vũ Trụ (Giai đoạn 14) -->
        <div id="lobby-wormhole-card" class="lobby-wormhole-card"></div>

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
              <div class="create-room-options">
                <label class="balanced-toggle">
                  <input id="lobby-public-mode" type="checkbox" checked />
                  <span>🌐 Phòng Công Khai</span>
                </label>
                <label class="balanced-toggle">
                  <input id="lobby-ranked-mode" type="checkbox" />
                  <span>🏆 Đấu Hạng (Ranked)</span>
                </label>
                <label class="balanced-toggle">
                  <input id="lobby-balanced-mode" type="checkbox" />
                  <span>⚖️ Cân Bằng (Skill Lv.1)</span>
                </label>
              </div>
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

          <!-- Khu vực Tìm Trận Nhanh & Sảnh Phòng Công Khai (Giai đoạn 11) -->
          <div class="lobby-arena-grid">
            <div class="quick-match-card">
              <div class="quick-match-head">
                <span class="field-label" style="margin:0;">⚡ Tìm Trận Nhanh (Quick Match)</span>
                <div class="seg-group" id="qm-mode-switch">
                  <button type="button" class="seg-btn active" data-mode="casual">⚔️ Đấu Thường</button>
                  <button type="button" class="seg-btn" data-mode="ranked">🏆 Đấu Hạng</button>
                </div>
              </div>
              <div id="qm-idle-row" class="qm-action-row">
                <button id="lobby-btn-quickmatch" type="button" class="btn btn-success" style="width:100%;">
                  ⚡ Tìm Trận Nhanh Ngay
                </button>
                <div class="qm-hint">Tự ghép người chơi cùng chế độ — sau 15 giây tự lấp Bot vào chiến luôn!</div>
              </div>
              <div id="qm-searching-box" class="qm-searching-box hidden">
                <div class="qm-searching-info">
                  <span class="wakeup-spinner"></span>
                  <div>
                    <div id="qm-search-title" style="font-size:13px; font-weight:800; color:#fde047;">Đang tìm đối thủ...</div>
                    <div id="qm-search-sub" style="font-size:11px; color:#94a3b8;">1/4 người • Tự lấp Bot sau 15s</div>
                  </div>
                </div>
                <button id="lobby-btn-qm-cancel" type="button" class="btn btn-ghost" style="padding:7px 12px; font-size:12px;">
                  ✖ Hủy
                </button>
              </div>
            </div>

            <div class="public-rooms-card">
              <div class="public-rooms-head">
                <span class="field-label" style="margin:0;">
                  🌐 Phòng Công Khai <span id="public-rooms-count" class="public-rooms-count">0</span>
                </span>
                <button id="lobby-btn-refresh-rooms" type="button" class="btn btn-ghost" style="padding:4px 10px; font-size:11px;">
                  🔄 Làm mới
                </button>
              </div>
              <div id="public-rooms-list" class="public-rooms-list">
                <div class="public-rooms-empty">Chưa có phòng công khai nào đang chờ. Tạo phòng mới hoặc bấm Tìm Trận Nhanh!</div>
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
                <span id="waiting-ranked-badge" class="ranked-badge hidden">🏆 Đấu Hạng</span>
                <span id="waiting-balanced-badge" class="balanced-badge hidden">⚖️ Cân Bằng (Lv.1)</span>
                <span id="waiting-visibility-badge" class="visibility-badge">🌐 Công Khai</span>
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
    this.btnAudio = this.rootEl.querySelector('#lobby-btn-audio');
    this.wakeupBanner = this.rootEl.querySelector('#lobby-wakeup-banner');
    this.reconnectBanner = this.rootEl.querySelector('#lobby-reconnect-banner');
    this.reconnectTextEl = this.rootEl.querySelector('#lobby-reconnect-text');
    this.btnReconnect = this.rootEl.querySelector('#lobby-btn-reconnect');
    this.btnReconnectDismiss = this.rootEl.querySelector('#lobby-btn-reconnect-dismiss');
    this.activeReconnectSession = null;
    this.profileSlot = this.rootEl.querySelector('#lobby-profile-slot');
    this.wormholeCardEl = this.rootEl.querySelector('#lobby-wormhole-card');
    this.graphicsSwitcher = this.rootEl.querySelector('#lobby-graphics-switcher');
    this.setupSection = this.rootEl.querySelector('#lobby-setup-section');
    this.waitingSection = this.rootEl.querySelector('#lobby-waiting-section');
    this.factionGrid = this.rootEl.querySelector('#lobby-faction-grid');
    this.nameInput = this.rootEl.querySelector('#lobby-player-name');
    this.codeInput = this.rootEl.querySelector('#lobby-room-code');
    this.publicCheckbox = this.rootEl.querySelector('#lobby-public-mode');
    this.rankedCheckbox = this.rootEl.querySelector('#lobby-ranked-mode');
    this.balancedCheckbox = this.rootEl.querySelector('#lobby-balanced-mode');
    this.waitingRankedBadge = this.rootEl.querySelector('#waiting-ranked-badge');
    this.waitingBalancedBadge = this.rootEl.querySelector('#waiting-balanced-badge');
    this.waitingVisibilityBadge = this.rootEl.querySelector('#waiting-visibility-badge');
    this.qmMode = 'casual';
    this.qmModeSwitch = this.rootEl.querySelector('#qm-mode-switch');
    this.qmIdleRow = this.rootEl.querySelector('#qm-idle-row');
    this.qmSearchingBox = this.rootEl.querySelector('#qm-searching-box');
    this.qmSearchTitle = this.rootEl.querySelector('#qm-search-title');
    this.qmSearchSub = this.rootEl.querySelector('#qm-search-sub');
    this.btnQuickMatch = this.rootEl.querySelector('#lobby-btn-quickmatch');
    this.btnQmCancel = this.rootEl.querySelector('#lobby-btn-qm-cancel');
    this.publicRoomsCountEl = this.rootEl.querySelector('#public-rooms-count');
    this.publicRoomsListEl = this.rootEl.querySelector('#public-rooms-list');
    this.btnRefreshRooms = this.rootEl.querySelector('#lobby-btn-refresh-rooms');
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
    this.btnAudio?.addEventListener('click', () => {
      this.handlers.onToggleAudio?.();
    });

    this.graphicsSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      this.handlers.onChangeGraphics?.(btn.dataset.level);
    });

    this.rankedCheckbox?.addEventListener('change', () => {
      if (this.rankedCheckbox.checked && this.balancedCheckbox) {
        this.balancedCheckbox.checked = true;
        this.balancedCheckbox.disabled = true;
      } else if (this.balancedCheckbox) {
        this.balancedCheckbox.disabled = false;
      }
    });

    this.qmModeSwitch?.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      this.qmMode = btn.dataset.mode === 'ranked' ? 'ranked' : 'casual';
      this.qmModeSwitch.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === this.qmMode);
      });
    });

    this.btnQuickMatch?.addEventListener('click', () => {
      this.setError('');
      this.handlers.onJoinMatchmaking?.({
        mode: this.qmMode,
        playerName: this.nameInput.value,
        factionId: this.selectedFactionId,
      });
    });

    this.btnQmCancel?.addEventListener('click', () => {
      this.handlers.onCancelMatchmaking?.();
    });

    this.btnRefreshRooms?.addEventListener('click', () => {
      this.handlers.onRefreshPublicRooms?.();
    });

    this.btnReconnect?.addEventListener('click', () => {
      if (!this.activeReconnectSession) return;
      this.setError('');
      this.handlers.onReconnectMatch?.(this.activeReconnectSession);
    });

    this.btnReconnectDismiss?.addEventListener('click', () => {
      this.setReconnectSession(null);
    });

    this.btnCreate.addEventListener('click', () => {
      this.setError('');
      this.handlers.onCreateRoom?.({
        playerName: this.nameInput.value,
        factionId: this.selectedFactionId,
        balancedMode: Boolean(this.balancedCheckbox?.checked || this.rankedCheckbox?.checked),
        isPublic: this.publicCheckbox ? Boolean(this.publicCheckbox.checked) : true,
        isRanked: Boolean(this.rankedCheckbox?.checked),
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

  setFactionMastery(factions) {
    this.factionMastery = factions || createDefaultFactionMastery();
    this.renderFactionCards();
  }

  setWormholeState(worldWormhole, mvProfile = undefined) {
    if (worldWormhole) this.worldWormhole = worldWormhole;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
    this.renderWormholeCard();
  }

  getPersonalOpenInfo() {
    const p = this.mvProfile;
    if (!p?.personalWormholeRealm || !p?.personalWormholeUntil) return null;
    const remain = new Date(p.personalWormholeUntil).getTime() - Date.now();
    if (remain <= 0) return null;
    return {
      realmId: p.personalWormholeRealm,
      closesAt: p.personalWormholeUntil,
      remainingMs: remain,
    };
  }

  renderWormholeCard() {
    if (!this.wormholeCardEl) return;
    const wh = this.worldWormhole;
    const personal = this.getPersonalOpenInfo();
    const shards = this.mvProfile?.timeShards ?? 0;

    let modeClass = 'state-idle';
    let accentHex = '#38bdf8';
    let titleHtml = '🌀 LỖ GIUN THỜI KHÔNG • ĐA VŨ TRỤ';
    let subHtml = '4 mốc giờ GMT+7/ngày (08h · 12h · 17h · 20h) — Đang tải lịch...';
    let clockIso = null;
    let clockLabel = '';
    let activeEnterRealmId = null;

    if (wh?.status === 'open' && wh.realmId) {
      const r = getRealmById(wh.realmId);
      modeClass = 'state-open';
      accentHex = r?.colorHex || '#2dd4bf';
      titleHtml = `🌀 LỖ GIUN ĐANG MỞ: ${r?.icon || ''} ${r?.name || wh.realmId}`;
      subHtml = `${r?.era || ''} • ${r?.genre || ''} — Xuyên không ngay để thu thập ${r?.currencyIcon || ''} ${r?.currencyName || ''}!`;
      clockIso = wh.closesAt;
      clockLabel = 'Đóng sau';
      activeEnterRealmId = wh.realmId;
    } else if (personal) {
      const r = getRealmById(personal.realmId);
      modeClass = 'state-open';
      accentHex = r?.colorHex || '#a855f7';
      titleHtml = `🌀 LỖ GIUN CÁ NHÂN: ${r?.icon || ''} ${r?.name || personal.realmId}`;
      subHtml = `Cổng riêng của bạn đang mở! Xuyên không ngay để thám hiểm ${r?.name || ''}.`;
      clockIso = personal.closesAt;
      clockLabel = 'Còn lại';
      activeEnterRealmId = personal.realmId;
    } else if (wh?.status === 'warning' && wh.realmId) {
      const r = getRealmById(wh.realmId);
      modeClass = 'state-warning';
      accentHex = r?.colorHex || '#fde047';
      titleHtml = `⚡ DỊ TƯỢNG THỜI KHÔNG: ${r?.icon || ''} ${r?.name || wh.realmId} SẮP MỞ!`;
      subHtml = `Chuẩn bị xuyên không trong ít phút nữa • Bạn đang có 🌀 ${shards} Mảnh Thời Không.`;
      clockIso = wh.opensAt;
      clockLabel = 'Mở sau';
    } else if (wh?.nextSlot) {
      titleHtml = `🌀 LỖ GIUN THỜI KHÔNG • Đợt kế: ${wh.nextSlot.realmName}`;
      subHtml = `${wh.nextSlot.label} • Bạn đang có 🌀 ${shards} Mảnh Thời Không (10 Mảnh mở cổng riêng ngay).`;
      clockIso = wh.nextSlot.opensAt;
      clockLabel = 'Mở sau';
    }

    const clockMs = clockIso ? Math.max(0, new Date(clockIso).getTime() - Date.now()) : 0;

    this.wormholeCardEl.className = `lobby-wormhole-card ${modeClass}`;
    this.wormholeCardEl.style.setProperty('--wh-accent', accentHex);
    this.wormholeCardEl.innerHTML = `
      <div class="lwh-thumb" style="background-image:url('${WORMHOLE_IMAGE}');"></div>
      <div class="lwh-info">
        <div class="lwh-title">${titleHtml}</div>
        <div class="lwh-sub">${subHtml}</div>
      </div>
      ${
        clockIso
          ? `<div class="lwh-clock-box">
              <span>${clockLabel}</span>
              <strong id="lwh-clock-val" data-iso="${clockIso}">${formatWormholeClock(clockMs)}</strong>
            </div>`
          : ''
      }
      <div class="lwh-actions">
        ${
          activeEnterRealmId
            ? `<button id="lwh-btn-warp" type="button" class="btn btn-gold lwh-warp-btn">🌀 Xuyên Không Ngay</button>`
            : ''
        }
        <button id="lwh-btn-hub" type="button" class="btn ${activeEnterRealmId ? 'btn-ghost' : 'btn-primary'}" style="white-space:nowrap;">
          🌌 Đa Vũ Trụ
        </button>
      </div>
    `;

    this.wormholeCardEl.querySelector('#lwh-btn-hub')?.addEventListener('click', () => {
      this.handlers.onOpenMultiverseHub?.();
    });
    this.wormholeCardEl.querySelector('#lwh-btn-warp')?.addEventListener('click', () => {
      if (activeEnterRealmId) {
        this.handlers.onQuickEnterRealm?.(activeEnterRealmId);
      }
    });
  }

  updateWormholeCountdownTick() {
    const el = this.wormholeCardEl?.querySelector('#lwh-clock-val');
    if (!el) return;
    const iso = el.dataset.iso;
    if (!iso) return;
    const remain = Math.max(0, new Date(iso).getTime() - Date.now());
    el.textContent = formatWormholeClock(remain);
    if (remain <= 0) {
      this.renderWormholeCard();
    }
  }

  renderFactionCards() {
    this.factionGrid.innerHTML = '';

    for (const f of FACTION_LIST) {
      const isSelected = this.selectedFactionId === f.id;
      const fm = this.factionMastery?.[f.id] || {
        level: 1,
        exp: 0,
        nextLevelExp: 80,
        skillPoints: 0,
        wins: 0,
        matches: 0,
      };
      const pct = Math.min(100, Math.round((fm.exp / Math.max(1, fm.nextLevelExp || 80)) * 100));

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `faction-card ${isSelected ? 'selected' : ''}`;
      card.title = `${f.name} (Cấp Giới Lv.${fm.level} • ${fm.wins} thắng/${fm.matches} trận) — ${f.ultimateName}: ${f.ultimateDesc}`;
      card.style.setProperty('--faction-color', f.hexColor);
      card.style.setProperty('--faction-glow', `${f.hexColor}88`);

      card.innerHTML = `
        <div class="faction-card-poster" style="background: linear-gradient(145deg, ${f.hexColor}44, #090e1c 88%);">
          <img src="${f.cardImage}" alt="${f.name} - ${f.ultimateName}" loading="eager" />
          <span class="faction-card-lv-badge" style="border-color:${f.hexColor};">
            Lv.${fm.level}${fm.skillPoints > 0 ? ` • +${fm.skillPoints}Đ` : ''}
          </span>
          <span class="faction-card-check" aria-hidden="true">✓</span>
          <div class="faction-card-mastery-bar" title="EXP giới ${f.shortName}: ${fm.exp}/${fm.nextLevelExp}">
            <div class="faction-card-mastery-fill" style="width:${pct}%; background:${f.hexColor};"></div>
          </div>
        </div>
      `;

      card.addEventListener('click', () => {
        this.selectedFactionId = f.id;
        this.renderFactionCards();
        this.handlers.onSelectFaction?.(f.id);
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

  syncAudioButton(muted) {
    if (!this.btnAudio) return;
    this.btnAudio.textContent = muted ? '🔇' : '🔊';
    this.btnAudio.title = muted ? 'Âm thanh đang tắt (Bấm để bật)' : 'Âm thanh đang bật (Bấm để tắt)';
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

  setReconnectSession(session) {
    this.activeReconnectSession = session || null;
    if (!this.reconnectBanner) return;
    if (!session) {
      this.reconnectBanner.classList.add('hidden');
      return;
    }
    this.reconnectBanner.classList.remove('hidden');
    if (this.reconnectTextEl) {
      this.reconnectTextEl.innerHTML = `<strong>Bạn đang có trận đấu dở!</strong> (Phòng <strong>${session.roomCode}</strong>${
        session.isRanked ? ' • 🏆 Đấu Hạng' : ''
      } • Vòng ${session.roundNumber || 1})`;
    }
  }

  setMatchmakingStatus(status) {
    const inQueue = Boolean(status?.inQueue);
    this.qmIdleRow?.classList.toggle('hidden', inQueue);
    this.qmSearchingBox?.classList.toggle('hidden', !inQueue);
    if (inQueue) {
      const modeLabel = status.mode === 'ranked' ? '🏆 Đấu Hạng' : '⚔️ Đấu Thường';
      if (this.qmSearchTitle) {
        this.qmSearchTitle.textContent = `Đang tìm trận ${modeLabel}...`;
      }
      if (this.qmSearchSub) {
        this.qmSearchSub.textContent = `${status.count || 1}/4 người • Tự lấp Bot sau ${status.remainingSeconds ?? 15}s`;
      }
    }
  }

  setPublicRooms(rooms = []) {
    if (!this.publicRoomsListEl) return;
    const list = Array.isArray(rooms) ? rooms : [];
    if (this.publicRoomsCountEl) {
      this.publicRoomsCountEl.textContent = String(list.length);
    }

    if (list.length === 0) {
      this.publicRoomsListEl.innerHTML = `<div class="public-rooms-empty">Chưa có phòng công khai nào đang chờ. Tạo phòng mới hoặc bấm Tìm Trận Nhanh!</div>`;
      return;
    }

    this.publicRoomsListEl.innerHTML = '';
    for (const r of list) {
      const isPlaying = r.status === 'playing' && r.canSpectate;
      const item = document.createElement('div');
      item.className = `public-room-item ${r.isRanked ? 'is-ranked' : ''} ${isPlaying ? 'is-live' : ''}`;
      item.innerHTML = `
        <div class="public-room-meta">
          <div class="public-room-top">
            <strong class="public-room-code">${r.code}</strong>
            <span class="public-room-host">👑 ${r.hostName}</span>
            <span class="public-room-mode ${r.isRanked ? 'ranked' : 'casual'}">
              ${r.isRanked ? '🏆 Hạng' : r.balancedMode ? '⚖️ Cân Bằng' : '⚔️ Thường'}
            </span>
            ${isPlaying ? `<span class="public-room-live-tag">🔴 Đang đánh</span>` : ''}
          </div>
          <div class="public-room-sub">
            Người chơi: <strong>${r.playerCount}/${r.maxPlayers}</strong>
            ${isPlaying ? ` • 👁️ ${r.spectatorCount || 0} khán giả` : ''}
          </div>
        </div>
        ${
          isPlaying
            ? `<button type="button" class="btn btn-ghost public-room-join-btn public-room-spec-btn">👁️ Xem trận</button>`
            : `<button type="button" class="btn btn-primary public-room-join-btn">Vào ngay</button>`
        }
      `;

      if (isPlaying) {
        item.querySelector('.public-room-spec-btn').addEventListener('click', () => {
          this.setError('');
          this.handlers.onSpectateRoom?.(r.code);
        });
      } else {
        item.querySelector('.public-room-join-btn').addEventListener('click', () => {
          this.setError('');
          this.handlers.onJoinRoom?.({
            roomCode: r.code,
            playerName: this.nameInput.value,
            factionId: this.selectedFactionId,
            autoPickFaction: true,
          });
        });
      }

      this.publicRoomsListEl.appendChild(item);
    }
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
    this.waitingRankedBadge?.classList.toggle('hidden', !room.isRanked);
    this.waitingBalancedBadge?.classList.toggle('hidden', !room.balancedMode);
    if (this.waitingVisibilityBadge) {
      this.waitingVisibilityBadge.textContent = room.isPublic !== false ? '🌐 Công Khai' : '🔒 Riêng Tư';
    }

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
