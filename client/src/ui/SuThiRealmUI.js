import {
  calculateSuthiStats,
  getSuthiUpgradeCost,
  MAX_SUTHI_UPGRADE_LEVEL,
  SUTHI_CLASS_LIST,
  SUTHI_CLASSES,
  SUTHI_UPGRADE_LIST,
} from '../../../shared/suthiRaid.js';
import { HARVEST_COOLDOWN_SECONDS } from '../../../shared/multiverse.js';
import { audioManager } from '../core/audioManager.js';
import { SuThiArena3D } from '../scene/SuThiArena3D.js';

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

const CLASS_PORTRAIT_IMG = {
  cavalry: '/realms/suthi_cavalry.png',
  catapult: '/realms/suthi_catapult.png',
  pyro_archer: '/realms/suthi_archer.png',
};

/**
 * Giao diện Đấu Trường Hành Động 3D (3D Action Boss Raid) của Sử Thi Giới:
 * - Khởi tạo SuThiArena3D (Three.js) full-view, giữ sống liên tục khi mở các ngăn kéo Quân Trang / BXH / Rương.
 * - HUD mỏng trong suốt: Thanh HP/Giáp Ma Vương (trên giữa), Top 5 DPS (trên phải),
 *   Virtual Joystick 360° (dưới trái), 3 nút MOBA Đánh / Lộn Né / Tuyệt Kỹ (dưới phải).
 * - Gọi arena3d.dispose() sạch WebGLRenderer & bộ nhớ khi rời Sử Thi Giới.
 */
export class SuThiRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;
    this.isLoggedIn = false;
    this.myPlayerId = null;
    this.myDisplayName = 'Chiến Binh';
    this.mvProfile = null;
    this.state = null; // { profile, stats, upgradeCosts, milestones, combat, boss, players, multiverse }
    this.players = [];
    this.lbData = null;
    this.openDrawer = null; // null | 'gear' | 'leaderboard' | 'milestones'
    this.victoryModalReport = null;
    this.loadError = '';
    this.busyAction = false;
    this.statusMsg = '';
    this.statusIsErr = false;

    // Đồng hồ cục bộ
    this.localCooldownUntilMs = 0;
    this.localStunUntilMs = 0;
    this.localBrokenUntilMs = 0;
    this.localBuffUntilMs = 0;
    this.localRespawnUntilMs = 0;
    this.activeAoeBannerUntilMs = 0;
    this.activeAoeBannerText = '';
    this.tickTimer = null;

    // Engine Three.js 3D độc lập
    this.arena3d = null;
    this.mountedStageDom = false;
    this.joyActivePointerId = null;

    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';
  }

  setContext({ isLoggedIn, myPlayerId, myDisplayName, mvProfile }) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (myPlayerId !== undefined) this.myPlayerId = myPlayerId;
    if (myDisplayName !== undefined) this.myDisplayName = myDisplayName;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
    if (this.state && mvProfile) {
      this.state.multiverse = mvProfile;
    }
  }

  setMessage(text, isError = false) {
    this.statusMsg = text || '';
    this.statusIsErr = Boolean(isError);
    const el = this.mountEl?.querySelector('#st-3d-toast');
    if (el) {
      el.textContent = this.statusMsg;
      el.className = `st-3d-toast ${this.statusMsg ? 'show' : ''} ${this.statusIsErr ? 'err' : 'ok'}`;
      clearTimeout(this.toastTimer);
      if (this.statusMsg) {
        this.toastTimer = setTimeout(() => {
          el.classList.remove('show');
        }, 2800);
      }
    }
  }

  syncBossTimersFromState(boss, combat) {
    const now = Date.now();
    if (boss) {
      this.localBrokenUntilMs = boss.isBroken ? now + (boss.brokenRemainingMs || 0) : 0;
      this.localBuffUntilMs = boss.isServerBuffed ? now + (boss.serverBuffRemainingMs || 0) : 0;
      this.localRespawnUntilMs =
        boss.status === 'respawning' ? now + (boss.respawnRemainingMs || 0) : 0;
    }
    if (combat) {
      if ((combat.stunRemainingMs || 0) > 0) {
        this.localStunUntilMs = Math.max(this.localStunUntilMs, now + combat.stunRemainingMs);
      } else if (combat.stunRemainingMs === 0) {
        this.localStunUntilMs = 0;
      }
    }
    this.syncArena3DBossFlags();
  }

  syncArena3DBossFlags() {
    if (!this.arena3d || !this.state?.boss) return;
    const now = Date.now();
    this.arena3d.setBossFlags({
      status: this.state.boss.status,
      isBroken: this.localBrokenUntilMs > now,
      isServerBuffed: this.localBuffUntilMs > now,
    });
  }

  async openAndLoad() {
    this.setMessage('');
    this.loadError = '';
    this.openDrawer = null;
    this.victoryModalReport = null;
    this.mountedStageDom = false;
    this.disposeArena3D();
    this.startTickLoop();
    this.renderShell();

    if (this.isLoggedIn) {
      const res = await this.handlers.onFetchState?.();
      if (res?.ok) {
        this.state = res;
        this.loadError = '';
        this.players = Array.isArray(res.players) ? res.players : [];
        this.syncBossTimersFromState(res.boss, res.combat);
        this.renderShell();
      } else {
        this.loadError = res?.error || 'Không thể kết nối tới Đấu Trường 3D Hỏa Ngục.';
        this.renderShell();
      }
    }
  }

  close() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.openDrawer = null;
    this.mountedStageDom = false;
    this.disposeArena3D();
  }

  disposeArena3D() {
    if (this.arena3d) {
      this.arena3d.dispose();
      this.arena3d = null;
    }
  }

  startTickLoop() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (this.state && this.mountedStageDom) {
        this.updateLiveHudDom();
      }
    }, 90);
  }

  getHarvestCooldownLeft() {
    const lastAt = Number(this.mvProfile?.lastHarvestMap?.suthi) || 0;
    if (!lastAt) return 0;
    const elapsed = Math.floor((Date.now() - lastAt) / 1000);
    return Math.max(0, HARVEST_COOLDOWN_SECONDS - elapsed);
  }

  // ===== REALTIME SOCKET HOOKS =====
  applyRealtimePlayers(players) {
    if (!Array.isArray(players)) return;
    this.players = players;
    this.arena3d?.syncPlayersList(players);
  }

  applyRealtimePlayerSync3D(pkt) {
    if (!pkt) return;
    this.arena3d?.applyRemotePlayerSync(pkt);
  }

  applyRealtimeBossAoe(aoe) {
    if (!aoe) return;
    audioManager.play('event');
    this.activeAoeBannerText = `${aoe.name} — NÉ KHỎI VÙNG ĐỎ!`;
    this.activeAoeBannerUntilMs = Date.now() + (aoe.telegraphMs || 2500);
    this.arena3d?.startBossAoe(aoe);
    this.updateLiveHudDom();
  }

  applyRealtimeDodge(_payload) {
    // Đã hiển thị hiệu ứng trực tiếp trong 3D khi né hoàn hảo
  }

  applyRealtimeBossState(boss) {
    if (!boss || !this.state) return;
    const prevStatus = this.state.boss?.status;
    this.state.boss = boss;
    this.syncBossTimersFromState(boss, null);

    if (prevStatus === 'respawning' && boss.status === 'active') {
      this.victoryModalReport = null;
      this.renderVictoryOverlay();
    }
    this.updateLiveHudDom();
  }

  applyRealtimeHitEvent(ev) {
    if (!ev || !this.state) return;
    if (this.state.boss) {
      this.state.boss.currentHp = ev.bossHp;
      this.state.boss.maxHp = ev.bossMaxHp;
      this.state.boss.currentArmor = ev.bossArmor;
      this.state.boss.maxArmor = ev.bossMaxArmor;
      if (Array.isArray(ev.topDamage)) {
        this.state.boss.topDamage = ev.topDamage;
      }
    }

    this.arena3d?.playHitEvent(ev);

    if (ev.justBrokeArmor) {
      audioManager.play('dia_liet');
      this.showCenterCallout('💥 BOSS VỠ GIÁP! SÁT THƯƠNG x1.8!', 'break');
    } else if (ev.actionType === 'skill') {
      if (ev.classId === 'cavalry') this.showCenterCallout('💥 XUNG PHONG PHÁ TRẬN!', 'ult');
      else if (ev.classId === 'catapult') this.showCenterCallout('☄️ OANH TẠC THIÊN THẠCH!', 'ult');
      else this.showCenterCallout('🏹 MƯA TÊN HIỆU LỆNH (+20% ST TOÀN ĐỘI)!', 'buff');
    }
    this.updateLiveHudDom();
  }

  applyRealtimeEnrageResolved(_payload) {
    // 3D AoE xử lý va chạm trực tiếp theo vị trí người chơi
  }

  applyRealtimeBossDefeated(report) {
    if (!report) return;
    audioManager.play('victory');
    this.victoryModalReport = report;
    this.arena3d?.playBossDefeated3D();
    this.showCenterCallout(`🏆 HẠ GỤC ${report.bossName.toUpperCase()}!`, 'victory');
    this.renderVictoryOverlay();

    this.handlers.onFetchState?.().then((res) => {
      if (res?.ok) {
        this.state = res;
        this.players = Array.isArray(res.players) ? res.players : this.players;
        this.syncBossTimersFromState(res.boss, res.combat);
        this.updateLiveHudDom();
        if (this.openDrawer) this.renderDrawerModal();
      }
    });
  }

  // ===== ACTIONS =====
  async handleAttack(type) {
    if (this.busyAction || !this.state) return;
    if (type === 'attack') {
      const stats = this.state.stats || calculateSuthiStats(this.state.profile);
      this.localCooldownUntilMs = Date.now() + stats.cooldownMs;
    }
    this.busyAction = true;
    this.updateLiveHudDom();

    const res = await this.handlers.onAction?.(type, this.isDevMode);
    this.busyAction = false;

    if (res?.ok) {
      this.state.boss = res.boss || this.state.boss;
      this.state.combat = res.combat || this.state.combat;
      this.state.profile = res.profile || this.state.profile;
      this.state.stats = res.stats || this.state.stats;
      if (res.milestones) this.state.milestones = res.milestones;
      if (res.multiverse) this.state.multiverse = res.multiverse;
      this.syncBossTimersFromState(this.state.boss, this.state.combat);

      audioManager.play(type === 'skill' ? 'thien_thach' : res.hit?.isCrit ? 'kick' : 'hop');
      this.updateLiveHudDom();
    } else if (res) {
      if (res.combat) this.state.combat = res.combat;
      if (res.boss) this.state.boss = res.boss;
      this.syncBossTimersFromState(this.state.boss, this.state.combat);
      if (res.error) this.setMessage(res.error, true);
      this.updateLiveHudDom();
    }
  }

  async handleSelectClass(classId) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = await this.handlers.onSelectClass?.(classId);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play('click');
      this.state.profile = res.profile;
      this.state.stats = res.stats;
      this.arena3d?.setLocalClass(classId);
      this.setMessage(res.message, false);
      this.updateLiveHudDom();
      if (this.openDrawer) this.renderDrawerModal();
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
  }

  async handleUpgradeGear(upgradeKey) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = await this.handlers.onUpgradeGear?.(upgradeKey);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play('realm_harvest');
      this.state.profile = res.profile;
      this.state.stats = res.stats;
      this.state.upgradeCosts = res.upgradeCosts;
      this.state.multiverse = res.multiverse;
      this.setMessage(res.message, false);
      this.updateLiveHudDom();
      if (this.openDrawer) this.renderDrawerModal();
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
  }

  async handleClaimMilestone(milestoneId) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = await this.handlers.onClaimMilestone?.(milestoneId);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play('victory');
      this.state.profile = res.profile;
      this.state.milestones = res.milestones;
      this.state.multiverse = res.multiverse;
      this.setMessage(res.message, false);
      this.updateLiveHudDom();
      if (this.openDrawer) this.renderDrawerModal();
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
  }

  async handleQuickHarvest() {
    const res = await this.handlers.onQuickHarvest?.();
    if (res?.ok) {
      audioManager.play('realm_harvest');
      if (res.profile) {
        this.mvProfile = res.profile;
        if (this.state) this.state.multiverse = res.profile;
      }
      this.setMessage(res.message || '🔥 Khai thác Hồn Dung Nham thành công!', false);
      this.updateLiveHudDom();
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
  }

  async openOverlayDrawer(kind) {
    audioManager.play('click');
    this.openDrawer = this.openDrawer === kind ? null : kind;
    this.renderDrawerModal();
    if (this.openDrawer === 'leaderboard') {
      const res = await this.handlers.onFetchLeaderboard?.();
      if (res?.ok) {
        this.lbData = res;
        if (this.openDrawer === 'leaderboard') this.renderDrawerModal();
      }
    }
  }

  // ===== 3D PROJECTED FLOATING NUMBERS & CALLOUTS =====
  spawnProjectedDamageNumber(ev, pt, isMine) {
    const layer = this.mountEl?.querySelector('#st-3d-float-layer');
    if (!layer || !pt) return;

    const el = document.createElement('div');
    const classes = ['st-3d-dmg'];
    if (ev.actionType === 'skill') classes.push('ult');
    else if (ev.isCrit) classes.push('crit');
    else if (!isMine) classes.push('ally');
    el.className = classes.join(' ');
    el.style.left = `${pt.x.toFixed(1)}px`;
    el.style.top = `${pt.y.toFixed(1)}px`;

    let txt = `-${fmtNum(ev.damage)}`;
    if (ev.justBrokeArmor) txt = `💥 VỠ GIÁP -${fmtNum(ev.damage)}`;
    else if (ev.actionType === 'skill') txt = `🔥 -${fmtNum(ev.damage)}`;
    else if (ev.isCrit) txt = `⚡ ${fmtNum(ev.damage)}!`;
    if (!isMine) {
      el.innerHTML = `<span class="st-dmg-who">${escapeHtml(ev.playerName)}</span> ${txt}`;
    } else {
      el.textContent = txt;
    }

    layer.appendChild(el);
    setTimeout(() => el.remove(), 920);
    while (layer.children.length > 22) layer.firstChild?.remove();
  }

  spawnProjectedBadge(text, pt, kind = 'dodge') {
    const layer = this.mountEl?.querySelector('#st-3d-float-layer');
    if (!layer) return;
    const el = document.createElement('div');
    el.className = `st-3d-dmg badge-${kind}`;
    el.style.left = `${(pt?.x ?? layer.clientWidth * 0.5).toFixed(1)}px`;
    el.style.top = `${(pt?.y ?? layer.clientHeight * 0.58).toFixed(1)}px`;
    el.textContent = text;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1150);
  }

  showCenterCallout(text, kind = 'ult') {
    const box = this.mountEl?.querySelector('#st-3d-callout');
    if (!box) return;
    box.textContent = text;
    box.className = `st-arena-callout show kind-${kind}`;
    clearTimeout(this.calloutTimer);
    this.calloutTimer = setTimeout(() => {
      box.className = 'st-arena-callout';
    }, 1700);
  }

  // ===== RENDER FULL-VIEW 3D SHELL (CHỈ DỰNG 1 LẦN ĐỂ GIỮ SÓNG WEBGL 60FPS) =====
  renderShell() {
    if (!this.mountEl) return;

    if (!this.isLoggedIn) {
      this.disposeArena3D();
      this.mountedStageDom = false;
      this.mountEl.innerHTML = `
        <div class="glass st-login-box">
          <img src="/realms/suthi_boss.png" alt="Ma Vương Dung Nham" class="st-login-boss-art" />
          <h3>🔥 ĐẤU TRƯỜNG HÀNH ĐỘNG 3D — SĂN MA VƯƠNG DUNG NHAM</h3>
          <p>Đăng nhập để điều khiển trực tiếp <strong>Kỵ Binh Thiết Giáp</strong>, <strong>Pháo Đá Công Thành</strong> hoặc <strong>Cung Thủ Hỏa Long</strong> 3D, chạy né mưa thiên thạch và hợp lực hạ Boss Thế Giới cùng toàn server!</p>
          <button id="st-btn-login" type="button" class="btn btn-gold">🔑 Đăng nhập ngay</button>
        </div>
      `;
      this.mountEl.querySelector('#st-btn-login')?.addEventListener('click', () => {
        this.handlers.onRequireLogin?.();
      });
      return;
    }

    if (!this.state) {
      this.mountedStageDom = false;
      this.mountEl.innerHTML = `
        <div class="glass st-login-box">
          <p>${
            this.loadError
              ? `⚠️ ${escapeHtml(this.loadError)}`
              : '🌋 Đang khởi tạo Đấu Trường 3D Hỏa Ngục...'
          }</p>
          ${
            this.loadError
              ? '<button id="st-btn-retry" type="button" class="btn btn-gold">🔄 Thử tải lại</button>'
              : ''
          }
        </div>
      `;
      this.mountEl.querySelector('#st-btn-retry')?.addEventListener('click', () => this.openAndLoad());
      return;
    }

    if (this.mountedStageDom && this.arena3d) {
      this.updateLiveHudDom();
      return;
    }

    const boss = this.state.boss || {};
    const stats = this.state.stats || calculateSuthiStats(this.state.profile);

    this.mountEl.innerHTML = `
      <div class="st-3d-wrapper">
        <!-- FULL-VIEW THREE.JS 3D CANVAS CONTAINER -->
        <div id="st-3d-canvas-host" class="st-3d-canvas-host"></div>

        <!-- LỚP SỐ SÁT THƯƠNG CHIẾU TỪ 3D -->
        <div id="st-3d-float-layer" class="st-3d-float-layer"></div>
        <div id="st-3d-callout" class="st-arena-callout"></div>
        <div id="st-3d-toast" class="st-3d-toast"></div>

        <!-- HUD TRÊN GIỮA: THANH HP & GIÁP MA VƯƠNG -->
        <div class="st-hud-boss-top">
          <div class="st-hud-boss-title">
            <strong id="st-hud-bname">🌋 ${escapeHtml(boss.bossName || 'Ma Vương Dung Nham')} — LV.${boss.bossLevel || 1}</strong>
            <span id="st-hud-raiders" class="st-raiders-chip">👥 ${Math.max(1, boss.activeRaiders || 1)}</span>
          </div>
          <div class="st-bar-track hp st-arena-hp">
            <div id="st-hp-fill" class="st-bar-fill hp" style="width:100%"></div>
            <span id="st-hp-text" class="st-bar-inner-txt">-- / -- HP</span>
          </div>
          <div class="st-bar-track armor st-arena-armor">
            <div id="st-armor-fill" class="st-bar-fill armor" style="width:100%"></div>
            <span id="st-armor-text" class="st-bar-inner-txt sm">🛡️ Giáp: 100/100</span>
          </div>
          <div class="st-hud-status-row">
            <span id="st-broken-banner" class="st-mini-tag break hidden">💥 VỠ GIÁP x1.8!</span>
            <span id="st-server-buff" class="st-mini-tag buff hidden">🏹 +20% ST TOÀN ĐỘI</span>
            <span id="st-aoe-banner" class="st-mini-tag aoe hidden">⚠️ NÉ VÙNG ĐỎ!</span>
            <span id="st-respawn-banner" class="st-mini-tag respawn hidden">💀 Boss hồi sinh sau 25s</span>
            <span id="st-mixamo-pill" class="st-mini-tag buff hidden">⏳ Đang nạp 3D Mixamo...</span>
          </div>
        </div>

        <!-- HUD TRÊN PHẢI: TOP 5 DPS + CÁC NÚT MỞ NGĂN KÉO -->
        <div class="st-hud-topright">
          <div class="st-hud-menu-btns">
            <button id="st-open-gear" type="button" class="st-hud-chip-btn">🛡️ Binh Chủng & Quân Trang</button>
            <button id="st-open-milestones" type="button" class="st-hud-chip-btn">🎁 Rương <span id="st-ms-badge" class="st-badge-dot hidden">0</span></button>
            <button id="st-open-lb" type="button" class="st-hud-chip-btn">🏆 BXH</button>
            <button id="st-btn-harvest" type="button" class="st-hud-chip-btn">🌋 Hồn</button>
            ${
              this.isDevMode
                ? `<button id="st-dev-souls" type="button" class="st-hud-chip-btn dev">⚡ +500 🔥</button>
                   <button id="st-dev-aoe" type="button" class="st-hud-chip-btn dev">☄️ Test Thiên Thạch</button>`
                : ''
            }
          </div>
          <div class="st-hud-dps-box">
            <div class="st-c5-title">🔥 TOP 5 DPS ĐỢT NÀY</div>
            <div id="st-corner-top5" class="st-c5-list"></div>
          </div>
        </div>

        <!-- CẢNH BÁO CHOÁNG -->
        <div id="st-stun-banner" class="st-3d-stun-pill hidden">⚡ ĐANG BỊ CHOÁNG!</div>

        <!-- GÓC DƯỚI TRÁI: VIRTUAL JOYSTICK 360° + HƯỚNG DẪN PHÍM PC -->
        <div class="st-hud-bottomleft">
          <div id="st-joystick-base" class="st-joystick-base" aria-label="Joystick di chuyển 360 độ">
            <div id="st-joystick-knob" class="st-joystick-knob"></div>
          </div>
          <div class="st-pc-hints">WASD: Chạy • Space: Lộn Né • J/Click: Đánh • K: Tuyệt Kỹ</div>
        </div>

        <!-- GÓC DƯỚI PHẢI: 3 NÚT HÀNH ĐỘNG MOBA (ĐÁNH / LỘN NÉ / TUYỆT KỸ) -->
        <div class="st-hud-bottomright">
          <button id="st-moba-dash" type="button" class="st-moba-btn dash">
            <span class="st-mb-ico">💨</span>
            <span class="st-mb-lbl">LỘN NÉ</span>
            <small id="st-dash-cd" class="st-mb-cd"></small>
          </button>
          <button id="st-moba-skill" type="button" class="st-moba-btn skill">
            <span class="st-mb-ico">🔥</span>
            <span id="st-skill-lbl" class="st-mb-lbl">TUYỆT KỸ</span>
            <small id="st-skill-rage" class="st-mb-cd">0%</small>
          </button>
          <button id="st-moba-attack" type="button" class="st-moba-btn attack">
            <span class="st-mb-ico">⚔️</span>
            <span class="st-mb-lbl">ĐÁNH</span>
            <small id="st-atk-cd" class="st-mb-cd">${stats.classDef.icon}</small>
          </button>
        </div>

        <!-- NGĂN KÉO OVERLAY (QUÂN TRANG / BXH / RƯƠNG) PHỦ LÊN TRÊN CANVAS 3D -->
        <div id="st-drawer-overlay" class="st-drawer-overlay hidden"></div>
        <!-- BẢNG VINH DANH BOSS CHẾT -->
        <div id="st-victory-overlay" class="st-victory-modal hidden"></div>
      </div>
    `;

    this.mountedStageDom = true;
    this.initArena3DEngine();
    this.bindStageEvents();
    this.updateLiveHudDom();
  }

  initArena3DEngine() {
    const host = this.mountEl?.querySelector('#st-3d-canvas-host');
    if (!host) return;
    this.disposeArena3D();

    const prof = this.state?.profile || {};
    this.arena3d = new SuThiArena3D(host, {
      myPlayerId: this.myPlayerId,
      myDisplayName: this.myDisplayName || 'Chiến Binh',
      initialClassId: prof.selectedClass || 'cavalry',
      onPlayerMove: (pkt) => this.handlers.onPlayerMove3D?.(pkt),
      onRequestAction: (type) => this.handleAttack(type),
      onDash: () => audioManager.play('cong_khong_gian'),
      onRangeHint: (msg) => this.setMessage(msg, false),
      onMixamoStatus: (phase, text) => {
        const pill = this.mountEl?.querySelector('#st-mixamo-pill');
        if (!pill) return;
        clearTimeout(this.mixamoPillTimer);
        if (!text) {
          pill.classList.add('hidden');
          return;
        }
        pill.textContent = text;
        pill.classList.remove('hidden');
        if (phase === 'ready') {
          this.mixamoPillTimer = setTimeout(() => {
            pill.classList.add('hidden');
          }, 2600);
        }
      },
      onSpawnDamageNumber: (ev, pt, isMine) => this.spawnProjectedDamageNumber(ev, pt, isMine),
      onPerfectDodge: async (aoeId, pt) => {
        audioManager.play('bat_quai');
        this.spawnProjectedBadge('⚡ NÉ HOÀN HẢO! +30 NỘ', pt, 'dodge');
        const res = await this.handlers.onPerfectDodge3D?.(aoeId);
        if (res?.ok && res.combat && this.state) {
          this.state.combat = res.combat;
          this.updateLiveHudDom();
        }
      },
      onAoeHit: async (aoeId, pt) => {
        audioManager.play('thien_thach');
        this.localStunUntilMs = Date.now() + 3000;
        this.spawnProjectedBadge('💥 DÍNH CHIÊU! CHOÁNG 3s', pt, 'stun');
        const res = await this.handlers.onAoeStun3D?.(aoeId);
        if (res?.ok && res.combat && this.state) {
          this.state.combat = res.combat;
          this.syncBossTimersFromState(null, res.combat);
        }
      },
    });

    this.arena3d.syncPlayersList(this.players);
    this.syncArena3DBossFlags();
  }

  bindStageEvents() {
    // 3 nút hành động MOBA
    this.mountEl.querySelector('#st-moba-attack')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.arena3d?.triggerAttack();
    });
    this.mountEl.querySelector('#st-moba-dash')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.arena3d?.triggerDash();
    });
    this.mountEl.querySelector('#st-moba-skill')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.arena3d?.triggerSkill();
    });

    // Virtual Joystick cảm ứng đa điểm + kéo chuột
    const base = this.mountEl.querySelector('#st-joystick-base');
    const knob = this.mountEl.querySelector('#st-joystick-knob');
    if (base && knob) {
      const maxR = 38;
      const updateStick = (clientX, clientY) => {
        const rect = base.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        this.arena3d?.setJoystickVector(dx / maxR, dy / maxR);
      };
      const resetStick = () => {
        this.joyActivePointerId = null;
        knob.style.transform = 'translate(0px, 0px)';
        this.arena3d?.setJoystickVector(0, 0);
      };

      base.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        base.setPointerCapture?.(e.pointerId);
        this.joyActivePointerId = e.pointerId;
        updateStick(e.clientX, e.clientY);
      });
      base.addEventListener('pointermove', (e) => {
        if (this.joyActivePointerId !== e.pointerId) return;
        e.preventDefault();
        updateStick(e.clientX, e.clientY);
      });
      base.addEventListener('pointerup', (e) => {
        if (this.joyActivePointerId === e.pointerId) resetStick();
      });
      base.addEventListener('pointercancel', resetStick);
    }

    // Các nút ngăn kéo HUD trên phải
    this.mountEl.querySelector('#st-open-gear')?.addEventListener('click', () => this.openOverlayDrawer('gear'));
    this.mountEl.querySelector('#st-open-milestones')?.addEventListener('click', () => this.openOverlayDrawer('milestones'));
    this.mountEl.querySelector('#st-open-lb')?.addEventListener('click', () => this.openOverlayDrawer('leaderboard'));
    this.mountEl.querySelector('#st-btn-harvest')?.addEventListener('click', () => this.handleQuickHarvest());

    // Dev test buttons (?dev=1)
    this.mountEl.querySelector('#st-dev-souls')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevAddSouls?.(500);
      if (res?.ok) {
        audioManager.play('realm_harvest');
        if (res.multiverse) this.state.multiverse = res.multiverse;
        this.setMessage(res.message, false);
        if (this.openDrawer) this.renderDrawerModal();
      }
    });
    this.mountEl.querySelector('#st-dev-aoe')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevTriggerEnrage?.();
      if (res?.ok) {
        this.setMessage(res.message, false);
      } else if (res?.error) {
        this.setMessage(res.error, true);
      }
    });
  }

  // ===== CẬP NHẬT HUD NHẸ 90MS (KHÔNG BAO GIỜ XÂY LẠI CANVAS 3D) =====
  updateLiveHudDom() {
    if (!this.state || !this.mountedStageDom || !this.mountEl) return;
    const now = Date.now();
    const boss = this.state.boss || {};
    const combat = this.state.combat || { rage: 0 };
    const stats = this.state.stats || calculateSuthiStats(this.state.profile);

    // Boss title & HP/Armor
    const bNameEl = this.mountEl.querySelector('#st-hud-bname');
    if (bNameEl) bNameEl.textContent = `🌋 ${boss.bossName || 'Ma Vương Dung Nham'} — LV.${boss.bossLevel || 1}`;
    const rEl = this.mountEl.querySelector('#st-hud-raiders');
    if (rEl) rEl.textContent = `👥 ${Math.max(this.players.length || 1, boss.activeRaiders || 1)} chiến binh`;

    const hpPct = boss.maxHp > 0 ? Math.max(0, Math.min(100, (boss.currentHp / boss.maxHp) * 100)) : 0;
    const hpFill = this.mountEl.querySelector('#st-hp-fill');
    const hpTxt = this.mountEl.querySelector('#st-hp-text');
    if (hpFill) hpFill.style.width = `${hpPct.toFixed(2)}%`;
    if (hpTxt) hpTxt.textContent = `${fmtNum(boss.currentHp)} / ${fmtNum(boss.maxHp)} HP (${hpPct.toFixed(1)}%)`;

    const brokenLeftMs = Math.max(0, this.localBrokenUntilMs - now);
    const isBroken = brokenLeftMs > 0;
    const armorPct = boss.maxArmor > 0 && !isBroken ? Math.max(0, Math.min(100, (boss.currentArmor / boss.maxArmor) * 100)) : 0;
    const armorFill = this.mountEl.querySelector('#st-armor-fill');
    const armorTxt = this.mountEl.querySelector('#st-armor-text');
    if (armorFill) armorFill.style.width = `${armorPct.toFixed(1)}%`;
    if (armorTxt) {
      // Tránh lặp 2 dòng "VỠ GIÁP x1.8": thanh giáp chỉ hiển thị trị số giáp, huy hiệu VỠ GIÁP hiển thị gọn bên dưới
      armorTxt.textContent = isBroken
        ? `🛡️ Giáp Hắc Diện: 0/${boss.maxArmor ?? 100}`
        : `🛡️ Giáp Hắc Diện: ${boss.currentArmor ?? 100}/${boss.maxArmor ?? 100}`;
    }

    const brokenEl = this.mountEl.querySelector('#st-broken-banner');
    if (brokenEl) {
      brokenEl.classList.toggle('hidden', !isBroken);
      if (isBroken) brokenEl.textContent = `💥 VỠ GIÁP x1.8 (${(brokenLeftMs / 1000).toFixed(1)}s)`;
    }

    const buffLeftMs = Math.max(0, this.localBuffUntilMs - now);
    const buffEl = this.mountEl.querySelector('#st-server-buff');
    if (buffEl) {
      buffEl.classList.toggle('hidden', buffLeftMs <= 0);
      if (buffLeftMs > 0) buffEl.textContent = `🏹 +20% ST TOÀN ĐỘI (${(buffLeftMs / 1000).toFixed(1)}s)`;
    }

    const aoeLeftMs = Math.max(0, this.activeAoeBannerUntilMs - now);
    const aoeEl = this.mountEl.querySelector('#st-aoe-banner');
    if (aoeEl) {
      aoeEl.classList.toggle('hidden', aoeLeftMs <= 0);
      if (aoeLeftMs > 0) aoeEl.textContent = `${this.activeAoeBannerText} (${(aoeLeftMs / 1000).toFixed(1)}s)`;
    }

    const respLeftMs = Math.max(0, this.localRespawnUntilMs - now);
    const respEl = this.mountEl.querySelector('#st-respawn-banner');
    if (respEl) {
      const showResp = boss.status === 'respawning';
      respEl.classList.toggle('hidden', !showResp);
      if (showResp) respEl.textContent = `💀 Boss Lv.${(boss.bossLevel || 1) + 1} hồi sinh sau ${Math.ceil(respLeftMs / 1000)}s`;
    }

    this.syncArena3DBossFlags();

    // Unclaimed milestone dot
    const unclaimed = (this.state.milestones || []).filter((m) => m.unlocked && !m.claimed).length;
    const msBadge = this.mountEl.querySelector('#st-ms-badge');
    if (msBadge) {
      msBadge.classList.toggle('hidden', unclaimed <= 0);
      msBadge.textContent = String(unclaimed);
    }

    // Harvest button cooldown
    const hBtn = this.mountEl.querySelector('#st-btn-harvest');
    if (hBtn) {
      const hLeft = this.getHarvestCooldownLeft();
      hBtn.disabled = hLeft > 0;
      hBtn.textContent = hLeft > 0 ? `🌋 ${hLeft}s` : '🌋 Hồn';
    }

    // Stun pill + MOBA Action Buttons
    const dashInfo = this.arena3d?.getDashState() || { cooldownLeft: 0, stunTimeLeft: 0 };
    const stunLeftSec = Math.max(dashInfo.stunTimeLeft || 0, Math.max(0, this.localStunUntilMs - now) / 1000);
    const isStunned = stunLeftSec > 0.05;
    const stunEl = this.mountEl.querySelector('#st-stun-banner');
    if (stunEl) {
      stunEl.classList.toggle('hidden', !isStunned);
      if (isStunned) stunEl.textContent = `⚡ BỊ CHOÁNG! (${stunLeftSec.toFixed(1)}s)`;
    }

    const atkCdMs = Math.max(0, this.localCooldownUntilMs - now);
    const atkBtn = this.mountEl.querySelector('#st-moba-attack');
    const atkCdEl = this.mountEl.querySelector('#st-atk-cd');
    if (atkBtn) atkBtn.disabled = boss.status !== 'active' || isStunned || atkCdMs > 0 || this.busyAction;
    if (atkCdEl) atkCdEl.textContent = atkCdMs > 0 ? `${(atkCdMs / 1000).toFixed(1)}s` : stats.classDef.icon;

    const dashBtn = this.mountEl.querySelector('#st-moba-dash');
    const dashCdEl = this.mountEl.querySelector('#st-dash-cd');
    if (dashBtn) dashBtn.disabled = isStunned || dashInfo.cooldownLeft > 0;
    if (dashCdEl) dashCdEl.textContent = dashInfo.cooldownLeft > 0 ? `${dashInfo.cooldownLeft.toFixed(1)}s` : 'Space';

    const rage = Math.max(0, Math.min(100, Math.floor(combat.rage || 0)));
    const skillBtn = this.mountEl.querySelector('#st-moba-skill');
    const skillRageEl = this.mountEl.querySelector('#st-skill-rage');
    const skillReady = rage >= 100 && boss.status === 'active' && !isStunned;
    if (skillBtn) {
      skillBtn.disabled = !skillReady || this.busyAction;
      skillBtn.classList.toggle('ready', skillReady);
    }
    if (skillRageEl) skillRageEl.textContent = skillReady ? 'SẴN SÀNG!' : `${rage}%`;

    // Top 5 DPS Corner
    const top5El = this.mountEl.querySelector('#st-corner-top5');
    if (top5El && Array.isArray(boss.topDamage)) {
      const top5 = boss.topDamage.slice(0, 5);
      if (top5.length === 0) {
        top5El.innerHTML = `<div class="st-c5-empty">Bấm J / Click để tấn công Boss!</div>`;
      } else {
        top5El.innerHTML = top5
          .map((e) => {
            const cls = SUTHI_CLASSES[e.classId] || SUTHI_CLASSES.cavalry;
            const isMe = e.playerId === this.myPlayerId;
            return `
              <div class="st-c5-row ${isMe ? 'me' : ''}">
                <span class="st-c5-rank">#${e.rank}</span>
                <span class="st-c5-name">${cls.icon} ${escapeHtml(e.name)}</span>
                <strong>${fmtNum(e.damage)}</strong>
              </div>
            `;
          })
          .join('');
      }
    }
  }

  // ===== OVERLAY DRAWER MODAL (QUÂN TRANG / BXH / RƯƠNG) =====
  renderDrawerModal() {
    const overlay = this.mountEl?.querySelector('#st-drawer-overlay');
    if (!overlay) return;
    if (!this.openDrawer) {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
      return;
    }

    const stats = this.state.stats || calculateSuthiStats(this.state.profile);
    const lavaSouls = this.state.multiverse?.lavaSouls ?? this.mvProfile?.lavaSouls ?? 0;

    let title = '';
    let contentHtml = '';
    if (this.openDrawer === 'gear') {
      title = `🛡️ Binh Chủng & Quân Trang • 🔥 ${fmtNum(lavaSouls)} Hồn Dung Nham`;
      contentHtml = this.buildGearDrawerHtml(stats, lavaSouls);
    } else if (this.openDrawer === 'milestones') {
      title = `🎁 Rương Mốc Sát Thương Cá Nhân • Tổng ST: ${fmtNum(this.state.profile?.totalBossDamage || 0)}`;
      contentHtml = this.buildMilestonesDrawerHtml();
    } else {
      title = '🏆 Bảng Chiến Thần Hỏa Ngục';
      contentHtml = this.buildLeaderboardDrawerHtml();
    }

    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="glass st-drawer-card">
        <div class="st-drawer-head">
          <strong>${title}</strong>
          <button id="st-drawer-close" type="button" class="btn btn-ghost" style="padding:5px 11px; font-size:12px;">✕ Đóng (Quay lại 3D)</button>
        </div>
        <div class="st-drawer-body">${contentHtml}</div>
      </div>
    `;

    overlay.querySelector('#st-drawer-close')?.addEventListener('click', () => {
      this.openDrawer = null;
      this.renderDrawerModal();
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        this.openDrawer = null;
        this.renderDrawerModal();
      }
    });

    overlay.querySelectorAll('.st-pick-class-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.handleSelectClass(btn.dataset.class));
    });
    overlay.querySelectorAll('.st-upgrade-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.handleUpgradeGear(btn.dataset.upg));
    });
    overlay.querySelectorAll('.st-claim-ms-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.handleClaimMilestone(btn.dataset.ms));
    });
  }

  buildGearDrawerHtml(stats, lavaSouls) {
    const prof = this.state.profile || {};
    const costs = this.state.upgradeCosts || {
      weapon: getSuthiUpgradeCost('weapon', prof.weaponLevel),
      armor: getSuthiUpgradeCost('armor', prof.armorLevel),
      siege: getSuthiUpgradeCost('siege', prof.siegeLevel),
    };
    const lvByKey = {
      weapon: prof.weaponLevel || 1,
      armor: prof.armorLevel || 1,
      siege: prof.siegeLevel || 1,
    };

    return `
      <div class="st-gear-layout">
        <div class="st-stats-banner">
          <div class="st-stat-cell"><span>Lực Chiến</span><strong>${fmtNum(stats.siegePower)}</strong></div>
          <div class="st-stat-cell"><span>Sát Thương</span><strong>${fmtNum(stats.baseDamage)}</strong></div>
          <div class="st-stat-cell"><span>Bạo Kích</span><strong>${Math.round(stats.critChance * 100)}%</strong></div>
          <div class="st-stat-cell"><span>Phá Giáp</span><strong>${stats.armorDamage} 🛡️</strong></div>
          <div class="st-stat-cell"><span>Boss Đã Hạ</span><strong>${fmtNum(prof.bossKills || 0)} 💀</strong></div>
          <div class="st-stat-cell"><span>Hồn Hiện Có</span><strong>${fmtNum(lavaSouls)} 🔥</strong></div>
        </div>

        <h4 class="st-section-title">⚔️ Chọn Binh Chủng (Đổi Ngay Mô Hình 3D Trên Sân)</h4>
        <div class="st-class-grid">
          ${SUTHI_CLASS_LIST.map((c) => {
            const active = stats.classId === c.id;
            const imgSrc = CLASS_PORTRAIT_IMG[c.id] || '/realms/suthi_cavalry.png';
            return `
            <div class="st-class-card ${active ? 'active' : ''}">
              <div class="st-class-art-wrap">
                <img src="${imgSrc}" alt="${escapeHtml(c.name)}" class="st-class-art-img" />
              </div>
              <strong>${c.icon} ${escapeHtml(c.name)}</strong>
              <div class="st-class-badge">${escapeHtml(c.badge)}</div>
              <p class="st-class-desc">${escapeHtml(c.roleDesc)}</p>
              <div class="st-class-ult">
                <strong>${c.skillIcon} ${escapeHtml(c.skillName)}</strong>
                <div>${escapeHtml(c.skillDesc)}</div>
              </div>
              <button type="button" class="btn ${active ? 'btn-ghost' : 'btn-gold'} st-pick-class-btn" data-class="${c.id}" ${
              active ? 'disabled' : ''
            }>
                ${active ? '✅ Đang Xuất Trận 3D' : '⚔️ Đổi Binh Chủng Này'}
              </button>
            </div>
          `;
          }).join('')}
        </div>

        <h4 class="st-section-title">🔥 Nâng Cấp Quân Trang (Lv.1 → Lv.${MAX_SUTHI_UPGRADE_LEVEL})</h4>
        <div class="st-upgrade-grid">
          ${SUTHI_UPGRADE_LIST.map((u) => {
            const lv = lvByKey[u.key] || 1;
            const isMax = lv >= u.maxLevel;
            const cost = costs[u.key] || 0;
            const canAfford = !isMax && lavaSouls >= cost;
            return `
            <div class="st-upgrade-card">
              <div class="st-upg-head">
                <span class="st-upg-icon">${u.icon}</span>
                <div>
                  <strong>${escapeHtml(u.name)}</strong>
                  <div class="st-upg-lv">Cấp ${lv} / ${u.maxLevel}</div>
                </div>
              </div>
              <p class="st-upg-desc">${escapeHtml(u.desc)}</p>
              <div class="st-ms-bar"><div style="width:${Math.round((lv / u.maxLevel) * 100)}%"></div></div>
              <button type="button" class="btn ${canAfford ? 'btn-gold' : 'btn-ghost'} st-upgrade-btn" data-upg="${u.key}" ${
              isMax || !canAfford ? 'disabled' : ''
            }>
                ${isMax ? '👑 Tối Đa' : `🔥 Nâng Cấp (${fmtNum(cost)} Hồn)`}
              </button>
            </div>
          `;
          }).join('')}
        </div>
      </div>
    `;
  }

  buildMilestonesDrawerHtml() {
    const totalDmg = this.state.profile?.totalBossDamage || 0;
    const milestones = this.state.milestones || [];
    return `
      <div class="st-milestone-list" style="max-height:none;">
        ${milestones
          .map((m) => {
            const pct = Math.min(100, Math.round((totalDmg / m.target) * 100));
            return `
            <div class="st-ms-item ${m.claimed ? 'claimed' : m.unlocked ? 'ready' : ''}">
              <div class="st-ms-top">
                <strong>${escapeHtml(m.title)} (${m.label})</strong>
                <span class="st-ms-reward">+${m.rewards.lavaSouls}🔥 +${m.rewards.gold}💰 +${m.rewards.timeShards}🌀</span>
              </div>
              <div class="st-ms-bar"><div style="width:${pct}%"></div></div>
              <div class="st-ms-foot">
                <span>${fmtNum(Math.min(totalDmg, m.target))} / ${fmtNum(m.target)} ST</span>
                ${
                  m.claimed
                    ? '<span class="st-ms-done">✅ Đã nhận</span>'
                    : m.unlocked
                    ? `<button type="button" class="btn btn-gold st-claim-ms-btn" data-ms="${m.id}">🎁 Nhận Rương</button>`
                    : `<span class="st-ms-lock">🔒 ${pct}%</span>`
                }
              </div>
            </div>
          `;
          })
          .join('')}
      </div>
    `;
  }

  buildLeaderboardDrawerHtml() {
    const curTop = this.lbData?.currentBossTop || this.state?.boss?.topDamage || [];
    const allTop = this.lbData?.allTimeTop || [];
    return `
      <div class="st-lb-grid">
        <div class="st-lb-card">
          <h4>🔥 Top 10 Sát Thương Boss Hiện Tại</h4>
          ${
            curTop.length === 0
              ? '<div class="tt-empty-mini">Chưa có sát thương nào.</div>'
              : curTop
                  .map((r) => {
                    const cls = SUTHI_CLASSES[r.classId] || SUTHI_CLASSES.cavalry;
                    return `<div class="st-lb-row ${r.playerId === this.myPlayerId ? 'me' : ''}">
                      <span class="st-lb-rank">#${r.rank}</span>
                      <span class="st-lb-name">${cls.icon} ${escapeHtml(r.name)}</span>
                      <strong class="st-lb-val">${fmtNum(r.damage)} ST</strong>
                    </div>`;
                  })
                  .join('')
          }
        </div>
        <div class="st-lb-card">
          <h4>🏆 Top 20 Chiến Thần Toàn Server</h4>
          ${
            allTop.length === 0
              ? '<div class="tt-empty-mini">Đang tải bảng xếp hạng...</div>'
              : allTop
                  .map((r) => {
                    const cls = SUTHI_CLASSES[r.classId] || SUTHI_CLASSES.cavalry;
                    return `<div class="st-lb-row ${r.playerId === this.myPlayerId ? 'me' : ''}">
                      <span class="st-lb-rank">#${r.rank}</span>
                      <div class="st-lb-info">
                        <strong>${cls.icon} ${escapeHtml(r.displayName)}</strong>
                        <small>💀 ${r.bossKills} Boss • ⚔️ LC ${fmtNum(r.siegePower)}</small>
                      </div>
                      <strong class="st-lb-val">${fmtNum(r.totalBossDamage)} ST</strong>
                    </div>`;
                  })
                  .join('')
          }
        </div>
      </div>
    `;
  }

  renderVictoryOverlay() {
    const el = this.mountEl?.querySelector('#st-victory-overlay');
    if (!el) return;
    const rep = this.victoryModalReport;
    if (!rep) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }

    el.classList.remove('hidden');
    el.innerHTML = `
      <div class="st-vm-card">
        <img src="/realms/suthi_boss.png" alt="Boss" style="width:82px; height:82px; border-radius:12px; border:2px solid #fde047; object-fit:cover;" />
        <div class="st-vm-head">🏆 ĐẠI THẮNG! ${escapeHtml(rep.bossName)} LV.${rep.bossLevel} ĐÃ BỊ HẠ!</div>
        <div class="st-vm-killer">⚔️ Last Hit: <strong>${escapeHtml(rep.killerName)}</strong> (+30 🔥 +40 💰 +1 🌀)</div>
        <div class="st-vm-top3">
          ${(rep.top3 || [])
            .map(
              (t) => `<div class="st-vm-row">
                <span>${t.rank === 1 ? '🥇' : t.rank === 2 ? '🥈' : '🥉'} ${escapeHtml(t.name)}</span>
                <strong>${fmtNum(t.damage)} ST</strong>
              </div>`
            )
            .join('')}
        </div>
        ${
          this.myPlayerId && rep.rewardsByPlayer?.[this.myPlayerId]
            ? `<div class="st-vm-myreward">
                🎁 Thưởng của bạn (#${rep.rewardsByPlayer[this.myPlayerId].rank}):
                <strong>+${rep.rewardsByPlayer[this.myPlayerId].lavaSouls} 🔥 • +${rep.rewardsByPlayer[this.myPlayerId].gold} 💰 • +${rep.rewardsByPlayer[this.myPlayerId].timeShards} 🌀</strong>
              </div>`
            : ''
        }
        <button id="st-close-vm" type="button" class="btn btn-gold" style="padding:7px 18px; font-size:13px;">✓ Tiếp Tục Đấu Trường 3D</button>
      </div>
    `;
    el.querySelector('#st-close-vm')?.addEventListener('click', () => {
      this.victoryModalReport = null;
      this.renderVictoryOverlay();
    });
  }
}
