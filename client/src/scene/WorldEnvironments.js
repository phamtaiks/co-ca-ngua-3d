import * as THREE from 'three';
import { FACTIONS } from '../../../shared/factions.js';

function createSoftGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.65, 'rgba(200,235,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Trận pháp Bát Quái vàng-ngọc chi tiết cao (kiểu clip Vạn Kiếm Quy Tông & Bát Quái Hộ Thể).
 */
function createBaguaTexture(primary = '#34d399', gold = '#fde047') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;

  // Vầng hào quang mềm nền trận pháp
  const aura = ctx.createRadialGradient(cx, cy, 24, cx, cy, 248);
  aura.addColorStop(0, 'rgba(110, 231, 183, 0.35)');
  aura.addColorStop(0.55, 'rgba(16, 185, 129, 0.16)');
  aura.addColorStop(0.88, 'rgba(253, 224, 71, 0.12)');
  aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = primary;
  ctx.shadowBlur = 14;

  // 3 vòng tròn đồng tâm chạm khắc vàng & ngọc
  [
    { r: 236, col: gold, w: 5 },
    { r: 214, col: primary, w: 4 },
    { r: 158, col: gold, w: 4 },
    { r: 96, col: primary, w: 3 },
  ].forEach((ring) => {
    ctx.strokeStyle = ring.col;
    ctx.lineWidth = ring.w;
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Bát giác vàng cổ điển
  ctx.strokeStyle = gold;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = cx + Math.cos(a) * 204;
    const y = cy + Math.sin(a) * 204;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  // 8 Quẻ Bát Quái sắc nét + vạch chia
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 182, cy + Math.sin(a) * 182);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = '#fef08a';
    for (let bar = -1; bar <= 1; bar++) {
      const y = bar * 11 - 2.5;
      if (((i >> (bar + 1)) & 1) === 0) {
        ctx.fillRect(-26, y, 52, 5);
      } else {
        ctx.fillRect(-26, y, 21, 5);
        ctx.fillRect(5, y, 21, 5);
      }
    }
    ctx.restore();
  }

  // Biểu tượng Thái Cực ở tâm
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 82, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(110, 231, 183, 0.55)';
  ctx.fillRect(cx - 82, cy - 82, 82, 164);
  ctx.fillStyle = 'rgba(6, 78, 59, 0.72)';
  ctx.fillRect(cx, cy - 82, 82, 164);
  ctx.fillStyle = 'rgba(110, 231, 183, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy - 41, 41, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(6, 78, 59, 0.72)';
  ctx.beginPath();
  ctx.arc(cx, cy + 41, 41, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(cx, cy - 41, 11, 0, Math.PI * 2);
  ctx.arc(cx, cy + 41, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Vòng Cổ Ngữ Hỏa Ngục (kiểu clip Thiên Thạch Phần Thiên).
 */
function createFireRuneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;
  ctx.shadowColor = '#f97316';
  ctx.shadowBlur = 16;

  [
    { r: 234, col: '#fb923c', w: 5 },
    { r: 210, col: '#fef08a', w: 3 },
    { r: 162, col: '#ef4444', w: 4 },
  ].forEach((ring) => {
    ctx.strokeStyle = ring.col;
    ctx.lineWidth = ring.w;
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Ngôi sao 6 cánh pháp trận lửa
  ctx.strokeStyle = '#fdba74';
  ctx.lineWidth = 3.5;
  for (let tri = 0; tri < 2; tri++) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + (tri * Math.PI) / 3;
      const x = cx + Math.cos(a) * 160;
      const y = cy + Math.sin(a) * 160;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Các ký tự rune lửa quanh vòng
  ctx.font = 'bold 28px serif';
  ctx.fillStyle = '#fef08a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const glyphs = ['ᚠ', 'ᚢ', 'ᚦ', 'ᚨ', 'ᚱ', 'ᚲ', 'ᚷ', 'ᚹ', 'ᚺ', 'ᚾ', 'ᛁ', 'ᛃ', 'ᛇ', 'ᛈ', 'ᛉ', 'ᛊ'];
  for (let i = 0; i < glyphs.length; i++) {
    const a = (i / glyphs.length) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 186, cy + Math.sin(a) * 186);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(glyphs[i], 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Texture thác linh khí xanh ngọc chảy mềm mại (tileable).
 */
function createWaterfallTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);

  const bg = ctx.createLinearGradient(0, 0, 128, 0);
  bg.addColorStop(0, 'rgba(52, 211, 153, 0)');
  bg.addColorStop(0.25, 'rgba(110, 231, 183, 0.55)');
  bg.addColorStop(0.5, 'rgba(236, 253, 245, 0.88)');
  bg.addColorStop(0.75, 'rgba(110, 231, 183, 0.55)');
  bg.addColorStop(1, 'rgba(52, 211, 153, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 256);

  for (let i = 0; i < 18; i++) {
    const x = 16 + ((i * 19) % 96);
    const y = (i * 37) % 256;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(x, y, 4, 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createLavaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#290503';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 28; i++) {
    const y = (i / 28) * 256;
    const grad = ctx.createLinearGradient(0, y, 256, y + 20);
    grad.addColorStop(0, '#dc2626');
    grad.addColorStop(0.35, '#f97316');
    grad.addColorStop(0.55, '#fde047');
    grad.addColorStop(0.8, '#ea580c');
    grad.addColorStop(1, '#dc2626');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 6 + (i % 4) * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(64, y + 18, 192, y - 18, 256, y);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(18, 7, 7, 0.58)';
  for (let i = 0; i < 24; i++) {
    const x = ((i * 53) % 240) + 8;
    const y = ((i * 97) % 240) + 8;
    ctx.beginPath();
    ctx.ellipse(x, y, 11 + (i % 6) * 2, 6 + (i % 4), i * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createPCBTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#051224';
  ctx.fillRect(0, 0, 512, 512);

  // Vòng tròn lõi năng lượng trung tâm
  const cx = 256;
  const cy = 256;
  const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, 240);
  glow.addColorStop(0, 'rgba(56, 189, 248, 0.42)');
  glow.addColorStop(0.45, 'rgba(99, 102, 241, 0.16)');
  glow.addColorStop(1, 'rgba(5, 18, 36, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);

  ctx.lineWidth = 3;
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 10;

  // Mạch xuyên tâm công nghệ cao
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? '#38bdf8' : '#a855f7';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
    ctx.lineTo(cx + Math.cos(a) * 150, cy + Math.sin(a) * 150);
    ctx.lineTo(cx + Math.cos(a + 0.12) * 215, cy + Math.sin(a + 0.12) * 215);
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a + 0.12) * 215, cy + Math.sin(a + 0.12) * 215, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  [82, 136, 194, 232].forEach((r, idx) => {
    ctx.strokeStyle = idx % 2 === 0 ? '#22d3ee' : '#818cf8';
    ctx.lineWidth = idx === 0 ? 5 : 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGalaxyVortexTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;
  const bgGrad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 246);
  bgGrad.addColorStop(0, 'rgba(5, 2, 14, 1)');
  bgGrad.addColorStop(0.18, 'rgba(254, 240, 138, 0.92)');
  bgGrad.addColorStop(0.32, 'rgba(232, 121, 249, 0.85)');
  bgGrad.addColorStop(0.62, 'rgba(147, 51, 234, 0.45)');
  bgGrad.addColorStop(1, 'rgba(88, 28, 135, 0)');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 246, 0, Math.PI * 2);
  ctx.fill();

  for (let arm = 0; arm < 5; arm++) {
    const startAngle = (arm / 5) * Math.PI * 2;
    ctx.strokeStyle =
      arm % 3 === 0
        ? 'rgba(254, 240, 138, 0.78)'
        : arm % 3 === 1
        ? 'rgba(244, 114, 182, 0.82)'
        : 'rgba(168, 85, 247, 0.82)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let step = 12; step < 110; step++) {
      const r = step * 2.1;
      const angle = startAngle + step * 0.072;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (step === 12) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tạo khối núi tiên sơn Trương Gia Giới điêu khắc nhiều tầng bằng LatheGeometry.
 */
function createXianxiaSpireGeometry(topRadius, height) {
  const pts = [
    new THREE.Vector2(0.02, -height * 0.55),
    new THREE.Vector2(topRadius * 0.22, -height * 0.36),
    new THREE.Vector2(topRadius * 0.38, -height * 0.14),
    new THREE.Vector2(topRadius * 0.62, height * 0.08),
    new THREE.Vector2(topRadius * 0.84, height * 0.28),
    new THREE.Vector2(topRadius * 1.05, height * 0.42),
    new THREE.Vector2(topRadius * 0.96, height * 0.5),
    new THREE.Vector2(0.01, height * 0.5),
  ];
  return new THREE.LatheGeometry(pts, 9);
}

/**
 * Tạo Đình Lầu Tiên Giới (Golden Jade Pavilion) mái cong 2 tầng đặt trên đỉnh tiên sơn.
 */
function createImmortalPavilion() {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.45,
    metalness: 0.2,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.4,
    metalness: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x0b6b59,
    emissive: 0x064e3b,
    emissiveIntensity: 0.08,
    roughness: 0.42,
    metalness: 0.42,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd4a243,
    emissive: 0x78350f,
    emissiveIntensity: 0.14,
    roughness: 0.3,
    metalness: 0.84,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.18, 8), baseMat);
  g.add(plinth);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.52, 6), pillarMat);
    col.position.set(Math.cos(a) * 0.46, 0.35, Math.sin(a) * 0.46);
    g.add(col);
  }

  // Đèn linh châu phát sáng ấm bên trong đình
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  lantern.position.y = 0.36;
  g.add(lantern);

  // Mái cong tầng 1
  const roof1 = new THREE.Mesh(new THREE.ConeGeometry(0.86, 0.34, 8), roofMat);
  roof1.position.y = 0.74;
  g.add(roof1);
  const rim1 = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.03, 6, 8), goldMat);
  rim1.rotation.x = Math.PI / 2;
  rim1.position.y = 0.6;
  g.add(rim1);

  // Tầng 2 + chóp hồ lô vàng
  const roof2 = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.32, 8), roofMat);
  roof2.position.y = 1.04;
  g.add(roof2);
  const spire = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
  spire.position.y = 1.28;
  g.add(spire);

  return g;
}

function createGearMesh(radius, teeth, thickness, material) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, thickness, 20),
    material
  );
  group.add(body);

  const hole = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.32, radius * 0.32, thickness + 0.04, 12),
    new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.75,
      roughness: 0.3,
      metalness: 0.7,
    })
  );
  group.add(hole);

  const toothW = (Math.PI * 2 * radius) / (teeth * 2.1);
  const toothGeo = new THREE.BoxGeometry(toothW, thickness, radius * 0.34);
  for (let i = 0; i < teeth; i++) {
    const angle = (i / teeth) * Math.PI * 2;
    const tooth = new THREE.Mesh(toothGeo, material);
    tooth.position.set(Math.sin(angle) * radius * 0.9, 0, Math.cos(angle) * radius * 0.9);
    tooth.rotation.y = angle;
    group.add(tooth);
  }
  return group;
}

export class WorldEnvironments {
  constructor(scene, preset) {
    this.scene = scene;
    this.preset = preset;
    this.root = new THREE.Group();
    this.root.name = 'world_environments';

    this.softGlowTex = createSoftGlowTexture();
    this.texLoader = new THREE.TextureLoader();

    this.zoneLights = [];
    this.hd2dIslands = [];
    this.islandAuraRings = [];
    this.emberPoints = null;
    this.emberBasePositions = null;
    this.emberTotalCount = 56;
    this.outerDustPoints = null;
    this.outerDustTotalCount = 110;
    this.starWisps = [];

    this.buildZoneLights();
    this.buildTutienCorner();
    this.buildSuthiCorner();
    this.buildRobotCorner();
    this.buildVutruCorner();
    this.buildOuterIsletsAndDust();

    this.scene.add(this.root);
    this.applyGraphicsPreset(preset);
  }

  /**
   * Tạo đảo nổi HD-2D chất lượng họa phẩm AAA đặt tại 4 góc ngoài bàn cờ:
   * - Luôn xoay mặt mượt về phía Camera để giữ 100% đường nét mỹ thuật ở mọi góc quay 3D / 2.5D.
   * - Kèm vòng hào quang nguyên tố mềm xoay bên dưới & dao động bồng bềnh nhẹ.
   */
  createHD2DIsland(id, { x, y, z, size, phase = 0, bobAmp = 0.2, auraColor = 0x34d399, auraRadius = 2.6, auraOffsetY = -1.6 }) {
    const anchor = new THREE.Group();
    anchor.position.set(x, y, z);

    const tex = this.texLoader.load(`/textures/board/island_${id}_cutout.png`);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.02,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    plane.renderOrder = 2;
    anchor.add(plane);

    // Vòng hào quang nguyên tố mỏng dịu bên dưới đảo nổi
    const auraRing = new THREE.Mesh(
      new THREE.RingGeometry(auraRadius * 0.65, auraRadius, 40),
      new THREE.MeshBasicMaterial({
        color: auraColor,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = auraOffsetY;
    anchor.add(auraRing);
    this.islandAuraRings.push({ mesh: auraRing, speed: (phase % 2 === 0 ? 0.35 : -0.35) });

    this.root.add(anchor);
    this.hd2dIslands.push({
      id,
      anchor,
      plane,
      baseY: y,
      phase,
      bobAmp,
    });
    return anchor;
  }

  buildZoneLights() {
    const configs = [
      { id: 'tutien', x: -8.2, y: 5.2, z: -8.2, color: FACTIONS.tutien.color },
      { id: 'suthi', x: 8.2, y: 5.2, z: -8.2, color: FACTIONS.suthi.color },
      { id: 'robot', x: 8.2, y: 5.2, z: 8.2, color: FACTIONS.robot.color },
      { id: 'vutru', x: -8.2, y: 5.2, z: 8.2, color: FACTIONS.vutru.color },
    ];

    for (const cfg of configs) {
      const light = new THREE.PointLight(cfg.color, 4.2, 18, 1.5);
      light.position.set(cfg.x, cfg.y, cfg.z);
      this.root.add(light);
      this.zoneLights.push(light);
    }
  }

  /**
   * GÓC 1: TU TIÊN — Tiên Sơn Đình Ngọc & Phi Kiếm HD-2D AAA (trên trái).
   */
  buildTutienCorner() {
    this.createHD2DIsland('tutien', {
      x: -10.1,
      y: 3.75,
      z: -9.8,
      size: 7.4,
      phase: 0.0,
      bobAmp: 0.22,
      auraColor: 0x34d399,
      auraRadius: 2.8,
      auraOffsetY: -2.1,
    });
  }

  /**
   * GÓC 2: SỬ THI — Đảo Núi Lửa Hắc Diện & Cầu Dung Nham HD-2D AAA (trên phải) + tàn lửa bay lên.
   */
  buildSuthiCorner() {
    const anchor = this.createHD2DIsland('suthi', {
      x: 10.1,
      y: 3.6,
      z: -9.8,
      size: 7.1,
      phase: 1.5,
      bobAmp: 0.2,
      auraColor: 0xf97316,
      auraRadius: 2.7,
      auraOffsetY: -2.0,
    });

    // Tia lửa tàn tro tròn mềm bay lên từ miệng núi lửa
    const count = this.emberTotalCount;
    const positions = new Float32Array(count * 3);
    const basePositions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.25 + Math.random() * 1.8;
      const x = Math.cos(a) * r;
      const y = Math.random() * 4.2;
      const z = Math.sin(a) * r;
      positions[i * 3] = x;
      positions[i * 3 + 1] = -0.6 + y;
      positions[i * 3 + 2] = z;
      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = y;
      basePositions[i * 3 + 2] = z;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xfdba74,
      map: this.softGlowTex,
      size: 0.28,
      transparent: true,
      opacity: 0.84,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    this.emberBasePositions = basePositions;
    anchor.add(this.emberPoints);
  }

  /**
   * GÓC 3: ROBOT — Con Quay Lõi Plasma Hologram HD-2D AAA (dưới phải, gọn gàng không che nút Đổ Xúc Xắc).
   */
  buildRobotCorner() {
    this.createHD2DIsland('robot', {
      x: 11.4,
      y: 1.9,
      z: 10.4,
      size: 5.2,
      phase: 3.0,
      bobAmp: 0.16,
      auraColor: 0x38bdf8,
      auraRadius: 2.1,
      auraOffsetY: -1.45,
    });
  }

  /**
   * GÓC 4: VŨ TRỤ — Hành Tinh Tinh Vân Vành Đai HD-2D AAA (dưới trái, gọn gàng không che thẻ Kỹ Năng).
   */
  buildVutruCorner() {
    this.createHD2DIsland('vutru', {
      x: -11.4,
      y: 1.9,
      z: 10.4,
      size: 5.4,
      phase: 4.5,
      bobAmp: 0.16,
      auraColor: 0xc084fc,
      auraRadius: 2.2,
      auraOffsetY: -1.45,
    });
  }

  buildOuterIsletsAndDust() {
    // Bụi sao linh khí tròn mềm quanh không gian bên ngoài (đã bỏ các cục đá nâu thô & vòng cắt ngang bàn cờ)
    const count = this.outerDustTotalCount;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0x5eead4),
      new THREE.Color(0xfde047),
      new THREE.Color(0x7dd3fc),
      new THREE.Color(0xd8b4fe),
    ];

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 13.5 + Math.random() * 10.5;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = -0.8 + Math.random() * 7.5;
      positions[i * 3 + 2] = Math.sin(a) * r;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.outerDustPoints = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 0.36,
        map: this.softGlowTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.root.add(this.outerDustPoints);

    // Đốm sáng linh hồn nhỏ lượn vòng ngoài 4 góc
    const accents = [0x34d399, 0xf97316, 0x38bdf8, 0xc084fc];
    const wispGeo = new THREE.SphereGeometry(0.11, 10, 8);
    for (let i = 0; i < 8; i++) {
      const col = accents[i % 4];
      const wisp = new THREE.Mesh(
        wispGeo,
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const radius = 12.6 + (i % 3) * 1.7;
      const baseAngle = (i / 8) * Math.PI * 2;
      const baseY = 1.2 + (i % 4) * 0.9;
      wisp.position.set(Math.cos(baseAngle) * radius, baseY, Math.sin(baseAngle) * radius);
      this.root.add(wisp);
      this.starWisps.push({
        mesh: wisp,
        radius,
        baseAngle,
        baseY,
        speed: 0.16 + (i % 3) * 0.06,
      });
    }
  }

  applyGraphicsPreset(preset) {
    this.preset = preset;

    for (const light of this.zoneLights) {
      light.visible = Boolean(preset.enableZoneLights);
    }

    if (this.emberPoints) {
      const emberCount = Math.max(
        10,
        Math.floor(this.emberTotalCount * (preset.envParticleFactor ?? 0.65))
      );
      this.emberPoints.geometry.setDrawRange(0, emberCount);
    }
    if (this.outerDustPoints) {
      const dustCount = Math.floor(this.outerDustTotalCount * (preset.envParticleFactor ?? 0.65));
      this.outerDustPoints.geometry.setDrawRange(0, dustCount);
    }
  }

  update(dt, elapsed, camera = null) {
    const speed = this.preset?.envAnimSpeed ?? 1;
    const t = elapsed * speed;

    // 1. 4 Đảo Nổi HD-2D: bồng bềnh nhẹ nhàng + luôn xoay mặt sắc nét về phía Camera
    for (const isl of this.hd2dIslands) {
      isl.anchor.position.y = isl.baseY + Math.sin(t * 0.95 + isl.phase) * isl.bobAmp;
      if (camera) {
        isl.plane.quaternion.copy(camera.quaternion);
      }
    }

    // 2. Vòng hào quang nguyên tố dưới chân 4 đảo xoay dịu
    for (const ring of this.islandAuraRings) {
      ring.mesh.rotation.z += dt * ring.speed * speed;
    }

    // 3. Tàn lửa bay lên từ đảo núi lửa Sử Thi
    if (this.emberPoints && this.emberBasePositions) {
      const posAttr = this.emberPoints.geometry.getAttribute('position');
      const visibleCount = this.emberPoints.geometry.drawRange.count;
      const limit = visibleCount === Infinity ? this.emberTotalCount : visibleCount;
      for (let i = 0; i < limit; i++) {
        const phase = (this.emberBasePositions[i * 3 + 1] + t * 1.15) % 4.2;
        posAttr.setXYZ(
          i,
          this.emberBasePositions[i * 3] + Math.sin(t * 2 + i) * 0.22,
          -0.6 + phase,
          this.emberBasePositions[i * 3 + 2] + Math.cos(t * 1.8 + i) * 0.22
        );
      }
      posAttr.needsUpdate = true;
    }

    // 4. Đốm linh khí & bụi sao xung quanh không gian ngoài
    for (const w of this.starWisps) {
      const a = w.baseAngle + t * w.speed;
      w.mesh.position.x = Math.cos(a) * w.radius;
      w.mesh.position.z = Math.sin(a) * w.radius;
      w.mesh.position.y = w.baseY + Math.sin(t * 1.9 + w.baseAngle) * 0.45;
    }
    if (this.outerDustPoints) {
      this.outerDustPoints.rotation.y = t * 0.025;
    }
  }
}
