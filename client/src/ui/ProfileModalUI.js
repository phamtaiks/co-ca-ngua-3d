import { FACTIONS } from '../../../shared/factions.js';
import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';
import { getRankTier } from '../../../shared/rank.js';
import { getDiceSkinConfig, getTrailConfig } from '../../../shared/shop.js';

export class ProfileModalUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.loading = false;
    this.error = '';
    this.data = null;
    this.isLoggedIn = false;

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'profile-inspect-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass inspect-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>🪪 Hồ Sơ Chiến Binh & Lịch Sử Đấu</h2>
            <p style="font-size:12px; color:#94a3b8; margin-top:2px;">Thống kê chiến tích, trang bị 3D và 20 trận gần nhất</p>
          </div>
          <button id="inspect-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
        </div>
        <div id="inspect-content" class="inspect-content"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.contentEl = overlay.querySelector('#inspect-content');

    overlay.querySelector('#inspect-btn-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
  }

  setLoggedIn(flag) {
    this.isLoggedIn = Boolean(flag);
  }

  async openPlayer(playerId) {
    if (!playerId) return;
    this.loading = true;
    this.error = '';
    this.data = null;
    this.modalEl.classList.remove('hidden');
    this.render();

    const res = await this.handlers.onFetchProfile?.(playerId);
    this.loading = false;
    if (!res?.ok) {
      this.error = res?.error || 'Không tải được hồ sơ người chơi.';
    } else {
      this.data = res;
    }
    this.render();
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  render() {
    if (this.loading) {
      this.contentEl.innerHTML = `<div class="lb-empty">⏳ Đang tải hồ sơ chiến binh...</div>`;
      return;
    }

    if (this.error || !this.data?.profile) {
      this.contentEl.innerHTML = `<div class="lb-empty" style="color:#fda4af;">${
        this.error || 'Không có dữ liệu hồ sơ.'
      }</div>`;
      return;
    }

    const { profile: p, stats, matchHistory = [], relation } = this.data;
    const cosmetic = p.cosmetic || getCosmeticTierByLevel(p.level);
    const rankTier = p.rankTier || getRankTier(p.rankPoints || 0);
    const diceCfg = getDiceSkinConfig(p.equippedDice);
    const trailCfg = getTrailConfig(p.equippedTrail);

    let friendBtnHtml = '';
    if (this.isLoggedIn && relation && relation !== 'self') {
      if (relation === 'accepted') {
        friendBtnHtml = `<span class="inspect-rel-pill accepted">✓ Bạn bè</span>`;
      } else if (relation === 'pending_sent') {
        friendBtnHtml = `<span class="inspect-rel-pill pending">⏳ Đã gửi lời mời</span>`;
      } else if (relation === 'pending_received') {
        friendBtnHtml = `<span class="inspect-rel-pill pending">📩 Đang chờ bạn duyệt</span>`;
      } else {
        friendBtnHtml = `<button id="inspect-btn-add-friend" type="button" class="btn btn-primary" style="padding:7px 12px; font-size:12px;">➕ Kết bạn</button>`;
      }
    }

    const historyHtml =
      matchHistory.length === 0
        ? `<div class="lb-empty" style="padding:18px;">Chưa có lịch sử đấu nào được ghi nhận.</div>`
        : matchHistory
            .map((m) => {
              const f = FACTIONS[m.faction];
              const medal =
                m.placement === 1
                  ? '🏆 #1'
                  : m.placement === 2
                    ? '🥈 #2'
                    : m.placement === 3
                      ? '🥉 #3'
                      : `#${m.placement}`;
              const dt = m.createdAt
                ? new Date(m.createdAt).toLocaleString('vi-VN', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';
              const rankText = m.isRanked
                ? `<span class="mh-rank ${m.rankDelta >= 0 ? 'pos' : 'neg'}">${
                    m.rankDelta >= 0 ? `+${m.rankDelta}` : m.rankDelta
                  } ĐR</span>`
                : '';

              return `
                <div class="mh-row ${m.placement === 1 ? 'win' : ''}">
                  <div class="mh-place">${medal}</div>
                  <div class="mh-main">
                    <div class="mh-top">
                      <span style="color:${f?.hexColor || '#f8fafc'}; font-weight:800;">${f?.icon || '⚔️'} ${
                f?.shortName || m.faction
              }</span>
                      <span class="mh-mode ${m.isRanked ? 'ranked' : 'casual'}">${
                m.isRanked ? '🏆 Hạng' : '⚔️ Thường'
              }</span>
                      <span class="mh-code">#${m.roomCode}</span>
                      <span class="mh-time">${dt}</span>
                    </div>
                    <div class="mh-sub">
                      <span>💥 Đá: ${m.kicks}</span>
                      <span>✨ Skill: ${m.skillsCast}</span>
                      <span style="color:#7dd3fc;">+${m.expGained} EXP</span>
                      <span style="color:#fde047;">+${m.goldGained} 💰</span>
                      ${rankText}
                    </div>
                  </div>
                </div>
              `;
            })
            .join('');

    this.contentEl.innerHTML = `
      <div class="inspect-hero" style="border-color:${cosmetic.accentHex}77;">
        <div class="inspect-hero-left">
          <div class="avatar-frame ${cosmetic.cssClass}" style="width:58px; height:58px;">
            <span class="avatar-frame-icon" style="font-size:28px;">${cosmetic.icon}</span>
            <span class="avatar-frame-badge">${cosmetic.badgeIcon}</span>
          </div>
          <div>
            <div class="inspect-name-line">
              <strong>${p.displayName}</strong>
              <span class="level-badge" style="border:1px solid ${cosmetic.accentHex};">Lv.${p.level}</span>
            </div>
            <div class="inspect-sub-line">
              <span>@${p.username}</span>
              <span>•</span>
              <span style="color:${cosmetic.accentHex}; font-weight:700;">${cosmetic.title}</span>
              <span>•</span>
              <span style="color:${rankTier.colorHex}; font-weight:800;">${rankTier.icon} ${rankTier.name} (${p.rankPoints} ĐR)</span>
            </div>
            <div class="inspect-equip-line">
              <span>🎲 Xúc xắc: <strong>${diceCfg.icon} ${diceCfg.name}</strong></span>
              <span>•</span>
              <span>✨ Vệt chạy: <strong>${trailCfg.icon} ${trailCfg.name}</strong></span>
            </div>
          </div>
        </div>
        <div>${friendBtnHtml}</div>
      </div>

      <div class="inspect-stats-grid">
        <div class="inspect-stat-box">
          <div class="inspect-stat-val" style="color:#4ade80;">${p.winRate}%</div>
          <div class="inspect-stat-lbl">Tỉ lệ thắng</div>
        </div>
        <div class="inspect-stat-box">
          <div class="inspect-stat-val" style="color:#fde047;">${p.wins}/${p.matches}</div>
          <div class="inspect-stat-lbl">Thắng / Trận</div>
        </div>
        <div class="inspect-stat-box">
          <div class="inspect-stat-val" style="color:#fb923c;">💥 ${stats?.totalKicks ?? 0}</div>
          <div class="inspect-stat-lbl">Đá ngựa</div>
        </div>
        <div class="inspect-stat-box">
          <div class="inspect-stat-val" style="color:#c084fc;">⚡ ${stats?.totalSkillsCast ?? 0}</div>
          <div class="inspect-stat-lbl">Tuyệt kỹ</div>
        </div>
      </div>

      <div class="inspect-history-wrap">
        <div class="field-label" style="margin-bottom:6px;">📜 Lịch Sử 20 Trận Gần Nhất</div>
        <div class="mh-list">${historyHtml}</div>
      </div>
    `;

    const addBtn = this.contentEl.querySelector('#inspect-btn-add-friend');
    addBtn?.addEventListener('click', async () => {
      addBtn.disabled = true;
      addBtn.textContent = 'Đang gửi...';
      const res = await this.handlers.onSendFriendRequest?.(p.id);
      if (res?.ok) {
        this.data.relation = 'pending_sent';
        this.render();
      } else {
        addBtn.disabled = false;
        addBtn.textContent = '➕ Kết bạn';
      }
    });
  }
}
