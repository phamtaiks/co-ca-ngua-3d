import * as THREE from 'three';

/**
 * VFX Sử Thi Slot 2: Địa Liệt Dung Nham
 * - mode = 'place': Khắc ấn dung nham nứt phát sáng xuống ô bẫy.
 * - mode = 'erupt': Cột lửa dung nham phun trào + tia lửa khi địch giẫm trúng bẫy.
 */
export function createDiaLietVFX(scene, { targetPos, mode = 'place' }, particleScale = 1) {
  const group = new THREE.Group();
  group.position.set(targetPos.x, (targetPos.y || 0) + 0.06, targetPos.z);

  const isErupt = mode === 'erupt';

  const ringGeo = new THREE.RingGeometry(0.24, 0.52, 24);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);

  // Cột lửa phun trào khi bẫy kích nổ (hoặc tia sáng nhỏ khi đặt bẫy)
  const pillarGeo = new THREE.CylinderGeometry(
    isErupt ? 0.55 : 0.22,
    isErupt ? 0.35 : 0.36,
    isErupt ? 3.8 : 1.2,
    14,
    1,
    true
  );
  const pillarMat = new THREE.MeshBasicMaterial({
    color: isErupt ? 0xef4444 : 0xf97316,
    transparent: true,
    opacity: isErupt ? 0.78 : 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.y = isErupt ? 1.8 : 0.6;
  group.add(pillar);

  const sparkCount = Math.max(6, Math.round((isErupt ? 26 : 10) * particleScale));
  const sparkGeo = new THREE.OctahedronGeometry(isErupt ? 0.12 : 0.08, 0);
  const sparks = [];
  for (let i = 0; i < sparkCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfde047 : 0xef4444,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    const angle = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.3;
    const speed = isErupt ? 2.2 + Math.random() * 2.8 : 1.2 + Math.random() * 1.2;
    mesh.position.set(0, 0.25, 0);
    group.add(mesh);
    sparks.push({
      mesh,
      mat,
      vx: Math.cos(angle) * speed,
      vy: isErupt ? 4.4 + Math.random() * 3.5 : 1.6 + Math.random() * 1.5,
      vz: Math.sin(angle) * speed,
    });
  }

  scene.add(group);

  let elapsed = 0;
  const duration = isErupt ? 1.25 : 0.9;

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);

      ring.scale.setScalar(1 + t * (isErupt ? 4.4 : 2.2));
      ringMat.opacity = (1 - t) * 0.95;

      pillar.rotation.y += dt * 5;
      pillar.scale.set(1 + t * 0.4, Math.sin(t * Math.PI), 1 + t * 0.4);
      pillarMat.opacity = (1 - t) * (isErupt ? 0.8 : 0.55);

      for (const s of sparks) {
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.vy -= 9.5 * dt;
        s.mat.opacity = Math.max(0, 1 - t);
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      ringGeo.dispose();
      ringMat.dispose();
      pillarGeo.dispose();
      pillarMat.dispose();
      sparkGeo.dispose();
      for (const s of sparks) s.mat.dispose();
    },
  };
}
