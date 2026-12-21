import {
  CYBER_MECHAS,
  CYBER_MODULE_LIST,
  CYBER_TACTICAL_SKILLS,
  CYBER_ZONES,
  getCyberMechaUpgradeCost,
  getCyberModuleUpgradeCost,
  MAX_CYBER_MECHA_LEVEL,
  MAX_CYBER_MODULE_LEVEL,
  UR_ASCENSION_COST,
} from '../../../shared/robotCyber.js';
import { EQUIP_SLOTS } from '../../../shared/bossItems.js';
import { authClient } from '../network/authClient.js';
import { audioManager } from '../core/audioManager.js';
import { RobotArena25D } from '../scene/RobotArena25D.js';

const STAT_LABELS = {
  atk: { label: 'Tấn Công', pct: false },
  hp: { label: 'Sinh Lực', pct: false },
  def: { label: 'Phòng Thủ', pct: false },
  critRate: { label: 'Bạo Kích', pct: true },
  critDmg: { label: 'ST Bạo Kích', pct: true },
  aspdPct: { label: 'Tốc Đánh', pct: true },
  armorPen: { label: 'Xuyên Giáp', pct: true },
  bossDmg: { label: 'ST Lên Boss', pct: true },
  cdr: { label: 'Giảm Hồi Chiêu', pct: true },
};

function formatStatLine(key, val) {
  const meta = STAT_LABELS[key] || { label: key, pct: false };
  const num = Number(val) || 0;
  return `${meta.label} +${meta.pct ? `${num}%` : Math.round(num).toLocaleString('vi-VN')}`;
}

function isDevMode() {
  try {
    return new URLSearchParams(window.location.search).get('dev') === '1';
  } catch {
    return false;
  }
}

function fmtNum(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('vi-VN');
}

/**
 * Giao diện Cơ Giới Giới (Robot 2.5D Cyber-Mecha Hub & Lò Thăng Hoa UR):
 * - 3 Tab chính gọn gàng:
 *   1) Chiến Dịch Đánh Chiếm (6 khu vực + Sản xuất AFK + Xuất kích 2.5D / Càn quét Bỏ Qua)
 *   2) Xưởng Chiến Cơ (3 Mecha Aegis-01, Valkyrie-X, Striker-09 trên bệ Hologram + 3 Module)
 *   3) Lò Thăng Hoa Cơ Giới (Đưa đồ SSR Sử Thi vào lò laser -> Thăng Hoa lên UR Siêu Việt)
 * - Bảo toàn vị trí thanh cuộn (scrollTop) 100% khi bấm nâng cấp / thu hoạch / thăng hoa.
 * - Floating Fixed Toast góc trên phải không đẩy layout.
 */
export class RobotRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;

    this.isLoggedIn = false;
    this.myPlayerId = null;
    this.mvProfile = null;

    this.mode = 'hub'; // 'hub' | 'battle'
    this.activeTab = 'campaign'; // 'campaign' | 'hangar' | 'forge'
    this.busy = false;

    this.cyberProfile = null;
    this.squad = null;
    this.afk = null;
    this.forge = { ssrList: [], urList: [] };
    this.zones = CYBER_ZONES;

    this.selectedZoneId = CYBER_ZONES[0].id;
    this.selectedForgeUid = null;
    this.forgeAnimating = false;
    this.lastAscendedResult = null;

    // Trạng thái trận đánh 2.5D
    this.arena = null;
    this.activeBattleZone = null;
    this.battleSpeed = 1;
    this.battleAuto = true;
    this.battleResultModal = null;

    this.toastTimer = null;
    this._onKeyDown = (e) => this.handleBattleHotkey(e);

    this.ensureToastElement();
  }

  ensureToastElement() {
    let el = document.getElementById('rc-floating-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'rc-floating-toast';
      el.className = 'rc-floating-toast';
      document.body.appendChild(el);
    }
    this.toastEl = el;
  }

  showToast(msg, isError = false) {
    if (!msg) return;
    this.ensureToastElement();
    this.toastEl.textContent = msg;
    this.toastEl.className = `rc-floating-toast show ${isError ? 'is-err' : ''}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl?.classList.remove('show');
    }, 3400);
  }

  setContext({ isLoggedIn, myPlayerId, mvProfile } = {}) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (myPlayerId !== undefined) this.myPlayerId = myPlayerId;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
  }

  // Giữ tương thích với RealmViewUI.applyRealtimeRobotMap
  applyRealtimeTerritories() {}

  async openAndLoad() {
    this.destroyActiveBattle();
    this.mode = 'hub';
    this.battleResultModal = null;
    await this.loadCyberState(true);
  }

  async loadCyberState(resetScroll = false) {
    if (!this.isLoggedIn || !authClient.getToken()) {
      this.cyberProfile = null;
      this.render({ preserveScroll: !resetScroll });
      return;
    }

    const res = await authClient.fetchRobotCyberState();
    if (res?.ok) {
      this.applyBundle(res);
    } else if (res?.error) {
      this.showToast(res.error, true);
    }
    this.render({ preserveScroll: !resetScroll });
  }

  applyBundle(data) {
    if (!data) return;
    if (data.cyberProfile) this.cyberProfile = data.cyberProfile;
    if (data.squad) this.squad = data.squad;
    if (data.afk) this.afk = data.afk;
    if (data.forge) this.forge = data.forge;
    if (Array.isArray(data.zones) && data.zones.length > 0) this.zones = data.zones;

    // Tự chọn món SSR đầu tiên nếu chưa chọn hoặc món cũ đã lên UR
    const ssrList = this.forge?.ssrList || [];
    if (ssrList.length > 0) {
      const stillExists = ssrList.some((x) => x.item?.uid === this.selectedForgeUid);
      if (!stillExists) {
        this.selectedForgeUid = ssrList[0].item?.uid || null;
      }
    } else {
      this.selectedForgeUid = null;
    }
  }

  destroyActiveBattle() {
    window.removeEventListener('keydown', this._onKeyDown);
    if (this.arena) {
      this.arena.dispose();
      this.arena = null;
    }
  }

  isZoneUnlocked(zone) {
    if (!zone) return false;
    if (zone.order <= 1) return true;
    const cleared = new Set(this.cyberProfile?.clearedZones || []);
    const prev = this.zones.find((z) => z.order === zone.order - 1);
    return prev ? cleared.has(prev.id) : true;
  }

  isZoneCleared(zoneId) {
    return (this.cyberProfile?.clearedZones || []).includes(zoneId);
  }

  /**
   * Lưu & khôi phục vị trí thanh cuộn 100% chống nhảy đầu trang!
   */
  captureScroll() {
    const bodyEl = this.mountEl?.querySelector('.rc-hub-body');
    const screenEl = this.mountEl?.querySelector('.rc-screen');
    return {
      bodyTop: bodyEl ? bodyEl.scrollTop : 0,
      screenTop: screenEl ? screenEl.scrollTop : 0,
      mountTop: this.mountEl ? this.mountEl.scrollTop : 0,
    };
  }

  restoreScroll(snap) {
    if (!snap) return;
    const apply = () => {
      const bodyEl = this.mountEl?.querySelector('.rc-hub-body');
      const screenEl = this.mountEl?.querySelector('.rc-screen');
      if (bodyEl) bodyEl.scrollTop = snap.bodyTop;
      if (screenEl) screenEl.scrollTop = snap.screenTop;
      if (this.mountEl) this.mountEl.scrollTop = snap.mountTop;
    };
    apply();
    requestAnimationFrame(apply);
  }

  render({ preserveScroll = true } = {}) {
    if (!this.mountEl) return;
    const snap = preserveScroll ? this.captureScroll() : null;

    if (!this.isLoggedIn || !authClient.getToken()) {
      this.mountEl.innerHTML = `
        <div class="rc-screen rc-login-gate">
          <div class="rc-gate-card">
            <div class="rc-gate-icon">🤖</div>
            <h2>CƠ GIỚI GIỚI — CYBER MECHA 2.5D</h2>
            <p>Đăng nhập tài khoản để chỉ huy 3 Chiến Cơ Mecha đánh chiếm bản đồ, thu hoạch Hợp Kim Titan AFK và Thăng Hoa trang bị SSR lên UR!</p>
            <button type="button" id="rc-btn-login" class="rc-btn rc-btn-cyan">🔐 Đăng Nhập Ngay</button>
          </div>
        </div>
      `;
      this.mountEl.querySelector('#rc-btn-login')?.addEventListener('click', () => {
        this.handlers.onRequireLogin?.();
      });
      return;
    }

    if (this.mode === 'battle') {
      this.renderBattleScreen();
      return;
    }

    const prof = this.cyberProfile || { titanAlloy: 0, quantumCores: 0, clearedZones: [], urAscendedCount: 0 };
    const totalPower = this.squad?.totalPower || 0;

    this.mountEl.innerHTML = `
      <div class="rc-screen">
        <!-- THANH ĐIỀU HƯỚNG CYBER-MECHA -->
        <div class="rc-top-bar">
          <div class="rc-tabs">
            <button type="button" class="rc-tab ${this.activeTab === 'campaign' ? 'active' : ''}" data-rc-tab="campaign">
              🗺️ Chiến Dịch Đánh Chiếm
            </button>
            <button type="button" class="rc-tab ${this.activeTab === 'hangar' ? 'active' : ''}" data-rc-tab="hangar">
              🤖 Xưởng Chiến Cơ
            </button>
            <button type="button" class="rc-tab ${this.activeTab === 'forge' ? 'active' : ''}" data-rc-tab="forge">
              ⚛️ Lò Thăng Hoa UR
              ${(this.forge?.ssrList?.length || 0) > 0 ? `<span class="rc-tab-dot">${this.forge.ssrList.length}</span>` : ''}
            </button>
          </div>

          <div class="rc-wallets">
            <div class="rc-pill power" title="Tổng Lực Chiến 3 Chiến Cơ">⚡ LC: <strong>${fmtNum(totalPower)}</strong></div>
            <div class="rc-pill titan" title="Hợp Kim Titan — Dùng nâng cấp Mecha & Thăng Hoa UR">🔩 <strong>${fmtNum(prof.titanAlloy)}</strong> Titan</div>
            <div class="rc-pill core" title="Lõi Lượng Tử — Dùng Thăng Hoa SSR → UR">⚛️ <strong>${fmtNum(prof.quantumCores)}</strong> Lõi</div>
            ${
              isDevMode()
                ? `<button type="button" id="rc-btn-dev-grant" class="rc-btn rc-btn-dev" title="Test cộng nhanh tài nguyên Robot">⚡ +1500🔩 +300⚛️</button>`
                : ''
            }
          </div>
        </div>

        <!-- NỘI DUNG TAB CHÍNH -->
        <div class="rc-hub-body">
          ${this.activeTab === 'campaign' ? this.renderCampaignTabHtml() : ''}
          ${this.activeTab === 'hangar' ? this.renderHangarTabHtml() : ''}
          ${this.activeTab === 'forge' ? this.renderForgeTabHtml() : ''}
        </div>
      </div>
    `;

    this.bindHubEvents();
    if (snap) this.restoreScroll(snap);
  }

  renderCampaignTabHtml() {
    const clearedSet = new Set(this.cyberProfile?.clearedZones || []);
    const selectedZone = this.zones.find((z) => z.id === this.selectedZoneId) || this.zones[0];
    const unlocked = this.isZoneUnlocked(selectedZone);
    const cleared = clearedSet.has(selectedZone.id);
    const afk = this.afk || { titanPerHour: 0, coresPerHour: 0, pendingTitan: 0, pendingCores: 0, elapsedMinutes: 0 };
    const totalPower = this.squad?.totalPower || 0;
    const powerOk = totalPower >= selectedZone.recommendedPower * 0.82;

    return `
      <div class="rc-campaign-layout">
        <!-- CỘT TRÁI: BẢN ĐỒ CHIẾN DỊCH SCI-FI 6 KHU VỰC + AFK -->
        <div class="rc-map-panel">
          <div class="rc-afk-bar">
            <div class="rc-afk-info">
              <div class="rc-afk-title">⚡ SẢN XUẤT TÀI NGUYÊN AFK (${clearedSet.size}/${this.zones.length} Khu Đã Chiếm)</div>
              <div class="rc-afk-rates">
                Sản lượng: <strong>+${fmtNum(afk.titanPerHour)} 🔩/giờ</strong> &nbsp;•&nbsp; <strong>+${fmtNum(afk.coresPerHour)} ⚛️/giờ</strong>
                &nbsp;|&nbsp; Đang tích trữ: <span class="rc-hl-cyan">+${fmtNum(afk.pendingTitan)} 🔩</span> &amp; <span class="rc-hl-amber">+${fmtNum(afk.pendingCores)} ⚛️</span>
              </div>
            </div>
            <button type="button" id="rc-btn-harvest" class="rc-btn rc-btn-amber" ${afk.pendingTitan <= 0 && afk.pendingCores <= 0 ? 'disabled' : ''}>
              ⚡ Thu Hoạch Toàn Bộ
            </button>
          </div>

          <div class="rc-tactical-map">
            <img src="/realms/robot_world_map.png" alt="Bản Đồ Chiến Dịch Cyber-Mecha" class="rc-map-img" />
            <div class="rc-map-scanline" aria-hidden="true"></div>

            <!-- Đường nối chiến thuật giữa 6 khu vực -->
            <svg class="rc-map-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              ${this.zones
                .slice(0, -1)
                .map((z, idx) => {
                  const nz = this.zones[idx + 1];
                  const activeLine = clearedSet.has(z.id);
                  return `<line x1="${z.x}" y1="${z.y}" x2="${nz.x}" y2="${nz.y}" stroke="${
                    activeLine ? '#22d3ee' : 'rgba(148,163,184,0.35)'
                  }" stroke-width="0.65" stroke-dasharray="${activeLine ? 'none' : '1.5 1.5'}" />`;
                })
                .join('')}
            </svg>

            <!-- 6 Cứ Điểm Chiến Dịch -->
            ${this.zones
              .map((z) => {
                const isClr = clearedSet.has(z.id);
                const isUnl = this.isZoneUnlocked(z);
                const isSel = z.id === selectedZone.id;
                return `
                  <button
                    type="button"
                    class="rc-zone-node ${isSel ? 'selected' : ''} ${isClr ? 'cleared' : isUnl ? 'unlocked' : 'locked'}"
                    style="left:${z.x}%; top:${z.y}%; --zone-accent:${z.accent};"
                    data-zone-id="${z.id}"
                    title="${z.name} — ${z.subtitle}"
                  >
                    <span class="rc-zone-pulse"></span>
                    <span class="rc-zone-core">${isClr ? '✓' : isUnl ? z.order : '🔒'}</span>
                    <span class="rc-zone-tag">${z.name}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <!-- CỘT PHẢI: HỒ SƠ MỤC TIÊU & XUẤT KÍCH 2.5D -->
        <aside class="rc-dossier-panel">
          <div class="rc-dossier-head">
            <span class="rc-zone-order-badge">KHU VỰC #${selectedZone.order}</span>
            <span class="rc-zone-state-pill ${cleared ? 'is-clr' : unlocked ? 'is-open' : 'is-lock'}">
              ${cleared ? '✅ ĐÃ CHIẾM ĐÓNG' : unlocked ? '⚔️ SẴN SÀNG TẤN CÔNG' : '🔒 CHƯA MỞ KHÓA'}
            </span>
          </div>

          <h3 class="rc-dossier-title">${selectedZone.name}</h3>
          <div class="rc-dossier-sub">${selectedZone.subtitle}</div>

          <div class="rc-boss-preview-box">
            <img src="/images/robot_mode/mecha_boss.png" alt="${selectedZone.bossName}" class="rc-boss-preview-img" />
            <div class="rc-boss-preview-meta">
              <div class="rc-boss-preview-lbl">BOSS TRẤN GIỮ</div>
              <div class="rc-boss-preview-name">${selectedZone.bossName}</div>
              <div class="rc-boss-preview-stats">
                <span>❤️ HP: <strong>${fmtNum(selectedZone.bossHp)}</strong></span>
                <span>⚔️ ATK: <strong>${fmtNum(selectedZone.bossAtk)}</strong></span>
              </div>
            </div>
          </div>

          <div class="rc-power-compare ${powerOk ? 'ok' : 'warn'}">
            <div>
              <span>Lực Chiến Đề Xuất</span>
              <strong>${fmtNum(selectedZone.recommendedPower)}</strong>
            </div>
            <div>
              <span>Đội Hình Của Bạn</span>
              <strong>${fmtNum(totalPower)}</strong>
            </div>
          </div>

          <div class="rc-reward-box">
            <div class="rc-reward-title">
              PHẦN THƯỞNG CHIẾN THẮNG ${!cleared ? '<span class="rc-first-tag">x1.5 LẦN ĐẦU</span>' : ''}
            </div>
            <div class="rc-reward-row">
              <span>🔩 +${fmtNum(Math.round(selectedZone.rewardTitan * (cleared ? 1 : 1.5)))} Hợp Kim Titan</span>
              <span>⚛️ +${fmtNum(Math.round(selectedZone.rewardCores * (cleared ? 1 : 1.5)))} Lõi Lượng Tử</span>
            </div>
            <div class="rc-reward-afk">
              🏭 Sản lượng AFK khu này: +${selectedZone.afkTitanPerHour} 🔩/giờ &amp; +${selectedZone.afkCoresPerHour} ⚛️/giờ
            </div>
          </div>

          <div class="rc-dossier-actions">
            <button type="button" id="rc-btn-launch-battle" class="rc-btn rc-btn-launch" ${!unlocked ? 'disabled' : ''}>
              ⚔️ XUẤT KÍCH 2.5D
            </button>
            <button
              type="button"
              id="rc-btn-skip-zone"
              class="rc-btn rc-btn-skip"
              ${!cleared ? 'disabled' : ''}
              title="${cleared ? 'Càn quét nhanh nhận ngay phần thưởng không cần đánh lại' : 'Cần thắng khu vực này ít nhất 1 lần để mở khóa Càn Quét / Bỏ Qua'}"
            >
              ${cleared ? '⏭️ CÀN QUÉT (BỎ QUA)' : '🔒 BỎ QUA (THẮNG 1 LẦN)'}
            </button>
          </div>
        </aside>
      </div>
    `;
  }

  renderHangarTabHtml() {
    const units = this.squad?.units || [];
    const titan = this.cyberProfile?.titanAlloy || 0;

    return `
      <div class="rc-hangar-head">
        <div>
          <h3>🤖 XƯỞNG CHIẾN CƠ MECHA</h3>
          <p>Nâng cấp Cấp Độ &amp; 3 Mô-đun tác chiến bằng <strong>🔩 Hợp Kim Titan</strong> để chinh phục các khu vực cấp cao và Lõi Titan-Omega.</p>
        </div>
      </div>

      <div class="rc-hangar-grid">
        ${units
          .map((u) => {
            const def = CYBER_MECHAS[u.id] || {};
            const lvMax = u.level >= MAX_CYBER_MECHA_LEVEL;
            const lvCost = getCyberMechaUpgradeCost(u.level);
            const canLv = !lvMax && titan >= lvCost;

            return `
              <div class="rc-mecha-card" style="--mecha-color:${u.color};">
                <div class="rc-mecha-stage">
                  <div class="rc-holo-ring"></div>
                  <img src="${u.image}" alt="${u.name}" class="rc-mecha-img" />
                  <span class="rc-mecha-lv-badge">Lv.${u.level}</span>
                  <span class="rc-mecha-pow-badge">⚡ ${fmtNum(u.power)}</span>
                </div>

                <div class="rc-mecha-info">
                  <div class="rc-mecha-name">${u.name}</div>
                  <div class="rc-mecha-role">${def.role || u.role}</div>

                  <div class="rc-mecha-stats">
                    <div><span>❤️ HP</span><strong>${fmtNum(u.hp)}</strong></div>
                    <div><span>⚔️ ATK</span><strong>${fmtNum(u.atk)}</strong></div>
                    <div><span>🛡️ DEF</span><strong>${fmtNum(u.def)}</strong></div>
                    <div><span>💥 Bạo</span><strong>${u.critRate}%</strong></div>
                  </div>

                  <button
                    type="button"
                    class="rc-btn rc-btn-cyan rc-up-lv-btn"
                    data-up-mecha="${u.id}"
                    data-up-action="level"
                    ${lvMax || !canLv || this.busy ? 'disabled' : ''}
                  >
                    ${lvMax ? '✅ ĐÃ MAX CẤP' : `⬆️ Nâng Cấp Lv.${u.level + 1} (${fmtNum(lvCost)} 🔩)`}
                  </button>

                  <div class="rc-modules-list">
                    ${CYBER_MODULE_LIST.map((mod) => {
                      const mLv = u.modules?.[mod.id] || 1;
                      const mMax = mLv >= MAX_CYBER_MODULE_LEVEL;
                      const mCost = getCyberModuleUpgradeCost(mLv);
                      const canMod = !mMax && titan >= mCost;
                      return `
                        <div class="rc-mod-row" title="${mod.desc}">
                          <div class="rc-mod-left">
                            <span class="rc-mod-ic">${mod.icon}</span>
                            <div>
                              <div class="rc-mod-name">${mod.name} <strong>Lv.${mLv}</strong></div>
                              <div class="rc-mod-desc">${mod.desc}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            class="rc-mod-btn"
                            data-up-mecha="${u.id}"
                            data-up-action="module"
                            data-up-module="${mod.id}"
                            ${mMax || !canMod || this.busy ? 'disabled' : ''}
                          >
                            ${mMax ? 'MAX' : `${fmtNum(mCost)} 🔩`}
                          </button>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  renderForgeTabHtml() {
    const ssrList = this.forge?.ssrList || [];
    const urList = this.forge?.urList || [];
    const selectedEntry = ssrList.find((x) => x.item?.uid === this.selectedForgeUid) || ssrList[0] || null;
    const prof = this.cyberProfile || { titanAlloy: 0, quantumCores: 0 };
    const enoughTitan = prof.titanAlloy >= UR_ASCENSION_COST.titanAlloy;
    const enoughCores = prof.quantumCores >= UR_ASCENSION_COST.quantumCores;
    const canAscend = Boolean(selectedEntry) && enoughTitan && enoughCores && !this.forgeAnimating && !this.busy;

    const previewItem = selectedEntry?.item || null;
    const previewMainAfter = previewItem
      ? previewItem.mainStat === 'critRate' || previewItem.mainStat === 'cdr'
        ? Number((previewItem.mainValue * 1.4).toFixed(1))
        : Math.round(previewItem.mainValue * 1.4)
      : 0;

    return `
      <div class="rc-forge-layout">
        <!-- CỘT TRÁI: DANH SÁCH TRANG BỊ SSR TỪ SỬ THI -->
        <div class="rc-forge-list-panel">
          <div class="rc-forge-list-head">
            <h4>🔥 TRANG BỊ SSR SẴN SÀNG THĂNG HOA (${ssrList.length})</h4>
            <p>Trang bị <strong>SSR</strong> đang mặc hoặc trong túi đồ bên <strong>Sử Thi Giới</strong> được liên thông trực tiếp vào Lò Lượng Tử.</p>
          </div>

          <div class="rc-forge-items">
            ${
              ssrList.length === 0
                ? `<div class="rc-forge-empty">
                    <div>📦 Chưa có trang bị <strong>SSR</strong> nào trong Sử Thi Giới.</div>
                    <span>Hãy vào Sử Thi Giới đánh Boss hoặc mua Rương/Đồ SSR rồi quay lại đây Thăng Hoa lên bậc <strong>UR Siêu Việt</strong>!</span>
                  </div>`
                : ssrList
                    .map((entry) => {
                      const it = entry.item;
                      const isSel = previewItem?.uid === it.uid;
                      const slotName = EQUIP_SLOTS[it.slot]?.name || it.slot;
                      return `
                        <button
                          type="button"
                          class="rc-forge-item-card ${isSel ? 'selected' : ''}"
                          data-forge-uid="${it.uid}"
                        >
                          <div class="rc-fi-icon-wrap">
                            <img src="${it.icon}" alt="${it.name}" />
                            <span class="rc-fi-rar">SSR</span>
                            ${it.enhance > 0 ? `<span class="rc-fi-enh">+${it.enhance}</span>` : ''}
                          </div>
                          <div class="rc-fi-meta">
                            <div class="rc-fi-name">${it.name}</div>
                            <div class="rc-fi-sub">${slotName} • ${entry.source === 'equipped' ? '⚔️ Đang mặc' : '🎒 Trong túi'}</div>
                            <div class="rc-fi-stat">${formatStatLine(it.mainStat, it.mainValue)}</div>
                          </div>
                        </button>
                      `;
                    })
                    .join('')
            }
          </div>

          ${
            urList.length > 0
              ? `
            <div class="rc-ur-hall">
              <h5>⚛️ KHO THẦN TRANG UR ĐÃ THĂNG HOA (${urList.length})</h5>
              <div class="rc-ur-chips">
                ${urList
                  .map(
                    (e) => `
                  <div class="rc-ur-chip">
                    <img src="${e.item.icon}" alt="" />
                    <div>
                      <strong>${e.item.name}</strong>
                      <span>${e.item.urQuantumMod?.label || 'UR Siêu Việt Cơ Giới'}</span>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
              : ''
          }
        </div>

        <!-- CỘT PHẢI: BUỒNG LÒ THĂNG HOA LƯỢNG TỬ -->
        <div class="rc-forge-chamber-panel">
          <div class="rc-chamber-stage ${this.forgeAnimating ? 'is-firing' : ''}">
            <div class="rc-laser-beam b1"></div>
            <div class="rc-laser-beam b2"></div>
            <div class="rc-laser-beam b3"></div>
            <div class="rc-laser-beam b4"></div>
            <div class="rc-chamber-ring outer"></div>
            <div class="rc-chamber-ring inner"></div>

            <div class="rc-chamber-core">
              ${
                previewItem
                  ? `<img src="${previewItem.icon}" alt="${previewItem.name}" class="rc-chamber-item-img" />
                     <span class="rc-chamber-tag ${this.forgeAnimating ? 'is-ur' : ''}">${this.forgeAnimating ? 'UR' : 'SSR'}</span>`
                  : `<span class="rc-chamber-placeholder">⚛️</span>`
              }
            </div>
          </div>

          ${
            this.lastAscendedResult
              ? `<div class="rc-ascend-result-banner">
                  <div class="rc-ar-title">⚡ THĂNG HOA THÀNH CÔNG — PHÁ PHONG ẤN CƠ GIỚI!</div>
                  <div class="rc-ar-item">${this.lastAscendedResult.name}</div>
                  <div class="rc-ar-mod">⚛️ Thuộc tính độc quyền: <strong>${this.lastAscendedResult.quantumMod?.label || ''}</strong></div>
                </div>`
              : ''
          }

          ${
            previewItem
              ? `
            <div class="rc-forge-compare">
              <div class="rc-fc-title">${previewItem.name}</div>
              <div class="rc-fc-row">
                <span class="rc-fc-before">SSR: ${formatStatLine(previewItem.mainStat, previewItem.mainValue)}</span>
                <span class="rc-fc-arrow">➜</span>
                <span class="rc-fc-after">UR (+40%): ${formatStatLine(previewItem.mainStat, previewMainAfter)}</span>
              </div>
              <ul class="rc-fc-perks">
                <li>⚡ Tăng vĩnh viễn <strong>+40%</strong> toàn bộ Chỉ Số Chính &amp; Dòng Phụ bên Sử Thi Giới</li>
                <li>⚛️ Khắc thêm <strong>1 Thuộc Tính Cơ Giới Độc Quyền</strong> (Phá Giáp Lượng Tử / Khiên Phản Xạ / Quá Tải Boss...)</li>
                <li>🌀 Tự động hoàn thành điều kiện <strong>Cơ Giới Giới</strong> của Cánh Cổng <strong>NGOẠI GIỚI</strong>!</li>
              </ul>
            </div>
          `
              : `<div class="rc-forge-compare muted">Chọn 1 trang bị <strong>SSR</strong> bên trái để đặt vào Lò Thăng Hoa Lượng Tử.</div>`
          }

          <div class="rc-forge-cost-row">
            <span class="${enoughTitan ? 'ok' : 'lack'}">🔩 ${fmtNum(prof.titanAlloy)} / ${UR_ASCENSION_COST.titanAlloy} Hợp Kim Titan</span>
            <span class="${enoughCores ? 'ok' : 'lack'}">⚛️ ${fmtNum(prof.quantumCores)} / ${UR_ASCENSION_COST.quantumCores} Lõi Lượng Tử</span>
          </div>

          <button type="button" id="rc-btn-ascend-ur" class="rc-btn rc-btn-ur-forge" ${!canAscend ? 'disabled' : ''}>
            ${this.forgeAnimating ? '⚡ ĐANG HỘI TỤ TIA LASER LƯỢNG TỬ...' : '⚛️ THĂNG HOA LÊN BẬC UR SIÊU VIỆT'}
          </button>
        </div>
      </div>
    `;
  }

  bindHubEvents() {
    this.mountEl.querySelectorAll('[data-rc-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.rcTab;
        if (!nextTab || nextTab === this.activeTab) return;
        this.activeTab = nextTab;
        this.lastAscendedResult = null;
        this.render({ preserveScroll: false });
      });
    });

    this.mountEl.querySelector('#rc-btn-dev-grant')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      const res = await authClient.devGrantRobotCyber({ titanAlloy: 1500, quantumCores: 300 });
      this.busy = false;
      if (res?.ok) {
        this.applyBundle(res);
        this.showToast(res.message || '⚡ [DEV] Đã cộng tài nguyên Cyber-Mecha!');
        this.render({ preserveScroll: true });
      } else {
        this.showToast(res?.error || 'Lỗi cộng tài nguyên.', true);
      }
    });

    // Tab 1: Campaign
    this.mountEl.querySelectorAll('[data-zone-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedZoneId = btn.dataset.zoneId;
        this.render({ preserveScroll: true });
      });
    });

    this.mountEl.querySelector('#rc-btn-harvest')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      const res = await authClient.harvestRobotCyberAfk();
      this.busy = false;
      if (res?.ok) {
        this.applyBundle(res);
        audioManager.play('event');
        this.showToast(res.message || '⚡ Đã thu hoạch AFK!');
        this.render({ preserveScroll: true });
      } else {
        this.showToast(res?.error || 'Chưa có tài nguyên AFK để thu hoạch.', true);
      }
    });

    this.mountEl.querySelector('#rc-btn-launch-battle')?.addEventListener('click', () => {
      const zone = this.zones.find((z) => z.id === this.selectedZoneId);
      if (!zone || !this.isZoneUnlocked(zone)) return;
      this.startBattle(zone);
    });

    this.mountEl.querySelector('#rc-btn-skip-zone')?.addEventListener('click', async () => {
      const zone = this.zones.find((z) => z.id === this.selectedZoneId);
      if (!zone || !this.isZoneCleared(zone.id) || this.busy) return;
      this.busy = true;
      const res = await authClient.submitRobotCyberBattle({
        zoneId: zone.id,
        victory: true,
        isSkip: true,
      });
      this.busy = false;
      if (res?.ok) {
        this.applyBundle(res);
        audioManager.play('event');
        this.showToast(res.message || `⏭️ Càn quét ${zone.name} thành công!`);
        this.render({ preserveScroll: true });
      } else {
        this.showToast(res?.error || 'Không thể càn quét khu vực này.', true);
      }
    });

    // Tab 2: Hangar Upgrades (giữ nguyên scrollTop 100%)
    this.mountEl.querySelectorAll('[data-up-mecha]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.busy) return;
        const mechaId = btn.dataset.upMecha;
        const action = btn.dataset.upAction || 'level';
        const moduleId = btn.dataset.upModule || null;
        this.busy = true;
        const res = await authClient.upgradeRobotCyberMecha({ mechaId, action, moduleId });
        this.busy = false;
        if (res?.ok) {
          this.applyBundle(res);
          audioManager.play('click');
          this.showToast(res.message || '⬆️ Nâng cấp Chiến Cơ thành công!');
          this.render({ preserveScroll: true });
        } else {
          this.showToast(res?.error || 'Không đủ Hợp Kim Titan.', true);
        }
      });
    });

    // Tab 3: Quantum Forge (SSR -> UR)
    this.mountEl.querySelectorAll('[data-forge-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedForgeUid = btn.dataset.forgeUid;
        this.lastAscendedResult = null;
        this.render({ preserveScroll: true });
      });
    });

    this.mountEl.querySelector('#rc-btn-ascend-ur')?.addEventListener('click', async () => {
      const entry = (this.forge?.ssrList || []).find((x) => x.item?.uid === this.selectedForgeUid);
      if (!entry || this.busy || this.forgeAnimating) return;

      this.busy = true;
      this.forgeAnimating = true;
      this.lastAscendedResult = null;
      this.render({ preserveScroll: true });
      audioManager.play('event');

      // Chạy hoạt ảnh hội tụ tia laser 1.25s đồng thời gọi API Server
      const [res] = await Promise.all([
        authClient.ascendRobotItemToUr({
          uid: entry.item.uid,
          source: entry.source,
          slot: entry.slot,
        }),
        new Promise((r) => setTimeout(r, 1250)),
      ]);

      this.busy = false;
      this.forgeAnimating = false;

      if (res?.ok) {
        this.applyBundle(res);
        this.lastAscendedResult = {
          name: res.ascendedItem?.name || `${entry.item.name} • Lượng Tử`,
          quantumMod: res.quantumMod,
        };
        audioManager.play('win');
        this.showToast(res.message || '⚡ THĂNG HOA UR THÀNH CÔNG!');
        this.render({ preserveScroll: true });
      } else {
        this.showToast(res?.error || 'Lỗi Thăng Hoa Lượng Tử.', true);
        this.render({ preserveScroll: true });
      }
    });
  }

  // ==================== CHẾ ĐỘ CHIẾN ĐẤU 2.5D ====================
  startBattle(zone) {
    this.destroyActiveBattle();
    this.mode = 'battle';
    this.activeBattleZone = zone;
    this.battleResultModal = null;
    this.render({ preserveScroll: false });
  }

  renderBattleScreen() {
    const zone = this.activeBattleZone || this.zones[0];
    const canSkip = this.isZoneCleared(zone.id);
    const units = this.squad?.units || [];

    this.mountEl.innerHTML = `
      <div class="rc-battle-screen">
        <canvas id="rc-arena-canvas" class="rc-arena-canvas"></canvas>

        <!-- TOP BOSS HUD -->
        <div class="rc-battle-top-hud">
          <button type="button" id="rc-battle-retreat" class="rc-hud-mini-btn">← Rút Lui</button>

          <div class="rc-boss-hp-wrap">
            <div class="rc-boss-hp-top">
              <span class="rc-boss-name">☠️ ${zone.bossName}</span>
              <span id="rc-boss-status-tags" class="rc-boss-tags"></span>
              <span id="rc-boss-hp-text" class="rc-boss-hp-num">${fmtNum(zone.bossHp)} / ${fmtNum(zone.bossHp)}</span>
            </div>
            <div class="rc-boss-hp-track">
              <div id="rc-boss-hp-fill" class="rc-boss-hp-fill" style="width:100%"></div>
              <span id="rc-boss-hp-layer" class="rc-boss-hp-layer">x3</span>
            </div>
          </div>

          <div class="rc-battle-top-controls">
            <button type="button" id="rc-btn-speed" class="rc-hud-mini-btn ${this.battleSpeed === 2 ? 'active' : ''}">
              ⏩ TỐC ĐỘ x${this.battleSpeed}
            </button>
            <button type="button" id="rc-btn-auto" class="rc-hud-mini-btn ${this.battleAuto ? 'active' : ''}">
              🤖 AUTO: ${this.battleAuto ? 'BẬT' : 'TẮT'}
            </button>
            ${
              canSkip
                ? `<button type="button" id="rc-btn-battle-skip" class="rc-hud-mini-btn skip">⏭️ BỎ QUA</button>`
                : ''
            }
          </div>
        </div>

        <!-- BOTTOM SCI-FI TACTICAL HUD -->
        <div class="rc-battle-bottom-hud">
          <!-- 3 Chân dung Mecha -->
          <div class="rc-squad-portraits">
            ${units
              .map(
                (u) => `
              <div class="rc-portrait-card" data-unit-card="${u.id}">
                <img src="${u.image}" alt="${u.name}" />
                <div class="rc-p-bars">
                  <div class="rc-p-name">${u.name}</div>
                  <div class="rc-p-track hp"><div class="rc-p-fill" data-unit-hp="${u.id}" style="width:100%"></div></div>
                  <div class="rc-p-track en"><div class="rc-p-fill" data-unit-en="${u.id}" style="width:30%"></div></div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>

          <!-- Lò Phản Ứng + 4 Kỹ Năng Chiến Thuật -->
          <div class="rc-tactical-deck">
            <div class="rc-reactor-wrap">
              <div class="rc-reactor-lbl">
                <span>⚛️ NĂNG LƯỢNG LÒ PHẢN ỨNG</span>
                <strong id="rc-reactor-val">45%</strong>
              </div>
              <div class="rc-reactor-track">
                <div id="rc-reactor-fill" class="rc-reactor-fill" style="width:45%"></div>
              </div>
            </div>

            <div class="rc-skills-row">
              ${CYBER_TACTICAL_SKILLS.map(
                (sk) => `
                <button
                  type="button"
                  class="rc-skill-btn"
                  style="--sk-color:${sk.color};"
                  data-tac-skill="${sk.id}"
                  title="${sk.name} (${sk.reactorCost}% Năng lượng): ${sk.desc}"
                >
                  <span class="rc-sk-key">${sk.key}</span>
                  <span class="rc-sk-ic">${sk.icon}</span>
                  <span class="rc-sk-name">${sk.short}</span>
                  <span class="rc-sk-cost">${sk.reactorCost}%</span>
                  <span class="rc-sk-cd-mask" data-sk-cd="${sk.id}"></span>
                </button>
              `
              ).join('')}
            </div>
          </div>
        </div>

        <!-- MODAL KẾT QUẢ TRẬN ĐẤU -->
        <div id="rc-battle-result-overlay" class="rc-result-overlay hidden"></div>
      </div>
    `;

    const canvas = this.mountEl.querySelector('#rc-arena-canvas');
    this.arena = new RobotArena25D(canvas, {
      zone,
      squadUnits: units,
      speedMult: this.battleSpeed,
      autoSkills: this.battleAuto,
      onHudTick: (snap) => this.updateBattleHud(snap),
      onBattleEnd: (result) => this.handleBattleFinished(result),
      onSfx: (kind) => {
        if (kind === 'laser' || kind === 'emp' || kind === 'overdrive') {
          audioManager.play('skill');
        }
      },
    });
    this.arena.start();
    window.addEventListener('keydown', this._onKeyDown);

    this.mountEl.querySelector('#rc-battle-retreat')?.addEventListener('click', () => {
      this.exitBattleToHub();
    });

    this.mountEl.querySelector('#rc-btn-speed')?.addEventListener('click', (e) => {
      this.battleSpeed = this.battleSpeed === 1 ? 2 : 1;
      this.arena?.setSpeed(this.battleSpeed);
      e.currentTarget.textContent = `⏩ TỐC ĐỘ x${this.battleSpeed}`;
      e.currentTarget.classList.toggle('active', this.battleSpeed === 2);
    });

    this.mountEl.querySelector('#rc-btn-auto')?.addEventListener('click', (e) => {
      this.battleAuto = !this.battleAuto;
      this.arena?.setAutoSkills(this.battleAuto);
      e.currentTarget.textContent = `🤖 AUTO: ${this.battleAuto ? 'BẬT' : 'TẮT'}`;
      e.currentTarget.classList.toggle('active', this.battleAuto);
    });

    this.mountEl.querySelector('#rc-btn-battle-skip')?.addEventListener('click', () => {
      if (!canSkip) return;
      this.handleBattleFinished({ victory: true, zoneId: zone.id, usedSkip: true });
    });

    this.mountEl.querySelectorAll('[data-tac-skill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.arena?.triggerTacticalSkill(btn.dataset.tacSkill);
      });
    });
  }

  handleBattleHotkey(e) {
    if (this.mode !== 'battle' || !this.arena) return;
    if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
    const map = { '1': 'aegis_shield', '2': 'orbital_laser', '3': 'emp_pulse', '4': 'overdrive' };
    const sk = map[e.key];
    if (sk) {
      e.preventDefault();
      this.arena.triggerTacticalSkill(sk);
    }
  }

  updateBattleHud(snap) {
    if (!snap || this.mode !== 'battle') return;
    const hpPct = Math.max(0, Math.min(100, (snap.bossHp / Math.max(1, snap.bossMaxHp)) * 100));
    const layers = 3;
    const layerIdx = Math.max(1, Math.ceil((hpPct / 100) * layers));
    const layerPct = hpPct <= 0 ? 0 : ((hpPct - (layerIdx - 1) * (100 / layers)) / (100 / layers)) * 100;

    const hpFill = this.mountEl.querySelector('#rc-boss-hp-fill');
    const hpText = this.mountEl.querySelector('#rc-boss-hp-text');
    const hpLayer = this.mountEl.querySelector('#rc-boss-hp-layer');
    const tagsEl = this.mountEl.querySelector('#rc-boss-status-tags');

    if (hpFill) {
      hpFill.style.width = `${Math.max(0, Math.min(100, layerPct))}%`;
      hpFill.dataset.layer = String(layerIdx);
    }
    if (hpText) hpText.textContent = `${fmtNum(snap.bossHp)} / ${fmtNum(snap.bossMaxHp)}`;
    if (hpLayer) hpLayer.textContent = `x${layerIdx}`;
    if (tagsEl) {
      const tags = [];
      if (snap.bossStunned) tags.push('<span class="rc-btag emp">⚡ EMP TÊ LIỆT</span>');
      if (snap.bossCharging) tags.push('<span class="rc-btag warn">⚠️ SẮP BẮN PHÁO</span>');
      if (snap.aegisActive) tags.push('<span class="rc-btag shield">🛡️ KHIÊN AEGIS</span>');
      if (snap.overdriveActive) tags.push('<span class="rc-btag od">🔥 QUÁ TẢI +45%</span>');
      tagsEl.innerHTML = tags.join('');
    }

    const rFill = this.mountEl.querySelector('#rc-reactor-fill');
    const rVal = this.mountEl.querySelector('#rc-reactor-val');
    if (rFill) rFill.style.width = `${snap.reactor}%`;
    if (rVal) rVal.textContent = `${snap.reactor}%`;

    for (const a of snap.allies || []) {
      const card = this.mountEl.querySelector(`[data-unit-card="${a.id}"]`);
      const hpBar = this.mountEl.querySelector(`[data-unit-hp="${a.id}"]`);
      const enBar = this.mountEl.querySelector(`[data-unit-en="${a.id}"]`);
      if (card) card.classList.toggle('dead', !a.alive);
      if (hpBar) hpBar.style.width = `${Math.round((a.hp / Math.max(1, a.maxHp)) * 100)}%`;
      if (enBar) enBar.style.width = `${a.energy}%`;
    }

    for (const sk of CYBER_TACTICAL_SKILLS) {
      const btn = this.mountEl.querySelector(`[data-tac-skill="${sk.id}"]`);
      const cdMask = this.mountEl.querySelector(`[data-sk-cd="${sk.id}"]`);
      const cd = Number(snap.cooldowns?.[sk.id]) || 0;
      const ready = cd <= 0 && snap.reactor >= sk.reactorCost;
      if (btn) btn.classList.toggle('ready', ready);
      if (cdMask) {
        if (cd > 0) {
          cdMask.textContent = `${cd.toFixed(1)}s`;
          cdMask.classList.add('active');
        } else {
          cdMask.textContent = '';
          cdMask.classList.remove('active');
        }
      }
    }
  }

  async handleBattleFinished(result) {
    if (this.battleResultModal) return;
    this.destroyActiveBattle();
    const zone = this.activeBattleZone || this.zones[0];

    const res = await authClient.submitRobotCyberBattle({
      zoneId: zone.id,
      victory: Boolean(result?.victory),
      isSkip: Boolean(result?.usedSkip || result?.isSkip),
    });

    if (res?.ok) {
      this.applyBundle(res);
    }

    const victory = Boolean(res?.victory ?? result?.victory);
    this.battleResultModal = {
      victory,
      zone,
      gainedTitan: res?.gainedTitan || 0,
      gainedCores: res?.gainedCores || 0,
      firstClear: Boolean(res?.firstClear),
      message: res?.message || (victory ? 'CHIẾN THẮNG!' : 'THẤT BẠI!'),
    };

    audioManager.play(victory ? 'win' : 'click');

    const overlay = this.mountEl.querySelector('#rc-battle-result-overlay');
    if (overlay) {
      overlay.classList.remove('hidden');
      overlay.innerHTML = `
        <div class="rc-result-card ${victory ? 'win' : 'lose'}">
          <div class="rc-res-kicker">${victory ? '🏆 CHIẾN DỊCH THÀNH CÔNG' : '💥 ĐỘI HÌNH BỊ ÁP ĐẢO'}</div>
          <h2>${victory ? 'CHIẾN THẮNG!' : 'THẤT BẠI'}</h2>
          <p class="rc-res-sub">${zone.name} • ${zone.bossName}</p>
          ${this.battleResultModal.firstClear ? `<div class="rc-res-first">✨ THƯỞNG CHIẾM LẦN ĐẦU x1.5 • ĐÃ MỞ KHÓA CÀN QUÉT &amp; AFK!</div>` : ''}
          <div class="rc-res-rewards">
            <div class="rc-res-rew">🔩 <strong>+${fmtNum(this.battleResultModal.gainedTitan)}</strong> Hợp Kim Titan</div>
            ${
              this.battleResultModal.gainedCores > 0
                ? `<div class="rc-res-rew">⚛️ <strong>+${fmtNum(this.battleResultModal.gainedCores)}</strong> Lõi Lượng Tử</div>`
                : ''
            }
          </div>
          <div class="rc-res-actions">
            <button type="button" id="rc-res-retry" class="rc-btn rc-btn-cyan">🔁 Đánh Lại</button>
            <button type="button" id="rc-res-back" class="rc-btn rc-btn-amber">🗺️ Về Bản Đồ</button>
          </div>
        </div>
      `;

      overlay.querySelector('#rc-res-retry')?.addEventListener('click', () => {
        this.startBattle(zone);
      });
      overlay.querySelector('#rc-res-back')?.addEventListener('click', () => {
        this.exitBattleToHub();
      });
    }
  }

  exitBattleToHub() {
    this.destroyActiveBattle();
    this.mode = 'hub';
    this.battleResultModal = null;
    this.render({ preserveScroll: false });
  }
}
