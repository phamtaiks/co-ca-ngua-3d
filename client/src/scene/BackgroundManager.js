import * as THREE from 'three';
import { DEFAULT_BACKGROUND_ID, getBackgroundById } from '../../../shared/backgrounds.js';

/**
 * Tạo texture hạt ánh sáng tròn mềm (bokeh/starlight) để sao & bụi ngân hà lung linh như phim hoạt hình 3D.
 */
function createGlowSpriteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.24, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(0.55, 'rgba(210, 235, 255, 0.25)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Vẽ vòm bầu trời Ngân Hà kiểu phim hoạt hình 3D (1024x512):
 * nền gradient sâu + dải Ngân Hà chéo rực rỡ + tinh vân nhiều tầng màu + hàng ngàn vì sao lấp lánh.
 */
function createGalaxySkyTexture(bg) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 1. Nền gradient bầu trời theo chủ đề Background
  const colors = bg.skyColors || ['#040712', '#0b1430', '#131b38', '#070a14'];
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  const stops = [0, 0.36, 0.66, 1];
  colors.forEach((hex, idx) => {
    grad.addColorStop(stops[idx] ?? idx / Math.max(1, colors.length - 1), hex);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Bảng màu tinh vân hài hòa theo từng chủ đề Background
  const nebulaPalettes = {
    default_four_realms: [
      'rgba(56, 189, 248, 0.26)',
      'rgba(168, 85, 247, 0.24)',
      'rgba(236, 72, 153, 0.18)',
      'rgba(52, 211, 153, 0.16)',
      'rgba(253, 224, 71, 0.12)',
    ],
    moonlit_citadel: [
      'rgba(96, 165, 250, 0.28)',
      'rgba(129, 140, 248, 0.22)',
      'rgba(56, 189, 248, 0.20)',
      'rgba(224, 242, 254, 0.14)',
    ],
    celestial_clouds: [
      'rgba(52, 211, 153, 0.28)',
      'rgba(45, 212, 191, 0.24)',
      'rgba(253, 230, 138, 0.20)',
      'rgba(125, 211, 252, 0.18)',
    ],
    inferno_volcano: [
      'rgba(249, 115, 22, 0.26)',
      'rgba(239, 68, 68, 0.22)',
      'rgba(168, 85, 247, 0.16)',
      'rgba(253, 224, 71, 0.14)',
    ],
    cosmic_nebula: [
      'rgba(232, 121, 249, 0.32)',
      'rgba(168, 85, 247, 0.28)',
      'rgba(56, 189, 248, 0.24)',
      'rgba(244, 114, 182, 0.24)',
      'rgba(253, 224, 71, 0.14)',
    ],
  };
  const palette = nebulaPalettes[bg.id] || nebulaPalettes.default_four_realms;

  // 2. Dải Ngân Hà (Milky Way ribbon) uốn lượn mềm mại khắp bầu trời
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 36; i++) {
    const t = i / 36;
    const x = t * w;
    const waveY = h * (0.28 + 0.16 * Math.sin(t * Math.PI * 2 + 0.6)) + ((i % 3) - 1) * 26;
    const r = 75 + (i % 5) * 32;
    const col = palette[i % palette.length];
    const ng = ctx.createRadialGradient(x, waveY, 4, x, waveY, r);
    ng.addColorStop(0, col);
    ng.addColorStop(0.55, col.replace(/[\d.]+\)$/, '0.07)'));
    ng.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ng;
    ctx.beginPath();
    ctx.arc(x, waveY, r, 0, Math.PI * 2);
    ctx.fill();

    // Lặp mượt qua mép trái/phải của ảnh cầu (seamless wrap)
    if (x < r) {
      const ngWrap = ctx.createRadialGradient(x + w, waveY, 4, x + w, waveY, r);
      ngWrap.addColorStop(0, col);
      ngWrap.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ngWrap;
      ctx.beginPath();
      ctx.arc(x + w, waveY, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (x > w - r) {
      const ngWrap = ctx.createRadialGradient(x - w, waveY, 4, x - w, waveY, r);
      ngWrap.addColorStop(0, col);
      ngWrap.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ngWrap;
      ctx.beginPath();
      ctx.arc(x - w, waveY, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Lõi sáng mảnh dọc dải Ngân Hà
  for (let i = 0; i < 24; i++) {
    const t = i / 24;
    const x = t * w;
    const y = h * (0.28 + 0.16 * Math.sin(t * Math.PI * 2 + 0.6));
    const core = ctx.createRadialGradient(x, y, 2, x, y, 52);
    core.addColorStop(0, 'rgba(255, 250, 235, 0.18)');
    core.addColorStop(0.45, 'rgba(147, 197, 253, 0.08)');
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, 52, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Hàng trăm ngôi sao nền lấp lánh (nhiều kích cỡ & sắc màu ấm/lạnh)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const starColors = ['#ffffff', '#e0f2fe', '#fef08a', '#f5d0fe', '#a7f3d0', '#bfdbfe'];
  for (let i = 0; i < 900; i++) {
    const sx = rand() * w;
    // Tập trung nhiều sao hơn ở nửa trên bầu trời và dọc dải ngân hà
    const bandBias = rand() < 0.45;
    const sy = bandBias
      ? h * (0.28 + 0.16 * Math.sin((sx / w) * Math.PI * 2 + 0.6)) + (rand() - 0.5) * 110
      : rand() * h * 0.78;
    const radius = rand() < 0.08 ? 1.8 + rand() * 1.3 : 0.6 + rand() * 0.9;
    ctx.fillStyle = starColors[i % starColors.length];
    ctx.globalAlpha = 0.35 + rand() * 0.65;
    ctx.beginPath();
    ctx.arc(sx, Math.max(4, Math.min(h - 4, sy)), radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Một vài ngôi sao sáng có tia chữ thập cách điệu kiểu phim hoạt hình
  for (let i = 0; i < 24; i++) {
    const sx = rand() * w;
    const sy = 25 + rand() * (h * 0.55);
    const arm = 5 + rand() * 7;
    ctx.strokeStyle = starColors[i % starColors.length];
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(sx - arm, sy);
    ctx.lineTo(sx + arm, sy);
    ctx.moveTo(sx, sy - arm);
    ctx.lineTo(sx, sy + arm);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tạo texture hành tinh khí khổng lồ có các vân mây màu sắc kiểu phim hoạt hình 3D.
 */
function createStylizedPlanetTexture(bandColors) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  bandColors.forEach((c, idx) => {
    grad.addColorStop(idx / Math.max(1, bandColors.length - 1), c);
  });
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Vẽ các dải mây xoáy mềm ngang hành tinh
  for (let i = 0; i < 14; i++) {
    const y = 8 + (i / 14) * 112;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.18)';
    ctx.lineWidth = 3 + (i % 4) * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(80, y + (i % 2 === 0 ? 7 : -7), 176, y - (i % 2 === 0 ? 7 : -7), 256, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tạo texture vành đai hành tinh nhiều tầng ánh sáng lấp lánh.
 */
function createPlanetRingTexture(innerHex, midHex, outerHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.15, innerHex);
  grad.addColorStop(0.45, midHex);
  grad.addColorStop(0.62, 'rgba(255,255,255,0.08)');
  grad.addColorStop(0.8, outerHex);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tạo texture dải Cực Quang (Aurora Borealis) mềm mượt uốn lượn trên bầu trời.
 */
function createAuroraTexture(c1, c2, c3) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);

  // Các vệt sáng cực quang thẳng đứng mềm mại
  for (let i = 0; i < 42; i++) {
    const x = (i / 42) * 512;
    const h = 55 + Math.sin(i * 0.55) * 28 + Math.cos(i * 1.1) * 16;
    const w = 18 + (i % 3) * 8;
    const grad = ctx.createLinearGradient(x, 128, x, 128 - h);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.22, i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3);
    grad.addColorStop(0.68, c2.replace(/[\d.]+\)$/, '0.16)'));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - w / 2, 128 - h, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export class BackgroundManager {
  constructor(scene, lights, preset) {
    this.scene = scene;
    this.lights = lights; // { hemiLight, dirLight, rimLight }
    this.preset = preset;
    this.currentBgId = DEFAULT_BACKGROUND_ID;
    this.currentBg = getBackgroundById(DEFAULT_BACKGROUND_ID);

    this.root = new THREE.Group();
    this.root.name = 'background_manager';

    this.glowSpriteTex = createGlowSpriteTexture();
    this.skyDome = null;
    this.skyTexture = null;
    this.starPoints = null;
    this.starGlowPoints = null;
    this.starMaxCount = 1200;
    this.starGlowMaxCount = 240;

    this.ambientParticles = null;
    this.ambientBase = null;

    // Khung cảnh ngân hà mở kiểu phim hoạt hình 3D (hành tinh, cực quang, sao băng, đảo pha lê xa)
    this.galaxyGroup = new THREE.Group();
    this.galaxyAnimators = [];
    this.shootingStars = [];

    // Cảnh quan đặc trưng riêng của từng Background mở khóa theo cấp
    this.featureGroup = new THREE.Group();
    this.featureAnimators = [];

    this.buildSkyDome();
    this.buildStarfield();
    this.root.add(this.galaxyGroup);
    this.root.add(this.featureGroup);
    this.scene.add(this.root);

    this.applyBackground(DEFAULT_BACKGROUND_ID);
  }

  buildSkyDome() {
    this.skyTexture = createGalaxySkyTexture(this.currentBg);
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(118, 32, 24),
      new THREE.MeshBasicMaterial({
        map: this.skyTexture,
        side: THREE.BackSide,
        fog: false,
      })
    );
    this.root.add(this.skyDome);
  }

  buildStarfield() {
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0x93c5fd),
      new THREE.Color(0xfde68a),
      new THREE.Color(0xf0abfc),
      new THREE.Color(0x6ee7b7),
      new THREE.Color(0x7dd3fc),
    ];

    // Lớp 1: Trường sao 3D rộng khắp không gian mở
    const positions = new Float32Array(this.starMaxCount * 3);
    const colors = new Float32Array(this.starMaxCount * 3);
    for (let i = 0; i < this.starMaxCount; i++) {
      const r = 42 + Math.random() * 58;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.78 + 8;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.65,
      map: this.glowSpriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
    });

    this.starPoints = new THREE.Points(geo, mat);
    this.root.add(this.starPoints);

    // Lớp 2: Các vì sao lớn phát quang bokeh kiểu phim hoạt hình
    const gPos = new Float32Array(this.starGlowMaxCount * 3);
    const gCol = new Float32Array(this.starGlowMaxCount * 3);
    for (let i = 0; i < this.starGlowMaxCount; i++) {
      const r = 34 + Math.random() * 50;
      const theta = Math.random() * Math.PI * 2;
      const y = -8 + Math.random() * 44;
      gPos[i * 3] = Math.cos(theta) * r;
      gPos[i * 3 + 1] = y;
      gPos[i * 3 + 2] = Math.sin(theta) * r;

      const c = palette[(i * 2) % palette.length];
      gCol[i * 3] = c.r;
      gCol[i * 3 + 1] = c.g;
      gCol[i * 3 + 2] = c.b;
    }

    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
    gGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));

    const gMat = new THREE.PointsMaterial({
      size: 1.85,
      map: this.glowSpriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false,
    });

    this.starGlowPoints = new THREE.Points(gGeo, gMat);
    this.root.add(this.starGlowPoints);
  }

  disposeGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m.map && m.map !== this.glowSpriteTex) m.map.dispose();
            m.dispose();
          }
        }
      });
    }
  }

  /**
   * Dựng không gian mở Ngân Hà 3D kiểu phim hoạt hình xung quanh đấu trường:
   * - Hành tinh khổng lồ có vành đai + mặt trăng quay quanh
   * - Hành tinh thứ 2 ở phía đối diện bầu trời (xoay camera góc nào cũng có cảnh đẹp)
   * - Dải Cực Quang (Aurora Borealis) phát sáng uốn lượn
   * - Sao băng có đuôi sáng thỉnh thoảng xẹt qua bầu trời
   * - Đám mây tinh vân & quần đảo pha lê trôi lơ lửng phía xa
   */
  buildOpenGalaxyPanorama(bg) {
    this.disposeGroup(this.galaxyGroup);
    this.galaxyAnimators = [];
    this.shootingStars = [];

    const isLow = this.preset?.id === 'low';
    const isHigh = this.preset?.id === 'high';

    // Màu sắc tinh chỉnh theo chủ đề Background hiện tại
    const auroraPalette = {
      default_four_realms: [
        'rgba(52, 211, 153, 0.52)',
        'rgba(56, 189, 248, 0.45)',
        'rgba(192, 132, 252, 0.42)',
      ],
      moonlit_citadel: [
        'rgba(147, 197, 253, 0.52)',
        'rgba(129, 140, 248, 0.44)',
        'rgba(56, 189, 248, 0.36)',
      ],
      celestial_clouds: [
        'rgba(110, 231, 183, 0.54)',
        'rgba(253, 230, 138, 0.42)',
        'rgba(56, 189, 248, 0.36)',
      ],
      inferno_volcano: [
        'rgba(251, 146, 60, 0.52)',
        'rgba(244, 63, 94, 0.42)',
        'rgba(253, 224, 71, 0.35)',
      ],
      cosmic_nebula: [
        'rgba(232, 121, 249, 0.56)',
        'rgba(168, 85, 247, 0.48)',
        'rgba(56, 189, 248, 0.44)',
      ],
    }[bg.id] || [
      'rgba(52, 211, 153, 0.5)',
      'rgba(56, 189, 248, 0.44)',
      'rgba(192, 132, 252, 0.4)',
    ];

    // 1. Dải Cực Quang (Aurora Ribbon) ôm quanh chân trời cao
    const auroraTex = createAuroraTexture(...auroraPalette);
    const auroraMat = new THREE.MeshBasicMaterial({
      map: auroraTex,
      transparent: true,
      opacity: isLow ? 0.32 : 0.46,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const auroraBand = new THREE.Mesh(
      new THREE.CylinderGeometry(74, 82, 24, 48, 1, true),
      auroraMat
    );
    auroraBand.position.y = 22;
    this.galaxyGroup.add(auroraBand);

    this.galaxyAnimators.push((t) => {
      auroraTex.offset.x = (t * 0.012) % 1;
      auroraBand.rotation.y = Math.sin(t * 0.08) * 0.14;
    });

    // Dải cực quang tầng 2 nghiêng nhẹ tạo hiệu ứng 3D có chiều sâu
    if (!isLow) {
      const auroraTex2 = createAuroraTexture(auroraPalette[2], auroraPalette[0], auroraPalette[1]);
      const auroraMat2 = new THREE.MeshBasicMaterial({
        map: auroraTex2,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const auroraBand2 = new THREE.Mesh(
        new THREE.CylinderGeometry(64, 70, 18, 40, 1, true),
        auroraMat2
      );
      auroraBand2.position.y = 29;
      auroraBand2.rotation.z = 0.12;
      this.galaxyGroup.add(auroraBand2);
      this.galaxyAnimators.push((t) => {
        auroraTex2.offset.x = (-t * 0.016) % 1;
        auroraBand2.rotation.y = t * 0.015;
      });
    }

    // 2. Hành tinh khí khổng lồ có vành đai + Mặt trăng nhỏ (góc sau bên trái)
    if (bg.skyFeature !== 'cosmic_rings') {
      const giantGroup = new THREE.Group();
      giantGroup.position.set(-48, 28, -56);

      const planetTex = createStylizedPlanetTexture([
        '#1e1b4b',
        '#4338ca',
        '#7c3aed',
        '#c084fc',
        '#38bdf8',
        '#1e3a8a',
      ]);
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(7.2, 28, 22),
        new THREE.MeshBasicMaterial({ map: planetTex, fog: false })
      );
      giantGroup.add(planet);

      // Vầng hào quang khí quyển quanh hành tinh
      const atmo = new THREE.Mesh(
        new THREE.SphereGeometry(7.9, 24, 18),
        new THREE.MeshBasicMaterial({
          color: 0x93c5fd,
          transparent: true,
          opacity: 0.18,
          side: THREE.BackSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        })
      );
      giantGroup.add(atmo);

      // Vành đai hành tinh nhiều tầng màu lung linh
      const ringTex = createPlanetRingTexture(
        'rgba(125, 211, 252, 0.55)',
        'rgba(244, 114, 182, 0.52)',
        'rgba(253, 224, 71, 0.42)'
      );
      const ringGeo = new THREE.RingGeometry(9.6, 16.4, 56);
      // Map UV bán kính để gradient chảy theo từng tầng vành đai
      const pos = ringGeo.attributes.position;
      const uv = ringGeo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const rad = Math.sqrt(vx * vx + vy * vy);
        const u = (rad - 9.6) / (16.4 - 9.6);
        uv.setXY(i, Math.max(0, Math.min(1, u)), 0.5);
      }
      const ringMesh = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          map: ringTex,
          transparent: true,
          opacity: 0.82,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        })
      );
      ringMesh.rotation.set(Math.PI * 0.42, 0.28, -0.18);
      giantGroup.add(ringMesh);

      // Mặt trăng nhỏ sáng ấm quay quanh hành tinh
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(1.35, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7, fog: false })
      );
      giantGroup.add(moon);

      this.galaxyGroup.add(giantGroup);
      this.galaxyAnimators.push((t) => {
        planet.rotation.y = t * 0.06;
        ringMesh.rotation.z = -0.18 + t * 0.04;
        moon.position.set(Math.cos(t * 0.28) * 14.5, Math.sin(t * 0.28) * 3.8, Math.sin(t * 0.28) * 13);
      });
    }

    // 3. Hành tinh thứ 2 (hành tinh ngọc lam / pha lê ở phía đối diện bầu trời)
    const twinGroup = new THREE.Group();
    twinGroup.position.set(54, 22, -46);
    const twinTex = createStylizedPlanetTexture([
      '#064e3b',
      '#0d9488',
      '#34d399',
      '#a7f3d0',
      '#0284c7',
      '#0f172a',
    ]);
    const twinPlanet = new THREE.Mesh(
      new THREE.SphereGeometry(4.6, 22, 18),
      new THREE.MeshBasicMaterial({ map: twinTex, fog: false })
    );
    twinGroup.add(twinPlanet);

    const twinHalo = new THREE.Mesh(
      new THREE.RingGeometry(5.8, 7.6, 40),
      new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      })
    );
    twinHalo.rotation.set(Math.PI * 0.38, -0.35, 0.25);
    twinGroup.add(twinHalo);
    this.galaxyGroup.add(twinGroup);

    this.galaxyAnimators.push((t) => {
      twinPlanet.rotation.y = -t * 0.08;
      twinHalo.rotation.z = 0.25 - t * 0.07;
    });

    // 4. Hành tinh thứ 3 màu hồng-vàng phía sau camera (khi xoay 360 độ luôn thấy cảnh đẹp)
    if (!isLow) {
      const backPlanet = new THREE.Mesh(
        new THREE.SphereGeometry(5.4, 20, 16),
        new THREE.MeshBasicMaterial({
          map: createStylizedPlanetTexture(['#4c1d95', '#be185d', '#f472b6', '#fde68a', '#312e81']),
          fog: false,
        })
      );
      backPlanet.position.set(36, 26, 60);
      this.galaxyGroup.add(backPlanet);
      this.galaxyAnimators.push((t) => {
        backPlanet.rotation.y = t * 0.05;
      });
    }

    // 5. Dải vòng bụi ngân hà (Galactic Dust Stream) xoay nhẹ bao quanh xa phía dưới đấu trường
    const streamCount = isLow ? 160 : isHigh ? 520 : 340;
    const sPos = new Float32Array(streamCount * 3);
    const sCol = new Float32Array(streamCount * 3);
    const streamPalette = [
      new THREE.Color(0x38bdf8),
      new THREE.Color(0xc084fc),
      new THREE.Color(0xf472b6),
      new THREE.Color(0x6ee7b7),
      new THREE.Color(0xfde68a),
    ];
    for (let i = 0; i < streamCount; i++) {
      const arm = i % 3;
      const ratio = i / streamCount;
      const angle = (arm / 3) * Math.PI * 2 + ratio * Math.PI * 3.4 + (Math.random() - 0.5) * 0.55;
      const radius = 21 + ratio * 34 + (Math.random() - 0.5) * 3.5;
      const y = -5.5 + Math.sin(angle * 2) * 3.6 + (Math.random() - 0.5) * 4.5;
      sPos[i * 3] = Math.cos(angle) * radius;
      sPos[i * 3 + 1] = y;
      sPos[i * 3 + 2] = Math.sin(angle) * radius;

      const c = streamPalette[i % streamPalette.length];
      sCol[i * 3] = c.r;
      sCol[i * 3 + 1] = c.g;
      sCol[i * 3 + 2] = c.b;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    const dustStream = new THREE.Points(
      sGeo,
      new THREE.PointsMaterial({
        size: 1.05,
        map: this.glowSpriteTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        fog: false,
        depthWrite: false,
      })
    );
    this.galaxyGroup.add(dustStream);
    this.galaxyAnimators.push((t) => {
      dustStream.rotation.y = t * 0.022;
    });

    // 6. Quần đảo pha lê lơ lửng ở tầng trung xa (kiểu phim hoạt hình 3D không gian mở)
    const skyIslandCount = isLow ? 4 : isHigh ? 10 : 7;
    const islandColors = [0x34d399, 0x38bdf8, 0xc084fc, 0xf472b6, 0xfde047];
    const rockGeo = new THREE.ConeGeometry(1.45, 2.8, 7);
    const capGeo = new THREE.CylinderGeometry(1.5, 1.35, 0.42, 7);
    const crystalGeo = new THREE.OctahedronGeometry(0.46, 0);

    for (let i = 0; i < skyIslandCount; i++) {
      const a = (i / skyIslandCount) * Math.PI * 2 + 0.42;
      const dist = 26 + (i % 3) * 6.5;
      const baseY = 1.5 + (i % 4) * 3.4;
      const accent = islandColors[i % islandColors.length];

      const island = new THREE.Group();
      island.position.set(Math.cos(a) * dist, baseY, Math.sin(a) * dist);
      const scale = 0.85 + (i % 3) * 0.42;
      island.scale.setScalar(scale);

      const rock = new THREE.Mesh(
        rockGeo,
        new THREE.MeshBasicMaterial({ color: 0x1e293b, fog: true })
      );
      rock.rotation.x = Math.PI;
      rock.position.y = -1.4;
      island.add(rock);

      const cap = new THREE.Mesh(
        capGeo,
        new THREE.MeshBasicMaterial({ color: 0x26354d, fog: true })
      );
      island.add(cap);

      // Cụm tinh thể pha lê phát sáng dịu trên đảo bay
      const crystal = new THREE.Mesh(
        crystalGeo,
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.86,
          fog: false,
        })
      );
      crystal.scale.set(0.75, 1.85, 0.75);
      crystal.position.y = 1.05;
      island.add(crystal);

      // Vòng hào quang mảnh xoay quanh cụm pha lê
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(1.25, 0.035, 6, 24),
        new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          fog: false,
        })
      );
      halo.rotation.x = Math.PI * 0.45;
      halo.position.y = 0.8;
      island.add(halo);

      this.galaxyGroup.add(island);
      this.galaxyAnimators.push((t) => {
        island.position.y = baseY + Math.sin(t * 0.55 + i * 1.3) * 0.65;
        crystal.rotation.y = t * 0.6 + i;
        halo.rotation.z = -t * 0.45;
      });
    }

    // 7. Sao băng (Shooting Stars / Comets) có đuôi sáng vút qua bầu trời định kỳ
    const cometCount = isLow ? 1 : isHigh ? 4 : 3;
    for (let i = 0; i < cometCount; i++) {
      const cometGroup = new THREE.Group();
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 8, 8),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xffffff : 0xfef08a,
          blending: THREE.AdditiveBlending,
          fog: false,
        })
      );
      cometGroup.add(head);

      const tail = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 6.2, 6),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x7dd3fc : 0xf0abfc,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        })
      );
      tail.rotation.x = Math.PI / 2;
      tail.position.z = -3.1;
      cometGroup.add(tail);

      cometGroup.visible = false;
      this.galaxyGroup.add(cometGroup);

      this.shootingStars.push({
        group: cometGroup,
        cooldown: 1.2 + i * 2.8,
        age: 0,
        duration: 1.4,
        active: false,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
      });
    }
  }

  updateShootingStars(dt) {
    for (const s of this.shootingStars) {
      if (!s.active) {
        s.cooldown -= dt;
        if (s.cooldown <= 0) {
          const angle = Math.random() * Math.PI * 2;
          const r = 56 + Math.random() * 20;
          const yStart = 28 + Math.random() * 22;
          s.start.set(Math.cos(angle) * r, yStart, Math.sin(angle) * r);
          const endAngle = angle + (Math.random() < 0.5 ? 0.55 : -0.55);
          s.end.set(Math.cos(endAngle) * r, yStart - 16 - Math.random() * 10, Math.sin(endAngle) * r);
          s.age = 0;
          s.duration = 1.2 + Math.random() * 0.7;
          s.active = true;
          s.group.visible = true;
          s.group.position.copy(s.start);
          s.group.lookAt(s.end);
        }
        continue;
      }

      s.age += dt;
      const p = s.age / s.duration;
      if (p >= 1) {
        s.active = false;
        s.group.visible = false;
        s.cooldown = 3.2 + Math.random() * 5.0;
        continue;
      }
      s.group.position.lerpVectors(s.start, s.end, p);
      const fade = Math.sin(p * Math.PI);
      s.group.scale.setScalar(0.55 + fade * 0.65);
    }
  }

  clearFeatureGroup() {
    this.featureAnimators = [];
    this.disposeGroup(this.featureGroup);
  }

  buildThemeFeatures(bg) {
    this.clearFeatureGroup();
    if (this.preset?.id === 'low' && bg.skyFeature === 'four_realms') {
      return;
    }

    if (bg.skyFeature === 'four_realms') {
      const colors = [0x10b981, 0xef4444, 0x3b82f6, 0xa855f7];
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const cloud = new THREE.Mesh(
          new THREE.SphereGeometry(5.6 + (i % 3) * 1.8, 12, 8),
          new THREE.MeshBasicMaterial({
            color: colors[i % 4],
            transparent: true,
            opacity: 0.085,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false,
          })
        );
        cloud.scale.set(2.4, 0.5, 1.5);
        cloud.position.set(Math.cos(angle) * 32, 3.6 + (i % 3) * 3.5, Math.sin(angle) * 32);
        this.featureGroup.add(cloud);
        this.featureAnimators.push((t) => {
          const a = angle + t * (0.014 + (i % 3) * 0.004);
          cloud.position.x = Math.cos(a) * 32;
          cloud.position.z = Math.sin(a) * 32;
        });
      }
      return;
    }

    if (bg.skyFeature === 'full_moon') {
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(5.4, 24, 18),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc, fog: false })
      );
      moon.position.set(-16, 22, -40);
      this.featureGroup.add(moon);

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(6.0, 10.2, 36),
        new THREE.MeshBasicMaterial({
          color: 0x93c5fd,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          fog: false,
          depthWrite: false,
        })
      );
      halo.position.copy(moon.position);
      halo.lookAt(0, 0, 0);
      this.featureGroup.add(halo);

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const mist = new THREE.Mesh(
          new THREE.SphereGeometry(4.8, 10, 8),
          new THREE.MeshBasicMaterial({
            color: 0x60a5fa,
            transparent: true,
            opacity: 0.085,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false,
          })
        );
        mist.scale.set(2.8, 0.35, 1.3);
        mist.position.set(Math.cos(a) * 29, 2.2 + (i % 2) * 3, Math.sin(a) * 29);
        this.featureGroup.add(mist);
        this.featureAnimators.push((t) => {
          const cur = a + t * 0.018;
          mist.position.x = Math.cos(cur) * 29;
          mist.position.z = Math.sin(cur) * 29;
        });
      }
      return;
    }

    if (bg.skyFeature === 'celestial_clouds') {
      const sunOrb = new THREE.Mesh(
        new THREE.SphereGeometry(4.8, 20, 16),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7, fog: false })
      );
      sunOrb.position.set(16, 24, -42);
      this.featureGroup.add(sunOrb);

      const cloudMat = new THREE.MeshBasicMaterial({
        color: 0xa7f3d0,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const c = new THREE.Mesh(new THREE.SphereGeometry(4.8 + (i % 3), 12, 8), cloudMat);
        c.scale.set(2.5, 0.38, 1.5);
        const radius = 23 + (i % 2) * 6;
        const baseY = -2.2 + (i % 3) * 1.4;
        c.position.set(Math.cos(a) * radius, baseY, Math.sin(a) * radius);
        this.featureGroup.add(c);
        this.featureAnimators.push((t) => {
          const cur = a + t * 0.02;
          c.position.x = Math.cos(cur) * radius;
          c.position.z = Math.sin(cur) * radius;
          c.position.y = baseY + Math.sin(t * 0.8 + i) * 0.45;
        });
      }
      return;
    }

    if (bg.skyFeature === 'inferno_sun') {
      const bloodSun = new THREE.Mesh(
        new THREE.SphereGeometry(6.8, 22, 16),
        new THREE.MeshBasicMaterial({ color: 0xf97316, fog: false })
      );
      bloodSun.position.set(0, 20, -44);
      this.featureGroup.add(bloodSun);

      const corona = new THREE.Mesh(
        new THREE.RingGeometry(7.4, 12.2, 32),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.32,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          fog: false,
          depthWrite: false,
        })
      );
      corona.position.copy(bloodSun.position);
      corona.lookAt(0, 0, 0);
      this.featureGroup.add(corona);

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const smoke = new THREE.Mesh(
          new THREE.SphereGeometry(5.8, 10, 8),
          new THREE.MeshBasicMaterial({
            color: 0x991b1b,
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
            fog: false,
          })
        );
        smoke.scale.set(2.1, 0.65, 1.5);
        smoke.position.set(Math.cos(a) * 28, 2 + (i % 3) * 2.5, Math.sin(a) * 28);
        this.featureGroup.add(smoke);
        this.featureAnimators.push((t) => {
          const cur = a + t * 0.025;
          smoke.position.x = Math.cos(cur) * 28;
          smoke.position.z = Math.sin(cur) * 28;
        });
      }
      return;
    }

    if (bg.skyFeature === 'cosmic_rings') {
      const planetGroup = new THREE.Group();
      planetGroup.position.set(-22, 22, -40);

      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(5.6, 24, 18),
        new THREE.MeshBasicMaterial({
          map: createStylizedPlanetTexture(['#3b0764', '#7e22ce', '#d946ef', '#f472b6', '#1e1b4b']),
          fog: false,
        })
      );
      planetGroup.add(planet);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(7.2, 12.2, 48),
        new THREE.MeshBasicMaterial({
          color: 0xf472b6,
          transparent: true,
          opacity: 0.48,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          fog: false,
          depthWrite: false,
        })
      );
      ring.rotation.set(Math.PI * 0.42, 0.28, 0);
      planetGroup.add(ring);
      this.featureGroup.add(planetGroup);

      const giantHalo = new THREE.Mesh(
        new THREE.TorusGeometry(30, 0.18, 8, 72),
        new THREE.MeshBasicMaterial({
          color: 0xc084fc,
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          fog: false,
        })
      );
      giantHalo.rotation.set(Math.PI * 0.48, 0.25, 0);
      giantHalo.position.y = 7;
      this.featureGroup.add(giantHalo);

      this.featureAnimators.push((t) => {
        planet.rotation.y = t * 0.08;
        ring.rotation.z = t * 0.25;
        giantHalo.rotation.z = -t * 0.1;
      });
    }
  }

  rebuildAmbientParticles() {
    if (this.ambientParticles) {
      this.root.remove(this.ambientParticles);
      this.ambientParticles.geometry.dispose();
      this.ambientParticles.material.dispose();
      this.ambientParticles = null;
      this.ambientBase = null;
    }

    const baseCount = this.preset?.enableParticles ? Math.round((this.preset.particleCount || 45) * 1.4) : 0;
    if (baseCount <= 0) return;

    const positions = new Float32Array(baseCount * 3);
    const baseData = new Float32Array(baseCount * 3);
    const colors = new Float32Array(baseCount * 3);
    const palette = this.currentBg.particleColors.map((hex) => new THREE.Color(hex));

    for (let i = 0; i < baseCount; i++) {
      // Trải rộng hạt linh khí xung quanh ngoài rìa bàn cờ để đẹp lung linh không che quân cờ
      const a = Math.random() * Math.PI * 2;
      const r = 10.5 + Math.random() * 18;
      const x = Math.cos(a) * r;
      const y = 0.4 + Math.random() * 10.5;
      const z = Math.sin(a) * r;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      baseData[i * 3] = x;
      baseData[i * 3 + 1] = y;
      baseData[i * 3 + 2] = z;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: this.currentBg.particleMotion === 'embers_rise' ? 0.42 : 0.36,
      map: this.glowSpriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.ambientParticles = new THREE.Points(geo, mat);
    this.ambientBase = baseData;
    this.root.add(this.ambientParticles);
  }

  applyBackground(bgId) {
    const bg = getBackgroundById(bgId);
    this.currentBgId = bg.id;
    this.currentBg = bg;
    const isBackdrop2D = Boolean((bg.isVideoBg && bg.videoSrc) || (bg.isImageBg && bg.imageSrc));

    // 1. Bật/tắt vòm bầu trời 3D tùy theo nền Video/Ảnh AAA hay Ngân Hà 3D
    if (this.skyDome) this.skyDome.visible = !isBackdrop2D;
    if (this.starPoints) this.starPoints.visible = !isBackdrop2D;
    if (this.starGlowPoints) this.starGlowPoints.visible = !isBackdrop2D;
    if (this.galaxyGroup) this.galaxyGroup.visible = !isBackdrop2D;
    if (this.featureGroup) this.featureGroup.visible = !isBackdrop2D;

    if (isBackdrop2D) {
      // Giữ canvas WebGL trong suốt hoàn toàn để nền tiên cảnh HD hiển thị sắc nét phía sau
      this.scene.background = null;
      this.scene.fog = null;
    } else {
      if (this.skyTexture) this.skyTexture.dispose();
      this.skyTexture = createGalaxySkyTexture(bg);
      this.skyDome.material.map = this.skyTexture;
      this.skyDome.material.needsUpdate = true;

      this.scene.background = new THREE.Color(bg.fogColor);
      this.scene.fog = new THREE.FogExp2(bg.fogColor, Math.min(0.0095, bg.fogDensity * 0.78));
    }

    // 3. Cập nhật ánh sáng môi trường sâu màu giàu tương phản (tuyệt đối không cháy lóa ô cờ)
    const isWarmSunlit = bg.id === 'xianxia_sunlit_valley' || bg.id === 'default_four_realms';
    if (this.lights.hemiLight) {
      this.lights.hemiLight.color.setHex(isWarmSunlit ? 0xfff3d4 : bg.hemiSkyColor);
      this.lights.hemiLight.groundColor.setHex(isWarmSunlit ? 0x163834 : bg.hemiGroundColor);
      this.lights.hemiLight.intensity = isWarmSunlit ? 0.68 : 0.58;
    }
    if (this.lights.dirLight) {
      this.lights.dirLight.color.setHex(isWarmSunlit ? 0xfff4d8 : bg.dirColor);
      this.lights.dirLight.intensity = isWarmSunlit ? 1.38 : 1.28;
    }
    if (this.lights.rimLight) {
      this.lights.rimLight.color.setHex(isWarmSunlit ? 0xf59e0b : bg.rimColor);
      this.lights.rimLight.intensity = 0.46;
    }

    // 4. Cập nhật tông nền Sảnh chờ
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--lobby-bg-tint', bg.lobbyOverlayBg);
    }

    // 5. Dựng cảnh quan Ngân Hà 3D mở (chỉ khi không dùng Video/Ảnh nền) + giữ hạt bụi tiên lấp lánh quanh bàn
    if (!isBackdrop2D) {
      this.buildOpenGalaxyPanorama(bg);
      this.buildThemeFeatures(bg);
    }
    this.rebuildAmbientParticles();
    this.applyGraphicsPreset(this.preset);

    return bg;
  }

  applyGraphicsPreset(preset) {
    const prevId = this.preset?.id;
    this.preset = preset;
    if (this.starPoints) {
      const count = Math.min(this.starMaxCount, Math.round((preset?.starCount ?? 450) * 1.65));
      this.starPoints.geometry.setDrawRange(0, count);
    }
    if (this.starGlowPoints) {
      const gCount =
        preset?.id === 'low' ? 60 : preset?.id === 'high' ? this.starGlowMaxCount : 150;
      this.starGlowPoints.geometry.setDrawRange(0, gCount);
    }
    const isBackdrop2D = Boolean(this.currentBg?.isVideoBg || this.currentBg?.isImageBg);
    if (prevId && prevId !== preset?.id && !isBackdrop2D) {
      this.buildOpenGalaxyPanorama(this.currentBg);
      this.buildThemeFeatures(this.currentBg);
    }
    this.rebuildAmbientParticles();
  }

  update(dt, elapsed) {
    const speed = this.preset?.envAnimSpeed ?? 1;
    const t = elapsed * speed;

    if (this.skyDome) {
      this.skyDome.rotation.y = t * 0.004;
    }
    if (this.starPoints) {
      this.starPoints.rotation.y = t * (this.currentBg.id === 'cosmic_nebula' ? 0.026 : 0.013);
    }
    if (this.starGlowPoints) {
      this.starGlowPoints.rotation.y = -t * 0.009;
      this.starGlowPoints.material.opacity = 0.48 + Math.sin(t * 1.6) * 0.14;
    }

    for (const fn of this.galaxyAnimators) {
      fn(t, dt);
    }
    this.updateShootingStars(dt * Math.max(0.5, speed));

    for (const fn of this.featureAnimators) {
      fn(t, dt);
    }

    if (this.ambientParticles && this.ambientBase) {
      const motion = this.currentBg.particleMotion;
      if (motion === 'orbit' || motion === 'swirl') {
        this.ambientParticles.rotation.y = t * (motion === 'swirl' ? 0.07 : 0.034);
      } else {
        this.ambientParticles.rotation.y = t * 0.015;
        const pos = this.ambientParticles.geometry.getAttribute('position');
        const riseSpeed = motion === 'embers_rise' ? 1.55 : 0.55;
        for (let i = 0; i < pos.count; i++) {
          const bx = this.ambientBase[i * 3];
          const by = this.ambientBase[i * 3 + 1];
          const bz = this.ambientBase[i * 3 + 2];
          const ny = 0.4 + ((by + t * riseSpeed) % 10.5);
          const sway = Math.sin(t * 1.4 + i) * 0.25;
          pos.setXYZ(i, bx + sway, ny, bz + Math.cos(t * 1.2 + i) * 0.25);
        }
        pos.needsUpdate = true;
      }
    }
  }
}
