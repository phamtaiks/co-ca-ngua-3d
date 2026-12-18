import * as THREE from 'three';

/**
 * VFX Robot Slot 2: Xung Nhiễu EMP
 * Vòm sóng điện từ xanh-tím lan tỏa kèm tia sét nhiễu trên quân địch.
 */
export function createEmpVFX(scene, { targetPos }, particleScale = 1) {
  const group = new THREE.Group();
  group.position.set(targetPos.x, (targetPos.y || 0) + 0.15, targetPos.z);

  // Vòm sóng điện từ xanh-tím lan tỏa
  const domeGeo = new THREE.SphereGeometry(0.65, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const domeMat = new THREE.MeshBasicMaterial({
    color: 0x6366f1,
    transparent: true,
    opacity: 0.55,
    wireframe: true,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  group.add(dome);

  const ringGeo = new THREE.RingGeometry(0.3, 0.52, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);

  // Các tia sét nhiễu điện từ zic-zac quanh mục tiêu
  const arcCount = Math.max(3, Math.round(7 * particleScale));
  const arcs = [];
  for (let i = 0; i < arcCount; i++) {
    const pts = new Float32Array(7 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: i % 2 === 0 ? 0x38bdf8 : 0xc084fc,
      transparent: true,
      opacity: 1,
    });
    const line = new THREE.Line(geo, mat);
    group.add(line);
    arcs.push({ geo, mat, baseAngle: (i / arcCount) * Math.PI * 2 });
  }

  scene.add(group);

  let elapsed = 0;
  const duration = 1.25;

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);

      dome.scale.setScalar(1 + t * 4.2);
      dome.rotation.y += dt * 3;
      domeMat.opacity = (1 - t) * 0.58;

      ring.scale.setScalar(1 + t * 5.2);
      ringMat.opacity = (1 - t) * 0.92;

      for (const arc of arcs) {
        const attr = arc.geo.getAttribute('position');
        const radius = 0.45 + t * 1.1;
        for (let k = 0; k < 7; k++) {
          const f = k / 6;
          const a = arc.baseAngle + f * 1.4 + elapsed * 4;
          const x = Math.cos(a) * radius + (Math.random() - 0.5) * 0.28;
          const y = f * 1.85 + (Math.random() - 0.5) * 0.2;
          const z = Math.sin(a) * radius + (Math.random() - 0.5) * 0.28;
          attr.setXYZ(k, x, y, z);
        }
        attr.needsUpdate = true;
        arc.mat.opacity = Math.max(0, 1 - t * 1.1);
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      domeGeo.dispose();
      domeMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      for (const arc of arcs) {
        arc.geo.dispose();
        arc.mat.dispose();
      }
    },
  };
}
