import { BOSS_CLASSES } from '../../../shared/bossClasses.js';
import {
  CHUNK_SIZE,
  CORE_WORLD_RADIUS,
  getRegionAt,
  SAFE_ZONE_RADIUS,
  TELEPORT_STELES,
  WORLD_MOB_TYPES,
  WORLD_NPCS,
} from '../../../shared/tutienWorld.js';
import {
  computeHeroVisualLoadout,
  drawHeroBackWingsAndHalo,
  drawMagicRuneCircle25D,
  drawOrbitingArtifact25D,
} from './HeroStageCanvas.js';
import { SkillVfxEngine } from './SkillVfxEngine.js';

const MAX_PARTICLES = 180;
const MAX_ACTIVE_MOBS = 24;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function hash2D(x, y, seed = 1337) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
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
 * Động Cơ Thế Giới Mở Tu Tiên 20km² Vô Hạn (Góc nhìn 45° Võ Lâm Truyền Kỳ / Kiếm Thế) — 60 FPS.
 * - Chunk Streaming 1024×1024 px deterministic vô hạn (5 vùng lõi + Vô Tận Hoang Nguyên).
 * - Y-Sorting 2.5D chuẩn (chạy lòn sau tán cây đào, đình cổ, bụi trúc tự nhiên).
 * - WASD + Click-to-Move + Virtual Joystick + Khinh Công (nhảy tách trục Z + tàn ảnh) + Ngự Kiếm Phi Hành.
 * - Đồng bộ 100% Nhân Vật + Trận Pháp/Cánh/Pháp Bảo N/R/SR/SSR/UR từ Sử Thi Giới.
 */
export class TuTienOpenWorld {
  constructor(canvasEl, options = {}) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.miniCanvas = options.miniCanvas || null;
    this.miniCtx = this.miniCanvas ? this.miniCanvas.getContext('2d') : null;

    this.onHudTick = options.onHudTick || null;
    this.onMobKilled = options.onMobKilled || null;
    this.onNpcInteract = options.onNpcInteract || null;
    this.onSteleDiscovered = options.onSteleDiscovered || null;
    this.onOpenWorldMap = options.onOpenWorldMap || null;
    this.onSfx = options.onSfx || null;

    this.width = 1280;
    this.height = 720;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.running = false;
    this.rafId = null;
    this.lastTime = 0;
    this.elapsed = 0;
    this.hudTickTimer = 0;

    // Dữ liệu nhân vật đồng bộ từ Sử Thi + Tu Tiên
    this.displayName = options.displayName || 'Tiên Tu';
    this.classId = 'swordmage';
    this.realmTitle = 'LUYỆN KHÍ KỲ - Tầng 1';
    this.realmColor = '#94a3b8';
    this.visualLoadout = computeHeroVisualLoadout(null, null);
    this.unlockedSteles = new Set(['stele_town']);
    this.questHints = { mainQuest: null, dailyQuests: [] };

    // Thực thể Người Chơi
    this.player = {
      x: Number(options.startPos?.x) || 0,
      y: Number(options.startPos?.y) || 110,
      z: 0, // Độ cao Khinh Công
      vz: 0,
      vx: 0,
      vy: 0,
      facing: 1, // 1 phải, -1 trái
      speed: 255,
      hp: 15000,
      maxHp: 15000,
      mp: 1000,
      maxMp: 1000,
      rage: 30,
      atk: 1200,
      def: 400,
      critRate: 25,
      critDmg: 175,
      walkPhase: 0,
      khinhCongTimer: 0,
      khinhCongCd: 0,
      khinhCongDx: 1,
      khinhCongDy: 0,
      flyingMode: false,
      speedBuffTimer: 0,
      basicCd: 0,
      skill1Cd: 0,
      ultiCd: 0,
      afterimages: [],
      attackSwingTimer: 0,
    };

    // Camera mượt bám theo nhân vật
    this.cam = { x: this.player.x, y: this.player.y };
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.screenFlash = 0;
    this.screenFlashColor = '#fde047';

    // Điều khiển
    this.keys = new Set();
    this.joyVec = { x: 0, y: 0 };
    this.clickTarget = null; // { x, y, life }
    this.pendingNpcTalkId = null;
    this.autoCombat = false;
    this.autoQuestTarget = null; // { x, y, type: 'talk'|'kill'|'realm', npcId, mobIds, title }

    // Thế giới & Chunk Streaming
    this.chunks = new Map();
    this.mobs = [];
    this.orbs = []; // Hạt Tiên Nguyên xanh ngọc hút về người
    this.particles = [];
    this.shockwaves = [];
    this.floatTexts = [];
    this.petals = []; // Cánh hoa đào / linh khí bay
    this.thunderBolts = []; // Thiên Lôi Đột Phá

    for (let i = 0; i < 32; i++) {
      this.petals.push({
        x: Math.random(),
        y: Math.random(),
        vx: -0.02 - Math.random() * 0.03,
        vy: 0.02 + Math.random() * 0.04,
        rot: Math.random() * Math.PI * 2,
        size: 3 + Math.random() * 4,
      });
    }

    this.images = { heroes: {}, props: {}, artifact: null };
    this.skillVfx = new SkillVfxEngine();

    this.bindInputs();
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
    this.spawnNearbyMobs(true);
    this.lastTime = performance.now();
    this.emitHud(true);

    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(dt);
      this.render();
      this.renderMiniMap();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  async loadAssets() {
    const classIds = ['knight', 'archer', 'lancer', 'assassin', 'swordmage', 'berserker'];
    const propKeys = [
      ['peach', '/images/tutien_world/env/prop_peach_tree.png'],
      ['pavilion', '/images/tutien_world/env/prop_pavilion.png'],
      ['stele', '/images/tutien_world/env/prop_stele.png'],
      ['bamboo', '/images/tutien_world/env/prop_bamboo.png'],
      ['crystal', '/images/tutien_world/env/prop_crystal_rock.png'],
      ['lantern', '/images/tutien_world/env/prop_lantern.png'],
    ];

    const heroImgs = await Promise.all(
      classIds.map((cid) => loadImg(`/images/tutien_world/heroes/iso_${cid}.png`))
    );
    classIds.forEach((cid, i) => {
      this.images.heroes[cid] = heroImgs[i];
    });

    const propImgs = await Promise.all(propKeys.map(([, src]) => loadImg(src)));
    propKeys.forEach(([k], i) => {
      this.images.props[k] = propImgs[i];
    });
  }

  /**
   * Đồng bộ Nhân Vật, Trang Bị (N/R/SR/SSR/UR), Chỉ Số & Cảnh Giới từ Backend!
   */
  syncHeroProfile({ displayName, bossRpg, world, cultivation, mainQuest, dailyQuests } = {}) {
    if (displayName) this.displayName = displayName;
    if (cultivation) {
      this.realmTitle = cultivation.fullTitle || this.realmTitle;
      this.realmColor = cultivation.color || this.realmColor;
    }
    if (world?.unlockedSteles) {
      this.unlockedSteles = new Set(world.unlockedSteles);
    }
    this.questHints = { mainQuest: mainQuest || null, dailyQuests: dailyQuests || [] };

    if (bossRpg?.profile) {
      const cid = BOSS_CLASSES[bossRpg.profile.classId] ? bossRpg.profile.classId : 'swordmage';
      this.classId = cid;
      const stats = bossRpg.stats || {};
      const prevMax = this.player.maxHp || 15000;
      const hpRatio = clamp(this.player.hp / Math.max(1, prevMax), 0.2, 1);

      this.player.maxHp = Math.max(8000, Number(stats.hp) || 15000);
      this.player.hp = Math.round(this.player.maxHp * hpRatio);
      this.player.atk = Math.max(800, Number(stats.atk) || 1200);
      this.player.def = Math.max(200, Number(stats.def) || 400);
      this.player.critRate = Math.max(15, Number(stats.critRate) || 25);
      this.player.critDmg = Math.max(150, Number(stats.critDmg) || 175);

      this.visualLoadout = computeHeroVisualLoadout(bossRpg.profile, stats);
      if (this.visualLoadout?.orbitArtifact?.icon) {
        loadImg(this.visualLoadout.orbitArtifact.icon).then((img) => {
          this.images.artifact = img;
        });
      } else {
        this.images.artifact = null;
      }
    }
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

  bindInputs() {
    this._onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      const k = e.code;
      this.keys.add(k);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) {
        this.clickTarget = null;
        this.autoQuestTarget = null;
      }
      if (k === 'Space') {
        e.preventDefault();
        this.triggerKhinhCong();
      } else if (k === 'KeyJ') {
        this.triggerAttack('basic');
      } else if (k === 'KeyQ') {
        this.triggerAttack('skill1');
      } else if (k === 'KeyR') {
        this.triggerAttack('ulti');
      } else if (k === 'KeyF') {
        this.interactNearestNpc();
      } else if (k === 'KeyM') {
        this.onOpenWorldMap?.();
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onPointerDown = (e) => {
      if (e.button !== 0) return;
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const wx = sx - this.width * 0.5 + this.cam.x;
      const wy = sy - this.height * 0.5 + this.cam.y;

      // Kiểm tra click trúng NPC?
      for (const npc of WORLD_NPCS) {
        if (Math.hypot(wx - npc.x, wy - (npc.y - 36)) <= 56) {
          this.autoQuestTarget = null;
          if (Math.hypot(this.player.x - npc.x, this.player.y - npc.y) <= 180) {
            this.onNpcInteract?.(npc);
          } else {
            this.clickTarget = { x: npc.x, y: npc.y + 42, life: 1.2 };
            this.pendingNpcTalkId = npc.id;
          }
          return;
        }
      }

      // Click mặt đất -> di chuyển chuẩn Võ Lâm (vòng tròn xanh)
      this.pendingNpcTalkId = null;
      this.autoQuestTarget = null;
      this.clickTarget = { x: wx, y: wy, life: 1.0 };
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
  }

  setJoystickVector(dx, dy) {
    this.joyVec.x = clamp(dx, -1, 1);
    this.joyVec.y = clamp(dy, -1, 1);
    if (Math.hypot(dx, dy) > 0.15) {
      this.clickTarget = null;
      this.autoQuestTarget = null;
    }
  }

  setAutoCombat(enabled) {
    this.autoCombat = Boolean(enabled);
    this.emitHud(true);
  }

  setFlyingMode(enabled) {
    this.player.flyingMode = Boolean(enabled);
    this.emitHud(true);
  }

  teleportTo(x, y, label = '') {
    this.player.x = Number(x) || 0;
    this.player.y = Number(y) || 0;
    this.cam.x = this.player.x;
    this.cam.y = this.player.y;
    this.clickTarget = null;
    this.autoQuestTarget = null;
    this.shockwaves.push({ x: this.player.x, y: this.player.y, r: 15, maxR: 150, color: '#2dd4bf', life: 0, maxLife: 0.55 });
    this.spawnParticles(this.player.x, this.player.y, 26, { color: '#5eead4', minSpd: 60, maxSpd: 210 });
    if (label) {
      this.spawnFloatText(this.player.x, this.player.y - 80, `🌀 Dịch chuyển: ${label}`, '#5eead4', 20);
    }
    this.spawnNearbyMobs(true);
    this.emitHud(true);
  }

  /**
   * Tự Tìm Đường Nhiệm Vụ (Auto-Quest): chạy thẳng tới NPC hoặc bãi quái + tự bật Ngự Kiếm & Tự Đánh!
   */
  startAutoQuest(quest) {
    if (!quest || !quest.targetPos) return;
    const goNpc = quest.readyToClaim || quest.objectiveType === 'talk' || quest.objectiveType === 'realm';
    const npc = WORLD_NPCS.find((n) => n.id === quest.npcId) || WORLD_NPCS[0];
    const dest = goNpc ? { x: npc.x, y: npc.y + 40 } : quest.targetPos;

    this.autoQuestTarget = {
      x: dest.x,
      y: dest.y,
      mode: goNpc ? 'npc' : 'hunt',
      npcId: npc.id,
      mobIds: quest.targetMobIds || [],
      title: quest.title,
    };
    this.clickTarget = null;
    this.player.flyingMode = true; // Bật Đằng Vân / Ngự Kiếm chạy nhanh!
    this.spawnFloatText(this.player.x, this.player.y - 82, `🧭 Tự tìm đường: ${quest.title}`, '#fde047', 17);
    this.emitHud(true);
  }

  interactNearestNpc() {
    let best = null;
    let bestDist = 220;
    for (const npc of WORLD_NPCS) {
      const d = Math.hypot(this.player.x - npc.x, this.player.y - npc.y);
      if (d < bestDist) {
        bestDist = d;
        best = npc;
      }
    }
    if (best) {
      this.onNpcInteract?.(best);
      return true;
    }
    return false;
  }

  applyElixirEffect(elixirId) {
    if (elixirId === 'hp_pill') {
      const heal = Math.round(this.player.maxHp * 0.45);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.spawnFloatText(this.player.x, this.player.y - 74, `🔴 +${heal.toLocaleString('vi-VN')} HP`, '#4ade80', 19);
      this.spawnParticles(this.player.x, this.player.y - 25, 18, { color: '#4ade80', minSpd: 40, maxSpd: 140 });
    } else if (elixirId === 'mp_pill') {
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + Math.round(this.player.maxMp * 0.6));
      this.player.rage = Math.min(100, this.player.rage + 35);
      this.spawnFloatText(this.player.x, this.player.y - 74, `🔵 +60% MP & +35 NỘ`, '#38bdf8', 19);
      this.spawnParticles(this.player.x, this.player.y - 25, 18, { color: '#38bdf8', minSpd: 40, maxSpd: 140 });
    } else if (elixirId === 'speed_pill') {
      this.player.speedBuffTimer = 60;
      this.player.flyingMode = true;
      this.spawnFloatText(this.player.x, this.player.y - 74, `💨 THẦN HÀNH ĐẰNG VÂN (+40% TỐC 60s)`, '#fde047', 19);
    }
    this.emitHud(true);
  }

  /**
   * KỸ NĂNG KHINH CÔNG / NHẢY VỌT (Space): tách độ cao Z khỏi bóng đổ + 4 tàn ảnh + sóng đáp đất!
   */
  triggerKhinhCong() {
    if (this.player.khinhCongCd > 0 || this.player.khinhCongTimer > 0) return false;
    let dx = this.player.vx;
    let dy = this.player.vy;
    const mag = Math.hypot(dx, dy);
    if (mag < 10) {
      dx = this.player.facing;
      dy = 0;
    } else {
      dx /= mag;
      dy /= mag;
    }

    this.player.khinhCongDx = dx;
    this.player.khinhCongDy = dy;
    this.player.khinhCongTimer = 0.56;
    this.player.khinhCongCd = this.player.speedBuffTimer > 0 ? 1.4 : 2.6;
    this.player.vz = 560;
    this.shockwaves.push({ x: this.player.x, y: this.player.y, r: 10, maxR: 78, color: '#5eead4', life: 0, maxLife: 0.38 });
    this.spawnParticles(this.player.x, this.player.y, 16, { color: '#a7f3d0', minSpd: 60, maxSpd: 190 });
    this.onSfx?.('dash');
    this.emitHud(true);
    return true;
  }

  /**
   * THIÊN LÔI GIÁNG THẾ KHI ĐỘT PHÁ CẢNH GIỚI!
   */
  triggerBreakthroughLightning(newTitle = 'ĐỘT PHÁ THÀNH CÔNG!') {
    this.thunderBolts.push({ x: this.player.x, y: this.player.y, life: 0, maxLife: 0.95 });
    this.shockwaves.push({ x: this.player.x, y: this.player.y, r: 18, maxR: 260, color: '#fde047', life: 0, maxLife: 0.75 });
    this.shockwaves.push({ x: this.player.x, y: this.player.y, r: 10, maxR: 185, color: '#22d3ee', life: 0, maxLife: 0.6 });
    this.spawnParticles(this.player.x, this.player.y - 30, 52, { color: '#fde047', minSpd: 90, maxSpd: 360, maxSize: 6 });
    this.spawnParticles(this.player.x, this.player.y - 30, 32, { color: '#38bdf8', minSpd: 80, maxSpd: 290, maxSize: 5 });
    this.shakeMag = 16;
    this.shakeTime = 0.55;
    this.screenFlashColor = '#fef08a';
    this.screenFlash = 0.48;
    this.player.hp = this.player.maxHp;
    this.player.mp = this.player.maxMp;
    this.spawnFloatText(this.player.x, this.player.y - 120, `⚡ ĐỘ KIẾP THÀNH CÔNG: ${newTitle}`, '#fde047', 24);
  }

  /**
   * Chiến đấu thực chiến góc nhìn trên: Đánh thường (J) / Chiêu 1 (Q) / Tuyệt Kỹ (R)
   */
  triggerAttack(slot = 'basic') {
    if (slot === 'basic' && this.player.basicCd > 0) return false;
    if (slot === 'skill1' && (this.player.skill1Cd > 0 || this.player.mp < 90)) return false;
    if (slot === 'ulti' && (this.player.ultiCd > 0 || this.player.rage < 100)) return false;

    const range = slot === 'ulti' ? 360 : slot === 'skill1' ? 280 : 195;
    let nearest = null;
    let bestD = range + 140;
    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      const d = Math.hypot(m.x - this.player.x, m.y - this.player.y);
      if (d < bestD) {
        bestD = d;
        nearest = m;
      }
    }

    if (nearest) {
      this.player.facing = nearest.x >= this.player.x ? 1 : -1;
    }

    if (slot === 'basic') {
      this.player.basicCd = 0.42;
      this.player.rage = Math.min(100, this.player.rage + 12);
    } else if (slot === 'skill1') {
      this.player.skill1Cd = 4.2;
      this.player.mp = Math.max(0, this.player.mp - 90);
      this.player.rage = Math.min(100, this.player.rage + 24);
    } else if (slot === 'ulti') {
      this.player.ultiCd = 11;
      this.player.rage = 0;
      this.shakeMag = 12;
      this.shakeTime = 0.4;
      this.screenFlashColor = BOSS_CLASSES[this.classId]?.accent || '#fde047';
      this.screenFlash = 0.28;
    }

    this.player.attackSwingTimer = 0.25;
    const screenHero = this.worldToScreen(this.player.x, this.player.y - this.player.z);
    const targetWorld = nearest
      ? { x: nearest.x, y: nearest.y }
      : { x: this.player.x + this.player.facing * 145, y: this.player.y };
    const screenTarget = this.worldToScreen(targetWorld.x, targetWorld.y);

    this.skillVfx.castSkill({
      classId: this.classId,
      slot,
      heroPos: screenHero,
      bossPos: screenTarget,
      W: this.width,
      H: this.height,
    });
    this.onSfx?.(slot);

    // Gây sát thương lên quái trong tầm đánh (AoE cho Chiêu 1 & Tuyệt Kỹ)
    const mult = slot === 'ulti' ? 4.4 : slot === 'skill1' ? 2.15 : 1.0;
    const aoeRadius = slot === 'ulti' ? 320 : slot === 'skill1' ? 220 : 120;
    let hitAny = false;

    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      const dist = Math.hypot(m.x - targetWorld.x, m.y - targetWorld.y);
      const distHero = Math.hypot(m.x - this.player.x, m.y - this.player.y);
      if (dist <= aoeRadius || (m === nearest && distHero <= range + 50)) {
        hitAny = true;
        const isCrit = Math.random() * 100 < this.player.critRate + (slot === 'ulti' ? 30 : 0);
        const dmg = Math.max(
          50,
          Math.round(this.player.atk * mult * (isCrit ? this.player.critDmg / 100 : 1) * (0.94 + Math.random() * 0.14))
        );
        m.hp = Math.max(0, m.hp - dmg);
        m.hitFlash = 0.16;
        m.aggro = true;
        this.spawnFloatText(
          m.x,
          m.y - m.radius - 16,
          isCrit ? `CRIT! ${dmg.toLocaleString('vi-VN')}` : `${dmg.toLocaleString('vi-VN')}`,
          isCrit ? '#fde047' : '#ffffff',
          isCrit ? 22 : 16
        );
        this.spawnParticles(m.x, m.y - 20, isCrit ? 14 : 7, {
          color: isCrit ? '#fde047' : '#5eead4',
          minSpd: 60,
          maxSpd: 210,
        });

        if (m.hp <= 0) {
          this.handleMobDeath(m);
        }
      }
    }

    // Nếu mặc đồ UR, mỗi đòn Tuyệt Kỹ/Chiêu 1 nổ thêm tia sét Lượng Tử!
    if (hitAny && (this.visualLoadout?.urCount || 0) >= 1 && slot !== 'basic') {
      this.shockwaves.push({ x: targetWorld.x, y: targetWorld.y, r: 12, maxR: 150, color: '#22d3ee', life: 0, maxLife: 0.4 });
    }
    this.emitHud(true);
    return true;
  }

  handleMobDeath(mob) {
    // Rớt 3-7 Hạt Tiên Nguyên xanh ngọc tự bay hút về người!
    const orbCount = mob.isBoss ? 10 : 4;
    for (let i = 0; i < orbCount; i++) {
      this.orbs.push({
        x: mob.x + (Math.random() - 0.5) * 44,
        y: mob.y + (Math.random() - 0.5) * 32,
        vx: (Math.random() - 0.5) * 140,
        vy: (Math.random() - 0.5) * 140,
        age: 0,
      });
    }
    this.spawnParticles(mob.x, mob.y - 16, mob.isBoss ? 48 : 18, {
      color: mob.isBoss ? '#fde047' : '#2dd4bf',
      minSpd: 70,
      maxSpd: 280,
    });
    if (mob.isBoss) {
      this.shockwaves.push({ x: mob.x, y: mob.y, r: 20, maxR: 220, color: '#fde047', life: 0, maxLife: 0.65 });
      this.shakeMag = 14;
      this.shakeTime = 0.45;
      this.spawnFloatText(mob.x, mob.y - 95, `👑 HẠ ĐẠI BOSS: ${mob.name}!`, '#fde047', 23);
    }

    const dist = Math.hypot(mob.x, mob.y);
    const distanceBonus = dist > CORE_WORLD_RADIUS ? Math.min(2.2, 1.25 + (dist - CORE_WORLD_RADIUS) / 14000) : 1.0;

    this.onMobKilled?.({
      mobId: mob.typeId,
      isBoss: mob.isBoss,
      distanceBonus,
      x: Math.round(this.player.x),
      y: Math.round(this.player.y),
    });
  }

  // ===== CHUNK STREAMING 1024×1024 PX =====
  getOrGenerateChunk(cx, cy) {
    const key = `${cx},${cy}`;
    if (this.chunks.has(key)) return this.chunks.get(key);

    const originX = cx * CHUNK_SIZE;
    const originY = cy * CHUNK_SIZE;
    const centerX = originX + CHUNK_SIZE * 0.5;
    const centerY = originY + CHUNK_SIZE * 0.5;
    const region = getRegionAt(centerX, centerY);

    const props = [];
    const patches = [];
    const ponds = [];

    // 1. Tạo thảm cỏ / đá trang trí nền deterministic
    for (let i = 0; i < 10; i++) {
      const px = originX + hash2D(cx * 17 + i, cy * 31 + i, 101) * CHUNK_SIZE;
      const py = originY + hash2D(cx * 29 + i, cy * 13 + i, 202) * CHUNK_SIZE;
      const r = 65 + hash2D(cx + i, cy - i, 303) * 145;
      patches.push({ x: px, y: py, r, light: hash2D(cx, cy, 404 + i) > 0.5 });
    }

    // 2. Hồ Sen Linh Khí tại Vân Hải Tiên Sơn & Thanh Vân Trấn
    if (
      (region.id === 'van_hai_tien_son' || region.id === 'thanh_van_tran') &&
      hash2D(cx, cy, 777) > 0.55 &&
      Math.hypot(centerX, centerY) > 450
    ) {
      ponds.push({
        x: originX + 260 + hash2D(cx, cy, 778) * 500,
        y: originY + 260 + hash2D(cx, cy, 779) * 500,
        rx: 140 + hash2D(cx, cy, 780) * 90,
        ry: 85 + hash2D(cx, cy, 781) * 55,
      });
    }

    // 3. Đặt vật thể cổ trang cố định cho Thanh Vân Trấn quanh (0,0)
    if (cx === 0 && cy === 0) {
      props.push({ kind: 'pavilion', x: 390, y: -230, scale: 1.05 });
      props.push({ kind: 'lantern', x: 140, y: -230, scale: 0.44 });
      props.push({ kind: 'lantern', x: -140, y: -230, scale: 0.44 });
      props.push({ kind: 'peach', x: 510, y: 120, scale: 0.92 });
      props.push({ kind: 'peach', x: -460, y: -320, scale: 0.88 });
    } else if (cx === -1 && cy === 0) {
      props.push({ kind: 'pavilion', x: -440, y: 240, scale: 0.95 });
      props.push({ kind: 'lantern', x: -240, y: 120, scale: 0.44 });
      props.push({ kind: 'peach', x: -640, y: -140, scale: 0.96 });
    } else {
      // Sinh cảnh ngẫu nhiên theo vùng địa danh!
      const count = region.id === 'thanh_van_tran' ? 4 : 7;
      for (let i = 0; i < count; i++) {
        const wx = originX + 70 + hash2D(cx * 37 + i, cy * 53 + i, 511) * (CHUNK_SIZE - 140);
        const wy = originY + 70 + hash2D(cx * 41 + i, cy * 67 + i, 619) * (CHUNK_SIZE - 140);
        // Không đè lên NPC hoặc Bia Truyền Tống
        if (Math.hypot(wx, wy) < 380) continue;
        if (TELEPORT_STELES.some((s) => Math.hypot(wx - s.x, wy - s.y) < 170)) continue;

        const roll = hash2D(cx * 19 + i, cy * 23 + i, 809);
        let kind = 'peach';
        let scale = 0.72 + roll * 0.34;
        if (region.id === 'dao_hoa_lam') {
          kind = roll < 0.72 ? 'peach' : roll < 0.88 ? 'lantern' : 'pavilion';
          if (kind === 'lantern') scale = 0.42;
        } else if (region.id === 'truc_lam_kiem_coc') {
          kind = roll < 0.65 ? 'bamboo' : roll < 0.92 ? 'crystal' : 'lantern';
          if (kind === 'lantern') scale = 0.42;
        } else if (region.id === 'van_hai_tien_son') {
          kind = roll < 0.35 ? 'peach' : roll < 0.65 ? 'crystal' : roll < 0.85 ? 'pavilion' : 'lantern';
          if (kind === 'lantern') scale = 0.42;
        } else if (region.id === 'u_minh_huyet_coc') {
          kind = roll < 0.55 ? 'crystal' : roll < 0.82 ? 'lantern' : 'bamboo';
          if (kind === 'lantern') scale = 0.46;
        } else {
          // Vô Tận Hoang Nguyên
          kind = roll < 0.4 ? 'crystal' : roll < 0.7 ? 'bamboo' : roll < 0.9 ? 'peach' : 'pavilion';
        }
        props.push({ kind, x: wx, y: wy, scale });
      }
    }

    const chunk = { cx, cy, key, originX, originY, region, props, patches, ponds };
    this.chunks.set(key, chunk);
    return chunk;
  }

  pruneFarChunks() {
    const pcx = Math.floor(this.player.x / CHUNK_SIZE);
    const pcy = Math.floor(this.player.y / CHUNK_SIZE);
    for (const [key, ch] of this.chunks.entries()) {
      if (Math.abs(ch.cx - pcx) > 3 || Math.abs(ch.cy - pcy) > 3) {
        this.chunks.delete(key);
      }
    }
  }

  spawnNearbyMobs(force = false) {
    // Xóa quái chết hoặc quá xa (> 1700px)
    this.mobs = this.mobs.filter(
      (m) => m.hp > 0 && (m.isBoss || Math.hypot(m.x - this.player.x, m.y - this.player.y) < 1700)
    );

    // Đảm bảo 2 Đại Boss Dã Ngoại luôn xuất hiện khi người chơi tới gần!
    for (const bossId of ['boss_van_hai', 'boss_huyet_ma']) {
      const def = WORLD_MOB_TYPES[bossId];
      if (!def?.spawnPos) continue;
      const d = Math.hypot(this.player.x - def.spawnPos.x, this.player.y - def.spawnPos.y);
      if (d < 1500 && !this.mobs.some((m) => m.typeId === bossId && m.hp > 0)) {
        this.mobs.push({
          uid: `${bossId}_${Date.now()}`,
          typeId: bossId,
          name: def.name,
          level: def.level,
          isBoss: true,
          x: def.spawnPos.x,
          y: def.spawnPos.y,
          homeX: def.spawnPos.x,
          homeY: def.spawnPos.y,
          hp: def.hp,
          maxHp: def.hp,
          atk: def.atk,
          speed: def.speed,
          radius: def.radius,
          color: def.color,
          bodyColor: def.bodyColor,
          hitFlash: 0,
          atkCd: 1.5,
          aggro: false,
          facing: -1,
          phase: Math.random() * 6,
        });
      }
    }

    const region = getRegionAt(this.player.x, this.player.y);
    if (region.safeZone) return;

    const targetCount = force ? 14 : MAX_ACTIVE_MOBS;
    if (this.mobs.length >= targetCount) return;

    const poolByRegion = {
      dao_hoa_lam: ['yeu_lang', 'ho_yeu'],
      truc_lam_kiem_coc: ['kiem_hon', 'khoi_loi'],
      van_hai_tien_son: ['loi_tuong', 'hac_yeu'],
      u_minh_huyet_coc: ['huyet_ma', 'ta_tu'],
      vo_tan_hoang_nguyen: ['huyet_ma', 'ta_tu', 'loi_tuong', 'kiem_hon'],
    };
    const pool = poolByRegion[region.id] || ['yeu_lang'];

    const toSpawn = Math.min(6, targetCount - this.mobs.length);
    for (let i = 0; i < toSpawn; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 340 + Math.random() * 760;
      const sx = this.player.x + Math.cos(ang) * dist;
      const sy = this.player.y + Math.sin(ang) * dist;
      if (Math.hypot(sx, sy) < SAFE_ZONE_RADIUS + 140) continue;

      const typeId = pool[Math.floor(Math.random() * pool.length)];
      const def = WORLD_MOB_TYPES[typeId];
      const outerMult =
        Math.hypot(sx, sy) > CORE_WORLD_RADIUS
          ? 1 + (Math.hypot(sx, sy) - CORE_WORLD_RADIUS) / 8000
          : 1;

      this.mobs.push({
        uid: `mob_${Date.now()}_${Math.random()}`,
        typeId,
        name: outerMult > 1.1 ? `${def.name} [Tinh Anh]` : def.name,
        level: Math.round(def.level * outerMult),
        isBoss: false,
        x: sx,
        y: sy,
        homeX: sx,
        homeY: sy,
        hp: Math.round(def.hp * outerMult),
        maxHp: Math.round(def.hp * outerMult),
        atk: Math.round(def.atk * outerMult),
        speed: def.speed,
        radius: def.radius,
        color: def.color,
        bodyColor: def.bodyColor,
        hitFlash: 0,
        atkCd: 1.2 + Math.random(),
        aggro: false,
        facing: Math.random() > 0.5 ? 1 : -1,
        phase: Math.random() * 6,
      });
    }
  }

  update(dt) {
    this.elapsed += dt;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeMag = 0;
    }
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - dt * 1.4);

    // Cooldown & hồi phục tự nhiên
    const p = this.player;
    if (p.khinhCongCd > 0) p.khinhCongCd = Math.max(0, p.khinhCongCd - dt);
    if (p.speedBuffTimer > 0) p.speedBuffTimer = Math.max(0, p.speedBuffTimer - dt);
    if (p.basicCd > 0) p.basicCd = Math.max(0, p.basicCd - dt);
    if (p.skill1Cd > 0) p.skill1Cd = Math.max(0, p.skill1Cd - dt);
    if (p.ultiCd > 0) p.ultiCd = Math.max(0, p.ultiCd - dt);
    if (p.attackSwingTimer > 0) p.attackSwingTimer = Math.max(0, p.attackSwingTimer - dt);

    p.mp = Math.min(p.maxMp, p.mp + dt * 32);
    if (getRegionAt(p.x, p.y).safeZone) {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.08 * dt);
    } else {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.012 * dt);
    }

    // 1. Tính vector di chuyển (WASD / Joystick / Click-to-Move / Auto-Quest / Auto-Combat)
    let mx = 0;
    let my = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;

    if (Math.hypot(this.joyVec.x, this.joyVec.y) > 0.12) {
      mx = this.joyVec.x;
      my = this.joyVec.y;
    } else if (mx === 0 && my === 0 && this.clickTarget) {
      const dx = this.clickTarget.x - p.x;
      const dy = this.clickTarget.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 14) {
        mx = dx / d;
        my = dy / d;
      } else {
        this.clickTarget = null;
        if (this.pendingNpcTalkId) {
          const npc = WORLD_NPCS.find((n) => n.id === this.pendingNpcTalkId);
          this.pendingNpcTalkId = null;
          if (npc) this.onNpcInteract?.(npc);
        }
      }
    } else if (mx === 0 && my === 0 && this.autoQuestTarget) {
      const aq = this.autoQuestTarget;
      const dx = aq.x - p.x;
      const dy = aq.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > (aq.mode === 'npc' ? 110 : 280)) {
        mx = dx / d;
        my = dy / d;
        if (d > 480 && p.khinhCongCd <= 0) {
          p.vx = mx * 200;
          p.vy = my * 200;
          this.triggerKhinhCong();
        }
      } else {
        if (aq.mode === 'npc') {
          const npc = WORLD_NPCS.find((n) => n.id === aq.npcId);
          this.autoQuestTarget = null;
          if (npc) this.onNpcInteract?.(npc);
        } else {
          // Tới bãi quái -> bật Auto Combat tự động săn!
          this.autoCombat = true;
          this.autoQuestTarget = null;
        }
      }
    } else if (mx === 0 && my === 0 && this.autoCombat) {
      // Tự tìm quái gần nhất đánh!
      let nearest = null;
      let bestD = 900;
      for (const m of this.mobs) {
        if (m.hp <= 0) continue;
        const d = Math.hypot(m.x - p.x, m.y - p.y);
        if (d < bestD) {
          bestD = d;
          nearest = m;
        }
      }
      if (nearest) {
        if (bestD > 135) {
          mx = (nearest.x - p.x) / bestD;
          my = (nearest.y - p.y) / bestD;
        } else {
          if (p.rage >= 100 && p.ultiCd <= 0) this.triggerAttack('ulti');
          else if (p.skill1Cd <= 0 && p.mp >= 90) this.triggerAttack('skill1');
          else if (p.basicCd <= 0) this.triggerAttack('basic');
        }
      }
    }

    const mag = Math.hypot(mx, my);
    if (mag > 0.01) {
      mx /= mag;
      my /= mag;
    }

    // Vận tốc (tăng +35% khi Ngự Kiếm Phi Hành & +40% khi dùng Thần Hành Đan)
    const speedMult = (p.flyingMode ? 1.35 : 1.0) * (p.speedBuffTimer > 0 ? 1.4 : 1.0);
    if (p.khinhCongTimer > 0) {
      p.khinhCongTimer = Math.max(0, p.khinhCongTimer - dt);
      p.vx = p.khinhCongDx * 620;
      p.vy = p.khinhCongDy * 620;
      p.z = Math.max(0, p.z + p.vz * dt);
      p.vz -= 2000 * dt;
      p.afterimages.push({ x: p.x, y: p.y, z: p.z, facing: p.facing, alpha: 0.55 });
      if (p.afterimages.length > 5) p.afterimages.shift();
      if (p.khinhCongTimer === 0) {
        p.z = 0;
        p.vz = 0;
        this.shockwaves.push({ x: p.x, y: p.y, r: 8, maxR: 88, color: '#2dd4bf', life: 0, maxLife: 0.35 });
      }
    } else {
      p.z = 0;
      p.vx = mx * p.speed * speedMult;
      p.vy = my * p.speed * speedMult;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (Math.abs(p.vx) > 8) p.facing = p.vx >= 0 ? 1 : -1;

    if (Math.hypot(p.vx, p.vy) > 20 && p.z === 0) {
      p.walkPhase += dt * (p.flyingMode ? 5 : 11);
      if (Math.random() < 0.25) {
        this.spawnParticles(p.x, p.y + 4, 1, {
          color: p.flyingMode ? '#5eead4' : '#cbd5e1',
          minSpd: 12,
          maxSpd: 45,
          minSize: 2,
          maxSize: 4,
          minLife: 0.22,
          maxLife: 0.4,
        });
      }
    }

    for (const ai of p.afterimages) ai.alpha -= dt * 2.2;
    p.afterimages = p.afterimages.filter((ai) => ai.alpha > 0.04);

    if (this.clickTarget) {
      this.clickTarget.life = Math.max(0, this.clickTarget.life - dt * 0.5);
    }

    // Camera bám mượt
    this.cam.x += (p.x - this.cam.x) * Math.min(1, dt * 8.5);
    this.cam.y += (p.y - this.cam.y) * Math.min(1, dt * 8.5);

    // Tự mở khóa Bia Truyền Tống khi đi ngang qua
    for (const st of TELEPORT_STELES) {
      if (!this.unlockedSteles.has(st.id) && Math.hypot(p.x - st.x, p.y - st.y) < 380) {
        this.unlockedSteles.add(st.id);
        this.shockwaves.push({ x: st.x, y: st.y, r: 16, maxR: 160, color: '#fde047', life: 0, maxLife: 0.6 });
        this.spawnFloatText(st.x, st.y - 100, `✨ ĐÃ MỞ KHÓA: ${st.name}!`, '#fde047', 21);
        this.onSteleDiscovered?.(st);
      }
    }

    // 2. Cập nhật Quái vật & Boss Dã Ngoại
    const inSafeZone = getRegionAt(p.x, p.y).safeZone;
    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
      m.phase += dt * 3;
      const dist = Math.hypot(p.x - m.x, p.y - m.y);
      if (!inSafeZone && (dist < (m.isBoss ? 480 : 320) || m.aggro)) {
        m.aggro = true;
        if (dist > m.radius + 54) {
          const nx = (p.x - m.x) / Math.max(1, dist);
          const ny = (p.y - m.y) / Math.max(1, dist);
          m.x += nx * m.speed * dt;
          m.y += ny * m.speed * dt;
          m.facing = nx >= 0 ? 1 : -1;
        } else {
          m.atkCd -= dt;
          if (m.atkCd <= 0) {
            m.atkCd = m.isBoss ? 1.45 : 1.7;
            const dmg = Math.max(25, Math.round(m.atk - p.def * 0.25));
            p.hp = Math.max(0, p.hp - dmg);
            this.spawnFloatText(p.x, p.y - 68, `-${dmg}`, '#f87171', 16);
            if (p.hp <= 0) {
              // Hồi sinh an toàn tại Thanh Vân Trấn!
              p.hp = p.maxHp;
              p.mp = p.maxMp;
              this.autoCombat = false;
              this.teleportTo(0, 110, 'Hồi sinh Thanh Vân Trấn');
              break;
            }
          }
        }
      }
    }

    // 3. Hạt Tiên Nguyên tự bay hút về nhân vật!
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.age += dt;
      if (o.age < 0.25) {
        o.x += o.vx * dt;
        o.y += o.vy * dt;
      } else {
        const dx = p.x - o.x;
        const dy = p.y - 25 - o.y;
        const d = Math.hypot(dx, dy);
        if (d < 28) {
          this.orbs.splice(i, 1);
          this.spawnParticles(p.x, p.y - 25, 4, { color: '#34d399', minSpd: 30, maxSpd: 90, minSize: 2, maxSize: 3.5 });
          continue;
        }
        const spd = 480 + o.age * 280;
        o.x += (dx / d) * spd * dt;
        o.y += (dy / d) * spd * dt;
      }
    }

    // 4. VFX & Cánh hoa đào
    this.skillVfx.update(dt);
    for (const pt of this.petals) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.rot += dt * 1.4;
      if (pt.x < -0.05) pt.x = 1.05;
      if (pt.y > 1.05) {
        pt.y = -0.05;
        pt.x = Math.random();
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.life >= pt.maxLife) this.particles.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += dt;
      sw.r = sw.maxR * (sw.life / sw.maxLife);
      if (sw.life >= sw.maxLife) this.shockwaves.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life += dt;
      ft.y += ft.vy * dt;
      if (ft.life >= ft.maxLife) this.floatTexts.splice(i, 1);
    }
    for (let i = this.thunderBolts.length - 1; i >= 0; i--) {
      this.thunderBolts[i].life += dt;
      if (this.thunderBolts[i].life >= this.thunderBolts[i].maxLife) this.thunderBolts.splice(i, 1);
    }

    this.hudTickTimer += dt;
    if (this.hudTickTimer >= 0.14) {
      this.hudTickTimer = 0;
      this.spawnNearbyMobs(false);
      this.pruneFarChunks();
      this.emitHud(false);
    }
  }

  worldToScreen(wx, wy) {
    return {
      x: wx - this.cam.x + this.width * 0.5,
      y: wy - this.cam.y + this.height * 0.5,
    };
  }

  spawnParticles(x, y, count, opts = {}) {
    const avail = MAX_PARTICLES - this.particles.length;
    const n = Math.min(count, Math.max(0, avail));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (opts.minSpd ?? 40) + Math.random() * ((opts.maxSpd ?? 160) - (opts.minSpd ?? 40));
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        size: (opts.minSize ?? 2.2) + Math.random() * ((opts.maxSize ?? 5) - (opts.minSize ?? 2.2)),
        color: opts.color || '#5eead4',
        life: 0,
        maxLife: (opts.minLife ?? 0.25) + Math.random() * ((opts.maxLife ?? 0.58) - (opts.minLife ?? 0.25)),
      });
    }
  }

  spawnFloatText(x, y, text, color = '#ffffff', size = 18) {
    this.floatTexts.push({ x, y, vy: -52, text, color, size, life: 0, maxLife: 0.95 });
    if (this.floatTexts.length > 34) this.floatTexts.shift();
  }

  emitHud(force = false) {
    if (!this.onHudTick) return;
    const reg = getRegionAt(this.player.x, this.player.y);
    let nearNpc = null;
    for (const npc of WORLD_NPCS) {
      if (Math.hypot(this.player.x - npc.x, this.player.y - npc.y) <= 190) {
        nearNpc = npc;
        break;
      }
    }
    this.onHudTick({
      force,
      x: Math.round(this.player.x),
      y: Math.round(this.player.y),
      region: reg,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      mp: Math.round(this.player.mp),
      maxMp: this.player.maxMp,
      rage: Math.round(this.player.rage),
      autoCombat: this.autoCombat,
      flyingMode: this.player.flyingMode,
      khinhCongCd: Number(this.player.khinhCongCd.toFixed(1)),
      skill1Cd: Number(this.player.skill1Cd.toFixed(1)),
      ultiCd: Number(this.player.ultiCd.toFixed(1)),
      nearNpc,
    });
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.width;
    const H = this.height;
    const curRegion = getRegionAt(this.player.x, this.player.y);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    if (this.shakeTime > 0 && this.shakeMag > 0) {
      ctx.translate((Math.random() - 0.5) * 2 * this.shakeMag, (Math.random() - 0.5) * 2 * this.shakeMag);
    }

    // 1. Nền địa hình theo vùng
    ctx.fillStyle = curRegion.groundA;
    ctx.fillRect(0, 0, W, H);

    // Xác định các chunk trong khung nhìn (+1 vòng đệm)
    const minCx = Math.floor((this.cam.x - W * 0.65) / CHUNK_SIZE);
    const maxCx = Math.floor((this.cam.x + W * 0.65) / CHUNK_SIZE);
    const minCy = Math.floor((this.cam.y - H * 0.65) / CHUNK_SIZE);
    const maxCy = Math.floor((this.cam.y + H * 0.65) / CHUNK_SIZE);

    const visibleChunks = [];
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        visibleChunks.push(this.getOrGenerateChunk(cx, cy));
      }
    }

    ctx.save();
    ctx.translate(W * 0.5 - this.cam.x, H * 0.5 - this.cam.y);

    // 2. Vẽ mặt đất từng chunk + thảm cỏ + hồ sen + quảng trường Thanh Vân Trấn
    for (const ch of visibleChunks) {
      ctx.fillStyle = ch.region.groundA;
      ctx.fillRect(ch.originX, ch.originY, CHUNK_SIZE + 1, CHUNK_SIZE + 1);

      for (const patch of ch.patches) {
        ctx.fillStyle = patch.light ? ch.region.groundB : 'rgba(0,0,0,0.08)';
        ctx.beginPath();
        ctx.ellipse(patch.x, patch.y, patch.r, patch.r * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hồ Sen Linh Khí
      for (const pond of ch.ponds) {
        const g = ctx.createRadialGradient(pond.x, pond.y, 12, pond.x, pond.y, pond.rx);
        g.addColorStop(0, '#0ea5e9');
        g.addColorStop(0.65, '#0c4a6e');
        g.addColorStop(1, '#1e3a34');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(pond.x, pond.y, pond.rx, pond.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
        ctx.lineWidth = 3;
        ctx.stroke();
        // Lá & hoa sen hồng
        for (let l = 0; l < 4; l++) {
          const lx = pond.x + Math.cos(l * 1.6 + 0.5) * pond.rx * 0.55;
          const ly = pond.y + Math.sin(l * 1.6 + 0.5) * pond.ry * 0.45;
          ctx.fillStyle = '#15803d';
          ctx.beginPath();
          ctx.ellipse(lx, ly, 15, 10, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f9a8d4';
          ctx.beginPath();
          ctx.arc(lx, ly - 3, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Quảng trường đá cổ Thanh Vân Trấn quanh (0,0)
    if (Math.hypot(this.cam.x, this.cam.y) < 2200) {
      const plazaGrad = ctx.createRadialGradient(0, 0, 60, 0, 0, 560);
      plazaGrad.addColorStop(0, 'rgba(203, 213, 225, 0.32)');
      plazaGrad.addColorStop(0.75, 'rgba(148, 163, 184, 0.16)');
      plazaGrad.addColorStop(1, 'rgba(148, 163, 184, 0)');
      ctx.fillStyle = plazaGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 560, 410, 0, 0, Math.PI * 2);
      ctx.fill();
      // Trận pháp cổ giữa quảng trường
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.25)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 220, 140, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Đường chỉ dẫn chấm vàng sáng khi Auto-Quest!
    if (this.autoQuestTarget) {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 14]);
      ctx.lineDashOffset = -this.elapsed * 65;
      ctx.beginPath();
      ctx.moveTo(this.player.x, this.player.y);
      ctx.lineTo(this.autoQuestTarget.x, this.autoQuestTarget.y);
      ctx.stroke();
      ctx.restore();
    }

    // Vòng tròn xanh Click-to-Move chuẩn Võ Lâm
    if (this.clickTarget && this.clickTarget.life > 0) {
      const r = 10 + (1 - this.clickTarget.life) * 26;
      ctx.save();
      ctx.strokeStyle = `rgba(52, 211, 153, ${this.clickTarget.life})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(this.clickTarget.x, this.clickTarget.y, r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. GOM TOÀN BỘ THỰC THỂ & SẮP XẾP THEO TRỤC Y CHÂN ĐẾ (2.5D Y-SORTING!)
    const drawList = [];

    for (const ch of visibleChunks) {
      for (const prop of ch.props) {
        drawList.push({ y: prop.y, type: 'prop', data: prop });
      }
    }
    for (const st of TELEPORT_STELES) {
      if (Math.hypot(st.x - this.cam.x, st.y - this.cam.y) < Math.max(W, H) * 0.9) {
        drawList.push({ y: st.y, type: 'stele', data: st });
      }
    }
    for (const npc of WORLD_NPCS) {
      if (Math.hypot(npc.x - this.cam.x, npc.y - this.cam.y) < Math.max(W, H) * 0.9) {
        drawList.push({ y: npc.y, type: 'npc', data: npc });
      }
    }
    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      if (Math.hypot(m.x - this.cam.x, m.y - this.cam.y) < Math.max(W, H) * 0.9) {
        drawList.push({ y: m.y, type: 'mob', data: m });
      }
    }
    drawList.push({ y: this.player.y, type: 'player', data: this.player });

    drawList.sort((a, b) => a.y - b.y);

    for (const item of drawList) {
      if (item.type === 'prop') this.drawProp(ctx, item.data);
      else if (item.type === 'stele') this.drawStele(ctx, item.data);
      else if (item.type === 'npc') this.drawNpc(ctx, item.data);
      else if (item.type === 'mob') this.drawMob(ctx, item.data);
      else if (item.type === 'player') this.drawPlayer(ctx);
    }

    // 4. Hạt Tiên Nguyên xanh ngọc hút về người + Sóng xung kích + Hạt + Thiên Lôi + Số ST
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const o of this.orbs) {
      const g = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, 12);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, '#34d399');
      g.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(o.x, o.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const sw of this.shockwaves) {
      const alpha = 1 - sw.life / sw.maxLife;
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = 4 * alpha + 1.5;
      ctx.beginPath();
      ctx.ellipse(sw.x, sw.y, sw.r, sw.r * 0.56, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const pt of this.particles) {
      ctx.globalAlpha = 1 - pt.life / pt.maxLife;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    // Thiên Lôi Đột Phá Cảnh Giới
    for (const tb of this.thunderBolts) {
      const alpha = 1 - tb.life / tb.maxLife;
      ctx.globalAlpha = alpha;
      const bw = 42 * alpha;
      const grad = ctx.createLinearGradient(tb.x - bw, 0, tb.x + bw, 0);
      grad.addColorStop(0, 'rgba(34,211,238,0)');
      grad.addColorStop(0.5, '#ffffff');
      grad.addColorStop(1, 'rgba(250,204,21,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(tb.x - bw, tb.y - 680, bw * 2, 690);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      let lx = tb.x;
      let ly = tb.y - 650;
      ctx.moveTo(lx, ly);
      for (let s = 0; s < 10; s++) {
        lx = tb.x + (Math.random() - 0.5) * 44;
        ly += 65;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Số sát thương bay
    ctx.save();
    ctx.textAlign = 'center';
    for (const ft of this.floatTexts) {
      const alpha = clamp(1 - ft.life / ft.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${ft.size}px "Be Vietnam Pro", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();

    ctx.restore(); // Kết thúc tọa độ thế giới

    // 5. Lớp SkillVfxEngine (screen space)
    this.skillVfx.render(ctx);

    // 6. Cánh hoa đào / linh khí sương mù phủ nhẹ
    ctx.save();
    ctx.fillStyle = curRegion.mistColor;
    ctx.fillRect(0, 0, W, H);
    const petalColor =
      curRegion.id === 'dao_hoa_lam' || curRegion.id === 'thanh_van_tran'
        ? '#f9a8d4'
        : curRegion.id === 'u_minh_huyet_coc'
        ? '#f87171'
        : '#a7f3d0';
    for (const pt of this.petals) {
      ctx.save();
      ctx.translate(pt.x * W, pt.y * H);
      ctx.rotate(pt.rot);
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = petalColor;
      ctx.beginPath();
      ctx.ellipse(0, 0, pt.size, pt.size * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    if (this.screenFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.screenFlash;
      ctx.fillStyle = this.screenFlashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    ctx.restore();
  }

  drawProp(ctx, prop) {
    const img = this.images.props[prop.kind];
    if (!img) return;
    const baseH = prop.kind === 'pavilion' ? 290 : prop.kind === 'lantern' ? 140 : 250;
    const h = baseH * prop.scale;
    const w = (img.width / Math.max(1, img.height)) * h;
    // Bóng đổ oval mềm dưới chân vật thể
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.ellipse(prop.x, prop.y - 6, w * 0.36, w * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(img, prop.x - w * 0.5, prop.y - h + 14, w, h);
    ctx.restore();
  }

  drawStele(ctx, st) {
    const img = this.images.props.stele;
    const unlocked = this.unlockedSteles.has(st.id);
    ctx.save();
    // Vòng trận pháp truyền tống dưới chân bia
    ctx.strokeStyle = unlocked ? '#fde047' : 'rgba(148,163,184,0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(st.x, st.y, 76, 42, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (img) {
      const h = 190;
      const w = (img.width / Math.max(1, img.height)) * h;
      ctx.drawImage(img, st.x - w * 0.5, st.y - h + 24, w, h);
    }
    ctx.font = '800 12px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = unlocked ? '#fde047' : '#cbd5e1';
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.lineWidth = 3;
    const label = unlocked ? `🌀 ${st.name}` : `🔒 ${st.name}`;
    ctx.strokeText(label, st.x, st.y - 178);
    ctx.fillText(label, st.x, st.y - 178);
    ctx.restore();
  }

  drawNpc(ctx, npc) {
    const bob = Math.sin(this.elapsed * 2.4 + npc.x) * 3;
    // Kiểm tra trạng thái dấu ! / ? nhiệm vụ trên đầu NPC
    const mq = this.questHints.mainQuest;
    const dqs = this.questHints.dailyQuests || [];
    let marker = '';
    if (mq && mq.npcId === npc.id) {
      marker = mq.readyToClaim ? '?' : '!';
    } else if (dqs.some((q) => q.npcId === npc.id && q.readyToClaim)) {
      marker = '?';
    } else if (dqs.some((q) => q.npcId === npc.id && !q.claimed)) {
      marker = '!';
    }

    ctx.save();
    // Bóng & hào quang chân
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(npc.x, npc.y, 28, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${npc.color}99`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(npc.x, npc.y, 34, 16, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Dáng Tiên Nhân cổ trang thanh thoát
    const ny = npc.y + bob;
    ctx.fillStyle = npc.robeColor;
    ctx.beginPath();
    ctx.moveTo(npc.x - 18, ny - 4);
    ctx.lineTo(npc.x + 18, ny - 4);
    ctx.lineTo(npc.x + 12, ny - 54);
    ctx.lineTo(npc.x - 12, ny - 54);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = npc.color;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Đầu & hào quang sau gáy
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(npc.x, ny - 64, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(npc.icon, npc.x, ny - 57);

    // Tên NPC
    ctx.font = '800 12.5px "Be Vietnam Pro", sans-serif';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.strokeText(npc.name, npc.x, ny - 88);
    ctx.fillStyle = npc.color;
    ctx.fillText(npc.name, npc.x, ny - 88);

    // Dấu ! hoặc ? vàng nảy nhún cực rõ!
    if (marker) {
      const my = ny - 114 + Math.sin(this.elapsed * 6) * 5;
      ctx.font = '900 32px "Be Vietnam Pro", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#78350f';
      ctx.strokeText(marker, npc.x, my);
      ctx.fillStyle = marker === '?' ? '#fde047' : '#fbbf24';
      ctx.fillText(marker, npc.x, my);
    }
    ctx.restore();
  }

  drawMob(ctx, m) {
    const bob = Math.sin(m.phase) * (m.isBoss ? 5 : 3);
    ctx.save();
    // Bóng đổ
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, m.radius * 0.95, m.radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Vòng Boss Dã Ngoại
    if (m.isBoss) {
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, m.radius * 1.35, m.radius * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Thân quái yêu thú / Đại Boss sắc nét
    const cy = m.y - m.radius * 0.85 + bob;
    const grad = ctx.createRadialGradient(m.x - 6, cy - 8, 5, m.x, cy, m.radius);
    grad.addColorStop(0, m.hitFlash > 0 ? '#ffffff' : m.color);
    grad.addColorStop(1, m.hitFlash > 0 ? '#fca5a5' : m.bodyColor);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(m.x, cy, m.radius * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = m.isBoss ? '#fde047' : m.color;
    ctx.lineWidth = m.isBoss ? 3.5 : 2;
    ctx.stroke();

    // Cặp sừng & mắt phát sáng
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(m.x + m.facing * m.radius * 0.28, cy - 5, m.isBoss ? 6 : 3.5, 0, Math.PI * 2);
    ctx.arc(m.x + m.facing * m.radius * 0.05, cy - 5, m.isBoss ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();

    // Thanh HP + tên quái
    const bw = m.isBoss ? 140 : 66;
    const bx = m.x - bw * 0.5;
    const by = cy - m.radius - 18;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.82)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, m.isBoss ? 9 : 6);
    ctx.fillStyle = m.isBoss ? '#ef4444' : '#fb7185';
    ctx.fillRect(bx, by, bw * clamp(m.hp / m.maxHp, 0, 1), m.isBoss ? 7 : 4);

    ctx.font = `${m.isBoss ? '900 13px' : '700 11px'} "Be Vietnam Pro", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    const lbl = `${m.isBoss ? '👑 ' : ''}${m.name} (Lv.${m.level})`;
    ctx.strokeText(lbl, m.x, by - 5);
    ctx.fillStyle = m.isBoss ? '#fde047' : '#fecaca';
    ctx.fillText(lbl, m.x, by - 5);
    ctx.restore();
  }

  drawPlayer(ctx) {
    const p = this.player;
    const img = this.images.heroes[this.classId] || this.images.heroes.swordmage;
    const drawH = 148;
    const drawW = img ? (img.width / Math.max(1, img.height)) * drawH : 124;
    const bob = p.z > 0 ? 0 : Math.abs(Math.sin(p.walkPhase)) * 5.5;
    const heroY = p.y - p.z - bob;

    // 1. Bóng đổ mềm LUÔN dính mặt đất (tách rõ độ cao Z khi nhảy Khinh Công!)
    ctx.save();
    const shadowScale = clamp(1 - p.z / 260, 0.45, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, 34 * shadowScale, 15 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Trận Pháp 2.5D dưới chân (đồng bộ SR/SSR/UR từ Sử Thi!)
    drawMagicRuneCircle25D(
      ctx,
      p.x,
      p.y + 2,
      62,
      this.elapsed,
      this.visualLoadout?.runeTier || 0,
      BOSS_CLASSES[this.classId]?.accent || '#2dd4bf'
    );

    // 3. Thanh Phi Kiếm / Đám Mây Đằng Vân dưới chân khi bật Ngự Kiếm Phi Hành!
    if (p.flyingMode) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const swGrad = ctx.createLinearGradient(p.x - 58, heroY, p.x + 58, heroY);
      swGrad.addColorStop(0, 'rgba(45, 212, 191, 0)');
      swGrad.addColorStop(0.5, '#a7f3d0');
      swGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = swGrad;
      ctx.beginPath();
      ctx.ellipse(p.x, heroY - 4, 58, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Tàn ảnh mờ khi nhảy Khinh Công
    if (p.afterimages.length > 0 && img) {
      for (const ai of p.afterimages) {
        ctx.save();
        ctx.globalAlpha = ai.alpha * 0.55;
        ctx.translate(ai.x, ai.y - ai.z);
        ctx.scale(ai.facing, 1);
        ctx.filter = 'hue-rotate(120deg) brightness(1.4)';
        ctx.drawImage(img, -drawW * 0.5, -drawH + 10, drawW, drawH);
        ctx.restore();
      }
    }

    // 5. Đôi Cánh Năng Lượng & Vòng Pháp Luân sau lưng (SR / SSR / UR)
    drawHeroBackWingsAndHalo(
      ctx,
      p.x,
      heroY,
      drawW,
      drawH,
      this.elapsed,
      this.visualLoadout?.backTier || 0
    );

    // 6. Pháp Bảo nửa vòng sau
    if (this.visualLoadout?.orbitArtifact) {
      drawOrbitingArtifact25D(ctx, p.x, heroY, drawW, drawH, this.elapsed, this.images.artifact, this.visualLoadout.orbitArtifact, 'back');
    }

    // 7. Sprite Hero góc nhìn trên 45° (lật hướng mượt + nghiêng nhẹ theo tốc độ)
    if (img) {
      ctx.save();
      ctx.translate(p.x, heroY);
      const lean = clamp(p.vx / 2200, -0.1, 0.1);
      ctx.rotate(lean);
      ctx.scale(p.facing, 1);
      if (p.attackSwingTimer > 0) {
        ctx.scale(1.06, 1.04);
      }
      ctx.drawImage(img, -drawW * 0.5, -drawH + 14, drawW, drawH);
      ctx.restore();
    }

    // 8. Pháp Bảo nửa vòng trước
    if (this.visualLoadout?.orbitArtifact) {
      drawOrbitingArtifact25D(ctx, p.x, heroY, drawW, drawH, this.elapsed, this.images.artifact, this.visualLoadout.orbitArtifact, 'front');
    }

    // 9. Danh Hiệu Cảnh Giới & Tên Nhân Vật sáng trên đầu
    ctx.save();
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.95)';
    ctx.font = '900 11px "Be Vietnam Pro", sans-serif';
    ctx.strokeText(`[${this.realmTitle}]`, p.x, heroY - drawH - 12);
    ctx.fillStyle = this.realmColor;
    ctx.fillText(`[${this.realmTitle}]`, p.x, heroY - drawH - 12);

    ctx.font = '800 13px "Be Vietnam Pro", sans-serif';
    ctx.strokeText(this.displayName, p.x, heroY - drawH + 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(this.displayName, p.x, heroY - drawH + 4);
    ctx.restore();
  }

  /**
   * VẼ MINI-MAP TRÒN GÓC PHẢI TRÊN (60 FPS gọn nhẹ)
   */
  renderMiniMap() {
    const ctx = this.miniCtx;
    const cvs = this.miniCanvas;
    if (!ctx || !cvs) return;
    const size = cvs.width;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.48;
    const scale = r / 2600; // Hiển thị bán kính 2,600px quanh nhân vật

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Nền vùng hiện tại
    const reg = getRegionAt(this.player.x, this.player.y);
    ctx.fillStyle = reg.groundA;
    ctx.fillRect(0, 0, size, size);

    // Lưới radar mờ
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Vùng an toàn Thanh Vân Trấn
    const townX = cx + (0 - this.player.x) * scale;
    const townY = cy + (0 - this.player.y) * scale;
    ctx.fillStyle = 'rgba(45, 212, 191, 0.18)';
    ctx.beginPath();
    ctx.arc(townX, townY, SAFE_ZONE_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();

    // Bia Truyền Tống (hình thoi xanh ngọc)
    for (const st of TELEPORT_STELES) {
      const mx = cx + (st.x - this.player.x) * scale;
      const my = cy + (st.y - this.player.y) * scale;
      ctx.fillStyle = this.unlockedSteles.has(st.id) ? '#22d3ee' : '#64748b';
      ctx.fillRect(mx - 3, my - 3, 6, 6);
    }

    // NPC (chấm vàng)
    for (const npc of WORLD_NPCS) {
      const mx = cx + (npc.x - this.player.x) * scale;
      const my = cy + (npc.y - this.player.y) * scale;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(mx, my, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Quái (chấm đỏ) & Đại Boss (đầu lâu / chấm đỏ lớn phát sáng)
    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      const mx = cx + (m.x - this.player.x) * scale;
      const my = cy + (m.y - this.player.y) * scale;
      ctx.fillStyle = m.isBoss ? '#ef4444' : '#f87171';
      ctx.beginPath();
      ctx.arc(mx, my, m.isBoss ? 5.5 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mục tiêu Auto-Quest
    if (this.autoQuestTarget) {
      const dx = this.autoQuestTarget.x - this.player.x;
      const dy = this.autoQuestTarget.y - this.player.y;
      const d = Math.hypot(dx, dy);
      const clampedD = Math.min(r - 7, d * scale);
      const ang = Math.atan2(dy, dx);
      const qx = cx + Math.cos(ang) * clampedD;
      const qy = cy + Math.sin(ang) * clampedD;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(qx, qy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Người chơi (chấm trắng tâm radar)
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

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
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.canvas?.removeEventListener('pointerdown', this._onPointerDown);
  }
}
