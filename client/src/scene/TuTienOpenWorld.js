import { BOSS_CLASSES } from '../../../shared/bossClasses.js';
import {
  CHUNK_SIZE,
  CORE_WORLD_RADIUS,
  getRegionAt,
  SAFE_ZONE_RADIUS,
  TELEPORT_STELES,
  WORLD_MOB_TYPES,
  WORLD_NPCS,
  WORLD_REGIONS,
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
 * Động Cơ Thế Giới Mở Tu Tiên 20km² Vô Hạn — 60 FPS:
 * - Lát nền liền mạch bằng 5 ảnh ground tiles thật (`ctx.createPattern`) + đường lát đá 4 hướng + Thanh Vân Trấn sống động.
 * - 6 NPC PNG thật (có bóng đổ, thở nhẹ, bong bóng thoại định kỳ) + 12 Quái PNG tuần tra + 4 Đại Boss Dã Ngoại PNG + 18 Cảnh vật PNG.
 * - Animation 4 khung hình chạy thật foot-aligned (`run_<classId>_0..3.png`) 9.5–13 FPS, Khinh Công parabol tách trục Z + 4 tàn ảnh,
 *   Idle thở nhẹ, Attack chồm người + SkillVfxEngine (`renderUnderlay` / `renderOverlay`).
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
      z: 0,
      vz: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      speed: 265,
      hp: 15000,
      maxHp: 15000,
      mp: 1000,
      maxMp: 1000,
      rage: 30,
      atk: 1200,
      def: 400,
      critRate: 25,
      critDmg: 175,
      state: 'idle', // 'idle' | 'run' | 'jump' | 'attack'
      runAnimTime: 0,
      runFrame: 0,
      lastStepFrame: -1,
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
      attackLungeX: 0,
      attackLungeY: 0,
    };

    this.cam = { x: this.player.x, y: this.player.y };
    this.shakeTime = 0;
    this.shakeMag = 0;
    this.screenFlash = 0;
    this.screenFlashColor = '#fde047';

    // Điều khiển (WASD + Mũi tên + Click-to-Move + Joystick + Auto-Quest)
    this.keys = new Set();
    this.joyVec = { x: 0, y: 0 };
    this.clickTarget = null;
    this.pendingNpcTalkId = null;
    this.autoCombat = false;
    this.autoQuestTarget = null;

    this.chunks = new Map();
    this.mobs = [];
    this.orbs = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatTexts = [];
    this.petals = [];
    this.thunderBolts = [];

    for (let i = 0; i < 34; i++) {
      this.petals.push({
        x: Math.random(),
        y: Math.random(),
        vx: -0.02 - Math.random() * 0.03,
        vy: 0.02 + Math.random() * 0.04,
        rot: Math.random() * Math.PI * 2,
        size: 3 + Math.random() * 4,
      });
    }

    // Bộ nhớ ảnh & CanvasPattern nền đất
    this.images = {
      heroesIdle: {},
      heroesRun: {}, // { swordmage: [img0, img1, img2, img3] }
      props: {},
      npcs: {},
      mobs: {},
      tiles: {},
      artifact: null,
    };
    this.tilePatterns = {};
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
    // Bắt đầu nạp ảnh nền + sprite ngay lập tức (không chặn khung hình đầu tiên, tạo pattern ngay khi onload!)
    this.loadAllAssetsProgressive();
    this.spawnNearbyMobs(true);
    this.lastTime = performance.now();
    this.emitHud(true);

    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      try {
        this.update(dt);
        this.render();
        this.renderMiniMap();
      } catch (err) {
        console.error('[TuTienOpenWorld] frame error:', err);
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  loadAllAssetsProgressive() {
    // 1. Nạp 5 ảnh nền đất .jpg & tạo ctx.createPattern ngay khi onload!
    const tileMap = {
      thanh_van_tran: '/images/tutien_world/env/tile_stone_town.jpg',
      dao_hoa_lam: '/images/tutien_world/env/tile_grass.jpg',
      truc_lam_kiem_coc: '/images/tutien_world/env/tile_bamboo_moss.jpg',
      van_hai_tien_son: '/images/tutien_world/env/tile_cloud_jade.jpg',
      u_minh_huyet_coc: '/images/tutien_world/env/tile_blood_valley.jpg',
      vo_tan_hoang_nguyen: '/images/tutien_world/env/tile_blood_valley.jpg',
    };
    for (const [regId, src] of Object.entries(tileMap)) {
      loadImg(src).then((img) => {
        if (!img || !this.ctx) return;
        this.images.tiles[regId] = img;
        try {
          this.tilePatterns[regId] = this.ctx.createPattern(img, 'repeat');
        } catch {}
      });
    }

    // 2. Nạp 6 Hero Idle + 24 Hero Run Frames (4 khung hình chân căn chuẩn cho mỗi Class!)
    const classIds = ['knight', 'archer', 'lancer', 'assassin', 'swordmage', 'berserker'];
    for (const cid of classIds) {
      loadImg(`/images/tutien_world/heroes/iso_${cid}.png`).then((img) => {
        if (img) this.images.heroesIdle[cid] = img;
      });
      this.images.heroesRun[cid] = [null, null, null, null];
      for (let f = 0; f < 4; f++) {
        loadImg(`/images/tutien_world/heroes/run_${cid}_${f}.png`).then((img) => {
          if (img) this.images.heroesRun[cid][f] = img;
        });
      }
    }

    // 3. Nạp 18 Cảnh vật cổ trang (6 gốc + 6 kiến trúc + 6 thiên nhiên)
    const propFiles = {
      peach: '/images/tutien_world/env/prop_peach_tree.png',
      pavilion: '/images/tutien_world/env/prop_pavilion.png',
      stele: '/images/tutien_world/env/prop_stele.png',
      bamboo: '/images/tutien_world/env/prop_bamboo.png',
      crystal: '/images/tutien_world/env/prop_crystal_rock.png',
      lantern: '/images/tutien_world/env/prop_lantern.png',
      gate: '/images/tutien_world/env/prop_gate.png',
      sect_hall: '/images/tutien_world/env/prop_sect_hall.png',
      bridge: '/images/tutien_world/env/prop_bridge.png',
      pagoda: '/images/tutien_world/env/prop_pagoda.png',
      cauldron: '/images/tutien_world/env/prop_cauldron.png',
      dragon_statue: '/images/tutien_world/env/prop_dragon_statue.png',
      pine: '/images/tutien_world/env/prop_pine_tree.png',
      maple: '/images/tutien_world/env/prop_maple_tree.png',
      lotus_pond: '/images/tutien_world/env/prop_lotus_pond.png',
      gold_crystal: '/images/tutien_world/env/prop_gold_crystal.png',
      sword_mound: '/images/tutien_world/env/prop_sword_mound.png',
      demon_altar: '/images/tutien_world/env/prop_demon_altar.png',
    };
    for (const [k, src] of Object.entries(propFiles)) {
      loadImg(src).then((img) => {
        if (img) this.images.props[k] = img;
      });
    }

    // 4. Nạp 6 NPC PNG thật
    for (const npc of WORLD_NPCS) {
      if (npc.image) {
        loadImg(npc.image).then((img) => {
          if (img) this.images.npcs[npc.id] = img;
        });
      }
    }

    // 5. Nạp 12 Quái & 4 Đại Boss PNG thật
    for (const def of Object.values(WORLD_MOB_TYPES)) {
      if (def.image) {
        loadImg(def.image).then((img) => {
          if (img) this.images.mobs[def.id] = img;
        });
      }
    }
  }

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
    const moveCodeSet = new Set([
      'KeyW', 'KeyA', 'KeyS', 'KeyD',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    ]);
    this._onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      const code = e.code;
      const key = (e.key || '').toLowerCase();
      this.keys.add(code);
      if (key) this.keys.add(key);

      if (moveCodeSet.has(code) || ['w', 'a', 's', 'd'].includes(key)) {
        this.clickTarget = null;
        this.autoQuestTarget = null;
      }
      if (code === 'Space') {
        e.preventDefault();
        this.triggerKhinhCong();
      } else if (code === 'KeyJ' || key === 'j') {
        this.triggerAttack('basic');
      } else if (code === 'KeyQ' || key === 'q') {
        this.triggerAttack('skill1');
      } else if (code === 'KeyR' || key === 'r') {
        this.triggerAttack('ulti');
      } else if (code === 'KeyF' || key === 'f') {
        this.interactNearestNpc();
      } else if (code === 'KeyM' || key === 'm') {
        this.onOpenWorldMap?.();
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
      if (e.key) this.keys.delete(e.key.toLowerCase());
    };
    this._onBlur = () => this.keys.clear();

    this._onPointerDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const wx = sx - this.width * 0.5 + this.cam.x;
      const wy = sy - this.height * 0.5 + this.cam.y;

      // Click trúng NPC -> chạy tới mở đối thoại
      for (const npc of WORLD_NPCS) {
        if (Math.hypot(wx - npc.x, wy - (npc.y - 52)) <= 64) {
          this.autoQuestTarget = null;
          if (Math.hypot(this.player.x - npc.x, this.player.y - npc.y) <= 185) {
            this.onNpcInteract?.(npc);
          } else {
            this.clickTarget = { x: npc.x, y: npc.y + 44, life: 1.2 };
            this.pendingNpcTalkId = npc.id;
          }
          return;
        }
      }

      // Click mặt đất -> di chuyển mượt chuẩn Võ Lâm (vòng tròn xanh)
      this.pendingNpcTalkId = null;
      this.autoQuestTarget = null;
      this.clickTarget = { x: wx, y: wy, life: 1.0 };
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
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

  startAutoQuest(quest) {
    if (!quest || !quest.targetPos) return;
    const goNpc = quest.readyToClaim || quest.objectiveType === 'talk' || quest.objectiveType === 'realm';
    const npc = WORLD_NPCS.find((n) => n.id === quest.npcId) || WORLD_NPCS[0];
    const dest = goNpc ? { x: npc.x, y: npc.y + 44 } : quest.targetPos;

    this.autoQuestTarget = {
      x: dest.x,
      y: dest.y,
      mode: goNpc ? 'npc' : 'hunt',
      npcId: npc.id,
      mobIds: quest.targetMobIds || [],
      title: quest.title,
    };
    this.clickTarget = null;
    this.player.flyingMode = true;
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
    this.player.khinhCongCd = this.player.speedBuffTimer > 0 ? 1.4 : 2.5;
    this.player.vz = 580;
    this.shockwaves.push({ x: this.player.x, y: this.player.y, r: 10, maxR: 82, color: '#5eead4', life: 0, maxLife: 0.38 });
    this.spawnParticles(this.player.x, this.player.y, 16, { color: '#a7f3d0', minSpd: 60, maxSpd: 190 });
    this.onSfx?.('dash');
    this.emitHud(true);
    return true;
  }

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

  triggerAttack(slot = 'basic') {
    if (slot === 'basic' && this.player.basicCd > 0) return false;
    if (slot === 'skill1' && (this.player.skill1Cd > 0 || this.player.mp < 90)) return false;
    if (slot === 'ulti' && (this.player.ultiCd > 0 || this.player.rage < 100)) return false;

    const range = slot === 'ulti' ? 380 : slot === 'skill1' ? 290 : 210;
    let nearest = null;
    let bestD = range + 150;
    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      const d = Math.hypot(m.x - this.player.x, m.y - this.player.y);
      if (d < bestD) {
        bestD = d;
        nearest = m;
      }
    }

    let aimX = this.player.facing;
    let aimY = 0;
    if (nearest) {
      const dx = nearest.x - this.player.x;
      const dy = nearest.y - this.player.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      aimX = dx / d;
      aimY = dy / d;
      this.player.facing = dx >= 0 ? 1 : -1;
    }

    if (slot === 'basic') {
      this.player.basicCd = 0.4;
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

    this.player.attackSwingTimer = 0.28;
    this.player.attackLungeX = aimX * 22;
    this.player.attackLungeY = aimY * 14;

    const screenHero = this.worldToScreen(this.player.x, this.player.y - this.player.z);
    const targetWorld = nearest
      ? { x: nearest.x, y: nearest.y }
      : { x: this.player.x + aimX * 150, y: this.player.y + aimY * 150 };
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

    const mult = slot === 'ulti' ? 4.4 : slot === 'skill1' ? 2.15 : 1.0;
    const aoeRadius = slot === 'ulti' ? 330 : slot === 'skill1' ? 225 : 125;
    let hitAny = false;

    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      const dist = Math.hypot(m.x - targetWorld.x, m.y - targetWorld.y);
      const distHero = Math.hypot(m.x - this.player.x, m.y - this.player.y);
      if (dist <= aoeRadius || (m === nearest && distHero <= range + 60)) {
        hitAny = true;
        const isCrit = Math.random() * 100 < this.player.critRate + (slot === 'ulti' ? 30 : 0);
        const dmg = Math.max(
          50,
          Math.round(this.player.atk * mult * (isCrit ? this.player.critDmg / 100 : 1) * (0.94 + Math.random() * 0.14))
        );
        m.hp = Math.max(0, m.hp - dmg);
        m.hitFlash = 0.16;
        m.knockX = aimX * (m.isBoss ? 8 : 18);
        m.knockY = aimY * (m.isBoss ? 5 : 12);
        m.aggro = true;
        if (isCrit) {
          this.shakeMag = Math.max(this.shakeMag, 6);
          this.shakeTime = Math.max(this.shakeTime, 0.16);
        }
        this.spawnFloatText(
          m.x,
          m.y - m.drawH * 0.85,
          isCrit ? `CRIT! ${dmg.toLocaleString('vi-VN')}` : `${dmg.toLocaleString('vi-VN')}`,
          isCrit ? '#fde047' : '#ffffff',
          isCrit ? 22 : 16
        );
        this.spawnParticles(m.x, m.y - 36, isCrit ? 14 : 7, {
          color: isCrit ? '#fde047' : '#5eead4',
          minSpd: 60,
          maxSpd: 210,
        });

        if (m.hp <= 0) {
          this.handleMobDeath(m);
        }
      }
    }

    if (hitAny && (this.visualLoadout?.urCount || 0) >= 1 && slot !== 'basic') {
      this.shockwaves.push({ x: targetWorld.x, y: targetWorld.y, r: 12, maxR: 150, color: '#22d3ee', life: 0, maxLife: 0.4 });
    }
    this.emitHud(true);
    return true;
  }

  handleMobDeath(mob) {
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
    this.spawnParticles(mob.x, mob.y - 26, mob.isBoss ? 48 : 18, {
      color: mob.isBoss ? '#fde047' : '#2dd4bf',
      minSpd: 70,
      maxSpd: 280,
    });
    if (mob.isBoss) {
      this.shockwaves.push({ x: mob.x, y: mob.y, r: 20, maxR: 220, color: '#fde047', life: 0, maxLife: 0.65 });
      this.shakeMag = 14;
      this.shakeTime = 0.45;
      this.spawnFloatText(mob.x, mob.y - 120, `👑 HẠ ĐẠI BOSS: ${mob.name}!`, '#fde047', 23);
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

  // ===== CHUNK STREAMING 1024×1024 PX + QUY HOẠCH THANH VÂN TRẤN CÓ HỒN =====
  getOrGenerateChunk(cx, cy) {
    const key = `${cx},${cy}`;
    if (this.chunks.has(key)) return this.chunks.get(key);

    const originX = cx * CHUNK_SIZE;
    const originY = cy * CHUNK_SIZE;
    const centerX = originX + CHUNK_SIZE * 0.5;
    const centerY = originY + CHUNK_SIZE * 0.5;
    const region = getRegionAt(centerX, centerY);

    const props = [];

    // Quy hoạch dày dặn, chặt chẽ cho 4 chunk lõi Thanh Vân Trấn quanh (0, 0)
    if (cx === 0 && cy === -1) {
      // Phía Bắc Quảng Trường: Tông Môn Đại Điện uy nghiêm + 2 Tượng Rồng Đá + Cây Tùng + Cổng Tam Quan Đông Bắc!
      props.push({ kind: 'sect_hall', x: 0, y: -580, scale: 1.08 });
      props.push({ kind: 'dragon_statue', x: -340, y: -440, scale: 0.72 });
      props.push({ kind: 'dragon_statue', x: 340, y: -440, scale: 0.72 });
      props.push({ kind: 'pine', x: 560, y: -420, scale: 0.88 });
      props.push({ kind: 'lantern', x: 155, y: -260, scale: 0.44 });
      props.push({ kind: 'peach', x: 520, y: -150, scale: 0.92 });
      props.push({ kind: 'gate', x: 840, y: -760, scale: 0.96 });
    } else if (cx === -1 && cy === -1) {
      // Tây Bắc Thanh Vân Trấn: Tháp Trấn Yêu + Đình Cổ + Đèn Đá + Cổng Tam Quan Tây Bắc!
      props.push({ kind: 'pagoda', x: -640, y: -440, scale: 1.08 });
      props.push({ kind: 'lantern', x: -155, y: -260, scale: 0.44 });
      props.push({ kind: 'peach', x: -490, y: -190, scale: 0.9 });
      props.push({ kind: 'maple', x: -720, y: -150, scale: 0.85 });
      props.push({ kind: 'gate', x: -840, y: -760, scale: 0.96 });
    } else if (cx === 0 && cy === 0) {
      // Đông Nam Quảng Trường: Hồ Sen Cổ + Lò Luyện Đan bốc khói linh khí + Đình Cổ + Cây Đào + Cổng Tam Quan!
      props.push({ kind: 'lotus_pond', x: 390, y: 295, scale: 0.82 });
      props.push({ kind: 'cauldron', x: 260, y: 175, scale: 0.48 });
      props.push({ kind: 'pavilion', x: 640, y: 80, scale: 0.96 });
      props.push({ kind: 'peach', x: 520, y: 480, scale: 0.94 });
      props.push({ kind: 'lantern', x: 185, y: 155, scale: 0.42 });
      props.push({ kind: 'lantern', x: 500, y: 220, scale: 0.42 });
      props.push({ kind: 'gate', x: 840, y: 760, scale: 0.96 });
    } else if (cx === -1 && cy === 0) {
      // Tây Nam Quảng Trường: Đình Cổ + Cầu Đá Cổ + Cây Tùng + Đèn Đá + Cổng Tam Quan!
      props.push({ kind: 'pavilion', x: -440, y: 270, scale: 0.98 });
      props.push({ kind: 'bridge', x: -680, y: 460, scale: 0.78 });
      props.push({ kind: 'pine', x: -620, y: 45, scale: 0.86 });
      props.push({ kind: 'peach', x: -240, y: 480, scale: 0.92 });
      props.push({ kind: 'lantern', x: -185, y: 155, scale: 0.42 });
      props.push({ kind: 'lantern', x: -560, y: 260, scale: 0.42 });
      props.push({ kind: 'gate', x: -840, y: 760, scale: 0.96 });
    } else {
      // Các chunk ngoài thị trấn: sinh cảnh dày dặn theo đúng đặc trưng từng vùng!
      const count = region.id === 'thanh_van_tran' ? 6 : 9;
      for (let i = 0; i < count; i++) {
        const wx = originX + 75 + hash2D(cx * 37 + i, cy * 53 + i, 511) * (CHUNK_SIZE - 150);
        const wy = originY + 75 + hash2D(cx * 41 + i, cy * 67 + i, 619) * (CHUNK_SIZE - 150);
        if (Math.hypot(wx, wy) < 620) continue;
        if (TELEPORT_STELES.some((s) => Math.hypot(wx - s.x, wy - s.y) < 190)) continue;

        const roll = hash2D(cx * 19 + i, cy * 23 + i, 809);
        let kind = 'peach';
        let scale = 0.74 + roll * 0.3;

        if (region.id === 'dao_hoa_lam') {
          kind = roll < 0.52 ? 'peach' : roll < 0.72 ? 'maple' : roll < 0.84 ? 'lotus_pond' : roll < 0.93 ? 'lantern' : 'pavilion';
          if (kind === 'lantern') scale = 0.42;
        } else if (region.id === 'truc_lam_kiem_coc') {
          kind = roll < 0.48 ? 'bamboo' : roll < 0.72 ? 'crystal' : roll < 0.88 ? 'sword_mound' : roll < 0.95 ? 'pine' : 'lantern';
          if (kind === 'lantern') scale = 0.42;
        } else if (region.id === 'van_hai_tien_son') {
          kind = roll < 0.28 ? 'pine' : roll < 0.5 ? 'lotus_pond' : roll < 0.72 ? 'gold_crystal' : roll < 0.86 ? 'pavilion' : roll < 0.94 ? 'pagoda' : 'dragon_statue';
        } else if (region.id === 'u_minh_huyet_coc') {
          kind = roll < 0.36 ? 'demon_altar' : roll < 0.62 ? 'maple' : roll < 0.82 ? 'crystal' : roll < 0.93 ? 'sword_mound' : 'lantern';
          if (kind === 'lantern') scale = 0.44;
        } else if (region.id === 'thanh_van_tran') {
          kind = roll < 0.42 ? 'peach' : roll < 0.68 ? 'pine' : roll < 0.86 ? 'lantern' : 'pavilion';
          if (kind === 'lantern') scale = 0.42;
        } else {
          // Vô Tận Hoang Nguyên
          kind = roll < 0.3 ? 'gold_crystal' : roll < 0.58 ? 'demon_altar' : roll < 0.8 ? 'sword_mound' : 'pagoda';
        }
        props.push({ kind, x: wx, y: wy, scale });
      }
    }

    const chunk = { cx, cy, key, originX, originY, region, props };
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
    this.mobs = this.mobs.filter(
      (m) => m.hp > 0 && (m.isBoss || Math.hypot(m.x - this.player.x, m.y - this.player.y) < 1750)
    );

    // 4 Đại Boss Dã Ngoại luôn xuất hiện tại 4 phương!
    for (const bossId of ['boss_cuu_vi', 'boss_kiem_ma', 'boss_van_hai', 'boss_huyet_ma']) {
      const def = WORLD_MOB_TYPES[bossId];
      if (!def?.spawnPos) continue;
      const d = Math.hypot(this.player.x - def.spawnPos.x, this.player.y - def.spawnPos.y);
      if (d < 1600 && !this.mobs.some((m) => m.typeId === bossId && m.hp > 0)) {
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
          patrolX: def.spawnPos.x,
          patrolY: def.spawnPos.y,
          patrolCd: 2,
          hp: def.hp,
          maxHp: def.hp,
          atk: def.atk,
          speed: def.speed,
          radius: def.radius,
          drawH: def.drawH || 220,
          color: def.color,
          hitFlash: 0,
          knockX: 0,
          knockY: 0,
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
      dao_hoa_lam: ['yeu_lang', 'ho_yeu', 'thu_yeu'],
      truc_lam_kiem_coc: ['kiem_hon', 'khoi_loi', 'thanh_xa'],
      van_hai_tien_son: ['hac_yeu', 'loi_tuong', 'bach_ho'],
      u_minh_huyet_coc: ['huyet_ma', 'ta_tu', 'am_long'],
      vo_tan_hoang_nguyen: ['huyet_ma', 'ta_tu', 'am_long', 'bach_ho', 'loi_tuong'],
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
        patrolX: sx + (Math.random() - 0.5) * 160,
        patrolY: sy + (Math.random() - 0.5) * 160,
        patrolCd: 1.5 + Math.random() * 3,
        hp: Math.round(def.hp * outerMult),
        maxHp: Math.round(def.hp * outerMult),
        atk: Math.round(def.atk * outerMult),
        speed: def.speed,
        radius: def.radius,
        drawH: def.drawH || 120,
        color: def.color,
        hitFlash: 0,
        knockX: 0,
        knockY: 0,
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

    const p = this.player;
    if (p.khinhCongCd > 0) p.khinhCongCd = Math.max(0, p.khinhCongCd - dt);
    if (p.speedBuffTimer > 0) p.speedBuffTimer = Math.max(0, p.speedBuffTimer - dt);
    if (p.basicCd > 0) p.basicCd = Math.max(0, p.basicCd - dt);
    if (p.skill1Cd > 0) p.skill1Cd = Math.max(0, p.skill1Cd - dt);
    if (p.ultiCd > 0) p.ultiCd = Math.max(0, p.ultiCd - dt);
    if (p.attackSwingTimer > 0) {
      p.attackSwingTimer = Math.max(0, p.attackSwingTimer - dt);
      p.attackLungeX *= Math.pow(0.02, dt);
      p.attackLungeY *= Math.pow(0.02, dt);
    }

    p.mp = Math.min(p.maxMp, p.mp + dt * 34);
    if (getRegionAt(p.x, p.y).safeZone) {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.08 * dt);
    } else {
      p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.012 * dt);
    }

    // 1. Tính vector di chuyển (WASD / Mũi tên / Joystick / Click-to-Move / Auto-Quest / Auto-Combat)
    let mx = 0;
    let my = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.keys.has('w')) my -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.keys.has('s')) my += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.keys.has('a')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.keys.has('d')) mx += 1;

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
      if (d > (aq.mode === 'npc' ? 115 : 280)) {
        mx = dx / d;
        my = dy / d;
        if (d > 520 && p.khinhCongCd <= 0) {
          p.vx = mx * 200;
          p.vy = my * 200;
          this.triggerKhinhCong();
        }
      } else if (aq.mode === 'npc') {
        const npc = WORLD_NPCS.find((n) => n.id === aq.npcId);
        this.autoQuestTarget = null;
        if (npc) this.onNpcInteract?.(npc);
      } else {
        this.autoCombat = true;
        this.autoQuestTarget = null;
      }
    } else if (mx === 0 && my === 0 && this.autoCombat) {
      let nearest = null;
      let bestD = 950;
      for (const m of this.mobs) {
        if (m.hp <= 0) continue;
        const d = Math.hypot(m.x - p.x, m.y - p.y);
        if (d < bestD) {
          bestD = d;
          nearest = m;
        }
      }
      if (nearest) {
        if (bestD > 145) {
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

    const speedMult = (p.flyingMode ? 1.35 : 1.0) * (p.speedBuffTimer > 0 ? 1.4 : 1.0);
    if (p.khinhCongTimer > 0) {
      p.state = 'jump';
      p.khinhCongTimer = Math.max(0, p.khinhCongTimer - dt);
      p.vx = p.khinhCongDx * 640;
      p.vy = p.khinhCongDy * 640;
      p.z = Math.max(0, p.z + p.vz * dt);
      p.vz -= 2080 * dt;
      p.afterimages.push({ x: p.x, y: p.y, z: p.z, facing: p.facing, alpha: 0.58 });
      if (p.afterimages.length > 5) p.afterimages.shift();
      if (p.khinhCongTimer === 0) {
        p.z = 0;
        p.vz = 0;
        this.shockwaves.push({ x: p.x, y: p.y, r: 8, maxR: 92, color: '#2dd4bf', life: 0, maxLife: 0.36 });
      }
    } else {
      p.z = 0;
      p.vx = mx * p.speed * speedMult;
      p.vy = my * p.speed * speedMult;
      const isMoving = Math.hypot(p.vx, p.vy) > 16;
      p.state = p.attackSwingTimer > 0.04 ? 'attack' : isMoving ? 'run' : 'idle';
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (Math.abs(p.vx) > 8) p.facing = p.vx >= 0 ? 1 : -1;

    // Vòng lặp 4 khung hình chạy thật (9.5 FPS -> 13 FPS khi ăn Đan Tăng Tốc) + hạt bụi mỗi nhịp bước!
    if (p.state === 'run') {
      const fps = p.speedBuffTimer > 0 ? 13 : p.flyingMode ? 11 : 9.5;
      p.runAnimTime += dt * fps;
      p.runFrame = Math.floor(p.runAnimTime) % 4;
      if (p.runFrame !== p.lastStepFrame && (p.runFrame === 0 || p.runFrame === 2)) {
        p.lastStepFrame = p.runFrame;
        const reg = getRegionAt(p.x, p.y);
        const dustCol = p.flyingMode
          ? '#5eead4'
          : reg.id === 'dao_hoa_lam'
          ? '#f9a8d4'
          : reg.id === 'u_minh_huyet_coc'
          ? '#fca5a5'
          : '#e2e8f0';
        this.spawnParticles(p.x - p.facing * 12, p.y + 2, 3, {
          color: dustCol,
          minSpd: 18,
          maxSpd: 58,
          minSize: 2.2,
          maxSize: 4.5,
          minLife: 0.22,
          maxLife: 0.42,
        });
      }
    } else {
      p.lastStepFrame = -1;
    }

    for (const ai of p.afterimages) ai.alpha -= dt * 2.2;
    p.afterimages = p.afterimages.filter((ai) => ai.alpha > 0.04);

    if (this.clickTarget) {
      this.clickTarget.life = Math.max(0, this.clickTarget.life - dt * 0.55);
    }

    // Khói linh khí nhẹ bốc lên từ Lò Luyện Đan tại Thanh Vân Trấn (260, 175)
    if (Math.hypot(p.x - 260, p.y - 175) < 900 && Math.random() < 0.22) {
      this.spawnParticles(260 + (Math.random() - 0.5) * 24, 110, 1, {
        color: '#a7f3d0',
        minSpd: 15,
        maxSpd: 40,
        minSize: 3,
        maxSize: 6,
        minLife: 0.55,
        maxLife: 1.0,
      });
    }

    // Camera bám mượt
    this.cam.x += (p.x - this.cam.x) * Math.min(1, dt * 8.5);
    this.cam.y += (p.y - this.cam.y) * Math.min(1, dt * 8.5);

    // Mở khóa Bia Truyền Tống
    for (const st of TELEPORT_STELES) {
      if (!this.unlockedSteles.has(st.id) && Math.hypot(p.x - st.x, p.y - st.y) < 380) {
        this.unlockedSteles.add(st.id);
        this.shockwaves.push({ x: st.x, y: st.y, r: 16, maxR: 160, color: '#fde047', life: 0, maxLife: 0.6 });
        this.spawnFloatText(st.x, st.y - 100, `✨ ĐÃ MỞ KHÓA: ${st.name}!`, '#fde047', 21);
        this.onSteleDiscovered?.(st);
      }
    }

    // 2. Cập nhật Quái vật (đi tuần tra chậm quanh bãi, nhún chạy khi rượt, giật lùi khi trúng đòn)
    const inSafeZone = getRegionAt(p.x, p.y).safeZone;
    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
      if (Math.abs(m.knockX) > 0.2 || Math.abs(m.knockY) > 0.2) {
        m.x += m.knockX * dt * 10;
        m.y += m.knockY * dt * 10;
        m.knockX *= Math.pow(0.01, dt);
        m.knockY *= Math.pow(0.01, dt);
      }
      const dist = Math.hypot(p.x - m.x, p.y - m.y);
      if (!inSafeZone && (dist < (m.isBoss ? 500 : 340) || m.aggro)) {
        m.aggro = true;
        m.phase += dt * 7.5;
        if (dist > m.radius + 54) {
          const nx = (p.x - m.x) / Math.max(1, dist);
          const ny = (p.y - m.y) / Math.max(1, dist);
          m.x += nx * m.speed * dt;
          m.y += ny * m.speed * dt;
          m.facing = nx >= 0 ? 1 : -1;
        } else {
          m.atkCd -= dt;
          if (m.atkCd <= 0) {
            m.atkCd = m.isBoss ? 1.45 : 1.75;
            const dmg = Math.max(25, Math.round(m.atk - p.def * 0.25));
            p.hp = Math.max(0, p.hp - dmg);
            this.spawnFloatText(p.x, p.y - 72, `-${dmg}`, '#f87171', 16);
            if (p.hp <= 0) {
              p.hp = p.maxHp;
              p.mp = p.maxMp;
              this.autoCombat = false;
              this.teleportTo(0, 110, 'Hồi sinh Thanh Vân Trấn');
              break;
            }
          }
        }
      } else {
        // Tuần tra chậm quanh bãi sinh!
        m.phase += dt * 3.0;
        m.patrolCd -= dt;
        const pdx = m.patrolX - m.x;
        const pdy = m.patrolY - m.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd > 12) {
          m.x += (pdx / pd) * m.speed * 0.34 * dt;
          m.y += (pdy / pd) * m.speed * 0.34 * dt;
          m.facing = pdx >= 0 ? 1 : -1;
        } else if (m.patrolCd <= 0) {
          m.patrolCd = 2.2 + Math.random() * 3.2;
          m.patrolX = m.homeX + (Math.random() - 0.5) * 200;
          m.patrolY = m.homeY + (Math.random() - 0.5) * 160;
        }
      }
    }

    // 3. Hạt Tiên Nguyên hút về người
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
        const spd = 500 + o.age * 280;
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

    // 1. LÁT KÍN NỀN ĐẤT THẬT BẰNG CANVAS PATTERN THEO TỪNG VÙNG (KHÔNG BAO GIỜ TRƠN PHẲNG!)
    for (const ch of visibleChunks) {
      const pat = this.tilePatterns[ch.region.id] || this.tilePatterns.dao_hoa_lam;
      ctx.fillStyle = pat || ch.region.groundA;
      ctx.fillRect(ch.originX, ch.originY, CHUNK_SIZE + 2, CHUNK_SIZE + 2);
    }

    // 2. QUẢNG TRƯỜNG THANH VÂN TRẤN LÁT ĐÁ CỔ + 4 CON ĐƯỜNG ĐÁ TỎA RA 4 PHƯƠNG!
    if (Math.hypot(this.cam.x, this.cam.y) < 2800) {
      const stonePat = this.tilePatterns.thanh_van_tran;
      const grassPat = this.tilePatterns.dao_hoa_lam;

      // Vòng chuyển cỏ mềm bên ngoài thị trấn
      if (grassPat) {
        ctx.save();
        ctx.strokeStyle = grassPat;
        ctx.lineWidth = 340;
        ctx.beginPath();
        ctx.arc(0, 0, SAFE_ZONE_RADIUS + 40, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 4 Con đường đá cổ dẫn ra 4 hướng (Đông Bắc, Tây Bắc, Đông Nam, Tây Nam)
      ctx.save();
      ctx.strokeStyle = stonePat || '#8b9484';
      ctx.lineWidth = 148;
      ctx.lineCap = 'round';
      for (const [tx, ty] of [[1800, -1650], [-1800, -1650], [1800, 1650], [-1800, 1650]]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      // Viền đá mảnh hai bên đường
      ctx.strokeStyle = 'rgba(245, 232, 198, 0.35)';
      ctx.lineWidth = 4;
      for (const [tx, ty] of [[1800, -1650], [-1800, -1650], [1800, 1650], [-1800, 1650]]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.restore();

      // Quảng trường bát giác lát đá cổ sắc nét quanh (0,0) (không còn 2 vòng tròn xanh mờ xấu!)
      ctx.save();
      ctx.fillStyle = stonePat || '#8c9686';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const px = Math.cos(a) * 640;
        const py = Math.sin(a) * 510;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 179, 108, 0.55)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.restore();
    }

    // Đường chỉ dẫn chấm vàng sáng khi Auto-Quest
    if (this.autoQuestTarget) {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.82)';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 14]);
      ctx.lineDashOffset = -this.elapsed * 70;
      ctx.beginPath();
      ctx.moveTo(this.player.x, this.player.y);
      ctx.lineTo(this.autoQuestTarget.x, this.autoQuestTarget.y);
      ctx.stroke();
      ctx.restore();
    }

    // Vòng tròn xanh định vị Click-to-Move chuẩn Võ Lâm
    if (this.clickTarget && this.clickTarget.life > 0) {
      const r = 10 + (1 - this.clickTarget.life) * 28;
      ctx.save();
      ctx.strokeStyle = `rgba(52, 211, 153, ${this.clickTarget.life})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(this.clickTarget.x, this.clickTarget.y, r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. GOM TOÀN BỘ THỰC THỂ & SẮP XẾP THEO TRỤC Y CHÂN ĐẾ (2.5D Y-SORTING)
    const drawList = [];
    for (const ch of visibleChunks) {
      for (const prop of ch.props) {
        drawList.push({ y: prop.y, type: 'prop', data: prop });
      }
    }
    for (const st of TELEPORT_STELES) {
      if (Math.hypot(st.x - this.cam.x, st.y - this.cam.y) < Math.max(W, H) * 0.95) {
        drawList.push({ y: st.y, type: 'stele', data: st });
      }
    }
    for (const npc of WORLD_NPCS) {
      if (Math.hypot(npc.x - this.cam.x, npc.y - this.cam.y) < Math.max(W, H) * 0.95) {
        drawList.push({ y: npc.y, type: 'npc', data: npc });
      }
    }
    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      if (Math.hypot(m.x - this.cam.x, m.y - this.cam.y) < Math.max(W, H) * 0.95) {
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

    // 4. Hạt Tiên Nguyên, Sóng Xung Kích, Hạt VFX, Thiên Lôi & Số Sát Thương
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

    ctx.save();
    ctx.textAlign = 'center';
    for (const ft of this.floatTexts) {
      const alpha = clamp(1 - ft.life / ft.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${ft.size}px "Be Vietnam Pro", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();

    ctx.restore(); // Kết thúc camera world space

    // 5. LỚP VFX CHIÊU THỨC CHUẨN (FIX DỨT ĐIỂM CRASH FRAME 1!)
    this.skillVfx.renderUnderlay(ctx, W, H);
    this.skillVfx.renderOverlay(ctx, W, H);

    // 6. Cánh hoa đào rơi / khí quyển vùng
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
      ctx.globalAlpha = 0.72;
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
    const baseMap = {
      sect_hall: 360,
      pagoda: 370,
      gate: 310,
      pavilion: 295,
      bridge: 210,
      dragon_statue: 270,
      cauldron: 210,
      lotus_pond: 230,
      lantern: 165,
      peach: 265,
      maple: 260,
      pine: 265,
      bamboo: 255,
      crystal: 225,
      gold_crystal: 235,
      sword_mound: 215,
      demon_altar: 245,
    };
    const h = (baseMap[prop.kind] || 240) * prop.scale;
    const w = (img.width / Math.max(1, img.height)) * h;

    ctx.save();
    // Contact shadow mềm giúp vật thể bám chặt mặt đất
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(prop.x, prop.y - 4, w * 0.38, w * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Quầng ánh sáng vàng ấm từ Đèn Đá
    if (prop.kind === 'lantern') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(prop.x, prop.y - h * 0.56, 4, prop.x, prop.y - h * 0.56, 78);
      glow.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
      glow.addColorStop(0.5, 'rgba(251, 146, 60, 0.2)');
      glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(prop.x, prop.y - h * 0.56, 78, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.drawImage(img, prop.x - w * 0.5, prop.y - h + 14, w, h);

    // Gợn sóng nước động trên Hồ Sen Cổ
    if (prop.kind === 'lotus_pond') {
      const rp = (this.elapsed * 0.55) % 1;
      ctx.strokeStyle = `rgba(186, 230, 253, ${(1 - rp) * 0.55})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(prop.x, prop.y - h * 0.44, 14 + rp * 54, (14 + rp * 54) * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawStele(ctx, st) {
    const img = this.images.props.stele;
    const unlocked = this.unlockedSteles.has(st.id);
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(st.x, st.y, 70, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = unlocked ? '#fde047' : 'rgba(148,163,184,0.5)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(st.x, st.y, 76, 38, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (img) {
      const h = 195;
      const w = (img.width / Math.max(1, img.height)) * h;
      ctx.drawImage(img, st.x - w * 0.5, st.y - h + 24, w, h);
    }
    ctx.font = '800 12.5px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = unlocked ? '#fde047' : '#cbd5e1';
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
    ctx.lineWidth = 3.5;
    const label = unlocked ? `🌀 ${st.name}` : `🔒 ${st.name}`;
    ctx.strokeText(label, st.x, st.y - 180);
    ctx.fillText(label, st.x, st.y - 180);
    ctx.restore();
  }

  /**
   * VẼ 6 NPC BẰNG ẢNH PNG TRONG SUỐT SẮC NÉT (ĐÃ XÓA SẠCH HÌNH THANG EMOJI CŨ!)
   */
  drawNpc(ctx, npc) {
    const img = this.images.npcs[npc.id];
    const breath = 1 + Math.sin(this.elapsed * 2.4 + npc.x * 0.02) * 0.018;
    const drawH = 148;
    const drawW = img ? (img.width / Math.max(1, img.height)) * drawH : 92;

    const mq = this.questHints.mainQuest;
    const dqs = this.questHints.dailyQuests || [];
    let marker = '';
    if (mq && mq.npcId === npc.id) marker = mq.readyToClaim ? '?' : '!';
    else if (dqs.some((q) => q.npcId === npc.id && q.readyToClaim)) marker = '?';
    else if (dqs.some((q) => q.npcId === npc.id && !q.claimed)) marker = '!';

    ctx.save();
    // Contact shadow + vòng sáng vàng nhạt dưới chân NPC
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(npc.x, npc.y, 32, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${npc.color}88`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(npc.x, npc.y, 40, 17, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (img) {
      ctx.save();
      ctx.translate(npc.x, npc.y + 4);
      ctx.scale(1, breath);
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    // Tên NPC
    ctx.font = '800 12.5px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
    ctx.strokeText(npc.name, npc.x, npc.y - drawH - 10);
    ctx.fillStyle = npc.color;
    ctx.fillText(npc.name, npc.x, npc.y - drawH - 10);

    // Dấu ! hoặc ? vàng nảy nhún rõ nét
    if (marker) {
      const my = npc.y - drawH - 36 + Math.sin(this.elapsed * 6) * 5;
      ctx.font = '900 32px "Be Vietnam Pro", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#78350f';
      ctx.strokeText(marker, npc.x, my);
      ctx.fillStyle = marker === '?' ? '#fde047' : '#fbbf24';
      ctx.fillText(marker, npc.x, my);
    }

    // Bong bóng thoại ngắn định kỳ phía trên đầu NPC cho thế giới có hồn!
    if (Array.isArray(npc.barks) && npc.barks.length > 0) {
      const slot = (this.elapsed + Math.abs(npc.x) * 0.03) % 14;
      if (slot < 4.0) {
        const bark = npc.barks[Math.floor((this.elapsed + Math.abs(npc.y)) / 14) % npc.barks.length];
        const by = npc.y - drawH - (marker ? 72 : 34);
        ctx.font = '700 11px "Be Vietnam Pro", sans-serif';
        const tw = ctx.measureText(bark).width + 18;
        ctx.globalAlpha = slot < 0.4 ? slot / 0.4 : slot > 3.5 ? (4.0 - slot) / 0.5 : 0.92;
        ctx.fillStyle = 'rgba(248, 240, 218, 0.95)';
        ctx.strokeStyle = '#926331';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(npc.x - tw * 0.5, by - 16, tw, 24, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#3b210e';
        ctx.fillText(bark, npc.x, by);
      }
    }
    ctx.restore();
  }

  /**
   * VẼ 12 LOÀI QUÁI & 4 ĐẠI BOSS DÃ NGOẠI BẰNG ẢNH PNG TRONG SUỐT!
   */
  drawMob(ctx, m) {
    const img = this.images.mobs[m.typeId];
    const bob = Math.abs(Math.sin(m.phase)) * (m.aggro ? 7 : 3.5);
    const drawH = m.drawH || (m.isBoss ? 225 : 124);
    const drawW = img ? (img.width / Math.max(1, img.height)) * drawH : drawH;

    ctx.save();
    // Contact shadow bám mặt đất
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(m.x, m.y + 2, m.radius * 0.95, m.radius * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    if (m.isBoss) {
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 2, m.radius * 1.4, m.radius * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (img) {
      ctx.save();
      ctx.translate(m.x, m.y + 6 - bob);
      ctx.scale(m.facing, 1);
      if (m.hitFlash > 0) {
        ctx.filter = 'brightness(2.3) saturate(0.4)';
      }
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    // Thanh HP + tên quái / Đại Boss
    const bw = m.isBoss ? 150 : 70;
    const bx = m.x - bw * 0.5;
    const by = m.y - drawH - 12 - bob;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, m.isBoss ? 10 : 6);
    ctx.fillStyle = m.isBoss ? '#ef4444' : '#fb7185';
    ctx.fillRect(bx, by, bw * clamp(m.hp / m.maxHp, 0, 1), m.isBoss ? 8 : 4);

    ctx.font = `${m.isBoss ? '900 13px' : '700 11px'} "Be Vietnam Pro", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
    const lbl = `${m.isBoss ? '👑 ' : ''}${m.name} (Lv.${m.level})`;
    ctx.strokeText(lbl, m.x, by - 5);
    ctx.fillStyle = m.isBoss ? '#fde047' : '#fecaca';
    ctx.fillText(lbl, m.x, by - 5);
    ctx.restore();
  }

  /**
   * VẼ NHÂN VẬT CHÍNH:
   * - Idle: iso_<classId>.png + thở mượt scaleY 1.00 <-> 1.025
   * - Run: 4 khung hình chạy thật foot-aligned run_<classId>_0..3.png (9.5–13 FPS)
   * - Jump (Khinh Công): frame 1 bay cao trục Z + 4 tàn ảnh + bóng đổ co nhỏ dưới đất
   * - Attack: chồm người hướng mục tiêu + SkillVfxEngine!
   */
  drawPlayer(ctx) {
    const p = this.player;
    const idleImg = this.images.heroesIdle[this.classId] || this.images.heroesIdle.swordmage;
    const runFrames = this.images.heroesRun[this.classId] || [];

    let sprite = idleImg;
    let isRunSheetFrame = false;
    if (p.state === 'jump' && runFrames[1]) {
      sprite = runFrames[1];
      isRunSheetFrame = true;
    } else if (p.state === 'run' && runFrames[p.runFrame]) {
      sprite = runFrames[p.runFrame];
      isRunSheetFrame = true;
    }

    const drawH = isRunSheetFrame ? 158 : 148;
    const drawW = sprite ? (sprite.width / Math.max(1, sprite.height)) * drawH : 132;
    const px = p.x + p.attackLungeX;
    const py = p.y + p.attackLungeY;
    const heroY = py - p.z;

    // 1. Contact shadow mềm bám sát mặt đất (co giãn theo bước chạy & thu nhỏ khi Khinh Công!)
    ctx.save();
    const stepPulse = p.state === 'run' ? (p.runFrame % 2 === 0 ? 1.06 : 0.92) : 1.0;
    const shadowScale = clamp(1 - p.z / 260, 0.42, 1) * stepPulse;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.beginPath();
    ctx.ellipse(px, py + 2, 34 * shadowScale, 14 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Trận Pháp 2.5D dưới chân (đồng bộ SR / SSR / UR Lăng Kính 3 tầng từ Sử Thi!)
    drawMagicRuneCircle25D(
      ctx,
      px,
      py + 2,
      62,
      this.elapsed,
      this.visualLoadout?.runeTier || 0,
      BOSS_CLASSES[this.classId]?.accent || '#2dd4bf'
    );

    // 3. Phi Kiếm / Đằng Vân phát sáng dưới chân khi Ngự Kiếm Phi Hành
    if (p.flyingMode) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const swGrad = ctx.createLinearGradient(px - 60, heroY, px + 60, heroY);
      swGrad.addColorStop(0, 'rgba(45, 212, 191, 0)');
      swGrad.addColorStop(0.5, '#a7f3d0');
      swGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = swGrad;
      ctx.beginPath();
      ctx.ellipse(px, heroY - 2, 60, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. 4 Tàn ảnh mờ màu hệ khi nhảy Khinh Công!
    const jumpImg = runFrames[1] || idleImg;
    if (p.afterimages.length > 0 && jumpImg) {
      const aH = runFrames[1] ? 158 : 148;
      const aW = (jumpImg.width / Math.max(1, jumpImg.height)) * aH;
      for (const ai of p.afterimages) {
        ctx.save();
        ctx.globalAlpha = ai.alpha * 0.55;
        ctx.translate(ai.x, ai.y - ai.z);
        ctx.scale(ai.facing, 1);
        ctx.filter = 'hue-rotate(115deg) brightness(1.45)';
        ctx.drawImage(jumpImg, -aW * 0.5, -aH + 8, aW, aH);
        ctx.restore();
      }
    }

    // 5. Đôi Cánh Năng Lượng & Vòng Pháp Luân sau lưng (SR / SSR / UR)
    drawHeroBackWingsAndHalo(
      ctx,
      px,
      heroY,
      drawW,
      drawH,
      this.elapsed,
      this.visualLoadout?.backTier || 0
    );

    // 6. Pháp Bảo nửa vòng sau
    if (this.visualLoadout?.orbitArtifact) {
      drawOrbitingArtifact25D(ctx, px, heroY, drawW, drawH, this.elapsed, this.images.artifact, this.visualLoadout.orbitArtifact, 'back');
    }

    // 7. Vẽ Sprite Nhân Vật (Idle thở mượt / Run 4 khung foot-aligned / Jump / Attack)
    if (sprite) {
      ctx.save();
      ctx.translate(px, heroY + 6);
      const breathY = p.state === 'idle' ? 1.012 + Math.sin(this.elapsed * 3.2) * 0.013 : 1.0;
      ctx.scale(p.facing, breathY);
      if (p.attackSwingTimer > 0) ctx.scale(1.06, 1.04);
      ctx.drawImage(sprite, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    // 8. Pháp Bảo nửa vòng trước
    if (this.visualLoadout?.orbitArtifact) {
      drawOrbitingArtifact25D(ctx, px, heroY, drawW, drawH, this.elapsed, this.images.artifact, this.visualLoadout.orbitArtifact, 'front');
    }

    // 9. Danh Hiệu Cảnh Giới & Tên Nhân Vật
    ctx.save();
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.95)';
    ctx.font = '900 11px "Be Vietnam Pro", sans-serif';
    ctx.strokeText(`[${this.realmTitle}]`, px, heroY - drawH - 12);
    ctx.fillStyle = this.realmColor;
    ctx.fillText(`[${this.realmTitle}]`, px, heroY - drawH - 12);

    ctx.font = '800 13px "Be Vietnam Pro", sans-serif';
    ctx.strokeText(this.displayName, px, heroY - drawH + 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(this.displayName, px, heroY - drawH + 4);
    ctx.restore();
  }

  /**
   * MINI-MAP TRÒN HIỂN THỊ RÕ MÀU 5 VÙNG ĐỊA HÌNH + ĐƯỜNG ĐÁ + 6 NPC + 4 ĐẠI BOSS!
   */
  renderMiniMap() {
    const ctx = this.miniCtx;
    const cvs = this.miniCanvas;
    if (!ctx || !cvs) return;
    const size = cvs.width;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.48;
    const scale = r / 3400;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Vẽ 4 góc địa hình thật theo tọa độ quanh gốc (0, 0) — an toàn tuyệt đối ở mọi tọa độ vô hạn!
    const ox = cx + (0 - this.player.x) * scale;
    const oy = cy + (0 - this.player.y) * scale;
    const cx0 = clamp(ox, -size, size * 2);
    const cy0 = clamp(oy, -size, size * 2);
    const BIG = size * 4;

    // Đông Bắc: Đào Hoa Lâm (xanh tươi)
    ctx.fillStyle = WORLD_REGIONS.dao_hoa_lam.mapColor;
    ctx.fillRect(cx0, cy0 - BIG, BIG, BIG);
    // Tây Bắc: Trúc Lâm Kiếm Cốc (xanh đậm)
    ctx.fillStyle = WORLD_REGIONS.truc_lam_kiem_coc.mapColor;
    ctx.fillRect(cx0 - BIG, cy0 - BIG, BIG, BIG);
    // Đông Nam: Vân Hải Tiên Sơn (xanh ngọc)
    ctx.fillStyle = WORLD_REGIONS.van_hai_tien_son.mapColor;
    ctx.fillRect(cx0, cy0, BIG, BIG);
    // Tây Nam: U Minh Huyết Cốc (đỏ sẫm)
    ctx.fillStyle = WORLD_REGIONS.u_minh_huyet_coc.mapColor;
    ctx.fillRect(cx0 - BIG, cy0, BIG, BIG);

    // 4 Con đường đá tỏa từ Thanh Vân Trấn
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.lineWidth = 3;
    for (const [tx, ty] of [[1800, -1650], [-1800, -1650], [1800, 1650], [-1800, 1650]]) {
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + tx * scale, oy + ty * scale);
      ctx.stroke();
    }

    // Thanh Vân Trấn (xám đá trấn)
    ctx.fillStyle = WORLD_REGIONS.thanh_van_tran.mapColor;
    ctx.beginPath();
    ctx.arc(ox, oy, SAFE_ZONE_RADIUS * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Bia Truyền Tống
    for (const st of TELEPORT_STELES) {
      const mx = cx + (st.x - this.player.x) * scale;
      const my = cy + (st.y - this.player.y) * scale;
      ctx.fillStyle = this.unlockedSteles.has(st.id) ? '#22d3ee' : '#94a3b8';
      ctx.fillRect(mx - 3, my - 3, 6, 6);
    }

    // 6 NPC (chấm vàng)
    for (const npc of WORLD_NPCS) {
      const mx = cx + (npc.x - this.player.x) * scale;
      const my = cy + (npc.y - this.player.y) * scale;
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4 Đại Boss Dã Ngoại (luôn hiển thị chấm đỏ lớn nhấp nháy!)
    for (const bid of ['boss_cuu_vi', 'boss_kiem_ma', 'boss_van_hai', 'boss_huyet_ma']) {
      const b = WORLD_MOB_TYPES[bid];
      if (!b?.spawnPos) continue;
      const mx = cx + (b.spawnPos.x - this.player.x) * scale;
      const my = cy + (b.spawnPos.y - this.player.y) * scale;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(mx, my, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Quái quanh người chơi
    for (const m of this.mobs) {
      if (m.hp <= 0 || m.isBoss) continue;
      const mx = cx + (m.x - this.player.x) * scale;
      const my = cy + (m.y - this.player.y) * scale;
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(mx, my, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Chấm trắng người chơi ở tâm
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
    window.removeEventListener('blur', this._onBlur);
    this.canvas?.removeEventListener('pointerdown', this._onPointerDown);
  }
}
