import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

class AssetLoader {
  constructor() {
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('/draco/gltf/');

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    /** @type {Map<string, Promise<THREE.Object3D>>} */
    this.templateCache = new Map();
  }

  /**
   * Chuẩn hóa model về chiều cao targetHeight và đặt đáy chạm chính xác y = 0.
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
   * Tạo mô hình chiến mã tạm thời mang phong cách riêng theo từng phe khi chưa có file .glb.
   */
  createFallbackPiece(faction) {
    const root = new THREE.Group();
    root.name = `fallback_${faction.id}`;

    const primaryMat = new THREE.MeshStandardMaterial({
      color: faction.color,
      roughness: 0.32,
      metalness: 0.35,
    });

    const accentMat = new THREE.MeshStandardMaterial({
      color: faction.accentColor,
      roughness: 0.22,
      metalness: 0.72,
      emissive: new THREE.Color(faction.accentColor),
      emissiveIntensity: 0.22,
    });

    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x182032,
      roughness: 0.45,
      metalness: 0.5,
    });

    // Đế quân cờ 2 tầng
    const baseBottom = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.14, 24), darkMat);
    baseBottom.position.y = 0.07;
    root.add(baseBottom);

    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 10, 28), accentMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.14;
    root.add(baseRing);

    const baseTop = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.14, 24), primaryMat);
    baseTop.position.y = 0.21;
    root.add(baseTop);

    // Thân chiến mã cách điệu
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.31, 0.46, 16), primaryMat);
    torso.position.y = 0.51;
    root.add(torso);

    // Cổ ngựa vươn chéo về phía trước (+Z)
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.46, 14), primaryMat);
    neck.position.set(0, 0.86, 0.06);
    neck.rotation.x = 0.28;
    root.add(neck);

    // Đầu & mõm ngựa
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.38), primaryMat);
    head.position.set(0, 1.07, 0.2);
    head.rotation.x = 0.35;
    root.add(head);

    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), accentMat);
    muzzle.position.set(0, 0.99, 0.39);
    muzzle.rotation.x = 0.35;
    root.add(muzzle);

    // Bờm phát sáng chạy dọc cổ
    const mane = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.48, 0.14), accentMat);
    mane.position.set(0, 0.92, -0.06);
    mane.rotation.x = 0.22;
    root.add(mane);

    // Đôi tai nhọn
    const earGeo = new THREE.ConeGeometry(0.055, 0.17, 6);
    const leftEar = new THREE.Mesh(earGeo, accentMat);
    leftEar.position.set(-0.08, 1.24, 0.11);
    leftEar.rotation.z = 0.16;
    root.add(leftEar);

    const rightEar = new THREE.Mesh(earGeo, accentMat);
    rightEar.position.set(0.08, 1.24, 0.11);
    rightEar.rotation.z = -0.16;
    root.add(rightEar);

    // Điểm nhấn biểu trưng theo từng phe
    if (faction.id === 'tutien') {
      // Huy hiệu phi kiếm phía sau lưng
      const sword = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), accentMat);
      sword.scale.set(0.35, 1.8, 0.25);
      sword.position.set(0, 0.95, -0.2);
      root.add(sword);
    } else if (faction.id === 'suthi') {
      // Cặp sừng Hỏa Ngục cong lên
      const hornGeo = new THREE.ConeGeometry(0.045, 0.24, 8);
      const hornL = new THREE.Mesh(hornGeo, accentMat);
      hornL.position.set(-0.14, 1.24, 0.16);
      hornL.rotation.set(0.2, 0, 0.48);
      root.add(hornL);

      const hornR = new THREE.Mesh(hornGeo, accentMat);
      hornR.position.set(0.14, 1.24, 0.16);
      hornR.rotation.set(0.2, 0, -0.48);
      root.add(hornR);
    } else if (faction.id === 'robot') {
      // Kính ngắm Sci-Fi trước trán
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.12), accentMat);
      visor.position.set(0, 1.11, 0.34);
      root.add(visor);
    } else if (faction.id === 'vutru') {
      // Vòng tinh vân bao quanh chiến mã
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.024, 8, 28), accentMat);
      halo.position.set(0, 0.85, 0);
      halo.rotation.set(Math.PI * 0.38, 0.25, 0);
      root.add(halo);
    }

    return this.normalizeModel(root, faction.targetHeight || 1.45);
  }

  /**
   * Nạp template GLB (có cache theo faction.id) hoặc fallback nếu file chưa tồn tại.
   */
  async getFactionTemplate(faction) {
    const cacheKey = `${faction.id}:${faction.modelPath}`;

    if (!this.templateCache.has(cacheKey)) {
      const loadPromise = (async () => {
        try {
          const response = await fetch(faction.modelPath, { method: 'HEAD' });
          const contentType = response.headers.get('content-type') || '';
          if (!response.ok || contentType.includes('text/html')) {
            throw new Error(`Model chưa có sẵn (${response.status})`);
          }

          const gltf = await this.gltfLoader.loadAsync(faction.modelPath);
          const normalized = this.normalizeModel(gltf.scene, faction.targetHeight || 1.45);
          normalized.userData.isFallback = false;
          normalized.userData.animations = gltf.animations || [];
          return normalized;
        } catch {
          console.info(
            `[AssetLoader] Chưa tìm thấy ${faction.modelPath}, sử dụng mô hình tạm cho phe "${faction.name}".`
          );
          const fallback = this.createFallbackPiece(faction);
          fallback.userData.isFallback = true;
          fallback.userData.animations = [];
          return fallback;
        }
      })();

      this.templateCache.set(cacheKey, loadPromise);
    }

    return this.templateCache.get(cacheKey);
  }

  /**
   * Nhân bản 1 quân cờ bằng SkeletonUtils.clone để hỗ trợ cả SkinnedMesh.
   */
  async cloneFactionPiece(faction) {
    const template = await this.getFactionTemplate(faction);
    const clone = SkeletonUtils.clone(template);
    clone.userData = {
      ...template.userData,
      factionId: faction.id,
    };
    return clone;
  }

  dispose() {
    this.dracoLoader.dispose();
    this.templateCache.clear();
  }
}

export const assetLoader = new AssetLoader();
