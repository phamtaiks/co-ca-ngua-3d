/**
 * SuThiArena25D.js — Sân Khấu Đánh World Boss 2.5D RPG (6 Class Độc Lập, 60 FPS Canvas 2D)
 * - Nền /images/boss_mode/arena_bg.jpg + Boss /images/boss_mode/boss_dragon.png + đủ 6 Class PNG
 *   (/images/boss_mode/class_{knight,archer,lancer,assassin,swordmage,berserker}.png) có fallback tự vẽ.
 * - Tối đa 5 đồng đội online cùng phòng hiển thị đúng Class & hào quang SR/SSR của họ.
 * - Animation Spine 2.5D, Hit-stop 50ms, 6 bộ VFX đặc trưng riêng cho Basic / Skill 1 / Passive / Ulti,
 *   Cut-in chữ thư pháp toàn màn hình, mưa số sát thương & Né Hoàn Hảo (Space).
 */

import { BOSS_CLASSES } from '../../../shared/bossClasses.js';
import {
  drawHeroBackWingsAndHalo,
  drawMagicRuneCircle25D,
  drawOrbitingArtifact25D,
  drawWeaponGlowFX,
} from './HeroStageCanvas.js';
import { SkillVfxEngine } from './SkillVfxEngine.js';

const ARENA_ASSETS = {
  bg: '/images/boss_mode/arena_bg.jpg',
  boss: '/images/boss_mode/boss_dragon.png',
  knight: '/images/boss_mode/class_knight.png',
  archer: '/images/boss_mode/class_archer.png',
  lancer: '/images/boss_mode/class_lancer.png',
  assassin: '/images/boss_mode/class_assassin.png',
  swordmage: '/images/boss_mode/class_swordmage.png',
  berserker: '/images/boss_mode/class_berserker.png',
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function fmtNum(n) {
  return Math.floor(Number(n) || 0).toLocaleString('vi-VN');
}

export class SuThiArena25D {
  constructor(hostEl, options = {}) {
    this.hostEl = hostEl;
    this.myPlayerId = options.myPlayerId || null;
    this.myDisplayName = options.myDisplayName || 'Chiến Binh';
    this.localClassId = BOSS_CLASSES[options.initialClassId] ? options.initialClassId : 'knight';
    this.localAuraTier = options.initialAuraTier || 'NONE';
    this.localVisualLoadout = options.initialVisualLoadout || {
      runeTier: 0,
      backTier: 0,
      weaponRarity: null,
      weaponEnhance: 0,
      orbitArtifact: null,
    };
    this.artifactImgCache = new Map();

    this.onRequestAction = options.onRequestAction || null;
    this.onDash = options.onDash || null;
    this.onPerfectDodge = options.onPerfectDodge || null;
    this.onAoeHit = options.onAoeHit || null;
    this.onUltimateCutIn = options.onUltimateCutIn || null;
    this.onComboChange = options.onComboChange || null;

    this.bossFlags = {
      status: 'active',
      isBroken: false,
      isServerBuffed: false,
      isDefDebuffed: false,
    };
    this.bossState = {
      hitFlash: 0,
      recoilX: 0,
      roarTimer: 0,
      defeatedAlpha: 1,
      isDefeated: false,
      scalePulse: 0,
    };

    // Hit-stop 50ms cho cảm giác va chạm ARPG cực đã tay
    this.hitStopTimer = 0;

    this.dashCooldownLeft = 0;
    this.dodgeActiveTimer = 0;
    this.stunTimeLeft = 0;
    this.goldenBellTimer = 0;
    this.orbitSwordsTimer = 0;
    this.thunderDomainTimer = 0;
    this.autoAttackEnabled = false;
    this.autoAttackTick = 0;

    this.activeAoe = null;
    this.comboCount = 0;
    this.comboResetTimer = 0;

    this.shakeTime = 0;
    this.shakeDuration = 0.25;
    this.shakePower = 0;
    this.screenFlashAlpha = 0;
    this.screenFlashColor = '#fde047';

    // Đội hình: Nhân vật của bạn + tối đa 5 đồng đội online
    this.remotePlayers = [];
    this.squad = [];

    // VFX pools + Động cơ VFX 6 Class chuẩn Anime / H5 (<= 250 hạt, zoom 1.0->1.12, hit-stop 60ms)
    this.skillVfx = new SkillVfxEngine();
    this.embers = [];
    this.mistBands = [];
    this.slashArcs = [];
    this.lightningBolts = [];
    this.giantBeams = [];
    this.projectiles = [];
    this.explosions = [];
    this.afterimages = [];
    this.floatingNumbers = [];
    this.scheduledHits = [];

    this.canvas = null;
    this.ctx = null;
    this.tintCanvas = document.createElement('canvas');
    this.tintCtx = this.tintCanvas.getContext('2d');
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.images = {};
    this.disposed = false;
    this.rafId = null;
    this.lastTimeMs = 0;
    this.elapsed = 0;

    this.loadSprites();
    this.initCanvas();
    this.initAtmosphere();
    this.rebuildSquad();
    this.bindInputs();

    this.lastTimeMs = performance.now();
    this.loop(this.lastTimeMs);
  }

  loadSprites() {
    for (const [key, src] of Object.entries(ARENA_ASSETS)) {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      this.images[key] = img;
    }
  }

  initCanvas() {
    if (!this.hostEl) return;
    this.hostEl.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.className = 'st-25d-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.hostEl.appendChild(canvas);

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();

    this.onResizeBound = () => this.resize();
    window.addEventListener('resize', this.onResizeBound);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.hostEl);
    }
  }

  resize() {
    if (!this.canvas || !this.hostEl) return;
    const rect = this.hostEl.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(260, Math.floor(rect.height || window.innerHeight - 56));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
  }

  initAtmosphere() {
    this.embers = [];
    for (let i = 0; i < 56; i++) {
      this.embers.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.032,
        vy: -(0.065 + Math.random() * 0.14),
        size: 1.5 + Math.random() * 3.5,
        alpha: 0.45 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        hue: Math.random() < 0.35 ? '#fef08a' : Math.random() < 0.7 ? '#fb923c' : '#ef4444',
      });
    }

    this.mistBands = [];
    for (let i = 0; i < 5; i++) {
      this.mistBands.push({
        x: i * 0.28,
        y: 0.34 + (i % 3) * 0.11,
        radius: 0.22 + (i % 3) * 0.08,
        speed: 0.014 + i * 0.005,
        alpha: 0.1 + (i % 2) * 0.04,
      });
    }
  }

  bindInputs() {
    this.onKeyDownBound = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerDash();
      } else if (e.code === 'KeyJ') {
        e.preventDefault();
        this.triggerBasic();
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        this.triggerSkill1();
      } else if (e.code === 'KeyR' || e.code === 'KeyK') {
        e.preventDefault();
        this.triggerUlti();
      }
    };
    window.addEventListener('keydown', this.onKeyDownBound);

    this.onCanvasClickBound = (e) => {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (nx >= 0.42) {
        this.triggerBasic();
      }
    };
    this.canvas?.addEventListener('pointerdown', this.onCanvasClickBound);
  }

  // ===== PUBLIC API =====
  setLocalCharacter({ classId, auraTier, displayName, visualLoadout }) {
    if (classId && BOSS_CLASSES[classId]) this.localClassId = classId;
    if (auraTier) this.localAuraTier = auraTier;
    if (displayName) this.myDisplayName = displayName;
    if (visualLoadout) this.localVisualLoadout = { ...this.localVisualLoadout, ...visualLoadout };
    this.rebuildSquad();
  }

  getCachedArtifactImage(iconSrc) {
    if (!iconSrc) return null;
    if (this.artifactImgCache.has(iconSrc)) return this.artifactImgCache.get(iconSrc);
    const img = new Image();
    img.decoding = 'async';
    img.src = iconSrc;
    this.artifactImgCache.set(iconSrc, img);
    return img;
  }

  setAutoAttack(enabled) {
    this.autoAttackEnabled = Boolean(enabled);
    this.autoAttackTick = 0;
  }

  setBossFlags({ status, isBroken, isServerBuffed, isDefDebuffed } = {}) {
    if (status) this.bossFlags.status = status;
    if (typeof isBroken === 'boolean') this.bossFlags.isBroken = isBroken;
    if (typeof isServerBuffed === 'boolean') this.bossFlags.isServerBuffed = isServerBuffed;
    if (typeof isDefDebuffed === 'boolean') this.bossFlags.isDefDebuffed = isDefDebuffed;

    if (status === 'active' && this.bossState.isDefeated) {
      this.bossState.isDefeated = false;
      this.bossState.defeatedAlpha = 1;
    }
  }

  syncPlayersList(players = []) {
    if (!Array.isArray(players)) return;
    this.remotePlayers = players.filter((p) => p && p.playerId !== this.myPlayerId).slice(0, 5);
    this.rebuildSquad();
  }

  getDashState() {
    return {
      cooldownLeft: Math.max(0, this.dashCooldownLeft),
      stunTimeLeft: Math.max(0, this.stunTimeLeft),
      aoeActive: Boolean(this.activeAoe && !this.activeAoe.resolved),
    };
  }

  rebuildSquad() {
    const prevById = new Map(this.squad.map((u) => [u.id, u]));
    const mySlot = { nx: 0.3, ny: 0.76, scale: 1.12 };
    const allySlots = [
      { nx: 0.19, ny: 0.66, scale: 0.86 },
      { nx: 0.16, ny: 0.81, scale: 0.9 },
      { nx: 0.25, ny: 0.59, scale: 0.78 },
      { nx: 0.1, ny: 0.72, scale: 0.8 },
      { nx: 0.23, ny: 0.86, scale: 0.88 },
    ];

    const newSquad = [];
    const myPrev = prevById.get('local_me');
    newSquad.push({
      id: 'local_me',
      playerId: this.myPlayerId,
      name: this.myDisplayName || 'Bạn',
      isLocal: true,
      classId: this.localClassId,
      auraTier: this.localAuraTier,
      visualLoadout: this.localVisualLoadout,
      slot: mySlot,
      phase: myPrev?.phase ?? 0,
      anim: myPrev?.anim || null,
    });

    // Tối đa 5 đồng đội online thật trong phòng
    for (let i = 0; i < this.remotePlayers.length && i < 5; i++) {
      const rp = this.remotePlayers[i];
      const uid = `remote_${rp.playerId}`;
      const prev = prevById.get(uid);
      const cid = BOSS_CLASSES[rp.classId] ? rp.classId : 'knight';
      newSquad.push({
        id: uid,
        playerId: rp.playerId,
        name: rp.displayName || 'Đồng Đội',
        isLocal: false,
        classId: cid,
        auraTier: rp.auraTier || 'NONE',
        visualLoadout: rp.visualLoadout || {
          runeTier: rp.auraTier === 'MYTHIC_6' ? 3 : rp.auraTier === 'SSR' ? 2 : rp.auraTier === 'SR' ? 1 : 0,
          backTier: rp.auraTier === 'MYTHIC_6' ? 3 : rp.auraTier === 'SSR' ? 2 : rp.auraTier === 'SR' ? 1 : 0,
          weaponRarity: rp.auraTier === 'MYTHIC_6' || rp.auraTier === 'SSR' ? 'SSR' : rp.auraTier === 'SR' ? 'SR' : null,
          weaponEnhance: 0,
          orbitArtifact: null,
        },
        slot: allySlots[i],
        phase: prev?.phase ?? (i + 1) * 1.3,
        anim: prev?.anim || null,
      });
    }

    this.squad = newSquad;
  }

  // ===== HÀNH ĐỘNG =====
  triggerBasic() {
    if (this.stunTimeLeft > 0.05 || this.bossFlags.status !== 'active') return;
    this.onRequestAction?.('basic');
  }

  triggerSkill1() {
    if (this.stunTimeLeft > 0.05 || this.bossFlags.status !== 'active') return;
    this.onRequestAction?.('skill1');
  }

  triggerUlti() {
    if (this.stunTimeLeft > 0.05 || this.bossFlags.status !== 'active') return;
    this.onRequestAction?.('ulti');
  }

  triggerDash() {
    if (this.stunTimeLeft > 0.05 || this.dashCooldownLeft > 0.02) return;
    this.dashCooldownLeft = 2.0;
    this.dodgeActiveTimer = 0.72;
    this.onDash?.();

    const myUnit = this.squad[0];
    if (myUnit) {
      const pos = this.getUnitWorldPos(myUnit);
      const cls = BOSS_CLASSES[myUnit.classId] || BOSS_CLASSES.knight;
      this.spawnAfterimages(myUnit, pos.x, pos.y, pos.x - this.width * 0.085, pos.y, cls.accent, 3);
      myUnit.anim = { type: 'dodge', elapsed: 0, duration: 0.52 };
    }

    if (this.activeAoe && !this.activeAoe.resolved && !this.activeAoe.dodged) {
      this.activeAoe.dodged = true;
      const anchor = this.getSquadCenterPos();
      this.spawnExplosion(anchor.x, anchor.y - 45, '#34d399', 96, 20);
      this.addFloatingText(anchor.x, anchor.y - 115, '⚡ NÉ HOÀN HẢO! +30 NỘ', 'dodge');
      this.screenFlashColor = '#6ee7b7';
      this.screenFlashAlpha = 0.25;
      this.onPerfectDodge?.(this.activeAoe.id);
    }
  }

  // ===== BOSS AOE =====
  startBossAoe(aoe) {
    if (!aoe) return;
    const telegraphMs = Math.max(1800, Number(aoe.telegraphMs) || 2600);
    this.activeAoe = {
      id: aoe.id || aoe.aoeId || `aoe_${Date.now()}`,
      name: aoe.name || 'Mưa Thiên Thạch Dung Nham',
      telegraphMs,
      elapsedMs: 0,
      resolved: false,
      dodged: false,
    };
    this.bossState.roarTimer = 1.1;
    this.triggerShake(11, 0.42);
  }

  resolveBossAoeImpact() {
    if (!this.activeAoe || this.activeAoe.resolved) return;
    this.activeAoe.resolved = true;

    const squadPos = this.getSquadCenterPos();
    for (let i = 0; i < 5; i++) {
      const tx = squadPos.x + (i - 2) * (this.width * 0.052);
      const ty = squadPos.y + ((i % 2) * 2 - 1) * 22;
      this.projectiles.push({
        kind: 'boss_meteor',
        x: tx + this.width * 0.24,
        y: -80 - i * 45,
        startX: tx + this.width * 0.24,
        startY: -80 - i * 45,
        targetX: tx,
        targetY: ty,
        elapsed: 0,
        duration: 0.26 + i * 0.04,
        color: '#ef4444',
        exploded: false,
      });
    }

    this.triggerShake(15, 0.45);
    this.screenFlashColor = '#ef4444';
    this.screenFlashAlpha = 0.3;

    const wasDodged = this.activeAoe.dodged || this.dodgeActiveTimer > 0;
    if (wasDodged) {
      if (!this.activeAoe.dodged) {
        this.activeAoe.dodged = true;
        this.addFloatingText(squadPos.x, squadPos.y - 115, '⚡ NÉ HOÀN HẢO! +30 NỘ', 'dodge');
        this.onPerfectDodge?.(this.activeAoe.id);
      }
    } else {
      this.stunTimeLeft = 2.6;
      this.addFloatingText(squadPos.x, squadPos.y - 105, '💥 DÍNH THIÊN THẠCH! CHOÁNG', 'stun');
      this.onAoeHit?.(this.activeAoe.id);
    }

    setTimeout(() => {
      if (this.activeAoe?.resolved) this.activeAoe = null;
    }, 650);
  }

  // ===== REALTIME HIT EVENTS CHO ĐỦ 6 CLASS =====
  playHitEvent(ev) {
    if (!ev) return;
    const isMine = ev.playerId === this.myPlayerId;
    const unit = this.findUnitForEvent(ev, isMine);
    const cid = BOSS_CLASSES[ev.classId] ? ev.classId : 'knight';
    const cls = BOSS_CLASSES[cid];
    const bossPos = this.getBossCenterPos();

    if (isMine) {
      this.bumpCombo(ev.actionType === 'ulti' ? 6 : ev.actionType === 'skill1' ? 2 : 1);
    }

    // KÍCH HOẠT HIỆU ỨNG NỔ BỘ SET 4/6 & 30 NỘI TẠI THẦN BINH SSR!
    if (Array.isArray(ev.procsTriggered) && ev.procsTriggered.length > 0) {
      this.playSetAndSsrProcs(ev, unit, isMine);
    }
    if (ev.actionType === 'proc') {
      return;
    }

    // 1. TUYỆT KỸ (ULTI): Cut-in chữ thư pháp + Mưa VFX đặc trưng từng trong 6 Class + 6–8 nhịp sát thương!
    if (ev.actionType === 'ulti' || ev.actionType === 'skill') {
      if (isMine) {
        this.onUltimateCutIn?.(
          {
            title: cls.skills.ulti.name,
            subtitle: cls.skills.ulti.subtitle || cls.title,
            accent: cls.accent,
            glow: cls.color,
            sprite: cls.image,
          },
          ev
        );
      }
      this.startHeroClassAnim(unit, cid, 'ulti');

      // Kích hoạt Đại Tuyệt Kỹ Điện Ảnh từ SkillVfxEngine (Cự Kiếm / Rồng Sét / Xích Long / Judgement Cut / Thái Cực 40+ Kiếm / Hổ Lửa!)
      const heroPos = unit ? this.getUnitWorldPos(unit) : this.getSquadCenterPos();
      this.skillVfx.castSkill({
        classId: cid,
        slot: 'ulti',
        heroPos,
        bossPos,
        W: this.width,
        H: this.height,
      });

      const totalDmg = Math.max(1, Math.floor(Number(ev.damage) || 0));
      const hitsCount = clamp(Number(ev.hitCount) || 6, 5, 8);
      let remaining = totalDmg;
      const startDelay = isMine ? 0.34 : 0.08;

      for (let i = 0; i < hitsCount; i++) {
        const isFinal = i === hitsCount - 1;
        const partDmg = isFinal
          ? Math.max(1, remaining)
          : Math.max(1, Math.round(totalDmg * (0.68 / (hitsCount - 1))));
        remaining = Math.max(1, remaining - partDmg);

        this.scheduledHits.push({
          delay: startDelay + i * 0.088,
          fn: () => {
            const ox = bossPos.x + (Math.random() - 0.5) * this.width * 0.16;
            const oy = bossPos.y + (Math.random() - 0.5) * this.height * 0.18;
            this.spawnClassSignatureVfx(cid, 'ulti', ox, oy, i, hitsCount);
            this.triggerBossHit(isFinal ? 22 : 11);
            this.triggerShake(isFinal ? 15 : 8, 0.2);
            if (isFinal) {
              this.hitStopTimer = 0.05; // 50ms Hit-Stop!
              this.screenFlashColor = cls.accent;
              this.screenFlashAlpha = 0.28;
            }
            const kind =
              isFinal && ev.isSuperCrit
                ? 'supercrit'
                : isFinal && ev.justBrokeArmor
                ? 'break'
                : isFinal || ev.isCrit
                ? 'crit'
                : 'ult';
            const label =
              isFinal && ev.isSuperCrit
                ? `💥 SIÊU BẠO KÍCH -${fmtNum(partDmg)}!`
                : isFinal && ev.justBrokeArmor
                ? `💥 VỠ GIÁP -${fmtNum(partDmg)}!`
                : isFinal
                ? `🔥 BẠO KÍCH -${fmtNum(partDmg)}!`
                : `-${fmtNum(partDmg)}`;
            this.addFloatingText(ox, oy - 35, label, kind, !isMine && i === 0 ? ev.playerName : '');
          },
        });
      }
      return;
    }

    // 2. CHIÊU 1 (SKILL 1): 3 nhịp sát thương + VFX đặc trưng Class từ SkillVfxEngine
    if (ev.actionType === 'skill1') {
      this.startHeroClassAnim(unit, cid, 'skill1');
      const heroPos = unit ? this.getUnitWorldPos(unit) : this.getSquadCenterPos();
      this.skillVfx.castSkill({
        classId: cid,
        slot: 'skill1',
        heroPos,
        bossPos,
        W: this.width,
        H: this.height,
      });
      const totalDmg = Math.max(1, Math.floor(Number(ev.damage) || 0));
      const parts = [Math.round(totalDmg * 0.28), Math.round(totalDmg * 0.32), Math.max(1, totalDmg - Math.round(totalDmg * 0.6))];

      parts.forEach((partDmg, idx) => {
        const isLast = idx === parts.length - 1;
        this.scheduledHits.push({
          delay: 0.12 + idx * 0.09,
          fn: () => {
            const ox = bossPos.x + (Math.random() - 0.5) * this.width * 0.12;
            const oy = bossPos.y + (Math.random() - 0.5) * this.height * 0.14;
            this.spawnClassSignatureVfx(cid, 'skill1', ox, oy, idx, parts.length);
            this.triggerBossHit(isLast ? 16 : 9);
            if (isLast) {
              this.hitStopTimer = 0.045;
              this.triggerShake(9, 0.2);
            }
            const kind =
              isLast && ev.isSuperCrit
                ? 'supercrit'
                : isLast && ev.justBrokeArmor
                ? 'break'
                : ev.isCrit
                ? 'crit'
                : 'ult';
            const label =
              isLast && ev.isSuperCrit
                ? `💥 SIÊU BẠO KÍCH ${fmtNum(partDmg)}!`
                : isLast && ev.justBrokeArmor
                ? `💥 VỠ GIÁP -${fmtNum(partDmg)}!`
                : isLast && ev.isCrit
                ? `⚡ BẠO KÍCH ${fmtNum(partDmg)}!`
                : `-${fmtNum(partDmg)}`;
            this.addFloatingText(ox, oy - 28, label, kind, !isMine && idx === 0 ? ev.playerName : '');
          },
        });
      });
      return;
    }

    // 3. ĐÁNH THƯỜNG (BASIC) + KÍCH HOẠT VFX LƯỢNG TỬ KHI MẶC ĐỒ UR!
    this.startHeroClassAnim(unit, cid, 'basic');
    const heroPos = unit ? this.getUnitWorldPos(unit) : this.getSquadCenterPos();
    if (isMine && (this.localVisualLoadout?.urCount || 0) >= 1) {
      this._urHitCounter = (this._urHitCounter || 0) + 1;
      if (this._urHitCounter % 4 === 0) {
        // Phóng Chùm Laser Lượng Tử Xanh Điện - Vàng Kim nổ thật vào Boss Sử Thi!
        this.spawnExplosion(bossPos.x, bossPos.y - 24, '#22d3ee', 120, 26);
        this.spawnExplosion(bossPos.x, bossPos.y - 24, '#fde047', 85, 16);
        this.screenFlashColor = '#22d3ee';
        this.screenFlashAlpha = 0.2;
        this.triggerShake(9, 0.22);
        this.addFloatingText(bossPos.x, bossPos.y - 96, '⚛️ CHÙM LASER LƯỢNG TỬ [UR]!', 'supercrit');
      }
    }
    this.skillVfx.castSkill({
      classId: cid,
      slot: 'basic',
      heroPos,
      bossPos,
      W: this.width,
      H: this.height,
    });
    this.scheduledHits.push({
      delay: cls.attackStyle === 'ranged' ? 0.15 : 0.13,
      fn: () => {
        const ox = bossPos.x + (Math.random() - 0.5) * this.width * 0.1;
        const oy = bossPos.y + (Math.random() - 0.5) * this.height * 0.14;
        this.spawnClassSignatureVfx(cid, 'basic', ox, oy, 0, 1);
        this.triggerBossHit(ev.isCrit || ev.justBrokeArmor ? 15 : 9);
        if (ev.isCrit || ev.justBrokeArmor) {
          this.hitStopTimer = 0.05; // 50ms Hit-Stop trên đòn bạo kích / vỡ giáp!
          this.triggerShake(8.5, 0.18);
        } else if (isMine) {
          this.triggerShake(3.8, 0.11);
        }

        const kind = ev.isSuperCrit
          ? 'supercrit'
          : ev.justBrokeArmor
          ? 'break'
          : ev.isCrit
          ? 'crit'
          : isMine
          ? 'normal'
          : 'ally';
        let label = `-${fmtNum(ev.damage)}`;
        if (ev.isSuperCrit) label = `💥 SIÊU BẠO KÍCH -${fmtNum(ev.damage)}!`;
        else if (ev.justBrokeArmor) label = `💥 VỠ GIÁP -${fmtNum(ev.damage)}!`;
        else if (ev.isCrit) label = `⚡ ${fmtNum(ev.damage)}!`;
        if (ev.ssrFireBurstTriggered) label += ' 🔥';
        if (ev.isSuperCrit) {
          this.hitStopTimer = 0.065;
          this.triggerShake(13, 0.25);
          this.screenFlashColor = '#ef4444';
          this.screenFlashAlpha = 0.22;
        }
        this.addFloatingText(ox, oy - 28, label, kind, !isMine ? ev.playerName : '');

        if (ev.passiveTriggerNote && isMine) {
          this.addFloatingText(ox, oy - 65, ev.passiveTriggerNote, 'dodge');
        }
      },
    });
  }

  /**
   * Hiệu ứng VFX 2.5D riêng khi nổ 5 Bộ Set (4/6 món) & 30 Nội Tại Thần Binh SSR!
   */
  playSetAndSsrProcs(ev, unit, isMine) {
    const bossPos = this.getBossCenterPos();
    const heroPos = unit ? this.getUnitWorldPos(unit) : this.getSquadCenterPos();
    let labelOffset = 0;

    for (const proc of ev.procsTriggered || []) {
      const pid = proc.procId;
      if (pid === 'set1_meteor') {
        // Thiên Thạch Hỏa Long giáng từ trời đập thẳng vào Boss!
        this.projectiles.push({
          kind: 'boss_meteor',
          x: bossPos.x - 190,
          y: -90,
          startX: bossPos.x - 190,
          startY: -90,
          targetX: bossPos.x,
          targetY: bossPos.y,
          elapsed: 0,
          duration: 0.24,
          color: '#f97316',
          exploded: false,
        });
        this.scheduledHits.push({
          delay: 0.24,
          fn: () => {
            this.spawnExplosion(bossPos.x, bossPos.y, '#f97316', 155, 28);
            this.triggerBossHit(22);
            this.triggerShake(15, 0.35);
            this.addFloatingText(bossPos.x, bossPos.y - 85 - labelOffset, proc.label, 'supercrit');
          },
        });
        labelOffset += 28;
      } else if (pid === 'set2_chain_lightning' || pid === 'ssr_homing_lightning') {
        for (let k = 0; k < 3; k++) {
          this.lightningBolts.push({
            x: bossPos.x + (k - 1) * 58,
            topY: 0,
            bottomY: bossPos.y + 45,
            color: k === 1 ? '#fde047' : '#38bdf8',
            elapsed: -k * 0.04,
            duration: 0.34,
            width: 8,
          });
        }
        this.spawnExplosion(bossPos.x, bossPos.y, '#38bdf8', 110, 18);
        if (isMine) this.addFloatingText(bossPos.x, bossPos.y - 75 - labelOffset, proc.label, 'crit');
        labelOffset += 26;
      } else if (pid === 'set2_thunder_domain') {
        if (isMine) this.thunderDomainTimer = 6.0;
        this.lightningBolts.push({
          x: bossPos.x + (Math.random() - 0.5) * 90,
          topY: 0,
          bottomY: bossPos.y + 30,
          color: '#38bdf8',
          elapsed: 0,
          duration: 0.26,
          width: 6,
        });
      } else if (pid === 'set4_shadow_clone') {
        // Phân Thân Bóng Đêm lướt ra sau lưng Boss chém đôi chữ X tím!
        if (unit) {
          this.spawnAfterimages(unit, heroPos.x, heroPos.y, bossPos.x + 95, bossPos.y + 30, '#a855f7', 4);
        }
        this.spawnSlashArc(bossPos.x, bossPos.y, 140, '#a855f7', 0.6);
        this.spawnSlashArc(bossPos.x, bossPos.y, 130, '#e879f9', -0.8);
        if (isMine) this.addFloatingText(bossPos.x, bossPos.y - 78 - labelOffset, proc.label, 'ult');
        labelOffset += 26;
      } else if (pid === 'set5_immortal_swords' || pid === 'ssr_flying_swords') {
        if (isMine && pid === 'set5_immortal_swords') this.orbitSwordsTimer = 10.0;
        const cnt = pid === 'set5_immortal_swords' ? 3 : 2;
        for (let k = 0; k < cnt; k++) {
          this.projectiles.push({
            kind: 'jade_sword',
            x: heroPos.x + 25,
            y: heroPos.y - 110 + k * 28,
            startX: heroPos.x + 25,
            startY: heroPos.y - 110 + k * 28,
            targetX: bossPos.x + (k - 1) * 32,
            targetY: bossPos.y + (k - 1) * 18,
            elapsed: -k * 0.04,
            duration: 0.18,
            color: '#fde047',
            exploded: false,
          });
        }
        if (isMine && pid === 'set5_immortal_swords') {
          this.addFloatingText(heroPos.x, heroPos.y - 140, proc.label, 'dodge');
        }
      } else if (pid === 'ssr_golden_bell') {
        // Chuông Vàng Tiên Đế CHẶN AoE Boss & phản đòn ánh vàng!
        if (isMine) {
          this.goldenBellTimer = 1.8;
          this.stunTimeLeft = 0;
        }
        this.spawnExplosion(heroPos.x, heroPos.y - 60, '#fde047', 120, 22);
        this.spawnExplosion(bossPos.x, bossPos.y, '#f59e0b', 130, 24);
        this.triggerBossHit(18);
        this.screenFlashColor = '#fde047';
        this.screenFlashAlpha = 0.3;
        this.addFloatingText(heroPos.x, heroPos.y - 150, '🔔 KIM CHUNG CHẶN AOE!', 'crit');
        this.addFloatingText(bossPos.x, bossPos.y - 65, `-${fmtNum(proc.bonusDmg)}!`, 'supercrit');
      } else if (pid === 'ssr_lava_wave' || pid === 'ssr_fire_ring') {
        this.spawnExplosion(bossPos.x, bossPos.y, '#f97316', 118, 18);
        if (isMine && pid === 'ssr_lava_wave') {
          this.addFloatingText(bossPos.x, bossPos.y - 72 - labelOffset, proc.label, 'ult');
          labelOffset += 24;
        }
      } else if (pid === 'ssr_eclipse_mark') {
        this.spawnExplosion(bossPos.x, bossPos.y, '#c084fc', 135, 22);
        this.spawnSlashArc(bossPos.x, bossPos.y, 130, '#fde047', 0.25);
        if (isMine) this.addFloatingText(bossPos.x, bossPos.y - 78 - labelOffset, proc.label, 'supercrit');
        labelOffset += 26;
      } else if (pid === 'set3_break_reset' || pid === 'ssr_dodge_super_crit') {
        this.spawnExplosion(heroPos.x, heroPos.y - 65, '#fde047', 95, 16);
        if (isMine) this.addFloatingText(heroPos.x, heroPos.y - 140 - labelOffset, proc.label, 'dodge');
        labelOffset += 24;
      }
    }
  }

  /**
   * Hệ thống VFX đặc trưng RIÊNG BIỆT cho từng trong 6 Class!
   */
  spawnClassSignatureVfx(classId, tier, ox, oy, hitIdx, totalHits) {
    const isUlt = tier === 'ulti';
    const isS1 = tier === 'skill1';

    if (classId === 'knight') {
      // Hỏa Long Kỵ Sĩ: Vệt kiếm lửa vòng cung + Cự Kiếm Long Viêm rơi từ trời!
      this.spawnSlashArc(ox, oy, isUlt ? 135 : isS1 ? 105 : 88, hitIdx % 2 === 0 ? '#fde047' : '#f97316', (hitIdx - 2) * 0.35);
      if (isUlt && hitIdx === totalHits - 1) {
        this.giantBeams.push({ kind: 'giant_sword', x: ox, y: oy + 50, color: '#f97316', accent: '#fde047', elapsed: 0, duration: 0.48 });
      }
      this.spawnExplosion(ox, oy, '#f97316', isUlt ? 115 : 70, isUlt ? 20 : 12);
    } else if (classId === 'archer') {
      // Lôi Đình Xạ Thủ: Sấm sét xanh giáng từ trời + Lôi Long phạt!
      this.lightningBolts.push({
        x: ox,
        topY: 0,
        bottomY: oy + 35,
        color: '#38bdf8',
        elapsed: 0,
        duration: isUlt ? 0.32 : 0.22,
        width: isUlt ? 10 : isS1 ? 7 : 4.5,
      });
      this.spawnExplosion(ox, oy, '#38bdf8', isUlt ? 110 : 66, isUlt ? 18 : 10);
    } else if (classId === 'lancer') {
      // Xích Long Thương Thần: Đâm xuyên tia đỏ vàng + Xoáy lửa / Xích Long đâm chéo!
      this.giantBeams.push({
        kind: 'spear_pierce',
        x: ox,
        y: oy,
        color: '#ef4444',
        accent: '#fbbf24',
        elapsed: 0,
        duration: isUlt ? 0.36 : 0.24,
      });
      this.spawnExplosion(ox, oy, '#ef4444', isUlt ? 120 : 76, 16);
    } else if (classId === 'assassin') {
      // Ám Ảnh Sát Thần: Chém chữ X tím tử quang tốc độ ánh sáng (6 nhát anime!)
      this.spawnSlashArc(ox, oy, isUlt ? 145 : 95, '#c084fc', hitIdx * 0.72);
      this.spawnSlashArc(ox, oy, isUlt ? 130 : 88, '#e879f9', hitIdx * 0.72 + Math.PI * 0.5);
      this.spawnExplosion(ox, oy, '#a855f7', isUlt ? 105 : 64, 14);
    } else if (classId === 'swordmage') {
      // Thanh Ngọc Kiếm Tiên: Phi kiếm ngọc rơi từ bầu trời + Trận Bát Quái!
      const dropCount = isUlt ? 3 : isS1 ? 2 : 1;
      for (let k = 0; k < dropCount; k++) {
        this.projectiles.push({
          kind: 'jade_sword',
          x: ox + (k - 1) * 55 - 80,
          y: -60,
          startX: ox + (k - 1) * 55 - 80,
          startY: -60,
          targetX: ox + (k - 1) * 28,
          targetY: oy + 15,
          elapsed: 0,
          duration: 0.14,
          color: '#34d399',
          exploded: false,
        });
      }
      this.spawnExplosion(ox, oy, '#10b981', isUlt ? 105 : 65, 14);
    } else {
      // Hổ Diệm Cuồng Chiến: Sóng đấm hổ lửa nổ tung sân!
      this.spawnExplosion(ox, oy, '#ea580c', isUlt ? 135 : isS1 ? 98 : 78, isUlt ? 24 : 15);
      this.spawnSlashArc(ox, oy, isUlt ? 125 : 85, '#facc15', (hitIdx - 1) * 0.5);
    }
  }

  startHeroClassAnim(unit, classId, tier) {
    if (!unit) return;
    const cls = BOSS_CLASSES[classId] || BOSS_CLASSES.knight;
    const startPos = this.getUnitWorldPos(unit);
    const bossPos = this.getBossCenterPos();

    if (cls.attackStyle === 'ranged') {
      unit.anim = { type: 'ranged', elapsed: 0, duration: tier === 'ulti' ? 0.62 : 0.36 };
      const pCount = tier === 'ulti' ? 5 : tier === 'skill1' ? 4 : 3;
      for (let i = 0; i < pCount; i++) {
        this.projectiles.push({
          kind: classId === 'swordmage' ? 'jade_sword' : 'arrow',
          x: startPos.x + 30,
          y: startPos.y - 75 + (i - 1) * 20,
          startX: startPos.x + 30,
          startY: startPos.y - 75 + (i - 1) * 20,
          targetX: bossPos.x + (Math.random() - 0.5) * 65,
          targetY: bossPos.y + (i - 1) * 22,
          elapsed: -i * 0.035,
          duration: 0.2,
          color: cls.color,
          exploded: false,
        });
      }
    } else {
      // Sát thủ tốc biến vòng ra sau Boss khi dùng Chiêu 1 hoặc Ulti!
      const isBlinkBehind = classId === 'assassin' && (tier === 'skill1' || tier === 'ulti');
      const strikeX = isBlinkBehind ? bossPos.x + this.width * 0.11 : bossPos.x - this.width * 0.13;
      const strikeY = bossPos.y + this.height * 0.07;

      this.spawnAfterimages(unit, startPos.x, startPos.y, strikeX, strikeY, cls.color, tier === 'ulti' ? 5 : 3);
      unit.anim = {
        type: 'melee_dash',
        elapsed: 0,
        duration: tier === 'ulti' ? 0.68 : 0.42,
        strikeX,
        strikeY,
        flipDuringStrike: isBlinkBehind,
      };
    }
  }

  playBossDefeated() {
    this.bossState.isDefeated = true;
    const bossPos = this.getBossCenterPos();
    this.triggerShake(20, 0.7);
    this.screenFlashColor = '#fde047';
    this.screenFlashAlpha = 0.55;
    for (let i = 0; i < 6; i++) {
      this.scheduledHits.push({
        delay: i * 0.11,
        fn: () => {
          this.spawnExplosion(
            bossPos.x + (Math.random() - 0.5) * 180,
            bossPos.y + (Math.random() - 0.5) * 140,
            i % 2 === 0 ? '#fde047' : '#f97316',
            125,
            24
          );
        },
      });
    }
  }

  // ===== HELPERS =====
  findUnitForEvent(ev, isMine) {
    if (isMine) return this.squad[0] || null;
    const remote = this.squad.find((u) => u.playerId && u.playerId === ev.playerId);
    return remote || this.squad[0] || null;
  }

  spawnAfterimages(unit, x0, y0, x1, y1, tintColor, count = 3) {
    for (let i = 0; i < count; i++) {
      const f = (i + 1) / (count + 1);
      this.afterimages.push({
        spriteKey: unit.classId,
        x: x0 + (x1 - x0) * f,
        y: y0 + (y1 - y0) * f,
        scale: unit.slot.scale,
        alpha: 0.55 * (1 - f * 0.35),
        life: 0.24 + i * 0.04,
        maxLife: 0.24 + i * 0.04,
        tintColor,
      });
    }
  }

  spawnSlashArc(x, y, radius, color, angleOffset = 0) {
    this.slashArcs.push({ x, y, radius, color, angleOffset, elapsed: 0, duration: 0.26 });
  }

  spawnExplosion(x, y, color, radius = 80, sparkCount = 15) {
    const sparks = [];
    for (let i = 0; i < sparkCount; i++) {
      const a = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 120 + Math.random() * 260;
      sparks.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 50, size: 2.4 + Math.random() * 4.2 });
    }
    this.explosions.push({ x, y, color, radius, sparks, elapsed: 0, duration: 0.4 });
  }

  addFloatingText(x, y, text, kind = 'normal', prefix = '') {
    this.floatingNumbers.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 90,
      vy: kind === 'crit' || kind === 'break' ? -225 : -155,
      text,
      prefix,
      kind,
      elapsed: 0,
      duration: kind === 'dodge' || kind === 'stun' ? 1.25 : 0.95,
    });
    if (this.floatingNumbers.length > 36) this.floatingNumbers.shift();
  }

  triggerBossHit(recoilPx = 12) {
    this.bossState.hitFlash = 1.0;
    this.bossState.recoilX = Math.max(this.bossState.recoilX, recoilPx);
    this.bossState.scalePulse = 0.06;
  }

  triggerShake(power = 10, duration = 0.24) {
    this.shakePower = Math.max(this.shakePower, power);
    this.shakeDuration = Math.max(duration, 0.1);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  bumpCombo(delta = 1) {
    this.comboCount += delta;
    this.comboResetTimer = 4.6;
    this.onComboChange?.(this.comboCount);
  }

  getBossFootPos() {
    return { x: this.width * 0.72, y: this.height * 0.74 };
  }

  getBossCenterPos() {
    const foot = this.getBossFootPos();
    return { x: foot.x, y: foot.y - this.height * 0.22 };
  }

  getUnitWorldPos(unit) {
    return { x: this.width * unit.slot.nx, y: this.height * unit.slot.ny };
  }

  getSquadCenterPos() {
    return { x: this.width * 0.26, y: this.height * 0.74 };
  }

  // ===== 60 FPS LOOP =====
  loop(nowMs) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this.loop(t));

    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.render();
      return;
    }

    const vfxStopped = this.skillVfx.update(rawDt);
    if (vfxStopped) {
      this.render();
      return;
    }

    this.elapsed += rawDt;
    this.update(rawDt);
    this.render();
  }

  update(dt) {
    if (this.dashCooldownLeft > 0) this.dashCooldownLeft = Math.max(0, this.dashCooldownLeft - dt);
    if (this.dodgeActiveTimer > 0) this.dodgeActiveTimer = Math.max(0, this.dodgeActiveTimer - dt);
    if (this.stunTimeLeft > 0) this.stunTimeLeft = Math.max(0, this.stunTimeLeft - dt);
    if (this.goldenBellTimer > 0) this.goldenBellTimer = Math.max(0, this.goldenBellTimer - dt);
    if (this.orbitSwordsTimer > 0) this.orbitSwordsTimer = Math.max(0, this.orbitSwordsTimer - dt);
    if (this.thunderDomainTimer > 0) this.thunderDomainTimer = Math.max(0, this.thunderDomainTimer - dt);

    if (this.comboCount > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) {
        this.comboCount = 0;
        this.onComboChange?.(0);
      }
    }

    if (this.autoAttackEnabled && this.bossFlags.status === 'active' && this.stunTimeLeft <= 0) {
      this.autoAttackTick -= dt;
      if (this.autoAttackTick <= 0) {
        this.autoAttackTick = 0.26;
        this.onRequestAction?.('auto_tick');
      }
    }

    for (let i = this.scheduledHits.length - 1; i >= 0; i--) {
      this.scheduledHits[i].delay -= dt;
      if (this.scheduledHits[i].delay <= 0) {
        const fn = this.scheduledHits[i].fn;
        this.scheduledHits.splice(i, 1);
        fn();
      }
    }

    if (this.bossState.hitFlash > 0) this.bossState.hitFlash = Math.max(0, this.bossState.hitFlash - dt / 0.12);
    if (this.bossState.recoilX > 0.1) this.bossState.recoilX *= Math.pow(0.001, dt);
    else this.bossState.recoilX = 0;
    if (this.bossState.roarTimer > 0) this.bossState.roarTimer = Math.max(0, this.bossState.roarTimer - dt);
    if (this.bossState.scalePulse > 0) this.bossState.scalePulse = Math.max(0, this.bossState.scalePulse - dt * 0.45);
    if (this.bossState.isDefeated) {
      this.bossState.defeatedAlpha = Math.max(0.08, this.bossState.defeatedAlpha - dt * 0.85);
    } else if (this.bossState.defeatedAlpha < 1) {
      this.bossState.defeatedAlpha = Math.min(1, this.bossState.defeatedAlpha + dt * 2.2);
    }

    if (this.activeAoe && !this.activeAoe.resolved) {
      this.activeAoe.elapsedMs += dt * 1000;
      if (this.activeAoe.elapsedMs >= this.activeAoe.telegraphMs) {
        this.resolveBossAoeImpact();
      }
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime <= 0) this.shakePower = 0;
    }
    if (this.screenFlashAlpha > 0) this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 1.7);

    for (const unit of this.squad) {
      if (unit.anim) {
        unit.anim.elapsed += dt;
        if (unit.anim.elapsed >= unit.anim.duration) unit.anim = null;
      }
    }

    for (const em of this.embers) {
      em.y += em.vy * dt;
      em.x += (em.vx + Math.sin(this.elapsed * 2.2 + em.phase) * 0.014) * dt;
      if (em.y < -0.05) {
        em.y = 1.04;
        em.x = Math.random();
      }
      if (em.x < -0.05) em.x = 1.05;
      if (em.x > 1.05) em.x = -0.05;
    }
    for (const m of this.mistBands) {
      m.x += m.speed * dt;
      if (m.x > 1.35) m.x = -0.35;
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      this.slashArcs[i].elapsed += dt;
      if (this.slashArcs[i].elapsed >= this.slashArcs[i].duration) this.slashArcs.splice(i, 1);
    }
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      this.lightningBolts[i].elapsed += dt;
      if (this.lightningBolts[i].elapsed >= this.lightningBolts[i].duration) this.lightningBolts.splice(i, 1);
    }
    for (let i = this.giantBeams.length - 1; i >= 0; i--) {
      this.giantBeams[i].elapsed += dt;
      if (this.giantBeams[i].elapsed >= this.giantBeams[i].duration) this.giantBeams.splice(i, 1);
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.elapsed += dt;
      if (p.elapsed < 0) continue;
      const t = clamp(p.elapsed / p.duration, 0, 1);
      p.x = p.startX + (p.targetX - p.startX) * t;
      p.y = p.startY + (p.targetY - p.startY) * t;
      if (t >= 1) {
        if (!p.exploded) {
          p.exploded = true;
          this.spawnExplosion(p.targetX, p.targetY, p.color, p.kind === 'boss_meteor' ? 92 : 48, 12);
        }
        this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.elapsed += dt;
      for (const s of ex.sparks) {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 420 * dt;
      }
      if (ex.elapsed >= ex.duration) this.explosions.splice(i, 1);
    }
    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      const fn = this.floatingNumbers[i];
      fn.elapsed += dt;
      fn.x += fn.vx * dt;
      fn.y += fn.vy * dt;
      fn.vy += 380 * dt;
      if (fn.elapsed >= fn.duration) this.floatingNumbers.splice(i, 1);
    }
  }

  // ===== RENDER =====
  render() {
    const ctx = this.ctx;
    if (!ctx) return;

    const W = this.width;
    const H = this.height;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const vfxShake = this.skillVfx.getShakeOffset();
    let sx = vfxShake.x;
    let sy = vfxShake.y;
    if (this.shakeTime > 0 && this.shakePower > 0) {
      const decay = this.shakeTime / Math.max(0.01, this.shakeDuration);
      sx += (Math.random() - 0.5) * 2 * this.shakePower * decay;
      sy += (Math.random() - 0.5) * 2 * this.shakePower * decay;
    }
    const camZoom = this.skillVfx.cameraZoom || 1.0;
    if (camZoom > 1.001 || sx !== 0 || sy !== 0) {
      ctx.translate(W * 0.5 + sx, H * 0.5 + sy);
      ctx.scale(camZoom, camZoom);
      ctx.translate(-W * 0.5, -H * 0.5);
    }

    this.drawBackground(ctx, W, H);
    this.drawAtmosphericMist(ctx, W, H);
    this.skillVfx.renderUnderlay(ctx, W, H);
    this.drawBossRuneCircle(ctx);
    this.drawAoeTelegraph(ctx);

    this.drawAfterimages(ctx);
    this.drawBoss(ctx);
    this.drawHeroSquad(ctx);

    this.skillVfx.renderOverlay(ctx, W, H);
    this.drawGiantBeams(ctx);
    this.drawLightningBolts(ctx);
    this.drawSlashArcs(ctx);
    this.drawProjectiles(ctx);
    this.drawExplosions(ctx);
    this.drawEmbers(ctx, W, H);
    this.drawFloatingNumbers(ctx);

    if (this.screenFlashAlpha > 0.005) {
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillRect(-30, -30, W + 60, H + 60);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  drawBackground(ctx, W, H) {
    const bg = this.images.bg;
    if (bg && bg.complete && bg.naturalWidth > 0) {
      const imgAspect = bg.naturalWidth / bg.naturalHeight;
      const viewAspect = W / H;
      let drawW = W;
      let drawH = H;
      let ox = 0;
      let oy = 0;
      if (viewAspect > imgAspect) {
        drawW = W;
        drawH = W / imgAspect;
        oy = (H - drawH) * 0.58;
      } else {
        drawH = H;
        drawW = H * imgAspect;
        ox = (W - drawW) * 0.5;
      }
      ctx.drawImage(bg, ox, oy, drawW, drawH);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#1c0805');
      g.addColorStop(0.5, '#3b1008');
      g.addColorStop(1, '#120504');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    const pulse = 0.08 + Math.sin(this.elapsed * 2.1) * 0.032;
    const lavaGlow = ctx.createRadialGradient(W * 0.55, H * 0.62, 40, W * 0.55, H * 0.62, W * 0.65);
    lavaGlow.addColorStop(0, `rgba(251, 146, 60, ${pulse.toFixed(3)})`);
    lavaGlow.addColorStop(0.6, 'rgba(185, 28, 28, 0.06)');
    lavaGlow.addColorStop(1, 'rgba(8, 3, 2, 0.36)');
    ctx.fillStyle = lavaGlow;
    ctx.fillRect(0, 0, W, H);
  }

  drawAtmosphericMist(ctx, W, H) {
    ctx.save();
    for (const m of this.mistBands) {
      const cx = m.x * W;
      const cy = m.y * H;
      const r = m.radius * W;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      grad.addColorStop(0, `rgba(239, 68, 68, ${m.alpha})`);
      grad.addColorStop(0.55, `rgba(249, 115, 22, ${(m.alpha * 0.55).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.45, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawBossRuneCircle(ctx) {
    const foot = this.getBossFootPos();
    const rx = Math.min(this.width * 0.21, 240);
    const isBroken = this.bossFlags.isBroken;
    drawMagicRuneCircle25D(ctx, foot.x, foot.y + 4, rx, this.elapsed, isBroken ? 2 : 3, '#ef4444');
  }

  drawAoeTelegraph(ctx) {
    if (!this.activeAoe || this.activeAoe.resolved) return;
    const prog = clamp(this.activeAoe.elapsedMs / Math.max(1, this.activeAoe.telegraphMs), 0, 1);
    const center = this.getSquadCenterPos();
    const rx = Math.min(this.width * 0.22, 245);

    ctx.save();
    ctx.translate(center.x, center.y + 10);
    ctx.scale(1, 0.36);

    const pulse = 0.25 + Math.sin(this.elapsed * 14) * 0.1;
    ctx.fillStyle = this.activeAoe.dodged
      ? 'rgba(52, 211, 153, 0.24)'
      : `rgba(239, 68, 68, ${(pulse + prog * 0.25).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = this.activeAoe.dodged ? '#6ee7b7' : '#fca5a5';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = this.activeAoe.dodged ? '#34d399' : '#fde047';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, rx * Math.max(0.08, prog), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (!this.activeAoe.dodged) {
      ctx.save();
      ctx.font = '900 17px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 5;
      const msg = '⚠️ BẤM [SPACE] ĐỂ NÉ HOÀN HẢO!';
      ctx.strokeText(msg, center.x, center.y - 175);
      ctx.fillText(msg, center.x, center.y - 175);
      ctx.restore();
    }
  }

  drawBoss(ctx) {
    const foot = this.getBossFootPos();
    const img = this.images.boss;
    const isBroken = this.bossFlags.isBroken;
    const t = this.elapsed;

    const breatheY = 1 + Math.sin(t * 2.7) * 0.026;
    const breatheX = 1 - Math.sin(t * 2.7) * 0.014;
    const roarBoost = this.bossState.roarTimer > 0 ? 1 + Math.sin(this.bossState.roarTimer * 8) * 0.075 : 1;
    const brokenCrouch = isBroken ? 0.94 : 1.0;
    const pulseBoost = 1 + this.bossState.scalePulse;

    const targetH = clamp(this.height * 0.62, 260, 520);
    const aspect = img && img.complete && img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : 1.31;
    const drawH = targetH;
    const drawW = drawH * aspect;

    const jitterX = isBroken ? Math.sin(t * 36) * 2.5 : 0;
    const bx = foot.x + this.bossState.recoilX + jitterX;
    const by = foot.y;

    ctx.save();
    ctx.globalAlpha = this.bossState.defeatedAlpha;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.beginPath();
    ctx.ellipse(bx, by + 6, drawW * 0.32, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(bx, by);
    ctx.rotate(this.bossState.recoilX * 0.004);
    ctx.scale(breatheX * roarBoost * pulseBoost, breatheY * roarBoost * brokenCrouch * pulseBoost);

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.92, drawW, drawH);
      if (this.bossState.hitFlash > 0.02) {
        this.drawTintedSprite(
          ctx,
          img,
          -drawW * 0.5,
          -drawH * 0.92,
          drawW,
          drawH,
          this.bossState.hitFlash > 0.55 ? '#ffffff' : '#fb923c',
          this.bossState.hitFlash * 0.72
        );
      }
    } else {
      const grad = ctx.createRadialGradient(0, -drawH * 0.5, 20, 0, -drawH * 0.5, drawH * 0.45);
      grad.addColorStop(0, '#f97316');
      grad.addColorStop(1, '#450a0a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -drawH * 0.45, drawH * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isBroken && !this.bossState.isDefeated) {
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.75;
      for (let i = 0; i < 3; i++) {
        const a = t * 4 + i * 2.1;
        const px = Math.cos(a) * drawW * 0.26;
        const py = -drawH * 0.45 + Math.sin(a * 1.4) * drawH * 0.22;
        ctx.beginPath();
        ctx.moveTo(px - 18, py - 12);
        ctx.lineTo(px, py + 4);
        ctx.lineTo(px + 20, py - 8);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawHeroSquad(ctx) {
    const sorted = [...this.squad].sort((a, b) => a.slot.ny - b.slot.ny);
    for (const unit of sorted) {
      this.drawSingleHero(ctx, unit);
    }
  }

  drawSingleHero(ctx, unit) {
    const cls = BOSS_CLASSES[unit.classId] || BOSS_CLASSES.knight;
    const base = this.getUnitWorldPos(unit);
    let x = base.x;
    let y = base.y;
    let extraScaleX = 1;
    let extraScaleY = 1;
    let rot = 0;
    let flipX = 1;

    if (unit.anim) {
      const a = unit.anim;
      const p = clamp(a.elapsed / Math.max(0.01, a.duration), 0, 1);
      if (a.type === 'melee_dash') {
        if (p < 0.14) {
          const k = p / 0.14;
          extraScaleY = 1 - k * 0.12;
          extraScaleX = 1 + k * 0.1;
          x -= k * 14;
        } else if (p < 0.36) {
          const k = easeOutCubic((p - 0.14) / 0.22);
          x = base.x + (a.strikeX - base.x) * k;
          y = base.y + (a.strikeY - base.y) * k;
          rot = 0.14 * k;
          if (a.flipDuringStrike && k > 0.7) flipX = -1;
        } else if (p < 0.56) {
          x = a.strikeX;
          y = a.strikeY;
          if (a.flipDuringStrike) flipX = -1;
          rot = -0.08 + ((p - 0.36) / 0.2) * 0.26;
          extraScaleX = 1.08;
          extraScaleY = 1.06;
        } else {
          const k = easeInOutQuad((p - 0.56) / 0.44);
          x = a.strikeX + (base.x - a.strikeX) * k;
          y = a.strikeY + (base.y - a.strikeY) * k;
          rot = -0.06 * (1 - k);
        }
      } else if (a.type === 'ranged') {
        const recoil = Math.sin(p * Math.PI);
        x -= recoil * 18;
        extraScaleX = 1 + recoil * 0.06;
        rot = -recoil * 0.07;
      } else if (a.type === 'dodge') {
        const wave = Math.sin(p * Math.PI);
        x -= wave * this.width * 0.085;
        y -= wave * 18;
        rot = -wave * 0.18;
      }
    }

    const t = this.elapsed;
    const breatheY = 1 + Math.sin(t * 3.3 + unit.phase) * 0.025;
    const breatheX = 1 - Math.sin(t * 3.3 + unit.phase) * 0.012;
    const hoverY = Math.sin(t * 2.2 + unit.phase) * 3.5;

    const baseH = clamp(this.height * 0.32, 138, 270) * unit.slot.scale;
    const img = this.images[unit.classId];
    const aspect = img && img.complete && img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : 0.78;
    const drawH = baseH;
    const drawW = drawH * aspect;

    ctx.save();

    const vl = unit.visualLoadout || {};
    const runeTier =
      typeof vl.runeTier === 'number'
        ? vl.runeTier
        : unit.auraTier === 'MYTHIC_6'
        ? 3
        : unit.auraTier === 'SSR'
        ? 2
        : unit.auraTier === 'SR'
        ? 1
        : 0;
    const backTier =
      typeof vl.backTier === 'number'
        ? vl.backTier
        : unit.auraTier === 'MYTHIC_6'
        ? 3
        : unit.auraTier === 'SSR'
        ? 2
        : unit.auraTier === 'SR'
        ? 1
        : 0;
    const orbitArt = vl.orbitArtifact || null;
    const orbitArtImg = orbitArt?.icon ? this.getCachedArtifactImage(orbitArt.icon) : null;
    const ringR = drawW * (unit.isLocal ? (runeTier >= 3 ? 0.64 : 0.56) : 0.44);

    // 1. TRẬN PHÁP 2.5D ĐA TẦNG (2 vòng hoa văn cổ ngữ xoay ngược chiều — bỏ hẳn vòng nét đứt!)
    drawMagicRuneCircle25D(ctx, x, y, ringR, t + unit.phase * 0.25, runeTier, cls.color);

    // 2. LỚP SAU LƯNG: CÁNH NĂNG LƯỢNG / PHÁP LUÂN / VÒNG THÁI CỰC (6/6 SSR)
    drawHeroBackWingsAndHalo(ctx, x, y, drawW, drawH, t + unit.phase * 0.2, backTier);

    // 3. PHÁP BẢO BAY QUỸ ĐẠO 2.5D (NỬA VÒNG PHÍA SAU NHÂN VẬT)
    if (orbitArt) {
      drawOrbitingArtifact25D(ctx, x, y, drawW, drawH, t + unit.phase, orbitArtImg, orbitArt, 'back');
    }

    // Bóng tiếp đất
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.beginPath();
    ctx.ellipse(x, y + 4, drawW * 0.34, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3 Kiếm Tiên Hộ Thân (Bộ 5 6 món — 10s sau Ulti!)
    if (unit.isLocal && this.orbitSwordsTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const a = t * 4.5 + (i * Math.PI * 2) / 3;
        const sx = x + Math.cos(a) * drawW * 0.62;
        const sy = y - drawH * 0.55 + Math.sin(a) * 32;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(0.12);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(-12, -5);
        ctx.lineTo(-20, 0);
        ctx.lineTo(-12, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Vòng Lôi Vực quanh người (Bộ 2 6 món — 6s!)
    if (unit.isLocal && this.thunderDomainTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y - drawH * 0.48, drawH * 0.54 + Math.sin(t * 16) * 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Chuông Vàng Tiên Đế bảo hộ khi chặn AoE Boss!
    if (unit.isLocal && this.goldenBellTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bellAlpha = Math.min(1, this.goldenBellTimer);
      ctx.globalAlpha = bellAlpha * 0.85;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(x, y - drawH * 0.48, drawH * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 4 Thanh phi kiếm hộ thân xoay quanh Thanh Ngọc Kiếm Tiên
    if (unit.classId === 'swordmage') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const a = t * 2.2 + (i * Math.PI) / 2;
        const sx = x + Math.cos(a) * drawW * 0.48;
        const sy = y - drawH * 0.55 + Math.sin(a) * 26;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(-0.35 + Math.sin(t * 3 + i) * 0.15);
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.moveTo(16, 0);
        ctx.lineTo(-10, -4);
        ctx.lineTo(-16, 0);
        ctx.lineTo(-10, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Khiên năng lượng khi Né đòn
    if (this.dodgeActiveTimer > 0 && unit.isLocal) {
      ctx.save();
      ctx.strokeStyle = '#6ee7b7';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(x, y - drawH * 0.48, drawH * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.translate(x, y + hoverY);
    ctx.rotate(rot);
    ctx.scale(breatheX * extraScaleX * flipX, breatheY * extraScaleY);

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.96, drawW, drawH);
    } else {
      ctx.fillStyle = cls.color;
      ctx.beginPath();
      ctx.arc(0, -drawH * 0.5, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '32px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cls.icon, 0, -drawH * 0.46);
    }

    // 4. PHÁT QUANG TRỰC TIẾP TRÊN VŨ KHÍ ĐANG CẦM (SR: tím / SSR: lửa vàng + sét thần)
    if (vl.weaponRarity === 'SR' || vl.weaponRarity === 'SSR') {
      drawWeaponGlowFX(
        ctx,
        -drawW * 0.5,
        -drawH * 0.96,
        drawW,
        drawH,
        t + unit.phase,
        unit.classId,
        vl.weaponRarity,
        vl.weaponEnhance || 0
      );
    }

    ctx.restore();

    // 5. PHÁP BẢO BAY QUỸ ĐẠO 2.5D (NỬA VÒNG PHÍA TRƯỚC NHÂN VẬT)
    if (orbitArt) {
      drawOrbitingArtifact25D(ctx, x, y, drawW, drawH, t + unit.phase, orbitArtImg, orbitArt, 'front');
    }

    // Nhãn tên + Class trên đầu
    ctx.save();
    const labelY = y - drawH - 12;
    const tagText = unit.isLocal ? `★ ${unit.name}` : `${cls.icon} ${unit.name}`;
    ctx.font = unit.isLocal
      ? '800 13px "Be Vietnam Pro", sans-serif'
      : '700 11px "Be Vietnam Pro", sans-serif';
    const textW = ctx.measureText(tagText).width;
    const pillW = textW + 18;
    const pillH = unit.isLocal ? 21 : 18;

    ctx.fillStyle = unit.isLocal ? 'rgba(120, 53, 15, 0.88)' : 'rgba(15, 23, 42, 0.74)';
    ctx.strokeStyle =
      unit.auraTier === 'MYTHIC_6' || unit.auraTier === 'SSR'
        ? '#fde047'
        : unit.auraTier === 'SR'
        ? '#c084fc'
        : unit.isLocal
        ? cls.accent
        : 'rgba(255,255,255,0.24)';
    ctx.lineWidth = unit.isLocal ? 1.5 : 1;
    ctx.beginPath();
    ctx.roundRect(x - pillW / 2, labelY - pillH / 2, pillW, pillH, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = unit.isLocal ? '#fef08a' : '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, x, labelY + 0.5);
    ctx.restore();
  }

  drawTintedSprite(ctx, img, dx, dy, dw, dh, color, alpha) {
    const tw = Math.max(32, Math.min(320, Math.round(dw * 0.6)));
    const th = Math.max(32, Math.min(320, Math.round(dh * 0.6)));
    if (this.tintCanvas.width !== tw || this.tintCanvas.height !== th) {
      this.tintCanvas.width = tw;
      this.tintCanvas.height = th;
    }
    const tctx = this.tintCtx;
    tctx.clearRect(0, 0, tw, th);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(img, 0, 0, tw, th);
    tctx.globalCompositeOperation = 'source-atop';
    tctx.fillStyle = color;
    tctx.fillRect(0, 0, tw, th);
    tctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(this.tintCanvas, dx, dy, dw, dh);
    ctx.restore();
  }

  drawAfterimages(ctx) {
    for (const af of this.afterimages) {
      const img = this.images[af.spriteKey];
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      const p = clamp(af.life / af.maxLife, 0, 1);
      const baseH = clamp(this.height * 0.32, 138, 270) * af.scale;
      const drawW = baseH * (img.naturalWidth / img.naturalHeight);
      this.drawTintedSprite(ctx, img, af.x - drawW * 0.5, af.y - baseH * 0.96, drawW, baseH, af.tintColor, af.alpha * p);
    }
  }

  drawGiantBeams(ctx) {
    for (const b of this.giantBeams) {
      const p = clamp(b.elapsed / b.duration, 0, 1);
      const alpha = 1 - p;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;

      if (b.kind === 'giant_sword') {
        // Cự Kiếm Hỏa Long giáng từ đỉnh trời cắm thẳng xuống Boss
        const dropY = b.y - (1 - easeOutCubic(Math.min(1, p * 2.5))) * 340;
        const grad = ctx.createLinearGradient(b.x, dropY - 280, b.x, dropY + 40);
        grad.addColorStop(0, 'rgba(249, 115, 22, 0)');
        grad.addColorStop(0.5, b.color);
        grad.addColorStop(1, '#ffffff');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(b.x - 28, dropY - 280);
        ctx.lineTo(b.x + 28, dropY - 280);
        ctx.lineTo(b.x + 14, dropY);
        ctx.lineTo(b.x, dropY + 42);
        ctx.lineTo(b.x - 14, dropY);
        ctx.closePath();
        ctx.fill();
      } else {
        // Xích Long Thương đâm xuyên chéo đỏ-vàng rực rỡ
        ctx.translate(b.x, b.y);
        ctx.rotate(-0.22);
        const grad = ctx.createLinearGradient(-220, 0, 160, 0);
        grad.addColorStop(0, 'rgba(239,68,68,0)');
        grad.addColorStop(0.5, b.color);
        grad.addColorStop(1, '#fef08a');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-220, 0);
        ctx.lineTo(100, -24 * (1 - p * 0.4));
        ctx.lineTo(180, 0);
        ctx.lineTo(100, 24 * (1 - p * 0.4));
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawLightningBolts(ctx) {
    for (const lb of this.lightningBolts) {
      const p = clamp(lb.elapsed / lb.duration, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = lb.color;
      ctx.lineWidth = lb.width;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(lb.x, lb.topY);
      const segs = 7;
      for (let i = 1; i < segs; i++) {
        const y = lb.topY + ((lb.bottomY - lb.topY) * i) / segs;
        const jx = lb.x + ((i % 2 === 0 ? 1 : -1) * (16 + Math.sin(this.elapsed * 40 + i) * 12));
        ctx.lineTo(jx, y);
      }
      ctx.lineTo(lb.x, lb.bottomY);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, lb.width * 0.42);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawSlashArcs(ctx) {
    for (const s of this.slashArcs) {
      const p = clamp(s.elapsed / s.duration, 0, 1);
      const alpha = 1 - p;
      const r = s.radius * (0.72 + p * 0.55);

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angleOffset);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;

      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(2, 22 * (1 - p));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, 8 * (1 - p));
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawProjectiles(ctx) {
    for (const p of this.projectiles) {
      if (p.elapsed < 0) continue;
      const angle = Math.atan2(p.targetY - p.startY, p.targetX - p.startX);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.globalCompositeOperation = 'lighter';

      if (p.kind === 'boss_meteor') {
        const tail = ctx.createLinearGradient(-120, 0, 20, 0);
        tail.addColorStop(0, 'rgba(239, 68, 68, 0)');
        tail.addColorStop(0.55, 'rgba(249, 115, 22, 0.78)');
        tail.addColorStop(1, '#fef08a');
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(-120, 0);
        ctx.lineTo(14, -22);
        ctx.lineTo(28, 0);
        ctx.lineTo(14, 22);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(10, 0, 12, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'jade_sword') {
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.moveTo(36, 0);
        ctx.lineTo(-22, -7);
        ctx.lineTo(-34, 0);
        ctx.lineTo(-22, 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ecfdf5';
        ctx.fillRect(-16, -2.5, 42, 5);
      } else {
        const grad = ctx.createLinearGradient(-64, 0, 24, 0);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
        grad.addColorStop(0.6, p.color);
        grad.addColorStop(1, '#ffffff');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-64, 0);
        ctx.lineTo(24, 0);
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(28, 0);
        ctx.lineTo(12, -7);
        ctx.lineTo(16, 0);
        ctx.lineTo(12, 7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawExplosions(ctx) {
    for (const ex of this.explosions) {
      const p = clamp(ex.elapsed / ex.duration, 0, 1);
      const alpha = 1 - p;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = ex.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = Math.max(2, 10 * alpha);
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, ex.radius * (0.25 + p * 0.95), 0, Math.PI * 2);
      ctx.stroke();

      const core = ctx.createRadialGradient(ex.x, ex.y, 2, ex.x, ex.y, ex.radius * (0.4 + p * 0.5));
      core.addColorStop(0, `rgba(255, 255, 240, ${(alpha * 0.85).toFixed(3)})`);
      core.addColorStop(0.45, ex.color);
      core.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = alpha * 0.72;
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, ex.radius * (0.4 + p * 0.5), 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fef08a';
      for (const s of ex.sparks) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawEmbers(ctx, W, H) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const em of this.embers) {
      const flicker = 0.55 + Math.sin(this.elapsed * 6 + em.phase) * 0.45;
      ctx.globalAlpha = em.alpha * flicker;
      ctx.fillStyle = em.hue;
      ctx.beginPath();
      ctx.arc(em.x * W, em.y * H, em.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawFloatingNumbers(ctx) {
    for (const fn of this.floatingNumbers) {
      const p = clamp(fn.elapsed / fn.duration, 0, 1);
      const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      const popScale =
        fn.kind === 'supercrit'
          ? p < 0.18
            ? 2.05 - (p / 0.18) * 0.85
            : 1.15
          : fn.kind === 'crit' || fn.kind === 'break' || fn.kind === 'ult'
          ? p < 0.16
            ? 1.65 - (p / 0.16) * 0.65
            : 1.0
          : p < 0.12
          ? 1.25 - (p / 0.12) * 0.25
          : 1.0;

      ctx.save();
      ctx.translate(fn.x, fn.y);
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      if (fn.prefix) {
        ctx.font = '800 12px "Be Vietnam Pro", sans-serif';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 3.5;
        ctx.strokeText(fn.prefix, 0, -20);
        ctx.fillStyle = '#fed7aa';
        ctx.fillText(fn.prefix, 0, -20);
      }

      let fontSize = 23;
      let fill = '#fffbeb';
      let stroke = '#1c0a00';
      if (fn.kind === 'supercrit') {
        fontSize = 42;
        fill = '#ff3b30';
        stroke = '#fef08a';
      } else if (fn.kind === 'crit') {
        fontSize = 33;
        fill = '#fde047';
        stroke = '#991b1b';
      } else if (fn.kind === 'break') {
        fontSize = 35;
        fill = '#ffedd5';
        stroke = '#b91c1c';
      } else if (fn.kind === 'ult') {
        fontSize = 29;
        fill = '#fb923c';
        stroke = '#7f1d1d';
      } else if (fn.kind === 'ally') {
        fontSize = 18;
        fill = '#fed7aa';
        stroke = '#1e1b4b';
      } else if (fn.kind === 'dodge') {
        fontSize = 22;
        fill = '#6ee7b7';
        stroke = '#064e3b';
      } else if (fn.kind === 'stun') {
        fontSize = 23;
        fill = '#fecaca';
        stroke = '#7f1d1d';
      }

      ctx.font = `900 ${fontSize}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = fontSize >= 29 ? 7 : 5;
      ctx.strokeText(fn.text, 0, 0);
      ctx.fillStyle = fill;
      ctx.fillText(fn.text, 0, 0);
      ctx.restore();
    }
  }

  dispose() {
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.onResizeBound) window.removeEventListener('resize', this.onResizeBound);
    if (this.onKeyDownBound) window.removeEventListener('keydown', this.onKeyDownBound);
    if (this.onCanvasClickBound) this.canvas?.removeEventListener('pointerdown', this.onCanvasClickBound);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.hostEl) this.hostEl.innerHTML = '';
    this.canvas = null;
    this.ctx = null;
  }
}
