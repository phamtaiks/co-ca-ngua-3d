import * as THREE from 'three';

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

const DASH_DURATION_SEC = 0.45;
const DASH_COOLDOWN_SEC = 2.5;
const DASH_SPEED_MULT = 2.55;

function createObsidianFloorTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Nền đá hắc diện sẫm
  const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#2a1d1b');
  grad.addColorStop(0.65, '#191212');
  grad.addColorStop(0.95, '#110b0b');
  grad.addColorStop(1, '#f97316');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Vòng tròn đá cổ đại
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.25)';
  ctx.lineWidth = 3;
  for (const r of [90, 165, 232]) {
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Các vết nứt dung nham phát sáng tỏa ra từ tâm
  for (let i = 0; i < 16; i++) {
    const baseAng = (i / 16) * Math.PI * 2 + (i % 3) * 0.08;
    ctx.beginPath();
    let px = size / 2 + Math.cos(baseAng) * 28;
    let py = size / 2 + Math.sin(baseAng) * 28;
    ctx.moveTo(px, py);
    for (let seg = 1; seg <= 6; seg++) {
      const r = 28 + seg * 36;
      const jitter = (Math.sin(i * 11 + seg * 5) * 0.12);
      px = size / 2 + Math.cos(baseAng + jitter) * r;
      py = size / 2 + Math.sin(baseAng + jitter) * r;
      ctx.lineTo(px, py);
    }
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(249, 115, 22, 0.72)' : 'rgba(250, 204, 21, 0.52)';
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
  ctx.fillStyle = '#450a0a';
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

function createNameplateSprite(label, isSelf = false) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');

  ctx.fillStyle = isSelf ? 'rgba(120, 53, 15, 0.9)' : 'rgba(12, 10, 18, 0.82)';
  ctx.strokeStyle = isSelf ? '#fde047' : 'rgba(251, 146, 60, 0.72)';
  ctx.lineWidth = 4;
  const r = 14;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, r);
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
  sp.scale.set(3.8, 0.95, 1);
  return sp;
}

/**
 * Điêu khắc 3D Ma Vương Dung Nham có khớp đầu, cánh, 2 cánh tay cử động độc lập.
 */
function createMagmaBoss3D() {
  const root = new THREE.Group();
  root.position.copy(BOSS_POS);

  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x261a18,
    roughness: 0.78,
    metalness: 0.25,
  });
  const magmaMat = new THREE.MeshStandardMaterial({
    color: 0xff6b00,
    emissive: 0xff5500,
    emissiveIntensity: 1.7,
    roughness: 0.35,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 2.5,
  });
  const hornMat = new THREE.MeshStandardMaterial({
    color: 0x1a1210,
    roughness: 0.55,
    metalness: 0.4,
  });

  // Hào quang dung nham quanh chân Boss
  const basePool = new THREE.Mesh(
    new THREE.CircleGeometry(4.8, 32),
    new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.42 })
  );
  basePool.rotation.x = -Math.PI / 2;
  basePool.position.y = 0.05;
  root.add(basePool);

  // Vòng vàng xoay khi bị Vỡ Giáp (Stagger)
  const staggerRing = new THREE.Mesh(
    new THREE.RingGeometry(4.6, 5.4, 36),
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    })
  );
  staggerRing.rotation.x = -Math.PI / 2;
  staggerRing.position.y = 0.12;
  staggerRing.visible = false;
  root.add(staggerRing);

  // Thân chính có khớp gập khi Stagger
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Thân dưới & bụng dung nham
  const lowerTorso = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 3.0, 3.2, 8), obsidianMat);
  lowerTorso.position.y = 1.6;
  bodyPivot.add(lowerTorso);

  const upperTorso = new THREE.Mesh(new THREE.DodecahedronGeometry(2.85, 0), obsidianMat);
  upperTorso.scale.set(1.25, 1.05, 0.92);
  upperTorso.position.y = 4.2;
  bodyPivot.add(upperTorso);

  // Lõi dung nham ngực phát sáng
  const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(1.45, 0), magmaMat);
  coreMesh.position.set(0, 4.1, 1.75);
  coreMesh.scale.set(0.9, 1.35, 0.65);
  bodyPivot.add(coreMesh);

  // Vai gai giáp đá
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.3, 6), obsidianMat);
    pauldron.position.set(side * 3.3, 5.4, 0);
    pauldron.rotation.z = -side * 0.55;
    bodyPivot.add(pauldron);

    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.8, 5), magmaMat);
    spike.position.set(side * 3.9, 6.4, 0.1);
    spike.rotation.z = -side * 0.4;
    bodyPivot.add(spike);
  }

  // Đầu Ma Vương + Cặp sừng cong + Mắt & Miệng lửa
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 6.8, 0.6);
  bodyPivot.add(headGroup);

  const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 0), obsidianMat);
  skull.scale.set(0.95, 1.1, 1.05);
  headGroup.add(skull);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.25), eyeMat);
    eye.position.set(side * 0.45, 0.2, 1.15);
    eye.rotation.z = -side * 0.22;
    headGroup.add(eye);

    const hornBase = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.2, 6), hornMat);
    hornBase.position.set(side * 1.15, 1.0, -0.1);
    hornBase.rotation.z = -side * 0.85;
    headGroup.add(hornBase);

    const hornTip = new THREE.Mesh(new THREE.ConeGeometry(0.28, 2.1, 6), hornMat);
    hornTip.position.set(side * 1.85, 2.35, 0.15);
    hornTip.rotation.z = side * 0.2;
    headGroup.add(hornTip);
  }

  const maw = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.45, 0.35), magmaMat);
  maw.position.set(0, -0.45, 1.12);
  headGroup.add(maw);

  // Cặp Cánh Ác Quỷ có khớp vỗ
  const buildWing = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.8, 5.2, -1.6);
    const wingBone = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.32, 0.32), hornMat);
    wingBone.position.set(side * 2.5, 1.2, -0.5);
    wingBone.rotation.z = side * 0.42;
    pivot.add(wingBone);

    const wingMembrane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 3.8),
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0xea580c,
        emissiveIntensity: 0.75,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.86,
      })
    );
    wingMembrane.position.set(side * 2.9, 0.2, -0.7);
    wingMembrane.rotation.y = -side * 0.28;
    pivot.add(wingMembrane);
    return pivot;
  };
  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);
  bodyPivot.add(leftWing, rightWing);

  // 2 Cánh Tay Khổng Lồ tách khớp riêng để gồng chiêu & đập sàn
  const buildArm = (side) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 3.5, 4.9, 0.3);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 2.8, 7), obsidianMat);
    upperArm.position.set(side * 0.6, -1.2, 0.5);
    upperArm.rotation.z = side * 0.25;
    armPivot.add(upperArm);

    const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), obsidianMat);
    fist.position.set(side * 1.15, -2.7, 1.2);
    armPivot.add(fist);

    const lavaKnuckle = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 10), magmaMat);
    lavaKnuckle.position.set(side * 1.15, -2.7, 1.55);
    armPivot.add(lavaKnuckle);

    return armPivot;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  bodyPivot.add(leftArm, rightArm);

  // Quả cầu lửa tích tụ trên đầu khi gồng AoE
  const chargeOrb = new THREE.Mesh(
    new THREE.SphereGeometry(1.6, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.88 })
  );
  chargeOrb.position.set(0, 9.6, 1.2);
  chargeOrb.visible = false;
  bodyPivot.add(chargeOrb);

  return {
    root,
    bodyPivot,
    leftWing,
    rightWing,
    leftArm,
    rightArm,
    coreMesh,
    staggerRing,
    chargeOrb,
    obsidianMat,
    magmaMat,
  };
}

/**
 * Điêu khắc 3D cho 3 Binh Chủng người chơi: Kỵ Binh, Pháo Đá, Cung Thủ.
 */
function createUnit3D(classId, displayName = 'Chiến Binh', isSelf = false) {
  const root = new THREE.Group();
  const model = new THREE.Group();
  root.add(model);

  // Vòng tròn định vị dưới chân
  const footRing = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.32, 28),
    new THREE.MeshBasicMaterial({
      color: isSelf ? 0xfde047 : 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isSelf ? 0.92 : 0.65,
    })
  );
  footRing.rotation.x = -Math.PI / 2;
  footRing.position.y = 0.06;
  root.add(footRing);

  // Vòng hào quang Buff +20% Sát Thương (Cung Thủ)
  const buffRing = new THREE.Mesh(
    new THREE.RingGeometry(1.45, 1.82, 28),
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  buffRing.rotation.x = -Math.PI / 2;
  buffRing.position.y = 0.09;
  buffRing.visible = false;
  root.add(buffRing);

  // Sao quay trên đầu khi bị Choáng
  const stunGroup = new THREE.Group();
  stunGroup.position.y = 3.2;
  stunGroup.visible = false;
  const starMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), starMat);
    const a = (i / 3) * Math.PI * 2;
    st.position.set(Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85);
    stunGroup.add(st);
  }
  root.add(stunGroup);

  const animParts = { legs: [], wheels: [], armPivot: null, weapon: null };

  if (classId === 'catapult') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.35 });
    const fireMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xf97316,
      emissiveIntensity: 1.8,
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.42, 2.5), woodMat);
    chassis.position.y = 0.62;
    model.add(chassis);

    for (const side of [-0.75, 0.75]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.28), woodMat);
      post.position.set(side, 1.25, 0.2);
      model.add(post);
    }
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.25, 0.25), ironMat);
    crossbar.position.set(0, 1.82, 0.2);
    model.add(crossbar);

    // 4 bánh răng cơ khí xoay khi chạy
    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.24, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-1.02, -0.85],
      [1.02, -0.85],
      [-1.02, 0.85],
      [1.02, 0.85],
    ]) {
      const w = new THREE.Mesh(wheelGeo, ironMat);
      w.position.set(wx, 0.45, wz);
      model.add(w);
      animParts.wheels.push(w);
    }

    // Cần ném đá lửa có khớp bật mạnh
    const armPivot = new THREE.Group();
    armPivot.position.set(0, 0.95, 0.3);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 2.3), woodMat);
    beam.position.set(0, 0.65, -0.85);
    beam.rotation.x = 0.55;
    armPivot.add(beam);

    const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), fireMat);
    boulder.position.set(0, 1.35, -1.75);
    armPivot.add(boulder);
    model.add(armPivot);
    animParts.armPivot = armPivot;
  } else if (classId === 'pyro_archer') {
    const cloakMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 });
    const armorMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.75, roughness: 0.3 });
    const bowMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf97316,
      emissiveIntensity: 1.6,
    });

    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.95, 8), cloakMat);
    legs.position.y = 0.5;
    model.add(legs);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 1.0, 8), cloakMat);
    torso.position.y = 1.42;
    model.add(torso);

    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.28, 0.48), armorMat);
    shoulder.position.y = 1.8;
    model.add(shoulder);

    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.72, 8), cloakMat);
    hood.position.y = 2.28;
    model.add(hood);

    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.35, 0.12), cloakMat);
    cape.position.set(0, 1.25, -0.42);
    cape.rotation.x = 0.25;
    model.add(cape);

    // Đại cung rực lửa hướng về phía trước (+Z)
    const bowGroup = new THREE.Group();
    bowGroup.position.set(0.45, 1.52, 0.55);
    const bowArc = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 8, 18, Math.PI), bowMat);
    bowArc.rotation.y = Math.PI / 2;
    bowArc.rotation.z = -Math.PI / 2;
    bowGroup.add(bowArc);

    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.45, 6), bowMat);
    arrow.rotation.x = Math.PI / 2;
    arrow.position.z = 0.35;
    bowGroup.add(arrow);
    model.add(bowGroup);
    animParts.weapon = bowGroup;
  } else {
    // Kỵ Binh Thiết Giáp (cavalry): Chiến mã bọc giáp + Kỵ sĩ + Thương lửa
    const horseMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.26 });
    const capeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
    const lanceMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf97316,
      emissiveIntensity: 1.9,
    });

    const horseBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 2.05), horseMat);
    horseBody.position.y = 1.12;
    model.add(horseBody);

    const horseArmor = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.52, 0.85), steelMat);
    horseArmor.position.set(0, 1.25, 0.55);
    model.add(horseArmor);

    const horseNeck = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.95, 0.55), horseMat);
    horseNeck.position.set(0, 1.72, 0.95);
    horseNeck.rotation.x = 0.35;
    model.add(horseNeck);

    const horseHead = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.45, 0.75), steelMat);
    horseHead.position.set(0, 2.08, 1.28);
    model.add(horseHead);

    // 4 chân ngựa cử động phi nước đại
    const legGeo = new THREE.CylinderGeometry(0.12, 0.1, 0.9, 6);
    for (const [lx, lz] of [
      [-0.32, 0.75],
      [0.32, 0.75],
      [-0.32, -0.75],
      [0.32, -0.75],
    ]) {
      const leg = new THREE.Mesh(legGeo, horseMat);
      leg.position.set(lx, 0.45, lz);
      model.add(leg);
      animParts.legs.push(leg);
    }

    // Kỵ sĩ giáp bạc ngồi trên lưng ngựa
    const knightTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.92, 8), steelMat);
    knightTorso.position.set(0, 1.98, -0.05);
    model.add(knightTorso);

    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), steelMat);
    helm.position.set(0, 2.62, -0.02);
    model.add(helm);

    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.55, 6), capeMat);
    plume.position.set(0, 2.95, -0.18);
    plume.rotation.x = -0.6;
    model.add(plume);

    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.05, 0.1), capeMat);
    cape.position.set(0, 1.78, -0.58);
    cape.rotation.x = 0.45;
    model.add(cape);

    // Thương lửa rực sáng hướng về phía trước (+Z)
    const lance = new THREE.Mesh(new THREE.ConeGeometry(0.15, 3.2, 8), lanceMat);
    lance.rotation.x = Math.PI / 2;
    lance.position.set(0.55, 1.95, 1.55);
    model.add(lance);
    animParts.weapon = lance;
  }

  const nameplate = createNameplateSprite(displayName, isSelf);
  nameplate.position.set(0, classId === 'catapult' ? 2.95 : 3.55, 0);
  root.add(nameplate);

  return {
    root,
    model,
    footRing,
    buffRing,
    stunGroup,
    nameplate,
    animParts,
    classId,
  };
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

    // Trạng thái nhân vật cục bộ (Local Player)
    this.local = {
      x: 0,
      z: 10,
      rotY: Math.PI,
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
    };

    // Quản lý các đối tượng 3D động
    this.remotePlayers = new Map(); // playerId -> { unit, targetX, targetZ, targetRotY, state, attackAnimLeft, stunTimeLeft }
    this.activeProjectiles = [];
    this.activeVfx = [];
    this.activeAoeMeshes = [];
    this.bossChests = [];

    this.clock = new THREE.Clock();
    this.initThree();
    this.buildVolcanicArena();
    this.boss = createMagmaBoss3D();
    this.scene.add(this.boss.root);

    this.buildLocalUnit(this.myClassId);
    this.bindInputs();
    this.startLoop();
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.35 : 1.75));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.className = 'st-3d-canvas';
    this.containerEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x160605);
    this.scene.fog = new THREE.FogExp2(0x1b0705, 0.0155);

    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.2, 160);
    this.camera.position.set(0, 17, 25);
    this.cameraTarget = new THREE.Vector3(0, 1.8, -2);

    // Ánh sáng 3 điểm tông Hỏa Ngục sắc nét
    this.scene.add(new THREE.HemisphereLight(0xffb07c, 0x3b0b08, 1.05));

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.65);
    keyLight.position.set(16, 28, 18);
    this.scene.add(keyLight);

    this.bossGlowLight = new THREE.PointLight(0xff5500, 4.2, 34);
    this.bossGlowLight.position.set(0, 5.5, -8.5);
    this.scene.add(this.bossGlowLight);

    const rimLight = new THREE.PointLight(0xf97316, 2.2, 42);
    rimLight.position.set(-16, 8, 12);
    this.scene.add(rimLight);
  }

  buildVolcanicArena() {
    // 1. Sàn đá hắc diện tròn R=22 có vết nứt dung nham
    const floorTex = createObsidianFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.72,
      metalness: 0.18,
    });
    const floorMesh = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 1.2, 1.2, 48), floorMat);
    floorMesh.position.y = -0.6;
    this.scene.add(floorMesh);

    // Viền dung nham phát sáng rìa sàn
    const rimMesh = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS, 0.35, 10, 56),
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
      const px = Math.cos(ang) * (ARENA_RADIUS + 0.6);
      const pz = Math.sin(ang) * (ARENA_RADIUS + 0.6);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 4.2, 6), pillarMat);
      pillar.position.set(px, 2.0, pz);
      this.scene.add(pillar);

      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.55, 7), flameMat);
      flame.position.set(px, 4.75, pz);
      this.scene.add(flame);
      this.torchFlames.push({ mesh: flame, phase: i * 1.1 });
    }

    // 4. Hàng trăm hạt tàn lửa bay lên liên tục
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    const count = isMobile ? 90 : 180;
    const pos = new Float32Array(count * 3);
    this.emberSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 28;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 16;
      pos[i * 3 + 2] = Math.sin(a) * r;
      this.emberSpeeds[i] = 1.1 + Math.random() * 2.2;
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const emberMat = new THREE.PointsMaterial({
      color: 0xfb923c,
      size: 0.26,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.embers = new THREE.Points(emberGeo, emberMat);
    this.scene.add(this.embers);
  }

  buildLocalUnit(classId) {
    if (this.localUnit) {
      this.scene.remove(this.localUnit.root);
      this.disposeObject3D(this.localUnit.root);
    }
    this.myClassId = classId;
    this.localUnit = createUnit3D(classId, this.myDisplayName, true);
    this.localUnit.root.position.set(this.local.x, 0, this.local.z);
    this.localUnit.root.rotation.y = this.local.rotY;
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
      this.boss.root.visible = true;
      this.boss.root.position.y = 0;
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
    this.spawnDashAfterimage(this.local.x, this.local.z, 0x38bdf8);
    this.callbacks.onDash?.();
    return true;
  }

  triggerAttack() {
    if (this.disposed || this.local.stunTimeLeft > 0 || this.bossState.status !== 'active') return;
    const dist = Math.hypot(this.local.x - BOSS_POS.x, this.local.z - BOSS_POS.z);
    const maxRange = CLASS_ATTACK_RANGE[this.myClassId] || 18;
    // Tự xoay mặt về phía Boss
    this.local.rotY = Math.atan2(BOSS_POS.x - this.local.x, BOSS_POS.z - this.local.z);

    if (dist > maxRange) {
      // Kỵ Binh hơi xa -> tự lướt nhẹ tiến gần và báo tầm đánh
      const ux = (BOSS_POS.x - this.local.x) / dist;
      const uz = (BOSS_POS.z - this.local.z) / dist;
      this.local.x += ux * 2.2;
      this.local.z += uz * 2.2;
      this.callbacks.onRangeHint?.('⚡ Tiến lại gần Ma Vương hơn để đâm thương!');
      return;
    }
    this.local.attackAnimLeft = 0.42;
    this.callbacks.onRequestAction?.('attack');
  }

  triggerSkill() {
    if (this.disposed || this.local.stunTimeLeft > 0 || this.bossState.status !== 'active') return;
    this.local.rotY = Math.atan2(BOSS_POS.x - this.local.x, BOSS_POS.z - this.local.z);
    this.local.attackAnimLeft = 0.6;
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
    if (len > 0.01) {
      return { x: dx / len, z: dz / len };
    }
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
          this.scene.remove(entry.unit.root);
          this.disposeObject3D(entry.unit.root);
        }
        const unit = createUnit3D(p.classId || 'cavalry', p.displayName || 'Chiến Binh', false);
        unit.root.position.set(p.x ?? 0, 0, p.z ?? 10);
        unit.root.rotation.y = p.rotY ?? Math.PI;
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
        this.scene.remove(entry.unit.root);
        this.disposeObject3D(entry.unit.root);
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
    entry.targetX = pkt.x ?? entry.targetX;
    entry.targetZ = pkt.z ?? entry.targetZ;
    entry.targetRotY = pkt.rotY ?? entry.targetRotY;
    entry.state = pkt.state || 'idle';
    if (pkt.state === 'dash') {
      this.spawnDashAfterimage(entry.unit.root.position.x, entry.unit.root.position.z, 0x38bdf8);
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
      this.local.attackAnimLeft = ev.actionType === 'skill' ? 0.6 : 0.4;
    } else {
      const rem = this.remotePlayers.get(String(ev.playerId));
      if (rem) {
        sx = rem.unit.root.position.x;
        sz = rem.unit.root.position.z;
        rem.attackAnimLeft = ev.actionType === 'skill' ? 0.6 : 0.4;
        rem.targetRotY = Math.atan2(BOSS_POS.x - sx, BOSS_POS.z - sz);
      }
    }

    this.bossState.hitFlashLeft = 0.22;
    this.cameraShake = Math.max(this.cameraShake, ev.actionType === 'skill' ? 0.65 : ev.isCrit ? 0.3 : 0.14);

    // Chiếu vị trí trúng đòn 3D trên thân Boss -> tọa độ 2D màn hình cho số sát thương bay
    const hitWorld = new THREE.Vector3(
      BOSS_POS.x + (Math.random() - 0.5) * 4.2,
      3.8 + Math.random() * 2.8,
      BOSS_POS.z + 1.8
    );
    const screenPt = this.projectToScreen(hitWorld);
    if (screenPt) {
      this.callbacks.onSpawnDamageNumber?.(ev, screenPt, isMine);
    }

    const classId = ev.classId || 'cavalry';
    if (ev.actionType === 'skill') {
      if (classId === 'cavalry') {
        // Xung Phong Phá Trận: Luồng thương vàng khổng lồ lao xuyên Boss + vòng nổ vàng
        this.spawnProjectile({
          start: new THREE.Vector3(sx, 2.0, sz),
          end: new THREE.Vector3(BOSS_POS.x, 3.8, BOSS_POS.z),
          dur: 0.34,
          arc: 0.5,
          color: 0xfde047,
          radius: 0.72,
          isUlt: true,
        });
        this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xfde047, 11.5, 0.65);
      } else if (classId === 'catapult') {
        // Oanh Tạc Thiên Thạch: 8 thiên thạch lửa từ trên trời giáng xuống Boss
        for (let i = 0; i < 8; i++) {
          this.spawnProjectile({
            start: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 14, 24 + i * 1.5, BOSS_POS.z + 10),
            end: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 6, 1.2, BOSS_POS.z + (Math.random() - 0.5) * 5),
            dur: 0.42 + i * 0.05,
            arc: 0,
            color: 0xef4444,
            radius: 0.82,
            isUlt: true,
          });
        }
        this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xf97316, 13, 0.75);
      } else {
        // Mưa Tên Hiệu Lệnh: 22 tia tên lửa giáng từ trời + vòng buff mọi người chơi
        for (let i = 0; i < 20; i++) {
          this.spawnProjectile({
            start: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 10, 22 + Math.random() * 6, BOSS_POS.z + 4),
            end: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 7, 1.5, BOSS_POS.z + (Math.random() - 0.5) * 6),
            dur: 0.32 + Math.random() * 0.25,
            arc: 0,
            color: 0xfb923c,
            radius: 0.24,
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

    // Đòn đánh thường 3D
    if (classId === 'catapult') {
      this.spawnProjectile({
        start: new THREE.Vector3(sx, 2.2, sz),
        end: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 2.5, 4.0, BOSS_POS.z + 1),
        dur: 0.52,
        arc: 9.5,
        color: 0xf97316,
        radius: 0.58,
      });
    } else if (classId === 'pyro_archer') {
      for (let i = -1; i <= 1; i++) {
        this.spawnProjectile({
          start: new THREE.Vector3(sx + i * 0.35, 1.7, sz),
          end: new THREE.Vector3(BOSS_POS.x + i * 1.4, 3.8 + (Math.random() - 0.5), BOSS_POS.z + 1),
          dur: 0.26 + Math.abs(i) * 0.04,
          arc: 0.8,
          color: 0xfde047,
          radius: 0.18,
          isArrow: true,
        });
      }
    } else {
      // Kỵ Binh đâm thương để lại vệt lửa
      this.spawnProjectile({
        start: new THREE.Vector3(sx, 1.8, sz),
        end: new THREE.Vector3(BOSS_POS.x + (Math.random() - 0.5) * 2.2, 3.2, BOSS_POS.z + 1.5),
        dur: 0.24,
        arc: 0.4,
        color: 0xfacc15,
        radius: 0.34,
      });
    }
  }

  spawnProjectile({ start, end, dur = 0.4, arc = 0, color = 0xf97316, radius = 0.4, isArrow = false, isUlt = false }) {
    const geo = isArrow
      ? new THREE.ConeGeometry(radius, radius * 7, 5)
      : new THREE.DodecahedronGeometry(radius, 0);
    if (isArrow) geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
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

  spawnDashAfterimage(x, z, color = 0x38bdf8) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.9, 2.2, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55 })
    );
    mesh.position.set(x, 1.1, z);
    this.scene.add(mesh);
    this.activeVfx.push({ kind: 'fade', mesh, age: 0, dur: 0.38 });
  }

  playBossDefeated3D() {
    if (this.disposed) return;
    this.bossState.status = 'respawning';
    this.clearActiveAoes();
    this.cameraShake = 0.9;
    this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xfde047, 18, 0.9);
    this.spawnShockwave3D(BOSS_POS.x, BOSS_POS.z, 0xf97316, 14, 0.7);
    this.boss.root.visible = false;

    // Tạo 3 rương kho báu vàng 3D bật ra trên sàn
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
      this.disposeObject3D(c);
    }
    this.bossChests = [];
  }

  // ===== 3D TELEGRAPHED BOSS AOE (VÙNG ĐỎ & VÙNG AN TOÀN XANH NGỌC) =====
  startBossAoe(aoe) {
    if (this.disposed || !aoe) return;
    this.clearActiveAoes();
    this.bossState.telegraphActive = true;
    this.boss.chargeOrb.visible = true;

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
          new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.36 })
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
      // Phủ đỏ cả sàn đấu
      const dangerFloor = new THREE.Mesh(
        new THREE.CircleGeometry(ARENA_RADIUS - 0.2, 48),
        new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.32 })
      );
      dangerFloor.rotation.x = -Math.PI / 2;
      dangerFloor.position.set(0, 0.07, 0);
      group.add(dangerFloor);
      fillMeshes.push(dangerFloor);

      // 2-3 Vùng An Toàn màu Xanh Ngọc + trụ sáng
      for (const s of aoe.safeZones || []) {
        const safeDisk = new THREE.Mesh(
          new THREE.CircleGeometry(s.radius, 32),
          new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.62 })
        );
        safeDisk.rotation.x = -Math.PI / 2;
        safeDisk.position.set(s.x, 0.14, s.z);
        group.add(safeDisk);

        const safePillar = new THREE.Mesh(
          new THREE.CylinderGeometry(s.radius, s.radius, 5.5, 24, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0x34d399,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.28,
          })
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

    // VFX nổ 3D tương ứng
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

    // Kiểm tra va chạm với nhân vật cục bộ (có tính Dash i-frame!)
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

    const screenPt = this.projectToScreen(new THREE.Vector3(lx, 3.2, lz));
    if (!inDanger || this.local.dashTimeLeft > 0) {
      this.callbacks.onPerfectDodge?.(aoe.aoeId, screenPt);
    } else {
      // Bị dính đòn -> hất văng nhẹ + Choáng 3 giây
      const outLen = Math.max(0.1, Math.hypot(lx - BOSS_POS.x, lz - BOSS_POS.z));
      this.local.x += ((lx - BOSS_POS.x) / outLen) * 2.2;
      this.local.z += ((lz - BOSS_POS.z) / outLen) * 2.2;
      this.clampLocalPosition();
      this.local.stunTimeLeft = 3.0;
      this.callbacks.onAoeHit?.(aoe.aoeId, screenPt);
    }

    this.scene.remove(item.group);
    this.disposeObject3D(item.group);
  }

  clearActiveAoes() {
    for (const item of this.activeAoeMeshes) {
      this.scene.remove(item.group);
      this.disposeObject3D(item.group);
    }
    this.activeAoeMeshes = [];
    this.bossState.telegraphActive = false;
    if (this.boss?.chargeOrb) this.boss.chargeOrb.visible = false;
  }

  clampLocalPosition() {
    // Giữ trong vòng tròn sàn đấu
    const distCenter = Math.hypot(this.local.x, this.local.z);
    if (distCenter > MOVE_LIMIT_RADIUS) {
      const k = MOVE_LIMIT_RADIUS / distCenter;
      this.local.x *= k;
      this.local.z *= k;
    }
    // Không đi xuyên qua thân Boss ở (0, -10)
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
    // 1. Môi trường dung nham & hạt lửa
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
        if (y > 16) y = 0.2;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }

    // 2. Cập nhật Local Player movement + Dash + Stun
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
        this.spawnDashAfterimage(this.local.x, this.local.z, 0xfde047);
      }
    } else {
      const dir = this.computeDesiredMoveDir();
      const mag = Math.hypot(dir.x, dir.z);
      if (mag > 0.05) {
        const spd = CLASS_MOVE_SPEED[this.myClassId] || 9.5;
        this.local.x += dir.x * spd * dt;
        this.local.z += dir.z * spd * dt;
        this.clampLocalPosition();
        const targetRot = Math.atan2(dir.x, dir.z);
        this.local.rotY = this.lerpAngle(this.local.rotY, targetRot, Math.min(1, dt * 14));
        moveState = 'run';
      }
    }
    if (this.local.attackAnimLeft > 0 && moveState === 'idle') moveState = 'attack';

    if (this.localUnit) {
      this.localUnit.root.position.set(this.local.x, 0, this.local.z);
      this.localUnit.root.rotation.y = this.local.rotY;
      this.animateUnitModel(this.localUnit, moveState, this.local.attackAnimLeft, dt, elapsed);
      this.localUnit.buffRing.visible = this.bossState.isServerBuffed;
      this.localUnit.stunGroup.visible = this.local.stunTimeLeft > 0;
      if (this.local.stunTimeLeft > 0) this.localUnit.stunGroup.rotation.y += dt * 5;
    }

    // Đồng bộ vị trí lên server tối đa ~12 lần/giây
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

    // 3. Nội suy (lerp) đồng đội realtime
    for (const entry of this.remotePlayers.values()) {
      const pos = entry.unit.root.position;
      const dx = entry.targetX - pos.x;
      const dz = entry.targetZ - pos.z;
      pos.x += dx * Math.min(1, dt * 10);
      pos.z += dz * Math.min(1, dt * 10);
      entry.unit.root.rotation.y = this.lerpAngle(entry.unit.root.rotation.y, entry.targetRotY, Math.min(1, dt * 10));
      if (entry.attackAnimLeft > 0) entry.attackAnimLeft = Math.max(0, entry.attackAnimLeft - dt);
      if (entry.stunTimeLeft > 0) entry.stunTimeLeft = Math.max(0, entry.stunTimeLeft - dt);
      const isMoving = Math.hypot(dx, dz) > 0.12;
      const st = entry.stunTimeLeft > 0 ? 'stun' : isMoving ? 'run' : entry.state;
      this.animateUnitModel(entry.unit, st, entry.attackAnimLeft, dt, elapsed);
      entry.unit.buffRing.visible = this.bossState.isServerBuffed;
      entry.unit.stunGroup.visible = entry.stunTimeLeft > 0;
      if (entry.stunTimeLeft > 0) entry.unit.stunGroup.rotation.y += dt * 5;
    }

    // 4. Hoạt ảnh Ma Vương Dung Nham 3D
    this.updateBossAnimation(dt, elapsed);

    // 5. Cập nhật AoE Telegraph 3D
    const aliveAoes = [];
    for (const item of this.activeAoeMeshes) {
      const progress = Math.min(1, (nowMs - item.startMs) / item.durMs);
      for (const m of item.fillMeshes) {
        if (item.aoe.type === 'inferno_nova') {
          m.material.opacity = 0.22 + progress * 0.35;
        } else {
          const s = 0.08 + progress * 0.92;
          m.scale.set(s, s, 1);
          m.material.opacity = 0.25 + progress * 0.45;
        }
      }
      if (progress >= 1 && !item.detonated) {
        this.detonateBossAoe(item);
      } else if (!item.detonated) {
        aliveAoes.push(item);
      }
    }
    this.activeAoeMeshes = aliveAoes;

    // 6. Cập nhật Đạn 3D & VFX sóng xung kích
    const keepProj = [];
    for (const p of this.activeProjectiles) {
      p.age += dt;
      const t = Math.min(1, p.age / p.dur);
      const x = p.start.x + (p.end.x - p.start.x) * t;
      const z = p.start.z + (p.end.z - p.start.z) * t;
      const y = p.start.y + (p.end.y - p.start.y) * t + Math.sin(t * Math.PI) * p.arc;
      p.mesh.position.set(x, y, z);
      if (p.isArrow) {
        p.mesh.lookAt(p.end);
      } else {
        p.mesh.rotation.x += dt * 7;
        p.mesh.rotation.y += dt * 5;
      }
      if (t >= 1) {
        this.spawnShockwave3D(p.end.x, p.end.z, p.color, p.isUlt ? 5.2 : 2.6, 0.32);
        this.scene.remove(p.mesh);
        this.disposeObject3D(p.mesh);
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
      } else if (v.kind === 'fade') {
        v.mesh.material.opacity = (1 - t) * 0.55;
      }
      if (t >= 1) {
        this.scene.remove(v.mesh);
        this.disposeObject3D(v.mesh);
      } else {
        keepVfx.push(v);
      }
    }
    this.activeVfx = keepVfx;

    for (const c of this.bossChests) {
      c.rotation.y += dt * 1.4;
      c.position.y = 0.7 + Math.abs(Math.sin(elapsed * 3.5)) * 0.35;
    }

    // 7. Camera Action-RPG bám mượt theo nhân vật + giữ Boss trong tầm mắt + Camera Shake
    const camGoalX = this.local.x * 0.58;
    const camGoalZ = Math.max(12, this.local.z + 15.5);
    const camGoalY = 16.5;
    this.camera.position.x += (camGoalX - this.camera.position.x) * Math.min(1, dt * 5);
    this.camera.position.y += (camGoalY - this.camera.position.y) * Math.min(1, dt * 5);
    this.camera.position.z += (camGoalZ - this.camera.position.z) * Math.min(1, dt * 5);

    const lookGoalX = this.local.x * 0.32;
    const lookGoalZ = (this.local.z + BOSS_POS.z) * 0.42;
    this.cameraTarget.x += (lookGoalX - this.cameraTarget.x) * Math.min(1, dt * 6);
    this.cameraTarget.z += (lookGoalZ - this.cameraTarget.z) * Math.min(1, dt * 6);

    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 2.2);
      const mag = this.cameraShake * 0.7;
      this.camera.position.x += (Math.random() - 0.5) * mag;
      this.camera.position.y += (Math.random() - 0.5) * mag;
    }
    this.camera.lookAt(this.cameraTarget);
  }

  updateBossAnimation(dt, elapsed) {
    if (!this.boss || !this.boss.root.visible) return;
    if (this.bossState.hitFlashLeft > 0) {
      this.bossState.hitFlashLeft = Math.max(0, this.bossState.hitFlashLeft - dt);
      this.boss.obsidianMat.emissive.setHex(0xaa2200);
      this.boss.obsidianMat.emissiveIntensity = this.bossState.hitFlashLeft * 5;
    } else {
      this.boss.obsidianMat.emissive.setHex(0x000000);
      this.boss.obsidianMat.emissiveIntensity = 0;
    }

    if (this.bossState.slamAnimLeft > 0) {
      this.bossState.slamAnimLeft = Math.max(0, this.bossState.slamAnimLeft - dt);
    }

    // Vỗ cánh ác quỷ chậm rãi
    const wingAmp = this.bossState.telegraphActive ? 0.52 : 0.24;
    const wingFreq = this.bossState.telegraphActive ? 6.5 : 2.2;
    this.boss.leftWing.rotation.y = Math.sin(elapsed * wingFreq) * wingAmp;
    this.boss.rightWing.rotation.y = -Math.sin(elapsed * wingFreq) * wingAmp;

    if (this.bossState.isBroken) {
      // VỠ GIÁP (STAGGER): cúi gập thân xuống, hai tay chống đất, vòng vàng xoay quanh
      this.boss.bodyPivot.rotation.x += (0.48 - this.boss.bodyPivot.rotation.x) * Math.min(1, dt * 6);
      this.boss.bodyPivot.position.y += (-1.0 - this.boss.bodyPivot.position.y) * Math.min(1, dt * 6);
      this.boss.leftArm.rotation.x = 0.6;
      this.boss.rightArm.rotation.x = 0.6;
      this.boss.staggerRing.rotation.z += dt * 2.4;
    } else if (this.bossState.telegraphActive) {
      // GỒNG CHIÊU: giơ hai tay lên trời tụ cầu lửa lớn
      this.boss.bodyPivot.rotation.x += (-0.18 - this.boss.bodyPivot.rotation.x) * Math.min(1, dt * 7);
      this.boss.bodyPivot.position.y = Math.sin(elapsed * 8) * 0.25;
      this.boss.leftArm.rotation.x = -2.25;
      this.boss.rightArm.rotation.x = -2.25;
      const pulse = 1 + Math.sin(elapsed * 14) * 0.28;
      this.boss.chargeOrb.scale.set(pulse, pulse, pulse);
    } else if (this.bossState.slamAnimLeft > 0) {
      // ĐẬP ĐẤT: hai tay nện mạnh xuống sàn
      this.boss.bodyPivot.rotation.x = 0.35;
      this.boss.leftArm.rotation.x = 0.95;
      this.boss.rightArm.rotation.x = 0.95;
    } else {
      // IDLE: thở phập phồng, tay giơ đe dọa
      this.boss.bodyPivot.rotation.x += (0 - this.boss.bodyPivot.rotation.x) * Math.min(1, dt * 5);
      this.boss.bodyPivot.position.y = Math.sin(elapsed * 2.4) * 0.25;
      this.boss.leftArm.rotation.x = -0.35 + Math.sin(elapsed * 2.1) * 0.22;
      this.boss.rightArm.rotation.x = -0.35 - Math.sin(elapsed * 2.1) * 0.22;
    }

    this.bossGlowLight.intensity = 3.6 + Math.sin(elapsed * 4.5) * 0.9;
  }

  animateUnitModel(unit, state, attackAnimLeft, dt, elapsed) {
    const parts = unit.animParts;
    if (state === 'stun') {
      unit.model.rotation.z = 0.38;
      unit.model.position.y = 0;
      return;
    }
    unit.model.rotation.z = 0;

    if (state === 'run' || state === 'dash') {
      const freq = state === 'dash' ? 20 : 12;
      unit.model.position.y = Math.abs(Math.sin(elapsed * freq)) * 0.26;
      parts.legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(elapsed * freq + (i % 2) * Math.PI) * 0.65;
      });
      parts.wheels.forEach((w) => {
        w.rotation.x += dt * (state === 'dash' ? 14 : 7);
      });
    } else {
      unit.model.position.y = Math.sin(elapsed * 3) * 0.05;
      parts.legs.forEach((leg) => {
        leg.rotation.x *= 0.85;
      });
    }

    if (parts.armPivot) {
      parts.armPivot.rotation.x = attackAnimLeft > 0 ? 1.15 * Math.sin((attackAnimLeft / 0.42) * Math.PI) : 0;
    }
    if (parts.weapon) {
      parts.weapon.position.z =
        (unit.classId === 'cavalry' ? 1.55 : 0.55) + (attackAnimLeft > 0 ? 0.65 : 0);
    }
  }

  lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  disposeObject3D(obj) {
    if (!obj) return;
    obj.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m.map) m.map.dispose();
          m.dispose();
        }
      }
    });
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

    this.clearActiveAoes();
    this.clearBossChests();
    this.disposeObject3D(this.scene);

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement?.remove();
      this.renderer = null;
    }
    this.remotePlayers.clear();
  }
}
