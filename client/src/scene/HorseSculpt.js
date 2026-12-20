import * as THREE from 'three';

// ================= SHARED CACHED GEOMETRIES =================
let cachedHorseBodyGeo = null;
let cachedManeGeo = null;
let cachedPedestalGeo = null;
let cachedBaguaTex = null;
let cachedLavaTex = null;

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
 * Điêu khắc Tượng Chiến Mã 3D chuẩn Cờ Vua cao cấp cho từng phe trong 4 Thế Giới.
 */
export function createFactionHorse(factionId) {
  const root = new THREE.Group();
  root.name = `sculpt_horse_${factionId}`;

  const bodyGeo = getHorseBodyGeometry();
  const maneGeo = getManeGeometry();
  const pedestalGeo = getPedestalGeometry();

  // Cấu hình vật liệu PBR cao cấp cho 4 phe chiến mã (Bạch Ngọc-Vàng / Hắc Kim-Lửa / Bạc Chrome-LED / Thạch Anh Tím)
  const styles = {
    tutien: {
      body: new THREE.MeshStandardMaterial({
        color: 0xf4faf7,
        emissive: 0x10b981,
        emissiveIntensity: 0.06,
        roughness: 0.25,
        metalness: 0.2,
      }),
      pedestal: new THREE.MeshStandardMaterial({
        color: 0xe6be63,
        roughness: 0.26,
        metalness: 0.82,
      }),
      mane: new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x0d9488,
        emissiveIntensity: 0.22,
        roughness: 0.26,
        metalness: 0.25,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: 0xf0c96d,
        emissive: 0x92400e,
        emissiveIntensity: 0.12,
        roughness: 0.24,
        metalness: 0.85,
      }),
      eye: new THREE.MeshStandardMaterial({
        color: 0xecfdf5,
        emissive: 0x34d399,
        emissiveIntensity: 1.35,
        roughness: 0.12,
      }),
    },
    suthi: {
      body: new THREE.MeshStandardMaterial({
        color: 0x221b19,
        emissive: 0x4a1208,
        emissiveIntensity: 0.14,
        roughness: 0.34,
        metalness: 0.6,
      }),
      pedestal: new THREE.MeshStandardMaterial({
        color: 0x2c201c,
        roughness: 0.42,
        metalness: 0.65,
      }),
      mane: new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.72,
        roughness: 0.34,
        metalness: 0.18,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: 0xeab308,
        emissive: 0xb45309,
        emissiveIntensity: 0.22,
        roughness: 0.26,
        metalness: 0.82,
      }),
      eye: new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xff4500,
        emissiveIntensity: 1.5,
        roughness: 0.1,
      }),
    },
    robot: {
      body: new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.08,
        roughness: 0.22,
        metalness: 0.75,
      }),
      pedestal: new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.26,
        metalness: 0.82,
      }),
      mane: new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.55,
        roughness: 0.22,
        metalness: 0.6,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.22,
        metalness: 0.88,
      }),
      eye: new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.55,
        roughness: 0.1,
      }),
    },
    vutru: {
      body: new THREE.MeshStandardMaterial({
        color: 0x6d28d9,
        emissive: 0x581c87,
        emissiveIntensity: 0.16,
        roughness: 0.2,
        metalness: 0.35,
      }),
      pedestal: new THREE.MeshStandardMaterial({
        color: 0x221542,
        roughness: 0.28,
        metalness: 0.62,
      }),
      mane: new THREE.MeshStandardMaterial({
        color: 0xe879f9,
        emissive: 0xa21caf,
        emissiveIntensity: 0.52,
        roughness: 0.24,
        metalness: 0.32,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: 0xf0c96d,
        emissive: 0x854d0e,
        emissiveIntensity: 0.16,
        roughness: 0.24,
        metalness: 0.84,
      }),
      eye: new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf472b6,
        emissiveIntensity: 1.45,
        roughness: 0.1,
      }),
    },
  };

  const mat = styles[factionId] || styles.tutien;

  // 1. Bệ đế nhiều tầng (LatheGeometry) + vòng viền kim loại nổi
  const pedestal = new THREE.Mesh(pedestalGeo, mat.pedestal);
  root.add(pedestal);

  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.024, 10, 28), mat.accent);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.position.y = 0.145;
  root.add(collarRing);

  // 2. Thân tượng Chiến Mã bo cạnh (ExtrudeGeometry) + Bờm nổi
  const bodyMesh = new THREE.Mesh(bodyGeo, mat.body);
  root.add(bodyMesh);

  const maneMesh = new THREE.Mesh(maneGeo, mat.mane);
  root.add(maneMesh);

  // 3. Đôi mắt phát sáng sắc nét ở 2 bên đầu
  const eyeGeo = new THREE.SphereGeometry(0.032, 10, 8);
  const eyeL = new THREE.Mesh(eyeGeo, mat.eye);
  eyeL.position.set(-0.145, 1.07, 0.24);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.145;
  root.add(eyeL, eyeR);

  // 4. Giáp mũi (Chamfron) mảnh dọc sống mũi
  const chamfron = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.27), mat.accent);
  chamfron.position.set(0, 1.04, 0.34);
  chamfron.rotation.x = 0.44;
  root.add(chamfron);

  // 5. Phụ kiện điêu khắc đặc trưng từng phe
  if (factionId === 'tutien') {
    // Giáp cổ vàng đồng uốn quanh cổ ngựa
    const neckCollar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.042, 8, 20), mat.accent);
    neckCollar.rotation.x = Math.PI / 2 + 0.18;
    neckCollar.position.set(0, 0.46, 0.04);
    root.add(neckCollar);

    // Vòng Bát Quái phát sáng xoay chậm sát mặt đế
    const baguaDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 1.18),
      new THREE.MeshBasicMaterial({
        map: getBaguaTexture(),
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    baguaDisc.name = 'anim_bagua_ring';
    baguaDisc.rotation.x = -Math.PI / 2;
    baguaDisc.position.y = 0.022;
    root.add(baguaDisc);

    // 2 thanh phi kiếm mini lơ lửng xoay quanh thân
    const swordOrbit = new THREE.Group();
    swordOrbit.name = 'anim_orbit_swords';
    swordOrbit.position.y = 0.72;

    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xa7f3d0,
      emissive: 0x10b981,
      emissiveIntensity: 1.1,
      roughness: 0.15,
      metalness: 0.7,
    });

    for (let i = 0; i < 2; i++) {
      const sword = createMiniSpiritSword(bladeMat, mat.accent);
      const angle = i * Math.PI;
      sword.position.set(Math.cos(angle) * 0.42, 0.06 * (i === 0 ? 1 : -1), Math.sin(angle) * 0.42);
      sword.rotation.set(0.18, -angle, 0.25);
      swordOrbit.add(sword);
    }
    root.add(swordOrbit);
  } else if (factionId === 'suthi') {
    // Giáp vai đồng có gai 2 bên
    const spikeGeo = new THREE.ConeGeometry(0.045, 0.18, 6);
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat.accent);
      pauldron.scale.set(0.65, 0.95, 1.25);
      pauldron.position.set(side * 0.22, 0.52, 0.05);
      root.add(pauldron);

      const spikeA = new THREE.Mesh(spikeGeo, mat.accent);
      spikeA.position.set(side * 0.31, 0.59, 0.08);
      spikeA.rotation.z = -side * 0.95;
      root.add(spikeA);

      const spikeB = new THREE.Mesh(spikeGeo, mat.mane);
      spikeB.scale.setScalar(0.8);
      spikeB.position.set(side * 0.28, 0.47, -0.02);
      spikeB.rotation.z = -side * 1.15;
      root.add(spikeB);

      // Cặp sừng Chiến Thần
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.26, 7), mat.accent);
      horn.position.set(side * 0.14, 1.32, 0.18);
      horn.rotation.set(0.28, 0, -side * 0.52);
      root.add(horn);
    }

    // Vòng rạn dung nham đỏ rực dưới đế
    const lavaRing = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 1.18),
      new THREE.MeshBasicMaterial({
        map: getLavaCrackTexture(),
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    lavaRing.name = 'anim_lava_ring';
    lavaRing.rotation.x = -Math.PI / 2;
    lavaRing.position.y = 0.02;
    root.add(lavaRing);
  } else if (factionId === 'robot') {
    // Kính LED visor xanh cyan phát sáng ngang mắt + khe LED dọc cổ
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.16), mat.eye);
    visor.position.set(0, 1.07, 0.29);
    root.add(visor);

    const purpleLedMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0xa855f7,
      emissiveIntensity: 1.4,
      roughness: 0.12,
    });

    for (let i = 0; i < 3; i++) {
      const neckLed = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.032, 0.05), i === 1 ? purpleLedMat : mat.eye);
      neckLed.position.set(0, 0.56 + i * 0.13, 0.16 - i * 0.02);
      root.add(neckLed);
    }

    // 2 tấm khiên năng lượng hologram mảnh 2 bên hông
    const shieldGroup = new THREE.Group();
    shieldGroup.name = 'anim_energy_shields';
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.42,
      roughness: 0.22,
      metalness: 0.3,
      side: THREE.DoubleSide,
    });

    for (const side of [-1, 1]) {
      const shield = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.42, 0.52), shieldMat);
      shield.position.set(side * 0.34, 0.62, 0.02);
      shield.rotation.y = side * 0.22;
      shield.rotation.z = -side * 0.16;
      shieldGroup.add(shield);
    }
    root.add(shieldGroup);
  } else if (factionId === 'vutru') {
    // 2 vòng quỹ đạo thiên văn mảnh nghiêng chéo xoay quanh thân
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.018, 8, 36), mat.accent);
    ringA.name = 'anim_orbit_ring_a';
    ringA.position.set(0, 0.78, 0.02);
    ringA.rotation.set(Math.PI * 0.34, 0.3, 0.25);
    root.add(ringA);

    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.015, 8, 32), mat.mane);
    ringB.name = 'anim_orbit_ring_b';
    ringB.position.set(0, 0.84, 0.02);
    ringB.rotation.set(-Math.PI * 0.3, -0.45, 0.4);
    root.add(ringB);

    // Các hạt sao lấp lánh quay quanh thân
    const starGroup = new THREE.Group();
    starGroup.name = 'anim_star_motes';
    starGroup.position.set(0, 0.8, 0.02);
    const starGeo = new THREE.OctahedronGeometry(0.036, 0);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 0.44 + (i % 2) * 0.07;
      const mote = new THREE.Mesh(starGeo, i % 2 === 0 ? mat.accent : mat.eye);
      mote.position.set(Math.cos(a) * r, Math.sin(a * 2) * 0.22, Math.sin(a) * r);
      starGroup.add(mote);
    }
    root.add(starGroup);
  }

  return root;
}
