import {
  calculateShipStats,
  getDepthMultiplier,
  getVutruUpgradeCost,
  MAX_VUTRU_UPGRADE_LEVEL,
  VUTRU_SHIP_LIST,
  VUTRU_UPGRADE_LIST,
} from '../../../shared/vutruExpedition.js';
import { HARVEST_COOLDOWN_SECONDS } from '../../../shared/multiverse.js';
import { audioManager } from '../core/audioManager.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtNum(n) {
  return Math.floor(Number(n) || 0).toLocaleString('vi-VN');
}

/**
 * Giao diện 3 Tab Không Gian Tím Ngân Hà – Vàng Chòm Sao của Vũ Trụ Giới bên trong RealmViewUI:
 * 1. 🚀 Thám Hiểm Hố Đen (Roguelike Extraction: Buồng lái, 3 tín hiệu Radar, PvP Cướp Hàng, Cổng Rút Lui)
 * 2. 🛸 Xưởng Phi Thuyền (Chọn/Mở khóa 3 mẫu Phi Thuyền + Nâng cấp 4 Module Lv.1→15)
 * 3. 🏆 Bảng Thiên Hà (Top 30 Nhà Thám Hiểm theo Tổng Tinh Thể & Độ Sâu Kỷ Lục)
 */
export class VuTruRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;
    this.activeTab = 'expedition'; // 'expedition' | 'hangar' | 'leaderboard'
    this.isLoggedIn = false;
    this.myPlayerId = null;
    this.mvProfile = null;
    this.state = null; // { profile, stats, upgradeCosts, multiverse }
    this.lbEntries = [];
    this.busy = false;
    this.statusMsg = '';
    this.statusIsErr = false;
    this.lastCombatLog = [];
    this.lastRunResult = null; // { kind: 'extracted' | 'destroyed', data }
    this.cockpitAnimClass = '';
    this.harvestTimer = null;

    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';
  }

  setContext({ isLoggedIn, myPlayerId, mvProfile }) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (myPlayerId !== undefined) this.myPlayerId = myPlayerId;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
    if (this.state && mvProfile) {
      this.state.multiverse = mvProfile;
    }
  }

  setMessage(text, isError = false) {
    this.statusMsg = text || '';
    this.statusIsErr = Boolean(isError);
  }

  async openAndLoad() {
    this.setMessage('');
    this.loadError = '';
    this.startHarvestTick();
    this.render();
    if (this.isLoggedIn) {
      const res = await this.handlers.onFetchState?.();
      if (res?.ok) {
        this.state = res;
        this.loadError = '';
        this.render();
      } else {
        this.loadError = res?.error || 'Không thể kết nối tới Vũ Trụ Giới.';
        this.setMessage(this.loadError, true);
        this.render();
      }
    }
  }

  close() {
    if (this.harvestTimer) {
      clearInterval(this.harvestTimer);
      this.harvestTimer = null;
    }
  }

  startHarvestTick() {
    if (this.harvestTimer) clearInterval(this.harvestTimer);
    this.harvestTimer = setInterval(() => {
      const btn = this.mountEl?.querySelector('#vt-btn-harvest');
      if (!btn) return;
      const left = this.getHarvestCooldownLeft();
      btn.disabled = left > 0 || this.busy;
      btn.textContent = left > 0 ? `🌌 Quét Vành Đai (${left}s)` : '🌌 Quét Vành Đai Nhanh';
    }, 1000);
  }

  getHarvestCooldownLeft() {
    const lastAt = Number(this.mvProfile?.lastHarvestMap?.vutru) || 0;
    if (!lastAt) return 0;
    const elapsed = Math.floor((Date.now() - lastAt) / 1000);
    return Math.max(0, HARVEST_COOLDOWN_SECONDS - elapsed);
  }

  // ===== ACTIONS =====
  async handleStartExpedition() {
    if (this.busy) return;
    this.busy = true;
    this.lastRunResult = null;
    this.lastCombatLog = [];
    this.render();

    const res = await this.handlers.onStartExpedition?.(this.isDevMode);
    this.busy = false;
    if (res?.ok) {
      audioManager.play('wormhole_warp');
      this.state.profile = res.profile;
      this.state.stats = res.stats;
      this.setMessage(res.message, false);
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
    this.render();
  }

  async handleChooseNode({ choiceIndex, decision } = {}) {
    if (this.busy) return;
    this.busy = true;
    this.cockpitAnimClass = '';
    this.render();

    const res = await this.handlers.onChooseNode?.({ choiceIndex, decision });
    this.busy = false;

    if (!res?.ok) {
      this.setMessage(res?.error || 'Không thể nhảy tới tín hiệu này.', true);
      this.render();
      return;
    }

    this.state.profile = res.profile || this.state.profile;
    this.state.stats = res.stats || this.state.stats;

    if (res.status === 'pending_decision') {
      audioManager.play('notify');
      this.lastCombatLog = [];
      this.setMessage('⚠️ Cảm biến phát hiện mục tiêu đặc biệt! Hãy chọn phương án tác chiến.', false);
      this.render();
      return;
    }

    this.lastCombatLog = Array.isArray(res.combatLog) ? res.combatLog : [];

    if (res.status === 'destroyed') {
      audioManager.play('thien_thach');
      this.cockpitAnimClass = 'vt-cockpit-hit';
      this.lastRunResult = {
        kind: 'destroyed',
        depthReached: res.depthReached,
        lostCargo: res.lostCargo,
        summary: res.outcome?.summary || res.message,
      };
      this.setMessage(res.message, true);
      this.render();
      return;
    }

    // Còn sống -> phát SFX và hiệu ứng buồng lái theo loại kết quả
    const kind = res.outcome?.outcomeKind || 'loot';
    if (kind === 'combat_win') {
      audioManager.play('xung_plasma');
      this.cockpitAnimClass = 'vt-cockpit-laser';
    } else if (kind === 'combat_lose' || kind === 'trap') {
      audioManager.play('kick');
      this.cockpitAnimClass = 'vt-cockpit-hit';
    } else if (kind === 'evade') {
      audioManager.play('cong_khong_gian');
      this.cockpitAnimClass = 'vt-cockpit-warp';
    } else if (kind === 'heal') {
      audioManager.play('realm_harvest');
      this.cockpitAnimClass = 'vt-cockpit-warp';
    } else {
      audioManager.play('wormhole_warp');
      this.cockpitAnimClass = 'vt-cockpit-warp';
    }

    this.setMessage(res.message, kind === 'combat_lose' || kind === 'trap');
    this.render();
  }

  async handleExtract() {
    if (this.busy) return;
    this.busy = true;
    this.render();

    const res = await this.handlers.onExtract?.();
    this.busy = false;
    if (res?.ok) {
      audioManager.play('victory');
      this.state.profile = res.profile;
      this.state.stats = res.stats;
      if (res.multiverse) {
        this.state.multiverse = res.multiverse;
        this.mvProfile = res.multiverse;
      }
      this.lastCombatLog = [];
      this.lastRunResult = {
        kind: 'extracted',
        extracted: res.extracted,
      };
      this.setMessage(res.message, false);
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
    this.render();
  }

  async handleShipAction(payload) {
    if (this.busy) return;
    this.busy = true;
    this.render();

    const res = await this.handlers.onManageShip?.(payload);
    this.busy = false;
    if (res?.ok) {
      audioManager.play(payload.action === 'select' ? 'click' : 'realm_harvest');
      this.state.profile = res.profile;
      this.state.stats = res.stats;
      this.state.upgradeCosts = res.upgradeCosts;
      if (res.multiverse) {
        this.state.multiverse = res.multiverse;
        this.mvProfile = res.multiverse;
      }
      this.setMessage(res.message, false);
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
    this.render();
  }

  async handleQuickHarvest() {
    if (this.busy) return;
    const res = await this.handlers.onQuickHarvest?.();
    if (res?.ok) {
      audioManager.play('realm_harvest');
      if (res.profile) {
        this.mvProfile = res.profile;
        if (this.state) this.state.multiverse = res.profile;
      }
      this.setMessage(res.message || '🌌 Quét Vành Đai thành công!', false);
      this.render();
    } else if (res?.error) {
      this.setMessage(res.error, true);
      this.render();
    }
  }

  async loadLeaderboard() {
    const res = await this.handlers.onFetchLeaderboard?.();
    if (res?.ok) {
      this.lbEntries = res.entries || [];
      if (this.activeTab === 'leaderboard') this.render();
    }
  }

  // ===== RENDER =====
  render() {
    if (!this.mountEl) return;

    if (!this.isLoggedIn) {
      this.mountEl.innerHTML = `
        <div class="glass vt-login-box">
          <h3>🌌 THÁM HIỂM HỐ ĐEN — ROGUELIKE EXTRACTION</h3>
          <p>Đăng nhập tài khoản để lái Phi Thuyền tiến sâu vào <strong>Hố Đen Tinh Hà</strong>, phục kích PvP cướp khoang hàng tàu khác và rút lui qua Cổng Không Gian bảo toàn Tinh Thể Hố Đen 🌌 + Vàng 💰 + Mảnh Thời Không 🌀!</p>
          <button id="vt-btn-login" type="button" class="btn btn-gold">🔑 Đăng nhập ngay</button>
        </div>
      `;
      this.mountEl.querySelector('#vt-btn-login')?.addEventListener('click', () => {
        this.handlers.onRequireLogin?.();
      });
      return;
    }

    if (!this.state) {
      this.mountEl.innerHTML = `
        <div class="glass vt-login-box">
          <p>${
            this.loadError
              ? `⚠️ ${escapeHtml(this.loadError)}`
              : '🌌 Đang hiệu chỉnh Radar Lượng Tử & kết nối Hố Đen...'
          }</p>
          ${
            this.loadError
              ? '<button id="vt-btn-retry" type="button" class="btn btn-gold">🔄 Thử tải lại</button>'
              : ''
          }
        </div>
      `;
      this.mountEl.querySelector('#vt-btn-retry')?.addEventListener('click', () => this.openAndLoad());
      return;
    }

    const prof = this.state.profile || {};
    const stats = this.state.stats || calculateShipStats(prof);
    const crystals = this.state.multiverse?.voidCrystals ?? this.mvProfile?.voidCrystals ?? 0;
    const inRun = Boolean(prof.activeRun);

    let bodyHtml = '';
    if (this.activeTab === 'expedition') bodyHtml = this.renderExpeditionTab(prof, stats);
    else if (this.activeTab === 'hangar') bodyHtml = this.renderHangarTab(prof, stats, crystals);
    else bodyHtml = this.renderLeaderboardTab();

    this.mountEl.innerHTML = `
      <div class="vt-shell">
        <div class="vt-top-bar">
          <div class="vt-tabs">
            <button type="button" class="vt-tab ${this.activeTab === 'expedition' ? 'active' : ''}" data-tab="expedition">
              🚀 Thám Hiểm Hố Đen ${inRun ? '<span class="vt-live-dot">LIVE</span>' : ''}
            </button>
            <button type="button" class="vt-tab ${this.activeTab === 'hangar' ? 'active' : ''}" data-tab="hangar">
              🛸 Xưởng Phi Thuyền
            </button>
            <button type="button" class="vt-tab ${this.activeTab === 'leaderboard' ? 'active' : ''}" data-tab="leaderboard">
              🏆 Bảng Thiên Hà
            </button>
          </div>
          <div class="vt-summary-pills">
            <span class="vt-pill">🚀 LC Tàu: <strong>${fmtNum(stats.shipPower)}</strong></span>
            <span class="vt-pill crystal">🌌 <strong>${fmtNum(crystals)}</strong> Tinh Thể</span>
            ${
              this.isDevMode
                ? `<button id="vt-dev-crystals" type="button" class="btn btn-ghost vt-dev-btn">⚡ +500 🌌</button>`
                : ''
            }
          </div>
        </div>

        <div id="vt-status-msg" class="shop-status-msg ${this.statusIsErr ? 'err' : 'ok'}">${escapeHtml(
      this.statusMsg
    )}</div>

        <div class="vt-content">${bodyHtml}</div>
      </div>
    `;

    this.bindEvents();
  }

  renderExpeditionTab(prof, stats) {
    const run = prof.activeRun;

    // 1. CHƯA KHỞI HÀNH (LAUNCH PAD)
    if (!run) {
      const hLeft = this.getHarvestCooldownLeft();
      let resultBanner = '';
      if (this.lastRunResult?.kind === 'extracted') {
        const ex = this.lastRunResult.extracted;
        resultBanner = `
          <div class="vt-result-banner success">
            <strong>🌀 RÚT LUI THÀNH CÔNG TỪ HỐ ĐEN TẦNG ${ex.depth}!</strong>
            <div class="vt-result-pills">
              <span>+ ${fmtNum(ex.voidCrystals)} 🌌 Tinh Thể${ex.buffBonusCrystals > 0 ? ` (+${ex.buffBonusCrystals} Buff)` : ''}</span>
              ${ex.gold > 0 ? `<span>+ ${fmtNum(ex.gold)} 💰 Vàng</span>` : ''}
              ${ex.timeShards > 0 ? `<span>+ ${fmtNum(ex.timeShards)} 🌀 Mảnh Thời Không</span>` : ''}
            </div>
          </div>
        `;
      } else if (this.lastRunResult?.kind === 'destroyed') {
        const lost = this.lastRunResult.lostCargo || {};
        resultBanner = `
          <div class="vt-result-banner destroyed">
            <strong>💥 PHI THUYỀN PHÁT NỔ TẠI TẦNG ${this.lastRunResult.depthReached}!</strong>
            <p>Vỏ giáp vỡ tan giữa chân trời sự kiện — mất trắng khoang hàng chưa rút lui: <strong>${fmtNum(
              lost.voidCrystals || 0
            )} 🌌, ${fmtNum(lost.gold || 0)} 💰, ${fmtNum(lost.timeShards || 0)} 🌀</strong>!</p>
          </div>
        `;
      }

      return `
        <div class="vt-launch-wrap">
          ${resultBanner}
          <section class="glass vt-launch-card">
            <div class="vt-ship-showcase">
              <div class="vt-ship-orbit"></div>
              <div class="vt-ship-big-icon">${stats.shipDef.icon}</div>
              <div>
                <div class="vt-ship-tag">PHI THUYỀN XUẤT KÍCH</div>
                <h3>${escapeHtml(stats.shipDef.name)}</h3>
                <div class="vt-ship-sub">${escapeHtml(stats.shipDef.badge)}</div>
              </div>
            </div>

            <div class="vt-launch-stats">
              <div class="vt-stat-box"><span>🛡️ Vỏ Giáp</span><strong>${stats.maxHp} HP</strong></div>
              <div class="vt-stat-box"><span>⚡ Pháo</span><strong>${stats.atk} ST</strong></div>
              <div class="vt-stat-box"><span>💨 Lẩn Tránh</span><strong>${Math.round(stats.evadeChance * 100)}%</strong></div>
              <div class="vt-stat-box"><span>📡 Hệ Số Quà</span><strong>x${stats.lootMultiplier}</strong></div>
              <div class="vt-stat-box"><span>🕳️ Kỷ Lục Sâu</span><strong>Tầng ${prof.maxDepth || 0}</strong></div>
              <div class="vt-stat-box"><span>⚔️ PvP Thắng</span><strong>${prof.pvpRaidsWon || 0}</strong></div>
            </div>

            <div class="vt-launch-tips">
              💡 <strong>Luật Extraction:</strong> Càng nhảy xuống tầng sâu, hệ số quà càng tăng (<code>x1.0 → x4.5+</code>), nhưng Hải Tặc & tàu PvP cũng mạnh hơn! Hãy bấm <strong>Rút Lui Qua Cổng Không Gian</strong> đúng lúc — nếu Vỏ Giáp về 0 sẽ <strong>Nổ Tàu mất trắng toàn bộ khoang hàng</strong>!
            </div>

            <div class="vt-launch-actions">
              <button id="vt-btn-start" type="button" class="btn vt-start-btn" ${this.busy ? 'disabled' : ''}>
                🚀 Khởi Hành Vào Hố Đen
              </button>
              <button id="vt-btn-harvest" type="button" class="btn btn-ghost vt-harvest-btn" ${
                hLeft > 0 || this.busy ? 'disabled' : ''
              }>
                ${hLeft > 0 ? `🌌 Quét Vành Đai (${hLeft}s)` : '🌌 Quét Vành Đai Nhanh'}
              </button>
            </div>
          </section>
        </div>
      `;
    }

    // 2. ĐANG TRONG CHUYẾN THÁM HIỂM (ACTIVE RUN COCKPIT)
    const hpPct = Math.max(0, Math.min(100, Math.round((run.hp / Math.max(1, run.maxHp)) * 100)));
    const lowHp = hpPct <= 30;
    const depthMult = getDepthMultiplier(run.depth);
    const cargo = run.cargo || { voidCrystals: 0, gold: 0, timeShards: 0 };
    const pending = run.pendingEncounter;

    return `
      <div class="vt-cockpit-layout">
        <section class="glass vt-cockpit-main ${this.cockpitAnimClass}">
          <div class="vt-cockpit-head">
            <div class="vt-depth-badge">
              <span>🕳️ HỐ ĐEN TẦNG <strong>${run.depth}</strong></span>
              <span class="vt-mult-pill">✨ Hệ số quà x${depthMult}</span>
            </div>
            <div class="vt-ship-mini">${stats.shipDef.icon} ${escapeHtml(stats.shipDef.name)}</div>
          </div>

          <div class="vt-hull-bar-wrap ${lowHp ? 'danger' : ''}">
            <div class="vt-hull-label">
              <span>${lowHp ? '🚨 CẢNH BÁO VỎ GIÁP NGUY KỊCH!' : '🛡️ Vỏ Giáp Phi Thuyền'}</span>
              <strong>${run.hp} / ${run.maxHp} HP (${hpPct}%)</strong>
            </div>
            <div class="vt-hull-track">
              <div class="vt-hull-fill ${lowHp ? 'danger' : ''}" style="width:${hpPct}%"></div>
            </div>
          </div>

          <div class="vt-cargo-box">
            <div class="vt-cargo-title">📦 KHOANG HÀNG TẠM (CHƯA BẢO TOÀN — NỔ TÀU SẼ MẤT TRẮNG!)</div>
            <div class="vt-cargo-pills">
              <span class="vt-cargo-item crystal">🌌 <strong>${fmtNum(cargo.voidCrystals)}</strong> Tinh Thể</span>
              <span class="vt-cargo-item gold">💰 <strong>${fmtNum(cargo.gold)}</strong> Vàng</span>
              <span class="vt-cargo-item shard">🌀 <strong>${fmtNum(cargo.timeShards)}</strong> Mảnh Thời Không</span>
            </div>
          </div>

          ${
            pending
              ? `
            <div class="vt-encounter-box">
              <div class="vt-enc-head">${escapeHtml(pending.title)}</div>
              <p class="vt-enc-desc">${escapeHtml(pending.desc)}</p>
              ${
                pending.rival
                  ? `<div class="vt-rival-strip">
                      <span>${pending.rival.shipIcon} ${escapeHtml(pending.rival.shipName)}</span>
                      <span>🛡️ ~${pending.rival.hp} HP</span>
                      <span>⚡ ~${pending.rival.atk} Pháo</span>
                      <span>${pending.rival.isRealPlayer ? '👤 Người Chơi Thật' : '🤖 Cao Thủ Hố Đen'}</span>
                    </div>`
                  : ''
              }
              <div class="vt-enc-actions">
                ${(pending.decisions || [])
                  .map(
                    (d) => `
                  <button type="button" class="btn vt-dec-btn ${d.style || 'gold'}" data-decision="${d.id}" ${
                      this.busy ? 'disabled' : ''
                    }>
                    <strong>${escapeHtml(d.label)}</strong>
                    <small>${escapeHtml(d.desc)}</small>
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
              : `
            <div class="vt-radar-heading">📡 RADAR LƯỢNG TỬ — CHỌN 1 TÍN HIỆU ĐỂ NHẢY TẦNG ${run.depth + 1}</div>
            <div class="vt-radar-grid">
              ${(run.choices || [])
                .map(
                  (c) => `
                <button type="button" class="vt-radar-card risk-${c.riskLevel}" data-choice="${c.index}" ${
                    this.busy ? 'disabled' : ''
                  }>
                  <div class="vt-rc-top">
                    <span class="vt-rc-icon">${c.icon}</span>
                    <span class="vt-rc-risk risk-${c.riskLevel}">${escapeHtml(c.riskLabel)}</span>
                  </div>
                  <strong class="vt-rc-name">${escapeHtml(c.name)}</strong>
                  <p class="vt-rc-desc">${escapeHtml(c.subtitle)}</p>
                  <div class="vt-rc-foot">Dự kiến: <strong>${escapeHtml(c.estCrystals)}</strong></div>
                </button>
              `
                )
                .join('')}
            </div>
          `
          }

          <button id="vt-btn-extract" type="button" class="btn vt-extract-btn" ${this.busy ? 'disabled' : ''}>
            🌀 Rút Lui Qua Cổng Không Gian (Bảo Toàn ${fmtNum(cargo.voidCrystals)} 🌌${
      cargo.gold > 0 ? ` + ${fmtNum(cargo.gold)} 💰` : ''
    }${cargo.timeShards > 0 ? ` + ${fmtNum(cargo.timeShards)} 🌀` : ''})
          </button>
        </section>

        <aside class="vt-cockpit-side">
          ${
            this.lastCombatLog.length > 0
              ? `
            <section class="glass vt-log-card combat">
              <h4>⚡ Diễn Biến Giao Tranh Vừa Rồi</h4>
              <div class="vt-log-list">
                ${this.lastCombatLog.map((line) => `<div class="vt-log-line">${escapeHtml(line)}</div>`).join('')}
              </div>
            </section>
          `
              : ''
          }
          <section class="glass vt-log-card">
            <h4>📜 Nhật Ký Hành Trình Hố Đen</h4>
            <div class="vt-log-list">
              ${(run.logs || [])
                .map((line) => `<div class="vt-log-line">${escapeHtml(line)}</div>`)
                .join('')}
            </div>
          </section>
        </aside>
      </div>
    `;
  }

  renderHangarTab(prof, stats, crystals) {
    const inRun = Boolean(prof.activeRun);
    const unlocked = new Set(prof.unlockedShips || ['scout_nebula']);
    const upgrades = prof.shipUpgrades || { hull: 1, cannon: 1, thruster: 1, scanner: 1 };
    const costs = this.state.upgradeCosts || {
      hull: getVutruUpgradeCost('hull', upgrades.hull),
      cannon: getVutruUpgradeCost('cannon', upgrades.cannon),
      thruster: getVutruUpgradeCost('thruster', upgrades.thruster),
      scanner: getVutruUpgradeCost('scanner', upgrades.scanner),
    };

    return `
      <div class="vt-hangar-wrap">
        ${
          inRun
            ? '<div class="vt-warn-strip">⚠️ Phi thuyền đang ở trong Hố Đen — Bạn vẫn có thể nâng cấp Module nhưng cần Rút Lui trước khi đổi mẫu tàu!</div>'
            : ''
        }

        <h4 class="vt-sec-title">🛸 Đội Tàu Không Gian (3 Mẫu Phi Thuyền)</h4>
        <div class="vt-ships-grid">
          ${VUTRU_SHIP_LIST.map((s) => {
            const isOwned = unlocked.has(s.id);
            const isSelected = prof.selectedShip === s.id;
            const canBuy = !isOwned && crystals >= s.unlockCost;
            return `
            <div class="glass vt-ship-card ${isSelected ? 'active' : ''}" style="--ship-color:${s.color}">
              <div class="vt-sc-head">
                <span class="vt-sc-icon">${s.icon}</span>
                <div>
                  <strong>${escapeHtml(s.name)}</strong>
                  <div class="vt-sc-badge">${escapeHtml(s.badge)}</div>
                </div>
              </div>
              <p class="vt-sc-desc">${escapeHtml(s.desc)}</p>
              <div class="vt-sc-stats">
                <span>🛡️ Giáp nền: <strong>${s.baseHp}</strong></span>
                <span>⚡ Pháo nền: <strong>${s.baseAtk}</strong></span>
              </div>
              ${
                isSelected
                  ? '<button type="button" class="btn btn-ghost" disabled>✅ Đang Điều Khiển</button>'
                  : isOwned
                  ? `<button type="button" class="btn btn-gold vt-ship-select" data-ship="${s.id}" ${
                      inRun || this.busy ? 'disabled' : ''
                    }>🚀 Chọn Phi Thuyền</button>`
                  : `<button type="button" class="btn ${canBuy ? 'btn-gold' : 'btn-ghost'} vt-ship-unlock" data-ship="${
                      s.id
                    }" ${!canBuy || this.busy ? 'disabled' : ''}>🔓 Mở Khóa (${fmtNum(s.unlockCost)} 🌌)</button>`
              }
            </div>
          `;
          }).join('')}
        </div>

        <h4 class="vt-sec-title">🔧 Nâng Cấp 4 Module Phi Thuyền (Tối đa Lv.${MAX_VUTRU_UPGRADE_LEVEL})</h4>
        <div class="vt-upgrades-grid">
          ${VUTRU_UPGRADE_LIST.map((u) => {
            const lv = upgrades[u.key] || 1;
            const isMax = lv >= u.maxLevel;
            const cost = costs[u.key] || 0;
            const canAfford = !isMax && crystals >= cost;
            return `
            <div class="glass vt-upg-card">
              <div class="vt-sc-head">
                <span class="vt-upg-icon">${u.icon}</span>
                <div>
                  <strong>${escapeHtml(u.name)}</strong>
                  <div class="vt-sc-badge">Cấp ${lv} / ${u.maxLevel}</div>
                </div>
              </div>
              <p class="vt-sc-desc">${escapeHtml(u.desc)}</p>
              <div class="vt-prog-bar"><div style="width:${Math.round((lv / u.maxLevel) * 100)}%"></div></div>
              <button type="button" class="btn ${canAfford ? 'btn-gold' : 'btn-ghost'} vt-mod-upg" data-upg="${u.key}" ${
              isMax || !canAfford || this.busy ? 'disabled' : ''
            }>
                ${isMax ? '👑 Tối Đa' : `🌌 Nâng Cấp (${fmtNum(cost)} 🌌)`}
              </button>
            </div>
          `;
          }).join('')}
        </div>
      </div>
    `;
  }

  renderLeaderboardTab() {
    return `
      <section class="glass vt-lb-card">
        <h4>🏆 Bảng Thiên Hà — Top 30 Nhà Thám Hiểm Hố Đen</h4>
        ${
          this.lbEntries.length === 0
            ? '<div class="tt-empty-mini">Chưa có nhà thám hiểm nào ghi danh hoặc đang tải...</div>'
            : `<div class="vt-lb-list">
                ${this.lbEntries
                  .map(
                    (e) => `
                  <div class="vt-lb-row ${e.playerId === this.myPlayerId ? 'me' : ''}">
                    <span class="vt-lb-rank">#${e.rank}</span>
                    <div class="vt-lb-info">
                      <strong>${e.shipIcon} ${escapeHtml(e.displayName)} <small>(${escapeHtml(e.shipName)})</small></strong>
                      <small>🕳️ Sâu nhất: Tầng ${e.maxDepth} • ⚔️ PvP thắng: ${e.pvpRaidsWon} • 🚀 LC ${fmtNum(
                      e.shipPower
                    )}</small>
                    </div>
                    <strong class="vt-lb-val">${fmtNum(e.totalExtracted)} 🌌</strong>
                  </div>
                `
                  )
                  .join('')}
              </div>`
        }
      </section>
    `;
  }

  bindEvents() {
    this.mountEl.querySelectorAll('.vt-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.tab;
        if (!next || next === this.activeTab) return;
        audioManager.play('click');
        this.activeTab = next;
        this.cockpitAnimClass = '';
        this.render();
        if (next === 'leaderboard') {
          this.loadLeaderboard();
        }
      });
    });

    this.mountEl.querySelector('#vt-btn-start')?.addEventListener('click', () => this.handleStartExpedition());
    this.mountEl.querySelector('#vt-btn-harvest')?.addEventListener('click', () => this.handleQuickHarvest());
    this.mountEl.querySelector('#vt-btn-extract')?.addEventListener('click', () => this.handleExtract());

    this.mountEl.querySelectorAll('.vt-radar-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handleChooseNode({ choiceIndex: Number(btn.dataset.choice) });
      });
    });

    this.mountEl.querySelectorAll('.vt-dec-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handleChooseNode({ decision: btn.dataset.decision });
      });
    });

    this.mountEl.querySelectorAll('.vt-ship-select').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.handleShipAction({ action: 'select', shipId: btn.dataset.ship })
      );
    });

    this.mountEl.querySelectorAll('.vt-ship-unlock').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.handleShipAction({ action: 'unlock', shipId: btn.dataset.ship })
      );
    });

    this.mountEl.querySelectorAll('.vt-mod-upg').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.handleShipAction({ action: 'upgrade', upgradeKey: btn.dataset.upg })
      );
    });

    this.mountEl.querySelector('#vt-dev-crystals')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevAddCrystals?.(500);
      if (res?.ok) {
        audioManager.play('realm_harvest');
        if (res.multiverse) {
          this.state.multiverse = res.multiverse;
          this.mvProfile = res.multiverse;
        }
        this.setMessage(res.message, false);
        this.render();
      }
    });
  }
}
