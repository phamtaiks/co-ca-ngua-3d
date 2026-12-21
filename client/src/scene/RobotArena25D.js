import { CYBER_TACTICAL_SKILLS } from '../../../shared/robotCampaign.js';

const MAX_PARTICLES = 250;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function randRange(a, b) {
  return a + Math.random() * (b - a);
}

function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Sân Khấu Chiến Đấu Cyber-Mecha 2.5D 60 FPS:
 * - Hỗ trợ đủ 60 Ải (Ải thường, Mini-Boss có Giáp Năng Lượng, Tinh Anh có Drone hồi máu, 6 Đại Boss Ải 10 có 2 Pha HP).
 * - 3 Chiến Cơ có Đánh Thường + Kỹ Năng Chủ Động riêng khi đầy 100% Năng Lượng + Nội tại Lv.10/25/50.
 * - 5 Kỹ Năng Chiến Thuật Chỉ Huy (Khiên Aegis, Laser Quỹ Đạo, Xung EMP ngắt tụ lực, Quá Tải, Sửa Chữa Nano giải độc).
 */
export class RobotArena25D {
  constructor(canvasEl, options = {}) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.stageCfg = options.stageCfg || options.zone;
    this.squadUnits = options.squadUnits || [];
    this.reactorSpeedPct = Number(options.reactorSpeedPct) || 0;
    this.empPowerPct = Number(options.empPowerPct) || 0;
    this.onHudTick = options.onHudTick || null;
    this.onBattleEnd = options.onBattleEnd || null;
    this.onSfx = options.onSfx || null;

    this.width = 1280;
    this.height = 720;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.running = false;
    this.finished = false;
    this.endDelayTimer = 0;
    this.pendingResult = null;
    this.rafId = null;
    this.lastTime = 0;
    this.elapsed = 0;
    this.hudTimer = 0;

    this.speedMult = options.speedMult === 2 ? 2 : 1;
    this.autoSkills = options.autoSkills !== false;

    // Tài nguyên Lò Phản Ứng (0 - 100%)
    this.reactor = 48;
    this.skillCooldowns = {
      aegis_shield: 0,
      orbital_laser: 0,
      emp_pulse: 0,
      overdrive: 0,
      nano_repair: 0,
    };

    // Trạng thái chiến thuật toàn sân
    this.aegisShieldTimer = 0;
    this.overdriveTimer = 0;
    this.empStunTimer = 0;
    this.orbitalLockTimer = 0;
    this.orbitalBeamTimer = 0;
    this.nanoWaveTimer = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.screenFlash = 0;
    this.screenFlashColor = '#38bdf8';
    this.bannerText = '';
    this.bannerColor = '#f87171';
    this.bannerTimer = 0;

    this.images = {
      bg: null,
      aegis: null,
      valkyrie: null,
      striker: null,
      boss: null,
    };

    // 3 Chiến Cơ phe ta
    const layoutSlots = [
      { id: 'aegis', nx: 0.27, ny: 0.60, scale: 1.04, phase: 0.2 },
      { id: 'valkyrie', nx: 0.14, ny: 0.44, scale: 0.96, phase: 1.8 },
      { id: 'striker', nx: 0.21, ny: 0.75, scale: 0.98, phase: 3.1 },
    ];
    this.allies = layoutSlots.map((slot) => {
      const u = this.squadUnits.find((x) => x.id === slot.id) || {
        id: slot.id,
        name: slot.id.toUpperCase(),
        level: 1,
        hp: 4000,
        atk: 650,
        def: 260,
        critRate: 20,
        aspd: 1.15,
        armorPen: 0,
        color: '#38bdf8',
      };
      return {
        ...u,
        nx: slot.nx,
        ny: slot.ny,
        scale: slot.scale,
        phase: slot.phase,
        maxHp: Math.max(1000, Number(u.hp) || 4000),
        hp: Math.max(1000, Number(u.hp) || 4000),
        energy: 35,
        alive: true,
        atkCd: randRange(0.25, 0.8),
        hitFlash: 0,
        recoilX: 0,
        reflectTimer: 0, // Khiên phản đòn của Aegis
        poisonTimer: 0, // Độc Axit từ Viper-MK4
        radiationTimer: 0, // Phóng Xạ giảm Thủ từ Hyperion-Nuke
        stunTimer: 0, // Tê Liệt ngắn từ Trống Sét Raijin
        dotTick: 0,
        dashProgress: 0,
        dashActive: false,
        dashHitsLeft: 0,
        afterimages: [],
      };
    });

    // Khởi tạo Boss / Đội hình địch theo ải (1..10)
    const bossMaxHp = Math.max(10000, Number(this.stageCfg?.bossHp) || 20000);
    const shieldMax = Math.max(0, Number(this.stageCfg?.shieldMax) || 0);
    const bossId = this.stageCfg?.bossId || 'viper_mk4';

    // 6 Pháo Phễu Laser cho Seraph-Zero hoặc 2 Drone cho các Boss khác
    const droneCount =
      this.stageCfg?.isGrandBoss && bossId === 'seraph_zero'
        ? 6
        : this.stageCfg?.isElite
        ? 3
        : 2;
    const drones = [];
    for (let i = 0; i < droneCount; i++) {
      drones.push({
        angle: (i * Math.PI * 2) / droneCount,
        distX: droneCount === 6 ? 145 : 112,
        distY: droneCount === 6 ? 115 : i === 0 ? -92 : 85,
        cd: randRange(1.8, 3.2),
        isHealer: this.stageCfg?.isElite && i === 0,
      });
    }

    this.boss = {
      id: bossId,
      name: this.stageCfg?.bossName || 'MECHA BOSS',
      accent: this.stageCfg?.accent || '#ef4444',
      isGrandBoss: Boolean(this.stageCfg?.isGrandBoss),
      isMiniBoss: Boolean(this.stageCfg?.isMiniBoss),
      isElite: Boolean(this.stageCfg?.isElite),
      maxHp: bossMaxHp,
      hp: bossMaxHp,
      maxShield: shieldMax,
      shield: shieldMax,
      atk: Math.max(200, Number(this.stageCfg?.bossAtk) || 350),
      phase: 1,
      overheatMult: 1.0, // Hyperion Pha 2 +50% Công
      fortressShieldTimer: 0, // Kaiser-Aegis Khiên Pháo Đài giảm 60% ST
      weakMarkTimer: 0, // Đánh dấu Điểm Yếu từ Valkyrie (+25% ST nhận vào)
      nx: 0.78,
      ny: 0.55,
      hitFlash: 0,
      recoilX: 0,
      atkTimer: 2.0,
      actionCount: 0,
      isChargingSpecial: false,
      chargeTimer: 0,
      chargeDuration: 2.5,
      chargeLabel: '',
      drones,
    };

    this.projectiles = [];
    this.beams = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatTexts = [];
    this.bgEmbers = [];
    this.totalDamageDealt = 0;

    for (let i = 0; i < 34; i++) {
      this.bgEmbers.push({
        x: Math.random(),
        y: Math.random(),
        vy: randRange(0.025, 0.075),
        vx: randRange(-0.012, 0.012),
        size: randRange(1.5, 3.6),
        color: Math.random() > 0.45 ? '#38bdf8' : this.boss.accent,
        alpha: randRange(0.25, 0.72),
      });
    }

    this._onResize = () => this.resize();
    this.resizeObserver = new ResizeObserver(this._onResize);
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }
    window.addEventListener('resize', this._onResize);
    this.resize();
  }

  async start() {
    if (this.running) return;
    this.running = true;
    await this.loadAssets();
    if (!this.running) return;
    this.lastTime = performance.now();
    this.emitHud(true);
    const loop = (now) => {
      if (!this.running) return;
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(rawDt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  async loadAssets() {
    const bossSrc = this.stageCfg?.bossImage || '/images/robot_mode/mecha_boss.png';
    const [bg, aegis, valkyrie, striker, boss] = await Promise.all([
      loadImg('/images/robot_mode/robot_arena_bg.jpg'),
      loadImg('/images/robot_mode/mecha_aegis.png'),
      loadImg('/images/robot_mode/mecha_valkyrie.png'),
      loadImg('/images/robot_mode/mecha_striker.png'),
      loadImg(bossSrc),
    ]);
    this.images = { bg, aegis, valkyrie, striker, boss };
  }

  resize() {
    if (!this.canvas) return;
    const parent = this.canvas.parentElement;
    const w = Math.max(320, parent ? parent.clientWidth : window.innerWidth);
    const h = Math.max(260, parent ? parent.clientHeight : window.innerHeight - 56);
    this.width = w;
    this.height = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  setSpeed(mult) {
    this.speedMult = mult === 2 ? 2 : 1;
    this.emitHud(true);
  }

  setAutoSkills(enabled) {
    this.autoSkills = Boolean(enabled);
    this.emitHud(true);
  }

  showBanner(text, color = '#f87171', duration = 1.8) {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerTimer = duration;
  }

  getUnitPos(unit) {
    const hoverY = Math.sin(this.elapsed * 2.8 + unit.phase) * 7;
    let x = unit.nx * this.width + (unit.recoilX || 0);
    let y = unit.ny * this.height + hoverY;
    if (unit.dashActive) {
      const bx = this.boss.nx * this.width - this.width * 0.12;
      const by = this.boss.ny * this.height + 14;
      const t = unit.dashProgress;
      const ease = t < 0.5 ? t * 2 : (1 - t) * 2;
      const s = 1 - Math.pow(1 - ease, 2.3);
      x = x + (bx - x) * s;
      y = y + (by - y) * s;
    }
    return { x, y };
  }

  getBossPos() {
    const hoverY = Math.sin(this.elapsed * 1.9) * 8;
    const empJitter = this.empStunTimer > 0 ? Math.sin(this.elapsed * 42) * 3.5 : 0;
    return {
      x: this.boss.nx * this.width + (this.boss.recoilX || 0) + empJitter,
      y: this.boss.ny * this.height + hoverY,
    };
  }

  triggerShake(mag = 8, time = 0.25) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, time);
  }

  triggerFlash(color = '#38bdf8', alpha = 0.24) {
    this.screenFlashColor = color;
    this.screenFlash = Math.max(this.screenFlash, alpha);
  }

  spawnParticles(x, y, count, opts = {}) {
    const avail = MAX_PARTICLES - this.particles.length;
    const n = Math.min(count, Math.max(0, avail));
    for (let i = 0; i < n; i++) {
      const ang = opts.angle != null ? opts.angle + randRange(-0.8, 0.8) : randRange(0, Math.PI * 2);
      const spd = randRange(opts.minSpd ?? 70, opts.maxSpd ?? 260);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + (opts.vyBias ?? 0),
        size: randRange(opts.minSize ?? 2, opts.maxSize ?? 5.5),
        color: opts.color || '#38bdf8',
        life: 0,
        maxLife: randRange(opts.minLife ?? 0.25, opts.maxLife ?? 0.62),
        gravity: opts.gravity ?? 0,
        smoke: Boolean(opts.smoke),
      });
    }
  }

  spawnFloatText(x, y, text, color = '#ffffff', size = 20, bold = true) {
    this.floatTexts.push({
      x: x + randRange(-28, 28),
      y: y + randRange(-18, 12),
      vy: -64,
      text,
      color,
      size,
      bold,
      life: 0,
      maxLife: 0.95,
    });
    if (this.floatTexts.length > 34) {
      this.floatTexts.shift();
    }
  }

  /**
   * 5 KỸ NĂNG CHIẾN THUẬT CHỈ HUY (1: Khiên Aegis, 2: Laser Quỹ Đạo, 3: Xung EMP, 4: Quá Tải, 5: Sửa Chữa Nano)
   */
  triggerTacticalSkill(skillId) {
    if (this.finished) return false;
    const def = CYBER_TACTICAL_SKILLS.find((s) => s.id === skillId);
    if (!def) return false;
    if ((this.skillCooldowns[skillId] || 0) > 0) return false;
    if (this.reactor < def.reactorCost) return false;

    this.reactor = Math.max(0, this.reactor - def.reactorCost);
    this.skillCooldowns[skillId] = def.cooldownMs / 1000;
    const bossPos = this.getBossPos();
    const squadAtk = this.allies.reduce((s, a) => s + (a.alive ? a.atk : a.atk * 0.35), 0);
    const aegisUnit = this.allies.find((a) => a.id === 'aegis');
    const valkUnit = this.allies.find((a) => a.id === 'valkyrie');

    if (skillId === 'aegis_shield') {
      this.aegisShieldTimer = 4.2;
      this.triggerFlash('#38bdf8', 0.22);
      this.onSfx?.('shield');
      const healPct = (aegisUnit?.level || 1) >= 25 ? 0.14 : 0.06;
      for (const a of this.allies) {
        if (!a.alive) continue;
        const heal = Math.round(a.maxHp * healPct);
        a.hp = Math.min(a.maxHp, a.hp + heal);
        const pos = this.getUnitPos(a);
        this.spawnFloatText(pos.x, pos.y - 54, `🛡️ +${heal}`, '#38bdf8', 17);
        this.spawnParticles(pos.x, pos.y, 12, { color: '#38bdf8', minSpd: 40, maxSpd: 140 });
      }
      this.shockwaves.push({
        x: this.width * 0.25,
        y: this.height * 0.58,
        r: 20,
        maxR: Math.min(this.width, this.height) * 0.36,
        color: '#38bdf8',
        life: 0,
        maxLife: 0.5,
      });
    } else if (skillId === 'orbital_laser') {
      this.orbitalLockTimer = 0.4;
      this.orbitalBeamTimer = 1.25;
      this.triggerShake(15, 0.55);
      this.triggerFlash('#22d3ee', 0.32);
      this.onSfx?.('laser');
      const valkLv50Mult = (valkUnit?.level || 1) >= 50 ? 1.35 : 1.0;
      const dmg = Math.round(squadAtk * 3.2 * valkLv50Mult * (this.overdriveTimer > 0 ? 1.3 : 1));
      setTimeout(() => {
        if (!this.running || this.finished) return;
        this.applyDamageToBoss(dmg, true, 'LASER QUỸ ĐẠO!', { piercePct: 50, shieldMult: 1.8 });
        const bp = this.getBossPos();
        this.spawnParticles(bp.x, bp.y, 44, { color: '#22d3ee', minSpd: 120, maxSpd: 420, maxSize: 7 });
        this.spawnParticles(bp.x, bp.y, 24, { color: '#ffffff', minSpd: 90, maxSpd: 320, maxSize: 5 });
        this.shockwaves.push({
          x: bp.x,
          y: bp.y + 40,
          r: 18,
          maxR: 240,
          color: '#22d3ee',
          life: 0,
          maxLife: 0.55,
        });
      }, Math.round(300 / this.speedMult));
    } else if (skillId === 'emp_pulse') {
      const wasCharging = this.boss.isChargingSpecial;
      this.empStunTimer = wasCharging ? 4.0 : 3.0;
      this.boss.isChargingSpecial = false;
      this.boss.chargeTimer = 0;
      this.boss.fortressShieldTimer = Math.max(0, this.boss.fortressShieldTimer - 3);
      this.triggerShake(11, 0.38);
      this.triggerFlash('#c084fc', 0.28);
      this.onSfx?.('emp');
      const empMult = 1 + this.empPowerPct / 100;
      const dmg = Math.round(squadAtk * (wasCharging ? 2.15 : 1.45) * empMult);
      this.applyDamageToBoss(dmg, wasCharging, wasCharging ? '⚡ NGẮT CHIÊU EMP!' : 'XUNG EMP • TÊ LIỆT!');
      if (wasCharging) {
        this.showBanner('⚡ XUNG EMP NGẮT CHIÊU TỤ LỰC THÀNH CÔNG!', '#e879f9', 2.0);
      }
      this.shockwaves.push({
        x: this.width * 0.35,
        y: this.height * 0.56,
        r: 25,
        maxR: this.width * 0.78,
        color: '#c084fc',
        life: 0,
        maxLife: 0.6,
      });
      this.spawnParticles(bossPos.x, bossPos.y, 32, { color: '#c084fc', minSpd: 90, maxSpd: 310 });
    } else if (skillId === 'overdrive') {
      this.overdriveTimer = 6.0;
      this.triggerShake(7, 0.25);
      this.triggerFlash('#f97316', 0.26);
      this.onSfx?.('overdrive');
      for (const a of this.allies) {
        if (!a.alive) continue;
        a.energy = Math.min(100, a.energy + 35);
        const pos = this.getUnitPos(a);
        this.spawnFloatText(pos.x, pos.y - 62, 'QUÁ TẢI +45%!', '#fb923c', 18);
        this.spawnParticles(pos.x, pos.y, 18, { color: '#f97316', minSpd: 70, maxSpd: 210 });
      }
    } else if (skillId === 'nano_repair') {
      this.nanoWaveTimer = 1.4;
      this.triggerFlash('#34d399', 0.24);
      this.onSfx?.('shield');
      this.showBanner('💚 SỬA CHỮA NANO: +30% HP & GIẢI SẠCH ĐỘC / PHÓNG XẠ!', '#34d399', 1.7);
      for (const a of this.allies) {
        if (!a.alive) continue;
        const hadDebuff = a.poisonTimer > 0 || a.radiationTimer > 0 || a.stunTimer > 0;
        a.poisonTimer = 0;
        a.radiationTimer = 0;
        a.stunTimer = 0;
        const heal = Math.round(a.maxHp * 0.3);
        a.hp = Math.min(a.maxHp, a.hp + heal);
        const pos = this.getUnitPos(a);
        this.spawnFloatText(pos.x, pos.y - 58, hadDebuff ? `💚 GIẢI ĐỘC +${heal}` : `💚 +${heal}`, '#6ee7b7', 18);
        this.spawnParticles(pos.x, pos.y, 20, { color: '#34d399', minSpd: 50, maxSpd: 180 });
      }
    }

    this.emitHud(true);
    return true;
  }

  /**
   * Kỹ Năng Chủ Động Riêng của từng Chiến Cơ khi đầy 100% Năng Lượng cá nhân!
   */
  triggerMechaPersonalSkill(ally) {
    ally.energy = 0;
    const pos = this.getUnitPos(ally);
    const bp = this.getBossPos();
    const odMult = this.overdriveTimer > 0 ? 1.45 : 1.0;

    if (ally.id === 'aegis') {
      // Aegis-01: 4 Tên Lửa Vai Truy Đuổi + Khiên Phản Đòn 4s!
      ally.reflectTimer = 4.2;
      this.spawnFloatText(pos.x, pos.y - 68, '🛡️ TÊN LỬA + PHẢN ĐÒN!', '#38bdf8', 17);
      for (let m = 0; m < 4; m++) {
        const isCrit = Math.random() * 100 < ally.critRate + 10;
        const dmg = ally.atk * 0.72 * (isCrit ? 1.8 : 1.0) * odMult;
        this.projectiles.push({
          kind: 'missile',
          fromAlly: true,
          x: pos.x + 28,
          y: pos.y - 42 + m * 14,
          sx: pos.x + 28,
          sy: pos.y - 42 + m * 14,
          cx: (pos.x + bp.x) * 0.5,
          cy: Math.min(pos.y, bp.y) - randRange(110, 190),
          tx: bp.x + randRange(-40, 26),
          ty: bp.y + randRange(-48, 38),
          t: 0,
          dur: randRange(0.42, 0.62),
          dmg,
          isCrit,
          piercePct: ally.armorPen || 0,
          color: '#38bdf8',
        });
      }
      this.onSfx?.('missile');
    } else if (ally.id === 'valkyrie') {
      // Valkyrie-X: Railgun Xuyên Giáp + Đánh Dấu Điểm Yếu (+25% ST nhận vào 5s)!
      this.boss.weakMarkTimer = 5.2;
      const isCrit = Math.random() * 100 < ally.critRate + 25;
      const bonusVsShield = (ally.level || 1) >= 25 && (this.boss.shield > 0 || this.boss.fortressShieldTimer > 0) ? 1.25 : 1.0;
      const dmg = ally.atk * 2.45 * bonusVsShield * (isCrit ? 1.9 : 1.0) * odMult;
      this.beams.push({
        type: 'laser',
        x1: pos.x + 42,
        y1: pos.y - 16,
        x2: bp.x - 10,
        y2: bp.y - 10,
        color: '#fde047',
        width: 16,
        life: 0,
        maxLife: 0.36,
      });
      this.applyDamageToBoss(dmg, isCrit, '🎯 ĐIỂM YẾU +25%!', { piercePct: 60, shieldMult: 1.5 });
      this.spawnParticles(bp.x, bp.y, 26, { color: '#fde047', minSpd: 100, maxSpd: 300 });
      this.onSfx?.('beam');
    } else if (ally.id === 'striker') {
      // Striker-09: Lướt Song Kiếm Plasma 4 Hit Liên Hoàn + Hút +15% Lò Phản Ứng!
      ally.dashActive = true;
      ally.dashProgress = 0;
      ally.dashHitsLeft = 4;
      ally.dashStruck = false;
      this.reactor = Math.min(100, this.reactor + 15);
      this.spawnFloatText(pos.x, pos.y - 68, '⚔️ LIÊN TRẢM 4 HIT • +15% LÒ!', '#fb923c', 17);
    }
  }

  applyDamageToBoss(rawDmg, isCrit = false, labelPrefix = '', opts = {}) {
    if (this.finished) return;
    let dmg = Math.max(1, Number(rawDmg) || 1);

    // Đánh dấu điểm yếu từ Valkyrie (+25% ST nhận vào)
    if (this.boss.weakMarkTimer > 0) dmg *= 1.25;

    // Khiên Pháo Đài Kaiser-Aegis giảm 60% ST (bị xuyên một phần bởi piercePct)
    if (this.boss.fortressShieldTimer > 0) {
      const pierce = clamp((opts.piercePct || 0) / 100, 0, 0.8);
      const reduction = 0.6 * (1 - pierce);
      dmg *= 1 - reduction;
    }

    dmg = Math.max(1, Math.round(dmg));

    // Hấp thụ bởi thanh Giáp Năng Lượng trước (Mini-Boss Ải 5 & Đại Boss Ải 10)
    if (this.boss.shield > 0) {
      const shieldDmg = Math.round(dmg * (opts.shieldMult || 1.0));
      const absorbed = Math.min(this.boss.shield, shieldDmg);
      this.boss.shield = Math.max(0, this.boss.shield - absorbed);
      const spill = Math.max(0, dmg - absorbed);
      this.boss.hp = Math.max(0, this.boss.hp - spill);
      if (this.boss.shield === 0 && absorbed > 0) {
        const bp = this.getBossPos();
        this.spawnFloatText(bp.x, bp.y - 108, '💥 VỠ GIÁP NĂNG LƯỢNG!', '#fde047', 22, true);
        this.triggerShake(12, 0.35);
      }
    } else {
      this.boss.hp = Math.max(0, this.boss.hp - dmg);
    }

    this.boss.hitFlash = 0.14;
    this.boss.recoilX = isCrit ? 14 : 7;
    this.totalDamageDealt += dmg;

    // Striker Lv.25+ Cướp Năng Lượng khi Bạo Kích
    if (isCrit) {
      const striker = this.allies.find((a) => a.id === 'striker' && a.alive);
      if (striker && (striker.level || 1) >= 25) {
        this.reactor = Math.min(100, this.reactor + 2);
      }
    }

    const bp = this.getBossPos();
    const formatted = dmg.toLocaleString('vi-VN');
    if (labelPrefix) {
      this.spawnFloatText(bp.x, bp.y - 95, `${labelPrefix} -${formatted}`, '#fde047', 23, true);
    } else if (isCrit) {
      this.spawnFloatText(bp.x, bp.y - 72, `BẠO KÍCH! -${formatted}`, '#fb923c', 22, true);
      this.triggerShake(7, 0.18);
    } else {
      this.spawnFloatText(bp.x, bp.y - 54, `-${formatted}`, '#e0f2fe', 17, false);
    }

    // Chuyển Pha 2 khi Đại Boss Ải 10 tụt xuống <= 50% HP!
    if (this.boss.isGrandBoss && this.boss.phase === 1 && this.boss.hp > 0 && this.boss.hp <= this.boss.maxHp * 0.5) {
      this.triggerBossPhase2();
    }

    if (this.boss.hp <= 0 && !this.finished) {
      this.finished = true;
      this.endDelayTimer = 1.15;
      const aliveCount = this.allies.filter((a) => a.alive).length;
      const stars = aliveCount >= 3 ? 3 : aliveCount === 2 ? 2 : 1;
      this.pendingResult = {
        victory: true,
        mapId: this.stageCfg?.mapId,
        stage: this.stageCfg?.stage || 1,
        stars,
        elapsedSec: Math.round(this.elapsed),
        totalDamage: this.totalDamageDealt,
      };
      this.triggerShake(20, 0.85);
      this.triggerFlash('#fbbf24', 0.45);
      this.spawnParticles(bp.x, bp.y, 70, { color: '#f97316', minSpd: 100, maxSpd: 440, maxSize: 8 });
      this.spawnParticles(bp.x, bp.y, 40, { color: '#fde047', minSpd: 80, maxSpd: 320, maxSize: 6 });
      this.shockwaves.push({ x: bp.x, y: bp.y, r: 24, maxR: 340, color: '#fb923c', life: 0, maxLife: 0.7 });
      this.emitHud(true);
    }
  }

  triggerBossPhase2() {
    this.boss.phase = 2;
    const bp = this.getBossPos();
    this.triggerShake(16, 0.55);
    this.triggerFlash(this.boss.accent, 0.34);
    this.shockwaves.push({ x: bp.x, y: bp.y, r: 30, maxR: 320, color: this.boss.accent, life: 0, maxLife: 0.65 });

    if (this.boss.id === 'viper_mk4') {
      this.boss.shield = Math.round(this.boss.maxHp * 0.25);
      this.showBanner('🐍 VIPER-MK4 PHA 2: HỒI GIÁP AXIT & PHUN BẪY ĐỘC!', '#22c55e', 2.4);
    } else if (this.boss.id === 'raijin_ronin') {
      this.showBanner('⚡ RAIJIN-RONIN PHA 2: VÒNG TRỐNG SÉT LÔI ĐÌNH!', '#c084fc', 2.4);
    } else if (this.boss.id === 'kaiser_aegis') {
      this.boss.fortressShieldTimer = 6.5;
      this.boss.shield = Math.round(this.boss.maxHp * 0.28);
      this.showBanner('🛡️ KAISER-AEGIS PHA 2: KHIÊN PHÁO ĐÀI GIẢM 60% ST!', '#60a5fa', 2.4);
    } else if (this.boss.id === 'hyperion_nuke') {
      this.boss.overheatMult = 1.5;
      this.showBanner('☢️ HYPERION-NUKE PHA 2: QUÁ NHIỆT +50% TẤN CÔNG!', '#f59e0b', 2.4);
    } else if (this.boss.id === 'seraph_zero') {
      this.boss.hp = Math.min(this.boss.maxHp, this.boss.hp + Math.round(this.boss.maxHp * 0.1));
      this.showBanner('👼 SERAPH-ZERO PHA 2: THANH TẨY HỒI MÁU & 6 PHÁO PHỄU!', '#22d3ee', 2.4);
    } else {
      this.boss.overheatMult = 1.35;
      this.boss.shield = Math.round(this.boss.maxHp * 0.24);
      this.showBanner('🔥 TITAN-OMEGA PHA 2: LÕI HỦY DIỆT KÍCH HOẠT!', '#f97316', 2.4);
    }
  }

  applyDamageToAlly(ally, rawDmg, opts = {}) {
    if (!ally.alive || this.finished) return;
    const defMult = ally.radiationTimer > 0 ? 0.7 : 1.0; // Phóng xạ giảm 30% Thủ
    let dmg = Math.max(18, rawDmg - ally.def * 0.35 * defMult);

    // Nội tại Aegis Lv.10: -8% ST gánh chịu
    if (ally.id === 'aegis' && (ally.level || 1) >= 10) dmg *= 0.92;

    if (this.aegisShieldTimer > 0) {
      dmg *= 0.35; // Khiên Aegis chặn 65% ST!
    }
    dmg = Math.round(dmg);
    ally.hp = Math.max(0, ally.hp - dmg);
    ally.hitFlash = 0.14;
    ally.recoilX = -9;

    // Hiệu ứng phụ của Boss
    if (opts.poison) ally.poisonTimer = Math.max(ally.poisonTimer, 5.5);
    if (opts.radiation) ally.radiationTimer = Math.max(ally.radiationTimer, 6.0);
    if (opts.stun) ally.stunTimer = Math.max(ally.stunTimer, 1.35);

    // Khiên phản đòn của Aegis-01 phản 25% ST ngược về Boss!
    if (ally.reflectTimer > 0 && rawDmg > 40) {
      const refDmg = Math.round(rawDmg * 0.35 + ally.def * 0.8);
      this.applyDamageToBoss(refDmg, false, '🛡️ PHẢN ĐÒN');
    }

    const pos = this.getUnitPos(ally);
    this.spawnFloatText(
      pos.x,
      pos.y - 42,
      this.aegisShieldTimer > 0 ? `🛡️ -${dmg}` : opts.poison ? `☠️ -${dmg}` : `-${dmg}`,
      this.aegisShieldTimer > 0 ? '#7dd3fc' : opts.poison ? '#4ade80' : '#f87171',
      16
    );
    this.spawnParticles(pos.x, pos.y, 10, {
      color: this.aegisShieldTimer > 0 ? '#38bdf8' : opts.poison ? '#22c55e' : '#ef4444',
      minSpd: 60,
      maxSpd: 180,
    });

    if (ally.hp <= 0) {
      ally.alive = false;
      this.spawnParticles(pos.x, pos.y, 26, { color: '#f97316', minSpd: 60, maxSpd: 240 });
      this.spawnFloatText(pos.x, pos.y - 60, 'QUÁ TẢI HỎNG!', '#ef4444', 18);
      if (this.allies.every((a) => !a.alive) && !this.finished) {
        this.finished = true;
        this.endDelayTimer = 1.0;
        this.pendingResult = {
          victory: false,
          mapId: this.stageCfg?.mapId,
          stage: this.stageCfg?.stage || 1,
          stars: 0,
          elapsedSec: Math.round(this.elapsed),
          totalDamage: this.totalDamageDealt,
        };
        this.emitHud(true);
      }
    }
  }

  executeBossSignatureSpecial() {
    const bp = this.getBossPos();
    const atk = this.boss.atk * this.boss.overheatMult;
    this.triggerShake(16, 0.5);
    this.triggerFlash(this.boss.accent, 0.32);
    this.onSfx?.('boss_fire');

    if (this.boss.id === 'viper_mk4') {
      // Pháo Axit & Bẫy Độc toàn đội
      for (const a of this.allies) {
        if (!a.alive) continue;
        const ap = this.getUnitPos(a);
        this.projectiles.push({
          kind: 'boss_artillery',
          fromAlly: false,
          targetAlly: a,
          poison: true,
          x: bp.x - 45,
          y: bp.y - 25,
          sx: bp.x - 45,
          sy: bp.y - 25,
          cx: (bp.x + ap.x) * 0.5,
          cy: Math.min(bp.y, ap.y) - 115,
          tx: ap.x,
          ty: ap.y,
          t: 0,
          dur: 0.45,
          dmg: atk * 1.45,
          color: '#22c55e',
        });
      }
    } else if (this.boss.id === 'raijin_ronin') {
      // Bạt Kiếm Lôi Quang Tím chém toàn sân + Tê Liệt!
      for (const a of this.allies) {
        if (!a.alive) continue;
        const ap = this.getUnitPos(a);
        this.beams.push({ type: 'slash', x: ap.x, y: ap.y, color: '#c084fc', life: 0, maxLife: 0.35 });
        this.applyDamageToAlly(a, atk * 1.95, { stun: true });
      }
    } else if (this.boss.id === 'kaiser_aegis') {
      // Mưa Đạn 6 Nòng + Chùy Chấn Động + Khiên Pháo Đài
      this.boss.fortressShieldTimer = 5.0;
      for (const a of this.allies) {
        if (!a.alive) continue;
        const ap = this.getUnitPos(a);
        this.beams.push({ type: 'laser', x1: bp.x - 50, y1: bp.y - 20, x2: ap.x, y2: ap.y, color: '#60a5fa', width: 11, life: 0, maxLife: 0.3 });
        this.applyDamageToAlly(a, atk * 1.75);
      }
    } else if (this.boss.id === 'hyperion_nuke') {
      // Tên Lửa Hạt Nhân ICBM rơi thẳng vào đội hình + Phóng Xạ!
      this.shockwaves.push({ x: this.width * 0.22, y: this.height * 0.58, r: 20, maxR: 320, color: '#f59e0b', life: 0, maxLife: 0.7 });
      for (const a of this.allies) {
        if (!a.alive) continue;
        this.applyDamageToAlly(a, atk * 2.2, { radiation: true });
      }
    } else if (this.boss.id === 'seraph_zero') {
      // Chùm Sáng Quỹ Đạo quét toàn sàn + hồi 6% HP
      this.boss.hp = Math.min(this.boss.maxHp, this.boss.hp + Math.round(this.boss.maxHp * 0.06));
      for (const a of this.allies) {
        if (!a.alive) continue;
        const ap = this.getUnitPos(a);
        this.beams.push({ type: 'laser', x1: ap.x, y1: 0, x2: ap.x, y2: ap.y + 40, color: '#22d3ee', width: 22, life: 0, maxLife: 0.45 });
        this.applyDamageToAlly(a, atk * 1.95);
      }
    } else {
      // Titan-Omega: Lõi Hủy Diệt Omega!
      this.shockwaves.push({ x: bp.x, y: bp.y, r: 20, maxR: this.width * 0.8, color: '#f97316', life: 0, maxLife: 0.65 });
      for (const a of this.allies) {
        if (!a.alive) continue;
        this.applyDamageToAlly(a, atk * 2.35);
      }
    }
  }

  update(rawDt) {
    const dt = rawDt * this.speedMult;
    this.elapsed += dt;

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - rawDt);
      if (this.shakeTime === 0) this.shakeMag = 0;
    }
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - rawDt * 1.35);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - rawDt);

    for (const e of this.bgEmbers) {
      e.y -= e.vy * dt;
      e.x += e.vx * dt;
      if (e.y < -0.05) {
        e.y = 1.05;
        e.x = Math.random();
      }
      if (e.x < -0.05) e.x = 1.05;
      if (e.x > 1.05) e.x = -0.05;
    }

    if (this.finished) {
      this.updateVfx(dt);
      if (this.endDelayTimer > 0) {
        this.endDelayTimer -= rawDt;
        if (this.endDelayTimer <= 0 && this.pendingResult) {
          const res = this.pendingResult;
          this.pendingResult = null;
          this.onBattleEnd?.(res);
        }
      }
      return;
    }

    // Hồi Lò Phản Ứng (nhanh hơn nhờ Module Lõi Lò Phản Ứng)
    const reactorRate = 7.8 * (1 + this.reactorSpeedPct / 100);
    this.reactor = Math.min(100, this.reactor + dt * reactorRate);

    for (const key of Object.keys(this.skillCooldowns)) {
      if (this.skillCooldowns[key] > 0) {
        this.skillCooldowns[key] = Math.max(0, this.skillCooldowns[key] - dt);
      }
    }
    if (this.aegisShieldTimer > 0) this.aegisShieldTimer = Math.max(0, this.aegisShieldTimer - dt);
    if (this.overdriveTimer > 0) this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
    if (this.empStunTimer > 0) this.empStunTimer = Math.max(0, this.empStunTimer - dt);
    if (this.orbitalLockTimer > 0) this.orbitalLockTimer = Math.max(0, this.orbitalLockTimer - dt);
    if (this.orbitalBeamTimer > 0) this.orbitalBeamTimer = Math.max(0, this.orbitalBeamTimer - dt);
    if (this.nanoWaveTimer > 0) this.nanoWaveTimer = Math.max(0, this.nanoWaveTimer - dt);
    if (this.boss.fortressShieldTimer > 0) this.boss.fortressShieldTimer = Math.max(0, this.boss.fortressShieldTimer - dt);
    if (this.boss.weakMarkTimer > 0) this.boss.weakMarkTimer = Math.max(0, this.boss.weakMarkTimer - dt);

    // AUTO thông minh cho 5 kỹ năng chiến thuật
    if (this.autoSkills) {
      const avgHpPct = this.allies.reduce((s, a) => s + a.hp / a.maxHp, 0) / Math.max(1, this.allies.length);
      const anyDebuff = this.allies.some((a) => a.alive && (a.poisonTimer > 0 || a.radiationTimer > 0));
      if (this.boss.isChargingSpecial && this.skillCooldowns.emp_pulse <= 0 && this.reactor >= 30) {
        this.triggerTacticalSkill('emp_pulse');
      } else if ((avgHpPct < 0.64 || anyDebuff) && this.skillCooldowns.nano_repair <= 0 && this.reactor >= 30) {
        this.triggerTacticalSkill('nano_repair');
      } else if (
        (avgHpPct < 0.75 || this.boss.isChargingSpecial) &&
        this.aegisShieldTimer <= 0 &&
        this.skillCooldowns.aegis_shield <= 0 &&
        this.reactor >= 25
      ) {
        this.triggerTacticalSkill('aegis_shield');
      } else if (this.skillCooldowns.orbital_laser <= 0 && this.reactor >= 48) {
        this.triggerTacticalSkill('orbital_laser');
      } else if (this.overdriveTimer <= 0 && this.skillCooldowns.overdrive <= 0 && this.reactor >= 38) {
        this.triggerTacticalSkill('overdrive');
      }
    }

    // Cập nhật 3 Chiến Cơ phe ta
    const odMult = this.overdriveTimer > 0 ? 1.45 : 1.0;
    const bossPos = this.getBossPos();

    for (const ally of this.allies) {
      if (ally.hitFlash > 0) ally.hitFlash = Math.max(0, ally.hitFlash - rawDt);
      if (Math.abs(ally.recoilX) > 0.1) ally.recoilX *= Math.pow(0.05, rawDt);
      if (ally.reflectTimer > 0) ally.reflectTimer = Math.max(0, ally.reflectTimer - dt);
      if (ally.stunTimer > 0) ally.stunTimer = Math.max(0, ally.stunTimer - dt);
      if (!ally.alive) continue;

      // Rút máu theo giây nếu dính Độc Axit hoặc Phóng Xạ!
      if (ally.poisonTimer > 0 || ally.radiationTimer > 0) {
        if (ally.poisonTimer > 0) ally.poisonTimer = Math.max(0, ally.poisonTimer - dt);
        if (ally.radiationTimer > 0) ally.radiationTimer = Math.max(0, ally.radiationTimer - dt);
        ally.dotTick += dt;
        if (ally.dotTick >= 1.0) {
          ally.dotTick = 0;
          const dotDmg = Math.round(ally.maxHp * 0.04);
          ally.hp = Math.max(1, ally.hp - dotDmg);
          const pos = this.getUnitPos(ally);
          this.spawnFloatText(pos.x, pos.y - 38, ally.poisonTimer > 0 ? `☠️ -${dotDmg}` : `☢️ -${dotDmg}`, '#4ade80', 14);
        }
      }

      if (ally.stunTimer > 0) continue;

      // Xử lý Striker lướt chém (1 hit thường hoặc 4 hit Liên Trảm)
      if (ally.dashActive) {
        ally.dashProgress += dt * (ally.dashHitsLeft > 1 ? 2.1 : 2.5);
        const pos = this.getUnitPos(ally);
        ally.afterimages.push({ x: pos.x, y: pos.y, alpha: 0.65 });
        if (ally.afterimages.length > 8) ally.afterimages.shift();
        if (ally.dashProgress >= 0.42 && !ally.dashStruck) {
          ally.dashStruck = true;
          const hits = Math.max(1, ally.dashHitsLeft || 1);
          const forceCrit = this.overdriveTimer > 0 && (ally.level || 1) >= 50;
          for (let h = 0; h < hits; h++) {
            const isCrit = forceCrit || Math.random() * 100 < ally.critRate + 15;
            const dmg = ally.atk * (hits > 1 ? 0.85 : 1.35) * (isCrit ? 1.95 : 1.0) * odMult;
            setTimeout(() => {
              if (!this.running || this.finished) return;
              this.applyDamageToBoss(dmg, isCrit, hits > 1 && h === 0 ? '⚔️ LIÊN TRẢM!' : '', { piercePct: ally.armorPen });
              const bpNow = this.getBossPos();
              this.beams.push({
                type: 'slash',
                x: bpNow.x - 18 + randRange(-25, 25),
                y: bpNow.y + randRange(-25, 25),
                color: hits > 1 ? '#fde047' : '#f97316',
                life: 0,
                maxLife: 0.25,
              });
              this.spawnParticles(bpNow.x - 15, bpNow.y, 12, { color: '#fb923c', minSpd: 110, maxSpd: 310 });
            }, h * 90);
          }
          this.onSfx?.('slash');
        }
        if (ally.dashProgress >= 1) {
          ally.dashActive = false;
          ally.dashProgress = 0;
          ally.dashStruck = false;
          ally.dashHitsLeft = 0;
        }
      }
      for (const ai of ally.afterimages) ai.alpha -= dt * 2.8;
      ally.afterimages = ally.afterimages.filter((ai) => ai.alpha > 0.04);

      ally.atkCd -= dt * ally.aspd * odMult;
      if (ally.atkCd <= 0) {
        ally.atkCd = randRange(0.92, 1.22);
        ally.energy = Math.min(100, ally.energy + 22);
        this.reactor = Math.min(100, this.reactor + 3.4);

        // Kích hoạt Kỹ Năng Chủ Động riêng khi đầy 100% Năng Lượng!
        if (ally.energy >= 100) {
          this.triggerMechaPersonalSkill(ally);
          continue;
        }

        const pos = this.getUnitPos(ally);
        if (ally.id === 'aegis') {
          ally.recoilX = -6;
          for (let m = 0; m < 2; m++) {
            const isCrit = Math.random() * 100 < ally.critRate;
            const dmg = ally.atk * 0.62 * (isCrit ? 1.75 : 1.0) * odMult;
            this.projectiles.push({
              kind: 'missile',
              fromAlly: true,
              x: pos.x + 28,
              y: pos.y - 34 + m * 16,
              sx: pos.x + 28,
              sy: pos.y - 34 + m * 16,
              cx: (pos.x + bossPos.x) * 0.5,
              cy: Math.min(pos.y, bossPos.y) - randRange(95, 160) - m * 20,
              tx: bossPos.x + randRange(-38, 22),
              ty: bossPos.y + randRange(-45, 35),
              t: 0,
              dur: randRange(0.45, 0.6),
              dmg,
              isCrit,
              piercePct: ally.armorPen || 0,
              color: '#38bdf8',
            });
          }
          this.onSfx?.('missile');
        } else if (ally.id === 'valkyrie') {
          ally.recoilX = -8;
          const isCrit = Math.random() * 100 < ally.critRate;
          const dmg = ally.atk * 1.18 * (isCrit ? 1.85 : 1.0) * odMult;
          this.beams.push({
            type: 'laser',
            x1: pos.x + 42,
            y1: pos.y - 16,
            x2: bossPos.x - 16,
            y2: bossPos.y + randRange(-35, 25),
            color: '#22d3ee',
            width: isCrit ? 12 : 7,
            life: 0,
            maxLife: 0.24,
          });
          this.applyDamageToBoss(dmg, isCrit, '', { piercePct: ally.armorPen || 0 });
          this.spawnParticles(bossPos.x - 18, bossPos.y, 14, { color: '#22d3ee', minSpd: 90, maxSpd: 260 });
          this.onSfx?.('beam');
        } else {
          ally.dashActive = true;
          ally.dashProgress = 0;
          ally.dashHitsLeft = 1;
          ally.dashStruck = false;
        }
      }
    }

    // Cập nhật Boss & Drone địch
    if (this.boss.hitFlash > 0) this.boss.hitFlash = Math.max(0, this.boss.hitFlash - rawDt);
    if (Math.abs(this.boss.recoilX) > 0.1) this.boss.recoilX *= Math.pow(0.05, rawDt);

    if (this.empStunTimer <= 0) {
      if (this.boss.isChargingSpecial) {
        this.boss.chargeTimer -= dt;
        if (this.boss.chargeTimer <= 0) {
          this.boss.isChargingSpecial = false;
          this.boss.atkTimer = 2.4;
          this.executeBossSignatureSpecial();
        }
      } else {
        this.boss.atkTimer -= dt;
        if (this.boss.atkTimer <= 0) {
          this.boss.actionCount += 1;
          const specialEvery = this.boss.isGrandBoss ? 3 : 4;
          if (this.boss.actionCount % specialEvery === 0) {
            this.boss.isChargingSpecial = true;
            this.boss.chargeDuration = 2.5;
            this.boss.chargeTimer = 2.5;
            const chargeMap = {
              viper_mk4: '⚠️ VIPER-MK4 TỤ PHÁO AXIT! (DÙNG EMP / NANO)',
              raijin_ronin: '⚠️ TỤ LỰC BẠT KIẾM 2.5s! BẤM ⚡ XUNG EMP NGẮT!',
              kaiser_aegis: '⚠️ MƯA ĐẠN 6 NÒNG & KHIÊN PHÁO ĐÀI!',
              hyperion_nuke: '☢️ ĐẾM NGƯỢC ICBM HẠT NHÂN! BẬT 🛡️ KHIÊN / ⚡ EMP!',
              seraph_zero: '⚠️ CHÙM SÁNG QUỸ ĐẠO TOÀN SÀN! BẤM ⚡ EMP!',
              titan_omega: '🔥 LÕI HỦY DIỆT OMEGA! BẬT 🛡️ KHIÊN / ⚡ EMP!',
            };
            this.boss.chargeLabel = chargeMap[this.boss.id] || '⚠️ KHÓA PHÁO TỔNG LỰC!';
            this.showBanner(this.boss.chargeLabel, '#f87171', 2.4);
          } else {
            this.boss.atkTimer = randRange(1.7, 2.2);
            const aliveList = this.allies.filter((a) => a.alive);
            const target = aliveList[0] || null;
            if (target) {
              const ap = this.getUnitPos(target);
              this.projectiles.push({
                kind: 'boss_bolt',
                fromAlly: false,
                targetAlly: target,
                poison: this.boss.id === 'viper_mk4' && Math.random() < 0.45,
                radiation: this.boss.id === 'hyperion_nuke' && Math.random() < 0.4,
                x: bossPos.x - 56,
                y: bossPos.y - 12,
                sx: bossPos.x - 56,
                sy: bossPos.y - 12,
                cx: (bossPos.x + ap.x) * 0.5,
                cy: (bossPos.y + ap.y) * 0.5 - 30,
                tx: ap.x,
                ty: ap.y,
                t: 0,
                dur: 0.34,
                dmg: this.boss.atk * this.boss.overheatMult * 0.9,
                color: this.boss.accent,
              });
            }
          }
        }
      }

      // Drone vệ tinh (bao gồm Drone Hồi Máu Ải Tinh Anh & 6 Pháo Phễu Seraph-Zero)
      for (const dr of this.boss.drones) {
        dr.angle += dt * 1.45;
        dr.cd -= dt;
        if (dr.cd <= 0) {
          dr.cd = dr.isHealer ? 4.5 : randRange(2.1, 3.1);
          const dx = bossPos.x + Math.cos(dr.angle) * dr.distX;
          const dy = bossPos.y + Math.sin(dr.angle * 0.9) * (this.boss.drones.length === 6 ? 115 : 32) + (this.boss.drones.length === 6 ? 0 : dr.distY * 0.65);

          if (dr.isHealer && this.boss.hp < this.boss.maxHp) {
            const healAmt = Math.round(this.boss.maxHp * 0.035);
            this.boss.hp = Math.min(this.boss.maxHp, this.boss.hp + healAmt);
            this.beams.push({ type: 'laser', x1: dx, y1: dy, x2: bossPos.x, y2: bossPos.y, color: '#34d399', width: 5, life: 0, maxLife: 0.25 });
            this.spawnFloatText(bossPos.x, bossPos.y - 80, `+${healAmt.toLocaleString('vi-VN')} DRONE`, '#4ade80', 15);
          } else {
            const aliveList = this.allies.filter((a) => a.alive);
            const target = aliveList[Math.floor(Math.random() * aliveList.length)];
            if (target) {
              const ap = this.getUnitPos(target);
              this.beams.push({
                type: 'laser',
                x1: dx,
                y1: dy,
                x2: ap.x + 15,
                y2: ap.y,
                color: this.boss.drones.length === 6 ? '#38bdf8' : '#f87171',
                width: 4,
                life: 0,
                maxLife: 0.16,
              });
              this.applyDamageToAlly(target, this.boss.atk * (this.boss.drones.length === 6 ? 0.16 : 0.3));
            }
          }
        }
      }
    }

    this.updateVfx(dt);

    this.hudTimer += rawDt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHud(false);
    }
  }

  updateVfx(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt / p.dur;
      const u = clamp(p.t, 0, 1);
      const inv = 1 - u;
      p.x = inv * inv * p.sx + 2 * inv * u * p.cx + u * u * p.tx;
      p.y = inv * inv * p.sy + 2 * inv * u * p.cy + u * u * p.ty;

      if (Math.random() < 0.7) {
        this.spawnParticles(p.x, p.y, 1, {
          color: p.color,
          minSpd: 8,
          maxSpd: 32,
          minSize: 2,
          maxSize: 4,
          minLife: 0.16,
          maxLife: 0.28,
          smoke: true,
        });
      }

      if (p.t >= 1) {
        if (p.fromAlly) {
          this.applyDamageToBoss(p.dmg, p.isCrit, '', { piercePct: p.piercePct || 0 });
          this.spawnParticles(p.tx, p.ty, 14, { color: '#38bdf8', minSpd: 80, maxSpd: 260 });
          this.spawnParticles(p.tx, p.ty, 8, { color: '#fde047', minSpd: 60, maxSpd: 180 });
        } else if (p.targetAlly) {
          this.applyDamageToAlly(p.targetAlly, p.dmg, { poison: p.poison, radiation: p.radiation });
          this.spawnParticles(p.tx, p.ty, 14, { color: p.color, minSpd: 70, maxSpd: 220 });
        }
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life += dt;
      if (this.beams[i].life >= this.beams[i].maxLife) this.beams.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += dt;
      sw.r = sw.maxR * (sw.life / sw.maxLife);
      if (sw.life >= sw.maxLife) this.shockwaves.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.gravity * dt;
      if (pt.life >= pt.maxLife) this.particles.splice(i, 1);
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life += dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.25, dt);
      if (ft.life >= ft.maxLife) this.floatTexts.splice(i, 1);
    }
  }

  emitHud(force = false) {
    if (!this.onHudTick) return;
    this.onHudTick({
      force,
      speedMult: this.speedMult,
      autoSkills: this.autoSkills,
      reactor: Math.round(this.reactor),
      bossHp: this.boss.hp,
      bossMaxHp: this.boss.maxHp,
      bossShield: this.boss.shield,
      bossMaxShield: this.boss.maxShield,
      bossPhase: this.boss.phase,
      bossStunned: this.empStunTimer > 0,
      bossCharging: this.boss.isChargingSpecial,
      bossChargeLabel: this.boss.chargeLabel,
      bossFortress: this.boss.fortressShieldTimer > 0,
      bossWeakMarked: this.boss.weakMarkTimer > 0,
      aegisActive: this.aegisShieldTimer > 0,
      overdriveActive: this.overdriveTimer > 0,
      cooldowns: { ...this.skillCooldowns },
      allies: this.allies.map((a) => ({
        id: a.id,
        name: a.name,
        image: a.image,
        hp: Math.round(a.hp),
        maxHp: a.maxHp,
        energy: Math.round(a.energy),
        alive: a.alive,
        poisoned: a.poisonTimer > 0,
        radiated: a.radiationTimer > 0,
      })),
    });
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.width;
    const H = this.height;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    if (this.shakeTime > 0 && this.shakeMag > 0) {
      ctx.translate((Math.random() - 0.5) * 2 * this.shakeMag, (Math.random() - 0.5) * 2 * this.shakeMag);
    }

    // 1. Nền đấu trường
    if (this.images.bg) {
      const img = this.images.bg;
      const scale = Math.max(W / img.width, H / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, 'rgba(3, 10, 22, 0.36)');
      grad.addColorStop(0.55, 'rgba(4, 14, 28, 0.14)');
      grad.addColorStop(1, 'rgba(2, 8, 18, 0.58)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = '#040c1a';
      ctx.fillRect(0, 0, W, H);
    }

    // Lưới Hologram sàn
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
    ctx.lineWidth = 1;
    const horizonY = H * 0.54;
    for (let i = 0; i < 6; i++) {
      const py = horizonY + Math.pow(i / 5, 1.5) * (H - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(W, py);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of this.bgEmbers) {
      ctx.globalAlpha = e.alpha;
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(e.x * W, e.y * H, e.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    this.renderBoss(ctx, W, H);
    this.renderAllies(ctx, W, H);

    if (this.aegisShieldTimer > 0) this.renderAegisBarrier(ctx, W, H);
    this.renderVfx(ctx);
    if (this.orbitalLockTimer > 0 || this.orbitalBeamTimer > 0) this.renderOrbitalStrike(ctx, W, H);
    this.renderFloatTexts(ctx);

    // Banner cảnh báo giữa trên khi Boss tụ lực đỏ / chuyển Pha 2 / Ngắt chiêu EMP
    if (this.bannerTimer > 0 && this.bannerText) {
      ctx.save();
      const alpha = clamp(this.bannerTimer * 1.4, 0, 1);
      ctx.globalAlpha = alpha;
      const bw = Math.min(W - 40, 620);
      const bx = (W - bw) * 0.5;
      const by = 92;
      ctx.fillStyle = 'rgba(6, 10, 24, 0.86)';
      ctx.strokeStyle = this.bannerColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 36, 10);
      ctx.fill();
      ctx.stroke();
      ctx.font = '900 14px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.fillStyle = this.bannerColor;
      ctx.textAlign = 'center';
      ctx.fillText(this.bannerText, W * 0.5, by + 23);
      ctx.restore();
    }

    if (this.screenFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.screenFlash;
      ctx.fillStyle = this.screenFlashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    ctx.restore();
  }

  renderAllies(ctx, W, H) {
    const unitBaseH = clamp(H * 0.29, 118, 224);
    for (const ally of this.allies) {
      const pos = this.getUnitPos(ally);
      const h = unitBaseH * ally.scale;
      const img = this.images[ally.id];
      const w = img ? (img.width / Math.max(1, img.height)) * h : h * 0.78;

      ctx.save();
      ctx.translate(pos.x, pos.y + h * 0.44);
      ctx.scale(1, 0.34);
      const padGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, w * 0.56);
      padGrad.addColorStop(0, ally.alive ? `${ally.color}66` : 'rgba(100,116,139,0.2)');
      padGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = padGrad;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.56, 0, Math.PI * 2);
      ctx.fill();
      if (ally.alive) {
        ctx.strokeStyle = this.overdriveTimer > 0 ? '#f97316' : this.nanoWaveTimer > 0 ? '#34d399' : ally.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, w * 0.44, this.elapsed * 2, this.elapsed * 2 + Math.PI * 1.4);
        ctx.stroke();
      }
      ctx.restore();

      if (!ally.alive) continue;

      if (this.overdriveTimer > 0 || ally.reflectTimer > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const aura = ctx.createRadialGradient(pos.x, pos.y, 12, pos.x, pos.y, h * 0.6);
        aura.addColorStop(0, this.overdriveTimer > 0 ? 'rgba(249,115,22,0.42)' : 'rgba(56,189,248,0.38)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, h * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (ally.afterimages.length > 0 && img) {
        for (const ai of ally.afterimages) {
          ctx.save();
          ctx.globalAlpha = ai.alpha * 0.55;
          ctx.filter = 'hue-rotate(15deg) brightness(1.4)';
          ctx.drawImage(img, ai.x - w * 0.5, ai.y - h * 0.5, w, h);
          ctx.restore();
        }
      }

      // Lửa phản lực
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const jetLen = 20 + Math.sin(this.elapsed * 28 + ally.phase) * 8;
      const jetGrad = ctx.createLinearGradient(pos.x - w * 0.34, pos.y, pos.x - w * 0.34 - jetLen, pos.y + 8);
      jetGrad.addColorStop(0, this.overdriveTimer > 0 ? '#fde047' : '#38bdf8');
      jetGrad.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = jetGrad;
      ctx.beginPath();
      ctx.ellipse(pos.x - w * 0.34, pos.y + 6, jetLen, 8, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (img) {
        ctx.save();
        if (ally.hitFlash > 0) ctx.filter = 'brightness(2.2) saturate(0.5)';
        else if (ally.poisonTimer > 0) ctx.filter = 'hue-rotate(70deg) saturate(1.25)';
        ctx.drawImage(img, pos.x - w * 0.5, pos.y - h * 0.5, w, h);
        ctx.restore();
      }

      const barW = Math.min(92, w * 0.72);
      const barX = pos.x - barW * 0.5;
      const barY = pos.y - h * 0.54;
      ctx.fillStyle = 'rgba(2, 8, 18, 0.78)';
      ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
      const pct = clamp(ally.hp / ally.maxHp, 0, 1);
      ctx.fillStyle = ally.poisonTimer > 0 ? '#4ade80' : pct > 0.4 ? '#22d3ee' : '#f97316';
      ctx.fillRect(barX, barY, barW * pct, 5);
    }
  }

  renderBoss(ctx, W, H) {
    const bp = this.getBossPos();
    const scaleH = this.boss.isGrandBoss ? 0.54 : this.boss.isMiniBoss ? 0.46 : 0.41;
    const h = clamp(H * scaleH, 180, 395);
    const img = this.images.boss;
    const w = img ? (img.width / Math.max(1, img.height)) * h : h;

    // Bệ năng lượng dưới chân Boss
    ctx.save();
    ctx.translate(bp.x, bp.y + h * 0.42);
    ctx.scale(1, 0.32);
    const g = ctx.createRadialGradient(0, 0, 16, 0, 0, w * 0.62);
    g.addColorStop(0, this.empStunTimer > 0 ? 'rgba(192,132,252,0.55)' : `${this.boss.accent}77`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this.empStunTimer > 0 ? '#c084fc' : this.boss.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.46, -this.elapsed * 1.4, -this.elapsed * 1.4 + Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();

    // Cảnh báo tụ lực đỏ 2.5s + vòng đếm ngược trên Boss!
    if (this.boss.isChargingSpecial) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.5 + Math.sin(this.elapsed * 26) * 0.35})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      for (const a of this.allies) {
        if (!a.alive) continue;
        const ap = this.getUnitPos(a);
        ctx.beginPath();
        ctx.moveTo(bp.x - 45, bp.y - 25);
        ctx.lineTo(ap.x, ap.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const prog = 1 - clamp(this.boss.chargeTimer / Math.max(0.1, this.boss.chargeDuration), 0, 1);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, w * 0.42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.stroke();
      ctx.restore();
    }

    if (img && this.boss.hp > 0) {
      ctx.save();
      if (this.boss.hitFlash > 0) ctx.filter = 'brightness(2.1) contrast(1.15)';
      else if (this.empStunTimer > 0) ctx.filter = 'hue-rotate(240deg) brightness(1.15)';
      else if (this.boss.phase === 2) ctx.filter = 'contrast(1.12) saturate(1.22)';
      ctx.drawImage(img, bp.x - w * 0.5, bp.y - h * 0.5, w, h);
      ctx.restore();
    }

    // Vòng Khiên Pháo Đài Kaiser-Aegis
    if (this.boss.fortressShieldTimer > 0 && this.boss.hp > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, w * 0.48, Math.PI * 0.6, Math.PI * 1.4);
      ctx.stroke();
      ctx.restore();
    }

    // Dấu Điểm Yếu của Valkyrie-X (+25% ST)
    if (this.boss.weakMarkTimer > 0 && this.boss.hp > 0) {
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y - 10, 42, this.elapsed * 3, this.elapsed * 3 + Math.PI * 1.5);
      ctx.stroke();
      ctx.restore();
    }

    // Drone / 6 Pháo Phễu Laser
    if (this.boss.hp > 0) {
      for (const dr of this.boss.drones) {
        const isSix = this.boss.drones.length === 6;
        const dx = bp.x + Math.cos(dr.angle) * dr.distX;
        const dy = bp.y + Math.sin(dr.angle * 0.9) * (isSix ? 115 : 32) + (isSix ? 0 : dr.distY * 0.65);
        ctx.save();
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = dr.isHealer ? '#34d399' : isSix ? '#22d3ee' : '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dx, dy, isSix ? 10 : 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = dr.isHealer ? '#6ee7b7' : isSix ? '#a5f3fc' : '#fb7185';
        ctx.beginPath();
        ctx.arc(dx - 2, dy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (this.empStunTimer > 0 && this.boss.hp > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#d8b4fe';
      ctx.lineWidth = 2.6;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        let lx = bp.x + randRange(-w * 0.35, w * 0.35);
        let ly = bp.y - h * 0.35;
        ctx.moveTo(lx, ly);
        for (let s = 0; s < 5; s++) {
          lx += randRange(-26, 26);
          ly += h * 0.14;
          ctx.lineTo(lx, ly);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  renderAegisBarrier(ctx, W, H) {
    const cx = W * 0.37;
    const cy = H * 0.58;
    const ry = H * 0.33;
    const rx = W * 0.08;
    const alpha = clamp(this.aegisShieldTimer / 0.8, 0.25, 0.85);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createLinearGradient(cx - rx, cy, cx + rx, cy);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.02)');
    grad.addColorStop(0.6, `rgba(56, 189, 248, ${alpha * 0.36})`);
    grad.addColorStop(1, `rgba(186, 230, 253, ${alpha * 0.72})`);

    ctx.strokeStyle = `rgba(125, 211, 252, ${alpha})`;
    ctx.lineWidth = 4;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, -Math.PI * 0.52, Math.PI * 0.52);
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  renderOrbitalStrike(ctx) {
    const bp = this.getBossPos();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (this.orbitalLockTimer > 0 || this.orbitalBeamTimer > 0.6) {
      const r = 74 + Math.sin(this.elapsed * 24) * 6;
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, r, this.elapsed * 4, this.elapsed * 4 + Math.PI * 1.45);
      ctx.stroke();
      ctx.font = '800 13px "Be Vietnam Pro", sans-serif';
      ctx.fillStyle = '#a5f3fc';
      ctx.textAlign = 'center';
      ctx.fillText('TARGET LOCKED // ORBITAL STRIKE', bp.x, bp.y - r - 20);
    }
    if (this.orbitalLockTimer <= 0 && this.orbitalBeamTimer > 0) {
      const k = clamp(this.orbitalBeamTimer / 0.85, 0, 1);
      const bw = 110 * k;
      const beamGrad = ctx.createLinearGradient(bp.x - bw, 0, bp.x + bw, 0);
      beamGrad.addColorStop(0, 'rgba(34, 211, 238, 0)');
      beamGrad.addColorStop(0.3, `rgba(34, 211, 238, ${0.75 * k})`);
      beamGrad.addColorStop(0.5, `rgba(255, 255, 255, ${0.95 * k})`);
      beamGrad.addColorStop(0.7, `rgba(34, 211, 238, ${0.75 * k})`);
      beamGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(bp.x - bw, 0, bw * 2, bp.y + 85);
    }
    ctx.restore();
  }

  renderVfx(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sw of this.shockwaves) {
      const alpha = 1 - sw.life / sw.maxLife;
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 5 * alpha + 1.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const b of this.beams) {
      const alpha = 1 - b.life / b.maxLife;
      ctx.globalAlpha = alpha;
      if (b.type === 'laser') {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.width * 1.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, b.width * 0.55);
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
      } else if (b.type === 'slash') {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 8 * alpha;
        ctx.beginPath();
        ctx.moveTo(b.x - 55, b.y - 52);
        ctx.lineTo(b.x + 55, b.y + 52);
        ctx.moveTo(b.x + 55, b.y - 52);
        ctx.lineTo(b.x - 55, b.y + 52);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3 * alpha;
        ctx.stroke();
      }
    }
    for (const p of this.projectiles) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.kind === 'boss_artillery' ? 9 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.kind === 'boss_artillery' ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const pt of this.particles) {
      const alpha = 1 - pt.life / pt.maxLife;
      ctx.globalAlpha = pt.smoke ? alpha * 0.42 : alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (pt.smoke ? 1.2 : alpha + 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  renderFloatTexts(ctx) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const ft of this.floatTexts) {
      const alpha = clamp(1 - ft.life / ft.maxLife, 0, 1);
      const scale = ft.life < 0.14 ? 0.75 + (ft.life / 0.14) * 0.4 : 1;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ft.x, ft.y);
      ctx.scale(scale, scale);
      ctx.font = `${ft.bold ? '900' : '700'} ${ft.size}px "Be Vietnam Pro", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(2, 6, 16, 0.9)';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  dispose() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this._onResize);
  }
}
