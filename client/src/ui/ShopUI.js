import { SHOP_CATEGORIES, SHOP_ITEMS } from '../../../shared/shop.js';

export class ShopUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeTab = 'dice';
    this.isLoggedIn = false;
    this.level = 1;
    this.gold = 0;
    this.streakFreezes = 0;
    this.equippedDice = 'classic';
    this.equippedTrail = 'none';
    this.ownedItems = new Set(['classic', 'none']);
    this.busyKey = null;

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'shop-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass shop-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>🛒 Cửa Hàng Tứ Giới</h2>
            <p class="shop-sub">Vật phẩm trang trí 3D & Tiện ích — tuyệt đối không mất cân bằng trận đấu!</p>
          </div>
          <div class="shop-wallet-pills">
            <span id="shop-gold-pill" class="gold-pill">💰 0 Vàng</span>
            <span id="shop-freeze-pill" class="freeze-pill" title="Thẻ Bảo Vệ Chuỗi 🔥">❄️ 0 Thẻ</span>
            <button id="shop-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
          </div>
        </div>

        <div id="shop-tabs" class="shop-tabs"></div>
        <div id="shop-guest-note" class="shop-guest-note hidden">
          🔑 Bạn đang ở Chế độ Khách — đăng nhập để tích Vàng sau mỗi trận & Nhiệm Vụ để mua Skin 3D!
        </div>
        <div id="shop-items-grid" class="shop-items-grid"></div>
        <div id="shop-status-msg" class="shop-status-msg"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.goldPillEl = overlay.querySelector('#shop-gold-pill');
    this.freezePillEl = overlay.querySelector('#shop-freeze-pill');
    this.tabsEl = overlay.querySelector('#shop-tabs');
    this.guestNoteEl = overlay.querySelector('#shop-guest-note');
    this.gridEl = overlay.querySelector('#shop-items-grid');
    this.statusEl = overlay.querySelector('#shop-status-msg');

    overlay.querySelector('#shop-btn-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
  }

  setState({
    isLoggedIn = false,
    level = 1,
    gold = 0,
    streakFreezes = 0,
    equippedDice = 'classic',
    equippedTrail = 'none',
    ownedItems = ['classic', 'none'],
  }) {
    this.isLoggedIn = Boolean(isLoggedIn);
    this.level = Math.max(1, Number(level) || 1);
    this.gold = Math.max(0, Number(gold) || 0);
    this.streakFreezes = Math.max(0, Number(streakFreezes) || 0);
    this.equippedDice = equippedDice || 'classic';
    this.equippedTrail = equippedTrail || 'none';
    this.ownedItems = new Set(['classic', 'none', ...(ownedItems || [])]);

    if (!this.modalEl.classList.contains('hidden')) {
      this.render();
    }
  }

  open() {
    this.statusEl.textContent = '';
    this.statusEl.className = 'shop-status-msg';
    this.render();
    this.modalEl.classList.remove('hidden');
    this.handlers.onRefresh?.();
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  setMessage(text, isError = false) {
    this.statusEl.textContent = text || '';
    this.statusEl.className = `shop-status-msg ${isError ? 'err' : 'ok'}`;
  }

  render() {
    this.goldPillEl.textContent = `💰 ${this.gold} Vàng`;
    this.freezePillEl.textContent = `❄️ ${this.streakFreezes} Thẻ`;
    this.guestNoteEl.classList.toggle('hidden', this.isLoggedIn);

    this.tabsEl.innerHTML = '';
    for (const cat of SHOP_CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `shop-tab-btn ${this.activeTab === cat.id ? 'active' : ''}`;
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        this.activeTab = cat.id;
        this.statusEl.textContent = '';
        this.render();
      });
      this.tabsEl.appendChild(btn);
    }

    const items = SHOP_ITEMS.filter((it) => it.category === this.activeTab);
    this.gridEl.innerHTML = '';

    for (const item of items) {
      const isOwned = item.category !== 'consumable' && (item.isDefault || this.ownedItems.has(item.key));
      const isEquipped =
        (item.category === 'dice' && this.equippedDice === item.key) ||
        (item.category === 'trail' && this.equippedTrail === item.key);
      const isBusy = this.busyKey === item.key;
      const reqLevel = Math.max(1, Number(item.unlockLevel) || 1);
      const isLevelLocked = !isOwned && reqLevel > 1 && this.level < reqLevel;
      const canAfford = this.gold >= item.price;

      const card = document.createElement('div');
      card.className = `shop-card ${isEquipped ? 'equipped' : ''} ${isOwned ? 'owned' : ''} ${
        isLevelLocked ? 'level-locked' : ''
      }`;
      card.style.setProperty('--shop-accent', item.accentHex || '#facc15');

      let badgeHtml = '';
      if (isEquipped) {
        badgeHtml = `<span class="shop-badge equipped">✓ Đang dùng</span>`;
      } else if (item.category === 'consumable') {
        badgeHtml = `<span class="shop-badge count">Đang có: ${this.streakFreezes}</span>`;
      } else if (isOwned) {
        badgeHtml = `<span class="shop-badge owned">Đã sở hữu</span>`;
      } else if (reqLevel > 1) {
        badgeHtml = `<span class="shop-badge ${isLevelLocked ? 'locked-lv' : 'unlock-lv'}">${
          isLevelLocked ? `🔒 Lv.${reqLevel}` : `✨ Mở Lv.${reqLevel}`
        }</span>`;
      }

      let actionBtnHtml = '';
      if (!this.isLoggedIn) {
        actionBtnHtml = `<button type="button" class="btn btn-ghost shop-act-btn" data-act="login">🔑 Đăng nhập</button>`;
      } else if (isEquipped) {
        actionBtnHtml = `<button type="button" class="btn btn-ghost shop-act-btn" disabled>✓ Đang trang bị</button>`;
      } else if (isOwned) {
        actionBtnHtml = `<button type="button" class="btn btn-primary shop-act-btn" data-act="equip" ${isBusy ? 'disabled' : ''}>${isBusy ? 'Đang lưu...' : '⚡ Trang bị'}</button>`;
      } else if (isLevelLocked) {
        actionBtnHtml = `<button type="button" class="btn btn-ghost shop-act-btn" disabled>🔒 Yêu cầu Lv.${reqLevel}</button>`;
      } else {
        actionBtnHtml = `<button type="button" class="btn btn-gold shop-act-btn" data-act="buy" ${isBusy || !canAfford ? 'disabled' : ''}>${
          isBusy ? 'Đang mua...' : `💰 Mua (${item.price} Vàng)`
        }</button>`;
      }

      const previewArtHtml = item.previewImage
        ? `<img class="shop-preview-img" src="${item.previewImage}" alt="${item.name}" loading="lazy" />`
        : `<span class="shop-preview-icon">${item.icon}</span>`;

      card.innerHTML = `
        <div class="shop-preview ${item.previewImage ? 'has-img' : ''}" style="background:${item.previewGradient};">
          ${previewArtHtml}
          ${badgeHtml}
        </div>
        <div class="shop-card-body">
          <div class="shop-item-name">${item.name}</div>
          <div class="shop-item-desc">${item.description}</div>
          <div class="shop-card-foot">
            <span class="shop-price-tag">${item.price === 0 ? 'Miễn phí' : `💰 ${item.price} Vàng`}${
        reqLevel > 1 ? ` · Lv.${reqLevel}` : ''
      }</span>
            ${actionBtnHtml}
          </div>
        </div>
      `;

      const actBtn = card.querySelector('.shop-act-btn');
      actBtn?.addEventListener('click', async () => {
        const act = actBtn.dataset.act;
        if (act === 'login') {
          this.close();
          this.handlers.onRequireLogin?.();
          return;
        }
        if (this.busyKey) return;
        this.busyKey = item.key;
        this.setMessage('');
        this.render();

        let res;
        if (act === 'buy') {
          res = await this.handlers.onBuy?.(item.key);
        } else if (act === 'equip') {
          res = await this.handlers.onEquip?.(item.category, item.key);
        }

        this.busyKey = null;
        if (!res?.ok) {
          this.setMessage(res?.error || 'Thao tác thất bại.', true);
        } else if (act === 'buy') {
          this.setMessage(`✨ Đã mua thành công "${item.name}"!`, false);
        } else {
          this.setMessage(`⚡ Đã trang bị "${item.name}"!`, false);
        }
        this.render();
      });

      this.gridEl.appendChild(card);
    }
  }
}
