import * as THREE from 'three';

/**
 * Tu Tiên — Skill 1 (Vạn Kiếm Quy Tông):
 * 3-4 tàn ảnh (ghost trail) màu ngọc bích mờ dần + luồng khí kiếm xoay + mưa phi kiếm giáng xuống trận pháp.
 */
export function createVanKiemVFX(scene, { targetPos, endPos = null }, particleScale = 1) {
  const root = new THREE.Group();
  root.position.set(targetPos.x, (targetPos.y || 0) + 0.04, targetPos.z);

  const duration = 1.45;
  let elapsed = 0;

  // 1. Trận pháp kiếm đạo xanh ngọc phát sáng dưới đất
  const sigilMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 1.75,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.18, 8), sigilMat);
  outerRing.rotation.x = -Math.PI / 2;
  root.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.62, 24),
    new THREE.MeshBasicMaterial({
      color: 0xa7f3d0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.02;
  root.add(innerRing);

  // 2. Luồng khí kiếm xoắn ốc bao quanh đường giáng kiếm
  const spiralMat = new THREE.MeshStandardMaterial({
    color: 0x6ee7b7,
    emissive: 0x10b981,
    emissiveIntensity: 1.6,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const qiRibbons = [];
  for (let i = 0; i < 3; i++) {
    const torus = new THREE.Mesh(new THREE.TorusGeometry(0.65 + i * 0.16, 0.032, 8, 28, Math.PI * 1.4), spiralMat);
    torus.rotation.x = Math.PI / 2;
    torus.position.y = 0.5 + i * 0.85;
    root.add(torus);
    qiRibbons.push({ mesh: torus, speed: (i % 2 === 0 ? 1 : -1) * (5 + i * 1.6) });
  }

  // 3. 4 tàn ảnh ngọc bích mờ dần dọc đường kiếm khí (Ghost Trail)
  const ghostGeo = new THREE.ConeGeometry(0.28, 1.05, 6);
  const ghosts = [];
  const dest = endPos || targetPos;
  const dx = dest.x - targetPos.x;
  const dz = dest.z - targetPos.z;
  for (let i = 0; i < 4; i++) {
    const frac = (i + 1) / 4;
    const gMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.65 - i * 0.12,
      depthWrite: false,
    });
    const ghost = new THREE.Mesh(ghostGeo, gMat);
    ghost.position.set(dx * frac * 0.85, 0.55 + (3 - i) * 0.18, dz * frac * 0.85);
    root.add(ghost);
    ghosts.push({ mesh: ghost, baseOpacity: 0.65 - i * 0.12, delay: i * 0.08 });
  }

  // 4. 8–12 thanh phi kiếm phát sáng lao từ trên cao cắm xuống
  const swordCount = Math.max(6, Math.round(12 * Math.max(0.45, particleScale)));
  const bladeGeo = new THREE.OctahedronGeometry(0.11, 0);
  const swordMat = new THREE.MeshStandardMaterial({
    color: 0xd1fae5,
    emissive: 0x10b981,
    emissiveIntensity: 1.9,
    roughness: 0.1,
    metalness: 0.7,
    transparent: true,
    opacity: 1,
  });
  const swords = [];
  for (let i = 0; i < swordCount; i++) {
    const a = (i / swordCount) * Math.PI * 2;
    const r = 0.25 + (i % 3) * 0.34;
    const sword = new THREE.Mesh(bladeGeo, swordMat);
    sword.scale.set(0.35, 3.8, 0.25);
    const startY = 6.2 + (i % 4) * 1.1;
    const endY = 0.55;
    sword.position.set(Math.cos(a) * r, startY, Math.sin(a) * r);
    sword.rotation.set(0.12, -a, 0.12);
    root.add(sword);
    swords.push({ mesh: sword, startY, endY, delay: i * 0.032 });
  }

  scene.add(root);

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const fade = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;

      outerRing.rotation.z = elapsed * 2.4;
      innerRing.rotation.z = -elapsed * 3.2;
      sigilMat.opacity = 0.9 * fade;
      innerRing.material.opacity = 0.85 * fade;

      for (const r of qiRibbons) {
        r.mesh.rotation.z += dt * r.speed;
        r.mesh.position.y = Math.max(0.15, r.mesh.position.y - dt * 1.4);
      }
      spiralMat.opacity = 0.82 * fade;

      for (const g of ghosts) {
        const gt = Math.max(0, Math.min(1, (elapsed - g.delay) / 0.85));
        g.mesh.scale.setScalar(1 + gt * 0.28);
        g.mesh.material.opacity = g.baseOpacity * (1 - gt);
      }

      for (const s of swords) {
        const st = Math.max(0, Math.min(1, (elapsed - s.delay) / 0.34));
        const eased = st * st;
        s.mesh.position.y = THREE.MathUtils.lerp(s.startY, s.endY, eased);
      }
      swordMat.opacity = fade;
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(root);
      outerRing.geometry.dispose();
      sigilMat.dispose();
      innerRing.geometry.dispose();
      innerRing.material.dispose();
      for (const r of qiRibbons) r.mesh.geometry.dispose();
      spiralMat.dispose();
      ghostGeo.dispose();
      for (const g of ghosts) g.mesh.material.dispose();
      bladeGeo.dispose();
      swordMat.dispose();
    },
  };
}
