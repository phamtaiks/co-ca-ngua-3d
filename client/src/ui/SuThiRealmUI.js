import {
  calculateSuthiStats,
  getSuthiUpgradeCost,
  MAX_SUTHI_UPGRADE_LEVEL,
  RAID_MILESTONES,
  SUTHI_CLASS_LIST,
  SUTHI_CLASSES,
  SUTHI_UPGRADE_LIST,
} from '../../../shared/suthiRaid.js';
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
 * Giao diện 3 Tab Chiến Trường Hỏa Ngục của Sử Thi Giới bên trong RealmViewUI:
 * 1. 🔥 Công Thành Boss (Co-op Realtime World Boss Raid, Phá Giáp, Né Chiêu Nộ Hỏa, Rương Mốc ST)
 * 2. 🛡️ Binh Chủng & Quân Trang (Đổi 3 Binh Chủng + Nâng cấp Vũ Khí / Giáp / Khí Giới Lv.1→20)
 * 3. 🏆 Bảng Chiến Thần (Top 10 Boss Hiện Tại & Top 20 Tích Lũy Toàn Server)
 */
export class SuThiRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;
    this.activeTab = 'raid'; // 'raid' | 'gear' | 'leaderboard'
    this.isLoggedIn = false;
    this.myPlayerId = null;
    this.mvProfile = null;
    this.state = null; // { profile, stats, upgradeCosts, milestones, combat, boss, multiverse }
    this.lbData = null;
    this.busyAction = false;
    this.statusMsg = '';
    this.statusIsErr = false;

    // Trạng thái đồng hồ cục bộ mượt cho cooldown / enrage / stun / broken / buff / respawn
    this.localCooldownUntilMs = 0;
    this.localStunUntilMs = 0;
    this.localBrokenUntilMs = 0;
    this.localBuffUntilMs = 0;
    this.localEnrageUntilMs = 0;
    this.localRespawnUntilMs = 0;
    this.lastPlayedEnrageId = 0;
    this.tickTimer = null;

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
    const el = this.mountEl?.querySelector('#st-status-msg');
    if (el) {
      el.textContent = this.statusMsg;
      el.className = `shop-status-msg ${this.statusIsErr ? 'err' : 'ok'}`;
    }
  }

  syncBossTimersFromState(boss, combat) {
    const now = Date.now();
    if (boss) {
      this.localBrokenUntilMs = boss.isBroken ? now + (boss.brokenRemainingMs || 0) : 0;
      this.localBuffUntilMs = boss.isServerBuffed ? now + (boss.serverBuffRemainingMs || 0) : 0;
      this.localEnrageUntilMs = boss.isEnraging ? now + (boss.enrageRemainingMs || 0) : 0;
      this.localRespawnUntilMs =
        boss.status === 'respawning' ? now + (boss.respawnRemainingMs || 0) : 0;

      if (boss.isEnraging && boss.enrageId && boss.enrageId !== this.lastPlayedEnrageId) {
        this.lastPlayedEnrageId = boss.enrageId;
        audioManager.play('event');
      }
    }
    if (combat) {
      if ((combat.stunRemainingMs || 0) > 0) {
        this.localStunUntilMs = Math.max(this.localStunUntilMs, now + combat.stunRemainingMs);
      } else if (combat.stunRemainingMs === 0) {
        this.localStunUntilMs = 0;
      }
    }
  }

  async openAndLoad() {
    this.setMessage('');
    this.startTickLoop();
    this.render();
    if (this.isLoggedIn) {
      const res = await this.handlers.onFetchState?.();
      if (res?.ok) {
        this.state = res;
        this.syncBossTimersFromState(res.boss, res.combat);
        this.render();
      } else if (res?.error) {
        this.setMessage(res.error, true);
      }
    }
  }

  close() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  startTickLoop() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = setInterval(() => {
      if (this.activeTab === 'raid' && this.state) {
        this.updateLiveRaidDom();
      }
    }, 100);
  }

  getHarvestCooldownLeft() {
    const lastAt = Number(this.mvProfile?.lastHarvestMap?.suthi) || 0;
    if (!lastAt) return 0;
    const elapsed = Math.floor((Date.now() - lastAt) / 1000);
    return Math.max(0, HARVEST_COOLDOWN_SECONDS - elapsed);
  }

  // ===== REALTIME SOCKET HOOKS =====
  applyRealtimeBossState(boss) {
    if (!boss || !this.state) return;
    const prevStatus = this.state.boss?.status;
    const prevEnraging = Boolean(this.state.boss?.isEnraging);
    this.state.boss = boss;
    this.syncBossTimersFromState(boss, null);

    // Khi Boss chuyển trạng thái sống <-> hồi sinh hoặc bắt đầu/kết thúc gồng chiêu → cập nhật lại bố cục
    if (
      this.activeTab === 'raid' &&
      (prevStatus !== boss.status || prevEnraging !== Boolean(boss.isEnraging))
    ) {
      this.render();
    } else if (this.activeTab === 'raid') {
      this.updateLiveRaidDom();
    }
  }

  applyRealtimeHitEvent(ev) {
    if (!ev || !this.state) return;
    if (this.state.boss) {
      this.state.boss.currentHp = ev.bossHp;
      this.state.boss.maxHp = ev.bossMaxHp;
      this.state.boss.currentArmor = ev.bossArmor;
      this.state.boss.maxArmor = ev.bossMaxArmor;
    }

    if (this.activeTab !== 'raid') return;

    const isMine = ev.playerId && ev.playerId === this.myPlayerId;
    this.spawnFloatingDamage(ev, isMine);
    this.triggerBossHitAnim(ev.actionType === 'skill' || ev.justBrokeArmor);

    if (ev.justBrokeArmor) {
      audioManager.play('dia_liet');
      this.setMessage('💥 VỠ GIÁP MA VƯƠNG! Toàn server gây x1.8 sát thương trong 15 giây!', false);
    } else if (ev.triggeredServerBuff && !isMine) {
      this.setMessage(`🏹 ${ev.playerName} kích hoạt Mưa Tên Hiệu Lệnh: +20% Sát thương toàn server!`, false);
    }

    this.updateLiveRaidDom();
  }

  applyRealtimeEnrageResolved(payload) {
    if (!payload || !this.state) return;
    const now = Date.now();
    this.localEnrageUntilMs = 0;

    const myStun = (payload.stunnedPlayers || []).find((s) => s.playerId === this.myPlayerId);
    const iDodged = (payload.dodgedPlayers || []).includes(this.myPlayerId);

    if (myStun) {
      this.localStunUntilMs = now + (myStun.stunMs || 3500);
      audioManager.play('thien_thach');
      this.setMessage(
        `🔥 Trúng Nộ Hỏa Diệt Thế! Bị Choáng ${(myStun.stunMs / 1000).toFixed(1)}s!`,
        true
      );
      this.triggerBossHitAnim(true);
    } else if (iDodged) {
      this.setMessage('🛡️ Đã né trọn đợt Nộ Hỏa Diệt Thế!', false);
    }

    if (this.activeTab === 'raid') {
      this.updateLiveRaidDom();
    }
  }

  applyRealtimeBossDefeated(report) {
    if (!report) return;
    audioManager.play('victory');
    const myReward = this.myPlayerId ? report.rewardsByPlayer?.[this.myPlayerId] : null;
    if (myReward) {
      this.setMessage(
        `🏆 HẠ GỤC ${report.bossName} Lv.${report.bossLevel}! Hạng #${myReward.rank}${
          myReward.isLastHit ? ' + Kết Liễu' : ''
        }: +${myReward.lavaSouls} 🔥, +${myReward.gold} 💰, +${myReward.timeShards} 🌀!`,
        false
      );
    } else {
      this.setMessage(
        `🏆 ${report.killerName} đã kết liễu ${report.bossName} Lv.${report.bossLevel}!`,
        false
      );
    }
    // Tải lại state mới nhất (bao gồm số dư Hồn Dung Nham, Mảnh & Boss Kills)
    this.handlers.onFetchState?.().then((res) => {
      if (res?.ok) {
        this.state = res;
        this.syncBossTimersFromState(res.boss, res.combat);
        this.render();
      }
    });
  }

  triggerBossHitAnim(heavy = false) {
    const stage = this.mountEl?.querySelector('#st-boss-visual');
    if (!stage) return;
    const cls = heavy ? 'st-boss-shake-heavy' : 'st-boss-shake';
    stage.classList.remove('st-boss-shake', 'st-boss-shake-heavy');
    void stage.offsetWidth;
    stage.classList.add(cls);
  }

  spawnFloatingDamage(ev, isMine) {
    const layer = this.mountEl?.querySelector('#st-float-layer');
    if (!layer) return;

    const el = document.createElement('div');
    const classes = ['st-dmg-float'];
    if (isMine) classes.push('mine');
    else classes.push('ally');
    if (ev.isCrit) classes.push('crit');
    if (ev.actionType === 'skill') classes.push('skill');
    if (ev.justBrokeArmor) classes.push('break');
    el.className = classes.join(' ');

    const leftPct = 22 + Math.random() * 56;
    const topPct = 18 + Math.random() * 44;
    el.style.left = `${leftPct.toFixed(1)}%`;
    el.style.top = `${topPct.toFixed(1)}%`;

    let label = `-${fmtNum(ev.damage)}`;
    if (ev.justBrokeArmor) label = `💥 VỠ GIÁP! -${fmtNum(ev.damage)}`;
    else if (ev.actionType === 'skill') label = `🔥 ${ev.skillName || 'TUYỆT KỸ'} -${fmtNum(ev.damage)}`;
    else if (ev.isCrit) label = `⚡ CRIT -${fmtNum(ev.damage)}`;

    if (!isMine) {
      el.innerHTML = `<span class="st-dmg-who">${escapeHtml(ev.playerName)}</span> ${label}`;
    } else {
      el.textContent = label;
    }

    layer.appendChild(el);
    setTimeout(() => el.remove(), 950);

    // Giữ tối đa 18 số bay cùng lúc tránh lag mobile
    while (layer.children.length > 18) {
      layer.firstChild?.remove();
    }
  }

  // ===== CẬP NHẬT DOM NHẸ MỖI 100MS KHI ĐANG CÔNG THÀNH =====
  updateLiveRaidDom() {
    if (!this.state || !this.mountEl) return;
    const now = Date.now();
    const boss = this.state.boss;
    const combat = this.state.combat || { rage: 0, dodgedCurrentEnrage: false };
    const stats = this.state.stats || calculateSuthiStats(this.state.profile);

    // 1. HP Bar
    const hpPct = boss && boss.maxHp > 0 ? Math.max(0, Math.min(100, (boss.currentHp / boss.maxHp) * 100)) : 0;
    const hpFill = this.mountEl.querySelector('#st-hp-fill');
    const hpText = this.mountEl.querySelector('#st-hp-text');
    if (hpFill) hpFill.style.width = `${hpPct.toFixed(2)}%`;
    if (hpText && boss) {
      hpText.textContent = `${fmtNum(boss.currentHp)} / ${fmtNum(boss.maxHp)} HP (${hpPct.toFixed(1)}%)`;
    }

    // 2. Armor / Broken Bar
    const brokenLeftMs = Math.max(0, this.localBrokenUntilMs - now);
    const isBroken = brokenLeftMs > 0;
    const armorPct =
      boss && boss.maxArmor > 0 && !isBroken
        ? Math.max(0, Math.min(100, (boss.currentArmor / boss.maxArmor) * 100))
        : 0;
    const armorFill = this.mountEl.querySelector('#st-armor-fill');
    const armorText = this.mountEl.querySelector('#st-armor-text');
    const brokenBanner = this.mountEl.querySelector('#st-broken-banner');
    if (armorFill) armorFill.style.width = `${armorPct.toFixed(1)}%`;
    if (armorText && boss) {
      armorText.textContent = isBroken
        ? `💥 VỠ GIÁP! x1.8 ST (${(brokenLeftMs / 1000).toFixed(1)}s)`
        : `🛡️ Giáp Hắc Diện: ${boss.currentArmor} / ${boss.maxArmor} (-35% ST HP)`;
    }
    if (brokenBanner) {
      brokenBanner.classList.toggle('hidden', !isBroken);
      if (isBroken) {
        brokenBanner.textContent = `💥 VỠ GIÁP! TOÀN SERVER SÁT THƯƠNG x1.8 (${(brokenLeftMs / 1000).toFixed(1)}s)`;
      }
    }

    // 3. Server Archer Buff Badge
    const buffLeftMs = Math.max(0, this.localBuffUntilMs - now);
    const buffEl = this.mountEl.querySelector('#st-server-buff');
    if (buffEl) {
      buffEl.classList.toggle('hidden', buffLeftMs <= 0);
      if (buffLeftMs > 0) {
        buffEl.textContent = `🏹 BUFF TOÀN SERVER +20% ST (${(buffLeftMs / 1000).toFixed(1)}s${
          boss?.serverBuffBy ? ` • ${boss.serverBuffBy}` : ''
        })`;
      }
    }

    // 4. Active Raiders Counter
    const raidersEl = this.mountEl.querySelector('#st-raiders-count');
    if (raidersEl && boss) {
      raidersEl.textContent = `👥 ${Math.max(1, boss.activeRaiders || 0)} người đang công thành`;
    }

    // 5. Enrage Telegraph Warning + Dodge Button
    const enrageLeftMs = Math.max(0, this.localEnrageUntilMs - now);
    const enrageBox = this.mountEl.querySelector('#st-enrage-box');
    const enrageFill = this.mountEl.querySelector('#st-enrage-fill');
    const enrageTimer = this.mountEl.querySelector('#st-enrage-timer');
    const bossVisual = this.mountEl.querySelector('#st-boss-visual');
    if (enrageBox) {
      const showEnrage = enrageLeftMs > 0 && boss?.status === 'active';
      enrageBox.classList.toggle('hidden', !showEnrage);
      bossVisual?.classList.toggle('enraging', showEnrage);
      bossVisual?.classList.toggle('broken', isBroken);
      if (showEnrage) {
        const total = boss?.enrageTotalMs || 4500;
        const pct = Math.max(0, Math.min(100, (enrageLeftMs / total) * 100));
        if (enrageFill) enrageFill.style.width = `${pct.toFixed(1)}%`;
        if (enrageTimer) enrageTimer.textContent = `${(enrageLeftMs / 1000).toFixed(1)}s`;
      }
    }

    // 6. Respawn Countdown
    const respawnLeftMs = Math.max(0, this.localRespawnUntilMs - now);
    const respawnEl = this.mountEl.querySelector('#st-respawn-clock');
    if (respawnEl && boss?.status === 'respawning') {
      respawnEl.textContent = `${Math.max(0, Math.ceil(respawnLeftMs / 1000))}s`;
    }

    // 7. Player Stun Overlay & Attack / Skill / Harvest Buttons
    const stunLeftMs = Math.max(0, this.localStunUntilMs - now);
    const isStunned = stunLeftMs > 0;
    const stunBanner = this.mountEl.querySelector('#st-stun-banner');
    if (stunBanner) {
      stunBanner.classList.toggle('hidden', !isStunned);
      if (isStunned) {
        stunBanner.textContent = `⚡ BỊ CHOÁNG BỞI NỘ HỎA DIỆT THẾ! (${(stunLeftMs / 1000).toFixed(1)}s)`;
      }
    }

    const rage = Math.max(0, Math.min(100, Math.floor(combat.rage || 0)));
    const rageFill = this.mountEl.querySelector('#st-rage-fill');
    const rageText = this.mountEl.querySelector('#st-rage-text');
    if (rageFill) rageFill.style.width = `${rage}%`;
    if (rageText) rageText.textContent = `${rage} / 100 Nộ`;

    const cdLeftMs = Math.max(0, this.localCooldownUntilMs - now);
    const btnAtk = this.mountEl.querySelector('#st-btn-attack');
    if (btnAtk) {
      const bossActive = boss?.status === 'active';
      btnAtk.disabled = !bossActive || isStunned || cdLeftMs > 0 || this.busyAction;
      btnAtk.innerHTML =
        cdLeftMs > 0
          ? `⚔️ Hồi chiêu (${(cdLeftMs / 1000).toFixed(1)}s)`
          : `⚔️ Tấn Công <small>${stats.classDef.icon} ${(stats.cooldownMs / 1000).toFixed(1)}s</small>`;
    }

    const btnSkill = this.mountEl.querySelector('#st-btn-skill');
    if (btnSkill) {
      const ready = rage >= 100 && boss?.status === 'active' && !isStunned;
      btnSkill.disabled = !ready || this.busyAction;
      btnSkill.classList.toggle('ready', ready);
      btnSkill.innerHTML = `${stats.classDef.skillIcon} ${escapeHtml(stats.classDef.skillName)} <small>${
        ready ? 'SẴN SÀNG!' : `${rage}/100 Nộ`
      }</small>`;
    }

    const btnHarvest = this.mountEl.querySelector('#st-btn-harvest');
    if (btnHarvest) {
      const hLeft = this.getHarvestCooldownLeft();
      btnHarvest.disabled = hLeft > 0;
      btnHarvest.textContent = hLeft > 0 ? `🌋 Khai Thác (${hLeft}s)` : '🌋 Khai Thác Hồn';
    }

    // 8. Live Top 10 DPS
    const topEl = this.mountEl.querySelector('#st-live-top10');
    if (topEl && Array.isArray(boss?.topDamage)) {
      if (boss.topDamage.length === 0) {
        topEl.innerHTML = `<div class="tt-empty-mini">Chưa có sát thương nào. Hãy tung đòn mở màn!</div>`;
      } else {
        topEl.innerHTML = boss.topDamage
          .map((e) => {
            const cls = SUTHI_CLASSES[e.classId] || SUTHI_CLASSES.cavalry;
            const isMe = e.playerId === this.myPlayerId;
            return `
              <div class="st-top-row ${isMe ? 'me' : ''}">
                <span class="st-top-rank">#${e.rank}</span>
                <span class="st-top-name">${cls.icon} ${escapeHtml(e.name)}</span>
                <strong class="st-top-dmg">${fmtNum(e.damage)}</strong>
              </div>
            `;
          })
          .join('');
      }
    }
  }

  // ===== ACTIONS =====
  async handleAttack(type) {
    if (this.busyAction || !this.state) return;
    if (type === 'attack') {
      const stats = this.state.stats || calculateSuthiStats(this.state.profile);
      this.localCooldownUntilMs = Date.now() + stats.cooldownMs;
    }
    this.busyAction = true;
    this.updateLiveRaidDom();

    const res = await this.handlers.onAction?.(type);
    this.busyAction = false;

    if (res?.ok) {
      this.state.boss = res.boss || this.state.boss;
      this.state.combat = res.combat || this.state.combat;
      this.state.profile = res.profile || this.state.profile;
      this.state.stats = res.stats || this.state.stats;
      if (res.milestones) this.state.milestones = res.milestones;
      if (res.multiverse) this.state.multiverse = res.multiverse;
      this.syncBossTimersFromState(this.state.boss, this.state.combat);

      if (type === 'dodge') {
        audioManager.play('bat_quai');
        this.setMessage(res.message || '🛡️ Né chiêu thành công!', false);
        this.render();
        return;
      }

      if (type === 'skill') {
        audioManager.play('thien_thach');
      } else {
        audioManager.play(res.hit?.isCrit ? 'kick' : 'hop');
      }

      // Cập nhật thanh tiến độ rương sát thương nếu vừa đạt mốc mới
      const newlyUnlocked = (this.state.milestones || []).some((m) => m.unlocked && !m.claimed);
      if (res.bossDefeated || newlyUnlocked) {
        this.render();
      } else {
        this.updateLiveRaidDom();
      }
    } else if (res) {
      if (res.combat) this.state.combat = res.combat;
      if (res.boss) this.state.boss = res.boss;
      this.syncBossTimersFromState(this.state.boss, this.state.combat);
      if (res.error) this.setMessage(res.error, true);
      this.updateLiveRaidDom();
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
      this.setMessage(res.message, false);
      this.render();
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
      this.render();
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
      this.render();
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
      this.render();
    } else if (res?.error) {
      this.setMessage(res.error, true);
    }
  }

  async loadLeaderboard() {
    const res = await this.handlers.onFetchLeaderboard?.();
    if (res?.ok) {
      this.lbData = res;
      if (this.activeTab === 'leaderboard') this.render();
    }
  }

  // ===== RENDER =====
  render() {
    if (!this.mountEl) return;

    if (!this.isLoggedIn) {
      this.mountEl.innerHTML = `
        <div class="glass st-login-box">
          <h3>🔥 CHIẾN TRƯỜNG HỎA NGỤC — WORLD BOSS</h3>
          <p>Đăng nhập tài khoản để cùng toàn server hợp lực tiêu diệt <strong>Ma Vương Dung Nham</strong>, nâng cấp Quân Trang và nhận Rương Hồn Dung Nham 🔥 + Vàng 💰 + Mảnh Thời Không 🌀!</p>
          <button id="st-btn-login" type="button" class="btn btn-gold">🔑 Đăng nhập ngay</button>
        </div>
      `;
      this.mountEl.querySelector('#st-btn-login')?.addEventListener('click', () => {
        this.handlers.onRequireLogin?.();
      });
      return;
    }

    if (!this.state) {
      this.mountEl.innerHTML = `
        <div class="glass st-login-box">
          <p>🌋 Đang kết nối Chiến Trường Hỏa Ngục...</p>
        </div>
      `;
      return;
    }

    const unclaimedCount = (this.state.milestones || []).filter((m) => m.unlocked && !m.claimed).length;
    const stats = this.state.stats || calculateSuthiStats(this.state.profile);
    const lavaSouls = this.state.multiverse?.lavaSouls ?? this.mvProfile?.lavaSouls ?? 0;

    let bodyHtml = '';
    if (this.activeTab === 'raid') bodyHtml = this.renderRaidTab(stats, lavaSouls);
    else if (this.activeTab === 'gear') bodyHtml = this.renderGearTab(stats, lavaSouls);
    else bodyHtml = this.renderLeaderboardTab();

    this.mountEl.innerHTML = `
      <div class="st-shell">
        <div class="st-top-bar">
          <div class="st-tabs">
            <button type="button" class="st-tab ${this.activeTab === 'raid' ? 'active' : ''}" data-tab="raid">
              🔥 Công Thành Boss ${unclaimedCount > 0 ? `<span class="st-badge-dot">${unclaimedCount}</span>` : ''}
            </button>
            <button type="button" class="st-tab ${this.activeTab === 'gear' ? 'active' : ''}" data-tab="gear">
              🛡️ Binh Chủng & Quân Trang
            </button>
            <button type="button" class="st-tab ${this.activeTab === 'leaderboard' ? 'active' : ''}" data-tab="leaderboard">
              🏆 Bảng Chiến Thần
            </button>
          </div>
          <div class="st-summary-pills">
            <span class="st-pill">⚔️ Lực Chiến: <strong>${fmtNum(stats.siegePower)}</strong></span>
            <span class="st-pill lava">🔥 <strong>${fmtNum(lavaSouls)}</strong> Hồn</span>
            ${
              this.isDevMode
                ? `<button id="st-dev-souls" type="button" class="btn btn-ghost st-dev-btn">⚡ +500 🔥</button>
                   <button id="st-dev-enrage" type="button" class="btn btn-ghost st-dev-btn">⚠️ Test Gồng Chiêu</button>`
                : ''
            }
          </div>
        </div>

        <div id="st-status-msg" class="shop-status-msg ${this.statusIsErr ? 'err' : 'ok'}">${escapeHtml(
      this.statusMsg
    )}</div>

        <div class="st-content">${bodyHtml}</div>
      </div>
    `;

    this.bindEvents();
    if (this.activeTab === 'raid') {
      this.updateLiveRaidDom();
    }
  }

  renderRaidTab(stats, lavaSouls) {
    const boss = this.state.boss || {};
    const combat = this.state.combat || { rage: 0, dodgedCurrentEnrage: false };
    const milestones = this.state.milestones || [];
    const totalDmg = this.state.profile?.totalBossDamage || 0;
    const isRespawning = boss.status === 'respawning';

    return `
      <div class="st-raid-layout">
        <section class="glass st-boss-panel">
          <div class="st-boss-header">
            <div>
              <div class="st-boss-title">🌋 ${escapeHtml(boss.bossName || 'Ma Vương Dung Nham')} <span class="st-boss-lv">Lv.${boss.bossLevel || 1}</span></div>
              <div class="st-boss-sub">
                <span id="st-raiders-count">👥 ${Math.max(1, boss.activeRaiders || 0)} người đang công thành</span>
                <span>•</span>
                <span>🔥 Tổng ST của bạn: <strong>${fmtNum(totalDmg)}</strong></span>
              </div>
            </div>
            <div id="st-server-buff" class="st-server-buff hidden"></div>
          </div>

          <div id="st-broken-banner" class="st-broken-banner hidden">💥 VỠ GIÁP! SÁT THƯƠNG x1.8</div>

          <div id="st-boss-visual" class="st-boss-visual ${isRespawning ? 'respawning' : ''}">
            <div class="st-boss-magma-ring"></div>
            <div class="st-boss-avatar">${isRespawning ? '💀' : '👹'}</div>
            <div class="st-boss-aura-text">${
              isRespawning
                ? `Hồi sinh Boss Lv.${(boss.bossLevel || 1) + 1} sau <strong id="st-respawn-clock">25s</strong>`
                : 'MA VƯƠNG DUNG NHAM — WORLD BOSS TOÀN SERVER'
            }</div>
            <div id="st-float-layer" class="st-float-layer"></div>

            ${
              isRespawning && boss.lastKillReport
                ? `<div class="st-kill-report">
                    <div>🏆 <strong>${escapeHtml(boss.lastKillReport.killerName)}</strong> kết liễu ${escapeHtml(
                    boss.lastKillReport.bossName
                  )} Lv.${boss.lastKillReport.bossLevel}!</div>
                    <div class="st-kill-top3">
                      ${(boss.lastKillReport.top3 || [])
                        .map((t) => `<span>#${t.rank} ${escapeHtml(t.name)} (${fmtNum(t.damage)})</span>`)
                        .join('')}
                    </div>
                  </div>`
                : ''
            }
          </div>

          <div class="st-bars-wrap">
            <div class="st-bar-group">
              <div class="st-bar-label">
                <span>❤️ Sinh Lực Ma Vương</span>
                <strong id="st-hp-text">-- / -- HP</strong>
              </div>
              <div class="st-bar-track hp">
                <div id="st-hp-fill" class="st-bar-fill hp" style="width:100%"></div>
              </div>
            </div>

            <div class="st-bar-group">
              <div class="st-bar-label">
                <span id="st-armor-text">🛡️ Giáp Hắc Diện: 100 / 100</span>
                <small>Phá vỡ → x1.8 ST trong 15s</small>
              </div>
              <div class="st-bar-track armor">
                <div id="st-armor-fill" class="st-bar-fill armor" style="width:100%"></div>
              </div>
            </div>
          </div>

          <div id="st-enrage-box" class="st-enrage-box hidden">
            <div class="st-enrage-top">
              <span>⚠️ MA VƯƠNG GỒNG NỘ HỎA DIỆT THẾ!</span>
              <strong id="st-enrage-timer">4.5s</strong>
            </div>
            <div class="st-enrage-track">
              <div id="st-enrage-fill" class="st-enrage-fill" style="width:100%"></div>
            </div>
            ${
              combat.dodgedCurrentEnrage
                ? `<div class="st-dodge-done">✅ ĐÃ NÉ CHIÊU THÀNH CÔNG! MIỄN NHIỄM CHOÁNG</div>`
                : `<button id="st-btn-dodge" type="button" class="btn st-dodge-btn">🛡️ NÉ CHIÊU NGAY! (+${stats.dodgeRageReward} Nộ)</button>`
            }
          </div>

          <div id="st-stun-banner" class="st-stun-banner hidden">⚡ BỊ CHOÁNG!</div>

          <div class="st-quick-classes">
            ${SUTHI_CLASS_LIST.map(
              (c) => `
              <button type="button" class="st-qclass-btn ${stats.classId === c.id ? 'active' : ''}" data-qclass="${c.id}">
                <span>${c.icon} ${c.shortName}</span>
                <small>${c.badge}</small>
              </button>
            `
            ).join('')}
          </div>

          <div class="st-rage-bar-wrap">
            <div class="st-rage-label">
              <span>🔥 Nộ Khí (${escapeHtml(stats.classDef.skillName)})</span>
              <strong id="st-rage-text">${Math.floor(combat.rage || 0)} / 100 Nộ</strong>
            </div>
            <div class="st-bar-track rage">
              <div id="st-rage-fill" class="st-bar-fill rage" style="width:${Math.floor(combat.rage || 0)}%"></div>
            </div>
          </div>

          <div class="st-controls-row">
            <button id="st-btn-attack" type="button" class="btn st-atk-btn">⚔️ Tấn Công</button>
            <button id="st-btn-skill" type="button" class="btn st-skill-btn">${stats.classDef.skillIcon} Tuyệt Kỹ</button>
            <button id="st-btn-harvest" type="button" class="btn btn-ghost st-harvest-btn">🌋 Khai Thác Hồn</button>
          </div>
        </section>

        <aside class="st-side-col">
          <section class="glass st-side-card">
            <h4>🔥 Top 10 Sát Thương Boss Hiện Tại</h4>
            <div id="st-live-top10" class="st-top10-list"></div>
          </section>

          <section class="glass st-side-card">
            <h4>🎁 Rương Mốc Sát Thương Cá Nhân</h4>
            <div class="st-milestone-list">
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
                      <span>${fmtNum(Math.min(totalDmg, m.target))} / ${fmtNum(m.target)}</span>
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
          </section>
        </aside>
      </div>
    `;
  }

  renderGearTab(stats, lavaSouls) {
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
        <section class="glass st-stats-banner">
          <div class="st-stat-cell"><span>Lực Chiến Công Thành</span><strong>${fmtNum(stats.siegePower)}</strong></div>
          <div class="st-stat-cell"><span>Sát Thương Cơ Bản</span><strong>${fmtNum(stats.baseDamage)}</strong></div>
          <div class="st-stat-cell"><span>Tỷ Lệ Bạo Kích</span><strong>${Math.round(stats.critChance * 100)}%</strong></div>
          <div class="st-stat-cell"><span>Phá Giáp / Đòn</span><strong>${stats.armorDamage} 🛡️</strong></div>
          <div class="st-stat-cell"><span>Thời Gian Choáng</span><strong>${(stats.stunDurationMs / 1000).toFixed(2)}s</strong></div>
          <div class="st-stat-cell"><span>Boss Đã Hạ</span><strong>${fmtNum(prof.bossKills || 0)} 💀</strong></div>
        </section>

        <h4 class="st-section-title">⚔️ Chọn Binh Chủng Phối Hợp (Đổi Tự Do)</h4>
        <div class="st-class-grid">
          ${SUTHI_CLASS_LIST.map((c) => {
            const active = stats.classId === c.id;
            return `
            <div class="glass st-class-card ${active ? 'active' : ''}" style="--cls-accent:${c.color}">
              <div class="st-class-head">
                <span class="st-class-icon">${c.icon}</span>
                <div>
                  <strong>${escapeHtml(c.name)}</strong>
                  <div class="st-class-badge">${escapeHtml(c.badge)}</div>
                </div>
              </div>
              <p class="st-class-desc">${escapeHtml(c.roleDesc)}</p>
              <div class="st-class-meta">
                <span>⏱️ Hồi chiêu: <strong>${(c.cooldownMs / 1000).toFixed(1)}s</strong></span>
                <span>🛡️ Phá giáp: <strong>x${c.armorBreakMult}</strong></span>
              </div>
              <div class="st-class-ult">
                <strong>${c.skillIcon} Tuyệt Kỹ: ${escapeHtml(c.skillName)}</strong>
                <div>${escapeHtml(c.skillDesc)}</div>
              </div>
              <button type="button" class="btn ${active ? 'btn-ghost' : 'btn-gold'} st-pick-class-btn" data-class="${c.id}" ${
              active ? 'disabled' : ''
            }>
                ${active ? '✅ Đang Xuất Trận' : '⚔️ Chọn Binh Chủng'}
              </button>
            </div>
          `;
          }).join('')}
        </div>

        <h4 class="st-section-title">🔥 Nâng Cấp Quân Trang (Dùng Hồn Dung Nham 🔥 — Tối đa Lv.${MAX_SUTHI_UPGRADE_LEVEL})</h4>
        <div class="st-upgrade-grid">
          ${SUTHI_UPGRADE_LIST.map((u) => {
            const lv = lvByKey[u.key] || 1;
            const isMax = lv >= u.maxLevel;
            const cost = costs[u.key] || 0;
            const canAfford = !isMax && lavaSouls >= cost;
            return `
            <div class="glass st-upgrade-card">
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

  renderLeaderboardTab() {
    const curTop = this.lbData?.currentBossTop || this.state?.boss?.topDamage || [];
    const allTop = this.lbData?.allTimeTop || [];
    const bName = this.lbData?.bossName || this.state?.boss?.bossName || 'Ma Vương Dung Nham';
    const bLv = this.lbData?.bossLevel || this.state?.boss?.bossLevel || 1;

    return `
      <div class="st-lb-grid">
        <section class="glass st-lb-card">
          <h4>🔥 Top 10 Sát Thương — ${escapeHtml(bName)} (Lv.${bLv})</h4>
          ${
            curTop.length === 0
              ? '<div class="tt-empty-mini">Chưa có chiến binh nào gây sát thương cho Boss hiện tại.</div>'
              : curTop
                  .map((r) => {
                    const cls = SUTHI_CLASSES[r.classId] || SUTHI_CLASSES.cavalry;
                    return `
                    <div class="st-lb-row ${r.playerId === this.myPlayerId ? 'me' : ''}">
                      <span class="st-lb-rank">#${r.rank}</span>
                      <span class="st-lb-name">${cls.icon} ${escapeHtml(r.name)}</span>
                      <strong class="st-lb-val">${fmtNum(r.damage)} ST</strong>
                    </div>
                  `;
                  })
                  .join('')
          }
        </section>

        <section class="glass st-lb-card">
          <h4>🏆 Top 20 Chiến Thần Hỏa Ngục (Tích Lũy Toàn Server)</h4>
          ${
            allTop.length === 0
              ? '<div class="tt-empty-mini">Đang tải bảng xếp hạng toàn server...</div>'
              : allTop
                  .map((r) => {
                    const cls = SUTHI_CLASSES[r.classId] || SUTHI_CLASSES.cavalry;
                    return `
                    <div class="st-lb-row ${r.playerId === this.myPlayerId ? 'me' : ''}">
                      <span class="st-lb-rank">#${r.rank}</span>
                      <div class="st-lb-info">
                        <strong>${cls.icon} ${escapeHtml(r.displayName)}</strong>
                        <small>💀 ${r.bossKills} Boss • ⚔️ LC ${fmtNum(r.siegePower)}</small>
                      </div>
                      <strong class="st-lb-val">${fmtNum(r.totalBossDamage)} ST</strong>
                    </div>
                  `;
                  })
                  .join('')
          }
        </section>
      </div>
    `;
  }

  bindEvents() {
    this.mountEl.querySelectorAll('.st-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.tab;
        if (!next || next === this.activeTab) return;
        audioManager.play('click');
        this.activeTab = next;
        this.render();
        if (next === 'leaderboard') {
          this.loadLeaderboard();
        }
      });
    });

    this.mountEl.querySelector('#st-btn-attack')?.addEventListener('click', () => this.handleAttack('attack'));
    this.mountEl.querySelector('#st-btn-skill')?.addEventListener('click', () => this.handleAttack('skill'));
    this.mountEl.querySelector('#st-btn-dodge')?.addEventListener('click', () => this.handleAttack('dodge'));
    this.mountEl.querySelector('#st-btn-harvest')?.addEventListener('click', () => this.handleQuickHarvest());

    this.mountEl.querySelectorAll('[data-qclass]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.qclass;
        if (cid && cid !== this.state?.profile?.selectedClass) {
          this.handleSelectClass(cid);
        }
      });
    });

    this.mountEl.querySelectorAll('.st-pick-class-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.handleSelectClass(btn.dataset.class));
    });

    this.mountEl.querySelectorAll('.st-upgrade-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.handleUpgradeGear(btn.dataset.upg));
    });

    this.mountEl.querySelectorAll('.st-claim-ms-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.handleClaimMilestone(btn.dataset.ms));
    });

    // Dev test buttons (?dev=1)
    this.mountEl.querySelector('#st-dev-souls')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevAddSouls?.(500);
      if (res?.ok) {
        audioManager.play('realm_harvest');
        if (res.multiverse) this.state.multiverse = res.multiverse;
        this.setMessage(res.message, false);
        this.render();
      }
    });

    this.mountEl.querySelector('#st-dev-enrage')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevTriggerEnrage?.();
      if (res?.ok) {
        this.applyRealtimeBossState(res.boss);
        this.setMessage(res.message, false);
      } else if (res?.error) {
        this.setMessage(res.error, true);
      }
    });
  }
}
