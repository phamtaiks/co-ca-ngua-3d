import * as THREE from 'three';
import { FACTIONS } from '../../../shared/factions.js';
import { getDiceSkinConfig } from '../../../shared/shop.js';

const DIE_SIZE = 0.78;
const TRAY_Z = 9.05;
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

function createDieFaceTexture(value, visual) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Nền xúc xắc theo Skin
  const bgGrad = ctx.createRadialGradient(128, 128, 20, 128, 128, 175);
  bgGrad.addColorStop(0, visual.bgInner);
  bgGrad.addColorStop(0.75, visual.bgMid);
  bgGrad.addColorStop(1, visual.bgOuter);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Khung viền bo nhẹ
  ctx.strokeStyle = visual.border;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  // Vẽ các chấm tròn sắc nét có độ sâu
  const isRed = value === 1 || value === 4;
  const pipRadius = value === 1 ? 34 : 23;
  const pipStops = isRed ? visual.pipRed : visual.pipDark;

  for (const [nx, ny] of PIP_LAYOUT[value]) {
    const px = nx * size;
    const py = ny * size;

    // Viền lõm đổ bóng nhẹ
    ctx.beginPath();
    ctx.arc(px, py + 3, pipRadius + 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.fill();

    // Chấm chính
    const pipGrad = ctx.createRadialGradient(
      px - pipRadius * 0.28,
      py - pipRadius * 0.28,
      2,
      px,
      py,
      pipRadius
    );
    pipGrad.addColorStop(0, pipStops[0]);
    pipGrad.addColorStop(0.5, pipStops[1]);
    pipGrad.addColorStop(1, pipStops[2]);

    ctx.beginPath();
    ctx.arc(px, py, pipRadius, 0, Math.PI * 2);
    ctx.fillStyle = pipGrad;
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Thứ tự 6 mặt của BoxGeometry trong Three.js:
 * [0]=+X (3), [1]=-X (4), [2]=+Y (1), [3]=-Y (6), [4]=+Z (2), [5]=-Z (5).
 * Hàm trả về Quaternion đưa chính xác mặt `value` lên hướng +Y (ngửa lên trời).
 */
function getTargetQuaternionForValue(value, yawAngle = 0) {
  const qFace = new THREE.Quaternion();
  switch (value) {
    case 1:
      qFace.identity(); // +Y sẵn
      break;
    case 2:
      qFace.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); // +Z -> +Y
      break;
    case 3:
      qFace.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2); // +X -> +Y
      break;
    case 4:
      qFace.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2); // -X -> +Y
      break;
    case 5:
      qFace.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2); // -Z -> +Y
      break;
    case 6:
      qFace.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI); // -Y -> +Y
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

    this.buildDiceTray();
    this.buildDiceMeshes();
    this.scene.add(this.root);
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

  applySkin(skinKey = 'classic') {
    const cfg = getDiceSkinConfig(skinKey);
    if (this.currentSkinKey === cfg.key && this.diceMeshes.length > 0) return;
    this.currentSkinKey = cfg.key;
    const materials = this.getMaterialsForSkin(cfg.key);
    for (const die of this.diceMeshes) {
      die.material = materials;
    }
  }

  buildDiceTray() {
    const trayGroup = new THREE.Group();
    trayGroup.position.set(0, 0, TRAY_Z);

    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.16, 1.85),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.45,
        metalness: 0.5,
      })
    );
    floor.position.y = TRAY_TOP_Y - 0.08;
    floor.receiveShadow = true;
    trayGroup.add(floor);

    this.trayRimMat = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.82,
    });

    const rimFront = new THREE.Mesh(new THREE.BoxGeometry(3.64, 0.22, 0.12), this.trayRimMat);
    rimFront.position.set(0, TRAY_TOP_Y + 0.04, 0.92);
    const rimBack = rimFront.clone();
    rimBack.position.z = -0.92;

    const rimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 1.96), this.trayRimMat);
    rimLeft.position.set(-1.76, TRAY_TOP_Y + 0.04, 0);
    const rimRight = rimLeft.clone();
    rimRight.position.x = 1.76;

    trayGroup.add(rimFront, rimBack, rimLeft, rimRight);
    this.root.add(trayGroup);
  }

  buildDiceMeshes() {
    // Khớp đúng thứ tự: +X=3, -X=4, +Y=1, -Y=6, +Z=2, -Z=5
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
      die.quaternion.copy(getTargetQuaternionForValue(i === 0 ? 1 : 6, (i === 0 ? -0.15 : 0.18)));
      this.root.add(die);
      this.diceMeshes.push(die);
    }
  }

  /**
   * Tung 2 viên xúc xắc 3D bay xoay và đáp khớp tuyệt đối với [d1, d2] từ server, áp dụng skin của người tung.
   */
  roll(d1, d2, factionId = null, diceSkinKey = 'classic') {
    this.applySkin(diceSkinKey || 'classic');
    const faction = FACTIONS[factionId];
    if (this.trayRimMat && faction) {
      this.trayRimMat.emissive.setHex(faction.color);
      this.trayRimMat.emissiveIntensity = 0.95;
    }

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
      };
    });

    this.rollAnim = {
      elapsed: 0,
      duration: 0.85,
      items,
    };
  }

  update(dt) {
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

    for (const item of this.rollAnim.items) {
      // Quỹ đạo bay xuống và nảy 2 nhịp thực tế
      const horizT = 1 - Math.pow(1 - t, 2.2);
      const x = THREE.MathUtils.lerp(item.startPos.x, item.endPos.x, horizT);
      const z = THREE.MathUtils.lerp(item.startPos.z, item.endPos.z, horizT);

      let y = item.endPos.y;
      if (t < 0.55) {
        const dropT = t / 0.55;
        y = THREE.MathUtils.lerp(item.startPos.y, item.endPos.y, dropT * dropT);
      } else if (t < 0.8) {
        const b1 = (t - 0.55) / 0.25;
        y = item.endPos.y + Math.sin(b1 * Math.PI) * 0.72;
      } else {
        const b2 = (t - 0.8) / 0.2;
        y = item.endPos.y + Math.sin(b2 * Math.PI) * 0.2;
      }

      item.mesh.position.set(x, y, z);

      // Xoay mạnh trên không, sau đó khóa mượt về quaternion đích khớp đúng mặt [d1, d2]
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
      }
      this.rollAnim = null;
    }
  }
}
