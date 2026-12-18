import * as THREE from 'three';

/**
 * VFX Tuyệt Kỹ Tu Tiên: Vạn Kiếm Quy Tông
 * Trận pháp xanh ngọc xoay dưới chân mục tiêu + 8-12 thanh phi kiếm lao từ trên cao cắm xuống + sóng ánh sáng.
 */
export function createVanKiemVFX(scene, { targetPos }, particleScale = 1) {
  const group = new THREE.Group();
  group.position.set(targetPos.x, targetPos.y || 0, targetPos.z);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });
  const runeOuter = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.22, 32), ringMat);
  runeOuter.rotation.x = -Math.PI / 2;
  runeOuter.position.y = 0.04;
  group.add(runeOuter);

  const runeInner = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.58, 8), ringMat.clone());
  runeInner.rotation.x = -Math.PI / 2;
  runeInner.position.y = 0.05;
  group.add(runeInner);

  const shockMat = new THREE.MeshBasicMaterial({
    color: 0x6ee7b7,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
  });
  const shockwave = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.45, 28), shockMat);
  shockwave.rotation.x = -Math.PI / 2;
  shockwave.position.y = 0.07;
  group.add(shockwave);

  // 8-12 thanh phi kiếm tỷ lệ theo mức đồ họa
  const swordCount = Math.max(8, Math.round(12 * particleScale));
  const bladeGeo = new THREE.OctahedronGeometry(0.1, 0);
  const guardGeo = new THREE.BoxGeometry(0.24, 0.05, 0.07);
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xa7f3d0,
    emissive: 0x10b981,
    emissiveIntensity: 1.5,
    roughness: 0.15,
    metalness: 0.8,
    transparent: true,
    opacity: 1,
  });
  const guardMat = new THREE.MeshStandardMaterial({
    color: 0xf5d061,
    metalness: 0.9,
    roughness: 0.2,
    transparent: true,
    opacity: 1,
  });

  const swords = [];
  for (let i = 0; i < swordCount; i++) {
    const sword = new THREE.Group();
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.scale.set(0.32, 3.6, 0.16);
    sword.add(blade);

    const guard = new THREE.Mesh(guardGeo, guardMat);
    guard.position.y = 0.32;
    sword.add(guard);

    const angle = (i / swordCount) * Math.PI * 2;
    const radius = 0.55 + (i % 2) * 0.42;
    const startY = 6.2 + (i % 3) * 0.85;
    sword.position.set(Math.cos(angle) * radius, startY, Math.sin(angle) * radius);
    sword.rotation.set(0, -angle, Math.PI); // Mũi kiếm chĩa xuống đất
    group.add(sword);

    swords.push({
      mesh: sword,
      startY,
      endY: 0.42,
      delay: i * 0.032,
    });
  }

  scene.add(group);

  let elapsed = 0;
  const duration = 1.45;

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);

      runeOuter.rotation.z += dt * 2.4;
      runeInner.rotation.z -= dt * 3.6;

      for (const s of swords) {
        const localT = Math.max(0, Math.min(1, (elapsed - s.delay) / 0.34));
        const eased = localT * localT;
        s.mesh.position.y = THREE.MathUtils.lerp(s.startY, s.endY, eased);
      }

      if (elapsed > 0.3) {
        const waveT = Math.min(1, (elapsed - 0.3) / 0.7);
        shockwave.scale.setScalar(1 + waveT * 4.5);
        shockMat.opacity = (1 - waveT) * 0.85;
      }

      if (t > 0.72) {
        const fade = 1 - (t - 0.72) / 0.28;
        ringMat.opacity = fade * 0.9;
        runeInner.material.opacity = fade * 0.9;
        bladeMat.opacity = fade;
        guardMat.opacity = fade;
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      runeOuter.geometry.dispose();
      ringMat.dispose();
      runeInner.geometry.dispose();
      runeInner.material.dispose();
      shockwave.geometry.dispose();
      shockMat.dispose();
      bladeGeo.dispose();
      guardGeo.dispose();
      bladeMat.dispose();
      guardMat.dispose();
    },
  };
}
