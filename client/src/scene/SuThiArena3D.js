import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadMixamoRig, instantiateMixamoCharacter } from './MixamoAssetManager.js';

const ARENA_RADIUS = 22;
const MOVE_LIMIT_RADIUS = 20.4;
const BOSS_POS = new THREE.Vector3(0, 0, -10);
const BOSS_COLLISION_RADIUS = 4.6;

const CLASS_MOVE_SPEED = {
  cavalry: 10.6,
  catapult: 7.4,
  pyro_archer: 9.6,
};

const CLASS_ATTACK_RANGE = {
  cavalry: 16.5,
  catapult: 34,
  pyro_archer: 30,
};

const CLASS_SPRITE_META = {
  cavalry: { url: '/realms/suthi_cavalry_cutout.png', size: 5.4, yOffset: 2.55, defaultFlip: 1 },
  catapult: { url: '/realms/suthi_catapult_cutout.png', size: 4.8, yOffset: 2.25, defaultFlip: 1 },
  pyro_archer: { url: '/realms/suthi_archer_cutout.png', size: 4.6, yOffset: 2.2, defaultFlip: 1 },
};

const BOSS_SPRITE_URL = '/realms/suthi_boss_cutout.png';
const REALM_BG_URL = '/realms/realm_suthi.png';

const DASH_DURATION_SEC = 0.45;
const DASH_COOLDOWN_SEC = 2.5;
const DASH_SPEED_MULT = 2.55;

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function hash2D(ix, iy, seed = 0) {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Sinh bộ 3 texture PBR 1024x1024 cho mặt sàn đá hắc diện vỡ nứt tự nhiên:
 * - map: các phiến đá basalt có sắc độ sáng-tối riêng biệt + hạt đá tự nhiên
 * - bumpMap: phiến đá nổi gồ ghề, đường nứt lún sâu bắt sáng 3D
 * - emissiveMap: chỉ phát sáng dung nham đỏ-cam tinh tế trong khe nứt mảnh & viền ngoài
 */
function createObsidianFloorTextures() {
  const gridN = 10;
  const vSize = 512;
  const outSize = 1024;

  // Tiền tính tâm Voronoi có độ lệch ngẫu nhiên (3x3 neighbor lookup -> chạy < 15ms)
  const cellPtsX = new Float32Array(gridN * gridN);
  const cellPtsY = new Float32Array(gridN * gridN);
  const cellTone = new Float32Array(gridN * gridN);
  for (let cy = 0; cy < gridN; cy++) {
    for (let cx = 0; cx < gridN; cx++) {
      const idx = cy * gridN + cx;
      cellPtsX[idx] = cx + 0.16 + hash2D(cx, cy, 1) * 0.68;
      cellPtsY[idx] = cy + 0.16 + hash2D(cx, cy, 2) * 0.68;
      cellTone[idx] = hash2D(cx, cy, 3);
    }
  }

  const mapSmall = document.createElement('canvas');
  mapSmall.width = vSize;
  mapSmall.height = vSize;
  const mapCtxS = mapSmall.getContext('2d');
  const mapImg = mapCtxS.createImageData(vSize, vSize);

  const bumpSmall = document.createElement('canvas');
  bumpSmall.width = vSize;
  bumpSmall.height = vSize;
  const bumpCtxS = bumpSmall.getContext('2d');
  const bumpImg = bumpCtxS.createImageData(vSize, vSize);

  const emiSmall = document.createElement('canvas');
  emiSmall.width = vSize;
  emiSmall.height = vSize;
  const emiCtxS = emiSmall.getContext('2d');
  const emiImg = emiCtxS.createImageData(vSize, vSize);

  const mData = mapImg.data;
  const bData = bumpImg.data;
  const eData = emiImg.data;

  for (let y = 0; y < vSize; y++) {
    const gy = (y / vSize) * gridN;
    const icy = Math.floor(gy);
    const ny = (y / vSize) * 2 - 1;

    for (let x = 0; x < vSize; x++) {
      const gx = (x / vSize) * gridN;
      const icx = Math.floor(gx);
      const nx = (x / vSize) * 2 - 1;
      const radial = Math.hypot(nx, ny);

      let d1 = 999;
      let d2 = 999;
      let bestTone = 0.5;

      for (let oy = -1; oy <= 1; oy++) {
        const ncy = (icy + oy + gridN) % gridN;
        for (let ox = -1; ox <= 1; ox++) {
          const ncx = (icx + ox + gridN) % gridN;
          const idx = ncy * gridN + ncx;
          let px = cellPtsX[idx];
          let py = cellPtsY[idx];
          if (icy + oy < 0) py -= gridN;
          else if (icy + oy >= gridN) py += gridN;
          if (icx + ox < 0) px -= gridN;
          else if (icx + ox >= gridN) px += gridN;

          const dx = gx - px;
          const dy = gy - py;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            bestTone = cellTone[idx];
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }

      // Khoảng cách tới đường nứt giữa 2 phiến đá
      const edgeDist = d2 - d1;
      const grain = (hash2D(x * 0.45, y * 0.45, 9) - 0.5) * 18;
      const pIdx = (y * vSize + x) * 4;

      // Vết nứt mảnh tự nhiên có dung nham rỉ bên dưới
      const crackWidth = 0.048 + (radial > 0.78 ? (radial - 0.78) * 0.14 : 0);
      const isCrack = edgeDist < crackWidth;
      const crackHot = isCrack ? Math.pow(1 - edgeDist / crackWidth, 1.65) : 0;

      // Sắc độ đá hắc diện: xám tro đậm có chiều sâu từng viên (không đen kịt bệt màu)
      const baseStone = 46 + bestTone * 34 + grain - (radial * 10);
      const bevelBoost = Math.min(1, edgeDist / 0.14) * 14;
      const stoneR = Math.max(18, Math.min(110, baseStone + bevelBoost + 6));
      const stoneG = Math.max(16, Math.min(98, baseStone * 0.9 + bevelBoost));
      const stoneB = Math.max(18, Math.min(104, baseStone * 0.92 + bevelBoost));

      if (isCrack) {
        mData[pIdx] = Math.min(255, stoneR * (1 - crackHot) + 235 * crackHot);
        mData[pIdx + 1] = Math.min(255, stoneG * (1 - crackHot) + 88 * crackHot);
        mData[pIdx + 2] = Math.min(255, stoneB * (1 - crackHot) + 24 * crackHot);
      } else {
        mData[pIdx] = stoneR;
        mData[pIdx + 1] = stoneG;
        mData[pIdx + 2] = stoneB;
      }
      mData[pIdx + 3] = 255;

      // Bump map: mặt đá cao (170..235), khe nứt lún sâu (10..55)
      const bumpVal = isCrack
        ? Math.max(8, Math.min(80, 65 * (1 - crackHot)))
        : Math.max(120, Math.min(248, 162 + bestTone * 45 + bevelBoost * 1.4 + grain * 0.9));
      bData[pIdx] = bumpVal;
      bData[pIdx + 1] = bumpVal;
      bData[pIdx + 2] = bumpVal;
      bData[pIdx + 3] = 255;

      // Emissive map: CHỈ phát sáng trong khe nứt dung nham & sát mép rìa sân
      const rimGlow = radial > 0.92 ? Math.min(1, (radial - 0.92) / 0.08) * 0.85 : 0;
      const lavaPulse = Math.max(crackHot * (0.45 + bestTone * 0.55), rimGlow);
      eData[pIdx] = Math.min(255, Math.floor(lavaPulse * 255));
      eData[pIdx + 1] = Math.min(255, Math.floor(Math.pow(lavaPulse, 1.5) * 145));
      eData[pIdx + 2] = Math.min(255, Math.floor(Math.pow(lavaPulse, 2.5) * 42));
      eData[pIdx + 3] = 255;
    }
  }

  mapCtxS.putImageData(mapImg, 0, 0);
  bumpCtxS.putImageData(bumpImg, 0, 0);
  emiCtxS.putImageData(emiImg, 0, 0);

  // Phóng lên 1024x1024 + chạm khắc vòng cổ ngữ mờ trên sàn đá
  const finalize1024 = (srcCanvas, isSRGB, addRunes = false) => {
    const c = document.createElement('canvas');
    c.width = outSize;
    c.height = outSize;
    const ctx = c.getContext('2d');
    ctx.drawImage(srcCanvas, 0, 0, outSize, outSize);

    if (addRunes) {
      ctx.save();
      ctx.translate(outSize / 2, outSize / 2);
      ctx.strokeStyle = isSRGB ? 'rgba(255, 160, 90, 0.14)' : 'rgba(255, 110, 35, 0.35)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, 320, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([8, 16]);
      ctx.beginPath();
      ctx.arc(0, 0, 445, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(c);
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };

  return {
    map: finalize1024(mapSmall, true, true),
    bumpMap: finalize1024(bumpSmall, false, false),
    emissiveMap: finalize1024(emiSmall, true, true),
  };
}

/**
 * Biển dung nham 2 lớp (dòng nham thạch nóng rực + lớp vỏ đá đen nổi trôi chậm).
 */
function createLavaSeaTextures() {
  const size = 512;

  // Lớp dưới: Dòng dung nham đỏ-cam-vàng chảy uốn lượn
  const baseC = document.createElement('canvas');
  baseC.width = size;
  baseC.height = size;
  const bCtx = baseC.getContext('2d');
  bCtx.fillStyle = '#5c1104';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 36; i++) {
    const y0 = (i / 36) * size;
    const grad = bCtx.createLinearGradient(0, y0 - 18, 0, y0 + 18);
    grad.addColorStop(0, 'rgba(120, 20, 5, 0)');
    grad.addColorStop(0.45, i % 3 === 0 ? 'rgba(254, 240, 138, 0.78)' : 'rgba(249, 115, 22, 0.72)');
    grad.addColorStop(0.7, 'rgba(220, 38, 38, 0.65)');
    grad.addColorStop(1, 'rgba(92, 17, 4, 0)');
    bCtx.fillStyle = grad;
    bCtx.beginPath();
    bCtx.moveTo(0, y0);
    for (let x = 0; x <= size; x += 32) {
      const wave = Math.sin((x / size) * Math.PI * 4 + i * 0.9) * 14;
      bCtx.lineTo(x, y0 + wave);
    }
    bCtx.lineTo(size, y0 + 26);
    bCtx.lineTo(0, y0 + 26);
    bCtx.closePath();
    bCtx.fill();
  }

  const baseMap = new THREE.CanvasTexture(baseC);
  baseMap.wrapS = THREE.RepeatWrapping;
  baseMap.wrapT = THREE.RepeatWrapping;
  baseMap.repeat.set(7, 7);
  baseMap.colorSpace = THREE.SRGBColorSpace;

  // Lớp trên: Các mảng vỏ đá đen nguội nổi trên mặt nham thạch, chừa khe hở để dung nham rực sáng xuyên qua
  const crustC = document.createElement('canvas');
  crustC.width = size;
  crustC.height = size;
  const cCtx = crustC.getContext('2d');
  cCtx.clearRect(0, 0, size, size);

  for (let i = 0; i < 85; i++) {
    const cx = hash2D(i, 1, 7) * size;
    const cy = hash2D(i, 2, 7) * size;
    const rx = 20 + hash2D(i, 3, 7) * 44;
    const ry = 12 + hash2D(i, 4, 7) * 26;
    const rot = hash2D(i, 5, 7) * Math.PI;

    // Vẽ wrap quanh mép để tile mượt không bị vệt cắt
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -80 || px > size + 80 || py < -80 || py > size + 80) continue;
        cCtx.save();
        cCtx.translate(px, py);
        cCtx.rotate(rot);
        cCtx.fillStyle = i % 2 === 0 ? 'rgba(24, 12, 10, 0.88)' : 'rgba(38, 18, 14, 0.82)';
        cCtx.strokeStyle = 'rgba(249, 115, 22, 0.35)';
        cCtx.lineWidth = 2;
        cCtx.beginPath();
        const sides = 6;
        for (let s = 0; s < sides; s++) {
          const a = (s / sides) * Math.PI * 2;
          const jitter = 0.78 + hash2D(i, s, 11) * 0.36;
          const vx = Math.cos(a) * rx * jitter;
          const vy = Math.sin(a) * ry * jitter;
          if (s === 0) cCtx.moveTo(vx, vy);
          else cCtx.lineTo(vx, vy);
        }
        cCtx.closePath();
        cCtx.fill();
        cCtx.stroke();
        cCtx.restore();
      }
    }
  }

  const crustMap = new THREE.CanvasTexture(crustC);
  crustMap.wrapS = THREE.RepeatWrapping;
  crustMap.wrapT = THREE.RepeatWrapping;
  crustMap.repeat.set(6, 6);
  crustMap.colorSpace = THREE.SRGBColorSpace;

  return { baseMap, crustMap };
}

/**
 * Bầu trời gradient núi lửa sâu hút (đỉnh trời khói tối -> chân trời đỏ rực nham thạch).
 */
function createVolcanicSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, '#090305');
  g.addColorStop(0.28, '#1a0709');
  g.addColorStop(0.46, '#431209');
  g.addColorStop(0.54, '#8c280b');
  g.addColorStop(0.60, '#3a0e07');
  g.addColorStop(1.0, '#120404');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sinh texture vòng hào quang trong suốt (Additive Glow) có viền sáng sắc nét & hoa văn rune cổ,
 * thay thế hoàn toàn các vòng RingGeometry đặc đục.
 */
function createGlowRingTexture(colorHex = '#fde047', variant = 'rune') {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  if (variant === 'aoe_fill') {
    // Vùng AoE bán trong suốt: tâm mờ nhẹ + quầng năng lượng dày dần về viền ngoài
    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 122);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.14)`);
    grad.addColorStop(0.72, `rgba(${r}, ${g}, ${b}, 0.38)`);
    grad.addColorStop(0.92, `rgba(${r}, ${g}, ${b}, 0.85)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 122, 0, Math.PI * 2);
    ctx.fill();

    // Đường quét năng lượng đồng tâm bên trong
    ctx.strokeStyle = `rgba(255, 255, 255, 0.55)`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 114, 0, Math.PI * 2);
    ctx.stroke();
  } else if (variant === 'soft_aura') {
    // Quầng dung nham / hào quang mềm dưới chân Boss
    const grad = ctx.createRadialGradient(cx, cy, 16, cx, cy, 124);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.55)`);
    grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.25)`);
    grad.addColorStop(0.84, `rgba(${r}, ${g}, ${b}, 0.45)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 'rune' hoặc 'outer': Viền sáng mảnh sắc nét + quầng sáng tan mượt + họa tiết ma pháp nhẹ
    const halo = ctx.createRadialGradient(cx, cy, 82, cx, cy, 124);
    halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    halo.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.24)`);
    halo.addColorStop(0.76, `rgba(${r}, ${g}, ${b}, 0.88)`);
    halo.addColorStop(0.88, `rgba(255, 255, 255, 0.95)`);
    halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();

    // Vòng nét đứt rune xoay tinh tế phía trong
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.78)`;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, 96, 0, Math.PI * 2);
    ctx.stroke();

    // 8 dấu ấn hình thoi quanh vòng tròn ma pháp
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(106, 0);
      ctx.lineTo(100, -4);
      ctx.lineTo(94, 0);
      ctx.lineTo(100, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Texture vệt chém ánh sáng hình lưỡi liềm (Slash Arc) cho Hiệp Sĩ khi vung kiếm / tung Tuyệt Kỹ.
 */
function createSlashArcTexture(colorHex = '#fde047') {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  ctx.save();
  ctx.translate(cx, cy);
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    ctx.arc(0, 0, 98 - pass * 7, -Math.PI * 0.42, Math.PI * 0.42, false);
    ctx.arc(0, 0, 62 + pass * 4, Math.PI * 0.42, -Math.PI * 0.42, true);
    ctx.closePath();
    const grad = ctx.createRadialGradient(0, 0, 56, 0, 0, 106);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
    grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${pass === 0 ? 0.42 : 0.72})`);
    grad.addColorStop(0.88, `rgba(255, 255, 255, ${pass === 2 ? 0.95 : 0.5})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = grad;
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Hạt phát sáng mềm hình tròn (dùng cho ngọn lửa đuốc, tàn lửa & hạt nổ trúng Boss).
 */
function createSoftGlowDotTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.35, 'rgba(255, 210, 120, 0.85)');
  g.addColorStop(0.7, 'rgba(255, 100, 20, 0.32)');
  g.addColorStop(1, 'rgba(255, 50, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.68)');
  g.addColorStop(0.65, 'rgba(0, 0, 0, 0.28)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function createNameplateSprite(label, isSelf = false) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');

  ctx.fillStyle = isSelf ? 'rgba(120, 53, 15, 0.9)' : 'rgba(12, 10, 18, 0.82)';
  ctx.strokeStyle = isSelf ? '#fde047' : 'rgba(251, 146, 60, 0.78)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 14);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 24px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isSelf ? '#fef08a' : '#ffedd5';
  const txt = isSelf ? `★ BẠN • ${label}` : label;
  ctx.fillText(txt.slice(0, 18), 128, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(4.1, 1.02, 1);
  return sp;
}

/**
 * Xe Pháo Đá Công Thành 3D sắc nét (gỗ + thép ánh kim + 4 bánh quay + cần ném đá dung nham).
 */
function createCatapult3DMesh() {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.78, metalness: 0.12 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x525866, roughness: 0.42, metalness: 0.76 });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x4b2217,
    emissive: 0xff5a1f,
    emissiveIntensity: 1.15,
    roughness: 0.55,
  });

  const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 2.3), woodMat);
  frameL.position.set(-0.75, 0.65, 0);
  frameL.castShadow = true;
  group.add(frameL);

  const frameR = frameL.clone();
  frameR.position.x = 0.75;
  group.add(frameR);

  const crossF = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.24, 0.26), woodMat);
  crossF.position.set(0, 0.65, 0.95);
  group.add(crossF);

  const crossB = crossF.clone();
  crossB.position.z = -0.95;
  group.add(crossB);

  const uprightL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.24), woodMat);
  uprightL.position.set(-0.7, 1.35, 0.35);
  group.add(uprightL);

  const uprightR = uprightL.clone();
  uprightR.position.x = 0.7;
  group.add(uprightR);

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 0.24), ironMat);
  topBar.position.set(0, 1.95, 0.35);
  group.add(topBar);

  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.2, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelCoords = [
    [-0.95, 0.52, 0.75],
    [0.95, 0.52, 0.75],
    [-0.95, 0.52, -0.75],
    [0.95, 0.52, -0.75],
  ];
  for (const [wx, wy, wz] of wheelCoords) {
    const w = new THREE.Mesh(wheelGeo, ironMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  const armPivot = new THREE.Group();
  armPivot.position.set(0, 0.95, -0.35);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 2.35), woodMat);
  beam.position.set(0, 0.45, -0.55);
  beam.rotation.x = -0.45;
  armPivot.add(beam);

  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.26, 0.32, 10), ironMat);
  cup.position.set(0, 0.95, -1.55);
  armPivot.add(cup);

  const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), rockMat);
  boulder.position.set(0, 1.18, -1.55);
  armPivot.add(boulder);

  group.add(armPivot);
  return { group, wheels, armPivot, boulder };
}

export class SuThiArena3D {
  constructor(containerEl, callbacks = {}) {
    this.containerEl = containerEl;
    this.callbacks = callbacks;
    this.disposed = false;
    this.rafId = null;

    this.myPlayerId = callbacks.myPlayerId || null;
    this.myDisplayName = callbacks.myDisplayName || 'Chiến Binh';
    this.myClassId = callbacks.initialClassId || 'cavalry';

    this.local = {
      x: 0,
      z: 10,
      rotY: Math.PI,
      facingSign: 1,
      dashTimeLeft: 0,
      dashCooldownLeft: 0,
      dashDirX: 0,
      dashDirZ: -1,
      stunTimeLeft: 0,
      attackAnimLeft: 0,
      moving: false,
      lastNetSyncMs: 0,
    };

    this.keys = new Set();
    this.joyVec = { x: 0, z: 0 };
    this.cameraShake = 0;

    this.bossState = {
      status: 'active',
      isBroken: false,
      isServerBuffed: false,
      hitFlashLeft: 0,
      slamAnimLeft: 0,
      telegraphActive: false,
      lastSwipeMs: 0,
      deathCollapseProgress: 0,
      isDying: false,
    };

    this.mixamoRigs = {
      boss: null,
      knight: null,
      archer: null,
    };

    this.textureLoader = new THREE.TextureLoader();
    this.sharedTextures = new Map();
    this.shadowTex = createSoftShadowTexture();
    this.softGlowDotTex = createSoftGlowDotTexture();
    this.ringTex = {
      selfFoot: createGlowRingTexture('#fde047', 'rune'),
      allyFoot: createGlowRingTexture('#38bdf8', 'rune'),
      buff: createGlowRingTexture('#34d399', 'rune'),
      bossLava: createGlowRingTexture('#ff5a1f', 'soft_aura'),
      bossStagger: createGlowRingTexture('#fbbf24', 'rune'),
      aoeOuter: createGlowRingTexture('#ef4444', 'rune'),
      aoeFill: createGlowRingTexture('#ef4444', 'aoe_fill'),
      safeZone: createGlowRingTexture('#10b981', 'aoe_fill'),
      shockGold: createGlowRingTexture('#fde047', 'rune'),
      shockOrange: createGlowRingTexture('#f97316', 'rune'),
      shockRed: createGlowRingTexture('#ef4444', 'rune'),
      shockCyan: createGlowRingTexture('#38bdf8', 'rune'),
      shockEmerald: createGlowRingTexture('#34d399', 'rune'),
      slashNormal: createSlashArcTexture('#fbbf24'),
      slashUlt: createSlashArcTexture('#ff5a1f'),
    };
    this.tempVec3 = new THREE.Vector3();

    this.remotePlayers = new Map();
    this.activeProjectiles = [];
    this.activeVfx = [];
    this.activeParticles = [];
    this.activeAoeMeshes = [];
    this.bossChests = [];
    this.brazierLights = [];
    this.brazierFires = [];

    this.clock = new THREE.Clock();
    this.initThree();
    this.buildVolcanicArena();
    this.boss = this.createMagmaBossHD2D();
    this.scene.add(this.boss.root);

    this.buildLocalUnit(this.myClassId);
    this.bindInputs();
    this.startLoop();

    this.loadMixamoRigsAsync();
  }

  async loadMixamoRigsAsync() {
    this.callbacks.onMixamoStatus?.('loading', '⏳ Đang nạp nhân vật 3D Mixamo...');
    try {
      const [bossRig, knightRig, archerRig] = await Promise.all([
        loadMixamoRig('boss'),
        loadMixamoRig('knight'),
        loadMixamoRig('archer'),
      ]);
      if (this.disposed) return;

      this.mixamoRigs.boss = bossRig;
      this.mixamoRigs.knight = knightRig;
      this.mixamoRigs.archer = archerRig || knightRig;

      let loadedCount = 0;
      if (bossRig) {
        this.attachMixamoBoss(bossRig);
        loadedCount++;
      }
      if (knightRig || archerRig) {
        if (this.localUnit) this.attachMixamoToUnit(this.localUnit);
        for (const entry of this.remotePlayers.values()) {
          this.attachMixamoToUnit(entry.unit);
        }
        loadedCount++;
      }

      if (loadedCount > 0) {
        this.callbacks.onMixamoStatus?.('ready', '✨ Đã kích hoạt nhân vật 3D Mixamo!');
      } else {
        this.callbacks.onMixamoStatus?.('fallback', '');
      }
    } catch (err) {
      console.warn('[SuThiArena3D] Lỗi tải Mixamo FBX, giữ nguyên mô hình dự phòng:', err);
      if (!this.disposed) {
        this.callbacks.onMixamoStatus?.('fallback', '');
      }
    }
  }

  getCachedTexture(url) {
    if (this.sharedTextures.has(url)) return this.sharedTextures.get(url);
    const tex = this.textureLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, this.renderer?.capabilities?.getMaxAnisotropy?.() || 1);
    this.sharedTextures.set(url, tex);
    return tex;
  }

  getShockwaveTex(colorHex) {
    if (colorHex === 0xfde047) return this.ringTex.shockGold;
    if (colorHex === 0xef4444) return this.ringTex.shockRed;
    if (colorHex === 0x38bdf8) return this.ringTex.shockCyan;
    if (colorHex === 0x34d399) return this.ringTex.shockEmerald;
    return this.ringTex.shockOrange;
  }

  initThree() {
    const w = Math.max(320, this.containerEl.clientWidth || window.innerWidth);
    const h = Math.max(280, this.containerEl.clientHeight || window.innerHeight - 56);
    this.isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'st-3d-canvas';
    this.containerEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a0906);
    this.scene.fog = new THREE.FogExp2(0x1a0906, 0.015);

    // PMREM + RoomEnvironment giúp giáp kim loại Hiệp Sĩ & da đá Boss phản chiếu sáng rõ khối tức thì!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.72;
    roomEnv.dispose();
    pmrem.dispose();

    // Camera ARPG điện ảnh góc thấp ~32 độ nhìn rõ mặt Boss & dáng chém tiền cảnh
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.25, 220);
    this.camera.position.set(0, 12.2, 26.5);
    this.cameraTarget = new THREE.Vector3(0, 2.8, -3.5);

    // ===== HỆ THỐNG ĐÈN STUDIO 4 NGUỒN =====
    // 1. HemisphereLight xóa toàn bộ vùng bóng tối chết
    this.scene.add(new THREE.HemisphereLight(0xffd8b0, 0x6b1d0c, 1.1));

    // 2. Key Light chính chiếu chếch từ phía trước-trên xuống mặt Boss & nhân vật + đổ bóng mềm
    const keyLight = new THREE.DirectionalLight(0xfff0dd, 2.2);
    keyLight.position.set(14, 24, 22);
    keyLight.castShadow = true;
    const shadowRes = this.isMobile ? 1024 : 2048;
    keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 80;
    keyLight.shadow.camera.left = -25;
    keyLight.shadow.camera.right = 25;
    keyLight.shadow.camera.top = 25;
    keyLight.shadow.camera.bottom = -25;
    keyLight.shadow.bias = -0.0008;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    // 3. Rim Light mạnh màu cam lửa phía sau lưng Boss để tạo viền sáng tách Boss khỏi nền tối
    const rimDirLight = new THREE.DirectionalLight(0xff6a00, 2.6);
    rimDirLight.position.set(-6, 11, -26);
    this.scene.add(rimDirLight);

    this.bossGlowLight = new THREE.PointLight(0xff5a00, 6.2, 36, 1.5);
    this.bossGlowLight.position.set(0, 7.2, -13.2);
    this.scene.add(this.bossGlowLight);

    // 4. Hero Spotlight mềm màu vàng trắng đi theo nhân vật người chơi (y: 4)
    this.heroLight = new THREE.PointLight(0xfff3d6, 3.6, 18, 1.4);
    this.heroLight.position.set(this.local.x, 4.2, this.local.z + 1.4);
    this.scene.add(this.heroLight);
  }

  buildVolcanicArena() {
    // 0. Vòm trời núi lửa gradient tối-đỏ rực ở chân trời
    this.skyTex = createVolcanicSkyTexture();
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(125, 24, 16),
      new THREE.MeshBasicMaterial({ map: this.skyTex, side: THREE.BackSide, fog: false })
    );
    this.scene.add(skyDome);

    // Phông nền núi lửa 3D uốn cong hòa vào sương mù phía xa
    const bgTex = this.getCachedTexture(REALM_BG_URL);
    const backdrop = new THREE.Mesh(
      new THREE.CylinderGeometry(64, 64, 42, 32, 1, true, Math.PI * 0.56, Math.PI * 0.88),
      new THREE.MeshBasicMaterial({ map: bgTex, side: THREE.BackSide, transparent: true, opacity: 0.72 })
    );
    backdrop.position.set(0, 14.5, -4);
    this.scene.add(backdrop);

    // 1. Sàn đá hắc diện 1024x1024 với bumpMap nổi khối & emissiveMap khe dung nham tự nhiên
    const floorTexSet = createObsidianFloorTextures();
    this.floorTextures = floorTexSet;
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTexSet.map,
      bumpMap: floorTexSet.bumpMap,
      bumpScale: 0.35,
      emissive: new THREE.Color(0xff5214),
      emissiveMap: floorTexSet.emissiveMap,
      emissiveIntensity: 1.35,
      roughness: 0.78,
      metalness: 0.16,
    });
    const floorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 1.4, 1.6, 56),
      floorMat
    );
    floorMesh.position.y = -0.8;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    // Gờ đá vát cạnh quanh đấu trường + ánh lửa mềm hắt lên mép sàn
    const stoneRimMat = new THREE.MeshStandardMaterial({ color: 0x3b2622, roughness: 0.82, metalness: 0.2 });
    const stoneRim = new THREE.Mesh(new THREE.TorusGeometry(ARENA_RADIUS + 0.15, 0.42, 10, 64), stoneRimMat);
    stoneRim.rotation.x = Math.PI / 2;
    stoneRim.position.y = -0.06;
    stoneRim.receiveShadow = true;
    this.scene.add(stoneRim);

    // 2. Biển dung nham 2 lớp (dòng nham thạch nóng rực + lớp vỏ đá đen trôi chậm)
    const lavaSet = createLavaSeaTextures();
    this.lavaTex = lavaSet.baseMap;
    this.lavaCrustTex = lavaSet.crustMap;

    const lavaBase = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180),
      new THREE.MeshBasicMaterial({ map: this.lavaTex })
    );
    lavaBase.rotation.x = -Math.PI / 2;
    lavaBase.position.y = -1.6;
    this.scene.add(lavaBase);

    const lavaCrust = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 180),
      new THREE.MeshBasicMaterial({
        map: this.lavaCrustTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    lavaCrust.rotation.x = -Math.PI / 2;
    lavaCrust.position.y = -1.48;
    this.scene.add(lavaCrust);

    // 3. 8 Trụ Đá Cổ & Chậu Lửa Đuốc chạm khối + ngọn lửa hạt bập bùng + ánh cam hắt lên sàn
    const carvedStoneMat = new THREE.MeshStandardMaterial({
      color: 0x453531,
      roughness: 0.85,
      metalness: 0.14,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x2a2426,
      roughness: 0.48,
      metalness: 0.72,
    });
    const emberCoreMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a });

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(ang) * (ARENA_RADIUS + 0.75);
      const pz = Math.sin(ang) * (ARENA_RADIUS + 0.75);

      const pillarGroup = new THREE.Group();
      pillarGroup.position.set(px, 0, pz);

      // Đế bát giác bậc thang
      const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.38, 0.75, 8), carvedStoneMat);
      basePlinth.position.y = 0.375;
      basePlinth.castShadow = true;
      basePlinth.receiveShadow = true;
      pillarGroup.add(basePlinth);

      // Thân trụ đá cổ chạm khía
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.86, 3.1, 8), carvedStoneMat);
      shaft.position.y = 2.25;
      shaft.castShadow = true;
      pillarGroup.add(shaft);

      // Đầu trụ loe rộng đỡ chậu lửa
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 0.75, 0.55, 8), carvedStoneMat);
      cap.position.y = 4.05;
      pillarGroup.add(cap);

      // Chậu lửa sắt rèn
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.62, 0.65, 10), darkIronMat);
      bowl.position.y = 4.55;
      pillarGroup.add(bowl);

      // Than hồng cháy bên trong chậu
      const coals = new THREE.Mesh(new THREE.SphereGeometry(0.76, 10, 8), emberCoreMat);
      coals.scale.set(1, 0.42, 1);
      coals.position.y = 4.78;
      pillarGroup.add(coals);

      // Ngọn lửa hạt (Points) bốc lên bập bùng từ chậu đuốc
      const pCount = this.isMobile ? 12 : 22;
      const pPos = new Float32Array(pCount * 3);
      const pSeed = new Float32Array(pCount);
      for (let k = 0; k < pCount; k++) {
        pSeed[k] = Math.random();
        pPos[k * 3] = (Math.random() - 0.5) * 0.7;
        pPos[k * 3 + 1] = 4.9 + Math.random() * 2.1;
        pPos[k * 3 + 2] = (Math.random() - 0.5) * 0.7;
      }
      const fireGeo = new THREE.BufferGeometry();
      fireGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      const firePoints = new THREE.Points(
        fireGeo,
        new THREE.PointsMaterial({
          map: this.softGlowDotTex,
          color: 0xffa933,
          size: 1.45,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      pillarGroup.add(firePoints);
      this.brazierFires.push({ points: firePoints, seeds: pSeed, phase: i * 1.3 });

      // 4 đèn lửa ấm chia đều quanh đấu trường (giữ 60FPS mượt mà vẫn hắt ánh cam đẹp lên mặt đá)
      if (i % 2 === 0) {
        const bLight = new THREE.PointLight(0xff7722, 3.2, 22, 1.6);
        bLight.position.set(px * 0.92, 5.4, pz * 0.92);
        this.scene.add(bLight);
        this.brazierLights.push({ light: bLight, phase: i * 1.7 });
      }

      this.scene.add(pillarGroup);
    }

    // 4. Hạt tàn lửa môi trường bay chậm khắp không gian núi lửa
    const count = this.isMobile ? 95 : 190;
    const pos = new Float32Array(count * 3);
    this.emberSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 29;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 18;
      pos[i * 3 + 2] = Math.sin(a) * r;
      this.emberSpeeds[i] = 1.0 + Math.random() * 2.1;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.embers = new THREE.Points(
      emberGeo,
      new THREE.PointsMaterial({
        map: this.softGlowDotTex,
        color: 0xfb923c,
        size: 0.48,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.embers);
  }

  /**
   * Ma Vương Dung Nham: khởi tạo ngay lập tức với bản HD-2D dự phòng và tự gắn Mixamo 3D
   * kèm mắt đỏ phát sáng, hào quang dung nham Additive và vòng rune Vỡ Giáp trong suốt.
   */
  createMagmaBossHD2D() {
    const root = new THREE.Group();
    root.position.copy(BOSS_POS);

    // Bóng mềm tiếp đất
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(13.5, 9.2),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    root.add(shadow);

    // Hào quang dung nham mềm phát sáng dưới chân Boss (Additive, không che mặt sàn)
    const basePool = new THREE.Mesh(
      new THREE.PlaneGeometry(13.2, 13.2),
      new THREE.MeshBasicMaterial({
        map: this.ringTex.bossLava,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    basePool.rotation.x = -Math.PI / 2;
    basePool.position.y = 0.07;
    root.add(basePool);

    // Vòng Rune VỠ GIÁP trong suốt phát sáng vàng cam (thay hoàn toàn vòng đặc đục cũ!)
    const staggerRing = new THREE.Mesh(
      new THREE.PlaneGeometry(14.4, 14.4),
      new THREE.MeshBasicMaterial({
        map: this.ringTex.bossStagger,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    staggerRing.rotation.x = -Math.PI / 2;
    staggerRing.position.y = 0.12;
    staggerRing.visible = false;
    root.add(staggerRing);

    // Tấm HD-2D dự phòng (ẩn ngay khi Mixamo 3D tải xong)
    const bossTex = this.getCachedTexture(BOSS_SPRITE_URL);
    const bossMat = new THREE.MeshBasicMaterial({
      map: bossTex,
      transparent: true,
      alphaTest: 0.05,
      side: THREE.DoubleSide,
      color: new THREE.Color(0xffffff),
    });
    const spritePivot = new THREE.Group();
    const spriteMesh = new THREE.Mesh(new THREE.PlaneGeometry(16.2, 16.2), bossMat);
    spriteMesh.position.y = 7.45;
    spritePivot.add(spriteMesh);
    root.add(spritePivot);

    // Khung chứa mô hình Mixamo 3D
    const modelHolder = new THREE.Group();
    root.add(modelHolder);

    // Đôi mắt đỏ rực bám theo xương Đầu (Head bone) của Boss 3D
    const eyeGroup = new THREE.Group();
    const eyeMat = new THREE.SpriteMaterial({
      map: this.softGlowDotTex,
      color: 0xff2200,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const leftEye = new THREE.Sprite(eyeMat);
    leftEye.scale.set(0.75, 0.55, 1);
    leftEye.position.set(-0.34, 0.15, 0.62);
    const rightEye = new THREE.Sprite(eyeMat);
    rightEye.scale.set(0.75, 0.55, 1);
    rightEye.position.set(0.34, 0.15, 0.62);
    eyeGroup.add(leftEye, rightEye);
    eyeGroup.visible = false;
    root.add(eyeGroup);

    // Quả cầu lửa 3D tụ phía trên khi Boss gồng chiêu AoE
    const chargeOrb = new THREE.Mesh(
      new THREE.SphereGeometry(1.65, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    chargeOrb.position.set(0, 10.8, 1.8);
    chargeOrb.visible = false;
    root.add(chargeOrb);

    return {
      root,
      spritePivot,
      spriteMesh,
      bossMat,
      modelHolder,
      eyeGroup,
      mixamo: null,
      basePool,
      staggerRing,
      chargeOrb,
    };
  }

  attachMixamoBoss(rigData) {
    if (!this.boss || !rigData || this.disposed) return;
    if (this.boss.mixamo) {
      this.disposeMixamoInstance(this.boss.mixamo);
      this.boss.modelHolder.clear();
      this.boss.mixamo = null;
    }

    const inst = instantiateMixamoCharacter(rigData);
    if (!inst) return;
    this.boss.mixamo = inst;
    this.boss.modelHolder.add(inst.modelRoot);
    this.boss.spritePivot.visible = false;
    this.boss.eyeGroup.visible = true;
    this.boss.chargeOrb.position.set(0, 10.6, 1.8);
  }

  /**
   * Tạo đơn vị người chơi với vòng định vị & buff Additive Glow trong suốt cực tinh tế.
   */
  createUnitHD2D(classId, displayName = 'Chiến Binh', isSelf = false) {
    const meta = CLASS_SPRITE_META[classId] || CLASS_SPRITE_META.cavalry;
    const root = new THREE.Group();

    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 2.5),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    root.add(shadow);

    // Vòng định vị Additive mảnh sáng tinh tế dưới chân người chơi
    const footRing = new THREE.Mesh(
      new THREE.PlaneGeometry(3.5, 3.5),
      new THREE.MeshBasicMaterial({
        map: isSelf ? this.ringTex.selfFoot : this.ringTex.allyFoot,
        transparent: true,
        opacity: isSelf ? 0.85 : 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.07;
    root.add(footRing);

    // Vòng Buff +20% ST (Additive xanh ngọc trong suốt)
    const buffRing = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 4.6),
      new THREE.MeshBasicMaterial({
        map: this.ringTex.buff,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    buffRing.rotation.x = -Math.PI / 2;
    buffRing.position.y = 0.1;
    buffRing.visible = false;
    root.add(buffRing);

    const stunGroup = new THREE.Group();
    stunGroup.position.y = meta.size + 0.25;
    stunGroup.visible = false;
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    for (let i = 0; i < 3; i++) {
      const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), starMat);
      const a = (i / 3) * Math.PI * 2;
      st.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95);
      stunGroup.add(st);
    }
    root.add(stunGroup);

    const tex = this.getCachedTexture(meta.url);
    const spriteMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.05,
      side: THREE.DoubleSide,
      color: new THREE.Color(0xffffff),
    });
    const spritePivot = new THREE.Group();
    const spriteMesh = new THREE.Mesh(new THREE.PlaneGeometry(meta.size, meta.size), spriteMat);
    spriteMesh.position.y = meta.yOffset;
    spritePivot.add(spriteMesh);
    root.add(spritePivot);

    const modelHolder = new THREE.Group();
    root.add(modelHolder);

    const nameplate = createNameplateSprite(displayName, isSelf);
    nameplate.position.set(0, meta.size + 0.55, 0);
    root.add(nameplate);

    const unit = {
      root,
      spritePivot,
      spriteMesh,
      spriteMat,
      modelHolder,
      mixamo: null,
      catapultRig: null,
      footRing,
      buffRing,
      stunGroup,
      nameplate,
      classId,
      meta,
      facingSign: meta.defaultFlip,
      currentRotY: Math.PI,
    };

    this.attachMixamoToUnit(unit);
    return unit;
  }

  attachMixamoToUnit(unit) {
    if (!unit || this.disposed) return;
    const classId = unit.classId || 'cavalry';
    const rig =
      classId === 'pyro_archer'
        ? this.mixamoRigs.archer || this.mixamoRigs.knight
        : this.mixamoRigs.knight;

    if (!rig) return;

    if (unit.mixamo) {
      this.disposeMixamoInstance(unit.mixamo);
      unit.mixamo = null;
    }
    if (unit.catapultRig) {
      this.disposeTempObject(unit.catapultRig.group);
      unit.catapultRig = null;
    }
    unit.modelHolder.clear();

    const accentHex =
      classId === 'pyro_archer' ? 0xf97316 : classId === 'catapult' ? 0xd97706 : null;
    const inst = instantiateMixamoCharacter(rig, { accentHex });
    if (!inst) return;

    unit.mixamo = inst;

    if (classId === 'catapult') {
      // Giữ khoảng cách thoáng để Pháo Đá KHÔNG đè chồng lên Hiệp Sĩ chỉ huy!
      const cat = createCatapult3DMesh();
      cat.group.position.set(-0.78, 0, 0);
      unit.modelHolder.add(cat.group);
      unit.catapultRig = cat;

      inst.modelRoot.position.set(1.68, 0, -0.2);
      inst.modelRoot.scale.setScalar(0.95);
      unit.modelHolder.add(inst.modelRoot);
    } else {
      unit.modelHolder.add(inst.modelRoot);
      if (classId === 'pyro_archer' && rig.rigKey !== 'archer') {
        const halo = new THREE.Mesh(
          new THREE.PlaneGeometry(1.4, 1.4),
          new THREE.MeshBasicMaterial({
            map: this.ringTex.shockOrange,
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        halo.position.set(0, 1.95, -0.45);
        unit.modelHolder.add(halo);
      }
    }

    unit.spritePivot.visible = false;
    unit.stunGroup.position.y = 3.35;
    unit.nameplate.position.y = 3.9;
  }

  buildLocalUnit(classId) {
    if (this.localUnit) {
      if (this.localUnit.mixamo) this.disposeMixamoInstance(this.localUnit.mixamo);
      this.scene.remove(this.localUnit.root);
      this.disposeUnitObject(this.localUnit.root);
    }
    this.myClassId = classId;
    this.localUnit = this.createUnitHD2D(classId, this.myDisplayName, true);
    this.localUnit.root.position.set(this.local.x, 0, this.local.z);
    this.localUnit.currentRotY = this.local.rotY;
    this.localUnit.modelHolder.rotation.y = this.local.rotY;
    this.scene.add(this.localUnit.root);
  }

  setLocalClass(classId) {
    if (!classId || classId === this.myClassId) return;
    this.buildLocalUnit(classId);
  }

  setBossFlags({ status, isBroken, isServerBuffed }) {
    const wasDead = this.bossState.status === 'respawning';
    if (status) this.bossState.status = status;
    if (typeof isBroken === 'boolean') this.bossState.isBroken = isBroken;
    if (typeof isServerBuffed === 'boolean') this.bossState.isServerBuffed = isServerBuffed;

    this.boss.staggerRing.visible = this.bossState.status === 'active' && this.bossState.isBroken;
    if (wasDead && this.bossState.status === 'active') {
      this.clearBossChests();
      this.bossState.isDying = false;
      this.bossState.deathCollapseProgress = 0;
      this.boss.root.visible = true;
      this.boss.root.position.y = 0;
      this.boss.modelHolder.rotation.set(0, 0, 0);
      this.boss.modelHolder.position.set(0, 0, 0);
      if (this.boss.mixamo) this.boss.eyeGroup.visible = true;
      this.boss.mixamo?.anim?.clearOneShotAndResume('idle');
    }
  }

  // ===== INPUTS (KEYBOARD + CLICK + VIRTUAL JOYSTICK) =====
  bindInputs() {
    this.onKeyDown = (e) => {
      if (this.disposed) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const code = e.code;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        this.keys.add(code);
      } else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        e.preventDefault();
        this.triggerDash();
      } else if (code === 'KeyJ') {
        this.triggerAttack();
      } else if (code === 'KeyK' || code === 'KeyQ') {
        this.triggerSkill();
      }
    };

    this.onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this.onCanvasPointerDown = (e) => {
      if (e.button === 0) {
        this.triggerAttack();
      }
    };

    this.onResize = () => {
      if (this.disposed || !this.renderer || !this.containerEl) return;
      const w = Math.max(300, this.containerEl.clientWidth || window.innerWidth);
      const h = Math.max(260, this.containerEl.clientHeight || window.innerHeight - 56);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('pointerdown', this.onCanvasPointerDown);
  }

  setJoystickVector(vx, vz) {
    this.joyVec.x = Math.max(-1, Math.min(1, Number(vx) || 0));
    this.joyVec.z = Math.max(-1, Math.min(1, Number(vz) || 0));
  }

  getDashState() {
    return {
      cooldownLeft: Math.max(0, this.local.dashCooldownLeft),
      cooldownTotal: DASH_COOLDOWN_SEC,
      isDashing: this.local.dashTimeLeft > 0,
      stunTimeLeft: Math.max(0, this.local.stunTimeLeft),
    };
  }

  triggerDash() {
    if (this.disposed || this.local.stunTimeLeft > 0 || this.local.dashCooldownLeft > 0) return false;
    const dir = this.computeDesiredMoveDir();
    if (Math.hypot(dir.x, dir.z) > 0.1) {
      this.local.dashDirX = dir.x;
      this.local.dashDirZ = dir.z;
    } else {
      this.local.dashDirX = Math.sin(this.local.rotY);
      this.local.dashDirZ = Math.cos(this.local.rotY);
    }
    this.local.dashTimeLeft = DASH_DURATION_SEC;
    this.local.dashCooldownLeft = DASH_COOLDOWN_SEC;
    this.local.rotY = Math.atan2(this.local.dashDirX, this.local.dashDirZ);
    if (Math.abs(this.local.dashDirX) > 0.1) {
      this.local.facingSign = this.local.dashDirX >= 0 ? 1 : -1;
    }
    if (this.localUnit?.mixamo?.anim) {
      const playedRoll = this.localUnit.mixamo.anim.playOneShot('roll', { timeScale: 1.4, fadeSec: 0.08 });
      if (!playedRoll) {
        this.localUnit.mixamo.anim.setLocomotion('run', 1.9);
      }
      this.spawnShockwave3D(this.local.x, this.local.z, 0x38bdf8, 4.2, 0.34);
    } else {
      this.spawnDashAfterimage(this.local.x, this.local.z, this.myClassId, this.local.facingSign);
    }
    this.callbacks.onDash?.();
    return true;
  }

  triggerAttack() {
    if (this.disposed || this.local.stunTimeLeft > 0 || this.bossState.status !== 'active') return;
    const dist = Math.hypot(this.local.x - BOSS_POS.x, this.local.z - BOSS_POS.z);
    const maxRange = CLASS_ATTACK_RANGE[this.myClassId] || 18;
    this.local.rotY = Math.atan2(BOSS_POS.x - this.local.x, BOSS_POS.z - this.local.z);
    if (Math.abs(BOSS_POS.x - this.local.x) > 0.5) {
      this.local.facingSign = BOSS_POS.x >= this.local.x ? 1 : -1;
    }

    if (dist > maxRange) {
      const ux = (BOSS_POS.x - this.local.x) / dist;
      const uz = (BOSS_POS.z - this.local.z) / dist;
      this.local.x += ux * 2.2;
      this.local.z += uz * 2.2;
      this.callbacks.onRangeHint?.('⚡ Tiến lại gần Ma Vương hơn để tung đòn!');
      return;
    }
    this.local.attackAnimLeft = 0.48;
    this.localUnit?.mixamo?.anim?.playOneShot('attack', { timeScale: 1.35, fadeSec: 0.09 });
    if (this.myClassId === 'cavalry') {
      this.spawnSlashArc3D(this.local.x, this.local.z, this.local.rotY, false);
    }
    this.callbacks.onRequestAction?.('attack');
  }

  triggerSkill() {
    if (this.disposed || this.local.stunTimeLeft > 0 || this.bossState.status !== 'active') return;
    this.local.rotY = Math.atan2(BOSS_POS.x - this.local.x, BOSS_POS.z - this.local.z);
    if (Math.abs(BOSS_POS.x - this.local.x) > 0.5) {
      this.local.facingSign = BOSS_POS.x >= this.local.x ? 1 : -1;
    }
    this.local.attackAnimLeft = 0.72;
    if (!this.localUnit?.mixamo?.anim?.playOneShot('skill', { timeScale: 1.15, fadeSec: 0.1 })) {
      this.localUnit?.mixamo?.anim?.playOneShot('attack', { timeScale: 1.15, fadeSec: 0.1 });
    }
    this.spawnSlashArc3D(this.local.x, this.local.z, this.local.rotY, true);
    this.callbacks.onRequestAction?.('skill');
  }

  computeDesiredMoveDir() {
    let dx = this.joyVec.x;
    let dz = this.joyVec.z;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dz -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dz += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    const len = Math.hypot(dx, dz);
    if (len > 0.01) return { x: dx / len, z: dz / len };
    return { x: 0, z: 0 };
  }

  // ===== MULTIPLAYER REMOTE PLAYERS SYNC =====
  syncPlayersList(players = []) {
    if (this.disposed || !Array.isArray(players)) return;
    const seen = new Set();
    for (const p of players) {
      const pid = String(p.playerId);
      if (this.myPlayerId && pid === String(this.myPlayerId)) continue;
      seen.add(pid);

      let entry = this.remotePlayers.get(pid);
      if (!entry || entry.unit.classId !== p.classId) {
        if (entry) {
          if (entry.unit.mixamo) this.disposeMixamoInstance(entry.unit.mixamo);
          this.scene.remove(entry.unit.root);
          this.disposeUnitObject(entry.unit.root);
        }
        const unit = this.createUnitHD2D(p.classId || 'cavalry', p.displayName || 'Chiến Binh', false);
        unit.root.position.set(p.x ?? 0, 0, p.z ?? 10);
        unit.currentRotY = p.rotY ?? Math.PI;
        unit.modelHolder.rotation.y = unit.currentRotY;
        this.scene.add(unit.root);
        entry = {
          unit,
          targetX: p.x ?? 0,
          targetZ: p.z ?? 10,
          targetRotY: p.rotY ?? Math.PI,
          state: p.state || 'idle',
          attackAnimLeft: 0,
          stunTimeLeft: (p.stunRemainingMs || 0) / 1000,
        };
        this.remotePlayers.set(pid, entry);
      } else {
        entry.targetX = p.x ?? entry.targetX;
        entry.targetZ = p.z ?? entry.targetZ;
        entry.targetRotY = p.rotY ?? entry.targetRotY;
        entry.state = p.state || entry.state;
        entry.stunTimeLeft = (p.stunRemainingMs || 0) / 1000;
      }
    }

    for (const [pid, entry] of this.remotePlayers.entries()) {
      if (!seen.has(pid)) {
        if (entry.unit.mixamo) this.disposeMixamoInstance(entry.unit.mixamo);
        this.scene.remove(entry.unit.root);
        this.disposeUnitObject(entry.unit.root);
        this.remotePlayers.delete(pid);
      }
    }
  }

  applyRemotePlayerSync(pkt) {
    if (this.disposed || !pkt?.playerId) return;
    const pid = String(pkt.playerId);
    if (this.myPlayerId && pid === String(this.myPlayerId)) return;

    let entry = this.remotePlayers.get(pid);
    if (!entry || entry.unit.classId !== pkt.classId) {
      this.syncPlayersList([pkt]);
      entry = this.remotePlayers.get(pid);
    }
    if (!entry) return;
    const dx = (pkt.x ?? entry.targetX) - entry.unit.root.position.x;
    if (Math.abs(dx) > 0.15) {
      entry.unit.facingSign = dx >= 0 ? 1 : -1;
    }
    entry.targetX = pkt.x ?? entry.targetX;
    entry.targetZ = pkt.z ?? entry.targetZ;
    entry.targetRotY = pkt.rotY ?? entry.targetRotY;
    entry.state = pkt.state || 'idle';
    if (pkt.state === 'dash') {
      if (entry.unit.mixamo?.anim) {
        entry.unit.mixamo.anim.playOneShot('roll', { timeScale: 1.4, fadeSec: 0.08 });
        this.spawnShockwave3D(entry.unit.root.position.x, entry.unit.root.position.z, 0x38bdf8, 3.8, 0.34);
      } else {
        this.spawnDashAfterimage(entry.unit.root.position.x, entry.unit.root.position.z, entry.unit.classId, entry.unit.facingSign);
      }
    }
  }

  // ===== 3D COMBAT VFX, SLASH ARC & IMPACT PARTICLES =====
  spawnSlashArc3D(x, z, rotY, isUlt = false) {
    const size = isUlt ? 6.8 : 4.2;
    const mat = new THREE.MeshBasicMaterial({
      map: isUlt ? this.ringTex.slashUlt : this.ringTex.slashNormal,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    mesh.position.set(x + Math.sin(rotY) * 1.45, isUlt ? 2.1 : 1.65, z + Math.cos(rotY) * 1.45);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = rotY - Math.PI / 2;
    mesh.rotation.x = Math.PI / 2 - (isUlt ? 0.32 : 0.22);
    this.scene.add(mesh);
    this.activeVfx.push({
      kind: 'slash',
      mesh,
      age: 0,
      dur: isUlt ? 0.34 : 0.24,
      startRotZ: -0.75,
      endRotZ: 1.15,
      baseScale: isUlt ? 1.25 : 1.0,
    });
  }

  spawnImpactBurst3D(worldPos, colorHex = 0xff8c1a, count = 14) {
    const actualCount = this.isMobile ? Math.ceil(count * 0.6) : count;
    const positions = new Float32Array(actualCount * 3);
    const velocities = new Float32Array(actualCount * 3);
    for (let i = 0; i < actualCount; i++) {
      positions[i * 3] = worldPos.x + (Math.random() - 0.5) * 0.8;
      positions[i * 3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.8;
      positions[i * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.8;

      const theta = Math.random() * Math.PI * 2;
      const spd = 3.2 + Math.random() * 7.5;
      velocities[i * 3] = Math.cos(theta) * spd;
      velocities[i * 3 + 1] = 2.0 + Math.random() * 6.5;
      velocities[i * 3 + 2] = Math.sin(theta) * spd;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.softGlowDotTex,
      color: colorHex,
      size: 1.05,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.activeParticles.push({ points, velocities, age: 0, dur: 0.55 });
  }

  playHitEvent(ev) {
    if (this.disposed || !ev) return;
    const isMine = this.myPlayerId && String(ev.playerId) === String(this.myPlayerId);
    let sx = ev.fromX ?? 0;
    let sz = ev.fromZ ?? 10;

    if (isMine) {
      sx = this.local.x;
      sz = this.local.z;
      this.local.attackAnimLeft = ev.actionType === 'skill' ? 0.72 : 0.48;
    } else {
      const rem = this.remotePlayers.get(String(ev.playerId));
      if (rem) {
        sx = rem.unit.root.position.x;
        sz = rem.unit.root.position.z;
        rem.attackAnimLeft = ev.actionType === 'skill' ? 0.72 : 0.48;
        rem.targetRotY = Math.atan2(BOSS_POS.x - sx, BOSS_POS.z - sz);
        rem.unit.facingSign = BOSS_POS.x >= sx ? 1 : -1;
        if (rem.unit.mixamo?.anim) {
          if (ev.actionType === 'skill') {
            if (!rem.unit.mixamo.anim.playOneShot('skill', { timeScale: 1.15, fadeSec: 0.1 })) {
              rem.unit.mixamo.anim.playOneShot('attack', { timeScale: 1.15, fadeSec: 0.1 });
            }
          } else {
            rem.unit.mixamo.anim.playOneShot('attack', { timeScale: 1.35, fadeSec: 0.09 });
          }
        }
        if ((ev.classId || 'cavalry') === 'cavalry' || ev.actionType === 'skill') {
          this.spawnSlashArc3D(sx, sz, rem.targetRotY, ev.actionType === 'skill');
        }
      }
    }

    this.bossState.hitFlashLeft = 0.24;
    const nowMs = performance.now();
    if (
      this.boss?.mixamo?.anim &&
      this.bossState.status === 'active' &&
      !this.bossState.isBroken &&
      !this.bossState.telegraphActive &&
      nowMs - this.bossState.lastSwipeMs > 4200
    ) {
      this.bossState.lastSwipeMs = nowMs;
      this.boss.mixamo.anim.playOneShot('attack', { timeScale: 1.15, fadeSec: 0.14 });
    }
    this.cameraShake = Math.max(this.cameraShake, ev.actionType === 'skill' ? 0.65 : ev.isCrit ? 0.3 : 0.14);

    const hitWorld = new THREE.Vector3(
      BOSS_POS.x + (Math.random() - 0.5) * 4.5,
      4.5 + Math.random() * 3.8,
      BOSS_POS.z + 2.2
    );
    this.spawnImpactBurst3D(
      hitWorld,
      ev.actionType === 'skill' ? 0xfde047 : ev.isCrit ? 0xffa933 : 0xf97316,
      ev.actionType === 'skill' ? 28 : 14
    );

    const screenPt = this.projectToScreen(hitWorld);
    if (screenPt) {
      this.callbacks.onSpawnDamageNumber?.(ev, screenPt, isMine);
    }

    const classId = ev.classId || 'cavalry';
    if (ev.actionType === 'skill') {
      if (classId === 'cavalry') {
        this.spawnProjectile({
          start: new THREE.Vector3(sx, 2.4, sz),
          end: new THREE.Vector3(BOSS_POS.x, 5.2, BOSS_POS.z),
          dur: 0.34,
          arc: 0.6,
          color: 0xfde047,
          radius: 0.78,
          isUlt: true,
        });
        this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xfde047, 15.5, 0.65);
      } else if (classId === 'catapult') {
        for (let i = 0; i < 8; i++) {
          this.spawnProjectile({
            start: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 14, 25 + i * 1.5, BOSS_POS.z + 10),
            end: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 6, 1.5, BOSS_POS.z + (Math.random() - 0.5) * 5),
            dur: 0.42 + i * 0.05,
            arc: 0,
            color: 0xef4444,
            radius: 0.85,
            isUlt: true,
          });
        }
        this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xf97316, 16.5, 0.75);
      } else {
        for (let i = 0; i < 20; i++) {
          this.spawnProjectile({
            start: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 10, 23 + Math.random() * 6, BOSS_POS.z + 4),
            end: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 7, 1.8, BOSS_POS.z + (Math.random() - 0.5) * 6),
            dur: 0.32 + Math.random() * 0.25,
            arc: 0,
            color: 0xfb923c,
            radius: 0.25,
            isArrow: true,
          });
        }
        this.spawnShockwave3D(this.local.x, this.local.z, 0x34d399, 8.0, 0.85);
        for (const rem of this.remotePlayers.values()) {
          this.spawnShockwave3D(rem.unit.root.position.x, rem.unit.root.position.z, 0x34d399, 8.0, 0.85);
        }
      }
      return;
    }

    if (classId === 'catapult') {
      this.spawnProjectile({
        start: new THREE.Vector3(sx, 2.8, sz),
        end: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 2.8, 5.2, BOSS_POS.z + 1),
        dur: 0.52,
        arc: 9.5,
        color: 0xf97316,
        radius: 0.62,
      });
    } else if (classId === 'pyro_archer') {
      for (let i = -1; i <= 1; i++) {
        this.spawnProjectile({
          start: new THREE.Vector3(sx + i * 0.4, 2.3, sz),
          end: new THREE.Vector3(BOSS_POS.x + i * 1.5, 5.0 + (Math.random() - 0.5), BOSS_POS.z + 1),
          dur: 0.26 + Math.abs(i) * 0.04,
          arc: 0.8,
          color: 0xfde047,
          radius: 0.2,
          isArrow: true,
        });
      }
    } else {
      this.spawnProjectile({
        start: new THREE.Vector3(sx, 2.4, sz),
        end: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 2.5, 4.4, BOSS_POS.z + 1.5),
        dur: 0.24,
        arc: 0.4,
        color: 0xfacc15,
        radius: 0.36,
      });
    }
  }

  spawnProjectile({ start, end, dur = 0.4, arc = 0, color = 0xf97316, radius = 0.4, isArrow = false, isUlt = false }) {
    const geo = isArrow
      ? new THREE.ConeGeometry(radius, radius * 7, 5)
      : new THREE.DodecahedronGeometry(radius, 0);
    if (isArrow) geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.activeProjectiles.push({ mesh, start, end, dur, age: 0, arc, isArrow, isUlt, color });
  }

  /**
   * Sóng xung kích Additive Glow lan trên mặt sàn (không còn vòng đặc đục).
   */
  spawnShockwave3D(x, z, color = 0xf97316, maxDiameter = 10, dur = 0.55) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: this.getShockwaveTex(color),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.16, z);
    this.scene.add(mesh);
    this.activeVfx.push({ kind: 'shockwave', mesh, age: 0, dur, maxRadius: maxDiameter });
  }

  spawnDashAfterimage(x, z, classId = 'cavalry', facingSign = 1) {
    const meta = CLASS_SPRITE_META[classId] || CLASS_SPRITE_META.cavalry;
    const tex = this.getCachedTexture(meta.url);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(meta.size, meta.size),
      new THREE.MeshBasicMaterial({
        map: tex,
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.52,
        alphaTest: 0.05,
        side: THREE.DoubleSide,
      })
    );
    mesh.position.set(x, meta.yOffset, z);
    mesh.scale.x = facingSign;
    mesh.lookAt(this.camera.position.x, mesh.position.y, this.camera.position.z);
    this.scene.add(mesh);
    this.activeVfx.push({ kind: 'fade_ghost', mesh, age: 0, dur: 0.36 });
  }

  playBossDefeated3D() {
    if (this.disposed) return;
    this.bossState.status = 'respawning';
    this.clearActiveAoes();
    this.cameraShake = 0.95;
    this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xfde047, 24, 0.9);
    this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xf97316, 18, 0.7);
    this.spawnImpactBurst3D(new THREE.Vector3(BOSS_POS.x, 4.8, BOSS_POS.z), 0xfde047, 36);

    if (this.boss?.mixamo?.anim) {
      this.bossState.isDying = true;
      this.bossState.deathCollapseProgress = 0;
      this.boss.eyeGroup.visible = false;
      if (this.boss.mixamo.anim.has('die')) {
        this.boss.mixamo.anim.playOneShot('die', { timeScale: 1.0, fadeSec: 0.15, clampWhenFinished: true });
      }
    } else {
      this.boss.root.visible = false;
    }

    this.clearBossChests();
    const chestMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      metalness: 0.75,
      roughness: 0.28,
    });
    for (let i = -1; i <= 1; i++) {
      const chest = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.1), chestMat);
      chest.position.set(BOSS_POS.x + i * 2.8, 0.65, BOSS_POS.z + 2.5 + Math.abs(i) * 0.8);
      chest.castShadow = true;
      this.scene.add(chest);
      this.bossChests.push(chest);
    }
  }

  clearBossChests() {
    for (const c of this.bossChests) {
      this.scene.remove(c);
      this.disposeTempObject(c);
    }
    this.bossChests = [];
  }

  // ===== 3D TELEGRAPHED BOSS AOE (ADDITIVE GLOW TRONG SUỐT) =====
  startBossAoe(aoe) {
    if (this.disposed || !aoe) return;
    this.clearActiveAoes();
    this.bossState.telegraphActive = true;
    this.boss.chargeOrb.visible = true;
    this.boss?.mixamo?.anim?.playOneShot('roar', { timeScale: 1.1, fadeSec: 0.15 });

    const group = new THREE.Group();
    const fillMeshes = [];

    if (aoe.type === 'meteor_rain') {
      for (const c of aoe.circles || []) {
        const d = c.radius * 2;
        const outer = new THREE.Mesh(
          new THREE.PlaneGeometry(d, d),
          new THREE.MeshBasicMaterial({
            map: this.ringTex.aoeOuter,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        outer.rotation.x = -Math.PI / 2;
        outer.position.set(c.x, 0.12, c.z);
        group.add(outer);

        const fill = new THREE.Mesh(
          new THREE.PlaneGeometry(d, d),
          new THREE.MeshBasicMaterial({
            map: this.ringTex.aoeFill,
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        fill.rotation.x = -Math.PI / 2;
        fill.position.set(c.x, 0.1, c.z);
        fill.scale.set(0.08, 0.08, 1);
        group.add(fill);
        fillMeshes.push(fill);
      }
    } else if (aoe.type === 'heat_wave' && aoe.ring) {
      const r = aoe.ring;
      const d = r.outerRadius * 2;
      const outer = new THREE.Mesh(
        new THREE.PlaneGeometry(d, d),
        new THREE.MeshBasicMaterial({
          map: this.ringTex.aoeOuter,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      outer.rotation.x = -Math.PI / 2;
      outer.position.set(r.x, 0.12, r.z);
      group.add(outer);

      const fill = new THREE.Mesh(
        new THREE.PlaneGeometry(d, d),
        new THREE.MeshBasicMaterial({
          map: this.ringTex.aoeFill,
          transparent: true,
          opacity: 0.38,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(r.x, 0.1, r.z);
      fill.scale.set(0.18, 0.18, 1);
      group.add(fill);
      fillMeshes.push(fill);
    } else if (aoe.type === 'inferno_nova') {
      const d = ARENA_RADIUS * 2;
      const dangerFloor = new THREE.Mesh(
        new THREE.PlaneGeometry(d, d),
        new THREE.MeshBasicMaterial({
          map: this.ringTex.aoeFill,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      dangerFloor.rotation.x = -Math.PI / 2;
      dangerFloor.position.set(0, 0.09, 0);
      group.add(dangerFloor);
      fillMeshes.push(dangerFloor);

      for (const s of aoe.safeZones || []) {
        const sd = s.radius * 2;
        const safeDisk = new THREE.Mesh(
          new THREE.PlaneGeometry(sd, sd),
          new THREE.MeshBasicMaterial({
            map: this.ringTex.safeZone,
            transparent: true,
            opacity: 0.92,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        safeDisk.rotation.x = -Math.PI / 2;
        safeDisk.position.set(s.x, 0.15, s.z);
        group.add(safeDisk);

        const safePillar = new THREE.Mesh(
          new THREE.CylinderGeometry(s.radius, s.radius, 5.2, 24, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0x34d399,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.22,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        safePillar.position.set(s.x, 2.6, s.z);
        group.add(safePillar);
      }
    }

    this.scene.add(group);
    this.activeAoeMeshes.push({
      aoe,
      group,
      fillMeshes,
      startMs: performance.now(),
      durMs: Math.max(800, aoe.telegraphMs || 2400),
      detonated: false,
    });
  }

  detonateBossAoe(item) {
    const aoe = item.aoe;
    item.detonated = true;
    this.bossState.telegraphActive = false;
    this.bossState.slamAnimLeft = 0.55;
    this.boss.chargeOrb.visible = false;
    this.cameraShake = Math.max(this.cameraShake, 0.72);
    if (!this.boss?.mixamo?.anim?.playOneShot('smash', { timeScale: 1.25, fadeSec: 0.1 })) {
      this.boss?.mixamo?.anim?.playOneShot('attack', { timeScale: 1.2, fadeSec: 0.1 });
    }

    if (aoe.type === 'meteor_rain') {
      for (const c of aoe.circles || []) {
        this.spawnProjectile({
          start: new THREE.Vector3(c.x + 6, 26, c.z - 6),
          end: new THREE.Vector3(c.x, 0.3, c.z),
          dur: 0.24,
          arc: 0,
          color: 0xf97316,
          radius: 1.05,
        });
        this.spawnShockwave3D(c.x, c.z, 0xef4444, c.radius * 2.4, 0.55);
        this.spawnImpactBurst3D(new THREE.Vector3(c.x, 0.6, c.z), 0xff5a1f, 16);
      }
    } else if (aoe.type === 'heat_wave' && aoe.ring) {
      this.spawnShockwave3D(aoe.ring.x, aoe.ring.z, 0xf97316, aoe.ring.outerRadius * 2, 0.65);
    } else if (aoe.type === 'inferno_nova') {
      this.spawnShockwave3D(0, 0, 0xef4444, ARENA_RADIUS * 2, 0.75);
    }

    let inDanger = false;
    const lx = this.local.x;
    const lz = this.local.z;

    if (aoe.type === 'meteor_rain') {
      inDanger = (aoe.circles || []).some((c) => Math.hypot(lx - c.x, lz - c.z) <= c.radius);
    } else if (aoe.type === 'heat_wave' && aoe.ring) {
      const d = Math.hypot(lx - aoe.ring.x, lz - aoe.ring.z);
      inDanger = d >= aoe.ring.innerRadius && d <= aoe.ring.outerRadius;
    } else if (aoe.type === 'inferno_nova') {
      const inSafe = (aoe.safeZones || []).some((s) => Math.hypot(lx - s.x, lz - s.z) <= s.radius);
      inDanger = !inSafe;
    }

    const screenPt = this.projectToScreen(new THREE.Vector3(lx, 3.8, lz));
    if (!inDanger || this.local.dashTimeLeft > 0) {
      this.callbacks.onPerfectDodge?.(aoe.aoeId, screenPt);
    } else {
      const outLen = Math.max(0.1, Math.hypot(lx - BOSS_POS.x, lz - BOSS_POS.z));
      this.local.x += ((lx - BOSS_POS.x) / outLen) * 2.2;
      this.local.z += ((lz - BOSS_POS.z) / outLen) * 2.2;
      this.clampLocalPosition();
      this.local.stunTimeLeft = 3.0;
      this.localUnit?.mixamo?.anim?.playOneShot('hit', { timeScale: 1.0, fadeSec: 0.08 });
      this.callbacks.onAoeHit?.(aoe.aoeId, screenPt);
    }

    this.scene.remove(item.group);
    this.disposeTempObject(item.group, true);
  }

  clearActiveAoes() {
    for (const item of this.activeAoeMeshes) {
      this.scene.remove(item.group);
      this.disposeTempObject(item.group, true);
    }
    this.activeAoeMeshes = [];
    this.bossState.telegraphActive = false;
    if (this.boss?.chargeOrb) this.boss.chargeOrb.visible = false;
  }

  clampLocalPosition() {
    const distCenter = Math.hypot(this.local.x, this.local.z);
    if (distCenter > MOVE_LIMIT_RADIUS) {
      const k = MOVE_LIMIT_RADIUS / distCenter;
      this.local.x *= k;
      this.local.z *= k;
    }
    const dxB = this.local.x - BOSS_POS.x;
    const dzB = this.local.z - BOSS_POS.z;
    const distBoss = Math.hypot(dxB, dzB);
    if (distBoss < BOSS_COLLISION_RADIUS) {
      const nx = distBoss > 0.01 ? dxB / distBoss : 0;
      const nz = distBoss > 0.01 ? dzB / distBoss : 1;
      this.local.x = BOSS_POS.x + nx * BOSS_COLLISION_RADIUS;
      this.local.z = BOSS_POS.z + nz * BOSS_COLLISION_RADIUS;
    }
  }

  projectToScreen(worldPos) {
    if (!this.camera || !this.renderer) return null;
    const v = worldPos.clone().project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  // ===== MAIN 60FPS UPDATE LOOP =====
  startLoop() {
    const tick = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;
      this.update(dt, elapsed);
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  update(dt, elapsed) {
    // Biển dung nham 2 lớp chảy lệch tốc độ tạo chiều sâu tự nhiên
    if (this.lavaTex) {
      this.lavaTex.offset.y += dt * 0.032;
      this.lavaTex.offset.x += dt * 0.014;
    }
    if (this.lavaCrustTex) {
      this.lavaCrustTex.offset.y += dt * 0.016;
      this.lavaCrustTex.offset.x -= dt * 0.008;
    }

    // Ngọn lửa hạt bập bùng ở 8 chậu đuốc + ánh cam hắt nhịp nhàng
    for (const bf of this.brazierFires) {
      const attr = bf.points.geometry.attributes.position;
      for (let i = 0; i < bf.seeds.length; i++) {
        let y = attr.getY(i) + (1.6 + bf.seeds[i] * 1.8) * dt;
        if (y > 7.2) {
          y = 4.85;
          attr.setX(i, (Math.random() - 0.5) * 0.7);
          attr.setZ(i, (Math.random() - 0.5) * 0.7);
        } else {
          attr.setX(i, attr.getX(i) + Math.sin(elapsed * 7 + bf.phase + i) * 0.008);
        }
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }
    for (const bl of this.brazierLights) {
      bl.light.intensity = 2.8 + Math.sin(elapsed * 9 + bl.phase) * 0.75;
    }

    if (this.embers) {
      const posAttr = this.embers.geometry.attributes.position;
      for (let i = 0; i < this.emberSpeeds.length; i++) {
        let y = posAttr.getY(i) + this.emberSpeeds[i] * dt;
        if (y > 18) y = 0.2;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }

    // Local player physics
    if (this.local.dashCooldownLeft > 0) this.local.dashCooldownLeft = Math.max(0, this.local.dashCooldownLeft - dt);
    if (this.local.stunTimeLeft > 0) this.local.stunTimeLeft = Math.max(0, this.local.stunTimeLeft - dt);
    if (this.local.attackAnimLeft > 0) this.local.attackAnimLeft = Math.max(0, this.local.attackAnimLeft - dt);

    let moveState = 'idle';
    if (this.local.stunTimeLeft > 0) {
      moveState = 'stun';
    } else if (this.local.dashTimeLeft > 0) {
      this.local.dashTimeLeft = Math.max(0, this.local.dashTimeLeft - dt);
      const spd = (CLASS_MOVE_SPEED[this.myClassId] || 9.5) * DASH_SPEED_MULT;
      this.local.x += this.local.dashDirX * spd * dt;
      this.local.z += this.local.dashDirZ * spd * dt;
      this.clampLocalPosition();
      moveState = 'dash';
      if (Math.random() < 0.32) {
        if (this.localUnit?.mixamo) {
          this.spawnShockwave3D(this.local.x, this.local.z, 0x38bdf8, 2.2, 0.24);
        } else {
          this.spawnDashAfterimage(this.local.x, this.local.z, this.myClassId, this.local.facingSign);
        }
      }
    } else {
      const dir = this.computeDesiredMoveDir();
      const mag = Math.hypot(dir.x, dir.z);
      if (mag > 0.05) {
        const spd = CLASS_MOVE_SPEED[this.myClassId] || 9.5;
        this.local.x += dir.x * spd * dt;
        this.local.z += dir.z * spd * dt;
        this.clampLocalPosition();
        this.local.rotY = Math.atan2(dir.x, dir.z);
        if (Math.abs(dir.x) > 0.12) {
          this.local.facingSign = dir.x >= 0 ? 1 : -1;
        }
        moveState = 'run';
      }
    }
    if (this.local.attackAnimLeft > 0 && moveState === 'idle') moveState = 'attack';

    // Hero Spotlight bám mượt theo người chơi (y: 4.2) giúp giáp & vũ khí luôn sáng rõ!
    if (this.heroLight) {
      this.heroLight.position.set(this.local.x, 4.2, this.local.z + 1.5);
    }

    if (this.localUnit) {
      this.localUnit.root.position.set(this.local.x, 0, this.local.z);
      this.localUnit.facingSign = this.local.facingSign;
      this.localUnit.footRing.rotation.z += dt * 0.55;
      if (this.localUnit.mixamo) {
        this.animateUnitMixamo(this.localUnit, moveState, this.local.rotY, this.local.attackAnimLeft, dt, elapsed);
      } else {
        this.animateUnitHD2D(this.localUnit, moveState, this.local.attackAnimLeft, dt, elapsed);
      }
      this.localUnit.buffRing.visible = this.bossState.isServerBuffed;
      if (this.bossState.isServerBuffed) this.localUnit.buffRing.rotation.z -= dt * 1.2;
      this.localUnit.stunGroup.visible = this.local.stunTimeLeft > 0;
      if (this.local.stunTimeLeft > 0) this.localUnit.stunGroup.rotation.y += dt * 5;
    }

    const nowMs = performance.now();
    if (nowMs - this.local.lastNetSyncMs >= 85 && (moveState !== 'idle' || this.local.moving)) {
      this.local.lastNetSyncMs = nowMs;
      this.local.moving = moveState !== 'idle';
      this.callbacks.onPlayerMove?.({
        x: this.local.x,
        z: this.local.z,
        rotY: this.local.rotY,
        state: moveState,
      });
    }

    // Remote teammates smooth interpolation
    for (const entry of this.remotePlayers.values()) {
      const pos = entry.unit.root.position;
      const dx = entry.targetX - pos.x;
      const dz = entry.targetZ - pos.z;
      pos.x += dx * Math.min(1, dt * 10);
      pos.z += dz * Math.min(1, dt * 10);
      if (entry.attackAnimLeft > 0) entry.attackAnimLeft = Math.max(0, entry.attackAnimLeft - dt);
      if (entry.stunTimeLeft > 0) entry.stunTimeLeft = Math.max(0, entry.stunTimeLeft - dt);
      const isMoving = Math.hypot(dx, dz) > 0.12;
      const st = entry.stunTimeLeft > 0 ? 'stun' : isMoving ? 'run' : entry.state;
      entry.unit.footRing.rotation.z += dt * 0.45;
      if (entry.unit.mixamo) {
        this.animateUnitMixamo(entry.unit, st, entry.targetRotY, entry.attackAnimLeft, dt, elapsed);
      } else {
        this.animateUnitHD2D(entry.unit, st, entry.attackAnimLeft, dt, elapsed);
      }
      entry.unit.buffRing.visible = this.bossState.isServerBuffed;
      if (this.bossState.isServerBuffed) entry.unit.buffRing.rotation.z -= dt * 1.2;
      entry.unit.stunGroup.visible = entry.stunTimeLeft > 0;
      if (entry.stunTimeLeft > 0) entry.unit.stunGroup.rotation.y += dt * 5;
    }

    // Boss Animation
    this.updateBossAnimation(dt, elapsed);

    // AoE Telegraph 3D updates (Additive Glow sóng năng lượng dâng dần lên đến lúc nổ)
    const aliveAoes = [];
    for (const item of this.activeAoeMeshes) {
      const progress = Math.min(1, (nowMs - item.startMs) / item.durMs);
      for (const m of item.fillMeshes) {
        if (item.aoe.type === 'inferno_nova') {
          m.material.opacity = 0.24 + progress * 0.44;
        } else {
          const s = 0.1 + progress * 0.9;
          m.scale.set(s, s, 1);
          m.material.opacity = 0.3 + progress * 0.56;
        }
      }
      if (progress >= 1 && !item.detonated) {
        this.detonateBossAoe(item);
      } else if (!item.detonated) {
        aliveAoes.push(item);
      }
    }
    this.activeAoeMeshes = aliveAoes;

    // 3D Projectiles
    const keepProj = [];
    for (const p of this.activeProjectiles) {
      p.age += dt;
      const t = Math.min(1, p.age / p.dur);
      const x = p.start.x + (p.end.x - p.start.x) * t;
      const z = p.start.z + (p.end.z - p.start.z) * t;
      const y = p.start.y + (p.end.y - p.start.y) * t + Math.sin(t * Math.PI) * p.arc;
      p.mesh.position.set(x, y, z);
      if (p.isArrow) p.mesh.lookAt(p.end);
      else {
        p.mesh.rotation.x += dt * 7;
        p.mesh.rotation.y += dt * 5;
      }
      if (t >= 1) {
        this.spawnShockwave3D(p.end.x, p.end.z, p.color, p.isUlt ? 8.0 : 4.2, 0.34);
        this.spawnImpactBurst3D(p.end, p.color, p.isUlt ? 18 : 8);
        this.scene.remove(p.mesh);
        this.disposeTempObject(p.mesh);
      } else {
        keepProj.push(p);
      }
    }
    this.activeProjectiles = keepProj;

    // Shockwaves, Slash Arcs & Ghost VFX
    const keepVfx = [];
    for (const v of this.activeVfx) {
      v.age += dt;
      const t = Math.min(1, v.age / v.dur);
      if (v.kind === 'shockwave') {
        const s = 0.7 + t * (v.maxRadius / 1.5);
        v.mesh.scale.set(s, s, 1);
        v.mesh.rotation.z += dt * 2.2;
        v.mesh.material.opacity = (1 - t) * 0.9;
      } else if (v.kind === 'slash') {
        v.mesh.rotation.z = v.startRotZ + (v.endRotZ - v.startRotZ) * Math.pow(t, 0.65);
        const s = v.baseScale * (0.85 + Math.sin(t * Math.PI) * 0.35);
        v.mesh.scale.set(s, s, 1);
        v.mesh.material.opacity = (1 - t) * 0.95;
      } else if (v.kind === 'fade_ghost') {
        v.mesh.material.opacity = (1 - t) * 0.5;
      }
      if (t >= 1) {
        this.scene.remove(v.mesh);
        this.disposeTempObject(v.mesh, true);
      } else {
        keepVfx.push(v);
      }
    }
    this.activeVfx = keepVfx;

    // Impact Spark Particles
    const keepParts = [];
    for (const ps of this.activeParticles) {
      ps.age += dt;
      const t = Math.min(1, ps.age / ps.dur);
      const posAttr = ps.points.geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        ps.velocities[i * 3 + 1] -= 14 * dt; // gravity
        posAttr.setXYZ(
          i,
          posAttr.getX(i) + ps.velocities[i * 3] * dt,
          Math.max(0.1, posAttr.getY(i) + ps.velocities[i * 3 + 1] * dt),
          posAttr.getZ(i) + ps.velocities[i * 3 + 2] * dt
        );
      }
      posAttr.needsUpdate = true;
      ps.points.material.opacity = (1 - t) * 0.95;
      if (t >= 1) {
        this.scene.remove(ps.points);
        this.disposeTempObject(ps.points, true);
      } else {
        keepParts.push(ps);
      }
    }
    this.activeParticles = keepParts;

    for (const c of this.bossChests) {
      c.rotation.y += dt * 1.4;
      c.position.y = 0.7 + Math.abs(Math.sin(elapsed * 3.5)) * 0.35;
    }

    // ===== CAMERA ARPG ĐIỆN ẢNH GÓC THẤP (30°–35°, NHÌN RÕ MẶT BOSS & DÁNG CHÉM) =====
    const camGoalX = this.local.x * 0.62;
    const camGoalY = 11.8;
    const camGoalZ = Math.max(15.5, this.local.z + 17.0);
    this.camera.position.x += (camGoalX - this.camera.position.x) * Math.min(1, dt * 5.2);
    this.camera.position.y += (camGoalY - this.camera.position.y) * Math.min(1, dt * 5.2);
    this.camera.position.z += (camGoalZ - this.camera.position.z) * Math.min(1, dt * 5.2);

    const lookGoalX = this.local.x * 0.35;
    const lookGoalY = 2.8;
    const lookGoalZ = this.local.z * 0.35 + BOSS_POS.z * 0.65;
    this.cameraTarget.x += (lookGoalX - this.cameraTarget.x) * Math.min(1, dt * 6);
    this.cameraTarget.y += (lookGoalY - this.cameraTarget.y) * Math.min(1, dt * 6);
    this.cameraTarget.z += (lookGoalZ - this.cameraTarget.z) * Math.min(1, dt * 6);

    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.2);
      const mag = this.cameraShake * 0.72;
      this.camera.position.x += (Math.random() - 0.5) * mag;
      this.camera.position.y += (Math.random() - 0.5) * mag;
    }
    this.camera.lookAt(this.cameraTarget);
  }

  updateBossAnimation(dt, elapsed) {
    if (!this.boss || !this.boss.root.visible) return;

    if (this.bossState.hitFlashLeft > 0) {
      this.bossState.hitFlashLeft = Math.max(0, this.bossState.hitFlashLeft - dt);
    }
    if (this.bossState.slamAnimLeft > 0) {
      this.bossState.slamAnimLeft = Math.max(0, this.bossState.slamAnimLeft - dt);
    }

    // Xoay nhẹ hào quang dung nham dưới chân Boss
    this.boss.basePool.rotation.z += dt * 0.25;

    // ===== NHÁNH 1: BOSS 3D MIXAMO CÓ XƯƠNG =====
    if (this.boss.mixamo) {
      const { anim, materials, headBone } = this.boss.mixamo;
      const holder = this.boss.modelHolder;

      anim.update(dt);

      // Bám vị trí đôi mắt đỏ rực theo xương Đầu (Head Bone) mỗi khung hình
      if (this.boss.eyeGroup.visible) {
        if (headBone) {
          headBone.getWorldPosition(this.tempVec3);
          this.boss.root.worldToLocal(this.tempVec3);
          this.boss.eyeGroup.position.copy(this.tempVec3);
        } else {
          this.boss.eyeGroup.position.set(0, 7.6, 0.55);
        }
      }

      if (this.bossState.isDying) {
        this.bossState.deathCollapseProgress = Math.min(1, this.bossState.deathCollapseProgress + dt * 0.72);
        const p = this.bossState.deathCollapseProgress;
        if (!anim.has('die')) {
          holder.rotation.x = p * 1.35;
          holder.position.y = -p * 2.2;
        } else {
          holder.position.y = -Math.max(0, p - 0.65) * 3.5;
        }
        if (p >= 1) {
          this.boss.root.visible = false;
        }
        this.bossGlowLight.intensity = (1 - p) * 5.0;
        return;
      }

      // Màu phát sáng dung nham cân bằng tương phản cao (emissiveIntensity ~ 0.32 bình thường)
      let targetEmissive = 0.32 + Math.sin(elapsed * 3.2) * 0.06;
      let emissiveHex = 0xff4500;
      if (this.bossState.hitFlashLeft > 0) {
        targetEmissive = 1.45;
        emissiveHex = 0xffb366;
      } else if (this.bossState.telegraphActive) {
        targetEmissive = 1.05 + Math.sin(elapsed * 14) * 0.22;
        emissiveHex = 0xff6a00;
      } else if (this.bossState.isBroken) {
        targetEmissive = 0.14;
        emissiveHex = 0x7c2d12;
      }
      for (const m of materials) {
        if (m.emissive) m.emissive.setHex(emissiveHex);
        m.emissiveIntensity = targetEmissive;
      }

      if (this.bossState.isBroken) {
        anim.setLocomotion('idle', 0.32);
        holder.rotation.x += (0.28 - holder.rotation.x) * Math.min(1, dt * 6);
        holder.position.y += (-0.45 - holder.position.y) * Math.min(1, dt * 6);
        this.boss.staggerRing.rotation.z += dt * 1.8;
      } else {
        anim.setLocomotion('idle', 1.0);
        holder.rotation.x += (0 - holder.rotation.x) * Math.min(1, dt * 6);
        holder.position.y += (0 - holder.position.y) * Math.min(1, dt * 6);
      }

      if (this.bossState.telegraphActive && this.boss.chargeOrb.visible) {
        const orbP = 1 + Math.sin(elapsed * 14) * 0.28;
        this.boss.chargeOrb.scale.set(orbP, orbP, orbP);
      }

      this.bossGlowLight.intensity =
        (this.bossState.telegraphActive ? 8.8 : 6.0) + Math.sin(elapsed * 4.5) * 1.1;
      return;
    }

    // ===== NHÁNH 2: DỰ PHÒNG HD-2D =====
    const pivot = this.boss.spritePivot;
    const mat = this.boss.bossMat;
    pivot.lookAt(this.camera.position.x, pivot.position.y, this.camera.position.z);

    if (this.bossState.hitFlashLeft > 0) {
      mat.color.setHex(0xffb4a2);
    } else if (this.bossState.telegraphActive) {
      mat.color.setHex(0xffd08a);
    } else if (this.bossState.isBroken) {
      mat.color.setHex(0xcbc2b8);
    } else {
      mat.color.setHex(0xffffff);
    }

    if (this.bossState.isBroken) {
      pivot.scale.set(1.06, 0.84, 1);
      pivot.position.y = -0.75;
      this.boss.spriteMesh.rotation.z = -0.11;
      this.boss.staggerRing.rotation.z += dt * 1.8;
    } else if (this.bossState.telegraphActive) {
      const p = 1.09 + Math.sin(elapsed * 12) * 0.04;
      pivot.scale.set(p, p + 0.04, 1);
      pivot.position.y = 0.55 + Math.sin(elapsed * 10) * 0.25;
      this.boss.spriteMesh.rotation.z = Math.sin(elapsed * 16) * 0.04;
      const orbP = 1 + Math.sin(elapsed * 14) * 0.28;
      this.boss.chargeOrb.scale.set(orbP, orbP, orbP);
    } else if (this.bossState.slamAnimLeft > 0) {
      pivot.scale.set(1.12, 0.88, 1);
      pivot.position.y = -0.45;
      this.boss.spriteMesh.rotation.z = 0;
    } else {
      const breathe = Math.sin(elapsed * 2.4);
      pivot.scale.set(1 - breathe * 0.02, 1 + breathe * 0.035, 1);
      pivot.position.y = breathe * 0.18;
      this.boss.spriteMesh.rotation.z = Math.sin(elapsed * 1.2) * 0.02;
    }

    this.bossGlowLight.intensity = 5.2 + Math.sin(elapsed * 4.5) * 1.0;
  }

  animateUnitMixamo(unit, state, targetRotY, attackAnimLeft, dt, _elapsed) {
    const { anim, modelRoot, materials } = unit.mixamo;
    const holder = unit.modelHolder;

    unit.currentRotY = lerpAngle(unit.currentRotY ?? Math.PI, targetRotY ?? Math.PI, Math.min(1, dt * 14));
    holder.rotation.y = unit.currentRotY;

    if (state === 'stun') {
      anim.setLocomotion('idle', 0.35);
      modelRoot.rotation.x += (-0.18 - modelRoot.rotation.x) * Math.min(1, dt * 10);
    } else if (state === 'dash') {
      if (!anim.has('roll')) {
        anim.setLocomotion('run', 1.95);
        modelRoot.rotation.x += (0.42 - modelRoot.rotation.x) * Math.min(1, dt * 14);
      } else {
        modelRoot.rotation.x += (0 - modelRoot.rotation.x) * Math.min(1, dt * 10);
      }
    } else if (state === 'run') {
      anim.setLocomotion('run', unit.classId === 'catapult' ? 0.95 : 1.15);
      modelRoot.rotation.x += (0 - modelRoot.rotation.x) * Math.min(1, dt * 10);
    } else {
      anim.setLocomotion('idle', 1.0);
      modelRoot.rotation.x += (0 - modelRoot.rotation.x) * Math.min(1, dt * 10);
    }

    for (const m of materials) {
      const baseInt = m.userData?.baseEmissiveIntensity ?? 0.08;
      if (state === 'stun') {
        m.emissiveIntensity = 0.02;
      } else if (attackAnimLeft > 0) {
        m.emissiveIntensity = Math.min(0.65, baseInt + 0.32);
      } else {
        m.emissiveIntensity = baseInt;
      }
    }

    if (unit.catapultRig) {
      const { wheels, armPivot, boulder } = unit.catapultRig;
      if (state === 'run' || state === 'dash') {
        const wheelSpin = dt * (state === 'dash' ? 12 : 6.5);
        for (const w of wheels) w.rotation.x += wheelSpin;
      }
      const targetArmX = attackAnimLeft > 0.16 ? 1.15 : 0;
      armPivot.rotation.x += (targetArmX - armPivot.rotation.x) * Math.min(1, dt * 18);
      if (boulder) boulder.visible = attackAnimLeft <= 0.12;
    }

    anim.update(dt);
  }

  animateUnitHD2D(unit, state, attackAnimLeft, dt, elapsed) {
    const pivot = unit.spritePivot;
    const mesh = unit.spriteMesh;
    const mat = unit.spriteMat;

    pivot.lookAt(this.camera.position.x, pivot.position.y, this.camera.position.z);

    if (state === 'stun') {
      mat.color.setHex(0x888888);
      mesh.rotation.z = 0.38 * unit.facingSign;
      pivot.position.y = 0;
      mesh.scale.set(unit.facingSign, 0.92, 1);
      return;
    }
    mat.color.setHex(attackAnimLeft > 0 ? 0xffe4b5 : 0xffffff);

    if (state === 'dash') {
      pivot.position.y = 0.45;
      mesh.scale.set(unit.facingSign * 1.14, 0.9, 1);
      mesh.rotation.z = -0.22 * unit.facingSign;
    } else if (state === 'run') {
      pivot.position.y = Math.abs(Math.sin(elapsed * 13)) * 0.42;
      mesh.scale.set(unit.facingSign * 1.03, 0.97 + Math.sin(elapsed * 13) * 0.04, 1);
      mesh.rotation.z = -0.09 * unit.facingSign;
    } else if (attackAnimLeft > 0) {
      const pop = 1 + Math.sin((attackAnimLeft / 0.45) * Math.PI) * 0.18;
      pivot.position.y = 0.35 * Math.sin((attackAnimLeft / 0.45) * Math.PI);
      mesh.scale.set(unit.facingSign * pop, pop, 1);
      mesh.rotation.z = -0.14 * unit.facingSign;
    } else {
      const idleB = Math.sin(elapsed * 3.2);
      pivot.position.y = 0;
      mesh.scale.set(unit.facingSign, 1 + idleB * 0.025, 1);
      mesh.rotation.z = 0;
    }
  }

  disposeMixamoInstance(mixamoInst) {
    if (!mixamoInst) return;
    mixamoInst.anim?.dispose?.();
    if (Array.isArray(mixamoInst.materials)) {
      for (const m of mixamoInst.materials) m?.dispose?.();
      mixamoInst.materials.length = 0;
    }
  }

  disposeUnitObject(obj) {
    if (!obj) return;
    obj.traverse((child) => {
      const isMixamo = Boolean(child.userData?.isMixamoClone);
      if (child.geometry && !isMixamo) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!isMixamo && m.map && !this.isSharedTex(m.map)) m.map.dispose();
          m.dispose();
        }
      }
    });
  }

  disposeTempObject(obj, preserveSharedMap = false) {
    if (!obj) return;
    obj.traverse((child) => {
      const isMixamo = Boolean(child.userData?.isMixamoClone);
      if (child.geometry && !isMixamo) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!isMixamo && m.map && !preserveSharedMap && !this.isSharedTex(m.map)) m.map.dispose();
          m.dispose();
        }
      }
    });
  }

  isSharedTex(tex) {
    if (
      tex === this.shadowTex ||
      tex === this.softGlowDotTex ||
      tex === this.lavaTex ||
      tex === this.lavaCrustTex ||
      tex === this.skyTex ||
      tex === this.floorTextures?.map ||
      tex === this.floorTextures?.bumpMap ||
      tex === this.floorTextures?.emissiveMap
    ) {
      return true;
    }
    for (const rt of Object.values(this.ringTex || {})) {
      if (rt === tex) return true;
    }
    for (const t of this.sharedTextures.values()) {
      if (t === tex) return true;
    }
    return false;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    this.renderer?.domElement?.removeEventListener('pointerdown', this.onCanvasPointerDown);

    if (this.boss?.mixamo) this.disposeMixamoInstance(this.boss.mixamo);
    if (this.localUnit?.mixamo) this.disposeMixamoInstance(this.localUnit.mixamo);
    for (const entry of this.remotePlayers.values()) {
      if (entry.unit?.mixamo) this.disposeMixamoInstance(entry.unit.mixamo);
    }

    this.clearActiveAoes();
    this.clearBossChests();
    this.disposeUnitObject(this.scene);

    for (const tex of this.sharedTextures.values()) tex.dispose();
    this.sharedTextures.clear();
    for (const rt of Object.values(this.ringTex || {})) rt?.dispose?.();
    this.floorTextures?.map?.dispose?.();
    this.floorTextures?.bumpMap?.dispose?.();
    this.floorTextures?.emissiveMap?.dispose?.();
    this.shadowTex?.dispose?.();
    this.softGlowDotTex?.dispose?.();
    this.lavaTex?.dispose?.();
    this.lavaCrustTex?.dispose?.();
    this.skyTex?.dispose?.();
    this.envRenderTarget?.dispose?.();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement?.remove();
      this.renderer = null;
    }
    this.remotePlayers.clear();
    this.activeParticles = [];
    this.brazierLights = [];
    this.brazierFires = [];
  }
}
