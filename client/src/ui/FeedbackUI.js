import { FEEDBACK_CATEGORIES } from '../../../shared/rewards.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class FeedbackUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.rating = 5;
    this.busy = false;
    this.reports = [];
    this.isLoggedIn = false;
    this.playerName = 'Khách';

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'feedback-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass feedback-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>💬 Phản Hồi, Báo Lỗi & Tố Cáo Gian Lận</h2>
            <p class="shop-sub">Mọi đóng góp của bạn giúp Tứ Giới Đại Chiến ngày càng mượt và công bằng hơn!</p>
          </div>
          <button id="fb-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
        </div>

        <form id="fb-form" class="auth-form">
          <div class="fb-star-row">
            <span class="field-label" style="margin:0;">Đánh giá trải nghiệm:</span>
            <div id="fb-stars" class="fb-stars">
              ${[1, 2, 3, 4, 5]
                .map(
                  (s) =>
                    `<button type="button" class="fb-star-btn active" data-star="${s}" title="${s} sao">★</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="field-group">
            <label class="field-label" for="fb-category">Phân loại phản hồi</label>
            <select id="fb-category" class="text-input">
              ${FEEDBACK_CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join('')}
            </select>
          </div>

          <div class="field-group">
            <label class="field-label" for="fb-title">Tiêu đề ngắn gọn</label>
            <input id="fb-title" class="text-input" type="text" maxlength="100" placeholder="VD: Góp ý hiệu ứng xúc xắc / Báo tài khoản clone..." required />
          </div>

          <div class="field-group">
            <label class="field-label" for="fb-content">Nội dung chi tiết</label>
            <textarea id="fb-content" class="text-input" rows="4" maxlength="1000" placeholder="Mô tả chi tiết lỗi gặp phải, tên tài khoản nghi vấn clone hoặc ý tưởng bạn muốn thêm..." required style="resize:vertical;"></textarea>
          </div>

          <div id="fb-status" class="shop-status-msg"></div>

          <button id="fb-submit-btn" type="submit" class="btn btn-gold" style="width:100%;">
            📨 Gửi Phản Hồi Ngay
          </button>
        </form>

        <div id="fb-history-wrap" class="rw-section-card hidden" style="margin-top:6px;">
          <strong style="font-size:12.5px;">📋 Phản hồi bạn đã gửi</strong>
          <div id="fb-history-list" class="rw-ref-list"></div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.starsEl = overlay.querySelector('#fb-stars');
    this.categoryEl = overlay.querySelector('#fb-category');
    this.titleEl = overlay.querySelector('#fb-title');
    this.contentEl = overlay.querySelector('#fb-content');
    this.statusEl = overlay.querySelector('#fb-status');
    this.submitBtn = overlay.querySelector('#fb-submit-btn');
    this.historyWrap = overlay.querySelector('#fb-history-wrap');
    this.historyList = overlay.querySelector('#fb-history-list');

    overlay.querySelector('#fb-btn-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    this.starsEl.querySelectorAll('.fb-star-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rating = Number(btn.dataset.star) || 5;
        this.syncStars();
      });
    });

    overlay.querySelector('#fb-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (this.busy) return;
      this.busy = true;
      this.submitBtn.disabled = true;
      this.submitBtn.textContent = 'Đang gửi...';
      this.setMessage('');

      const deviceInfo = `${navigator.platform || 'Web'} | ${window.innerWidth}x${window.innerHeight}`;
      const res = await this.handlers.onSubmit?.({
        category: this.categoryEl.value,
        rating: this.rating,
        title: this.titleEl.value.trim(),
        content: this.contentEl.value.trim(),
        playerName: this.playerName,
        deviceInfo,
      });

      this.busy = false;
      this.submitBtn.disabled = false;
      this.submitBtn.textContent = '📨 Gửi Phản Hồi Ngay';

      if (res?.ok) {
        this.titleEl.value = '';
        this.contentEl.value = '';
        this.setMessage(res.message || '💌 Đã gửi phản hồi thành công!', false);
        if (this.isLoggedIn) {
          this.loadHistory();
        }
      } else {
        this.setMessage(res?.error || 'Không thể gửi phản hồi lúc này.', true);
      }
    });
  }

  setContext({ isLoggedIn = false, playerName = 'Khách' }) {
    this.isLoggedIn = Boolean(isLoggedIn);
    this.playerName = playerName || 'Khách';
  }

  syncStars() {
    this.starsEl.querySelectorAll('.fb-star-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.star) <= this.rating);
    });
  }

  setMessage(text, isError = false) {
    this.statusEl.textContent = text || '';
    this.statusEl.className = `shop-status-msg ${isError ? 'err' : 'ok'}`;
  }

  async open() {
    this.setMessage('');
    this.syncStars();
    this.modalEl.classList.remove('hidden');
    if (this.isLoggedIn) {
      await this.loadHistory();
    } else {
      this.historyWrap.classList.add('hidden');
    }
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  async loadHistory() {
    const res = await this.handlers.onFetchMine?.();
    if (!res?.ok) return;
    this.reports = res.reports || [];
    this.historyWrap.classList.toggle('hidden', this.reports.length === 0);
    this.historyList.innerHTML = this.reports
      .map((r) => {
        const stars = '★'.repeat(Math.max(1, Math.min(5, r.rating || 5)));
        const stText =
          r.status === 'resolved'
            ? '✅ Đã xử lý'
            : r.status === 'reviewed'
              ? '👀 Đang xem'
              : '🕒 Đã tiếp nhận';
        return `
          <div class="rw-ledger-row">
            <div>
              <strong style="font-size:12px;">${escapeHtml(r.title)}</strong>
              <span style="color:#facc15; margin-left:6px; font-size:11px;">${stars}</span>
              <div style="font-size:11px; color:#94a3b8;">${escapeHtml(r.content).slice(0, 120)}</div>
            </div>
            <span class="rw-ref-pill ${r.status === 'resolved' ? 'paid' : 'pending'}">${stText}</span>
          </div>
        `;
      })
      .join('');
  }
}
