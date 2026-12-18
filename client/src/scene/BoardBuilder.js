import * as THREE from 'three';
import { BOARD_SIZE, FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import {
  CENTER_DAIS_HEIGHT,
  FACTION_TRACK_CONFIG,
  OUTER_TRACK,
} from '../../../shared/boardLayout.js';
import { assetLoader } from '../core/assetLoader.js';
import { WorldEnvironments } from './WorldEnvironments.js';

function createDarkMarbleTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 512, 512);
  bg.addColorStop(0, '#0a0f1d');
  bg.addColorStop(0.5, '#131c31');
  bg.addColorStop(1, '#090d19');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Vân đá cẩm thạch ánh khói & vàng đồng nhẹ
  for (let i = 0; i < 28; i++) {
    ctx.strokeStyle =
      i % 5 === 0 ? 'rgba(217, 168, 78, 0.16)' : 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1 + (i % 3) * 1.2;
    ctx.beginPath();
    let x = (i * 47) % 512;
    let y = 0;
    ctx.moveTo(x, y);
    for (let s = 1; s <= 6; s++) {
      x += Math.sin(i * 1.7 + s) * 38;
      y = (s / 6) * 512;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createStepNumberTexture(stepNumber, bgHex, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(80, 80, 12, 80, 80, 105);
  grad.addColorStop(0, bgHex);
  grad.addColorStop(1, '#090e1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 160, 160);

  // Khung kép viền sáng + họa tiết 4 góc
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 7;
  ctx.strokeRect(8, 8, 144, 144);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 124, 124);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = accentHex;
  ctx.shadowBlur = 14;
  ctx.fillText(String(stepNumber), 80, 85);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createTrackTileTexture(baseHex = '#cfd8e3', innerHex = '#d8dee9', rimHex = '#9aa8ba') {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 88);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.75, baseHex);
  grad.addColorStop(1, rimHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, 112, 112);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.26)';
  ctx.lineWidth = 2;
  ctx.strokeRect(15, 15, 98, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCornerFloorTexture(factionId) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (factionId === 'tutien') {
    const g = ctx.createRadialGradient(128, 128, 16, 128, 128, 175);
    g.addColorStop(0, '#0f2f2b');
    g.addColorStop(1, '#07141a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Trận pháp Bát Quái chìm trên sàn chuồng Tu Tiên
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(128, 128, 102, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(217, 168, 78, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = 128 + Math.cos(a) * 90;
      const py = 128 + Math.sin(a) * 90;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (factionId === 'suthi') {
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 175);
    g.addColorStop(0, '#3a100c');
    g.addColorStop(0.6, '#1c1211');
    g.addColorStop(1, '#0d0909');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Khe rạn dung nham đỏ cam phát sáng
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + Math.cos(a) * 58, 128 + Math.sin(a) * 58);
      ctx.lineTo(128 + Math.cos(a + 0.16) * 116, 128 + Math.sin(a + 0.16) * 116);
      ctx.stroke();
    }
  } else if (factionId === 'robot') {
    ctx.fillStyle = '#091522';
    ctx.fillRect(0, 0, 256, 256);

    // Lưới mạch điện PCB xanh cyan
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
    ctx.lineWidth = 2;
    for (let p = 24; p < 256; p += 32) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 256);
      ctx.moveTo(0, p);
      ctx.lineTo(256, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 208, 208);
    ctx.strokeRect(64, 64, 128, 128);
  } else {
    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 175);
    g.addColorStop(0, '#311056');
    g.addColorStop(0.55, '#130b2c');
    g.addColorStop(1, '#080614');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Quỹ đạo tinh vân & vì sao lấp lánh
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(128, 128, 60, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(254, 240, 138, 0.65)';
    for (let i = 0; i < 22; i++) {
      const sx = (i * 53 + 19) % 240 + 8;
      const sy = (i * 89 + 31) % 240 + 8;
      ctx.fillRect(sx, sy, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BoardBuilder {
  constructor(scene, preset) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'board_root';

    this.nexusGroup = null;
    this.sanctuaryPillars = [];
    this.cornerAccents = [];
    this.destinationMarker = null;
    this.destinationRing = null;
    this.destinationBeacon = null;

    /** @type {Map<number, THREE.Mesh>} */
    this.trackTileMeshes = new Map();
    /** @type {Map<number, THREE.Mesh>} */
    this.trapTargetRings = new Map();
    this.trapVisualGroup = new THREE.Group();
    this.trapVisualGroup.name = 'board_traps_root';
    this.trapMeshes = [];
    this.validDestRings = [];

    this.buildMarbleBase();
    this.buildCornerStables();
    this.buildOuterTrack();
    this.buildHomeLadders();
    this.buildCenterSanctuary();
    this.buildDestinationMarker();
    this.root.add(this.trapVisualGroup);

    this.scene.add(this.root);
    this.worldEnvironments = new WorldEnvironments(this.scene, preset);
  }

  buildMarbleBase() {
    const outerSpan = BOARD_SIZE + 2.0;
    const marbleTex = createDarkMarbleTexture();

    const marbleMat = new THREE.MeshStandardMaterial({
      map: marbleTex,
      roughness: 0.32,
      metalness: 0.28,
    });

    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xb88b3d,
      roughness: 0.44,
      metalness: 0.62,
      emissiveIntensity: 0,
    });

    // Khối bệ đá cẩm thạch tối màu vát cạnh 2 tầng
    const upperPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(outerSpan, 0.55, outerSpan),
      marbleMat
    );
    upperPlinth.position.y = -0.315;
    upperPlinth.receiveShadow = true;
    this.root.add(upperPlinth);

    // Tầng đế vát rộng hơn tạo khối kiến trúc sang trọng
    const lowerPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(outerSpan * 0.74, outerSpan * 0.8, 0.55, 4),
      marbleMat
    );
    lowerPlinth.rotation.y = Math.PI / 4;
    lowerPlinth.position.y = -0.84;
    lowerPlinth.receiveShadow = true;
    this.root.add(lowerPlinth);

    // Mặt sân cẩm thạch bên trong
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_SIZE + 0.5, 0.05, BOARD_SIZE + 0.5),
      marbleMat
    );
    deck.position.y = -0.055;
    deck.receiveShadow = true;
    this.root.add(deck);

    // Khung viền vàng đồng vát cạnh 4 phía + 4 góc chốt vàng
    const rimT = 0.3;
    const rimH = 0.3;
    const half = outerSpan / 2;

    const rimN = new THREE.Mesh(new THREE.BoxGeometry(outerSpan + 0.2, rimH, rimT), goldTrimMat);
    rimN.position.set(0, 0.02, -half);
    const rimS = rimN.clone();
    rimS.position.z = half;

    const rimW = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, outerSpan + 0.2), goldTrimMat);
    rimW.position.set(-half, 0.02, 0);
    const rimE = rimW.clone();
    rimE.position.x = half;

    this.root.add(rimN, rimS, rimW, rimE);

    const capGeo = new THREE.OctahedronGeometry(0.32, 0);
    for (const [cx, cz] of [
      [-half, -half],
      [half, -half],
      [half, half],
      [-half, half],
    ]) {
      const cap = new THREE.Mesh(capGeo, goldTrimMat);
      cap.scale.set(1, 0.65, 1);
      cap.position.set(cx, 0.14, cz);
      this.root.add(cap);
    }
  }

  buildCornerStables() {
    for (const faction of FACTION_LIST) {
      const cfg = FACTION_TRACK_CONFIG[faction.id];
      const { x, z } = faction.stableCenter;

      const zoneMat = new THREE.MeshStandardMaterial({
        color: faction.color,
        roughness: 0.42,
        metalness: 0.35,
      });

      const innerMat = new THREE.MeshStandardMaterial({
        map: createCornerFloorTexture(faction.id),
        roughness: 0.42,
        metalness: 0.34,
      });

      const glowMat = new THREE.MeshStandardMaterial({
        color: faction.accentColor,
        emissive: new THREE.Color(faction.accentColor),
        emissiveIntensity: 0.28,
        roughness: 0.42,
        metalness: 0.55,
      });

      const outerPad = new THREE.Mesh(new THREE.BoxGeometry(5.36, 0.055, 5.36), zoneMat);
      outerPad.position.set(x, -0.025, z);
      outerPad.receiveShadow = true;
      this.root.add(outerPad);

      const innerPad = new THREE.Mesh(new THREE.BoxGeometry(4.82, 0.06, 4.82), innerMat);
      innerPad.position.set(x, -0.022, z);
      innerPad.receiveShadow = true;
      this.root.add(innerPad);

      // Viền năng lượng bao quanh chuồng
      const padBorder = new THREE.Mesh(
        new THREE.RingGeometry(3.26, 3.36, 4),
        new THREE.MeshBasicMaterial({
          color: faction.accentColor,
          transparent: true,
          opacity: 0.35,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      padBorder.rotation.x = -Math.PI / 2;
      padBorder.rotation.z = Math.PI / 4;
      padBorder.position.set(x, 0.012, z);
      this.root.add(padBorder);

      // 4 bệ đứng trong chuồng (mặt trên ở đúng y = 0)
      for (const slot of cfg.stableSlots) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.65, 0.045, 24), zoneMat);
        disc.position.set(slot.x, -0.02, slot.z);
        disc.receiveShadow = true;
        this.root.add(disc);

        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.61, 0.036, 8, 28), glowMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(slot.x, 0.008, slot.z);
        this.root.add(ring);
      }

      // Trụ biểu tượng đặc trưng 4 góc thế giới
      const cornerX = x + Math.sign(x) * 2.34;
      const cornerZ = z + Math.sign(z) * 2.34;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 0.92, 8), zoneMat);
      pillar.position.set(cornerX, 0.46, cornerZ);
      pillar.castShadow = true;
      this.root.add(pillar);

      const crownGroup = new THREE.Group();
      crownGroup.position.set(cornerX, 1.16, cornerZ);

      if (faction.id === 'tutien') {
        // Phi kiếm ngọc xoay trên trụ Tu Tiên
        const blade = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), glowMat);
        blade.scale.set(0.35, 2.4, 0.25);
        crownGroup.add(blade);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.022, 8, 24), glowMat);
        halo.rotation.x = Math.PI / 2;
        crownGroup.add(halo);
      } else if (faction.id === 'suthi') {
        // Lò lửa dung nham bập bùng trên trụ Sử Thi
        const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), glowMat);
        flame.scale.set(0.9, 1.35, 0.9);
        crownGroup.add(flame);
      } else if (faction.id === 'robot') {
        // Đèn hiệu hologram xoay trên trụ Robot
        const cube = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), glowMat);
        cube.rotation.set(0.5, 0.5, 0);
        crownGroup.add(cube);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.024, 8, 20), glowMat);
        crownGroup.add(ring);
      } else {
        // Hành tinh + quỹ đạo nghiêng trên trụ Vũ Trụ
        const planet = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), glowMat);
        crownGroup.add(planet);
        const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 8, 24), glowMat);
        orbit.rotation.set(Math.PI * 0.35, 0.3, 0);
        crownGroup.add(orbit);
      }

      this.root.add(crownGroup);
      this.cornerAccents.push({ group: crownGroup, baseY: 1.16, phase: x * 0.3 + z * 0.2 });
    }
  }

  buildOuterTrack() {
    const tileGeo = new THREE.BoxGeometry(0.86, 0.06, 0.86);
    const frameGeo = new THREE.BoxGeometry(0.92, 0.03, 0.92);

    const neutralMat = new THREE.MeshStandardMaterial({
      map: createTrackTileTexture('#cfd8e3', '#d8dee9', '#9aa8ba'),
      roughness: 0.82,
      metalness: 0.05,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });

    const neutralGlowFrameMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x1e3a8a,
      emissiveIntensity: 0.2,
      roughness: 0.62,
      metalness: 0.35,
    });

    const elbowFrameMat = new THREE.MeshStandardMaterial({
      color: 0xc2983b,
      emissive: 0x713f12,
      emissiveIntensity: 0.22,
      roughness: 0.52,
      metalness: 0.48,
    });

    const factionTileMats = {};
    const factionGlowMats = {};
    for (const f of FACTION_LIST) {
      factionTileMats[f.id] = new THREE.MeshStandardMaterial({
        color: f.color,
        roughness: 0.68,
        metalness: 0.16,
        emissiveIntensity: 0,
      });
      factionGlowMats[f.id] = new THREE.MeshStandardMaterial({
        color: f.accentColor,
        emissive: new THREE.Color(f.accentColor),
        emissiveIntensity: 0.3,
        roughness: 0.45,
        metalness: 0.5,
      });
    }

    // Dùng InstancedMesh gộp toàn bộ khung ô thường (giảm ~44 draw calls xuống 1!)
    const neutralFrameCells = [];
    const pickRingGeo = new THREE.RingGeometry(0.28, 0.42, 18);
    const pickRingMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });

    for (const cell of OUTER_TRACK) {
      let topMat = neutralMat;
      let specialFrameMat = null;

      if (cell.startFactionId) {
        topMat = factionTileMats[cell.startFactionId];
        specialFrameMat = factionGlowMats[cell.startFactionId];
      } else if (cell.homeEntryFactionId) {
        specialFrameMat = factionGlowMats[cell.homeEntryFactionId];
      } else if (cell.isElbow) {
        specialFrameMat = elbowFrameMat;
      }

      if (specialFrameMat) {
        const frame = new THREE.Mesh(frameGeo, specialFrameMat);
        frame.position.set(cell.x, -0.025, cell.z);
        this.root.add(frame);
      } else {
        neutralFrameCells.push(cell);
      }

      const tile = new THREE.Mesh(tileGeo, topMat);
      tile.position.set(cell.x, -0.03, cell.z);
      tile.receiveShadow = true;
      tile.userData.trackIndex = cell.index;
      this.root.add(tile);
      this.trackTileMeshes.set(cell.index, tile);

      // Vòng highlight chọn ô đặt bẫy Địa Liệt Dung Nham (dùng chung geometry & material tiết kiệm RAM)
      const pickRing = new THREE.Mesh(pickRingGeo, pickRingMat);
      pickRing.rotation.x = -Math.PI / 2;
      pickRing.position.set(cell.x, 0.015, cell.z);
      pickRing.userData.trackIndex = cell.index;
      pickRing.visible = false;
      this.root.add(pickRing);
      this.trapTargetRings.set(cell.index, pickRing);

      if (cell.startFactionId) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.24, 0.35, 20),
          factionGlowMats[cell.startFactionId]
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(cell.x, 0.005, cell.z);
        this.root.add(ring);
      } else if (cell.homeEntryFactionId) {
        const f = FACTIONS[cell.homeEntryFactionId];
        const gateDiamond = new THREE.Mesh(
          new THREE.RingGeometry(0.16, 0.31, 4),
          new THREE.MeshStandardMaterial({
            color: f.color,
            emissive: new THREE.Color(f.color),
            emissiveIntensity: 0.55,
            roughness: 0.28,
          })
        );
        gateDiamond.rotation.x = -Math.PI / 2;
        gateDiamond.position.set(cell.x, 0.005, cell.z);
        this.root.add(gateDiamond);
      }
    }

    if (neutralFrameCells.length > 0) {
      const instancedFrames = new THREE.InstancedMesh(
        frameGeo,
        neutralGlowFrameMat,
        neutralFrameCells.length
      );
      const dummy = new THREE.Object3D();
      neutralFrameCells.forEach((cell, i) => {
        dummy.position.set(cell.x, -0.025, cell.z);
        dummy.updateMatrix();
        instancedFrames.setMatrixAt(i, dummy.matrix);
      });
      instancedFrames.instanceMatrix.needsUpdate = true;
      this.root.add(instancedFrames);
    }
  }

  buildHomeLadders() {
    for (const faction of FACTION_LIST) {
      const cfg = FACTION_TRACK_CONFIG[faction.id];
      const sideMat = new THREE.MeshStandardMaterial({
        color: faction.color,
        roughness: 0.36,
        metalness: 0.36,
      });

      for (const rung of cfg.homeSteps) {
        const blockHeight = rung.y + 0.04;
        const topTexture = createStepNumberTexture(rung.step, faction.hexColor, faction.accentHex);
        const topMat = new THREE.MeshStandardMaterial({
          map: topTexture,
          roughness: 0.68,
          metalness: 0.12,
          emissive: new THREE.Color(faction.color),
          emissiveIntensity: 0.08,
        });

        const materials = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
        const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(0.84, blockHeight, 0.84), materials);
        stepMesh.position.set(rung.x, rung.y - blockHeight / 2, rung.z);
        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        this.root.add(stepMesh);

        // Viền phát sáng dịu chân bậc thang
        const stepRim = new THREE.Mesh(
          new THREE.BoxGeometry(0.88, 0.03, 0.88),
          new THREE.MeshStandardMaterial({
            color: faction.accentColor,
            emissive: new THREE.Color(faction.accentColor),
            emissiveIntensity: 0.2,
            roughness: 0.48,
            metalness: 0.55,
          })
        );
        stepRim.position.set(rung.x, rung.y - 0.018, rung.z);
        this.root.add(stepRim);
      }
    }

    if (neutralFrameCells.length > 0) {
      const instancedFrames = new THREE.InstancedMesh(
        frameGeo,
        neutralGlowFrameMat,
        neutralFrameCells.length
      );
      const dummy = new THREE.Object3D();
      neutralFrameCells.forEach((cell, i) => {
        dummy.position.set(cell.x, -0.025, cell.z);
        dummy.updateMatrix();
        instancedFrames.setMatrixAt(i, dummy.matrix);
      });
      instancedFrames.instanceMatrix.needsUpdate = true;
      this.root.add(instancedFrames);
    }
  }

  /**
   * Thánh Điện 4 Nguyên Tố ở trung tâm bàn cờ, phát sáng luân phiên + nạp center_nexus.glb.
   */
  buildCenterSanctuary() {
    const sanctuary = new THREE.Group();
    sanctuary.name = 'center_sanctuary';

    // Bệ Thánh Điện bát giác 2 tầng
    const baseLower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 0.96, CENTER_DAIS_HEIGHT * 0.55, 8),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.28, metalness: 0.72 })
    );
    baseLower.position.y = CENTER_DAIS_HEIGHT * 0.275 - 0.02;
    baseLower.castShadow = true;
    baseLower.receiveShadow = true;
    sanctuary.add(baseLower);

    const baseUpper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.8, CENTER_DAIS_HEIGHT * 0.48, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.78 })
    );
    baseUpper.position.y = CENTER_DAIS_HEIGHT * 0.76 - 0.02;
    baseUpper.castShadow = true;
    baseUpper.receiveShadow = true;
    sanctuary.add(baseUpper);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.048, 10, 32),
      new THREE.MeshStandardMaterial({
        color: 0xf5d061,
        emissive: 0xb45309,
        emissiveIntensity: 0.4,
        roughness: 0.2,
        metalness: 0.9,
      })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = CENTER_DAIS_HEIGHT;
    sanctuary.add(goldRing);

    // 4 cột nguyên tố quanh Thánh Điện phát sáng luân phiên
    const pillarSpecs = [
      { id: 'tutien', x: -0.58, z: 0 },
      { id: 'suthi', x: 0, z: -0.58 },
      { id: 'robot', x: 0.58, z: 0 },
      { id: 'vutru', x: 0, z: 0.58 },
    ];

    pillarSpecs.forEach((p, idx) => {
      const f = FACTIONS[p.id];
      const mat = new THREE.MeshStandardMaterial({
        color: f.color,
        emissive: new THREE.Color(f.color),
        emissiveIntensity: 0.6,
        roughness: 0.2,
        metalness: 0.65,
      });

      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.55, 6), mat);
      pillar.position.set(p.x, CENTER_DAIS_HEIGHT + 0.26, p.z);
      sanctuary.add(pillar);

      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mat);
      crystal.position.set(p.x, CENTER_DAIS_HEIGHT + 0.6, p.z);
      sanctuary.add(crystal);

      this.sanctuaryPillars.push({ mat, crystal, index: idx });
    });

    // Nạp /models/center_nexus.glb hoặc Thánh Vật fallback
    this.nexusGroup = new THREE.Group();
    this.nexusGroup.position.set(0, CENTER_DAIS_HEIGHT + 0.1, 0);
    sanctuary.add(this.nexusGroup);

    assetLoader.loadCenterNexus(1.45).then((nexusModel) => {
      this.nexusGroup.add(nexusModel);
    });

    this.root.add(sanctuary);
  }

  buildDestinationMarker() {
    this.destinationMarker = new THREE.Group();
    this.destinationMarker.visible = false;

    this.destinationRing = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.48, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
      })
    );
    this.destinationRing.rotation.x = -Math.PI / 2;
    this.destinationRing.position.y = 0.03;
    this.destinationMarker.add(this.destinationRing);

    this.destinationBeacon = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.5, 6),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.destinationBeacon.rotation.x = Math.PI;
    this.destinationBeacon.position.y = 0.95;
    this.destinationMarker.add(this.destinationBeacon);

    this.root.add(this.destinationMarker);

    // Nhóm 4 vòng tô sáng tất cả ô đích hợp lệ (hỗ trợ người chơi Mobile nhìn rõ ngay mọi ô đáp)
    const destPoolGeo = new THREE.RingGeometry(0.24, 0.39, 22);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(destPoolGeo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.root.add(ring);
      this.validDestRings.push(ring);
    }
  }

  showValidDestinations(destinations = []) {
    for (let i = 0; i < this.validDestRings.length; i++) {
      const ring = this.validDestRings[i];
      const dest = destinations[i];
      if (!dest) {
        ring.visible = false;
        continue;
      }
      ring.visible = true;
      ring.position.set(dest.x, (dest.y || 0) + 0.022, dest.z);
      ring.material.color.setHex(dest.isKick ? 0xf97316 : 0x38bdf8);
    }
  }

  showDestinationMarker(worldPos, colorHex = 0x38bdf8, isKick = false) {
    if (!this.destinationMarker) return;
    const color = isKick ? 0xf97316 : colorHex;
    this.destinationMarker.visible = true;
    this.destinationMarker.position.set(worldPos.x, worldPos.y, worldPos.z);
    this.destinationRing.material.color.setHex(color);
    this.destinationBeacon.material.color.setHex(color);
    this.destinationBeacon.material.emissive.setHex(color);
  }

  hideDestinationMarker() {
    if (this.destinationMarker) {
      this.destinationMarker.visible = false;
    }
  }

  pulseCenterCrystal(factionId) {
    if (!this.nexusGroup) return;
    const f = FACTIONS[factionId];
    this.nexusGroup.scale.setScalar(1.32);
    if (f) {
      this.nexusGroup.traverse((child) => {
        if (child.isMesh && child.name === 'nexus_core' && child.material?.emissive) {
          child.material.emissive.setHex(f.color);
        }
      });
    }
  }

  setTrapTargetTiles(trackIndices = []) {
    const allowed = new Set(trackIndices);
    for (const [idx, ring] of this.trapTargetRings.entries()) {
      ring.visible = allowed.has(idx);
    }
  }

  getTrapTargetMeshes() {
    const list = [];
    for (const [idx, ring] of this.trapTargetRings.entries()) {
      if (ring.visible) {
        const tile = this.trackTileMeshes.get(idx);
        if (tile) list.push(tile);
        list.push(ring);
      }
    }
    return list;
  }

  /**
   * Đồng bộ khắc ấn dung nham nứt phát sáng nằm trực tiếp trên các ô bẫy (boardTraps).
   */
  syncBoardTraps(boardTraps = []) {
    while (this.trapVisualGroup.children.length > 0) {
      const child = this.trapVisualGroup.children[0];
      this.trapVisualGroup.remove(child);
      child.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    }
    this.trapMeshes = [];

    for (const trap of boardTraps) {
      const cell = OUTER_TRACK[trap.trackIndex];
      if (!cell) continue;

      const tGroup = new THREE.Group();
      tGroup.position.set(cell.x, 0.022, cell.z);

      const core = new THREE.Mesh(
        new THREE.CircleGeometry(0.38, 12),
        new THREE.MeshStandardMaterial({
          color: 0xff4500,
          emissive: 0xff3300,
          emissiveIntensity: 1.75,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      );
      core.rotation.x = -Math.PI / 2;
      tGroup.add(core);

      const crackRing = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.46, 6),
        new THREE.MeshStandardMaterial({
          color: 0xfde047,
          emissive: 0xf97316,
          emissiveIntensity: 2.0,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
        })
      );
      crackRing.rotation.x = -Math.PI / 2;
      crackRing.position.y = 0.006;
      tGroup.add(crackRing);

      this.trapVisualGroup.add(tGroup);
      this.trapMeshes.push({ group: tGroup, crackRing, core });
    }
  }

  applyGraphicsPreset(preset) {
    this.worldEnvironments?.applyGraphicsPreset(preset);
  }

  update(dt, elapsed) {
    // 4 biểu tượng góc chuồng xoay & bồng bềnh
    for (const ca of this.cornerAccents) {
      ca.group.rotation.y = elapsed * 1.15 + ca.phase;
      ca.group.position.y = ca.baseY + Math.sin(elapsed * 2.4 + ca.phase) * 0.08;
    }

    // 4 cột nguyên tố Thánh Điện phát sáng luân phiên
    for (const p of this.sanctuaryPillars) {
      const wave = Math.sin(elapsed * 2.4 - p.index * (Math.PI / 2)) * 0.5 + 0.5;
      p.mat.emissiveIntensity = 0.2 + wave * 0.55;
      p.crystal.rotation.y = elapsed * 1.6 + p.index;
      p.crystal.position.y = CENTER_DAIS_HEIGHT + 0.6 + wave * 0.08;
    }

    // Xoay nhẹ Thánh Vật trung tâm
    if (this.nexusGroup) {
      this.nexusGroup.rotation.y = elapsed * 0.72;
      this.nexusGroup.position.y = CENTER_DAIS_HEIGHT + 0.16 + Math.sin(elapsed * 2.1) * 0.08;
      if (this.nexusGroup.scale.x > 1.001) {
        const s = THREE.MathUtils.lerp(this.nexusGroup.scale.x, 1, 0.08);
        this.nexusGroup.scale.setScalar(s);
      }
      const ringA = this.nexusGroup.getObjectByName('nexus_ring_a');
      const ringB = this.nexusGroup.getObjectByName('nexus_ring_b');
      if (ringA) ringA.rotation.x = elapsed * 1.2;
      if (ringB) ringB.rotation.z = -elapsed * 1.5;
    }

    if (this.destinationMarker?.visible) {
      this.destinationBeacon.position.y = 0.9 + Math.sin(elapsed * 6) * 0.14;
      this.destinationBeacon.rotation.y = elapsed * 2.5;
      const pulse = 1 + Math.sin(elapsed * 6) * 0.08;
      this.destinationRing.scale.setScalar(pulse);
    }

    for (const tm of this.trapMeshes) {
      tm.crackRing.rotation.z = elapsed * 1.4;
      const pulse = 0.92 + Math.sin(elapsed * 5.5) * 0.1;
      tm.core.scale.setScalar(pulse);
    }

    for (let i = 0; i < this.validDestRings.length; i++) {
      const r = this.validDestRings[i];
      if (r.visible) {
        const p = 0.94 + Math.sin(elapsed * 5 + i) * 0.1;
        r.scale.setScalar(p);
      }
    }

    this.worldEnvironments?.update(dt, elapsed);
  }
}
