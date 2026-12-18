import * as THREE from 'three';
import { BOARD_SIZE, FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import {
  CENTER_DAIS_HEIGHT,
  FACTION_TRACK_CONFIG,
  OUTER_TRACK,
} from '../../../shared/boardLayout.js';

function createStepNumberTexture(stepNumber, bgHex, accentHex) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 128, 128);

  // Viền sáng bên trong mặt bậc
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 112, 112);

  // Số bậc 1 -> 6
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 8;
  ctx.fillText(String(stepNumber), 64, 68);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class BoardBuilder {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'board_root';
    this.centerCrystal = null;
    this.destinationMarker = null;
    this.destinationRing = null;
    this.destinationBeacon = null;

    this.buildBase();
    this.buildCornerStables();
    this.buildOuterTrack();
    this.buildHomeLadders();
    this.buildCenterDais();
    this.buildDestinationMarker();

    this.scene.add(this.root);
  }

  buildBase() {
    const outerSpan = BOARD_SIZE + 1.8;
    const baseHeight = 0.85;

    const baseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(outerSpan, baseHeight, outerSpan),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.52,
        metalness: 0.4,
      })
    );
    baseMesh.position.y = -baseHeight / 2 - 0.03;
    baseMesh.receiveShadow = true;
    this.root.add(baseMesh);

    // Mặt sàn chính ngay dưới các ô
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_SIZE + 0.6, 0.06, BOARD_SIZE + 0.6),
      new THREE.MeshStandardMaterial({
        color: 0x162033,
        roughness: 0.68,
        metalness: 0.25,
      })
    );
    deck.position.y = -0.05;
    deck.receiveShadow = true;
    this.root.add(deck);

    // Khung viền vàng đồng nổi bật quanh bàn cờ
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xd9a84e,
      roughness: 0.28,
      metalness: 0.82,
    });
    const rimT = 0.28;
    const rimH = 0.28;
    const half = outerSpan / 2;

    const rimN = new THREE.Mesh(new THREE.BoxGeometry(outerSpan + 0.16, rimH, rimT), rimMat);
    rimN.position.set(0, 0.03, -half);
    const rimS = rimN.clone();
    rimS.position.z = half;

    const rimW = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, outerSpan + 0.16), rimMat);
    rimW.position.set(-half, 0.03, 0);
    const rimE = rimW.clone();
    rimE.position.x = half;

    this.root.add(rimN, rimS, rimW, rimE);
  }

  buildCornerStables() {
    for (const faction of FACTION_LIST) {
      const cfg = FACTION_TRACK_CONFIG[faction.id];
      const { x, z } = faction.stableCenter;

      const zoneMat = new THREE.MeshStandardMaterial({
        color: faction.color,
        roughness: 0.48,
        metalness: 0.28,
      });

      const innerMat = new THREE.MeshStandardMaterial({
        color: 0x0b1324,
        roughness: 0.62,
        metalness: 0.25,
      });

      const glowMat = new THREE.MeshStandardMaterial({
        color: faction.accentColor,
        emissive: new THREE.Color(faction.accentColor),
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.7,
      });

      // Khu đất chuồng 5.3x5.3 (tách gọn khỏi đường đi ±1)
      const outerPad = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.05, 5.3), zoneMat);
      outerPad.position.set(x, -0.025, z);
      outerPad.receiveShadow = true;
      this.root.add(outerPad);

      const innerPad = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.055, 4.75), innerMat);
      innerPad.position.set(x, -0.022, z);
      innerPad.receiveShadow = true;
      this.root.add(innerPad);

      // 4 bệ đứng trong chuồng (mặt trên ở đúng y = 0)
      for (const slot of cfg.stableSlots) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.64, 0.04, 24), zoneMat);
        disc.position.set(slot.x, -0.02, slot.z);
        disc.receiveShadow = true;
        this.root.add(disc);

        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.032, 8, 28), glowMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(slot.x, 0.006, slot.z);
        this.root.add(ring);
      }

      // Trụ năng lượng góc ngoài tăng nhận diện 4 giới
      const cornerX = x + Math.sign(x) * 2.35;
      const cornerZ = z + Math.sign(z) * 2.35;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.75, 8), zoneMat);
      pillar.position.set(cornerX, 0.375, cornerZ);
      pillar.castShadow = true;
      this.root.add(pillar);

      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
      orb.position.set(cornerX, 0.92, cornerZ);
      this.root.add(orb);
    }
  }

  buildOuterTrack() {
    const tileGeo = new THREE.BoxGeometry(0.86, 0.06, 0.86);
    const frameGeo = new THREE.BoxGeometry(0.92, 0.03, 0.92);

    const neutralMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.42,
      metalness: 0.14,
    });

    const neutralGlowFrameMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.5,
    });

    const elbowFrameMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xca8a04,
      emissiveIntensity: 0.55,
      roughness: 0.28,
      metalness: 0.6,
    });

    const factionTileMats = {};
    const factionGlowMats = {};
    for (const f of FACTION_LIST) {
      factionTileMats[f.id] = new THREE.MeshStandardMaterial({
        color: f.color,
        roughness: 0.35,
        metalness: 0.25,
      });
      factionGlowMats[f.id] = new THREE.MeshStandardMaterial({
        color: f.accentColor,
        emissive: new THREE.Color(f.accentColor),
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.65,
      });
    }

    for (const cell of OUTER_TRACK) {
      let topMat = neutralMat;
      let frameMat = cell.isElbow ? elbowFrameMat : neutralGlowFrameMat;

      if (cell.startFactionId) {
        topMat = factionTileMats[cell.startFactionId];
        frameMat = factionGlowMats[cell.startFactionId];
      } else if (cell.homeEntryFactionId) {
        frameMat = factionGlowMats[cell.homeEntryFactionId];
      }

      // Viền phát sáng nhẹ dưới mỗi ô
      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.position.set(cell.x, -0.025, cell.z);
      this.root.add(frame);

      // Mặt ô chính (mặt trên nằm chính xác tại y = 0)
      const tile = new THREE.Mesh(tileGeo, topMat);
      tile.position.set(cell.x, -0.03, cell.z);
      tile.receiveShadow = true;
      this.root.add(tile);

      // Vòng dấu ấn đặc biệt cho ô xuất phát & ô cửa chuồng
      if (cell.startFactionId) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.24, 0.34, 20),
          factionGlowMats[cell.startFactionId]
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(cell.x, 0.005, cell.z);
        this.root.add(ring);
      } else if (cell.homeEntryFactionId) {
        const f = FACTIONS[cell.homeEntryFactionId];
        const gateDiamond = new THREE.Mesh(
          new THREE.RingGeometry(0.16, 0.3, 4),
          new THREE.MeshStandardMaterial({
            color: f.color,
            emissive: new THREE.Color(f.color),
            emissiveIntensity: 0.5,
            roughness: 0.3,
          })
        );
        gateDiamond.rotation.x = -Math.PI / 2;
        gateDiamond.position.set(cell.x, 0.005, cell.z);
        this.root.add(gateDiamond);
      }
    }
  }

  buildHomeLadders() {
    for (const faction of FACTION_LIST) {
      const cfg = FACTION_TRACK_CONFIG[faction.id];
      const sideMat = new THREE.MeshStandardMaterial({
        color: faction.color,
        roughness: 0.38,
        metalness: 0.32,
      });

      for (const rung of cfg.homeSteps) {
        const blockHeight = rung.y + 0.04;
        const topTexture = createStepNumberTexture(rung.step, faction.hexColor, faction.accentHex);
        const topMat = new THREE.MeshStandardMaterial({
          map: topTexture,
          roughness: 0.32,
          metalness: 0.2,
          emissive: new THREE.Color(faction.color),
          emissiveIntensity: 0.14,
        });

        // BoxGeometry materials order: +x, -x, +y (top), -y, +z, -z
        const materials = [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
        const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(0.84, blockHeight, 0.84), materials);
        // Mặt trên bậc thang đặt chính xác ở y = rung.y
        stepMesh.position.set(rung.x, rung.y - blockHeight / 2, rung.z);
        stepMesh.castShadow = true;
        stepMesh.receiveShadow = true;
        this.root.add(stepMesh);
      }
    }
  }

  buildCenterDais() {
    // Đài trung tâm Tứ Giới ở (0, 0, 0) cao hơn bậc 6
    const dais = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.82, CENTER_DAIS_HEIGHT, 8),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.3,
        metalness: 0.72,
      })
    );
    dais.position.set(0, CENTER_DAIS_HEIGHT / 2 - 0.02, 0);
    dais.castShadow = true;
    dais.receiveShadow = true;
    this.root.add(dais);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.66, 0.05, 10, 32),
      new THREE.MeshStandardMaterial({
        color: 0xf5d061,
        emissive: 0xb45309,
        emissiveIntensity: 0.35,
        roughness: 0.22,
        metalness: 0.88,
      })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.set(0, CENTER_DAIS_HEIGHT - 0.02, 0);
    this.root.add(goldRing);

    // 4 viên ngọc đại diện 4 giới quanh đài
    const gems = [
      { id: 'tutien', x: -0.52, z: 0 },
      { id: 'suthi', x: 0, z: -0.52 },
      { id: 'robot', x: 0.52, z: 0 },
      { id: 'vutru', x: 0, z: 0.52 },
    ];
    for (const g of gems) {
      const f = FACTIONS[g.id];
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({
          color: f.color,
          emissive: new THREE.Color(f.color),
          emissiveIntensity: 0.7,
          roughness: 0.2,
          metalness: 0.5,
        })
      );
      gem.position.set(g.x, CENTER_DAIS_HEIGHT + 0.06, g.z);
      this.root.add(gem);
    }

    // Tinh thể trung tâm xoay lơ lửng
    this.centerCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 0),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0x6366f1,
        emissiveIntensity: 0.7,
        roughness: 0.14,
        metalness: 0.85,
      })
    );
    this.centerCrystal.position.set(0, CENTER_DAIS_HEIGHT + 0.72, 0);
    this.centerCrystal.castShadow = true;
    this.root.add(this.centerCrystal);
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
        emissiveIntensity: 0.8,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.destinationBeacon.rotation.x = Math.PI;
    this.destinationBeacon.position.y = 0.95;
    this.destinationMarker.add(this.destinationBeacon);

    this.root.add(this.destinationMarker);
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
    if (!this.centerCrystal) return;
    const f = FACTIONS[factionId];
    if (f) {
      this.centerCrystal.material.emissive.setHex(f.color);
    }
    this.centerCrystal.scale.setScalar(1.48);
  }

  update(elapsed) {
    if (this.centerCrystal) {
      this.centerCrystal.rotation.y = elapsed * 0.95;
      this.centerCrystal.position.y = CENTER_DAIS_HEIGHT + 0.72 + Math.sin(elapsed * 2.2) * 0.1;
      if (this.centerCrystal.scale.x > 1.001) {
        const s = THREE.MathUtils.lerp(this.centerCrystal.scale.x, 1, 0.08);
        this.centerCrystal.scale.setScalar(s);
      }
    }

    if (this.destinationMarker?.visible) {
      this.destinationBeacon.position.y = 0.9 + Math.sin(elapsed * 6) * 0.14;
      this.destinationBeacon.rotation.y = elapsed * 2.5;
      const pulse = 1 + Math.sin(elapsed * 6) * 0.08;
      this.destinationRing.scale.setScalar(pulse);
    }
  }
}
