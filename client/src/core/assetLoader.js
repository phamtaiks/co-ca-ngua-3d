import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { FACTION_LIST } from '../../../shared/factions.js';
import { attachTouchHitbox, createFactionHorse } from '../scene/HorseSculpt.js';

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
        if (
          child.userData?.isHitbox ||
          child.userData?.noShadow ||
          child.name.startsWith('anim_bagua') ||
          child.name.startsWith('anim_lava')
        ) {
          child.castShadow = false;
          child.receiveShadow = false;
        } else {
          child.castShadow = true;
          child.receiveShadow = true;
        }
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
   * Tượng chiến mã điêu khắc 3D cao cấp theo từng phe (ExtrudeGeometry + LatheGeometry + PBR + Touch Hitbox).
   */
  createFallbackPiece(faction) {
    const sculpted = createFactionHorse(faction.id);
    const normalized = this.normalizeModel(sculpted, faction.targetHeight || 1.56);
    attachTouchHitbox(normalized);
    return normalized;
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
          attachTouchHitbox(normalized);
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
