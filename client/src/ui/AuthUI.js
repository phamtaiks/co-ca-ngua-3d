export class AuthUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.mode = 'login'; // 'login' | 'register'
    this.busy = false;
    this.modalEl = null;

    this.createModal();
    this.bindEvents();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'auth-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass auth-modal-box">
        <div class="modal-header-row">
          <h2>🔐 Tài Khoản Chiến Binh</h2>
          <button id="auth-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
        </div>

        <div class="auth-tabs">
          <button type="button" class="auth-tab-btn active" data-mode="login">Đăng nhập</button>
          <button type="button" class="auth-tab-btn" data-mode="register">Đăng ký mới</button>
        </div>

        <form id="auth-form" class="auth-form">
          <div class="field-group">
            <label class="field-label" for="auth-username">Tên đăng nhập (3–24 ký tự)</label>
            <input id="auth-username" class="text-input" type="text" maxlength="24" autocomplete="username" placeholder="vd: kiemkhach_99" required />
          </div>

          <div id="auth-display-wrap" class="field-group hidden">
            <label class="field-label" for="auth-display-name">Tên hiển thị trong game</label>
            <input id="auth-display-name" class="text-input" type="text" maxlength="20" placeholder="vd: Vô Song Kiếm" />
          </div>

          <div id="auth-ref-wrap" class="field-group hidden">
            <label class="field-label" for="auth-ref-code">Mã giới thiệu (Link Ref — không bắt buộc)</label>
            <input id="auth-ref-code" class="text-input" type="text" maxlength="16" placeholder="Nhập mã Ref của bạn bè nếu có..." />
          </div>

          <div class="field-group">
            <label class="field-label" for="auth-password">Mật khẩu (tối thiểu 6 ký tự)</label>
            <input id="auth-password" class="text-input" type="password" maxlength="72" autocomplete="current-password" placeholder="••••••••" required />
          </div>

          <div id="auth-error" class="lobby-error"></div>

          <button id="auth-submit-btn" type="submit" class="btn btn-gold" style="width:100%;">
            Đăng nhập
          </button>

          <button id="auth-guest-btn" type="button" class="btn btn-ghost" style="width:100%;">
            👤 Tiếp tục Chơi Khách (không lưu EXP)
          </button>
        </form>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.tabBtns = overlay.querySelectorAll('.auth-tab-btn');
    this.form = overlay.querySelector('#auth-form');
    this.usernameInput = overlay.querySelector('#auth-username');
    this.displayWrap = overlay.querySelector('#auth-display-wrap');
    this.displayInput = overlay.querySelector('#auth-display-name');
    this.refWrap = overlay.querySelector('#auth-ref-wrap');
    this.refInput = overlay.querySelector('#auth-ref-code');
    this.passwordInput = overlay.querySelector('#auth-password');
    this.errorEl = overlay.querySelector('#auth-error');
    this.submitBtn = overlay.querySelector('#auth-submit-btn');
    this.btnClose = overlay.querySelector('#auth-btn-close');
    this.btnGuest = overlay.querySelector('#auth-guest-btn');
  }

  bindEvents() {
    this.btnClose.addEventListener('click', () => this.close());
    this.btnGuest.addEventListener('click', () => this.close());
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });

    this.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => this.setMode(btn.dataset.mode));
    });

    this.form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (this.busy) return;
      this.setError('');
      this.setBusy(true);

      const payload = {
        username: this.usernameInput.value.trim(),
        password: this.passwordInput.value,
        displayName: this.displayInput.value.trim(),
        referralCode: this.refInput?.value.trim().toUpperCase() || '',
      };

      const res =
        this.mode === 'register'
          ? await this.handlers.onRegister?.(payload)
          : await this.handlers.onLogin?.(payload);

      this.setBusy(false);
      if (res?.ok) {
        this.passwordInput.value = '';
        this.close();
      } else {
        this.setError(res?.error || 'Thao tác thất bại.');
      }
    });
  }

  setMode(mode) {
    this.mode = mode === 'register' ? 'register' : 'login';
    this.setError('');
    this.tabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === this.mode);
    });
    this.displayWrap.classList.toggle('hidden', this.mode !== 'register');
    this.refWrap?.classList.toggle('hidden', this.mode !== 'register');
    if (this.mode === 'register' && this.refInput && !this.refInput.value && this.handlers.getPendingRefCode) {
      const pending = this.handlers.getPendingRefCode();
      if (pending) this.refInput.value = pending;
    }
    this.submitBtn.textContent =
      this.mode === 'register' ? '✨ Tạo tài khoản & Vào game' : '🔑 Đăng nhập';
    this.passwordInput.autocomplete =
      this.mode === 'register' ? 'new-password' : 'current-password';
  }

  setBusy(flag) {
    this.busy = flag;
    this.submitBtn.disabled = flag;
    if (flag) {
      this.submitBtn.textContent = 'Đang xử lý...';
    } else {
      this.submitBtn.textContent =
        this.mode === 'register' ? '✨ Tạo tài khoản & Vào game' : '🔑 Đăng nhập';
    }
  }

  setError(msg = '') {
    this.errorEl.textContent = msg;
  }

  open(defaultMode = 'login') {
    this.setMode(defaultMode);
    this.modalEl.classList.remove('hidden');
    setTimeout(() => this.usernameInput.focus(), 40);
  }

  close() {
    this.modalEl.classList.add('hidden');
  }
}
