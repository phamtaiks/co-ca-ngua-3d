import * as THREE from 'three';

/**
 * Sử Thi — Skill 1 (Thiên Thạch Phần Thiên / Giáng Hỏa):
 * Cột lửa cam-đỏ giáng thẳng từ trên trời xuống + khối thiên thạch rực cháy + sóng xung kích & tàn lửa bay lên.
 */
export function createThienThachVFX(scene, { targetPos }, particleScale = 1) {
  const root = new THREE.Group();
  root.position.set(targetPos.x, (targetPos.y || 0) + 0.03, targetPos.z);

  const duration = 1.5;
  const impactTime = 0.38;
  let elapsed = 0;

  // 1. Vòng cảnh báo rực đỏ dưới đất
  const warnMat = new THREE.MeshStandardMaterial({
    color: 0xff4500,
    emissive: 0xff3b00,
    emissiveIntensity: 1.6,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const warnRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 28), warnMat);
  warnRing.rotation.x = -Math.PI / 2;
  root.add(warnRing);

  // 2. Cột lửa giáng thẳng từ trên trời xuống
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0xff6b1a,
    emissive: 0xff3b00,
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const firePillar = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.92, 11.5, 16, 1, true), pillarMat);
  firePillar.position.y = 5.75;
  root.add(firePillar);

  // 3. Khối thiên thạch rực cháy lao xuống
  const meteorMat = new THREE.MeshStandardMaterial({
    color: 0x292524,
    emissive: 0xf97316,
    emissiveIntensity: 1.9,
    roughness: 0.45,
  });
  const meteor = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), meteorMat);
  meteor.position.set(0, 10.5, 0);
  root.add(meteor);

  // 4. Vòng sóng dung nham bung nổ khi chạm đất
  const waveMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf97316,
    emissiveIntensity: 1.9,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const shockwave = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.72, 32), waveMat);
  shockwave.rotation.x = -Math.PI / 2;
  shockwave.position.y = 0.05;
  root.add(shockwave);

  // 5. Tàn lửa bay tung tóe lên trời
  const emberCount = Math.max(10, Math.round(28 * Math.max(0.35, particleScale)));
  const emberGeo = new THREE.OctahedronGeometry(0.09, 0);
  const embers = [];
  for (let i = 0; i < emberCount; i++) {
    const eMat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? 0xfef08a : 0xff4500,
      emissive: new THREE.Color(i % 2 === 0 ? 0xf97316 : 0xdc2626),
      emissiveIntensity: 1.85,
      transparent: true,
      opacity: 0,
    });
    const m = new THREE.Mesh(emberGeo, eMat);
    const a = (i / emberCount) * Math.PI * 2 + Math.random() * 0.4;
    const speed = 1.8 + Math.random() * 3.6;
    root.add(m);
    embers.push({
      mesh: m,
      vx: Math.cos(a) * speed,
      vy: 3.2 + Math.random() * 4.8,
      vz: Math.sin(a) * speed,
    });
  }

  scene.add(root);

  return {
    update(dt) {
      elapsed += dt;

      if (elapsed < impactTime) {
        const p = elapsed / impactTime;
        const eased = p * p;
        meteor.position.y = THREE.MathUtils.lerp(10.5, 0.55, eased);
        meteor.rotation.x += dt * 7;
        meteor.rotation.z += dt * 5;
        pillarMat.opacity = p * 0.55;
        warnRing.scale.setScalar(1.25 - p * 0.25);
      } else {
        const postT = Math.min(1, (elapsed - impactTime) / (duration - impactTime));
        const fade = Math.max(0, 1 - postT);

        meteor.visible = false;
        pillarMat.opacity = Math.max(0, (1 - postT * 1.45) * 0.88);
        firePillar.scale.set(1 + postT * 0.65, 1, 1 + postT * 0.65);

        shockwave.scale.setScalar(1 + postT * 5.2);
        waveMat.opacity = fade * 0.95;
        warnMat.opacity = fade * 0.7;

        for (const e of embers) {
          e.mesh.position.x += e.vx * dt;
          e.mesh.position.y += e.vy * dt;
          e.mesh.position.z += e.vz * dt;
          e.vy -= 7.2 * dt;
          e.mesh.rotation.y += dt * 8;
          e.mesh.material.opacity = fade;
        }
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(root);
      warnRing.geometry.dispose();
      warnMat.dispose();
      firePillar.geometry.dispose();
      pillarMat.dispose();
      meteor.geometry.dispose();
      meteorMat.dispose();
      shockwave.geometry.dispose();
      waveMat.dispose();
      emberGeo.dispose();
      for (const e of embers) e.mesh.material.dispose();
    },
  };
}
