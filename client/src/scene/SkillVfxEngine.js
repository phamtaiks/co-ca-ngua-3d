/**
 * SkillVfxEngine.js — Động cơ Hiệu Ứng Chiêu Thức chuẩn Anime / Game H5 cho đủ 6 Class!
 * Dùng chung cho:
 *  1) Sân Khấu Đánh Boss 2.5D (SuThiArena25D.js)
 *  2) Khung Live Preview trong Tab Kỹ Năng Chiến Đấu (SkillPreviewCanvas)
 *
 * Hỗ trợ: globalCompositeOperation = 'lighter', pool hạt giới hạn <= 250 hạt (60 FPS mượt Mobile),
 * Camera Zoom (1.0 -> 1.12), Hit-Stop 60ms, Screen Shake, Blackout Judgement Cut,
 * Cự Kiếm Dung Nham, Rồng Sét, Đầu Xích Long, Mưa 40+ Phi Kiếm Thái Cực, Hổ Lửa Phần Thiên!
 */

import { BOSS_CLASSES } from '../../../shared/bossClasses.js';
import { drawMagicRuneCircle25D } from './HeroStageCanvas.js';

const MAX_PARTICLES = 250;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function fmtNum(n) {
  return Math.floor(Number(n) || 0).toLocaleString('vi-VN');
}

export class SkillVfxEngine {
  constructor() {
    this.elapsed = 0;
    this.particles = [];
    this.shockwaves = [];
    this.slashes = [];
    this.bolts = [];
    this.projectiles = [];
    this.pillars = [];
    this.groundFx = []; // cracks, bagua, thunder_field, fire_tornado
    this.spectacles = []; // giant_sword, thunder_dragon, crimson_dragon, judgement_cut, sky_taiji, flame_tiger
    this.heroBuffFx = []; // knight_shield, berserk_flame, void_eye
    this.scheduled = [];

    // Camera & Screen feedback
    this.cameraZoom = 1.0;
    this.targetZoom = 1.0;
    this.zoomHoldTimer = 0;
    this.shakeTime = 0;
    this.shakeDuration = 0.25;
    this.shakePower = 0;
    this.hitStopTimer = 0;
    this.blackoutAlpha = 0;
    this.blackoutTarget = 0;
    this.blackoutHold = 0;
    this.flashAlpha = 0;
    this.flashColor = '#ffffff';
  }

  clear() {
    this.particles.length = 0;
    this.shockwaves.length = 0;
    this.slashes.length = 0;
    this.bolts.length = 0;
    this.projectiles.length = 0;
    this.pillars.length = 0;
    this.groundFx.length = 0;
    this.spectacles.length = 0;
    this.heroBuffFx.length = 0;
    this.scheduled.length = 0;
    this.cameraZoom = 1.0;
    this.targetZoom = 1.0;
    this.blackoutAlpha = 0;
    this.blackoutHold = 0;
    this.flashAlpha = 0;
  }

  triggerShake(power = 10, duration = 0.25) {
    this.shakePower = Math.max(this.shakePower, power);
    this.shakeDuration = Math.max(duration, 0.1);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  triggerZoom(target = 1.1, holdSec = 0.45) {
    this.targetZoom = Math.max(this.targetZoom, clamp(target, 1.0, 1.14));
    this.zoomHoldTimer = Math.max(this.zoomHoldTimer, holdSec);
  }

  triggerBlackout(alpha = 0.68, holdSec = 0.35) {
    this.blackoutTarget = Math.max(this.blackoutTarget, alpha);
    this.blackoutHold = Math.max(this.blackoutHold, holdSec);
  }

  triggerFlash(color = '#ffffff', alpha = 0.38) {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  triggerHitStop(sec = 0.06) {
    this.hitStopTimer = Math.max(this.hitStopTimer, sec);
  }

  spawnParticles(x, y, count, { color = '#fde047', color2 = '#f97316', speed = 220, size = 4, gravity = 320, life = 0.55 } = {}) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.95);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 45,
        size: size * (0.55 + Math.random() * 0.85),
        color: i % 2 === 0 ? color : color2,
        gravity,
        life,
        maxLife: life,
      });
    }
  }

  spawnShockwave(x, y, radius, color, { lineWidth = 8, duration = 0.36, flat25d = false } = {}) {
    this.shockwaves.push({ x, y, radius, color, lineWidth, duration, elapsed: 0, flat25d });
  }

  spawnSlash(x, y, radius, color, angle = 0, { core = '#ffffff', thickness = 20, duration = 0.26 } = {}) {
    this.slashes.push({ x, y, radius, color, core, angle, thickness, duration, elapsed: 0 });
  }

  spawnBolt(x0, y0, x1, y1, color = '#38bdf8', { width = 7, duration = 0.26, jitter = 22 } = {}) {
    const pts = [{ x: x0, y: y0 }];
    const segs = 7;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segs; i++) {
      const f = i / segs;
      const off = (Math.random() - 0.5) * 2 * jitter;
      pts.push({ x: x0 + dx * f + nx * off, y: y0 + dy * f + ny * off });
    }
    pts.push({ x: x1, y: y1 });
    this.bolts.push({ pts, color, width, duration, elapsed: 0 });
  }

  schedule(delay, fn) {
    this.scheduled.push({ delay: Math.max(0, delay), fn });
  }

  /**
   * PHÁT TRỌN BỘ VFX ĐIỆN ẢNH CHO ĐỦ 6 CLASS × 4 KỸ NĂNG!
   */
  castSkill({ classId, slot, heroPos, bossPos, W, H, onImpact = null }) {
    const bx = bossPos.x;
    const by = bossPos.y;
    const hx = heroPos.x;
    const hy = heroPos.y;

    // =========================================================================
    // 1. HỎA LONG KỴ SĨ (knight)
    // =========================================================================
    if (classId === 'knight') {
      if (slot === 'basic') {
        // 2 vệt chém bán nguyệt lửa dung nham đan chéo + tàn lửa văng mạnh
        this.spawnSlash(bx, by, 108, '#f97316', -0.42, { thickness: 22 });
        this.schedule(0.08, () => {
          this.spawnSlash(bx + 12, by - 8, 118, '#fde047', 0.52, { thickness: 20 });
          this.spawnParticles(bx, by, 18, { color: '#fde047', color2: '#ef4444', speed: 260, size: 4.5 });
          this.spawnShockwave(bx, by, 78, '#f97316');
          this.triggerShake(6, 0.16);
          onImpact?.({ hitIdx: 0, total: 1 });
        });
      } else if (slot === 'skill1') {
        // Bọc khiên lửa đầu rồng húc vọt + làm nứt sàn nham thạch + bật vòng khiên vàng hộ thể
        this.heroBuffFx.push({ kind: 'knight_shield', x: hx, y: hy, elapsed: 0, duration: 2.2 });
        this.groundFx.push({ kind: 'lava_crack', x: bx, y: by + 65, radius: 135, elapsed: 0, duration: 1.5 });
        this.spawnShockwave(bx, by + 50, 145, '#fb923c', { flat25d: true, lineWidth: 10 });
        for (let i = 0; i < 3; i++) {
          this.schedule(i * 0.09, () => {
            this.spawnSlash(bx + (i - 1) * 32, by, 125, i % 2 === 0 ? '#fde047' : '#f97316', (i - 1) * 0.45);
            this.spawnParticles(bx, by, 18, { color: '#fde047', color2: '#ea580c', speed: 290, size: 5 });
            this.triggerShake(10, 0.22);
            onImpact?.({ hitIdx: i, total: 3 });
          });
        }
      } else if (slot === 'passive') {
        this.heroBuffFx.push({ kind: 'knight_shield', x: hx, y: hy, elapsed: 0, duration: 2.4 });
        this.spawnShockwave(hx, hy - 55, 130, '#f59e0b', { lineWidth: 10, duration: 0.45 });
        this.schedule(0.18, () => {
          this.spawnShockwave(bx, by, 120, '#ef4444');
          this.spawnParticles(bx, by, 22, { color: '#fde047', color2: '#f97316', speed: 260 });
          onImpact?.({ hitIdx: 0, total: 1 });
        });
      } else if (slot === 'ulti') {
        // PHẦN THIÊN LONG KIẾM: Màn tối 0.35s + Cự Kiếm Dung Nham khổng lồ bổ từ trời + 6 cột lửa liên hoàn!
        this.triggerBlackout(0.62, 0.42);
        this.triggerZoom(1.12, 0.9);
        this.spectacles.push({
          kind: 'giant_molten_sword',
          x: bx,
          y: by + 65,
          H,
          elapsed: 0,
          duration: 1.05,
        });
        this.schedule(0.28, () => {
          this.triggerHitStop(0.06);
          this.triggerFlash('#fde047', 0.42);
          this.triggerShake(19, 0.55);
          this.groundFx.push({ kind: 'lava_crack', x: bx, y: by + 65, radius: 195, elapsed: 0, duration: 2.0 });
          this.spawnShockwave(bx, by + 60, 210, '#f97316', { flat25d: true, lineWidth: 14, duration: 0.5 });
        });
        for (let i = 0; i < 6; i++) {
          this.schedule(0.32 + i * 0.1, () => {
            const px = bx + (i - 2.5) * (W * 0.055);
            this.pillars.push({
              x: px,
              bottomY: by + 72,
              height: H * (0.58 + (i % 2) * 0.14),
              width: 58,
              color: '#f97316',
              core: '#fef08a',
              elapsed: 0,
              duration: 0.48,
            });
            this.spawnParticles(px, by + 30, 14, { color: '#fef08a', color2: '#ef4444', speed: 300, size: 5 });
            this.triggerShake(13, 0.22);
            onImpact?.({ hitIdx: i, total: 6, isFinal: i === 5 });
          });
        }
      }
      return;
    }

    // =========================================================================
    // 2. LÔI ĐÌNH XẠ THỦ (archer)
    // =========================================================================
    if (classId === 'archer') {
      if (slot === 'basic') {
        // Mũi tên sét xanh lam xé gió kèm tia điện ziczac giật nảy
        this.projectiles.push({
          kind: 'thunder_arrow',
          startX: hx + 24,
          startY: hy - 85,
          targetX: bx,
          targetY: by,
          elapsed: 0,
          duration: 0.16,
          color: '#38bdf8',
        });
        this.schedule(0.16, () => {
          this.spawnBolt(bx - 30, by - 85, bx + 20, by + 40, '#38bdf8', { width: 6, jitter: 20 });
          this.spawnBolt(bx + 25, by - 55, bx - 25, by + 30, '#e0f2fe', { width: 4, jitter: 16 });
          this.spawnParticles(bx, by, 14, { color: '#7dd3fc', color2: '#fef08a', speed: 240, size: 3.5 });
          onImpact?.({ hitIdx: 0, total: 1 });
        });
      } else if (slot === 'skill1') {
        // 10 mũi tên sét cắm từ trời xuống tạo Lôi Trận điện giật liên hồi 3s!
        this.groundFx.push({ kind: 'thunder_field', x: bx, y: by + 62, radius: 155, elapsed: 0, duration: 2.6 });
        for (let i = 0; i < 10; i++) {
          const tx = bx + (Math.random() - 0.5) * 180;
          const ty = by + 55 + (Math.random() - 0.5) * 45;
          this.projectiles.push({
            kind: 'thunder_arrow',
            startX: tx - 90,
            startY: -70 - i * 18,
            targetX: tx,
            targetY: ty,
            elapsed: -i * 0.055,
            duration: 0.16,
            color: '#38bdf8',
          });
        }
        for (let k = 0; k < 4; k++) {
          this.schedule(0.18 + k * 0.24, () => {
            const ox = bx + (Math.random() - 0.5) * 110;
            this.spawnBolt(ox, 0, ox, by + 55, '#38bdf8', { width: 8, jitter: 24 });
            this.spawnShockwave(ox, by + 45, 95, '#7dd3fc', { flat25d: true });
            this.spawnParticles(ox, by, 12, { color: '#bae6fd', color2: '#38bdf8', speed: 250 });
            this.triggerShake(8, 0.18);
            onImpact?.({ hitIdx: k, total: 4 });
          });
        }
      } else if (slot === 'passive') {
        this.spawnBolt(bx, 0, bx, by + 55, '#fef08a', { width: 12, duration: 0.38, jitter: 28 });
        this.spawnBolt(bx - 35, 0, bx + 10, by + 45, '#38bdf8', { width: 7, duration: 0.34 });
        this.spawnShockwave(bx, by, 135, '#38bdf8', { lineWidth: 10 });
        this.spawnParticles(bx, by, 22, { color: '#fef08a', color2: '#38bdf8', speed: 290 });
        this.triggerShake(11, 0.24);
        onImpact?.({ hitIdx: 0, total: 1 });
      } else if (slot === 'ulti') {
        // CỬU TIÊU LÔI PHẠT: Chớp xanh-trắng + Rồng Sét khổng lồ xé ngang + mạng lưới điện khắp màn!
        this.triggerFlash('#bae6fd', 0.52);
        this.triggerBlackout(0.42, 0.55);
        this.triggerZoom(1.12, 0.95);
        this.spectacles.push({
          kind: 'thunder_dragon',
          startX: hx,
          startY: hy - 90,
          targetX: bx + 120,
          targetY: by - 15,
          elapsed: 0,
          duration: 0.95,
        });
        for (let i = 0; i < 8; i++) {
          this.schedule(0.14 + i * 0.09, () => {
            const ox = bx + (Math.random() - 0.5) * 160;
            const oy = by + (Math.random() - 0.5) * 110;
            this.spawnBolt(ox, 0, ox, oy + 50, i % 2 === 0 ? '#38bdf8' : '#fef08a', { width: 9, jitter: 30 });
            this.spawnBolt(0, Math.random() * H * 0.7, W, oy, '#7dd3fc', { width: 4, duration: 0.18, jitter: 35 });
            this.spawnParticles(ox, oy, 12, { color: '#e0f2fe', color2: '#38bdf8', speed: 300 });
            this.triggerShake(i === 7 ? 18 : 10, 0.2);
            if (i === 7) {
              this.triggerHitStop(0.06);
              this.triggerFlash('#e0f2fe', 0.45);
              this.spawnShockwave(bx, by, 210, '#38bdf8', { lineWidth: 14 });
            }
            onImpact?.({ hitIdx: i, total: 8, isFinal: i === 7 });
          });
        }
      }
      return;
    }

    // =========================================================================
    // 3. XÍCH LONG THƯƠNG THẦN (lancer)
    // =========================================================================
    if (classId === 'lancer') {
      if (slot === 'basic') {
        // 3 mũi đâm thương xoắn ốc đỏ-vàng rực lửa
        for (let i = 0; i < 3; i++) {
          this.schedule(i * 0.065, () => {
            this.spectacles.push({
              kind: 'spiral_spear',
              x: bx + (i - 1) * 18,
              y: by + (i - 1) * 20,
              angle: -0.18 + (i - 1) * 0.12,
              elapsed: 0,
              duration: 0.24,
            });
            this.spawnParticles(bx, by, 10, { color: '#fde047', color2: '#ef4444', speed: 250 });
            if (i === 2) onImpact?.({ hitIdx: 0, total: 1 });
          });
        }
      } else if (slot === 'skill1') {
        // Lốc xoáy Hỏa Long khổng lồ xoay cuồn cuộn nuốt Boss + mảnh Giáp Vỡ!
        this.groundFx.push({ kind: 'fire_tornado', x: bx, y: by + 68, radius: 130, height: H * 0.56, elapsed: 0, duration: 1.55 });
        for (let i = 0; i < 3; i++) {
          this.schedule(0.12 + i * 0.22, () => {
            this.spawnShockwave(bx, by + 20, 130, '#ef4444', { flat25d: true });
            this.spawnParticles(bx, by, 18, { color: '#fbbf24', color2: '#dc2626', speed: 290, size: 5 });
            this.triggerShake(10, 0.2);
            onImpact?.({ hitIdx: i, total: 3 });
          });
        }
      } else if (slot === 'passive') {
        this.spectacles.push({ kind: 'spiral_spear', x: bx, y: by, angle: -0.15, elapsed: 0, duration: 0.34 });
        this.spawnShockwave(bx, by, 130, '#fbbf24', { lineWidth: 10 });
        this.spawnParticles(bx, by, 20, { color: '#fde047', color2: '#ef4444', speed: 290 });
        onImpact?.({ hitIdx: 0, total: 1 });
      } else if (slot === 'ulti') {
        // XÍCH LONG PHÁ THIÊN: Đầu Xích Long rực lửa khổng lồ lao chéo xuyên Boss + sóng xung kích + mưa sét vàng!
        this.triggerBlackout(0.56, 0.48);
        this.triggerZoom(1.13, 0.9);
        this.spectacles.push({
          kind: 'crimson_dragon_dive',
          startX: hx - 60,
          startY: 30,
          targetX: bx + 110,
          targetY: by + 70,
          elapsed: 0,
          duration: 0.92,
        });
        for (let i = 0; i < 6; i++) {
          this.schedule(0.22 + i * 0.095, () => {
            const ox = bx + (Math.random() - 0.5) * 140;
            this.spawnBolt(ox, 0, ox, by + 55, '#fde047', { width: 7, jitter: 22 });
            this.spawnShockwave(bx, by, 120 + i * 24, i % 2 === 0 ? '#ef4444' : '#fbbf24', { lineWidth: 10 });
            this.spawnParticles(bx, by, 18, { color: '#fef08a', color2: '#ef4444', speed: 340, size: 5 });
            this.triggerShake(i === 5 ? 20 : 11, 0.25);
            if (i === 5) {
              this.triggerHitStop(0.06);
              this.triggerFlash('#f97316', 0.45);
            }
            onImpact?.({ hitIdx: i, total: 6, isFinal: i === 5 });
          });
        }
      }
      return;
    }

    // =========================================================================
    // 4. ÁM ẢNH SÁT THẦN (assassin)
    // =========================================================================
    if (classId === 'assassin') {
      if (slot === 'basic') {
        // Chớp bóng đen tốc độ cao chém song đao tia tím neon
        this.spawnSlash(bx, by, 96, '#a855f7', 0.65, { core: '#f5d0fe', thickness: 18 });
        this.schedule(0.07, () => {
          this.spawnSlash(bx, by, 102, '#e879f9', -0.7, { core: '#ffffff', thickness: 18 });
          this.spawnParticles(bx, by, 15, { color: '#e879f9', color2: '#7c3aed', speed: 260, size: 4 });
          onImpact?.({ hitIdx: 0, total: 1 });
        });
      } else if (slot === 'skill1') {
        // Tan biến trong khói tím rồi chớp sau lưng Boss rạch dấu X tím cực lớn!
        this.spawnParticles(hx, hy - 65, 16, { color: '#a855f7', color2: '#3b0764', speed: 170, gravity: -60 });
        this.schedule(0.12, () => {
          this.spectacles.push({ kind: 'giant_x_slash', x: bx, y: by, size: 185, elapsed: 0, duration: 0.48 });
          this.spawnShockwave(bx, by, 150, '#c084fc', { lineWidth: 10 });
          this.spawnParticles(bx, by, 24, { color: '#f5d0fe', color2: '#9333ea', speed: 310 });
          this.triggerHitStop(0.05);
          this.triggerShake(12, 0.24);
          onImpact?.({ hitIdx: 0, total: 3 });
          this.schedule(0.08, () => onImpact?.({ hitIdx: 1, total: 3 }));
          this.schedule(0.16, () => onImpact?.({ hitIdx: 2, total: 3 }));
        });
      } else if (slot === 'passive') {
        this.heroBuffFx.push({ kind: 'void_eye', x: bx, y: by - 95, elapsed: 0, duration: 1.5 });
        this.spawnSlash(bx, by, 120, '#c084fc', 0.4);
        this.spawnSlash(bx, by, 120, '#e879f9', -0.4);
        onImpact?.({ hitIdx: 0, total: 1 });
      } else if (slot === 'ulti') {
        // VÔ ẢNH TỬ THẦN TRẢM — JUDGEMENT CUT ANIME!
        // Nền đen tuyền 0.55s + 10 đường kiếm quang tím-trắng xé nát cả màn hình -> khựng 1 nhịp -> vỡ kính nổ đồng loạt!
        this.triggerBlackout(0.92, 0.62);
        this.triggerZoom(1.13, 1.0);
        this.spectacles.push({
          kind: 'judgement_cut',
          W,
          H,
          cx: bx,
          cy: by,
          cuts: Array.from({ length: 10 }, (_, idx) => ({
            angle: (idx * 0.67 + 0.25) % Math.PI,
            offset: (idx - 4.5) * (H * 0.085),
            delay: idx * 0.048,
          })),
          elapsed: 0,
          duration: 1.05,
        });
        for (let i = 0; i < 6; i++) {
          this.schedule(0.08 + i * 0.075, () => {
            this.triggerShake(8, 0.12);
            onImpact?.({ hitIdx: i, total: 7 });
          });
        }
        // Nhịp khựng + Vỡ kính / phát nổ đồng loạt!
        this.schedule(0.64, () => {
          this.triggerHitStop(0.065);
          this.triggerFlash('#e879f9', 0.65);
          this.triggerShake(22, 0.45);
          this.spawnShockwave(bx, by, 260, '#e879f9', { lineWidth: 16, duration: 0.45 });
          this.spawnParticles(bx, by, 40, { color: '#ffffff', color2: '#c084fc', speed: 420, size: 5.5 });
          onImpact?.({ hitIdx: 6, total: 7, isFinal: true });
        });
      }
      return;
    }

    // =========================================================================
    // 5. THANH NGỌC KIẾM TIÊN (swordmage)
    // =========================================================================
    if (classId === 'swordmage') {
      if (slot === 'basic') {
        // 2 thanh Phi Kiếm ánh ngọc uốn lượn để lại dải lụa linh khí xanh ngọc
        for (let k = 0; k < 2; k++) {
          this.projectiles.push({
            kind: 'jade_ribbon_sword',
            startX: hx + 25,
            startY: hy - 95 + k * 34,
            targetX: bx + (k - 0.5) * 35,
            targetY: by + (k - 0.5) * 28,
            curve: k === 0 ? -55 : 55,
            elapsed: -k * 0.05,
            duration: 0.22,
            color: '#34d399',
          });
        }
        this.schedule(0.22, () => {
          this.spawnShockwave(bx, by, 85, '#34d399');
          this.spawnParticles(bx, by, 14, { color: '#a7f3d0', color2: '#10b981', speed: 240 });
          onImpact?.({ hitIdx: 0, total: 1 });
        });
      } else if (slot === 'skill1') {
        // Bát Quái Tru Tiên Trận vàng-ngọc xoay dưới chân Boss + 6 cột kiếm khí trồi từ lòng đất!
        this.groundFx.push({ kind: 'bagua_trutien', x: bx, y: by + 68, radius: 160, elapsed: 0, duration: 1.75 });
        for (let i = 0; i < 6; i++) {
          this.schedule(0.12 + i * 0.09, () => {
            const ang = (i / 6) * Math.PI * 2;
            const px = bx + Math.cos(ang) * 95;
            this.pillars.push({
              x: px,
              bottomY: by + 68 + Math.sin(ang) * 26,
              height: H * 0.52,
              width: 34,
              color: '#10b981',
              core: '#fef08a',
              elapsed: 0,
              duration: 0.45,
            });
            this.spawnParticles(px, by + 20, 10, { color: '#6ee7b7', color2: '#fde047', speed: 240 });
            if (i % 2 === 0) {
              this.triggerShake(9, 0.18);
              onImpact?.({ hitIdx: Math.floor(i / 2), total: 3 });
            }
          });
        }
      } else if (slot === 'passive') {
        for (let k = 0; k < 4; k++) {
          this.projectiles.push({
            kind: 'jade_ribbon_sword',
            startX: hx + (k - 1.5) * 32,
            startY: hy - 120 - (k % 2) * 26,
            targetX: bx + (k - 1.5) * 24,
            targetY: by,
            curve: (k % 2 === 0 ? -1 : 1) * 42,
            elapsed: -k * 0.055,
            duration: 0.22,
            color: '#6ee7b7',
          });
        }
        this.schedule(0.24, () => {
          this.spawnShockwave(bx, by, 115, '#10b981');
          onImpact?.({ hitIdx: 0, total: 1 });
        });
      } else if (slot === 'ulti') {
        // VẠN KIẾM QUY TÔNG: Vòng Thái Cực Vàng Ngọc khổng lồ trên bầu trời + Mưa 44+ Phi Kiếm Ngọc ngập màn hình!
        this.triggerBlackout(0.54, 0.65);
        this.triggerZoom(1.12, 1.05);
        this.spectacles.push({
          kind: 'sky_taiji_rain',
          x: bx,
          y: H * 0.17,
          radius: Math.min(W, H) * 0.25,
          elapsed: 0,
          duration: 1.35,
        });
        for (let i = 0; i < 44; i++) {
          const sx = bx + (Math.random() - 0.5) * W * 0.58;
          const sy = H * 0.08 + (Math.random() - 0.5) * 50;
          const tx = bx + (Math.random() - 0.5) * W * 0.34;
          const ty = by + 65 + (Math.random() - 0.5) * 75;
          this.projectiles.push({
            kind: 'jade_sky_sword',
            startX: sx,
            startY: sy,
            targetX: tx,
            targetY: ty,
            elapsed: -(0.12 + i * 0.022),
            duration: 0.18 + Math.random() * 0.08,
            color: i % 3 === 0 ? '#fde047' : '#34d399',
          });
        }
        for (let k = 0; k < 8; k++) {
          this.schedule(0.22 + k * 0.1, () => {
            const ox = bx + (Math.random() - 0.5) * 140;
            this.spawnShockwave(ox, by + 30, 110, k % 2 === 0 ? '#34d399' : '#fde047', { flat25d: true });
            this.spawnParticles(ox, by, 12, { color: '#a7f3d0', color2: '#fde047', speed: 290 });
            this.triggerShake(k === 7 ? 17 : 9, 0.18);
            if (k === 7) {
              this.triggerHitStop(0.06);
              this.triggerFlash('#6ee7b7', 0.42);
            }
            onImpact?.({ hitIdx: k, total: 8, isFinal: k === 7 });
          });
        }
      }
      return;
    }

    // =========================================================================
    // 6. HỔ DIỆM CUỒNG CHIẾN (berserker)
    // =========================================================================
    if (slot === 'basic') {
      // Đấm liên hoàn tung sóng xung kích lửa tròn + mảnh nham thạch
      this.spawnShockwave(bx, by, 105, '#ea580c', { lineWidth: 12 });
      this.spawnParticles(bx, by, 18, { color: '#facc15', color2: '#dc2626', speed: 290, size: 5.5 });
      this.triggerShake(7.5, 0.16);
      onImpact?.({ hitIdx: 0, total: 1 });
    } else if (slot === 'skill1') {
      // Đập vỡ mặt đất phun cột nham thạch + hào quang Cuồng Nộ đỏ rực quanh người!
      this.heroBuffFx.push({ kind: 'berserk_flame', x: hx, y: hy, elapsed: 0, duration: 2.6 });
      this.groundFx.push({ kind: 'lava_crack', x: bx, y: by + 65, radius: 165, elapsed: 0, duration: 1.6 });
      for (let i = 0; i < 3; i++) {
        this.schedule(i * 0.11, () => {
          const px = bx + (i - 1) * 58;
          this.pillars.push({
            x: px,
            bottomY: by + 68,
            height: H * 0.48,
            width: 52,
            color: '#ea580c',
            core: '#fef08a',
            elapsed: 0,
            duration: 0.44,
          });
          this.spawnShockwave(px, by + 35, 115, '#f97316', { flat25d: true });
          this.spawnParticles(px, by, 16, { color: '#facc15', color2: '#ef4444', speed: 300 });
          this.triggerShake(11, 0.22);
          onImpact?.({ hitIdx: i, total: 3 });
        });
      }
    } else if (slot === 'passive') {
      this.heroBuffFx.push({ kind: 'berserk_flame', x: hx, y: hy, elapsed: 0, duration: 2.2 });
      this.spawnShockwave(hx, hy - 65, 130, '#ef4444', { lineWidth: 10 });
      this.schedule(0.16, () => {
        this.spawnShockwave(bx, by, 130, '#f97316', { lineWidth: 12 });
        this.spawnParticles(bx, by, 22, { color: '#fef08a', color2: '#ea580c', speed: 310 });
        onImpact?.({ hitIdx: 0, total: 1 });
      });
    } else if (slot === 'ulti') {
      // VIÊM HỔ PHẦN THIÊN QUYỀN: Linh Hồn Mãnh Hổ Lửa khổng lồ gầm sau lưng + Đầu Hổ Lửa nghiền nát Boss!
      this.triggerBlackout(0.58, 0.48);
      this.triggerZoom(1.13, 0.95);
      this.heroBuffFx.push({ kind: 'berserk_flame', x: hx, y: hy, elapsed: 0, duration: 2.5 });
      this.spectacles.push({
        kind: 'flame_tiger_punch',
        startX: hx,
        startY: hy - 95,
        targetX: bx,
        targetY: by,
        W,
        H,
        elapsed: 0,
        duration: 1.05,
      });
      for (let i = 0; i < 7; i++) {
        this.schedule(0.2 + i * 0.09, () => {
          const ox = bx + (Math.random() - 0.5) * 110;
          const oy = by + (Math.random() - 0.5) * 90;
          this.spawnShockwave(ox, oy, 115 + i * 22, i % 2 === 0 ? '#facc15' : '#ef4444', { lineWidth: 12 });
          this.spawnParticles(ox, oy, 16, { color: '#fef08a', color2: '#ea580c', speed: 360, size: 5.5 });
          this.triggerShake(i === 6 ? 22 : 11, 0.22);
          if (i === 6) {
            this.triggerHitStop(0.065);
            this.triggerFlash('#fb923c', 0.5);
          }
          onImpact?.({ hitIdx: i, total: 7, isFinal: i === 6 });
        });
      }
    }
  }

  update(dt) {
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return true; // hitStop active
    }

    this.elapsed += dt;

    // Camera zoom mượt (1.0 -> 1.12 -> 1.0)
    if (this.zoomHoldTimer > 0) {
      this.zoomHoldTimer = Math.max(0, this.zoomHoldTimer - dt);
    } else {
      this.targetZoom = 1.0;
    }
    this.cameraZoom += (this.targetZoom - this.cameraZoom) * Math.min(1, dt * 10);

    // Blackout mượt
    if (this.blackoutHold > 0) {
      this.blackoutHold = Math.max(0, this.blackoutHold - dt);
    } else {
      this.blackoutTarget = 0;
    }
    this.blackoutAlpha += (this.blackoutTarget - this.blackoutAlpha) * Math.min(1, dt * 12);

    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.2);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime <= 0) this.shakePower = 0;
    }

    for (let i = this.scheduled.length - 1; i >= 0; i--) {
      this.scheduled[i].delay -= dt;
      if (this.scheduled[i].delay <= 0) {
        const fn = this.scheduled[i].fn;
        this.scheduled.splice(i, 1);
        fn();
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].elapsed += dt;
      if (this.shockwaves[i].elapsed >= this.shockwaves[i].duration) this.shockwaves.splice(i, 1);
    }
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].elapsed += dt;
      if (this.slashes[i].elapsed >= this.slashes[i].duration) this.slashes.splice(i, 1);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      this.bolts[i].elapsed += dt;
      if (this.bolts[i].elapsed >= this.bolts[i].duration) this.bolts.splice(i, 1);
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.elapsed += dt;
      if (p.elapsed >= p.duration) {
        this.spawnParticles(p.targetX, p.targetY, 5, { color: p.color, color2: '#ffffff', speed: 160, size: 3 });
        this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      this.pillars[i].elapsed += dt;
      if (this.pillars[i].elapsed >= this.pillars[i].duration) this.pillars.splice(i, 1);
    }
    for (let i = this.groundFx.length - 1; i >= 0; i--) {
      this.groundFx[i].elapsed += dt;
      if (this.groundFx[i].elapsed >= this.groundFx[i].duration) this.groundFx.splice(i, 1);
    }
    for (let i = this.spectacles.length - 1; i >= 0; i--) {
      this.spectacles[i].elapsed += dt;
      if (this.spectacles[i].elapsed >= this.spectacles[i].duration) this.spectacles.splice(i, 1);
    }
    for (let i = this.heroBuffFx.length - 1; i >= 0; i--) {
      this.heroBuffFx[i].elapsed += dt;
      if (this.heroBuffFx[i].elapsed >= this.heroBuffFx[i].duration) this.heroBuffFx.splice(i, 1);
    }
    return false;
  }

  getShakeOffset() {
    if (this.shakeTime <= 0 || this.shakePower <= 0) return { x: 0, y: 0 };
    const decay = this.shakeTime / Math.max(0.01, this.shakeDuration);
    return {
      x: (Math.random() - 0.5) * 2 * this.shakePower * decay,
      y: (Math.random() - 0.5) * 2 * this.shakePower * decay,
    };
  }

  // Lớp nền (mặt đất: vết nứt dung nham, Bát Quái, Lôi Trận, màn tối điện ảnh)
  renderUnderlay(ctx, W, H) {
    if (this.blackoutAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(3, 2, 10, ${clamp(this.blackoutAlpha, 0, 0.94).toFixed(3)})`;
      ctx.fillRect(-40, -40, W + 80, H + 80);
      ctx.restore();
    }

    for (const g of this.groundFx) {
      const p = clamp(g.elapsed / g.duration, 0, 1);
      const fade = p < 0.75 ? 1 : 1 - (p - 0.75) / 0.25;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade;

      if (g.kind === 'lava_crack') {
        ctx.translate(g.x, g.y);
        ctx.scale(1, 0.36);
        const rad = ctx.createRadialGradient(0, 0, 10, 0, 0, g.radius);
        rad.addColorStop(0, 'rgba(254, 240, 138, 0.68)');
        rad.addColorStop(0.5, 'rgba(234, 88, 12, 0.42)');
        rad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rad;
        ctx.beginPath();
        ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3.5;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + 0.2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a + 0.12) * g.radius * 0.5, Math.sin(a + 0.12) * g.radius * 0.5);
          ctx.lineTo(Math.cos(a) * g.radius * 0.96, Math.sin(a) * g.radius * 0.96);
          ctx.stroke();
        }
      } else if (g.kind === 'bagua_trutien') {
        drawMagicRuneCircle25D(ctx, g.x, g.y, g.radius, this.elapsed * 2.2, 2, '#10b981');
      } else if (g.kind === 'thunder_field') {
        ctx.translate(g.x, g.y);
        ctx.scale(1, 0.35);
        const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, g.radius);
        grad.addColorStop(0, 'rgba(186, 230, 253, 0.52)');
        grad.addColorStop(0.6, 'rgba(56, 189, 248, 0.28)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, g.radius * (0.85 + Math.sin(this.elapsed * 18) * 0.08), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Lớp tiền cảnh (Tất cả VFX chiêu thức, Cự kiếm, Rồng, Hổ, Judgement Cut, Thái Cực 40+ Kiếm!)
  renderOverlay(ctx, W, H) {
    // 1. Hero buff auras (Knight Shield / Berserk Flame / Void Eye)
    for (const bf of this.heroBuffFx) {
      const p = clamp(bf.elapsed / bf.duration, 0, 1);
      const fade = p < 0.8 ? 1 : 1 - (p - 0.8) / 0.2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade;
      if (bf.kind === 'knight_shield') {
        ctx.strokeStyle = '#fde047';
        ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(bf.x, bf.y - 80, 92 + Math.sin(this.elapsed * 10) * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (bf.kind === 'berserk_flame') {
        const grad = ctx.createRadialGradient(bf.x, bf.y - 75, 10, bf.x, bf.y - 75, 115);
        grad.addColorStop(0, 'rgba(254, 240, 138, 0.42)');
        grad.addColorStop(0.55, 'rgba(239, 68, 68, 0.34)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bf.x, bf.y - 75, 115, 0, Math.PI * 2);
        ctx.fill();
      } else if (bf.kind === 'void_eye') {
        ctx.translate(bf.x, bf.y);
        ctx.strokeStyle = '#e879f9';
        ctx.fillStyle = 'rgba(126, 34, 206, 0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-42, 0);
        ctx.quadraticCurveTo(0, -28, 42, 0);
        ctx.quadraticCurveTo(0, 28, -42, 0);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(0, 0, 6, 15, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Lốc Xoáy Hỏa Long (Lancer Skill 1)
    for (const g of this.groundFx) {
      if (g.kind !== 'fire_tornado') continue;
      const p = clamp(g.elapsed / g.duration, 0, 1);
      const fade = p < 0.78 ? 1 : 1 - (p - 0.78) / 0.22;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade;
      const rings = 9;
      for (let r = 0; r < rings; r++) {
        const f = r / (rings - 1);
        const ry = g.y - f * g.height;
        const rw = g.radius * (0.32 + f * 0.85) + Math.sin(this.elapsed * 18 + r) * 14;
        ctx.strokeStyle = r % 2 === 0 ? '#ef4444' : '#fbbf24';
        ctx.lineWidth = 10 - f * 4;
        ctx.beginPath();
        ctx.ellipse(g.x + Math.sin(this.elapsed * 14 + r) * 12, ry, rw, rw * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Cột Lửa / Cột Kiếm Khí (Knight Ulti, Swordmage Skill 1, Berserker Skill 1)
    for (const pl of this.pillars) {
      const p = clamp(pl.elapsed / pl.duration, 0, 1);
      const grow = easeOutCubic(Math.min(1, p * 3));
      const alpha = 1 - p;
      const h = pl.height * grow;
      const w = pl.width * (1 - p * 0.45);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      const grad = ctx.createLinearGradient(pl.x, pl.bottomY, pl.x, pl.bottomY - h);
      grad.addColorStop(0, pl.core);
      grad.addColorStop(0.55, pl.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(pl.x - w * 0.5, pl.bottomY - h, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(pl.x - w * 0.16, pl.bottomY - h * 0.85, w * 0.32, h * 0.85);
      ctx.restore();
    }

    // 4. Các Đại Tuyệt Kỹ Điện Ảnh (Spectacles)
    for (const sp of this.spectacles) {
      this.drawSpectacle(ctx, sp, W, H);
    }

    // 5. Đạn / Phi Kiếm / Mũi Tên Sét
    for (const pr of this.projectiles) {
      if (pr.elapsed < 0) continue;
      const t = clamp(pr.elapsed / pr.duration, 0, 1);
      let x = pr.startX + (pr.targetX - pr.startX) * t;
      let y = pr.startY + (pr.targetY - pr.startY) * t;
      if (pr.curve) {
        y += Math.sin(t * Math.PI) * pr.curve;
      }
      const ang = Math.atan2(pr.targetY - pr.startY, pr.targetX - pr.startX);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalCompositeOperation = 'lighter';

      if (pr.kind === 'jade_ribbon_sword' || pr.kind === 'jade_sky_sword') {
        const tail = ctx.createLinearGradient(-72, 0, 32, 0);
        tail.addColorStop(0, 'rgba(16, 185, 129, 0)');
        tail.addColorStop(0.65, pr.color);
        tail.addColorStop(1, '#ffffff');
        ctx.strokeStyle = tail;
        ctx.lineWidth = pr.kind === 'jade_sky_sword' ? 4 : 6;
        ctx.beginPath();
        ctx.moveTo(-72, 0);
        ctx.lineTo(24, 0);
        ctx.stroke();

        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.moveTo(34, 0);
        ctx.lineTo(-14, -6);
        ctx.lineTo(-24, 0);
        ctx.lineTo(-14, 6);
        ctx.closePath();
        ctx.fill();
      } else {
        const grad = ctx.createLinearGradient(-75, 0, 26, 0);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
        grad.addColorStop(0.6, pr.color);
        grad.addColorStop(1, '#ffffff');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-75, 0);
        ctx.lineTo(26, 0);
        ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(30, 0);
        ctx.lineTo(12, -7);
        ctx.lineTo(16, 0);
        ctx.lineTo(12, 7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Vệt Chém Bán Nguyệt
    for (const s of this.slashes) {
      const p = clamp(s.elapsed / s.duration, 0, 1);
      const alpha = 1 - p;
      const r = s.radius * (0.72 + p * 0.55);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(2, s.thickness * (1 - p));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI * 0.44, Math.PI * 0.44);
      ctx.stroke();
      ctx.strokeStyle = s.core;
      ctx.lineWidth = Math.max(1, s.thickness * 0.36 * (1 - p));
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Tia Sét Ziczac
    for (const b of this.bolts) {
      const p = clamp(b.elapsed / b.duration, 0, 1);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - p;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width;
      ctx.beginPath();
      b.pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, b.width * 0.38);
      ctx.stroke();
      ctx.restore();
    }

    // 8. Sóng Xung Kích
    for (const sw of this.shockwaves) {
      const p = clamp(sw.elapsed / sw.duration, 0, 1);
      const alpha = 1 - p;
      ctx.save();
      ctx.translate(sw.x, sw.y);
      if (sw.flat25d) ctx.scale(1, 0.36);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = Math.max(1.5, sw.lineWidth * alpha);
      ctx.beginPath();
      ctx.arc(0, 0, sw.radius * (0.2 + p * 0.95), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Pool Hạt (<= 250 hạt mượt 60 FPS)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of this.particles) {
      const a = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 10. Chớp Sáng Toàn Màn Hình
    if (this.flashAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = clamp(this.flashAlpha, 0, 0.85);
      ctx.fillRect(-40, -40, W + 80, H + 80);
      ctx.restore();
    }
  }

  drawSpectacle(ctx, sp, W, H) {
    const p = clamp(sp.elapsed / sp.duration, 0, 1);
    const fade = p < 0.72 ? 1 : 1 - (p - 0.72) / 0.28;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;

    if (sp.kind === 'giant_molten_sword') {
      // Cự Kiếm Dung Nham khổng lồ bổ thẳng từ bầu trời xuống!
      const drop = easeOutCubic(Math.min(1, p * 3.4));
      const tipY = sp.y - (1 - drop) * (H * 0.85);
      const bladeH = H * 0.75;
      const grad = ctx.createLinearGradient(sp.x, tipY - bladeH, sp.x, tipY);
      grad.addColorStop(0, 'rgba(239,68,68,0)');
      grad.addColorStop(0.35, '#f97316');
      grad.addColorStop(0.82, '#fde047');
      grad.addColorStop(1, '#ffffff');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sp.x - 42, tipY - bladeH);
      ctx.lineTo(sp.x + 42, tipY - bladeH);
      ctx.lineTo(sp.x + 26, tipY - 56);
      ctx.lineTo(sp.x, tipY + 12);
      ctx.lineTo(sp.x - 26, tipY - 56);
      ctx.closePath();
      ctx.fill();
      // Chuôi chắn kiếm ánh vàng
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(sp.x - 95, tipY - bladeH + 50, 190, 22);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sp.x - 8, tipY - bladeH + 72, 16, bladeH - 115);
    } else if (sp.kind === 'thunder_dragon') {
      // Rồng Sét khổng lồ gầm vang xé ngang sân đấu!
      const headT = easeOutCubic(Math.min(1, p * 1.45));
      const hx = sp.startX + (sp.targetX - sp.startX) * headT;
      const hy = sp.startY + (sp.targetY - sp.startY) * headT;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 34 * fade;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let s = 0; s <= 14; s++) {
        const f = (s / 14) * headT;
        const sx = sp.startX + (sp.targetX - sp.startX) * f;
        const sy = sp.startY + (sp.targetY - sp.startY) * f + Math.sin(f * 14 - this.elapsed * 22) * 32;
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 12 * fade;
      ctx.stroke();
      // Đầu Rồng Sét rực sáng
      const headGlow = ctx.createRadialGradient(hx, hy, 8, hx, hy, 88);
      headGlow.addColorStop(0, '#ffffff');
      headGlow.addColorStop(0.45, '#38bdf8');
      headGlow.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = headGlow;
      ctx.beginPath();
      ctx.arc(hx, hy, 88, 0, Math.PI * 2);
      ctx.fill();
    } else if (sp.kind === 'crimson_dragon_dive') {
      // Đầu Xích Long rực lửa lao chéo xuyên qua thân Boss!
      const tDive = easeOutCubic(Math.min(1, p * 1.6));
      const dx = sp.startX + (sp.targetX - sp.startX) * tDive;
      const dy = sp.startY + (sp.targetY - sp.startY) * tDive;
      const ang = Math.atan2(sp.targetY - sp.startY, sp.targetX - sp.startX);
      ctx.translate(dx, dy);
      ctx.rotate(ang);
      const bodyGrad = ctx.createLinearGradient(-340, 0, 80, 0);
      bodyGrad.addColorStop(0, 'rgba(239,68,68,0)');
      bodyGrad.addColorStop(0.55, '#ef4444');
      bodyGrad.addColorStop(0.88, '#fbbf24');
      bodyGrad.addColorStop(1, '#ffffff');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-340, 0);
      ctx.lineTo(25, -52);
      ctx.lineTo(95, -18);
      ctx.lineTo(52, 0);
      ctx.lineTo(95, 18);
      ctx.lineTo(25, 52);
      ctx.closePath();
      ctx.fill();
      // Mắt rồng vàng rực
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(28, -14, 7, 0, Math.PI * 2);
      ctx.arc(28, 14, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (sp.kind === 'spiral_spear') {
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.angle);
      const g = ctx.createLinearGradient(-180, 0, 140, 0);
      g.addColorStop(0, 'rgba(239,68,68,0)');
      g.addColorStop(0.6, '#ef4444');
      g.addColorStop(1, '#fef08a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-180, 0);
      ctx.lineTo(80, -18 * (1 - p * 0.4));
      ctx.lineTo(150, 0);
      ctx.lineTo(80, 18 * (1 - p * 0.4));
      ctx.closePath();
      ctx.fill();
    } else if (sp.kind === 'giant_x_slash') {
      ctx.translate(sp.x, sp.y);
      for (const a of [0.68, -0.68]) {
        ctx.save();
        ctx.rotate(a);
        const grad = ctx.createLinearGradient(-sp.size, 0, sp.size, 0);
        grad.addColorStop(0, 'rgba(168,85,247,0)');
        grad.addColorStop(0.5, '#e879f9');
        grad.addColorStop(1, 'rgba(168,85,247,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(-sp.size, -12 * fade, sp.size * 2, 24 * fade);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-sp.size * 0.85, -4 * fade, sp.size * 1.7, 8 * fade);
        ctx.restore();
      }
    } else if (sp.kind === 'judgement_cut') {
      // 10 đường kiếm quang tím-trắng chém xé nát cả màn hình rồi vỡ kính!
      for (const cut of sp.cuts) {
        if (sp.elapsed < cut.delay) continue;
        const cp = clamp((sp.elapsed - cut.delay) / 0.58, 0, 1);
        const a = sp.elapsed > 0.64 ? Math.max(0, 1 - (sp.elapsed - 0.64) / 0.25) : 1;
        ctx.save();
        ctx.translate(W * 0.5, H * 0.5 + cut.offset);
        ctx.rotate(cut.angle);
        ctx.globalAlpha = a;
        const len = Math.max(W, H) * 1.35 * easeOutCubic(Math.min(1, cp * 5));
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(-len * 0.5, -5, len, 10);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-len * 0.5, -2, len, 4);
        ctx.restore();
      }
      // Mảnh vỡ kính ánh tím lúc nổ (sau 0.64s)
      if (sp.elapsed >= 0.64) {
        const sp2 = clamp((sp.elapsed - 0.64) / 0.38, 0, 1);
        ctx.strokeStyle = '#f5d0fe';
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 1 - sp2;
        for (let k = 0; k < 12; k++) {
          const ang = (k / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(sp.cx, sp.cy);
          ctx.lineTo(sp.cx + Math.cos(ang) * (120 + sp2 * 380), sp.cy + Math.sin(ang) * (120 + sp2 * 380));
          ctx.stroke();
        }
      }
    } else if (sp.kind === 'sky_taiji_rain') {
      // Vòng Thái Cực Vàng Ngọc khổng lồ nở trên bầu trời!
      const open = easeOutCubic(Math.min(1, p * 3.5));
      const r = sp.radius * open;
      ctx.translate(sp.x, sp.y);
      ctx.scale(1, 0.55);
      ctx.rotate(this.elapsed * 1.1);
      const glow = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.35);
      glow.addColorStop(0, 'rgba(254, 240, 138, 0.65)');
      glow.addColorStop(0.55, 'rgba(16, 185, 129, 0.42)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      // Đường Thái Cực Âm Dương phát sáng
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -r * 0.38, r * 0.38, -Math.PI / 2, Math.PI / 2);
      ctx.arc(0, r * 0.38, r * 0.38, -Math.PI / 2, Math.PI / 2, true);
      ctx.stroke();
    } else if (sp.kind === 'flame_tiger_punch') {
      // Linh Hồn Mãnh Hổ Lửa khổng lồ lao nghiền nát Boss + sóng nhiệt cam-vàng tràn màn hình!
      const tP = easeOutCubic(Math.min(1, p * 1.8));
      const px = sp.startX + (sp.targetX - sp.startX) * tP;
      const py = sp.startY + (sp.targetY - sp.startY) * tP;
      const rad = 115 + tP * 65;
      const glow = ctx.createRadialGradient(px, py, 14, px, py, rad);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.35, '#fde047');
      glow.addColorStop(0.7, '#ea580c');
      glow.addColorStop(1, 'rgba(239,68,68,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
      // Đôi mắt hổ lửa + nanh gầm phát sáng rực rỡ
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(px - 36, py - 24);
      ctx.lineTo(px - 8, py - 14);
      ctx.lineTo(px - 28, py - 4);
      ctx.closePath();
      ctx.moveTo(px + 36, py - 24);
      ctx.lineTo(px + 8, py - 14);
      ctx.lineTo(px + 28, py - 4);
      ctx.closePath();
      ctx.fill();
      // Vầng sóng nhiệt tràn toàn màn hình
      if (p > 0.3) {
        const hp = (p - 0.3) / 0.7;
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 18 * (1 - hp);
        ctx.beginPath();
        ctx.arc(sp.targetX, sp.targetY, hp * Math.max(W, H) * 0.85, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

/**
 * KHUNG LIVE PREVIEW CANVAS 2D CHO TAB KỸ NĂNG CHIẾN ĐẤU:
 * Hiển thị nền đấu trường thu nhỏ + nhân vật Class đang xem đứng đối diện bóng Boss,
 * tự động diễn lặp lại toàn bộ hoạt ảnh tung chiêu + VFX + nhảy số BẠO KÍCH!
 */
export class SkillPreviewCanvas {
  constructor(hostEl, options = {}) {
    this.hostEl = hostEl;
    this.classId = BOSS_CLASSES[options.classId] ? options.classId : 'knight';
    this.slot = options.slot || 'ulti';
    this.skillLevel = options.skillLevel || 1;
    this.baseAtk = options.baseAtk || 3800;

    this.vfx = new SkillVfxEngine();
    this.canvas = null;
    this.ctx = null;
    this.width = 480;
    this.height = 310;
    this.dpr = 1;
    this.elapsed = 0;
    this.loopTimer = 0;
    this.lastTimeMs = performance.now();
    this.rafId = null;
    this.disposed = false;

    this.heroAnim = null;
    this.bossFlash = 0;
    this.bossRecoil = 0;
    this.floatingNums = [];
    this.bannerText = '';
    this.bannerTimer = 0;

    this.images = {};
    this.loadBaseImages();
    this.initCanvas();
    this.replaySkill();
    this.loop(this.lastTimeMs);
  }

  loadBaseImages() {
    const srcs = {
      bg: '/images/boss_mode/arena_bg.jpg',
      boss: '/images/boss_mode/boss_dragon.png',
    };
    for (const [cid, cls] of Object.entries(BOSS_CLASSES)) {
      srcs[cid] = cls.image;
    }
    for (const [k, src] of Object.entries(srcs)) {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      this.images[k] = img;
    }
  }

  initCanvas() {
    if (!this.hostEl) return;
    this.hostEl.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.className = 'brpg-preview-canvas';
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
    const w = Math.max(260, Math.floor(rect.width || 480));
    const h = Math.max(220, Math.floor(rect.height || 310));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
  }

  setPreview({ classId, slot, skillLevel, baseAtk }) {
    if (classId && BOSS_CLASSES[classId]) this.classId = classId;
    if (slot) this.slot = slot;
    if (skillLevel) this.skillLevel = skillLevel;
    if (baseAtk) this.baseAtk = baseAtk;
    this.replaySkill();
  }

  replaySkill() {
    this.vfx.clear();
    this.floatingNums.length = 0;
    this.loopTimer = this.slot === 'ulti' ? 3.2 : 2.35;

    const cls = BOSS_CLASSES[this.classId] || BOSS_CLASSES.knight;
    const sk = cls.skills[this.slot] || cls.skills.ulti;
    const heroPos = { x: this.width * 0.25, y: this.height * 0.84 };
    const bossPos = { x: this.width * 0.76, y: this.height * 0.56 };

    this.heroAnim = {
      type: cls.attackStyle === 'ranged' || this.slot === 'passive' ? 'cast' : 'dash',
      elapsed: 0,
      duration: this.slot === 'ulti' ? 0.78 : 0.48,
      targetX: bossPos.x - this.width * 0.14,
      targetY: bossPos.y + this.height * 0.16,
    };

    if (this.slot === 'ulti') {
      this.bannerText = sk.name;
      this.bannerTimer = 1.15;
    } else {
      this.bannerText = '';
      this.bannerTimer = 0;
    }

    const mult = (sk.baseMult || 1.6) + (this.skillLevel - 1) * (sk.perLevelMult || 0.12);
    const totalDemoDmg = Math.round(this.baseAtk * mult * (this.slot === 'ulti' ? 28 : 16));

    this.vfx.castSkill({
      classId: this.classId,
      slot: this.slot,
      heroPos,
      bossPos,
      W: this.width,
      H: this.height,
      onImpact: ({ hitIdx, total, isFinal }) => {
        this.bossFlash = 1.0;
        this.bossRecoil = isFinal ? 16 : 9;
        const part = Math.round((totalDemoDmg / Math.max(1, total)) * (0.9 + Math.random() * 0.24));
        const ox = bossPos.x + (Math.random() - 0.5) * 76;
        const oy = bossPos.y - 24 + (Math.random() - 0.5) * 44;
        const isBig = isFinal || this.slot === 'ulti' || hitIdx === total - 1;
        this.floatingNums.push({
          x: ox,
          y: oy,
          vx: (Math.random() - 0.5) * 65,
          vy: isBig ? -155 : -115,
          text: isBig ? `BẠO KÍCH! -${fmtNum(part)}` : `-${fmtNum(part)}`,
          big: isBig,
          elapsed: 0,
          duration: 0.95,
        });
      },
    });
  }

  loop(nowMs) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;

    const stopped = this.vfx.update(dt);
    if (!stopped) {
      this.elapsed += dt;
      this.loopTimer -= dt;
      if (this.loopTimer <= 0) {
        this.replaySkill();
      }
      if (this.heroAnim) {
        this.heroAnim.elapsed += dt;
        if (this.heroAnim.elapsed >= this.heroAnim.duration) this.heroAnim = null;
      }
      if (this.bossFlash > 0) this.bossFlash = Math.max(0, this.bossFlash - dt * 7);
      if (this.bossRecoil > 0.1) this.bossRecoil *= Math.pow(0.002, dt);
      else this.bossRecoil = 0;
      if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

      for (let i = this.floatingNums.length - 1; i >= 0; i--) {
        const f = this.floatingNums[i];
        f.elapsed += dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += 290 * dt;
        if (f.elapsed >= f.duration) this.floatingNums.splice(i, 1);
      }
    }

    this.render();
  }

  render() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.width;
    const H = this.height;
    const cls = BOSS_CLASSES[this.classId] || BOSS_CLASSES.knight;
    const shake = this.vfx.getShakeOffset();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Camera zoom + screen shake
    const z = this.vfx.cameraZoom;
    ctx.translate(W * 0.5 + shake.x, H * 0.5 + shake.y);
    ctx.scale(z, z);
    ctx.translate(-W * 0.5, -H * 0.5);

    // 1. Nền đấu trường thu nhỏ
    const bg = this.images.bg;
    if (bg && bg.complete && bg.naturalWidth > 0) {
      const ia = bg.naturalWidth / bg.naturalHeight;
      const va = W / H;
      let dw = W, dh = H, ox = 0, oy = 0;
      if (va > ia) { dw = W; dh = W / ia; oy = (H - dh) * 0.55; }
      else { dh = H; dw = H * ia; ox = (W - dw) * 0.5; }
      ctx.drawImage(bg, ox, oy, dw, dh);
    } else {
      ctx.fillStyle = '#180907';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.fillStyle = 'rgba(10, 5, 6, 0.34)';
    ctx.fillRect(0, 0, W, H);

    // 2. Underlay VFX (blackout, cracks, bagua, thunder field)
    this.vfx.renderUnderlay(ctx, W, H);

    // 3. Trận pháp dưới chân Hero & bóng Boss
    const heroBase = { x: W * 0.25, y: H * 0.84 };
    const bossBase = { x: W * 0.76, y: H * 0.82 };
    drawMagicRuneCircle25D(ctx, heroBase.x, heroBase.y, W * 0.14, this.elapsed, 2, cls.color);

    // 4. Boss hình nộm bên phải
    const bossImg = this.images.boss;
    const bh = H * 0.64;
    const bw = bossImg && bossImg.complete && bossImg.naturalWidth > 0 ? bh * (bossImg.naturalWidth / bossImg.naturalHeight) : bh * 1.25;
    const bx = bossBase.x + this.bossRecoil;
    const by = bossBase.y;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1, 1 + Math.sin(this.elapsed * 2.8) * 0.025);
    if (bossImg && bossImg.complete && bossImg.naturalWidth > 0) {
      ctx.drawImage(bossImg, -bw * 0.5, -bh * 0.9, bw, bh);
    }
    if (this.bossFlash > 0.05) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = this.bossFlash * 0.55;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, -bh * 0.45, bw * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Nhân vật Class bên trái
    let hx = heroBase.x;
    let hy = heroBase.y;
    if (this.heroAnim && this.heroAnim.type === 'dash') {
      const p = clamp(this.heroAnim.elapsed / this.heroAnim.duration, 0, 1);
      const k = p < 0.35 ? easeOutCubic(p / 0.35) : p < 0.65 ? 1 : 1 - easeOutCubic((p - 0.65) / 0.35);
      hx = heroBase.x + (this.heroAnim.targetX - heroBase.x) * k;
      hy = heroBase.y + (this.heroAnim.targetY - heroBase.y) * k;
    }
    const heroImg = this.images[this.classId];
    const hh = H * 0.54;
    const hw = heroImg && heroImg.complete && heroImg.naturalWidth > 0 ? hh * (heroImg.naturalWidth / heroImg.naturalHeight) : hh * 0.78;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.scale(1, 1 + Math.sin(this.elapsed * 3.2) * 0.028);
    if (heroImg && heroImg.complete && heroImg.naturalWidth > 0) {
      ctx.drawImage(heroImg, -hw * 0.5, -hh * 0.95, hw, hh);
    }
    ctx.restore();

    // 6. Overlay VFX điện ảnh
    this.vfx.renderOverlay(ctx, W, H);

    // 7. Chữ thư pháp Tuyệt Kỹ khi demo Ulti
    if (this.bannerTimer > 0 && this.bannerText) {
      const a = Math.min(1, this.bannerTimer * 2.2);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '900 24px "Playfair Display", "Be Vietnam Pro", serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#450a0a';
      ctx.lineWidth = 6;
      ctx.strokeText(this.bannerText, W * 0.5, 42);
      ctx.fillStyle = cls.accent || '#fde047';
      ctx.fillText(this.bannerText, W * 0.5, 42);
      ctx.restore();
    }

    // 8. Số sát thương nhảy BẠO KÍCH!
    for (const fn of this.floatingNums) {
      const p = clamp(fn.elapsed / fn.duration, 0, 1);
      const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${fn.big ? 21 : 16}px "Be Vietnam Pro", sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#450a0a';
      ctx.lineWidth = 5;
      ctx.strokeText(fn.text, fn.x, fn.y);
      ctx.fillStyle = fn.big ? '#fde047' : '#ffffff';
      ctx.fillText(fn.text, fn.x, fn.y);
      ctx.restore();
    }

    ctx.restore();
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
