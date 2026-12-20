import * as THREE from 'three';
import { FACTIONS } from '../../../shared/factions.js';

const VIEW_MODE_KEY = 'ccn3d_cam_view_mode';
const ACTION_CAM_KEY = 'ccn3d_action_cam_enabled';

export const CAM_PRESETS = {
  '3d': {
    id: '3d',
    label: '3D Điện Ảnh',
    position: new THREE.Vector3(0, 18.2, 19.6),
    target: new THREE.Vector3(0, 0.0, 1.35),
  },
  '2.5d': {
    id: '2.5d',
    label: '2.5D Chiến Thuật',
    // Góc nhìn gần thẳng từ trên xuống (~80°) giúp quan sát toàn bàn & bấm quân cực dễ
    position: new THREE.Vector3(0, 23.8, 4.15),
    target: new THREE.Vector3(0, 0.0, 0.25),
  },
};

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function readStoredViewMode() {
  try {
    const saved = window.localStorage?.getItem(VIEW_MODE_KEY);
    if (saved === '3d' || saved === '2.5d') return saved;
  } catch {}
  return '3d';
}

function readStoredActionCam() {
  try {
    const saved = window.localStorage?.getItem(ACTION_CAM_KEY);
    if (saved === 'false') return false;
  } catch {}
  return true;
}

/**
 * Bộ điều khiển Camera 2 chế độ góc nhìn (3D Điện Ảnh / 2.5D Chiến Thuật)
 * kết hợp Action Cam (Screen Shake + Focus Pan nhẹ có thể Bật/Tắt trong Cài đặt).
 */
export class CameraController {
  constructor(camera, controls) {
    this.camera = camera;
    this.controls = controls;

    this.viewMode = readStoredViewMode();
    this.actionCamEnabled = readStoredActionCam();
    this.homeYaw = 0; // Tự xoay theo phe người chơi chọn để phe mình luôn ở phía dưới!
    this.aspect =
      typeof window !== 'undefined'
        ? (window.innerWidth || 1280) / Math.max(1, window.innerHeight || 720)
        : 1.6;

    this.focusAnim = null;
    this.transitionAnim = null;

    this.shakeTimeLeft = 0;
    this.shakeDuration = 0.3;
    this.shakeIntensity = 0;
    this.lastShakeOffset = new THREE.Vector3();

    // Đặt camera đúng góc nhìn & cân khung Dọc/Ngang ngay lúc khởi tạo
    this.applyPresetForAspect(this.viewMode, { instant: true });
  }

  /**
   * Tính vị trí & FOV chuẩn theo tỉ lệ màn hình (Portrait điện thoại tự lùi camera & nới FOV nhẹ
   * để toàn bộ bàn cờ nằm gọn giữa màn hình mà không bị cắt góc).
   */
  getAdaptedPreset(mode = this.viewMode) {
    const base = CAM_PRESETS[mode] || CAM_PRESETS['3d'];
    const isPortrait = this.aspect < 0.88;
    const distScale = isPortrait
      ? Math.min(1.88, Math.max(1.12, 0.96 / Math.max(0.45, this.aspect)))
      : this.aspect < 1.15
        ? 1.1
        : 1.0;

    const pos = base.position.clone().sub(base.target).multiplyScalar(distScale).add(base.target);
    const target = base.target.clone();
    if (isPortrait) {
      // Kéo tâm nhìn xuống nhẹ chừa chỗ cho thanh chip trên & cụm ngón cái dưới
      target.z += mode === '2.5d' ? 0.55 : 0.85;
    }
    if (Math.abs(this.homeYaw) > 0.0001) {
      const yAxis = new THREE.Vector3(0, 1, 0);
      pos.applyAxisAngle(yAxis, this.homeYaw);
      target.applyAxisAngle(yAxis, this.homeYaw);
    }
    const fov = isPortrait ? 52 : 45;
    return { position: pos, target, fov };
  }

  /**
   * Xoay góc nhìn chuẩn theo phe của người chơi để chuồng & đường về đích của mình luôn nằm phía dưới.
   */
  setPlayerFaction(factionId, { instant = false } = {}) {
    const nextYaw = factionId ? FACTIONS[factionId]?.cameraYaw ?? 0 : 0;
    if (Math.abs(nextYaw - this.homeYaw) < 0.0001 && !instant) {
      return;
    }
    this.homeYaw = nextYaw;
    this.focusAnim = null;
    this.applyPresetForAspect(this.viewMode, { instant });
  }

  applyPresetForAspect(mode = this.viewMode, { instant = false } = {}) {
    const adapted = this.getAdaptedPreset(mode);
    if (Math.abs(this.camera.fov - adapted.fov) > 0.1) {
      this.camera.fov = adapted.fov;
      this.camera.updateProjectionMatrix();
    }

    if (instant) {
      this.transitionAnim = null;
      this.camera.position.copy(adapted.position);
      this.controls.target.copy(adapted.target);
      this.controls.update();
      return;
    }

    this.transitionAnim = {
      elapsed: 0,
      duration: 0.52,
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endPos: adapted.position,
      endTarget: adapted.target,
    };
  }

  updateViewportAspect(width, height) {
    const nextAspect = Math.max(0.35, width / Math.max(1, height));
    const orientationChanged = (this.aspect < 0.88) !== (nextAspect < 0.88);
    this.aspect = nextAspect;

    const adapted = this.getAdaptedPreset(this.viewMode);
    if (Math.abs(this.camera.fov - adapted.fov) > 0.1) {
      this.camera.fov = adapted.fov;
      this.camera.updateProjectionMatrix();
    }
    if (orientationChanged && !this.focusAnim) {
      this.applyPresetForAspect(this.viewMode, { instant: false });
    }
  }

  getViewMode() {
    return this.viewMode;
  }

  isActionCamEnabled() {
    return this.actionCamEnabled;
  }

  setActionCamEnabled(enabled) {
    this.actionCamEnabled = Boolean(enabled);
    try {
      window.localStorage?.setItem(ACTION_CAM_KEY, String(this.actionCamEnabled));
    } catch {}
    if (!this.actionCamEnabled) {
      this.focusAnim = null;
      this.shakeTimeLeft = 0;
      this.shakeIntensity = 0;
    }
    return this.actionCamEnabled;
  }

  /**
   * Chuyển mượt giữa '3d' (45° Điện Ảnh) và '2.5d' (~80° Chiến Thuật Top-Down) trong 0.5s.
   */
  setViewMode(mode, { instant = false } = {}) {
    const nextMode = mode === '2.5d' ? '2.5d' : '3d';
    this.viewMode = nextMode;
    try {
      window.localStorage?.setItem(VIEW_MODE_KEY, nextMode);
    } catch {}

    this.focusAnim = null;
    this.applyPresetForAspect(nextMode, { instant });
    return this.viewMode;
  }

  toggleViewMode() {
    return this.setViewMode(this.viewMode === '3d' ? '2.5d' : '3d');
  }

  resetToDefault() {
    return this.setViewMode(this.viewMode, { instant: false });
  }

  /**
   * Action Cam: Lia nhẹ tâm điểm & hơi zoom vào vị trí hiệu ứng kỹ năng trong ~0.75s
   * rồi trả mượt về góc nhìn hiện tại của người chơi.
   */
  focusOn(worldPos, { duration = 0.88, shakeIntensity = 0.22, shakeDelay = 0.14 } = {}) {
    if (!this.actionCamEnabled) return;
    if (!worldPos) return;

    this.transitionAnim = null;
    const targetVec = new THREE.Vector3(worldPos.x || 0, (worldPos.y || 0) + 0.45, worldPos.z || 0);

    const savedPos = this.focusAnim ? this.focusAnim.returnPos.clone() : this.camera.position.clone();
    const savedTarget = this.focusAnim
      ? this.focusAnim.returnTarget.clone()
      : this.controls.target.clone();

    // Lia nhẹ 45% về mục tiêu và kéo lại gần 26% để không gây chóng mặt
    const panTarget = savedTarget.clone().lerp(targetVec, 0.55);
    const offset = savedPos.clone().sub(savedTarget);
    const zoomedOffset = offset.multiplyScalar(this.viewMode === '2.5d' ? 0.8 : 0.72);
    const closePos = panTarget.clone().add(zoomedOffset);
    if (this.viewMode === '3d') {
      closePos.y = Math.max(8.5, closePos.y * 0.88);
    }

    this.focusAnim = {
      elapsed: 0,
      duration,
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      closePos,
      closeTarget: panTarget,
      returnPos: savedPos,
      returnTarget: savedTarget,
      shakeTriggered: false,
      shakeDelay,
      shakeIntensity,
    };
  }

  /**
   * Kick Cam điện ảnh khi xảy ra Đá Ngựa:
   * Zoom-in nhanh và hơi nghiêng góc về đúng điểm va chạm trong ~0.85s, kèm rung lực,
   * sau đó lia mượt về góc nhìn hiện tại của người chơi.
   */
  focusKick(worldPos, { duration = 0.86, shakeIntensity = 0.28, shakeDelay = 0.08 } = {}) {
    if (!this.actionCamEnabled || !worldPos) return;

    this.transitionAnim = null;
    const impactVec = new THREE.Vector3(worldPos.x || 0, (worldPos.y || 0) + 0.45, worldPos.z || 0);

    const savedPos = this.focusAnim ? this.focusAnim.returnPos.clone() : this.camera.position.clone();
    const savedTarget = this.focusAnim
      ? this.focusAnim.returnTarget.clone()
      : this.controls.target.clone();

    // Tính góc nghiêng kịch tính (xoay ngang ~18° + hạ thấp độ cao hơn 3D bình thường)
    const offset = savedPos.clone().sub(impactVec);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.32);
    offset.multiplyScalar(this.viewMode === '2.5d' ? 0.62 : 0.52);
    offset.y = Math.max(5.8, offset.y * 0.72);
    const kickClosePos = impactVec.clone().add(offset);

    this.focusAnim = {
      elapsed: 0,
      duration,
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      closePos: kickClosePos,
      closeTarget: impactVec,
      returnPos: savedPos,
      returnTarget: savedTarget,
      shakeTriggered: false,
      shakeDelay,
      shakeIntensity,
    };
  }

  /**
   * Rung camera ngắn (0.25s–0.4s) khi Đá Ngựa hoặc tung Tuyệt Kỹ.
   */
  triggerShake(intensity = 0.24, duration = 0.32) {
    if (!this.actionCamEnabled) return;
    const clampedIntensity = Math.min(0.36, Math.max(0.08, intensity));
    const clampedDuration = Math.min(0.42, Math.max(0.22, duration));
    this.shakeIntensity = Math.max(this.shakeIntensity, clampedIntensity);
    this.shakeDuration = clampedDuration;
    this.shakeTimeLeft = clampedDuration;
  }

  cancelUserOverrides() {
    this.transitionAnim = null;
  }

  update(dt) {
    // Khôi phục offset rung từ frame trước để tránh trôi vị trí camera
    if (this.lastShakeOffset.lengthSq() > 0) {
      this.camera.position.sub(this.lastShakeOffset);
      this.lastShakeOffset.set(0, 0, 0);
    }

    if (this.focusAnim) {
      const anim = this.focusAnim;
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);

      if (!anim.shakeTriggered && anim.elapsed >= anim.shakeDelay && anim.shakeIntensity > 0) {
        anim.shakeTriggered = true;
        this.triggerShake(anim.shakeIntensity, 0.34);
      }

      if (t < 0.3) {
        const p = easeOutCubic(t / 0.3);
        this.camera.position.lerpVectors(anim.startPos, anim.closePos, p);
        this.controls.target.lerpVectors(anim.startTarget, anim.closeTarget, p);
      } else if (t < 0.65) {
        this.camera.position.copy(anim.closePos);
        this.controls.target.copy(anim.closeTarget);
      } else {
        const p = easeInOutCubic((t - 0.65) / 0.35);
        this.camera.position.lerpVectors(anim.closePos, anim.returnPos, p);
        this.controls.target.lerpVectors(anim.closeTarget, anim.returnTarget, p);
      }

      if (t >= 1) {
        this.camera.position.copy(anim.returnPos);
        this.controls.target.copy(anim.returnTarget);
        this.focusAnim = null;
      }
    } else if (this.transitionAnim) {
      const anim = this.transitionAnim;
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);
      const eased = easeInOutCubic(t);
      this.camera.position.lerpVectors(anim.startPos, anim.endPos, eased);
      this.controls.target.lerpVectors(anim.startTarget, anim.endTarget, eased);
      if (t >= 1) {
        this.transitionAnim = null;
      }
    }

    this.controls.update();

    if (this.shakeTimeLeft > 0) {
      this.shakeTimeLeft = Math.max(0, this.shakeTimeLeft - dt);
      const decay = this.shakeTimeLeft / Math.max(0.01, this.shakeDuration);
      const amp = this.shakeIntensity * decay;
      this.lastShakeOffset.set(
        (Math.random() - 0.5) * 2 * amp,
        (Math.random() - 0.5) * 1.2 * amp,
        (Math.random() - 0.5) * 2 * amp
      );
      this.camera.position.add(this.lastShakeOffset);
      if (this.shakeTimeLeft <= 0) {
        this.shakeIntensity = 0;
      }
    }
  }
}
