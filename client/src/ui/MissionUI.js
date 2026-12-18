import { ACHIEVEMENT_MISSIONS, DAILY_MISSIONS } from '../../../shared/missions.js';

function createGuestPreviewMissions() {
  const mapDef = (m) => ({
    ...m,
    progress: 0,
    isCompleted: false,
    isClaimed: false,
    canClaim: false,
  });
  return {
    daily: DAILY_MISSIONS.map(mapDef),
    achievements: ACHIEVEMENT_MISSIONS.map(mapDef),
    unclaimedCount: 0,
  };
}

export class MissionUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeTab = 'daily'; // 'daily' | 'achievement'
    this.isLoggedIn = false;
    this.data = createGuestPreviewMissions();
    this.busy = false;

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'mission-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass mission-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>📜 Bảng Nhiệm Vụ & Thành Tựu</h2>
            <p id="mission-modal-sub" style="font-size:12px; color:#94a3b8; margin-top:2px;"></p>
          </div>
          <button id="mission-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
        </div>

        <div class="mission-toolbar">
          <div class="mission-tabs">
            <button id="mission-tab-daily" type="button" class="mission-tab-btn active">
              📅 Hàng Ngày <span id="mission-daily-dot" class="notif-dot hidden">0</span>
            </button>
            <button id="mission-tab-ach" type="button" class="mission-tab-btn">
              🏆 Thành Tựu <span id="mission-ach-dot" class="notif-dot hidden">0</span>
            </button>
          </div>

          <button id="mission-btn-claim-all" type="button" class="btn btn-gold hidden" style="padding:7px 14px; font-size:12px;">
            🎁 Nhận Tất Cả
          </button>
        </div>

        <div id="mission-list" class="mission-list"></div>
        <div id="mission-error" class="lobby-error"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.subEl = overlay.querySelector('#mission-modal-sub');
    this.tabDaily = overlay.querySelector('#mission-tab-daily');
    this.tabAch = overlay.querySelector('#mission-tab-ach');
    this.dailyDot = overlay.querySelector('#mission-daily-dot');
    this.achDot = overlay.querySelector('#mission-ach-dot');
    this.btnClaimAll = overlay.querySelector('#mission-btn-claim-all');
    this.listEl = overlay.querySelector('#mission-list');
    this.errorEl = overlay.querySelector('#mission-error');

    overlay.querySelector('#mission-btn-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    this.tabDaily.addEventListener('click', () => {
      this.activeTab = 'daily';
      this.render();
    });

    this.tabAch.addEventListener('click', () => {
      this.activeTab = 'achievement';
      this.render();
    });

    this.btnClaimAll.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      this.errorEl.textContent = '';
      this.render();
      const res = await this.handlers.onClaimAll?.();
      this.busy = false;
      if (!res?.ok) {
        this.errorEl.textContent = res?.error || 'Không thể nhận tất cả nhiệm vụ.';
      }
      this.render();
    });
  }

  setState({ isLoggedIn, missions }) {
    this.isLoggedIn = Boolean(isLoggedIn);
    this.data = missions || createGuestPreviewMissions();
    if (!this.modalEl.classList.contains('hidden')) {
      this.render();
    }
  }

  open() {
    this.errorEl.textContent = '';
    this.render();
    this.modalEl.classList.remove('hidden');
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  render() {
    const dailyUnclaimed = (this.data.daily || []).filter((m) => m.canClaim).length;
    const achUnclaimed = (this.data.achievements || []).filter((m) => m.canClaim).length;
    const totalUnclaimed = dailyUnclaimed + achUnclaimed;

    this.dailyDot.textContent = String(dailyUnclaimed);
    this.dailyDot.classList.toggle('hidden', dailyUnclaimed <= 0);
    this.achDot.textContent = String(achUnclaimed);
    this.achDot.classList.toggle('hidden', achUnclaimed <= 0);

    this.tabDaily.classList.toggle('active', this.activeTab === 'daily');
    this.tabAch.classList.toggle('active', this.activeTab === 'achievement');

    this.btnClaimAll.classList.toggle('hidden', !this.isLoggedIn || totalUnclaimed <= 0);
    this.btnClaimAll.disabled = this.busy;
    this.btnClaimAll.textContent = this.busy
      ? 'Đang nhận...'
      : `🎁 Nhận Tất Cả (${totalUnclaimed})`;

    this.subEl.textContent = !this.isLoggedIn
      ? 'Chế độ Khách: Đăng nhập tài khoản để tích lũy tiến độ và nhận thưởng EXP + Điểm Kỹ Năng!'
      : this.activeTab === 'daily'
        ? 'Nhiệm vụ Hàng Ngày tự động làm mới vào 00:00 mỗi ngày (GMT+7).'
        : 'Thành Tựu tích lũy trọn đời — nhận thưởng lớn EXP & Điểm Kỹ Năng!';

    const items = this.activeTab === 'daily' ? this.data.daily : this.data.achievements;
    this.listEl.innerHTML = '';

    for (const m of items) {
      const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
      const row = document.createElement('div');
      row.className = `mission-row ${m.canClaim ? 'claimable' : ''} ${m.isClaimed ? 'claimed' : ''}`;

      let actionHtml = '';
      if (m.isClaimed) {
        actionHtml = `<button type="button" class="mission-action-btn done" disabled>✓ Đã Nhận</button>`;
      } else if (m.canClaim && this.isLoggedIn) {
        actionHtml = `<button type="button" class="mission-action-btn ready" ${
          this.busy ? 'disabled' : ''
        }>🎁 Nhận Quà</button>`;
      } else {
        actionHtml = `<button type="button" class="mission-action-btn doing" disabled>${
          this.isLoggedIn ? 'Đang làm' : 'Cần đăng nhập'
        }</button>`;
      }

      row.innerHTML = `
        <div class="mission-icon-box">${m.icon}</div>
        <div class="mission-info">
          <div class="mission-title-line">
            <strong>${m.name}</strong>
            <div class="mission-rewards">
              <span class="reward-pill exp">+${m.rewardExp} EXP</span>
              <span class="reward-pill sp">+${m.rewardSkillPoints} ĐKN</span>
              ${m.rewardGold ? `<span class="reward-pill gold">+${m.rewardGold} 💰</span>` : ''}
              ${m.rewardPoints ? `<span class="reward-pill vnd">+${m.rewardPoints}đ 💵</span>` : ''}
            </div>
          </div>
          <div class="mission-desc">${m.description}</div>
          <div class="mission-prog-line">
            <div class="mission-prog-track">
              <div class="mission-prog-fill" style="width:${pct}%"></div>
            </div>
            <span class="mission-prog-text">${m.progress}/${m.target}</span>
          </div>
        </div>
        <div class="mission-action-wrap">${actionHtml}</div>
      `;

      const claimBtn = row.querySelector('.mission-action-btn.ready');
      if (claimBtn) {
        claimBtn.addEventListener('click', async () => {
          if (this.busy) return;
          this.busy = true;
          this.errorEl.textContent = '';
          this.render();
          const res = await this.handlers.onClaimOne?.(m.key);
          this.busy = false;
          if (!res?.ok) {
            this.errorEl.textContent = res?.error || 'Không thể nhận quà nhiệm vụ.';
          }
          this.render();
        });
      }

      this.listEl.appendChild(row);
    }
  }
}
