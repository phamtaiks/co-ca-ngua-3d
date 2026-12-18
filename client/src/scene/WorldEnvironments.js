import * as THREE from 'three';
import { FACTIONS } from '../../../shared/factions.js';

function createBaguaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  const cx = 128;
  const cy = 128;
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 4;
  ctx.shadowColor = '#10b981';
  ctx.shadowBlur = 12;

  // Vòng ngoài bát quái
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.stroke();

  // Hình bát giác + 8 quẻ
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = cx + Math.cos(a) * 102;
    const y = cy + Math.sin(a) * 102;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 90, cy + Math.sin(a) * 90);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = '#a7f3d0';
    for (let bar = -1; bar <= 1; bar++) {
      if ((i + bar) % 2 === 0) {
        ctx.fillRect(-14, bar * 6 - 1.5, 28, 3);
      } else {
        ctx.fillRect(-14, bar * 6 - 1.5, 11, 3);
        ctx.fillRect(3, bar * 6 - 1.5, 11, 3);
      }
    }
    ctx.restore();
  }

  // Tâm thái cực cách điệu
  ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f5d061';
  ctx.lineWidth = 3;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLavaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#3b0704';
  ctx.fillRect(0, 0, 256, 256);

  // Các dòng nham thạch nóng chảy liên tiếp (tileable)
  for (let i = 0; i < 24; i++) {
    const y = (i / 24) * 256;
    const grad = ctx.createLinearGradient(0, y, 256, y + 18);
    grad.addColorStop(0, '#dc2626');
    grad.addColorStop(0.35, '#f97316');
    grad.addColorStop(0.55, '#fde047');
    grad.addColorStop(0.8, '#ea580c');
    grad.addColorStop(1, '#dc2626');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 5 + (i % 4) * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(64, y + 18, 192, y - 18, 256, y);
    ctx.stroke();
  }

  // Đốm mảng đá nguội đen nổi trên dung nham
  ctx.fillStyle = 'rgba(20, 8, 8, 0.62)';
  for (let i = 0; i < 26; i++) {
    const x = ((i * 53) % 240) + 8;
    const y = ((i * 97) % 240) + 8;
    ctx.beginPath();
    ctx.ellipse(x, y, 12 + (i % 7) * 2, 7 + (i % 5), i * 0.4, 0, Math.PI * 2);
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
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#061523';
  ctx.fillRect(0, 0, 256, 256);

  // Lưới mạch điện PCB neon xanh lá - cyan
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 2;
  ctx.shadowColor = '#22d3ee';
  ctx.shadowBlur = 8;

  for (let i = 16; i < 256; i += 24) {
    ctx.strokeStyle = i % 48 === 0 ? '#10b981' : '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(i, i);
    ctx.lineTo(i + 20, i + 20);
    ctx.lineTo(256, i + 20);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256 - i);
    ctx.lineTo(i + 16, 256 - i + 16);
    ctx.stroke();

    // Điểm hàn mạch (via pads)
    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.arc(i, i, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vi mạch trung tâm
  ctx.fillStyle = '#0f2942';
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 3;
  ctx.fillRect(92, 92, 72, 72);
  ctx.strokeRect(92, 92, 72, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createGalaxyVortexTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  const cx = 128;
  const cy = 128;
  const bgGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 122);
  bgGrad.addColorStop(0, 'rgba(15, 5, 28, 1)');
  bgGrad.addColorStop(0.24, 'rgba(232, 121, 249, 0.95)');
  bgGrad.addColorStop(0.55, 'rgba(168, 85, 247, 0.55)');
  bgGrad.addColorStop(1, 'rgba(88, 28, 135, 0)');
  ctx.fillStyle = bgGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fill();

  // 4 cánh xoắn ốc thiên hà
  for (let arm = 0; arm < 4; arm++) {
    const startAngle = (arm / 4) * Math.PI * 2;
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(244, 114, 182, 0.85)' : 'rgba(192, 132, 252, 0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let step = 8; step < 92; step++) {
      const r = step * 1.25;
      const angle = startAngle + step * 0.085;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (step === 8) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGearMesh(radius, teeth, thickness, material) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.82, radius * 0.82, thickness, 20),
    material
  );
  group.add(body);

  const hole = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.3, radius * 0.3, thickness + 0.03, 12),
    new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.4, metalness: 0.8 })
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

    this.zoneLights = [];
    this.floatingPeaks = [];
    this.flyingSwords = [];
    this.baguaDisc = null;
    this.mistClouds = [];

    this.lavaTexture = null;
    this.lavaMesh = null;
    this.emberPoints = null;
    this.emberBasePositions = null;
    this.emberTotalCount = 60;

    this.pcbTexture = null;
    this.pcbMat = null;
    this.holoRings = [];
    this.gears = [];

    this.vortexDisc = null;
    this.asteroidOrbiters = [];
    this.galaxyRings = [];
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

  buildOuterIsletsAndDust() {
    // Các cụm đá nổi phụ nhỏ tạo chiều sâu không gian ở xa bàn cờ (radius 15–19)
    const isletGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const rockColors = [0x1e3a3a, 0x3b1b18, 0x1e293b, 0x2e1065];
    const accents = [0x34d399, 0xf97316, 0x38bdf8, 0xc084fc];

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.28;
      const dist = 15.2 + (i % 3) * 1.9;
      const baseY = -1.6 + (i % 4) * 1.05;
      const group = new THREE.Group();
      group.position.set(Math.cos(a) * dist, baseY, Math.sin(a) * dist);

      const mat = new THREE.MeshStandardMaterial({
        color: rockColors[i % 4],
        roughness: 0.85,
        metalness: 0.15,
      });
      const rock = new THREE.Mesh(isletGeo, mat);
      rock.scale.set(0.75 + (i % 3) * 0.35, 1.15 + (i % 2) * 0.45, 0.75 + ((i + 1) % 3) * 0.25);
      group.add(rock);

      // Tinh thể nhỏ lấp lánh dịu trên chóp đá nổi
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.18, 0),
        new THREE.MeshStandardMaterial({
          color: accents[i % 4],
          emissive: new THREE.Color(accents[i % 4]),
          emissiveIntensity: 0.55,
          roughness: 0.3,
        })
      );
      crystal.position.y = 0.85;
      group.add(crystal);

      this.root.add(group);
      this.outerIslets.push({
        group,
        baseY,
        phase: i * 0.8,
        rotSpeed: 0.12 + (i % 3) * 0.05,
      });
    }

    // Bụi sao / hạt ánh sáng môi trường lơ lửng chậm tạo chiều sâu không rối bàn cờ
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
      const r = 12.5 + Math.random() * 10.5;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = -1.2 + Math.random() * 7.8;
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
        size: 0.22,
        vertexColors: true,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.root.add(this.outerDustPoints);

    // Vòng thiên văn phát sáng dịu ôm bên dưới đấu trường nổi (phong cách hoạt hình 3D kỳ ảo)
    const astro1 = new THREE.Mesh(
      new THREE.TorusGeometry(13.6, 0.055, 8, 96),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    astro1.rotation.x = Math.PI / 2;
    astro1.position.y = -0.85;
    this.root.add(astro1);
    this.astrolabeRings.push({ mesh: astro1, speed: 0.08 });

    const astro2 = new THREE.Mesh(
      new THREE.TorusGeometry(15.4, 0.04, 8, 96),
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

    // Đốm sáng linh hồn / sao bay (starlight wisps) lượn vòng ngoài 4 góc
    const wispGeo = new THREE.SphereGeometry(0.14, 10, 8);
    for (let i = 0; i < 8; i++) {
      const col = accents[i % 4];
      const wisp = new THREE.Mesh(
        wispGeo,
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const radius = 12.2 + (i % 3) * 1.7;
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

  buildZoneLights() {
    const configs = [
      { id: 'tutien', x: -7.5, y: 4.5, z: -7.5, color: FACTIONS.tutien.color },
      { id: 'suthi', x: 7.5, y: 4.5, z: -7.5, color: FACTIONS.suthi.color },
      { id: 'robot', x: 7.5, y: 4.5, z: 7.5, color: FACTIONS.robot.color },
      { id: 'vutru', x: -7.5, y: 4.5, z: 7.5, color: FACTIONS.vutru.color },
    ];

    for (const cfg of configs) {
      const light = new THREE.PointLight(cfg.color, 5.5, 18, 1.6);
      light.position.set(cfg.x, cfg.y, cfg.z);
      this.root.add(light);
      this.zoneLights.push(light);
    }
  }

  /**
   * Góc 1: Tu Tiên (Top-Left, x < 0, z < 0)
   * Núi đá Trương Gia Giới lơ lửng, thác mây mờ, trận pháp bát quái & 6 phi kiếm xoay.
   */
  buildTutienCorner() {
    const anchor = new THREE.Group();
    anchor.position.set(-9.6, 0, -9.6);

    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.82,
      metalness: 0.15,
    });
    const mossMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x065f46,
      emissiveIntensity: 0.35,
      roughness: 0.65,
    });
    const jadeGlowMat = new THREE.MeshStandardMaterial({
      color: 0x6ee7b7,
      emissive: 0x10b981,
      emissiveIntensity: 0.95,
      roughness: 0.18,
      metalness: 0.75,
    });

    // Trận pháp bát quái phát sáng
    const baguaTex = createBaguaTexture();
    this.baguaDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 32),
      new THREE.MeshBasicMaterial({
        map: baguaTex,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.baguaDisc.rotation.x = -Math.PI / 2;
    this.baguaDisc.position.y = 0.08;
    anchor.add(this.baguaDisc);

    // 4 cột núi Trương Gia Giới lơ lửng
    const peaksSpec = [
      { x: 0, y: 1.9, z: 0, rTop: 0.65, rBot: 0.18, h: 3.1 },
      { x: -1.45, y: 1.35, z: 0.85, rTop: 0.45, rBot: 0.12, h: 2.2 },
      { x: 1.15, y: 1.5, z: -1.25, rTop: 0.5, rBot: 0.14, h: 2.5 },
      { x: -0.9, y: 2.4, z: -1.3, rTop: 0.36, rBot: 0.1, h: 1.8 },
    ];
    peaksSpec.forEach((p, idx) => {
      const peakGroup = new THREE.Group();
      peakGroup.position.set(p.x, p.y, p.z);

      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(p.rTop, p.rBot, p.h, 7),
        rockMat
      );
      peakGroup.add(spire);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(p.rTop * 1.06, p.rTop * 0.92, 0.22, 7),
        mossMat
      );
      cap.position.y = p.h / 2 + 0.08;
      peakGroup.add(cap);

      // Cây tùng nhỏ trên đỉnh núi
      const pine = new THREE.Mesh(new THREE.ConeGeometry(p.rTop * 0.45, 0.65, 6), mossMat);
      pine.position.y = p.h / 2 + 0.45;
      peakGroup.add(pine);

      anchor.add(peakGroup);
      this.floatingPeaks.push({ group: peakGroup, baseY: p.y, phase: idx * 1.4 });
    });

    // Thác mây mờ lơ lửng quanh chân núi
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0xd1fae5,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cloud = new THREE.Mesh(new THREE.SphereGeometry(0.75 + (i % 2) * 0.25, 10, 8), mistMat);
      cloud.scale.set(1.5, 0.42, 1.1);
      cloud.position.set(Math.cos(a) * 1.65, 0.6 + (i % 3) * 0.35, Math.sin(a) * 1.65);
      anchor.add(cloud);
      this.mistClouds.push({ mesh: cloud, baseAngle: a, radius: 1.65, baseY: cloud.position.y });
    }

    // 6 thanh phi kiếm phát sáng xanh ngọc xoay quanh trận pháp
    const swordCount = 6;
    const hiltMat = new THREE.MeshStandardMaterial({
      color: 0xf5d061,
      metalness: 0.9,
      roughness: 0.2,
    });
    for (let i = 0; i < swordCount; i++) {
      const sword = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), jadeGlowMat);
      blade.scale.set(0.35, 3.8, 0.16);
      sword.add(blade);

      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.08), hiltMat);
      guard.position.y = -0.32;
      sword.add(guard);

      const angle = (i / swordCount) * Math.PI * 2;
      sword.position.set(Math.cos(angle) * 2.25, 2.2, Math.sin(angle) * 2.25);
      sword.rotation.z = 0.22;
      anchor.add(sword);

      this.flyingSwords.push({
        group: sword,
        baseAngle: angle,
        radius: 2.25,
        baseY: 2.2 + (i % 2) * 0.35,
      });
    }

    this.root.add(anchor);
  }

  /**
   * Góc 2: Sử Thi (Top-Right, x > 0, z < 0)
   * Miệng núi lửa obsidian, dung nham chảy phát sáng đỏ cam & tia lửa bay lên.
   */
  buildSuthiCorner() {
    const anchor = new THREE.Group();
    anchor.position.set(9.6, 0, -9.6);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x181016,
      roughness: 0.45,
      metalness: 0.55,
    });

    // Thân núi lửa đá đen obsidian
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 2.85, 2.2, 10, 1, true), obsidianMat);
    cone.position.y = 0.95;
    anchor.add(cone);

    // Gai đá obsidian sắc nhọn quanh miệng núi lửa
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const shard = new THREE.Mesh(
        new THREE.ConeGeometry(0.38, 1.3 + (i % 3) * 0.45, 5),
        obsidianMat
      );
      shard.position.set(Math.cos(a) * 1.6, 1.95, Math.sin(a) * 1.6);
      shard.rotation.z = -Math.cos(a) * 0.22;
      shard.rotation.x = Math.sin(a) * 0.22;
      anchor.add(shard);
    }

    // Mặt hồ dung nham chảy UV đỏ cam trong miệng núi lửa
    this.lavaTexture = createLavaTexture();
    const lavaMat = new THREE.MeshStandardMaterial({
      map: this.lavaTexture,
      emissiveMap: this.lavaTexture,
      emissive: new THREE.Color(0xff5500),
      emissiveIntensity: 1.4,
      roughness: 0.3,
      metalness: 0.1,
    });
    this.lavaMesh = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), lavaMat);
    this.lavaMesh.rotation.x = -Math.PI / 2;
    this.lavaMesh.position.y = 1.72;
    anchor.add(this.lavaMesh);

    // Vòng sông dung nham quanh chân núi
    const lavaRing = new THREE.Mesh(new THREE.RingGeometry(2.4, 3.0, 24), lavaMat);
    lavaRing.rotation.x = -Math.PI / 2;
    lavaRing.position.y = 0.04;
    anchor.add(lavaRing);

    // Tia lửa bay lên từ miệng núi lửa
    const emberPositions = new Float32Array(this.emberTotalCount * 3);
    this.emberBasePositions = new Float32Array(this.emberTotalCount * 3);
    for (let i = 0; i < this.emberTotalCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.45;
      const x = Math.cos(a) * r;
      const y = 1.75 + Math.random() * 3.8;
      const z = Math.sin(a) * r;
      emberPositions[i * 3] = x;
      emberPositions[i * 3 + 1] = y;
      emberPositions[i * 3 + 2] = z;

      this.emberBasePositions[i * 3] = x;
      this.emberBasePositions[i * 3 + 1] = Math.random() * 4.0;
      this.emberBasePositions[i * 3 + 2] = z;
    }

    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xfb923c,
      size: 0.17,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    anchor.add(this.emberPoints);

    this.root.add(anchor);
  }

  /**
   * Góc 3: Robot Sci-Fi (Bottom-Right, x > 0, z > 0)
   * Sàn PCB phát xung neon, trụ hologram & hệ 3 bánh răng cơ khí quay ăn khớp.
   */
  buildRobotCorner() {
    const anchor = new THREE.Group();
    anchor.position.set(9.6, 0, 9.6);

    // Sàn bảng mạch PCB phát xung neon
    this.pcbTexture = createPCBTexture();
    this.pcbMat = new THREE.MeshStandardMaterial({
      map: this.pcbTexture,
      emissiveMap: this.pcbTexture,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.65,
    });
    const pcbFloor = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.1, 0.18, 8), this.pcbMat);
    pcbFloor.position.y = 0.04;
    anchor.add(pcbFloor);

    // Trụ năng lượng hologram ở trung tâm
    const holoMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const holoBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 3.2, 16, 1, true), holoMat);
    holoBeam.position.y = 1.7;
    anchor.add(holoBeam);

    const holoRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85 + i * 0.22, 0.03, 8, 28), holoRingMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.9 + i * 0.95;
      anchor.add(ring);
      this.holoRings.push({ mesh: ring, baseY: ring.position.y, phase: i * 1.1 });
    }

    // Hệ 3 bánh răng cơ khí quay ăn khớp
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.25,
      metalness: 0.88,
    });
    const neonSteelMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.82,
    });

    const gear1 = createGearMesh(1.05, 12, 0.16, steelMat);
    gear1.position.set(-1.35, 0.32, -0.75);
    anchor.add(gear1);
    this.gears.push({ mesh: gear1, speed: 0.85 });

    const gear2 = createGearMesh(0.75, 8, 0.16, neonSteelMat);
    gear2.position.set(0.35, 0.32, -1.45);
    anchor.add(gear2);
    this.gears.push({ mesh: gear2, speed: -1.275 });

    const gear3 = createGearMesh(0.85, 10, 0.16, steelMat);
    gear3.position.set(1.5, 0.95, 0.65);
    gear3.rotation.z = Math.PI / 2;
    anchor.add(gear3);
    this.gears.push({ mesh: gear3, speed: 1.05, axis: 'x' });

    this.root.add(anchor);
  }

  /**
   * Góc 4: Vũ Trụ Tinh Hà (Bottom-Left, x < 0, z > 0)
   * Hố sâu xoáy thiên hà tím-hồng, các tiểu hành tinh và vòng quỹ đạo xoay quanh tâm.
   */
  buildVutruCorner() {
    const anchor = new THREE.Group();
    anchor.position.set(-9.6, 0, 9.6);

    // Đĩa xoáy thiên hà phát sáng tím-hồng
    const vortexTex = createGalaxyVortexTexture();
    this.vortexDisc = new THREE.Mesh(
      new THREE.CircleGeometry(3.0, 32),
      new THREE.MeshBasicMaterial({
        map: vortexTex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.vortexDisc.rotation.x = -Math.PI / 2;
    this.vortexDisc.position.y = 0.25;
    anchor.add(this.vortexDisc);

    // Lõi hố đen chân trời sự kiện
    const blackHole = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0x05030a, roughness: 0.1, metalness: 0.95 })
    );
    blackHole.position.y = 1.2;
    anchor.add(blackHole);

    const corona = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.055, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xf472b6 })
    );
    corona.position.y = 1.2;
    corona.rotation.x = Math.PI * 0.42;
    anchor.add(corona);
    this.galaxyRings.push({ mesh: corona, speedZ: 0.9, speedY: 0.4 });

    // 2 vòng quỹ đạo nghiêng phát sáng
    const orbitMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.55,
    });
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.024, 8, 40), orbitMat);
    ring1.position.y = 1.45;
    ring1.rotation.set(Math.PI * 0.36, 0.35, 0);
    anchor.add(ring1);
    this.galaxyRings.push({ mesh: ring1, speedZ: 0.5, speedY: -0.35 });

    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.022, 8, 44), orbitMat);
    ring2.position.y = 1.6;
    ring2.rotation.set(Math.PI * 0.62, -0.4, 0.2);
    anchor.add(ring2);
    this.galaxyRings.push({ mesh: ring2, speedZ: -0.35, speedY: 0.3 });

    // 9 tiểu hành tinh quay quanh hố đen
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x6b21a8,
      emissive: 0x3b0764,
      emissiveIntensity: 0.45,
      roughness: 0.72,
      metalness: 0.3,
    });
    for (let i = 0; i < 9; i++) {
      const asteroid = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.16 + (i % 3) * 0.08, 0),
        rockMat
      );
      const radius = 1.25 + (i % 4) * 0.45;
      const angle = (i / 9) * Math.PI * 2;
      const baseY = 0.85 + (i % 3) * 0.65;
      asteroid.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      anchor.add(asteroid);
      this.asteroidOrbiters.push({
        mesh: asteroid,
        radius,
        baseAngle: angle,
        baseY,
        speed: 0.45 + (i % 3) * 0.25,
      });
    }

    this.root.add(anchor);
  }

  applyGraphicsPreset(preset) {
    this.preset = preset;

    for (const light of this.zoneLights) {
      light.visible = Boolean(preset.enableZoneLights);
    }

    if (this.emberPoints) {
      const emberCount = Math.max(8, Math.floor(this.emberTotalCount * (preset.envParticleFactor ?? 0.65)));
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

    // Tu Tiên: núi lơ lửng + bát quái + phi kiếm + mây
    if (this.baguaDisc) {
      this.baguaDisc.rotation.z = t * 0.35;
    }
    for (const p of this.floatingPeaks) {
      p.group.position.y = p.baseY + Math.sin(t * 1.1 + p.phase) * 0.14;
    }
    for (const m of this.mistClouds) {
      const a = m.baseAngle + t * 0.22;
      m.mesh.position.x = Math.cos(a) * m.radius;
      m.mesh.position.z = Math.sin(a) * m.radius;
      m.mesh.position.y = m.baseY + Math.sin(t * 1.4 + m.baseAngle) * 0.08;
    }
    for (const s of this.flyingSwords) {
      const a = s.baseAngle + t * 0.85;
      s.group.position.x = Math.cos(a) * s.radius;
      s.group.position.z = Math.sin(a) * s.radius;
      s.group.position.y = s.baseY + Math.sin(t * 2.4 + s.baseAngle * 2) * 0.22;
      s.group.rotation.y = -a;
    }

    // Sử Thi: dung nham chảy UV + tia lửa bay lên
    if (this.lavaTexture) {
      this.lavaTexture.offset.x = (t * 0.09) % 1;
      this.lavaTexture.offset.y = (t * 0.05) % 1;
    }
    if (this.lavaMesh) {
      this.lavaMesh.material.emissiveIntensity = 0.72 + Math.sin(t * 2.8) * 0.22;
    }
    if (this.emberPoints && this.emberBasePositions) {
      const posAttr = this.emberPoints.geometry.getAttribute('position');
      const visibleCount = this.emberPoints.geometry.drawRange.count;
      const limit = visibleCount === Infinity ? this.emberTotalCount : visibleCount;
      for (let i = 0; i < limit; i++) {
        const phase = (this.emberBasePositions[i * 3 + 1] + t * 1.15) % 4.0;
        posAttr.setXYZ(
          i,
          this.emberBasePositions[i * 3] + Math.sin(t * 2 + i) * 0.18,
          1.72 + phase,
          this.emberBasePositions[i * 3 + 2] + Math.cos(t * 1.8 + i) * 0.18
        );
      }
      posAttr.needsUpdate = true;
    }

    // Robot: xung PCB + hologram + bánh răng quay ăn khớp
    if (this.pcbMat) {
      this.pcbMat.emissiveIntensity = 0.42 + (Math.sin(t * 3.0) * 0.5 + 0.5) * 0.32;
    }
    for (const hr of this.holoRings) {
      hr.mesh.position.y = hr.baseY + Math.sin(t * 2.5 + hr.phase) * 0.15;
      hr.mesh.rotation.z = t * 0.9;
    }
    for (const g of this.gears) {
      if (g.axis === 'x') {
        g.mesh.rotation.x += dt * g.speed * speed;
      } else {
        g.mesh.rotation.y += dt * g.speed * speed;
      }
    }

    // Vũ Trụ: hố xoáy thiên hà + tiểu hành tinh + vòng quỹ đạo
    if (this.vortexDisc) {
      this.vortexDisc.rotation.z = -t * 0.65;
    }
    for (const r of this.galaxyRings) {
      r.mesh.rotation.z += dt * r.speedZ * speed;
      r.mesh.rotation.y += dt * r.speedY * speed;
    }
    for (const ast of this.asteroidOrbiters) {
      const a = ast.baseAngle + t * ast.speed;
      ast.mesh.position.x = Math.cos(a) * ast.radius;
      ast.mesh.position.z = Math.sin(a) * ast.radius;
      ast.mesh.position.y = ast.baseY + Math.sin(t * 1.8 + ast.baseAngle) * 0.16;
      ast.mesh.rotation.x += dt * 1.1 * speed;
      ast.mesh.rotation.y += dt * 0.9 * speed;
    }

    // Các cụm đá nổi phụ, vòng thiên văn & bụi sao không gian trôi chậm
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
      this.outerDustPoints.rotation.y = t * 0.028;
    }
  }
}
