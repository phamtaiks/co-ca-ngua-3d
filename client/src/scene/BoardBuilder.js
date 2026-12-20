import * as THREE from 'three';
import { BOARD_SIZE, FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import {
  CENTER_DAIS_HEIGHT,
  FACTION_TRACK_CONFIG,
  OUTER_TRACK,
} from '../../../shared/boardLayout.js';
import { assetLoader } from '../core/assetLoader.js';
import { WorldEnvironments } from './WorldEnvironments.js';

function createJadeStoneBaseTextures() {
  const size = 512;
  const mapC = document.createElement('canvas');
  mapC.width = size;
  mapC.height = size;
  const ctx = mapC.getContext('2d');

  // Đá ngọc bích đậm sang trọng với vân ngọc tự nhiên
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#0a2a28');
  bg.addColorStop(0.5, '#123e3a');
  bg.addColorStop(1, '#082120');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Vân ngọc mây & sợi vàng đồng nhẹ
  for (let i = 0; i < 34; i++) {
    ctx.strokeStyle =
      i % 6 === 0 ? 'rgba(234, 197, 108, 0.22)' : 'rgba(94, 234, 212, 0.11)';
    ctx.lineWidth = 1.2 + (i % 3) * 1.4;
    ctx.beginPath();
    let x = (i * 53) % size;
    let y = 0;
    ctx.moveTo(x, y);
    for (let s = 1; s <= 7; s++) {
      x += Math.sin(i * 1.9 + s * 1.1) * 34;
      y = (s / 7) * size;
      ctx.lineTo(x, y);
    }
    ctx.stroke();

    bCtx.strokeStyle = i % 2 === 0 ? 'rgba(215,215,215,0.28)' : 'rgba(55,55,55,0.28)';
    bCtx.lineWidth = 2;
    bCtx.stroke();
  }

  // Họa tiết hồi văn kỷ hà / mây vàng cổ chạm mờ dọc biên
  ctx.strokeStyle = 'rgba(234, 197, 108, 0.34)';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, size - 24, size - 24);
  ctx.strokeStyle = 'rgba(94, 234, 212, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(22, 22, size - 44, size - 44);

  bCtx.strokeStyle = '#dcdcdc';
  bCtx.lineWidth = 4;
  bCtx.strokeRect(12, 12, size - 24, size - 24);

  const map = new THREE.CanvasTexture(mapC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

function createAntiqueGoldTrimTextures() {
  const size = 256;
  const mapC = document.createElement('canvas');
  mapC.width = size;
  mapC.height = size;
  const ctx = mapC.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, '#a67c37');
  grad.addColorStop(0.5, '#e6c26e');
  grad.addColorStop(1, '#9c712d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Hoa văn kỷ hà cổ chạm nổi trên viền vàng đồng
  ctx.strokeStyle = 'rgba(92, 56, 12, 0.55)';
  ctx.lineWidth = 4;
  bCtx.strokeStyle = '#e5e5e5';
  bCtx.lineWidth = 5;
  for (let x = 16; x < size; x += 32) {
    ctx.strokeRect(x - 10, 20, 20, size - 40);
    bCtx.strokeRect(x - 10, 20, 20, size - 40);
  }

  const map = new THREE.CanvasTexture(mapC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 1);

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 1);
  return { map, bumpMap };
}

const DEEP_STEP_PALETTE = {
  tutien: { inner: '#10b981', mid: '#047857', outer: '#022c22', rim: '#fde047' },
  suthi: { inner: '#ef4444', mid: '#b91c1c', outer: '#450a0a', rim: '#fbbf24' },
  robot: { inner: '#0ea5e9', mid: '#0369a1', outer: '#082f49', rim: '#7dd3fc' },
  vutru: { inner: '#9333ea', mid: '#6d28d9', outer: '#2e1065', rim: '#e879f9' },
};

function createStepNumberTexture(stepNumber, factionId) {
  const pal = DEEP_STEP_PALETTE[factionId] || DEEP_STEP_PALETTE.tutien;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Nền đá quý màu ĐẬM sâu bão hòa cao — KHÔNG lóa trắng!
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 175);
  grad.addColorStop(0, pal.inner);
  grad.addColorStop(0.55, pal.mid);
  grad.addColorStop(1, pal.outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Viền vàng đồng & khung khắc sắc nét
  ctx.strokeStyle = 'rgba(245, 200, 96, 0.85)';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 236, 236);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 208, 208);

  // Chữ số 1-6 cực rõ: viền tối đậm + lõi trắng sáng sắc nét, đọc rõ 100% ở mọi góc camera!
  ctx.font = '900 132px "Be Vietnam Pro", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5;
  ctx.strokeStyle = '#05080f';
  ctx.lineWidth = 16;
  ctx.strokeText(String(stepNumber), 128, 134);

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(stepNumber), 128, 134);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Ô đá cẩm thạch kem ấm tự nhiên có vân đá sắc nét + viền chỉ vàng mỏng (chống lóa trắng tuyệt đối).
 */
function createCreamMarbleTileTexture() {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(96, 96, 10, 96, 96, 135);
  grad.addColorStop(0, '#e8dfd0');
  grad.addColorStop(0.68, '#d4c8b2');
  grad.addColorStop(1, '#b8a88c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Vân đá cẩm thạch xám nâu tự nhiên rõ nét
  for (let i = 0; i < 10; i++) {
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(155, 118, 62, 0.22)' : 'rgba(90, 84, 74, 0.18)';
    ctx.lineWidth = 1.4 + (i % 3) * 0.9;
    ctx.beginPath();
    let x = (i * 29 + 12) % size;
    let y = 0;
    ctx.moveTo(x, y);
    for (let s = 1; s <= 5; s++) {
      x += Math.sin(i * 2.1 + s * 1.4) * 18;
      y = (s / 5) * size;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 250, 235, 0.42)';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  ctx.strokeStyle = 'rgba(176, 132, 52, 0.78)';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(11, 11, size - 22, size - 22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Mặt nền 4 chuồng quân 512x512 sắc nét kèm emissiveMap riêng theo đúng 4 thế giới!
 */
function createCornerFloorTextureSet(factionId) {
  const size = 512;
  const mapC = document.createElement('canvas');
  mapC.width = size;
  mapC.height = size;
  const ctx = mapC.getContext('2d');

  const emiC = document.createElement('canvas');
  emiC.width = size;
  emiC.height = size;
  const eCtx = emiC.getContext('2d');
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  if (factionId === 'tutien') {
    const g = ctx.createRadialGradient(256, 256, 24, 256, 256, 340);
    g.addColorStop(0, '#134e45');
    g.addColorStop(0.62, '#0b302d');
    g.addColorStop(1, '#061a1b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Khung đá ngọc khảm vàng cổ
    ctx.strokeStyle = '#d9b15f';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, size - 28, size - 28);
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, size - 56, size - 56);

    // Vòng Bát Quái phát sáng ngọc bích trên emissiveMap
    eCtx.strokeStyle = '#2dd4bf';
    eCtx.lineWidth = 5;
    eCtx.beginPath();
    eCtx.arc(256, 256, 206, 0, Math.PI * 2);
    eCtx.stroke();
    eCtx.strokeRect(28, 28, size - 56, size - 56);
  } else if (factionId === 'suthi') {
    // Nền dung nham rực lửa dưới các mảng đá hắc diện vỡ nứt tự nhiên (không vẽ đường thẳng cứng!)
    const lavaBg = ctx.createRadialGradient(256, 256, 20, 256, 256, 320);
    lavaBg.addColorStop(0, '#fef08a');
    lavaBg.addColorStop(0.22, '#f97316');
    lavaBg.addColorStop(0.65, '#b91c1c');
    lavaBg.addColorStop(1, '#450a0a');
    ctx.fillStyle = lavaBg;
    ctx.fillRect(0, 0, size, size);

    eCtx.fillStyle = lavaBg;
    eCtx.fillRect(0, 0, size, size);

    // Vẽ các phiến đá hắc diện đa giác tối màu nổi trên lớp dung nham, chừa khe nứt dung nham hữu cơ
    const slabs = [
      [105, 105, 68], [256, 84, 62], [408, 106, 68],
      [84, 256, 62], [428, 256, 62],
      [106, 408, 68], [256, 428, 62], [408, 408, 68],
      [190, 186, 46], [322, 186, 46], [190, 326, 46], [322, 326, 46],
    ];
    for (let s = 0; s < slabs.length; s++) {
      const [sx, sy, sr] = slabs[s];
      const drawPoly = (targetCtx, fillCol, scaleR) => {
        targetCtx.fillStyle = fillCol;
        targetCtx.beginPath();
        const sides = 7;
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2 + s * 0.4;
          const rr = sr * scaleR * (0.82 + ((s * 7 + k * 13) % 5) * 0.07);
          const px = sx + Math.cos(a) * rr;
          const py = sy + Math.sin(a) * rr;
          if (k === 0) targetCtx.moveTo(px, py);
          else targetCtx.lineTo(px, py);
        }
        targetCtx.closePath();
        targetCtx.fill();
      };
      drawPoly(ctx, '#221614', 1.0);
      drawPoly(ctx, '#2d1e1b', 0.84);
      // Che tối vùng đá trên emissiveMap để CHỈ các khe nứt dung nham phát sáng rực!
      drawPoly(eCtx, '#000000', 0.96);
    }

    ctx.strokeStyle = '#c8963e';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, size - 24, size - 24);
    eCtx.strokeStyle = '#000000';
    eCtx.lineWidth = 18;
    eCtx.strokeRect(9, 9, size - 18, size - 18);
  } else if (factionId === 'robot') {
    const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 350);
    g.addColorStop(0, '#0e364f');
    g.addColorStop(0.65, '#091e30');
    g.addColorStop(1, '#050f1b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Lưới Hologram xanh Cyan phát sáng + viền kim loại công nghệ
    const drawGrid = (targetCtx, lineCol, frameCol) => {
      targetCtx.strokeStyle = lineCol;
      targetCtx.lineWidth = 2.5;
      for (let p = 32; p < size; p += 48) {
        targetCtx.beginPath();
        targetCtx.moveTo(p, 20);
        targetCtx.lineTo(p, size - 20);
        targetCtx.moveTo(20, p);
        targetCtx.lineTo(size - 20, p);
        targetCtx.stroke();
      }
      targetCtx.strokeStyle = frameCol;
      targetCtx.lineWidth = 6;
      targetCtx.strokeRect(20, 20, size - 40, size - 40);
      targetCtx.lineWidth = 3.5;
      targetCtx.strokeRect(86, 86, size - 172, size - 172);
    };
    drawGrid(ctx, 'rgba(56, 189, 248, 0.34)', '#38bdf8');
    drawGrid(eCtx, 'rgba(34, 211, 238, 0.55)', '#22d3ee');
  } else {
    // Vũ Trụ: Xoáy Ngân Hà tím-xanh sâu thẳm có sao lấp lánh
    const g = ctx.createRadialGradient(256, 256, 12, 256, 256, 350);
    g.addColorStop(0, '#6d28d9');
    g.addColorStop(0.32, '#2e1065');
    g.addColorStop(0.72, '#130b2e');
    g.addColorStop(1, '#070514');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#d4a652';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, size - 28, size - 28);

    const drawGalaxy = (targetCtx, alphaMult) => {
      targetCtx.save();
      targetCtx.translate(256, 256);
      for (let arm = 0; arm < 3; arm++) {
        targetCtx.strokeStyle = arm % 2 === 0
          ? `rgba(216, 180, 254, ${0.42 * alphaMult})`
          : `rgba(125, 211, 252, ${0.32 * alphaMult})`;
        targetCtx.lineWidth = 10;
        targetCtx.beginPath();
        for (let t = 0; t < 5.5; t += 0.14) {
          const r = 18 + t * 36;
          const a = t + (arm * Math.PI * 2) / 3;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (t === 0) targetCtx.moveTo(px, py);
          else targetCtx.lineTo(px, py);
        }
        targetCtx.stroke();
      }
      const core = targetCtx.createRadialGradient(0, 0, 2, 0, 0, 64);
      core.addColorStop(0, `rgba(255, 251, 235, ${0.95 * alphaMult})`);
      core.addColorStop(0.4, `rgba(217, 70, 239, ${0.65 * alphaMult})`);
      core.addColorStop(1, 'rgba(88, 28, 135, 0)');
      targetCtx.fillStyle = core;
      targetCtx.beginPath();
      targetCtx.arc(0, 0, 64, 0, Math.PI * 2);
      targetCtx.fill();
      targetCtx.restore();

      targetCtx.fillStyle = `rgba(254, 240, 138, ${0.85 * alphaMult})`;
      for (let i = 0; i < 42; i++) {
        const sx = ((i * 73 + 29) % 460) + 26;
        const sy = ((i * 119 + 41) % 460) + 26;
        const sr = i % 5 === 0 ? 3.5 : 2;
        targetCtx.beginPath();
        targetCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        targetCtx.fill();
      }
    };
    drawGalaxy(ctx, 1.0);
    drawGalaxy(eCtx, 0.85);
  }

  const map = new THREE.CanvasTexture(mapC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emiC);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

/**
 * Trận Pháp Bát Quái phát sáng xoay chậm dưới chuồng Tu Tiên & vòng xoáy ngân hà dưới chuồng Vũ Trụ.
 */
function createRotatingYardOverlayTexture(kind = 'bagua') {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = 256;
  const cy = 256;

  if (kind === 'bagua') {
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 6;
    ctx.shadowColor = '#2dd4bf';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(cx, cy, 224, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 188, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = cx + Math.cos(a) * 184;
      const py = cy + Math.sin(a) * 184;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 204, cy + Math.sin(a) * 204);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#a7f3d0';
      for (let b = -1; b <= 1; b++) {
        const y = b * 9 - 2;
        if (((i >> (b + 1)) & 1) === 0) ctx.fillRect(-18, y, 36, 4);
        else {
          ctx.fillRect(-18, y, 14, 4);
          ctx.fillRect(4, y, 14, 4);
        }
      }
      ctx.restore();
    }

    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 86, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Vòng xoáy ngân hà mịn xoay dưới chuồng Vũ Trụ
    const g = ctx.createRadialGradient(cx, cy, 6, cx, cy, 232);
    g.addColorStop(0, 'rgba(255, 251, 235, 0.85)');
    g.addColorStop(0.28, 'rgba(216, 180, 254, 0.52)');
    g.addColorStop(0.65, 'rgba(139, 92, 246, 0.18)');
    g.addColorStop(1, 'rgba(88, 28, 135, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 232, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    for (let arm = 0; arm < 4; arm++) {
      ctx.strokeStyle = arm % 2 === 0 ? 'rgba(232, 121, 249, 0.55)' : 'rgba(125, 211, 252, 0.45)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      for (let t = 0; t < 4.8; t += 0.14) {
        const r = 16 + t * 42;
        const a = t + (arm * Math.PI) / 2;
        if (t === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BoardBuilder {
  constructor(scene, preset) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'board_root';

    this.nexusGroup = null;
    this.sanctuaryPillars = [];
    this.cornerAccents = [];
    this.yardRotators = [];
    this.suthiYardMat = null;
    this.destinationMarker = null;
    this.destinationRing = null;
    this.destinationBeacon = null;

    /** @type {Map<number, THREE.Mesh>} */
    this.trackTileMeshes = new Map();
    /** @type {Map<number, THREE.Mesh>} */
    this.trapTargetRings = new Map();
    this.trapVisualGroup = new THREE.Group();
    this.trapVisualGroup.name = 'board_traps_root';
    this.trapMeshes = [];
    this.validDestRings = [];

    this.buildMarbleBase();
    this.buildCornerStables();
    this.buildOuterTrack();
    this.buildHomeLadders();
    this.buildCenterSanctuary();
    this.buildDestinationMarker();
    this.root.add(this.trapVisualGroup);

    this.scene.add(this.root);
    this.worldEnvironments = new WorldEnvironments(this.scene, preset);
  }

  buildMarbleBase() {
    const outerSpan = BOARD_SIZE + 2.2;
    const jadeTex = createJadeStoneBaseTextures();
    const goldTex = createAntiqueGoldTrimTextures();

    const jadeStoneMat = new THREE.MeshStandardMaterial({
      map: jadeTex.map,
      bumpMap: jadeTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.34,
      metalness: 0.24,
    });

    const darkFloatingBaseMat = new THREE.MeshStandardMaterial({
      color: 0x0b1c1c,
      roughness: 0.62,
      metalness: 0.32,
    });

    const goldTrimMat = new THREE.MeshStandardMaterial({
      map: goldTex.map,
      bumpMap: goldTex.bumpMap,
      bumpScale: 0.06,
      color: 0xc8963e,
      roughness: 0.34,
      metalness: 0.74,
      emissive: 0x3b2304,
      emissiveIntensity: 0.06,
    });

    // Khối bệ đá ngọc bích đậm vát cạnh
    const upperPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(outerSpan, 0.56, outerSpan),
      jadeStoneMat
    );
    upperPlinth.position.y = -0.32;
    upperPlinth.receiveShadow = true;
    this.root.add(upperPlinth);

    // Đế đá tối thu gọn hoàn toàn bên dưới khung bàn cờ (KHÔNG bao giờ lòi góc đen ra 2 bên!)
    const midPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(outerSpan - 0.75, 0.52, outerSpan - 0.75),
      darkFloatingBaseMat
    );
    midPlinth.position.y = -0.84;
    midPlinth.receiveShadow = true;
    this.root.add(midPlinth);

    const underPedestal = new THREE.Mesh(
      new THREE.BoxGeometry(outerSpan - 2.4, 0.52, outerSpan - 2.4),
      darkFloatingBaseMat
    );
    underPedestal.position.y = -1.32;
    this.root.add(underPedestal);

    // Mặt sàn ngọc bích đậm bên trong
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_SIZE + 0.55, 0.05, BOARD_SIZE + 0.55),
      jadeStoneMat
    );
    deck.position.y = -0.055;
    deck.receiveShadow = true;
    this.root.add(deck);

    // Khung viền vàng đồng cổ chạm hoa văn vát cạnh 4 phía + 4 góc chốt vàng ngọc
    const rimT = 0.36;
    const rimH = 0.34;
    const half = outerSpan / 2;

    const rimN = new THREE.Mesh(new THREE.BoxGeometry(outerSpan + 0.28, rimH, rimT), goldTrimMat);
    rimN.position.set(0, 0.04, -half);
    rimN.castShadow = true;
    rimN.receiveShadow = true;
    const rimS = rimN.clone();
    rimS.position.z = half;

    const rimW = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, outerSpan + 0.28), goldTrimMat);
    rimW.position.set(-half, 0.04, 0);
    rimW.castShadow = true;
    rimW.receiveShadow = true;
    const rimE = rimW.clone();
    rimE.position.x = half;

    this.root.add(rimN, rimS, rimW, rimE);

    // Viền chỉ vàng trong mảnh bao quanh khu ô cờ
    const innerGoldFrame = new THREE.Mesh(
      new THREE.RingGeometry(BOARD_SIZE * 0.695, BOARD_SIZE * 0.715, 4),
      new THREE.MeshStandardMaterial({
        color: 0xf0c96d,
        roughness: 0.28,
        metalness: 0.76,
        side: THREE.DoubleSide,
      })
    );
    innerGoldFrame.rotation.x = -Math.PI / 2;
    innerGoldFrame.rotation.z = Math.PI / 4;
    innerGoldFrame.position.y = -0.022;
    this.root.add(innerGoldFrame);

    // 4 chốt vàng kim góc bàn cờ
    const capGeo = new THREE.OctahedronGeometry(0.38, 0);
    for (const [cx, cz] of [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ]) {
      const cap = new THREE.Mesh(capGeo, goldTrimMat);
      cap.scale.set(1.08, 0.68, 1.08);
      cap.position.set(cx, 0.18, cz);
      cap.castShadow = true;
      this.root.add(cap);
    }
  }

  buildCornerStables() {
    const texLoader = new THREE.TextureLoader();
    const goldMountMat = new THREE.MeshStandardMaterial({
      color: 0xd9b158,
      roughness: 0.3,
      metalness: 0.78,
    });

    for (const faction of FACTION_LIST) {
      const cfg = FACTION_TRACK_CONFIG[faction.id];
      const { x, z } = faction.stableCenter;
      const yardTex = texLoader.load(`/textures/board/yard_${faction.id}.jpg`);
      yardTex.colorSpace = THREE.SRGBColorSpace;
      yardTex.anisotropy = 4;

      const zoneMat = new THREE.MeshStandardMaterial({
        color: faction.color,
        roughness: 0.42,
        metalness: 0.38,
      });

      const innerMat = new THREE.MeshStandardMaterial({
        map: yardTex,
        emissive: new THREE.Color(faction.accentColor),
        emissiveIntensity: faction.id === 'suthi' ? 0.08 : 0.04,
        roughness: 0.56,
        metalness: 0.1,
      });
      if (faction.id === 'suthi') {
        this.suthiYardMat = innerMat;
      }

      const glowMat = new THREE.MeshStandardMaterial({
        color: faction.accentColor,
        emissive: new THREE.Color(faction.accentColor),
        emissiveIntensity: 0.32,
        roughness: 0.34,
        metalness: 0.58,
      });

      // Khung viền vàng cổ bao quanh chuồng
      const outerPad = new THREE.Mesh(new THREE.BoxGeometry(5.38, 0.055, 5.38), goldMountMat);
      outerPad.position.set(x, -0.026, z);
      outerPad.receiveShadow = true;
      this.root.add(outerPad);

      const innerPad = new THREE.Mesh(new THREE.BoxGeometry(4.98, 0.062, 4.98), innerMat);
      innerPad.position.set(x, -0.022, z);
      innerPad.receiveShadow = true;
      this.root.add(innerPad);

      // Lớp hào quang động nhẹ xoay chậm trên chuồng Tu Tiên & Vũ Trụ (không che artwork nền chuồng)
      if (faction.id === 'tutien' || faction.id === 'vutru') {
        const rotPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(4.55, 4.55),
          new THREE.MeshBasicMaterial({
            map: createRotatingYardOverlayTexture(faction.id === 'tutien' ? 'bagua' : 'galaxy'),
            transparent: true,
            opacity: faction.id === 'tutien' ? 0.3 : 0.26,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        rotPlane.rotation.x = -Math.PI / 2;
        rotPlane.position.set(x, 0.014, z);
        this.root.add(rotPlane);
        this.yardRotators.push({ mesh: rotPlane, speed: faction.id === 'tutien' ? 0.2 : -0.15 });
      }

      // 4 vòng đứng gọn đẹp trong chuồng (mặt trên ở đúng y = 0, giữ nguyên tọa độ)
      for (const slot of cfg.stableSlots) {
        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(0.52, 0.58, 0.032, 24),
          new THREE.MeshStandardMaterial({
            color: 0x161b24,
            roughness: 0.48,
            metalness: 0.45,
          })
        );
        disc.position.set(slot.x, -0.015, slot.z);
        disc.receiveShadow = true;
        this.root.add(disc);

        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.032, 8, 28), glowMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(slot.x, 0.01, slot.z);
        this.root.add(ring);
      }

      // 4 CỌC PHA LÊ ĐA DIỆN TRONG SUỐT Ở 4 GÓC TRONG BÀN CỜ (thay hình nón trơn cũ!)
      const cornerX = x + Math.sign(x) * 2.38;
      const cornerZ = z + Math.sign(z) * 2.38;

      const crystalBase = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.24, 6), goldMountMat);
      crystalBase.position.set(cornerX, 0.12, cornerZ);
      crystalBase.castShadow = true;
      this.root.add(crystalBase);

      const crystalMat = new THREE.MeshPhysicalMaterial({
        color: faction.color,
        emissive: new THREE.Color(faction.accentColor),
        emissiveIntensity: 0.42,
        roughness: 0.14,
        metalness: 0.12,
        transmission: 0.38,
        thickness: 0.6,
        transparent: true,
        opacity: 0.92,
      });

      const crystalGroup = new THREE.Group();
      crystalGroup.position.set(cornerX, 0.78, cornerZ);

      // Thân pha lê lục giác vát nhọn 2 đầu
      const mainCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), crystalMat);
      mainCrystal.scale.set(0.75, 2.05, 0.75);
      mainCrystal.castShadow = true;
      crystalGroup.add(mainCrystal);

      // 2 tinh thể pha lê nhỏ mọc chếch hai bên gốc
      const shardA = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), crystalMat);
      shardA.scale.set(0.65, 1.55, 0.65);
      shardA.position.set(0.18, -0.32, 0.1);
      shardA.rotation.z = -0.35;
      crystalGroup.add(shardA);

      const shardB = shardA.clone();
      shardB.position.set(-0.16, -0.36, -0.12);
      shardB.rotation.z = 0.38;
      crystalGroup.add(shardB);

      this.root.add(crystalGroup);
      this.cornerAccents.push({ group: crystalGroup, baseY: 0.78, phase: x * 0.3 + z * 0.2 });
    }
  }

  buildOuterTrack() {
    const tileGeo = new THREE.BoxGeometry(0.86, 0.065, 0.86);
    const frameGeo = new THREE.BoxGeometry(0.92, 0.032, 0.92);

    // Ô thường: Đá cẩm thạch kem ấm tự nhiên + roughness 0.65 chống chói gương tuyệt đối
    const neutralMat = new THREE.MeshStandardMaterial({
      map: createCreamMarbleTileTexture(),
      roughness: 0.65,
      metalness: 0.04,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });

    const neutralGoldFrameMat = new THREE.MeshStandardMaterial({
      color: 0xc29b4a,
      emissive: 0x452c07,
      emissiveIntensity: 0.1,
      roughness: 0.38,
      metalness: 0.68,
    });

    const elbowFrameMat = new THREE.MeshStandardMaterial({
      color: 0xe6be63,
      emissive: 0x713f12,
      emissiveIntensity: 0.2,
      roughness: 0.32,
      metalness: 0.76,
    });

    const factionTileMats = {};
    const factionGlowMats = {};
    for (const f of FACTION_LIST) {
      factionTileMats[f.id] = new THREE.MeshStandardMaterial({
        color: f.color,
        emissive: new THREE.Color(f.color),
        emissiveIntensity: 0.16,
        roughness: 0.22,
        metalness: 0.16,
      });
      factionGlowMats[f.id] = new THREE.MeshStandardMaterial({
        color: f.accentColor,
        emissive: new THREE.Color(f.accentColor),
        emissiveIntensity: 0.35,
        roughness: 0.34,
        metalness: 0.58,
      });
    }

    const neutralFrameCells = [];
    const pickRingGeo = new THREE.RingGeometry(0.28, 0.42, 18);
    const pickRingMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });

    for (const cell of OUTER_TRACK) {
      let topMat = neutralMat;
      let specialFrameMat = null;

      if (cell.startFactionId) {
        topMat = factionTileMats[cell.startFactionId];
        specialFrameMat = factionGlowMats[cell.startFactionId];
      } else if (cell.homeEntryFactionId) {
        specialFrameMat = factionGlowMats[cell.homeEntryFactionId];
      } else if (cell.isElbow) {
        specialFrameMat = elbowFrameMat;
      }

      if (specialFrameMat) {
        const frame = new THREE.Mesh(frameGeo, specialFrameMat);
        frame.position.set(cell.x, -0.025, cell.z);
        this.root.add(frame);
      } else {
        neutralFrameCells.push(cell);
      }

      const tile = new THREE.Mesh(tileGeo, topMat);
      tile.position.set(cell.x, -0.03, cell.z);
      tile.receiveShadow = true;
      tile.userData.trackIndex = cell.index;
      this.root.add(tile);
      this.trackTileMeshes.set(cell.index, tile);

      const pickRing = new THREE.Mesh(pickRingGeo, pickRingMat);
      pickRing.rotation.x = -Math.PI / 2;
      pickRing.position.set(cell.x, 0.015, cell.z);
      pickRing.userData.trackIndex = cell.index;
      pickRing.visible = false;
      this.root.add(pickRing);
      this.trapTargetRings.set(cell.index, pickRing);

      if (cell.startFactionId) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.24, 0.35, 20),
          factionGlowMats[cell.startFactionId]
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(cell.x, 0.006, cell.z);
        this.root.add(ring);
      } else if (cell.homeEntryFactionId) {
        const f = FACTIONS[cell.homeEntryFactionId];
        const gateDiamond = new THREE.Mesh(
          new THREE.RingGeometry(0.16, 0.31, 4),
          new THREE.MeshStandardMaterial({
            color: f.color,
            emissive: new THREE.Color(f.color),
            emissiveIntensity: 0.55,
            roughness: 0.24,
          })
        );
        gateDiamond.rotation.x = -Math.PI / 2;
        gateDiamond.position.set(cell.x, 0.006, cell.z);
        this.root.add(gateDiamond);
      }
    }

    if (neutralFrameCells.length > 0) {
      const instancedFrames = new THREE.InstancedMesh(
        frameGeo,
        neutralGoldFrameMat,
        neutralFrameCells.length
      );
      const dummy = new THREE.Object3D();
      neutralFrameCells.forEach((cell, i) => {
        dummy.position.set(cell.x, -0.025, cell.z);
        dummy.updateMatrix();
        instancedFrames.setMatrixAt(i, dummy.matrix);
      });
      instancedFrames.instanceMatrix.needsUpdate = true;
      this.root.add(instancedFrames);
    }
  }

  buildHomeLadders() {
    for (const faction of FACTION_LIST) {
      const cfg = FACTION_TRACK_CONFIG[faction.id];
      const pal = DEEP_STEP_PALETTE[faction.id] || DEEP_STEP_PALETTE.tutien;
      // Cạnh bên pha lê đậm bão hòa cao, không bạc màu
      const sideMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(pal.mid),
        emissive: new THREE.Color(pal.outer),
        emissiveIntensity: 0.14,
        roughness: 0.42,
        metalness: 0.18,
      });

      const rimMat = new THREE.MeshStandardMaterial({
        color: 0xc8963e,
        emissive: 0x422006,
        emissiveIntensity: 0.1,
        roughness: 0.34,
        metalness: 0.72,
      });

      for (const rung of cfg.homeSteps) {
        const blockHeight = rung.y + 0.04;
        const topTexture = createStepNumberTexture(rung.step, faction.id);
        // Mặt trên roughness 0.62 + emissiveIntensity 0 để màu đậm rực rỡ & chữ số 1-6 rõ nét 100%!
        const topMat = new THREE.MeshStandardMaterial({
          map: topTexture,
          roughness: 0.62,
          metalness: 0.06,
          emissive: 0x000000,
          emissiveIntensity: 0,
        });

        const materials = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
        const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(0.84, blockHeight, 0.84), materials);
        stepMesh.position.set(rung.x, rung.y - blockHeight / 2, rung.z);
        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        this.root.add(stepMesh);

        const stepRim = new THREE.Mesh(new THREE.BoxGeometry(0.89, 0.032, 0.89), rimMat);
        stepRim.position.set(rung.x, rung.y - 0.018, rung.z);
        this.root.add(stepRim);
      }
    }
  }

  /**
   * Đài Trung Tâm: Đài vàng chạm tia mặt trời 8 cánh + viên pha lê đa diện lơ lửng xoay chậm phát sáng dịu.
   */
  buildCenterSanctuary() {
    const sanctuary = new THREE.Group();
    sanctuary.name = 'center_sanctuary';

    const jadeBaseMat = new THREE.MeshStandardMaterial({
      color: 0x0d3632,
      roughness: 0.26,
      metalness: 0.36,
    });

    const ornateGoldMat = new THREE.MeshStandardMaterial({
      color: 0xf0c96d,
      emissive: 0x854d0e,
      emissiveIntensity: 0.28,
      roughness: 0.22,
      metalness: 0.86,
    });

    // Bệ Thánh Điện bát giác ngọc-vàng 2 tầng
    const baseLower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.04, CENTER_DAIS_HEIGHT * 0.52, 8),
      jadeBaseMat
    );
    baseLower.position.y = CENTER_DAIS_HEIGHT * 0.26 - 0.02;
    baseLower.castShadow = true;
    baseLower.receiveShadow = true;
    sanctuary.add(baseLower);

    const baseUpper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.74, 0.86, CENTER_DAIS_HEIGHT * 0.5, 8),
      ornateGoldMat
    );
    baseUpper.position.y = CENTER_DAIS_HEIGHT * 0.74 - 0.02;
    baseUpper.castShadow = true;
    baseUpper.receiveShadow = true;
    sanctuary.add(baseUpper);

    // 8 tia mặt trời vàng chạm nổi tỏa quanh đài trung tâm
    const rayGeo = new THREE.ConeGeometry(0.14, 0.56, 4);
    rayGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ray = new THREE.Mesh(rayGeo, ornateGoldMat);
      ray.position.set(Math.cos(a) * 0.96, CENTER_DAIS_HEIGHT * 0.52, Math.sin(a) * 0.96);
      ray.rotation.y = -a + Math.PI / 2;
      ray.scale.set(1, 0.38, i % 2 === 0 ? 1.15 : 0.85);
      sanctuary.add(ray);
    }

    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.052, 10, 32), ornateGoldMat);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = CENTER_DAIS_HEIGHT;
    sanctuary.add(goldRing);

    // 4 cột pha lê nguyên tố mini quanh Thánh Điện phát sáng luân phiên
    const pillarSpecs = [
      { id: 'tutien', x: -0.6, z: 0 },
      { id: 'suthi', x: 0, z: -0.6 },
      { id: 'robot', x: 0.6, z: 0 },
      { id: 'vutru', x: 0, z: 0.6 },
    ];

    pillarSpecs.forEach((p, idx) => {
      const f = FACTIONS[p.id];
      const mat = new THREE.MeshStandardMaterial({
        color: f.color,
        emissive: new THREE.Color(f.accentColor),
        emissiveIntensity: 0.55,
        roughness: 0.18,
        metalness: 0.45,
      });

      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.48, 6), ornateGoldMat);
      pillar.position.set(p.x, CENTER_DAIS_HEIGHT + 0.22, p.z);
      sanctuary.add(pillar);

      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mat);
      crystal.scale.set(0.75, 1.45, 0.75);
      crystal.position.set(p.x, CENTER_DAIS_HEIGHT + 0.54, p.z);
      sanctuary.add(crystal);

      this.sanctuaryPillars.push({ mat, crystal, index: idx });
    });

    // Viên Pha Lê trung tâm lơ lửng xoay chậm phát ánh sáng dịu (kèm hỗ trợ center_nexus.glb)
    this.nexusGroup = new THREE.Group();
    this.nexusGroup.position.set(0, CENTER_DAIS_HEIGHT + 0.14, 0);
    sanctuary.add(this.nexusGroup);

    const floatingCrystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xc4b5fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      roughness: 0.1,
      metalness: 0.15,
      transmission: 0.45,
      transparent: true,
      opacity: 0.94,
    });
    const centerCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), floatingCrystalMat);
    centerCrystal.name = 'nexus_core';
    centerCrystal.scale.set(0.75, 1.65, 0.75);
    centerCrystal.position.y = 0.78;
    this.nexusGroup.add(centerCrystal);

    const haloRingA = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.022, 10, 32), ornateGoldMat);
    haloRingA.name = 'nexus_ring_a';
    haloRingA.position.y = 0.78;
    haloRingA.rotation.x = Math.PI * 0.38;
    this.nexusGroup.add(haloRingA);

    const haloRingB = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 10, 28), ornateGoldMat);
    haloRingB.name = 'nexus_ring_b';
    haloRingB.position.y = 0.78;
    haloRingB.rotation.y = Math.PI * 0.4;
    this.nexusGroup.add(haloRingB);

    this.root.add(sanctuary);
  }

  buildDestinationMarker() {
    this.destinationMarker = new THREE.Group();
    this.destinationMarker.visible = false;

    this.destinationRing = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.48, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.destinationRing.rotation.x = -Math.PI / 2;
    this.destinationRing.position.y = 0.03;
    this.destinationMarker.add(this.destinationRing);

    this.destinationBeacon = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.5, 6),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.destinationBeacon.rotation.x = Math.PI;
    this.destinationBeacon.position.y = 0.95;
    this.destinationMarker.add(this.destinationBeacon);

    this.root.add(this.destinationMarker);

    // Nhóm 4 vòng tô sáng tất cả ô đích hợp lệ (hỗ trợ người chơi Mobile nhìn rõ ngay mọi ô đáp)
    const destPoolGeo = new THREE.RingGeometry(0.24, 0.39, 22);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(destPoolGeo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.root.add(ring);
      this.validDestRings.push(ring);
    }
  }

  showValidDestinations(destinations = []) {
    for (let i = 0; i < this.validDestRings.length; i++) {
      const ring = this.validDestRings[i];
      const dest = destinations[i];
      if (!dest) {
        ring.visible = false;
        continue;
      }
      ring.visible = true;
      ring.position.set(dest.x, (dest.y || 0) + 0.022, dest.z);
      ring.material.color.setHex(dest.isKick ? 0xf97316 : 0x38bdf8);
    }
  }

  showDestinationMarker(worldPos, colorHex = 0x38bdf8, isKick = false) {
    if (!this.destinationMarker) return;
    const color = isKick ? 0xf97316 : colorHex;
    this.destinationMarker.visible = true;
    this.destinationMarker.position.set(worldPos.x, worldPos.y, worldPos.z);
    this.destinationRing.material.color.setHex(color);
    this.destinationBeacon.material.color.setHex(color);
    this.destinationBeacon.material.emissive.setHex(color);
  }

  hideDestinationMarker() {
    if (this.destinationMarker) {
      this.destinationMarker.visible = false;
    }
  }

  pulseCenterCrystal(factionId) {
    if (!this.nexusGroup) return;
    const f = FACTIONS[factionId];
    this.nexusGroup.scale.setScalar(1.32);
    if (f) {
      this.nexusGroup.traverse((child) => {
        if (child.isMesh && child.name === 'nexus_core' && child.material?.emissive) {
          child.material.emissive.setHex(f.color);
        }
      });
    }
  }

  setTrapTargetTiles(trackIndices = []) {
    const allowed = new Set(trackIndices);
    for (const [idx, ring] of this.trapTargetRings.entries()) {
      ring.visible = allowed.has(idx);
    }
  }

  getTrapTargetMeshes() {
    const list = [];
    for (const [idx, ring] of this.trapTargetRings.entries()) {
      if (ring.visible) {
        const tile = this.trackTileMeshes.get(idx);
        if (tile) list.push(tile);
        list.push(ring);
      }
    }
    return list;
  }

  /**
   * Đồng bộ khắc ấn dung nham nứt phát sáng nằm trực tiếp trên các ô bẫy (boardTraps).
   */
  syncBoardTraps(boardTraps = []) {
    while (this.trapVisualGroup.children.length > 0) {
      const child = this.trapVisualGroup.children[0];
      this.trapVisualGroup.remove(child);
      child.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    this.trapMeshes = [];

    for (const trap of boardTraps) {
      const cell = OUTER_TRACK[trap.trackIndex];
      if (!cell) continue;

      const tGroup = new THREE.Group();
      tGroup.position.set(cell.x, 0.022, cell.z);

      const core = new THREE.Mesh(
        new THREE.CircleGeometry(0.38, 12),
        new THREE.MeshStandardMaterial({
          color: 0xff4500,
          emissive: 0xff3300,
          emissiveIntensity: 1.75,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      );
      core.rotation.x = -Math.PI / 2;
      tGroup.add(core);

      const crackRing = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.46, 6),
        new THREE.MeshStandardMaterial({
          color: 0xfde047,
          emissive: 0xf97316,
          emissiveIntensity: 2.0,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
        })
      );
      crackRing.rotation.x = -Math.PI / 2;
      crackRing.position.y = 0.006;
      tGroup.add(crackRing);

      this.trapVisualGroup.add(tGroup);
      this.trapMeshes.push({ group: tGroup, crackRing, core });
    }
  }

  applyGraphicsPreset(preset) {
    this.worldEnvironments?.applyGraphicsPreset(preset);
  }

  update(dt, elapsed, camera = null) {
    // 4 cọc pha lê góc bàn cờ xoay & bồng bềnh nhẹ
    for (const ca of this.cornerAccents) {
      ca.group.rotation.y = elapsed * 0.85 + ca.phase;
      ca.group.position.y = ca.baseY + Math.sin(elapsed * 2.2 + ca.phase) * 0.06;
    }

    // Xoay chậm Trận Pháp Bát Quái (Tu Tiên) & xoáy Ngân Hà (Vũ Trụ) trên nền chuồng
    for (const yr of this.yardRotators) {
      yr.mesh.rotation.z += dt * yr.speed;
    }

    // Mạch dung nham chuồng Sử Thi nhấp nháy nhẹ
    if (this.suthiYardMat) {
      this.suthiYardMat.emissiveIntensity = 0.06 + Math.sin(elapsed * 2.4) * 0.035;
    }

    // 4 cột nguyên tố Thánh Điện phát sáng luân phiên
    for (const p of this.sanctuaryPillars) {
      const wave = Math.sin(elapsed * 2.4 - p.index * (Math.PI / 2)) * 0.5 + 0.5;
      p.mat.emissiveIntensity = 0.2 + wave * 0.55;
      p.crystal.rotation.y = elapsed * 1.6 + p.index;
      p.crystal.position.y = CENTER_DAIS_HEIGHT + 0.6 + wave * 0.08;
    }

    // Xoay nhẹ Thánh Vật trung tâm
    if (this.nexusGroup) {
      this.nexusGroup.rotation.y = elapsed * 0.72;
      this.nexusGroup.position.y = CENTER_DAIS_HEIGHT + 0.16 + Math.sin(elapsed * 2.1) * 0.08;
      if (this.nexusGroup.scale.x > 1.001) {
        const s = THREE.MathUtils.lerp(this.nexusGroup.scale.x, 1, 0.08);
        this.nexusGroup.scale.setScalar(s);
      }
      const ringA = this.nexusGroup.getObjectByName('nexus_ring_a');
      const ringB = this.nexusGroup.getObjectByName('nexus_ring_b');
      if (ringA) ringA.rotation.x = elapsed * 1.2;
      if (ringB) ringB.rotation.z = -elapsed * 1.5;
    }

    if (this.destinationMarker?.visible) {
      this.destinationBeacon.position.y = 0.9 + Math.sin(elapsed * 6) * 0.14;
      this.destinationBeacon.rotation.y = elapsed * 2.5;
      const pulse = 1 + Math.sin(elapsed * 6) * 0.08;
      this.destinationRing.scale.setScalar(pulse);
    }

    for (const tm of this.trapMeshes) {
      tm.crackRing.rotation.z = elapsed * 1.4;
      const pulse = 0.92 + Math.sin(elapsed * 5.5) * 0.1;
      tm.core.scale.setScalar(pulse);
    }

    for (let i = 0; i < this.validDestRings.length; i++) {
      const r = this.validDestRings[i];
      if (r.visible) {
        const p = 0.94 + Math.sin(elapsed * 5 + i) * 0.1;
        r.scale.setScalar(p);
      }
    }

    this.worldEnvironments?.update(dt, elapsed, camera);
  }
}
