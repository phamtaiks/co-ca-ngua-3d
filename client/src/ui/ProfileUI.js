import {
  BACKGROUND_LIST,
  getExpForNextLevel,
  isBackgroundUnlocked,
} from '../../../shared/backgrounds.js';

export class ProfileUI {
  constructor(barContainerEl, handlers) {
    this.barContainerEl = barContainerEl;
    this.handlers = handlers;
    this.profile = null;
    this.selectedBgId = 'default_four_realms';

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

  setSelectedBackground(bgId) {
    this.selectedBgId = bgId;
    if (!this.bgModalEl.classList.contains('hidden')) {
      this.renderBgCards();
    }
  }

  renderProfileBar() {
    if (!this.barContainerEl) return;

    if (!this.profile) {
      this.barContainerEl.innerHTML = `
        <div class="profile-bar guest">
          <div class="profile-bar-left">
            <span class="level-badge">Lv.1</span>
            <div class="profile-meta">
              <div class="profile-name-row">
                <strong>Chế độ Khách</strong>
                <span class="profile-guest-tag">Không lưu EXP</span>
              </div>
              <div class="profile-sub-note">Đăng nhập để tích EXP, lên cấp và mở khóa 5 không gian 3D</div>
            </div>
          </div>
          <div class="profile-bar-actions">
            <button id="prof-btn-skills" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              ⚡ Kỹ Năng
            </button>
            <button id="prof-btn-bg" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
              🌌 Đổi Background
            </button>
            <button id="prof-btn-login" type="button" class="btn btn-primary" style="padding:7px 12px; font-size:12px;">
              🔑 Đăng nhập / Đăng ký
            </button>
          </div>
        </div>
      `;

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
    const nextExp = p.nextLevelExp || getExpForNextLevel(p.level);
    const pct = Math.min(100, Math.round((p.exp / Math.max(1, nextExp)) * 100));

    this.barContainerEl.innerHTML = `
      <div class="profile-bar">
        <div class="profile-bar-left">
          <span class="level-badge">Lv.${p.level}</span>
          <div class="profile-meta">
            <div class="profile-name-row">
              <strong>${p.displayName}</strong>
              <span class="skill-pts-badge" title="Điểm Kỹ Năng (dùng cho Giai đoạn 8)">✦ ${p.skillPoints} ĐKN</span>
              <span class="profile-record">🏆 ${p.wins}/${p.matches} trận</span>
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
          <button id="prof-btn-skills" type="button" class="btn btn-ghost prof-skill-btn" style="padding:7px 11px; font-size:12px;">
            ⚡ Kỹ Năng
            ${p.skillPoints > 0 ? `<span class="notif-dot">${p.skillPoints}</span>` : ''}
          </button>
          <button id="prof-btn-bg" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
            🌌 Đổi Background
          </button>
          <button id="prof-btn-logout" type="button" class="btn btn-ghost" style="padding:7px 11px; font-size:12px;">
            🚪 Đăng xuất
          </button>
        </div>
      </div>
    `;

    this.barContainerEl
      .querySelector('#prof-btn-skills')
      .addEventListener('click', () => this.handlers.onOpenSkills?.());
    this.barContainerEl
      .querySelector('#prof-btn-bg')
      .addEventListener('click', () => this.openBgModal());
    this.barContainerEl
      .querySelector('#prof-btn-logout')
      .addEventListener('click', () => this.handlers.onLogout?.());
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
