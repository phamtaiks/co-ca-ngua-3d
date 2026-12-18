import { SHOP_CATEGORIES, SHOP_ITEMS } from '../../../shared/shop.js';
import { formatVnd } from '../../../shared/rewards.js';

function formatRemainingExpiry(iso) {
  if (!iso) return '';
  const diffMs = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Đã hết hạn';
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hrs = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `⏳ Còn ${days} ngày ${hrs}g`;
  if (hrs > 0) return `⏳ Còn ${hrs}g ${mins}p`;
  return `⏳ Còn ${Math.max(1, mins)}p`;
}

export class ShopUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeTab = 'dice';
    this.isLoggedIn = false;
    this.level = 1;
    this.gold = 0;
    this.rewardPoints = 0;
    this.streakFreezes = 0;
    this.equippedDice = 'classic';
    this.equippedTrail = 'none';
    this.ownedItems = new Set(['classic', 'none']);
    this.itemExpiries = {};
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
            <p class="shop-sub">Xúc Xắc Anime siêu phẩm (tăng tỷ lệ Đôi 60–75% & +10–20% tiền thắng) • Vệt chạy 3D • Tiện ích</p>
          </div>
          <div class="shop-wallet-pills">
            <span id="shop-vnd-pill" class="vnd-pill" title="Điểm thưởng VNĐ dùng thuê Xúc Xắc Anime theo ngày">💵 0đ</span>
            <span id="shop-gold-pill" class="gold-pill">💰 0 Vàng</span>
            <span id="shop-freeze-pill" class="freeze-pill" title="Thẻ Bảo Vệ Chuỗi 🔥">❄️ 0 Thẻ</span>
            <button id="shop-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
          </div>
        </div>

        <div id="shop-tabs" class="shop-tabs"></div>
        <div id="shop-guest-note" class="shop-guest-note hidden">
          🔑 Bạn đang ở Chế độ Khách — đăng nhập để tích Vàng & Điểm Thưởng VNĐ mua/thuê Xúc Xắc 3D!
        </div>
        <div id="shop-items-grid" class="shop-items-grid"></div>
        <div id="shop-status-msg" class="shop-status-msg"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.vndPillEl = overlay.querySelector('#shop-vnd-pill');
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
    rewardPoints = 0,
    streakFreezes = 0,
    equippedDice = 'classic',
    equippedTrail = 'none',
    ownedItems = ['classic', 'none'],
    itemExpiries = null,
  }) {
    this.isLoggedIn = Boolean(isLoggedIn);
    this.level = Math.max(1, Number(level) || 1);
    this.gold = Math.max(0, Number(gold) || 0);
    this.rewardPoints = Math.max(0, Number(rewardPoints) || 0);
    this.streakFreezes = Math.max(0, Number(streakFreezes) || 0);
    this.equippedDice = equippedDice || 'classic';
    this.equippedTrail = equippedTrail || 'none';
    this.ownedItems = new Set(['classic', 'none', ...(ownedItems || [])]);
    if (itemExpiries && typeof itemExpiries === 'object') {
      this.itemExpiries = itemExpiries;
    }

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
    this.vndPillEl.textContent = `💵 ${formatVnd(this.rewardPoints)}`;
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
      const isOwned =
        item.category !== 'consumable' && (item.isDefault || this.ownedItems.has(item.key));
      const isEquipped =
        (item.category === 'dice' && this.equippedDice === item.key) ||
        (item.category === 'trail' && this.equippedTrail === item.key);
      const isBusy = this.busyKey === item.key;
      const reqLevel = Math.max(1, Number(item.unlockLevel) || 1);
      const isLevelLocked = !isOwned && reqLevel > 1 && this.level < reqLevel;
      const canAffordGold = this.gold >= item.price;
      const isRentalAnimeDice = Boolean(item.dailyVndPrice && item.stats);
      const expiryIso = this.itemExpiries?.[item.key] || null;
      const expiryText = expiryIso ? formatRemainingExpiry(expiryIso) : '';

      const card = document.createElement('div');
      card.className = `shop-card ${isEquipped ? 'equipped' : ''} ${isOwned ? 'owned' : ''} ${
        isLevelLocked ? 'level-locked' : ''
      } ${isRentalAnimeDice ? 'anime-dice-card' : ''}`;
      card.style.setProperty('--shop-accent', item.accentHex || '#facc15');

      let badgeHtml = '';
      if (isEquipped) {
        badgeHtml = `<span class="shop-badge equipped">✓ Đang dùng</span>`;
      } else if (item.category === 'consumable') {
        badgeHtml = `<span class="shop-badge count">Đang có: ${this.streakFreezes}</span>`;
      } else if (isOwned) {
        badgeHtml = `<span class="shop-badge owned">${expiryText || 'Đã sở hữu'}</span>`;
      } else if (reqLevel > 1) {
        badgeHtml = `<span class="shop-badge ${isLevelLocked ? 'locked-lv' : 'unlock-lv'}">${
          isLevelLocked ? `🔒 Lv.${reqLevel}` : `✨ Mở Lv.${reqLevel}`
        }</span>`;
      }

      // Khối chỉ số thuộc tính nổi bật cho 4 Xúc Xắc Anime
      const statsHtml = item.stats
        ? `
          <div class="dice-stats-pills">
            <span class="dice-stat-pill dbl">🎯 Đôi: <strong>${Math.round(
              item.stats.doubleChance * 100
            )}%</strong></span>
            <span class="dice-stat-pill win">💵 Thắng: <strong>+${item.stats.winBonusPct}%</strong></span>
            ${expiryText ? `<span class="dice-stat-pill exp">${expiryText}</span>` : ''}
          </div>
        `
        : '';

      let footerHtml = '';
      if (isRentalAnimeDice) {
        const rentBtns = (item.rentDurations || [1, 3, 7])
          .map((d) => {
            const cost = item.dailyVndPrice * d;
            const okMoney = this.rewardPoints >= cost;
            return `<button type="button" class="btn ${
              d === 1 ? 'btn-gold' : 'btn-ghost'
            } shop-rent-btn" data-days="${d}" ${
              !this.isLoggedIn || isBusy || isLevelLocked || !okMoney ? 'disabled' : ''
            } title="Thuê ${d} ngày với ${formatVnd(cost)}">
              <span class="rent-d">${d} ngày</span>
              <span class="rent-p">${formatVnd(cost)}</span>
            </button>`;
          })
          .join('');

        let primaryBtn = '';
        if (!this.isLoggedIn) {
          primaryBtn = `<button type="button" class="btn btn-ghost shop-act-btn" data-act="login" style="width:100%;">🔑 Đăng nhập để thuê</button>`;
        } else if (isLevelLocked) {
          primaryBtn = `<button type="button" class="btn btn-ghost shop-act-btn" disabled style="width:100%;">🔒 Yêu cầu đạt Lv.${reqLevel}</button>`;
        } else if (isOwned && !isEquipped) {
          primaryBtn = `<button type="button" class="btn btn-primary shop-act-btn" data-act="equip" ${
            isBusy ? 'disabled' : ''
          } style="width:100%;">⚡ Trang bị ngay</button>`;
        } else if (isEquipped) {
          primaryBtn = `<div class="shop-equipped-note">✓ Đang trang bị (bấm gói bên dưới để gia hạn thêm ngày)</div>`;
        }

        footerHtml = `
          <div class="shop-rent-box">
            <div class="shop-price-line">
              <span class="shop-price-tag" style="color:#6ee7b7;">💵 ${formatVnd(
                item.dailyVndPrice
              )} / ngày</span>
              <span style="font-size:10.5px; color:#94a3b8;">Mở khóa Lv.${reqLevel}</span>
            </div>
            ${primaryBtn}
            <div class="shop-rent-row">${rentBtns}</div>
          </div>
        `;
      } else {
        let actionBtnHtml = '';
        if (!this.isLoggedIn) {
          actionBtnHtml = `<button type="button" class="btn btn-ghost shop-act-btn" data-act="login">🔑 Đăng nhập</button>`;
        } else if (isEquipped) {
          actionBtnHtml = `<button type="button" class="btn btn-ghost shop-act-btn" disabled>✓ Đang trang bị</button>`;
        } else if (isOwned) {
          actionBtnHtml = `<button type="button" class="btn btn-primary shop-act-btn" data-act="equip" ${
            isBusy ? 'disabled' : ''
          }>${isBusy ? 'Đang lưu...' : '⚡ Trang bị'}</button>`;
        } else if (isLevelLocked) {
          actionBtnHtml = `<button type="button" class="btn btn-ghost shop-act-btn" disabled>🔒 Yêu cầu Lv.${reqLevel}</button>`;
        } else {
          actionBtnHtml = `<button type="button" class="btn btn-gold shop-act-btn" data-act="buy" ${
            isBusy || !canAffordGold ? 'disabled' : ''
          }>${isBusy ? 'Đang mua...' : `💰 Mua (${item.price} Vàng)`}</button>`;
        }

        footerHtml = `
          <div class="shop-card-foot">
            <span class="shop-price-tag">${
              item.price === 0 ? 'Miễn phí' : `💰 ${item.price} Vàng`
            }</span>
            ${actionBtnHtml}
          </div>
        `;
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
          ${statsHtml}
          <div class="shop-item-desc">${item.description}</div>
          ${footerHtml}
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

      card.querySelectorAll('.shop-rent-btn').forEach((rBtn) => {
        rBtn.addEventListener('click', async () => {
          if (this.busyKey) return;
          const days = Number(rBtn.dataset.days) || 1;
          this.busyKey = item.key;
          this.setMessage('');
          this.render();

          const res = await this.handlers.onRentDice?.(item.key, days);
          this.busyKey = null;
          if (!res?.ok) {
            this.setMessage(res?.error || 'Không thể thuê xúc xắc lúc này.', true);
          } else {
            this.setMessage(res.message || `🎲 Đã thuê "${item.name}" (${days} ngày)!`, false);
          }
          this.render();
        });
      });

      this.gridEl.appendChild(card);
    }
  }
}
