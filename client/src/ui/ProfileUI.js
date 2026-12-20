import {
  BACKGROUND_LIST,
  DEFAULT_BACKGROUND_ID,
  getExpForNextLevel,
  isBackgroundUnlocked,
} from '../../../shared/backgrounds.js';
import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';
import { getRankTier } from '../../../shared/rank.js';
import { formatVnd } from '../../../shared/rewards.js';

const RPG_ICONS = {
  checkin: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5" stroke="currentColor" stroke-width="1.9"/><path d="M3 9.5h18M8 2.5v3.5M16 2.5v3.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M8.5 14.8l2.3 2.3 4.8-4.8" stroke="#fde047" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  shop: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><path d="M3 4.5h2.4l2.2 10.2a1.5 1.5 0 001.5 1.2h8.6a1.5 1.5 0 001.4-1.1L21 8H6.3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.8" cy="19.5" r="1.5" fill="#fde047"/><circle cx="17.5" cy="19.5" r="1.5" fill="#fde047"/></svg>`,
  rank: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><path d="M4 7.5l3.6 3.2L12 5l4.4 5.7L20 7.5l-1.8 9.2H5.8L4 7.5z" fill="rgba(253,224,71,0.22)" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M6.2 19.5h11.6" stroke="#fde047" stroke-width="2" stroke-linecap="round"/></svg>`,
  tournament: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><path d="M7 4.5h10v4.8a5 5 0 01-10 0V4.5z" fill="rgba(253,224,71,0.22)" stroke="currentColor" stroke-width="1.9"/><path d="M7 6.5H4.5a2 2 0 000 4H7M17 6.5h2.5a2 2 0 010 4H17M12 14.3v4.2M8.5 19.5h7" stroke="#fde047" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  friends: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8.5" r="3.2" stroke="currentColor" stroke-width="1.9"/><path d="M3.5 19c.6-3.1 2.9-4.8 5.5-4.8s4.9 1.7 5.5 4.8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="16.4" cy="9.5" r="2.4" stroke="#7dd3fc" stroke-width="1.7"/><path d="M15.8 14.4c2.1.2 3.9 1.6 4.5 4.1" stroke="#7dd3fc" stroke-width="1.7" stroke-linecap="round"/></svg>`,
  missions: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><path d="M6.5 4.5h11a2 2 0 012 2v11.5a2 2 0 01-2 2h-11a2 2 0 01-2-2V6.5a2 2 0 012-2z" fill="rgba(245,158,11,0.16)" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 9.2h7M8.5 12.6h7M8.5 16h4.5" stroke="#fde047" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  skills: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><path d="M13.5 2.8L5.6 13h5.5l-.8 8.2L18.4 11h-5.5l.6-8.2z" fill="rgba(56,189,248,0.3)" stroke="#7dd3fc" stroke-width="1.9" stroke-linejoin="round"/></svg>`,
  bg: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><rect x="3" y="4.5" width="18" height="15" rx="2.4" stroke="currentColor" stroke-width="1.9"/><circle cx="8.5" cy="9.5" r="1.6" fill="#fde047"/><path d="M4.5 17.2l4.8-4.6 3.4 3.1 2.8-2.6 4 4.1" stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  rewards: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="9" width="17" height="11.5" rx="2" fill="rgba(253,224,71,0.18)" stroke="currentColor" stroke-width="1.9"/><path d="M2.5 9h19M12 9v11.5" stroke="#fde047" stroke-width="1.9"/><path d="M12 9C12 6 9.5 4.2 7.8 5.2 6.2 6.2 7.2 9 12 9zm0 0c0-3 2.5-4.8 4.2-3.8 1.6 1 .6 3.8-4.2 3.8z" stroke="#fde047" stroke-width="1.8"/></svg>`,
  feedback: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><path d="M4 5.5A2.5 2.5 0 016.5 3h11A2.5 2.5 0 0120 5.5v8A2.5 2.5 0 0117.5 16H9l-4.5 4v-4.5A2.5 2.5 0 014 13.5v-8z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M8.5 8.5h7M8.5 11.8h4.5" stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  logout: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><path d="M10 4.5H6a2 2 0 00-2 2v11a2 2 0 002 2h4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M14.5 8l4.5 4-4.5 4M19 12H9.5" stroke="#fca5a5" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  login: `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><circle cx="8.5" cy="12" r="3.6" stroke="#fde047" stroke-width="1.9"/><path d="M12.1 12H20M17 12v3M19.8 12v2.4" stroke="#fde047" stroke-width="1.9" stroke-linecap="round"/></svg>`,
};

export class ProfileUI {
  constructor(barContainerEl, handlers) {
    this.barContainerEl = barContainerEl;
    this.handlers = handlers;
    this.profile = null;
    this.selectedBgId = DEFAULT_BACKGROUND_ID;
    this.unclaimedMissions = 0;
    this.socialBadgeCount = 0;
    this.canClaimCheckin = false;
    this.canClaimStreakReward = false;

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

  setProfile(profile, activeBgId = DEFAULT_BACKGROUND_ID) {
    this.profile = profile;
    this.selectedBgId = profile?.selectedBg || activeBgId || DEFAULT_BACKGROUND_ID;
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

  setStreakRewardAvailable(canClaim = false) {
    this.canClaimStreakReward = Boolean(canClaim);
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
        <div class="profile-bar guest xx-profile-contents">
          <div class="xx-hud-left">
            <div class="xx-avatar-card">
              <div class="xx-oct-avatar-wrap">
                <div class="avatar-frame xx-oct-avatar ${tier.cssClass}" title="${tier.frameName} — ${tier.title}">
                  <span class="avatar-frame-icon">${tier.icon}</span>
                </div>
                <span class="xx-lv-pill">Lv.1</span>
              </div>
              <div class="xx-user-info">
                <div class="xx-name-line">
                  <strong class="xx-display-name">Chế Độ Khách</strong>
                  <span class="xx-guest-chip">Chưa lưu EXP</span>
                </div>
                <div class="xx-exp-bar-wrap">
                  <div class="xx-exp-track"><div class="xx-exp-fill" style="width:12%"></div></div>
                  <span class="xx-exp-lbl">Đăng nhập để lưu tiến độ</span>
                </div>
              </div>
            </div>
          </div>

          <div class="xx-hud-right-icons">
            <button id="prof-btn-checkin" type="button" class="xx-icon-btn">
              <span class="xx-ic-box">${RPG_ICONS.checkin}</span><span class="xx-ic-lbl">Điểm Danh</span>
            </button>
            <button id="prof-btn-shop" type="button" class="xx-icon-btn">
              <span class="xx-ic-box">${RPG_ICONS.shop}</span><span class="xx-ic-lbl">Cửa Hàng</span>
            </button>
            <button id="prof-btn-lb" type="button" class="xx-icon-btn">
              <span class="xx-ic-box">${RPG_ICONS.rank}</span><span class="xx-ic-lbl">Xếp Hạng</span>
            </button>
            <button id="prof-btn-missions" type="button" class="xx-icon-btn">
              <span class="xx-ic-box">${RPG_ICONS.missions}</span><span class="xx-ic-lbl">Nhiệm Vụ</span>
            </button>
            <button id="prof-btn-skills" type="button" class="xx-icon-btn">
              <span class="xx-ic-box">${RPG_ICONS.skills}</span><span class="xx-ic-lbl">Kỹ Năng</span>
            </button>
            <button id="prof-btn-social" type="button" class="xx-icon-btn">
              <span class="xx-ic-box">${RPG_ICONS.friends}</span><span class="xx-ic-lbl">Bạn Bè</span>
            </button>
            <button id="prof-btn-login" type="button" class="xx-icon-btn xx-icon-accent">
              <span class="xx-ic-box">${RPG_ICONS.login}</span><span class="xx-ic-lbl">Đăng Nhập</span>
            </button>
          </div>

          <div class="xx-side-ribbon" aria-label="Tiện ích mở rộng">
            <button id="prof-btn-tournament" type="button" class="xx-ribbon-btn xx-ribbon-gold" title="Giải Đấu 5K">
              ${RPG_ICONS.tournament}<span>Giải Đấu 5K</span>
            </button>
            <button id="prof-btn-rewards" type="button" class="xx-ribbon-btn xx-ribbon-gold" title="Đổi Thưởng & Giữ Chuỗi">
              ${RPG_ICONS.rewards}<span>Đổi Thưởng</span>
            </button>
            <button id="prof-btn-bg" type="button" class="xx-ribbon-btn" title="Đổi Background 3D">
              ${RPG_ICONS.bg}<span>Background</span>
            </button>
            <button id="prof-btn-feedback" type="button" class="xx-ribbon-btn" title="Gửi Phản Hồi">
              ${RPG_ICONS.feedback}<span>Phản Hồi</span>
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
        .querySelector('#prof-btn-tournament')
        .addEventListener('click', () => this.handlers.onOpenTournament?.());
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
        .querySelector('#prof-btn-rewards')
        .addEventListener('click', () => this.handlers.onOpenRewards?.('streak'));
      this.barContainerEl
        .querySelector('#prof-btn-feedback')
        .addEventListener('click', () => this.handlers.onOpenFeedback?.());
      this.barContainerEl
        .querySelector('#prof-btn-login')
        .addEventListener('click', () => this.handlers.onOpenAuth?.('login'));
      return;
    }

    const p = this.profile;
    const tier = p.cosmetic || getCosmeticTierByLevel(p.level);
    const rankTier = p.rankTier || getRankTier(p.rankPoints || 0);
    const goldVal = p.gold ?? 100;
    const vndVal = p.rewardPoints ?? 0;
    const q = p.dailyQuota || {
      freeRemaining: 5,
      freeMax: 5,
      adRemaining: 0,
      adUnlocked: 0,
      adMax: 5,
      totalUsed: 0,
      totalMax: 10,
      canWatchAd: true,
    };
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
      <div class="profile-bar xx-profile-contents">
        <div class="xx-hud-left">
          <div class="xx-avatar-card profile-inspect-trigger" id="prof-self-inspect" title="Bấm để xem Hồ Sơ & Lịch Sử Đấu của bạn">
            <div class="xx-oct-avatar-wrap">
              <div class="avatar-frame xx-oct-avatar ${tier.cssClass}" title="${tier.frameName} — ${tier.title}">
                <span class="avatar-frame-icon">${tier.icon}</span>
                <span class="avatar-frame-badge">${tier.badgeIcon}</span>
              </div>
              <span class="xx-lv-pill" style="border-color:${tier.accentHex};">Lv.${p.level}</span>
            </div>

            <div class="xx-user-info">
              <div class="xx-name-line">
                <strong class="xx-display-name profile-display-name">${p.displayName}</strong>
                <span class="xx-rank-chip" style="color:${rankTier.colorHex}; border-color:${rankTier.colorHex}66;" title="Bậc Đấu Hạng (${p.rankPoints || 0} điểm)">
                  ${rankTier.icon} ${rankTier.name}
                </span>
                <span class="xx-record-chip" title="Thắng / Tổng trận">🏆 ${p.wins}/${p.matches}</span>
              </div>
              <div class="xx-exp-bar-wrap">
                <div class="xx-exp-track">
                  <div class="xx-exp-fill" style="width:${pct}%"></div>
                </div>
                <span class="xx-exp-lbl">EXP ${p.exp}/${nextExp}</span>
              </div>
              <div class="xx-resource-row">
                <span class="xx-res-pill gold" title="Số Vàng hiện có">💰 <strong>${goldVal}</strong></span>
                <span class="xx-res-pill vnd" title="Điểm thưởng VNĐ — Đổi Thẻ/CK từ 200.000đ">💵 <strong>${formatVnd(vndVal)}</strong></span>
                <span class="xx-res-pill sp" title="Điểm Kỹ Năng">✦ <strong>+${p.skillPoints} ĐKN</strong></span>
              </div>
            </div>
          </div>

          <div class="xx-quota-pill">
            <span class="xx-quota-txt" title="Lượt thưởng 500đ/ván: Free ${q.freeRemaining}/${q.freeMax} • QC ${q.adRemaining} (${q.adUnlocked}/${q.adMax})">
              🎟️ 500đ/ván: <strong>${q.totalUsed}/${q.totalMax}</strong>
              <span class="xx-quota-sub">(Free ${q.freeRemaining} · QC ${q.adRemaining})</span>
            </span>
            <button id="prof-btn-watch-ad" type="button" class="xx-ad-btn" ${q.canWatchAd ? '' : 'disabled'}>
              ${q.canWatchAd ? '📺 Xem QC (+1)' : '✓ 5/5 QC'}
            </button>
          </div>
          ${devQuickBar}
        </div>

        <div class="xx-hud-right-icons">
          <button id="prof-btn-checkin" type="button" class="xx-icon-btn">
            <span class="xx-ic-box">${RPG_ICONS.checkin}</span><span class="xx-ic-lbl">Điểm Danh</span>
            ${this.canClaimCheckin ? `<span class="xx-notif-dot">!</span>` : ''}
          </button>
          <button id="prof-btn-shop" type="button" class="xx-icon-btn">
            <span class="xx-ic-box">${RPG_ICONS.shop}</span><span class="xx-ic-lbl">Cửa Hàng</span>
          </button>
          <button id="prof-btn-lb" type="button" class="xx-icon-btn">
            <span class="xx-ic-box">${RPG_ICONS.rank}</span><span class="xx-ic-lbl">Xếp Hạng</span>
          </button>
          <button id="prof-btn-missions" type="button" class="xx-icon-btn">
            <span class="xx-ic-box">${RPG_ICONS.missions}</span><span class="xx-ic-lbl">Nhiệm Vụ</span>
            ${this.unclaimedMissions > 0 ? `<span class="xx-notif-dot">${this.unclaimedMissions}</span>` : ''}
          </button>
          <button id="prof-btn-skills" type="button" class="xx-icon-btn">
            <span class="xx-ic-box">${RPG_ICONS.skills}</span><span class="xx-ic-lbl">Kỹ Năng</span>
            ${p.skillPoints > 0 ? `<span class="xx-notif-dot">${p.skillPoints}</span>` : ''}
          </button>
          <button id="prof-btn-social" type="button" class="xx-icon-btn">
            <span class="xx-ic-box">${RPG_ICONS.friends}</span><span class="xx-ic-lbl">Bạn Bè</span>
            ${this.socialBadgeCount > 0 ? `<span class="xx-notif-dot">${this.socialBadgeCount}</span>` : ''}
          </button>
          <button id="prof-btn-logout" type="button" class="xx-icon-btn xx-icon-danger">
            <span class="xx-ic-box">${RPG_ICONS.logout}</span><span class="xx-ic-lbl">Đăng Xuất</span>
          </button>
        </div>

        <div class="xx-side-ribbon" aria-label="Tiện ích mở rộng">
          <button id="prof-btn-tournament" type="button" class="xx-ribbon-btn xx-ribbon-gold" title="Giải Đấu 5K">
            ${RPG_ICONS.tournament}<span>Giải Đấu 5K</span>
          </button>
          <button id="prof-btn-rewards" type="button" class="xx-ribbon-btn xx-ribbon-gold" title="Đổi Thưởng & Giữ Chuỗi">
            ${RPG_ICONS.rewards}<span>Đổi Thưởng</span>
            ${this.canClaimStreakReward ? `<span class="xx-notif-dot">!</span>` : ''}
          </button>
          <button id="prof-btn-bg" type="button" class="xx-ribbon-btn" title="Đổi Background 3D">
            ${RPG_ICONS.bg}<span>Background</span>
          </button>
          <button id="prof-btn-feedback" type="button" class="xx-ribbon-btn" title="Gửi Phản Hồi">
            ${RPG_ICONS.feedback}<span>Phản Hồi</span>
          </button>
        </div>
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
      .querySelector('#prof-btn-tournament')
      .addEventListener('click', () => this.handlers.onOpenTournament?.());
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
      .querySelector('#prof-btn-rewards')
      .addEventListener('click', () => this.handlers.onOpenRewards?.('streak'));
    this.barContainerEl
      .querySelector('#prof-btn-feedback')
      .addEventListener('click', () => this.handlers.onOpenFeedback?.());
    this.barContainerEl
      .querySelector('#prof-btn-watch-ad')
      ?.addEventListener('click', () => this.handlers.onOpenWatchAd?.());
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
