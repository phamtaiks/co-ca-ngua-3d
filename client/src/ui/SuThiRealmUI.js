import {
  BOSS_CLASS_LIST,
  BOSS_CLASSES,
  getExpForBossLevel,
  getSkillUpgradeCost,
} from '../../../shared/bossClasses.js';
import {
  BOSS_ITEM_TEMPLATE_MAP,
  BOSS_SHOP_CONSUMABLES,
  BOSS_SHOP_SR_ITEMS,
  BOSS_SHOP_SSR_ITEMS,
  computeBossCharacterStats,
  computeItemDeltaCombatPower,
  EQUIP_SLOT_LIST,
  EQUIP_SLOTS,
  EQUIPMENT_SET_LIST,
  EQUIPMENT_SETS,
  formatStatValue,
  getEnhanceCost,
  getItemEffectiveMain2Value,
  getItemEffectiveMainValue,
  getItemRecommendedClassesLabel,
  getReforgeCost,
  getSalvageReward,
  hydrateBossItem,
  isItemMatchedForClass,
  ITEM_RARITIES,
  STAT_LABELS,
  SUBSTAT_QUALITIES,
} from '../../../shared/bossItems.js';
import { authClient } from '../network/authClient.js';
import { audioManager } from '../core/audioManager.js';
import { SuThiArena25D } from '../scene/SuThiArena25D.js';
import { computeHeroVisualLoadout, HeroStageCanvas } from '../scene/HeroStageCanvas.js';
import { SkillPreviewCanvas } from '../scene/SkillVfxEngine.js';

const SKILL_BOOK_SVG = `<svg class="brpg-book-svg" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="bkG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde047"/><stop offset="50%" stop-color="#d97706"/><stop offset="100%" stop-color="#78350f"/></linearGradient></defs><path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22V4.5z" fill="#1e293b" stroke="url(#bkG)" stroke-width="1.8"/><path d="M6.5 18H20v3H6.5a1.5 1.5 0 0 1 0-3z" fill="#fef3c7" stroke="url(#bkG)" stroke-width="1.2"/><path d="M12 6.5l1.4 2.8 3.1.4-2.2 2.2.5 3.1-2.8-1.5-2.8 1.5.5-3.1-2.2-2.2 3.1-.4L12 6.5z" fill="#fde047"/></svg>`;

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
 * Chế Độ Đánh Boss Thế Giới RPG 2.5D (6 Class Độc Lập, Cày Cấp, Trang Bị N/R/SR/SSR, Shop Boss Riêng):
 * - viewMode = 'class_select' | 'hub' | 'battle'
 * - hubTab = 'character' | 'skills' | 'bag' | 'shop'
 * - shopTab = 'sr' | 'ssr' | 'consumable'
 * - Tiền tệ, túi đồ & shop tách biệt 100% với Cờ Cá Ngựa 3D.
 */
export class SuThiRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;
    this.isLoggedIn = false;
    this.myPlayerId = null;
    this.myDisplayName = 'Chiến Binh';
    this.mvProfile = null;
    this.state = null; // { boss, players, rpgProfile, computedStats, expNeeded, shopCatalog, combat }
    this.players = [];
    this.lbData = null;

    // UI view state
    this.viewMode = 'hub'; // 'class_select' | 'hub' | 'battle'
    this.hubTab = 'character'; // 'character' | 'skills' | 'bag' | 'shop'
    this.shopTab = 'sr'; // 'sr' | 'ssr' | 'consumable'
    this.shopSlotFilter = 'ALL'; // 'ALL' | 'weapon' | ...
    this.shopSetFilter = 'ALL'; // 'ALL' | 'set_1'..'set_5'
    this.shopOnlyMyClass = false;
    this.pendingMismatchBuyShopId = null; // Hiện modal cảnh báo khi bấm Mua đồ khác Class!
    this.bagFilter = 'ALL'; // 'ALL' | 'UR' | 'SSR' | 'SR' | 'R' | 'N'
    this.lastRenderedHubTab = null;
    this.previewClassId = 'knight';
    this.skillsViewClassId = null; // Class đang xem trong Tab Kỹ Năng (hỗ trợ Xem Thử cả 6 Class!)
    this.skillsPreviewSlot = 'ulti'; // 'basic' | 'skill1' | 'passive' | 'ulti'
    this.lastUpgradedSkillSlot = null;
    this.isClassCardMode = false; // true khi đang dùng Thẻ Chuyển Chức
    this.inspectModal = null; // { targetType: 'equipped'|'inventory'|'shop', slot, uid, shopId }
    this.showLeaderboardModal = false;
    this.victoryModalReport = null;

    this.loadError = '';
    this.busyAction = false;
    this.statusMsg = '';
    this.statusIsErr = false;

    // Đồng hồ cục bộ trong trận Boss
    this.localBasicCdUntilMs = 0;
    this.localSkill1CdUntilMs = 0;
    this.localStunUntilMs = 0;
    this.localBrokenUntilMs = 0;
    this.localDefDebuffUntilMs = 0;
    this.localBuffUntilMs = 0;
    this.localRespawnUntilMs = 0;
    this.activeAoeBannerUntilMs = 0;
    this.activeAoeBannerText = '';
    this.tickTimer = null;

    this.arena25d = null;
    this.heroStage = null;
    this.skillPreview = null;
    this.pendingEquipBurst = null;
    this.autoAttackEnabled = false;
    this.mountedBattleDom = false;
    this.cutInTimer = null;

    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';
  }

  setContext({ isLoggedIn, myPlayerId, myDisplayName, mvProfile }) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (myPlayerId !== undefined) this.myPlayerId = myPlayerId;
    if (myDisplayName !== undefined) this.myDisplayName = myDisplayName;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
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
        }, 3000);
      }
    }
  }

  applyRpgResponse(res) {
    if (!res || !this.state) return;
    if (res.rpgProfile) this.state.rpgProfile = res.rpgProfile;
    if (res.computedStats) this.state.computedStats = res.computedStats;
    if (res.expNeeded) this.state.expNeeded = res.expNeeded;
    if (res.boss) this.state.boss = res.boss;
    if (res.combat) this.state.combat = res.combat;
  }

  syncBossTimersFromState(boss, combat) {
    const now = Date.now();
    if (boss) {
      this.localBrokenUntilMs = boss.isBroken ? now + (boss.brokenRemainingMs || 0) : 0;
      this.localDefDebuffUntilMs = boss.isDefDebuffed ? now + (boss.defDebuffRemainingMs || 0) : 0;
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
      if ((combat.skill1CooldownRemainingMs || 0) > 0) {
        this.localSkill1CdUntilMs = now + combat.skill1CooldownRemainingMs;
      }
    }
    this.syncArenaBossFlags();
  }

  syncArenaBossFlags() {
    if (!this.arena25d || !this.state?.boss) return;
    const now = Date.now();
    this.arena25d.setBossFlags({
      status: this.state.boss.status,
      isBroken: this.localBrokenUntilMs > now,
      isServerBuffed: this.localBuffUntilMs > now,
      isDefDebuffed: this.localDefDebuffUntilMs > now,
    });
  }

  async openAndLoad() {
    this.loadError = '';
    this.inspectModal = null;
    this.showLeaderboardModal = false;
    this.victoryModalReport = null;
    this.isClassCardMode = false;
    this.mountedBattleDom = false;
    this.disposeArena();
    this.disposeHeroStage();
    this.disposeSkillPreview();
    this.startTickLoop();
    this.renderCurrentView();

    if (this.isLoggedIn) {
      const res = await this.handlers.onFetchState?.();
      if (res?.ok) {
        this.state = res;
        this.players = Array.isArray(res.players) ? res.players : [];
        this.syncBossTimersFromState(res.boss, res.combat);
        // Nếu người chơi chưa chọn Class -> mở màn hình Chọn 1 trong 6 Class!
        if (!res.rpgProfile?.classId) {
          this.viewMode = 'class_select';
          this.previewClassId = 'knight';
        } else {
          this.viewMode = 'hub';
          this.hubTab = 'character';
        }
        this.renderCurrentView();
      } else {
        this.loadError = res?.error || 'Không thể tải dữ liệu Đánh Boss RPG 2.5D.';
        this.renderCurrentView();
      }
    }
  }

  close() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.cutInTimer) {
      clearTimeout(this.cutInTimer);
      this.cutInTimer = null;
    }
    this.mountedBattleDom = false;
    this.autoAttackEnabled = false;
    this.disposeArena();
    this.disposeHeroStage();
    this.disposeSkillPreview();
  }

  disposeHeroStage() {
    if (this.heroStage) {
      this.heroStage.dispose();
      this.heroStage = null;
    }
  }

  disposeSkillPreview() {
    if (this.skillPreview) {
      this.skillPreview.dispose();
      this.skillPreview = null;
    }
  }

  disposeArena() {
    if (this.arena25d) {
      this.arena25d.dispose();
      this.arena25d = null;
    }
  }

  startTickLoop() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (this.viewMode === 'battle' && this.state && this.mountedBattleDom) {
        this.updateBattleHudDom();
      }
    }, 90);
  }

  // ===== REALTIME SOCKET HOOKS =====
  applyRealtimePlayers(players) {
    if (!Array.isArray(players)) return;
    this.players = players;
    this.arena25d?.syncPlayersList(players);
  }

  applyRealtimePlayerSync3D(_pkt) {}
  applyRealtimeDodge(_payload) {}
  applyRealtimeEnrageResolved(_payload) {}

  applyRealtimeBossAoe(aoe) {
    if (!aoe) return;
    if (this.viewMode === 'battle') {
      audioManager.play('event');
      this.activeAoeBannerText = `☄️ ${aoe.name} — BẤM NÉ ĐÒN (SPACE)!`;
      this.activeAoeBannerUntilMs = Date.now() + (aoe.telegraphMs || 2500);
      this.arena25d?.startBossAoe(aoe);
      this.updateBattleHudDom();
    }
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
    if (this.viewMode === 'battle') this.updateBattleHudDom();
  }

  applyRealtimeHitEvent(ev) {
    if (!ev || !this.state) return;
    if (this.state.boss) {
      this.state.boss.currentHp = ev.bossHp;
      this.state.boss.maxHp = ev.bossMaxHp;
      this.state.boss.currentArmor = ev.bossArmor;
      this.state.boss.maxArmor = ev.bossMaxArmor;
      if (Array.isArray(ev.topDamage)) this.state.boss.topDamage = ev.topDamage;
    }

    if (this.viewMode === 'battle') {
      this.arena25d?.playHitEvent(ev);
      if (ev.justBrokeArmor) {
        audioManager.play('dia_liet');
        this.showCenterCallout('💥 BOSS VỠ GIÁP! SÁT THƯƠNG x1.8!', 'break');
      } else if (ev.triggeredDefDebuff) {
        this.showCenterCallout('🔱 HỎA LONG TOÀN PHONG (-20% THỦ BOSS)!', 'ult');
      } else if (ev.triggeredServerBuff) {
        this.showCenterCallout('⚡ CỬU TIÊU LÔI PHẠT (+20% ST TOÀN ĐỘI)!', 'buff');
      }
      this.updateBattleHudDom();
    }
  }

  applyRealtimeBossDefeated(report) {
    if (!report) return;
    audioManager.play('victory');
    this.victoryModalReport = report;
    this.arena25d?.playBossDefeated();
    if (this.viewMode === 'battle') {
      this.showCenterCallout(`🏆 HẠ GỤC ${report.bossName.toUpperCase()}!`, 'victory');
      this.renderVictoryOverlay();
    }

    // Đồng bộ lại hồ sơ RPG mới nhất (EXP, Level Up, Hồn Boss, Đá Cường Hóa & Đồ Rơi N/R!)
    this.handlers.onFetchState?.().then((res) => {
      if (res?.ok) {
        this.state = res;
        this.players = Array.isArray(res.players) ? res.players : this.players;
        this.syncBossTimersFromState(res.boss, res.combat);
        if (this.viewMode === 'battle') {
          this.updateBattleHudDom();
        } else {
          this.renderCurrentView();
        }
      }
    });
  }

  // ===== BATTLE ACTIONS =====
  async handleAttack(type) {
    if (this.busyAction || !this.state) return;
    const now = Date.now();
    const stats = this.state.computedStats || computeBossCharacterStats(this.state.rpgProfile);

    if (type === 'auto_tick') {
      if (this.state.boss?.status !== 'active') return;
      if (now < this.localStunUntilMs) return;
      // Auto đánh ưu tiên Chiêu 1 nếu sẵn sàng, không thì Đánh Thường!
      if (now >= this.localSkill1CdUntilMs) {
        type = 'skill1';
      } else if (now >= this.localBasicCdUntilMs) {
        type = 'basic';
      } else {
        return;
      }
    }

    if (type === 'basic') {
      if (now < this.localBasicCdUntilMs) return;
      this.localBasicCdUntilMs = now + (stats.basicCooldownMs || 850);
    } else if (type === 'skill1') {
      if (now < this.localSkill1CdUntilMs) return;
    }

    this.busyAction = true;
    this.updateBattleHudDom();

    const res = await this.handlers.onAction?.(type, this.isDevMode);
    this.busyAction = false;

    if (res?.ok) {
      this.applyRpgResponse(res);
      this.syncBossTimersFromState(this.state.boss, this.state.combat);
      audioManager.play(type === 'ulti' ? 'thien_thach' : type === 'skill1' ? 'kick' : res.hit?.isCrit ? 'kick' : 'hop');
      this.updateBattleHudDom();
    } else if (res) {
      if (res.combat) this.state.combat = res.combat;
      if (res.boss) this.state.boss = res.boss;
      this.syncBossTimersFromState(this.state.boss, this.state.combat);
      if (res.needClassSelection) {
        this.viewMode = 'class_select';
        this.disposeArena();
        this.renderCurrentView();
        return;
      }
      if (res.error) this.setMessage(res.error, true);
      this.updateBattleHudDom();
    }
  }

  // ===== RPG HUB ACTIONS (AUTHORITATIVE SERVER) =====
  async handleConfirmClass(classId) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = this.isClassCardMode
      ? await authClient.bossRpgUseClassCard(classId)
      : await authClient.bossRpgChooseClass(classId);
    this.busyAction = false;

    if (res?.ok) {
      audioManager.play('victory');
      this.applyRpgResponse(res);
      this.isClassCardMode = false;
      this.viewMode = 'hub';
      this.hubTab = 'character';
      this.renderCurrentView();
      this.setMessage(res.message, false);
    } else {
      this.setMessage(res?.error || 'Không thể chọn Class.', true);
    }
  }

  async handleEquipItem(uid) {
    if (this.busyAction) return;
    const prevStats = this.state?.rpgProfile
      ? this.state.computedStats || computeBossCharacterStats(this.state.rpgProfile)
      : null;
    const prevCp = prevStats?.combatPower || 0;
    const targetItem = (this.state?.rpgProfile?.inventory || []).find((it) => it?.uid === uid);

    this.busyAction = true;
    const res = await authClient.bossRpgEquip(uid);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play(
        targetItem?.rarity === 'SSR' || targetItem?.rarity === 'SR' ? 'victory' : 'click'
      );
      this.applyRpgResponse(res);
      const nextCp = this.state?.computedStats?.combatPower || prevCp;
      const deltaCp = nextCp - prevCp;
      if (targetItem && (targetItem.rarity === 'SR' || targetItem.rarity === 'SSR' || deltaCp > 0)) {
        this.pendingEquipBurst = {
          deltaCp,
          rarity: targetItem.rarity || 'SR',
          itemName: targetItem.name || '',
        };
      }
      this.inspectModal = null;
      this.renderCurrentView();
      this.setMessage(res.message, false);
    } else {
      this.setMessage(res?.error || 'Lỗi trang bị.', true);
    }
  }

  async handleUnequipSlot(slot) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = await authClient.bossRpgUnequip(slot);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play('click');
      this.applyRpgResponse(res);
      this.inspectModal = null;
      this.renderCurrentView();
      this.setMessage(res.message, false);
    } else {
      this.setMessage(res?.error || 'Lỗi tháo đồ.', true);
    }
  }

  async handleEnhanceItem(payload) {
    if (this.busyAction) return;
    const prevCp = this.state?.computedStats?.combatPower || 0;
    this.busyAction = true;
    const res = await authClient.bossRpgEnhance(payload);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play(res.success ? 'realm_harvest' : 'hop');
      this.applyRpgResponse(res);
      const nextCp = this.state?.computedStats?.combatPower || prevCp;
      if (res.success && payload?.targetType === 'equipped' && (res.newEnhanceLevel === 10 || res.newEnhanceLevel === 15)) {
        this.pendingEquipBurst = {
          deltaCp: nextCp - prevCp,
          rarity: res.item?.rarity || 'SSR',
          itemName: res.item?.name || '',
        };
      }
      this.renderCurrentView();
      this.setMessage(res.message, !res.success);
    } else {
      this.setMessage(res?.error || 'Lỗi cường hóa.', true);
    }
  }

  async handleReforgeItem(payload) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = await authClient.bossRpgReforge(payload);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play('realm_harvest');
      this.applyRpgResponse(res);
      this.renderCurrentView();
      this.setMessage(res.message, false);
    } else {
      this.setMessage(res?.error || 'Lỗi tẩy luyện dòng phụ.', true);
    }
  }

  async handleCommitReforge(payload, accept) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = await authClient.bossRpgReforgeCommit({ ...payload, accept: Boolean(accept) });
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play(accept ? 'victory' : 'click');
      this.applyRpgResponse(res);
      this.renderCurrentView();
      this.setMessage(res.message, false);
    } else {
      this.setMessage(res?.error || 'Lỗi xác nhận tẩy luyện.', true);
    }
  }

  async handleSalvage(payload) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = await authClient.bossRpgSalvage(payload);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play('realm_harvest');
      this.applyRpgResponse(res);
      this.inspectModal = null;
      this.renderCurrentView();
      this.setMessage(res.message, false);
    } else {
      this.setMessage(res?.error || 'Lỗi tách đồ.', true);
    }
  }

  async handleUpgradeSkill(slot) {
    if (this.busyAction) return;
    this.busyAction = true;
    const res = await authClient.bossRpgUpgradeSkill(slot);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play('realm_harvest');
      this.applyRpgResponse(res);
      this.lastUpgradedSkillSlot = slot;
      this.skillsPreviewSlot = slot;
      this.renderCurrentView();
      this.setMessage(res.message, false);
      setTimeout(() => {
        this.lastUpgradedSkillSlot = null;
      }, 900);
    } else {
      this.setMessage(res?.error || 'Lỗi nâng cấp kỹ năng.', true);
    }
  }

  async handleBuyShopItem(shopId, confirmedMismatch = false) {
    if (this.busyAction) return;
    const prof = this.state?.rpgProfile;
    const shopTpl = BOSS_ITEM_TEMPLATE_MAP[shopId];
    if (
      !confirmedMismatch &&
      shopTpl &&
      prof?.classId &&
      !isItemMatchedForClass(shopTpl, prof.classId)
    ) {
      audioManager.play('click');
      this.pendingMismatchBuyShopId = shopId;
      this.inspectModal = null;
      this.renderHubView();
      return;
    }

    this.pendingMismatchBuyShopId = null;
    this.busyAction = true;
    const res = await authClient.bossRpgShopBuy(shopId);
    this.busyAction = false;
    if (res?.ok) {
      audioManager.play('victory');
      this.applyRpgResponse(res);
      this.renderCurrentView();
      this.setMessage(res.message, res.classMatched === false);
    } else {
      this.setMessage(res?.error || 'Không đủ Hồn Boss.', true);
    }
  }

  async handleDevAddSouls() {
    const res = await this.handlers.onDevAddSouls?.(5000);
    if (res?.ok) {
      audioManager.play('realm_harvest');
      this.applyRpgResponse(res);
      if (this.viewMode === 'battle') this.updateBattleHudDom();
      else this.renderCurrentView();
      this.setMessage(res.message, false);
    }
  }

  async handleDevKillBoss() {
    const res = await authClient.devKillSuthiBoss();
    if (res?.ok) {
      this.applyRpgResponse(res);
      if (res.killReport) {
        this.victoryModalReport = res.killReport;
        if (this.viewMode === 'battle') this.renderVictoryOverlay();
        else this.renderCurrentView();
      }
      this.setMessage(res.message, false);
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
  }

  // ===== RENDER ROUTER =====
  renderCurrentView() {
    if (!this.mountEl) return;

    if (!this.isLoggedIn) {
      this.disposeArena();
      this.mountedBattleDom = false;
      this.mountEl.innerHTML = `
        <div class="brpg-center-shell">
          <div class="glass st-login-box">
            <img src="/images/boss_mode/boss_dragon.png" alt="Ma Vương Dung Nham" class="st-login-boss-art" style="object-fit:contain; background:radial-gradient(circle, rgba(239,68,68,0.28), rgba(15,6,5,0.9));" />
            <h3>🔥 ĐÁNH BOSS THẾ GIỚI RPG 2.5D — 6 CLASS ĐỘC LẬP</h3>
            <p>Đăng nhập để chọn 1 trong <strong>6 Nghề Nghiệp Sử Thi</strong>, cày cấp, săn trang bị <strong>N / R</strong> từ Boss và chinh phục <strong>Thần Binh SR / SSR</strong> tại Shop Boss Riêng!</p>
            <button id="st-btn-login" type="button" class="btn btn-gold">🔑 Đăng nhập ngay</button>
          </div>
        </div>
      `;
      this.mountEl.querySelector('#st-btn-login')?.addEventListener('click', () => {
        this.handlers.onRequireLogin?.();
      });
      return;
    }

    if (!this.state) {
      this.mountedBattleDom = false;
      this.mountEl.innerHTML = `
        <div class="brpg-center-shell">
          <div class="glass st-login-box">
            <p>${this.loadError ? `⚠️ ${escapeHtml(this.loadError)}` : '🌋 Đang tải Chế Độ Boss Thế Giới RPG 2.5D...'}</p>
            ${this.loadError ? '<button id="st-btn-retry" type="button" class="btn btn-gold">🔄 Thử tải lại</button>' : ''}
          </div>
        </div>
      `;
      this.mountEl.querySelector('#st-btn-retry')?.addEventListener('click', () => this.openAndLoad());
      return;
    }

    if (this.viewMode === 'class_select' || !this.state.rpgProfile?.classId) {
      this.disposeArena();
      this.mountedBattleDom = false;
      this.renderClassSelectView();
      return;
    }

    if (this.viewMode === 'battle') {
      this.disposeHeroStage();
      this.disposeSkillPreview();
      this.renderBattleStage();
      return;
    }

    this.disposeArena();
    this.mountedBattleDom = false;
    this.renderHubView();
  }

  // ===== MÀN HÌNH 1: CHỌN 1 TRONG 6 CLASS (KHÓA CỐ ĐỊNH) =====
  renderClassSelectView() {
    const cls = BOSS_CLASSES[this.previewClassId] || BOSS_CLASSES.knight;
    const isCard = this.isClassCardMode;

    this.mountEl.innerHTML = `
      <div class="brpg-screen brpg-class-select">
        <div id="st-3d-toast" class="st-3d-toast"></div>
        <div class="brpg-cs-header">
          <div>
            <h2>⚔️ ${isCard ? 'CHUYỂN CHỨC NGHIỆP MỚI (GIỮ NGUYÊN CẤP)' : 'CHỌN NGHỀ NGHIỆP ĐÁNH BOSS (6 CLASS ĐỘC LẬP)'}</h2>
            <p>${isCard ? 'Sử dụng 1 📜 Thẻ Chuyển Chức để đổi sang Class khác — giữ nguyên Level, Túi đồ & Hồn Boss.' : 'Mỗi tài khoản chỉ khóa cố định 1 Class duy nhất để cày cấp & săn trang bị. Hãy chọn thật kỹ!'}</p>
          </div>
          ${isCard ? '<button id="brpg-cs-cancel" type="button" class="brpg-btn-ghost">✕ Hủy</button>' : ''}
        </div>

        <div class="brpg-cs-body">
          <!-- Danh sách 6 Class -->
          <div class="brpg-cs-roster">
            ${BOSS_CLASS_LIST.map(
              (c) => `
              <button type="button" class="brpg-cs-pick ${c.id === cls.id ? 'active' : ''}" data-cid="${c.id}" style="--cls-col:${c.color}; --cls-acc:${c.accent};">
                <img src="${c.image}" alt="${escapeHtml(c.name)}" />
                <div class="brpg-cs-pick-info">
                  <strong>${c.icon} ${escapeHtml(c.name)}</strong>
                  <span>${escapeHtml(c.role)}</span>
                </div>
              </button>
            `
            ).join('')}
          </div>

          <!-- Sân khấu Preview Class lớn có nhún thở + đài trận pháp -->
          <div class="brpg-cs-stage" style="--cls-col:${cls.color}; --cls-acc:${cls.accent}; --cls-glow:${cls.glowRgba};">
            <div class="brpg-cs-badge">${escapeHtml(cls.title)}</div>
            <h3 class="brpg-cs-name">${escapeHtml(cls.name)}</h3>
            <p class="brpg-cs-lore">${escapeHtml(cls.lore)}</p>
            <div class="brpg-hero-pedestal cs-stage">
              <div id="brpg-cs-stage-canvas" class="brpg-hero-stage-host"></div>
            </div>
            <div class="brpg-cs-stats-strip">
              <span>❤️ HP <b>${fmtNum(cls.baseStats.hp)}</b></span>
              <span>⚔️ Công <b>${fmtNum(cls.baseStats.atk)}</b></span>
              <span>🛡️ Thủ <b>${fmtNum(cls.baseStats.def)}</b></span>
              <span>💥 Bạo <b>${cls.baseStats.critRate}%</b></span>
              <span>🔥 ST Bạo <b>${cls.baseStats.critDmg}%</b></span>
              <span>⚡ Tốc <b>${cls.baseStats.aspd}</b></span>
            </div>
          </div>

          <!-- Bộ 4 Kỹ Năng của Class đang xem -->
          <div class="brpg-cs-skills-panel">
            <div class="brpg-panel-title">BỘ 4 KỸ NĂNG ĐỘC QUYỀN</div>
            <div class="brpg-skill-list">
              ${['basic', 'skill1', 'passive', 'ulti']
                .map((slot) => {
                  const sk = cls.skills[slot];
                  return `
                  <div class="brpg-skill-row">
                    <div class="brpg-sk-medallion sm" style="--sk-col:${cls.color}; --sk-acc:${cls.accent};">
                      <img src="${sk.iconImage}" alt="${escapeHtml(sk.name)}" class="brpg-sk-png" loading="lazy" />
                    </div>
                    <div class="brpg-sk-info">
                      <div class="brpg-sk-tag">${sk.label} ${sk.keyHint !== 'Nội Tại' ? `[${sk.keyHint}]` : ''}</div>
                      <strong>${escapeHtml(sk.name)}</strong>
                      <p>${escapeHtml(sk.desc)}</p>
                    </div>
                  </div>
                `;
                })
                .join('')}
            </div>
            <button id="brpg-confirm-class" type="button" class="brpg-btn-enter-boss" style="width:100%; margin-top:auto;">
              ⚔️ ${isCard ? `CHUYỂN SANG ${cls.name.toUpperCase()}` : `KHÓA CLASS ${cls.name.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>
    `;

    this.mountEl.querySelectorAll('.brpg-cs-pick').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.previewClassId = btn.dataset.cid;
        this.renderClassSelectView();
      });
    });
    this.mountEl.querySelector('#brpg-confirm-class')?.addEventListener('click', () => {
      this.handleConfirmClass(cls.id);
    });
    this.mountEl.querySelector('#brpg-cs-cancel')?.addEventListener('click', () => {
      this.isClassCardMode = false;
      this.viewMode = 'hub';
      this.renderCurrentView();
    });

    // Dựng Đài Nhân Vật Canvas 2.5D trên màn chọn Class (preview Trận pháp 2 tầng + phát quang vũ khí)
    this.disposeHeroStage();
    const csHost = this.mountEl.querySelector('#brpg-cs-stage-canvas');
    if (csHost) {
      this.heroStage = new HeroStageCanvas(csHost, {
        loadout: {
          classId: cls.id,
          runeTier: 2,
          backTier: 0,
          weaponRarity: 'SR',
          weaponEnhance: 10,
          orbitArtifact: null,
        },
      });
    }
  }

  // ===== MÀN HÌNH 2: HUB NHÂN VẬT & TRANG BỊ (4 TAB CHUẨN ẢNH MẪU AAA — CHỐNG NHẢY CUỘN 100%) =====
  renderHubView() {
    const prof = this.state.rpgProfile;
    const stats = this.state.computedStats || computeBossCharacterStats(prof);
    const cls = BOSS_CLASSES[prof.classId] || BOSS_CLASSES.knight;
    const expNeed = this.state.expNeeded || getExpForBossLevel(prof.level);
    const expPct = Math.min(100, Math.round((prof.exp / Math.max(1, expNeed)) * 100));

    // Lưu vị trí thanh cuộn hiện tại khi vẫn ở cùng Tab để tuyệt đối KHÔNG bị nhảy về đầu trang!
    const sameTab = this.lastRenderedHubTab === this.hubTab;
    const savedScrolls = sameTab
      ? {
          body: this.mountEl.querySelector('.brpg-hub-body')?.scrollTop || 0,
          modal: this.mountEl.querySelector('.brpg-modal-card')?.scrollTop || 0,
          skCol: this.mountEl.querySelector('.brpg-sk-cards-col')?.scrollTop || 0,
          screen: this.mountEl.querySelector('.brpg-screen')?.scrollTop || 0,
          mount: this.mountEl.scrollTop || 0,
        }
      : null;
    this.lastRenderedHubTab = this.hubTab;

    let bodyHtml = '';
    if (this.hubTab === 'character') {
      bodyHtml = this.buildCharacterTabHtml(prof, stats, cls, expNeed, expPct);
    } else if (this.hubTab === 'skills') {
      bodyHtml = this.buildSkillsTabHtml(prof, cls);
    } else if (this.hubTab === 'bag') {
      bodyHtml = this.buildBagTabHtml(prof);
    } else {
      bodyHtml = this.buildShopTabHtml(prof);
    }

    this.mountEl.innerHTML = `
      <div class="brpg-screen brpg-hub-screen" style="--cls-col:${cls.color}; --cls-acc:${cls.accent}; --cls-glow:${cls.glowRgba};">
        <div id="st-3d-toast" class="st-3d-toast brpg-floating-toast"></div>

        <!-- THANH TAB TRÊN CÙNG Y HỆT BẢN THIẾT KẾ -->
        <div class="brpg-topbar">
          <div class="brpg-tabs">
            <button type="button" class="brpg-tab ${this.hubTab === 'character' ? 'active' : ''}" data-tab="character">NHÂN VẬT & TRANG BỊ</button>
            <button type="button" class="brpg-tab ${this.hubTab === 'skills' ? 'active' : ''}" data-tab="skills">KỸ NĂNG</button>
            <button type="button" class="brpg-tab ${this.hubTab === 'bag' ? 'active' : ''}" data-tab="bag">TÚI ĐỒ (${(prof.inventory || []).length})</button>
            <button type="button" class="brpg-tab ${this.hubTab === 'shop' ? 'active' : ''}" data-tab="shop">SHOP BOSS RIÊNG</button>
          </div>

          <div class="brpg-currencies">
            <div class="brpg-cur-pill souls" title="Tiền tệ độc quyền chế độ Boss (tách biệt 100% Cờ Cá Ngựa)">🔥 Hồn Boss: <strong>${fmtNum(prof.bossSouls)}</strong></div>
            <div class="brpg-cur-pill stones" title="Đá Cường Hóa trang bị +0..+15">💎 Đá CH: <strong>${fmtNum(prof.enhanceStones)}</strong></div>
            <div class="brpg-cur-pill books" title="Sách Kỹ Năng">${SKILL_BOOK_SVG} Sách KN: <strong>${fmtNum(prof.skillBooks)}</strong></div>
            ${
              this.isDevMode
                ? `<button id="brpg-dev-souls" type="button" class="st-hud-chip-btn dev">⚡ +5000 🔥</button>
                   <button id="brpg-dev-kill" type="button" class="st-hud-chip-btn dev">💀 Test Boss Rơi Đồ</button>`
                : ''
            }
          </div>
        </div>

        <!-- NỘI DUNG TAB -->
        <div class="brpg-hub-body">${bodyHtml}</div>

        <!-- MODAL SOI / SO SÁNH / CƯỜNG HÓA ĐỒ -->
        ${this.inspectModal ? this.buildInspectModalHtml(prof) : ''}
        <!-- MODAL CẢNH BÁO MUA ĐỒ KHÁC CLASS (-20% HIỆU QUẢ) -->
        ${this.pendingMismatchBuyShopId ? this.buildMismatchBuyConfirmModalHtml(prof) : ''}
        <!-- MODAL CHIẾN LỢI PHẨM BOSS CHẾT -->
        ${this.victoryModalReport ? this.buildVictoryLootModalHtml() : ''}
      </div>
    `;

    this.bindHubEvents();
    this.mountHubHeroStage(prof, stats);
    this.mountSkillPreviewStage(prof, stats);

    // Khôi phục chính xác vị trí thanh cuộn tức thì + sau 1 frame để tuyệt đối không nhảy trang!
    if (savedScrolls) {
      const restore = () => {
        if (!this.mountEl) return;
        const bodyEl = this.mountEl.querySelector('.brpg-hub-body');
        if (bodyEl && savedScrolls.body > 0) bodyEl.scrollTop = savedScrolls.body;
        const modalEl = this.mountEl.querySelector('.brpg-modal-card');
        if (modalEl && savedScrolls.modal > 0) modalEl.scrollTop = savedScrolls.modal;
        const skColEl = this.mountEl.querySelector('.brpg-sk-cards-col');
        if (skColEl && savedScrolls.skCol > 0) skColEl.scrollTop = savedScrolls.skCol;
        const scrEl = this.mountEl.querySelector('.brpg-screen');
        if (scrEl && savedScrolls.screen > 0) scrEl.scrollTop = savedScrolls.screen;
        if (savedScrolls.mount > 0) this.mountEl.scrollTop = savedScrolls.mount;
      };
      restore();
      requestAnimationFrame(restore);
    }
  }

  mountHubHeroStage(prof, stats) {
    this.disposeHeroStage();
    if (this.hubTab !== 'character') return;
    const host = this.mountEl?.querySelector('#brpg-hub-stage-canvas');
    if (!host) return;
    const loadout = computeHeroVisualLoadout(prof, stats);
    this.heroStage = new HeroStageCanvas(host, { loadout });
    if (this.pendingEquipBurst) {
      const burst = this.pendingEquipBurst;
      this.pendingEquipBurst = null;
      this.heroStage.triggerEquipBurst(burst);
    }
  }

  mountSkillPreviewStage(prof, stats) {
    this.disposeSkillPreview();
    if (this.hubTab !== 'skills') return;
    const host = this.mountEl?.querySelector('#brpg-skill-preview-host');
    if (!host) return;
    const viewCid = this.skillsViewClassId && BOSS_CLASSES[this.skillsViewClassId]
      ? this.skillsViewClassId
      : prof.classId || 'knight';
    const isMine = viewCid === prof.classId;
    const lv = isMine ? prof.skillLevels?.[this.skillsPreviewSlot] || 1 : 5;
    this.skillPreview = new SkillPreviewCanvas(host, {
      classId: viewCid,
      slot: this.skillsPreviewSlot || 'ulti',
      skillLevel: lv,
      baseAtk: stats?.atk || 3200,
    });
  }

  buildItemGlowOverlayHtml(rarity, enhanceLevel = 0) {
    const enh = Number(enhanceLevel) || 0;
    if (rarity === 'UR') {
      return `
        <span class="brpg-glow-ring ur" aria-hidden="true"></span>
        <span class="brpg-shimmer-sweep" aria-hidden="true"></span>
        <span class="brpg-ssr-embers ur" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>
        <span class="brpg-enh-sparkle lv15" aria-hidden="true"></span>
      `;
    }
    if (rarity === 'SSR') {
      return `
        <span class="brpg-glow-ring ssr" aria-hidden="true"></span>
        <span class="brpg-shimmer-sweep" aria-hidden="true"></span>
        <span class="brpg-ssr-embers" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>
        ${enh >= 10 ? `<span class="brpg-enh-sparkle ${enh >= 15 ? 'lv15' : 'lv10'}" aria-hidden="true"></span>` : ''}
      `;
    }
    if (rarity === 'SR') {
      return `
        <span class="brpg-glow-ring sr" aria-hidden="true"></span>
        <span class="brpg-shimmer-sweep" aria-hidden="true"></span>
        ${enh >= 10 ? `<span class="brpg-enh-sparkle lv10" aria-hidden="true"></span>` : ''}
      `;
    }
    return '';
  }

  buildEquipSlotHtml(slotDef, rawItem, classId = null) {
    const item = rawItem ? hydrateBossItem(rawItem) : null;
    const rar = item ? ITEM_RARITIES[item.rarity] || ITEM_RARITIES.N : null;
    if (!item) {
      return `
        <button type="button" class="brpg-eq-slot empty" data-eq-slot="${slotDef.id}">
          <span class="brpg-eq-ico">${slotDef.icon}</span>
          <span class="brpg-eq-empty-lbl">${slotDef.name}</span>
        </button>
      `;
    }
    const isMatched = isItemMatchedForClass(item, classId);
    const enhCls = item.enhanceLevel >= 15 ? 'enh-15' : item.enhanceLevel >= 10 ? 'enh-10' : '';
    return `
      <button type="button" class="brpg-eq-slot rarity-${item.rarity} ${enhCls} ${!isMatched ? 'mismatch-warn' : ''}" data-eq-slot="${slotDef.id}" style="border-color:${rar.border}; background:${rar.bg};" title="${escapeHtml(item.name)}${!isMatched ? ' (⚠️ Khác Class -20% hiệu quả!)' : ''}">
        ${this.buildItemGlowOverlayHtml(item.rarity, item.enhanceLevel)}
        <img src="${item.icon}" alt="${escapeHtml(item.name)}" class="brpg-eq-art" loading="lazy" />
        <span class="brpg-eq-rar" style="color:${rar.color};">${item.rarity}</span>
        ${item.enhanceLevel > 0 ? `<span class="brpg-eq-enh">+${item.enhanceLevel}</span>` : ''}
        ${!isMatched ? `<span class="brpg-eq-mismatch" title="Khác Class: giảm 20% hiệu quả!">⚠️-20%</span>` : ''}
        <span class="brpg-eq-subname">${escapeHtml(slotDef.name)}</span>
      </button>
    `;
  }

  buildCharacterTabHtml(prof, stats, cls, expNeed, expPct) {
    const leftSlots = EQUIP_SLOT_LIST.filter((s) => s.side === 'left');
    const rightSlots = EQUIP_SLOT_LIST.filter((s) => s.side === 'right');

    return `
      <div class="brpg-char-grid">
        <!-- CỘT TRÁI: CLASS, LEVEL, EXP, LỰC CHIẾN RỰC LỬA & BẢNG THUỘC TÍNH -->
        <div class="brpg-panel brpg-left-panel">
          <div class="brpg-role-banner">${escapeHtml(cls.title)}</div>
          <div class="brpg-char-name">${escapeHtml(cls.name)}</div>
          <div class="brpg-char-lv">Lv.${prof.level}</div>
          <div class="brpg-exp-label">EXP: ${fmtNum(prof.exp)} / ${fmtNum(expNeed)} (${expPct}%)</div>
          <div class="brpg-exp-bar"><div style="width:${expPct}%"></div></div>

          <div class="brpg-cp-crest">
            <div class="brpg-cp-lbl">⚔️ Lực Chiến</div>
            <div class="brpg-cp-val">${fmtNum(stats.combatPower)}</div>
          </div>

          <div class="brpg-divider-title">THUỘC TÍNH</div>
          <div class="brpg-stat-table">
            <div class="brpg-stat-row"><span>❤️ Sinh Lực:</span><strong>${fmtNum(stats.hp)}</strong></div>
            <div class="brpg-stat-row"><span>⚔️ Tấn Công:</span><strong>${fmtNum(stats.atk)}</strong></div>
            <div class="brpg-stat-row"><span>🛡️ Phòng Thủ:</span><strong>${fmtNum(stats.def)}</strong></div>
            <div class="brpg-stat-row"><span>💥 Bạo Kích:</span><strong>${stats.critRate}%</strong></div>
            <div class="brpg-stat-row"><span>🔥 ST Bạo:</span><strong>${stats.critDmg}%</strong></div>
            <div class="brpg-stat-row"><span>⚡ Tốc Đánh:</span><strong>${stats.aspd}</strong></div>
            <div class="brpg-stat-row"><span>🔱 Xuyên Giáp:</span><strong>${stats.armorPen}%</strong></div>
            <div class="brpg-stat-row"><span>⏱️ Giảm Hồi Chiêu:</span><strong>${stats.cdr || 0}%</strong></div>
            <div class="brpg-stat-row"><span>🌀 Tích Nộ / Hút Máu:</span><strong>+${stats.rageGain || 0}% / ${stats.lifesteal || 0}%</strong></div>
          </div>

          ${
            (stats.mismatchedSlots || []).length > 0
              ? `<div class="brpg-mismatch-alert-box">
                  ⚠️ Đang mặc <strong>${stats.mismatchedSlots.length} món khác Class</strong> (bị giảm <strong>-20% hiệu quả</strong> các món đó)! Hãy đổi sang đồ hợp Class <strong>${escapeHtml(cls.name)}</strong>.
                 </div>`
              : ''
          }

          ${
            stats.setBonuses.length > 0
              ? `<div class="brpg-set-box">
                  ${stats.setBonuses.map((b) => `<div>✨ ${escapeHtml(b)}</div>`).join('')}
                 </div>`
              : `<div class="brpg-set-hint">Mặc 2/4/6 món cùng 1 trong 5 Bộ SR/SSR để kích nổ Kỹ Năng Bộ & Hào Quang Thần Thánh!</div>`
          }
        </div>

        <!-- CHÍNH GIỮA: 6 Ô TRANG BỊ + NHÂN VẬT TRÊN ĐÀI TRẬN PHÁP XOAY 2.5D -->
        <div class="brpg-center-showcase aura-${stats.auraTier.toLowerCase()}">
          <div class="brpg-eq-col left">
            ${leftSlots.map((s) => this.buildEquipSlotHtml(s, prof.equipped?.[s.id], prof.classId)).join('')}
          </div>

          <div class="brpg-hero-pedestal main">
            <div id="brpg-hub-stage-canvas" class="brpg-hero-stage-host"></div>
            <div class="brpg-aura-caption">
              ${
                stats.auraTier === 'MYTHIC_6'
                  ? '🌟 THẦN THÁNH 6/6 SSR • CÁNH HOÀNG KIM & THÁI CỰC'
                  : stats.auraTier === 'SSR'
                  ? '👑 THẦN BINH SSR • ĐÔI CÁNH HOÀNG KIM'
                  : stats.auraTier === 'SR'
                  ? '💜 SỬ THI SR • PHÁP LUÂN TÍM'
                  : `${cls.icon} ${escapeHtml(cls.role)}`
              }
            </div>
          </div>

          <div class="brpg-eq-col right">
            ${rightSlots.map((s) => this.buildEquipSlotHtml(s, prof.equipped?.[s.id], prof.classId)).join('')}
          </div>
        </div>

        <!-- CỘT PHẢI: KỸ NĂNG CHIẾN ĐẤU + NÚT SHOP SR/SSR + NÚT VÀO ĐÁNH BOSS -->
        <div class="brpg-right-col">
          <div class="brpg-panel brpg-skills-panel">
            <div class="brpg-panel-title">KỸ NĂNG CHIẾN ĐẤU</div>
            <div class="brpg-skill-cards">
              ${['basic', 'skill1', 'passive', 'ulti']
                .map((slot) => {
                  const sk = cls.skills[slot];
                  const lv = prof.skillLevels?.[slot] || 1;
                  const isMax = lv >= sk.maxLevel;
                  const cost = getSkillUpgradeCost(slot, lv);
                  const canAfford =
                    !isMax && prof.bossSouls >= cost.bossSouls && prof.skillBooks >= cost.skillBooks;
                  return `
                  <div class="brpg-skill-card-mini ${slot === 'ulti' ? 'ulti' : ''}">
                    <div class="brpg-sk-medallion sm" style="--sk-col:${cls.color}; --sk-acc:${cls.accent};">
                      <img src="${sk.iconImage}" alt="${escapeHtml(sk.name)}" class="brpg-sk-png" loading="lazy" />
                    </div>
                    <div class="brpg-sk-mid">
                      <div class="brpg-sk-cat">${sk.label}:</div>
                      <strong>${escapeHtml(sk.name)}</strong>
                      <div class="brpg-sk-lv">Cấp ${lv}/${sk.maxLevel}</div>
                    </div>
                    ${
                      isMax
                        ? `<span class="brpg-sk-max">[MAX]</span>`
                        : `<button type="button" class="brpg-sk-upbtn ${canAfford ? 'ready' : ''}" data-up-skill="${slot}" title="Cần ${cost.bossSouls} 🔥${cost.skillBooks > 0 ? ` + ${cost.skillBooks} Sách KN` : ''}">
                            [NÂNG CẤP]
                            <small>${cost.bossSouls}🔥${cost.skillBooks > 0 ? ` +${cost.skillBooks}` : ''}</small>
                           </button>`
                    }
                  </div>
                `;
                })
                .join('')}
            </div>
          </div>

          <div class="brpg-bottom-cta-row">
            <button id="brpg-goto-shop" type="button" class="brpg-btn-shop-cta">💎 SHOP SR / SSR</button>
            <button id="brpg-enter-boss" type="button" class="brpg-btn-enter-boss">⚔️ VÀO ĐÁNH BOSS</button>
          </div>
        </div>
      </div>
    `;
  }

  buildSkillsTabHtml(prof, ownCls) {
    const viewCid =
      this.skillsViewClassId && BOSS_CLASSES[this.skillsViewClassId]
        ? this.skillsViewClassId
        : ownCls.id;
    const viewCls = BOSS_CLASSES[viewCid] || ownCls;
    const isOwnClass = viewCls.id === ownCls.id;
    const activeSlot = ['basic', 'skill1', 'passive', 'ulti'].includes(this.skillsPreviewSlot)
      ? this.skillsPreviewSlot
      : 'ulti';
    const activeSkill = viewCls.skills[activeSlot] || viewCls.skills.ulti;
    const activeLv = isOwnClass ? prof.skillLevels?.[activeSlot] || 1 : activeSkill.maxLevel;

    const buildDeltaLine = (slot, sk, lv) => {
      const isMax = lv >= sk.maxLevel;
      if (sk.baseMult) {
        const curPct = Math.round((sk.baseMult + (lv - 1) * (sk.perLevelMult || 0.08)) * 100);
        const stepPct = Math.round((sk.perLevelMult || 0.08) * 100);
        if (isMax) {
          return `<span class="brpg-sk-delta max">⚔️ Hệ số ST: <b>${curPct}% Công</b> (Tối đa)</span>`;
        }
        return `<span class="brpg-sk-delta">⚔️ Hệ số ST: <b>${curPct}%</b> → <b class="up">${curPct + stepPct}% Công (+${stepPct}%)</b></span>`;
      }
      // Nội tại (Passive)
      const bonusStep = Math.round((sk.perLevelBonus || 0.12) * 100);
      if (isMax) {
        return `<span class="brpg-sk-delta max">✨ Uy lực Nội Tại: <b>Cấp ${lv}/${sk.maxLevel}</b> (Tối đa)</span>`;
      }
      return `<span class="brpg-sk-delta">✨ Uy lực Nội Tại: <b>Cấp ${lv}</b> → <b class="up">Cấp ${lv + 1} (+${bonusStep}% hiệu lực)</b></span>`;
    };

    return `
      <div class="brpg-skills-showcase" style="--sk-cls-col:${viewCls.color}; --sk-cls-acc:${viewCls.accent};">
        <!-- THANH CHUYỂN ĐỔI XEM THỬ 6 CLASS PHÍA TRÊN -->
        <div class="brpg-sk-class-bar">
          <div class="brpg-sk-class-pills">
            ${BOSS_CLASS_LIST.map((c) => {
              const isMine = c.id === ownCls.id;
              const isSelected = c.id === viewCls.id;
              return `
                <button type="button" class="brpg-sk-cls-btn ${isSelected ? 'active' : ''} ${isMine ? 'mine' : ''}" data-sk-view-cls="${c.id}" style="--c-col:${c.color}; --c-acc:${c.accent};">
                  <img src="${c.skills.ulti.iconImage}" alt="" class="brpg-sk-cls-mini-ico" />
                  <div class="brpg-sk-cls-meta">
                    <strong>${escapeHtml(c.name)}</strong>
                    <span class="brpg-sk-cls-tag ${isMine ? 'gold' : ''}">${isMine ? '★ Đang Chọn' : '👁️ Xem Thử'}</span>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
          ${
            (prof.classChangeCards || 0) > 0
              ? `<button id="brpg-open-class-card" type="button" class="brpg-btn-shop-cta sm">📜 Đổi Class (${prof.classChangeCards})</button>`
              : ''
          }
        </div>

        <!-- BỐ CỤC 2 CỘT SANG TRỌNG: TRÁI LIVE PREVIEW • PHẢI 4 THẺ KỸ NĂNG ORNATE -->
        <div class="brpg-sk-2col">
          <!-- CỘT TRÁI: KHUNG XEM TRƯỚC TUYỆT KỸ / LIVE PREVIEW -->
          <div class="brpg-panel brpg-sk-preview-panel">
            <div class="brpg-sk-pv-head">
              <div>
                <div class="brpg-sk-pv-kicker">XEM TRƯỚC CHIÊU THỨC • LIVE PREVIEW</div>
                <strong>${escapeHtml(viewCls.name)} — ${escapeHtml(activeSkill.name)}</strong>
              </div>
              <button id="brpg-replay-skill-vfx" type="button" class="brpg-btn-enter-boss sm">🔁 Phát Lại Chiêu</button>
            </div>

            <div class="brpg-sk-pv-stage-frame">
              <div id="brpg-skill-preview-host" class="brpg-sk-pv-canvas-host"></div>
            </div>

            <div class="brpg-sk-pv-detail">
              <div class="brpg-sk-pv-detail-top">
                <div class="brpg-sk-medallion sm" style="--sk-col:${viewCls.color}; --sk-acc:${viewCls.accent};">
                  <img src="${activeSkill.iconImage}" alt="" class="brpg-sk-png" />
                </div>
                <div style="flex:1; min-width:0;">
                  <div class="brpg-sk-pv-tags">
                    <span class="brpg-pv-pill">${activeSkill.label}</span>
                    ${activeSkill.keyHint !== 'Nội Tại' ? `<span class="brpg-pv-pill key">Phím [${activeSkill.keyHint}]</span>` : '<span class="brpg-pv-pill key">Kích hoạt tự động</span>'}
                    ${activeSkill.cooldownMs ? `<span class="brpg-pv-pill">⏱️ Hồi ${(activeSkill.cooldownMs / 1000).toFixed(1)}s</span>` : ''}
                    ${activeSkill.rageGain ? `<span class="brpg-pv-pill">🌀 +${activeSkill.rageGain} Nộ</span>` : ''}
                    ${activeSlot === 'ulti' ? `<span class="brpg-pv-pill ult">🔥 100 Nộ • ${activeSkill.hitCount || 6} nhịp nổ</span>` : ''}
                  </div>
                  <div class="brpg-sk-pv-title">${escapeHtml(activeSkill.name)} <small>(Cấp ${activeLv}/${activeSkill.maxLevel})</small></div>
                </div>
              </div>
              <p class="brpg-sk-pv-desc">${escapeHtml(activeSkill.desc)}</p>
              ${
                !isOwnClass
                  ? `<div class="brpg-sk-demo-note">👁️ Bạn đang ở chế độ <strong>Xem Thử</strong> Class ${escapeHtml(viewCls.name)}. Mua <strong>Thẻ Chuyển Chức</strong> trong Shop Boss Riêng để chuyển sang nghề này!</div>`
                  : ''
              }
            </div>
          </div>

          <!-- CỘT PHẢI: 4 THẺ KỸ NĂNG ORNATE RPG -->
          <div class="brpg-sk-cards-col">
            ${['basic', 'skill1', 'passive', 'ulti']
              .map((slot) => {
                const sk = viewCls.skills[slot];
                const lv = isOwnClass ? prof.skillLevels?.[slot] || 1 : sk.maxLevel;
                const isMax = lv >= sk.maxLevel;
                const cost = getSkillUpgradeCost(slot, lv);
                const canAfford =
                  isOwnClass &&
                  !isMax &&
                  prof.bossSouls >= cost.bossSouls &&
                  prof.skillBooks >= cost.skillBooks;
                const isActive = slot === activeSlot;
                const isUlt = slot === 'ulti';
                const justUpgraded = isOwnClass && this.lastUpgradedSkillSlot === slot;
                const pct = Math.round((lv / Math.max(1, sk.maxLevel)) * 100);

                return `
                <div class="brpg-ornate-sk-card ${isUlt ? 'is-ulti' : ''} ${isActive ? 'selected' : ''} ${justUpgraded ? 'just-upgraded' : ''}" data-preview-slot="${slot}" style="--sk-col:${viewCls.color}; --sk-acc:${viewCls.accent};">
                  ${isUlt ? '<span class="brpg-glow-ring ssr" aria-hidden="true"></span><span class="brpg-shimmer-sweep" aria-hidden="true"></span>' : ''}
                  <div class="brpg-ornate-sk-inner">
                    <div class="brpg-sk-medallion lg ${isUlt ? 'ulti' : ''}" style="--sk-col:${viewCls.color}; --sk-acc:${viewCls.accent};">
                      <span class="brpg-medallion-halo"></span>
                      <img src="${sk.iconImage}" alt="${escapeHtml(sk.name)}" class="brpg-sk-png" loading="lazy" />
                    </div>

                    <div class="brpg-ornate-sk-mid">
                      <div class="brpg-ornate-sk-top">
                        <span class="brpg-sk-cat">${sk.label} ${sk.keyHint !== 'Nội Tại' ? `[${sk.keyHint}]` : ''}</span>
                        <span class="brpg-sk-lv-badge">Cấp ${lv}/${sk.maxLevel}</span>
                      </div>
                      <strong class="brpg-ornate-sk-name">${escapeHtml(sk.name)}</strong>
                      <div class="brpg-sk-pip-bar"><div style="width:${pct}%"></div></div>
                      ${buildDeltaLine(slot, sk, lv)}
                      <p class="brpg-ornate-sk-desc">${escapeHtml(sk.desc)}</p>
                    </div>

                    <div class="brpg-ornate-sk-act">
                      ${
                        !isOwnClass
                          ? `<span class="brpg-sk-demo-tag">👁️ Demo</span>`
                          : isMax
                          ? `<span class="brpg-sk-max-pill">👑 MAX</span>`
                          : `<button type="button" class="brpg-sk-upgrade-cta ${canAfford ? 'ready' : ''}" data-up-skill="${slot}">
                              <span>⬆️ NÂNG CẤP</span>
                              <small>${cost.bossSouls}🔥${cost.skillBooks > 0 ? ` + ${cost.skillBooks}${SKILL_BOOK_SVG}` : ''}</small>
                             </button>`
                      }
                    </div>
                  </div>
                </div>
              `;
              })
              .join('')}
          </div>
        </div>
      </div>
    `;
  }

  buildBagTabHtml(prof) {
    const inv = prof.inventory || [];
    const filtered = this.bagFilter === 'ALL' ? inv : inv.filter((it) => it?.rarity === this.bagFilter);
    const countN = inv.filter((it) => it?.rarity === 'N').length;

    return `
      <div class="brpg-tab-container">
        <div class="brpg-tab-header">
          <div class="brpg-filter-row">
            ${['ALL', 'UR', 'SSR', 'SR', 'R', 'N']
              .map(
                (f) =>
                  `<button type="button" class="brpg-filter-chip ${this.bagFilter === f ? 'active' : ''}" data-bag-filter="${f}">${f === 'ALL' ? `Tất Cả (${inv.length})` : f}</button>`
              )
              .join('')}
          </div>
          <div class="brpg-bag-actions">
            <button id="brpg-salvage-all-n" type="button" class="brpg-btn-ghost" ${countN === 0 ? 'disabled' : ''}>
              ♻️ Tách Nhanh Tất Cả Đồ N (${countN})
            </button>
          </div>
        </div>

        ${
          filtered.length === 0
            ? `<div class="brpg-empty-state">🎒 Túi đồ trống! Hãy <strong>Vào Đánh Boss</strong> để săn đồ N/R hoặc ghé <strong>Shop Boss Riêng</strong> mua trang bị SR / Thần Binh SSR!</div>`
            : `<div class="brpg-bag-grid">
                ${filtered
                  .map((rawIt) => {
                    const it = hydrateBossItem(rawIt);
                    const rar = ITEM_RARITIES[it.rarity] || ITEM_RARITIES.N;
                    const slot = EQUIP_SLOTS[it.slot] || EQUIP_SLOTS.weapon;
                    const effMain = getItemEffectiveMainValue(it);
                    const stLbl = STAT_LABELS[it.mainStat || slot.mainStat];
                    const deltaCp = computeItemDeltaCombatPower(prof, it);
                    const setInfo = it.setId ? EQUIPMENT_SETS[it.setId] : null;
                    const enhCls = it.enhanceLevel >= 15 ? 'enh-15' : it.enhanceLevel >= 10 ? 'enh-10' : '';
                    const isMatched = isItemMatchedForClass(it, prof.classId);
                    return `
                    <button type="button" class="brpg-bag-item rarity-${it.rarity} ${enhCls}" data-bag-uid="${it.uid}" style="border-color:${rar.border}; background:${rar.bg};">
                      ${this.buildItemGlowOverlayHtml(it.rarity, it.enhanceLevel)}
                      <div class="brpg-bag-top">
                        <span class="brpg-eq-rar" style="color:${rar.color};">${it.rarity}</span>
                        ${!isMatched ? `<span class="brpg-mismatch-pill">⚠️ -20%</span>` : it.enhanceLevel > 0 ? `<span class="brpg-eq-enh">+${it.enhanceLevel}</span>` : ''}
                      </div>
                      <div class="brpg-bag-art-wrap">
                        <img src="${it.icon}" alt="${escapeHtml(it.name)}" class="brpg-bag-art" loading="lazy" />
                        ${
                          deltaCp !== 0
                            ? `<span class="brpg-delta-chip ${deltaCp > 0 ? 'up' : 'down'}">${deltaCp > 0 ? `▲ +${fmtNum(deltaCp)}` : `▼ ${fmtNum(deltaCp)}`}</span>`
                            : ''
                        }
                      </div>
                      <div class="brpg-bag-name">${escapeHtml(it.name)}</div>
                      ${setInfo ? `<div class="brpg-bag-set" style="color:${setInfo.color};">${setInfo.icon} ${setInfo.shortName}</div>` : ''}
                      <div class="brpg-bag-stat">${stLbl.icon} +${formatStatValue(it.mainStat || slot.mainStat, effMain)}</div>
                    </button>
                  `;
                  })
                  .join('')}
              </div>`
        }
      </div>
    `;
  }

  buildShopTabHtml(prof) {
    const srvCat = this.state.shopCatalog;
    const catalog = {
      sr: Array.isArray(srvCat?.sr) && srvCat.sr.length >= 30 ? srvCat.sr : BOSS_SHOP_SR_ITEMS,
      ssr: Array.isArray(srvCat?.ssr) && srvCat.ssr.length >= 30 ? srvCat.ssr : BOSS_SHOP_SSR_ITEMS,
      consumables:
        Array.isArray(srvCat?.consumables) && srvCat.consumables.length > 0
          ? srvCat.consumables
          : BOSS_SHOP_CONSUMABLES,
    };
    const myCls = BOSS_CLASSES[prof.classId] || BOSS_CLASSES.knight;

    let itemsHtml = '';
    const isEquipTab = this.shopTab === 'sr' || this.shopTab === 'ssr';

    if (this.shopTab === 'consumable') {
      itemsHtml = (catalog.consumables || [])
        .map((c) => {
          const canAfford = prof.bossSouls >= c.priceSouls;
          return `
          <div class="brpg-panel brpg-shop-card rarity-R">
            <div class="brpg-shop-head">
              <span class="brpg-shop-ico">${c.icon}</span>
              <div>
                <strong>${escapeHtml(c.name)}</strong>
                <div class="brpg-shop-tag">Vật Phẩm Boss Mode</div>
              </div>
            </div>
            <p class="brpg-shop-desc">${escapeHtml(c.desc)}</p>
            <div class="brpg-shop-foot">
              <button type="button" class="brpg-btn-enter-boss sm ${canAfford ? '' : 'muted'}" data-buy-shop="${c.shopId}">
                🔥 Mua (${fmtNum(c.priceSouls)} Hồn Boss)
              </button>
            </div>
          </div>
        `;
        })
        .join('');
    } else {
      const rawList = this.shopTab === 'ssr' ? catalog.ssr || [] : catalog.sr || [];
      const list = rawList.filter((item) => {
        if (this.shopSlotFilter !== 'ALL' && item.slot !== this.shopSlotFilter) return false;
        if (this.shopSetFilter !== 'ALL' && item.setId !== this.shopSetFilter) return false;
        if (this.shopOnlyMyClass && !isItemMatchedForClass(item, prof.classId)) return false;
        return true;
      });

      itemsHtml =
        list.length === 0
          ? `<div class="brpg-empty-state" style="grid-column:1/-1;">Không có trang bị nào khớp bộ lọc.</div>`
          : list
              .map((rawItem) => {
                const item = hydrateBossItem(rawItem);
                const rar = ITEM_RARITIES[item.rarity] || ITEM_RARITIES.SR;
                const slot = EQUIP_SLOTS[item.slot] || EQUIP_SLOTS.weapon;
                const stLbl = STAT_LABELS[item.mainStat || slot.mainStat];
                const m2Lbl = item.mainStat2 ? STAT_LABELS[item.mainStat2.key] : null;
                const setInfo = item.setId ? EQUIPMENT_SETS[item.setId] : null;
                const deltaCp = computeItemDeltaCombatPower(prof, item);
                const canAfford = prof.bossSouls >= rawItem.priceSouls;
                const isMatched = isItemMatchedForClass(item, prof.classId);
                const recClasses = getItemRecommendedClassesLabel(item);
                return `
                <div class="brpg-panel brpg-shop-card rarity-${item.rarity}" style="border-color:${rar.border};">
                  ${this.buildItemGlowOverlayHtml(item.rarity, 0)}
                  <div class="brpg-shop-head brpg-shop-inspect-trigger" data-inspect-shop="${rawItem.shopId || item.templateId}" title="Bấm để soi chi tiết & so sánh Lực Chiến">
                    <div class="brpg-shop-art-frame rarity-${item.rarity}">
                      <img src="${item.icon}" alt="${escapeHtml(item.name)}" class="brpg-shop-art" loading="lazy" />
                    </div>
                    <div style="min-width:0; flex:1;">
                      <div class="brpg-shop-rar-tag" style="color:${rar.color};">[${item.rarity}] ${slot.name} ${setInfo ? `• ${setInfo.icon} ${setInfo.shortName}` : ''}</div>
                      <strong class="brpg-shop-title">${escapeHtml(item.name)}</strong>
                      <div class="brpg-class-fit-tag ${isMatched ? 'match' : 'mismatch'}">
                        ${
                          isMatched
                            ? `✓ Hợp Class ${escapeHtml(myCls.name)} (100%)`
                            : `⚠️ Khác Class (-20% Hiệu Quả) • Cho: ${escapeHtml(recClasses)}`
                        }
                      </div>
                      <div class="brpg-delta-inline ${deltaCp >= 0 ? 'up' : 'down'}">
                        ${deltaCp >= 0 ? `▲ +${fmtNum(deltaCp)}` : `▼ ${fmtNum(deltaCp)}`} Lực Chiến
                      </div>
                    </div>
                  </div>
                  <div class="brpg-shop-stats">
                    <div class="main">${stLbl.icon} ${stLbl.label}: <b>+${formatStatValue(item.mainStat, item.mainValue)}</b></div>
                    ${
                      item.mainStat2 && m2Lbl
                        ? `<div class="main2">${m2Lbl.icon} ${m2Lbl.label}: <b>+${formatStatValue(item.mainStat2.key, item.mainStat2.value)}</b></div>`
                        : ''
                    }
                    <div class="brpg-shop-subhint">+${rar.subCount} dòng phụ ngẫu nhiên (Tẩy luyện được) • Max +${item.maxEnhance}</div>
                  </div>
                  ${
                    item.uniquePassive
                      ? `<div class="brpg-shop-passive">${escapeHtml(item.uniquePassive.label)}</div>`
                      : setInfo
                      ? `<div class="brpg-shop-set" style="color:${setInfo.color};">${setInfo.icon} Bộ ${setInfo.name} (2/4/6 món) • Thức Tỉnh +10</div>`
                      : ''
                  }
                  <div class="brpg-shop-foot brpg-shop-foot-row">
                    <button type="button" class="brpg-btn-ghost sm" data-inspect-shop="${rawItem.shopId || item.templateId}">🔍 Soi & So Sánh</button>
                    <button type="button" class="brpg-btn-enter-boss sm ${canAfford ? '' : 'muted'}" data-buy-shop="${rawItem.shopId || item.templateId}">
                      🔥 Mua (${fmtNum(rawItem.priceSouls)})
                    </button>
                  </div>
                </div>
              `;
              })
              .join('');
    }

    return `
      <div class="brpg-tab-container">
        <div class="brpg-tab-header">
          <div class="brpg-filter-row">
            <button type="button" class="brpg-filter-chip ${this.shopTab === 'sr' ? 'active' : ''}" data-shop-tab="sr">💜 30 Đồ Sử Thi SR</button>
            <button type="button" class="brpg-filter-chip ${this.shopTab === 'ssr' ? 'active' : ''}" data-shop-tab="ssr">👑 30 Thần Trang SSR</button>
            <button type="button" class="brpg-filter-chip ${this.shopTab === 'consumable' ? 'active' : ''}" data-shop-tab="consumable">💎 Vật Phẩm & Chuyển Chức</button>
          </div>
          <div class="brpg-shop-note">
            🔒 100% giao dịch bằng <strong>🔥 Hồn Boss</strong> (Tách biệt hoàn toàn Cờ Cá Ngựa)
            ${
              (prof.classChangeCards || 0) > 0
                ? `<button id="brpg-open-class-card" type="button" class="brpg-btn-shop-cta sm" style="margin-left:8px;">📜 Dùng Thẻ Chuyển Chức (${prof.classChangeCards})</button>`
                : ''
            }
          </div>
        </div>

        ${
          isEquipTab
            ? `<div class="brpg-shop-filters-panel">
                <div class="brpg-filter-group">
                  <span class="brpg-filter-lbl">Ô Trang Bị:</span>
                  <button type="button" class="brpg-mini-chip ${this.shopSlotFilter === 'ALL' ? 'active' : ''}" data-shop-slot="ALL">Tất cả</button>
                  ${EQUIP_SLOT_LIST.map(
                    (s) =>
                      `<button type="button" class="brpg-mini-chip ${this.shopSlotFilter === s.id ? 'active' : ''}" data-shop-slot="${s.id}">${s.icon} ${s.name}</button>`
                  ).join('')}
                </div>
                <div class="brpg-filter-group">
                  <span class="brpg-filter-lbl">5 Bộ Trang Bị:</span>
                  <button type="button" class="brpg-mini-chip ${this.shopSetFilter === 'ALL' ? 'active' : ''}" data-shop-set="ALL">Tất cả Bộ</button>
                  ${EQUIPMENT_SET_LIST.map(
                    (st) =>
                      `<button type="button" class="brpg-mini-chip ${this.shopSetFilter === st.id ? 'active' : ''}" data-shop-set="${st.id}" style="--chip-col:${st.color};">${st.icon} ${st.shortName}</button>`
                  ).join('')}
                  <button id="brpg-shop-only-myclass" type="button" class="brpg-mini-chip fit-toggle ${this.shopOnlyMyClass ? 'active' : ''}">
                    ${this.shopOnlyMyClass ? '✅ Đang lọc: Hợp Class Tôi' : `🎯 Chỉ hiện đồ hợp ${escapeHtml(myCls.name)}`}
                  </button>
                </div>
              </div>`
            : ''
        }

        <div class="brpg-shop-grid">${itemsHtml}</div>
      </div>
    `;
  }

  renderSubstatListHtml(substats = []) {
    return substats
      .map((s) => {
        const lbl = STAT_LABELS[s.key] || { icon: '•', label: s.key };
        const q = SUBSTAT_QUALITIES[s.quality] || SUBSTAT_QUALITIES.white;
        return `
          <div class="brpg-sub-row" style="color:${q.color};">
            <span>• ${lbl.icon} ${lbl.label}: <b>+${formatStatValue(s.key, s.value)}</b></span>
            <span class="brpg-qual-pill q-${q.id}" style="border-color:${q.color}; color:${q.color};">${q.label}</span>
          </div>
        `;
      })
      .join('');
  }

  buildInspectModalHtml(prof) {
    const m = this.inspectModal;
    let rawItem = null;
    let shopDef = null;
    if (m.targetType === 'equipped') {
      rawItem = prof.equipped?.[m.slot] || null;
    } else if (m.targetType === 'shop') {
      shopDef = BOSS_ITEM_TEMPLATE_MAP[m.shopId] || null;
      rawItem = shopDef;
    } else {
      rawItem = (prof.inventory || []).find((it) => it?.uid === m.uid) || null;
    }

    const slotDef = EQUIP_SLOTS[rawItem?.slot || m.slot] || EQUIP_SLOTS.weapon;
    const bagCandidates = (prof.inventory || []).filter((it) => it?.slot === slotDef.id);

    if (!rawItem) {
      return `
        <div id="brpg-modal-bg" class="brpg-modal-overlay">
          <div class="brpg-panel brpg-modal-card vip-tooltip">
            <div class="brpg-modal-head">
              <strong>${slotDef.icon} Ô ${slotDef.name} (Đang Trống)</strong>
              <button id="brpg-modal-close" type="button" class="brpg-btn-ghost">✕</button>
            </div>
            ${
              bagCandidates.length === 0
                ? `<p class="brpg-empty-mini">Chưa có ${slotDef.name} nào trong túi. Hãy đánh Boss để rơi đồ N/R hoặc ghé Shop Boss Riêng mua SR/SSR!</p>`
                : `<div class="brpg-cand-list">
                    ${bagCandidates
                      .map((rawC) => {
                        const c = hydrateBossItem(rawC);
                        const r = ITEM_RARITIES[c.rarity] || ITEM_RARITIES.N;
                        const dCp = computeItemDeltaCombatPower(prof, c);
                        return `<div class="brpg-cand-row" style="border-color:${r.border};">
                          <img src="${c.icon}" alt="" class="brpg-cand-art" />
                          <div style="flex:1; min-width:0;">
                            <strong style="color:${r.color};">[${c.rarity}] ${escapeHtml(c.name)} ${c.enhanceLevel > 0 ? `+${c.enhanceLevel}` : ''}</strong>
                            <div>${STAT_LABELS[c.mainStat].icon} +${formatStatValue(c.mainStat, getItemEffectiveMainValue(c))} • <span style="color:#6ee7b7;">▲ +${fmtNum(dCp)} LC</span></div>
                          </div>
                          <button type="button" class="brpg-btn-enter-boss sm" data-equip-uid="${c.uid}">⚔️ Mặc</button>
                        </div>`;
                      })
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      `;
    }

    const item = hydrateBossItem(rawItem);
    const rar = ITEM_RARITIES[item.rarity] || ITEM_RARITIES.N;
    const enhCost = getEnhanceCost(item);
    const reforgeCost = getReforgeCost(item);
    const salvageRew = getSalvageReward(item);
    const effMain = getItemEffectiveMainValue(item);
    const effMain2 = getItemEffectiveMain2Value(item);
    const mainLbl = STAT_LABELS[item.mainStat] || { icon: slotDef.icon, label: slotDef.mainLabel };
    const main2Lbl = effMain2 ? STAT_LABELS[effMain2.key] : null;
    const isOwned = m.targetType === 'equipped' || m.targetType === 'inventory';
    const deltaCp = m.targetType === 'equipped' ? 0 : computeItemDeltaCombatPower(prof, item);

    // Tính số món cùng Bộ đang mặc
    const setDef = item.setId ? EQUIPMENT_SETS[item.setId] : null;
    const statsNow = computeBossCharacterStats(prof);
    const equippedSetCount = setDef ? statsNow.setCounts?.[setDef.id] || 0 : 0;

    // So sánh dòng chính vs đồ đang mặc
    const currentEq = m.targetType !== 'equipped' && prof.equipped?.[item.slot] ? hydrateBossItem(prof.equipped[item.slot]) : null;
    const diffMain = currentEq && currentEq.mainStat === item.mainStat ? effMain - getItemEffectiveMainValue(currentEq) : null;

    const pendingReforge = Array.isArray(rawItem.pendingReforge) && rawItem.pendingReforge.length > 0 ? rawItem.pendingReforge : null;
    const isClassMatched = isItemMatchedForClass(item, prof.classId);
    const recClassNames = getItemRecommendedClassesLabel(item);
    const myClassName = BOSS_CLASSES[prof.classId]?.name || 'Bạn';

    return `
      <div id="brpg-modal-bg" class="brpg-modal-overlay">
        <div class="brpg-panel brpg-modal-card vip-tooltip rarity-${item.rarity}" style="border-color:${rar.border}; box-shadow:0 0 34px ${rar.glow};">
          <!-- HEADER PHÁT SÁNG THEO PHẨM CHẤT -->
          <div class="brpg-tt-header" style="background:${rar.bg}; border-color:${rar.border};">
            <img src="${item.icon}" alt="${escapeHtml(item.name)}" class="brpg-tt-art" />
            <div class="brpg-tt-title-wrap">
              <div class="brpg-tt-badges">
                <span class="brpg-tt-rar" style="color:${rar.color};">[${item.rarity} • ${rar.name}]</span>
                <span class="brpg-tt-slot">${slotDef.icon} ${slotDef.name}</span>
                <span class="brpg-tt-enh">+${item.enhanceLevel} / +${item.maxEnhance}</span>
              </div>
              <strong class="brpg-tt-name" style="color:${rar.color};">${escapeHtml(item.name)}</strong>
              ${
                m.targetType !== 'equipped'
                  ? `<div class="brpg-tt-cp-delta ${deltaCp >= 0 ? 'up' : 'down'}">
                      ${deltaCp >= 0 ? `▲ +${fmtNum(deltaCp)}` : `▼ ${fmtNum(deltaCp)}`} Lực Chiến so với ô đang mặc${!isClassMatched ? ' (đã trừ -20%)' : ''}
                    </div>`
                  : `<div class="brpg-tt-cp-delta eq">✓ ĐANG TRANG BỊ TRÊN NHÂN VẬT</div>`
              }
            </div>
            <button id="brpg-modal-close" type="button" class="brpg-btn-ghost">✕</button>
          </div>

          <!-- CẢNH BÁO TƯƠNG THÍCH CLASS (100% HOẶC GIẢM 20%) -->
          <div class="brpg-tt-class-banner ${isClassMatched ? 'match' : 'mismatch'}">
            ${
              isClassMatched
                ? `✅ <strong>PHÙ HỢP CLASS ${escapeHtml(myClassName.toUpperCase())}</strong> — Phát huy <strong>100% sức mạnh</strong> trang bị!`
                : `⚠️ <strong>CẢNH BÁO KHÁC CLASS (-20% HIỆU QUẢ)!</strong> Món này dành cho <strong>${escapeHtml(recClassNames)}</strong>. Nếu <strong>${escapeHtml(myClassName)}</strong> mua/mặc sẽ chỉ phát huy <strong>80% chỉ số</strong>!`
            }
          </div>

          <!-- 1. DÒNG CHÍNH (1 HOẶC 2 DÒNG VỚI SSR) -->
          <div class="brpg-tt-section">
            <div class="brpg-tt-sec-title">CHỈ SỐ CHÍNH</div>
            <div class="brpg-tt-main-line">
              <span>${mainLbl.icon} ${mainLbl.label}: <b>+${formatStatValue(item.mainStat, effMain)}</b></span>
              ${
                diffMain !== null
                  ? `<small style="color:${diffMain >= 0 ? '#6ee7b7' : '#fca5a5'};">(${diffMain >= 0 ? '+' : ''}${formatStatValue(item.mainStat, diffMain)})</small>`
                  : ''
              }
            </div>
            ${
              effMain2 && main2Lbl
                ? `<div class="brpg-tt-main-line ssr2">
                    <span>${main2Lbl.icon} ${main2Lbl.label}: <b>+${formatStatValue(effMain2.key, effMain2.value)}</b></span>
                    <small style="color:#fde047;">[Dòng Chính 2 SSR]</small>
                  </div>`
                : ''
            }
          </div>

          <!-- 2. DÒNG PHỤ (4 PHẨM CHẤT TRẮNG / LAM / TÍM / VÀNG MAX) -->
          <div class="brpg-tt-section">
            <div class="brpg-tt-sec-title">DÒNG PHỤ (${(item.substats || []).length} DÒNG${m.targetType === 'shop' ? ' — MẪU THAM KHẢO' : ''})</div>
            <div class="brpg-sub-list">
              ${this.renderSubstatListHtml(item.substats || [])}
            </div>
          </div>

          <!-- 3. KHUNG VÀNG NỘI TẠI ĐẶC BIỆT (SSR / UR) & DÒNG CƠ GIỚI ĐỘC QUYỀN (UR) -->
          ${
            item.rarity === 'UR' && (item.urQuantumMod || item.urQuantumPassive)
              ? `<div class="brpg-tt-ur-box">
                  <div class="brpg-tt-ur-head">💎 SIÊU VIỆT CƠ GIỚI (UR — +45% CHỈ SỐ GỐC • MAX +20)</div>
                  ${item.urQuantumMod ? `<div>${escapeHtml(item.urQuantumMod.label)}</div>` : ''}
                  ${
                    item.urQuantumPassive
                      ? `<div class="brpg-tt-ur-passive">⚛️ <strong>${escapeHtml(item.urQuantumPassive.name)}:</strong> ${escapeHtml(item.urQuantumPassive.desc)}</div>`
                      : ''
                  }
                </div>`
              : ''
          }
          ${
            item.uniquePassive
              ? `<div class="brpg-tt-passive-box">
                  <div class="brpg-tt-passive-head">👑 NỘI TẠI THẦN BINH: ${escapeHtml(item.uniquePassive.name)}</div>
                  <div>${escapeHtml(item.uniquePassive.label)}</div>
                </div>`
              : ''
          }

          <!-- 4. KHUNG THỨC TỈNH +10 / +15 / SIÊU THỨC TỈNH +20 (UR) -->
          ${
            item.awakening10 || item.awakening15 || item.awakening20
              ? `<div class="brpg-tt-section">
                  <div class="brpg-tt-sec-title">THỨC TỈNH CƯỜNG HÓA</div>
                  ${
                    item.awakening10
                      ? `<div class="brpg-awake-row ${item.enhanceLevel >= 10 ? 'unlocked' : 'locked'}">
                          ${item.enhanceLevel >= 10 ? '🔥' : '🔒'} ${escapeHtml(item.awakening10.label)}
                        </div>`
                      : ''
                  }
                  ${
                    item.awakening15
                      ? `<div class="brpg-awake-row ${item.enhanceLevel >= 15 ? 'unlocked' : 'locked'}">
                          ${item.enhanceLevel >= 15 ? '👑' : '🔒'} ${escapeHtml(item.awakening15.label)}
                        </div>`
                      : ''
                  }
                  ${
                    item.awakening20
                      ? `<div class="brpg-awake-row ur-awake ${item.enhanceLevel >= 20 ? 'unlocked' : 'locked'}">
                          ${item.enhanceLevel >= 20 ? '💎' : '🔒'} ${escapeHtml(item.awakening20.label)}
                        </div>`
                      : ''
                  }
                </div>`
              : ''
          }

          <!-- 5. HIỆU ỨNG BỘ TRANG BỊ (2/4/6 MÓN — HIGHLIGHT XANH LÁ KHI KÍCH HOẠT) -->
          ${
            setDef
              ? `<div class="brpg-tt-set-box" style="border-color:${setDef.color};">
                  <div class="brpg-tt-set-head" style="color:${setDef.color};">
                    ${setDef.icon} BỘ ${setDef.name.toUpperCase()} (${equippedSetCount}/6 MÓN ĐANG MẶC)
                  </div>
                  ${[2, 4, 6]
                    .map((req) => {
                      const active = equippedSetCount >= req;
                      return `<div class="brpg-tt-set-tier ${active ? 'active' : ''}">
                        <span>${active ? '✅' : '○'}</span>
                        <span>${escapeHtml(setDef.bonuses[req].label)}</span>
                      </div>`;
                    })
                    .join('')}
                </div>`
              : ''
          }

          <!-- 6. CƯỜNG HÓA & TẨY LUYỆN DÒNG PHỤ (NẾU LÀ ĐỒ ĐANG SỞ HỮU) -->
          ${
            isOwned
              ? `<div class="brpg-modal-enh-box">
                  ${
                    enhCost.isMax
                      ? `<div style="color:#fde047; font-weight:900;">👑 ĐÃ CƯỜNG HÓA TỐI ĐA (+${enhCost.maxEnhance} bậc ${item.rarity})</div>`
                      : `<div class="brpg-enh-line">
                          <span>🔨 Cường Hóa <strong>+${item.enhanceLevel} → +${item.enhanceLevel + 1}</strong> (Tỷ lệ: <b>${enhCost.successRate}%</b>)</span>
                          <button id="brpg-do-enhance" type="button" class="brpg-btn-enter-boss sm">
                            🔨 Đập (${enhCost.stones}💎 + ${enhCost.souls}🔥)
                          </button>
                         </div>`
                  }

                  ${
                    reforgeCost.allowed
                      ? pendingReforge
                        ? `<div class="brpg-reforge-compare">
                            <div class="brpg-reforge-title">🔮 SO SÁNH KẾT QUẢ TẨY LUYỆN DÒNG PHỤ</div>
                            <div class="brpg-reforge-cols">
                              <div class="brpg-rf-col old">
                                <div class="brpg-rf-head">DÒNG CŨ</div>
                                ${this.renderSubstatListHtml(item.substats || [])}
                              </div>
                              <div class="brpg-rf-col new">
                                <div class="brpg-rf-head">DÒNG MỚI</div>
                                ${this.renderSubstatListHtml(pendingReforge)}
                              </div>
                            </div>
                            <div class="brpg-rf-actions">
                              <button id="brpg-rf-keep" type="button" class="brpg-btn-ghost">↩️ Giữ Cũ</button>
                              <button id="brpg-rf-accept" type="button" class="brpg-btn-enter-boss sm">✅ Lấy Mới</button>
                            </div>
                          </div>`
                        : `<div class="brpg-enh-line reforge">
                            <span>🔮 Tẩy Luyện Dòng Phụ (Roll Trắng/Lam/Tím/Vàng MAX — Giữ Cũ nếu không ưng)</span>
                            <button id="brpg-do-reforge" type="button" class="brpg-btn-shop-cta sm">
                              🔮 Tẩy (${reforgeCost.stones}💎 + ${reforgeCost.souls}🔥)
                            </button>
                           </div>`
                      : ''
                  }
                </div>`
              : ''
          }

          <!-- 7. CHÂN MODAL: MẶC / THÁO / TÁCH ĐỒ / MUA SHOP -->
          <div class="brpg-modal-foot">
            ${
              m.targetType === 'shop' && shopDef
                ? `<button type="button" class="brpg-btn-enter-boss sm" style="flex:1;" data-buy-shop="${shopDef.shopId || shopDef.templateId}">
                    🔥 Mua Ngay (${fmtNum(shopDef.priceSouls)} Hồn Boss)
                   </button>`
                : m.targetType === 'equipped'
                ? `<button id="brpg-do-unequip" type="button" class="brpg-btn-ghost">⬇️ Tháo Vào Túi</button>`
                : `<button type="button" class="brpg-btn-enter-boss sm" data-equip-uid="${item.uid}">⚔️ Trang Bị</button>
                   <button id="brpg-do-salvage" type="button" class="brpg-btn-ghost">♻️ Tách (+${salvageRew.bossSouls}🔥 +${salvageRew.enhanceStones}💎)</button>`
            }
          </div>

          ${
            m.targetType === 'equipped' && bagCandidates.length > 0
              ? `<div class="brpg-divider-title" style="margin-top:6px;">ĐỔI NHANH ĐỒ CÙNG Ô (${bagCandidates.length})</div>
                 <div class="brpg-cand-list">
                  ${bagCandidates
                    .slice(0, 6)
                    .map((rawC) => {
                      const c = hydrateBossItem(rawC);
                      const cr = ITEM_RARITIES[c.rarity] || ITEM_RARITIES.N;
                      const dCp = computeItemDeltaCombatPower(prof, c);
                      return `<div class="brpg-cand-row" style="border-color:${cr.border};">
                        <img src="${c.icon}" alt="" class="brpg-cand-art" />
                        <div style="flex:1; min-width:0;">
                          <div style="color:${cr.color}; font-weight:800;">[${c.rarity}] ${escapeHtml(c.name)} ${c.enhanceLevel > 0 ? `+${c.enhanceLevel}` : ''}</div>
                          <div style="font-size:11px; color:${dCp >= 0 ? '#6ee7b7' : '#fca5a5'};">${dCp >= 0 ? `▲ +${fmtNum(dCp)}` : `▼ ${fmtNum(dCp)}`} LC</div>
                        </div>
                        <button type="button" class="brpg-btn-enter-boss sm" data-equip-uid="${c.uid}">Đổi</button>
                      </div>`;
                    })
                    .join('')}
                 </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  buildMismatchBuyConfirmModalHtml(prof) {
    const tpl = BOSS_ITEM_TEMPLATE_MAP[this.pendingMismatchBuyShopId];
    if (!tpl) return '';
    const myCls = BOSS_CLASSES[prof.classId] || BOSS_CLASSES.knight;
    const recNames = getItemRecommendedClassesLabel(tpl);
    const rar = ITEM_RARITIES[tpl.rarity] || ITEM_RARITIES.SR;
    return `
      <div id="brpg-mismatch-bg" class="brpg-modal-overlay">
        <div class="brpg-panel brpg-modal-card brpg-warn-modal">
          <div class="brpg-warn-head">⚠️ CẢNH BÁO MUA TRANG BỊ KHÁC CLASS!</div>
          <div class="brpg-warn-item-row">
            <img src="${tpl.icon}" alt="" class="brpg-tt-art" style="width:62px; height:62px;" />
            <div>
              <strong style="color:${rar.color};">[${tpl.rarity}] ${escapeHtml(tpl.name)}</strong>
              <div style="font-size:12px; color:#fed7aa; margin-top:2px;">Dành cho: <b>${escapeHtml(recNames)}</b></div>
              <div style="font-size:12px; color:#93c5fd;">Class hiện tại của bạn: <b>${escapeHtml(myCls.name)}</b></div>
            </div>
          </div>
          <p class="brpg-warn-desc">
            Trang bị này <strong>không khớp nghề nghiệp ${escapeHtml(myCls.name)}</strong>! Nếu bạn mua và mặc lên người, toàn bộ chỉ số của món đồ này sẽ bị <strong>GIẢM 20% hiệu quả</strong> (chỉ nhận 80% sức mạnh).
          </p>
          <div class="brpg-warn-actions">
            <button id="brpg-mismatch-cancel" type="button" class="brpg-btn-enter-boss sm">✕ Hủy, Chọn Đồ Đúng Class</button>
            <button id="brpg-mismatch-confirm" type="button" class="brpg-btn-ghost">⚠️ Vẫn Mua (${fmtNum(tpl.priceSouls)} 🔥)</button>
          </div>
        </div>
      </div>
    `;
  }

  bindHubEvents() {
    this.mountEl.querySelectorAll('.brpg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.hubTab = btn.dataset.tab;
        this.renderHubView();
      });
    });

    this.mountEl.querySelector('#brpg-goto-shop')?.addEventListener('click', () => {
      audioManager.play('click');
      this.hubTab = 'shop';
      this.shopTab = 'ssr';
      this.renderHubView();
    });

    this.mountEl.querySelector('#brpg-enter-boss')?.addEventListener('click', () => {
      audioManager.play('click');
      this.viewMode = 'battle';
      this.mountedBattleDom = false;
      this.renderCurrentView();
    });

    this.mountEl.querySelector('#brpg-open-class-card')?.addEventListener('click', () => {
      audioManager.play('click');
      this.isClassCardMode = true;
      this.previewClassId = this.state.rpgProfile?.classId || 'knight';
      this.viewMode = 'class_select';
      this.renderCurrentView();
    });

    this.mountEl.querySelectorAll('[data-eq-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.inspectModal = { targetType: 'equipped', slot: btn.dataset.eqSlot, uid: null };
        this.renderHubView();
      });
    });

    this.mountEl.querySelectorAll('[data-bag-uid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.inspectModal = { targetType: 'inventory', slot: null, uid: btn.dataset.bagUid };
        this.renderHubView();
      });
    });

    this.mountEl.querySelectorAll('[data-bag-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bagFilter = btn.dataset.bagFilter;
        this.renderHubView();
      });
    });

    this.mountEl.querySelector('#brpg-salvage-all-n')?.addEventListener('click', () => {
      this.handleSalvage({ mode: 'all_n' });
    });

    this.mountEl.querySelectorAll('[data-shop-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.shopTab = btn.dataset.shopTab;
        this.renderHubView();
      });
    });

    this.mountEl.querySelectorAll('[data-shop-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.shopSlotFilter = btn.dataset.shopSlot;
        this.renderHubView();
      });
    });

    this.mountEl.querySelectorAll('[data-shop-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.shopSetFilter = btn.dataset.shopSet;
        this.renderHubView();
      });
    });

    this.mountEl.querySelector('#brpg-shop-only-myclass')?.addEventListener('click', () => {
      audioManager.play('click');
      this.shopOnlyMyClass = !this.shopOnlyMyClass;
      this.renderHubView();
    });

    this.mountEl.querySelector('#brpg-mismatch-cancel')?.addEventListener('click', () => {
      this.pendingMismatchBuyShopId = null;
      this.renderHubView();
    });
    this.mountEl.querySelector('#brpg-mismatch-bg')?.addEventListener('click', (e) => {
      if (e.target.id === 'brpg-mismatch-bg') {
        this.pendingMismatchBuyShopId = null;
        this.renderHubView();
      }
    });
    this.mountEl.querySelector('#brpg-mismatch-confirm')?.addEventListener('click', () => {
      const sid = this.pendingMismatchBuyShopId;
      if (sid) this.handleBuyShopItem(sid, true);
    });

    this.mountEl.querySelectorAll('[data-inspect-shop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.inspectModal = { targetType: 'shop', slot: null, uid: null, shopId: btn.dataset.inspectShop };
        this.renderHubView();
      });
    });

    this.mountEl.querySelectorAll('[data-up-skill]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.handleUpgradeSkill(btn.dataset.upSkill);
      });
    });

    this.mountEl.querySelectorAll('[data-sk-view-cls]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioManager.play('click');
        this.skillsViewClassId = btn.dataset.skViewCls;
        this.renderHubView();
      });
    });

    this.mountEl.querySelectorAll('[data-preview-slot]').forEach((card) => {
      card.addEventListener('click', () => {
        audioManager.play('click');
        this.skillsPreviewSlot = card.dataset.previewSlot;
        this.renderHubView();
      });
    });

    this.mountEl.querySelector('#brpg-replay-skill-vfx')?.addEventListener('click', () => {
      audioManager.play('click');
      this.skillPreview?.replaySkill();
    });

    this.mountEl.querySelectorAll('[data-buy-shop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.inspectModal = null;
        this.handleBuyShopItem(btn.dataset.buyShop);
      });
    });

    // Modal Inspect events
    this.mountEl.querySelector('#brpg-modal-close')?.addEventListener('click', () => {
      this.inspectModal = null;
      this.renderHubView();
    });
    this.mountEl.querySelector('#brpg-modal-bg')?.addEventListener('click', (e) => {
      if (e.target.id === 'brpg-modal-bg') {
        this.inspectModal = null;
        this.renderHubView();
      }
    });
    this.mountEl.querySelectorAll('[data-equip-uid]').forEach((btn) => {
      btn.addEventListener('click', () => this.handleEquipItem(btn.dataset.equipUid));
    });
    this.mountEl.querySelector('#brpg-do-unequip')?.addEventListener('click', () => {
      if (this.inspectModal?.slot) this.handleUnequipSlot(this.inspectModal.slot);
    });
    this.mountEl.querySelector('#brpg-do-enhance')?.addEventListener('click', () => {
      if (this.inspectModal) this.handleEnhanceItem(this.inspectModal);
    });
    this.mountEl.querySelector('#brpg-do-reforge')?.addEventListener('click', () => {
      if (this.inspectModal) this.handleReforgeItem(this.inspectModal);
    });
    this.mountEl.querySelector('#brpg-rf-keep')?.addEventListener('click', () => {
      if (this.inspectModal) this.handleCommitReforge(this.inspectModal, false);
    });
    this.mountEl.querySelector('#brpg-rf-accept')?.addEventListener('click', () => {
      if (this.inspectModal) this.handleCommitReforge(this.inspectModal, true);
    });
    this.mountEl.querySelector('#brpg-do-salvage')?.addEventListener('click', () => {
      if (this.inspectModal?.uid) this.handleSalvage({ uid: this.inspectModal.uid });
    });

    // Dev test buttons
    this.mountEl.querySelector('#brpg-dev-souls')?.addEventListener('click', () => this.handleDevAddSouls());
    this.mountEl.querySelector('#brpg-dev-kill')?.addEventListener('click', () => this.handleDevKillBoss());
    this.mountEl.querySelector('#st-close-vm')?.addEventListener('click', () => {
      this.victoryModalReport = null;
      this.renderHubView();
    });
  }

  // ===== MÀN HÌNH 3: SÂN KHẤU ĐÁNH BOSS 2.5D (60 FPS CANVAS 2D) =====
  renderBattleStage() {
    if (this.mountedBattleDom && this.arena25d) {
      this.updateBattleHudDom();
      return;
    }

    const prof = this.state.rpgProfile;
    const stats = this.state.computedStats || computeBossCharacterStats(prof);
    const cls = BOSS_CLASSES[prof.classId] || BOSS_CLASSES.knight;
    const boss = this.state.boss || {};

    this.mountEl.innerHTML = `
      <div class="st-3d-wrapper st-25d-wrapper">
        <div id="st-25d-canvas-host" class="st-3d-canvas-host"></div>
        <div id="st-h5-cutin" class="st-h5-cutin hidden"></div>

        <!-- GÓC TRÊN TRÁI: VỀ SẢNH NHÂN VẬT + TOP 5 DPS GỌN -->
        <div class="brpg-battle-topleft">
          <button id="brpg-back-hub" type="button" class="st-hud-chip-btn">⬅️ Nhân Vật & Đồ</button>
          <div class="st-hud-dps-box">
            <div class="st-c5-title">🔥 TOP 5 DPS ĐỢT NÀY</div>
            <div id="st-corner-top5" class="st-c5-list"></div>
          </div>
          <div id="st-combo-box" class="st-combo-box inline hidden">
            <div class="st-combo-lbl">COMBO</div>
            <div id="st-combo-num" class="st-combo-num">x2</div>
          </div>
        </div>

        <div id="st-3d-callout" class="st-arena-callout"></div>
        <div id="st-3d-toast" class="st-3d-toast"></div>

        <!-- HUD TRÊN GIỮA: THANH HP ĐA TẦNG + GIÁP + 1 HUY HIỆU VỠ GIÁP -->
        <div class="st-hud-boss-top st-h5-boss-hud">
          <div class="st-hud-boss-title">
            <strong id="st-hud-bname">🐉 ${escapeHtml(boss.bossName || 'Ma Vương Dung Nham')} — LV.${boss.bossLevel || 1}</strong>
            <span id="st-hud-raiders" class="st-raiders-chip">👥 ${Math.max(1, boss.activeRaiders || 1)}</span>
          </div>
          <div class="st-bar-track hp st-arena-hp st-h5-hp-track">
            <div class="st-h5-hp-layer-gold"></div>
            <div id="st-hp-fill" class="st-bar-fill hp st-h5-hp-fill" style="width:100%"></div>
            <div class="st-h5-hp-ticks"></div>
            <span id="st-hp-text" class="st-bar-inner-txt">-- / -- HP</span>
          </div>
          <div class="st-bar-track armor st-arena-armor st-h5-armor-track">
            <div id="st-armor-fill" class="st-bar-fill armor" style="width:100%"></div>
            <span id="st-armor-text" class="st-bar-inner-txt sm">🛡️ Giáp: 100/100</span>
          </div>
          <div class="st-hud-status-row">
            <span id="st-broken-banner" class="st-mini-tag break hidden">💥 VỠ GIÁP x1.8!</span>
            <span id="st-debuff-banner" class="st-mini-tag break hidden">🔱 -20% THỦ BOSS</span>
            <span id="st-server-buff" class="st-mini-tag buff hidden">⚡ +20% ST TOÀN ĐỘI</span>
            <span id="st-aoe-banner" class="st-mini-tag aoe hidden">⚠️ BẤM NÉ ĐÒN (SPACE)!</span>
            <span id="st-respawn-banner" class="st-mini-tag respawn hidden">💀 Boss hồi sinh sau 25s</span>
          </div>
        </div>

        <!-- GÓC TRÊN PHẢI: HỒN BOSS + TEST DEV -->
        <div class="st-hud-topright">
          <div class="st-hud-menu-btns">
            <span class="brpg-cur-pill souls sm">🔥 <b id="st-battle-souls">${fmtNum(prof.bossSouls)}</b></span>
            <button id="st-battle-shop" type="button" class="st-hud-chip-btn">💎 Shop Boss</button>
            ${
              this.isDevMode
                ? `<button id="st-dev-souls" type="button" class="st-hud-chip-btn dev">⚡ +2000 🔥</button>
                   <button id="st-dev-aoe" type="button" class="st-hud-chip-btn dev">☄️ Test Thiên Thạch</button>
                   <button id="st-dev-kill" type="button" class="st-hud-chip-btn dev">💀 Test Rơi Đồ</button>`
                : ''
            }
          </div>
        </div>

        <div id="st-stun-banner" class="st-3d-stun-pill hidden">⚡ ĐANG BỊ CHOÁNG!</div>

        <!-- GÓC DƯỚI TRÁI: CLASS ĐANG ĐÁNH + AUTO -->
        <div class="st-hud-bottomleft st-h5-bottomleft">
          <div class="st-h5-hero-card" id="brpg-battle-hero-card">
            <img src="${cls.image}" alt="" class="st-h5-hero-thumb" />
            <div class="st-h5-hero-meta">
              <strong>${escapeHtml(cls.name)} • Lv.${prof.level}</strong>
              <span>⚔️ LC ${fmtNum(stats.combatPower)} • ${stats.auraTier !== 'NONE' ? `✨ ${stats.auraTier}` : 'Chuẩn'}</span>
            </div>
          </div>
          <div class="st-h5-auto-row">
            <button id="st-btn-auto" type="button" class="st-h5-auto-btn">🤖 AUTO: TẮT</button>
            <div class="st-pc-hints">J: Đánh • Q: Chiêu 1 • Space: Né • R: Tuyệt Kỹ</div>
          </div>
        </div>

        <!-- GÓC DƯỚI PHẢI: 4 NÚT KỸ NĂNG CHIẾN ĐẤU DÙNG 4 ICON PNG VẼ TAY + VÒNG HỒI CHIÊU ĐỒNG HỒ -->
        <div class="st-hud-bottomright st-h5-bottomright brpg-4btn-cluster">
          <button id="st-moba-dash" type="button" class="st-moba-btn dash brpg-png-skill-btn">
            <img src="${cls.skills.passive.iconImage}" alt="Né Đòn" class="brpg-moba-png" />
            <div id="st-dash-sweep" class="brpg-cd-sweep" style="--cd-deg:0deg"></div>
            <span class="st-mb-lbl">NÉ ĐÒN</span>
            <small id="st-dash-cd" class="st-mb-cd">Space</small>
          </button>
          <button id="st-moba-s1" type="button" class="st-moba-btn skill1 brpg-png-skill-btn">
            <img src="${cls.skills.skill1.iconImage}" alt="${escapeHtml(cls.skills.skill1.name)}" class="brpg-moba-png" />
            <div id="st-s1-sweep" class="brpg-cd-sweep" style="--cd-deg:0deg"></div>
            <span class="st-mb-lbl">CHIÊU 1</span>
            <small id="st-s1-cd" class="st-mb-cd">Q</small>
          </button>
          <button id="st-moba-skill" type="button" class="st-moba-btn skill brpg-png-skill-btn ulti-btn">
            <span class="brpg-ulti-fire-ring" aria-hidden="true"></span>
            <img src="${cls.skills.ulti.iconImage}" alt="${escapeHtml(cls.skills.ulti.name)}" class="brpg-moba-png" />
            <div id="st-skill-fill" class="st-skill-rage-fill" style="height:0%"></div>
            <span class="st-mb-lbl">TUYỆT KỸ</span>
            <small id="st-skill-rage" class="st-mb-cd">0%</small>
          </button>
          <button id="st-moba-attack" type="button" class="st-moba-btn attack brpg-png-skill-btn">
            <img src="${cls.skills.basic.iconImage}" alt="${escapeHtml(cls.skills.basic.name)}" class="brpg-moba-png" />
            <span class="st-mb-lbl">ĐÁNH</span>
            <small id="st-atk-cd" class="st-mb-cd">J</small>
          </button>
        </div>

        <div id="st-victory-overlay" class="st-victory-modal hidden"></div>
      </div>
    `;

    this.mountedBattleDom = true;
    this.initBattleEngine();
    this.bindBattleEvents();
    this.updateBattleHudDom();
    this.renderVictoryOverlay();
  }

  initBattleEngine() {
    const host = this.mountEl?.querySelector('#st-25d-canvas-host');
    if (!host) return;
    this.disposeArena();

    const prof = this.state.rpgProfile;
    const stats = this.state.computedStats || computeBossCharacterStats(prof);
    const visualLoadout = computeHeroVisualLoadout(prof, stats);
    this.arena25d = new SuThiArena25D(host, {
      myPlayerId: this.myPlayerId,
      myDisplayName: this.myDisplayName || 'Chiến Binh',
      initialClassId: prof.classId || 'knight',
      initialAuraTier: stats.auraTier || 'NONE',
      initialVisualLoadout: visualLoadout,
      onRequestAction: (type) => this.handleAttack(type),
      onDash: () => audioManager.play('cong_khong_gian'),
      onUltimateCutIn: (style, ev) => this.playUltimateCutIn(style, ev),
      onComboChange: (count) => this.updateComboBadge(count),
      onPerfectDodge: async (aoeId) => {
        audioManager.play('bat_quai');
        const res = await this.handlers.onPerfectDodge3D?.(aoeId);
        if (res?.bootsSuperCrit) {
          this.showCenterCallout('🥾 THẦN HÀI PHẢN KÍCH! +50 NỘ & ĐÒN KẾ +250% ST BẠO!', 'buff');
        } else {
          this.showCenterCallout('⚡ NÉ HOÀN HẢO! +30 NỘ!', 'buff');
        }
        if (res?.ok && res.combat && this.state) {
          this.state.combat = res.combat;
          this.updateBattleHudDom();
        }
      },
      onAoeHit: async (aoeId) => {
        const res = await this.handlers.onAoeStun3D?.(aoeId);
        if (res?.blockedByBell) {
          audioManager.play('bat_quai');
          this.localStunUntilMs = 0;
          if (this.arena25d) this.arena25d.stunTimeLeft = 0;
          this.showCenterCallout('🔔 ĐÔNG HOÀNG KIM CHUNG CHẶN SẠCH AOE!', 'buff');
        } else if (res?.autoDodged || res?.immuneStun) {
          audioManager.play('cong_khong_gian');
          this.localStunUntilMs = 0;
          if (this.arena25d) this.arena25d.stunTimeLeft = 0;
          this.showCenterCallout(
            res.autoDodged ? '💨 NÉ TRÁNH TỰ ĐỘNG!' : '👑 MIỄN NHIỄM CHOÁNG!',
            'buff'
          );
        } else {
          audioManager.play('thien_thach');
          this.localStunUntilMs = Date.now() + (res?.stunMs || 2400);
        }
        if (res?.ok && res.combat && this.state) {
          this.state.combat = res.combat;
          this.syncBossTimersFromState(null, res.combat);
        }
      },
    });

    this.arena25d.setAutoAttack(this.autoAttackEnabled);
    this.arena25d.syncPlayersList(this.players);
    this.syncArenaBossFlags();
  }

  bindBattleEvents() {
    this.mountEl.querySelector('#brpg-back-hub')?.addEventListener('click', () => {
      audioManager.play('click');
      this.autoAttackEnabled = false;
      this.viewMode = 'hub';
      this.hubTab = 'character';
      this.renderCurrentView();
    });
    this.mountEl.querySelector('#brpg-battle-hero-card')?.addEventListener('click', () => {
      audioManager.play('click');
      this.autoAttackEnabled = false;
      this.viewMode = 'hub';
      this.hubTab = 'character';
      this.renderCurrentView();
    });
    this.mountEl.querySelector('#st-battle-shop')?.addEventListener('click', () => {
      audioManager.play('click');
      this.autoAttackEnabled = false;
      this.viewMode = 'hub';
      this.hubTab = 'shop';
      this.renderCurrentView();
    });

    this.mountEl.querySelector('#st-moba-attack')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.arena25d?.triggerBasic();
    });
    this.mountEl.querySelector('#st-moba-s1')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.arena25d?.triggerSkill1();
    });
    this.mountEl.querySelector('#st-moba-dash')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.arena25d?.triggerDash();
    });
    this.mountEl.querySelector('#st-moba-skill')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.arena25d?.triggerUlti();
    });

    this.mountEl.querySelector('#st-btn-auto')?.addEventListener('click', () => {
      audioManager.play('click');
      this.autoAttackEnabled = !this.autoAttackEnabled;
      this.arena25d?.setAutoAttack(this.autoAttackEnabled);
      this.updateBattleHudDom();
    });

    this.mountEl.querySelector('#st-dev-souls')?.addEventListener('click', () => this.handleDevAddSouls());
    this.mountEl.querySelector('#st-dev-kill')?.addEventListener('click', () => this.handleDevKillBoss());
    this.mountEl.querySelector('#st-dev-aoe')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevTriggerEnrage?.();
      if (res?.ok) this.setMessage(res.message, false);
      else if (res?.error) this.setMessage(res.error, true);
    });
  }

  playUltimateCutIn(style, _ev) {
    const cutin = this.mountEl?.querySelector('#st-h5-cutin');
    if (!cutin || !style) return;

    cutin.style.setProperty('--cutin-accent', style.accent || '#fde047');
    cutin.style.setProperty('--cutin-glow', style.glow || '#ef4444');
    cutin.innerHTML = `
      <div class="st-cutin-backdrop"></div>
      <div class="st-cutin-slash-ribbon"></div>
      <img src="${style.sprite}" alt="" class="st-cutin-hero-art" />
      <div class="st-cutin-text-wrap">
        <div class="st-cutin-title">${escapeHtml(style.title)}</div>
        <div class="st-cutin-sub">${escapeHtml(style.subtitle)}</div>
      </div>
    `;
    cutin.classList.remove('hidden', 'active');
    void cutin.offsetWidth;
    cutin.classList.add('active');

    clearTimeout(this.cutInTimer);
    this.cutInTimer = setTimeout(() => {
      cutin.classList.remove('active');
      cutin.classList.add('hidden');
    }, 840);
  }

  updateComboBadge(comboCount) {
    const box = this.mountEl?.querySelector('#st-combo-box');
    const numEl = this.mountEl?.querySelector('#st-combo-num');
    if (!box || !numEl) return;
    if (!comboCount || comboCount < 2) {
      box.classList.add('hidden');
      return;
    }
    numEl.textContent = `x${comboCount}`;
    box.classList.remove('hidden', 'pop');
    void box.offsetWidth;
    box.classList.add('pop');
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

  updateBattleHudDom() {
    if (!this.state || !this.mountedBattleDom || !this.mountEl) return;
    const now = Date.now();
    const boss = this.state.boss || {};
    const combat = this.state.combat || { rage: 0 };
    const prof = this.state.rpgProfile || {};

    const bNameEl = this.mountEl.querySelector('#st-hud-bname');
    if (bNameEl) bNameEl.textContent = `🐉 ${boss.bossName || 'Ma Vương Dung Nham'} — LV.${boss.bossLevel || 1}`;
    const rEl = this.mountEl.querySelector('#st-hud-raiders');
    if (rEl) rEl.textContent = `👥 ${Math.max(this.players.length || 1, boss.activeRaiders || 1)} chiến binh`;

    const soulsEl = this.mountEl.querySelector('#st-battle-souls');
    if (soulsEl) soulsEl.textContent = fmtNum(prof.bossSouls || 0);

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
      armorTxt.textContent = `🛡️ Giáp Hắc Diện: ${isBroken ? 0 : boss.currentArmor ?? 100}/${boss.maxArmor ?? 100}`;
    }

    const brokenEl = this.mountEl.querySelector('#st-broken-banner');
    if (brokenEl) {
      brokenEl.classList.toggle('hidden', !isBroken);
      if (isBroken) brokenEl.textContent = `💥 VỠ GIÁP x1.8 (${(brokenLeftMs / 1000).toFixed(1)}s)`;
    }

    const debuffLeftMs = Math.max(0, this.localDefDebuffUntilMs - now);
    const debuffEl = this.mountEl.querySelector('#st-debuff-banner');
    if (debuffEl) {
      debuffEl.classList.toggle('hidden', debuffLeftMs <= 0);
      if (debuffLeftMs > 0) debuffEl.textContent = `🔱 -20% THỦ BOSS (${(debuffLeftMs / 1000).toFixed(1)}s)`;
    }

    const buffLeftMs = Math.max(0, this.localBuffUntilMs - now);
    const buffEl = this.mountEl.querySelector('#st-server-buff');
    if (buffEl) {
      buffEl.classList.toggle('hidden', buffLeftMs <= 0);
      if (buffLeftMs > 0) buffEl.textContent = `⚡ +20% ST TOÀN ĐỘI (${(buffLeftMs / 1000).toFixed(1)}s)`;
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

    this.syncArenaBossFlags();

    const autoBtn = this.mountEl.querySelector('#st-btn-auto');
    if (autoBtn) {
      autoBtn.classList.toggle('active', this.autoAttackEnabled);
      autoBtn.textContent = this.autoAttackEnabled ? '🤖 AUTO: BẬT' : '🤖 AUTO: TẮT';
    }

    const dashInfo = this.arena25d?.getDashState() || { cooldownLeft: 0, stunTimeLeft: 0, aoeActive: false };
    const stunLeftSec = Math.max(dashInfo.stunTimeLeft || 0, Math.max(0, this.localStunUntilMs - now) / 1000);
    const isStunned = stunLeftSec > 0.05;
    const stunEl = this.mountEl.querySelector('#st-stun-banner');
    if (stunEl) {
      stunEl.classList.toggle('hidden', !isStunned);
      if (isStunned) stunEl.textContent = `⚡ BỊ CHOÁNG! (${stunLeftSec.toFixed(1)}s)`;
    }

    // 4 nút: Đánh (J), Chiêu 1 (Q), Né Đòn (Space), Tuyệt Kỹ (R)
    const basicCdMs = Math.max(0, this.localBasicCdUntilMs - now);
    const atkBtn = this.mountEl.querySelector('#st-moba-attack');
    const atkCdEl = this.mountEl.querySelector('#st-atk-cd');
    if (atkBtn) atkBtn.disabled = boss.status !== 'active' || isStunned || basicCdMs > 0 || this.busyAction;
    if (atkCdEl) atkCdEl.textContent = basicCdMs > 0 ? `${(basicCdMs / 1000).toFixed(1)}s` : 'J';

    const s1CdMs = Math.max(0, this.localSkill1CdUntilMs - now);
    const s1Btn = this.mountEl.querySelector('#st-moba-s1');
    const s1CdEl = this.mountEl.querySelector('#st-s1-cd');
    const s1Sweep = this.mountEl.querySelector('#st-s1-sweep');
    const clsCur = BOSS_CLASSES[prof.classId] || BOSS_CLASSES.knight;
    const s1MaxCd = clsCur?.skills?.skill1?.cooldownMs || 6500;
    if (s1Btn) s1Btn.disabled = boss.status !== 'active' || isStunned || s1CdMs > 0 || this.busyAction;
    if (s1CdEl) s1CdEl.textContent = s1CdMs > 0 ? `${(s1CdMs / 1000).toFixed(1)}s` : 'Q';
    if (s1Sweep) s1Sweep.style.setProperty('--cd-deg', `${Math.min(360, Math.round((s1CdMs / s1MaxCd) * 360))}deg`);

    const dashBtn = this.mountEl.querySelector('#st-moba-dash');
    const dashCdEl = this.mountEl.querySelector('#st-dash-cd');
    const dashSweep = this.mountEl.querySelector('#st-dash-sweep');
    if (dashBtn) {
      dashBtn.disabled = isStunned || dashInfo.cooldownLeft > 0;
      dashBtn.classList.toggle('urgent', Boolean(dashInfo.aoeActive) && !dashBtn.disabled);
    }
    if (dashCdEl) dashCdEl.textContent = dashInfo.cooldownLeft > 0 ? `${dashInfo.cooldownLeft.toFixed(1)}s` : 'Space';
    if (dashSweep) dashSweep.style.setProperty('--cd-deg', `${Math.min(360, Math.round((dashInfo.cooldownLeft / 2.0) * 360))}deg`);

    const rage = Math.max(0, Math.min(100, Math.floor(combat.rage || 0)));
    const skillBtn = this.mountEl.querySelector('#st-moba-skill');
    const skillFill = this.mountEl.querySelector('#st-skill-fill');
    const skillRageEl = this.mountEl.querySelector('#st-skill-rage');
    const skillReady = rage >= 100 && boss.status === 'active' && !isStunned;
    if (skillBtn) {
      skillBtn.disabled = !skillReady || this.busyAction;
      skillBtn.classList.toggle('ready', skillReady);
    }
    if (skillFill) skillFill.style.height = `${rage}%`;
    if (skillRageEl) skillRageEl.textContent = skillReady ? 'R • SẴN SÀNG!' : `${rage}%`;

    // Top 5 DPS góc trái
    const top5El = this.mountEl.querySelector('#st-corner-top5');
    if (top5El && Array.isArray(boss.topDamage)) {
      const top5 = boss.topDamage.slice(0, 5);
      if (top5.length === 0) {
        top5El.innerHTML = `<div class="st-c5-empty">Bấm J / Click Boss để tấn công!</div>`;
      } else {
        top5El.innerHTML = top5
          .map((e) => {
            const c = BOSS_CLASSES[e.classId] || BOSS_CLASSES.knight;
            const isMe = e.playerId === this.myPlayerId;
            return `
              <div class="st-c5-row ${isMe ? 'me' : ''}">
                <span class="st-c5-rank">#${e.rank}</span>
                <span class="st-c5-name">${c.icon} ${escapeHtml(e.name)}</span>
                <strong>${fmtNum(e.damage)}</strong>
              </div>
            `;
          })
          .join('');
      }
    }
  }

  buildVictoryLootModalHtml() {
    const rep = this.victoryModalReport;
    if (!rep) return '';
    const myLoot = this.myPlayerId ? rep.rewardsByPlayer?.[this.myPlayerId] : null;
    const drops = Array.isArray(myLoot?.drops) ? myLoot.drops : [];

    return `
      <div class="st-victory-modal" style="display:flex;">
        <div class="st-vm-card brpg-loot-card">
          <img src="/images/boss_mode/boss_dragon.png" alt="Boss" style="width:92px; height:76px; object-fit:contain; border-radius:12px; border:2px solid #fde047; background:rgba(127,29,29,0.45);" />
          <div class="st-vm-head">🏆 HẠ GỤC ${escapeHtml(rep.bossName)} LV.${rep.bossLevel}!</div>
          <div class="st-vm-killer">⚔️ Kết Liễu: <strong>${escapeHtml(rep.killerName)}</strong></div>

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
            myLoot
              ? `<div class="brpg-loot-summary">
                  <div class="brpg-loot-cur">
                    <span>⭐ +${fmtNum(myLoot.expGained)} EXP</span>
                    <span>🔥 +${fmtNum(myLoot.bossSouls)} Hồn Boss</span>
                    <span>💎 +${fmtNum(myLoot.enhanceStones)} Đá CH</span>
                  </div>
                  ${
                    myLoot.helmLootBonus
                      ? `<div class="brpg-helm-bonus-tag">👑 Nội tại Thần Khôi SSR: Đã cộng thêm +15% Hồn Boss & +20% EXP!</div>`
                      : ''
                  }
                  ${
                    (myLoot.levelsGained || 0) > 0
                      ? `<div class="brpg-levelup-banner">🎉 LÊN CẤP! Đạt Lv.${myLoot.newLevel} (+${myLoot.levelsGained} 📘 Sách Kỹ Năng)</div>`
                      : ''
                  }
                  <div class="brpg-loot-drops-title">🎁 TRANG BỊ RƠI TỪ BOSS (CHỈ TRONG 60 MÓN N / R):</div>
                  <div class="brpg-loot-drops-grid">
                    ${drops
                      .map((rawIt) => {
                        const it = hydrateBossItem(rawIt);
                        const r = ITEM_RARITIES[it.rarity] || ITEM_RARITIES.N;
                        const stLbl = STAT_LABELS[it.mainStat] || { icon: '⚔️' };
                        return `
                        <div class="brpg-drop-pill" style="border-color:${r.border}; background:${r.bg}; box-shadow:0 0 14px ${r.glow};">
                          <img src="${it.icon}" alt="" class="brpg-drop-art" />
                          <span style="color:${r.color}; font-weight:900;">[${it.rarity}]</span>
                          <span style="flex:1; text-align:left;">${escapeHtml(it.name)}</span>
                          <small>${stLbl.icon} +${formatStatValue(it.mainStat, it.mainValue)}</small>
                        </div>
                      `;
                      })
                      .join('')}
                  </div>
                </div>`
              : ''
          }

          <div style="display:flex; gap:8px; justify-content:center; margin-top:8px;">
            <button id="st-loot-open-bag" type="button" class="brpg-btn-shop-cta sm">🎒 Xem Túi Đồ</button>
            <button id="st-close-vm" type="button" class="brpg-btn-enter-boss sm">✓ Tiếp Tục</button>
          </div>
        </div>
      </div>
    `;
  }

  renderVictoryOverlay() {
    const el = this.mountEl?.querySelector('#st-victory-overlay');
    if (!el) return;
    if (!this.victoryModalReport) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = this.buildVictoryLootModalHtml();
    el.querySelector('#st-close-vm')?.addEventListener('click', () => {
      this.victoryModalReport = null;
      this.renderVictoryOverlay();
    });
    el.querySelector('#st-loot-open-bag')?.addEventListener('click', () => {
      this.victoryModalReport = null;
      this.autoAttackEnabled = false;
      this.viewMode = 'hub';
      this.hubTab = 'bag';
      this.renderCurrentView();
    });
  }
}
