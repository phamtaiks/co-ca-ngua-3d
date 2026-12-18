import * as THREE from 'three';

/**
 * VFX Tu Tiên Slot 2: Bát Quái Hộ Thể
 * Vòng trận Bát Quái vàng-ngọc xoay quanh quân cờ kèm tia phản chấn khi kích hoạt hoặc phản đòn.
 */
export function createBatQuaiVFX(scene, { targetPos, isCounter = false }, particleScale = 1) {
  const group = new THREE.Group();
  group.position.set(targetPos.x, (targetPos.y || 0) + 0.08, targetPos.z);

  const outerGeo = new THREE.RingGeometry(0.68, 0.92, 8);
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xf5d061,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const outerOct = new THREE.Mesh(outerGeo, outerMat);
  outerOct.rotation.x = -Math.PI / 2;
  group.add(outerOct);

  const innerGeo = new THREE.RingGeometry(0.38, 0.56, 8);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const innerOct = new THREE.Mesh(innerGeo, innerMat);
  innerOct.rotation.x = -Math.PI / 2;
  innerOct.position.y = 0.04;
  group.add(innerOct);

  // Khiên bán cầu vàng-ngọc bọc quanh quân
  const domeGeo = new THREE.SphereGeometry(0.85, 16, 12);
  const domeMat = new THREE.MeshBasicMaterial({
    color: isCounter ? 0xfde047 : 0x34d399,
    transparent: true,
    opacity: 0.38,
    wireframe: true,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.y = 0.65;
  group.add(dome);

  // Tia phản chấn bung tỏa
  const sparkCount = Math.max(6, Math.round((isCounter ? 18 : 12) * particleScale));
  const sparkGeo = new THREE.OctahedronGeometry(0.09, 0);
  const sparks = [];
  for (let i = 0; i < sparkCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xf5d061 : 0x34d399,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    const angle = (i / sparkCount) * Math.PI * 2;
    mesh.position.set(Math.cos(angle) * 0.45, 0.55, Math.sin(angle) * 0.45);
    group.add(mesh);
    const speed = isCounter ? 4.8 : 2.1;
    sparks.push({
      mesh,
      mat,
      vx: Math.cos(angle) * speed,
      vy: 0.9 + Math.random() * 1.4,
      vz: Math.sin(angle) * speed,
    });
  }

  scene.add(group);

  let elapsed = 0;
  const duration = isCounter ? 1.05 : 1.25;

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);

      outerOct.rotation.z += dt * 3.2;
      innerOct.rotation.z -= dt * 4.4;
      dome.rotation.y += dt * 2.6;
      dome.scale.setScalar(isCounter ? 1 + t * 1.8 : 0.85 + Math.sin(t * Math.PI) * 0.35);

      const fade = t > 0.65 ? 1 - (t - 0.65) / 0.35 : 1;
      outerMat.opacity = fade * 0.95;
      innerMat.opacity = fade * 0.9;
      domeMat.opacity = fade * 0.38;

      for (const s of sparks) {
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.mat.opacity = Math.max(0, 1 - t);
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      outerGeo.dispose();
      outerMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      domeGeo.dispose();
      domeMat.dispose();
      sparkGeo.dispose();
      for (const s of sparks) s.mat.dispose();
    },
  };
}
