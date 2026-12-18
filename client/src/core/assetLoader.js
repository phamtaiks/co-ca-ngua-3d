import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { FACTION_LIST } from '../../../shared/factions.js';

class AssetLoader {
  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/draco/gltf/');

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    /** @type {Map<string, Promise<THREE.Object3D>>} */
    this.templateCache = new Map();
    /** @type {Map<string, 'glb' | 'fallback'>} */
    this.statusReport = new Map();
  }

  /**
   * Chuẩn hóa chiều cao model về targetHeight và đặt đáy chạm chính xác y = 0.
   */
  normalizeModel(object, targetHeight = 1.45) {
    const wrapper = new THREE.Group();
    wrapper.add(object);

    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    const size = new THREE.Vector3();
    box.getSize(size);

    if (size.y > 0.0001) {
      const scale = targetHeight / size.y;
      object.scale.multiplyScalar(scale);
    }

    object.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(object);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    object.position.x -= center.x;
    object.position.z -= center.z;
    object.position.y -= scaledBox.min.y;

    wrapper.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    wrapper.updateMatrixWorld(true);
    return wrapper;
  }

  /**
   * Thử nạp file GLB thật với Draco; trả về null nếu chưa có file.
   */
  async tryLoadGLB(modelPath) {
    const response = await fetch(modelPath, { method: 'HEAD' });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || contentType.includes('text/html')) {
      return null;
    }
    return await this.gltfLoader.loadAsync(modelPath);
  }

  logAssetStatus(modelPath, mode, label) {
    this.statusReport.set(modelPath, mode);
    if (mode === 'glb') {
      console.info(`[AssetLoader] ✅ Đã nạp GLB thật: ${modelPath} (${label})`);
    } else {
      console.info(
        `[AssetLoader] 🗿 Dùng tượng fallback: ${modelPath} (${label}) — đặt file .glb vào client/public${modelPath} để thay thế.`
      );
    }
  }

  /**
   * Tượng chiến mã dự phòng có bệ điêu khắc, giáp ngực, bờm chiến và điểm nhấn từng giới.
   */
  createFallbackPiece(faction) {
    const root = new THREE.Group();
    root.name = `statue_${faction.id}`;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: faction.color,
      roughness: 0.28,
      metalness: 0.48,
    });

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.34,
      metalness: 0.78,
    });

    const trimMat = new THREE.MeshStandardMaterial({
      color: faction.accentColor,
      roughness: 0.2,
      metalness: 0.85,
      emissive: new THREE.Color(faction.accentColor),
      emissiveIntensity: 0.32,
    });

    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(faction.accentColor),
      emissiveIntensity: 1.4,
      roughness: 0.1,
    });

    // 1. Đế tượng chiến mã 3 tầng dạng bát giác viền kim loại
    const plinthLower = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.1, 8), armorMat);
    plinthLower.position.y = 0.05;
    root.add(plinthLower);

    const plinthRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.028, 10, 24), trimMat);
    plinthRing.rotation.x = Math.PI / 2;
    plinthRing.position.y = 0.11;
    root.add(plinthRing);

    const plinthMid = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.12, 16), bodyMat);
    plinthMid.position.y = 0.17;
    root.add(plinthMid);

    const plinthCap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.06, 16), armorMat);
    plinthCap.position.y = 0.25;
    root.add(plinthCap);

    // 2. Thân và giáp ngực chiến mã
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.36, 12), armorMat);
    chest.scale.set(0.92, 1, 1.15);
    chest.position.set(0, 0.45, 0.02);
    root.add(chest);

    const breastplate = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 12), bodyMat);
    breastplate.scale.set(0.95, 1.15, 0.85);
    breastplate.position.set(0, 0.56, 0.12);
    root.add(breastplate);

    // Giáp vai 2 bên (pauldrons)
    const pauldronGeo = new THREE.SphereGeometry(0.14, 12, 10);
    const leftPauldron = new THREE.Mesh(pauldronGeo, trimMat);
    leftPauldron.scale.set(0.75, 1.05, 1.25);
    leftPauldron.position.set(-0.21, 0.57, 0.05);
    leftPauldron.rotation.z = 0.3;
    root.add(leftPauldron);

    const rightPauldron = leftPauldron.clone();
    rightPauldron.position.x = 0.21;
    rightPauldron.rotation.z = -0.3;
    root.add(rightPauldron);

    // Huy hiệu năng lượng trước ngực
    const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), trimMat);
    chestGem.position.set(0, 0.58, 0.29);
    root.add(chestGem);

    // 3. Cổ ngựa uốn cong 2 đoạn uyển chuyển
    const lowerNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.21, 0.32, 12), bodyMat);
    lowerNeck.position.set(0, 0.78, 0.06);
    lowerNeck.rotation.x = 0.18;
    root.add(lowerNeck);

    const upperNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.16, 0.28, 12), bodyMat);
    upperNeck.position.set(0, 0.99, 0.12);
    upperNeck.rotation.x = 0.42;
    root.add(upperNeck);

    // 4. Đầu ngựa đội giáp mặt (chamfron) + mõm chiseled
    const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), bodyMat);
    cranium.scale.set(0.85, 0.95, 1.25);
    cranium.position.set(0, 1.13, 0.2);
    root.add(cranium);

    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.115, 0.28, 8), armorMat);
    snout.rotation.x = Math.PI * 0.58;
    snout.position.set(0, 1.03, 0.36);
    root.add(snout);

    const chamfron = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.26), trimMat);
    chamfron.rotation.x = 0.32;
    chamfron.position.set(0, 1.13, 0.31);
    root.add(chamfron);

    // Đôi mắt phát sáng
    const eyeGeo = new THREE.SphereGeometry(0.028, 8, 8);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.11, 1.14, 0.26);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.11;
    root.add(eyeL, eyeR);

    // Bờm chiến xếp lớp dọc sau cổ
    for (let i = 0; i < 4; i++) {
      const crestFin = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 5), trimMat);
      crestFin.position.set(0, 1.12 - i * 0.13, 0.04 - i * 0.055);
      crestFin.rotation.x = -0.85;
      root.add(crestFin);
    }

    // Đôi tai nhọn hướng lên
    const earGeo = new THREE.ConeGeometry(0.045, 0.17, 6);
    const earL = new THREE.Mesh(earGeo, bodyMat);
    earL.position.set(-0.08, 1.29, 0.15);
    earL.rotation.set(-0.15, 0, 0.18);
    const earR = earL.clone();
    earR.position.x = 0.08;
    earR.rotation.z = -0.18;
    root.add(earL, earR);

    // 5. Trang bị đặc trưng 4 Thế Giới
    if (faction.id === 'tutien') {
      // Cặp phi kiếm lơ lửng sau lưng + vầng hào quang kiếm đạo
      const bladeGeo = new THREE.OctahedronGeometry(0.08, 0);
      const bladeL = new THREE.Mesh(bladeGeo, trimMat);
      bladeL.scale.set(0.32, 2.7, 0.22);
      bladeL.position.set(-0.18, 0.94, -0.18);
      bladeL.rotation.z = 0.22;

      const bladeR = bladeL.clone();
      bladeR.position.x = 0.18;
      bladeR.rotation.z = -0.22;
      root.add(bladeL, bladeR);
    } else if (faction.id === 'suthi') {
      // Cặp sừng Chiến Thần Hỏa Ngục + gai giáp lưng
      const hornGeo = new THREE.ConeGeometry(0.042, 0.28, 7);
      const hornL = new THREE.Mesh(hornGeo, trimMat);
      hornL.position.set(-0.15, 1.3, 0.21);
      hornL.rotation.set(0.35, 0, 0.58);

      const hornR = hornL.clone();
      hornR.position.x = 0.15;
      hornR.rotation.z = -0.58;
      root.add(hornL, hornR);
    } else if (faction.id === 'robot') {
      // Kính ngắm hologram + cặp ăng-ten Sci-Fi + động cơ phản lực sau lưng
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.14), eyeMat);
      visor.position.set(0, 1.13, 0.31);
      root.add(visor);

      const thruster = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.12), armorMat);
      thruster.position.set(0, 0.66, -0.2);
      root.add(thruster);
    } else if (faction.id === 'vutru') {
      // Vòng quỹ đạo tinh vân nghiêng bao quanh chiến mã
      const orbitRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.02, 8, 32), trimMat);
      orbitRing.position.set(0, 0.86, 0.04);
      orbitRing.rotation.set(Math.PI * 0.36, 0.3, 0);
      root.add(orbitRing);
    }

    return this.normalizeModel(root, faction.targetHeight || 1.45);
  }

  /**
   * Thánh vật trung tâm fallback khi chưa có /models/center_nexus.glb.
   */
  createFallbackCenterNexus() {
    const group = new THREE.Group();
    group.name = 'fallback_center_nexus';

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x6366f1,
      emissiveIntensity: 0.75,
      roughness: 0.12,
      metalness: 0.88,
    });

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), coreMat);
    core.scale.set(0.85, 1.5, 0.85);
    core.position.y = 0.95;
    core.name = 'nexus_core';
    group.add(core);

    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xf5d061,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.9,
    });

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 10, 36), ringMat);
    ringA.position.y = 0.95;
    ringA.name = 'nexus_ring_a';
    group.add(ringA);

    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.028, 10, 32), ringMat);
    ringB.position.y = 0.95;
    ringB.rotation.x = Math.PI / 2;
    ringB.name = 'nexus_ring_b';
    group.add(ringB);

    // 4 viên nguyên tố bay quanh lõi
    const orbitals = new THREE.Group();
    orbitals.position.y = 0.95;
    orbitals.name = 'nexus_orbitals';

    FACTION_LIST.forEach((f, idx) => {
      const angle = (idx / 4) * Math.PI * 2;
      const shard = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({
          color: f.color,
          emissive: new THREE.Color(f.color),
          emissiveIntensity: 0.9,
          roughness: 0.18,
          metalness: 0.5,
        })
      );
      shard.position.set(Math.cos(angle) * 0.72, 0, Math.sin(angle) * 0.72);
      orbitals.add(shard);
    });
    group.add(orbitals);

    return this.normalizeModel(group, 1.55);
  }

  /**
   * Nạp và cache template quân cờ theo phe.
   */
  async getFactionTemplate(faction) {
    const cacheKey = `${faction.id}:${faction.modelPath}`;

    if (!this.templateCache.has(cacheKey)) {
      const loadPromise = (async () => {
        try {
          const gltf = await this.tryLoadGLB(faction.modelPath);
          if (!gltf) throw new Error('Not found');

          const normalized = this.normalizeModel(gltf.scene, faction.targetHeight || 1.45);
          normalized.userData.isFallback = false;
          normalized.userData.animations = gltf.animations || [];
          this.logAssetStatus(faction.modelPath, 'glb', faction.name);
          return normalized;
        } catch {
          const fallback = this.createFallbackPiece(faction);
          fallback.userData.isFallback = true;
          fallback.userData.animations = [];
          this.logAssetStatus(faction.modelPath, 'fallback', faction.name);
          return fallback;
        }
      })();

      this.templateCache.set(cacheKey, loadPromise);
    }

    return this.templateCache.get(cacheKey);
  }

  /**
   * Nạp /models/center_nexus.glb hoặc dùng Thánh Vật 4 nguyên tố fallback.
   */
  async loadCenterNexus(targetHeight = 1.55) {
    const modelPath = '/models/center_nexus.glb';
    const cacheKey = `nexus:${modelPath}`;

    if (!this.templateCache.has(cacheKey)) {
      const loadPromise = (async () => {
        try {
          const gltf = await this.tryLoadGLB(modelPath);
          if (!gltf) throw new Error('Not found');

          const normalized = this.normalizeModel(gltf.scene, targetHeight);
          normalized.userData.isFallback = false;
          this.logAssetStatus(modelPath, 'glb', 'Thánh Điện Trung Tâm');
          return normalized;
        } catch {
          const fallback = this.createFallbackCenterNexus();
          fallback.userData.isFallback = true;
          this.logAssetStatus(modelPath, 'fallback', 'Thánh Điện Trung Tâm');
          return fallback;
        }
      })();

      this.templateCache.set(cacheKey, loadPromise);
    }

    const template = await this.templateCache.get(cacheKey);
    return SkeletonUtils.clone(template);
  }

  async cloneFactionPiece(faction) {
    const template = await this.getFactionTemplate(faction);
    const clone = SkeletonUtils.clone(template);
    clone.userData = {
      ...template.userData,
      factionId: faction.id,
    };
    return clone;
  }

  getStatusSummary() {
    return Object.fromEntries(this.statusReport.entries());
  }

  dispose() {
    this.dracoLoader.dispose();
    this.templateCache.clear();
  }
}

export const assetLoader = new AssetLoader();
