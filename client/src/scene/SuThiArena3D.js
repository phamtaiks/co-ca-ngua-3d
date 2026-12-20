import * as THREE from 'three';
import { loadMixamoRig, instantiateMixamoCharacter } from './MixamoAssetManager.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Dựng xe Pháo Đá Công Thành 3D (gỗ hắc diện + viền sắt + 4 bánh quay + cần ném có tảng đá dung nham)
 * kết hợp cùng tướng chỉ huy Mixamo đứng bên cạnh!
 */
function createCatapult3DMesh() {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85, metalness: 0.1 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.45, metalness: 0.72 });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x3f1d14,
    emissive: 0xf97316,
    emissiveIntensity: 0.95,
    roughness: 0.6,
  });

  // Khung sườn gỗ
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

  // Thanh chống chữ A đỡ cần ném
  const uprightL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.24), woodMat);
  uprightL.position.set(-0.7, 1.35, 0.35);
  group.add(uprightL);

  const uprightR = uprightL.clone();
  uprightR.position.x = 0.7;
  group.add(uprightR);

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.22, 0.24), ironMat);
  topBar.position.set(0, 1.95, 0.35);
  group.add(topBar);

  // 4 bánh xe có vành sắt quay khi di chuyển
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

  // Cần ném đá xoay quanh trục (pivot)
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

function createObsidianFloorTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#2a1c1a');
  grad.addColorStop(0.65, '#191111');
  grad.addColorStop(0.95, '#110a0a');
  grad.addColorStop(1, '#f97316');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(249, 115, 22, 0.24)';
  ctx.lineWidth = 3;
  for (const r of [90, 165, 232]) {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let i = 0; i < 16; i++) {
    const baseAng = (i / 16) * Math.PI * 2 + (i % 3) * 0.08;
    ctx.beginPath();
    let px = size / 2 + Math.cos(baseAng) * 28;
    let py = size / 2 + Math.sin(baseAng) * 28;
    ctx.moveTo(px, py);
    for (let seg = 1; seg <= 6; seg++) {
      const r = 28 + seg * 36;
      const jitter = Math.sin(i * 11 + seg * 5) * 0.12;
      px = size / 2 + Math.cos(baseAng + jitter) * r;
      py = size / 2 + Math.sin(baseAng + jitter) * r;
      ctx.lineTo(px, py);
    }
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(249, 115, 22, 0.72)' : 'rgba(250, 204, 21, 0.5)';
    ctx.lineWidth = i % 3 === 0 ? 3.5 : 2;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLavaSeaTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3b0707';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    const x = (i * 53) % size;
    const y = (i * 89) % size;
    const r = 18 + (i % 5) * 12;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(0.45, '#f97316');
    g.addColorStop(1, 'rgba(127, 29, 29, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  g.addColorStop(0.65, 'rgba(0, 0, 0, 0.32)');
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

  ctx.fillStyle = isSelf ? 'rgba(120, 53, 15, 0.92)' : 'rgba(12, 10, 18, 0.84)';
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

    this.remotePlayers = new Map();
    this.activeProjectiles = [];
    this.activeVfx = [];
    this.activeAoeMeshes = [];
    this.bossChests = [];

    this.clock = new THREE.Clock();
    this.initThree();
    this.buildVolcanicArena();
    this.boss = this.createMagmaBossHD2D();
    this.scene.add(this.boss.root);

    this.buildLocalUnit(this.myClassId);
    this.bindInputs();
    this.startLoop();

    // Tải bất đồng bộ bộ xương 3D Mixamo (.fbx) ở nền — không làm đen màn hình khi chờ tải!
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

  initThree() {
    const w = Math.max(320, this.containerEl.clientWidth || window.innerWidth);
    const h = Math.max(280, this.containerEl.clientHeight || 480);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'st-3d-canvas';
    this.containerEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x160504);
    this.scene.fog = new THREE.FogExp2(0x1b0705, 0.011);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.2, 180);
    this.camera.position.set(0, 16.5, 25);
    this.cameraTarget = new THREE.Vector3(0, 2.5, -2.5);

    this.scene.add(new THREE.HemisphereLight(0xffd7b5, 0x3b0b08, 1.35));

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    keyLight.position.set(16, 28, 20);
    if (!isMobile) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 4;
      keyLight.shadow.camera.far = 75;
      keyLight.shadow.camera.left = -24;
      keyLight.shadow.camera.right = 24;
      keyLight.shadow.camera.top = 24;
      keyLight.shadow.camera.bottom = -24;
      keyLight.shadow.bias = -0.0012;
    }
    this.scene.add(keyLight);

    // Đèn viền lửa từ phía sau tạo nổi khối 3D cho giáp Hiệp Sĩ và cơ bắp Ma Vương
    const rimLight = new THREE.DirectionalLight(0xff6b2b, 1.35);
    rimLight.position.set(-14, 14, -22);
    this.scene.add(rimLight);

    this.bossGlowLight = new THREE.PointLight(0xff5500, 5.2, 38);
    this.bossGlowLight.position.set(0, 6.2, -7.8);
    this.scene.add(this.bossGlowLight);
  }

  buildVolcanicArena() {
    // Phông nền núi lửa 3D uốn cong phía sau Boss dùng ảnh /realms/realm_suthi.png
    const bgTex = this.getCachedTexture(REALM_BG_URL);
    const backdrop = new THREE.Mesh(
      new THREE.CylinderGeometry(58, 58, 38, 32, 1, true, Math.PI * 0.58, Math.PI * 0.84),
      new THREE.MeshBasicMaterial({ map: bgTex, side: THREE.BackSide, fog: false })
    );
    backdrop.position.set(0, 14, -4);
    this.scene.add(backdrop);

    // 1. Sàn đá hắc diện tròn R=22 có vết nứt dung nham
    const floorTex = createObsidianFloorTexture();
    const floorMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 1.2, 1.2, 48),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.16 })
    );
    floorMesh.position.y = -0.6;
    floorMesh.receiveShadow = true;
    this.scene.add(floorMesh);

    const rimMesh = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS, 0.32, 10, 56),
      new THREE.MeshBasicMaterial({ color: 0xf97316 })
    );
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.y = 0.05;
    this.scene.add(rimMesh);

    // 2. Biển dung nham chảy chậm bao quanh
    this.lavaTex = createLavaSeaTexture();
    const lavaSea = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshBasicMaterial({ map: this.lavaTex })
    );
    lavaSea.rotation.x = -Math.PI / 2;
    lavaSea.position.y = -1.25;
    this.scene.add(lavaSea);

    // 3. 8 trụ đuốc lửa quanh rìa sân đấu
    this.torchFlames = [];
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x241917, roughness: 0.85 });
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(ang) * (ARENA_RADIUS + 0.7);
      const pz = Math.sin(ang) * (ARENA_RADIUS + 0.7);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 4.0, 6), pillarMat);
      pillar.position.set(px, 1.9, pz);
      this.scene.add(pillar);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.45, 7), flameMat);
      flame.position.set(px, 4.5, pz);
      this.scene.add(flame);
      this.torchFlames.push({ mesh: flame, phase: i * 1.1 });
    }

    // 4. Hạt tàn lửa bay lên
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    const count = isMobile ? 95 : 190;
    const pos = new Float32Array(count * 3);
    this.emberSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 28;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 17;
      pos[i * 3 + 2] = Math.sin(a) * r;
      this.emberSpeeds[i] = 1.1 + Math.random() * 2.2;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.embers = new THREE.Points(
      emberGeo,
      new THREE.PointsMaterial({ color: 0xfb923c, size: 0.28, transparent: true, opacity: 0.85, depthWrite: false })
    );
    this.scene.add(this.embers);
  }

  /**
   * Ma Vương Dung Nham HD-2D chất lượng cao dùng trực tiếp ảnh cutout /realms/suthi_boss_cutout.png
   * đứng sừng sững trong đấu trường 3D kèm bóng đổ, vòng lửa, vòng Vỡ Giáp & quả cầu gồng chiêu 3D!
   */
  createMagmaBossHD2D() {
    const root = new THREE.Group();
    root.position.copy(BOSS_POS);

    // Bóng & hồ dung nham chân Boss
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(13.5, 8.5),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    root.add(shadow);

    const basePool = new THREE.Mesh(
      new THREE.RingGeometry(4.4, 6.2, 36),
      new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
    );
    basePool.rotation.x = -Math.PI / 2;
    basePool.position.y = 0.06;
    root.add(basePool);

    // Vòng vàng xoay khi bị Vỡ Giáp (Stagger)
    const staggerRing = new THREE.Mesh(
      new THREE.RingGeometry(5.6, 6.6, 40),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.94 })
    );
    staggerRing.rotation.x = -Math.PI / 2;
    staggerRing.position.y = 0.12;
    staggerRing.visible = false;
    root.add(staggerRing);

    // Tấm HD-2D Cutout Ma Vương Dung Nham khổng lồ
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

    // Khung chứa mô hình Mixamo 3D (hiện lên thay cho spritePivot ngay khi tải xong .fbx)
    const modelHolder = new THREE.Group();
    root.add(modelHolder);

    // Quả cầu lửa 3D tụ trên sừng khi gồng chiêu AoE
    const chargeOrb = new THREE.Mesh(
      new THREE.SphereGeometry(1.75, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.9 })
    );
    chargeOrb.position.set(0, 11.4, 1.4);
    chargeOrb.visible = false;
    root.add(chargeOrb);

    return {
      root,
      spritePivot,
      spriteMesh,
      bossMat,
      modelHolder,
      mixamo: null,
      basePool,
      staggerRing,
      chargeOrb,
    };
  }

  /**
   * Gắn Boss Ma Vương 3D Mixamo vào sân đấu thay thế mượt cho tấm dự phòng HD-2D.
   */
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
    this.boss.chargeOrb.position.set(0, 10.6, 1.8);
  }

  /**
   * Nhân vật 3 Binh Chủng: khởi tạo ngay lập tức với HD-2D dự phòng và tự nâng cấp lên Mixamo 3D
   * (mỗi người chơi Multiplayer được clone độc lập bằng SkeletonUtils + AnimationMixer riêng!).
   */
  createUnitHD2D(classId, displayName = 'Chiến Binh', isSelf = false) {
    const meta = CLASS_SPRITE_META[classId] || CLASS_SPRITE_META.cavalry;
    const root = new THREE.Group();

    // Bóng tiếp đất mềm
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 2.3),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    root.add(shadow);

    // Vòng định vị dưới chân
    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(1.25, 1.55, 28),
      new THREE.MeshBasicMaterial({
        color: isSelf ? 0xfde047 : 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isSelf ? 0.94 : 0.65,
      })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.07;
    root.add(footRing);

    // Vòng hào quang Buff +20% Sát Thương (Cung Thủ)
    const buffRing = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.15, 30),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
    );
    buffRing.rotation.x = -Math.PI / 2;
    buffRing.position.y = 0.1;
    buffRing.visible = false;
    root.add(buffRing);

    // Sao quay khi bị Choáng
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

    // Tấm Cutout HD-2D dự phòng (ẩn ngay khi Mixamo 3D đã tải xong)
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

    // Khung chứa nhân vật 3D Mixamo / Xe Pháo Đá xoay đủ 360 độ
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

    // Nếu Mixamo đã tải sẵn trong cache thì gắn ngay lập tức không cần chờ!
    this.attachMixamoToUnit(unit);
    return unit;
  }

  /**
   * Gắn mô hình 3D Mixamo (+ xe pháo đá 3D cho Catapult) vào 1 unit bất kỳ (local hoặc đồng đội).
   */
  attachMixamoToUnit(unit) {
    if (!unit || this.disposed) return;
    const classId = unit.classId || 'cavalry';
    const rig =
      classId === 'pyro_archer'
        ? this.mixamoRigs.archer || this.mixamoRigs.knight
        : this.mixamoRigs.knight;

    if (!rig) return;

    // Dọn bản cũ nếu có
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
      // Xe Pháo Đá 3D ở giữa + Hiệp sĩ chỉ huy Mixamo đứng ngay bên cạnh!
      const cat = createCatapult3DMesh();
      cat.group.position.set(-0.45, 0, 0);
      unit.modelHolder.add(cat.group);
      unit.catapultRig = cat;

      inst.modelRoot.position.set(1.3, 0, -0.25);
      inst.modelRoot.scale.setScalar(0.95);
      unit.modelHolder.add(inst.modelRoot);
    } else {
      unit.modelHolder.add(inst.modelRoot);
      // Điểm nhấn nhận diện Cung Thủ Hỏa Long (vòng lửa sau lưng nếu dùng fallback từ knight)
      if (classId === 'pyro_archer' && rig.rigKey !== 'archer') {
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.55, 0.055, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })
        );
        halo.position.set(0, 1.75, -0.38);
        unit.modelHolder.add(halo);
      }
    }

    unit.spritePivot.visible = false;
    unit.stunGroup.position.y = 3.05;
    unit.nameplate.position.y = 3.55;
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
      const h = Math.max(260, this.containerEl.clientHeight || 480);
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
      this.spawnShockwave3D(this.local.x, this.local.z, 0x38bdf8, 2.6, 0.34);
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
      this.callbacks.onRangeHint?.('⚡ Tiến lại gần Ma Vương hơn để đâm thương!');
      return;
    }
    this.local.attackAnimLeft = 0.48;
    this.localUnit?.mixamo?.anim?.playOneShot('attack', { timeScale: 1.35, fadeSec: 0.09 });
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
        this.spawnShockwave3D(entry.unit.root.position.x, entry.unit.root.position.z, 0x38bdf8, 2.4, 0.34);
      } else {
        this.spawnDashAfterimage(entry.unit.root.position.x, entry.unit.root.position.z, entry.unit.classId, entry.unit.facingSign);
      }
    }
  }

  // ===== 3D COMBAT VFX & PROJECTILES =====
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
      }
    }

    this.bossState.hitFlashLeft = 0.24;
    // Khi bị đánh, thi thoảng Boss vung vuốt đáp trả để trông sống động (chặn spam bằng cooldown 4.2s)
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
      BOSS_POS.x + (Math.random() - 0.5) * 5.2,
      4.8 + Math.random() * 4.2,
      BOSS_POS.z + 2.0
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
        this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xfde047, 12.5, 0.65);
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
        this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xf97316, 13.5, 0.75);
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
        this.spawnShockwave3D(this.local.x, this.local.z, 0x34d399, 5.5, 0.85);
        for (const rem of this.remotePlayers.values()) {
          this.spawnShockwave3D(rem.unit.root.position.x, rem.unit.root.position.z, 0x34d399, 5.5, 0.85);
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

  spawnShockwave3D(x, z, color = 0xf97316, maxRadius = 8, dur = 0.55) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.2, 32),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.15, z);
    this.scene.add(mesh);
    this.activeVfx.push({ kind: 'shockwave', mesh, age: 0, dur, maxRadius });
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
    this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xfde047, 18, 0.9);
    this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xf97316, 14, 0.7);

    if (this.boss?.mixamo?.anim) {
      this.bossState.isDying = true;
      this.bossState.deathCollapseProgress = 0;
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
      emissiveIntensity: 0.65,
      metalness: 0.7,
      roughness: 0.3,
    });
    for (let i = -1; i <= 1; i++) {
      const chest = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.1), chestMat);
      chest.position.set(BOSS_POS.x + i * 2.8, 0.65, BOSS_POS.z + 2.5 + Math.abs(i) * 0.8);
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

  // ===== 3D TELEGRAPHED BOSS AOE =====
  startBossAoe(aoe) {
    if (this.disposed || !aoe) return;
    this.clearActiveAoes();
    this.bossState.telegraphActive = true;
    this.boss.chargeOrb.visible = true;
    // Boss gầm lên tụ năng lượng trước khi giáng AoE!
    this.boss?.mixamo?.anim?.playOneShot('roar', { timeScale: 1.1, fadeSec: 0.15 });

    const group = new THREE.Group();
    const fillMeshes = [];

    if (aoe.type === 'meteor_rain') {
      for (const c of aoe.circles || []) {
        const outer = new THREE.Mesh(
          new THREE.RingGeometry(c.radius - 0.25, c.radius, 32),
          new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
        );
        outer.rotation.x = -Math.PI / 2;
        outer.position.set(c.x, 0.1, c.z);
        group.add(outer);

        const fill = new THREE.Mesh(
          new THREE.CircleGeometry(c.radius, 32),
          new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.38 })
        );
        fill.rotation.x = -Math.PI / 2;
        fill.position.set(c.x, 0.08, c.z);
        fill.scale.set(0.05, 0.05, 1);
        group.add(fill);
        fillMeshes.push(fill);
      }
    } else if (aoe.type === 'heat_wave' && aoe.ring) {
      const r = aoe.ring;
      const outer = new THREE.Mesh(
        new THREE.RingGeometry(r.outerRadius - 0.35, r.outerRadius, 48),
        new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
      );
      outer.rotation.x = -Math.PI / 2;
      outer.position.set(r.x, 0.11, r.z);
      group.add(outer);

      const fill = new THREE.Mesh(
        new THREE.RingGeometry(r.innerRadius, r.outerRadius, 48),
        new THREE.MeshBasicMaterial({ color: 0xea580c, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
      );
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(r.x, 0.09, r.z);
      fill.scale.set(0.15, 0.15, 1);
      group.add(fill);
      fillMeshes.push(fill);
    } else if (aoe.type === 'inferno_nova') {
      const dangerFloor = new THREE.Mesh(
        new THREE.CircleGeometry(ARENA_RADIUS - 0.2, 48),
        new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.34 })
      );
      dangerFloor.rotation.x = -Math.PI / 2;
      dangerFloor.position.set(0, 0.07, 0);
      group.add(dangerFloor);
      fillMeshes.push(dangerFloor);

      for (const s of aoe.safeZones || []) {
        const safeDisk = new THREE.Mesh(
          new THREE.CircleGeometry(s.radius, 32),
          new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.65 })
        );
        safeDisk.rotation.x = -Math.PI / 2;
        safeDisk.position.set(s.x, 0.14, s.z);
        group.add(safeDisk);

        const safePillar = new THREE.Mesh(
          new THREE.CylinderGeometry(s.radius, s.radius, 5.5, 24, 1, true),
          new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide, transparent: true, opacity: 0.28 })
        );
        safePillar.position.set(s.x, 2.75, s.z);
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
    // Boss nhảy đập đất (boss_smash.fbx) đúng khoảnh khắc nổ AoE!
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
        this.spawnShockwave3D(c.x, c.z, 0xef4444, c.radius * 1.45, 0.55);
      }
    } else if (aoe.type === 'heat_wave' && aoe.ring) {
      this.spawnShockwave3D(aoe.ring.x, aoe.ring.z, 0xf97316, aoe.ring.outerRadius, 0.65);
    } else if (aoe.type === 'inferno_nova') {
      this.spawnShockwave3D(0, 0, 0xef4444, ARENA_RADIUS, 0.75);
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
    this.disposeTempObject(item.group);
  }

  clearActiveAoes() {
    for (const item of this.activeAoeMeshes) {
      this.scene.remove(item.group);
      this.disposeTempObject(item.group);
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
    if (this.lavaTex) {
      this.lavaTex.offset.y += dt * 0.04;
      this.lavaTex.offset.x += dt * 0.015;
    }
    for (const f of this.torchFlames || []) {
      f.mesh.scale.y = 0.85 + Math.sin(elapsed * 9 + f.phase) * 0.22;
      f.mesh.scale.x = 0.92 + Math.cos(elapsed * 7 + f.phase) * 0.1;
    }
    if (this.embers) {
      const posAttr = this.embers.geometry.attributes.position;
      for (let i = 0; i < this.emberSpeeds.length; i++) {
        let y = posAttr.getY(i) + this.emberSpeeds[i] * dt;
        if (y > 17) y = 0.2;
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
      if (Math.random() < 0.35) {
        if (this.localUnit?.mixamo) {
          this.spawnShockwave3D(this.local.x, this.local.z, 0x38bdf8, 1.4, 0.24);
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

    if (this.localUnit) {
      this.localUnit.root.position.set(this.local.x, 0, this.local.z);
      this.localUnit.facingSign = this.local.facingSign;
      if (this.localUnit.mixamo) {
        this.animateUnitMixamo(this.localUnit, moveState, this.local.rotY, this.local.attackAnimLeft, dt, elapsed);
      } else {
        this.animateUnitHD2D(this.localUnit, moveState, this.local.attackAnimLeft, dt, elapsed);
      }
      this.localUnit.buffRing.visible = this.bossState.isServerBuffed;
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
      if (entry.unit.mixamo) {
        this.animateUnitMixamo(entry.unit, st, entry.targetRotY, entry.attackAnimLeft, dt, elapsed);
      } else {
        this.animateUnitHD2D(entry.unit, st, entry.attackAnimLeft, dt, elapsed);
      }
      entry.unit.buffRing.visible = this.bossState.isServerBuffed;
      entry.unit.stunGroup.visible = entry.stunTimeLeft > 0;
      if (entry.stunTimeLeft > 0) entry.unit.stunGroup.rotation.y += dt * 5;
    }

    // Boss HD-2D Animation
    this.updateBossAnimation(dt, elapsed);

    // AoE Telegraph 3D updates
    const aliveAoes = [];
    for (const item of this.activeAoeMeshes) {
      const progress = Math.min(1, (nowMs - item.startMs) / item.durMs);
      for (const m of item.fillMeshes) {
        if (item.aoe.type === 'inferno_nova') {
          m.material.opacity = 0.22 + progress * 0.36;
        } else {
          const s = 0.08 + progress * 0.92;
          m.scale.set(s, s, 1);
          m.material.opacity = 0.26 + progress * 0.44;
        }
      }
      if (progress >= 1 && !item.detonated) {
        this.detonateBossAoe(item);
      } else if (!item.detonated) {
        aliveAoes.push(item);
      }
    }
    this.activeAoeMeshes = aliveAoes;

    // 3D Projectiles & Shockwaves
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
        this.spawnShockwave3D(p.end.x, p.end.z, p.color, p.isUlt ? 5.5 : 2.8, 0.34);
        this.scene.remove(p.mesh);
        this.disposeTempObject(p.mesh);
      } else {
        keepProj.push(p);
      }
    }
    this.activeProjectiles = keepProj;

    const keepVfx = [];
    for (const v of this.activeVfx) {
      v.age += dt;
      const t = Math.min(1, v.age / v.dur);
      if (v.kind === 'shockwave') {
        const s = 1 + t * v.maxRadius;
        v.mesh.scale.set(s, s, 1);
        v.mesh.material.opacity = (1 - t) * 0.9;
      } else if (v.kind === 'fade_ghost') {
        v.mesh.material.opacity = (1 - t) * 0.5;
      }
      if (t >= 1) {
        this.scene.remove(v.mesh);
        this.disposeTempObject(v.mesh, v.kind === 'fade_ghost');
      } else {
        keepVfx.push(v);
      }
    }
    this.activeVfx = keepVfx;

    for (const c of this.bossChests) {
      c.rotation.y += dt * 1.4;
      c.position.y = 0.7 + Math.abs(Math.sin(elapsed * 3.5)) * 0.35;
    }

    // Camera bám mượt nhân vật & Boss
    const camGoalX = this.local.x * 0.52;
    const camGoalZ = Math.max(13, this.local.z + 16);
    const camGoalY = 16.0;
    this.camera.position.x += (camGoalX - this.camera.position.x) * Math.min(1, dt * 5);
    this.camera.position.y += (camGoalY - this.camera.position.y) * Math.min(1, dt * 5);
    this.camera.position.z += (camGoalZ - this.camera.position.z) * Math.min(1, dt * 5);

    const lookGoalX = this.local.x * 0.3;
    const lookGoalZ = (this.local.z + BOSS_POS.z) * 0.42;
    this.cameraTarget.x += (lookGoalX - this.cameraTarget.x) * Math.min(1, dt * 6);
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

    // ===== NHÁNH 1: BOSS 3D MIXAMO CÓ XƯƠNG =====
    if (this.boss.mixamo) {
      const { anim, materials } = this.boss.mixamo;
      const holder = this.boss.modelHolder;

      anim.update(dt);

      // Xử lý hoạt ảnh chết / gục xuống dung nham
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
        this.bossGlowLight.intensity = (1 - p) * 4.0;
        return;
      }

      // Màu phát sáng dung nham động theo trạng thái (trúng đòn / gồng chiêu / vỡ giáp / bình thường)
      let targetEmissive = 0.48 + Math.sin(elapsed * 3.2) * 0.1;
      let emissiveHex = 0xff3b00;
      if (this.bossState.hitFlashLeft > 0) {
        targetEmissive = 1.65;
        emissiveHex = 0xffa94d;
      } else if (this.bossState.telegraphActive) {
        targetEmissive = 1.15 + Math.sin(elapsed * 14) * 0.25;
        emissiveHex = 0xff6a00;
      } else if (this.bossState.isBroken) {
        targetEmissive = 0.16;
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
        this.boss.staggerRing.rotation.z += dt * 2.6;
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
        (this.bossState.telegraphActive ? 7.2 : 4.6) + Math.sin(elapsed * 4.5) * 0.95;
      return;
    }

    // ===== NHÁNH 2: DỰ PHÒNG HD-2D (KHI ĐANG TẢI HOẶC THIẾU .FBX) =====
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
      this.boss.staggerRing.rotation.z += dt * 2.6;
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

    this.bossGlowLight.intensity = 3.8 + Math.sin(elapsed * 4.5) * 0.95;
  }

  /**
   * Diễn hoạt nhân vật 3D Mixamo (+ xe pháo đá 3D cho Catapult) mượt 60FPS với crossFadeTo 0.15s.
   */
  animateUnitMixamo(unit, state, targetRotY, attackAnimLeft, dt, _elapsed) {
    const { anim, modelRoot, materials } = unit.mixamo;
    const holder = unit.modelHolder;

    // Xoay hướng nhân vật mượt 360 độ theo hướng di chuyển / hướng Boss
    unit.currentRotY = lerpAngle(unit.currentRotY ?? Math.PI, targetRotY ?? Math.PI, Math.min(1, dt * 14));
    holder.rotation.y = unit.currentRotY;

    // Cập nhật trạng thái chạy/đứng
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

    // Tinh chỉnh phát sáng nhẹ khi tung đòn hoặc tối lại khi bị choáng
    for (const m of materials) {
      const baseInt = m.userData?.baseEmissiveIntensity ?? 0.1;
      if (state === 'stun') {
        m.emissiveIntensity = 0.02;
      } else if (attackAnimLeft > 0) {
        m.emissiveIntensity = Math.min(0.85, baseInt + 0.4);
      } else {
        m.emissiveIntensity = baseInt;
      }
    }

    // Hoạt ảnh riêng cho Xe Pháo Đá 3D (quay 4 bánh + bật cần ném đá)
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

    // Billboard hướng mượt về camera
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
      // KHÔNG dispose geometry/texture dùng chung của bản clone Mixamo đang lưu trong rigCache!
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
    if (tex === this.shadowTex || tex === this.lavaTex) return true;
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

    // Dừng toàn bộ AnimationMixer của Boss & tất cả người chơi trước khi dọn scene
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
    this.shadowTex?.dispose();
    this.lavaTex?.dispose();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement?.remove();
      this.renderer = null;
    }
    this.remotePlayers.clear();
  }
}
