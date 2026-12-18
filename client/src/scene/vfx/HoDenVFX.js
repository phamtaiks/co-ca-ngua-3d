import * as THREE from 'three';

/**
 * VFX Tuyệt Kỹ Vũ Trụ: Hố Đen Tinh Hà
 * Hố đen xoáy tím-hồng hút các hạt ánh sáng xoắn ốc vào tâm rồi phóng xung đẩy lùi quân địch.
 */
export function createHoDenVFX(scene, { targetPos }, particleScale = 1) {
  const group = new THREE.Group();
  const center = new THREE.Vector3(targetPos.x, (targetPos.y || 0) + 0.95, targetPos.z);
  group.position.copy(center);

  // Lõi chân trời sự kiện
  const coreGeo = new THREE.SphereGeometry(0.45, 18, 14);
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0x05020b,
    transparent: true,
    opacity: 1,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  group.add(core);

  // 2 vòng xoáy chân trời tím-hồng
  const ringGeoA = new THREE.TorusGeometry(0.75, 0.06, 10, 32);
  const ringMatA = new THREE.MeshBasicMaterial({
    color: 0xe879f9,
    transparent: true,
    opacity: 0.95,
  });
  const ringA = new THREE.Mesh(ringGeoA, ringMatA);
  ringA.rotation.x = Math.PI * 0.42;
  group.add(ringA);

  const ringGeoB = new THREE.TorusGeometry(1.18, 0.04, 8, 36);
  const ringMatB = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.85,
  });
  const ringB = new THREE.Mesh(ringGeoB, ringMatB);
  ringB.rotation.set(Math.PI * 0.55, 0.4, 0);
  group.add(ringB);

  // Các hạt ánh sáng bị hút xoắn ốc vào tâm (tỷ lệ theo particleScale)
  const particleCount = Math.max(12, Math.round(36 * particleScale));
  const pGeo = new THREE.OctahedronGeometry(0.085, 0);
  const particles = [];

  for (let i = 0; i < particleCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xf472b6 : 0xc084fc,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(pGeo, mat);
    const angle = (i / particleCount) * Math.PI * 2;
    const radius = 1.6 + Math.random() * 1.4;
    const height = (Math.random() - 0.5) * 1.2;
    mesh.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    group.add(mesh);

    particles.push({ mesh, mat, angle, startRadius: radius, startY: height });
  }

  scene.add(group);

  let elapsed = 0;
  const duration = 1.45;

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);

      // Mở rộng hố đen -> hút xoắn ốc -> thu gọn tan biến
      const scaleCurve = t < 0.2 ? t / 0.2 : t > 0.78 ? (1 - t) / 0.22 : 1;
      core.scale.setScalar(Math.max(0.01, scaleCurve));

      ringA.rotation.z += dt * 4.5;
      ringB.rotation.z -= dt * 3.2;
      ringA.scale.setScalar(Math.max(0.01, scaleCurve * (1 + Math.sin(elapsed * 10) * 0.08)));
      ringB.scale.setScalar(Math.max(0.01, scaleCurve * 1.05));

      for (const p of particles) {
        p.angle += dt * (4.2 + t * 5.0);
        const curRadius = p.startRadius * Math.max(0.05, 1 - t * 1.15);
        const curY = p.startY * Math.max(0, 1 - t);
        p.mesh.position.set(Math.cos(p.angle) * curRadius, curY, Math.sin(p.angle) * curRadius);
        p.mat.opacity = Math.max(0, 1 - t * 1.05);
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      coreGeo.dispose();
      coreMat.dispose();
      ringGeoA.dispose();
      ringMatA.dispose();
      ringGeoB.dispose();
      ringMatB.dispose();
      pGeo.dispose();
      for (const p of particles) p.mat.dispose();
    },
  };
}
