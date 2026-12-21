import {
  createDefaultMultiverseProfile,
  FACTION_BUFF_BONUS_PCT,
  getRealmById,
  HARVEST_COOLDOWN_SECONDS,
  PERSONAL_WORMHOLE_COST,
} from '../../../shared/multiverse.js';
import { audioManager } from '../core/audioManager.js';
import { TuTienRealmUI } from './TuTienRealmUI.js';
import { RobotRealmUI } from './RobotRealmUI.js';
import { SuThiRealmUI } from './SuThiRealmUI.js';
import { VuTruRealmUI } from './VuTruRealmUI.js';

function formatMMSS(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PARTICLE_COLORS = {
  jade: ['#2dd4bf', '#6ee7b7', '#fef08a'],
  cyan: ['#38bdf8', '#7dd3fc', '#a5f3fc'],
  ember: ['#f97316', '#ef4444', '#fde047'],
  void: ['#a855f7', '#e879f9', '#38bdf8'],
};

/**
 * Màn hình toàn cảnh 4 Giới khi người chơi đã Xuyên Không qua Lỗ Giun:
 * - Ảnh nền /realms/realm_<id>.png độ nét cao + Parallax 3D nghiêng theo chuột
 * - Lớp hạt năng lượng Canvas 2D theo chủ đề từng Giới (nhẹ mượt 60fps trên cả mobile)
 * - Thanh HUD trên cùng glassmorphism theo màu Giới + đồng hồ Lỗ Giun + nút Về Cờ Cá Ngựa
 * - Khu trung tâm tương tác Thu Thập / Thám Hiểm (cooldown 60s) + xem trước Lộ trình Giai đoạn 15-18.
 */
export class RealmViewUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeRealmId = null;
    this.isLoggedIn = false;
    this.worldWormhole = null;
    this.mvProfile = createDefaultMultiverseProfile();
    this.busyHarvest = false;
    this.tickTimer = null;
    this.particleRaf = null;
    this.particles = [];

    this.createOverlay();
  }

  createOverlay() {
    const root = document.createElement('div');
    root.id = 'realm-view-screen';
    root.className = 'realm-view-screen hidden';
    root.innerHTML = `
      <div id="rv-bg-layer" class="rv-bg-layer"></div>
      <canvas id="rv-particle-canvas" class="rv-particle-canvas"></canvas>
      <div class="rv-vignette"></div>

      <div class="rv-shell">
        <header id="rv-top-hud" class="rv-top-hud">
          <div class="rv-hud-left">
            <div id="rv-realm-title" class="rv-realm-title"></div>
            <div id="rv-realm-era" class="rv-realm-era"></div>
          </div>

          <div class="rv-hud-center">
            <div class="rv-timer-box">
              <span>🌀 Lỗ Giun đóng sau</span>
              <strong id="rv-wormhole-clock">--:--</strong>
            </div>
          </div>

          <div class="rv-hud-right">
            <span id="rv-currency-pill" class="rv-wallet-pill"></span>
            <span id="rv-shards-pill" class="rv-wallet-pill shards">🌀 0 Mảnh</span>
            <button id="rv-btn-return" type="button" class="btn btn-gold rv-return-btn">
              ♟️ Về Cờ Cá Ngựa
            </button>
          </div>
        </header>

        <main class="rv-center-stage">
          <div id="rv-buff-banner" class="rv-buff-banner hidden"></div>
          <div id="rv-expired-banner" class="rv-expired-banner hidden"></div>

          <div id="rv-tutien-mount" class="rv-tutien-mount hidden"></div>
          <div id="rv-robot-mount" class="rv-tutien-mount hidden"></div>
          <div id="rv-suthi-mount" class="rv-tutien-mount hidden"></div>
          <div id="rv-vutru-mount" class="rv-tutien-mount hidden"></div>

          <div id="rv-generic-grid" class="rv-interactive-grid">
            <section class="glass rv-action-card">
              <div id="rv-action-badge" class="rv-action-badge"></div>
              <h3 id="rv-action-heading"></h3>
              <p id="rv-action-desc"></p>

              <div class="rv-harvest-wrap">
                <button id="rv-btn-harvest" type="button" class="btn btn-gold rv-harvest-btn"></button>
                <div id="rv-cooldown-wrap" class="rv-cooldown-wrap hidden">
                  <div class="rv-cooldown-track">
                    <div id="rv-cooldown-fill" class="rv-cooldown-fill" style="width:0%"></div>
                  </div>
                  <span id="rv-cooldown-text">Hồi chiêu: 60s</span>
                </div>
              </div>
              <div id="rv-harvest-msg" class="shop-status-msg"></div>
              <div id="rv-float-stage" class="rv-float-stage"></div>
            </section>

            <section class="glass rv-roadmap-card">
              <div class="rv-roadmap-tag">🗺️ LỘ TRÌNH MỞ RỘNG ĐA VŨ TRỤ</div>
              <h3 id="rv-roadmap-title"></h3>
              <ul id="rv-roadmap-list" class="rv-roadmap-list"></ul>
              <div class="rv-roadmap-foot">
                💡 Tài nguyên bạn tích lũy ngay hôm nay được lưu vĩnh viễn trên Supabase để dùng ngay khi chế độ mới khai mở!
              </div>
            </section>
          </div>
        </main>
      </div>
    `;

    document.body.appendChild(root);
    this.rootEl = root;
    this.bgLayerEl = root.querySelector('#rv-bg-layer');
    this.canvasEl = root.querySelector('#rv-particle-canvas');
    this.topHudEl = root.querySelector('#rv-top-hud');
    this.titleEl = root.querySelector('#rv-realm-title');
    this.eraEl = root.querySelector('#rv-realm-era');
    this.clockEl = root.querySelector('#rv-wormhole-clock');
    this.currencyPillEl = root.querySelector('#rv-currency-pill');
    this.shardsPillEl = root.querySelector('#rv-shards-pill');
    this.buffBannerEl = root.querySelector('#rv-buff-banner');
    this.expiredBannerEl = root.querySelector('#rv-expired-banner');
    this.tutienMountEl = root.querySelector('#rv-tutien-mount');
    this.robotMountEl = root.querySelector('#rv-robot-mount');
    this.suthiMountEl = root.querySelector('#rv-suthi-mount');
    this.vutruMountEl = root.querySelector('#rv-vutru-mount');
    this.genericGridEl = root.querySelector('#rv-generic-grid');
    this.actionBadgeEl = root.querySelector('#rv-action-badge');
    this.actionHeadingEl = root.querySelector('#rv-action-heading');
    this.actionDescEl = root.querySelector('#rv-action-desc');
    this.btnHarvest = root.querySelector('#rv-btn-harvest');
    this.cooldownWrapEl = root.querySelector('#rv-cooldown-wrap');
    this.cooldownFillEl = root.querySelector('#rv-cooldown-fill');
    this.cooldownTextEl = root.querySelector('#rv-cooldown-text');
    this.harvestMsgEl = root.querySelector('#rv-harvest-msg');
    this.floatStageEl = root.querySelector('#rv-float-stage');
    this.roadmapTitleEl = root.querySelector('#rv-roadmap-title');
    this.roadmapListEl = root.querySelector('#rv-roadmap-list');

    root.querySelector('#rv-btn-return').addEventListener('click', () => {
      this.handlers.onReturnToArena?.();
    });

    this.tutienUI = new TuTienRealmUI(this.tutienMountEl, {
      onRequireLogin: () => this.handlers.onRequireLogin?.(),
      onQuickHarvest: () => this.handlers.onHarvest?.('tutien'),
      onFetchState: () => this.handlers.onFetchTuTienState?.(),
      onSummon: (count) => this.handlers.onSummonTuTien?.(count),
      onUpgradeHero: (heroId, action) => this.handlers.onUpgradeTuTienHero?.(heroId, action),
      onSaveFormation: (slots) => this.handlers.onSaveTuTienFormation?.(slots),
      onStartBattle: (mode, devBypass) => this.handlers.onStartTuTienBattle?.(mode, devBypass),
      onFetchLeaderboard: (type) => this.handlers.onFetchTuTienLeaderboard?.(type),
      onDevAddStones: (amount) => this.handlers.onDevAddTuTienStones?.(amount),
    });

    this.robotUI = new RobotRealmUI(this.robotMountEl, {
      onRequireLogin: () => this.handlers.onRequireLogin?.(),
      onQuickHarvest: () => this.handlers.onHarvest?.('robot'),
      onFetchState: () => this.handlers.onFetchRobotState?.(),
      onResearchTech: (techId) => this.handlers.onResearchRobotTech?.(techId),
      onManageMecha: (payload) => this.handlers.onManageRobotMecha?.(payload),
      onAttackTerritory: (tid, devBypass) => this.handlers.onAttackRobotTerritory?.(tid, devBypass),
      onClaimIncome: () => this.handlers.onClaimRobotIncome?.(),
      onFetchLeaderboard: () => this.handlers.onFetchRobotLeaderboard?.(),
      onDevAddCores: (amount) => this.handlers.onDevAddRobotCores?.(amount),
    });

    this.suthiUI = new SuThiRealmUI(this.suthiMountEl, {
      onRequireLogin: () => this.handlers.onRequireLogin?.(),
      onQuickHarvest: () => this.handlers.onHarvest?.('suthi'),
      onFetchState: () => this.handlers.onFetchSuthiState?.(),
      onSelectClass: (classId) => this.handlers.onSelectSuthiClass?.(classId),
      onUpgradeGear: (upgradeKey) => this.handlers.onUpgradeSuthiGear?.(upgradeKey),
      onAction: (type, devBypass) => this.handlers.onSuthiAction?.(type, devBypass),
      onClaimMilestone: (milestoneId) => this.handlers.onClaimSuthiMilestone?.(milestoneId),
      onFetchLeaderboard: () => this.handlers.onFetchSuthiLeaderboard?.(),
      onDevAddSouls: (amount) => this.handlers.onDevAddSuthiSouls?.(amount),
      onDevTriggerEnrage: () => this.handlers.onDevTriggerSuthiEnrage?.(),
      onMovePlayer: (x, y) => this.handlers.onMoveSuthiPlayer?.(x, y),
      onPlayerMove3D: (pkt) => this.handlers.onSuthiPlayerMove3D?.(pkt),
      onPerfectDodge3D: (aoeId) => this.handlers.onSuthiPerfectDodge3D?.(aoeId),
      onAoeStun3D: (aoeId) => this.handlers.onSuthiAoeStun3D?.(aoeId),
    });

    this.vutruUI = new VuTruRealmUI(this.vutruMountEl, {
      onRequireLogin: () => this.handlers.onRequireLogin?.(),
      onQuickHarvest: () => this.handlers.onHarvest?.('vutru'),
      onFetchState: () => this.handlers.onFetchVutruState?.(),
      onManageShip: (payload) => this.handlers.onManageVutruShip?.(payload),
      onStartExpedition: (devBypass) => this.handlers.onStartVutruExpedition?.(devBypass),
      onChooseNode: (payload) => this.handlers.onChooseVutruNode?.(payload),
      onExtract: () => this.handlers.onExtractVutruExpedition?.(),
      onFetchLeaderboard: () => this.handlers.onFetchVutruLeaderboard?.(),
      onDevAddCrystals: (amount) => this.handlers.onDevAddVutruCrystals?.(amount),
    });

    this.btnHarvest.addEventListener('click', () => this.handleHarvestClick());

    // Hiệu ứng Parallax 3D nghiêng nhẹ theo vị trí chuột
    this.onMouseMove = (e) => {
      if (!this.activeRealmId) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      const tx = -nx * 14;
      const ty = -ny * 10;
      const rx = ny * 1.4;
      const ry = -nx * 1.6;
      this.bgLayerEl.style.transform = `perspective(1200px) translate3d(${tx.toFixed(1)}px, ${ty.toFixed(
        1
      )}px, 0) scale(1.06) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    };
    window.addEventListener('mousemove', this.onMouseMove, { passive: true });
  }

  isOpen() {
    return Boolean(this.activeRealmId && !this.rootEl.classList.contains('hidden'));
  }

  setState({ isLoggedIn, myPlayerId, myDisplayName, worldWormhole, mvProfile }) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (myPlayerId !== undefined) this.myPlayerId = myPlayerId;
    if (myDisplayName !== undefined) this.myDisplayName = myDisplayName;
    if (worldWormhole) this.worldWormhole = worldWormhole;
    if (mvProfile !== undefined) {
      this.mvProfile = mvProfile || createDefaultMultiverseProfile();
    }
    this.tutienUI?.setContext({ isLoggedIn: this.isLoggedIn, mvProfile: this.mvProfile });
    this.robotUI?.setContext({
      isLoggedIn: this.isLoggedIn,
      myPlayerId: this.myPlayerId,
      mvProfile: this.mvProfile,
    });
    this.suthiUI?.setContext({
      isLoggedIn: this.isLoggedIn,
      myPlayerId: this.myPlayerId,
      myDisplayName: this.myDisplayName,
      mvProfile: this.mvProfile,
    });
    this.vutruUI?.setContext({
      isLoggedIn: this.isLoggedIn,
      myPlayerId: this.myPlayerId,
      mvProfile: this.mvProfile,
    });
    if (this.isOpen()) {
      this.renderDynamic();
    }
  }

  applyRealtimeRobotMap(territories) {
    this.robotUI?.applyRealtimeTerritories(territories);
  }

  applyRealtimeSuthiBoss(boss) {
    this.suthiUI?.applyRealtimeBossState(boss);
  }

  applyRealtimeSuthiHit(hitEvent) {
    this.suthiUI?.applyRealtimeHitEvent(hitEvent);
  }

  applyRealtimeSuthiEnrageResolved(payload) {
    this.suthiUI?.applyRealtimeEnrageResolved(payload);
  }

  applyRealtimeSuthiBossDefeated(report) {
    this.suthiUI?.applyRealtimeBossDefeated(report);
  }

  applyRealtimeSuthiPlayers(players) {
    this.suthiUI?.applyRealtimePlayers(players);
  }

  applyRealtimeSuthiDodge(payload) {
    this.suthiUI?.applyRealtimeDodge(payload);
  }

  applyRealtimeSuthiPlayersSync(pkt) {
    this.suthiUI?.applyRealtimePlayerSync3D(pkt);
  }

  applyRealtimeSuthiBossAoe(aoe) {
    this.suthiUI?.applyRealtimeBossAoe(aoe);
  }

  enter(realmId) {
    const realm = getRealmById(realmId);
    if (!realm) return;
    this.activeRealmId = realm.id;
    this.harvestMsgEl.textContent = '';

    this.rootEl.style.setProperty('--realm-color', realm.colorHex);
    this.rootEl.style.setProperty('--realm-glow', realm.glowRgba);
    this.bgLayerEl.style.backgroundImage = `url('${realm.image}')`;
    this.bgLayerEl.style.transform = 'scale(1.05)';

    this.titleEl.textContent = `${realm.icon} ${realm.name}`;
    this.eraEl.textContent = `${realm.era} • ${realm.genre}`;
    this.actionBadgeEl.textContent = `${realm.icon} HOẠT ĐỘNG THÁM HIỂM TÀI NGUYÊN`;
    this.actionHeadingEl.textContent = realm.actionLabel;
    this.actionDescEl.textContent = realm.actionDesc;
    this.roadmapTitleEl.textContent = realm.roadmapTitle;
    this.roadmapListEl.innerHTML = realm.roadmapBullets.map((b) => `<li>${b}</li>`).join('');

    const isTuTien = realm.id === 'tutien';
    const isRobot = realm.id === 'robot';
    const isSuThi = realm.id === 'suthi';
    const isVuTru = realm.id === 'vutru';
    this.tutienMountEl?.classList.toggle('hidden', !isTuTien);
    this.robotMountEl?.classList.toggle('hidden', !isRobot);
    this.suthiMountEl?.classList.toggle('hidden', !isSuThi);
    this.vutruMountEl?.classList.toggle('hidden', !isVuTru);
    this.genericGridEl?.classList.toggle('hidden', isTuTien || isRobot || isSuThi || isVuTru);
    this.rootEl.classList.toggle('rv-fullscreen-3d', isSuThi || isRobot || isTuTien);

    this.rootEl.classList.remove('hidden');
    this.renderDynamic();
    if (isSuThi || isRobot || isTuTien) {
      this.stopParticles();
    } else {
      this.startParticles(realm.particleTheme);
    }

    if (isTuTien) {
      this.tutienUI?.setContext({
        isLoggedIn: this.isLoggedIn,
        myDisplayName: this.myDisplayName,
        mvProfile: this.mvProfile,
      });
      this.tutienUI?.openAndLoad();
    } else if (isRobot) {
      this.robotUI?.setContext({
        isLoggedIn: this.isLoggedIn,
        myPlayerId: this.myPlayerId,
        mvProfile: this.mvProfile,
      });
      this.robotUI?.openAndLoad();
    } else if (isSuThi) {
      this.suthiUI?.setContext({
        isLoggedIn: this.isLoggedIn,
        myPlayerId: this.myPlayerId,
        myDisplayName: this.myDisplayName,
        mvProfile: this.mvProfile,
      });
      try {
        this.handlers.onEnterSuthiRaid?.();
      } catch (err) {
        console.warn('[RealmViewUI] onEnterSuthiRaid error:', err);
      }
      this.suthiUI?.openAndLoad();
    } else if (isVuTru) {
      this.vutruUI?.setContext({
        isLoggedIn: this.isLoggedIn,
        myPlayerId: this.myPlayerId,
        mvProfile: this.mvProfile,
      });
      this.vutruUI?.openAndLoad();
    }

    clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => this.renderDynamic(), 1000);
  }

  exit() {
    const wasSuThi = this.activeRealmId === 'suthi';
    this.activeRealmId = null;
    this.tutienUI?.destroyActiveBattle();
    this.robotUI?.destroyActiveBattle();
    this.suthiUI?.close();
    this.vutruUI?.close();
    if (wasSuThi) {
      this.handlers.onLeaveSuthiRaid?.();
    }
    this.rootEl.classList.remove('rv-fullscreen-3d');
    this.rootEl.classList.add('hidden');
    clearInterval(this.tickTimer);
    this.stopParticles();
  }

  getActiveRemainingMs(realmId) {
    const nowMs = Date.now();
    let best = 0;
    const wh = this.worldWormhole;
    if (wh?.status === 'open' && wh.realmId === realmId && wh.closesAt) {
      best = Math.max(best, new Date(wh.closesAt).getTime() - nowMs);
    }
    const p = this.mvProfile;
    if (p?.personalWormholeRealm === realmId && p.personalWormholeUntil) {
      best = Math.max(best, new Date(p.personalWormholeUntil).getTime() - nowMs);
    }
    return Math.max(0, best);
  }

  renderDynamic() {
    if (!this.activeRealmId) return;
    const realm = getRealmById(this.activeRealmId);
    if (!realm) return;

    const p = this.mvProfile || createDefaultMultiverseProfile();
    const nowMs = Date.now();
    const remainMs = this.getActiveRemainingMs(realm.id);
    const isOpenNow = remainMs > 0;

    this.clockEl.textContent = isOpenNow ? formatMMSS(remainMs) : 'ĐÃ ĐÓNG';
    this.clockEl.style.color = isOpenNow ? realm.colorHex : '#fda4af';

    const qty = Number(p[realm.currencyKey]) || 0;
    this.currencyPillEl.innerHTML = `${realm.currencyIcon} <strong>${qty.toLocaleString('vi-VN')}</strong> ${realm.currencyName}`;
    this.shardsPillEl.textContent = `🌀 ${p.timeShards} Mảnh`;

    // Buff phe thắng trận (+15%)
    const buffActive =
      p.activeBuffFaction === realm.id &&
      p.activeBuffExpiresAt &&
      new Date(p.activeBuffExpiresAt).getTime() > nowMs;
    this.buffBannerEl.classList.toggle('hidden', !buffActive);
    if (buffActive) {
      const bRemain = new Date(p.activeBuffExpiresAt).getTime() - nowMs;
      this.buffBannerEl.innerHTML = `✨ <strong>BUFF CHIẾN THẮNG ĐANG HOẠT ĐỘNG:</strong> +${FACTION_BUFF_BONUS_PCT}% sản lượng ${realm.currencyName} (còn ${formatMMSS(
        bRemain
      )})`;
    }

    // Hết thời gian Lỗ Giun
    this.expiredBannerEl.classList.toggle('hidden', isOpenNow);
    if (!isOpenNow) {
      this.expiredBannerEl.innerHTML = `
        <span>⚠️ Lỗ Giun tới ${realm.name} đã khép lại!</span>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button id="rv-reopen-personal" type="button" class="btn btn-primary" style="padding:6px 12px; font-size:12px;">
            🌀 Gia hạn Cá Nhân (${PERSONAL_WORMHOLE_COST} Mảnh)
          </button>
          <button id="rv-expired-back" type="button" class="btn btn-ghost" style="padding:6px 12px; font-size:12px;">
            ♟️ Về Cờ Cá Ngựa
          </button>
        </div>
      `;
      this.expiredBannerEl.querySelector('#rv-reopen-personal')?.addEventListener('click', async () => {
        const res = await this.handlers.onOpenPersonal?.(realm.id);
        if (res?.ok) {
          this.harvestMsgEl.textContent = res.message;
          this.harvestMsgEl.className = 'shop-status-msg ok';
          this.renderDynamic();
        } else {
          this.harvestMsgEl.textContent = res?.error || 'Không đủ Mảnh Thời Không.';
          this.harvestMsgEl.className = 'shop-status-msg err';
        }
      });
      this.expiredBannerEl.querySelector('#rv-expired-back')?.addEventListener('click', () => {
        this.handlers.onReturnToArena?.();
      });
    }

    // Hồi chiêu 60s thu thập
    const lastAt = Number(p.lastHarvestMap?.[realm.id]) || 0;
    const elapsedSec = lastAt > 0 ? Math.floor((nowMs - lastAt) / 1000) : HARVEST_COOLDOWN_SECONDS;
    const cdLeft = Math.max(0, HARVEST_COOLDOWN_SECONDS - elapsedSec);

    if (cdLeft > 0) {
      this.cooldownWrapEl.classList.remove('hidden');
      const pct = Math.min(100, Math.round(((HARVEST_COOLDOWN_SECONDS - cdLeft) / HARVEST_COOLDOWN_SECONDS) * 100));
      this.cooldownFillEl.style.width = `${pct}%`;
      this.cooldownTextEl.textContent = `⏳ Hồi linh lực: còn ${cdLeft}s`;
    } else {
      this.cooldownWrapEl.classList.add('hidden');
    }

    if (!this.isLoggedIn) {
      this.btnHarvest.disabled = false;
      this.btnHarvest.textContent = '🔑 Đăng nhập để Thu Thập Tài Nguyên';
    } else if (!isOpenNow) {
      this.btnHarvest.disabled = true;
      this.btnHarvest.textContent = '🔒 Lỗ Giun đã đóng';
    } else if (cdLeft > 0) {
      this.btnHarvest.disabled = true;
      this.btnHarvest.textContent = `⏳ Đang hồi chiêu (${cdLeft}s)`;
    } else if (this.busyHarvest) {
      this.btnHarvest.disabled = true;
      this.btnHarvest.textContent = '✨ Đang thu thập...';
    } else {
      this.btnHarvest.disabled = false;
      this.btnHarvest.textContent = `${realm.actionLabel} (+${realm.harvestRange[0]}–${realm.harvestRange[1]} ${realm.currencyIcon})`;
    }
  }

  async handleHarvestClick() {
    if (!this.activeRealmId) return;
    if (!this.isLoggedIn) {
      this.handlers.onRequireLogin?.();
      return;
    }
    if (this.busyHarvest) return;
    this.busyHarvest = true;
    this.harvestMsgEl.textContent = '';
    this.renderDynamic();

    const res = await this.handlers.onHarvest?.(this.activeRealmId);
    this.busyHarvest = false;
    if (!res?.ok) {
      this.harvestMsgEl.textContent = res?.error || 'Không thể thu thập lúc này.';
      this.harvestMsgEl.className = 'shop-status-msg err';
    } else {
      audioManager.play('realm_harvest');
      this.harvestMsgEl.textContent = res.message || `Thu thập +${res.amount}!`;
      this.harvestMsgEl.className = 'shop-status-msg ok';
      this.spawnFloatingGain(`+${res.amount} ${res.currencyIcon} ${res.currencyName}`);
      this.spawnBurstParticles(22);
    }
    this.renderDynamic();
  }

  spawnFloatingGain(text) {
    const el = document.createElement('div');
    el.className = 'rv-float-gain';
    el.textContent = text;
    this.floatStageEl.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }

  // ===== LỚP HẠT NĂNG LƯỢNG CANVAS 2D THEO CHỦ ĐỀ GIỚI =====
  startParticles(theme = 'jade') {
    this.stopParticles();
    const canvas = this.canvasEl;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = PARTICLE_COLORS[theme] || PARTICLE_COLORS.jade;
    const resize = () => {
      canvas.width = window.innerWidth || 1280;
      canvas.height = window.innerHeight || 720;
    };
    resize();

    this.particles = Array.from({ length: 55 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.5 + Math.random() * 3.2,
      vx: (Math.random() - 0.5) * (theme === 'cyan' ? 0.9 : 0.45),
      vy: theme === 'ember' ? -(0.6 + Math.random() * 1.4) : -(0.2 + Math.random() * 0.7),
      alpha: 0.25 + Math.random() * 0.65,
      color: palette[Math.floor(Math.random() * palette.length)],
      burst: false,
      life: 1,
    }));

    const loop = () => {
      if (!this.activeRealmId) return;
      this.particleRaf = requestAnimationFrame(loop);

      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        resize();
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;

        if (pt.burst) {
          pt.life -= 0.025;
          if (pt.life <= 0) {
            this.particles.splice(i, 1);
            continue;
          }
        } else {
          if (pt.y < -10) {
            pt.y = canvas.height + 10;
            pt.x = Math.random() * canvas.width;
          }
          if (pt.x < -10) pt.x = canvas.width + 10;
          if (pt.x > canvas.width + 10) pt.x = -10;
        }

        ctx.save();
        ctx.globalAlpha = pt.burst ? pt.life : pt.alpha;
        ctx.fillStyle = pt.color;
        ctx.shadowBlur = 12;
        ctx.shadowColor = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    this.particleRaf = requestAnimationFrame(loop);
  }

  spawnBurstParticles(count = 20) {
    const realm = getRealmById(this.activeRealmId);
    const palette = PARTICLE_COLORS[realm?.particleTheme] || PARTICLE_COLORS.jade;
    const cx = (window.innerWidth || 1280) * 0.38;
    const cy = (window.innerHeight || 720) * 0.52;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 5.2;
      this.particles.push({
        x: cx,
        y: cy,
        r: 2.5 + Math.random() * 3.5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        alpha: 1,
        color: palette[i % palette.length],
        burst: true,
        life: 1,
      });
    }
  }

  stopParticles() {
    if (this.particleRaf) {
      cancelAnimationFrame(this.particleRaf);
      this.particleRaf = null;
    }
  }
}
