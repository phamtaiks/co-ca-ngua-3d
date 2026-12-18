import { FACTION_LIST } from '../../../shared/factions.js';

const LOADING_TIPS = [
  'Mẹo: Đổ Đôi (1-1 → 6-6) hoặc cặp 1-6 để xuất quân và được thưởng thêm 1 lượt!',
  'Mẹo: Trên điện thoại, bấm nút 🗺️ 2.5D ở góc phải để nhìn toàn bàn cờ và chạm quân cực chuẩn!',
  'Mẹo: Đạt Lv.5 để mở khóa Tuyệt Kỹ 2 cho cả 4 phe và nâng cấp sức mạnh lên Lv.5!',
  'Mẹo: Mỗi cú Đá Ngựa cộng ngay +30 Nộ, +10 EXP và +5 Vàng thưởng cuối trận!',
  'Mẹo: Nhắn tin riêng hoặc chơi chung 1 ván mỗi ngày với bạn bè để giữ Chuỗi Lửa 🔥!',
];

const MAX_PRELOAD_MS = 6000;

export class PreloaderUI {
  constructor() {
    this.progress = 0;
    this.dismissed = false;
    this.tipIndex = Math.floor(Math.random() * LOADING_TIPS.length);
    this.tipTimer = null;
    this.safetyTimer = null;
    this.skipRevealTimer = null;

    this.mount();
  }

  mount() {
    const el = document.createElement('div');
    el.id = 'game-preloader';
    el.className = 'preloader-overlay';

    const emblemsHtml = FACTION_LIST.map(
      (f, idx) => `
        <div class="preloader-emblem" style="--f-col:${f.hexColor}; animation-delay:${idx * 0.16}s" title="${f.name}">
          <span>${f.icon}</span>
        </div>
      `
    ).join('');

    el.innerHTML = `
      <div class="preloader-card">
        <div class="preloader-emblems">${emblemsHtml}</div>
        <h1 class="preloader-title">CỜ CÁ NGỰA 3D</h1>
        <div class="preloader-sub">TỨ GIỚI ĐẠI CHIẾN</div>

        <div class="preloader-bar-wrap">
          <div class="preloader-bar-track">
            <div id="preloader-bar-fill" class="preloader-bar-fill" style="width:10%"></div>
          </div>
          <div class="preloader-meta">
            <span id="preloader-status">Đang khởi tạo Đấu Trường 3D...</span>
            <strong id="preloader-pct">10%</strong>
          </div>
        </div>

        <div id="preloader-tip" class="preloader-tip">${LOADING_TIPS[this.tipIndex]}</div>
        <button id="preloader-btn-skip" type="button" class="btn btn-ghost preloader-skip hidden">
          Vào ngay →
        </button>
      </div>
    `;

    document.body.appendChild(el);
    this.el = el;
    this.fillEl = el.querySelector('#preloader-bar-fill');
    this.statusEl = el.querySelector('#preloader-status');
    this.pctEl = el.querySelector('#preloader-pct');
    this.tipEl = el.querySelector('#preloader-tip');
    this.skipBtn = el.querySelector('#preloader-btn-skip');

    this.skipBtn.addEventListener('click', () => this.finish());

    this.tipTimer = setInterval(() => {
      if (this.dismissed) return;
      this.tipIndex = (this.tipIndex + 1) % LOADING_TIPS.length;
      if (this.tipEl) this.tipEl.textContent = LOADING_TIPS[this.tipIndex];
    }, 2400);

    // Hiện nút "Vào ngay" sau 2.4s nếu mạng/máy chậm
    this.skipRevealTimer = setTimeout(() => {
      if (!this.dismissed && this.skipBtn) {
        this.skipBtn.classList.remove('hidden');
      }
    }, 2400);

    // Cơ chế an toàn: tối đa 6 giây tự động ẩn để không bao giờ bị kẹt màn hình chờ
    this.safetyTimer = setTimeout(() => {
      this.finish();
    }, MAX_PRELOAD_MS);
  }

  setProgress(pct, statusText = '') {
    if (this.dismissed) return;
    const clamped = Math.max(this.progress, Math.min(100, Math.round(pct)));
    this.progress = clamped;
    if (this.fillEl) this.fillEl.style.width = `${clamped}%`;
    if (this.pctEl) this.pctEl.textContent = `${clamped}%`;
    if (statusText && this.statusEl) this.statusEl.textContent = statusText;
  }

  finish() {
    if (this.dismissed) return;
    this.dismissed = true;

    clearInterval(this.tipTimer);
    clearTimeout(this.safetyTimer);
    clearTimeout(this.skipRevealTimer);

    if (this.fillEl) this.fillEl.style.width = '100%';
    if (this.pctEl) this.pctEl.textContent = '100%';
    if (this.statusEl) this.statusEl.textContent = 'Sẵn sàng khai chiến!';

    if (this.el) {
      this.el.classList.add('fade-out');
      setTimeout(() => {
        this.el?.remove();
        this.el = null;
      }, 420);
    }
  }
}
