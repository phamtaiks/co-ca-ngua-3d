import { CYBER_TACTICAL_SKILLS } from '../../../shared/robotCyber.js';

const MAX_PARTICLES = 240;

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
 * Sân Khấu Chiến Đấu Cyber-Mecha 2.5D 60 FPS (HTML5 Canvas 2D + Additive VFX).
 * - Trái: 3 Chiến Cơ Aegis-01, Valkyrie-X, Striker-09 lơ lửng + động cơ phản lực.
 * - Phải: Boss Mecha khổng lồ + 2 Drone phòng thủ.
 * - Tự động giao chiến liên tục + 4 Kỹ Năng Chiến Thuật (Khiên Aegis, Laser Quỹ Đạo, Xung EMP, Quá Tải).
 */
export class RobotArena25D {
  constructor(canvasEl, options = {}) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.zone = options.zone;
    this.squadUnits = options.squadUnits || [];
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
    this.reactor = 45;
    this.skillCooldowns = {
      aegis_shield: 0,
      orbital_laser: 0,
      emp_pulse: 0,
      overdrive: 0,
    };

    // Hiệu ứng chiến thuật đang kích hoạt
    this.aegisShieldTimer = 0;
    this.overdriveTimer = 0;
    this.empStunTimer = 0;
    this.orbitalLockTimer = 0;
    this.orbitalBeamTimer = 0;
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.screenFlash = 0;
    this.screenFlashColor = '#38bdf8';

    // Ảnh đã tải
    this.images = {
      bg: null,
      aegis: null,
      valkyrie: null,
      striker: null,
      boss: null,
    };

    // Khởi tạo đội hình 3 Mecha phe ta
    const layoutSlots = [
      { id: 'aegis', nx: 0.27, ny: 0.60, scale: 1.04, phase: 0.2 },
      { id: 'valkyrie', nx: 0.14, ny: 0.45, scale: 0.96, phase: 1.8 },
      { id: 'striker', nx: 0.21, ny: 0.74, scale: 0.98, phase: 3.1 },
    ];
    this.allies = layoutSlots.map((slot) => {
      const u = this.squadUnits.find((x) => x.id === slot.id) || {
        id: slot.id,
        name: slot.id.toUpperCase(),
        hp: 4000,
        atk: 650,
        def: 260,
        critRate: 20,
        aspd: 1.15,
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
        energy: 30,
        alive: true,
        atkCd: randRange(0.25, 0.85),
        hitFlash: 0,
        recoilX: 0,
        dashProgress: 0, // cho Striker-09 lướt chém
        dashActive: false,
        afterimages: [],
      };
    });

    // Khởi tạo Boss địch
    const bossMaxHp = Math.max(12000, Number(this.zone?.bossHp) || 20000);
    this.boss = {
      name: this.zone?.bossName || 'MECHA BOSS',
      maxHp: bossMaxHp,
      hp: bossMaxHp,
      atk: Math.max(220, Number(this.zone?.bossAtk) || 380),
      nx: 0.78,
      ny: 0.56,
      hitFlash: 0,
      recoilX: 0,
      atkTimer: 2.2,
      chargeTimer: 0,
      isChargingMega: false,
      megaWarningTimer: 0,
      drones: [
        { angle: 0.4, distX: 115, distY: -95, cd: 1.9 },
        { angle: 3.4, distX: 95, distY: 82, cd: 2.7 },
      ],
    };

    // Thực thể VFX
    this.projectiles = [];
    this.beams = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatTexts = [];
    this.bgEmbers = [];
    this.totalDamageDealt = 0;

    for (let i = 0; i < 36; i++) {
      this.bgEmbers.push({
        x: Math.random(),
        y: Math.random(),
        vy: randRange(0.025, 0.075),
        vx: randRange(-0.012, 0.012),
        size: randRange(1.5, 3.8),
        color: Math.random() > 0.45 ? '#38bdf8' : '#f97316',
        alpha: randRange(0.25, 0.75),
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
    const [bg, aegis, valkyrie, striker, boss] = await Promise.all([
      loadImg('/images/robot_mode/robot_arena_bg.jpg'),
      loadImg('/images/robot_mode/mecha_aegis.png'),
      loadImg('/images/robot_mode/mecha_valkyrie.png'),
      loadImg('/images/robot_mode/mecha_striker.png'),
      loadImg('/images/robot_mode/mecha_boss.png'),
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

  getUnitPos(unit) {
    const hoverY = Math.sin(this.elapsed * 2.8 + unit.phase) * 7;
    let x = unit.nx * this.width + (unit.recoilX || 0);
    let y = unit.ny * this.height + hoverY;
    if (unit.dashActive) {
      const bx = this.boss.nx * this.width - this.width * 0.12;
      const by = this.boss.ny * this.height + 16;
      const t = unit.dashProgress;
      const ease = t < 0.5 ? t * 2 : (1 - t) * 2;
      const s = 1 - Math.pow(1 - ease, 2.4);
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

  triggerFlash(color = '#38bdf8', alpha = 0.25) {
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
        maxLife: randRange(opts.minLife ?? 0.25, opts.maxLife ?? 0.65),
        gravity: opts.gravity ?? 0,
        smoke: Boolean(opts.smoke),
      });
    }
  }

  spawnFloatText(x, y, text, color = '#ffffff', size = 20, bold = true) {
    this.floatTexts.push({
      x: x + randRange(-26, 26),
      y: y + randRange(-18, 12),
      vy: -65,
      text,
      color,
      size,
      bold,
      life: 0,
      maxLife: 0.95,
    });
    if (this.floatTexts.length > 32) {
      this.floatTexts.shift();
    }
  }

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

    if (skillId === 'aegis_shield') {
      this.aegisShieldTimer = 4.2;
      this.triggerFlash('#38bdf8', 0.22);
      this.onSfx?.('shield');
      for (const a of this.allies) {
        if (!a.alive) continue;
        const heal = Math.round(a.maxHp * 0.08);
        a.hp = Math.min(a.maxHp, a.hp + heal);
        const pos = this.getUnitPos(a);
        this.spawnFloatText(pos.x, pos.y - 54, `+${heal} 🛡️`, '#38bdf8', 17);
        this.spawnParticles(pos.x, pos.y, 12, { color: '#38bdf8', minSpd: 40, maxSpd: 140 });
      }
      this.shockwaves.push({
        x: this.width * 0.25,
        y: this.height * 0.58,
        r: 20,
        maxR: Math.min(this.width, this.height) * 0.34,
        color: '#38bdf8',
        life: 0,
        maxLife: 0.5,
      });
    } else if (skillId === 'orbital_laser') {
      this.orbitalLockTimer = 0.42;
      this.orbitalBeamTimer = 1.25;
      this.triggerShake(15, 0.55);
      this.triggerFlash('#22d3ee', 0.32);
      this.onSfx?.('laser');
      // Sát thương khủng từ vệ tinh
      const dmg = Math.round(squadAtk * 3.1 * (this.overdriveTimer > 0 ? 1.3 : 1));
      setTimeout(() => {
        if (!this.running || this.finished) return;
        this.applyDamageToBoss(dmg, true, 'LASER QUỸ ĐẠO!');
        const bp = this.getBossPos();
        this.spawnParticles(bp.x, bp.y, 44, { color: '#22d3ee', minSpd: 120, maxSpd: 420, maxSize: 7 });
        this.spawnParticles(bp.x, bp.y, 26, { color: '#ffffff', minSpd: 90, maxSpd: 320, maxSize: 5 });
        this.shockwaves.push({
          x: bp.x,
          y: bp.y + 40,
          r: 18,
          maxR: 230,
          color: '#22d3ee',
          life: 0,
          maxLife: 0.55,
        });
      }, Math.round(320 / this.speedMult));
    } else if (skillId === 'emp_pulse') {
      this.empStunTimer = 3.2;
      this.boss.isChargingMega = false;
      this.boss.megaWarningTimer = 0;
      this.triggerShake(10, 0.35);
      this.triggerFlash('#c084fc', 0.28);
      this.onSfx?.('emp');
      const dmg = Math.round(squadAtk * 1.45);
      this.applyDamageToBoss(dmg, false, 'XUNG EMP • TÊ LIỆT!');
      this.shockwaves.push({
        x: this.width * 0.35,
        y: this.height * 0.56,
        r: 25,
        maxR: this.width * 0.78,
        color: '#c084fc',
        life: 0,
        maxLife: 0.62,
      });
      this.spawnParticles(bossPos.x, bossPos.y, 30, { color: '#c084fc', minSpd: 90, maxSpd: 300 });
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
    }

    this.emitHud(true);
    return true;
  }

  applyDamageToBoss(rawDmg, isCrit = false, labelPrefix = '') {
    if (this.finished) return;
    const dmg = Math.max(1, Math.round(rawDmg));
    this.boss.hp = Math.max(0, this.boss.hp - dmg);
    this.boss.hitFlash = 0.14;
    this.boss.recoilX = isCrit ? 14 : 7;
    this.totalDamageDealt += dmg;

    const bp = this.getBossPos();
    const formatted = dmg.toLocaleString('vi-VN');
    if (labelPrefix) {
      this.spawnFloatText(bp.x, bp.y - 95, `${labelPrefix} -${formatted}`, '#fde047', 24, true);
    } else if (isCrit) {
      this.spawnFloatText(bp.x, bp.y - 72, `BẠO KÍCH! -${formatted}`, '#fb923c', 23, true);
      this.triggerShake(7, 0.18);
    } else {
      this.spawnFloatText(bp.x, bp.y - 54, `-${formatted}`, '#e0f2fe', 17, false);
    }

    if (this.boss.hp <= 0 && !this.finished) {
      this.finished = true;
      this.endDelayTimer = 1.15;
      this.pendingResult = {
        victory: true,
        zoneId: this.zone?.id,
        elapsedSec: Math.round(this.elapsed),
        totalDamage: this.totalDamageDealt,
      };
      this.triggerShake(20, 0.8);
      this.triggerFlash('#fbbf24', 0.45);
      this.spawnParticles(bp.x, bp.y, 65, { color: '#f97316', minSpd: 100, maxSpd: 420, maxSize: 8 });
      this.spawnParticles(bp.x, bp.y, 40, { color: '#fde047', minSpd: 80, maxSpd: 320, maxSize: 6 });
      this.shockwaves.push({ x: bp.x, y: bp.y, r: 24, maxR: 320, color: '#fb923c', life: 0, maxLife: 0.7 });
      this.emitHud(true);
    }
  }

  applyDamageToAlly(ally, rawDmg) {
    if (!ally.alive || this.finished) return;
    let dmg = Math.max(15, rawDmg - ally.def * 0.35);
    if (this.aegisShieldTimer > 0) {
      dmg *= 0.4; // Chặn 60% ST
    }
    dmg = Math.round(dmg);
    ally.hp = Math.max(0, ally.hp - dmg);
    ally.hitFlash = 0.14;
    ally.recoilX = -9;

    const pos = this.getUnitPos(ally);
    this.spawnFloatText(
      pos.x,
      pos.y - 42,
      this.aegisShieldTimer > 0 ? `🛡️ -${dmg}` : `-${dmg}`,
      this.aegisShieldTimer > 0 ? '#7dd3fc' : '#f87171',
      16
    );
    this.spawnParticles(pos.x, pos.y, 10, {
      color: this.aegisShieldTimer > 0 ? '#38bdf8' : '#ef4444',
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
          zoneId: this.zone?.id,
          elapsedSec: Math.round(this.elapsed),
          totalDamage: this.totalDamageDealt,
        };
        this.emitHud(true);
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
    if (this.screenFlash > 0) {
      this.screenFlash = Math.max(0, this.screenFlash - rawDt * 1.35);
    }

    // Nền tàn lửa trôi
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

    // Cập nhật timer kết thúc trận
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

    // Hồi Lò Phản Ứng + Cooldown kỹ năng
    this.reactor = Math.min(100, this.reactor + dt * 7.8);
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

    // AUTO kỹ năng thông minh
    if (this.autoSkills) {
      const avgHpPct =
        this.allies.reduce((s, a) => s + a.hp / a.maxHp, 0) / Math.max(1, this.allies.length);
      if (this.boss.isChargingMega && this.skillCooldowns.emp_pulse <= 0 && this.reactor >= 30) {
        this.triggerTacticalSkill('emp_pulse');
      } else if (avgHpPct < 0.72 && this.aegisShieldTimer <= 0 && this.skillCooldowns.aegis_shield <= 0 && this.reactor >= 25) {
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
      if (!ally.alive) continue;

      // Dư ảnh Striker lướt chém
      if (ally.dashActive) {
        ally.dashProgress += dt * 2.4;
        const pos = this.getUnitPos(ally);
        ally.afterimages.push({ x: pos.x, y: pos.y, alpha: 0.65 });
        if (ally.afterimages.length > 8) ally.afterimages.shift();
        if (ally.dashProgress >= 0.48 && !ally.dashStruck) {
          ally.dashStruck = true;
          const isCrit = Math.random() * 100 < ally.critRate + 15;
          const dmg = ally.atk * (isCrit ? 2.15 : 1.35) * odMult;
          this.applyDamageToBoss(dmg, isCrit);
          // Vệt chém chữ X plasma
          this.beams.push({
            type: 'slash',
            x: bossPos.x - 18,
            y: bossPos.y,
            color: '#f97316',
            life: 0,
            maxLife: 0.28,
          });
          this.spawnParticles(bossPos.x - 15, bossPos.y, 18, { color: '#fb923c', minSpd: 110, maxSpd: 310 });
          this.onSfx?.('slash');
        }
        if (ally.dashProgress >= 1) {
          ally.dashActive = false;
          ally.dashProgress = 0;
          ally.dashStruck = false;
        }
      }
      for (const ai of ally.afterimages) ai.alpha -= dt * 2.8;
      ally.afterimages = ally.afterimages.filter((ai) => ai.alpha > 0.04);

      ally.atkCd -= dt * ally.aspd * odMult;
      if (ally.atkCd <= 0) {
        ally.atkCd = randRange(0.95, 1.25);
        ally.energy = Math.min(100, ally.energy + 18);
        this.reactor = Math.min(100, this.reactor + 3.2);
        const pos = this.getUnitPos(ally);

        if (ally.id === 'aegis') {
          // Aegis-01 phóng 2 tên lửa vai vòng cung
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
              cy: Math.min(pos.y, bossPos.y) - randRange(95, 165) - m * 24,
              tx: bossPos.x + randRange(-38, 22),
              ty: bossPos.y + randRange(-45, 35),
              t: 0,
              dur: randRange(0.46, 0.62),
              dmg,
              isCrit,
              color: '#38bdf8',
            });
          }
          this.onSfx?.('missile');
        } else if (ally.id === 'valkyrie') {
          // Valkyrie-X bắn tia Laser xanh xuyên giáp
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
          this.applyDamageToBoss(dmg, isCrit);
          this.spawnParticles(bossPos.x - 18, bossPos.y, 14, { color: '#22d3ee', minSpd: 90, maxSpd: 260 });
          this.onSfx?.('beam');
        } else {
          // Striker-09 lao chém song kiếm plasma
          ally.dashActive = true;
          ally.dashProgress = 0;
          ally.dashStruck = false;
        }
      }
    }

    // Cập nhật Boss & Drone địch
    if (this.boss.hitFlash > 0) this.boss.hitFlash = Math.max(0, this.boss.hitFlash - rawDt);
    if (Math.abs(this.boss.recoilX) > 0.1) this.boss.recoilX *= Math.pow(0.05, rawDt);

    if (this.empStunTimer <= 0) {
      this.boss.atkTimer -= dt;
      if (this.boss.isChargingMega) {
        this.boss.megaWarningTimer -= dt;
        if (this.boss.megaWarningTimer <= 0) {
          this.boss.isChargingMega = false;
          this.boss.atkTimer = 2.6;
          this.triggerShake(13, 0.4);
          this.triggerFlash('#ef4444', 0.22);
          // Bắn pháo đỏ đồng loạt vào toàn bộ 3 Mecha
          for (const ally of this.allies) {
            if (!ally.alive) continue;
            const ap = this.getUnitPos(ally);
            this.projectiles.push({
              kind: 'boss_artillery',
              fromAlly: false,
              targetAlly: ally,
              x: bossPos.x - 45,
              y: bossPos.y - 30,
              sx: bossPos.x - 45,
              sy: bossPos.y - 30,
              cx: (bossPos.x + ap.x) * 0.5,
              cy: Math.min(bossPos.y, ap.y) - 110,
              tx: ap.x,
              ty: ap.y,
              t: 0,
              dur: 0.44,
              dmg: this.boss.atk * 1.35,
              color: '#ef4444',
            });
          }
          this.onSfx?.('boss_fire');
        }
      } else if (this.boss.atkTimer <= 0) {
        this.boss.chargeTimer += 1;
        if (this.boss.chargeTimer % 3 === 0) {
          // Cảnh báo đòn pháo đỏ toàn sân
          this.boss.isChargingMega = true;
          this.boss.megaWarningTimer = 1.15;
          this.spawnFloatText(bossPos.x, bossPos.y - 110, '⚠️ KHÓA PHÁO TỔNG LỰC!', '#f87171', 20);
        } else {
          this.boss.atkTimer = randRange(1.75, 2.25);
          const aliveList = this.allies.filter((a) => a.alive);
          const target = aliveList[0] || null; // Ưu tiên tank Aegis trước
          if (target) {
            const ap = this.getUnitPos(target);
            this.projectiles.push({
              kind: 'boss_bolt',
              fromAlly: false,
              targetAlly: target,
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
              dmg: this.boss.atk * 0.92,
              color: '#ef4444',
            });
          }
        }
      }

      // 2 Drone phụ bắn đạn đỏ
      for (const dr of this.boss.drones) {
        dr.angle += dt * 1.4;
        dr.cd -= dt;
        if (dr.cd <= 0) {
          dr.cd = randRange(2.2, 3.1);
          const aliveList = this.allies.filter((a) => a.alive);
          const target = aliveList[Math.floor(Math.random() * aliveList.length)];
          if (target) {
            const dx = bossPos.x + Math.cos(dr.angle) * dr.distX;
            const dy = bossPos.y + Math.sin(dr.angle * 0.8) * 28 + dr.distY * 0.65;
            const ap = this.getUnitPos(target);
            this.beams.push({
              type: 'laser',
              x1: dx,
              y1: dy,
              x2: ap.x + 15,
              y2: ap.y,
              color: '#f87171',
              width: 4,
              life: 0,
              maxLife: 0.16,
            });
            this.applyDamageToAlly(target, this.boss.atk * 0.32);
          }
        }
      }
    }

    this.updateVfx(dt);

    // Đẩy HUD mỗi ~80ms
    this.hudTimer += rawDt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHud(false);
    }
  }

  updateVfx(dt) {
    // Tên lửa & Đạn pháo bay cong Bezier
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt / p.dur;
      const u = clamp(p.t, 0, 1);
      const inv = 1 - u;
      p.x = inv * inv * p.sx + 2 * inv * u * p.cx + u * u * p.tx;
      p.y = inv * inv * p.sy + 2 * inv * u * p.cy + u * u * p.ty;

      // Vệt khói/tia lửa tên lửa
      if (Math.random() < 0.72) {
        this.spawnParticles(p.x, p.y, 1, {
          color: p.fromAlly ? '#7dd3fc' : '#f87171',
          minSpd: 8,
          maxSpd: 35,
          minSize: 2,
          maxSize: 4.2,
          minLife: 0.16,
          maxLife: 0.3,
          smoke: true,
        });
      }

      if (p.t >= 1) {
        if (p.fromAlly) {
          this.applyDamageToBoss(p.dmg, p.isCrit);
          this.spawnParticles(p.tx, p.ty, 14, { color: '#38bdf8', minSpd: 80, maxSpd: 260 });
          this.spawnParticles(p.tx, p.ty, 8, { color: '#fde047', minSpd: 60, maxSpd: 180 });
        } else if (p.targetAlly) {
          this.applyDamageToAlly(p.targetAlly, p.dmg);
          this.spawnParticles(p.tx, p.ty, 14, { color: '#ef4444', minSpd: 70, maxSpd: 230 });
        }
        this.projectiles.splice(i, 1);
      }
    }

    // Tia Laser & Vệt chém
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life += dt;
      if (this.beams[i].life >= this.beams[i].maxLife) this.beams.splice(i, 1);
    }

    // Sóng xung kích
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += dt;
      sw.r = sw.maxR * (sw.life / sw.maxLife);
      if (sw.life >= sw.maxLife) this.shockwaves.splice(i, 1);
    }

    // Hạt VFX
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.gravity * dt;
      if (pt.life >= pt.maxLife) this.particles.splice(i, 1);
    }

    // Số sát thương bay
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
      bossStunned: this.empStunTimer > 0,
      bossCharging: this.boss.isChargingMega,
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

    // Rung camera
    if (this.shakeTime > 0 && this.shakeMag > 0) {
      const sx = (Math.random() - 0.5) * 2 * this.shakeMag;
      const sy = (Math.random() - 0.5) * 2 * this.shakeMag;
      ctx.translate(sx, sy);
    }

    // 1. Nền Đấu Trường Cyber-Mecha
    if (this.images.bg) {
      const img = this.images.bg;
      const scale = Math.max(W / img.width, H / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);
      // Lớp phủ tối nhẹ tăng tương phản cho VFX Neon
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, 'rgba(3, 10, 22, 0.34)');
      grad.addColorStop(0.55, 'rgba(4, 14, 28, 0.14)');
      grad.addColorStop(1, 'rgba(2, 8, 18, 0.55)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#040c1a');
      grad.addColorStop(1, '#0b1e33');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // Lưới chiến thuật Hologram sàn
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

    // Tàn lửa nền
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

    // 2. Vẽ Boss Địch & 2 Drone
    this.renderBoss(ctx, W, H);

    // 3. Vẽ 3 Chiến Cơ Phe Ta
    this.renderAllies(ctx, W, H);

    // 4. Vòng Khiên Lục Giác Aegis bảo vệ đội hình
    if (this.aegisShieldTimer > 0) {
      this.renderAegisBarrier(ctx, W, H);
    }

    // 5. Additive VFX (Laser, Tên lửa, Sóng xung kích, Hạt)
    this.renderVfx(ctx, W, H);

    // 6. Cột Laser Quỹ Đạo & Khung Khóa Mục Tiêu HUD
    if (this.orbitalLockTimer > 0 || this.orbitalBeamTimer > 0) {
      this.renderOrbitalStrike(ctx, W, H);
    }

    // 7. Số sát thương bay
    this.renderFloatTexts(ctx);

    // 8. Chớp màn hình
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
    const unitBaseH = clamp(H * 0.30, 120, 230);
    for (const ally of this.allies) {
      const pos = this.getUnitPos(ally);
      const h = unitBaseH * ally.scale;
      const img = this.images[ally.id];
      const w = img ? (img.width / Math.max(1, img.height)) * h : h * 0.78;

      // Bệ hologram dưới chân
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
        ctx.strokeStyle = this.overdriveTimer > 0 ? '#f97316' : ally.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, w * 0.44, this.elapsed * 2, this.elapsed * 2 + Math.PI * 1.4);
        ctx.stroke();
      }
      ctx.restore();

      if (!ally.alive) continue;

      // Hào quang Quá Tải Cam Rực
      if (this.overdriveTimer > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const aura = ctx.createRadialGradient(pos.x, pos.y, 12, pos.x, pos.y, h * 0.62);
        aura.addColorStop(0, 'rgba(249, 115, 22, 0.42)');
        aura.addColorStop(0.6, 'rgba(251, 146, 60, 0.16)');
        aura.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, h * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Dư ảnh lướt chém của Striker-09
      if (ally.afterimages.length > 0 && img) {
        for (const ai of ally.afterimages) {
          ctx.save();
          ctx.globalAlpha = ai.alpha * 0.55;
          ctx.filter = 'hue-rotate(15deg) brightness(1.4)';
          ctx.drawImage(img, ai.x - w * 0.5, ai.y - h * 0.5, w, h);
          ctx.restore();
        }
      }

      // Tia lửa động cơ phản lực sau lưng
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

      // Vẽ sprite Mecha
      if (img) {
        ctx.save();
        if (ally.hitFlash > 0) {
          ctx.filter = 'brightness(2.2) saturate(0.5)';
        }
        ctx.drawImage(img, pos.x - w * 0.5, pos.y - h * 0.5, w, h);
        ctx.restore();
      }

      // Thanh HP mini trên đầu Mecha
      const barW = Math.min(92, w * 0.72);
      const barX = pos.x - barW * 0.5;
      const barY = pos.y - h * 0.54;
      ctx.fillStyle = 'rgba(2, 8, 18, 0.78)';
      ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
      const pct = clamp(ally.hp / ally.maxHp, 0, 1);
      ctx.fillStyle = pct > 0.4 ? '#22d3ee' : '#f97316';
      ctx.fillRect(barX, barY, barW * pct, 5);
    }
  }

  renderBoss(ctx, W, H) {
    const bp = this.getBossPos();
    const h = clamp(H * 0.52, 200, 390);
    const img = this.images.boss;
    const w = img ? (img.width / Math.max(1, img.height)) * h : h;

    // Bệ năng lượng đỏ dưới chân Boss
    ctx.save();
    ctx.translate(bp.x, bp.y + h * 0.42);
    ctx.scale(1, 0.32);
    const g = ctx.createRadialGradient(0, 0, 16, 0, 0, w * 0.62);
    g.addColorStop(0, this.empStunTimer > 0 ? 'rgba(192,132,252,0.55)' : 'rgba(239,68,68,0.48)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this.empStunTimer > 0 ? '#c084fc' : '#ef4444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.46, -this.elapsed * 1.4, -this.elapsed * 1.4 + Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();

    // Cảnh báo tia khóa pháo đỏ khi Boss nạp đòn tổng lực
    if (this.boss.isChargingMega) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(239, 68, 68, ${0.45 + Math.sin(this.elapsed * 26) * 0.3})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 6]);
      for (const a of this.allies) {
        if (!a.alive) continue;
        const ap = this.getUnitPos(a);
        ctx.beginPath();
        ctx.moveTo(bp.x - 45, bp.y - 30);
        ctx.lineTo(ap.x, ap.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Vẽ Boss (lật nhẹ hoặc vẽ thẳng hướng trái — ảnh boss đã hướng chiến đấu)
    if (img && this.boss.hp > 0) {
      ctx.save();
      if (this.boss.hitFlash > 0) {
        ctx.filter = 'brightness(2.1) contrast(1.15)';
      } else if (this.empStunTimer > 0) {
        ctx.filter = 'hue-rotate(240deg) brightness(1.15)';
      }
      ctx.drawImage(img, bp.x - w * 0.5, bp.y - h * 0.5, w, h);
      ctx.restore();
    }

    // 2 Drone vệ tinh bay quanh Boss
    if (this.boss.hp > 0) {
      for (const dr of this.boss.drones) {
        const dx = bp.x + Math.cos(dr.angle) * dr.distX;
        const dy = bp.y + Math.sin(dr.angle * 0.8) * 28 + dr.distY * 0.65;
        ctx.save();
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(dx, dy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(dx - 3, dy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Tia sét tím EMP bao quanh Boss khi bị tê liệt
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

    // Hoa văn lục giác trên mặt khiên
    ctx.strokeStyle = `rgba(186, 230, 253, ${alpha * 0.55})`;
    ctx.lineWidth = 1.4;
    for (let j = -3; j <= 3; j++) {
      const hy = cy + j * (ry * 0.24);
      const hx = cx + Math.cos((j / 4) * 1.1) * rx * 0.65;
      ctx.beginPath();
      for (let side = 0; side < 6; side++) {
        const ang = (side * Math.PI) / 3 + this.elapsed * 0.6;
        const px = hx + Math.cos(ang) * 16;
        const py = hy + Math.sin(ang) * 16;
        if (side === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  renderOrbitalStrike(ctx, W, H) {
    const bp = this.getBossPos();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Khung HUD Khóa Mục Tiêu xoay
    if (this.orbitalLockTimer > 0 || this.orbitalBeamTimer > 0.6) {
      const r = 74 + Math.sin(this.elapsed * 24) * 6;
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, r, this.elapsed * 4, this.elapsed * 4 + Math.PI * 1.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, r * 0.68, -this.elapsed * 5, -this.elapsed * 5 + Math.PI * 1.2);
      ctx.stroke();
      // Đường chữ thập khóa tâm
      ctx.beginPath();
      ctx.moveTo(bp.x - r - 18, bp.y);
      ctx.lineTo(bp.x - r * 0.4, bp.y);
      ctx.moveTo(bp.x + r * 0.4, bp.y);
      ctx.lineTo(bp.x + r + 18, bp.y);
      ctx.moveTo(bp.x, bp.y - r - 18);
      ctx.lineTo(bp.x, bp.y - r * 0.4);
      ctx.moveTo(bp.x, bp.y + r * 0.4);
      ctx.lineTo(bp.x, bp.y + r + 18);
      ctx.stroke();

      ctx.font = '800 13px "Be Vietnam Pro", sans-serif';
      ctx.fillStyle = '#a5f3fc';
      ctx.textAlign = 'center';
      ctx.fillText('TARGET LOCKED // ORBITAL STRIKE', bp.x, bp.y - r - 24);
    }

    // Cột Laser Quỹ Đạo khổng lồ giáng từ bầu trời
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

      // Quả cầu năng lượng nổ chân cột laser
      const orb = ctx.createRadialGradient(bp.x, bp.y + 40, 10, bp.x, bp.y + 40, 150 * k);
      orb.addColorStop(0, '#ffffff');
      orb.addColorStop(0.4, '#22d3ee');
      orb.addColorStop(1, 'rgba(34,211,238,0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y + 40, 150 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  renderVfx(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Sóng xung kích
    for (const sw of this.shockwaves) {
      const alpha = 1 - sw.life / sw.maxLife;
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 5 * alpha + 1.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Laser & Chém Plasma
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

    // Tên lửa & Đạn pháo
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

    // Hạt VFX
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
