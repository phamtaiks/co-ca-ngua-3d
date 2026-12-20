import * as THREE from 'three';
import { FACTIONS } from '../../../shared/factions.js';
import { getDiceSkinConfig } from '../../../shared/shop.js';

const DIE_SIZE = 0.78;
const TRAY_Z = 9.25;
const TRAY_TOP_Y = 0.08;

const PIP_LAYOUT = {
  1: [[0.5, 0.5]],
  2: [
    [0.26, 0.26],
    [0.74, 0.74],
  ],
  3: [
    [0.26, 0.26],
    [0.5, 0.5],
    [0.74, 0.74],
  ],
  4: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  5: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.5, 0.5],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  6: [
    [0.26, 0.23],
    [0.74, 0.23],
    [0.26, 0.5],
    [0.74, 0.5],
    [0.26, 0.77],
    [0.74, 0.77],
  ],
};

function drawStar(ctx, cx, cy, spikes, outerR, innerR, fillStyle, strokeStyle = null) {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function drawAnimeFaceDecor(ctx, size, value, theme) {
  if (theme === 'doraemon') {
    // Khung đỏ bóng & sao nhỏ lấp lánh trên nền xanh bảo bối
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, size - 18, size - 18);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, size - 40, size - 40);

    // Điểm sao nhỏ trang trí
    [
      [42, 42],
      [214, 42],
      [42, 214],
      [214, 214],
    ].forEach(([sx, sy]) => drawStar(ctx, sx, sy, 4, 8, 3, '#fef9c3'));
    return;
  }

  if (theme === 'naruto') {
    // Luồng chakra xoáy xanh-vàng + 4 góc đồng cổ khắc hoa văn
    ctx.save();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(128, 128, 92, 0.2, Math.PI * 1.35);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
    ctx.beginPath();
    ctx.arc(128, 128, 78, Math.PI, Math.PI * 2.2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#b48a4e';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, size - 14, size - 14);
    ctx.fillStyle = '#c29b59';
    [
      [0, 0],
      [size - 34, 0],
      [0, size - 34],
      [size - 34, size - 34],
    ].forEach(([x, y]) => {
      ctx.fillRect(x, y, 34, 34);
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 3, y + 3, 28, 28);
    });
    return;
  }

  if (theme === 'onepiece') {
    // Vân xoáy Trái Ác Quỷ màu tím đậm + viền dây thừng vàng
    ctx.save();
    ctx.strokeStyle = 'rgba(216, 180, 254, 0.28)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const cx = 56 + (i % 3) * 72;
      const cy = 68 + Math.floor(i / 3) * 120;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 1.65);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 15;
    ctx.strokeRect(8, 8, size - 16, size - 16);
    ctx.strokeStyle = '#fef08a';
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, size - 32, size - 32);
    ctx.setLineDash([]);
    return;
  }

  if (theme === 'dragonball') {
    // Hào quang lửa vàng + tia sét Super Saiyan + khung rồng vàng
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(28, 70);
    ctx.lineTo(54, 96);
    ctx.lineTo(38, 124);
    ctx.lineTo(66, 148);
    ctx.moveTo(226, 62);
    ctx.lineTo(200, 92);
    ctx.lineTo(216, 118);
    ctx.lineTo(192, 152);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, size - 16, size - 16);
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, size - 36, size - 36);
  }
}

function drawAnimePip(ctx, px, py, r, value, theme, pipStops) {
  if (theme === 'doraemon') {
    // Chuông vàng Doraemon sáng bóng!
    const g = ctx.createRadialGradient(px - r * 0.25, py - r * 0.25, 2, px, py, r);
    g.addColorStop(0, '#fffbeb');
    g.addColorStop(0.45, '#facc15');
    g.addColorStop(1, '#b45309');
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Đường gờ giữa chuông + lỗ chuông đen
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px - r * 0.85, py - r * 0.12);
    ctx.lineTo(px + r * 0.85, py - r * 0.12);
    ctx.stroke();
    ctx.fillStyle = '#451a03';
    ctx.beginPath();
    ctx.arc(px, py + r * 0.22, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(px - 2, py + r * 0.22, 4, r * 0.65);
    return;
  }

  if (theme === 'naruto') {
    if (value === 1) {
      // Xoáy Làng Lá / Uzumaki vàng rực cỡ lớn
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 7;
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 5.2; a += 0.16) {
        const rad = a * 3.1;
        const x = px + Math.cos(a) * rad;
        const y = py + Math.sin(a) * rad;
        if (a === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      return;
    }
    // Ngọc Tomoe vàng phát sáng
    const g = ctx.createRadialGradient(px, py, 2, px, py, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#fde047');
    g.addColorStop(1, '#ea580c');
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.fillStyle = '#7c2d12';
    ctx.beginPath();
    ctx.arc(px, py, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (theme === 'onepiece') {
    if (value === 1) {
      // Mũ Rơm Hải Tặc vàng rực rỡ ở mặt 1!
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(px, py + 14, 58, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py + 10, 36, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Dải ruy-băng đỏ trên mũ rơm
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(px - 35, py - 2, 70, 12);
      return;
    }
    // Đồng tiền vàng Berry ($) lấp lánh
    const g = ctx.createRadialGradient(px - r * 0.25, py - r * 0.25, 2, px, py, r);
    g.addColorStop(0, '#fef9c3');
    g.addColorStop(0.55, '#facc15');
    g.addColorStop(1, '#a16207');
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#713f12';
    ctx.font = `900 ${Math.round(r * 1.15)}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('฿', px, py + 1);
    return;
  }

  if (theme === 'dragonball') {
    if (value === 1) {
      // Biểu tượng chữ "悟" (Ngộ) + vòng vàng rực ở mặt 1
      ctx.beginPath();
      ctx.arc(px, py, 54, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = '#fef9c3';
      ctx.font = '900 66px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('悟', px, py + 3);
      return;
    }
    // Viên Ngọc Rồng tròn cam-vàng có ngôi sao 5 cánh đỏ rực bên trong!
    const g = ctx.createRadialGradient(px - r * 0.28, py - r * 0.28, 2, px, py, r);
    g.addColorStop(0, '#fffbeb');
    g.addColorStop(0.45, '#fbbf24');
    g.addColorStop(1, '#d97706');
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawStar(ctx, px, py, 5, r * 0.68, r * 0.3, '#dc2626', '#7f1d1d');
    return;
  }

  // Mặc định cho các skin cơ bản
  ctx.beginPath();
  ctx.arc(px, py + 3, r + 2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.fill();

  const pipGrad = ctx.createRadialGradient(px - r * 0.28, py - r * 0.28, 2, px, py, r);
  pipGrad.addColorStop(0, pipStops[0]);
  pipGrad.addColorStop(0.5, pipStops[1]);
  pipGrad.addColorStop(1, pipStops[2]);

  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.fillStyle = pipGrad;
  ctx.fill();
}

function createDieFaceTexture(value, visual) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Nền xúc xắc theo Skin
  const bgGrad = ctx.createRadialGradient(128, 128, 18, 128, 128, 178);
  bgGrad.addColorStop(0, visual.bgInner);
  bgGrad.addColorStop(0.72, visual.bgMid);
  bgGrad.addColorStop(1, visual.bgOuter);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  if (visual.theme) {
    drawAnimeFaceDecor(ctx, size, value, visual.theme);
  } else {
    ctx.strokeStyle = visual.border;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, size - 20, size - 20);
  }

  const isRed = value === 1 || value === 4;
  const pipRadius = value === 1 ? 36 : 24;
  const pipStops = isRed ? visual.pipRed : visual.pipDark;

  for (const [nx, ny] of PIP_LAYOUT[value]) {
    drawAnimePip(ctx, nx * size, ny * size, pipRadius, value, visual.theme, pipStops);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Thứ tự 6 mặt của BoxGeometry trong Three.js:
 * [0]=+X (3), [1]=-X (4), [2]=+Y (1), [3]=-Y (6), [4]=+Z (2), [5]=-Z (5).
 */
function getTargetQuaternionForValue(value, yawAngle = 0) {
  const qFace = new THREE.Quaternion();
  switch (value) {
    case 1:
      qFace.identity();
      break;
    case 2:
      qFace.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
      break;
    case 3:
      qFace.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
      break;
    case 4:
      qFace.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
      break;
    case 5:
      qFace.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      break;
    case 6:
      qFace.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
      break;
    default:
      qFace.identity();
  }

  const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawAngle);
  return qYaw.multiply(qFace);
}

export class DiceRoller3D {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'dice_roller_3d';

    this.trayRimMat = null;
    this.diceMeshes = [];
    this.rollAnim = null;
    this.skinMaterialsCache = new Map();
    this.currentSkinKey = 'classic';

    // Hiệu ứng hạt lấp lánh & vòng sáng khi tung xúc xắc
    this.sparkleGeo = new THREE.OctahedronGeometry(0.085, 0);
    this.sparkleParticles = [];
    this.landingRings = [];

    this.buildDiceTray();
    this.buildDiceMeshes();
    this.scene.add(this.root);
  }

  /**
   * Xoay toàn bộ khay tung xúc xắc 3D theo hướng đứng của người chơi để luôn nằm phía dưới màn hình.
   */
  setOrientationYaw(yaw = 0) {
    this.root.rotation.y = Number(yaw) || 0;
  }

  getMaterialsForSkin(skinKey = 'classic') {
    const cfg = getDiceSkinConfig(skinKey);
    if (this.skinMaterialsCache.has(cfg.key)) {
      return this.skinMaterialsCache.get(cfg.key);
    }

    const faceOrder = [3, 4, 1, 6, 2, 5];
    const visual = cfg.visual;
    const materials = faceOrder.map(
      (val) =>
        new THREE.MeshStandardMaterial({
          map: createDieFaceTexture(val, visual),
          emissive: new THREE.Color(visual.emissive || 0x000000),
          emissiveIntensity: visual.emissiveIntensity || 0,
          roughness: visual.roughness ?? 0.22,
          metalness: visual.metalness ?? 0.14,
        })
    );
    this.skinMaterialsCache.set(cfg.key, materials);
    return materials;
  }

  rebuildCornerOrnaments(dieMesh, visual) {
    const old = dieMesh.getObjectByName('die_ornaments');
    if (old) {
      dieMesh.remove(old);
      old.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
    }

    if (!visual?.cornerShape) return;

    const group = new THREE.Group();
    group.name = 'die_ornaments';
    const half = DIE_SIZE * 0.5;

    let geo;
    if (visual.cornerShape === 'bell') {
      geo = new THREE.SphereGeometry(0.085, 10, 8);
    } else if (visual.cornerShape === 'plate') {
      geo = new THREE.BoxGeometry(0.13, 0.13, 0.13);
    } else if (visual.cornerShape === 'dragon') {
      geo = new THREE.OctahedronGeometry(0.1, 0);
    } else {
      geo = new THREE.OctahedronGeometry(0.085, 0);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: visual.cornerColor || 0xfacc15,
      emissive: new THREE.Color(visual.cornerColor || 0xfacc15),
      emissiveIntensity: visual.cornerShape === 'dragon' ? 0.85 : 0.45,
      roughness: 0.2,
      metalness: 0.88,
    });

    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(sx * half, sy * half, sz * half);
          group.add(m);
        }
      }
    }

    dieMesh.add(group);
  }

  applySkin(skinKey = 'classic') {
    const cfg = getDiceSkinConfig(skinKey);
    if (this.currentSkinKey === cfg.key && this.diceMeshes.length > 0) return;
    this.currentSkinKey = cfg.key;
    const materials = this.getMaterialsForSkin(cfg.key);
    for (const die of this.diceMeshes) {
      die.material = materials;
      this.rebuildCornerOrnaments(die, cfg.visual);
    }
  }

  buildDiceTray() {
    const trayGroup = new THREE.Group();
    trayGroup.position.set(0, 0, TRAY_Z);

    // Sinh mặt lót khay đá ngọc bích trầm có họa tiết cổ mây nhẹ ở 4 góc
    const trayC = document.createElement('canvas');
    trayC.width = 512;
    trayC.height = 256;
    const tCtx = trayC.getContext('2d');
    const bgG = tCtx.createRadialGradient(256, 128, 22, 256, 128, 260);
    bgG.addColorStop(0, '#174f47');
    bgG.addColorStop(0.65, '#0d332e');
    bgG.addColorStop(1, '#071f1d');
    tCtx.fillStyle = bgG;
    tCtx.fillRect(0, 0, 512, 256);

    // Hoa văn đường chỉ vàng mảnh bên trong lòng khay ngọc
    tCtx.strokeStyle = 'rgba(234, 197, 108, 0.52)';
    tCtx.lineWidth = 4;
    tCtx.strokeRect(16, 16, 480, 224);
    tCtx.strokeStyle = 'rgba(94, 234, 212, 0.25)';
    tCtx.lineWidth = 2;
    tCtx.strokeRect(26, 26, 460, 204);
    // Họa tiết mây góc
    tCtx.fillStyle = 'rgba(234, 197, 108, 0.45)';
    for (const [cx, cy] of [[24, 24], [488, 24], [24, 232], [488, 232]]) {
      tCtx.beginPath();
      tCtx.arc(cx, cy, 10, 0, Math.PI * 2);
      tCtx.fill();
    }
    const trayFloorTex = new THREE.CanvasTexture(trayC);
    trayFloorTex.colorSpace = THREE.SRGBColorSpace;

    // Lòng khay đá ngọc bích trầm dịu mắt giúp 2 viên xúc xắc ngà nổi bật sắc nét
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(3.65, 0.2, 1.95),
      new THREE.MeshStandardMaterial({
        map: trayFloorTex,
        roughness: 0.42,
        metalness: 0.22,
      })
    );
    floor.position.y = TRAY_TOP_Y - 0.1;
    floor.receiveShadow = true;
    trayGroup.add(floor);

    // Tầng đế đá ngọc tối bên dưới tạo độ dày nổi khối 3D
    const baseFoot = new THREE.Mesh(
      new THREE.BoxGeometry(3.92, 0.16, 2.2),
      new THREE.MeshStandardMaterial({
        color: 0x092422,
        roughness: 0.45,
        metalness: 0.32,
      })
    );
    baseFoot.position.y = TRAY_TOP_Y - 0.24;
    trayGroup.add(baseFoot);

    // Khung viền vàng đồng cổ chạm khắc bo vát 4 phía
    this.trayRimMat = new THREE.MeshStandardMaterial({
      color: 0xe6be63,
      emissive: 0x6b4410,
      emissiveIntensity: 0.18,
      roughness: 0.28,
      metalness: 0.78,
    });

    const rimFront = new THREE.Mesh(new THREE.BoxGeometry(3.86, 0.26, 0.16), this.trayRimMat);
    rimFront.position.set(0, TRAY_TOP_Y + 0.05, 0.98);
    rimFront.castShadow = true;
    rimFront.receiveShadow = true;
    const rimBack = rimFront.clone();
    rimBack.position.z = -0.98;

    const rimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 2.12), this.trayRimMat);
    rimLeft.position.set(-1.86, TRAY_TOP_Y + 0.05, 0);
    rimLeft.castShadow = true;
    rimLeft.receiveShadow = true;
    const rimRight = rimLeft.clone();
    rimRight.position.x = 1.86;

    trayGroup.add(rimFront, rimBack, rimLeft, rimRight);

    // 4 chốt hoa văn góc vàng nổi sắc nét
    const cornerGeo = new THREE.OctahedronGeometry(0.16, 0);
    for (const [cx, cz] of [
      [-1.88, -1.0],
      [1.88, -1.0],
      [1.88, 1.0],
      [-1.88, 1.0],
    ]) {
      const cap = new THREE.Mesh(cornerGeo, this.trayRimMat);
      cap.scale.set(1.15, 0.72, 1.15);
      cap.position.set(cx, TRAY_TOP_Y + 0.16, cz);
      trayGroup.add(cap);
    }

    this.root.add(trayGroup);
  }

  buildDiceMeshes() {
    const materials = this.getMaterialsForSkin('classic');
    const geo = new THREE.BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE);
    const restY = TRAY_TOP_Y + DIE_SIZE / 2;

    const restCoords = [
      new THREE.Vector3(-0.72, restY, TRAY_Z),
      new THREE.Vector3(0.72, restY, TRAY_Z),
    ];

    for (let i = 0; i < 2; i++) {
      const die = new THREE.Mesh(geo, materials);
      die.castShadow = true;
      die.receiveShadow = true;
      die.position.copy(restCoords[i]);
      die.quaternion.copy(getTargetQuaternionForValue(i === 0 ? 1 : 6, i === 0 ? -0.15 : 0.18));
      this.root.add(die);
      this.diceMeshes.push(die);
    }
  }

  spawnSparkles(pos, colors, count = 8, spread = 1.6, upSpeed = 2.6) {
    if (!colors || colors.length === 0) return;
    // Giới hạn tổng số hạt để luôn mượt 60fps trên máy yếu
    if (this.sparkleParticles.length > 95) return;

    for (let i = 0; i < count; i++) {
      const col = colors[i % colors.length];
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkleGeo, mat);
      const scale = 0.65 + Math.random() * 0.95;
      mesh.scale.set(scale * 0.7, scale * 1.45, scale * 0.7);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.45,
        pos.y + (Math.random() - 0.5) * 0.35,
        pos.z + (Math.random() - 0.5) * 0.45
      );
      this.root.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = (0.5 + Math.random() * 0.9) * spread;
      this.sparkleParticles.push({
        mesh,
        mat,
        vx: Math.cos(angle) * spd,
        vy: upSpeed * (0.45 + Math.random() * 0.75),
        vz: Math.sin(angle) * spd,
        age: 0,
        life: 0.48 + Math.random() * 0.38,
      });
    }
  }

  spawnLandingRing(pos, colorHex) {
    const geo = new THREE.RingGeometry(0.18, 0.4, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, TRAY_TOP_Y + 0.04, pos.z);
    this.root.add(ring);
    this.landingRings.push({ mesh: ring, geo, mat, age: 0, life: 0.55 });
  }

  /**
   * Tung 2 viên xúc xắc 3D bay xoay, tỏa hạt lấp lánh theo Skin & đáp khớp tuyệt đối với [d1, d2].
   */
  roll(d1, d2, factionId = null, diceSkinKey = 'classic') {
    const skinCfg = getDiceSkinConfig(diceSkinKey || 'classic');
    this.applySkin(skinCfg.key);

    const faction = FACTIONS[factionId];
    if (this.trayRimMat) {
      const rimHex = skinCfg.visual?.ringColor || faction?.color || 0x38bdf8;
      this.trayRimMat.emissive.setHex(rimHex);
      this.trayRimMat.emissiveIntensity = 1.05;
    }

    const sparkleColors =
      skinCfg.visual?.sparkleColors ||
      (skinCfg.key === 'gold'
        ? [0xfef08a, 0xfacc15, 0xffffff]
        : skinCfg.key === 'ice'
        ? [0xe0f2fe, 0x38bdf8, 0x67e8f9]
        : skinCfg.key === 'lava'
        ? [0xfef08a, 0xf97316, 0xef4444]
        : null);

    const isAnimeDice = Boolean(skinCfg.visual?.theme);

    const restY = TRAY_TOP_Y + DIE_SIZE / 2;
    const values = [d1, d2];
    const items = values.map((val, idx) => {
      const mesh = this.diceMeshes[idx];
      const startPos = new THREE.Vector3(
        (idx === 0 ? -0.8 : 0.8) + (Math.random() - 0.5) * 0.4,
        4.6 + idx * 0.35,
        4.2
      );
      const endPos = new THREE.Vector3(
        (idx === 0 ? -0.74 : 0.74) + (Math.random() - 0.5) * 0.16,
        restY,
        TRAY_Z + (Math.random() - 0.5) * 0.22
      );

      const finalYaw = (Math.random() - 0.5) * 0.7;
      const targetQuat = getTargetQuaternionForValue(val, finalYaw);

      return {
        mesh,
        startPos,
        endPos,
        targetQuat,
        spinAxis: new THREE.Vector3(
          0.6 + Math.random(),
          0.4 + Math.random(),
          0.5 + Math.random()
        ).normalize(),
        spinSpeed: 15 + idx * 3,
        settledQuatStart: null,
        didBounceSpark: false,
      };
    });

    this.rollAnim = {
      elapsed: 0,
      duration: 0.85,
      trailCooldown: 0,
      sparkleColors,
      ringColor: skinCfg.visual?.ringColor || faction?.color || 0xfde047,
      isAnimeDice,
      items,
    };
  }

  updateSparklesAndRings(dt) {
    for (let i = this.sparkleParticles.length - 1; i >= 0; i--) {
      const p = this.sparkleParticles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.root.remove(p.mesh);
        p.mat.dispose();
        this.sparkleParticles.splice(i, 1);
        continue;
      }
      const k = p.age / p.life;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 4.2 * dt;
      p.mesh.rotation.y += dt * 9;
      p.mesh.rotation.z += dt * 7;
      p.mat.opacity = (1 - k) * (0.65 + Math.sin(p.age * 28) * 0.35);
      p.mesh.scale.setScalar(Math.max(0.05, 1 - k * 0.7));
    }

    for (let i = this.landingRings.length - 1; i >= 0; i--) {
      const r = this.landingRings[i];
      r.age += dt;
      if (r.age >= r.life) {
        this.root.remove(r.mesh);
        r.geo.dispose();
        r.mat.dispose();
        this.landingRings.splice(i, 1);
        continue;
      }
      const k = r.age / r.life;
      const eased = 1 - Math.pow(1 - k, 3);
      r.mesh.scale.setScalar(1 + eased * 4.2);
      r.mat.opacity = (1 - k) * 0.85;
    }
  }

  update(dt) {
    this.updateSparklesAndRings(dt);

    if (this.trayRimMat && this.trayRimMat.emissiveIntensity > 0.36) {
      this.trayRimMat.emissiveIntensity = THREE.MathUtils.lerp(
        this.trayRimMat.emissiveIntensity,
        0.35,
        dt * 2.5
      );
    }

    if (!this.rollAnim) return;

    this.rollAnim.elapsed += dt;
    const t = Math.min(1, this.rollAnim.elapsed / this.rollAnim.duration);
    const { sparkleColors, ringColor, isAnimeDice } = this.rollAnim;

    // Rải tia sao lấp lánh dọc đường tung xúc xắc trên không
    if (sparkleColors) {
      this.rollAnim.trailCooldown -= dt;
      if (this.rollAnim.trailCooldown <= 0 && t < 0.88) {
        this.rollAnim.trailCooldown = isAnimeDice ? 0.045 : 0.085;
        for (const item of this.rollAnim.items) {
          this.spawnSparkles(item.mesh.position, sparkleColors, isAnimeDice ? 3 : 1, 1.1, 1.6);
        }
      }
    }

    for (const item of this.rollAnim.items) {
      const horizT = 1 - Math.pow(1 - t, 2.2);
      const x = THREE.MathUtils.lerp(item.startPos.x, item.endPos.x, horizT);
      const z = THREE.MathUtils.lerp(item.startPos.z, item.endPos.z, horizT);

      let y = item.endPos.y;
      if (t < 0.55) {
        const dropT = t / 0.55;
        y = THREE.MathUtils.lerp(item.startPos.y, item.endPos.y, dropT * dropT);
      } else if (t < 0.8) {
        if (!item.didBounceSpark && sparkleColors) {
          item.didBounceSpark = true;
          this.spawnSparkles(
            item.endPos,
            sparkleColors,
            isAnimeDice ? 12 : 6,
            isAnimeDice ? 2.4 : 1.5,
            isAnimeDice ? 3.2 : 2.2
          );
          this.spawnLandingRing(item.endPos, ringColor);
        }
        const b1 = (t - 0.55) / 0.25;
        y = item.endPos.y + Math.sin(b1 * Math.PI) * 0.72;
      } else {
        const b2 = (t - 0.8) / 0.2;
        y = item.endPos.y + Math.sin(b2 * Math.PI) * 0.2;
      }

      item.mesh.position.set(x, y, z);

      if (t < 0.62) {
        item.mesh.rotateOnAxis(item.spinAxis, dt * item.spinSpeed);
      } else {
        if (!item.settledQuatStart) {
          item.settledQuatStart = item.mesh.quaternion.clone();
        }
        const settleT = Math.min(1, (t - 0.62) / 0.38);
        const eased = 1 - Math.pow(1 - settleT, 3);
        item.mesh.quaternion.slerpQuaternions(item.settledQuatStart, item.targetQuat, eased);
      }
    }

    if (t >= 1) {
      for (const item of this.rollAnim.items) {
        item.mesh.position.copy(item.endPos);
        item.mesh.quaternion.copy(item.targetQuat);
        if (sparkleColors && isAnimeDice) {
          this.spawnSparkles(item.endPos, sparkleColors, 10, 2.0, 2.8);
        }
      }
      this.rollAnim = null;
    }
  }
}
