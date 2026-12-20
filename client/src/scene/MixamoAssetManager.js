import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const MODEL_BASE_PATH = '/models/suthi';

const RIG_SPECS = {
  boss: {
    targetHeight: 9.5,
    files: {
      idle: 'boss_idle.fbx',
      roar: 'boss_roar.fbx',
      attack: 'boss_attack.fbx',
      smash: 'boss_smash.fbx',
      jump: 'boss_jump.fbx',
      die: 'boss_die.fbx',
    },
    style: 'magma_boss',
  },
  knight: {
    targetHeight: 2.8,
    files: {
      idle: 'knight_idle.fbx',
      run: 'knight_run.fbx',
      attack: 'knight_attack.fbx',
      skill: 'knight_skill.fbx',
      roll: 'knight_roll.fbx',
      hit: 'knight_hit.fbx',
    },
    style: 'knight',
  },
  archer: {
    targetHeight: 2.75,
    files: {
      idle: 'archer_idle.fbx',
      run: 'archer_run.fbx',
      attack: 'archer_attack.fbx',
      skill: 'archer_skill.fbx',
      roll: 'archer_roll.fbx',
      hit: 'archer_hit.fbx',
    },
    fallbackRig: 'knight',
    style: 'archer',
  },
};

const fbxLoader = new FBXLoader();
const rigCache = new Map(); // rigKey -> Promise<RigData | null>

function normalizeBoneName(name) {
  return String(name || '').replace(/^mixamorig\d*:/i, 'mixamorig');
}

function hasRenderableMesh(object) {
  let found = false;
  object?.traverse((child) => {
    if (child.isMesh || child.isSkinnedMesh) found = true;
  });
  return found;
}

function normalizeHierarchyBoneNames(root) {
  root?.traverse((node) => {
    if (node.name) {
      node.name = normalizeBoneName(node.name);
    }
  });
}

/**
 * Chuẩn hóa tên track bone & triệt tiêu trôi root-motion ngang (X/Z) trên Hips
 * để hoạt ảnh chạy/nhảy/đập đất lặp mượt tại chỗ, khớp 100% tọa độ vật lý 3D.
 */
function sanitizeAnimationClip(rawClip, clipName) {
  if (!rawClip) return null;
  const clip = rawClip.clone();
  clip.name = clipName;

  for (const track of clip.tracks) {
    const dotIdx = track.name.indexOf('.');
    if (dotIdx > 0) {
      const nodePart = normalizeBoneName(track.name.slice(0, dotIdx));
      const propPart = track.name.slice(dotIdx);
      track.name = nodePart + propPart;

      // Giữ lại nhún dọc Y của Hips nhưng cố định X/Z gốc để nhân vật không bị trượt rời tâm
      if (/hips$/i.test(nodePart) && propPart === '.position' && track.values?.length >= 3) {
        const vals = track.values;
        const baseX = vals[0];
        const baseZ = vals[2];
        for (let i = 0; i < vals.length; i += 3) {
          vals[i] = baseX;
          vals[i + 2] = baseZ;
        }
      }
    }
  }
  return clip;
}

function loadSingleFbx(url) {
  return new Promise((resolve) => {
    fbxLoader.load(
      url,
      (fbx) => resolve(fbx),
      undefined,
      () => resolve(null)
    );
  });
}

/**
 * Tinh chỉnh vật liệu từ FBX Mixamo (tránh bị đen thui hoặc bóng nhựa) + hóa trang Ma Vương Dung Nham.
 */
function applyMixamoMaterials(root, style = 'knight', tintHex = null) {
  root.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    child.frustumCulled = false;

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const upgraded = mats.map((orig) => {
      if (!orig) return orig;

      if (style === 'magma_boss') {
        // Đá núi lửa xám than sáng vừa phải để nổi rõ khối cơ bắp + ánh dung nham đỏ cam rõ nét
        const bossBaseColor = orig.map
          ? new THREE.Color(0x9a6d5e)
          : new THREE.Color(0x6e4b42);
        const std = new THREE.MeshStandardMaterial({
          map: orig.map || null,
          normalMap: orig.normalMap || null,
          color: bossBaseColor,
          emissive: new THREE.Color(0xff4500),
          emissiveIntensity: 0.32,
          roughness: 0.62,
          metalness: 0.22,
          envMapIntensity: 0.95,
        });
        orig.dispose?.();
        return std;
      }

      // Hiệp sĩ / Cung thủ: sáng rõ giáp sắt ánh kim đẹp dưới RoomEnvironment, không bị tối đục
      const baseColor = orig.color ? orig.color.clone() : new THREE.Color(0xffffff);
      const lum = baseColor.r * 0.299 + baseColor.g * 0.587 + baseColor.b * 0.114;
      if (!orig.map && lum < 0.45) {
        baseColor.lerp(new THREE.Color(0xcbd5e1), 0.62);
      } else if (orig.map && lum < 0.72) {
        // Khi có diffuse texture gốc từ Mixamo, nâng color lên sáng để texture hiển thị trung thực
        baseColor.lerp(new THREE.Color(0xffffff), 0.7);
      }
      if (tintHex) {
        baseColor.lerp(new THREE.Color(tintHex), 0.28);
      }

      const std = new THREE.MeshStandardMaterial({
        map: orig.map || null,
        normalMap: orig.normalMap || null,
        color: baseColor,
        emissive: tintHex ? new THREE.Color(tintHex) : new THREE.Color(0x2d1c10),
        emissiveIntensity: tintHex ? 0.16 : 0.08,
        roughness: 0.55,
        metalness: 0.35,
        envMapIntensity: 1.25,
      });
      orig.dispose?.();
      return std;
    });

    child.material = Array.isArray(child.material) ? upgraded : upgraded[0];
  });
}

/**
 * Chuẩn hóa kích thước bằng Box3 về đúng chiều cao mục tiêu (Boss ~9.5, Người chơi ~2.45)
 * và đặt chân chạm chính xác mặt sàn y = 0.
 */
function normalizeScaleAndGround(model, targetHeight) {
  const wrapper = new THREE.Group();
  wrapper.add(model);

  model.position.set(0, 0, 0);
  model.rotation.set(0, 0, 0);
  model.scale.set(1, 1, 1);
  wrapper.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  const rawHeight = Math.max(0.01, size.y);
  const scaleFactor = targetHeight / rawHeight;

  model.scale.setScalar(scaleFactor);
  wrapper.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(model);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  // Căn giữa trục X/Z và đặt đáy chân chạm sát y = 0
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= scaledBox.min.y;
  wrapper.updateMatrixWorld(true);

  return wrapper;
}

/**
 * Tải & lưu cache trọn bộ 1 nhân vật Mixamo (.fbx):
 * Tự động chọn file có chứa Mesh/Skin thật làm thân gốc (vd: boss_roar.fbx nếu boss_idle.fbx là Without Skin),
 * đồng thời trích xuất toàn bộ clip chuyển động từ mọi file có mặt!
 */
export async function loadMixamoRig(rigKey) {
  const spec = RIG_SPECS[rigKey];
  if (!spec) return null;

  if (rigCache.has(rigKey)) {
    return rigCache.get(rigKey);
  }

  const promise = (async () => {
    const entries = Object.entries(spec.files);
    const loaded = await Promise.all(
      entries.map(async ([clipName, fileName]) => {
        const fbx = await loadSingleFbx(`${MODEL_BASE_PATH}/${fileName}`);
        return { clipName, fileName, fbx };
      })
    );

    // Ưu tiên chọn file idle nếu có Skin, ngược lại lấy file đầu tiên có Skin/Mesh thật (vd boss_roar.fbx!)
    let baseEntry = loaded.find((e) => e.clipName === 'idle' && e.fbx && hasRenderableMesh(e.fbx));
    if (!baseEntry) {
      baseEntry = loaded.find((e) => e.fbx && hasRenderableMesh(e.fbx));
    }

    if (!baseEntry) {
      if (spec.fallbackRig) {
        console.info(`[Mixamo] Bộ "${rigKey}" chưa có file skin — dùng fallback "${spec.fallbackRig}".`);
        return loadMixamoRig(spec.fallbackRig);
      }
      console.warn(`[Mixamo] Không tìm thấy file FBX có skin cho "${rigKey}" — dùng mô hình dự phòng.`);
      return null;
    }

    const baseRaw = baseEntry.fbx;
    normalizeHierarchyBoneNames(baseRaw);

    const clips = {};
    for (const item of loaded) {
      if (!item.fbx) continue;
      const rawClip = item.fbx.animations?.[0];
      if (rawClip) {
        clips[item.clipName] = sanitizeAnimationClip(rawClip, item.clipName);
      }
      // Giải phóng các file animation phụ không dùng làm mesh gốc
      if (item !== baseEntry) {
        item.fbx.traverse((c) => {
          if (c.geometry) c.geometry.dispose();
          if (c.material) {
            const ms = Array.isArray(c.material) ? c.material : [c.material];
            ms.forEach((m) => m?.dispose?.());
          }
        });
      }
    }

    // Nếu thiếu idle nhưng có roar/run/skill thì dùng làm idle dự phòng
    if (!clips.idle) {
      clips.idle = clips.roar || clips.run || Object.values(clips)[0] || null;
    }

    applyMixamoMaterials(baseRaw, spec.style);
    const normalizedBase = normalizeScaleAndGround(baseRaw, spec.targetHeight);

    console.info(
      `[Mixamo] ✅ Đã nạp bộ "${rigKey}" từ ${baseEntry.fileName} | Clips: [${Object.keys(clips).join(', ')}]`
    );

    return {
      rigKey,
      style: spec.style,
      targetHeight: spec.targetHeight,
      baseModel: normalizedBase,
      clips,
    };
  })();

  rigCache.set(rigKey, promise);
  return promise;
}

/**
 * Bộ máy chuyển trạng thái hoạt ảnh mượt (crossFadeTo 0.15s) cho từng nhân vật 3D Mixamo.
 */
export class AnimationStateController {
  constructor(modelRoot, clips = {}) {
    this.modelRoot = modelRoot;
    this.mixer = new THREE.AnimationMixer(modelRoot);
    this.actions = {};
    this.currentName = null;
    this.locomotionState = 'idle';
    this.oneShotActive = false;
    this.oneShotClamped = false;

    for (const [name, clip] of Object.entries(clips)) {
      if (clip) {
        this.actions[name] = this.mixer.clipAction(clip);
      }
    }

    this.onMixerFinished = (e) => {
      if (!this.oneShotActive) return;
      const finishedAction = e.action;
      if (this.currentName && this.actions[this.currentName] === finishedAction) {
        if (this.oneShotClamped) return;
        this.oneShotActive = false;
        const resumeName = this.actions[this.locomotionState] ? this.locomotionState : 'idle';
        this.transitionTo(resumeName, { loop: THREE.LoopRepeat, fadeSec: 0.15, timeScale: 1 });
      }
    };
    this.mixer.addEventListener('finished', this.onMixerFinished);

    if (this.actions.idle) {
      this.actions.idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      this.currentName = 'idle';
    }
  }

  has(name) {
    return Boolean(this.actions[name]);
  }

  transitionTo(name, { loop = THREE.LoopRepeat, fadeSec = 0.15, timeScale = 1, clampWhenFinished = false } = {}) {
    const next = this.actions[name];
    if (!next) return false;

    const prev = this.currentName ? this.actions[this.currentName] : null;
    next.enabled = true;
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.clampWhenFinished = clampWhenFinished;
    next.setLoop(loop, loop === THREE.LoopOnce ? 1 : Infinity);

    if (prev && prev !== next) {
      next.reset().play();
      prev.crossFadeTo(next, fadeSec, false);
    } else if (!prev) {
      next.reset().play();
    } else if (loop === THREE.LoopOnce) {
      next.reset().play();
    } else {
      next.setEffectiveTimeScale(timeScale);
    }

    this.currentName = name;
    return true;
  }

  setLocomotion(stateName, timeScale = 1) {
    this.locomotionState = stateName;
    if (this.oneShotActive) return;
    const target = this.actions[stateName] ? stateName : 'idle';
    if (this.currentName !== target) {
      this.transitionTo(target, { loop: THREE.LoopRepeat, fadeSec: 0.15, timeScale });
    } else if (this.actions[target]) {
      this.actions[target].setEffectiveTimeScale(timeScale);
    }
  }

  playOneShot(name, { timeScale = 1.2, fadeSec = 0.12, clampWhenFinished = false } = {}) {
    if (!this.actions[name]) return false;
    this.oneShotActive = true;
    this.oneShotClamped = clampWhenFinished;
    return this.transitionTo(name, {
      loop: THREE.LoopOnce,
      fadeSec,
      timeScale,
      clampWhenFinished,
    });
  }

  clearOneShotAndResume(loco = 'idle') {
    this.oneShotActive = false;
    this.oneShotClamped = false;
    this.locomotionState = loco;
    const target = this.actions[loco] ? loco : 'idle';
    this.transitionTo(target, { loop: THREE.LoopRepeat, fadeSec: 0.18, timeScale: 1 });
  }

  update(dt) {
    this.mixer.update(dt);
  }

  dispose() {
    this.mixer.removeEventListener('finished', this.onMixerFinished);
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.modelRoot);
  }
}

/**
 * Tạo 1 bản thể nhân vật 3D Mixamo độc lập cho Multiplayer bằng SkeletonUtils.clone
 * kèm AnimationStateController riêng (hỗ trợ tùy biến màu nhẹ theo binh chủng).
 */
export function instantiateMixamoCharacter(rigData, { accentHex = null } = {}) {
  if (!rigData?.baseModel) return null;
  const clone = SkeletonUtils.clone(rigData.baseModel);
  const materials = [];
  let headBone = null;

  // Đánh dấu toàn bộ cây clone để dispose() không bao giờ hủy geometry/texture dùng chung trong rigCache
  clone.traverse((child) => {
    child.userData.isMixamoClone = true;
    if (!headBone && (child.isBone || /head$/i.test(child.name)) && /head$/i.test(child.name)) {
      headBone = child;
    }
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    child.frustumCulled = false;

    if (Array.isArray(child.material)) {
      child.material = child.material.map((m) => {
        const cm = m.clone();
        if (accentHex) {
          cm.color?.lerp(new THREE.Color(accentHex), 0.28);
          cm.emissive?.setHex(accentHex);
          cm.emissiveIntensity = 0.18;
        }
        cm.userData = {
          baseColorHex: cm.color ? cm.color.getHex() : 0xffffff,
          baseEmissiveHex: cm.emissive ? cm.emissive.getHex() : 0x000000,
          baseEmissiveIntensity: cm.emissiveIntensity ?? 0.1,
        };
        materials.push(cm);
        return cm;
      });
    } else if (child.material) {
      const cm = child.material.clone();
      if (accentHex) {
        cm.color?.lerp(new THREE.Color(accentHex), 0.28);
        cm.emissive?.setHex(accentHex);
        cm.emissiveIntensity = 0.18;
      }
      cm.userData = {
        baseColorHex: cm.color ? cm.color.getHex() : 0xffffff,
        baseEmissiveHex: cm.emissive ? cm.emissive.getHex() : 0x000000,
        baseEmissiveIntensity: cm.emissiveIntensity ?? 0.1,
      };
      materials.push(cm);
      child.material = cm;
    }
  });

  const anim = new AnimationStateController(clone, rigData.clips);
  return {
    modelRoot: clone,
    anim,
    materials,
    headBone,
    targetHeight: rigData.targetHeight,
    rigKey: rigData.rigKey,
  };
}
