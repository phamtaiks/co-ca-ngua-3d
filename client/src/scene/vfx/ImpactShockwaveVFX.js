import * as THREE from 'three';

/**
 * Hiệu ứng bổ trợ cho cả 4 Tuyệt Kỹ:
 * Vòng sóng xung kích lan sát mặt bàn cờ + chớp sáng va chạm + tia sáng bung tỏa
 * (tự giảm mật độ theo particleScale của graphicsConfig).
 */
export function createImpactShockwaveVFX(
  scene,
  { targetPos, color = 0xf5d061, accentColor = 0xffffff, delay = 0.22 },
  particleScale = 1
) {
  const group = new THREE.Group();
  group.position.set(targetPos.x, (targetPos.y || 0) + 0.06, targetPos.z);
  group.visible = false;

  // Vòng sóng xung kích chính lan sát mặt bàn cờ
  const ringGeo = new THREE.RingGeometry(0.28, 0.56, 36);
  const ringMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const mainRing = new THREE.Mesh(ringGeo, ringMat);
  mainRing.rotation.x = -Math.PI / 2;
  group.add(mainRing);

  // Vòng sóng thứ 2 mảnh & sáng hơn
  const innerRingGeo = new THREE.RingGeometry(0.2, 0.32, 32);
  const innerRingMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.02;
  group.add(innerRing);

  // Chớp sáng va chạm ở tâm
  const flashGeo = new THREE.SphereGeometry(0.45, 14, 12);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const flash = new THREE.Mesh(flashGeo, flashMat);
  flash.position.y = 0.35;
  group.add(flash);

  // Các tia chớp sáng bung tỏa ngang sát bàn cờ (scale theo particleScale)
  const streakCount = Math.max(4, Math.round(12 * particleScale));
  const streakGeo = new THREE.BoxGeometry(0.06, 0.06, 0.72);
  const streaks = [];
  for (let i = 0; i < streakCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xffffff : color,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(streakGeo, mat);
    const angle = (i / streakCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    mesh.position.set(0, 0.24, 0);
    mesh.rotation.y = angle;
    group.add(mesh);
    streaks.push({
      mesh,
      mat,
      dx: Math.sin(angle),
      dz: Math.cos(angle),
      speed: 5.5 + Math.random() * 3.5,
    });
  }

  scene.add(group);

  let elapsed = 0;
  const activeDuration = 0.82;
  const totalDuration = delay + activeDuration;

  return {
    update(dt) {
      elapsed += dt;
      if (elapsed < delay) return;

      if (!group.visible) group.visible = true;
      const t = Math.min(1, (elapsed - delay) / activeDuration);
      const easeOut = 1 - Math.pow(1 - t, 2.5);

      mainRing.scale.setScalar(1 + easeOut * 6.8);
      ringMat.opacity = (1 - t) * 0.92;

      innerRing.scale.setScalar(1 + easeOut * 4.8);
      innerRingMat.opacity = Math.max(0, 1 - t * 1.15) * 0.85;

      // Chớp sáng bùng nhanh rồi tắt trong 0.28s đầu
      const flashT = Math.min(1, t / 0.32);
      flash.scale.setScalar(1 + flashT * 2.2);
      flashMat.opacity = Math.max(0, (1 - flashT) * 0.92);

      for (const s of streaks) {
        s.mesh.position.x += s.dx * s.speed * dt;
        s.mesh.position.z += s.dz * s.speed * dt;
        s.mat.opacity = Math.max(0, 1 - t * 1.25);
      }
    },
    isDone() {
      return elapsed >= totalDuration;
    },
    dispose() {
      scene.remove(group);
      ringGeo.dispose();
      ringMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      flashGeo.dispose();
      flashMat.dispose();
      streakGeo.dispose();
      for (const s of streaks) s.mat.dispose();
    },
  };
}
