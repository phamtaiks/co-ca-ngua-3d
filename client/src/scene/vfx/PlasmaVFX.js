import * as THREE from 'three';

/**
 * Robot — Skill 1 (Xung Điện Plasma / Quét Laser):
 * Tia laser xanh cyan sắc nét quét dọc đường phóng + vòng nạp năng lượng lục giác (hex shield) quanh thân Chiến Cơ.
 */
export function createPlasmaVFX(scene, { fromPos, toPos }, particleScale = 1) {
  const root = new THREE.Group();
  const duration = 1.2;
  let elapsed = 0;

  const p0 = new THREE.Vector3(fromPos.x, (fromPos.y || 0) + 0.65, fromPos.z);
  const p1 = new THREE.Vector3(toPos.x, (toPos.y || 0) + 0.65, toPos.z);
  const delta = p1.clone().sub(p0);
  const len = Math.max(0.4, delta.length());
  const mid = p0.clone().add(p1).multiplyScalar(0.5);

  // 1. Tia laser xanh cyan lõi trắng phát sáng rực (Bloom pop)
  const laserMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x06b6d4,
    emissiveIntensity: 2.2,
    transparent: true,
    opacity: 0.96,
  });
  const laserGeo = new THREE.CylinderGeometry(0.11, 0.11, len, 10);
  const laserBeam = new THREE.Mesh(laserGeo, laserMat);
  laserBeam.position.copy(mid);
  laserBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
  root.add(laserBeam);

  // Vỏ laser xanh cyan mờ bao ngoài
  const outerBeamMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const outerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, len, 10), outerBeamMat);
  outerBeam.position.copy(mid);
  outerBeam.quaternion.copy(laserBeam.quaternion);
  root.add(outerBeam);

  // 2. Các vòng nạp năng lượng lục giác (Hex Shield) ở điểm đầu & điểm đáp
  const hexMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.85,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });

  const hexRings = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55 + i * 0.18, 0.68 + i * 0.18, 6), hexMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(toPos.x, (toPos.y || 0) + 0.12 + i * 0.38, toPos.z);
    root.add(ring);
    hexRings.push({ mesh: ring, speed: (i % 2 === 0 ? 1 : -1) * (4 + i) });
  }

  const startHex = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 6), hexMat);
  startHex.rotation.x = -Math.PI / 2;
  startHex.position.set(fromPos.x, (fromPos.y || 0) + 0.08, fromPos.z);
  root.add(startHex);

  // 3. Tia điện nhỏ bắn ra dọc theo tia laser
  const sparkCount = Math.max(8, Math.round(20 * Math.max(0.35, particleScale)));
  const sparkGeo = new THREE.OctahedronGeometry(0.075, 0);
  const sparkMat = new THREE.MeshStandardMaterial({
    color: 0xa5f3fc,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: 1,
  });
  const sparks = [];
  for (let i = 0; i < sparkCount; i++) {
    const m = new THREE.Mesh(sparkGeo, sparkMat);
    const frac = Math.random();
    m.position.lerpVectors(p0, p1, frac);
    root.add(m);
    sparks.push({
      mesh: m,
      vx: (Math.random() - 0.5) * 3.8,
      vy: 1.2 + Math.random() * 2.4,
      vz: (Math.random() - 0.5) * 3.8,
    });
  }

  scene.add(root);

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const fade = Math.max(0, 1 - t);

      const beamScale = Math.max(0.08, 1 - t * 0.85);
      laserBeam.scale.set(beamScale, 1, beamScale);
      outerBeam.scale.set(1 + t * 0.5, 1, 1 + t * 0.5);
      laserMat.opacity = fade * 0.96;
      outerBeamMat.opacity = fade * 0.42;

      startHex.rotation.z = elapsed * 4.5;
      startHex.scale.setScalar(1 + t * 1.4);

      for (const h of hexRings) {
        h.mesh.rotation.z += dt * h.speed;
        h.mesh.scale.setScalar(1 + t * 1.8);
      }
      hexMat.opacity = fade * 0.92;

      for (const s of sparks) {
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.vy -= 5.8 * dt;
      }
      sparkMat.opacity = fade;
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(root);
      laserGeo.dispose();
      laserMat.dispose();
      outerBeam.geometry.dispose();
      outerBeamMat.dispose();
      startHex.geometry.dispose();
      for (const h of hexRings) h.mesh.geometry.dispose();
      hexMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    },
  };
}
