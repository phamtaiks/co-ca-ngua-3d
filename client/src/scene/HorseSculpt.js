import * as THREE from 'three';

// ================= SHARED CACHED GEOMETRIES & HD-2D TEXTURES =================
const horseTexLoader = new THREE.TextureLoader();
const cachedHorseCutoutTextures = new Map();
let cachedContactShadowTex = null;
let cachedHorseBodyGeo = null;
let cachedManeGeo = null;
let cachedPedestalGeo = null;
let cachedBaguaTex = null;
let cachedLavaTex = null;

function getHorseCutoutTexture(factionId) {
  const key = ['tutien', 'suthi', 'robot', 'vutru'].includes(factionId) ? factionId : 'tutien';
  if (!cachedHorseCutoutTextures.has(key)) {
    const tex = horseTexLoader.load(`/textures/board/horse_${key}_cutout.png`);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    cachedHorseCutoutTextures.set(key, tex);
  }
  return cachedHorseCutoutTextures.get(key);
}

function getContactShadowTexture() {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedContactShadowTex = tex;
  return tex;
}

/**
 * Tạo hình khối Chiến Mã kiểu Quân Mã Cờ Vua 3D bằng ExtrudeGeometry (bevel mượt).
 * Hướng mặt ngựa sau khi xoay sẽ quay về +Z (khớp Math.atan2(dx, dz) của PieceManager).
 */
function getHorseBodyGeometry() {
  if (cachedHorseBodyGeo) return cachedHorseBodyGeo;

  const shape = new THREE.Shape();
  // Khởi đầu từ đáy ngực (+X là phía trước trước khi xoay sang +Z)
  shape.moveTo(0.24, 0.28);
  // Ngực ưỡn mạnh mẽ hướng lên cổ trước
  shape.bezierCurveTo(0.32, 0.44, 0.22, 0.62, 0.17, 0.78);
  // Dưới hàm nối ra mõm ngựa sắc nét
  shape.bezierCurveTo(0.23, 0.84, 0.34, 0.80, 0.44, 0.81);
  // Đầu mõm & mũi
  shape.quadraticCurveTo(0.50, 0.86, 0.47, 0.95);
  // Sống mũi uốn nhẹ lên trán
  shape.bezierCurveTo(0.39, 1.03, 0.30, 1.12, 0.21, 1.21);
  // Đôi tai vểnh sắc sảo
  shape.lineTo(0.18, 1.39);
  shape.lineTo(0.08, 1.25);
  // Đỉnh bờm gáy uy nghi cong ra sau lưng
  shape.bezierCurveTo(-0.08, 1.24, -0.22, 1.06, -0.27, 0.82);
  shape.bezierCurveTo(-0.31, 0.60, -0.26, 0.40, -0.22, 0.28);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.085,
    bevelSize: 0.055,
    bevelSegments: 4,
    curveSegments: 16,
  });

  // Đưa tâm độ dày về z=0 rồi xoay -90 độ quanh Y để mũi ngựa (+X) hướng về +Z
  geo.translate(0, 0, -0.11);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  cachedHorseBodyGeo = geo;
  return geo;
}

/**
 * Khối bờm chiến xếp lớp sau gáy (ExtrudeGeometry riêng để tô màu phát sáng/bờm lửa).
 */
function getManeGeometry() {
  if (cachedManeGeo) return cachedManeGeo;

  const shape = new THREE.Shape();
  shape.moveTo(0.06, 1.23);
  shape.bezierCurveTo(-0.08, 1.30, -0.22, 1.16, -0.32, 0.96);
  shape.lineTo(-0.26, 0.88);
  shape.lineTo(-0.36, 0.74);
  shape.lineTo(-0.27, 0.64);
  shape.lineTo(-0.34, 0.48);
  shape.lineTo(-0.20, 0.34);
  shape.bezierCurveTo(-0.23, 0.62, -0.18, 0.94, 0.06, 1.23);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 12,
  });

  geo.translate(0, 0, -0.05);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  cachedManeGeo = geo;
  return geo;
}

/**
 * Bệ đế tròn nhiều tầng chế tác bằng LatheGeometry (đáy chạm y = 0).
 */
function getPedestalGeometry() {
  if (cachedPedestalGeo) return cachedPedestalGeo;

  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.46, 0.0),
    new THREE.Vector2(0.46, 0.045),
    new THREE.Vector2(0.41, 0.075),
    new THREE.Vector2(0.38, 0.115),
    new THREE.Vector2(0.41, 0.145),
    new THREE.Vector2(0.34, 0.195),
    new THREE.Vector2(0.30, 0.245),
    new THREE.Vector2(0.33, 0.275),
    new THREE.Vector2(0.27, 0.305),
    new THREE.Vector2(0.0, 0.305),
  ];

  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  cachedPedestalGeo = geo;
  return geo;
}

function getBaguaTexture() {
  if (cachedBaguaTex) return cachedBaguaTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Vòng sáng xanh ngọc ngoài & trong
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.stroke();

  // 8 quẻ Bát Quái đơn giản sắc nét
  ctx.strokeStyle = '#6ee7b7';
  ctx.lineWidth = 5;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    for (let bar = 0; bar < 3; bar++) {
      const y = -94 - bar * 7;
      if ((i + bar) % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(-14, y);
        ctx.lineTo(14, y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(-14, y);
        ctx.lineTo(-3, y);
        ctx.moveTo(3, y);
        ctx.lineTo(14, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedBaguaTex = tex;
  return tex;
}

function getLavaCrackTexture() {
  if (cachedLavaTex) return cachedLavaTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(cx, cy, 70, cx, cy, 124);
  grad.addColorStop(0, 'rgba(255, 100, 20, 0)');
  grad.addColorStop(0.62, 'rgba(255, 80, 0, 0.85)');
  grad.addColorStop(0.84, 'rgba(254, 240, 138, 0.95)');
  grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 124, 0, Math.PI * 2);
  ctx.fill();

  // Tia rạn dung nham tỏa ra xung quanh đế
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 4;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 76, cy + Math.sin(a) * 76);
    ctx.lineTo(cx + Math.cos(a + 0.14) * 102, cy + Math.sin(a + 0.14) * 102);
    ctx.lineTo(cx + Math.cos(a - 0.06) * 120, cy + Math.sin(a - 0.06) * 120);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedLavaTex = tex;
  return tex;
}

/**
 * Tạo thanh phi kiếm mini sắc nét cho phe Tu Tiên.
 */
function createMiniSpiritSword(bladeMat, hiltMat) {
  const sword = new THREE.Group();

  const blade = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), bladeMat);
  blade.scale.set(0.28, 3.1, 0.18);
  blade.position.y = 0.14;
  sword.add(blade);

  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.03), hiltMat);
  guard.position.y = -0.05;
  sword.add(guard);

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 6), hiltMat);
  grip.position.y = -0.11;
  sword.add(grip);

  return sword;
}

/**
 * Gắn vùng chạm vô hình rộng rãi cho Mobile & Desktop Raycaster.
 * (Dùng opacity = 0 thay vì visible = false để Three.js Raycaster luôn bắt trúng!)
 */
export function attachTouchHitbox(pieceGroup, pieceId = null) {
  const hitbox = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.72, 1.85, 12),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  hitbox.name = 'touch_hitbox';
  hitbox.position.y = 0.92;
  hitbox.castShadow = false;
  hitbox.receiveShadow = false;
  hitbox.userData.isHitbox = true;
  if (pieceId) hitbox.userData.pieceId = pieceId;
  pieceGroup.add(hitbox);
  return hitbox;
}

/**
 * Tượng Chiến Mã HD-2D AAA đứng trên bệ đế tròn 3D mạ kim loại & vòng linh khí theo 4 thế giới:
 * - Giữ nguyên sắc độ, ánh kim, bờm lửa / giáp ngọc / LED robot / tinh vân y hệt bản họa phẩm AAA.
 * - Luôn xoay mượt về phía Camera trong PieceManager.update() và hỗ trợ đổi hướng trái/phải khi di chuyển.
 * - Nếu người dùng bổ sung file .glb thật trong client/public/models/horse_<id>.glb, assetLoader sẽ tự ưu tiên .glb!
 */
export function createFactionHorse(factionId) {
  const root = new THREE.Group();
  root.name = `sculpt_horse_${factionId}`;

  const pedestalStyles = {
    tutien: { base: 0x0f3d36, rim: 0xe6be63, glow: 0x34d399 },
    suthi: { base: 0x261511, rim: 0xd97706, glow: 0xf97316 },
    robot: { base: 0x0f253a, rim: 0x38bdf8, glow: 0x22d3ee },
    vutru: { base: 0x241046, rim: 0xd9a84e, glow: 0xc084fc },
  };
  const ps = pedestalStyles[factionId] || pedestalStyles.tutien;

  // 1. Bóng tiếp đất mềm mại ngay dưới chân tượng
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 1.12),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.008;
  shadowDisc.userData.noShadow = true;
  root.add(shadowDisc);

  // 2. Bệ đế 3D tròn chạm kim loại giúp quân cờ bám chặt mặt bàn & đổ bóng thật
  const baseDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.46, 0.075, 24),
    new THREE.MeshStandardMaterial({
      color: ps.base,
      roughness: 0.36,
      metalness: 0.52,
    })
  );
  baseDisc.position.y = 0.038;
  root.add(baseDisc);

  const rimRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.43, 0.024, 8, 28),
    new THREE.MeshStandardMaterial({
      color: ps.rim,
      emissive: new THREE.Color(ps.glow),
      emissiveIntensity: 0.22,
      roughness: 0.28,
      metalness: 0.8,
    })
  );
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.068;
  root.add(rimRing);

  // 3. Vòng ấn chú động mỏng dưới đế (giữ nét riêng 4 phe)
  if (factionId === 'tutien') {
    const baguaDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 1.16),
      new THREE.MeshBasicMaterial({
        map: getBaguaTexture(),
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    baguaDisc.name = 'anim_bagua_ring';
    baguaDisc.rotation.x = -Math.PI / 2;
    baguaDisc.position.y = 0.018;
    baguaDisc.userData.noShadow = true;
    root.add(baguaDisc);
  } else if (factionId === 'suthi') {
    const lavaRing = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 1.16),
      new THREE.MeshBasicMaterial({
        map: getLavaCrackTexture(),
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    lavaRing.name = 'anim_lava_ring';
    lavaRing.rotation.x = -Math.PI / 2;
    lavaRing.position.y = 0.018;
    lavaRing.userData.noShadow = true;
    root.add(lavaRing);
  }

  // 4. Tượng Chiến Mã HD-2D AAA (luôn xoay mượt về Camera, không bị méo phối cảnh)
  const billboardHolder = new THREE.Group();
  billboardHolder.name = 'hd2d_horse_billboard';
  billboardHolder.position.y = 0.06;

  const horseTex = getHorseCutoutTexture(factionId);
  const spritePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.48, 1.48),
    new THREE.MeshBasicMaterial({
      map: horseTex,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
    })
  );
  spritePlane.name = 'hd2d_horse_sprite';
  spritePlane.position.y = 0.72;
  spritePlane.userData.noShadow = true;
  billboardHolder.add(spritePlane);

  root.add(billboardHolder);
  return root;
}
