import * as THREE from 'three';

/**
 * Tu Tiên — Skill 2 (Bát Quái Hộ Thể):
 * Trận đồ Bát Quái 3D phát sáng xoay tròn + 4 lá bùa vàng bay quỹ đạo + luồng hào quang trắng-ngọc.
 */
export function createBatQuaiVFX(scene, { targetPos, isCounter = false }, particleScale = 1) {
  const root = new THREE.Group();
  root.position.set(targetPos.x, (targetPos.y || 0) + 0.04, targetPos.z);

  const duration = isCounter ? 1.15 : 1.45;
  let elapsed = 0;

  // 1. Trận đồ Bát Quái bát giác phát sáng rực (Bloom pop)
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.75,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const baguaOuter = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.05, 8), ringMat);
  baguaOuter.rotation.x = -Math.PI / 2;
  root.add(baguaOuter);

  const jadeMat = new THREE.MeshStandardMaterial({
    color: 0xa7f3d0,
    emissive: 0x10b981,
    emissiveIntensity: 1.65,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const baguaInner = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 8), jadeMat);
  baguaInner.rotation.x = -Math.PI / 2;
  baguaInner.position.y = 0.025;
  root.add(baguaInner);

  // 2. Luồng hào quang cột ánh sáng trắng-ngọc bao quanh chiến mã
  const auraMat = new THREE.MeshStandardMaterial({
    color: 0xecfdf5,
    emissive: 0x34d399,
    emissiveIntensity: 1.45,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const auraCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.84, 2.2, 16, 1, true), auraMat);
  auraCylinder.position.y = 1.1;
  root.add(auraCylinder);

  // 3. 4 lá bùa vàng bay quỹ đạo quanh quân cờ
  const talismanGroup = new THREE.Group();
  talismanGroup.position.y = 0.95;
  const talismanGeo = new THREE.BoxGeometry(0.18, 0.44, 0.02);
  const talismanMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xeab308,
    emissiveIntensity: 1.8,
    roughness: 0.25,
    transparent: true,
    opacity: 0.96,
  });
  const talismans = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const tMesh = new THREE.Mesh(talismanGeo, talismanMat);
    tMesh.position.set(Math.cos(a) * 0.92, 0, Math.sin(a) * 0.92);
    tMesh.rotation.y = -a + Math.PI / 2;
    talismanGroup.add(tMesh);
    talismans.push({ mesh: tMesh, angle: a });
  }
  root.add(talismanGroup);

  // 4. Hạt linh khí bay lên (tôn trọng particleScale)
  const sparkCount = Math.max(6, Math.round(16 * Math.max(0.35, particleScale)));
  const sparkGeo = new THREE.OctahedronGeometry(0.06, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.9,
  });
  const sparks = [];
  for (let i = 0; i < sparkCount; i++) {
    const m = new THREE.Mesh(sparkGeo, sparkMat);
    const a = Math.random() * Math.PI * 2;
    const r = 0.4 + Math.random() * 0.65;
    m.position.set(Math.cos(a) * r, Math.random() * 0.6, Math.sin(a) * r);
    root.add(m);
    sparks.push({ mesh: m, vy: 1.5 + Math.random() * 1.6 });
  }

  scene.add(root);

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const fade = t > 0.68 ? Math.max(0, 1 - (t - 0.68) / 0.32) : 1;

      baguaOuter.rotation.z = elapsed * (isCounter ? 5.2 : 2.5);
      baguaInner.rotation.z = -elapsed * (isCounter ? 6.0 : 3.2);
      if (isCounter) {
        const burst = 1 + Math.sin(t * Math.PI) * 0.75;
        baguaOuter.scale.setScalar(burst);
      }

      talismanGroup.rotation.y = elapsed * (isCounter ? 6.5 : 3.4);
      for (let i = 0; i < talismans.length; i++) {
        talismans[i].mesh.position.y = Math.sin(elapsed * 5 + i * 1.5) * 0.18;
      }

      auraCylinder.scale.set(1 + t * 0.25, 1 + Math.sin(t * Math.PI) * 0.2, 1 + t * 0.25);
      auraMat.opacity = 0.42 * fade;
      ringMat.opacity = 0.95 * fade;
      jadeMat.opacity = 0.72 * fade;
      talismanMat.opacity = 0.96 * fade;
      sparkMat.opacity = 0.9 * fade;

      for (const s of sparks) {
        s.mesh.position.y += s.vy * dt;
        s.mesh.rotation.y += dt * 6;
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(root);
      baguaOuter.geometry.dispose();
      ringMat.dispose();
      baguaInner.geometry.dispose();
      jadeMat.dispose();
      auraCylinder.geometry.dispose();
      auraMat.dispose();
      talismanGeo.dispose();
      talismanMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    },
  };
}
