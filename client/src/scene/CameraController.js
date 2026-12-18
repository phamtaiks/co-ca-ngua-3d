import * as THREE from 'three';

const VIEW_MODE_KEY = 'ccn3d_cam_view_mode';
const ACTION_CAM_KEY = 'ccn3d_action_cam_enabled';

export const CAM_PRESETS = {
  '3d': {
    id: '3d',
    label: '3D Điện Ảnh',
    position: new THREE.Vector3(0, 17.2, 18.8),
    target: new THREE.Vector3(0, 0.2, 0.5),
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

    this.focusAnim = null;
    this.transitionAnim = null;

    this.shakeTimeLeft = 0;
    this.shakeDuration = 0.3;
    this.shakeIntensity = 0;
    this.lastShakeOffset = new THREE.Vector3();

    // Đặt camera đúng góc nhìn đã lưu ngay lúc khởi tạo
    const initial = CAM_PRESETS[this.viewMode] || CAM_PRESETS['3d'];
    this.camera.position.copy(initial.position);
    this.controls.target.copy(initial.target);
    this.controls.update();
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

    const preset = CAM_PRESETS[nextMode];
    this.focusAnim = null;

    if (instant) {
      this.transitionAnim = null;
      this.camera.position.copy(preset.position);
      this.controls.target.copy(preset.target);
      this.controls.update();
      return this.viewMode;
    }

    this.transitionAnim = {
      elapsed: 0,
      duration: 0.52,
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      endPos: preset.position.clone(),
      endTarget: preset.target.clone(),
    };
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
