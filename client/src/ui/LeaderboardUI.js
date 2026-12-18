import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';
import { getRankTier } from '../../../shared/rank.js';

const LB_TABS = [
  { id: 'rank', label: '🏆 Top Cao Thủ Rank' },
  { id: 'level', label: '⭐ Top Cấp Độ' },
  { id: 'kicks', label: '💥 Top Đá Ngựa' },
  { id: 'streak', label: '🔥 Top Chuỗi Lửa' },
];

export class LeaderboardUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeType = 'rank';
    this.loading = false;
    this.entries = [];
    this.myRank = null;
    this.offline = false;
    this.error = '';

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'leaderboard-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass lb-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>🏆 Bảng Xếp Hạng Top 50 Tứ Giới</h2>
            <p style="font-size:12px; color:#94a3b8; margin-top:2px;">Vinh danh những chiến binh xuất sắc nhất đấu trường online</p>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <button id="lb-btn-refresh" type="button" class="btn btn-ghost" style="padding:6px 10px; font-size:12px;">🔄 Làm mới</button>
            <button id="lb-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
          </div>
        </div>

        <div id="lb-tabs" class="lb-tabs"></div>
        <div id="lb-list" class="lb-list"></div>
        <div id="lb-my-rank" class="lb-my-rank hidden"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.tabsEl = overlay.querySelector('#lb-tabs');
    this.listEl = overlay.querySelector('#lb-list');
    this.myRankEl = overlay.querySelector('#lb-my-rank');

    overlay.querySelector('#lb-btn-close').addEventListener('click', () => this.close());
    overlay.querySelector('#lb-btn-refresh').addEventListener('click', () => this.loadTab(this.activeType));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
  }

  open(defaultType = 'rank') {
    this.activeType = defaultType;
    this.modalEl.classList.remove('hidden');
    this.loadTab(this.activeType);
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  async loadTab(type) {
    this.activeType = type;
    this.loading = true;
    this.error = '';
    this.render();

    const res = await this.handlers.onFetch?.(type);
    this.loading = false;
    if (!res?.ok) {
      this.error = res?.error || 'Không tải được Bảng Xếp Hạng.';
      this.entries = [];
      this.myRank = null;
    } else {
      this.entries = res.entries || [];
      this.myRank = res.myRank || null;
      this.offline = Boolean(res.offline);
    }
    this.render();
  }

  renderRowHtml(entry, isSelf = false) {
    const cosmetic = entry.cosmetic || getCosmeticTierByLevel(entry.level || 1);
    const rankTier = entry.rankTier || getRankTier(entry.rankPoints || 0);

    let medalHtml = `<span class="lb-rank-num">#${entry.rank}</span>`;
    let rowExtra = '';
    if (entry.rank === 1) {
      medalHtml = `<span class="lb-medal gold">🥇</span>`;
      rowExtra = 'top-1';
    } else if (entry.rank === 2) {
      medalHtml = `<span class="lb-medal silver">🥈</span>`;
      rowExtra = 'top-2';
    } else if (entry.rank === 3) {
      medalHtml = `<span class="lb-medal bronze">🥉</span>`;
      rowExtra = 'top-3';
    }

    const subText =
      this.activeType === 'streak' && entry.partnerName
        ? `Cùng <strong>${entry.partnerName}</strong> • ${rankTier.icon} ${rankTier.name}`
        : `${rankTier.icon} ${rankTier.name} (${entry.rankPoints || 0} ĐR) • Thắng ${entry.wins || 0}/${entry.matches || 0}`;

    return `
      <div class="lb-row lb-clickable ${rowExtra} ${isSelf ? 'is-self' : ''}" data-inspect-id="${entry.playerId}" title="Bấm để xem Hồ Sơ & Lịch Sử Đấu">
        <div class="lb-pos">${medalHtml}</div>
        <div class="avatar-frame avatar-frame-sm ${cosmetic.cssClass}">
          <span class="avatar-frame-icon">${cosmetic.icon}</span>
        </div>
        <div class="lb-player-info">
          <div class="lb-player-name">
            <span>${entry.displayName}</span>
            <span class="lb-lv-pill" style="color:${cosmetic.accentHex};">Lv.${entry.level}</span>
            ${isSelf ? `<span class="lb-you-tag">Bạn</span>` : ''}
          </div>
          <div class="lb-player-sub">${subText}</div>
        </div>
        <div class="lb-score-val" style="color:${
          this.activeType === 'rank'
            ? rankTier.colorHex
            : this.activeType === 'streak'
              ? entry.streakTier?.colorHex || '#fb923c'
              : '#fde047'
        };">
          ${entry.valueLabel}
        </div>
      </div>
    `;
  }

  render() {
    this.tabsEl.innerHTML = '';
    for (const tab of LB_TABS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lb-tab-btn ${this.activeType === tab.id ? 'active' : ''}`;
      btn.textContent = tab.label;
      btn.addEventListener('click', () => this.loadTab(tab.id));
      this.tabsEl.appendChild(btn);
    }

    if (this.loading) {
      this.listEl.innerHTML = `<div class="lb-empty">⏳ Đang tải bảng xếp hạng Top 50...</div>`;
      this.myRankEl.classList.add('hidden');
      return;
    }

    if (this.error) {
      this.listEl.innerHTML = `<div class="lb-empty" style="color:#fda4af;">${this.error}</div>`;
      this.myRankEl.classList.add('hidden');
      return;
    }

    if (this.offline) {
      this.listEl.innerHTML = `<div class="lb-empty">Chưa kết nối Supabase — cấu hình cơ sở dữ liệu để xem Bảng Xếp Hạng online!</div>`;
      this.myRankEl.classList.add('hidden');
      return;
    }

    if (this.entries.length === 0) {
      this.listEl.innerHTML = `<div class="lb-empty">Chưa có dữ liệu xếp hạng cho mục này. Hãy là người đầu tiên ghi danh!</div>`;
    } else {
      this.listEl.innerHTML = this.entries
        .map((entry) => this.renderRowHtml(entry, this.myRank?.playerId === entry.playerId))
        .join('');
      this.listEl.querySelectorAll('[data-inspect-id]').forEach((rowEl) => {
        rowEl.addEventListener('click', () => {
          const pid = rowEl.dataset.inspectId;
          if (pid) this.handlers.onInspectProfile?.(pid);
        });
      });
    }

    if (this.myRank) {
      this.myRankEl.classList.remove('hidden');
      this.myRankEl.innerHTML = `
        <div class="lb-my-label">📍 Thứ hạng hiện tại của bạn</div>
        ${this.renderRowHtml(this.myRank, true)}
      `;
      this.myRankEl.querySelector('[data-inspect-id]')?.addEventListener('click', () => {
        if (this.myRank?.playerId) this.handlers.onInspectProfile?.(this.myRank.playerId);
      });
    } else {
      this.myRankEl.classList.add('hidden');
    }
  }
}
