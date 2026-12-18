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
    color: 0x0f766e,
    emissive: 0x115e59,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.55,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xb45309,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.85,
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

    this.zoneLights = [];
    this.floatingPeaks = [];
    this.flyingSwords = [];
    this.baguaDisc = null;
    this.skyBaguaDisc = null;
    this.waterfallTex = null;
    this.mistClouds = [];

    this.lavaTexture = null;
    this.lavaMesh = null;
    this.fireRuneDisc = null;
    this.volcanoMeteor = null;
    this.emberPoints = null;
    this.emberBasePositions = null;
    this.emberTotalCount = 72;

    this.pcbMat = null;
    this.holoRings = [];
    this.reactorGyros = [];
    this.gears = [];

    this.vortexDisc = null;
    this.vortexDiscOuter = null;
    this.armillaryRings = [];
    this.asteroidOrbiters = [];
    this.miniPlanetOrbit = null;

    this.outerIslets = [];
    this.outerDustPoints = null;
    this.outerDustTotalCount = 120;
    this.astrolabeRings = [];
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

  buildZoneLights() {
    const configs = [
      { id: 'tutien', x: -8.2, y: 5.2, z: -8.2, color: FACTIONS.tutien.color },
      { id: 'suthi', x: 8.2, y: 5.2, z: -8.2, color: FACTIONS.suthi.color },
      { id: 'robot', x: 8.2, y: 5.2, z: 8.2, color: FACTIONS.robot.color },
      { id: 'vutru', x: -8.2, y: 5.2, z: 8.2, color: FACTIONS.vutru.color },
    ];

    for (const cfg of configs) {
      const light = new THREE.PointLight(cfg.color, 5.2, 19, 1.5);
      light.position.set(cfg.x, cfg.y, cfg.z);
      this.root.add(light);
      this.zoneLights.push(light);
    }
  }

  /**
   * GÓC 1: TU TIÊN — TIÊN SƠN KIẾM VỰC (phong cách Tiên Hiệp y như clip Vạn Kiếm Quy Tông)
   * - 5 đỉnh tiên sơn Trương Gia Giới điêu khắc nhiều tầng
   * - Đình Lầu Tiên Giới mái cong 2 tầng + đèn linh châu vàng trên đỉnh chính
   * - 2 thác linh khí chảy lấp lánh + biển mây trắng ngọc quanh chân núi
   * - Song Trận Pháp Bát Quái (chân núi & trên không) + 10 thanh phi kiếm hào quang bay vòng
   */
  buildTutienCorner() {
    const anchor = new THREE.Group();
    anchor.position.set(-9.8, 0, -9.8);

    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x334e5e,
      roughness: 0.78,
      metalness: 0.16,
    });
    const jadeGrassMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x065f46,
      emissiveIntensity: 0.35,
      roughness: 0.6,
    });
    const pineMat = new THREE.MeshStandardMaterial({
      color: 0x059669,
      emissive: 0x064e3b,
      emissiveIntensity: 0.28,
      roughness: 0.65,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xa7f3d0,
      emissive: 0x10b981,
      emissiveIntensity: 1.05,
      roughness: 0.15,
      metalness: 0.8,
    });
    const hiltMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xb45309,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.9,
    });

    // 1. Trận pháp Bát Quái lớn dưới chân tiên sơn
    const baguaTex = createBaguaTexture();
    this.baguaDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.25, 40),
      new THREE.MeshBasicMaterial({
        map: baguaTex,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.baguaDisc.rotation.x = -Math.PI / 2;
    this.baguaDisc.position.y = 0.08;
    anchor.add(this.baguaDisc);

    // 2. Trận pháp Bát Quái trên không trung (như cổng trời trong clip Vạn Kiếm Quy Tông)
    this.skyBaguaDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.15, 36),
      new THREE.MeshBasicMaterial({
        map: baguaTex,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.skyBaguaDisc.rotation.x = -Math.PI / 2;
    this.skyBaguaDisc.position.y = 5.45;
    anchor.add(this.skyBaguaDisc);

    // Luồng kiếm khí mảnh nối trời và đỉnh tiên sơn
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.36, 5.2, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    beam.position.y = 2.85;
    anchor.add(beam);

    // 3. Đỉnh tiên sơn chính có Đình Lầu Tiên Giới + 2 thác linh khí đổ xuống
    this.waterfallTex = createWaterfallTexture();
    const wfMat = new THREE.MeshBasicMaterial({
      map: this.waterfallTex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const peaksSpec = [
      { x: 0, y: 1.7, z: 0, rTop: 1.15, h: 3.1, hasPavilion: true, hasWaterfall: true },
      { x: -1.7, y: 1.35, z: 0.9, rTop: 0.62, h: 2.35, hasPavilion: false, hasWaterfall: false },
      { x: 1.5, y: 1.55, z: -1.35, rTop: 0.7, h: 2.6, hasPavilion: false, hasWaterfall: true },
      { x: -1.1, y: 2.35, z: -1.55, rTop: 0.5, h: 1.95, hasPavilion: false, hasWaterfall: false },
      { x: 1.45, y: 1.1, z: 1.2, rTop: 0.48, h: 1.8, hasPavilion: false, hasWaterfall: false },
    ];

    peaksSpec.forEach((p, idx) => {
      const peakGroup = new THREE.Group();
      peakGroup.position.set(p.x, p.y, p.z);

      const spire = new THREE.Mesh(createXianxiaSpireGeometry(p.rTop, p.h), rockMat);
      peakGroup.add(spire);

      // Thảm rêu ngọc trên đỉnh
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(p.rTop * 0.96, p.rTop * 1.02, 0.14, 9),
        jadeGrassMat
      );
      cap.position.y = p.h * 0.5 + 0.04;
      peakGroup.add(cap);

      if (p.hasPavilion) {
        const pavilion = createImmortalPavilion();
        pavilion.position.y = p.h * 0.5 + 0.14;
        peakGroup.add(pavilion);
      } else {
        // Cây tùng 2 tầng kiểu tranh thủy mặc
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.07, 0.35, 6),
          new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85 })
        );
        trunk.position.y = p.h * 0.5 + 0.24;
        peakGroup.add(trunk);

        const foliage1 = new THREE.Mesh(new THREE.ConeGeometry(p.rTop * 0.52, 0.45, 7), pineMat);
        foliage1.position.y = p.h * 0.5 + 0.54;
        peakGroup.add(foliage1);

        const foliage2 = new THREE.Mesh(new THREE.ConeGeometry(p.rTop * 0.34, 0.36, 7), pineMat);
        foliage2.position.y = p.h * 0.5 + 0.8;
        peakGroup.add(foliage2);
      }

      if (p.hasWaterfall) {
        const wf = new THREE.Mesh(new THREE.PlaneGeometry(0.32, p.h * 0.95), wfMat);
        wf.position.set(p.rTop * 0.72, 0, p.rTop * 0.52);
        wf.rotation.y = Math.PI * 0.25;
        peakGroup.add(wf);
      }

      anchor.add(peakGroup);
      this.floatingPeaks.push({ group: peakGroup, baseY: p.y, phase: idx * 1.25 });
    });

    // 4. Biển mây tiên trắng ngọc mềm mại trôi quanh chân núi
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xd1fae5,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cloud = new THREE.Mesh(new THREE.SphereGeometry(0.55 + (i % 3) * 0.18, 10, 8), cloudMat);
      cloud.scale.set(1.9, 0.4, 1.35);
      const radius = 1.85 + (i % 3) * 0.5;
      const baseY = 0.42 + (i % 3) * 0.28;
      cloud.position.set(Math.cos(a) * radius, baseY, Math.sin(a) * radius);
      anchor.add(cloud);
      this.mistClouds.push({ mesh: cloud, baseAngle: a, radius, baseY });
    }

    // 5. 10 thanh Phi Kiếm Ngọc Hào Quang bay thành vòng Vạn Kiếm
    for (let i = 0; i < 10; i++) {
      const sword = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.15, 0.028), bladeMat);
      blade.position.y = 0.22;
      sword.add(blade);

      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 4), bladeMat);
      tip.position.y = 0.92;
      sword.add(tip);

      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.07), hiltMat);
      guard.position.y = -0.35;
      sword.add(guard);

      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.24, 6), hiltMat);
      grip.position.y = -0.5;
      sword.add(grip);

      // Nghiêng nhẹ mũi kiếm hướng về tâm chiến trận
      sword.rotation.x = 0.22;
      const angle = (i / 10) * Math.PI * 2;
      const radius = i % 2 === 0 ? 2.45 : 1.95;
      const baseY = 2.6 + (i % 3) * 0.55;
      sword.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      anchor.add(sword);
      this.flyingSwords.push({ group: sword, baseAngle: angle, radius, baseY });
    }

    this.root.add(anchor);
  }

  /**
   * GÓC 2: SỬ THI — HỎA NGỤC PHẦN THIÊN (kiểu clip Thiên Thạch Phần Thiên & Địa Liệt Dung Nham)
   * - Đế đá obsidian nứt rãnh dung nham + quần thể 8 vách đá răng cưa ôm quanh miệng hố lửa
   * - Hồ dung nham chảy UV động + 3 thác dung nham trào xuống từ sườn núi
   * - 4 cột đá cổ ngữ lửa + Vòng Pháp Trận Hỏa Ngục quay trên không + Thiên thạch cháy lơ lửng
   */
  buildSuthiCorner() {
    const anchor = new THREE.Group();
    anchor.position.set(9.8, 0, -9.8);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x1c171a,
      roughness: 0.84,
      metalness: 0.25,
    });
    const basaltGlowMat = new THREE.MeshStandardMaterial({
      color: 0x2b1514,
      emissive: 0x9a3412,
      emissiveIntensity: 0.35,
      roughness: 0.72,
      metalness: 0.3,
    });

    // 1. Nền đá dung nham rộng
    this.lavaTexture = createLavaTexture();
    const lavaPoolMat = new THREE.MeshStandardMaterial({
      map: this.lavaTexture,
      emissiveMap: this.lavaTexture,
      emissive: new THREE.Color(0xff5500),
      emissiveIntensity: 0.9,
      roughness: 0.32,
    });

    const baseLavaRing = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.15, 0.26, 12), basaltGlowMat);
    baseLavaRing.position.y = 0.08;
    anchor.add(baseLavaRing);

    // 2. Vòng 8 vách đá núi lửa răng cưa tạo hình miệng núi lửa sử thi (không phải hình nón trơn!)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const h = 1.65 + (i % 3) * 0.55;
      const crag = new THREE.Mesh(
        new THREE.ConeGeometry(0.72 + (i % 2) * 0.22, h, 5),
        i % 2 === 0 ? obsidianMat : basaltGlowMat
      );
      crag.position.set(Math.cos(a) * 1.48, h * 0.45 + 0.1, Math.sin(a) * 1.48);
      crag.rotation.y = a;
      crag.rotation.z = (Math.cos(a) > 0 ? -1 : 1) * 0.12;
      anchor.add(crag);
    }

    // Hồ dung nham sôi sục bên trong miệng núi lửa
    this.lavaMesh = new THREE.Mesh(new THREE.CircleGeometry(1.52, 24), lavaPoolMat);
    this.lavaMesh.rotation.x = -Math.PI / 2;
    this.lavaMesh.position.y = 1.18;
    anchor.add(this.lavaMesh);

    // 3 dòng sông dung nham chảy tràn qua các khe đá xuống đáy
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const flow = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.85), lavaPoolMat);
      flow.position.set(Math.cos(a) * 1.85, 0.65, Math.sin(a) * 1.85);
      flow.lookAt(Math.cos(a) * 4.5, 1.35, Math.sin(a) * 4.5);
      anchor.add(flow);
    }

    // 3. 4 trụ đá Chiến Hỏa khắc rãnh phát sáng bao quanh
    const pillarRuneMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 1.0,
      roughness: 0.3,
    });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const pillar = new THREE.Group();
      pillar.position.set(Math.cos(a) * 2.45, 0, Math.sin(a) * 2.45);

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 2.1, 0.38), obsidianMat);
      body.position.y = 1.05;
      pillar.add(body);

      const core = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 0.42), pillarRuneMat);
      core.position.y = 1.05;
      pillar.add(core);

      const flameOrb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 0),
        new THREE.MeshBasicMaterial({ color: 0xfde047 })
      );
      flameOrb.position.y = 2.35;
      pillar.add(flameOrb);

      anchor.add(pillar);
    }

    // 4. Vòng Cổ Ngữ Hỏa Ngục xoay rực lửa trên không + Quả Cầu Thiên Thạch cháy lơ lửng
    const fireRuneTex = createFireRuneTexture();
    this.fireRuneDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.45, 36),
      new THREE.MeshBasicMaterial({
        map: fireRuneTex,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.fireRuneDisc.rotation.x = -Math.PI / 2;
    this.fireRuneDisc.position.y = 4.25;
    anchor.add(this.fireRuneDisc);

    this.volcanoMeteor = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 1), lavaPoolMat);
    this.volcanoMeteor.position.y = 3.25;
    anchor.add(this.volcanoMeteor);

    // 5. Tia lửa tàn tro tròn mềm bay xoắn ốc lên trời
    const count = this.emberTotalCount;
    const positions = new Float32Array(count * 3);
    const basePositions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.25 + Math.random() * 1.95;
      const x = Math.cos(a) * r;
      const y = Math.random() * 4.4;
      const z = Math.sin(a) * r;
      positions[i * 3] = x;
      positions[i * 3 + 1] = 1.2 + y;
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
      size: 0.34,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    this.emberBasePositions = basePositions;
    anchor.add(this.emberPoints);

    this.root.add(anchor);
  }

  /**
   * GÓC 3: ROBOT — CHIẾN HẠM LÕI PLASMA (kiểu clip Xung Điện Plasma & Xung Nhiễu EMP)
   * - Sàn pháo đài lục giác 2 tầng mạ titan + mặt bảng mạch PCB phát xung cyan-tím
   * - Lò phản ứng Plasma trung tâm với 3 vòng con quay hồi chuyển đa trục
   * - 4 tháp tụ điện phóng năng lượng + 3 bánh răng cơ khí có lõi LED quay ăn khớp
   */
  buildRobotCorner() {
    const anchor = new THREE.Group();
    anchor.position.set(9.8, 0, 9.8);

    const titanMat = new THREE.MeshStandardMaterial({
      color: 0x263449,
      roughness: 0.3,
      metalness: 0.85,
    });

    // Bệ lục giác 2 tầng sắc nét
    const lowerDeck = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.55, 0.26, 6), titanMat);
    lowerDeck.position.y = 0.04;
    anchor.add(lowerDeck);

    const pcbTex = createPCBTexture();
    this.pcbMat = new THREE.MeshStandardMaterial({
      map: pcbTex,
      emissiveMap: pcbTex,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.7,
    });
    const topDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.05, 0.14, 6), this.pcbMat);
    topDeck.position.y = 0.24;
    anchor.add(topDeck);

    // Viền neon lục giác
    const neonRim = new THREE.Mesh(
      new THREE.TorusGeometry(2.95, 0.055, 8, 6),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.1,
        roughness: 0.2,
      })
    );
    neonRim.rotation.x = Math.PI / 2;
    neonRim.rotation.z = Math.PI / 6;
    neonRim.position.y = 0.32;
    anchor.add(neonRim);

    // Lõi lò phản ứng Plasma + 3 vòng con quay hồi chuyển (Gyroscope)
    const coreOrb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.52, 1),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
    );
    coreOrb.position.y = 2.05;
    anchor.add(coreOrb);

    const coreBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.45, 3.6, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    coreBeam.position.y = 2.05;
    anchor.add(coreBeam);

    const gyroSpecs = [
      { r: 0.92, col: 0x38bdf8, sx: 1.4, sy: 0.7, sz: 0.4 },
      { r: 1.24, col: 0xa855f7, sx: -0.9, sy: 1.3, sz: 0.5 },
      { r: 1.56, col: 0x22d3ee, sx: 0.5, sy: -1.1, sz: 0.9 },
    ];
    gyroSpecs.forEach((gs) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(gs.r, 0.045, 8, 36),
        new THREE.MeshBasicMaterial({
          color: gs.col,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
        })
      );
      ring.position.y = 2.05;
      anchor.add(ring);
      this.reactorGyros.push({ mesh: ring, sx: gs.sx, sy: gs.sy, sz: gs.sz });
    });

    // 4 Tháp tụ điện năng lượng cao ở 4 góc sàn
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const pylon = new THREE.Group();
      pylon.position.set(Math.cos(a) * 2.15, 0.3, Math.sin(a) * 2.15);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, 1.9, 6), titanMat);
      mast.position.y = 0.95;
      pylon.add(mast);

      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.04, 6, 16),
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x38bdf8 : 0xc084fc })
      );
      coil.rotation.x = Math.PI / 2;
      coil.position.y = 1.65;
      pylon.add(coil);

      const tip = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.15, 0),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
      );
      tip.position.y = 2.05;
      pylon.add(tip);

      anchor.add(pylon);
    }

    // 3 vòng sóng hologram bay lên quanh lõi
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.45 + i * 0.25, 0.03, 6, 36),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x38bdf8 : 0x34d399,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
        })
      );
      ring.rotation.x = Math.PI / 2;
      const baseY = 0.75 + i * 0.85;
      ring.position.y = baseY;
      anchor.add(ring);
      this.holoRings.push({ mesh: ring, baseY, phase: i * 1.6 });
    }

    // 3 bánh răng cơ khí titan quay ăn khớp
    const gearMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.26,
      metalness: 0.9,
    });
    const g1 = createGearMesh(0.85, 12, 0.18, gearMat);
    g1.position.set(-1.55, 0.52, -0.4);
    anchor.add(g1);
    this.gears.push({ mesh: g1, speed: 0.85, axis: 'y' });

    const g2 = createGearMesh(0.58, 9, 0.18, gearMat);
    g2.position.set(-1.25, 0.52, 0.92);
    anchor.add(g2);
    this.gears.push({ mesh: g2, speed: -1.2, axis: 'y' });

    const g3 = createGearMesh(0.68, 10, 0.16, gearMat);
    g3.position.set(1.55, 1.15, -0.9);
    g3.rotation.z = Math.PI / 2;
    anchor.add(g3);
    this.gears.push({ mesh: g3, speed: 1.05, axis: 'x' });

    this.root.add(anchor);
  }

  /**
   * GÓC 4: VŨ TRỤ — TINH HÀ HẮC ĐỘNG ĐIỆN (kiểu clip Hố Đen Tinh Hà & Cổng Không Gian)
   * - Hố đen trung tâm có vầng photon vàng rực + Đĩa bồi tụ 2 tầng xoáy ngược chiều
   * - Hỗn Thiên Nghi Vàng Kim 3 vòng xoay nghiêng 3 trục
   * - Hành tinh nhỏ có vành đai + 10 tinh thể thiên thạch pha lê bay trên quỹ đạo xoắn
   */
  buildVutruCorner() {
    const anchor = new THREE.Group();
    anchor.position.set(-9.8, 0, 9.8);

    const vortexTex = createGalaxyVortexTexture();

    // Đĩa bồi tụ chính (tím-hồng-vàng rực rỡ)
    this.vortexDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.35, 48),
      new THREE.MeshBasicMaterial({
        map: vortexTex,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.vortexDisc.rotation.x = -Math.PI / 2;
    this.vortexDisc.position.y = 0.15;
    anchor.add(this.vortexDisc);

    // Tầng đĩa xoáy thứ 2 xoay nghiêng phía trên
    this.vortexDiscOuter = new THREE.Mesh(
      new THREE.CircleGeometry(2.25, 40),
      new THREE.MeshBasicMaterial({
        map: vortexTex,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.vortexDiscOuter.rotation.set(-Math.PI / 2 + 0.25, 0, 0.18);
    this.vortexDiscOuter.position.y = 1.65;
    anchor.add(this.vortexDiscOuter);

    // Tâm Hố Đen + Vầng Photon Vàng-Trắng (Einstein Ring)
    const coreBlack = new THREE.Mesh(
      new THREE.SphereGeometry(0.76, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x03010a })
    );
    coreBlack.position.y = 1.65;
    anchor.add(coreBlack);

    const photonRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.84, 0.055, 10, 40),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      })
    );
    photonRing.position.y = 1.65;
    photonRing.rotation.x = Math.PI * 0.35;
    anchor.add(photonRing);

    // Hỗn Thiên Nghi 3 vòng vàng-tím xoay đa trục quanh Hố Đen
    const armillarySpecs = [
      { r: 1.55, col: 0xfde047, rx: 0.4, ry: 0.2, sx: 0.25, sy: 0.45, sz: 0.2 },
      { r: 2.05, col: 0xe879f9, rx: 1.1, ry: -0.4, sx: -0.3, sy: 0.35, sz: -0.35 },
      { r: 2.55, col: 0x38bdf8, rx: 0.75, ry: 0.6, sx: 0.2, sy: -0.28, sz: 0.3 },
    ];
    armillarySpecs.forEach((sp) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(sp.r, 0.04, 8, 56),
        new THREE.MeshBasicMaterial({
          color: sp.col,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
        })
      );
      ring.position.y = 1.65;
      ring.rotation.set(sp.rx, sp.ry, 0);
      anchor.add(ring);
      this.armillaryRings.push({ mesh: ring, sx: sp.sx, sy: sp.sy, sz: sp.sz });
    });

    // 1 hành tinh mini có vành đai xoay quanh hố đen
    const miniPlanetGroup = new THREE.Group();
    const mpBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0x6b21a8,
        emissiveIntensity: 0.6,
        roughness: 0.35,
      })
    );
    miniPlanetGroup.add(mpBody);
    const mpRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.66, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      })
    );
    mpRing.rotation.set(Math.PI * 0.4, 0.25, 0);
    miniPlanetGroup.add(mpRing);
    anchor.add(miniPlanetGroup);
    this.miniPlanetOrbit = miniPlanetGroup;

    // 10 tinh thể pha lê tinh vân bay trên quỹ đạo
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x581c87,
      emissiveIntensity: 0.55,
      roughness: 0.45,
      metalness: 0.45,
    });
    for (let i = 0; i < 10; i++) {
      const asteroid = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16 + (i % 3) * 0.07, 0),
        rockMat
      );
      const radius = 1.4 + (i % 4) * 0.48;
      const angle = (i / 10) * Math.PI * 2;
      const baseY = 0.75 + (i % 3) * 0.85;
      asteroid.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      anchor.add(asteroid);
      this.asteroidOrbiters.push({
        mesh: asteroid,
        radius,
        baseAngle: angle,
        baseY,
        speed: 0.42 + (i % 3) * 0.22,
      });
    }

    this.root.add(anchor);
  }

  buildOuterIsletsAndDust() {
    const rockColors = [0x1e3a3a, 0x3b1b18, 0x1e293b, 0x2e1065];
    const accents = [0x34d399, 0xf97316, 0x38bdf8, 0xc084fc];
    const isletGeo = new THREE.DodecahedronGeometry(0.65, 0);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.28;
      const dist = 15.6 + (i % 3) * 2.1;
      const baseY = -1.6 + (i % 4) * 1.1;
      const group = new THREE.Group();
      group.position.set(Math.cos(a) * dist, baseY, Math.sin(a) * dist);

      const rock = new THREE.Mesh(
        isletGeo,
        new THREE.MeshStandardMaterial({
          color: rockColors[i % 4],
          roughness: 0.85,
          metalness: 0.15,
        })
      );
      rock.scale.set(0.75 + (i % 3) * 0.35, 1.15 + (i % 2) * 0.45, 0.75 + ((i + 1) % 3) * 0.25);
      group.add(rock);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.2, 0),
        new THREE.MeshStandardMaterial({
          color: accents[i % 4],
          emissive: new THREE.Color(accents[i % 4]),
          emissiveIntensity: 0.65,
          roughness: 0.28,
        })
      );
      crystal.scale.set(0.8, 1.65, 0.8);
      crystal.position.y = 0.9;
      group.add(crystal);

      this.root.add(group);
      this.outerIslets.push({
        group,
        baseY,
        phase: i * 0.8,
        rotSpeed: 0.12 + (i % 3) * 0.05,
      });
    }

    // Bụi sao tròn mềm (dùng softGlowTex để không bao giờ bị vuông góc)
    const count = this.outerDustTotalCount;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0x6ee7b7),
      new THREE.Color(0xfdba74),
      new THREE.Color(0x7dd3fc),
      new THREE.Color(0xe879f9),
    ];

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 13.0 + Math.random() * 11.0;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = -1.2 + Math.random() * 8.2;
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
        size: 0.42,
        map: this.softGlowTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.root.add(this.outerDustPoints);

    // 2 vòng thiên văn phát sáng dịu ôm quanh đấu trường nổi
    const astro1 = new THREE.Mesh(
      new THREE.TorusGeometry(13.8, 0.055, 8, 96),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    astro1.rotation.x = Math.PI / 2;
    astro1.position.y = -0.85;
    this.root.add(astro1);
    this.astrolabeRings.push({ mesh: astro1, speed: 0.08 });

    const astro2 = new THREE.Mesh(
      new THREE.TorusGeometry(15.6, 0.04, 8, 96),
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    astro2.rotation.set(Math.PI / 2 + 0.06, 0, 0.05);
    astro2.position.y = -1.25;
    this.root.add(astro2);
    this.astrolabeRings.push({ mesh: astro2, speed: -0.055 });

    // Đốm sáng linh hồn lượn vòng ngoài 4 góc
    const wispGeo = new THREE.SphereGeometry(0.13, 10, 8);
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

  update(dt, elapsed) {
    const speed = this.preset?.envAnimSpeed ?? 1;
    const t = elapsed * speed;

    // 1. Tu Tiên: Song trận Bát Quái + thác linh khí chảy + núi nổi + 10 phi kiếm + mây
    if (this.baguaDisc) {
      this.baguaDisc.rotation.z = t * 0.32;
    }
    if (this.skyBaguaDisc) {
      this.skyBaguaDisc.rotation.z = -t * 0.45;
    }
    if (this.waterfallTex) {
      this.waterfallTex.offset.y = (t * 0.45) % 1;
    }
    for (const p of this.floatingPeaks) {
      p.group.position.y = p.baseY + Math.sin(t * 1.05 + p.phase) * 0.14;
    }
    for (const m of this.mistClouds) {
      const a = m.baseAngle + t * 0.2;
      m.mesh.position.x = Math.cos(a) * m.radius;
      m.mesh.position.z = Math.sin(a) * m.radius;
      m.mesh.position.y = m.baseY + Math.sin(t * 1.3 + m.baseAngle) * 0.08;
    }
    for (const s of this.flyingSwords) {
      const a = s.baseAngle + t * 0.78;
      s.group.position.x = Math.cos(a) * s.radius;
      s.group.position.z = Math.sin(a) * s.radius;
      s.group.position.y = s.baseY + Math.sin(t * 2.2 + s.baseAngle * 2) * 0.24;
      s.group.rotation.y = -a + Math.PI / 2;
    }

    // 2. Sử Thi: dung nham chảy + vòng cổ ngữ lửa + thiên thạch xoay + tàn lửa bay lên
    if (this.lavaTexture) {
      this.lavaTexture.offset.x = (t * 0.08) % 1;
      this.lavaTexture.offset.y = (t * 0.12) % 1;
    }
    if (this.lavaMesh) {
      this.lavaMesh.material.emissiveIntensity = 0.78 + Math.sin(t * 2.6) * 0.22;
    }
    if (this.fireRuneDisc) {
      this.fireRuneDisc.rotation.z = -t * 0.4;
    }
    if (this.volcanoMeteor) {
      this.volcanoMeteor.rotation.y = t * 0.55;
      this.volcanoMeteor.rotation.x = t * 0.35;
      this.volcanoMeteor.position.y = 3.2 + Math.sin(t * 1.8) * 0.22;
    }
    if (this.emberPoints && this.emberBasePositions) {
      const posAttr = this.emberPoints.geometry.getAttribute('position');
      const visibleCount = this.emberPoints.geometry.drawRange.count;
      const limit = visibleCount === Infinity ? this.emberTotalCount : visibleCount;
      for (let i = 0; i < limit; i++) {
        const phase = (this.emberBasePositions[i * 3 + 1] + t * 1.25) % 4.4;
        posAttr.setXYZ(
          i,
          this.emberBasePositions[i * 3] + Math.sin(t * 2 + i) * 0.22,
          1.2 + phase,
          this.emberBasePositions[i * 3 + 2] + Math.cos(t * 1.8 + i) * 0.22
        );
      }
      posAttr.needsUpdate = true;
    }

    // 3. Robot: xung PCB + con quay hồi chuyển Plasma + hologram + bánh răng
    if (this.pcbMat) {
      this.pcbMat.emissiveIntensity = 0.48 + (Math.sin(t * 2.8) * 0.5 + 0.5) * 0.32;
    }
    for (const gyro of this.reactorGyros) {
      gyro.mesh.rotation.x += dt * gyro.sx * speed;
      gyro.mesh.rotation.y += dt * gyro.sy * speed;
      gyro.mesh.rotation.z += dt * gyro.sz * speed;
    }
    for (const hr of this.holoRings) {
      hr.mesh.position.y = hr.baseY + Math.sin(t * 2.4 + hr.phase) * 0.16;
      hr.mesh.rotation.z = t * 0.85;
    }
    for (const g of this.gears) {
      if (g.axis === 'x') g.mesh.rotation.x += dt * g.speed * speed;
      else g.mesh.rotation.y += dt * g.speed * speed;
    }

    // 4. Vũ Trụ: Đĩa bồi tụ 2 tầng + Hỗn Thiên Nghi 3 trục + hành tinh mini + tinh thể
    if (this.vortexDisc) {
      this.vortexDisc.rotation.z = -t * 0.55;
    }
    if (this.vortexDiscOuter) {
      this.vortexDiscOuter.rotation.z = t * 0.38;
    }
    for (const r of this.armillaryRings) {
      r.mesh.rotation.x += dt * r.sx * speed;
      r.mesh.rotation.y += dt * r.sy * speed;
      r.mesh.rotation.z += dt * r.sz * speed;
    }
    if (this.miniPlanetOrbit) {
      const a = t * 0.42;
      this.miniPlanetOrbit.position.set(Math.cos(a) * 2.55, 2.25 + Math.sin(a * 2) * 0.32, Math.sin(a) * 2.55);
      this.miniPlanetOrbit.rotation.y = t * 0.8;
    }
    for (const ast of this.asteroidOrbiters) {
      const a = ast.baseAngle + t * ast.speed;
      ast.mesh.position.x = Math.cos(a) * ast.radius;
      ast.mesh.position.z = Math.sin(a) * ast.radius;
      ast.mesh.position.y = ast.baseY + Math.sin(t * 1.8 + ast.baseAngle) * 0.18;
      ast.mesh.rotation.x += dt * 1.1 * speed;
      ast.mesh.rotation.y += dt * 0.9 * speed;
    }

    // Các cụm đá nổi phụ, vòng thiên văn & bụi sao
    for (const isl of this.outerIslets) {
      isl.group.position.y = isl.baseY + Math.sin(t * 0.75 + isl.phase) * 0.24;
      isl.group.rotation.y += dt * isl.rotSpeed * speed;
    }
    for (const ring of this.astrolabeRings) {
      ring.mesh.rotation.z += dt * ring.speed * speed;
    }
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
