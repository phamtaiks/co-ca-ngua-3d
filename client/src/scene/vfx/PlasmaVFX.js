import * as THREE from 'three';

/**
 * VFX Tuyệt Kỹ Robot: Xung Điện Plasma
 * Vệt sét điện cyan-xanh lá nối giữa điểm đầu và điểm đích + vòng xung lực điện từ bung tỏa khi đáp xuống.
 */
export function createPlasmaVFX(scene, { fromPos, toPos }, particleScale = 1) {
  const group = new THREE.Group();
  const start = new THREE.Vector3(fromPos.x, (fromPos.y || 0) + 0.65, fromPos.z);
  const end = new THREE.Vector3(toPos.x, (toPos.y || 0) + 0.65, toPos.z);

  const segments = 12;
  const createBoltLine = (colorHex) => {
    const positions = new Float32Array((segments + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
    });
    const line = new THREE.Line(geo, mat);
    group.add(line);
    return { line, geo, mat };
  };

  const boltA = createBoltLine(0x38bdf8);
  const boltB = createBoltLine(0x34d399);

  const updateBolt = (bolt, jitter) => {
    const attr = bolt.geo.getAttribute('position');
    for (let i = 0; i <= segments; i++) {
      const f = i / segments;
      const p = new THREE.Vector3().lerpVectors(start, end, f);
      if (i > 0 && i < segments) {
        p.x += (Math.random() - 0.5) * jitter;
        p.y += (Math.random() - 0.5) * jitter;
        p.z += (Math.random() - 0.5) * jitter;
      }
      attr.setXYZ(i, p.x, p.y, p.z);
    }
    attr.needsUpdate = true;
  };

  // 2 vòng xung lực điện từ bung tỏa tại điểm đáp
  const pulseGeo = new THREE.RingGeometry(0.25, 0.48, 28);
  const pulseMatA = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });
  const pulseMatB = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });

  const pulseA = new THREE.Mesh(pulseGeo, pulseMatA);
  pulseA.rotation.x = -Math.PI / 2;
  pulseA.position.set(toPos.x, (toPos.y || 0) + 0.08, toPos.z);
  group.add(pulseA);

  const pulseB = new THREE.Mesh(pulseGeo, pulseMatB);
  pulseB.rotation.x = -Math.PI / 2;
  pulseB.position.set(toPos.x, (toPos.y || 0) + 0.14, toPos.z);
  group.add(pulseB);

  // Hạt điện từ dọc đường phóng tỷ lệ theo particleScale
  const sparkCount = Math.max(8, Math.round(24 * particleScale));
  const sparkGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const sparks = [];
  for (let i = 0; i < sparkCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x38bdf8 : 0x6ee7b7,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    const f = Math.random();
    mesh.position.lerpVectors(start, end, f);
    group.add(mesh);
    sparks.push({
      mesh,
      mat,
      vx: (Math.random() - 0.5) * 3.4,
      vy: 1.2 + Math.random() * 2.2,
      vz: (Math.random() - 0.5) * 3.4,
    });
  }

  scene.add(group);

  let elapsed = 0;
  const duration = 1.15;

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);

      updateBolt(boltA, 0.45);
      updateBolt(boltB, 0.65);

      const boltFade = Math.max(0, 1 - t * 1.4);
      boltA.mat.opacity = boltFade;
      boltB.mat.opacity = boltFade;

      pulseA.scale.setScalar(1 + t * 4.4);
      pulseMatA.opacity = (1 - t) * 0.9;

      const t2 = Math.max(0, t - 0.14) / 0.86;
      pulseB.scale.setScalar(1 + t2 * 3.6);
      pulseMatB.opacity = (1 - t2) * 0.85;

      for (const s of sparks) {
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.mesh.rotation.x += dt * 10;
        s.mesh.rotation.y += dt * 10;
        s.mat.opacity = Math.max(0, 1 - t);
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      boltA.geo.dispose();
      boltA.mat.dispose();
      boltB.geo.dispose();
      boltB.mat.dispose();
      pulseGeo.dispose();
      pulseMatA.dispose();
      pulseMatB.dispose();
      sparkGeo.dispose();
      for (const s of sparks) s.mat.dispose();
    },
  };
}
