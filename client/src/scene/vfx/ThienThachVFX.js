import * as THREE from 'three';

/**
 * VFX Tuyệt Kỹ Sử Thi: Thiên Thạch Phần Thiên
 * Khối thiên thạch bốc lửa rơi chéo từ bầu trời nổ tung thành vòng sóng dung nham và tia lửa bắn tỏa.
 */
export function createThienThachVFX(scene, { targetPos }, particleScale = 1) {
  const group = new THREE.Group();
  const impact = new THREE.Vector3(targetPos.x, targetPos.y || 0, targetPos.z);
  const startPos = impact.clone().add(new THREE.Vector3(5.2, 10.5, -4.5));

  // Khối thiên thạch bốc lửa
  const meteorGroup = new THREE.Group();
  meteorGroup.position.copy(startPos);

  const rockGeo = new THREE.DodecahedronGeometry(0.68, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x2a0a06,
    emissive: 0xea580c,
    emissiveIntensity: 1.6,
    roughness: 0.55,
  });
  const rock = new THREE.Mesh(rockGeo, rockMat);
  meteorGroup.add(rock);

  const haloGeo = new THREE.SphereGeometry(0.98, 14, 12);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.42,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  meteorGroup.add(halo);
  group.add(meteorGroup);

  // Vòng sóng dung nham nổ (bán kính 2 ô)
  const lavaRingGeo = new THREE.RingGeometry(0.3, 0.75, 32);
  const lavaRingMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
  });
  const lavaRing = new THREE.Mesh(lavaRingGeo, lavaRingMat);
  lavaRing.rotation.x = -Math.PI / 2;
  lavaRing.position.set(impact.x, impact.y + 0.08, impact.z);
  group.add(lavaRing);

  // Hạt tia lửa nổ tỷ lệ theo particleScale
  const sparkCount = Math.max(10, Math.round(30 * particleScale));
  const sparkGeo = new THREE.OctahedronGeometry(0.12, 0);
  const sparks = [];
  for (let i = 0; i < sparkCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xfde047 : 0xef4444,
      transparent: true,
      opacity: 0,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.position.set(impact.x, impact.y + 0.35, impact.z);
    const angle = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.4;
    const speed = 2.8 + Math.random() * 3.8;
    const vy = 3.2 + Math.random() * 3.8;
    group.add(mesh);
    sparks.push({ mesh, mat, vx: Math.cos(angle) * speed, vy, vz: Math.sin(angle) * speed });
  }

  scene.add(group);

  let elapsed = 0;
  const impactTime = 0.42;
  const duration = 1.45;
  let exploded = false;

  return {
    update(dt) {
      elapsed += dt;

      if (elapsed < impactTime) {
        const dropT = elapsed / impactTime;
        const eased = dropT * dropT;
        meteorGroup.position.lerpVectors(startPos, impact, eased);
        rock.rotation.x += dt * 7;
        rock.rotation.y += dt * 5;
      } else {
        if (!exploded) {
          exploded = true;
          meteorGroup.visible = false;
          for (const s of sparks) s.mat.opacity = 1;
        }
        const blastT = Math.min(1, (elapsed - impactTime) / (duration - impactTime));
        lavaRing.scale.setScalar(1 + blastT * 4.2);
        lavaRingMat.opacity = (1 - blastT) * 0.92;

        for (const s of sparks) {
          s.mesh.position.x += s.vx * dt;
          s.mesh.position.y += s.vy * dt;
          s.mesh.position.z += s.vz * dt;
          s.vy -= 10.5 * dt;
          if (s.mesh.position.y < impact.y + 0.05) {
            s.mesh.position.y = impact.y + 0.05;
            s.vy *= -0.3;
          }
          s.mat.opacity = Math.max(0, 1 - blastT);
        }
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      rockGeo.dispose();
      rockMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      lavaRingGeo.dispose();
      lavaRingMat.dispose();
      sparkGeo.dispose();
      for (const s of sparks) s.mat.dispose();
    },
  };
}
