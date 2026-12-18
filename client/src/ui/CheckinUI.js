import { CHECKIN_REWARDS, computeCheckinStatus } from '../../../shared/checkin.js';

export class CheckinUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.isLoggedIn = false;
    this.status = computeCheckinStatus(null);
    this.busy = false;
    this.message = '';
    this.isError = false;

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'checkin-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass checkin-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>📅 Điểm Danh 7 Ngày Tứ Giới</h2>
            <p id="checkin-sub" style="font-size:12px; color:#94a3b8; margin-top:2px;"></p>
          </div>
          <button id="checkin-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
        </div>

        <div id="checkin-grid" class="checkin-grid"></div>

        <div class="checkin-footer">
          <div id="checkin-msg" class="shop-status-msg"></div>
          <div class="checkin-actions">
            <button id="checkin-btn-claim" type="button" class="btn btn-gold" style="flex:1;">
              🎁 Điểm Danh Nhận Quà Hôm Nay
            </button>
            <button id="checkin-btn-dev-next" type="button" class="btn btn-bot hidden" style="padding:10px 12px; font-size:12px;">
              ⚡ [DEV] Qua ngày tiếp
            </button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.subEl = overlay.querySelector('#checkin-sub');
    this.gridEl = overlay.querySelector('#checkin-grid');
    this.msgEl = overlay.querySelector('#checkin-msg');
    this.btnClaim = overlay.querySelector('#checkin-btn-claim');
    this.btnDevNext = overlay.querySelector('#checkin-btn-dev-next');

    const isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';
    this.btnDevNext.classList.toggle('hidden', !isDevMode);

    overlay.querySelector('#checkin-btn-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    this.btnClaim.addEventListener('click', async () => {
      if (!this.isLoggedIn) {
        this.close();
        this.handlers.onRequireLogin?.();
        return;
      }
      if (this.busy || !this.status.canClaimToday) return;
      this.busy = true;
      this.message = '';
      this.render();

      const res = await this.handlers.onClaim?.();
      this.busy = false;
      if (!res?.ok) {
        this.isError = true;
        this.message = res?.error || 'Không thể điểm danh hôm nay.';
      } else {
        this.isError = false;
        const rw = res.reward;
        const extras = [
          rw.gold ? `+${rw.gold} Vàng` : '',
          rw.exp ? `+${rw.exp} EXP` : '',
          rw.skillPoints ? `+${rw.skillPoints} ĐKN` : '',
          rw.streakFreezes ? `+${rw.streakFreezes} Thẻ Bảo Vệ Chuỗi ❄️` : '',
        ]
          .filter(Boolean)
          .join(', ');
        this.message = `🎉 Điểm danh Ngày ${res.claimedDay} thành công: ${extras}!`;
      }
      this.render();
    });

    this.btnDevNext.addEventListener('click', async () => {
      if (!this.isLoggedIn || this.busy) return;
      this.busy = true;
      const res = await this.handlers.onDevReset?.();
      this.busy = false;
      if (res?.ok) {
        this.isError = false;
        this.message = '⚡ [DEV] Đã mở khóa điểm danh cho ngày tiếp theo!';
      } else {
        this.isError = true;
        this.message = res?.error || 'Lỗi reset điểm danh dev.';
      }
      this.render();
    });
  }

  setState({ isLoggedIn = false, status = null }) {
    this.isLoggedIn = Boolean(isLoggedIn);
    this.status = status || computeCheckinStatus(null);
    if (!this.modalEl.classList.contains('hidden')) {
      this.render();
    }
  }

  open() {
    this.message = '';
    this.render();
    this.modalEl.classList.remove('hidden');
    this.handlers.onRefresh?.();
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  render() {
    const st = this.status || computeCheckinStatus(null);
    this.subEl.textContent = !this.isLoggedIn
      ? 'Đăng nhập tài khoản để điểm danh mỗi ngày (GMT+7) — Ngày 7 nhận Đại Quà & Thẻ Bảo Vệ Chuỗi ❄️!'
      : `Chu kỳ 7 ngày (GMT+7) • Tổng số ngày đã điểm danh: ${st.totalCheckins} ngày`;

    this.gridEl.innerHTML = '';
    const days = st.days || CHECKIN_REWARDS.map((r) => ({ ...r, isClaimed: false, isTodayTarget: r.day === 1 }));

    for (const d of days) {
      const card = document.createElement('div');
      card.className = `checkin-day-card ${d.highlight ? 'day-7' : ''} ${d.isClaimed ? 'claimed' : ''} ${
        d.isTodayTarget && this.isLoggedIn ? 'today' : ''
      }`;

      const rewardTags = [
        d.gold ? `<span class="ci-tag gold">💰 +${d.gold}</span>` : '',
        d.exp ? `<span class="ci-tag exp">✨ +${d.exp} EXP</span>` : '',
        d.skillPoints ? `<span class="ci-tag sp">✦ +${d.skillPoints} ĐKN</span>` : '',
        d.streakFreezes ? `<span class="ci-tag freeze">❄️ +${d.streakFreezes} Bảo Vệ Chuỗi</span>` : '',
      ]
        .filter(Boolean)
        .join('');

      card.innerHTML = `
        <div class="ci-head">
          <span>${d.title}</span>
          ${
            d.isClaimed
              ? `<span class="ci-state done">✓ Đã nhận</span>`
              : d.isTodayTarget && this.isLoggedIn
                ? `<span class="ci-state ready">Hôm nay</span>`
                : ''
          }
        </div>
        <div class="ci-icon">${d.icon}</div>
        <div class="ci-rewards">${rewardTags}</div>
      `;
      this.gridEl.appendChild(card);
    }

    this.msgEl.textContent = this.message;
    this.msgEl.className = `shop-status-msg ${this.isError ? 'err' : 'ok'}`;

    if (!this.isLoggedIn) {
      this.btnClaim.disabled = false;
      this.btnClaim.textContent = '🔑 Đăng nhập để Điểm Danh';
    } else if (st.claimedToday) {
      this.btnClaim.disabled = true;
      this.btnClaim.textContent = '✓ Hôm nay đã điểm danh — Hẹn gặp lại ngày mai!';
    } else {
      this.btnClaim.disabled = this.busy;
      this.btnClaim.textContent = this.busy
        ? 'Đang nhận quà...'
        : `🎁 Điểm Danh Ngày ${st.nextClaimDay} Ngay!`;
    }
  }
}
