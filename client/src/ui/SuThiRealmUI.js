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
 * SVG Ma Vương Dung Nham khổng lồ với hiệu ứng thở, mắt lửa, gân dung nham, giơ tay gồng chiêu & gục khi vỡ giáp.
 */
function renderLavaBossSvg() {
  return `
    <svg class="st-boss-svg" viewBox="0 0 300 220" aria-hidden="true">
      <defs>
        <radialGradient id="stLavaCore" cx="50%" cy="55%" r="55%">
          <stop offset="0%" stop-color="#fef08a"/>
          <stop offset="45%" stop-color="#f97316"/>
          <stop offset="100%" stop-color="#7f1d1d" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="stObsidian" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3f2b27"/>
          <stop offset="50%" stop-color="#1c1413"/>
          <stop offset="100%" stop-color="#0e0908"/>
        </linearGradient>
        <linearGradient id="stMagmaVein" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fde047"/>
          <stop offset="55%" stop-color="#f97316"/>
          <stop offset="100%" stop-color="#dc2626"/>
        </linearGradient>
      </defs>

      <!-- Hào quang dung nham phía sau -->
      <ellipse cx="150" cy="148" rx="115" ry="62" fill="url(#stLavaCore)" opacity="0.65"/>

      <!-- Cánh tay trái & móng vuốt dung nham -->
      <g class="st-boss-arm-left">
        <path d="M84,108 Q42,102 26,136 Q22,162 46,166 L66,154 Q52,144 64,132 L88,136 Z" fill="url(#stObsidian)" stroke="#f97316" stroke-width="2"/>
        <path d="M26,136 L14,126 M24,148 L10,146 M34,160 L20,168" stroke="#fde047" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="38" cy="148" r="14" fill="url(#stLavaCore)" opacity="0.8"/>
      </g>

      <!-- Cánh tay phải & móng vuốt dung nham -->
      <g class="st-boss-arm-right">
        <path d="M216,108 Q258,102 274,136 Q278,162 254,166 L234,154 Q248,144 236,132 L212,136 Z" fill="url(#stObsidian)" stroke="#f97316" stroke-width="2"/>
        <path d="M274,136 L286,126 M276,148 L290,146 M266,160 L280,168" stroke="#fde047" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="262" cy="148" r="14" fill="url(#stLavaCore)" opacity="0.8"/>
      </g>

      <!-- Thân giáp đá hắc diện + gân dung nham phát sáng -->
      <g class="st-boss-torso">
        <path d="M82,92 L116,74 L184,74 L218,92 L208,186 L150,204 L92,186 Z" fill="url(#stObsidian)" stroke="#7c2d12" stroke-width="2.5"/>
        <!-- Vai gai giáp đen -->
        <path d="M68,94 L94,64 L118,86 L92,114 Z" fill="#271c19" stroke="#ea580c" stroke-width="1.8"/>
        <path d="M232,94 L206,64 L182,86 L208,114 Z" fill="#271c19" stroke="#ea580c" stroke-width="1.8"/>
        <!-- Lõi dung nham ngực -->
        <path d="M150,104 L168,128 L158,158 L150,176 L142,158 L132,128 Z" fill="url(#stMagmaVein)"/>
        <path d="M110,118 L136,132 M190,118 L164,132 M116,154 L144,148 M184,154 L156,148" stroke="#fb923c" stroke-width="2.6" stroke-linecap="round"/>
      </g>

      <!-- Đầu Ma Vương & cặp sừng cong khổng lồ -->
      <g class="st-boss-head">
        <!-- Cặp sừng đại ma -->
        <path d="M126,56 Q96,18 112,8 Q108,28 134,44 Z" fill="#291d1a" stroke="#f97316" stroke-width="1.8"/>
        <path d="M174,56 Q204,18 188,8 Q192,28 166,44 Z" fill="#291d1a" stroke="#f97316" stroke-width="1.8"/>
        <path d="M126,48 C114,34 102,42 106,66 C112,56 122,58 130,62 Z" fill="#1c1413" stroke="#ea580c" stroke-width="1.5"/>
        <path d="M174,48 C186,34 198,42 194,66 C188,56 178,58 170,62 Z" fill="#1c1413" stroke="#ea580c" stroke-width="1.5"/>
        <!-- Mặt quỷ đá đen -->
        <path d="M124,50 L150,38 L176,50 L172,88 L150,102 L128,88 Z" fill="url(#stObsidian)" stroke="#f97316" stroke-width="2"/>
        <!-- Mắt rực lửa -->
        <polygon class="st-boss-eye" points="134,64 146,68 136,74" fill="#fef08a"/>
        <polygon class="st-boss-eye" points="166,64 154,68 164,74" fill="#fef08a"/>
        <!-- Miệng gầm rực dung nham -->
        <path d="M136,84 Q150,94 164,84 Q150,80 136,84 Z" fill="#fde047" stroke="#dc2626" stroke-width="1.5"/>
      </g>
    </svg>
  `;
}

/**
 * SVG Nhân vật đại diện cho từng Binh Chủng trên Sàn Đấu Co-op.
 */
function renderClassCharacterSvg(classId) {
  if (classId === 'catapult') {
    return `
      <svg class="st-char-svg" viewBox="0 0 80 68" aria-hidden="true">
        <!-- Khung xe pháo đá cơ khí -->
        <rect x="14" y="42" width="52" height="10" rx="3" fill="#78350f" stroke="#f59e0b" stroke-width="1.6"/>
        <path d="M22,42 L34,24 L46,24 L56,42" fill="none" stroke="#92400e" stroke-width="4" stroke-linejoin="round"/>
        <!-- Cần pháo đá lửa (bật mạnh khi bắn) -->
        <g class="st-catapult-arm">
          <line x1="38" y1="36" x2="18" y2="12" stroke="#d97706" stroke-width="4" stroke-linecap="round"/>
          <circle cx="16" cy="11" r="7.5" fill="#f97316" stroke="#fef08a" stroke-width="2"/>
          <circle cx="16" cy="11" r="3.5" fill="#fef08a"/>
        </g>
        <!-- Bánh răng cơ khí xoay -->
        <g class="st-catapult-wheel">
          <circle cx="24" cy="54" r="9" fill="#292524" stroke="#f59e0b" stroke-width="2.2"/>
          <circle cx="24" cy="54" r="3" fill="#fde047"/>
          <circle cx="56" cy="54" r="9" fill="#292524" stroke="#f59e0b" stroke-width="2.2"/>
          <circle cx="56" cy="54" r="3" fill="#fde047"/>
        </g>
      </svg>
    `;
  }

  if (classId === 'pyro_archer') {
    return `
      <svg class="st-char-svg" viewBox="0 0 76 68" aria-hidden="true">
        <!-- Áo choàng đỏ Hỏa Long -->
        <path d="M24,62 L32,28 L44,28 L52,62 Z" fill="#991b1b" stroke="#f97316" stroke-width="1.6"/>
        <path d="M28,30 L16,52 L28,48 Z" fill="#dc2626"/>
        <!-- Mũ trùm đỏ & mặt -->
        <circle cx="38" cy="19" r="9" fill="#7f1d1d" stroke="#fb923c" stroke-width="1.6"/>
        <circle cx="40" cy="19" r="3" fill="#fef08a"/>
        <!-- Đại cung rực lửa & mũi tên -->
        <g class="st-archer-bow">
          <path d="M48,10 Q66,30 48,52" fill="none" stroke="#facc15" stroke-width="3.2" stroke-linecap="round"/>
          <line x1="48" y1="12" x2="48" y2="50" stroke="#fed7aa" stroke-width="1.2"/>
          <line x1="36" y1="31" x2="68" y2="25" stroke="#fef08a" stroke-width="2.6" stroke-linecap="round"/>
          <polygon points="71,24 63,21 64,29" fill="#f97316"/>
        </g>
      </svg>
    `;
  }

  // Mặc định: Kỵ Binh Thiết Giáp (cavalry)
  return `
    <svg class="st-char-svg" viewBox="0 0 86 68" aria-hidden="true">
      <!-- Thân chiến mã bọc giáp sắt -->
      <path d="M16,44 Q28,30 56,34 L66,24 L74,28 L64,42 L58,52 L22,52 Z" fill="#475569" stroke="#cbd5e1" stroke-width="1.6"/>
      <!-- Chân ngựa đang phi -->
      <path d="M24,52 L16,64 M34,52 L32,64 M50,52 L56,64 M58,50 L68,62" stroke="#94a3b8" stroke-width="3.2" stroke-linecap="round"/>
      <!-- Áo choàng kỵ sĩ bay -->
      <path d="M36,24 L14,32 L26,38 Z" fill="#dc2626"/>
      <!-- Kỵ sĩ giáp bạc -->
      <rect x="33" y="20" width="14" height="18" rx="4" fill="#cbd5e1" stroke="#f59e0b" stroke-width="1.5"/>
      <circle cx="40" cy="14" r="6.5" fill="#e2e8f0" stroke="#f59e0b" stroke-width="1.5"/>
      <!-- Ngọn lao sáng rực -->
      <g class="st-cavalry-lance">
        <line x1="32" y1="30" x2="82" y2="14" stroke="#fde047" stroke-width="3.4" stroke-linecap="round"/>
        <polygon points="85,13 74,11 77,19" fill="#fff7ed" stroke="#f97316" stroke-width="1"/>
      </g>
    </svg>
  `;
}

/**
 * Giao diện Đấu Trường Săn Boss Co-op Thời Gian Thực của Sử Thi Giới:
 * 1. 🔥 Công Thành Boss (Sàn Đấu 2.5D bán nguyệt + Nhân vật đại diện Realtime + Canvas 2D VFX + Top 5 DPS góc + Rương Mốc)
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
    this.state = null; // { profile, stats, upgradeCosts, milestones, combat, boss, players, multiverse }
    this.players = []; // Danh sách nhân vật đang có mặt trên sàn đấu
    this.lbData = null;
    this.busyAction = false;
    this.statusMsg = '';
    this.statusIsErr = false;
    this.victoryModalReport = null;

    // Đồng hồ cục bộ mượt
    this.localCooldownUntilMs = 0;
    this.localStunUntilMs = 0;
    this.localBrokenUntilMs = 0;
    this.localBuffUntilMs = 0;
    this.localEnrageUntilMs = 0;
    this.localRespawnUntilMs = 0;
    this.lastPlayedEnrageId = 0;
    this.tickTimer = null;

    // Canvas 2D VFX Engine (60fps)
    this.vfxCanvas = null;
    this.vfxCtx = null;
    this.vfxRaf = null;
    this.vfxEffects = [];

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
        this.showArenaCallout('⚠️ MA VƯƠNG GỒNG NỘ HỎA DIỆT THẾ!', 'enrage');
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
    this.loadError = '';
    this.victoryModalReport = null;
    this.startTickLoop();
    this.render();
    if (this.isLoggedIn) {
      const res = await this.handlers.onFetchState?.();
      if (res?.ok) {
        this.state = res;
        this.loadError = '';
        this.players = Array.isArray(res.players) ? res.players : [];
        this.ensureSelfInPlayersList();
        this.syncBossTimersFromState(res.boss, res.combat);
        this.render();
      } else {
        this.loadError = res?.error || 'Không thể kết nối tới Đấu Trường Hỏa Ngục.';
        this.setMessage(this.loadError, true);
        this.render();
      }
    }
  }

  close() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.stopVfxLoop();
  }

  ensureSelfInPlayersList() {
    if (!this.myPlayerId || !this.state?.profile) return;
    const exists = this.players.some((p) => p.playerId === this.myPlayerId);
    if (!exists) {
      this.players.unshift({
        playerId: this.myPlayerId,
        displayName: this.myDisplayName || 'Chiến Binh',
        classId: this.state.profile.selectedClass || 'cavalry',
        x: 50,
        y: 80,
        hp: 100,
        maxHp: 100,
        rage: this.state.combat?.rage || 0,
        stunRemainingMs: this.state.combat?.stunRemainingMs || 0,
        dodgedCurrentEnrage: Boolean(this.state.combat?.dodgedCurrentEnrage),
        damage: 0,
      });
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
  applyRealtimePlayers(players) {
    if (!Array.isArray(players)) return;
    this.players = players;
    this.ensureSelfInPlayersList();
    if (this.activeTab === 'raid' && this.state) {
      this.syncBattlefieldPlayersDom();
    }
  }

  applyRealtimeDodge(payload) {
    if (!payload?.playerId || this.activeTab !== 'raid') return;
    const charEl = this.findPlayerCharEl(payload.playerId);
    if (charEl) {
      charEl.classList.remove('st-char-dodge');
      void charEl.offsetWidth;
      charEl.classList.add('st-char-dodge');
      setTimeout(() => charEl.classList.remove('st-char-dodge'), 620);
      this.spawnCharPopup(charEl, `🛡️ NÉ! +${payload.rageGained || 45} NỘ`, 'dodge');
    }
  }

  applyRealtimeBossState(boss) {
    if (!boss || !this.state) return;
    const prevStatus = this.state.boss?.status;
    const prevEnraging = Boolean(this.state.boss?.isEnraging);
    this.state.boss = boss;
    this.syncBossTimersFromState(boss, null);

    if (prevStatus === 'respawning' && boss.status === 'active') {
      this.victoryModalReport = null;
    }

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
      if (Array.isArray(ev.topDamage)) {
        this.state.boss.topDamage = ev.topDamage;
      }
    }

    if (this.activeTab !== 'raid') return;

    const isMine = ev.playerId && ev.playerId === this.myPlayerId;
    this.animatePlayerAttack(ev);
    this.spawnFloatingDamage(ev, isMine);
    this.triggerBossHitAnim(ev.actionType === 'skill' || ev.justBrokeArmor);

    if (ev.justBrokeArmor) {
      audioManager.play('dia_liet');
      this.showArenaCallout('💥 BOSS BỊ VỠ GIÁP! x1.8 SÁT THƯƠNG!', 'break');
      this.setMessage('💥 VỠ GIÁP MA VƯƠNG! Toàn server gây x1.8 sát thương trong 15 giây!', false);
    } else if (ev.actionType === 'skill') {
      if (ev.classId === 'cavalry') {
        this.showArenaCallout('💥 PHÁ GIÁP CỰC ĐẠI!', 'ult');
      } else if (ev.classId === 'catapult') {
        this.showArenaCallout('☄️ OANH TẠC THIÊN THẠCH!', 'ult');
      } else if (ev.classId === 'pyro_archer') {
        this.showArenaCallout('🏹 MƯA TÊN HIỆU LỆNH! +20% SÁT THƯƠNG TOÀN ĐỘI!', 'buff');
      }
      if (ev.triggeredServerBuff && !isMine) {
        this.setMessage(`🏹 ${ev.playerName} kích hoạt Mưa Tên Hiệu Lệnh: +20% Sát thương toàn server!`, false);
      }
    }

    this.updateLiveRaidDom();
  }

  applyRealtimeEnrageResolved(payload) {
    if (!payload || !this.state) return;
    const now = Date.now();
    this.localEnrageUntilMs = 0;

    // Bắn sét lửa từ Boss xuống tất cả người chơi bị choáng
    for (const s of payload.stunnedPlayers || []) {
      const pObj = this.players.find((p) => p.playerId === s.playerId);
      if (pObj) {
        this.spawnBossLightningVfx(pObj.x, pObj.y);
      }
      const el = this.findPlayerCharEl(s.playerId);
      if (el) {
        el.classList.add('stunned');
        this.spawnCharPopup(el, '⚡ CHOÁNG!', 'stun');
      }
    }

    const myStun = (payload.stunnedPlayers || []).find((s) => s.playerId === this.myPlayerId);
    const iDodged = (payload.dodgedPlayers || []).includes(this.myPlayerId);

    if (myStun) {
      this.localStunUntilMs = now + (myStun.stunMs || 3500);
      audioManager.play('thien_thach');
      this.setMessage(
        `🔥 Trúng Nộ Hỏa Diệt Thế! Nhân vật bị Choáng ${(myStun.stunMs / 1000).toFixed(1)}s!`,
        true
      );
      this.triggerArenaShake(true);
    } else if (iDodged) {
      this.setMessage('🛡️ Đã lộn né trọn đợt Nộ Hỏa Diệt Thế!', false);
    }

    if (this.activeTab === 'raid') {
      this.updateLiveRaidDom();
    }
  }

  applyRealtimeBossDefeated(report) {
    if (!report) return;
    audioManager.play('victory');
    this.victoryModalReport = report;
    this.spawnBossShatterVfx();
    this.showArenaCallout(`🏆 ĐÃ HẠ GỤC ${report.bossName.toUpperCase()}!`, 'victory');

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

    this.handlers.onFetchState?.().then((res) => {
      if (res?.ok) {
        this.state = res;
        this.players = Array.isArray(res.players) ? res.players : this.players;
        this.syncBossTimersFromState(res.boss, res.combat);
        this.render();
      }
    });
  }

  findPlayerCharEl(playerId) {
    if (!this.mountEl || !playerId) return null;
    return this.mountEl.querySelector(`.st-char-entity[data-pid="${CSS.escape(String(playerId))}"]`);
  }

  // ===== ANIMATIONS & CANVAS 2D VFX ENGINE =====
  initVfxCanvas() {
    this.stopVfxLoop();
    const canvas = this.mountEl?.querySelector('#st-vfx-canvas');
    if (!canvas) return;
    this.vfxCanvas = canvas;
    this.vfxCtx = canvas.getContext('2d');
    this.resizeVfxCanvas();

    const loop = () => {
      if (!this.vfxCanvas || !this.vfxCtx) return;
      this.renderVfxFrame();
      this.vfxRaf = requestAnimationFrame(loop);
    };
    this.vfxRaf = requestAnimationFrame(loop);
  }

  stopVfxLoop() {
    if (this.vfxRaf) {
      cancelAnimationFrame(this.vfxRaf);
      this.vfxRaf = null;
    }
    this.vfxCanvas = null;
    this.vfxCtx = null;
    this.vfxEffects = [];
  }

  resizeVfxCanvas() {
    if (!this.vfxCanvas) return;
    const rect = this.vfxCanvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(220, Math.round(rect.height));
    if (this.vfxCanvas.width !== w || this.vfxCanvas.height !== h) {
      this.vfxCanvas.width = w;
      this.vfxCanvas.height = h;
    }
  }

  animatePlayerAttack(ev) {
    const pObj = this.players.find((p) => p.playerId === ev.playerId);
    const fx = pObj?.x ?? ev.fromX ?? 50;
    const fy = pObj?.y ?? ev.fromY ?? 78;
    const charEl = this.findPlayerCharEl(ev.playerId);

    if (charEl) {
      const cls =
        ev.classId === 'catapult'
          ? 'st-act-catapult'
          : ev.classId === 'pyro_archer'
          ? 'st-act-archer'
          : 'st-act-cavalry';
      charEl.classList.remove('st-act-cavalry', 'st-act-catapult', 'st-act-archer');
      void charEl.offsetWidth;
      charEl.classList.add(cls);
      setTimeout(() => charEl.classList.remove(cls), 520);
    }

    const now = performance.now();
    const bossX = 50;
    const bossY = 33;

    if (ev.actionType === 'skill') {
      this.triggerArenaShake(true);
      if (ev.classId === 'cavalry') {
        // XUNG PHONG PHÁ TRẬN: Bóng kỵ sĩ vàng khổng lồ lao xuyên Boss + shockwave
        this.vfxEffects.push({
          kind: 'cavalry_ult',
          startMs: now,
          durMs: 650,
          fromX: fx,
          fromY: fy,
          toX: bossX,
          toY: bossY,
        });
        this.spawnExplosionParticles(bossX, bossY, '#fde047', 22);
      } else if (ev.classId === 'catapult') {
        // OANH TẠC THIÊN THẠCH: Mưa 8 thiên thạch đỏ rực giáng từ trời xuống
        for (let i = 0; i < 8; i++) {
          this.vfxEffects.push({
            kind: 'meteor',
            startMs: now + i * 75,
            durMs: 420,
            fromX: 12 + Math.random() * 82,
            fromY: -6,
            toX: 34 + Math.random() * 32,
            toY: 22 + Math.random() * 24,
          });
        }
        this.spawnExplosionParticles(bossX, bossY, '#f97316', 28);
      } else {
        // MƯA TÊN HIỆU LỆNH: 18 mũi tên lửa rực trời + vòng buff quanh mọi nhân vật
        for (let i = 0; i < 18; i++) {
          this.vfxEffects.push({
            kind: 'arrow',
            startMs: now + i * 32,
            durMs: 320,
            fromX: 8 + Math.random() * 84,
            fromY: -4,
            toX: 36 + Math.random() * 28,
            toY: 20 + Math.random() * 24,
          });
        }
        for (const p of this.players) {
          this.vfxEffects.push({
            kind: 'buff_ring',
            startMs: now,
            durMs: 1100,
            x: p.x,
            y: p.y,
          });
        }
      }
      return;
    }

    // Đòn đánh thường theo 3 Binh Chủng
    if (ev.classId === 'cavalry') {
      this.vfxEffects.push({
        kind: 'lance_thrust',
        startMs: now,
        durMs: 300,
        fromX: fx,
        fromY: fy,
        toX: bossX + (Math.random() - 0.5) * 14,
        toY: bossY + 6 + (Math.random() - 0.5) * 10,
      });
      this.spawnExplosionParticles(bossX, bossY + 6, '#facc15', 10);
    } else if (ev.classId === 'catapult') {
      this.vfxEffects.push({
        kind: 'boulder_arc',
        startMs: now,
        durMs: 480,
        fromX: fx,
        fromY: fy - 4,
        toX: bossX + (Math.random() - 0.5) * 12,
        toY: bossY + (Math.random() - 0.5) * 8,
      });
    } else {
      // Cung Thủ: 3 tia tên lửa xé gió
      for (let i = 0; i < 3; i++) {
        this.vfxEffects.push({
          kind: 'arrow',
          startMs: now + i * 55,
          durMs: 260,
          fromX: fx,
          fromY: fy - 4,
          toX: bossX + (i - 1) * 7 + (Math.random() - 0.5) * 4,
          toY: bossY + (Math.random() - 0.5) * 10,
        });
      }
    }
  }

  spawnBossLightningVfx(tx, ty) {
    const now = performance.now();
    this.vfxEffects.push({
      kind: 'boss_lightning',
      startMs: now,
      durMs: 520,
      fromX: 50,
      fromY: 22,
      toX: tx,
      toY: ty,
    });
    this.spawnExplosionParticles(tx, ty, '#ef4444', 14);
  }

  spawnBossShatterVfx() {
    this.spawnExplosionParticles(50, 32, '#f97316', 36);
    this.spawnExplosionParticles(50, 32, '#fde047', 22);
  }

  spawnExplosionParticles(px, py, color, count = 12) {
    const now = performance.now();
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 24;
      this.vfxEffects.push({
        kind: 'spark',
        startMs: now,
        durMs: 360 + Math.random() * 280,
        x: px,
        y: py,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color,
        size: 2 + Math.random() * 3.5,
      });
    }
    if (this.vfxEffects.length > 140) {
      this.vfxEffects.splice(0, this.vfxEffects.length - 140);
    }
  }

  renderVfxFrame() {
    const canvas = this.vfxCanvas;
    const ctx = this.vfxCtx;
    if (!canvas || !ctx) return;
    this.resizeVfxCanvas();
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (this.vfxEffects.length === 0) return;

    const now = performance.now();
    const keep = [];

    for (const fx of this.vfxEffects) {
      if (now < fx.startMs) {
        keep.push(fx);
        continue;
      }
      const t = (now - fx.startMs) / fx.durMs;
      if (t >= 1) {
        if (fx.kind === 'boulder_arc' || fx.kind === 'meteor') {
          this.spawnExplosionParticles(fx.toX, fx.toY, '#f97316', 14);
        }
        continue;
      }
      keep.push(fx);

      if (fx.kind === 'lance_thrust') {
        const x1 = (fx.fromX / 100) * w;
        const y1 = (fx.fromY / 100) * h;
        const x2 = (fx.toX / 100) * w;
        const y2 = (fx.toY / 100) * h;
        const curX = x1 + (x2 - x1) * Math.min(1, t * 1.4);
        const curY = y1 + (y2 - y1) * Math.min(1, t * 1.4);
        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = '#fde047';
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x1 + (x2 - x1) * Math.max(0, t - 0.35), y1 + (y2 - y1) * Math.max(0, t - 0.35));
        ctx.lineTo(curX, curY);
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'cavalry_ult') {
        const x1 = (fx.fromX / 100) * w;
        const y1 = (fx.fromY / 100) * h;
        const x2 = (fx.toX / 100) * w;
        const y2 = (fx.toY / 100) * h;
        const cx = x1 + (x2 - x1) * t;
        const cy = y1 + (y2 - y1) * t;
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.95;
        ctx.strokeStyle = '#fef08a';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 24;
        ctx.lineWidth = 14 * (1 - t * 0.4);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        // Vòng sóng xung kích vàng rực
        ctx.beginPath();
        ctx.arc(x2, y2, 16 + t * 92, 0, Math.PI * 2);
        ctx.lineWidth = 5 * (1 - t);
        ctx.strokeStyle = '#fde047';
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'boulder_arc') {
        const x1 = (fx.fromX / 100) * w;
        const y1 = (fx.fromY / 100) * h;
        const x2 = (fx.toX / 100) * w;
        const y2 = (fx.toY / 100) * h;
        const cx = (x1 + x2) * 0.5;
        const cy = Math.min(y1, y2) - h * 0.34;
        const inv = 1 - t;
        const px = inv * inv * x1 + 2 * inv * t * cx + t * t * x2;
        const py = inv * inv * y1 + 2 * inv * t * cy + t * t * y2;
        ctx.save();
        ctx.fillStyle = '#f97316';
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(px, py, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (fx.kind === 'meteor') {
        const x1 = (fx.fromX / 100) * w;
        const y1 = (fx.fromY / 100) * h;
        const x2 = (fx.toX / 100) * w;
        const y2 = (fx.toY / 100) * h;
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        ctx.save();
        ctx.strokeStyle = 'rgba(249,115,22,0.85)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(px - (x2 - x1) * 0.22, py - (y2 - y1) * 0.22);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 22;
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (fx.kind === 'arrow') {
        const x1 = (fx.fromX / 100) * w;
        const y1 = (fx.fromY / 100) * h;
        const x2 = (fx.toX / 100) * w;
        const y2 = (fx.toY / 100) * h;
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        const tailT = Math.max(0, t - 0.24);
        const tx = x1 + (x2 - x1) * tailT;
        const ty = y1 + (y2 - y1) * tailT;
        ctx.save();
        ctx.strokeStyle = '#fb923c';
        ctx.shadowColor = '#fde047';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(px, py);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (fx.kind === 'buff_ring') {
        const cx = (fx.x / 100) * w;
        const cy = (fx.y / 100) * h;
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.9;
        ctx.strokeStyle = '#fde047';
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 14;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 8, 16 + t * 38, 8 + t * 18, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'boss_lightning') {
        const x1 = (fx.fromX / 100) * w;
        const y1 = (fx.fromY / 100) * h;
        const x2 = (fx.toX / 100) * w;
        const y2 = (fx.toY / 100) * h;
        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = '#fca5a5';
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 18;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        for (let s = 1; s < 5; s++) {
          const r = s / 5;
          ctx.lineTo(x1 + (x2 - x1) * r + (Math.random() - 0.5) * 26, y1 + (y2 - y1) * r);
        }
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'spark') {
        const px = ((fx.x + fx.vx * t * 0.7) / 100) * w;
        const py = ((fx.y + fx.vy * t * 0.7) / 100) * h;
        ctx.save();
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(px, py, fx.size * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    this.vfxEffects = keep;
  }

  triggerBossHitAnim(heavy = false) {
    const bossNode = this.mountEl?.querySelector('#st-boss-actor');
    if (bossNode) {
      bossNode.classList.remove('st-boss-hit-flash');
      void bossNode.offsetWidth;
      bossNode.classList.add('st-boss-hit-flash');
      setTimeout(() => bossNode.classList.remove('st-boss-hit-flash'), 260);
    }
    this.triggerArenaShake(heavy);
  }

  triggerArenaShake(heavy = false) {
    const arena = this.mountEl?.querySelector('#st-raid-arena');
    if (!arena) return;
    const cls = heavy ? 'st-boss-shake-heavy' : 'st-boss-shake';
    arena.classList.remove('st-boss-shake', 'st-boss-shake-heavy');
    void arena.offsetWidth;
    arena.classList.add(cls);
  }

  showArenaCallout(text, kind = 'ult') {
    const box = this.mountEl?.querySelector('#st-arena-callout');
    if (!box) return;
    box.textContent = text;
    box.className = `st-arena-callout show kind-${kind}`;
    clearTimeout(this.calloutTimer);
    this.calloutTimer = setTimeout(() => {
      box.className = 'st-arena-callout';
    }, 1600);
  }

  spawnCharPopup(charEl, text, kind = 'dodge') {
    if (!charEl) return;
    const el = document.createElement('div');
    el.className = `st-char-pop kind-${kind}`;
    el.textContent = text;
    charEl.appendChild(el);
    setTimeout(() => el.remove(), 950);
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

    const leftPct = 32 + Math.random() * 36;
    const topPct = 14 + Math.random() * 24;
    el.style.left = `${leftPct.toFixed(1)}%`;
    el.style.top = `${topPct.toFixed(1)}%`;

    let label = `-${fmtNum(ev.damage)}`;
    if (ev.justBrokeArmor) label = `💥 VỠ GIÁP! -${fmtNum(ev.damage)}`;
    else if (ev.actionType === 'skill') label = `🔥 ${ev.skillName || 'TUYỆT KỸ'} -${fmtNum(ev.damage)}`;
    else if (ev.isCrit) label = `⚡ CRIT -${fmtNum(ev.damage)}!`;

    if (!isMine) {
      el.innerHTML = `<span class="st-dmg-who">${escapeHtml(ev.playerName)}</span> ${label}`;
    } else {
      el.textContent = label;
    }

    layer.appendChild(el);
    setTimeout(() => el.remove(), 950);

    while (layer.children.length > 20) {
      layer.firstChild?.remove();
    }
  }

  // ===== ĐỒNG BỘ NHÂN VẬT TRÊN SÀN ĐẤU MƯỢT KHÔNG RELOAD TOÀN BỘ =====
  syncBattlefieldPlayersDom() {
    const layer = this.mountEl?.querySelector('#st-players-layer');
    if (!layer) return;
    const now = Date.now();
    const isBuffed = this.localBuffUntilMs > now;

    const activeIds = new Set(this.players.map((p) => String(p.playerId)));
    // Xóa nhân vật đã rời phòng
    layer.querySelectorAll('.st-char-entity').forEach((node) => {
      if (!activeIds.has(node.dataset.pid)) node.remove();
    });

    for (const p of this.players) {
      const pid = String(p.playerId);
      const isSelf = this.myPlayerId && pid === String(this.myPlayerId);
      const clsDef = SUTHI_CLASSES[p.classId] || SUTHI_CLASSES.cavalry;
      const isStunned = isSelf
        ? this.localStunUntilMs > now
        : (p.stunRemainingMs || 0) > 0;

      let node = layer.querySelector(`.st-char-entity[data-pid="${CSS.escape(pid)}"]`);
      if (!node || node.dataset.cls !== p.classId) {
        if (node) node.remove();
        node = document.createElement('div');
        node.className = `st-char-entity ${isSelf ? 'is-self' : 'is-ally'}`;
        node.dataset.pid = pid;
        node.dataset.cls = p.classId;
        node.innerHTML = `
          <div class="st-char-tag">
            ${isSelf ? '<span class="st-self-badge">BẠN</span>' : ''}
            <span class="st-char-name">${clsDef.icon} ${escapeHtml(p.displayName)}</span>
          </div>
          <div class="st-char-bars">
            <div class="st-char-hp"><div style="width:${p.hp ?? 100}%"></div></div>
            ${isSelf ? `<div class="st-char-rage"><div style="width:${p.rage ?? 0}%"></div></div>` : ''}
          </div>
          <div class="st-char-sprite-wrap">
            ${isSelf ? '<div class="st-char-self-aura"></div>' : ''}
            <div class="st-char-buff-ring"></div>
            ${renderClassCharacterSvg(p.classId)}
            <div class="st-char-smoke">💨</div>
          </div>
        `;
        layer.appendChild(node);
      }

      node.style.left = `${p.x ?? 50}%`;
      node.style.top = `${p.y ?? 78}%`;
      node.classList.toggle('stunned', isStunned);
      node.classList.toggle('buffed', isBuffed);

      const hpFill = node.querySelector('.st-char-hp > div');
      if (hpFill) hpFill.style.width = `${Math.max(10, Math.min(100, p.hp ?? 100))}%`;
      if (isSelf) {
        const rFill = node.querySelector('.st-char-rage > div');
        if (rFill) rFill.style.width = `${Math.max(0, Math.min(100, this.state?.combat?.rage ?? p.rage ?? 0))}%`;
      }
    }
  }

  // ===== CẬP NHẬT DOM NHẸ MỖI 100MS =====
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

    // 2. Armor / Broken Bar & Boss Stagger Pose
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
        : `🛡️ Giáp Hắc Diện: ${boss.currentArmor}/${boss.maxArmor}`;
    }
    if (brokenBanner) {
      brokenBanner.classList.toggle('hidden', !isBroken);
      if (isBroken) {
        brokenBanner.textContent = `💥 BOSS BỊ VỠ GIÁP! TOÀN SERVER x1.8 SÁT THƯƠNG (${(brokenLeftMs / 1000).toFixed(1)}s)`;
      }
    }

    // 3. Server Archer Buff Badge
    const buffLeftMs = Math.max(0, this.localBuffUntilMs - now);
    const buffEl = this.mountEl.querySelector('#st-server-buff');
    if (buffEl) {
      buffEl.classList.toggle('hidden', buffLeftMs <= 0);
      if (buffLeftMs > 0) {
        buffEl.textContent = `🏹 BUFF +20% ST TOÀN ĐỘI (${(buffLeftMs / 1000).toFixed(1)}s)`;
      }
    }

    // 4. Active Raiders Counter
    const raidersEl = this.mountEl.querySelector('#st-raiders-count');
    if (raidersEl && boss) {
      raidersEl.textContent = `👥 ${Math.max(this.players.length || 1, boss.activeRaiders || 1)} chiến binh trên sân`;
    }

    // 5. Enrage Warning & Boss Pose
    const enrageLeftMs = Math.max(0, this.localEnrageUntilMs - now);
    const showEnrage = enrageLeftMs > 0 && boss?.status === 'active';
    const enrageBox = this.mountEl.querySelector('#st-enrage-box');
    const enrageFill = this.mountEl.querySelector('#st-enrage-fill');
    const enrageTimer = this.mountEl.querySelector('#st-enrage-timer');
    const arenaEl = this.mountEl.querySelector('#st-raid-arena');
    const bossActor = this.mountEl.querySelector('#st-boss-actor');
    if (enrageBox) {
      enrageBox.classList.toggle('hidden', !showEnrage);
      arenaEl?.classList.toggle('enraging', showEnrage);
      bossActor?.classList.toggle('st-boss-enrage-pose', showEnrage);
      bossActor?.classList.toggle('st-boss-staggered', isBroken && !showEnrage);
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

    // 7. Player Stun & Action Buttons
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
          : `⚔️ TẤN CÔNG <small>${stats.classDef.icon} ${(stats.cooldownMs / 1000).toFixed(1)}s</small>`;
    }

    const btnSkill = this.mountEl.querySelector('#st-btn-skill');
    if (btnSkill) {
      const ready = rage >= 100 && boss?.status === 'active' && !isStunned;
      btnSkill.disabled = !ready || this.busyAction;
      btnSkill.classList.toggle('ready', ready);
      btnSkill.innerHTML = `🔥 ${escapeHtml(stats.classDef.skillName)} <small>${
        ready ? 'SẴN SÀNG TUNG CHIÊU!' : `${rage}/100 Nộ`
      }</small>`;
    }

    const btnHarvest = this.mountEl.querySelector('#st-btn-harvest');
    if (btnHarvest) {
      const hLeft = this.getHarvestCooldownLeft();
      btnHarvest.disabled = hLeft > 0;
      btnHarvest.textContent = hLeft > 0 ? `🌋 Khai Thác (${hLeft}s)` : '🌋 Khai Thác Hồn';
    }

    // 8. Live Top 5 DPS Corner Overlay
    const top5El = this.mountEl.querySelector('#st-corner-top5');
    if (top5El && Array.isArray(boss?.topDamage)) {
      const top5 = boss.topDamage.slice(0, 5);
      if (top5.length === 0) {
        top5El.innerHTML = `<div class="st-c5-empty">Chưa có sát thương...</div>`;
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

    // Cập nhật trạng thái buff / stun / rage nhân vật trên sân
    this.syncBattlefieldPlayersDom();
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

    const res = await this.handlers.onAction?.(type, this.isDevMode);
    this.busyAction = false;

    if (res?.ok) {
      this.state.boss = res.boss || this.state.boss;
      this.state.combat = res.combat || this.state.combat;
      this.state.profile = res.profile || this.state.profile;
      this.state.stats = res.stats || this.state.stats;
      if (Array.isArray(res.players)) this.players = res.players;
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
      if (Array.isArray(res.players)) this.players = res.players;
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
      this.stopVfxLoop();
      this.mountEl.innerHTML = `
        <div class="glass st-login-box">
          <h3>🔥 ĐẤU TRƯỜNG HỎA NGỤC — CO-OP WORLD BOSS RAID</h3>
          <p>Đăng nhập để hóa thân thành <strong>Kỵ Binh Thiết Giáp</strong>, <strong>Pháo Đá Công Thành</strong> hoặc <strong>Cung Thủ Hỏa Long</strong> cùng toàn server hợp lực tiêu diệt <strong>Ma Vương Dung Nham</strong> theo thời gian thực!</p>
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
          <p>${
            this.loadError
              ? `⚠️ ${escapeHtml(this.loadError)}`
              : '🌋 Đang triển khai Đấu Trường Hỏa Ngục...'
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

    const unclaimedCount = (this.state.milestones || []).filter((m) => m.unlocked && !m.claimed).length;
    const stats = this.state.stats || calculateSuthiStats(this.state.profile);
    const lavaSouls = this.state.multiverse?.lavaSouls ?? this.mvProfile?.lavaSouls ?? 0;

    let bodyHtml = '';
    if (this.activeTab === 'raid') bodyHtml = this.renderRaidTab(stats);
    else if (this.activeTab === 'gear') bodyHtml = this.renderGearTab(stats, lavaSouls);
    else bodyHtml = this.renderLeaderboardTab();

    this.mountEl.innerHTML = `
      <div class="st-shell">
        <div class="st-top-bar">
          <div class="st-tabs">
            <button type="button" class="st-tab ${this.activeTab === 'raid' ? 'active' : ''}" data-tab="raid">
              🔥 Đấu Trường Boss ${unclaimedCount > 0 ? `<span class="st-badge-dot">${unclaimedCount}</span>` : ''}
            </button>
            <button type="button" class="st-tab ${this.activeTab === 'gear' ? 'active' : ''}" data-tab="gear">
              🛡️ Binh Chủng & Quân Trang
            </button>
            <button type="button" class="st-tab ${this.activeTab === 'leaderboard' ? 'active' : ''}" data-tab="leaderboard">
              🏆 Bảng Chiến Thần
            </button>
          </div>
          <div class="st-summary-pills">
            <span class="st-pill">⚔️ LC: <strong>${fmtNum(stats.siegePower)}</strong></span>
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
      this.initVfxCanvas();
      this.syncBattlefieldPlayersDom();
      this.updateLiveRaidDom();
    } else {
      this.stopVfxLoop();
    }
  }

  renderRaidTab(stats) {
    const boss = this.state.boss || {};
    const combat = this.state.combat || { rage: 0, dodgedCurrentEnrage: false };
    const milestones = this.state.milestones || [];
    const totalDmg = this.state.profile?.totalBossDamage || 0;
    const isRespawning = boss.status === 'respawning';
    const rep = this.victoryModalReport || (isRespawning ? boss.lastKillReport : null);

    return `
      <div class="st-battlefield-wrap">
        <!-- ĐẤU TRƯỜNG 2.5D CO-OP REALTIME -->
        <section id="st-raid-arena" class="st-raid-arena ${isRespawning ? 'boss-dead' : ''}">
          <!-- Thanh HP & Giáp Ma Vương trên đỉnh sân đấu -->
          <div class="st-arena-boss-hud">
            <div class="st-boss-name-row">
              <strong>🌋 ${escapeHtml(boss.bossName || 'Ma Vương Dung Nham')} — LV.${boss.bossLevel || 1} [BOSS THẾ GIỚI]</strong>
              <span id="st-raiders-count" class="st-raiders-chip">👥 ${Math.max(this.players.length || 1, boss.activeRaiders || 1)} chiến binh</span>
            </div>
            <div class="st-bar-track hp st-arena-hp">
              <div id="st-hp-fill" class="st-bar-fill hp" style="width:100%"></div>
              <span id="st-hp-text" class="st-bar-inner-txt">-- / -- HP</span>
            </div>
            <div class="st-bar-track armor st-arena-armor">
              <div id="st-armor-fill" class="st-bar-fill armor" style="width:100%"></div>
              <span id="st-armor-text" class="st-bar-inner-txt sm">🛡️ Giáp Hắc Diện: 100/100</span>
            </div>
            <div class="st-arena-badges-row">
              <div id="st-broken-banner" class="st-broken-banner hidden">💥 BOSS BỊ VỠ GIÁP! x1.8 SÁT THƯƠNG</div>
              <div id="st-server-buff" class="st-server-buff hidden"></div>
            </div>
          </div>

          <!-- Bảng Top 5 DPS Realtime góc trên trái -->
          <aside class="st-corner-dps">
            <div class="st-c5-title">🔥 TOP 5 DPS ĐỢT NÀY</div>
            <div id="st-corner-top5" class="st-c5-list"></div>
          </aside>

          <!-- Ma Vương Dung Nham trung tâm -->
          <div id="st-boss-actor" class="st-boss-actor ${isRespawning ? 'is-dead' : ''}">
            ${renderLavaBossSvg()}
            ${
              isRespawning
                ? `<div class="st-boss-loot-chests">
                    <span>🎁</span><span>💰</span><span>🎁</span>
                    <div>Boss Lv.${(boss.bossLevel || 1) + 1} hồi sinh sau <strong id="st-respawn-clock">25s</strong></div>
                  </div>`
                : ''
            }
          </div>

          <!-- Sàn Đấu Bán Nguyệt Tiền Tuyến (Click để di chuyển vị trí) -->
          <div id="st-arena-floor" class="st-arena-floor" title="Bấm vào mặt sân để di chuyển vị trí chiến đấu">
            <div class="st-semicircle-ring"></div>
            <div class="st-floor-hint">💡 Bấm lên mặt sân để di chuyển vị trí • Đồng đội hiển thị realtime</div>
          </div>

          <!-- Lớp Nhân Vật Người Chơi Realtime -->
          <div id="st-players-layer" class="st-players-layer"></div>

          <!-- Canvas 2D VFX (Đá lửa vòng cung, Mưa tên, Thiên thạch, Sét lửa, Xung phong) -->
          <canvas id="st-vfx-canvas" class="st-vfx-canvas"></canvas>

          <!-- Số sát thương bay & Callout lớn giữa sân -->
          <div id="st-float-layer" class="st-float-layer"></div>
          <div id="st-arena-callout" class="st-arena-callout"></div>

          <!-- Cảnh Báo Nộ Hỏa Diệt Thế + Nút Né Chiêu Ngay -->
          <div id="st-enrage-box" class="st-enrage-overlay hidden">
            <div class="st-enrage-top">
              <span>⚠️ MA VƯƠNG GỒNG NỘ HỎA DIỆT THẾ!</span>
              <strong id="st-enrage-timer">4.5s</strong>
            </div>
            <div class="st-enrage-track">
              <div id="st-enrage-fill" class="st-enrage-fill" style="width:100%"></div>
            </div>
            ${
              combat.dodgedCurrentEnrage
                ? `<div class="st-dodge-done">✅ ĐÃ LỘN NÉ AN TOÀN! MIỄN NHIỄM CHOÁNG</div>`
                : `<button id="st-btn-dodge" type="button" class="btn st-dodge-btn">🛡️ NÉ CHIÊU NGAY! (+${stats.dodgeRageReward} Nộ)</button>`
            }
          </div>

          <!-- Bảng Tổng Kết Vinh Danh khi Boss Chết -->
          ${
            rep
              ? `
            <div class="st-victory-modal">
              <div class="st-vm-card">
                <div class="st-vm-head">🏆 ĐẠI THẮNG! ${escapeHtml(rep.bossName)} LV.${rep.bossLevel} ĐÃ BỊ TIÊU DIỆT!</div>
                <div class="st-vm-killer">⚔️ Đòn Kết Liễu (Last Hit): <strong>${escapeHtml(rep.killerName)}</strong> (+30 🔥 +40 💰 +1 🌀)</div>
                <div class="st-vm-top3">
                  ${(rep.top3 || [])
                    .map(
                      (t) => `
                    <div class="st-vm-row">
                      <span>${t.rank === 1 ? '🥇' : t.rank === 2 ? '🥈' : '🥉'} ${escapeHtml(t.name)}</span>
                      <strong>${fmtNum(t.damage)} ST</strong>
                    </div>
                  `
                    )
                    .join('')}
                </div>
                ${
                  this.myPlayerId && rep.rewardsByPlayer?.[this.myPlayerId]
                    ? `<div class="st-vm-myreward">
                        🎁 Phần thưởng của bạn (Hạng #${rep.rewardsByPlayer[this.myPlayerId].rank}):
                        <strong>+${rep.rewardsByPlayer[this.myPlayerId].lavaSouls} 🔥 Hồn • +${rep.rewardsByPlayer[this.myPlayerId].gold} 💰 Vàng • +${rep.rewardsByPlayer[this.myPlayerId].timeShards} 🌀 Mảnh</strong>
                      </div>`
                    : ''
                }
                <button id="st-close-victory" type="button" class="btn btn-gold" style="padding:7px 16px; font-size:12.5px;">✓ Tiếp Tục Chờ Boss Mới</button>
              </div>
            </div>
          `
              : ''
          }
        </section>

        <!-- BẢNG ĐIỀU KHIỂN CHIẾN ĐẤU 1 TAY -->
        <section class="glass st-combat-dock">
          <div id="st-stun-banner" class="st-stun-banner hidden">⚡ BỊ CHOÁNG!</div>

          <div class="st-dock-top">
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
          </div>

          <div class="st-controls-row">
            <button id="st-btn-attack" type="button" class="btn st-atk-btn">⚔️ TẤN CÔNG</button>
            <button id="st-btn-skill" type="button" class="btn st-skill-btn">🔥 TUYỆT KỸ</button>
            <button id="st-btn-harvest" type="button" class="btn btn-ghost st-harvest-btn">🌋 Khai Thác Hồn</button>
          </div>
        </section>

        <!-- RƯƠNG MỐC SÁT THƯƠNG CÁ NHÂN -->
        <section class="glass st-milestones-strip">
          <div class="st-ms-strip-head">
            <strong>🎁 Rương Mốc Sát Thương Cá Nhân</strong>
            <span>🔥 Tổng ST tích lũy của bạn: <strong>${fmtNum(totalDmg)}</strong></span>
          </div>
          <div class="st-ms-grid-5">
            ${milestones
              .map((m) => {
                const pct = Math.min(100, Math.round((totalDmg / m.target) * 100));
                return `
                <div class="st-ms-item ${m.claimed ? 'claimed' : m.unlocked ? 'ready' : ''}">
                  <div class="st-ms-top">
                    <strong>${m.label}</strong>
                    <span class="st-ms-reward">+${m.rewards.lavaSouls}🔥 +${m.rewards.timeShards}🌀</span>
                  </div>
                  <div class="st-ms-bar"><div style="width:${pct}%"></div></div>
                  <div class="st-ms-foot">
                    <span>${escapeHtml(m.title)}</span>
                    ${
                      m.claimed
                        ? '<span class="st-ms-done">✅</span>'
                        : m.unlocked
                        ? `<button type="button" class="btn btn-gold st-claim-ms-btn" data-ms="${m.id}">🎁 Nhận</button>`
                        : `<span class="st-ms-lock">${pct}%</span>`
                    }
                  </div>
                </div>
              `;
              })
              .join('')}
          </div>
        </section>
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

        <h4 class="st-section-title">⚔️ Chọn Binh Chủng Phối Hợp (Hiển Thị Trực Tiếp Trên Sân Đấu)</h4>
        <div class="st-class-grid">
          ${SUTHI_CLASS_LIST.map((c) => {
            const active = stats.classId === c.id;
            return `
            <div class="glass st-class-card ${active ? 'active' : ''}" style="--cls-accent:${c.color}">
              <div class="st-class-head">
                <div class="st-class-preview-svg">${renderClassCharacterSvg(c.id)}</div>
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

    // Click lên mặt sân đấu bán nguyệt để di chuyển nhân vật của bạn realtime
    const floor = this.mountEl.querySelector('#st-arena-floor');
    const arena = this.mountEl.querySelector('#st-raid-arena');
    if (floor && arena) {
      floor.addEventListener('click', (e) => {
        const rect = arena.getBoundingClientRect();
        const xPct = Math.max(10, Math.min(90, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
        const yPct = Math.max(58, Math.min(88, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
        // Cập nhật cục bộ ngay lập tức cho mượt, đồng thời phát Socket.io suthi:move
        const me = this.players.find((p) => p.playerId === this.myPlayerId);
        if (me) {
          me.x = Number(xPct.toFixed(1));
          me.y = Number(yPct.toFixed(1));
          this.syncBattlefieldPlayersDom();
        }
        this.handlers.onMovePlayer?.(xPct, yPct);
      });
    }

    this.mountEl.querySelector('#st-btn-attack')?.addEventListener('click', () => this.handleAttack('attack'));
    this.mountEl.querySelector('#st-btn-skill')?.addEventListener('click', () => this.handleAttack('skill'));
    this.mountEl.querySelector('#st-btn-dodge')?.addEventListener('click', () => this.handleAttack('dodge'));
    this.mountEl.querySelector('#st-btn-harvest')?.addEventListener('click', () => this.handleQuickHarvest());
    this.mountEl.querySelector('#st-close-victory')?.addEventListener('click', () => {
      this.victoryModalReport = null;
      this.render();
    });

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
