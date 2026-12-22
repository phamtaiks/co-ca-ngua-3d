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


// Đồng bộ tên/mã phái giữa Sử Thi <-> Tu Tiên (tránh lệch classId khi chuyển chế độ)
const CANONICAL_CLASS_MAP = {
  swordmage: 'swordmage',
  kiem_phap_su: 'swordmage',
  tu_tien: 'swordmage',
  knight: 'knight',
  hiep_si: 'knight',
  su_thi: 'knight',
  archer: 'archer',
  cung_thu: 'archer',
  lancer: 'lancer',
  thuong_ky: 'lancer',
  assassin: 'assassin',
  thich_khach: 'assassin',
  berserker: 'berserker',
  cuong_chien: 'berserker',
};

function normalizeClassId(rawId) {
  if (!rawId) return 'swordmage';
  const key = String(rawId).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  return CANONICAL_CLASS_MAP[key] || (BOSS_CLASSES[key] ? key : 'swordmage');
}

// Chu kỳ mở cổng mặc định: 30 phút (1.800.000 ms)
const PORTAL_OPEN_INTERVAL_MS = 30 * 60 * 1000;

// Cấu hình hiệu ứng đột phá cảnh giới theo từng bậc Tu Tiên
const REALM_BREAKTHROUGH_TIERS = [
  {
    match: /hóa thần|hoa than|độ kiếp|do kiep|tiên|tien/i,
    tier: 4,
    primary: '#e879f9',
    secondary: '#fde047',
    flash: '#f5d0fe',
    rings: 3,
    shake: 20,
    label: 'THIÊN LÔI HÓA THẦN',
  },
  {
    match: /nguyên anh|nguyen anh/i,
    tier: 3,
    primary: '#a855f7',
    secondary: '#38bdf8',
    flash: '#e9d5ff',
    rings: 3,
    shake: 18,
    label: 'NGUYÊN ANH LÔI KIẾP',
  },
  {
    match: /kim đan|kim dan/i,
    tier: 2,
    primary: '#f59e0b',
    secondary: '#fef08a',
    flash: '#fde68a',
    rings: 2,
    shake: 16,
    label: 'KIM ĐAN THIÊN HỎA',
  },
  {
    match: /trúc cơ|truc co/i,
    tier: 1,
    primary: '#22d3ee',
    secondary: '#5eead4',
    flash: '#cffafe',
    rings: 2,
    shake: 14,
    label: 'TRÚC CƠ LAM NGỌC',
  },
  {
    match: /luyện khí|luyen khi/i,
    tier: 0,
    primary: '#fde047',
    secondary: '#2dd4bf',
    flash: '#fef9c3',
    rings: 1,
    shake: 11,
    label: 'LUYỆN KHÍ TỤ LINH',
  },
];

function getRealmBreakthroughStyle(title = '') {
  for (const cfg of REALM_BREAKTHROUGH_TIERS) {
    if (cfg.match.test(title)) return cfg;
  }
  return REALM_BREAKTHROUGH_TIERS[REALM_BREAKTHROUGH_TIERS.length - 1];
}

const MAX_PARTICLES = 220;
const MAX_ACTIVE_MOBS = 24;
const ACTIVE_SIM_RADIUS = 1400;

// Bán kính vùng chặn gốc cây / chân công trình (bridge = 0 để đi qua cầu được)
const PROP_COLLIDER_RADIUS = {
  peach: 26,
  pine: 26,
  maple: 26,
  bamboo: 24,
  lantern: 16,
  cauldron: 32,
  crystal: 30,
  gold_crystal: 32,
  sword_mound: 30,
  demon_altar: 42,
  dragon_statue: 38,
  lotus_pond: 48,
  pavilion: 64,
  pagoda: 74,
  sect_hall: 90,
  gate: 52,
  bridge: 0,
};

// Hồ sơ chuyển động riêng cho 6 NPC tại Thanh Vân Trấn (tuần tra quanh vị trí gốc 72–145px)
const NPC_LOCOMOTION_PROFILES = {
  thai_at: { style: 'stroll', patrolRadius: 115, speed: 34, pauseMin: 3.0, pauseMax: 5.0 },
  tran_ma: { style: 'stroll', patrolRadius: 120, speed: 38, pauseMin: 3.0, pauseMax: 5.0 },
  linh_su: { style: 'hop', patrolRadius: 145, speed: 68, hopAmp: 11, pauseMin: 1.0, pauseMax: 2.2 },
  tien_duoc: { style: 'float', patrolRadius: 132, speed: 46, zBase: 16, zAmp: 6, particleColor: '#4ade80' },
  tho_ren: { style: 'forge', patrolRadius: 76, speed: 30, pauseMin: 3.2, pauseMax: 5.2, particleColor: '#fb923c' },
  thuong_nhan: { style: 'glide', patrolRadius: 128, speed: 40, zBase: 11, zAmp: 4.5, glowColor: '#a855f7' },
};

// Phân 3 nhóm chuyển động riêng cho 12 loài Quái vật (fly / leap / heavy)
const MOB_LOCOMOTION_PROFILES = {
  // Nhóm 1: Bay Lượn (z = 18..34px, tuần tra vòng cung, thả vệt linh khí/sét/khói đỏ, bắn phép từ trên không)
  kiem_hon: { group: 'fly', zMin: 18, zMax: 34, trailColor: '#34d399', projColor: '#5eead4' },
  hac_yeu: { group: 'fly', zMin: 20, zMax: 34, trailColor: '#bae6fd', projColor: '#7dd3fc' },
  loi_tuong: { group: 'fly', zMin: 18, zMax: 32, trailColor: '#60a5fa', projColor: '#38bdf8' },
  ta_tu: { group: 'fly', zMin: 18, zMax: 34, trailColor: '#f87171', projColor: '#c084fc' },
  // Nhóm 2: Chạy Phóng & Nhảy Vồ (nhịp phóng bật z=14px + squash/stretch + bụi cỏ + windup 0.25s rồi lunge)
  yeu_lang: { group: 'leap', leapAmp: 14, dustColor: '#86efac' },
  ho_yeu: { group: 'leap', leapAmp: 14, dustColor: '#f9a8d4' },
  bach_ho: { group: 'leap', leapAmp: 15, dustColor: '#bae6fd' },
  am_long: { group: 'leap', leapAmp: 15, dustColor: '#c084fc' },
  thanh_xa: { group: 'leap', leapAmp: 13, dustColor: '#4ade80' },
  // Nhóm 3: Dậm Bước Nặng (chậm rãi, lắc thân nặng, nhả 2-3 hạt bụi đá mỗi nhịp bước)
  thu_yeu: { group: 'heavy', dustColor: '#a3e635' },
  khoi_loi: { group: 'heavy', dustColor: '#cbd5e1' },
  huyet_ma: { group: 'heavy', dustColor: '#fca5a5' },
};

// 4 Đại Boss Dã Ngoại với phong thái di chuyển & tuyệt kỹ riêng
const BOSS_LOCOMOTION_PROFILES = {
  boss_cuu_vi: { style: 'fox_empress', zBase: 30, zAmp: 8, trailColor: '#f9a8d4', skillInterval: 6.8 },
  boss_kiem_ma: { style: 'sword_sovereign', zBase: 4, zAmp: 2, trailColor: '#2dd4bf', skillInterval: 7.2 },
  boss_van_hai: { style: 'thunder_roc', zBase: 45, zAmp: 10, trailColor: '#38bdf8', skillInterval: 7.5 },
  boss_huyet_ma: { style: 'blood_emperor', zBase: 0, zAmp: 0, trailColor: '#ef4444', skillInterval: 7.8 },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Thứ tự hàng chuẩn 8 hướng: 0=S, 1=SE, 2=E, 3=NE, 4=N, 5=NW, 6=W, 7=SW
// hysteresis (đơn vị = 1 cung 45°): giữ hướng cũ khi vector chỉ lắc nhẹ quanh ranh giới 22.5°
// -> hết nhấp nháy/khựng khi đi chéo bằng joystick hoặc khi AI rẽ nhẹ.
const DIR8_HYSTERESIS = 0.2; // ~9°
function vectorToDir8(vx, vy, fallbackDir = 0, hysteresis = 0) {
  if (!Number.isFinite(vx) || !Number.isFinite(vy) || Math.hypot(vx, vy) < 0.05) return fallbackDir;
  const deg = (Math.atan2(vy, vx) * 180) / Math.PI; // 0=East, 90=South, -90=North
  const shifted = (((90 - deg) % 360) + 360) % 360;
  const sector = shifted / 45; // liên tục 0..8
  if (hysteresis > 0 && fallbackDir >= 0 && fallbackDir <= 7) {
    let delta = Math.abs(sector - fallbackDir) % 8;
    if (delta > 4) delta = 8 - delta;
    if (delta <= 0.5 + hysteresis) return fallbackDir;
  }
  return Math.round(sector) % 8;
}

/**
 * Bộ đếm hoạt ảnh dùng chung cho MỌI thực thể 8 hướng (Hero / NPC / Quái / Boss).
 * animTimer cộng dồn liên tục cho cả 8 hướng 0..7 — đổi hướng chỉ đổi hàng (dir8),
 * KHÔNG reset frameIndex -> bước chân liền mạch khi rẽ ngang / đi lùi / lướt.
 */
function stepDir8Anim(e, dt, fps, animating, cols = 4) {
  if (animating) {
    e.animTimer = (e.animTimer || 0) + dt * fps;
    e.frameIndex = Math.floor(e.animTimer) % cols;
  } else {
    e.frameIndex = 0;
  }
  e.spriteFrame = e.frameIndex; // tương thích fallback 4 khung cũ
  return e.frameIndex;
}

// Ánh xạ ID nội bộ -> khóa manifest trong /images/tutien_world/dir8/manifest.json
const ENTITY_DIR8_KEYS = {
  // 4 Đại Boss Dã Ngoại
  boss_cuu_vi: 'boss_fox_empress',
  boss_kiem_ma: 'boss_sword_sovereign',
  boss_van_hai: 'boss_thunder_roc',
  boss_huyet_ma: 'boss_blood_emperor',
  // 12 Loài Quái Vật (sẵn sàng tự nhận khi bổ sung ảnh Đợt 2/3!)
  yeu_lang: 'mob_wolf',
  ho_yeu: 'mob_fox',
  thu_yeu: 'mob_treant',
  kiem_hon: 'mob_sword_ghost',
  khoi_loi: 'mob_golem',
  thanh_xa: 'mob_serpent',
  hac_yeu: 'mob_crane',
  loi_tuong: 'mob_thunder_guard',
  huyet_ma: 'mob_blood_brute',
  ta_tu: 'mob_dark_cultivator',
  bach_ho: 'mob_ice_tiger',
  am_long: 'mob_void_beast',
  // 6 NPC Thanh Vân Trấn
  thai_at: 'npc_thai_at',
  tran_ma: 'npc_tran_ma',
  tien_duoc: 'npc_duoc_su',
  linh_su: 'npc_linh_nhi',
  tho_ren: 'npc_thiet_tuong',
  thuong_nhan: 'npc_thuong_nhan',
};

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
 * Xử lý 1 lần duy nhất khi nạp Sprite Sheet VFX 4x4:
 * - Khử nhiễu nền xám đen quanh viền
 * - Phủ mặt nạ mờ dần hình tròn (radial feather) cho từng ô 4x4
 * -> Hết hoàn toàn lỗi viền hình vuông khi vẽ đè lên bản đồ!
 */
function prepareFeatheredVfxSheet(img, cols = 4, rows = 4) {
  try {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return img;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const octx = out.getContext('2d');

    const cw = Math.floor(w / cols);
    const ch = Math.floor(h / rows);
    const cellCvs = document.createElement('canvas');
    cellCvs.width = cw;
    cellCvs.height = ch;
    const cctx = cellCvs.getContext('2d', { willReadFrequently: true });

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        cctx.globalCompositeOperation = 'source-over';
        cctx.clearRect(0, 0, cw, ch);
        cctx.drawImage(img, c * cw, r * ch, cw, ch, 0, 0, cw, ch);

        // Khử nền xám tối (nhiễu nén JPG/PNG) để blend lighter trong suốt tuyệt đối
        const imgData = cctx.getImageData(0, 0, cw, ch);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = Math.max(d[i], d[i + 1], d[i + 2]);
          if (lum < 24) {
            d[i] = 0;
            d[i + 1] = 0;
            d[i + 2] = 0;
            d[i + 3] = 0;
          } else if (lum < 56) {
            const k = (lum - 24) / 32;
            d[i] = Math.round(d[i] * k);
            d[i + 1] = Math.round(d[i + 1] * k);
            d[i + 2] = Math.round(d[i + 2] * k);
            d[i + 3] = Math.round(d[i + 3] * k);
          }
        }
        cctx.putImageData(imgData, 0, 0);

        // Mặt nạ mờ tròn mềm ở mép ô -> xóa sạch đường cắt hình vuông!
        cctx.globalCompositeOperation = 'destination-in';
        const rad = Math.min(cw, ch) * 0.48;
        const grad = cctx.createRadialGradient(cw * 0.5, ch * 0.5, rad * 0.56, cw * 0.5, ch * 0.5, rad);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.75, 'rgba(255,255,255,0.85)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        cctx.fillStyle = grad;
        cctx.fillRect(0, 0, cw, ch);

        octx.drawImage(cellCvs, c * cw, r * ch);
      }
    }
    return out;
  } catch (err) {
    return img;
  }
}

/**
 * Xử lý 1 lần duy nhất khi nạp Sprite Sheet tấn công 4x8 (`hero_*_atk.png`):
 * - Nếu ảnh đã trong suốt sẵn (alpha ở góc < 20) -> giữ nguyên 100%.
 * - Nếu còn dính nền trắng (lỗi tách nền nhầm) hoặc nền đen -> tự động flood-fill từ 4 mép từng ô
 *   để xóa sạch nền bên ngoài mà KHÔNG ăn lẹm vào áo trắng / ánh sáng bên trong nhân vật!
 */
function prepareCleanAtkSheet(img, cols = 4, rows = 8) {
  try {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return img;

    const cvs = document.createElement('canvas');
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // Kiểm tra nhanh 4 góc ảnh: nếu đã trong suốt thì khỏi xử lý
    const corners = [
      0,
      (w - 1) * 4,
      ((h - 1) * w) * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];
    let opaqueCorners = 0;
    let avgR = 0, avgG = 0, avgB = 0;
    for (const idx of corners) {
      if (d[idx + 3] > 200) {
        opaqueCorners++;
        avgR += d[idx];
        avgG += d[idx + 1];
        avgB += d[idx + 2];
      }
    }
    if (opaqueCorners < 2) return img;

    avgR /= opaqueCorners;
    avgG /= opaqueCorners;
    avgB /= opaqueCorners;

    const isWhiteBg = avgR > 200 && avgG > 200 && avgB > 200;
    const isBlackBg = avgR < 40 && avgG < 40 && avgB < 40;
    if (!isWhiteBg && !isBlackBg) return img;

    const cw = Math.floor(w / cols);
    const ch = Math.floor(h / rows);
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);

    const isBgPixel = (idx) => {
      const r = d[idx], g = d[idx + 1], b = d[idx + 2], a = d[idx + 3];
      if (a < 20) return true;
      if (isWhiteBg) {
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        return minC > 195 && (maxC - minC) < 42;
      } else {
        const maxC = Math.max(r, g, b);
        return maxC < 44;
      }
    };

    // Flood-fill riêng từng ô 4x8 từ 4 cạnh viền ô
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x0 = col * cw;
        const y0 = row * ch;
        const x1 = col === cols - 1 ? w : x0 + cw;
        const y1 = row === rows - 1 ? h : y0 + ch;

        let head = 0, tail = 0;
        const push = (px, py) => {
          const p = py * w + px;
          if (visited[p]) return;
          if (!isBgPixel(p * 4)) return;
          visited[p] = 1;
          queue[tail++] = p;
        };

        for (let x = x0; x < x1; x++) {
          push(x, y0);
          push(x, y1 - 1);
        }
        for (let y = y0; y < y1; y++) {
          push(x0, y);
          push(x1 - 1, y);
        }

        while (head < tail) {
          const p = queue[head++];
          const px = p % w;
          const py = (p - px) / w;
          d[p * 4 + 3] = 0;
          if (px > x0) push(px - 1, py);
          if (px + 1 < x1) push(px + 1, py);
          if (py > y0) push(px, py - 1);
          if (py + 1 < y1) push(px, py + 1);
        }

        // Khử viền trắng/đen mờ 1px bám quanh mép nhân vật
        for (let y = y0 + 1; y < y1 - 1; y++) {
          for (let x = x0 + 1; x < x1 - 1; x++) {
            const p = y * w + x;
            if (visited[p]) continue;
            if (visited[p - 1] || visited[p + 1] || visited[p - w] || visited[p + w]) {
              const idx = p * 4;
              const r = d[idx], g = d[idx + 1], b = d[idx + 2];
              if (isWhiteBg && Math.min(r, g, b) > 165 && (Math.max(r, g, b) - Math.min(r, g, b)) < 55) {
                d[idx + 3] = Math.round(d[idx + 3] * 0.25);
              } else if (isBlackBg && Math.max(r, g, b) < 62) {
                d[idx + 3] = Math.round(d[idx + 3] * 0.25);
              }
            }
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return cvs;
  } catch (err) {
    return img;
  }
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
    this.dpr = window.innerWidth < 768 ? Math.min(window.devicePixelRatio || 1, 1.35) : Math.min(window.devicePixelRatio || 1, 1.5);
    this.miniMapTimer = 0;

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
      dir8: 0,
      moveAngle: 0,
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
      animTimer: 0,
      frameIndex: 0,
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
      attackDuration: 0.34,
      attackSlot: 'basic',
      attackAngle: 0,
      attackFrame: 0,
      attackSpin: 0,
      attackLiftZ: 0,
      comboStep: 0,
      comboResetTimer: 0,
      attackLungeX: 0,
      attackLungeY: 0,
      attackLockTimer: 0,
    };

    this.cam = { x: this.player.x, y: this.player.y };
    this.camZoom = window.innerWidth < 768 ? 0.62 : 1.0;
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
    this.bossTelegraphs = [];
    this.enemyProjectiles = [];
    this.epicEffects = [];
    this.bossRespawnAt = {};
    this.portalIntervalMs = options.portalIntervalMs || PORTAL_OPEN_INTERVAL_MS;
    this.portalNextOpenAt = Number(options.portalNextOpenAt) || (Date.now() + this.portalIntervalMs);
    this.portalWindowDurationMs = 90_000;
    this.mapWaypoint = null;
    this.activeDialogNpcId = null;

    // 6 NPC runtime có vật lý 2.5D, vùng tuần tra riêng & tương tác quay mặt tự nhiên
    this.npcs = WORLD_NPCS.map((def, idx) => {
      const prof = NPC_LOCOMOTION_PROFILES[def.id] || { style: 'stroll', patrolRadius: 100, speed: 34, pauseMin: 3, pauseMax: 5 };
      return {
        ...def,
        homeX: def.x,
        homeY: def.y,
        x: def.x,
        y: def.y,
        vx: 0,
        vy: 0,
        z: prof.zBase || 0,
        vz: 0,
        facing: def.x >= 0 ? -1 : 1,
        dir8: 0,
        animPhase: idx * 1.37,
        animTimer: idx * 0.7,
        spriteFrame: 0,
        state: 'idle',
        scaleX: 1,
        scaleY: 1,
        tiltAngle: 0,
        targetX: def.x,
        targetY: def.y,
        pauseTimer: 1.2 + (idx % 3) * 1.1,
        fxTimer: 0.4 + idx * 0.2,
        stepToggle: 0,
        profile: prof,
      };
    });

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
      worldMap: null,
      artifact: null,
      vfxSheets: {},
    };
    this.tilePatterns = {};
    this.dir8Sheets = {};
    this.skillVfx = new SkillVfxEngine();

    window.__ttWorld = this;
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
        this.miniMapTimer += dt;
        if (this.miniMapTimer >= 0.08) {
          this.miniMapTimer = 0;
          this.renderMiniMap();
        }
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

    // 4. Nạp bộ 4 khung hình AAA cho 6 NPC (24 PNG foot-aligned 256×256)
    for (const npc of WORLD_NPCS) {
      this.images.npcs[npc.id] = [null, null, null, null];
      const prefix = npc.animPrefix;
      if (prefix) {
        for (let f = 0; f < 4; f++) {
          loadImg(`${prefix}_${f}.png`).then((img) => {
            if (img) this.images.npcs[npc.id][f] = img;
          });
        }
      } else if (npc.image) {
        loadImg(npc.image).then((img) => {
          if (img) this.images.npcs[npc.id][0] = img;
        });
      }
    }

    // 5. Nạp bộ 4 khung hình AAA cho 12 Quái (48 PNG 256×256) & 4 Đại Boss (16 PNG 320×320)
    for (const def of Object.values(WORLD_MOB_TYPES)) {
      this.images.mobs[def.id] = [null, null, null, null];
      const prefix = def.animPrefix;
      if (prefix) {
        for (let f = 0; f < 4; f++) {
          loadImg(`${prefix}_${f}.png`).then((img) => {
            if (img) this.images.mobs[def.id][f] = img;
          });
        }
      } else if (def.image) {
        loadImg(def.image).then((img) => {
          if (img) this.images.mobs[def.id][0] = img;
        });
      }
    }

    // 5b. Nạp 6 Sprite Sheet VFX Kỹ Năng 2.5D Khổng Lồ (4x4, tự bo mờ viền chống hình vuông!)
    for (const cid of classIds) {
      loadImg(`/images/tutien_world/vfx/vfx_${cid}.png`).then((img) => {
        if (img) {
          this.images.vfxSheets[cid] = prepareFeatheredVfxSheet(img, 4, 4);
        } else {
          loadImg(`/images/tutien_world/vfx/vfx_${cid}.jpg`).then((jpgImg) => {
            if (jpgImg) this.images.vfxSheets[cid] = prepareFeatheredVfxSheet(jpgImg, 4, 4);
          });
        }
      });
      // Tự nhận thêm sheet đánh 8 hướng nếu có đặt trong /dir8/hero_<cid>_atk.png (tự khử nền trắng/đen!)
      loadImg(`/images/tutien_world/dir8/hero_${cid}_atk.png`).then((atkImg) => {
        if (!atkImg) return;
        const cleanImg = prepareCleanAtkSheet(atkImg, 4, 8);
        this.dir8Sheets[`hero_${cid}_atk`] = {
          img: cleanImg,
          cols: 4,
          rows: 8,
          cellW: Math.round(cleanImg.width / 4),
          cellH: Math.round(cleanImg.height / 8),
          flying: false,
        };
      });
    }

    // 6. Nạp ảnh Bản Đồ Thế Giới Lớn cho Radar Mini-Map phóng to
    loadImg('/images/tutien_world/env/world_map_tutien.jpg').then((img) => {
      if (img) this.images.worldMap = img;
    });

    // 7. Đọc manifest 8 hướng (/images/tutien_world/dir8/manifest.json) & preload mọi atlas sẵn có (fallback mượt nếu chưa có!)
    fetch('/images/tutien_world/dir8/manifest.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((manifest) => {
        if (!manifest?.sheets) return;
        for (const [key, meta] of Object.entries(manifest.sheets)) {
          if (!meta?.file) continue;
          loadImg(meta.file).then((img) => {
            if (!img) return;
            const cols = Number(meta.cols) || 4;
            const rows = Number(meta.rows) || 8;
            const finalImg = key.endsWith('_atk') ? prepareCleanAtkSheet(img, cols, rows) : img;
            this.dir8Sheets[key] = {
              img: finalImg,
              cols,
              rows,
              cellW: key.endsWith('_atk') ? Math.round(finalImg.width / cols) : (Number(meta.cellW) || Math.round(finalImg.width / cols)),
              cellH: key.endsWith('_atk') ? Math.round(finalImg.height / rows) : (Number(meta.cellH) || Math.round(finalImg.height / rows)),
              flying: Boolean(meta.flying),
            };
          });
        }
      })
      .catch(() => {});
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
      const cid = normalizeClassId(bossRpg.profile.classId);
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
    this.dpr = window.innerWidth < 768 ? Math.min(window.devicePixelRatio || 1, 1.35) : Math.min(window.devicePixelRatio || 1, 1.5);
    this.miniMapTimer = 0;
    this.camZoom = w < 768 ? 0.62 : 1.0;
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
      } else if (code === 'KeyV' || key === 'v') {
        this.toggleFlyingMode();
      } else if (code === 'KeyC' || key === 'c') {
        this.devSwitchClass();
      } else if (code === 'Digit1') {
        this.devSwitchClass('swordmage');
      } else if (code === 'Digit2') {
        this.devSwitchClass('knight');
      } else if (code === 'Digit3') {
        this.devSwitchClass('archer');
      } else if (code === 'Digit4') {
        this.devSwitchClass('lancer');
      } else if (code === 'Digit5') {
        this.devSwitchClass('assassin');
      } else if (code === 'Digit6') {
        this.devSwitchClass('berserker');
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
      if (e.key) this.keys.delete(e.key.toLowerCase());
    };
    this._onBlur = () => this.keys.clear();

    this._onPointerDown = (e) => {
      if (e.target !== this.canvas) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      // Tránh bấm nhầm vùng nút kỹ năng / joystick trên điện thoại khiến nhân vật tự đi thẳng
      if (this.width < 900 && sy > this.height - 170 && (sx < 165 || sx > this.width - 220)) {
        return;
      }
      const zoom = this.camZoom || 1;
      const wx = (sx - this.width * 0.5) / zoom + this.cam.x;
      const wy = (sy - this.height * 0.5) / zoom + this.cam.y;

      // Click trúng NPC (tọa độ sống theo tuần tra) -> chạy tới mở đối thoại
      for (const npc of this.npcs) {
        if (Math.hypot(wx - npc.x, wy - (npc.y - npc.z - 52)) <= 68) {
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
    const next = Boolean(enabled);
    if (this.player.flyingMode === next) return;
    this.player.flyingMode = next;
    this.shockwaves.push({
      x: this.player.x,
      y: this.player.y,
      r: 10,
      maxR: 105,
      color: next ? '#22d3ee' : '#94a3b8',
      life: 0,
      maxLife: 0.38,
    });
    this.spawnParticles(this.player.x, this.player.y - 16, next ? 18 : 10, {
      color: next ? '#5eead4' : '#cbd5e1',
      minSpd: 45,
      maxSpd: 165,
    });
    this.spawnFloatText(
      this.player.x,
      this.player.y - 92,
      next ? '⚔️ NGỰ KIẾM PHI HÀNH!' : '⬇️ HẠ KIẾM',
      next ? '#5eead4' : '#cbd5e1',
      18
    );
    this.emitHud(true);
  }

  toggleFlyingMode() {
    this.setFlyingMode(!this.player.flyingMode);
    return this.player.flyingMode;
  }

  devSwitchClass(classId) {
    const classIds = ['swordmage', 'knight', 'archer', 'lancer', 'assassin', 'berserker'];
    const labels = {
      swordmage: 'Kiếm Pháp Sư',
      knight: 'Hiệp Sĩ',
      archer: 'Cung Thủ',
      lancer: 'Thương Kỵ',
      assassin: 'Thích Khách',
      berserker: 'Cuồng Chiến',
    };
    let nextId = classId ? normalizeClassId(classId) : null;
    if (!nextId || !classIds.includes(nextId)) {
      const idx = classIds.indexOf(this.classId);
      nextId = classIds[(idx + 1) % classIds.length];
    }
    this.classId = nextId;
    this.shockwaves.push({ x: this.player.x, y: this.player.y, r: 12, maxR: 120, color: '#fde047', life: 0, maxLife: 0.4 });
    this.spawnParticles(this.player.x, this.player.y - 30, 20, { color: '#fde047', minSpd: 50, maxSpd: 180 });
    this.spawnFloatText(this.player.x, this.player.y - 95, `🔄 [DEV] Đổi phái: ${labels[nextId] || nextId}`, '#fde047', 19);
    this.emitHud(true);
    return nextId;
  }

  setActiveDialogNpc(npcId) {
    this.activeDialogNpcId = npcId || null;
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
    const npc = this.npcs.find((n) => n.id === quest.npcId) || this.npcs[0];
    const dest = goNpc ? { x: npc.x, y: npc.y + 44 } : quest.targetPos;

    this.autoQuestTarget = {
      x: dest.x,
      y: dest.y,
      mode: goNpc ? 'npc' : 'hunt',
      npcId: npc.id,
      mobIds: quest.targetMobIds || [],
      title: quest.title,
    };
    this.mapWaypoint = null;
    this.clickTarget = null;
    this.player.flyingMode = true;
    this.spawnFloatText(this.player.x, this.player.y - 82, `🧭 Tự tìm đường: ${quest.title}`, '#fde047', 17);
    this.emitHud(true);
  }

  /**
   * Click vào bất kỳ điểm nào trên Bản Đồ Lớn (M) -> đặt cờ mục tiêu & tự chạy/Khinh Công tới thẳng đó!
   */
  startAutoMoveTo(wx, wy, label = '') {
    const tx = Math.round(Number(wx) || 0);
    const ty = Math.round(Number(wy) || 0);
    const title = label || `(${tx}, ${ty})`;
    this.mapWaypoint = { x: tx, y: ty, label: title };
    this.autoQuestTarget = {
      x: tx,
      y: ty,
      mode: 'waypoint',
      npcId: null,
      mobIds: [],
      title,
    };
    this.clickTarget = null;
    this.player.flyingMode = true;
    this.shockwaves.push({ x: this.player.x, y: this.player.y, r: 10, maxR: 86, color: '#2dd4bf', life: 0, maxLife: 0.36 });
    this.spawnFloatText(this.player.x, this.player.y - 86, `🚩 Đang chạy tới: ${title}`, '#5eead4', 18);
    this.emitHud(true);
  }

  getActiveMapObjective() {
    if (this.autoQuestTarget) {
      return { x: this.autoQuestTarget.x, y: this.autoQuestTarget.y, label: this.autoQuestTarget.title || 'Mục tiêu' };
    }
    if (this.mapWaypoint) {
      return { x: this.mapWaypoint.x, y: this.mapWaypoint.y, label: this.mapWaypoint.label };
    }
    const mq = this.questHints?.mainQuest;
    if (mq && mq.targetPos) {
      if (mq.readyToClaim || mq.objectiveType === 'talk' || mq.objectiveType === 'realm') {
        const npc = this.npcs.find((n) => n.id === mq.npcId);
        if (npc) return { x: npc.x, y: npc.y, label: mq.title };
      }
      return { x: mq.targetPos.x, y: mq.targetPos.y, label: mq.title };
    }
    return null;
  }

  getWorldMapSnapshot() {
    const now = Date.now();
    const bosses = ['boss_cuu_vi', 'boss_kiem_ma', 'boss_van_hai', 'boss_huyet_ma'].map((bid) => {
      const def = WORLD_MOB_TYPES[bid];
      const live = this.mobs.find((m) => m.typeId === bid && m.hp > 0);
      const respawnAt = this.bossRespawnAt[bid] || 0;
      const respawnSec = respawnAt > now ? Math.ceil((respawnAt - now) / 1000) : 0;
      return {
        id: bid,
        name: def.name,
        level: def.level,
        color: def.color,
        tienNguyenDrop: def.tienNguyenDrop,
        x: live ? Math.round(live.x) : def.spawnPos.x,
        y: live ? Math.round(live.y) : def.spawnPos.y,
        alive: respawnSec === 0,
        respawnSec,
      };
    });
    return {
      player: {
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        moveAngle: this.player.moveAngle || 0,
      },
      npcs: this.npcs.map((n) => ({
        id: n.id,
        name: n.name,
        title: n.title,
        color: n.color,
        x: Math.round(n.x),
        y: Math.round(n.y),
      })),
      bosses,
      objective: this.getActiveMapObjective(),
    };
  }

  interactNearestNpc() {
    let best = null;
    let bestDist = 220;
    for (const npc of this.npcs) {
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

  getPortalStatus(nowMs = Date.now()) {
    const remainingMs = Math.max(0, this.portalNextOpenAt - nowMs);
    const isOpen = remainingMs === 0 && nowMs <= this.portalNextOpenAt + this.portalWindowDurationMs;
    return {
      isOpen,
      intervalMs: this.portalIntervalMs,
      nextOpenAt: this.portalNextOpenAt,
      remainingSec: Math.ceil(remainingMs / 1000),
    };
  }

  triggerPortalCycle(nowMs = Date.now()) {
    this.portalNextOpenAt = nowMs + this.portalIntervalMs;
    this.shockwaves.push({ x: this.player.x, y: this.player.y, r: 24, maxR: 280, color: '#38bdf8', life: 0, maxLife: 0.75 });
    this.spawnParticles(this.player.x, this.player.y - 30, 36, { color: '#22d3ee', minSpd: 70, maxSpd: 260, maxSize: 5.5 });
    this.spawnFloatText(this.player.x, this.player.y - 110, '🌀 CỔNG TIÊN MỞ (Chu kỳ 30 phút)', '#38bdf8', 21);
    this.emitHud(true);
  }

  triggerBreakthroughLightning(newTitle = 'ĐỘT PHÁ THÀNH CÔNG!') {
    const style = getRealmBreakthroughStyle(newTitle || this.realmTitle);
    const baseRadius = 210 + style.tier * 45;
    this.thunderBolts.push({ x: this.player.x, y: this.player.y, life: 0, maxLife: 0.95 + style.tier * 0.12 });

    for (let r = 0; r < style.rings; r++) {
      this.shockwaves.push({
        x: this.player.x,
        y: this.player.y,
        r: 14 + r * 10,
        maxR: baseRadius - r * 42,
        color: r % 2 === 0 ? style.primary : style.secondary,
        life: 0,
        maxLife: 0.65 + r * 0.14,
      });
    }

    this.epicEffects.push({
      kind: 'ground_rune',
      x: this.player.x,
      y: this.player.y,
      radius: 155 + style.tier * 36,
      color: style.primary,
      subColor: style.secondary,
      life: 0,
      maxLife: 1.45 + style.tier * 0.2,
    });

    if (style.tier >= 2) {
      this.epicEffects.push({
        kind: 'dragon_spiral',
        sx: this.player.x,
        sy: this.player.y - 90,
        tx: this.player.x,
        ty: this.player.y - 20,
        color: style.primary,
        subColor: style.secondary,
        life: 0,
        maxLife: 1.2,
        scale: 1.0 + style.tier * 0.15,
      });
    }

    this.spawnParticles(this.player.x, this.player.y - 30, 48 + style.tier * 14, {
      color: style.primary,
      minSpd: 90,
      maxSpd: 360,
      maxSize: 6.5,
    });
    this.spawnParticles(this.player.x, this.player.y - 30, 28 + style.tier * 10, {
      color: style.secondary,
      minSpd: 80,
      maxSpd: 290,
      maxSize: 5.5,
    });

    this.shakeMag = style.shake;
    this.shakeTime = 0.52 + style.tier * 0.08;
    this.screenFlashColor = style.flash;
    this.screenFlash = 0.36 + style.tier * 0.06;
    this.player.hp = this.player.maxHp;
    this.player.mp = this.player.maxMp;
    this.spawnFloatText(
      this.player.x,
      this.player.y - 120,
      `⚡ ${style.label}: ${newTitle}`,
      style.primary,
      24
    );
  }

  triggerAttack(slot = 'basic') {
    if (slot === 'basic' && this.player.basicCd > 0) return false;
    if (slot === 'skill1') {
      if (this.player.skill1Cd > 0) {
        this.spawnFloatText(this.player.x, this.player.y - 90, `⏳ Hồi chiêu (${this.player.skill1Cd.toFixed(1)}s)`, '#cbd5e1', 14);
        return false;
      }
      if (this.player.mp < 90) {
        this.spawnFloatText(this.player.x, this.player.y - 90, '🔵 Thiếu Linh Lực (MP)', '#38bdf8', 14);
        return false;
      }
    }
    if (slot === 'ulti') {
      if (this.player.ultiCd > 0) {
        this.spawnFloatText(this.player.x, this.player.y - 90, `⏳ Hồi Tuyệt Kỹ (${this.player.ultiCd.toFixed(1)}s)`, '#fde047', 14);
        return false;
      }
      if (this.player.rage < 100) {
        this.spawnFloatText(this.player.x, this.player.y - 90, `🔥 Cần 100 Nộ (${Math.round(this.player.rage)}/100)`, '#fb923c', 14);
        return false;
      }
    }

    // Dừng đi thẳng (click-to-move / auto-quest) để nhân vật đứng trụ tung chiêu dứt khoát!
    this.clickTarget = null;
    this.pendingNpcTalkId = null;
    this.player.attackLockTimer = slot === 'ulti' ? 0.34 : slot === 'skill1' ? 0.24 : 0.14;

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
      // Chỉ quay mặt về mục tiêu khi đứng yên — đang chạy thì hướng chạy thực tế luôn được ưu tiên
      // (tránh giật qua lại giữa hướng đánh và hướng di chuyển).
      this.player.dir8 = vectorToDir8(aimX, aimY, this.player.dir8);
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

    if (slot === 'basic') {
      this.player.comboStep = this.player.comboResetTimer > 0 ? (this.player.comboStep + 1) % 3 : 0;
      this.player.comboResetTimer = 1.45;
      this.player.attackDuration = this.player.comboStep === 2 ? 0.42 : 0.32;
    } else if (slot === 'skill1') {
      this.player.attackDuration = 0.54;
    } else {
      this.player.attackDuration = 0.96;
    }
    this.player.attackSlot = slot;
    this.player.attackAngle = Math.atan2(aimY, aimX);
    this.player.attackSwingTimer = this.player.attackDuration;
    this.player.attackFrame = 0;
    const lungeForce = slot === 'ulti' ? 38 : slot === 'skill1' ? 32 : this.player.comboStep === 2 ? 28 : 20;
    this.player.attackLungeX = aimX * lungeForce;
    this.player.attackLungeY = aimY * (lungeForce * 0.68);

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
    this.spawnEpicSkillVfx(slot, targetWorld, aimX, aimY);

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
        m.hitFlash = 0.085; // Chớp trắng 80ms sắc nét
        const kdx = m.x - this.player.x;
        const kdy = m.y - this.player.y;
        const kd = Math.max(1, Math.hypot(kdx, kdy));
        const kx = kdx / kd;
        const ky = kdy / kd;
        m.knockX = kx * (m.isBoss ? 7 : 22);
        m.knockY = ky * (m.isBoss ? 4.5 : 15);
        m.hurtTimer = m.isBoss ? 0.12 : 0.22;
        if (!m.isBoss) {
          m.vz = Math.max(m.vz || 0, m.locoGroup === 'heavy' ? 110 : 185);
          m.scaleX = 1.16;
          m.scaleY = 0.85;
          if (m.state !== 'leap') m.state = 'hurt';
        } else {
          m.scaleX = 1.09;
          m.scaleY = 0.92;
        }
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
      this.bossRespawnAt[mob.typeId] = Date.now() + 90_000;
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

    // 4 Đại Boss Dã Ngoại luôn xuất hiện tại 4 phương (tôn trọng thời gian hồi sinh nếu vừa bị hạ!)
    const nowMs = Date.now();
    for (const bossId of ['boss_cuu_vi', 'boss_kiem_ma', 'boss_van_hai', 'boss_huyet_ma']) {
      if ((this.bossRespawnAt[bossId] || 0) > nowMs) continue;
      const def = WORLD_MOB_TYPES[bossId];
      if (!def?.spawnPos) continue;
      const d = Math.hypot(this.player.x - def.spawnPos.x, this.player.y - def.spawnPos.y);
      if (d < 1600 && !this.mobs.some((m) => m.typeId === bossId && m.hp > 0)) {
        const bProf = BOSS_LOCOMOTION_PROFILES[bossId] || { style: 'blood_emperor', zBase: 0, zAmp: 0, trailColor: '#ef4444', skillInterval: 7.5 };
        this.mobs.push({
          uid: `${bossId}_${Date.now()}`,
          typeId: bossId,
          name: def.name,
          level: def.level,
          isBoss: true,
          x: def.spawnPos.x,
          y: def.spawnPos.y,
          vx: 0,
          vy: 0,
          z: bProf.zBase || 0,
          vz: 0,
          homeX: def.spawnPos.x,
          homeY: def.spawnPos.y,
          patrolX: def.spawnPos.x,
          patrolY: def.spawnPos.y,
          patrolCd: 2,
          patrolAngle: Math.random() * Math.PI * 2,
          patrolDir: Math.random() > 0.5 ? 1 : -1,
          hp: def.hp,
          maxHp: def.hp,
          atk: def.atk,
          speed: def.speed,
          radius: def.radius,
          drawH: def.drawH || 225,
          color: def.color,
          hitFlash: 0,
          hurtTimer: 0,
          knockX: 0,
          knockY: 0,
          atkCd: 1.5,
          aggro: false,
          facing: -1,
          dir8: 0,
          animPhase: Math.random() * 6,
          animTimer: Math.random() * 4,
          spriteFrame: 0,
          state: 'patrol',
          scaleX: 1,
          scaleY: 1,
          tiltAngle: 0,
          alpha: 1,
          afterimages: [],
          bossProfile: bProf,
          skillCd: 3.4,
          skillCount: 0,
          skillType: null,
          skillPhase: 0,
          skillTimer: 0,
          skillData: null,
          trailTimer: 0,
          stepToggle: 0,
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

      const lProf = MOB_LOCOMOTION_PROFILES[typeId] || { group: 'leap', leapAmp: 13, dustColor: '#cbd5e1' };
      const initZ = lProf.group === 'fly' ? (lProf.zMin + lProf.zMax) * 0.5 : 0;

      this.mobs.push({
        uid: `mob_${Date.now()}_${Math.random()}`,
        typeId,
        name: outerMult > 1.1 ? `${def.name} [Tinh Anh]` : def.name,
        level: Math.round(def.level * outerMult),
        isBoss: false,
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        z: initZ,
        vz: 0,
        homeX: sx,
        homeY: sy,
        patrolX: sx + (Math.random() - 0.5) * 180,
        patrolY: sy + (Math.random() - 0.5) * 160,
        patrolCd: 1.2 + Math.random() * 2.6,
        patrolAngle: Math.random() * Math.PI * 2,
        patrolDir: Math.random() > 0.5 ? 1 : -1,
        hp: Math.round(def.hp * outerMult),
        maxHp: Math.round(def.hp * outerMult),
        atk: Math.round(def.atk * outerMult),
        speed: def.speed,
        radius: def.radius,
        drawH: def.drawH || 120,
        color: def.color,
        hitFlash: 0,
        hurtTimer: 0,
        knockX: 0,
        knockY: 0,
        atkCd: 1.1 + Math.random() * 0.9,
        aggro: false,
        facing: Math.random() > 0.5 ? 1 : -1,
        dir8: 0,
        animPhase: Math.random() * Math.PI * 2,
        animTimer: Math.random() * 4,
        spriteFrame: 0,
        state: 'patrol',
        scaleX: 1,
        scaleY: 1,
        tiltAngle: 0,
        alpha: 1,
        afterimages: [],
        locoGroup: lProf.group,
        locoProfile: lProf,
        windupTimer: 0,
        lungeTimer: 0,
        lungeDx: 0,
        lungeDy: 0,
        lungeDidHit: false,
        trailTimer: Math.random() * 0.25,
        stepToggle: 0,
      });
    }
  }

  isBlockedByProp(nx, ny) {
    // Đang Ngự Kiếm Phi Hành hoặc nhảy Khinh Công trên cao thì bay vượt qua cây/đá!
    if (this.player.flyingMode || this.player.z > 24) return false;

    const playerR = 16;
    const pcx = Math.floor(nx / CHUNK_SIZE);
    const pcy = Math.floor(ny / CHUNK_SIZE);

    for (let cy = pcy - 1; cy <= pcy + 1; cy++) {
      for (let cx = pcx - 1; cx <= pcx + 1; cx++) {
        const ch = this.chunks.get(`${cx},${cy}`);
        if (!ch?.props) continue;
        for (const prop of ch.props) {
          const baseR = PROP_COLLIDER_RADIUS[prop.kind] ?? 24;
          if (baseR <= 0) continue;
          const r = baseR * (prop.scale || 1);
          const dx = nx - prop.x;
          const dy = ny - (prop.y - 6);
          if (dx * dx + dy * dy < (playerR + r) * (playerR + r)) {
            return true;
          }
        }
      }
    }

    for (const st of TELEPORT_STELES) {
      const dx = nx - st.x;
      const dy = ny - st.y;
      if (dx * dx + dy * dy < (playerR + 26) * (playerR + 26)) {
        return true;
      }
    }
    return false;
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
    if (p.comboResetTimer > 0) p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
    if (p.attackSwingTimer > 0) {
      p.attackSwingTimer = Math.max(0, p.attackSwingTimer - dt);
      const prog = clamp(1 - p.attackSwingTimer / Math.max(0.01, p.attackDuration), 0, 1);
      p.attackFrame = Math.min(3, Math.floor(prog * 4));
      p.attackLungeX *= Math.pow(0.03, dt);
      p.attackLungeY *= Math.pow(0.03, dt);

      if (p.attackSlot === 'ulti') {
        // Bay vút lên tụ khí rồi giáng đòn mạnh
        p.attackLiftZ = Math.sin(prog * Math.PI) * 58;
        p.attackSpin = Math.sin(prog * Math.PI * 2) * 0.28;
        if (Math.random() < 0.65) {
          p.afterimages.push({ x: p.x + p.attackLungeX, y: p.y + p.attackLungeY, z: p.z + p.attackLiftZ, facing: p.facing, dir8: p.dir8, alpha: 0.56 });
          if (p.afterimages.length > 6) p.afterimages.shift();
        }
      } else if (p.attackSlot === 'skill1') {
        p.attackLiftZ = Math.sin(prog * Math.PI) * 26;
        p.attackSpin = (prog < 0.3 ? -0.22 : Math.sin((prog - 0.3) * Math.PI * 1.4) * 0.32) * p.facing;
        if (Math.random() < 0.45) {
          p.afterimages.push({ x: p.x + p.attackLungeX, y: p.y + p.attackLungeY, z: p.z + p.attackLiftZ, facing: p.facing, dir8: p.dir8, alpha: 0.48 });
          if (p.afterimages.length > 5) p.afterimages.shift();
        }
      } else {
        // 3-hit combo: chém trái -> chém phải -> nhảy xoay chém 360°
        p.attackLiftZ = p.comboStep === 2 ? Math.sin(prog * Math.PI) * 20 : Math.sin(prog * Math.PI) * 7;
        const dirSign = p.comboStep === 1 ? -1 : 1;
        p.attackSpin = Math.sin(prog * Math.PI) * (p.comboStep === 2 ? 0.34 : 0.22) * p.facing * dirSign;
      }
      if (p.attackSwingTimer === 0) {
        p.attackLiftZ = 0;
        p.attackSpin = 0;
      }
    } else {
      p.attackLiftZ = 0;
      p.attackSpin = 0;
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
          const npc = this.npcs.find((n) => n.id === this.pendingNpcTalkId);
          this.pendingNpcTalkId = null;
          if (npc) this.onNpcInteract?.(npc);
        }
      }
    } else if (mx === 0 && my === 0 && this.autoQuestTarget) {
      const aq = this.autoQuestTarget;
      if (aq.mode === 'npc' && aq.npcId) {
        const liveNpc = this.npcs.find((n) => n.id === aq.npcId);
        if (liveNpc) {
          aq.x = liveNpc.x;
          aq.y = liveNpc.y + 44;
        }
      }
      const dx = aq.x - p.x;
      const dy = aq.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > (aq.mode === 'npc' ? 115 : aq.mode === 'waypoint' ? 42 : 280)) {
        mx = dx / d;
        my = dy / d;
        if (d > 520 && p.khinhCongCd <= 0) {
          p.vx = mx * 200;
          p.vy = my * 200;
          this.triggerKhinhCong();
        }
      } else if (aq.mode === 'npc') {
        const npc = this.npcs.find((n) => n.id === aq.npcId);
        this.autoQuestTarget = null;
        if (npc) this.onNpcInteract?.(npc);
      } else if (aq.mode === 'waypoint') {
        this.autoQuestTarget = null;
        this.mapWaypoint = null;
        this.spawnFloatText(p.x, p.y - 78, `🚩 Đã tới: ${aq.title}`, '#5eead4', 17);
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

    const speedMult = (p.flyingMode ? 1.48 : 1.0) * (p.speedBuffTimer > 0 ? 1.4 : 1.0);
    if (p.khinhCongTimer > 0) {
      p.state = 'jump';
      p.khinhCongTimer = Math.max(0, p.khinhCongTimer - dt);
      p.vx = p.khinhCongDx * 640;
      p.vy = p.khinhCongDy * 640;
      p.z = Math.max(0, p.z + p.vz * dt);
      p.vz -= 2080 * dt;
      p.afterimages.push({ x: p.x, y: p.y, z: p.z, facing: p.facing, dir8: p.dir8, alpha: 0.58 });
      if (p.afterimages.length > 5) p.afterimages.shift();
      if (p.khinhCongTimer === 0) {
        p.z = 0;
        p.vz = 0;
        this.shockwaves.push({ x: p.x, y: p.y, r: 8, maxR: 92, color: '#2dd4bf', life: 0, maxLife: 0.36 });
      }
    } else {
      const targetFlyZ = p.flyingMode ? 32 + Math.sin(this.elapsed * 4.6) * 5.5 : 0;
      p.z += (targetFlyZ - p.z) * Math.min(1, dt * 11);
      if (!p.flyingMode && p.z < 0.5) p.z = 0;
      if (p.flyingMode && Math.hypot(p.vx, p.vy) > 25 && Math.random() < 0.55) {
        const tailAngle = (p.moveAngle || 0) + Math.PI;
        this.spawnParticles(
          p.x + Math.cos(tailAngle) * 32,
          p.y - p.z + 6 + Math.sin(tailAngle) * 14,
          1,
          { color: '#22d3ee', minSpd: 14, maxSpd: 48, minSize: 2.2, maxSize: 4.4, minLife: 0.22, maxLife: 0.45 }
        );
      }
      if (p.attackLockTimer > 0) {
        p.attackLockTimer = Math.max(0, p.attackLockTimer - dt);
        p.vx = mx * p.speed * speedMult * 0.2;
        p.vy = my * p.speed * speedMult * 0.2;
      } else {
        p.vx = mx * p.speed * speedMult;
        p.vy = my * p.speed * speedMult;
      }
      const isMoving = Math.hypot(p.vx, p.vy) > 16;
      // Đang di chuyển thì luôn chạy chu kỳ bước chân (kể cả khi vừa vung đòn) -> không đứng hình khi đánh lúc chạy
      p.state = isMoving ? 'run' : p.attackSwingTimer > 0.04 ? 'attack' : 'idle';
    }

    const nextX = p.x + p.vx * dt;
    if (!this.isBlockedByProp(nextX, p.y)) {
      p.x = nextX;
    }
    const nextY = p.y + p.vy * dt;
    if (!this.isBlockedByProp(p.x, nextY)) {
      p.y = nextY;
    }
    if (Math.abs(p.vx) > 8) p.facing = p.vx >= 0 ? 1 : -1;
    if (Math.hypot(p.vx, p.vy) > 12) {
      // Hướng 8 chiều lấy từ vector vận tốc THỰC mỗi tick (WASD / joystick / click / auto-quest / khinh công)
      p.dir8 = vectorToDir8(p.vx, p.vy, p.dir8, DIR8_HYSTERESIS);
      const targetAngle = Math.atan2(p.vy, p.vx);
      let diff = targetAngle - (p.moveAngle || 0);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.moveAngle = (p.moveAngle || 0) + diff * Math.min(1, dt * 12);
    }

    // Vòng lặp 4 khung hình chạy thật (9.5 FPS -> 13 FPS khi ăn Đan Tăng Tốc) + hạt bụi mỗi nhịp bước!
    if (p.state === 'run') {
      const fps = p.speedBuffTimer > 0 ? 13 : p.flyingMode ? 11 : 9.5;
      p.runFrame = stepDir8Anim(p, dt, fps, true);
      p.runAnimTime = p.animTimer;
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
    const camLerp = 1 - Math.exp(-10 * dt);
    this.cam.x += (p.x - this.cam.x) * camLerp;
    this.cam.y += (p.y - this.cam.y) * camLerp;

    // Mở khóa Bia Truyền Tống
    for (const st of TELEPORT_STELES) {
      if (!this.unlockedSteles.has(st.id) && Math.hypot(p.x - st.x, p.y - st.y) < 380) {
        this.unlockedSteles.add(st.id);
        this.shockwaves.push({ x: st.x, y: st.y, r: 16, maxR: 160, color: '#fde047', life: 0, maxLife: 0.6 });
        this.spawnFloatText(st.x, st.y - 100, `✨ ĐÃ MỞ KHÓA: ${st.name}!`, '#fde047', 21);
        this.onSteleDiscovered?.(st);
      }
    }

    // 2. Cập nhật 6 NPC, 12 Loài Quái & 4 Đại Boss (chỉ mô phỏng chi tiết trong bán kính 1400px quanh camera để giữ 60 FPS!)
    this.updateNpcs(dt);
    this.updateMobsAndBosses(dt);
    this.updateBossTelegraphs(dt);
    this.updateEnemyProjectiles(dt);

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
    this.updateEpicEffects(dt);

    if (Date.now() >= this.portalNextOpenAt + this.portalWindowDurationMs) {
      this.portalNextOpenAt += this.portalIntervalMs;
    }
    this.hudTickTimer += dt;
    if (this.hudTickTimer >= 0.14) {
      this.hudTickTimer = 0;
      this.spawnNearbyMobs(false);
      this.pruneFarChunks();
      this.emitHud(false);
    }
  }

  // ==================== LIVING WORLD LOCOMOTION ENGINE (NPC + 12 QUÁI + 4 ĐẠI BOSS) ====================

  damagePlayer(rawAtk, label = null, color = '#f87171') {
    const p = this.player;
    if (getRegionAt(p.x, p.y).safeZone) return false;
    // Đang nhảy Khinh Công trên cao > 35px né được một phần đòn mặt đất!
    const dmg = Math.max(25, Math.round(rawAtk - p.def * 0.25));
    p.hp = Math.max(0, p.hp - dmg);
    this.spawnFloatText(p.x, p.y - 74 - p.z, label ? `${label} -${dmg}` : `-${dmg}`, color, label ? 18 : 16);
    if (p.hp <= 0) {
      p.hp = p.maxHp;
      p.mp = p.maxMp;
      this.autoCombat = false;
      this.bossTelegraphs = [];
      this.enemyProjectiles = [];
      this.teleportTo(0, 110, 'Hồi sinh Thanh Vân Trấn');
      return true;
    }
    return false;
  }

  /**
   * 6 NPC tại Thanh Vân Trấn tuần tra sống động quanh vị trí gốc (76–145px)
   * & tự động dừng + quay mặt nhìn người chơi khi tiến lại <= 140px hoặc đang mở hộp thoại!
   */
  updateNpcs(dt) {
    const p = this.player;
    for (const npc of this.npcs) {
      // Tối ưu 60 FPS: chỉ mô phỏng chi tiết NPC trong bán kính 1400px quanh camera
      if (Math.hypot(npc.x - this.cam.x, npc.y - this.cam.y) > ACTIVE_SIM_RADIUS) continue;

      const prof = npc.profile;
      const distPlayer = Math.hypot(p.x - npc.x, p.y - npc.y);
      const isInteracting = distPlayer <= 140 || this.activeDialogNpcId === npc.id;

      // Hồi mượt scale về 1
      npc.scaleX += (1 - npc.scaleX) * Math.min(1, dt * 8);
      npc.scaleY += (1 - npc.scaleY) * Math.min(1, dt * 8);

      if (isInteracting) {
        npc.vx = 0;
        npc.vy = 0;
        npc.state = 'idle';
        npc.spriteFrame = 0;
        npc.frameIndex = 0;
        npc.facing = p.x >= npc.x ? 1 : -1;
        npc.dir8 = vectorToDir8(p.x - npc.x, p.y - npc.y, npc.dir8);
        npc.tiltAngle += (0 - npc.tiltAngle) * Math.min(1, dt * 10);
        npc.animPhase += dt * 2.5;
        if (prof.style === 'float' || prof.style === 'glide') {
          npc.z = (prof.zBase || 12) + Math.sin(npc.animPhase) * (prof.zAmp || 5);
        } else {
          npc.z += (0 - npc.z) * Math.min(1, dt * 10);
        }
        npc.scaleY = 1 + Math.sin(npc.animPhase) * 0.016;
        continue;
      }


      // Chuyển động đặc trưng cho từng NPC
      npc.fxTimer -= dt;
      if (prof.style === 'float') {
        // Tiên Dược Sư: bay lướt nhẹ quanh Hồ Sen / Lò Luyện Đan kèm đom đóm xanh!
        npc.animPhase += dt * 2.8;
        npc.z = prof.zBase + Math.sin(npc.animPhase) * prof.zAmp;
        const dx = npc.targetX - npc.x;
        const dy = npc.targetY - npc.y;
        const d = Math.hypot(dx, dy);
        if (d > 10) {
          npc.state = 'patrol';
          npc.vx = (dx / d) * prof.speed;
          npc.vy = (dy / d) * prof.speed;
          npc.x += npc.vx * dt;
          npc.y += npc.vy * dt;
          if (Math.abs(npc.vx) > 2) npc.facing = npc.vx >= 0 ? 1 : -1;
          npc.tiltAngle += (clamp(npc.vx / 260, -0.1, 0.1) - npc.tiltAngle) * Math.min(1, dt * 6);
        } else {
          npc.vx = 0;
          npc.vy = 0;
          npc.state = 'idle';
          npc.pauseTimer -= dt;
          npc.tiltAngle += (0 - npc.tiltAngle) * Math.min(1, dt * 6);
          if (npc.pauseTimer <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 45 + Math.random() * (prof.patrolRadius - 45);
            npc.targetX = npc.homeX + Math.cos(ang) * rad;
            npc.targetY = npc.homeY + Math.sin(ang) * rad * 0.72;
            npc.pauseTimer = 1.4 + Math.random() * 1.8;
          }
        }
        if (npc.fxTimer <= 0) {
          npc.fxTimer = 0.28 + Math.random() * 0.22;
          this.spawnParticles(npc.x + (Math.random() - 0.5) * 34, npc.y - npc.z - 22, 1, {
            color: prof.particleColor || '#4ade80',
            minSpd: 8,
            maxSpd: 26,
            minSize: 2,
            maxSize: 3.8,
            minLife: 0.5,
            maxLife: 0.95,
          });
        }
      } else if (prof.style === 'glide') {
        // Hắc Thị Thương Nhân: lướt chậm ma mị tỏa ánh đèn tím ấm!
        npc.animPhase += dt * 2.1;
        npc.z = prof.zBase + Math.sin(npc.animPhase) * prof.zAmp;
        const dx = npc.targetX - npc.x;
        const dy = npc.targetY - npc.y;
        const d = Math.hypot(dx, dy);
        if (d > 10) {
          npc.state = 'patrol';
          npc.vx = (dx / d) * prof.speed;
          npc.vy = (dy / d) * prof.speed;
          npc.x += npc.vx * dt;
          npc.y += npc.vy * dt;
          if (Math.abs(npc.vx) > 2) npc.facing = npc.vx >= 0 ? 1 : -1;
          npc.tiltAngle += (clamp(npc.vx / 320, -0.08, 0.08) - npc.tiltAngle) * Math.min(1, dt * 5);
        } else {
          npc.vx = 0;
          npc.vy = 0;
          npc.state = 'idle';
          npc.pauseTimer -= dt;
          npc.tiltAngle += (0 - npc.tiltAngle) * Math.min(1, dt * 6);
          if (npc.pauseTimer <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 40 + Math.random() * (prof.patrolRadius - 40);
            npc.targetX = npc.homeX + Math.cos(ang) * rad;
            npc.targetY = npc.homeY + Math.sin(ang) * rad * 0.72;
            npc.pauseTimer = 2.2 + Math.random() * 2.5;
          }
        }
        if (npc.fxTimer <= 0) {
          npc.fxTimer = 0.35 + Math.random() * 0.25;
          this.spawnParticles(npc.x + (Math.random() - 0.5) * 28, npc.y - npc.z - 14, 1, {
            color: '#c084fc',
            minSpd: 6,
            maxSpd: 22,
            minSize: 2,
            maxSize: 3.6,
            minLife: 0.45,
            maxLife: 0.85,
          });
        }
      } else if (prof.style === 'hop') {
        // Linh Thú Sư Tiểu Thanh: chạy nhảy tung tăng nhẹ quanh khu Cây Đào!
        const dx = npc.targetX - npc.x;
        const dy = npc.targetY - npc.y;
        const d = Math.hypot(dx, dy);
        if (d > 10) {
          npc.state = 'patrol';
          npc.animPhase += dt * 9.2;
          npc.vx = (dx / d) * prof.speed;
          npc.vy = (dy / d) * prof.speed;
          npc.x += npc.vx * dt;
          npc.y += npc.vy * dt;
          if (Math.abs(npc.vx) > 2) npc.facing = npc.vx >= 0 ? 1 : -1;
          const hopSin = Math.abs(Math.sin(npc.animPhase));
          npc.z = hopSin * prof.hopAmp;
          npc.scaleX = 1 + (0.5 - hopSin) * 0.08;
          npc.scaleY = 1 + (hopSin - 0.5) * 0.09;
          npc.tiltAngle = clamp(npc.vx / 380, -0.09, 0.09);
          const halfStep = Math.floor(npc.animPhase / Math.PI);
          if (halfStep !== npc.stepToggle) {
            npc.stepToggle = halfStep;
            this.spawnParticles(npc.x, npc.y + 2, 2, {
              color: '#f9a8d4',
              minSpd: 14,
              maxSpd: 44,
              minSize: 2,
              maxSize: 3.5,
              minLife: 0.25,
              maxLife: 0.45,
            });
          }
        } else {
          npc.vx = 0;
          npc.vy = 0;
          npc.state = 'idle';
          npc.animPhase += dt * 3.0;
          npc.z += (0 - npc.z) * Math.min(1, dt * 10);
          npc.scaleY = 1 + Math.sin(npc.animPhase) * 0.02;
          npc.tiltAngle += (0 - npc.tiltAngle) * Math.min(1, dt * 8);
          npc.pauseTimer -= dt;
          if (npc.pauseTimer <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 50 + Math.random() * (prof.patrolRadius - 50);
            npc.targetX = npc.homeX + Math.cos(ang) * rad;
            npc.targetY = npc.homeY + Math.sin(ang) * rad * 0.72;
            npc.pauseTimer = prof.pauseMin + Math.random() * (prof.pauseMax - prof.pauseMin);
          }
        }
      } else if (prof.style === 'forge') {
        // Thần Tượng Luyện Khí: đứng nhún nhịp rèn khí cạnh khu rèn, định kỳ bắn tia lửa rèn nhỏ!
        const dx = npc.targetX - npc.x;
        const dy = npc.targetY - npc.y;
        const d = Math.hypot(dx, dy);
        if (d > 10) {
          npc.state = 'patrol';
          npc.animPhase += dt * 5.2;
          npc.vx = (dx / d) * prof.speed;
          npc.vy = (dy / d) * prof.speed;
          npc.x += npc.vx * dt;
          npc.y += npc.vy * dt;
          if (Math.abs(npc.vx) > 2) npc.facing = npc.vx >= 0 ? 1 : -1;
          npc.z = Math.abs(Math.sin(npc.animPhase)) * 3.5;
          npc.tiltAngle = Math.sin(npc.animPhase) * 0.04;
        } else {
          npc.vx = 0;
          npc.vy = 0;
          npc.state = 'idle';
          npc.z = 0;
          npc.animPhase += dt * 5.5;
          const strike = Math.sin(npc.animPhase);
          npc.scaleY = 1 - Math.max(0, strike) * 0.045;
          npc.scaleX = 1 + Math.max(0, strike) * 0.035;
          npc.tiltAngle = Math.max(0, strike) * 0.06 * npc.facing;
          if (npc.fxTimer <= 0) {
            npc.fxTimer = 0.85 + Math.random() * 0.75;
            this.spawnParticles(npc.x + npc.facing * 26, npc.y - 46, 5, {
              color: '#fb923c',
              minSpd: 35,
              maxSpd: 115,
              minSize: 1.8,
              maxSize: 3.4,
              minLife: 0.25,
              maxLife: 0.55,
            });
          }
          npc.pauseTimer -= dt;
          if (npc.pauseTimer <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 28 + Math.random() * (prof.patrolRadius - 28);
            npc.targetX = npc.homeX + Math.cos(ang) * rad;
            npc.targetY = npc.homeY + Math.sin(ang) * rad * 0.72;
            npc.pauseTimer = prof.pauseMin + Math.random() * (prof.pauseMax - prof.pauseMin);
          }
        }
      } else {
        // Thái Ất Chân Nhân & Trưởng Lão Trấn Ma: thong thả đi dạo bước chậm, đứng nghỉ 3–5s rồi đi tiếp
        const dx = npc.targetX - npc.x;
        const dy = npc.targetY - npc.y;
        const d = Math.hypot(dx, dy);
        if (d > 10) {
          npc.state = 'patrol';
          npc.animPhase += dt * 5.6;
          npc.vx = (dx / d) * prof.speed;
          npc.vy = (dy / d) * prof.speed;
          npc.x += npc.vx * dt;
          npc.y += npc.vy * dt;
          if (Math.abs(npc.vx) > 2) npc.facing = npc.vx >= 0 ? 1 : -1;
          npc.z = Math.abs(Math.sin(npc.animPhase)) * 4.5;
          npc.tiltAngle = clamp(npc.vx / 480, -0.05, 0.05);
        } else {
          npc.vx = 0;
          npc.vy = 0;
          npc.state = 'idle';
          npc.animPhase += dt * 2.4;
          npc.z += (0 - npc.z) * Math.min(1, dt * 10);
          npc.scaleY = 1 + Math.sin(npc.animPhase) * 0.018;
          npc.tiltAngle += (0 - npc.tiltAngle) * Math.min(1, dt * 8);
          npc.pauseTimer -= dt;
          if (npc.pauseTimer <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 42 + Math.random() * (prof.patrolRadius - 42);
            npc.targetX = npc.homeX + Math.cos(ang) * rad;
            npc.targetY = npc.homeY + Math.sin(ang) * rad * 0.72;
            npc.pauseTimer = prof.pauseMin + Math.random() * (prof.pauseMax - prof.pauseMin);
          }
        }
      }
      // Cập nhật hướng 8 chiều theo vận tốc tuần tra THỰC của NPC (sau khi đã di chuyển tick này)
      const npcMoving = Math.hypot(npc.vx, npc.vy) > 2;
      if (npcMoving) {
        npc.dir8 = vectorToDir8(npc.vx, npc.vy, npc.dir8, DIR8_HYSTERESIS);
      }
      // Hoạt ảnh 4 khung ~6.5 FPS khi đi tuần / bay / rèn khí — animTimer cộng dồn cho mọi hướng
      const npcIsAnimating = npcMoving || prof.style === 'float' || prof.style === 'glide' || prof.style === 'forge';
      const npcFps = prof.style === 'hop' ? 7.0 : prof.style === 'forge' ? 6.0 : 6.5;
      stepDir8Anim(npc, dt, npcFps, npcIsAnimating);
    }
  }

  /**
   * Cập nhật 12 loài Quái vật (3 nhóm Bay / Phóng / Dậm Nặng) & 4 Đại Boss Dã Ngoại
   * Culling bán kính 1400px quanh camera để giữ ổn định 60 FPS!
   */
  updateMobsAndBosses(dt) {
    const p = this.player;
    const inSafeZone = getRegionAt(p.x, p.y).safeZone;

    for (const m of this.mobs) {
      if (m.hp <= 0) continue;

      // Culling 1400px quanh camera (giảm tải tuyệt đối cho thực thể xa!)
      if (Math.hypot(m.x - this.cam.x, m.y - this.cam.y) > ACTIVE_SIM_RADIUS) continue;

      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
      if (m.hurtTimer > 0) m.hurtTimer = Math.max(0, m.hurtTimer - dt);

      // Decay afterimages (nếu Boss đang có tàn ảnh)
      if (m.afterimages && m.afterimages.length > 0) {
        for (const ai of m.afterimages) ai.alpha -= dt * 2.3;
        m.afterimages = m.afterimages.filter((ai) => ai.alpha > 0.04);
      }

      // Knockback giật lùi theo hướng đòn đánh của người chơi
      if (Math.abs(m.knockX) > 0.2 || Math.abs(m.knockY) > 0.2) {
        m.x += m.knockX * dt * 11;
        m.y += m.knockY * dt * 11;
        m.knockX *= Math.pow(0.008, dt);
        m.knockY *= Math.pow(0.008, dt);
      }

      // Hồi mượt scaleX/scaleY về 1
      m.scaleX += (1 - m.scaleX) * Math.min(1, dt * 9);
      m.scaleY += (1 - m.scaleY) * Math.min(1, dt * 9);

      // Vị trí trước AI (sau knockback) -> đo vector dịch chuyển THỰC (dx, dy) của tick này
      const preX = m.x;
      const preY = m.y;
      if (m.isBoss) this.updateBossAI(m, dt, inSafeZone);
      else this.updateSingleMob(m, dt, inSafeZone);

      const moveDx = m.x - preX;
      const moveDy = m.y - preY;
      const moveSpd = Math.hypot(moveDx, moveDy) / Math.max(1e-4, dt);
      // > 2400 px/s = dịch chuyển tức thời (teleport) -> không coi là bước đi
      const realMoving = moveSpd > 6 && moveSpd < 2400;

      // Hướng 8 chiều thực tế (0..7): kỹ năng lướt -> vector dịch chuyển thật -> vận tốc -> nhìn mục tiêu
      if (m.isBoss && m.skillData && (m.skillType === 'phantom_dash' || m.skillType === 'thunder_dive')) {
        m.dir8 = vectorToDir8(m.skillData.endX - m.skillData.startX, m.skillData.endY - m.skillData.startY, m.dir8);
      } else if (realMoving) {
        m.dir8 = vectorToDir8(moveDx, moveDy, m.dir8, DIR8_HYSTERESIS);
      } else if (Math.hypot(m.vx, m.vy) > 6) {
        m.dir8 = vectorToDir8(m.vx, m.vy, m.dir8, DIR8_HYSTERESIS);
      } else if (m.aggro || m.state === 'windup' || m.state === 'attack') {
        m.dir8 = vectorToDir8(p.x - m.x, p.y - m.y, m.dir8, DIR8_HYSTERESIS);
      }

      // Hoạt ảnh 4 khung — animTimer cộng dồn liên tục, đổi hướng KHÔNG reset khung
      if (m.isBoss) {
        // Boss bay/dậm bước ~8.5 FPS (tăng 10 FPS khi tung tuyệt kỹ!)
        const bossFps = m.skillType ? 10.0 : m.aggro ? 9.0 : 8.2;
        stepDir8Anim(m, dt, bossFps, true);
      } else {
        // Quái chạy săn mồi ~9.5 FPS, tuần tra ~6.8 FPS, đứng yên giữ khung 0
        const mobAnimating =
          realMoving ||
          m.state === 'leap' ||
          m.state === 'windup' ||
          m.state === 'attack' ||
          m.locoGroup === 'fly';
        const mobFps = m.aggro || m.state === 'leap' ? 9.5 : 6.8;
        stepDir8Anim(m, dt, mobFps, mobAnimating);
      }
    }
  }

  updateSingleMob(m, dt, inSafeZone) {
    const p = this.player;
    const prof = m.locoProfile || { group: 'leap', leapAmp: 13, dustColor: '#cbd5e1' };
    const dist = Math.hypot(p.x - m.x, p.y - m.y);
    const aggroRange = prof.group === 'fly' ? 370 : 335;

    // 1. Đang bị đánh bật nhẹ lên trục Z (`hurt`)
    if (m.hurtTimer > 0 && prof.group !== 'fly') {
      m.z = Math.max(0, m.z + m.vz * dt);
      m.vz -= 1150 * dt;
      if (m.z <= 0) {
        m.z = 0;
        m.vz = 0;
      }
    }

    // 2. Nhóm Phóng & Nhảy Vồ đang trong pha nhún lấy đà (`windup` 0.25s) hoặc lao vồ (`leap`)!
    if (m.state === 'windup') {
      m.windupTimer -= dt;
      m.vx = 0;
      m.vy = 0;
      m.z = Math.max(0, m.z - dt * 120);
      m.scaleX = 1.22;
      m.scaleY = 0.78;
      const dx = p.x - m.x;
      const dy = p.y - m.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      m.lungeDx = dx / d;
      m.lungeDy = dy / d;
      m.facing = dx >= 0 ? 1 : -1;
      m.tiltAngle = -0.14 * m.facing;
      if (m.windupTimer <= 0) {
        m.state = 'leap';
        m.lungeTimer = 0.34;
        m.lungeDidHit = false;
        m.vz = 260;
        m.scaleX = 0.86;
        m.scaleY = 1.18;
        this.spawnParticles(m.x, m.y + 2, 5, { color: prof.dustColor || '#a7f3d0', minSpd: 35, maxSpd: 95, minSize: 2.2, maxSize: 4.5 });
      }
      return;
    }

    if (m.state === 'leap') {
      m.lungeTimer -= dt;
      m.vx = m.lungeDx * m.speed * 2.85;
      m.vy = m.lungeDy * m.speed * 2.85;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z = Math.max(0, m.z + m.vz * dt);
      m.vz -= 1420 * dt;
      m.tiltAngle = clamp(m.vx / 260, -0.22, 0.22);
      if (!m.lungeDidHit && Math.hypot(p.x - m.x, p.y - m.y) <= m.radius + 54) {
        m.lungeDidHit = true;
        this.damagePlayer(m.atk * 1.15);
      }
      if (m.lungeTimer <= 0) {
        m.state = 'chase';
        m.z = 0;
        m.vz = 0;
        m.atkCd = 1.65;
        m.scaleX = 1.16;
        m.scaleY = 0.86;
        this.spawnParticles(m.x, m.y + 2, 4, { color: prof.dustColor || '#e2e8f0', minSpd: 25, maxSpd: 75 });
      }
      return;
    }

    // 3. Trạng thái đuổi đánh (`chase`) hoặc tuần tra (`patrol`)
    const shouldChase = !inSafeZone && (dist < aggroRange || m.aggro);
    if (inSafeZone) m.aggro = false;

    if (shouldChase) {
      m.aggro = true;
      m.state = 'chase';
      const nx = (p.x - m.x) / Math.max(1, dist);
      const ny = (p.y - m.y) / Math.max(1, dist);
      m.facing = nx >= 0 ? 1 : -1;

      if (prof.group === 'fly') {
        // Nhóm Bay Lượn: luôn bay z=18..34px, giữ khoảng cách trung bình & bắn đạn phép từ trên không!
        m.animPhase += dt * 4.8;
        const targetZ = (prof.zMin + prof.zMax) * 0.5 + Math.sin(m.animPhase) * ((prof.zMax - prof.zMin) * 0.5);
        m.z += (targetZ - m.z) * Math.min(1, dt * 8);

        if (dist > 185) {
          m.vx = nx * m.speed;
          m.vy = ny * m.speed;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
        } else {
          // Lượn nghiêng quanh mục tiêu khi bắn phép
          m.vx = -ny * m.speed * 0.45;
          m.vy = nx * m.speed * 0.45;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
        }
        m.tiltAngle += (clamp(m.vx / 280, -0.16, 0.16) - m.tiltAngle) * Math.min(1, dt * 7);

        m.trailTimer -= dt;
        if (m.trailTimer <= 0) {
          m.trailTimer = 0.14;
          this.spawnParticles(m.x - m.facing * 10, m.y - m.z - 22, 1, {
            color: prof.trailColor,
            minSpd: 10,
            maxSpd: 35,
            minSize: 2.2,
            maxSize: 4.2,
            minLife: 0.25,
            maxLife: 0.5,
          });
        }

        m.atkCd -= dt;
        if (m.atkCd <= 0 && dist <= 280) {
          m.atkCd = 1.95;
          m.state = 'attack';
          m.tiltAngle = 0.18 * m.facing;
          this.enemyProjectiles.push({
            x: m.x,
            y: m.y,
            z: m.z + 28,
            vx: nx * 360,
            vy: ny * 360,
            radius: 14,
            dmg: m.atk,
            color: prof.projColor || m.color,
            life: 0,
            maxLife: 1.5,
            kind: 'orb',
          });
        }
      } else if (prof.group === 'leap') {
        // Nhóm Chạy Phóng & Nhảy Vồ: chạy bật nhịp + windup 0.25s rồi lunge!
        if (dist > m.radius + 95) {
          m.animPhase += dt * 10.5;
          m.vx = nx * m.speed * 1.08;
          m.vy = ny * m.speed * 1.08;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          const hop = Math.abs(Math.sin(m.animPhase));
          if (m.hurtTimer <= 0) m.z = hop * prof.leapAmp;
          m.scaleX = 1 + (0.5 - hop) * 0.12;
          m.scaleY = 1 + (hop - 0.5) * 0.13;
          m.tiltAngle = clamp(m.vx / 340, -0.14, 0.14);

          const stepIdx = Math.floor(m.animPhase / Math.PI);
          if (stepIdx !== m.stepToggle) {
            m.stepToggle = stepIdx;
            this.spawnParticles(m.x - m.facing * 8, m.y + 2, 2, {
              color: prof.dustColor || '#86efac',
              minSpd: 18,
              maxSpd: 52,
              minSize: 2,
              maxSize: 3.8,
            });
          }
        } else {
          m.vx = 0;
          m.vy = 0;
          m.atkCd -= dt;
          if (m.atkCd <= 0) {
            // Bắt đầu pha nhún lấy đà 0.25s rồi nhảy vồ!
            m.state = 'windup';
            m.windupTimer = 0.25;
          }
        }
      } else {
        // Nhóm Dậm Bước Nặng: bước đi chậm rãi, lắc thân nặng, nhả 2–3 hạt bụi đá mỗi nhịp bước!
        if (dist > m.radius + 58) {
          m.animPhase += dt * 4.8;
          m.vx = nx * m.speed * 0.88;
          m.vy = ny * m.speed * 0.88;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          const sway = Math.sin(m.animPhase);
          m.tiltAngle = sway * 0.095;
          if (m.hurtTimer <= 0) m.z = Math.abs(sway) * 4.5;
          const stepIdx = Math.floor(m.animPhase / Math.PI);
          if (stepIdx !== m.stepToggle) {
            m.stepToggle = stepIdx;
            m.scaleX = 1.08;
            m.scaleY = 0.93;
            this.spawnParticles(m.x, m.y + 3, 3, {
              color: prof.dustColor || '#cbd5e1',
              minSpd: 18,
              maxSpd: 55,
              minSize: 2.5,
              maxSize: 5,
            });
          }
        } else {
          m.vx = 0;
          m.vy = 0;
          m.tiltAngle += (0 - m.tiltAngle) * Math.min(1, dt * 8);
          m.atkCd -= dt;
          if (m.atkCd <= 0) {
            m.atkCd = 1.95;
            m.state = 'attack';
            m.scaleX = 1.15;
            m.scaleY = 0.86;
            this.spawnParticles(m.x, m.y + 2, 6, { color: prof.dustColor || '#cbd5e1', minSpd: 35, maxSpd: 95 });
            this.damagePlayer(m.atk);
          }
        }
      }
    } else {
      // Tuần tra quanh bãi sinh
      m.state = 'patrol';
      if (prof.group === 'fly') {
        // Bay lượn vòng cung mượt quanh home
        m.animPhase += dt * 3.4;
        m.patrolAngle += dt * 0.65 * m.patrolDir;
        const tx = m.homeX + Math.cos(m.patrolAngle) * 145;
        const ty = m.homeY + Math.sin(m.patrolAngle) * 95;
        const dx = tx - m.x;
        const dy = ty - m.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        m.vx = (dx / d) * m.speed * 0.52;
        m.vy = (dy / d) * m.speed * 0.52;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (Math.abs(m.vx) > 2) m.facing = m.vx >= 0 ? 1 : -1;
        m.z = (prof.zMin + prof.zMax) * 0.5 + Math.sin(m.animPhase) * ((prof.zMax - prof.zMin) * 0.5);
        m.tiltAngle = clamp(m.vx / 260, -0.14, 0.14);
        m.trailTimer -= dt;
        if (m.trailTimer <= 0) {
          m.trailTimer = 0.24;
          this.spawnParticles(m.x, m.y - m.z - 20, 1, {
            color: prof.trailColor,
            minSpd: 8,
            maxSpd: 26,
            minSize: 2,
            maxSize: 3.6,
          });
        }
      } else {
        m.patrolCd -= dt;
        const pdx = m.patrolX - m.x;
        const pdy = m.patrolY - m.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd > 12) {
          const spd = m.speed * (prof.group === 'heavy' ? 0.28 : 0.42);
          m.vx = (pdx / pd) * spd;
          m.vy = (pdy / pd) * spd;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          if (Math.abs(m.vx) > 2) m.facing = m.vx >= 0 ? 1 : -1;
          if (prof.group === 'leap') {
            m.animPhase += dt * 7.2;
            const hop = Math.abs(Math.sin(m.animPhase));
            if (m.hurtTimer <= 0) m.z = hop * (prof.leapAmp * 0.72);
            m.scaleX = 1 + (0.5 - hop) * 0.08;
            m.scaleY = 1 + (hop - 0.5) * 0.09;
            m.tiltAngle = clamp(m.vx / 340, -0.1, 0.1);
            const stepIdx = Math.floor(m.animPhase / Math.PI);
            if (stepIdx !== m.stepToggle) {
              m.stepToggle = stepIdx;
              this.spawnParticles(m.x, m.y + 2, 2, { color: prof.dustColor || '#86efac', minSpd: 12, maxSpd: 36 });
            }
          } else {
            m.animPhase += dt * 3.4;
            const sway = Math.sin(m.animPhase);
            m.tiltAngle = sway * 0.075;
            if (m.hurtTimer <= 0) m.z = Math.abs(sway) * 3.2;
            const stepIdx = Math.floor(m.animPhase / Math.PI);
            if (stepIdx !== m.stepToggle) {
              m.stepToggle = stepIdx;
              this.spawnParticles(m.x, m.y + 3, 2, { color: prof.dustColor || '#cbd5e1', minSpd: 14, maxSpd: 40 });
            }
          }
        } else {
          m.vx = 0;
          m.vy = 0;
          m.state = 'idle';
          m.tiltAngle += (0 - m.tiltAngle) * Math.min(1, dt * 6);
          if (m.hurtTimer <= 0) m.z += (0 - m.z) * Math.min(1, dt * 8);
          if (m.patrolCd <= 0) {
            m.patrolCd = 2.0 + Math.random() * 2.8;
            m.patrolX = m.homeX + (Math.random() - 0.5) * 220;
            m.patrolY = m.homeY + (Math.random() - 0.5) * 180;
          }
        }
      }
    }
  }

  /**
   * 4 ĐẠI BOSS DÃ NGOẠI VỚI TUYỆT KỸ NHẢY / BAY / THUẤN DI / ĐẬP ĐẤT HOÀNH TRÁNG!
   */
  updateBossAI(m, dt, inSafeZone) {
    const p = this.player;
    const prof = m.bossProfile || { style: 'blood_emperor', zBase: 0, zAmp: 0, trailColor: '#ef4444', skillInterval: 7.5 };
    const dist = Math.hypot(p.x - m.x, p.y - m.y);

    // 1. Hiệu ứng môi trường thụ động của từng Đại Boss
    m.trailTimer -= dt;
    if (prof.style === 'fox_empress' && m.trailTimer <= 0) {
      // Đào Hoa Mị Hậu thả cánh hoa đào liên tục!
      m.trailTimer = 0.14;
      this.spawnParticles(m.x + (Math.random() - 0.5) * 44, m.y - m.z - 40, 2, {
        color: '#f9a8d4',
        minSpd: 14,
        maxSpd: 48,
        minSize: 3,
        maxSize: 5.2,
        minLife: 0.45,
        maxLife: 0.9,
      });
    } else if (prof.style === 'thunder_roc' && m.trailTimer <= 0) {
      // Vân Hải Lôi Bằng Vương vỗ cánh giật tia sét quanh thân!
      m.trailTimer = 0.16;
      this.spawnParticles(m.x + (Math.random() - 0.5) * 70, m.y - m.z - 55, 2, {
        color: '#38bdf8',
        minSpd: 40,
        maxSpd: 120,
        minSize: 2,
        maxSize: 4,
        minLife: 0.18,
        maxLife: 0.36,
      });
    }

    // 2. Nếu Boss đang thi triển Tuyệt Kỹ đặc trưng
    if (m.skillType) {
      m.skillTimer += dt;
      if (m.skillType === 'petal_blink') {
        // ĐÀO HOA MỊ HẬU: Thuấn Di Cánh Hoa -> tan biến trong lốc hoa hồng -> hiện ra vị trí khác bắn vòng hoa lửa 8 hướng!
        if (m.skillPhase === 0) {
          m.state = 'windup';
          m.alpha = clamp(1 - m.skillTimer / 0.55, 0.08, 1);
          m.z = 32 + m.skillTimer * 28;
          m.tiltAngle = Math.sin(m.skillTimer * 26) * 0.16;
          if (Math.random() < 0.55) {
            this.spawnParticles(m.x, m.y - m.z - 35, 3, { color: '#f472b6', minSpd: 55, maxSpd: 170, maxSize: 5.5 });
          }
          if (m.skillTimer >= 0.55) {
            const ang = Math.random() * Math.PI * 2;
            m.x = p.x + Math.cos(ang) * 265;
            m.y = p.y + Math.sin(ang) * 205;
            m.facing = p.x >= m.x ? 1 : -1;
            m.alpha = 1;
            m.skillPhase = 1;
            m.skillTimer = 0;
            m.state = 'attack';
            this.shockwaves.push({ x: m.x, y: m.y, r: 14, maxR: 135, color: '#f472b6', life: 0, maxLife: 0.48 });
            this.spawnParticles(m.x, m.y - m.z - 30, 22, { color: '#f9a8d4', minSpd: 75, maxSpd: 230, maxSize: 5.5 });
            this.spawnFloatText(m.x, m.y - m.z - m.drawH, '🌸 THUẤN DI CÁNH HOA!', '#f9a8d4', 18);
            // Bắn vòng hoa lửa 8 hướng!
            for (let i = 0; i < 8; i++) {
              const pa = (i * Math.PI) / 4;
              this.enemyProjectiles.push({
                x: m.x,
                y: m.y,
                z: m.z + 32,
                vx: Math.cos(pa) * 330,
                vy: Math.sin(pa) * 330,
                radius: 17,
                dmg: m.atk * 1.15,
                color: '#fb7185',
                life: 0,
                maxLife: 1.75,
                kind: 'petal_fire',
              });
            }
          }
        } else if (m.skillTimer >= 0.55) {
          m.skillType = null;
          m.skillCd = prof.skillInterval;
          m.alpha = 1;
          m.tiltAngle = 0;
        }
        return;
      }

      if (m.skillType === 'phantom_dash') {
        // CỔ KIẾM MA TÔN — Chiêu 1: Lướt Trảm Tàn Ảnh (lao nhanh để lại 4 bóng mờ xanh ngọc)!
        const sd = m.skillData;
        if (m.skillPhase === 0) {
          m.state = 'windup';
          m.scaleX = 1.14;
          m.scaleY = 0.88;
          m.tiltAngle = -0.15 * m.facing;
          if (m.skillTimer >= 0.48) {
            m.skillPhase = 1;
            m.skillTimer = 0;
            m.state = 'leap';
            this.spawnFloatText(m.x, m.y - m.drawH, '⚔️ LƯỚT TRẢM TÀN ẢNH!', '#5eead4', 18);
          }
        } else if (m.skillPhase === 1) {
          const t = clamp(m.skillTimer / 0.36, 0, 1);
          m.x = sd.startX + (sd.endX - sd.startX) * t;
          m.y = sd.startY + (sd.endY - sd.startY) * t;
          m.z = Math.sin(t * Math.PI) * 26;
          m.tiltAngle = 0.22 * m.facing;
          m.afterimages.push({ x: m.x, y: m.y, z: m.z, facing: m.facing, dir8: m.dir8, alpha: 0.72, tint: '#2dd4bf' });
          if (m.afterimages.length > 4) m.afterimages.shift();
          if (!sd.hit && Math.hypot(p.x - m.x, p.y - m.y) <= m.radius + 72) {
            sd.hit = true;
            this.damagePlayer(m.atk * 1.45, 'Lướt Trảm', '#2dd4bf');
            this.shakeMag = Math.max(this.shakeMag, 8);
            this.shakeTime = Math.max(this.shakeTime, 0.2);
          }
          if (t >= 1) {
            m.z = 4;
            m.tiltAngle = 0;
            this.shockwaves.push({ x: m.x, y: m.y, r: 12, maxR: 120, color: '#2dd4bf', life: 0, maxLife: 0.4 });
            m.skillType = null;
            m.skillCd = prof.skillInterval;
          }
        }
        return;
      }

      if (m.skillType === 'sword_rain') {
        // CỔ KIẾM MA TÔN — Chiêu 2: Bật Nhảy Cắm Kiếm gọi mưa kiếm cổ!
        if (m.skillPhase === 0) {
          m.state = 'leap';
          const t = clamp(m.skillTimer / 0.65, 0, 1);
          m.z = Math.sin(t * Math.PI) * 98;
          m.scaleX = t < 0.5 ? 0.9 : 1.15;
          m.scaleY = t < 0.5 ? 1.12 : 0.86;
          if (t >= 1) {
            m.z = 4;
            m.skillPhase = 1;
            m.skillTimer = 0;
            this.shockwaves.push({ x: m.x, y: m.y, r: 16, maxR: 165, color: '#2dd4bf', life: 0, maxLife: 0.52 });
            this.shakeMag = Math.max(this.shakeMag, 9);
            this.shakeTime = Math.max(this.shakeTime, 0.25);
            this.spawnFloatText(m.x, m.y - m.drawH, '🗡️ VẠN KIẾM TỀ PHÁT!', '#5eead4', 19);
            // Gọi 5 vùng Mưa Kiếm Cổ quanh người chơi!
            for (let i = 0; i < 5; i++) {
              const ang = (i * Math.PI * 2) / 5 + Math.random() * 0.4;
              const rad = i === 0 ? 0 : 90 + Math.random() * 95;
              this.bossTelegraphs.push({
                kind: 'sword_rain',
                x: p.x + Math.cos(ang) * rad,
                y: p.y + Math.sin(ang) * rad,
                radius: 68,
                elapsed: 0,
                duration: 0.92 + i * 0.08,
                color: '#2dd4bf',
                dmg: m.atk * 1.25,
              });
            }
          }
        } else if (m.skillTimer >= 0.45) {
          m.skillType = null;
          m.skillCd = prof.skillInterval;
        }
        return;
      }

      if (m.skillType === 'thunder_dive') {
        // VÂN HẢI LÔI BẰNG VƯƠNG: Bay vút lên z = 110px, hiện vệt đỏ dài trên mặt đất rồi lao vọt xé gió!
        const sd = m.skillData;
        if (m.skillPhase === 0) {
          m.state = 'windup';
          const t = clamp(m.skillTimer / 0.92, 0, 1);
          m.z = 45 + t * 72; // Bay vút lên ~117px!
          m.tiltAngle = -0.18 * m.facing;
          if (m.skillTimer >= 0.92) {
            m.skillPhase = 1;
            m.skillTimer = 0;
            m.state = 'leap';
            this.spawnFloatText(m.x, m.y - m.z - m.drawH, '⚡ BỔ NHÀO SẤM SÉT!', '#38bdf8', 20);
          }
        } else if (m.skillPhase === 1) {
          const t = clamp(m.skillTimer / 0.42, 0, 1);
          m.x = sd.startX + (sd.endX - sd.startX) * t;
          m.y = sd.startY + (sd.endY - sd.startY) * t;
          m.z = 115 - Math.sin(t * Math.PI * 0.85) * 90;
          m.tiltAngle = 0.28 * m.facing;
          m.afterimages.push({ x: m.x, y: m.y, z: m.z, facing: m.facing, dir8: m.dir8, alpha: 0.72, tint: '#38bdf8' });
          if (m.afterimages.length > 5) m.afterimages.shift();
          this.spawnParticles(m.x, m.y - m.z - 20, 2, { color: '#7dd3fc', minSpd: 60, maxSpd: 180 });
          if (!sd.hit && Math.hypot(p.x - m.x, p.y - m.y) <= 88) {
            sd.hit = true;
            this.damagePlayer(m.atk * 1.65, '⚡ Bổ Nhào', '#38bdf8');
            this.shakeMag = Math.max(this.shakeMag, 12);
            this.shakeTime = Math.max(this.shakeTime, 0.3);
          }
          if (t >= 1) {
            m.z = 45;
            m.tiltAngle = 0;
            this.shockwaves.push({ x: m.x, y: m.y, r: 18, maxR: 160, color: '#38bdf8', life: 0, maxLife: 0.48 });
            m.skillType = null;
            m.skillCd = prof.skillInterval;
          }
        }
        return;
      }

      if (m.skillType === 'blood_slam') {
        // HUYẾT MA ĐẾ QUÂN: Ma Đế Giáng Thế — bật nhảy lên z = 120px, vòng tròn đỏ mở rộng 1.2s rồi đập mạnh tạo sóng xung kích đỏ + rung màn hình!
        const sd = m.skillData;
        if (m.skillPhase === 0) {
          m.state = 'leap';
          const t = clamp(m.skillTimer / 1.2, 0, 1);
          // Bật lên nhanh tới z=120px, treo trên không rồi rơi sầm xuống ở cuối!
          m.z = t < 0.75 ? Math.sin((t / 0.75) * Math.PI * 0.5) * 125 : (1 - (t - 0.75) / 0.25) * 125;
          m.x += (sd.tx - m.x) * Math.min(1, dt * 3.8);
          m.y += (sd.ty - m.y) * Math.min(1, dt * 3.8);
          m.scaleX = t > 0.8 ? 0.88 : 1.05;
          m.scaleY = t > 0.8 ? 1.15 : 0.96;
          if (t >= 1) {
            m.x = sd.tx;
            m.y = sd.ty;
            m.z = 0;
            m.scaleX = 1.24;
            m.scaleY = 0.76;
            m.skillPhase = 1;
            m.skillTimer = 0;
            this.shockwaves.push({ x: m.x, y: m.y, r: 20, maxR: 235, color: '#ef4444', life: 0, maxLife: 0.65 });
            this.shockwaves.push({ x: m.x, y: m.y, r: 12, maxR: 155, color: '#fde047', life: 0, maxLife: 0.5 });
            this.spawnParticles(m.x, m.y, 38, { color: '#ef4444', minSpd: 90, maxSpd: 320, maxSize: 6 });
            this.shakeMag = 16;
            this.shakeTime = 0.45;
            this.screenFlashColor = '#ef4444';
            this.screenFlash = 0.24;
            this.spawnFloatText(m.x, m.y - m.drawH, '🔥 MA ĐẾ GIÁNG THẾ!', '#f87171', 21);
            if (Math.hypot(p.x - m.x, p.y - m.y) <= sd.radius) {
              this.damagePlayer(m.atk * 1.9, '💥 Giáng Thế', '#ef4444');
            }
          }
        } else if (m.skillTimer >= 0.45) {
          m.skillType = null;
          m.skillCd = prof.skillInterval;
        }
        return;
      }
    }

    // 3. AI di chuyển & kích hoạt Tuyệt Kỹ khi thấy người chơi
    if (!inSafeZone && (dist < 540 || m.aggro)) {
      m.aggro = true;
      m.state = 'chase';
      const nx = (p.x - m.x) / Math.max(1, dist);
      const ny = (p.y - m.y) / Math.max(1, dist);
      m.facing = nx >= 0 ? 1 : -1;

      m.skillCd -= dt;
      if (m.skillCd <= 0 && dist < 480) {
        this.startBossSignatureSkill(m, nx, ny);
        return;
      }

      if (dist > m.radius + 64) {
        m.vx = nx * m.speed;
        m.vy = ny * m.speed;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.animPhase += dt * (prof.style === 'blood_emperor' ? 4.4 : 5.6);
      } else {
        m.vx = 0;
        m.vy = 0;
        m.animPhase += dt * 3.5;
        m.atkCd -= dt;
        if (m.atkCd <= 0) {
          m.atkCd = 1.45;
          m.state = 'attack';
          m.scaleX = 1.12;
          m.scaleY = 0.9;
          this.damagePlayer(m.atk);
        }
      }

      // Độ cao Z & độ nghiêng theo phong thái Boss
      if (prof.style === 'fox_empress' || prof.style === 'thunder_roc') {
        m.z = prof.zBase + Math.sin(m.animPhase) * prof.zAmp;
        m.tiltAngle = clamp(m.vx / 280, -0.14, 0.14);
      } else if (prof.style === 'blood_emperor') {
        const sway = Math.sin(m.animPhase);
        m.z = Math.abs(sway) * 4;
        m.tiltAngle = sway * 0.08;
        const stepIdx = Math.floor(m.animPhase / Math.PI);
        if (Math.hypot(m.vx, m.vy) > 15 && stepIdx !== m.stepToggle) {
          m.stepToggle = stepIdx;
          this.spawnParticles(m.x, m.y + 4, 4, { color: '#ef4444', minSpd: 25, maxSpd: 75, maxSize: 5 });
        }
      } else {
        // Cổ Kiếm Ma Tôn: bước tiến uy nghiêm
        m.z = prof.zBase + Math.sin(m.animPhase) * prof.zAmp;
        m.tiltAngle = clamp(m.vx / 420, -0.06, 0.06);
      }
    } else {
      // Tuần tra quanh sào huyệt
      m.aggro = false;
      m.state = 'patrol';
      m.animPhase += dt * 2.8;
      if (prof.style === 'fox_empress' || prof.style === 'thunder_roc') {
        m.patrolAngle += dt * 0.48 * m.patrolDir;
        const tx = m.homeX + Math.cos(m.patrolAngle) * 160;
        const ty = m.homeY + Math.sin(m.patrolAngle) * 110;
        const dx = tx - m.x;
        const dy = ty - m.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        m.vx = (dx / d) * m.speed * 0.45;
        m.vy = (dy / d) * m.speed * 0.45;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.facing = m.vx >= 0 ? 1 : -1;
        m.z = prof.zBase + Math.sin(m.animPhase) * prof.zAmp;
        m.tiltAngle = clamp(m.vx / 280, -0.12, 0.12);
      } else {
        m.patrolCd -= dt;
        const pdx = m.patrolX - m.x;
        const pdy = m.patrolY - m.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd > 16) {
          m.vx = (pdx / pd) * m.speed * 0.34;
          m.vy = (pdy / pd) * m.speed * 0.34;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          m.facing = m.vx >= 0 ? 1 : -1;
          m.z = prof.zBase + Math.abs(Math.sin(m.animPhase)) * 3.5;
          m.tiltAngle = Math.sin(m.animPhase) * 0.05;
        } else {
          m.vx = 0;
          m.vy = 0;
          m.tiltAngle += (0 - m.tiltAngle) * Math.min(1, dt * 6);
          if (m.patrolCd <= 0) {
            m.patrolCd = 2.6 + Math.random() * 2.5;
            m.patrolX = m.homeX + (Math.random() - 0.5) * 200;
            m.patrolY = m.homeY + (Math.random() - 0.5) * 160;
          }
        }
      }
    }
  }

  startBossSignatureSkill(m, nx, ny) {
    const p = this.player;
    const style = m.bossProfile?.style;
    m.skillPhase = 0;
    m.skillTimer = 0;
    m.skillCount = (m.skillCount || 0) + 1;

    if (style === 'fox_empress') {
      m.skillType = 'petal_blink';
      m.skillData = {};
    } else if (style === 'sword_sovereign') {
      if (m.skillCount % 2 === 1) {
        const endX = p.x + nx * 170;
        const endY = p.y + ny * 170;
        m.skillType = 'phantom_dash';
        m.skillData = { startX: m.x, startY: m.y, endX, endY, hit: false };
        this.bossTelegraphs.push({
          kind: 'line',
          x1: m.x,
          y1: m.y,
          x2: endX,
          y2: endY,
          width: 72,
          elapsed: 0,
          duration: 0.48,
          color: '#2dd4bf',
          dmg: 0,
        });
      } else {
        m.skillType = 'sword_rain';
        m.skillData = {};
      }
    } else if (style === 'thunder_roc') {
      const endX = p.x + nx * 240;
      const endY = p.y + ny * 240;
      m.skillType = 'thunder_dive';
      m.skillData = { startX: m.x, startY: m.y, endX, endY, hit: false };
      this.bossTelegraphs.push({
        kind: 'line',
        x1: m.x,
        y1: m.y,
        x2: endX,
        y2: endY,
        width: 96,
        elapsed: 0,
        duration: 0.92,
        color: '#ef4444',
        dmg: 0,
      });
    } else {
      // Huyết Ma Đế Quân — Ma Đế Giáng Thế (vòng tròn đỏ mở rộng 1.2s dưới đất!)
      const radius = 195;
      m.skillType = 'blood_slam';
      m.skillData = { tx: p.x, ty: p.y, radius };
      this.bossTelegraphs.push({
        kind: 'slam',
        x: p.x,
        y: p.y,
        radius,
        elapsed: 0,
        duration: 1.2,
        color: '#ef4444',
        dmg: 0,
      });
    }
  }

  updateBossTelegraphs(dt) {
    const p = this.player;
    for (let i = this.bossTelegraphs.length - 1; i >= 0; i--) {
      const tg = this.bossTelegraphs[i];
      tg.elapsed += dt;
      if (tg.elapsed >= tg.duration) {
        if (tg.kind === 'sword_rain') {
          this.shockwaves.push({ x: tg.x, y: tg.y, r: 8, maxR: tg.radius * 1.1, color: '#2dd4bf', life: 0, maxLife: 0.4 });
          this.spawnParticles(tg.x, tg.y - 24, 14, { color: '#5eead4', minSpd: 50, maxSpd: 185 });
          if (Math.hypot(p.x - tg.x, p.y - tg.y) <= tg.radius) {
            this.damagePlayer(tg.dmg, '🗡️ Kiếm Vũ', '#2dd4bf');
          }
        }
        this.bossTelegraphs.splice(i, 1);
      }
    }
  }

  updateEnemyProjectiles(dt) {
    const p = this.player;
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const pr = this.enemyProjectiles[i];
      pr.life += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (Math.hypot(p.x - pr.x, p.y - pr.y) <= pr.radius + 30) {
        this.spawnParticles(pr.x, pr.y - pr.z, 10, { color: pr.color, minSpd: 45, maxSpd: 140 });
        this.damagePlayer(pr.dmg);
        this.enemyProjectiles.splice(i, 1);
        continue;
      }
      if (pr.life >= pr.maxLife) {
        this.enemyProjectiles.splice(i, 1);
      }
    }
  }

  /**
   * VẼ BÓNG ĐỔ ĐỘNG (CONTACT SHADOW) TẠI MẶT ĐẤT (x, y) — TỰ THU NHỎ & MỜ NHẸ KHI Z TĂNG!
   */
  drawEntityShadow(ctx, x, y, rx, ry, z = 0) {
    const scale = clamp(1 - z / 220, 0.34, 1.0);
    const alpha = clamp(0.42 - z / 420, 0.14, 0.42);
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, y + 2, rx * scale, ry * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawBossTelegraphs(ctx) {
    if (this.bossTelegraphs.length === 0) return;
    ctx.save();
    for (const tg of this.bossTelegraphs) {
      const progress = clamp(tg.elapsed / Math.max(0.01, tg.duration), 0, 1);
      if (tg.kind === 'line') {
        const dx = tg.x2 - tg.x1;
        const dy = tg.y2 - tg.y1;
        const len = Math.max(1, Math.hypot(dx, dy));
        const ang = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(tg.x1, tg.y1);
        ctx.rotate(ang);
        ctx.fillStyle = tg.color === '#2dd4bf' ? `rgba(45, 212, 191, ${0.14 + progress * 0.24})` : `rgba(239, 68, 68, ${0.16 + progress * 0.28})`;
        ctx.fillRect(0, -tg.width * 0.5, len, tg.width);
        ctx.fillStyle = tg.color === '#2dd4bf' ? 'rgba(94, 234, 212, 0.36)' : 'rgba(248, 113, 113, 0.42)';
        ctx.fillRect(0, -tg.width * 0.5, len * progress, tg.width);
        ctx.strokeStyle = tg.color;
        ctx.lineWidth = 3;
        ctx.strokeRect(0, -tg.width * 0.5, len, tg.width);
        ctx.restore();
      } else {
        // Vòng tròn đỏ mở rộng dưới đất (Ma Đế Giáng Thế / Mưa Kiếm Cổ)
        ctx.fillStyle = tg.kind === 'sword_rain' ? 'rgba(45, 212, 191, 0.14)' : 'rgba(239, 68, 68, 0.16)';
        ctx.beginPath();
        ctx.ellipse(tg.x, tg.y, tg.radius, tg.radius * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();

        // Vòng lõi đang mở rộng báo sát thời điểm nổ!
        const innerR = tg.radius * progress;
        ctx.fillStyle = tg.kind === 'sword_rain' ? 'rgba(94, 234, 212, 0.32)' : 'rgba(239, 68, 68, 0.38)';
        ctx.beginPath();
        ctx.ellipse(tg.x, tg.y, innerR, innerR * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = tg.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(tg.x, tg.y, tg.radius, tg.radius * 0.56, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Mũi kiếm rơi xuống ở 20% cuối của sword_rain
        if (tg.kind === 'sword_rain' && progress > 0.72) {
          const drop = (1 - progress) / 0.28;
          ctx.save();
          ctx.strokeStyle = '#a7f3d0';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(tg.x, tg.y - 260 * drop - 60);
          ctx.lineTo(tg.x, tg.y - 260 * drop);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  drawEnemyProjectiles(ctx) {
    if (this.enemyProjectiles.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pr of this.enemyProjectiles) {
      const py = pr.y - pr.z;
      const g = ctx.createRadialGradient(pr.x, py, 2, pr.x, py, pr.radius * 1.45);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, pr.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pr.x, py, pr.radius * 1.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ==================== HỆ THỐNG HIỆU ỨNG KỸ NĂNG RỒNG BAY PHƯỢNG MÚA ====================
  spawnEpicSkillVfx(slot, targetWorld, aimX, aimY) {
    const p = this.player;
    const angle = Math.atan2(aimY, aimX);
    const paletteByClass = {
      swordmage: { main: '#2dd4bf', sub: '#fde047', glow: '#5eead4' },
      knight: { main: '#f97316', sub: '#fde047', glow: '#fb923c' },
      berserker: { main: '#ef4444', sub: '#facc15', glow: '#f87171' },
      lancer: { main: '#f59e0b', sub: '#ef4444', glow: '#fde047' },
      archer: { main: '#38bdf8', sub: '#fef08a', glow: '#7dd3fc' },
      assassin: { main: '#a855f7', sub: '#ec4899', glow: '#e879f9' },
    };
    const pal = paletteByClass[this.classId] || paletteByClass.swordmage;

    if (slot === 'basic') {
      // Vệt chém năng lượng sắc nét + đòn 3 xoay 360° kèm sóng khí
      this.epicEffects.push({
        kind: p.comboStep === 2 ? 'whirl_slash' : 'slash_arc',
        x: p.x + aimX * 24,
        y: p.y - 44 + aimY * 14,
        angle,
        flip: p.comboStep === 1 ? -1 : 1,
        radius: p.comboStep === 2 ? 115 : 88,
        color: pal.main,
        subColor: pal.sub,
        life: 0,
        maxLife: p.comboStep === 2 ? 0.38 : 0.26,
      });
      if (p.comboStep === 2) {
        this.shockwaves.push({ x: p.x, y: p.y, r: 14, maxR: 125, color: pal.sub, life: 0, maxLife: 0.34 });
        this.spawnParticles(targetWorld.x, targetWorld.y - 30, 14, { color: pal.sub, minSpd: 70, maxSpd: 210 });
      }
      return;
    }

    const vfxSheet = this.images.vfxSheets?.[this.classId] || null;

    if (slot === 'skill1') {
      if (vfxSheet) {
        this.epicEffects.push({
          kind: 'vfx_sheet',
          img: vfxSheet,
          x: targetWorld.x,
          y: targetWorld.y - 30,
          size: 520,
          cols: 4,
          rows: 4,
          totalFrames: 15, // Bỏ khung cuối cùng để sạch hoàn toàn
          life: 0,
          maxLife: 0.95,
        });
      }
      // Chiêu 1 (Q): Trận Pháp Bát Quái + Rồng Lượn Xung Kích / Mưa Kiếm / Phượng Hỏa
      this.epicEffects.push({
        kind: 'ground_rune',
        x: targetWorld.x,
        y: targetWorld.y,
        radius: 145,
        color: pal.main,
        subColor: pal.sub,
        life: 0,
        maxLife: 0.9,
      });
      this.epicEffects.push({
        kind: 'dragon_spiral',
        sx: p.x,
        sy: p.y - 48,
        tx: targetWorld.x,
        ty: targetWorld.y - 30,
        color: pal.main,
        subColor: pal.sub,
        life: 0,
        maxLife: 0.78,
        scale: 0.85,
      });
      this.epicEffects.push({
        kind: 'slash_arc',
        x: p.x + aimX * 30,
        y: p.y - 50 + aimY * 18,
        angle,
        flip: 1,
        radius: 125,
        color: pal.sub,
        subColor: '#ffffff',
        life: 0,
        maxLife: 0.36,
      });
      this.shockwaves.push({ x: targetWorld.x, y: targetWorld.y, r: 16, maxR: 170, color: pal.main, life: 0, maxLife: 0.45 });
      this.spawnParticles(targetWorld.x, targetWorld.y - 35, 24, { color: pal.sub, minSpd: 80, maxSpd: 260, maxSize: 5.5 });
      return;
    }

    // TUYỆT KỸ (R): RỒNG BAY PHƯỢNG MÚA + VẠN KIẾM QUY TÔNG + ĐẠI TRẬN PHÁP!
    if (vfxSheet) {
      this.epicEffects.push({
        kind: 'vfx_sheet',
        img: vfxSheet,
        x: targetWorld.x,
        y: targetWorld.y - 45,
        size: 860, // Khổng lồ chuẩn phim Tu Tiên!
        cols: 4,
        rows: 4,
        totalFrames: 15,
        life: 0,
        maxLife: 1.35,
      });
    }
    this.epicEffects.push({
      kind: 'ground_rune',
      x: targetWorld.x,
      y: targetWorld.y,
      radius: 250,
      color: '#fde047',
      subColor: pal.main,
      life: 0,
      maxLife: 1.55,
    });
    // Rồng Vàng / Rồng Ngọc bay xoắn ốc giáng xuống
    this.epicEffects.push({
      kind: 'dragon_spiral',
      sx: p.x,
      sy: p.y - 80,
      tx: targetWorld.x,
      ty: targetWorld.y - 20,
      color: '#fde047',
      subColor: pal.main,
      life: 0,
      maxLife: 1.25,
      scale: 1.35,
    });
    // Phượng Hoàng Lửa sải cánh bay vút qua chiến trường
    this.epicEffects.push({
      kind: 'phoenix_soar',
      sx: p.x - aimX * 120,
      sy: p.y - 90,
      tx: targetWorld.x + aimX * 150,
      ty: targetWorld.y - 60,
      angle,
      color: '#f97316',
      subColor: '#fef08a',
      life: 0,
      maxLife: 1.15,
    });
    // 10 Thanh Phi Kiếm / Giáo Ánh Sáng xoay vòng rồi cắm xuống mục tiêu
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI * 2) / 10;
      this.epicEffects.push({
        kind: 'sky_blade',
        tx: targetWorld.x + Math.cos(a) * (35 + (i % 3) * 42),
        ty: targetWorld.y + Math.sin(a) * (22 + (i % 3) * 26),
        delay: i * 0.045,
        color: i % 2 === 0 ? '#fde047' : pal.main,
        life: 0,
        maxLife: 0.72 + i * 0.045,
      });
    }
    this.shockwaves.push({ x: targetWorld.x, y: targetWorld.y, r: 22, maxR: 290, color: '#fde047', life: 0, maxLife: 0.72 });
    this.shockwaves.push({ x: targetWorld.x, y: targetWorld.y, r: 12, maxR: 210, color: pal.main, life: 0, maxLife: 0.58 });
    this.spawnParticles(targetWorld.x, targetWorld.y - 40, 42, { color: '#fde047', minSpd: 90, maxSpd: 340, maxSize: 6.5 });
    this.spawnParticles(targetWorld.x, targetWorld.y - 40, 28, { color: pal.main, minSpd: 70, maxSpd: 280, maxSize: 5.5 });
  }

  updateEpicEffects(dt) {
    for (let i = this.epicEffects.length - 1; i >= 0; i--) {
      const fx = this.epicEffects[i];
      fx.life += dt;
      if (fx.life >= fx.maxLife) {
        this.epicEffects.splice(i, 1);
      }
    }
  }

  drawEpicEffects(ctx) {
    if (!this.epicEffects || this.epicEffects.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const fx of this.epicEffects) {
      const t = clamp(fx.life / Math.max(0.01, fx.maxLife), 0, 1);

      if (fx.kind === 'vfx_sheet' && fx.img) {
        const total = fx.totalFrames || 15;
        const idx = Math.min(total - 1, Math.floor(t * total));
        const col = idx % fx.cols;
        const row = Math.floor(idx / fx.cols);
        const cw = fx.img.width / fx.cols;
        const ch = fx.img.height / fx.rows;
        // Cắt nhẹ 2% viền mỗi ô tránh lẹm khung kế bên
        const padX = cw * 0.03;
        const padY = ch * 0.03;
        const alpha = t < 0.08 ? t / 0.08 : t > 0.85 ? (1 - t) / 0.15 : 1;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.drawImage(
          fx.img,
          col * cw + padX,
          row * ch + padY,
          cw - padX * 2,
          ch - padY * 2,
          fx.x - fx.size * 0.5,
          fx.y - fx.size * 0.55,
          fx.size,
          fx.size
        );
        ctx.restore();
      } else       if (fx.kind === 'ground_rune') {
        const alpha = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.scale(1, 0.52);
        ctx.globalAlpha = clamp(alpha, 0, 1) * 0.85;
        const r = fx.radius * (0.65 + Math.min(1, t * 2.5) * 0.35);
        // Vòng ngoài xoay thuận
        ctx.save();
        ctx.rotate(this.elapsed * 2.4);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 4.5;
        ctx.setLineDash([22, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        // Ngôi sao 6 cánh / Bát quái xoay ngược
        ctx.save();
        ctx.rotate(-this.elapsed * 3.1);
        ctx.strokeStyle = fx.subColor;
        ctx.lineWidth = 3;
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          for (let j = 0; j < 3; j++) {
            const a = (j * Math.PI * 2) / 3 + (k * Math.PI) / 3;
            const px = Math.cos(a) * r * 0.78;
            const py = Math.sin(a) * r * 0.78;
            if (j === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
        ctx.restore();
      } else if (fx.kind === 'slash_arc' || fx.kind === 'whirl_slash') {
        const alpha = 1 - t;
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.rotate(fx.angle);
        ctx.scale(1, fx.flip || 1);
        ctx.globalAlpha = alpha;
        const sweep = fx.kind === 'whirl_slash' ? Math.PI * 1.85 : Math.PI * 0.92;
        const startA = -sweep * 0.5 + t * 0.85;
        const endA = startA + sweep * (0.4 + t * 0.6);
        // Vầng sáng chém ngoài
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = (fx.kind === 'whirl_slash' ? 22 : 16) * alpha + 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, fx.radius * (0.85 + t * 0.25), startA, endA);
        ctx.stroke();
        // Lõi trắng sắc bén
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6 * alpha + 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, fx.radius * (0.88 + t * 0.25), startA + 0.15, endA);
        ctx.stroke();
        ctx.restore();
      } else if (fx.kind === 'dragon_spiral') {
        // RỒNG NĂNG LƯỢNG UỐN LƯỢN XOẮN ỐC TỪ NGƯỜI CHƠI TỚI MỤC TIÊU!
        const alpha = t < 0.8 ? 1 : (1 - t) / 0.2;
        const segs = 18;
        const sc = fx.scale || 1;
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        for (let s = segs; s >= 0; s--) {
          const st = clamp(t * 1.15 - s * 0.038, 0, 1);
          if (st <= 0) continue;
          const bx = fx.sx + (fx.tx - fx.sx) * st;
          const by = fx.sy + (fx.ty - fx.sy) * st;
          const spiralR = (1 - st * 0.35) * 68 * sc;
          const ang = st * Math.PI * 4.5 + this.elapsed * 6;
          const px = bx + Math.cos(ang) * spiralR;
          const py = by + Math.sin(ang) * spiralR * 0.52 - Math.sin(st * Math.PI) * 110 * sc;
          const rad = (s === 0 ? 22 : Math.max(5, 18 - s * 0.75)) * sc;

          ctx.fillStyle = s % 2 === 0 ? fx.color : fx.subColor;
          ctx.globalAlpha = clamp(alpha, 0, 1) * 0.42;
          ctx.beginPath();
          ctx.arc(px, py, rad * 1.45, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = clamp(alpha, 0, 1) * 0.85;
          ctx.beginPath();
          ctx.arc(px, py, rad * 0.55, 0, Math.PI * 2);
          ctx.fill();

          // Đầu rồng có 2 sừng sáng & mắt rực
          if (s === 0) {
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 3.5 * sc;
            ctx.beginPath();
            ctx.moveTo(px - 8 * sc, py - 8 * sc);
            ctx.lineTo(px - 22 * sc, py - 24 * sc);
            ctx.moveTo(px + 8 * sc, py - 8 * sc);
            ctx.lineTo(px + 22 * sc, py - 24 * sc);
            ctx.stroke();
          }
        }
        ctx.restore();
      } else if (fx.kind === 'phoenix_soar') {
        // PHƯỢNG HOÀNG LỬA SẢI CÁNH BAY VÚT QUA CHIẾN TRƯỜNG!
        const alpha = t < 0.75 ? 1 : (1 - t) / 0.25;
        const px = fx.sx + (fx.tx - fx.sx) * t;
        const py = fx.sy + (fx.ty - fx.sy) * t - Math.sin(t * Math.PI) * 120;
        const flap = Math.sin(this.elapsed * 22) * 28;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(fx.angle);
        ctx.globalAlpha = clamp(alpha, 0, 1);

        // Đuôi lửa 3 dải dài
        for (let tail = -1; tail <= 1; tail++) {
          ctx.strokeStyle = tail === 0 ? '#fef08a' : fx.color;
          ctx.lineWidth = tail === 0 ? 7 : 4.5;
          ctx.beginPath();
          ctx.moveTo(-10, tail * 6);
          ctx.quadraticCurveTo(-55, tail * 22 + Math.sin(this.elapsed * 18 + tail) * 12, -110, tail * 14);
          ctx.stroke();
        }
        // Đôi cánh phượng rực lửa sải rộng
        ctx.fillStyle = fx.color;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 3;
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(14, 0);
          ctx.quadraticCurveTo(-8, side * (62 + flap), -48, side * (86 + flap * 0.8));
          ctx.quadraticCurveTo(-24, side * 34, -14, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        // Thân phượng sáng rực
        const g = ctx.createRadialGradient(8, 0, 2, 8, 0, 28);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.5, '#fde047');
        g.addColorStop(1, 'rgba(249,115,22,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(8, 0, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (fx.kind === 'sky_blade') {
        // VẠN KIẾM TỪ TRỜI GIÁNG XUỐNG CẮM ĐẤT!
        if (fx.life < fx.delay) continue;
        const bt = clamp((fx.life - fx.delay) / Math.max(0.01, fx.maxLife - fx.delay), 0, 1);
        const drop = bt < 0.35 ? 1 - bt / 0.35 : 0;
        const alpha = bt < 0.7 ? 1 : (1 - bt) / 0.3;
        const by = fx.ty - drop * 340;
        ctx.save();
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(fx.tx, by - 72);
        ctx.lineTo(fx.tx, by);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(fx.tx, by - 68);
        ctx.lineTo(fx.tx, by - 4);
        ctx.stroke();
        // Chữ thập chuôi kiếm
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(fx.tx - 12, by - 54);
        ctx.lineTo(fx.tx + 12, by - 54);
        ctx.stroke();
        // Vòng nổ khi chạm đất
        if (bt >= 0.35) {
          const imp = (bt - 0.35) / 0.65;
          ctx.strokeStyle = fx.color;
          ctx.lineWidth = 3 * (1 - imp);
          ctx.beginPath();
          ctx.ellipse(fx.tx, fx.ty, 12 + imp * 42, (12 + imp * 42) * 0.5, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  worldToScreen(wx, wy) {
    const zoom = this.camZoom || 1;
    return {
      x: (wx - this.cam.x) * zoom + this.width * 0.5,
      y: (wy - this.cam.y) * zoom + this.height * 0.5,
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
    for (const npc of this.npcs) {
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
      portalStatus: this.getPortalStatus(),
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

    const zoom = this.camZoom || 1;
    const halfW = (W * 0.65) / zoom;
    const halfH = (H * 0.65) / zoom;
    const minCx = Math.floor((this.cam.x - halfW) / CHUNK_SIZE);
    const maxCx = Math.floor((this.cam.x + halfW) / CHUNK_SIZE);
    const minCy = Math.floor((this.cam.y - halfH) / CHUNK_SIZE);
    const maxCy = Math.floor((this.cam.y + halfH) / CHUNK_SIZE);

    const visibleChunks = [];
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        visibleChunks.push(this.getOrGenerateChunk(cx, cy));
      }
    }

    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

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

    // Vòng cảnh báo kỹ năng Đại Boss trên mặt đất (đỏ mở rộng / vệt bổ nhào / mưa kiếm)
    this.drawBossTelegraphs(ctx);

    // 3. GOM TOÀN BỘ THỰC THỂ & SẮP XẾP THEO TRỤC Y CHÂN ĐẾ (2.5D Y-SORTING)
    const drawList = [];
    for (const ch of visibleChunks) {
      for (const prop of ch.props) {
        drawList.push({ y: prop.y, type: 'prop', data: prop });
      }
    }
    for (const st of TELEPORT_STELES) {
      if (Math.hypot(st.x - this.cam.x, st.y - this.cam.y) < (Math.max(W, H) * 0.95) / zoom) {
        drawList.push({ y: st.y, type: 'stele', data: st });
      }
    }
    for (const npc of this.npcs) {
      if (Math.hypot(npc.x - this.cam.x, npc.y - this.cam.y) < (Math.max(W, H) * 0.95) / zoom) {
        drawList.push({ y: npc.y, type: 'npc', data: npc });
      }
    }
    for (const m of this.mobs) {
      if (m.hp <= 0) continue;
      if (Math.hypot(m.x - this.cam.x, m.y - this.cam.y) < (Math.max(W, H) * 0.95) / zoom) {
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

    // Đạn phép của Quái Bay & Vòng Hoa Lửa của Đào Hoa Mị Hậu
    this.drawEnemyProjectiles(ctx);
    this.drawEpicEffects(ctx);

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

    const pBehind = prop.y > this.player.y && (prop.y - this.player.y) < 165 && Math.abs(prop.x - this.player.x) < Math.min(115, w * 0.45);
    if (pBehind) ctx.globalAlpha = 0.5;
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
   * Vẽ 1 khung từ Atlas 8 hướng (4 cột x 8 hàng, KHÔNG lật gương vì đã đủ 8 góc thực tế!)
   */
  drawDir8Frame(ctx, sheet, col, row, drawH) { if (!sheet || !sheet.img || (sheet.img.complete === false) || !sheet.cellW || !sheet.cellH || !sheet.cols || !sheet.rows) return;
    const c = ((col | 0) % sheet.cols + sheet.cols) % sheet.cols;
    const r = ((row | 0) % sheet.rows + sheet.rows) % sheet.rows;
    const drawW = (sheet.cellW / Math.max(1, sheet.cellH)) * drawH;
    ctx.drawImage(
      sheet.img,
      c * sheet.cellW,
      r * sheet.cellH,
      sheet.cellW,
      sheet.cellH,
      -drawW * 0.5,
      -drawH,
      drawW,
      drawH
    );
  }

  /**
   * VẼ 6 NPC BẰNG ATLAS 8 HƯỚNG (NẾU CÓ) HOẶC BỘ 4 KHUNG AAA + BÓNG ĐỔ ĐỘNG TRỤC Z + QUAY MẶT TỰ NHIÊN!
   */
  drawNpc(ctx, npc) {
    const dir8Key = ENTITY_DIR8_KEYS[npc.id];
    const dir8Sheet = dir8Key ? this.dir8Sheets[dir8Key] : null;
    const frames = this.images.npcs[npc.id];
    const img = Array.isArray(frames) ? frames[npc.spriteFrame || 0] || frames[0] : frames;
    const drawH = 152;
    const drawW = dir8Sheet ? drawH : img ? (img.width / Math.max(1, img.height)) * drawH : 152;
    const z = npc.z || 0;
    const spriteY = npc.y - z;

    const mq = this.questHints.mainQuest;
    const dqs = this.questHints.dailyQuests || [];
    let marker = '';
    if (mq && mq.npcId === npc.id) marker = mq.readyToClaim ? '?' : '!';
    else if (dqs.some((q) => q.npcId === npc.id && q.readyToClaim)) marker = '?';
    else if (dqs.some((q) => q.npcId === npc.id && !q.claimed)) marker = '!';

    ctx.save();
    // 1. Contact shadow động tại mặt đất (x, y) — thu nhỏ & mờ khi NPC bay/nhảy!
    this.drawEntityShadow(ctx, npc.x, npc.y, 33, 14, z);

    ctx.strokeStyle = `${npc.color}88`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(npc.x, npc.y + 2, 40, 17, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Quầng đèn tím ấm cho Hắc Thị Thương Nhân (thuong_nhan)
    if (npc.profile?.glowColor) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(npc.x, spriteY - 62, 6, npc.x, spriteY - 62, 72);
      glow.addColorStop(0, 'rgba(192, 132, 252, 0.36)');
      glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(npc.x, spriteY - 62, 72, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (dir8Sheet) {
      ctx.save();
      ctx.translate(npc.x, spriteY + 4);
      ctx.rotate(npc.tiltAngle || 0);
      // Atlas đủ 8 hướng -> scaleX luôn = 1 (KHÔNG lật gương), chỉ giữ nhún dọc
      ctx.scale(1, npc.scaleY || 1);
      this.drawDir8Frame(ctx, dir8Sheet, npc.frameIndex ?? npc.spriteFrame ?? 0, npc.dir8 || 0, drawH);
      ctx.restore();
    } else if (img) {
      ctx.save();
      ctx.translate(npc.x, spriteY + 4);
      ctx.rotate(npc.tiltAngle || 0);
      ctx.scale((npc.facing || 1) * (npc.scaleX || 1), npc.scaleY || 1);
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    // Tên NPC
    ctx.font = '800 12.5px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.94)';
    ctx.strokeText(npc.name, npc.x, spriteY - drawH - 10);
    ctx.fillStyle = npc.color;
    ctx.fillText(npc.name, npc.x, spriteY - drawH - 10);

    // Dấu ! hoặc ? vàng nảy nhún rõ nét
    if (marker) {
      const my = spriteY - drawH - 36 + Math.sin(this.elapsed * 6) * 5;
      ctx.font = '900 32px "Be Vietnam Pro", sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#78350f';
      ctx.strokeText(marker, npc.x, my);
      ctx.fillStyle = marker === '?' ? '#fde047' : '#fbbf24';
      ctx.fillText(marker, npc.x, my);
    }

    // Bong bóng thoại ngắn định kỳ phía trên đầu NPC cho thế giới có hồn!
    if (Array.isArray(npc.barks) && npc.barks.length > 0) {
      const slot = (this.elapsed + Math.abs(npc.homeX || npc.x) * 0.03) % 14;
      if (slot < 4.0) {
        const bark = npc.barks[Math.floor((this.elapsed + Math.abs(npc.homeY || npc.y)) / 14) % npc.barks.length];
        const by = spriteY - drawH - (marker ? 72 : 34);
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
   * VẼ 12 LOÀI QUÁI & 4 ĐẠI BOSS DÃ NGOẠI BẰNG ATLAS 8 HƯỚNG (NẾU CÓ) HOẶC BỘ 4 KHUNG AAA + HÀO QUANG BOSS!
   */
  drawMob(ctx, m) {
    const dir8Key = ENTITY_DIR8_KEYS[m.typeId];
    const dir8Sheet = dir8Key ? this.dir8Sheets[dir8Key] : null;
    const frames = this.images.mobs[m.typeId];
    const img = Array.isArray(frames) ? frames[m.spriteFrame || 0] || frames[0] : frames;
    const drawH = m.drawH || (m.isBoss ? 276 : 132);
    const drawW = dir8Sheet ? drawH : img ? (img.width / Math.max(1, img.height)) * drawH : drawH;
    const z = m.z || 0;
    const spriteY = m.y - z;

    ctx.save();
    // 1. Contact shadow động tại mặt đất (x, y) — thu nhỏ & mờ khi bay/nhảy cao!
    this.drawEntityShadow(ctx, m.x, m.y, m.radius * (m.isBoss ? 1.15 : 0.98), m.radius * (m.isBoss ? 0.46 : 0.4), z);

    // Viền hào quang nhẹ phân biệt Quái Tinh Anh (ngoài vùng lõi)
    if (!m.isBoss && typeof m.name === 'string' && m.name.includes('[Tinh Anh]')) {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.52)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 2, m.radius * 1.15, m.radius * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Hào quang uy phong đa tầng xoay dưới chân 4 Đại Boss Dã Ngoại!
    if (m.isBoss) {
      const ringScale = clamp(1 - z / 320, 0.58, 1.0);
      const rx = m.radius * 1.58 * ringScale;
      const ry = rx * 0.42;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      // Đĩa sáng tỏa dưới chân Boss
      const auraGrad = ctx.createRadialGradient(m.x, m.y + 2, 8, m.x, m.y + 2, rx * 1.15);
      auraGrad.addColorStop(0, `${m.color}55`);
      auraGrad.addColorStop(0.65, `${m.color}22`);
      auraGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 2, rx * 1.15, ry * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vòng pháp trận ngoài xoay thuận
      ctx.translate(m.x, m.y + 2);
      ctx.scale(1, 0.42);
      ctx.rotate(this.elapsed * 0.95);
      ctx.strokeStyle = m.color;
      ctx.globalAlpha = 0.85 * ringScale;
      ctx.lineWidth = 4;
      ctx.setLineDash([18, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.stroke();

      // Vòng cổ ngữ trong xoay ngược
      ctx.rotate(-this.elapsed * 2.1);
      ctx.strokeStyle = '#fde047';
      ctx.globalAlpha = 0.72 * ringScale;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, rx * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 2. Tàn ảnh Boss (Lướt Trảm Tàn Ảnh / Bổ Nhào Sấm Sét — giữ nguyên hướng 8 chiều!)
    if ((dir8Sheet || img) && m.afterimages && m.afterimages.length > 0) {
      for (const ai of m.afterimages) {
        ctx.save();
        ctx.globalAlpha = ai.alpha * 0.52;
        ctx.translate(ai.x, ai.y - ai.z + 6);
        ctx.globalCompositeOperation = 'lighter';
        if (dir8Sheet) {
          this.drawDir8Frame(ctx, dir8Sheet, 1, ai.dir8 ?? m.dir8 ?? 0, drawH);
        } else {
          ctx.scale(ai.facing || 1, 1);
          ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
        }
        ctx.restore();
      }
    }

    // 3. Hào quang Kiếm Cổ xoay quanh Cổ Kiếm Ma Tôn (`boss_kiem_ma`)
    if (m.typeId === 'boss_kiem_ma') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const a = this.elapsed * 2.4 + (i * Math.PI * 2) / 6;
        const sx = m.x + Math.cos(a) * 94;
        const sy = spriteY - drawH * 0.48 + Math.sin(a) * 34;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.lineTo(0, 18);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -12, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // 4. Tia sét giật quanh cánh Vân Hải Lôi Bằng Vương (`boss_van_hai`)
    if (m.typeId === 'boss_van_hai' && Math.sin(this.elapsed * 18) > 0.25) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const lx = m.x + (Math.random() - 0.5) * 90;
      const ly = spriteY - drawH * 0.55 + (Math.random() - 0.5) * 60;
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + (Math.random() - 0.5) * 46, ly + (Math.random() - 0.5) * 40);
      ctx.lineTo(lx + (Math.random() - 0.5) * 60, ly + (Math.random() - 0.5) * 55);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Vẽ Sprite Quái/Boss ở (x, y - z): ưu tiên Atlas 8 hướng (KHÔNG lật gương!) -> fallback bộ 4 khung AAA!
    if (dir8Sheet) {
      ctx.save();
      ctx.globalAlpha = m.alpha ?? 1;
      ctx.translate(m.x, spriteY + 6);
      const mobTilt = m.locoGroup === 'heavy' ? (m.tiltAngle || 0) * 0.45 : (m.tiltAngle || 0);
      ctx.rotate(mobTilt);
      // Atlas đủ 8 hướng -> scaleX luôn = 1 (KHÔNG lật gương), chỉ giữ nhún dọc
      ctx.scale(1, m.scaleY || 1);
      this.drawDir8Frame(ctx, dir8Sheet, m.frameIndex ?? m.spriteFrame ?? 0, m.dir8 || 0, drawH);
      if (m.hitFlash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.75;
        this.drawDir8Frame(ctx, dir8Sheet, m.frameIndex ?? m.spriteFrame ?? 0, m.dir8 || 0, drawH);
      }
      ctx.restore();
    } else if (img) {
      ctx.save();
      ctx.globalAlpha = m.alpha ?? 1;
      ctx.translate(m.x, spriteY + 6);
      ctx.rotate(m.tiltAngle || 0);
      ctx.scale((m.facing || 1) * (m.scaleX || 1), m.scaleY || 1);
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      if (m.hitFlash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.75;
        ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      }
      ctx.restore();
    }

    // 6. Thanh HP + tên quái / Đại Boss bay theo trục Z
    const bw = m.isBoss ? 150 : 70;
    const bx = m.x - bw * 0.5;
    const by = spriteY - drawH - 12;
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
    const isAttacking = p.attackSwingTimer > 0.01;
    const atkDir8Sheet = isAttacking ? this.dir8Sheets[`hero_${this.classId}_atk`] || null : null;
    const dir8Sheet = atkDir8Sheet || this.dir8Sheets[`hero_${this.classId}`] || this.dir8Sheets.hero_swordmage || null;
    const idleImg = this.images.heroesIdle[this.classId] || this.images.heroesIdle.swordmage;
    const runFrames = this.images.heroesRun[this.classId] || [];

    let sprite = idleImg;
    let isRunSheetFrame = false;
    let dir8Col = 0;
    if (isAttacking) {
      // Múa tay chân liên tục qua 4 khung hình khi xuất chiêu!
      dir8Col = p.attackFrame;
      if (runFrames[p.attackFrame]) {
        sprite = runFrames[p.attackFrame];
        isRunSheetFrame = true;
      }
    } else if (p.state === 'jump') {
      dir8Col = 1;
      if (runFrames[1]) {
        sprite = runFrames[1];
        isRunSheetFrame = true;
      }
    } else if (p.flyingMode) {
      dir8Col = 0;
    } else if (p.state === 'run') {
      dir8Col = p.runFrame;
      if (runFrames[p.runFrame]) {
        sprite = runFrames[p.runFrame];
        isRunSheetFrame = true;
      }
    }

    const drawH = atkDir8Sheet ? 178 : dir8Sheet ? 166 : isRunSheetFrame ? 158 : 148;
    const drawW = dir8Sheet ? drawH : sprite ? (sprite.width / Math.max(1, sprite.height)) * drawH : 132;
    const px = p.x + p.attackLungeX;
    const py = p.y + p.attackLungeY;
    const heroY = py - p.z - (p.attackLiftZ || 0);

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

    // 3. Phi Kiếm Cổ Trang Phát Sáng dưới chân khi Ngự Kiếm Phi Hành (xoay mượt 8 hướng!)
    if (p.flyingMode) {
      const ang = p.moveAngle || 0;
      ctx.save();
      ctx.translate(px, heroY + 4);
      ctx.scale(1, 0.58); // Góc nhìn 2.5D chiếu xuống mặt đất
      ctx.rotate(ang);

      // Vầng hào quang kiếm khí dưới thân kiếm
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const auraGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, 64);
      auraGrad.addColorStop(0, 'rgba(34, 211, 238, 0.55)');
      auraGrad.addColorStop(0.55, 'rgba(45, 212, 191, 0.24)');
      auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 64, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dải kiếm khí kéo dài phía đuôi khi bay
      const spdFactor = clamp(Math.hypot(p.vx, p.vy) / 260, 0.35, 1.4);
      const trailLen = 58 + spdFactor * 52;
      const trailGrad = ctx.createLinearGradient(-34, 0, -34 - trailLen, 0);
      trailGrad.addColorStop(0, 'rgba(94, 234, 212, 0.85)');
      trailGrad.addColorStop(0.5, 'rgba(34, 211, 238, 0.4)');
      trailGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.strokeStyle = trailGrad;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-34, 0);
      ctx.lineTo(-34 - trailLen, Math.sin(this.elapsed * 22) * 5);
      ctx.stroke();
      ctx.restore();

      // Lưỡi Phi Kiếm sắc bén (viền xanh ngọc + lõi trắng sáng)
      ctx.fillStyle = '#0ea5e9';
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(64, 0);        // Mũi kiếm nhọn hướng trước
      ctx.lineTo(36, -10);
      ctx.lineTo(-28, -8);
      ctx.lineTo(-28, 8);
      ctx.lineTo(36, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sống kiếm ánh sáng trắng
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(56, 0);
      ctx.lineTo(-26, -3.5);
      ctx.lineTo(-26, 3.5);
      ctx.closePath();
      ctx.fill();

      // Chắn kiếm & Chuôi kiếm Hoàng Kim
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-24, -18);
      ctx.lineTo(-32, -14);
      ctx.lineTo(-32, 14);
      ctx.lineTo(-24, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cán kiếm + Ngọc bội cuối chuôi
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-48, -4.5, 17, 9);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(-51, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. 4 Tàn ảnh mờ màu hệ khi nhảy Khinh Công (giữ đúng góc 8 hướng!)
    const jumpImg = runFrames[1] || idleImg;
    if (p.afterimages.length > 0 && (dir8Sheet || jumpImg)) {
      const aH = dir8Sheet ? 166 : runFrames[1] ? 158 : 148;
      const aW = dir8Sheet ? aH : (jumpImg.width / Math.max(1, jumpImg.height)) * aH;
      for (const ai of p.afterimages) {
        ctx.save();
        ctx.globalAlpha = ai.alpha * 0.55;
        ctx.translate(ai.x, ai.y - ai.z + 6);
        ctx.globalCompositeOperation = 'lighter';
        if (dir8Sheet) {
          this.drawDir8Frame(ctx, dir8Sheet, 1, ai.dir8 ?? p.dir8 ?? 0, aH);
        } else {
          ctx.scale(ai.facing, 1);
          ctx.drawImage(jumpImg, -aW * 0.5, -aH + 2, aW, aH);
        }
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

    // 7. Vẽ Sprite Nhân Vật với cơ chế nhún chạy, nghiêng thân xuất chiêu & vung vũ khí sống động!
    const runBobY = p.state === 'run' && !isAttacking && !p.flyingMode ? Math.abs(Math.sin(p.animTimer * Math.PI)) * 6.5 : 0;
    const runLean = p.state === 'run' && !isAttacking ? clamp(p.vx / (p.flyingMode ? 480 : 260), -0.14, 0.14) : 0;
    const atkProg = isAttacking ? clamp(1 - p.attackSwingTimer / Math.max(0.01, p.attackDuration), 0, 1) : 0;
    // Pha co người lấy đà (0..0.25) -> chồm nghiêng chém mạnh (0.25..0.75) -> thu thế
    const hasRealAtk = Boolean(atkDir8Sheet);
    const atkSkew = isAttacking
      ? (hasRealAtk ? 0 : (atkProg < 0.25 ? -0.24 * (atkProg / 0.25) : Math.sin(((atkProg - 0.25) / 0.75) * Math.PI) * 0.34) * (p.facing || 1))
      : runLean;
    const atkSx = isAttacking
      ? (hasRealAtk ? 1.0 : (atkProg < 0.25 ? 0.92 : 1.0 + Math.sin(((atkProg - 0.25) / 0.75) * Math.PI) * 0.16))
      : 1.0;
    const atkSy = isAttacking
      ? (hasRealAtk ? 1.0 : (atkProg < 0.25 ? 1.07 : 1.0 - Math.sin(((atkProg - 0.25) / 0.75) * Math.PI) * 0.08))
      : p.state === 'idle'
      ? 1.012 + Math.sin(this.elapsed * 3.2) * 0.013
      : 1.0 + (runBobY > 3 ? 0.03 : -0.02);

    if (dir8Sheet) {
      ctx.save();
      ctx.translate(px, heroY + 6 - runBobY);
      if (atkSkew) ctx.transform(1, 0, atkSkew, 1, 0, 0);
      if (p.attackSpin && !hasRealAtk) ctx.rotate(p.attackSpin * 0.65);
      ctx.scale(atkSx, atkSy);
      this.drawDir8Frame(ctx, dir8Sheet, dir8Col, p.dir8 || 0, drawH);
      ctx.restore();
    } else if (sprite) {
      ctx.save();
      ctx.translate(px, heroY + 6 - runBobY);
      ctx.transform(1, 0, atkSkew, 1, 0, 0);
      if (p.attackSpin) ctx.rotate(p.attackSpin * 0.65);
      ctx.scale((p.facing || 1) * atkSx, atkSy);
      ctx.drawImage(sprite, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
    }

    // 7b. Vệt vung vũ khí 2.5D gắn trực tiếp từ tay nhân vật khi đang xuất chiêu!
    if (isAttacking && !hasRealAtk && atkProg > 0.12 && atkProg < 0.92) {
      const swingT = (atkProg - 0.12) / 0.8;
      const accent = BOSS_CLASSES[this.classId]?.accent || '#2dd4bf';
      const weaponLen = p.attackSlot === 'ulti' ? 115 : p.attackSlot === 'skill1' ? 92 : 70;
      const swingDir = p.comboStep === 1 ? -1 : 1;
      const bladeAngle = p.attackAngle + (-1.35 + swingT * 2.7) * swingDir;
      const handX = px + Math.cos(p.attackAngle) * 14;
      const handY = heroY - drawH * 0.48 + Math.sin(p.attackAngle) * 8;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.sin(swingT * Math.PI);
      // Lưỡi vũ khí ánh sáng quét ngang
      ctx.strokeStyle = accent;
      ctx.lineWidth = p.attackSlot === 'ulti' ? 11 : 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(handX + Math.cos(bladeAngle) * weaponLen, handY + Math.sin(bladeAngle) * weaponLen * 0.65);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(handX + Math.cos(bladeAngle) * (weaponLen * 0.92), handY + Math.sin(bladeAngle) * (weaponLen * 0.6));
      ctx.stroke();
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
   * MINI-MAP RADAR PHÓNG TO 2.8x TRÊN ẢNH BẢN ĐỒ VẼ TAY `world_map_tutien.jpg`
   * Trượt mượt theo tọa độ (player.x, player.y) trong vùng lõi [-10000..10000] + Radar sống động!
   */
  renderMiniMap() {
    const ctx = this.miniCtx;
    const cvs = this.miniCanvas;
    if (!ctx || !cvs) return;
    const size = cvs.width;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const r = size * 0.49;

    // Ánh xạ chính xác vùng lõi [-10000..10000, -10000..10000] lên ảnh world_map_tutien.jpg (zoom 2.8x)
    const WORLD_SPAN = CORE_WORLD_RADIUS * 2; // 20000
    const ZOOM = 2.8;
    const mapDrawSize = size * ZOOM;
    const pxPerWorld = mapDrawSize / WORLD_SPAN;

    const pu = (this.player.x + CORE_WORLD_RADIUS) / WORLD_SPAN;
    const pv = (this.player.y + CORE_WORLD_RADIUS) / WORLD_SPAN;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Nền tối sâu cho vùng Vô Tận Hoang Nguyên ngoài 10km
    ctx.fillStyle = '#091b1a';
    ctx.fillRect(0, 0, size, size);

    // Vẽ ảnh Bản Đồ Tiên Giới phóng to 2.8x trượt mượt theo vị trí nhân vật!
    if (this.images.worldMap) {
      const drawX = cx - pu * mapDrawSize;
      const drawY = cy - pv * mapDrawSize;
      ctx.drawImage(this.images.worldMap, drawX, drawY, mapDrawSize, mapDrawSize);
      // Lớp phủ tối cực nhẹ để các chấm Radar nổi bật sắc nét
      ctx.fillStyle = 'rgba(4, 14, 18, 0.16)';
      ctx.fillRect(0, 0, size, size);
    }

    // Vòng quét Radar mờ xoay quanh tâm nhân vật
    const sweepAng = (this.elapsed * 1.4) % (Math.PI * 2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sweepAng);
    const sweepGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
    sweepGrad.addColorStop(0, 'rgba(94, 234, 212, 0.24)');
    sweepGrad.addColorStop(1, 'rgba(45, 212, 191, 0)');
    ctx.fillStyle = sweepGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, -0.45, 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const toMini = (wx, wy) => ({
      x: cx + (wx - this.player.x) * pxPerWorld,
      y: cy + (wy - this.player.y) * pxPerWorld,
    });

    // Bia Truyền Tống (kim cương xanh cyan)
    for (const st of TELEPORT_STELES) {
      const pt = toMini(st.x, st.y);
      if (Math.hypot(pt.x - cx, pt.y - cy) > r + 4) continue;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = this.unlockedSteles.has(st.id) ? '#22d3ee' : '#94a3b8';
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-3.5, -3.5, 7, 7);
      ctx.strokeRect(-3.5, -3.5, 7, 7);
      ctx.restore();
    }

    // Quái vật xung quanh (chấm đỏ nhỏ)
    for (const m of this.mobs) {
      if (m.hp <= 0 || m.isBoss) continue;
      const pt = toMini(m.x, m.y);
      if (Math.hypot(pt.x - cx, pt.y - cy) > r - 2) continue;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6 NPC (chấm vàng sáng viền đen sắc nét)
    for (const npc of this.npcs) {
      const pt = toMini(npc.x, npc.y);
      if (Math.hypot(pt.x - cx, pt.y - cy) > r - 2) continue;
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 4 Đại Boss Dã Ngoại (icon đầu lâu đỏ-vàng nhấp nháy!)
    const bossPulse = 0.72 + Math.sin(this.elapsed * 5.2) * 0.28;
    const nowMs = Date.now();
    for (const bid of ['boss_cuu_vi', 'boss_kiem_ma', 'boss_van_hai', 'boss_huyet_ma']) {
      const b = WORLD_MOB_TYPES[bid];
      if (!b?.spawnPos) continue;
      const live = this.mobs.find((m) => m.typeId === bid && m.hp > 0);
      const bx = live ? live.x : b.spawnPos.x;
      const by = live ? live.y : b.spawnPos.y;
      const pt = toMini(bx, by);
      if (Math.hypot(pt.x - cx, pt.y - cy) > r - 2) continue;
      const alive = (this.bossRespawnAt[bid] || 0) <= nowMs;
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.globalAlpha = alive ? bossPulse : 0.45;
      // Nền đầu lâu đỏ viền vàng
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, -1, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Mắt & hàm đầu lâu
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-2.6, -2.4, 1.8, 1.8);
      ctx.fillRect(0.8, -2.4, 1.8, 1.8);
      ctx.fillRect(-2, 1.2, 4, 1.4);
      ctx.restore();
    }

    // Điểm mục tiêu Nhiệm Vụ / Cờ bản đồ: vòng xanh ngọc đập nhịp + mũi tên ở mép tròn nếu nằm ngoài tầm nhìn!
    const obj = this.getActiveMapObjective();
    if (obj) {
      const pt = toMini(obj.x, obj.y);
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      const dist = Math.hypot(dx, dy);
      const pulse = (this.elapsed * 1.6) % 1;
      if (dist <= r - 7) {
        ctx.save();
        ctx.strokeStyle = `rgba(45, 212, 191, ${(1 - pulse) * 0.95})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4 + pulse * 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#2dd4bf';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        // Mũi tên chỉ hướng xanh ngọc nằm ngay mép tròn radar!
        const ang = Math.atan2(dy, dx);
        const ex = cx + Math.cos(ang) * (r - 9);
        const ey = cy + Math.sin(ang) * (r - 9);
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(ang);
        ctx.fillStyle = '#2dd4bf';
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(6.5, 0);
        ctx.lineTo(-4.5, -4.8);
        ctx.lineTo(-2.2, 0);
        ctx.lineTo(-4.5, 4.8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Nhân vật chính ở tâm: Mũi tên ánh sáng trắng-vàng xoay đúng theo hướng đang chạy!
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.player.moveAngle || 0);
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#fffbeb';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(8.5, 0);
    ctx.lineTo(-5.5, -5.5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-5.5, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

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

