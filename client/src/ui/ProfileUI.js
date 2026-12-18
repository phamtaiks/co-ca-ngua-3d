import {
  BACKGROUND_LIST,
  getExpForNextLevel,
  isBackgroundUnlocked,
} from '../../../shared/backgrounds.js';
import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';
import { getRankTier } from '../../../shared/rank.js';

export class ProfileUI {
  constructor(barContainerEl, handlers) {
    this.barContainerEl = barContainerEl;
    this.handlers = handlers;
    this.profile = null;
    this.selectedBgId = 'default_four_realms';
    this.unclaimedMissions = 0;
    this.socialBadgeCount = 0;
    this.canClaimCheckin = false;

    this.createBgModal();
    this.renderProfileBar();
  }

  createBgModal() {
    const overlay = document.createElement('div');
    overlay.id = 'bg-picker-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass bg-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>🌌 Không Gian Đấu Trường 3D</h2>
            <p id="bg-modal-sub" style="font-size:12px; color:#94a3b8; margin-top:2px;"></p>
          </div>
          <button id="bg-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
        </div>

        <div id="bg-cards-grid" class="bg-cards-grid"></div>
        <div id="bg-modal-error" class="lobby-error"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.bgModalEl = overlay;
    this.bgModalSub = overlay.querySelector('#bg-modal-sub');
    this.bgCardsGrid = overlay.querySelector('#bg-cards-grid');
    this.bgModalError = overlay.querySelector('#bg-modal-error');
    overlay.querySelector('#bg-btn-close').addEventListener('click', () => this.closeBgModal());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeBgModal();
    });
  }

  setProfile(profile, activeBgId = 'default_four_realms') {
    this.profile = profile;
    this.selectedBgId = profile?.selectedBg || activeBgId || 'default_four_realms';
    this.renderProfileBar();
    if (!this.bgModalEl.classList.contains('hidden')) {
      this.renderBgCards();
    }
  }

  setUnclaimedMissions(count = 0) {
    this.unclaimedMissions = Math.max(0, Number(count) || 0);
    this.renderProfileBar();
  }

  setSocialBadgeCount(count = 0) {
    this.socialBadgeCount = Math.max(0, Number(count) || 0);
    this.renderProfileBar();
  }

  setCheckinAvailable(canClaim = false) {
    this.canClaimCheckin = Boolean(canClaim);
    this.renderProfileBar();
  }

  setSelectedBackground(bgId) {
    this.selectedBgId = bgId;
    if (!this.bgModalEl.classList.contains('hidden')) {
      this.renderBgCards();
    }
  }

  renderProfileBar() {
    if (!this.barContainerEl) return;

    const isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';

    if (!this.profile) {
      const tier = getCosmeticTierByLevel(1);
      this.barContainerEl.innerHTML = `
        <div class="profile-bar guest">
          <div class="profile-bar-left">
            <div class="avatar-frame ${tier.cssClass}" title="${tier.frameName} — ${tier.title}">
              <span class="avatar-frame-icon">${tier.icon}</span>
            </div>
            <div class="profile-meta">
              <div class="profile-name-row">
                <span class="level-badge">Lv.1</span>
                <strong>Chế độ Khách</strong>
                <span class="title-pill" style="color:${tier.accentHex}">${tier.title}</span>
                <span class="profile-guest-tag">Không lưu EXP</span>
              </div>
              <div class="profile-sub-note">Đăng nhập để làm Nhiệm Vụ, mở Khung Avatar & 5 không gian 3D</div>
            </div>
          </div>
          <div class="profile-bar-actions">
            <button id="prof-btn-checkin" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              📅 Điểm Danh
            </button>
            <button id="prof-btn-shop" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              🛒 Cửa Hàng
            </button>
            <button id="prof-btn-lb" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              🏆 Xếp Hạng
            </button>
            <button id="prof-btn-social" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              👥 Bạn Bè
            </button>
            <button id="prof-btn-missions" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              📜 Nhiệm Vụ
            </button>
            <button id="prof-btn-skills" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              ⚡ Kỹ Năng
            </button>
            <button id="prof-btn-bg" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              🌌 Background
            </button>
            <button id="prof-btn-login" type="button" class="btn btn-primary" style="padding:7px 12px; font-size:12px;">
              🔑 Đăng nhập / Đăng ký
            </button>
          </div>
        </div>
      `;

      this.barContainerEl
        .querySelector('#prof-btn-checkin')
        .addEventListener('click', () => this.handlers.onOpenCheckin?.());
      this.barContainerEl
        .querySelector('#prof-btn-shop')
        .addEventListener('click', () => this.handlers.onOpenShop?.());
      this.barContainerEl
        .querySelector('#prof-btn-lb')
        .addEventListener('click', () => this.handlers.onOpenLeaderboard?.());
      this.barContainerEl
        .querySelector('#prof-btn-social')
        .addEventListener('click', () => this.handlers.onOpenSocial?.());
      this.barContainerEl
        .querySelector('#prof-btn-missions')
        .addEventListener('click', () => this.handlers.onOpenMissions?.());
      this.barContainerEl
        .querySelector('#prof-btn-skills')
        .addEventListener('click', () => this.handlers.onOpenSkills?.());
      this.barContainerEl
        .querySelector('#prof-btn-bg')
        .addEventListener('click', () => this.openBgModal());
      this.barContainerEl
        .querySelector('#prof-btn-login')
        .addEventListener('click', () => this.handlers.onOpenAuth?.('login'));
      return;
    }

    const p = this.profile;
    const tier = p.cosmetic || getCosmeticTierByLevel(p.level);
    const rankTier = p.rankTier || getRankTier(p.rankPoints || 0);
    const goldVal = p.gold ?? 100;
    const nextExp = p.nextLevelExp || getExpForNextLevel(p.level);
    const pct = Math.min(100, Math.round((p.exp / Math.max(1, nextExp)) * 100));

    const devQuickBar = isDevMode
      ? `
        <div class="dev-lv-strip">
          <span style="font-size:10px; color:#94a3b8; font-weight:700;">DEV TEST:</span>
          <button type="button" class="btn btn-bot dev-lv-btn" data-lv="10">⚡ Đạt Lv 10</button>
          <button type="button" class="btn btn-bot dev-lv-btn" data-lv="20">⚡ Đạt Lv 20</button>
          <button type="button" class="btn btn-bot dev-lv-btn" data-lv="30">⚡ Đạt Lv 30</button>
          <button type="button" id="prof-dev-gold-rank" class="btn btn-gold" style="padding:4px 9px; font-size:11px;">💰 +1000 Vàng & +250 Rank</button>
        </div>
      `
      : '';

    this.barContainerEl.innerHTML = `
      <div class="profile-bar" style="border-color:${tier.accentHex}77;">
        <div class="profile-bar-left profile-inspect-trigger" id="prof-self-inspect" title="Bấm để xem Hồ Sơ & Lịch Sử Đấu của bạn">
          <div class="avatar-frame ${tier.cssClass}" title="${tier.frameName} — ${tier.title}">
            <span class="avatar-frame-icon">${tier.icon}</span>
            <span class="avatar-frame-badge">${tier.badgeIcon}</span>
          </div>
          <div class="profile-meta">
            <div class="profile-name-row">
              <span class="level-badge" style="border:1px solid ${tier.accentHex};">Lv.${p.level}</span>
              <strong style="text-decoration:underline dotted rgba(255,255,255,0.35);">${p.displayName}</strong>
              <span class="rank-badge-pill" style="color:${rankTier.colorHex}; border-color:${rankTier.colorHex}66;" title="Bậc Đấu Hạng (${p.rankPoints || 0} điểm)">
                ${rankTier.icon} ${rankTier.name} (${p.rankPoints || 0})
              </span>
              <span class="gold-pill-sm" title="Số Vàng hiện có">💰 ${goldVal}</span>
              <span class="skill-pts-badge" title="Điểm Kỹ Năng">✦ ${p.skillPoints} ĐKN</span>
              <span class="profile-record">🏆 ${p.wins}/${p.matches}</span>
            </div>
            <div class="profile-exp-row">
              <div class="profile-exp-track">
                <div class="profile-exp-fill" style="width:${pct}%"></div>
              </div>
              <span class="profile-exp-text">EXP ${p.exp}/${nextExp}</span>
            </div>
          </div>
        </div>
        <div class="profile-bar-actions">
          <button id="prof-btn-checkin" type="button" class="btn btn-ghost prof-skill-btn" style="padding:7px 11px; font-size:12px;">
            📅 Điểm Danh
            ${this.canClaimCheckin ? `<span class="notif-dot">!</span>` : ''}
          </button>
          <button id="prof-btn-shop" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
            🛒 Cửa Hàng
          </button>
          <button id="prof-btn-lb" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
            🏆 Xếp Hạng
          </button>
          <button id="prof-btn-social" type="button" class="btn btn-ghost prof-skill-btn" style="padding:7px 11px; font-size:12px;">
            👥 Bạn Bè
            ${this.socialBadgeCount > 0 ? `<span class="notif-dot">${this.socialBadgeCount}</span>` : ''}
          </button>
          <button id="prof-btn-missions" type="button" class="btn btn-ghost prof-skill-btn" style="padding:7px 11px; font-size:12px;">
            📜 Nhiệm Vụ
            ${this.unclaimedMissions > 0 ? `<span class="notif-dot">${this.unclaimedMissions}</span>` : ''}
          </button>
          <button id="prof-btn-skills" type="button" class="btn btn-ghost prof-skill-btn" style="padding:7px 11px; font-size:12px;">
            ⚡ Kỹ Năng
            ${p.skillPoints > 0 ? `<span class="notif-dot">${p.skillPoints}</span>` : ''}
          </button>
          <button id="prof-btn-bg" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
            🌌 Background
          </button>
          <button id="prof-btn-logout" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
            🚪 Đăng xuất
          </button>
        </div>
        ${devQuickBar}
      </div>
    `;

    this.barContainerEl
      .querySelector('#prof-self-inspect')
      ?.addEventListener('click', () => this.handlers.onInspectProfile?.(p.id));
    this.barContainerEl
      .querySelector('#prof-btn-checkin')
      .addEventListener('click', () => this.handlers.onOpenCheckin?.());
    this.barContainerEl
      .querySelector('#prof-btn-shop')
      .addEventListener('click', () => this.handlers.onOpenShop?.());
    this.barContainerEl
      .querySelector('#prof-btn-lb')
      .addEventListener('click', () => this.handlers.onOpenLeaderboard?.());
    this.barContainerEl
      .querySelector('#prof-btn-social')
      .addEventListener('click', () => this.handlers.onOpenSocial?.());
    this.barContainerEl
      .querySelector('#prof-dev-gold-rank')
      ?.addEventListener('click', () => this.handlers.onDevAddGoldRank?.());
    this.barContainerEl
      .querySelector('#prof-btn-missions')
      .addEventListener('click', () => this.handlers.onOpenMissions?.());
    this.barContainerEl
      .querySelector('#prof-btn-skills')
      .addEventListener('click', () => this.handlers.onOpenSkills?.());
    this.barContainerEl
      .querySelector('#prof-btn-bg')
      .addEventListener('click', () => this.openBgModal());
    this.barContainerEl
      .querySelector('#prof-btn-logout')
      .addEventListener('click', () => this.handlers.onLogout?.());

    if (isDevMode) {
      this.barContainerEl.querySelectorAll('.dev-lv-btn').forEach((btn) => {
        btn.addEventListener('click', () =>
          this.handlers.onDevSetLevel?.(Number(btn.dataset.lv))
        );
      });
    }
  }

  openBgModal() {
    this.bgModalError.textContent = '';
    this.renderBgCards();
    this.bgModalEl.classList.remove('hidden');
  }

  closeBgModal() {
    this.bgModalEl.classList.add('hidden');
  }

  renderBgCards() {
    const level = this.profile?.level || 1;
    this.bgModalSub.textContent = this.profile
      ? `Cấp hiện tại: Lv.${level} — Chọn không gian đã mở khóa để đổi ngay lập tức.`
      : 'Bạn đang chơi Khách (Lv.1). Đăng nhập và cày cấp để mở khóa thêm 3 không gian cao cấp!';

    this.bgCardsGrid.innerHTML = '';

    for (const bg of BACKGROUND_LIST) {
      const unlocked = isBackgroundUnlocked(bg.id, level);
      const isSelected = this.selectedBgId === bg.id;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `bg-card ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
      card.disabled = !unlocked;

      card.innerHTML = `
        <div class="bg-card-preview" style="background:${bg.previewGradient};">
          <span class="bg-card-icon">${bg.icon}</span>
          ${
            !unlocked
              ? `<span class="bg-lock-pill">🔒 Lv.${bg.unlockLevel}</span>`
              : isSelected
                ? `<span class="bg-active-pill">✓ Đang dùng</span>`
                : `<span class="bg-unlock-pill">Lv.${bg.unlockLevel}</span>`
          }
        </div>
        <div class="bg-card-body">
          <div class="bg-card-name" style="color:${bg.accentHex}">${bg.name}</div>
          <div class="bg-card-desc">${bg.description}</div>
        </div>
      `;

      if (unlocked) {
        card.addEventListener('click', async () => {
          this.bgModalError.textContent = '';
          const res = await this.handlers.onSelectBackground?.(bg.id);
          if (res && !res.ok) {
            this.bgModalError.textContent = res.error || 'Không thể đổi Background.';
          }
        });
      }

      this.bgCardsGrid.appendChild(card);
    }
  }
}
