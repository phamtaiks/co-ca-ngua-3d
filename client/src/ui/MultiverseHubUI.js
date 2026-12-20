import {
  createDefaultMultiverseProfile,
  FACTION_BUFF_BONUS_PCT,
  getRealmById,
  PERSONAL_WORMHOLE_COST,
  PERSONAL_WORMHOLE_MINUTES,
  REALM_LIST,
} from '../../../shared/multiverse.js';

function formatMMSS(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatGmt7HHMM(iso) {
  if (!iso) return '--:--';
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '--:--';
  }
}

export class MultiverseHubUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.isLoggedIn = false;
    this.worldWormhole = null;
    this.mvProfile = createDefaultMultiverseProfile();
    this.busyRealmId = null;
    this.tickTimer = null;
    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'multiverse-hub-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass mv-hub-box">
        <div class="modal-header-row">
          <div>
            <h2>🌌 Bản Đồ Đa Vũ Trụ & Lỗ Giun Thời Không</h2>
            <p class="shop-sub">4 mốc giờ GMT+7 mỗi ngày • Chơi Cờ Cá Ngựa 3D nhận Mảnh Thời Không & Buff +15% sản lượng</p>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <span id="mv-hub-shards-pill" class="mv-shard-pill">🌀 0 Mảnh</span>
            <button id="mv-hub-btn-refresh" type="button" class="btn btn-ghost" style="padding:6px 10px; font-size:12px;">🔄</button>
            <button id="mv-hub-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
          </div>
        </div>

        <div id="mv-hub-status-bar" class="mv-hub-status-bar"></div>
        <div id="mv-hub-realms-grid" class="mv-realms-grid"></div>
        <div id="mv-hub-schedule-wrap" class="mv-schedule-wrap"></div>
        <div id="mv-hub-dev-bar" class="mv-dev-bar hidden"></div>
        <div id="mv-hub-msg" class="shop-status-msg"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.shardsPillEl = overlay.querySelector('#mv-hub-shards-pill');
    this.statusBarEl = overlay.querySelector('#mv-hub-status-bar');
    this.realmsGridEl = overlay.querySelector('#mv-hub-realms-grid');
    this.scheduleWrapEl = overlay.querySelector('#mv-hub-schedule-wrap');
    this.devBarEl = overlay.querySelector('#mv-hub-dev-bar');
    this.msgEl = overlay.querySelector('#mv-hub-msg');

    overlay.querySelector('#mv-hub-btn-close').addEventListener('click', () => this.close());
    overlay.querySelector('#mv-hub-btn-refresh').addEventListener('click', () => this.handlers.onRefresh?.());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
  }

  setState({ isLoggedIn, worldWormhole, mvProfile }) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (worldWormhole) this.worldWormhole = worldWormhole;
    if (mvProfile !== undefined) {
      this.mvProfile = mvProfile || createDefaultMultiverseProfile();
    }
    if (this.isOpen()) {
      this.render();
    }
  }

  isOpen() {
    return !this.modalEl.classList.contains('hidden');
  }

  setMessage(text, isError = false) {
    this.msgEl.textContent = text || '';
    this.msgEl.className = `shop-status-msg ${isError ? 'err' : 'ok'}`;
  }

  open() {
    this.setMessage('');
    this.modalEl.classList.remove('hidden');
    this.render();
    this.handlers.onRefresh?.();
    clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => this.updateCountdownsOnly(), 1000);
  }

  close() {
    this.modalEl.classList.add('hidden');
    clearInterval(this.tickTimer);
  }

  getRealmOpenInfo(realmId) {
    const nowMs = Date.now();
    const wh = this.worldWormhole;
    if (wh?.status === 'open' && wh.realmId === realmId && wh.closesAt) {
      const remain = Math.max(0, new Date(wh.closesAt).getTime() - nowMs);
      if (remain > 0) return { open: true, source: 'world', closesAt: wh.closesAt, remainingMs: remain };
    }
    const p = this.mvProfile;
    if (p?.personalWormholeRealm === realmId && p.personalWormholeUntil) {
      const remain = Math.max(0, new Date(p.personalWormholeUntil).getTime() - nowMs);
      if (remain > 0) {
        return { open: true, source: 'personal', closesAt: p.personalWormholeUntil, remainingMs: remain };
      }
    }
    return { open: false, source: null, closesAt: null, remainingMs: 0 };
  }

  updateCountdownsOnly() {
    if (!this.isOpen()) return;
    const nowMs = Date.now();
    this.modalEl.querySelectorAll('[data-countdown-iso]').forEach((el) => {
      const iso = el.dataset.countdownIso;
      if (!iso) return;
      const remain = Math.max(0, new Date(iso).getTime() - nowMs);
      el.textContent = formatMMSS(remain);
    });
  }

  render() {
    const p = this.mvProfile || createDefaultMultiverseProfile();
    const wh = this.worldWormhole;
    const nowMs = Date.now();

    this.shardsPillEl.textContent = `🌀 ${p.timeShards} Mảnh Thời Không`;

    // Thanh trạng thái Buff + Lỗ Giun Thế Giới hiện tại
    const buffRealm =
      p.activeBuffFaction &&
      p.activeBuffExpiresAt &&
      new Date(p.activeBuffExpiresAt).getTime() > nowMs
        ? getRealmById(p.activeBuffFaction)
        : null;

    let worldBannerHtml = `<span>⏳ Đang đồng bộ đồng hồ Lỗ Giun GMT+7...</span>`;
    if (wh?.status === 'open') {
      const r = getRealmById(wh.realmId);
      worldBannerHtml = `
        <span style="color:${r?.colorHex || '#38bdf8'}; font-weight:800;">
          🌀 LỖ GIUN THẾ GIỚI ĐANG MỞ: ${r?.icon || ''} ${r?.name || wh.realmId}
        </span>
        <span class="mv-timer-pill open">⏱ <span data-countdown-iso="${wh.closesAt}">${formatMMSS(
        new Date(wh.closesAt).getTime() - nowMs
      )}</span></span>
      `;
    } else if (wh?.status === 'warning') {
      const r = getRealmById(wh.realmId);
      worldBannerHtml = `
        <span style="color:#fde047; font-weight:800;">
          ⚡ DỊ TƯỢNG! Lỗ Giun tới ${r?.name || wh.realmId} mở sau:
        </span>
        <span class="mv-timer-pill warn">⏱ <span data-countdown-iso="${wh.opensAt}">${formatMMSS(
        new Date(wh.opensAt).getTime() - nowMs
      )}</span></span>
      `;
    } else if (wh?.nextSlot) {
      worldBannerHtml = `
        <span>🌌 Đợt Lỗ Giun kế tiếp (${wh.nextSlot.label}): <strong style="color:#7dd3fc;">${wh.nextSlot.realmName}</strong></span>
        ${
          wh.nextSlot.opensAt
            ? `<span class="mv-timer-pill">⏱ <span data-countdown-iso="${wh.nextSlot.opensAt}">${formatMMSS(
                new Date(wh.nextSlot.opensAt).getTime() - nowMs
              )}</span></span>`
            : ''
        }
      `;
    }

    const buffHtml = buffRealm
      ? `<div class="mv-buff-chip" style="border-color:${buffRealm.colorHex}; color:${buffRealm.colorHex};">✨ Buff Thắng Trận: +${FACTION_BUFF_BONUS_PCT}% ${buffRealm.currencyName} (${buffRealm.shortName}) • Còn <span data-countdown-iso="${p.activeBuffExpiresAt}">${formatMMSS(
          new Date(p.activeBuffExpiresAt).getTime() - nowMs
        )}</span></div>`
      : '';

    this.statusBarEl.innerHTML = `
      <div class="mv-status-row">${worldBannerHtml}</div>
      ${buffHtml}
      ${
        !this.isLoggedIn
          ? `<div class="mv-guest-hint">🔑 Hãy đăng nhập để tích Mảnh Thời Không, mở Lỗ Giun Cá Nhân & lưu tài nguyên 4 Giới!</div>`
          : ''
      }
    `;

    // 4 thẻ Giới dùng ảnh /realms/realm_*.png
    this.realmsGridEl.innerHTML = '';
    for (const r of REALM_LIST) {
      const openInfo = this.getRealmOpenInfo(r.id);
      const ownedQty = Number(p[r.currencyKey]) || 0;
      const isBusy = this.busyRealmId === r.id;
      const canAffordPersonal = this.isLoggedIn && p.timeShards >= PERSONAL_WORMHOLE_COST;

      const card = document.createElement('div');
      card.className = `mv-realm-card ${openInfo.open ? 'is-open' : ''}`;
      card.style.setProperty('--realm-color', r.colorHex);
      card.style.setProperty('--realm-glow', r.glowRgba);

      const statusPill = openInfo.open
        ? `<span class="mv-open-badge">🟢 ${openInfo.source === 'world' ? 'THẾ GIỚI MỞ' : 'CỔNG CÁ NHÂN'} • <span data-countdown-iso="${openInfo.closesAt}">${formatMMSS(
            openInfo.remainingMs
          )}</span></span>`
        : `<span class="mv-closed-badge">🔒 Đang đóng</span>`;

      card.innerHTML = `
        <div class="mv-realm-art" style="background-image:url('${r.image}');">
          <div class="mv-realm-art-grad"></div>
          <div class="mv-realm-top-tags">
            <span class="mv-era-pill">${r.era}</span>
            ${statusPill}
          </div>
          <div class="mv-realm-art-foot">
            <div class="mv-realm-title">${r.icon} ${r.name}</div>
            <div class="mv-realm-genre">${r.genre}</div>
          </div>
        </div>
        <div class="mv-realm-body">
          <div class="mv-currency-row">
            <span>Tài nguyên sở hữu</span>
            <strong style="color:${r.colorHex};">${r.currencyIcon} ${ownedQty.toLocaleString('vi-VN')} ${r.currencyName}</strong>
          </div>
          <div class="mv-realm-actions">
            <button type="button" class="btn ${openInfo.open ? 'btn-gold' : 'btn-ghost'} mv-btn-enter" ${
              openInfo.open ? '' : 'disabled'
            }>
              ${openInfo.open ? '🌀 Xuyên Không Vào Giới' : '⏳ Chờ Lỗ Giun Mở'}
            </button>
            <button type="button" class="btn btn-primary mv-btn-personal" ${
              !this.isLoggedIn || isBusy || !canAffordPersonal ? 'disabled' : ''
            } title="Tốn ${PERSONAL_WORMHOLE_COST} Mảnh Thời Không để mở riêng ${r.name} trong ${PERSONAL_WORMHOLE_MINUTES} phút">
              ${
                !this.isLoggedIn
                  ? '🔑 Đăng nhập để mở cổng'
                  : isBusy
                    ? 'Đang mở...'
                    : `🌀 Mở Cá Nhân (${PERSONAL_WORMHOLE_COST} Mảnh • ${PERSONAL_WORMHOLE_MINUTES}p)`
              }
            </button>
          </div>
        </div>
      `;

      card.querySelector('.mv-btn-enter')?.addEventListener('click', () => {
        if (!openInfo.open) return;
        this.close();
        this.handlers.onEnterRealm?.(r.id);
      });

      card.querySelector('.mv-btn-personal')?.addEventListener('click', async () => {
        if (!this.isLoggedIn) {
          this.close();
          this.handlers.onRequireLogin?.();
          return;
        }
        if (this.busyRealmId) return;
        this.busyRealmId = r.id;
        this.setMessage('');
        this.render();
        const res = await this.handlers.onOpenPersonal?.(r.id);
        this.busyRealmId = null;
        if (!res?.ok) {
          this.setMessage(res?.error || 'Không mở được Lỗ Giun Cá Nhân.', true);
          this.render();
        } else {
          this.setMessage(res.message || `🌀 Đã mở Lỗ Giun Cá Nhân tới ${r.name}!`, false);
          this.render();
        }
      });

      this.realmsGridEl.appendChild(card);
    }

    // Lịch 4 Mốc Giờ hôm nay (GMT+7)
    const sched = wh?.schedule || [];
    this.scheduleWrapEl.innerHTML = `
      <div class="mv-schedule-head">
        <strong>🕒 Lịch 4 Mốc Lỗ Giun Hôm Nay (GMT+7 • Mỗi đợt mở 30 phút)</strong>
        <span style="font-size:11px; color:#94a3b8;">Ngày ${wh?.dateKey || 'hôm nay'}</span>
      </div>
      <div class="mv-schedule-grid">
        ${sched
          .map((s) => {
            const stateTxt =
              s.state === 'open'
                ? '🟢 ĐANG MỞ'
                : s.state === 'warning'
                  ? '⚡ SẮP MỞ'
                  : s.state === 'closed'
                    ? '✓ Đã đóng'
                    : '⏳ Sắp tới';
            return `
              <div class="mv-sched-card state-${s.state}" style="border-color:${
                s.state === 'open' ? s.colorHex : ''
              };">
                <div style="font-size:11px; color:#94a3b8; font-weight:700;">${s.label}</div>
                <div style="font-size:13px; font-weight:800; color:${s.colorHex};">${s.realmIcon} ${s.realmName}</div>
                <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; margin-top:2px;">
                  <span>${formatGmt7HHMM(s.opensAt)} – ${formatGmt7HHMM(s.closesAt)}</span>
                  <strong>${stateTxt}</strong>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    // Thanh công cụ Test nhanh khi bật ?dev=1
    this.devBarEl.classList.toggle('hidden', !this.isDevMode);
    if (this.isDevMode) {
      this.devBarEl.innerHTML = `
        <span style="font-size:11px; font-weight:800; color:#fde047;">⚡ DEV TEST LỖ GIUN:</span>
        <button type="button" class="btn btn-gold mv-dev-shards" style="padding:5px 9px; font-size:11px;">+50 Mảnh Thời Không</button>
        ${REALM_LIST.map(
          (r) =>
            `<button type="button" class="btn btn-bot mv-dev-force" data-realm="${r.id}" style="padding:5px 9px; font-size:11px;">🌀 Mở ${r.shortName}</button>`
        ).join('')}
      `;

      this.devBarEl.querySelector('.mv-dev-shards')?.addEventListener('click', async () => {
        const res = await this.handlers.onDevAddShards?.();
        if (res?.ok) {
          this.setMessage(`⚡ [DEV] Đã cộng +${res.added || 50} Mảnh Thời Không!`, false);
        } else {
          this.setMessage(res?.error || 'Hãy đăng nhập để cộng Mảnh test.', true);
        }
      });

      this.devBarEl.querySelectorAll('.mv-dev-force').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const rid = btn.dataset.realm;
          const res = await this.handlers.onDevForceOpen?.(rid);
          if (res?.ok) {
            this.setMessage(`🌀 [DEV] Đã ép mở Lỗ Giun Thế Giới tới ${getRealmById(rid)?.name}!`, false);
          }
        });
      });
    }
  }
}
