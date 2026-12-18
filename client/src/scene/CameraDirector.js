import * as THREE from 'three';

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class CameraDirector {
  constructor(camera, controls, defaultPos, defaultTarget) {
    this.camera = camera;
    this.controls = controls;
    this.defaultPos = defaultPos.clone();
    this.defaultTarget = defaultTarget.clone();

    this.focusAnim = null;
    this.resetAnim = null;

    this.shakeTimeLeft = 0;
    this.shakeDuration = 0.35;
    this.shakeIntensity = 0;
    this.lastShakeOffset = new THREE.Vector3();
  }

  /**
   * Lướt camera điện ảnh hạ thấp và zoom cận cảnh vào mục tiêu (~1.4s),
   * kèm rung nhẹ, sau đó trả mượt về góc nhìn trước đó của người chơi.
   */
  focusOn(worldPos, { duration = 1.45, shakeIntensity = 0.26, shakeDelay = 0.22 } = {}) {
    this.resetAnim = null;

    const targetVec = new THREE.Vector3(worldPos.x, (worldPos.y || 0) + 0.55, worldPos.z);

    // Giữ lại góc nhìn ban đầu của người chơi (tránh ghi đè nếu đang zoom dở)
    const savedPos = this.focusAnim ? this.focusAnim.returnPos.clone() : this.camera.position.clone();
    const savedTarget = this.focusAnim
      ? this.focusAnim.returnTarget.clone()
      : this.controls.target.clone();

    // Tính vị trí camera cận cảnh hạ thấp theo hướng hiện tại nhìn về mục tiêu
    const dir = savedPos.clone().sub(targetVec);
    dir.y = 0;
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
    dir.normalize();

    const closePos = targetVec
      .clone()
      .addScaledVector(dir, 7.2)
      .add(new THREE.Vector3(0, 5.2, 0));

    this.focusAnim = {
      elapsed: 0,
      duration,
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
      closePos,
      closeTarget: targetVec,
      returnPos: savedPos,
      returnTarget: savedTarget,
      shakeTriggered: false,
      shakeDelay,
      shakeIntensity,
    };
  }

  triggerShake(intensity = 0.28, duration = 0.35) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = duration;
    this.shakeTimeLeft = duration;
  }

  resetToDefault() {
    this.focusAnim = null;
    this.resetAnim = {
      elapsed: 0,
      duration: 0.65,
      startPos: this.camera.position.clone(),
      startTarget: this.controls.target.clone(),
    };
  }

  cancelUserOverrides() {
    this.resetAnim = null;
  }

  update(dt) {
    // Trả lại offset rung của frame trước để tránh trôi camera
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
        this.triggerShake(anim.shakeIntensity, 0.38);
      }

      if (t < 0.25) {
        // Pha 1: Lướt vào cận cảnh
        const p = easeOutCubic(t / 0.25);
        this.camera.position.lerpVectors(anim.startPos, anim.closePos, p);
        this.controls.target.lerpVectors(anim.startTarget, anim.closeTarget, p);
      } else if (t < 0.72) {
        // Pha 2: Giữ cận cảnh nhìn rõ hiệu ứng VFX / đá ngựa
        this.camera.position.copy(anim.closePos);
        this.controls.target.copy(anim.closeTarget);
      } else {
        // Pha 3: Trả mượt về góc nhìn cũ của người chơi
        const p = easeInOutCubic((t - 0.72) / 0.28);
        this.camera.position.lerpVectors(anim.closePos, anim.returnPos, p);
        this.controls.target.lerpVectors(anim.closeTarget, anim.returnTarget, p);
      }

      if (t >= 1) {
        this.camera.position.copy(anim.returnPos);
        this.controls.target.copy(anim.returnTarget);
        this.focusAnim = null;
      }
    } else if (this.resetAnim) {
      const anim = this.resetAnim;
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);
      const eased = easeOutCubic(t);
      this.camera.position.lerpVectors(anim.startPos, this.defaultPos, eased);
      this.controls.target.lerpVectors(anim.startTarget, this.defaultTarget, eased);
      if (t >= 1) this.resetAnim = null;
    }

    this.controls.update();

    if (this.shakeTimeLeft > 0) {
      this.shakeTimeLeft = Math.max(0, this.shakeTimeLeft - dt);
      const decay = this.shakeTimeLeft / Math.max(0.01, this.shakeDuration);
      const amp = this.shakeIntensity * decay;
      this.lastShakeOffset.set(
        (Math.random() - 0.5) * 2 * amp,
        (Math.random() - 0.5) * 1.4 * amp,
        (Math.random() - 0.5) * 2 * amp
      );
      this.camera.position.add(this.lastShakeOffset);
      if (this.shakeTimeLeft <= 0) {
        this.shakeIntensity = 0;
      }
    }
  }
}
