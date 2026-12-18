import * as THREE from 'three';

/**
 * Robot — Skill 2 (Xung Nhiễu EMP):
 * Vòm sóng điện từ xanh-tím lan rộng trên bàn cờ + tia sét/nhiễu điện giật quanh mục tiêu.
 */
export function createEmpVFX(scene, { targetPos, affectedCoords = [] }, particleScale = 1) {
  const root = new THREE.Group();
  root.position.set(targetPos.x, (targetPos.y || 0) + 0.05, targetPos.z);

  const duration = 1.35;
  let elapsed = 0;

  // 1. Vòm sóng điện từ xanh-tím mở rộng
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x7c3aed,
    emissiveIntensity: 1.7,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    wireframe: false,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), domeMat);
  root.add(dome);

  // Lưới wireframe xanh cyan bao quanh vòm EMP
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    wireframe: true,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const wireDome = new THREE.Mesh(new THREE.SphereGeometry(0.78, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), wireMat);
  root.add(wireDome);

  // 2. Vòng sóng xung điện quét sát bàn cờ
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.9,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const pulseRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.72, 32), ringMat);
  pulseRing.rotation.x = -Math.PI / 2;
  root.add(pulseRing);

  // 3. Các tia sét nhiễu điện (Electric Sparks) giật quanh tâm và các quân địch bị ảnh hưởng
  const boltCount = Math.max(8, Math.round(18 * Math.max(0.4, particleScale)));
  const boltGeo = new THREE.BoxGeometry(0.055, 0.85, 0.055);
  const boltMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.2,
    transparent: true,
    opacity: 0.95,
  });

  const anchorPoints =
    affectedCoords.length > 0
      ? affectedCoords.map((c) => new THREE.Vector3(c.x - targetPos.x, 0.55, c.z - targetPos.z))
      : [new THREE.Vector3(0, 0.55, 0)];

  const bolts = [];
  for (let i = 0; i < boltCount; i++) {
    const anchor = anchorPoints[i % anchorPoints.length];
    const m = new THREE.Mesh(boltGeo, boltMat);
    const a = (i / boltCount) * Math.PI * 2;
    const r = 0.25 + Math.random() * 0.55;
    m.position.set(anchor.x + Math.cos(a) * r, anchor.y + Math.random() * 0.4, anchor.z + Math.sin(a) * r);
    m.rotation.set((Math.random() - 0.5) * 1.4, Math.random() * Math.PI, (Math.random() - 0.5) * 1.4);
    root.add(m);
    bolts.push({ mesh: m, anchor, phase: i * 1.7 });
  }

  scene.add(root);

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const fade = Math.max(0, 1 - t);

      const scale = 1 + eased * 5.8;
      dome.scale.setScalar(scale);
      wireDome.scale.setScalar(scale * 1.03);
      wireDome.rotation.y = elapsed * 1.8;

      domeMat.opacity = fade * 0.45;
      wireMat.opacity = fade * 0.62;

      pulseRing.scale.setScalar(1 + eased * 7.2);
      ringMat.opacity = fade * 0.95;

      // Hiệu ứng giật sét ngẫu nhiên tần số cao
      for (const b of bolts) {
        const flicker = Math.sin(elapsed * 42 + b.phase) > -0.2;
        b.mesh.visible = flicker;
        b.mesh.rotation.z += dt * 16;
      }
      boltMat.opacity = fade;
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(root);
      dome.geometry.dispose();
      domeMat.dispose();
      wireDome.geometry.dispose();
      wireMat.dispose();
      pulseRing.geometry.dispose();
      ringMat.dispose();
      boltGeo.dispose();
      boltMat.dispose();
    },
  };
}
