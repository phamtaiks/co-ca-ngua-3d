import {
  calculateMechaStats,
  getMechaUpgradeCost,
  getTechUpgradeCost,
  MAX_MECHA_LEVEL,
  MAX_TECH_LEVEL,
  MECHA_CHASSIS,
  MECHA_CHASSIS_LIST,
  MECHA_WEAPON_LIST,
  MECHA_WEAPONS,
  ROBOT_TECH_LIST,
} from '../../../shared/robotWar.js';
import { HARVEST_COOLDOWN_SECONDS } from '../../../shared/multiverse.js';
import { audioManager } from '../core/audioManager.js';
import { RobotBattleView } from './RobotBattleView.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatShieldMins(ms) {
  const sec = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Giao diện 4 Tab Sci-Fi Hologram của Robot Giới bên trong RealmViewUI:
 * 1. Bản Đồ Chiến Tranh (10 Quốc Gia hologram tương tác + Thuế thụ động + Quét công nghệ)
 * 2. Xưởng Chiến Cơ (3 Bệ phóng Mecha, mở khóa Phantom-EMP / Titan-Omega, gắn Vũ Khí, nâng cấp)
 * 3. Nghiên Cứu Công Nghệ (5 Nhánh Tech Tree Lv 1→10)
 * 4. Bảng Tư Lệnh (Top 30 Chiến Tranh Thế Giới)
 */
export class RobotRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;
    this.activeTab = 'map'; // 'map' | 'hangar' | 'tech' | 'leaderboard'
    this.isLoggedIn = false;
    this.myPlayerId = null;
    this.mvProfile = null;
    this.state = null; // { profile, squadPower, totalTechLevel, territories, passiveIncome, energyCores, timeShards }
    this.selectedTerritoryId = 'sea_base';
    this.lbEntries = [];
    this.busy = false;
    this.statusMsg = '';
    this.statusIsErr = false;
    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';

    this.battleView = new RobotBattleView({
      onClose: () => this.render(),
    });
  }

  setContext({ isLoggedIn, myPlayerId, mvProfile }) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (myPlayerId !== undefined) this.myPlayerId = myPlayerId;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
    if (this.state && mvProfile) {
      this.state.energyCores = mvProfile.energyCores ?? this.state.energyCores;
      this.state.timeShards = mvProfile.timeShards ?? this.state.timeShards;
    }
  }

  applyRealtimeTerritories(territories = []) {
    if (!this.state || !Array.isArray(territories)) return;
    this.state.territories = territories;
    if (this.activeTab === 'map') this.render();
  }

  setMessage(text, isError = false) {
    this.statusMsg = text || '';
    this.statusIsErr = Boolean(isError);
  }

  async openAndLoad() {
    this.setMessage('');
    this.render();
    if (this.isLoggedIn) {
      const res = await this.handlers.onFetchState?.();
      if (res?.ok) {
        this.state = res;
        this.render();
      }
    }
  }

  destroyActiveBattle() {
    this.battleView.close();
  }

  getHarvestCooldownLeft() {
    const lastAt = Number(this.mvProfile?.lastHarvestMap?.robot) || 0;
    if (!lastAt) return 0;
    const elapsed = Math.floor((Date.now() - lastAt) / 1000);
    return Math.max(0, HARVEST_COOLDOWN_SECONDS - elapsed);
  }

  render() {
    if (!this.mountEl) return;

    if (!this.isLoggedIn) {
      this.mountEl.innerHTML = `
        <div class="glass tt-guest-panel" style="border-color:rgba(56,189,248,0.6);">
          <h3 style="color:#38bdf8;">🤖 Robot Giới — Chiến Tranh Thế Giới & Xưởng Mecha</h3>
          <p>Đăng nhập để nhận ngay <strong>Biệt Đội 3 Chiến Cơ Mecha</strong>, nghiên cứu 5 nhánh công nghệ Sci-Fi & xuất quân đánh chiếm 10 Quốc Gia toàn cầu!</p>
          <button id="rb-btn-login" type="button" class="btn btn-gold">🔑 Đăng nhập / Đăng ký ngay</button>
        </div>
      `;
      this.mountEl.querySelector('#rb-btn-login')?.addEventListener('click', () => {
        this.handlers.onRequireLogin?.();
      });
      return;
    }

    if (!this.state) {
      this.mountEl.innerHTML = `<div class="glass tt-guest-panel">⏳ Đang kết nối vệ tinh Bản Đồ Chiến Tranh...</div>`;
      return;
    }

    const tabs = [
      { id: 'map', label: '🌍 Bản Đồ Chiến Tranh' },
      { id: 'hangar', label: '🔧 Xưởng Chiến Cơ' },
      { id: 'tech', label: '🧬 Nghiên Cứu Công Nghệ' },
      { id: 'leaderboard', label: '🏆 Bảng Tư Lệnh' },
    ];

    const devBtn = this.isDevMode
      ? `<button id="rb-btn-dev-cores" type="button" class="btn btn-bot" style="padding:6px 11px; font-size:11.5px;">⚡ +500 Lõi Năng Lượng</button>`
      : '';

    this.mountEl.innerHTML = `
      <div class="tt-main-wrap rb-main-wrap">
        <div class="tt-tabs-bar">
          <div class="tt-tabs-left">
            ${tabs
              .map(
                (t) =>
                  `<button type="button" class="tt-tab-btn rb-tab-btn ${
                    this.activeTab === t.id ? 'active' : ''
                  }" data-rb-tab="${t.id}">${t.label}</button>`
              )
              .join('')}
          </div>
          ${devBtn}
        </div>

        <div id="rb-tab-content" class="tt-tab-content"></div>
        <div id="rb-status-line" class="shop-status-msg ${this.statusIsErr ? 'err' : 'ok'}">${escapeHtml(
      this.statusMsg
    )}</div>
      </div>
    `;

    this.mountEl.querySelectorAll('[data-rb-tab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.activeTab = btn.dataset.rbTab;
        this.setMessage('');
        if (this.activeTab === 'leaderboard') {
          const lb = await this.handlers.onFetchLeaderboard?.();
          if (lb?.ok) this.lbEntries = lb.entries || [];
        }
        this.render();
      });
    });

    this.mountEl.querySelector('#rb-btn-dev-cores')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevAddCores?.(500);
      if (res?.ok) {
        this.state = res;
        audioManager.play('realm_harvest');
        this.setMessage('⚡ [DEV] Đã cộng +500 Lõi Năng Lượng!', false);
        this.render();
      }
    });

    const content = this.mountEl.querySelector('#rb-tab-content');
    if (this.activeTab === 'map') this.renderMapTab(content);
    else if (this.activeTab === 'hangar') this.renderHangarTab(content);
    else if (this.activeTab === 'tech') this.renderTechTab(content);
    else this.renderLeaderboardTab(content);
  }

  renderMapTab(container) {
    const { territories = [], passiveIncome, squadPower, profile } = this.state;
    const selected = territories.find((t) => t.id === this.selectedTerritoryId) || territories[0];
    if (selected) this.selectedTerritoryId = selected.id;
    const cdLeft = this.getHarvestCooldownLeft();

    const isMine = Boolean(selected?.ownerPlayerId && selected.ownerPlayerId === this.myPlayerId);
    const isShielded = Boolean(selected?.ownerPlayerId && selected.shieldRemainingMs > 0);

    const byId = new Map(territories.map((t) => [t.id, t]));
    const tacticalRoutes = [
      ['usa_fortress', 'south_america'],
      ['usa_fortress', 'eu_union'],
      ['usa_fortress', 'nordic_emp'],
      ['south_america', 'core_capital'],
      ['nordic_emp', 'eu_union'],
      ['eu_union', 'middle_east'],
      ['eu_union', 'core_capital'],
      ['middle_east', 'core_capital'],
      ['middle_east', 'sea_base'],
      ['middle_east', 'korea_cyber'],
      ['core_capital', 'sea_base'],
      ['sea_base', 'korea_cyber'],
      ['sea_base', 'australia_missile'],
      ['korea_cyber', 'japan_mecha'],
      ['japan_mecha', 'australia_missile'],
    ];

    const linksSvgHtml = tacticalRoutes
      .map(([aId, bId]) => {
        const a = byId.get(aId);
        const b = byId.get(bId);
        if (!a || !b) return '';
        const isActive = selected && (selected.id === aId || selected.id === bId);
        return `<line class="rb-tactical-link ${isActive ? 'active' : ''}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" />`;
      })
      .join('');

    const nodesHtml = territories
      .map((t) => {
        const mine = Boolean(t.ownerPlayerId && t.ownerPlayerId === this.myPlayerId);
        const otherPlayer = Boolean(t.ownerPlayerId && !mine);
        const cls = mine ? 'owner-mine' : otherPlayer ? 'owner-enemy' : 'owner-ai';
        const active = selected?.id === t.id ? 'selected' : '';
        const shielded = t.ownerPlayerId && t.shieldRemainingMs > 0;
        const labelPos = [
          t.id === 'korea_cyber' ? 'label-top' : '',
          t.x >= 75 ? 'edge-right' : '',
          t.y <= 22 ? 'edge-top' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return `
          <button type="button" class="rb-map-node ${cls} ${active} ${t.isCapital ? 'is-capital' : ''} ${labelPos}"
            data-tid="${t.id}" style="left:${t.x}%; top:${t.y}%;"
            title="${escapeHtml(t.name)} • Chủ: ${escapeHtml(t.ownerName)} • LC: ${t.defensePower}">
            <span class="rb-node-dot"><span class="rb-node-pulse"></span>${t.icon}</span>
            <span class="rb-node-label">${escapeHtml(t.shortName)}${shielded ? ' 🛡️' : ''}</span>
            <span class="rb-node-tooltip">${escapeHtml(t.name)} • ⚡${Number(t.defensePower || 0).toLocaleString('vi-VN')}</span>
          </button>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="rb-top-metrics">
        <div class="rb-metric-pill">🌍 Đang kiểm soát: <strong style="color:#34d399;">${passiveIncome?.ownedCount || 0}/10 Quốc gia</strong></div>
        <div class="rb-metric-pill">⚡ Sản lượng: <strong style="color:#38bdf8;">+${passiveIncome?.effectivePerHour || 0} Lõi/giờ</strong></div>
        <div class="rb-metric-pill">🤖 Lực Chiến: <strong style="color:#fde047;">${Number(squadPower || 0).toLocaleString('vi-VN')}</strong></div>
        <div class="rb-metric-pill">🏆 Chiến Công: <strong style="color:#c084fc;">${profile?.warScore || 0}</strong></div>
        <div style="display:flex; gap:6px; margin-left:auto; flex-wrap:wrap;">
          <button id="rb-btn-claim-tax" type="button" class="btn btn-gold" style="padding:6px 12px; font-size:12px;" ${
            this.busy || (passiveIncome?.pendingCores || 0) <= 0 ? 'disabled' : ''
          }>
            ⚡ Thu Thuế (+${passiveIncome?.pendingCores || 0} Lõi)
          </button>
          <button id="rb-btn-quick-scan" type="button" class="btn btn-primary" style="padding:6px 11px; font-size:12px;" ${
            this.busy || cdLeft > 0 ? 'disabled' : ''
          }>
            ${cdLeft > 0 ? `⏳ Quét ${cdLeft}s` : '🤖 Quét Công Nghệ'}
          </button>
        </div>
      </div>

      <div class="rb-map-layout">
        <div class="glass rb-holo-map-wrap">
          <img class="rb-world-map-img" src="/realms/robot_world_map.png" alt="Bản Đồ Chiến Tranh Toàn Cầu" draggable="false" />
          <div class="rb-map-scanlines"></div>
          <svg class="rb-world-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <pattern id="rbRadarGrid" width="10" height="10" patternUnits="userSpaceOnUse">
                <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(56,189,248,0.12)" stroke-width="0.16" />
              </pattern>
            </defs>
            <rect width="100" height="100" fill="url(#rbRadarGrid)" />
            ${linksSvgHtml}
          </svg>
          <div class="rb-radar-sweep"></div>
          ${nodesHtml}
          <div class="rb-map-legend">
            <span><i class="dot mine"></i> Của bạn</span>
            <span><i class="dot enemy"></i> Người chơi khác</span>
            <span><i class="dot ai"></i> Quân AI</span>
          </div>
        </div>

        ${
          selected
            ? `
              <div class="glass rb-territory-panel ${selected.isCapital ? 'is-capital' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <span class="rb-tier-tag">${selected.icon} ${selected.tier}</span>
                  <span style="font-size:11px; color:#38bdf8; font-weight:800;">+${selected.coresPerHour} ⚡/giờ</span>
                </div>
                <h3 style="font-size:17px; color:#f8fafc;">${escapeHtml(selected.name)}</h3>
                <div class="rb-ter-stats">
                  <div><span>Chủ sở hữu</span><strong style="color:${isMine ? '#34d399' : selected.ownerPlayerId ? '#fb7185' : '#7dd3fc'};">${escapeHtml(selected.ownerName)}</strong></div>
                  <div><span>Lực chiến phòng thủ</span><strong style="color:#fde047;">⚡ ${selected.defensePower.toLocaleString('vi-VN')}</strong></div>
                  <div><span>Thưởng đánh chiếm</span><strong style="color:#38bdf8;">+${selected.captureCores} ⚡ • +${selected.warPoints} 🏆 • +${selected.captureShards} 🌀</strong></div>
                  ${
                    isShielded
                      ? `<div><span>Khiên bảo vệ</span><strong style="color:#6ee7b7;">🛡️ Còn ${formatShieldMins(selected.shieldRemainingMs)}</strong></div>`
                      : ''
                  }
                </div>
                <button id="rb-btn-attack" type="button" class="btn ${isMine ? 'btn-ghost' : 'btn-gold'} tt-big-act" ${
                  this.busy || isMine || isShielded ? 'disabled' : ''
                }>
                  ${
                    isMine
                      ? '✓ Đang thuộc quyền kiểm soát của bạn'
                      : isShielded
                        ? `🛡️ Đang có Khiên Bảo Vệ (${formatShieldMins(selected.shieldRemainingMs)})`
                        : this.busy
                          ? '⏳ Đang xuất quân...'
                          : '🚀 Xuất Quân Đánh Chiếm'
                  }
                </button>
              </div>
            `
            : ''
        }
      </div>
    `;

    container.querySelectorAll('.rb-map-node').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTerritoryId = btn.dataset.tid;
        this.setMessage('');
        this.render();
      });
    });

    container.querySelector('#rb-btn-claim-tax')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      this.render();
      const res = await this.handlers.onClaimIncome?.();
      this.busy = false;
      if (res?.ok) {
        this.state = res;
        audioManager.play('realm_harvest');
        this.setMessage(res.message || 'Thu hoạch thuế thành công!', false);
      } else {
        this.setMessage(res?.error || 'Chưa có thuế để thu.', true);
      }
      this.render();
    });

    container.querySelector('#rb-btn-quick-scan')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      this.render();
      const res = await this.handlers.onQuickHarvest?.();
      this.busy = false;
      if (res?.ok) {
        audioManager.play('realm_harvest');
        this.setMessage(res.message || `⚡ +${res.amount} Lõi Năng Lượng!`, false);
        const fresh = await this.handlers.onFetchState?.();
        if (fresh?.ok) this.state = fresh;
      } else {
        this.setMessage(res?.error || 'Đang hồi chiêu.', true);
      }
      this.render();
    });

    container.querySelector('#rb-btn-attack')?.addEventListener('click', async () => {
      if (this.busy || !selected) return;
      this.busy = true;
      this.setMessage('');
      this.render();
      const res = await this.handlers.onAttackTerritory?.(selected.id, this.isDevMode);
      this.busy = false;
      if (!res?.ok) {
        this.setMessage(res?.error || 'Không thể tấn công cứ điểm này.', true);
        this.render();
        return;
      }
      this.state = res;
      this.render();
      await this.battleView.play(res);
    });
  }

  renderHangarTab(container) {
    const { profile, squadPower, totalTechLevel, energyCores } = this.state;
    const unlockedSet = new Set(profile.unlockedChassis || ['aegis_01', 'valkyrie_x']);

    // Khối mở khóa khung Chiến Cơ cao cấp (Phantom-EMP & Titan-Omega)
    const unlockCardsHtml = MECHA_CHASSIS_LIST.filter((c) => c.unlockCost > 0)
      .map((c) => {
        const unlocked = unlockedSet.has(c.id);
        const techOk = totalTechLevel >= (c.minTotalTech || 0);
        const canBuy = !unlocked && techOk && energyCores >= c.unlockCost && !this.busy;
        return `
          <div class="rb-unlock-card" style="border-color:${c.colorHex}77;">
            <div>
              <strong style="color:${c.colorHex};">${c.icon} ${c.name}</strong>
              <span style="font-size:11px; color:#94a3b8; margin-left:6px;">${c.role}</span>
              <div style="font-size:11px; color:#cbd5e1; margin-top:2px;">${c.desc}</div>
            </div>
            ${
              unlocked
                ? `<span class="tt-rw-pill" style="color:#4ade80;">✓ Đã mở khóa</span>`
                : `<button type="button" class="btn btn-gold rb-btn-unlock-ch" data-ch="${c.id}" ${
                    canBuy ? '' : 'disabled'
                  } style="white-space:nowrap; font-size:11.5px; padding:6px 10px;">
                    ${
                      !techOk
                        ? `🔒 Cần Tổng Tech ≥ ${c.minTotalTech} (${totalTechLevel}/${c.minTotalTech})`
                        : `🔓 Chế tạo (${c.unlockCost} ⚡)`
                    }
                  </button>`
            }
          </div>
        `;
      })
      .join('');

    const baysHtml = (profile.mechaBay || [])
      .map((slot, idx) => {
        const calc = calculateMechaStats(slot, profile.techLevels);
        const upCost = getMechaUpgradeCost(slot.level);
        return `
          <div class="glass rb-bay-card" style="border-color:${calc.chassis.colorHex}88;">
            <div class="rb-bay-head" style="background:${calc.chassis.gradient};">
              <div>
                <span class="rb-bay-idx">BỆ PHÓNG #${idx + 1}</span>
                <h4>${calc.chassis.icon} ${calc.chassis.name}</h4>
                <div style="font-size:11px; color:#cbd5e1;">Lv.${slot.level}/${MAX_MECHA_LEVEL} • ⚡ LC: <strong style="color:#fde047;">${calc.power.toLocaleString('vi-VN')}</strong></div>
              </div>
              <span style="font-size:32px;">${calc.weapon.icon}</span>
            </div>

            <div class="tt-stats-grid">
              <div class="tt-stat-box"><span>❤️ HP</span><strong>${calc.maxHp}</strong></div>
              <div class="tt-stat-box"><span>⚔️ ATK</span><strong>${calc.atk}</strong></div>
              <div class="tt-stat-box"><span>🛡️ Giáp</span><strong>${calc.armor}</strong></div>
              <div class="tt-stat-box"><span>💨 Tốc</span><strong>${calc.spd}</strong></div>
            </div>

            <div class="rb-select-group">
              <label>Khung Chiến Cơ</label>
              <select class="text-input rb-sel-chassis" data-slot="${idx}">
                ${MECHA_CHASSIS_LIST.filter((c) => unlockedSet.has(c.id))
                  .map(
                    (c) =>
                      `<option value="${c.id}" ${c.id === slot.chassisId ? 'selected' : ''}>${c.icon} ${c.name} (${c.role})</option>`
                  )
                  .join('')}
              </select>
            </div>

            <div class="rb-select-group">
              <label>Module Vũ Khí</label>
              <select class="text-input rb-sel-weapon" data-slot="${idx}">
                ${MECHA_WEAPON_LIST.map(
                  (w) =>
                    `<option value="${w.id}" ${w.id === slot.weaponId ? 'selected' : ''}>${w.icon} ${w.name}</option>`
                ).join('')}
              </select>
              <div style="font-size:10.5px; color:#94a3b8; margin-top:2px;">${calc.weapon.desc}</div>
            </div>

            <button type="button" class="btn btn-gold rb-btn-up-mecha" data-slot="${idx}" ${
              !upCost || energyCores < upCost || this.busy ? 'disabled' : ''
            } style="width:100%; font-size:12px; padding:8px;">
              ${upCost ? `⬆️ Nâng Cấp Lv.${slot.level + 1} (${upCost} ⚡)` : '✓ Đạt Max Lv.30'}
            </button>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="tt-panel-head" style="margin-bottom:8px;">
        <div>
          <strong style="color:#38bdf8;">🔧 Xưởng Chế Tạo & Lắp Ráp 3 Chiến Cơ Mecha</strong>
          <div style="font-size:11.5px; color:#94a3b8;">Tổng cấp Công Nghệ: <strong>${totalTechLevel}</strong> • Lõi Năng Lượng: <strong style="color:#38bdf8;">⚡ ${energyCores}</strong></div>
        </div>
        <span class="tt-power-pill">🤖 Tổng Lực Chiến: ${Number(squadPower || 0).toLocaleString('vi-VN')}</span>
      </div>
      <div class="rb-unlock-row">${unlockCardsHtml}</div>
      <div class="rb-bays-grid">${baysHtml}</div>
    `;

    container.querySelectorAll('.rb-btn-unlock-ch').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.busy) return;
        this.busy = true;
        this.render();
        const res = await this.handlers.onManageMecha?.({
          action: 'unlock_chassis',
          chassisId: btn.dataset.ch,
        });
        this.busy = false;
        if (res?.ok) {
          this.state = res;
          audioManager.play('victory');
          this.setMessage(res.message, false);
        } else {
          this.setMessage(res?.error || 'Không mở khóa được.', true);
        }
        this.render();
      });
    });

    const handleEquipChange = async (slotIndex) => {
      const chSel = container.querySelector(`.rb-sel-chassis[data-slot="${slotIndex}"]`);
      const wpSel = container.querySelector(`.rb-sel-weapon[data-slot="${slotIndex}"]`);
      const res = await this.handlers.onManageMecha?.({
        action: 'equip',
        slotIndex,
        chassisId: chSel?.value,
        weaponId: wpSel?.value,
      });
      if (res?.ok) {
        this.state = res;
        audioManager.play('notify');
        this.setMessage(res.message, false);
      } else {
        this.setMessage(res?.error || 'Lỗi lắp ráp.', true);
      }
      this.render();
    };

    container.querySelectorAll('.rb-sel-chassis, .rb-sel-weapon').forEach((sel) => {
      sel.addEventListener('change', () => handleEquipChange(Number(sel.dataset.slot)));
    });

    container.querySelectorAll('.rb-btn-up-mecha').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.busy) return;
        this.busy = true;
        this.render();
        const res = await this.handlers.onManageMecha?.({
          action: 'upgrade',
          slotIndex: Number(btn.dataset.slot),
        });
        this.busy = false;
        if (res?.ok) {
          this.state = res;
          audioManager.play('realm_harvest');
          this.setMessage(res.message, false);
        } else {
          this.setMessage(res?.error || 'Lỗi nâng cấp Mecha.', true);
        }
        this.render();
      });
    });
  }

  renderTechTab(container) {
    const { profile, totalTechLevel, energyCores } = this.state;

    const cardsHtml = ROBOT_TECH_LIST.map((t) => {
      const lv = profile.techLevels?.[t.id] || 1;
      const cost = getTechUpgradeCost(lv);
      const pct = Math.round((lv / MAX_TECH_LEVEL) * 100);
      const canUp = Boolean(cost && energyCores >= cost && !this.busy);
      return `
        <div class="glass rb-tech-card" style="border-color:${t.colorHex}66;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong style="color:${t.colorHex}; font-size:14.5px;">${t.icon} ${t.name}</strong>
            <span class="tt-rw-pill">Lv.${lv}/${MAX_TECH_LEVEL}</span>
          </div>
          <p style="font-size:11.5px; color:#cbd5e1; line-height:1.4;">${t.desc}</p>
          <div class="skill-lv-bar"><div class="skill-lv-bar-fill" style="width:${pct}%; background:${t.colorHex};"></div></div>
          <div style="font-size:11.5px; color:#e2e8f0;">
            Hiện tại: <strong style="color:${t.colorHex};">${t.statSummary(lv)}</strong>
            ${cost ? `<br/>Cấp tiếp: <strong style="color:#4ade80;">${t.statSummary(lv + 1)}</strong>` : ''}
          </div>
          <button type="button" class="btn ${canUp ? 'btn-gold' : 'btn-ghost'} rb-btn-research" data-tech="${t.id}" ${
            canUp ? '' : 'disabled'
          } style="width:100%; padding:8px; font-size:12px;">
            ${cost ? `🧬 Nghiên Cứu Lv.${lv + 1} (-${cost} ⚡)` : '✦ Đã đạt tối đa Lv.10'}
          </button>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="tt-panel-head" style="margin-bottom:8px;">
        <div>
          <strong style="color:#38bdf8;">🧬 Cây Nghiên Cứu Công Nghệ Toàn Đội</strong>
          <div style="font-size:11.5px; color:#94a3b8;">Tổng cấp Công Nghệ hiện tại: <strong style="color:#fde047;">${totalTechLevel}</strong> (đạt 12 để mở khóa Titan-Omega!)</div>
        </div>
        <span class="tt-power-pill">⚡ Hiện có: ${energyCores.toLocaleString('vi-VN')} Lõi</span>
      </div>
      <div class="rb-tech-grid">${cardsHtml}</div>
    `;

    container.querySelectorAll('.rb-btn-research').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.busy) return;
        this.busy = true;
        this.render();
        const res = await this.handlers.onResearchTech?.(btn.dataset.tech);
        this.busy = false;
        if (res?.ok) {
          this.state = res;
          audioManager.play('realm_harvest');
          this.setMessage(res.message, false);
        } else {
          this.setMessage(res?.error || 'Nghiên cứu thất bại.', true);
        }
        this.render();
      });
    });
  }

  renderLeaderboardTab(container) {
    const rowsHtml =
      this.lbEntries.length === 0
        ? `<div class="dm-empty">Chưa có Tổng Tư Lệnh nào ghi danh. Hãy chiếm cứ điểm đầu tiên trên Bản Đồ Chiến Tranh!</div>`
        : this.lbEntries
            .map((e) => {
              const medal = e.rank === 1 ? '🥇' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : `#${e.rank}`;
              return `
                <div class="tt-lb-row ${e.rank <= 3 ? `top-${e.rank}` : ''}">
                  <span class="tt-lb-pos">${medal}</span>
                  <div style="flex:1;">
                    <strong>${escapeHtml(e.displayName)}</strong>
                    <span style="font-size:11px; color:#94a3b8; margin-left:6px;">🌍 Đang giữ ${e.territoriesHeld} quốc gia • ${e.totalWins} thắng</span>
                  </div>
                  <strong style="color:#38bdf8;">🏆 ${e.warScore} Đ</strong>
                </div>
              `;
            })
            .join('');

    container.innerHTML = `
      <div class="glass tt-panel" style="border-color:rgba(56,189,248,0.45);">
        <div class="tt-panel-head">
          <strong style="color:#38bdf8;">🏆 Bảng Xếp Hạng Tổng Tư Lệnh Robot Giới (Top 30)</strong>
        </div>
        <div class="tt-lb-list">${rowsHtml}</div>
      </div>
    `;
  }
}
