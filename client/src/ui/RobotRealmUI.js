import {
  CYBER_MECHAS,
  CYBER_MODULE_LIST,
  CYBER_TACTICAL_SKILLS,
  DAILY_BOSS_SWEEP_LIMIT,
  getCyberMechaUpgradeCost,
  getCyberModuleUpgradeCost,
  getRobotStageConfig,
  MAX_ROBOT_ENERGY,
  MAX_ROBOT_MECHA_LEVEL,
  MAX_ROBOT_MODULE_LEVEL,
  ROBOT_MAPS,
  STAGES_PER_MAP,
  SWEEP_ENERGY_COST,
  UR_ASCENSION_COST,
} from '../../../shared/robotCampaign.js';
import {
  EQUIP_SLOTS,
  getUrIconForItem,
  getUrQuantumPassiveForSlot,
} from '../../../shared/bossItems.js';
import { authClient } from '../network/authClient.js';
import { audioManager } from '../core/audioManager.js';
import { RobotArena25D } from '../scene/RobotArena25D.js';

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

function fmtSecMMSS(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const r = String(s % 60).padStart(2, '0');
  return `${m}:${r}`;
}

const STAT_LABELS = {
  atk: { label: 'Tấn Công', pct: false },
  hp: { label: 'Sinh Lực', pct: false },
  def: { label: 'Phòng Thủ', pct: false },
  critRate: { label: 'Bạo Kích', pct: true },
  critDmg: { label: 'ST Bạo Kích', pct: true },
  aspdPct: { label: 'Tốc Đánh', pct: true },
  armorPen: { label: 'Xuyên Giáp', pct: true },
  bossDmgPct: { label: 'ST Lên Boss', pct: true },
  cdr: { label: 'Giảm Hồi Chiêu', pct: true },
};

function formatStatLine(key, val) {
  const meta = STAT_LABELS[key] || { label: key, pct: false };
  const num = Number(val) || 0;
  return `${meta.label} +${meta.pct ? `${num}%` : Math.round(num).toLocaleString('vi-VN')}`;
}

/**
 * Giao diện Cơ Giới Giới (Robot 2.5D Hub 4 Tab):
 * 1) Chiến Dịch 60 Ải (6 Map × 10 Ải + 6 Đại Boss + Kho AFK trần 12h + Pin 20/20 + Giới hạn 3 lượt Boss/ngày)
 * 2) Xưởng Chiến Cơ (Lv.1..100 + 4 Khe Module dùng Chip Dữ Liệu + Nội tại Lv.10/25/50)
 * 3) Lò Thăng Hoa UR (30 Trang Bị UR Siêu Việt +45% chỉ số, max +20 & Nội tại Lượng Tử)
 * 4) Bảng Xếp Hạng (Top 50 Chinh Phạt & Top 50 Lực Chiến Cơ Giới + Huy hiệu UR)
 */
export class RobotRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;

    this.isLoggedIn = false;
    this.myPlayerId = null;
    this.mvProfile = null;

    this.mode = 'hub'; // 'hub' | 'battle'
    this.activeTab = 'campaign'; // 'campaign' | 'hangar' | 'forge' | 'leaderboard'
    this.busy = false;

    this.cyberProfile = null;
    this.squad = null;
    this.afk = null;
    this.energy = { current: MAX_ROBOT_ENERGY, max: MAX_ROBOT_ENERGY, nextRegenSec: 0 };
    this.progress = { totalCleared: 0, maxStages: 60, label: 'Chưa vượt ải' };
    this.bossSweeps = {};
    this.forge = { ssrList: [], urList: [] };
    this.maps = ROBOT_MAPS;

    this.selectedMapId = ROBOT_MAPS[0].id;
    this.selectedStage = 1;
    this.selectedForgeUid = null;
    this.forgeAnimating = false;
    this.lastAscendedResult = null;

    // Bảng xếp hạng
    this.lbType = 'conquest'; // 'conquest' | 'power'
    this.lbData = null;
    this.lbLoading = false;

    // Trận đánh 2.5D
    this.arena = null;
    this.activeBattleStage = null;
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
    }, 3600);
  }

  setContext({ isLoggedIn, myPlayerId, mvProfile } = {}) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (myPlayerId !== undefined) this.myPlayerId = myPlayerId;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
  }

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
      // Tự chọn ải tiếp theo đang cần vượt ở map hiện tại nếu lần đầu mở
      if (resetScroll) {
        const nextStage = Math.min(STAGES_PER_MAP, (this.cyberProfile?.clearedStages?.[this.selectedMapId] || 0) + 1);
        this.selectedStage = nextStage;
      }
    } else if (res?.error) {
      this.showToast(res.error, true);
    }
    this.render({ preserveScroll: !resetScroll });
  }

  async loadLeaderboard(type = this.lbType) {
    this.lbType = type === 'power' ? 'power' : 'conquest';
    this.lbLoading = true;
    this.render({ preserveScroll: true });
    const res = await authClient.fetchRobotCyberLeaderboard(this.lbType);
    this.lbLoading = false;
    if (res?.ok) {
      this.lbData = res;
    } else {
      this.showToast(res?.error || 'Không tải được Bảng Xếp Hạng.', true);
    }
    this.render({ preserveScroll: true });
  }

  applyBundle(data) {
    if (!data) return;
    if (data.cyberProfile) this.cyberProfile = data.cyberProfile;
    if (data.squad) this.squad = data.squad;
    if (data.afk) this.afk = data.afk;
    if (data.energy) this.energy = data.energy;
    if (data.progress) this.progress = data.progress;
    if (data.bossSweeps) this.bossSweeps = data.bossSweeps;
    if (data.forge) this.forge = data.forge;
    if (Array.isArray(data.maps) && data.maps.length > 0) this.maps = data.maps;

    const ssrList = this.forge?.ssrList || [];
    if (ssrList.length > 0) {
      if (!ssrList.some((x) => x.item?.uid === this.selectedForgeUid)) {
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

  isMapUnlocked(map) {
    if (!map || map.order <= 1) return true;
    const prev = this.maps.find((m) => m.order === map.order - 1);
    return prev ? (this.cyberProfile?.clearedStages?.[prev.id] || 0) >= STAGES_PER_MAP : true;
  }

  getClearedCount(mapId) {
    return Math.max(0, Math.min(STAGES_PER_MAP, Number(this.cyberProfile?.clearedStages?.[mapId]) || 0));
  }

  isStageUnlocked(mapId, stageNum) {
    const map = this.maps.find((m) => m.id === mapId);
    if (!map || !this.isMapUnlocked(map)) return false;
    return stageNum <= this.getClearedCount(mapId) + 1;
  }

  isStageCleared(mapId, stageNum) {
    return stageNum <= this.getClearedCount(mapId);
  }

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
            <h2>CƠ GIỚI GIỚI — 60 ẢI CYBER MECHA 2.5D</h2>
            <p>Đăng nhập để chỉ huy 3 Chiến Cơ chinh phục 6 Đại Boss khu vực, đua BXH Lực Chiến và Thăng Hoa trọn bộ 30 Thần Trang UR Siêu Việt!</p>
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

    const prof = this.cyberProfile || { titanAlloy: 0, dataChips: 0, quantumCores: 0 };
    const totalPower = this.squad?.totalPower || 0;
    const en = this.energy || { current: 20, max: 20, nextRegenSec: 0 };

    this.mountEl.innerHTML = `
      <div class="rc-screen">
        <!-- TOP NAV 4 TAB + TÀI NGUYÊN & PIN NĂNG LƯỢNG -->
        <div class="rc-top-bar">
          <div class="rc-tabs">
            <button type="button" class="rc-tab ${this.activeTab === 'campaign' ? 'active' : ''}" data-rc-tab="campaign">
              🗺️ Chiến Dịch (${this.progress?.totalCleared || 0}/60)
            </button>
            <button type="button" class="rc-tab ${this.activeTab === 'hangar' ? 'active' : ''}" data-rc-tab="hangar">
              🤖 Xưởng Chiến Cơ
            </button>
            <button type="button" class="rc-tab ${this.activeTab === 'forge' ? 'active' : ''}" data-rc-tab="forge">
              ⚛️ Lò Thăng Hoa UR
              ${(this.forge?.ssrList?.length || 0) > 0 ? `<span class="rc-tab-dot">${this.forge.ssrList.length}</span>` : ''}
            </button>
            <button type="button" class="rc-tab ${this.activeTab === 'leaderboard' ? 'active' : ''}" data-rc-tab="leaderboard">
              🏆 Bảng Xếp Hạng
            </button>
          </div>

          <div class="rc-wallets">
            <div class="rc-pill energy" title="Pin Càn Quét (+1 mỗi 30 phút, hồi đầy 20/20 lúc 00:00). Đánh ải mới & thua KHÔNG tốn Pin!">
              🔋 <strong>${en.current}/${en.max}</strong>${en.nextRegenSec > 0 ? ` <small>(+${fmtSecMMSS(en.nextRegenSec)})</small>` : ''}
            </div>
            <div class="rc-pill power" title="Tổng Lực Chiến 3 Chiến Cơ">⚡ <strong>${fmtNum(totalPower)}</strong></div>
            <div class="rc-pill titan" title="Hợp Kim Titan — Nâng Level Chiến Cơ & Thăng Hoa UR">🔩 <strong>${fmtNum(prof.titanAlloy)}</strong></div>
            <div class="rc-pill chips" title="Chip Dữ Liệu — Nâng 4 Khe Module Chiến Cơ">💾 <strong>${fmtNum(prof.dataChips)}</strong></div>
            <div class="rc-pill core" title="Lõi Lượng Tử — Rơi từ Ải 5 & Đại Boss Ải 10 -> Thăng Hoa UR">⚛️ <strong>${fmtNum(prof.quantumCores)}</strong></div>
            ${
              isDevMode()
                ? `<button type="button" id="rc-btn-dev-grant" class="rc-btn rc-btn-dev" title="Test cộng nhanh tài nguyên + Đầy Pin">⚡ DEV +TN</button>`
                : ''
            }
          </div>
        </div>

        <div class="rc-hub-body">
          ${this.activeTab === 'campaign' ? this.renderCampaignTabHtml() : ''}
          ${this.activeTab === 'hangar' ? this.renderHangarTabHtml() : ''}
          ${this.activeTab === 'forge' ? this.renderForgeTabHtml() : ''}
          ${this.activeTab === 'leaderboard' ? this.renderLeaderboardTabHtml() : ''}
        </div>
      </div>
    `;

    this.bindHubEvents();
    if (snap) this.restoreScroll(snap);
  }

  renderCampaignTabHtml() {
    const selectedMap = this.maps.find((m) => m.id === this.selectedMapId) || this.maps[0];
    const mapUnlocked = this.isMapUnlocked(selectedMap);
    const clearedInMap = this.getClearedCount(selectedMap.id);
    const stageCfg = getRobotStageConfig(selectedMap.id, this.selectedStage);
    const stageUnlocked = this.isStageUnlocked(selectedMap.id, this.selectedStage);
    const stageCleared = this.isStageCleared(selectedMap.id, this.selectedStage);
    const starsMap = this.cyberProfile?.stageStars || {};

    const afk = this.afk || {
      titanPerHour: 0,
      chipsPerHour: 0,
      pendingTitan: 0,
      pendingChips: 0,
      clockText: '00:00 / 12:00',
      fillPct: 0,
      isCapped: false,
    };

    const totalPower = this.squad?.totalPower || 0;
    const powerOk = totalPower >= stageCfg.recommendedPower * 0.85;
    const sweepInfo = this.bossSweeps?.[selectedMap.id] || { used: 0, limit: DAILY_BOSS_SWEEP_LIMIT, remaining: DAILY_BOSS_SWEEP_LIMIT };
    const isBoss10 = stageCfg.isGrandBoss;
    const canSweep =
      stageCleared &&
      (this.energy?.current || 0) >= SWEEP_ENERGY_COST &&
      (!isBoss10 || sweepInfo.remaining > 0);

    return `
      <div class="rc-campaign-layout">
        <!-- CỘT TRÁI: KHO AFK TRẦN 12 GIỜ + BẢN ĐỒ 6 KHU VỰC -->
        <div class="rc-map-panel">
          <div class="rc-afk-bar ${afk.isCapped ? 'is-capped' : ''}">
            <div class="rc-afk-info">
              <div class="rc-afk-title">
                🏭 KHO THU HOẠCH AFK (${this.progress?.totalCleared || 0}/60 Ải)
                <span class="rc-afk-clock ${afk.isCapped ? 'full' : ''}">
                  ⏱️ ${afk.clockText}${afk.isCapped ? ' • ⚠️ ĐẦY KHO!' : ''}
                </span>
              </div>
              <div class="rc-afk-cap-track"><div class="rc-afk-cap-fill" style="width:${afk.fillPct}%"></div></div>
              <div class="rc-afk-rates">
                Sản lượng: <strong>+${fmtNum(afk.titanPerHour)} 🔩/h</strong> &amp; <strong>+${fmtNum(afk.chipsPerHour)} 💾/h</strong>
                &nbsp;|&nbsp; Đang tích: <span class="rc-hl-cyan">+${fmtNum(afk.pendingTitan)} 🔩</span> &amp; <span class="rc-hl-green">+${fmtNum(afk.pendingChips)} 💾</span>
              </div>
            </div>
            <button type="button" id="rc-btn-harvest" class="rc-btn rc-btn-amber" ${afk.pendingTitan <= 0 && afk.pendingChips <= 0 ? 'disabled' : ''}>
              ⚡ Thu Hoạch
            </button>
          </div>

          <div class="rc-tactical-map">
            <img src="/realms/robot_world_map.png" alt="Bản Đồ 6 Khu Vực Robot" class="rc-map-img" />
            <div class="rc-map-scanline" aria-hidden="true"></div>
            <svg class="rc-map-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              ${this.maps
                .slice(0, -1)
                .map((m, idx) => {
                  const nm = this.maps[idx + 1];
                  const activeLine = this.getClearedCount(m.id) >= STAGES_PER_MAP;
                  return `<line x1="${m.x}" y1="${m.y}" x2="${nm.x}" y2="${nm.y}" stroke="${
                    activeLine ? '#22d3ee' : 'rgba(148,163,184,0.35)'
                  }" stroke-width="0.65" stroke-dasharray="${activeLine ? 'none' : '1.5 1.5'}" />`;
                })
                .join('')}
            </svg>

            ${this.maps
              .map((m) => {
                const cnt = this.getClearedCount(m.id);
                const isDone = cnt >= STAGES_PER_MAP;
                const isUnl = this.isMapUnlocked(m);
                const isSel = m.id === selectedMap.id;
                return `
                  <button
                    type="button"
                    class="rc-zone-node ${isSel ? 'selected' : ''} ${isDone ? 'cleared' : isUnl ? 'unlocked' : 'locked'}"
                    style="left:${m.x}%; top:${m.y}%; --zone-accent:${m.accent};"
                    data-map-id="${m.id}"
                  >
                    <span class="rc-zone-pulse"></span>
                    <span class="rc-zone-core">${isDone ? '👑' : isUnl ? `${cnt}/10` : '🔒'}</span>
                    <span class="rc-zone-tag">${m.name}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>

        <!-- CỘT PHẢI: BẢNG CHỌN 10 ẢI (1 -> 10) + HỒ SƠ ĐẠI BOSS -->
        <aside class="rc-dossier-panel">
          <div class="rc-dossier-head">
            <span class="rc-zone-order-badge">MAP ${selectedMap.order}/6 • ${selectedMap.name.toUpperCase()}</span>
            <span class="rc-zone-state-pill ${clearedInMap >= 10 ? 'is-clr' : mapUnlocked ? 'is-open' : 'is-lock'}">
              ${clearedInMap}/10 ẢI
            </span>
          </div>

          <!-- BẢNG 10 ẢI (1 -> 10) -->
          <div class="rc-stage-grid">
            ${Array.from({ length: STAGES_PER_MAP }, (_, i) => i + 1)
              .map((st) => {
                const stClr = this.isStageCleared(selectedMap.id, st);
                const stUnl = this.isStageUnlocked(selectedMap.id, st);
                const stSel = this.selectedStage === st;
                const stars = starsMap[`${selectedMap.id}:${st}`] || 0;
                const tag = st === 10 ? '👑' : st === 5 ? '🛡️' : '';
                return `
                  <button
                    type="button"
                    class="rc-stage-cell ${stSel ? 'selected' : ''} ${stClr ? 'cleared' : stUnl ? 'unlocked' : 'locked'} ${st === 10 ? 'is-boss' : st === 5 ? 'is-mini' : ''}"
                    data-stage-num="${st}"
                    title="Ải ${st}${st === 10 ? ' — Đại Boss 2 Pha' : st === 5 ? ' — Mini-Boss' : ''}"
                  >
                    <span class="rc-st-num">${tag ? `${tag} ` : ''}${st}</span>
                    <span class="rc-st-stars">${stClr ? '★'.repeat(stars) : stUnl ? '⚔️' : '🔒'}</span>
                  </button>
                `;
              })
              .join('')}
          </div>

          <!-- HỒ SƠ ẢI & BOSS ĐANG CHỌN -->
          <div class="rc-boss-preview-box">
            <img src="${stageCfg.bossImage}" alt="${stageCfg.bossName}" class="rc-boss-preview-img" />
            <div class="rc-boss-preview-meta">
              <div class="rc-boss-preview-lbl">ẢI ${stageCfg.stage}/10 • ${stageCfg.tierLabel}</div>
              <div class="rc-boss-preview-name">${stageCfg.bossName}</div>
              <div class="rc-boss-preview-stats">
                <span>❤️ HP: <strong>${fmtNum(stageCfg.bossHp)}</strong></span>
                <span>⚔️ ATK: <strong>${fmtNum(stageCfg.bossAtk)}</strong></span>
              </div>
            </div>
          </div>

          <div class="rc-mech-note">
            <div>⚙️ <strong>Cơ chế:</strong> ${stageCfg.mechanics}</div>
            ${stageCfg.signatureHint ? `<div class="rc-mech-tip">💡 ${stageCfg.signatureHint}</div>` : ''}
          </div>

          <div class="rc-power-compare ${powerOk ? 'ok' : 'warn'}">
            <div>
              <span>Lực Chiến Đề Xuất</span>
              <strong>${fmtNum(stageCfg.recommendedPower)}</strong>
            </div>
            <div>
              <span>Biệt Đội Của Bạn</span>
              <strong>${fmtNum(totalPower)}</strong>
            </div>
          </div>

          <div class="rc-reward-box">
            <div class="rc-reward-title">
              PHẦN THƯỞNG ẢI ${stageCfg.stage} ${!stageCleared ? '<span class="rc-first-tag">x1.5 LẦN ĐẦU • 0 PIN</span>' : ''}
            </div>
            <div class="rc-reward-row">
              <span>🔩 +${fmtNum(Math.round(stageCfg.rewardTitan * (stageCleared ? 1 : 1.5)))} Titan</span>
              <span>💾 +${fmtNum(Math.round(stageCfg.rewardChips * (stageCleared ? 1 : 1.5)))} Chip</span>
              ${
                stageCfg.rewardCores > 0
                  ? `<span class="rc-hl-purple">⚛️ +${fmtNum(Math.round(stageCfg.rewardCores * (stageCleared ? 1 : 1.5)))} Lõi Lượng Tử</span>`
                  : ''
              }
            </div>
            ${
              isBoss10
                ? `<div class="rc-boss-limit-line">
                    🔒 Lượt càn quét Đại Boss ${selectedMap.name} hôm nay: <strong>${sweepInfo.used}/${sweepInfo.limit}</strong> (Reset 00:00)
                  </div>`
                : ''
            }
          </div>

          <div class="rc-dossier-actions">
            <button type="button" id="rc-btn-launch-battle" class="rc-btn rc-btn-launch" ${!stageUnlocked ? 'disabled' : ''}>
              ⚔️ XUẤT KÍCH 2.5D ${!stageCleared ? '(0 PIN)' : ''}
            </button>
            <button
              type="button"
              id="rc-btn-skip-zone"
              class="rc-btn rc-btn-skip"
              ${!canSweep || this.busy ? 'disabled' : ''}
              title="${
                !stageCleared
                  ? 'Cần tự đánh thắng ải này 1 lần để mở Càn Quét'
                  : isBoss10 && sweepInfo.remaining <= 0
                  ? 'Đã hết 3 lượt càn quét Đại Boss hôm nay'
                  : `Tốn ${SWEEP_ENERGY_COST} Pin để Càn Quét nhanh`
              }"
            >
              ${
                !stageCleared
                  ? '🔒 BỎ QUA (THẮNG 1 LẦN)'
                  : isBoss10 && sweepInfo.remaining <= 0
                  ? `🔒 HẾT LƯỢT (${sweepInfo.used}/${sweepInfo.limit})`
                  : `⏭️ CÀN QUÉT (-${SWEEP_ENERGY_COST} 🔋)`
              }
            </button>
          </div>
        </aside>
      </div>
    `;
  }

  renderHangarTabHtml() {
    const units = this.squad?.units || [];
    const titan = this.cyberProfile?.titanAlloy || 0;
    const chips = this.cyberProfile?.dataChips || 0;

    return `
      <div class="rc-hangar-head">
        <div>
          <h3>🤖 XƯỞNG CHIẾN CƠ — NÂNG CẤP LV.1→100 &amp; 4 KHE MODULE</h3>
          <p>Dùng <strong>🔩 Hợp Kim Titan</strong> nâng Cấp Độ mở khóa 3 Nội Tại (<strong>Lv.10 / Lv.25 / Lv.50</strong>) &amp; dùng <strong>💾 Chip Dữ Liệu</strong> nâng 4 Khe Module khắc chế từng Đại Boss!</p>
        </div>
      </div>

      <div class="rc-hangar-grid">
        ${units
          .map((u) => {
            const def = CYBER_MECHAS[u.id] || {};
            const lvMax = u.level >= MAX_ROBOT_MECHA_LEVEL;
            const lvCost = getCyberMechaUpgradeCost(u.level);
            const canLv = !lvMax && titan >= lvCost;

            return `
              <div class="rc-mecha-card" style="--mecha-color:${u.color};">
                <div class="rc-mecha-stage">
                  <div class="rc-holo-ring"></div>
                  <img src="${u.image}" alt="${u.name}" class="rc-mecha-img" />
                  <span class="rc-mecha-lv-badge">Lv.${u.level}/${MAX_ROBOT_MECHA_LEVEL}</span>
                  <span class="rc-mecha-pow-badge">⚡ ${fmtNum(u.power)}</span>
                </div>

                <div class="rc-mecha-info">
                  <div class="rc-mecha-name">${u.name}</div>
                  <div class="rc-mecha-role">${def.role || u.role}</div>

                  <div class="rc-personal-skill-box">
                    <strong>⚡ Tuyệt Kỹ Riêng:</strong> ${def.personalSkill?.name || ''}
                    <div>${def.personalSkill?.desc || ''}</div>
                  </div>

                  <div class="rc-mecha-stats">
                    <div><span>❤️ HP</span><strong>${fmtNum(u.hp)}</strong></div>
                    <div><span>⚔️ ATK</span><strong>${fmtNum(u.atk)}</strong></div>
                    <div><span>🛡️ DEF</span><strong>${fmtNum(u.def)}</strong></div>
                    <div><span>🔱 Xuyên</span><strong>${u.armorPen || 0}%</strong></div>
                  </div>

                  <button
                    type="button"
                    class="rc-btn rc-btn-cyan rc-up-lv-btn"
                    data-up-mecha="${u.id}"
                    data-up-action="level"
                    ${lvMax || !canLv || this.busy ? 'disabled' : ''}
                  >
                    ${lvMax ? '✅ ĐÃ MAX LV.100' : `⬆️ Nâng Cấp Lv.${u.level + 1} (${fmtNum(lvCost)} 🔩)`}
                  </button>

                  <!-- 4 KHE MODULE (NÂNG BẰNG CHIP DỮ LIỆU) -->
                  <div class="rc-modules-list">
                    ${CYBER_MODULE_LIST.map((mod) => {
                      const mLv = u.modules?.[mod.id] || 1;
                      const mMax = mLv >= MAX_ROBOT_MODULE_LEVEL;
                      const mCost = getCyberModuleUpgradeCost(mLv);
                      const canMod = !mMax && chips >= mCost;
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
                            ${mMax ? 'MAX' : `${fmtNum(mCost)} 💾`}
                          </button>
                        </div>
                      `;
                    }).join('')}
                  </div>

                  <!-- 3 MỐC NỘI TẠI LV.10 / LV.25 / LV.50 -->
                  <div class="rc-passives-list">
                    ${(def.passives || [])
                      .map((p) => {
                        const unlocked = u.level >= p.unlockLevel;
                        return `
                          <div class="rc-passive-row ${unlocked ? 'unlocked' : 'locked'}">
                            <span class="rc-pas-lv">Lv.${p.unlockLevel}</span>
                            <div class="rc-pas-txt">
                              <strong>${unlocked ? '✅' : '🔒'} ${p.name}:</strong> ${p.desc}
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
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
    const previewUrIcon = previewItem ? getUrIconForItem(previewItem.slot, previewItem.col || 1) : null;
    const previewUrPassive = previewItem ? getUrQuantumPassiveForSlot(previewItem.slot) : null;
    const previewMainAfter = previewItem
      ? previewItem.mainStat === 'critRate' || previewItem.mainStat === 'cdr'
        ? Number((previewItem.mainValue * 1.45).toFixed(1))
        : Math.round(previewItem.mainValue * 1.45)
      : 0;

    return `
      <div class="rc-forge-layout">
        <div class="rc-forge-list-panel">
          <div class="rc-forge-list-head">
            <h4>🔥 TRANG BỊ SSR SỬ THI SẴN SÀNG THĂNG HOA UR (${ssrList.length})</h4>
            <p>30 món <strong>SSR</strong> liên thông 1-1 sang trọn bộ <strong>30 Thần Trang UR Siêu Việt</strong> (giữ nguyên Bộ Set 2/4/6 với đồ SSR!).</p>
          </div>

          <div class="rc-forge-items">
            ${
              ssrList.length === 0
                ? `<div class="rc-forge-empty">
                    <div>📦 Chưa có trang bị <strong>SSR</strong> nào từ Sử Thi Giới.</div>
                    <span>Hãy vào Sử Thi Giới mua hoặc mặc trang bị SSR rồi quay lại đây Thăng Hoa lên <strong>UR (+20)</strong>!</span>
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
                            ${it.enhanceLevel > 0 ? `<span class="rc-fi-enh">+${it.enhanceLevel}</span>` : ''}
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
              <h5>💎 KHO THẦN TRANG UR SIÊU VIỆT ĐÃ SỞ HỮU (${urList.length})</h5>
              <div class="rc-ur-chips">
                ${urList
                  .map(
                    (e) => `
                  <div class="rc-ur-chip">
                    <img src="${e.item.icon}" alt="${e.item.name}" />
                    <div>
                      <strong>${e.item.name} ${e.item.enhanceLevel > 0 ? `+${e.item.enhanceLevel}` : ''}</strong>
                      <span>⚛️ ${e.item.urQuantumPassive?.name || e.item.urQuantumMod?.label || 'UR Siêu Việt'}</span>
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

        <!-- BUỒNG LÒ THĂNG HOA LƯỢNG TỬ -->
        <div class="rc-forge-chamber-panel">
          <div class="rc-chamber-stage ${this.forgeAnimating ? 'is-firing' : ''}">
            <div class="rc-laser-beam b1"></div>
            <div class="rc-laser-beam b2"></div>
            <div class="rc-laser-beam b3"></div>
            <div class="rc-laser-beam b4"></div>
            <div class="rc-chamber-ring outer"></div>
            <div class="rc-chamber-ring inner"></div>

            <div class="rc-chamber-core ${this.forgeAnimating ? 'is-ur-prism' : ''}">
              ${
                previewItem
                  ? `<img src="${this.forgeAnimating ? previewUrIcon : previewItem.icon}" alt="${previewItem.name}" class="rc-chamber-item-img" />
                     <span class="rc-chamber-tag ${this.forgeAnimating ? 'is-ur' : ''}">${this.forgeAnimating ? 'UR' : 'SSR'}</span>`
                  : `<span class="rc-chamber-placeholder">⚛️</span>`
              }
            </div>
          </div>

          ${
            previewItem && previewUrIcon
              ? `<div class="rc-ur-morph-preview">
                  <div class="rc-morph-box ssr"><img src="${previewItem.icon}" alt="SSR" /><span>SSR</span></div>
                  <span class="rc-morph-arrow">⚡ ➜ ⚡</span>
                  <div class="rc-morph-box ur"><img src="${previewUrIcon}" alt="UR" /><span>UR SIÊU VIỆT</span></div>
                </div>`
              : ''
          }

          ${
            this.lastAscendedResult
              ? `<div class="rc-ascend-result-banner">
                  <div class="rc-ar-title">💎 THĂNG HOA UR THÀNH CÔNG — PHÁ PHONG ẤN CƠ GIỚI!</div>
                  <div class="rc-ar-item">${this.lastAscendedResult.name}</div>
                  <div class="rc-ar-mod">⚛️ Nội tại UR: <strong>${this.lastAscendedResult.quantumPassive?.name || ''}</strong> • ${this.lastAscendedResult.quantumMod?.label || ''}</div>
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
                <span class="rc-fc-after">UR (+45%): ${formatStatLine(previewItem.mainStat, previewMainAfter)}</span>
              </div>
              <ul class="rc-fc-perks">
                <li>⚡ Tăng vĩnh viễn <strong>+45%</strong> toàn bộ Chỉ Số Chính &amp; Dòng Phụ + mở khóa Cường Hóa tối đa <strong>+20</strong> &amp; <strong>Siêu Thức Tỉnh +20</strong>!</li>
                <li>⚛️ Kích hoạt <strong>${previewUrPassive?.name}</strong>: ${previewUrPassive?.desc}</li>
                <li>💎 Viền Lăng Kính Kim Cương UR + nâng cấp Trận Pháp 3 tầng &amp; Cánh Lượng Tử bên Sử Thi!</li>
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
            ${this.forgeAnimating ? '⚡ ĐANG HỘI TỤ TIA LASER LƯỢNG TỬ...' : '💎 THĂNG HOA LÊN THẦN TRANG UR (+20)'}
          </button>
        </div>
      </div>
    `;
  }

  renderLeaderboardTabHtml() {
    const entries = this.lbData?.entries || [];
    const myEntry = this.lbData?.myEntry || null;

    return `
      <div class="rc-lb-wrap">
        <div class="rc-lb-header">
          <div>
            <h3>🏆 BẢNG XẾP HẠNG CHỈ HUY CƠ GIỚI</h3>
            <p>Đua Top chinh phục 60 Ải &amp; Tổng Lực Chiến 3 Chiến Cơ toàn máy chủ.</p>
          </div>
          <div class="rc-lb-switch">
            <button type="button" class="rc-lb-tab-btn ${this.lbType === 'conquest' ? 'active' : ''}" data-lb-type="conquest">
              🗺️ BXH Chinh Phạt (60 Ải)
            </button>
            <button type="button" class="rc-lb-tab-btn ${this.lbType === 'power' ? 'active' : ''}" data-lb-type="power">
              ⚡ BXH Lực Chiến &amp; Đồ UR
            </button>
            <button type="button" id="rc-lb-refresh" class="rc-lb-tab-btn">🔄</button>
          </div>
        </div>

        ${
          this.lbLoading
            ? `<div class="rc-lb-empty">⏳ Đang đồng bộ Bảng Xếp Hạng...</div>`
            : entries.length === 0
            ? `<div class="rc-lb-empty">Chưa có dữ liệu xếp hạng. Hãy vượt ải đầu tiên để ghi danh Top 1!</div>`
            : `
          <div class="rc-lb-table">
            <div class="rc-lb-row rc-lb-head">
              <span>HẠNG</span>
              <span>CHỈ HUY</span>
              <span>TIẾN ĐỘ 60 ẢI</span>
              <span>LỰC CHIẾN</span>
              <span>THẦN TRANG UR</span>
            </div>
            ${entries
              .map((e) => {
                const topCls = e.rank === 1 ? 'top-1' : e.rank === 2 ? 'top-2' : e.rank === 3 ? 'top-3' : '';
                const medal = e.rank === 1 ? '🥇' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : `#${e.rank}`;
                return `
                  <div class="rc-lb-row ${topCls} ${e.isMe ? 'is-me' : ''}">
                    <span class="rc-lb-rank">${medal}</span>
                    <span class="rc-lb-name">${e.displayName} ${e.isMe ? '<em>(Bạn)</em>' : ''}</span>
                    <span class="rc-lb-prog"><strong>${e.totalCleared}/60</strong> • ${e.progressLabel}</span>
                    <span class="rc-lb-pow">⚡ ${fmtNum(e.squadPower)}</span>
                    <span class="rc-lb-ur">${e.urCount > 0 ? `<span class="rc-ur-badge-mini">💎 ${e.urCount} UR</span>` : '—'}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        }

        ${
          myEntry
            ? `
          <div class="rc-lb-my-sticky">
            <span>VỊ TRÍ CỦA BẠN: <strong>#${myEntry.rank}</strong></span>
            <span>🗺️ <strong>${myEntry.totalCleared}/60</strong> (${myEntry.progressLabel})</span>
            <span>⚡ Lực Chiến: <strong>${fmtNum(myEntry.squadPower)}</strong></span>
            <span>💎 Đồ UR: <strong>${myEntry.urCount}</strong></span>
          </div>
        `
            : ''
        }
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
        if (nextTab === 'leaderboard') {
          this.loadLeaderboard(this.lbType);
        } else {
          this.render({ preserveScroll: false });
        }
      });
    });

    this.mountEl.querySelector('#rc-btn-dev-grant')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      const res = await authClient.devGrantRobotCyber({ titanAlloy: 3500, dataChips: 500, quantumCores: 300 });
      this.busy = false;
      if (res?.ok) {
        this.applyBundle(res);
        this.showToast(res.message || '⚡ [DEV] Đã cộng tài nguyên Robot!');
        this.render({ preserveScroll: true });
      } else {
        this.showToast(res?.error || 'Lỗi cộng tài nguyên.', true);
      }
    });

    // Tab 1: Campaign 6 Map × 10 Ải
    this.mountEl.querySelectorAll('[data-map-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMapId = btn.dataset.mapId;
        const cleared = this.getClearedCount(this.selectedMapId);
        this.selectedStage = Math.min(STAGES_PER_MAP, cleared + 1);
        this.render({ preserveScroll: true });
      });
    });

    this.mountEl.querySelectorAll('[data-stage-num]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedStage = Math.max(1, Math.min(STAGES_PER_MAP, Number(btn.dataset.stageNum) || 1));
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
        this.showToast(res.message || '⚡ Đã thu hoạch kho AFK!');
        this.render({ preserveScroll: true });
      } else {
        this.showToast(res?.error || 'Kho AFK chưa có tài nguyên.', true);
      }
    });

    this.mountEl.querySelector('#rc-btn-launch-battle')?.addEventListener('click', () => {
      if (!this.isStageUnlocked(this.selectedMapId, this.selectedStage)) return;
      const cfg = getRobotStageConfig(this.selectedMapId, this.selectedStage);
      this.startBattle(cfg);
    });

    this.mountEl.querySelector('#rc-btn-skip-zone')?.addEventListener('click', async () => {
      if (!this.isStageCleared(this.selectedMapId, this.selectedStage) || this.busy) return;
      this.busy = true;
      const res = await authClient.submitRobotCyberBattle({
        mapId: this.selectedMapId,
        stage: this.selectedStage,
        victory: true,
        isSkip: true,
      });
      this.busy = false;
      if (res?.ok) {
        this.applyBundle(res);
        audioManager.play('event');
        this.showToast(res.message || '⏭️ Càn quét thành công!');
        this.render({ preserveScroll: true });
      } else {
        this.showToast(res?.error || 'Không thể càn quét ải này.', true);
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
          this.showToast(res?.error || 'Không đủ tài nguyên.', true);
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
          quantumPassive: res.quantumPassive,
        };
        audioManager.play('win');
        this.showToast(res.message || '💎 THĂNG HOA UR THÀNH CÔNG!');
        this.render({ preserveScroll: true });
      } else {
        this.showToast(res?.error || 'Lỗi Thăng Hoa Lượng Tử.', true);
        this.render({ preserveScroll: true });
      }
    });

    // Tab 4: Leaderboard
    this.mountEl.querySelectorAll('[data-lb-type]').forEach((btn) => {
      btn.addEventListener('click', () => this.loadLeaderboard(btn.dataset.lbType));
    });
    this.mountEl.querySelector('#rc-lb-refresh')?.addEventListener('click', () => {
      this.loadLeaderboard(this.lbType);
    });
  }

  // ==================== CHẾ ĐỘ CHIẾN ĐẤU 2.5D ====================
  startBattle(stageCfg) {
    this.destroyActiveBattle();
    this.mode = 'battle';
    this.activeBattleStage = stageCfg;
    this.battleResultModal = null;
    this.render({ preserveScroll: false });
  }

  renderBattleScreen() {
    const cfg = this.activeBattleStage || getRobotStageConfig(this.selectedMapId, this.selectedStage);
    const alreadyCleared = this.isStageCleared(cfg.mapId, cfg.stage);
    const sweepInfo = this.bossSweeps?.[cfg.mapId] || { remaining: DAILY_BOSS_SWEEP_LIMIT };
    const canSkip =
      alreadyCleared &&
      (this.energy?.current || 0) >= SWEEP_ENERGY_COST &&
      (!cfg.isGrandBoss || sweepInfo.remaining > 0);
    const units = this.squad?.units || [];

    this.mountEl.innerHTML = `
      <div class="rc-battle-screen">
        <canvas id="rc-arena-canvas" class="rc-arena-canvas"></canvas>

        <!-- TOP BOSS HUD (MÁU + GIÁP NĂNG LƯỢNG + PHA 1/2) -->
        <div class="rc-battle-top-hud">
          <button type="button" id="rc-battle-retreat" class="rc-hud-mini-btn">← Rút Lui</button>

          <div class="rc-boss-hp-wrap">
            <div class="rc-boss-hp-top">
              <span class="rc-boss-name">${cfg.isGrandBoss ? '👑' : '☠️'} ${cfg.mapName} - Ải ${cfg.stage}: ${cfg.bossName}</span>
              <span id="rc-boss-status-tags" class="rc-boss-tags"></span>
              <span id="rc-boss-hp-text" class="rc-boss-hp-num">${fmtNum(cfg.bossHp)} / ${fmtNum(cfg.bossHp)}</span>
            </div>
            <div class="rc-boss-hp-track">
              <div id="rc-boss-hp-fill" class="rc-boss-hp-fill" style="width:100%"></div>
              <span id="rc-boss-hp-layer" class="rc-boss-hp-layer">${cfg.isGrandBoss ? 'PHA 1' : 'x3'}</span>
            </div>
            ${
              cfg.shieldMax > 0
                ? `<div class="rc-boss-shield-track" id="rc-boss-shield-wrap">
                    <div id="rc-boss-shield-fill" class="rc-boss-shield-fill" style="width:100%"></div>
                    <span id="rc-boss-shield-txt">🛡️ GIÁP NĂNG LƯỢNG</span>
                  </div>`
                : ''
            }
          </div>

          <div class="rc-battle-top-controls">
            <button type="button" id="rc-btn-speed" class="rc-hud-mini-btn ${this.battleSpeed === 2 ? 'active' : ''}">
              ⏩ x${this.battleSpeed}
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

        <!-- BOTTOM SCI-FI TACTICAL HUD (3 CHÂN DUNG + 5 KỸ NĂNG CHIẾN THUẬT) -->
        <div class="rc-battle-bottom-hud">
          <div class="rc-squad-portraits">
            ${units
              .map(
                (u) => `
              <div class="rc-portrait-card" data-unit-card="${u.id}">
                <img src="${u.image}" alt="${u.name}" />
                <div class="rc-p-bars">
                  <div class="rc-p-name">${u.name} <span class="rc-p-debuff" data-unit-debuff="${u.id}"></span></div>
                  <div class="rc-p-track hp"><div class="rc-p-fill" data-unit-hp="${u.id}" style="width:100%"></div></div>
                  <div class="rc-p-track en"><div class="rc-p-fill" data-unit-en="${u.id}" style="width:35%"></div></div>
                </div>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="rc-tactical-deck">
            <div class="rc-reactor-wrap">
              <div class="rc-reactor-lbl">
                <span>⚛️ NĂNG LƯỢNG LÒ PHẢN ỨNG (PHÍM 1–5)</span>
                <strong id="rc-reactor-val">48%</strong>
              </div>
              <div class="rc-reactor-track">
                <div id="rc-reactor-fill" class="rc-reactor-fill" style="width:48%"></div>
              </div>
            </div>

            <div class="rc-skills-row five-cols">
              ${CYBER_TACTICAL_SKILLS.map(
                (sk) => `
                <button
                  type="button"
                  class="rc-skill-btn"
                  style="--sk-color:${sk.color};"
                  data-tac-skill="${sk.id}"
                  title="${sk.name} (${sk.reactorCost}% Lò): ${sk.desc}"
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

        <div id="rc-battle-result-overlay" class="rc-result-overlay hidden"></div>
      </div>
    `;

    const canvas = this.mountEl.querySelector('#rc-arena-canvas');
    this.arena = new RobotArena25D(canvas, {
      stageCfg: cfg,
      squadUnits: units,
      reactorSpeedPct: this.squad?.reactorSpeedPct || 0,
      empPowerPct: this.squad?.empPowerPct || 0,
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
      e.currentTarget.textContent = `⏩ x${this.battleSpeed}`;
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
      this.handleBattleFinished({ victory: true, mapId: cfg.mapId, stage: cfg.stage, isSkip: true, stars: 3 });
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
    const map = {
      '1': 'aegis_shield',
      '2': 'orbital_laser',
      '3': 'emp_pulse',
      '4': 'overdrive',
      '5': 'nano_repair',
    };
    const sk = map[e.key];
    if (sk) {
      e.preventDefault();
      this.arena.triggerTacticalSkill(sk);
    }
  }

  updateBattleHud(snap) {
    if (!snap || this.mode !== 'battle') return;
    const hpPct = Math.max(0, Math.min(100, (snap.bossHp / Math.max(1, snap.bossMaxHp)) * 100));
    const isGrand = Boolean(this.activeBattleStage?.isGrandBoss);

    const hpFill = this.mountEl.querySelector('#rc-boss-hp-fill');
    const hpText = this.mountEl.querySelector('#rc-boss-hp-text');
    const hpLayer = this.mountEl.querySelector('#rc-boss-hp-layer');
    const tagsEl = this.mountEl.querySelector('#rc-boss-status-tags');

    if (hpFill) {
      hpFill.style.width = `${hpPct}%`;
      hpFill.dataset.layer = isGrand ? (snap.bossPhase === 2 ? '1' : '3') : hpPct > 66 ? '3' : hpPct > 33 ? '2' : '1';
    }
    if (hpText) hpText.textContent = `${fmtNum(snap.bossHp)} / ${fmtNum(snap.bossMaxHp)}`;
    if (hpLayer) hpLayer.textContent = isGrand ? (snap.bossPhase === 2 ? '🔥 PHA 2' : 'PHA 1') : `${Math.round(hpPct)}%`;

    if (snap.bossMaxShield > 0) {
      const shFill = this.mountEl.querySelector('#rc-boss-shield-fill');
      const shTxt = this.mountEl.querySelector('#rc-boss-shield-txt');
      const shPct = Math.max(0, Math.min(100, (snap.bossShield / Math.max(1, snap.bossMaxShield)) * 100));
      if (shFill) shFill.style.width = `${shPct}%`;
      if (shTxt) shTxt.textContent = snap.bossShield > 0 ? `🛡️ GIÁP: ${fmtNum(snap.bossShield)}` : '💥 ĐÃ VỠ GIÁP';
    }

    if (tagsEl) {
      const tags = [];
      if (snap.bossStunned) tags.push('<span class="rc-btag emp">⚡ EMP TÊ LIỆT</span>');
      if (snap.bossCharging) tags.push('<span class="rc-btag warn">⚠️ TỤ LỰC ĐỎ! BẤM EMP</span>');
      if (snap.bossFortress) tags.push('<span class="rc-btag shield">🛡️ KHIÊN -60%</span>');
      if (snap.bossWeakMarked) tags.push('<span class="rc-btag od">🎯 ĐIỂM YẾU +25%</span>');
      if (snap.aegisActive) tags.push('<span class="rc-btag shield">🛡️ AEGIS</span>');
      if (snap.overdriveActive) tags.push('<span class="rc-btag od">🔥 QUÁ TẢI</span>');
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
      const deb = this.mountEl.querySelector(`[data-unit-debuff="${a.id}"]`);
      if (card) card.classList.toggle('dead', !a.alive);
      if (hpBar) hpBar.style.width = `${Math.round((a.hp / Math.max(1, a.maxHp)) * 100)}%`;
      if (enBar) enBar.style.width = `${a.energy}%`;
      if (deb) deb.textContent = a.poisoned ? '☠️' : a.radiated ? '☢️' : '';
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
    const cfg = this.activeBattleStage || getRobotStageConfig(this.selectedMapId, this.selectedStage);

    const res = await authClient.submitRobotCyberBattle({
      mapId: cfg.mapId,
      stage: cfg.stage,
      victory: Boolean(result?.victory),
      isSkip: Boolean(result?.isSkip || result?.usedSkip),
      stars: Number(result?.stars) || 3,
    });

    if (res?.ok) {
      this.applyBundle(res);
    }

    const victory = Boolean(res?.victory ?? result?.victory);
    const stars = victory ? Math.max(1, Math.min(3, Number(result?.stars) || 3)) : 0;
    const hasNextStage = victory && cfg.stage < STAGES_PER_MAP;

    this.battleResultModal = {
      victory,
      cfg,
      stars,
      gainedTitan: res?.gainedTitan || 0,
      gainedChips: res?.gainedChips || 0,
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
          <div class="rc-res-kicker">${victory ? '🏆 CHIẾN DỊCH THÀNH CÔNG' : '💥 ĐỘI HÌNH BỊ ÁP ĐẢO (0 PIN)'}</div>
          <h2>${victory ? 'CHIẾN THẮNG!' : 'THẤT BẠI'}</h2>
          ${victory ? `<div class="rc-res-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>` : ''}
          <p class="rc-res-sub">${cfg.mapName} - Ải ${cfg.stage}/10 • ${cfg.bossName}</p>
          ${this.battleResultModal.firstClear ? `<div class="rc-res-first">✨ VƯỢT ẢI LẦN ĐẦU (x1.5 THƯỞNG • KHÔNG TỐN PIN)!</div>` : ''}
          <div class="rc-res-rewards">
            <div class="rc-res-rew">🔩 <strong>+${fmtNum(this.battleResultModal.gainedTitan)}</strong> Titan</div>
            ${this.battleResultModal.gainedChips > 0 ? `<div class="rc-res-rew">💾 <strong>+${fmtNum(this.battleResultModal.gainedChips)}</strong> Chip</div>` : ''}
            ${this.battleResultModal.gainedCores > 0 ? `<div class="rc-res-rew">⚛️ <strong>+${fmtNum(this.battleResultModal.gainedCores)}</strong> Lõi Lượng Tử</div>` : ''}
          </div>
          <div class="rc-res-actions">
            ${
              hasNextStage
                ? `<button type="button" id="rc-res-next" class="rc-btn rc-btn-cyan">➡️ Ải ${cfg.stage + 1}</button>`
                : `<button type="button" id="rc-res-retry" class="rc-btn rc-btn-cyan">🔁 Đánh Lại</button>`
            }
            <button type="button" id="rc-res-back" class="rc-btn rc-btn-amber">🗺️ Về Bản Đồ</button>
          </div>
        </div>
      `;

      overlay.querySelector('#rc-res-next')?.addEventListener('click', () => {
        this.selectedStage = cfg.stage + 1;
        this.startBattle(getRobotStageConfig(cfg.mapId, cfg.stage + 1));
      });
      overlay.querySelector('#rc-res-retry')?.addEventListener('click', () => {
        this.startBattle(cfg);
      });
      overlay.querySelector('#rc-res-back')?.addEventListener('click', () => {
        if (victory && cfg.stage < STAGES_PER_MAP) {
          this.selectedStage = cfg.stage + 1;
        }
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
