/**
 * HeroStageCanvas.js — Hệ thống Đồ Họa H5 2.5D Đa Tầng dùng chung cho:
 * 1) Màn hình Nhân Vật & Chọn Class (Class HeroStageCanvas độc lập 60 FPS)
 * 2) Sân Khấu Đánh Boss 2.5D (export các hàm vẽ Trận Pháp 2 tầng, Cánh Năng Lượng,
 *    Vòng Thái Cực 6/6 SSR, Phát Quang Vũ Khí SR/SSR & Pháp Bảo Bay Quỹ Đạo 2.5D).
 */

import { BOSS_CLASSES } from '../../../shared/bossClasses.js';
import { hydrateBossItem } from '../../../shared/bossItems.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Chuẩn hóa toàn bộ dữ liệu ngoại hình (Hào quang / Cánh / Vũ khí / Pháp bảo) từ hồ sơ RPG!
 */
export function computeHeroVisualLoadout(rpgProfile = null, computedStats = null) {
  const eq = rpgProfile?.equipped || {};
  const weapon = eq.weapon ? hydrateBossItem(eq.weapon) : null;
  const armor = eq.armor ? hydrateBossItem(eq.armor) : null;
  const artifact = eq.artifact ? hydrateBossItem(eq.artifact) : null;

  let srCount = computedStats?.srCount ?? 0;
  let ssrCount = computedStats?.ssrCount ?? 0;
  let urCount = computedStats?.urCount ?? 0;
  if (!computedStats) {
    for (const item of Object.values(eq)) {
      if (!item) continue;
      if (item.rarity === 'SR') srCount += 1;
      if (item.rarity === 'SSR' || item.rarity === 'UR') ssrCount += 1;
      if (item.rarity === 'UR') urCount += 1;
    }
  }
  const srPlus = srCount + ssrCount;

  // Bậc Trận Pháp dưới chân:
  // 0: Xanh lam / bạc nhẹ
  // 1: Tím huyền ảo (1-2 món SR)
  // 2: Vàng cam rực lửa 2 tầng (>=3 món SR hoặc >=1 SSR)
  // 3: Thần Thánh Hoàng Kim - Đỏ (Full 6/6 SSR)
  // 4: TRẬN PHÁP LƯỢNG TỬ 3 TẦNG XANH ĐIỆN - HOÀNG KIM (>=1 món UR!)
  let runeTier = 0;
  if (urCount >= 1) runeTier = 4;
  else if (ssrCount >= 6) runeTier = 3;
  else if (ssrCount >= 1 || srCount >= 3) runeTier = 2;
  else if (srCount >= 1) runeTier = 1;

  // Lớp sau lưng (Cánh năng lượng / Pháp luân / Vòng Thái Cực / Cánh Hoàng Kim-Lượng Tử UR):
  let backTier = 0;
  if (urCount >= 1) backTier = 4;
  else if (ssrCount >= 6) backTier = 3;
  else if (armor?.rarity === 'SSR' || ssrCount >= 2) backTier = 2;
  else if (armor?.rarity === 'SR' || srPlus >= 3) backTier = 1;

  const orbitArtifact =
    artifact && (artifact.rarity === 'R' || artifact.rarity === 'SR' || artifact.rarity === 'SSR' || artifact.rarity === 'UR')
      ? {
          icon: artifact.icon,
          rarity: artifact.rarity === 'UR' ? 'SSR' : artifact.rarity,
          isUr: artifact.rarity === 'UR',
          enhanceLevel: artifact.enhanceLevel || 0,
          name: artifact.name,
        }
      : null;

  return {
    classId: BOSS_CLASSES[rpgProfile?.classId] ? rpgProfile.classId : 'knight',
    srCount,
    ssrCount,
    urCount,
    runeTier,
    backTier,
    weaponRarity: weapon?.rarity === 'UR' ? 'SSR' : weapon?.rarity || null,
    weaponIsUr: weapon?.rarity === 'UR',
    weaponEnhance: weapon?.rarity === 'UR' ? Math.max(20, (weapon?.enhanceLevel || 0) + 6) : weapon?.enhanceLevel || 0,
    orbitArtifact,
  };
}

/**
 * 1. VẼ TRẬN PHÁP 2.5D ĐA TẦNG (2 vòng hoa văn cổ ngữ xoay ngược chiều + cột sáng + sóng xung kích)
 * Thay thế hoàn toàn vòng tròn nét đứt cũ!
 */
export function drawMagicRuneCircle25D(ctx, x, y, rx, t, runeTier = 0, accentColor = '#38bdf8') {
  const palettes = {
    0: {
      primary: '#7dd3fc',
      secondary: '#94a3b8',
      core: 'rgba(125, 211, 252, 0.28)',
      mid: 'rgba(56, 189, 248, 0.12)',
      beam: 'rgba(125, 211, 252, 0.14)',
      particle: '#bae6fd',
    },
    1: {
      primary: '#d8b4fe',
      secondary: '#a855f7',
      core: 'rgba(192, 132, 252, 0.45)',
      mid: 'rgba(147, 51, 234, 0.22)',
      beam: 'rgba(168, 85, 247, 0.22)',
      particle: '#e9d5ff',
    },
    2: {
      primary: '#fde047',
      secondary: '#f97316',
      core: 'rgba(253, 224, 71, 0.62)',
      mid: 'rgba(249, 115, 22, 0.30)',
      beam: 'rgba(251, 191, 36, 0.28)',
      particle: '#fef08a',
    },
    3: {
      primary: '#fef08a',
      secondary: '#ef4444',
      core: 'rgba(254, 240, 138, 0.78)',
      mid: 'rgba(239, 68, 68, 0.38)',
      beam: 'rgba(253, 224, 71, 0.36)',
      particle: '#fde047',
    },
    4: {
      primary: '#22d3ee',
      secondary: '#fde047',
      tertiary: '#c084fc',
      core: 'rgba(34, 211, 238, 0.84)',
      mid: 'rgba(250, 204, 21, 0.42)',
      beam: 'rgba(56, 189, 248, 0.42)',
      particle: '#a5f3fc',
    },
  };
  const pal = palettes[runeTier] || palettes[0];

  // A. Cột ánh sáng mềm hắt từ dưới trận pháp lên thân nhân vật
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const beamH = rx * (runeTier >= 2 ? 2.25 : 1.7);
  const beamW = rx * 0.78;
  const beamGrad = ctx.createLinearGradient(x, y + 6, x, y - beamH);
  beamGrad.addColorStop(0, pal.beam);
  beamGrad.addColorStop(0.55, runeTier >= 2 ? 'rgba(249,115,22,0.08)' : 'rgba(148,163,184,0.04)');
  beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(x - beamW, y + 4);
  ctx.lineTo(x + beamW, y + 4);
  ctx.lineTo(x + beamW * 0.62, y - beamH);
  ctx.lineTo(x - beamW * 0.62, y - beamH);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // B. Trận pháp nghiêng 2.5D phối cảnh (scaleY = 0.33)
  ctx.save();
  ctx.translate(x, y + 4);
  ctx.scale(1, 0.33);
  ctx.globalCompositeOperation = 'lighter';

  // Nền phát sáng tỏa tròn
  const glow = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx * 1.35);
  glow.addColorStop(0, pal.core);
  glow.addColorStop(0.55, pal.mid);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Sóng xung kích lan nhẹ dưới chân (Tier 2, 3 & 4 UR)
  if (runeTier >= 2) {
    const waveCount = runeTier >= 3 ? 2 : 1;
    for (let w = 0; w < waveCount; w++) {
      const p = (t * 0.46 + w * 0.5) % 1;
      const wr = rx * (0.55 + p * 1.05);
      ctx.strokeStyle = w === 0 ? pal.primary : pal.secondary;
      ctx.globalAlpha = (1 - p) * 0.72;
      ctx.lineWidth = 3.8 * (1 - p * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, wr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Vòng Tầng 3 Độc Quyền cho bậc UR (vòng Lượng Tử Xanh-Tím ngoài cùng xoay nhanh!)
  if (runeTier === 4) {
    ctx.save();
    ctx.rotate(t * 1.15);
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([16, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, rx * 1.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Vòng ngoài xoay thuận chiều kim đồng hồ: 2 vành liền + 8 đỉnh bát giác + vạch cổ ngữ
  ctx.save();
  ctx.rotate(t * (runeTier >= 2 ? 0.62 : 0.42));
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = runeTier >= 2 ? 2.6 : 1.7;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = pal.secondary;
  ctx.lineWidth = runeTier >= 2 ? 1.8 : 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 0.88, 0, Math.PI * 2);
  ctx.stroke();

  // 16 vạch cổ ngữ & 8 viên ngọc trên vành ngoài
  const tickCount = 16;
  for (let i = 0; i < tickCount; i++) {
    const a = (i / tickCount) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    ctx.strokeStyle = i % 2 === 0 ? pal.primary : pal.secondary;
    ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(ca * rx * 0.88, sa * rx * 0.88);
    ctx.lineTo(ca * rx, sa * rx);
    ctx.stroke();

    if (i % 2 === 0) {
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(ca * rx * 0.94, sa * rx * 0.94, runeTier >= 2 ? 4.2 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Khung sao bát giác cổ ngữ (2 hình vuông xoay 45°)
  ctx.strokeStyle = pal.secondary;
  ctx.globalAlpha = runeTier >= 2 ? 0.72 : 0.48;
  ctx.lineWidth = 1.6;
  for (let sq = 0; sq < 2; sq++) {
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + sq * (Math.PI / 4);
      const px = Math.cos(a) * rx * 0.86;
      const py = Math.sin(a) * rx * 0.86;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  // Vòng trong xoay NGƯỢC chiều kim đồng hồ: Sao 6 cánh lục mang + lõi trận pháp
  ctx.save();
  ctx.rotate(-t * (runeTier >= 2 ? 0.95 : 0.6));
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = runeTier >= 2 ? 2.2 : 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 0.64, 0, Math.PI * 2);
  ctx.stroke();

  // 2 tam giác lồng nhau (Lục Mang Trận)
  ctx.strokeStyle = runeTier >= 2 ? pal.primary : accentColor || pal.primary;
  ctx.globalAlpha = runeTier >= 2 ? 0.85 : 0.55;
  ctx.lineWidth = 1.6;
  for (let tri = 0; tri < 2; tri++) {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 + tri * Math.PI;
      const px = Math.cos(a) * rx * 0.62;
      const py = Math.sin(a) * rx * 0.62;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  ctx.strokeStyle = pal.secondary;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  // C. Hạt linh khí bay lên từ mặt trận pháp (Tier 1+)
  if (runeTier >= 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pCount = runeTier === 3 ? 14 : runeTier === 2 ? 10 : 6;
    for (let i = 0; i < pCount; i++) {
      const cyc = (t * (0.42 + (i % 3) * 0.14) + i / pCount) % 1;
      const ang = i * 2.39996 + t * 0.9;
      const px = x + Math.cos(ang) * rx * (0.35 + (i % 4) * 0.14);
      const py = y - cyc * rx * 2.05;
      const size = (runeTier >= 2 ? 3.2 : 2.4) * (1 - cyc * 0.5);
      ctx.globalAlpha = Math.sin(cyc * Math.PI) * 0.9;
      ctx.fillStyle = i % 2 === 0 ? pal.particle : pal.secondary;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * 2. VẼ LỚP SAU LƯNG (VẼ DƯỚI NHÂN VẬT):
 * - Tier 1 (Áo Giáp SR hoặc >=3 món SR): Pháp Luân Tím xoay chậm + Cánh năng lượng tím mờ vẫy nhịp
 * - Tier 2 (Áo Giáp SSR hoặc >=2 món SSR): Đôi Cánh Năng Lượng Hoàng Kim rực lửa nhiều lớp lông mềm
 * - Tier 3 (Full 6/6 SSR): Cánh Hoàng Kim + Vòng Thái Cực / Long Hồn phát sáng lớn sau lưng!
 */
export function drawHeroBackWingsAndHalo(ctx, x, y, drawW, drawH, t, backTier = 0) {
  if (!backTier || backTier <= 0) return;

  const cx = x;
  const cy = y - drawH * 0.56;
  const isUrWings = backTier >= 4;
  const wingSpan = drawW * (isUrWings ? 1.24 : backTier >= 2 ? 0.98 : 0.76);
  const flap = Math.sin(t * 3.1) * (isUrWings ? 0.13 : 0.11);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // A. Vòng Pháp Luân Tím (Tier 1), Vòng Thái Cực (Tier 3) hoặc Vòng Lượng Tử Hoàng Kim UR (Tier 4!)
  if (backTier === 1 || backTier >= 3) {
    const haloR = drawH * (isUrWings ? 0.52 : backTier === 3 ? 0.44 : 0.33);
    const colA = isUrWings ? '#22d3ee' : backTier === 3 ? '#fef08a' : '#d8b4fe';
    const colB = isUrWings ? '#fde047' : backTier === 3 ? '#f97316' : '#9333ea';

    ctx.save();
    ctx.translate(cx, cy - drawH * 0.04);

    // Hào quang tỏa nền
    const hGlow = ctx.createRadialGradient(0, 0, haloR * 0.15, 0, 0, haloR * 1.35);
    hGlow.addColorStop(0, backTier === 3 ? 'rgba(254, 240, 138, 0.32)' : 'rgba(192, 132, 252, 0.24)');
    hGlow.addColorStop(0.65, backTier === 3 ? 'rgba(249, 115, 22, 0.16)' : 'rgba(126, 34, 206, 0.12)');
    hGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hGlow;
    ctx.beginPath();
    ctx.arc(0, 0, haloR * 1.35, 0, Math.PI * 2);
    ctx.fill();

    // Vòng pháp luân xoay chậm
    ctx.rotate(t * (backTier === 3 ? 0.55 : 0.45));
    ctx.strokeStyle = colA;
    ctx.lineWidth = backTier === 3 ? 3.2 : 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = colB;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, haloR * 0.84, 0, Math.PI * 2);
    ctx.stroke();

    // 8 cánh sen / ấn cổ ngữ xung quanh vòng
    const spokes = 8;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      const sx = Math.cos(a) * haloR;
      const sy = Math.sin(a) * haloR;
      ctx.fillStyle = i % 2 === 0 ? colA : colB;
      ctx.beginPath();
      ctx.arc(sx, sy, backTier === 3 ? 5.2 : 3.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = colB;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * haloR * 0.42, Math.sin(a) * haloR * 0.42);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Biểu tượng Thái Cực / Long Hồn xoay ở tâm (Full 6/6 SSR)
    if (backTier === 3) {
      const tr = haloR * 0.46;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, tr, 0, Math.PI * 2);
      ctx.stroke();

      // Đường cong âm dương S phát sáng
      ctx.beginPath();
      ctx.arc(0, -tr * 0.5, tr * 0.5, -Math.PI / 2, Math.PI / 2);
      ctx.arc(0, tr * 0.5, tr * 0.5, -Math.PI / 2, Math.PI / 2, true);
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, -tr * 0.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(0, tr * 0.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // B. Đôi Cánh Năng Lượng (Tím mờ Tier 1, Hoàng Kim Tier 2-3, Cánh Hoàng Kim-Lượng Tử UR Khổng Lồ Tier 4!)
  const isGoldWings = backTier >= 2;
  const feathers = isUrWings ? 8 : isGoldWings ? 6 : 4;

  const coreGlow = ctx.createRadialGradient(cx, cy, 8, cx, cy, wingSpan * 0.9);
  if (isUrWings) {
    coreGlow.addColorStop(0, 'rgba(165, 243, 252, 0.52)');
    coreGlow.addColorStop(0.45, 'rgba(250, 204, 21, 0.28)');
    coreGlow.addColorStop(0.78, 'rgba(168, 85, 247, 0.16)');
    coreGlow.addColorStop(1, 'rgba(0,0,0,0)');
  } else if (isGoldWings) {
    coreGlow.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
    coreGlow.addColorStop(0.5, 'rgba(249, 115, 22, 0.16)');
    coreGlow.addColorStop(1, 'rgba(0,0,0,0)');
  } else {
    coreGlow.addColorStop(0, 'rgba(216, 180, 254, 0.24)');
    coreGlow.addColorStop(0.55, 'rgba(147, 51, 234, 0.10)');
    coreGlow.addColorStop(1, 'rgba(0,0,0,0)');
  }
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, wingSpan * 0.9, 0, Math.PI * 2);
  ctx.fill();

  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + dir * drawW * 0.08, cy + drawH * 0.02);
    ctx.scale(dir, 1);
    ctx.rotate(flap);

    for (let f = 0; f < feathers; f++) {
      const ratio = f / Math.max(1, feathers - 1);
      const featherLen = wingSpan * (1.06 - ratio * 0.34);
      const baseAngle = -0.74 + ratio * 1.15 + Math.sin(t * 3.1 - f * 0.35) * 0.04;
      const tipX = Math.cos(baseAngle) * featherLen;
      const tipY = Math.sin(baseAngle) * featherLen - (1 - ratio) * drawH * 0.16;
      const cp1X = tipX * 0.45;
      const cp1Y = tipY * 0.45 - featherLen * 0.22;
      const cp2X = tipX * 0.52;
      const cp2Y = tipY * 0.52 + featherLen * 0.1;

      const grad = ctx.createLinearGradient(0, 0, tipX, tipY);
      if (isUrWings) {
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
        grad.addColorStop(0.28, f % 2 === 0 ? 'rgba(34, 211, 238, 0.85)' : 'rgba(253, 224, 71, 0.85)');
        grad.addColorStop(0.68, f % 2 === 0 ? 'rgba(168, 85, 247, 0.55)' : 'rgba(249, 115, 22, 0.55)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.04)');
      } else if (isGoldWings) {
        grad.addColorStop(0, 'rgba(255, 251, 235, 0.85)');
        grad.addColorStop(0.35, 'rgba(253, 224, 71, 0.68)');
        grad.addColorStop(0.75, 'rgba(249, 115, 22, 0.45)');
        grad.addColorStop(1, 'rgba(239, 68, 68, 0.02)');
      } else {
        grad.addColorStop(0, 'rgba(243, 232, 255, 0.65)');
        grad.addColorStop(0.45, 'rgba(192, 132, 252, 0.42)');
        grad.addColorStop(1, 'rgba(126, 34, 206, 0.02)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(cp1X, cp1Y, tipX, tipY);
      ctx.quadraticCurveTo(cp2X, cp2Y, 0, 8);
      ctx.closePath();
      ctx.fill();

      // Sống lông ánh sáng mảnh sắc nét bên trong
      ctx.strokeStyle = isGoldWings ? 'rgba(255, 251, 235, 0.55)' : 'rgba(233, 213, 255, 0.38)';
      ctx.lineWidth = isGoldWings ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.quadraticCurveTo((cp1X + cp2X) * 0.5, (cp1Y + cp2Y) * 0.5, tipX * 0.94, tipY * 0.94);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * 3. PHÁP BẢO HỘ THÂN BAY QUỸ ĐẠO ELIP 2.5D QUANH NHÂN VẬT:
 * - pass = 'back': vẽ nửa vòng phía sau lưng nhân vật (nhỏ hơn ~15%, mờ nhẹ)
 * - pass = 'front': vẽ nửa vòng phía trước người (to sáng hơn, có đuôi vệt sáng)
 */
export function drawOrbitingArtifact25D(ctx, x, y, drawW, drawH, t, artifactImg, artifact, pass = 'front') {
  if (!artifact || !artifact.icon) return;
  const speed = artifact.rarity === 'SSR' ? 1.75 : artifact.rarity === 'SR' ? 1.45 : 1.2;
  const angle = t * speed;
  const sinA = Math.sin(angle);
  const isFront = sinA >= 0;
  if ((pass === 'front' && !isFront) || (pass === 'back' && isFront)) return;

  const rx = drawW * 0.64;
  const ry = drawH * 0.13;
  const cy = y - drawH * 0.52;
  const tilt = -0.14;

  const computePos = (a) => {
    const ox = Math.cos(a) * rx;
    const oy = Math.sin(a) * ry;
    return {
      px: x + ox * Math.cos(tilt) - oy * Math.sin(tilt),
      py: cy + ox * Math.sin(tilt) + oy * Math.cos(tilt),
    };
  };

  const { px, py } = computePos(angle);
  const depthScale = isFront ? 1.0 + sinA * 0.14 : 0.85 + (sinA + 1) * 0.06;
  const baseSize = clamp(drawH * 0.17, 26, 48) * depthScale;
  const rarCol =
    artifact.rarity === 'SSR' ? '#fde047' : artifact.rarity === 'SR' ? '#c084fc' : '#38bdf8';
  const rarGlow =
    artifact.rarity === 'SSR'
      ? 'rgba(250, 204, 21, 0.72)'
      : artifact.rarity === 'SR'
      ? 'rgba(192, 132, 252, 0.65)'
      : 'rgba(56, 189, 248, 0.58)';

  ctx.save();
  ctx.globalAlpha = isFront ? 1.0 : 0.78;

  // Đuôi vệt sáng quỹ đạo (Comet Tail)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const tailSteps = 8;
  for (let i = 1; i <= tailSteps; i++) {
    const p = computePos(angle - i * 0.13);
    const f = 1 - i / (tailSteps + 1);
    ctx.fillStyle = rarCol;
    ctx.globalAlpha = f * (isFront ? 0.52 : 0.28);
    ctx.beginPath();
    ctx.arc(p.px, p.py, baseSize * 0.28 * f, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hào quang tròn quanh Pháp Bảo
  const orbGlow = ctx.createRadialGradient(px, py, baseSize * 0.15, px, py, baseSize * 0.95);
  orbGlow.addColorStop(0, rarGlow);
  orbGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = isFront ? 0.9 : 0.55;
  ctx.fillStyle = orbGlow;
  ctx.beginPath();
  ctx.arc(px, py, baseSize * 0.95, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Icon Pháp Bảo cắt tròn bo viền sáng
  const half = baseSize * 0.5;
  ctx.save();
  ctx.beginPath();
  ctx.arc(px, py, half, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (artifactImg && artifactImg.complete && artifactImg.naturalWidth > 0) {
    ctx.drawImage(artifactImg, px - half, py - half, baseSize, baseSize);
  } else {
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(px - half, py - half, baseSize, baseSize);
  }
  ctx.restore();

  ctx.strokeStyle = rarCol;
  ctx.lineWidth = artifact.rarity === 'SSR' ? 2.4 : 1.8;
  ctx.beginPath();
  ctx.arc(px, py, half, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

/**
 * 4. PHÁT QUANG TRỰC TIẾP TRÊN VŨ KHÍ NHÂN VẬT ĐANG CẦM (globalCompositeOperation = 'lighter')
 * Vẽ ngay trong hệ tọa độ đã transform theo nhịp thở/nghiêng của nhân vật để dính chặt vào đầu vũ khí!
 * - Vũ khí SR: Luồng khí tím + tia sáng nhỏ lấp lánh dọc lưỡi vũ khí
 * - Vũ khí SSR: Hào quang lửa vàng / tia sét thần bùng sáng + hạt năng lượng bay tản ra
 * - Cường hóa +10 / +15: Tăng bán kính sáng, thêm tia sét góc & chói rực rỡ hơn rõ rệt!
 */
export function drawWeaponGlowFX(
  ctx,
  drawX,
  drawY,
  drawW,
  drawH,
  t,
  classId,
  weaponRarity,
  weaponEnhance = 0
) {
  if (weaponRarity !== 'SR' && weaponRarity !== 'SSR') return;
  const cls = BOSS_CLASSES[classId] || BOSS_CLASSES.knight;
  const anc = cls.weaponAnchor || { x: 0.72, y: 0.55, angle: 0.2, length: 0.32 };

  const isSSR = weaponRarity === 'SSR';
  const enh = Math.max(0, Number(weaponEnhance) || 0);
  const enhScale = enh >= 15 ? 1.65 : enh >= 10 ? 1.32 : 1.0 + enh * 0.025;

  const anchors = [{ x: anc.x, y: anc.y, angle: anc.angle || 0, len: anc.length || 0.32 }];
  if (typeof anc.x2 === 'number' && typeof anc.y2 === 'number') {
    anchors.push({
      x: anc.x2,
      y: anc.y2,
      angle: anc.angle2 ?? anc.angle ?? 0,
      len: (anc.length || 0.28) * 0.72,
    });
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let idx = 0; idx < anchors.length; idx++) {
    const a = anchors[idx];
    const wx = drawX + a.x * drawW;
    const wy = drawY + a.y * drawH;
    const halfLen = a.len * drawW * 0.5 * (0.9 + enhScale * 0.14);
    const radius = drawW * (isSSR ? 0.16 : 0.12) * enhScale;
    const pulse = 0.84 + Math.sin(t * (isSSR ? 7.5 : 5.2) + idx) * 0.16;

    // A. Luồng khí sáng chạy dọc lưỡi vũ khí
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(a.angle);

    const bladeGrad = ctx.createLinearGradient(-halfLen, 0, halfLen, 0);
    if (isSSR) {
      bladeGrad.addColorStop(0, 'rgba(249, 115, 22, 0)');
      bladeGrad.addColorStop(0.35, `rgba(251, 146, 60, ${(0.52 * pulse).toFixed(3)})`);
      bladeGrad.addColorStop(0.65, `rgba(254, 240, 138, ${(0.78 * pulse).toFixed(3)})`);
      bladeGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    } else {
      bladeGrad.addColorStop(0, 'rgba(147, 51, 234, 0)');
      bladeGrad.addColorStop(0.4, `rgba(192, 132, 252, ${(0.5 * pulse).toFixed(3)})`);
      bladeGrad.addColorStop(0.7, `rgba(232, 121, 249, ${(0.62 * pulse).toFixed(3)})`);
      bladeGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    }
    ctx.fillStyle = bladeGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, halfLen, radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Quả cầu lửa / thần lực bùng sáng ngay đầu vũ khí
    const core = ctx.createRadialGradient(halfLen * 0.25, 0, 2, halfLen * 0.25, 0, radius * 1.15);
    if (isSSR) {
      core.addColorStop(0, `rgba(255, 255, 240, ${(0.9 * pulse).toFixed(3)})`);
      core.addColorStop(0.38, `rgba(253, 224, 71, ${(0.62 * pulse).toFixed(3)})`);
      core.addColorStop(0.72, `rgba(249, 115, 22, ${(0.34 * pulse).toFixed(3)})`);
      core.addColorStop(1, 'rgba(239, 68, 68, 0)');
    } else {
      core.addColorStop(0, `rgba(250, 245, 255, ${(0.75 * pulse).toFixed(3)})`);
      core.addColorStop(0.45, `rgba(192, 132, 252, ${(0.45 * pulse).toFixed(3)})`);
      core.addColorStop(1, 'rgba(126, 34, 206, 0)');
    }
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(halfLen * 0.25, 0, radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Tia chớp 4 cánh (Starburst) ở mũi vũ khí (rực rỡ nhất khi SSR hoặc +10/+15!)
    const starSize = radius * (enh >= 15 ? 1.15 : isSSR ? 0.85 : 0.58) * pulse;
    ctx.strokeStyle = isSSR ? '#fef08a' : '#e9d5ff';
    ctx.lineWidth = isSSR ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(halfLen * 0.25 - starSize, 0);
    ctx.lineTo(halfLen * 0.25 + starSize, 0);
    ctx.moveTo(halfLen * 0.25, -starSize * 0.82);
    ctx.lineTo(halfLen * 0.25, starSize * 0.82);
    ctx.stroke();

    // Tia sét thần giật quanh lưỡi vũ khí khi SSR hoặc cường hóa >= +10!
    if (isSSR || enh >= 10) {
      const boltCount = enh >= 15 ? 3 : isSSR ? 2 : 1;
      for (let b = 0; b < boltCount; b++) {
        const phase = Math.floor(t * 14 + b * 3.7);
        ctx.strokeStyle = isSSR ? (b % 2 === 0 ? '#fef08a' : '#38bdf8') : '#e879f9';
        ctx.lineWidth = enh >= 15 ? 2.2 : 1.5;
        ctx.beginPath();
        const startX = -halfLen * 0.65;
        ctx.moveTo(startX, 0);
        for (let s = 1; s <= 4; s++) {
          const bx = startX + (halfLen * 1.45 * s) / 4;
          const by = Math.sin(phase * 1.9 + s * 2.7 + b) * radius * 0.44;
          ctx.lineTo(bx, by);
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    // B. Các hạt năng lượng / tàn lửa bay tản ra từ vũ khí
    const sparkCount = isSSR ? (enh >= 15 ? 10 : 7) : 4;
    for (let k = 0; k < sparkCount; k++) {
      const cyc = (t * (0.95 + (k % 3) * 0.28) + k / sparkCount + idx * 0.3) % 1;
      const spreadA = a.angle + (k - sparkCount * 0.5) * 0.42;
      const dist = radius * (0.3 + cyc * 1.45);
      const px = wx + Math.cos(spreadA) * dist;
      const py = wy + Math.sin(spreadA) * dist - cyc * 24;
      ctx.globalAlpha = (1 - cyc) * 0.92;
      ctx.fillStyle = isSSR ? (k % 2 === 0 ? '#fef08a' : '#fb923c') : '#e879f9';
      ctx.beginPath();
      ctx.arc(px, py, (isSSR ? 3.2 : 2.3) * (1 - cyc * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

/**
 * 5. COMPONENT CANVAS 2D ĐỘC LẬP CHO ĐÀI ĐỨNG NHÂN VẬT (HUB NHÂN VẬT & MÀN CHỌN CLASS)
 * Tích hợp đầy đủ:
 * - Trận Pháp 2.5D Đa Tầng xoay ngược chiều
 * - Cánh Năng Lượng & Vòng Thái Cực sau lưng
 * - Pháp Bảo 2.5D bay quanh (chia lớp sau/trước nhân vật)
 * - Live2D giả lập: Nhún thở scaleY 1.00->1.03, nghiêng tự nhiên ±1.2°, ánh sáng phản chiếu lướt giáp mỗi 4s
 * - Phát quang trực tiếp lên Vũ Khí SR/SSR
 * - Hiệu ứng Cột Sáng Nâng Cấp nổ bung từ chân + chữ +LỰC CHIẾN khi vừa mặc đồ SR/SSR!
 */
export class HeroStageCanvas {
  constructor(hostEl, options = {}) {
    this.hostEl = hostEl;
    this.loadout = options.loadout || {
      classId: 'knight',
      runeTier: 0,
      backTier: 0,
      weaponRarity: null,
      weaponEnhance: 0,
      orbitArtifact: null,
    };

    this.canvas = null;
    this.ctx = null;
    this.sheenCanvas = document.createElement('canvas');
    this.sheenCtx = this.sheenCanvas.getContext('2d');
    this.width = 360;
    this.height = 420;
    this.dpr = 1;
    this.elapsed = 0;
    this.lastTimeMs = performance.now();
    this.rafId = null;
    this.disposed = false;

    this.heroImg = null;
    this.heroImgSrc = '';
    this.artifactImg = null;
    this.artifactImgSrc = '';

    // Hiệu ứng cột sáng nâng cấp khi vừa mặc đồ mới!
    this.equipBurst = null;

    this.initCanvas();
    this.syncImages();
    this.loop(this.lastTimeMs);
  }

  initCanvas() {
    if (!this.hostEl) return;
    this.hostEl.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.className = 'brpg-hero-stage-canvas';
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
    const w = Math.max(200, Math.floor(rect.width || 360));
    const h = Math.max(240, Math.floor(rect.height || 400));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
  }

  setLoadout(loadout) {
    if (!loadout) return;
    this.loadout = { ...this.loadout, ...loadout };
    this.syncImages();
  }

  syncImages() {
    const cls = BOSS_CLASSES[this.loadout.classId] || BOSS_CLASSES.knight;
    if (cls.image !== this.heroImgSrc) {
      this.heroImgSrc = cls.image;
      const img = new Image();
      img.decoding = 'async';
      img.src = cls.image;
      this.heroImg = img;
    }

    const artSrc = this.loadout.orbitArtifact?.icon || '';
    if (artSrc !== this.artifactImgSrc) {
      this.artifactImgSrc = artSrc;
      if (artSrc) {
        const aImg = new Image();
        aImg.decoding = 'async';
        aImg.src = artSrc;
        this.artifactImg = aImg;
      } else {
        this.artifactImg = null;
      }
    }
  }

  /**
   * Nổ cột sáng nâng cấp từ chân nhân vật lên + chữ +LỰC CHIẾN nhảy lên khi vừa mặc đồ SR/SSR!
   */
  triggerEquipBurst({ deltaCp = 0, rarity = 'SSR', itemName = '' } = {}) {
    const color =
      rarity === 'SSR' ? '#fde047' : rarity === 'SR' ? '#c084fc' : rarity === 'R' ? '#38bdf8' : '#e2e8f0';
    const sparks = [];
    for (let i = 0; i < 28; i++) {
      sparks.push({
        x: (Math.random() - 0.5) * 140,
        y: 0,
        vx: (Math.random() - 0.5) * 90,
        vy: -(160 + Math.random() * 260),
        size: 2.5 + Math.random() * 4,
      });
    }
    this.equipBurst = {
      elapsed: 0,
      duration: 1.45,
      color,
      rarity,
      deltaCp,
      itemName,
      sparks,
    };
  }

  loop(nowMs) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.elapsed += dt;

    if (this.equipBurst) {
      this.equipBurst.elapsed += dt;
      for (const s of this.equipBurst.sparks) {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy *= Math.pow(0.28, dt);
      }
      if (this.equipBurst.elapsed >= this.equipBurst.duration) {
        this.equipBurst = null;
      }
    }

    this.render();
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;

    const W = this.width;
    const H = this.height;
    const t = this.elapsed;
    const lo = this.loadout;
    const cls = BOSS_CLASSES[lo.classId] || BOSS_CLASSES.knight;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, W, H);

    const footX = W * 0.5;
    const footY = H * 0.87;
    const runeRx = clamp(W * 0.37, 88, 158);

    const img = this.heroImg;
    const aspect = img && img.complete && img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : 0.78;
    const maxH = H * 0.76;
    const maxW = W * 0.78;
    let drawH = maxH;
    let drawW = drawH * aspect;
    if (drawW > maxW) {
      drawW = maxW;
      drawH = drawW / aspect;
    }

    // 1. TRẬN PHÁP 2.5D ĐA TẦNG DƯỚI CHÂN
    drawMagicRuneCircle25D(ctx, footX, footY, runeRx, t, lo.runeTier || 0, cls.color);

    // 2. LỚP SAU LƯNG: CÁNH NĂNG LƯỢNG & PHÁP LUÂN / VÒNG THÁI CỰC
    drawHeroBackWingsAndHalo(ctx, footX, footY, drawW, drawH, t, lo.backTier || 0);

    // 3. PHÁP BẢO BAY QUỸ ĐẠO (NỬA VÒNG PHÍA SAU NHÂN VẬT)
    if (lo.orbitArtifact) {
      drawOrbitingArtifact25D(ctx, footX, footY, drawW, drawH, t, this.artifactImg, lo.orbitArtifact, 'back');
    }

    // Bóng chân tiếp đất
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(footX, footY + 4, drawW * 0.34, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4. NHÂN VẬT LIVE2D GIẢ LẬP: nhún thở scaleY (1.00 -> 1.03) + nghiêng ±1.2° + ánh sáng lướt giáp mỗi 4s + Phát quang vũ khí
    const breathePhase = (Math.sin(t * 2.5) + 1) * 0.5; // 0..1
    const scaleY = 1.0 + breathePhase * 0.03;
    const scaleX = 1.0 - breathePhase * 0.01;
    const swayRad = Math.sin(t * 1.45) * ((1.2 * Math.PI) / 180);

    ctx.save();
    ctx.translate(footX, footY);
    ctx.rotate(swayRad);
    ctx.scale(scaleX, scaleY);

    const dx = -drawW * 0.5;
    const dy = -drawH * 0.96;

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, dx, dy, drawW, drawH);

      // Hiệu ứng ánh sáng phản chiếu lướt nhẹ qua giáp mỗi 4 giây (masked đúng dáng nhân vật!)
      const sheenCycle = t % 4.0;
      if (sheenCycle < 0.72) {
        const sp = sheenCycle / 0.72;
        this.drawArmorSheenSweep(ctx, img, dx, dy, drawW, drawH, sp);
      }
    }

    // PHÁT QUANG TRỰC TIẾP TRÊN VŨ KHÍ ĐANG CẦM (dính chặt vào tọa độ vũ khí!)
    drawWeaponGlowFX(ctx, dx, dy, drawW, drawH, t, lo.classId, lo.weaponRarity, lo.weaponEnhance);

    ctx.restore();

    // 5. PHÁP BẢO BAY QUỸ ĐẠO (NỬA VÒNG PHÍA TRƯỚC NHÂN VẬT)
    if (lo.orbitArtifact) {
      drawOrbitingArtifact25D(ctx, footX, footY, drawW, drawH, t, this.artifactImg, lo.orbitArtifact, 'front');
    }

    // 6. HIỆU ỨNG CỘT SÁNG NÂNG CẤP & +LỰC CHIẾN KHI VỪA BẤM MẶC ĐỒ!
    if (this.equipBurst) {
      this.drawEquipBurst(ctx, footX, footY, W, H);
    }

    ctx.restore();
  }

  drawArmorSheenSweep(ctx, img, dx, dy, dw, dh, progress) {
    const tw = Math.max(48, Math.min(240, Math.round(dw * 0.55)));
    const th = Math.max(48, Math.min(280, Math.round(dh * 0.55)));
    if (this.sheenCanvas.width !== tw || this.sheenCanvas.height !== th) {
      this.sheenCanvas.width = tw;
      this.sheenCanvas.height = th;
    }
    const sctx = this.sheenCtx;
    sctx.clearRect(0, 0, tw, th);
    sctx.globalCompositeOperation = 'source-over';
    sctx.drawImage(img, 0, 0, tw, th);

    sctx.globalCompositeOperation = 'source-atop';
    const sx = -tw * 0.4 + progress * tw * 1.8;
    const grad = sctx.createLinearGradient(sx - tw * 0.25, 0, sx + tw * 0.25, th * 0.45);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.5, 'rgba(255, 250, 220, 0.32)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, tw, th);
    sctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(this.sheenCanvas, dx, dy, dw, dh);
    ctx.restore();
  }

  drawEquipBurst(ctx, footX, footY, W, H) {
    const b = this.equipBurst;
    const p = clamp(b.elapsed / b.duration, 0, 1);
    const pillarAlpha = p < 0.2 ? p / 0.2 : Math.max(0, 1 - (p - 0.2) / 0.55);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Cột sáng nâng cấp nổ bung từ chân lên đỉnh màn hình
    if (pillarAlpha > 0.01) {
      const colW = W * (0.28 + p * 0.16);
      const grad = ctx.createLinearGradient(footX, footY + 10, footX, 0);
      grad.addColorStop(0, b.color);
      grad.addColorStop(0.5, b.color);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = pillarAlpha * 0.58;
      ctx.fillStyle = grad;
      ctx.fillRect(footX - colW * 0.5, 0, colW, footY + 12);

      // Sóng xung kích dưới chân
      ctx.save();
      ctx.translate(footX, footY + 4);
      ctx.scale(1, 0.34);
      ctx.globalAlpha = pillarAlpha * 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6 * pillarAlpha;
      ctx.beginPath();
      ctx.arc(0, 0, 45 + p * W * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Hạt sáng bắn tung lên trời
    for (const s of b.sparks) {
      ctx.globalAlpha = Math.max(0, 1 - p * 1.15);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(footX + s.x, footY + s.y, s.size * (1 - p * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Chữ +LỰC CHIẾN nhảy lên nổi bật
    if (b.deltaCp !== 0) {
      const txtAlpha = p < 0.72 ? 1 : Math.max(0, 1 - (p - 0.72) / 0.28);
      const pop = p < 0.16 ? 0.7 + (p / 0.16) * 0.55 : 1.05;
      const ty = footY - H * 0.52 - p * 54;
      const isUp = b.deltaCp > 0;
      const txt = isUp
        ? `⚔️ +${Math.floor(b.deltaCp).toLocaleString('vi-VN')} LỰC CHIẾN!`
        : `⚔️ ${Math.floor(b.deltaCp).toLocaleString('vi-VN')} LỰC CHIẾN`;

      ctx.save();
      ctx.translate(footX, ty);
      ctx.scale(pop, pop);
      ctx.globalAlpha = txtAlpha;
      ctx.font = '900 18px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1c0a00';
      ctx.lineWidth = 6;
      ctx.strokeText(txt, 0, 0);
      ctx.fillStyle = isUp ? '#fde047' : '#fca5a5';
      ctx.fillText(txt, 0, 0);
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
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.hostEl) this.hostEl.innerHTML = '';
    this.canvas = null;
    this.ctx = null;
  }
}
