import * as THREE from 'three';

/**
 * Sử Thi — Skill 2 (Địa Liệt Dung Nham):
 * - mode 'place': Khắc ấn dung nham nứt phát sáng rực rỡ sôi sục trên ô bẫy.
 * - mode 'erupt': Phun trào cột dung nham rực lửa + mảnh đá obsidian tối màu văng tung tóe.
 */
export function createDiaLietVFX(scene, { targetPos, mode = 'place' }, particleScale = 1) {
  const root = new THREE.Group();
  root.position.set(targetPos.x, (targetPos.y || 0) + 0.03, targetPos.z);

  const isErupt = mode === 'erupt';
  const duration = isErupt ? 1.35 : 0.95;
  let elapsed = 0;

  // Vết nứt dung nham phát sáng
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xff5500,
    emissive: 0xff3300,
    emissiveIntensity: 1.85,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const fissure = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.72, 6), coreMat);
  fissure.rotation.x = -Math.PI / 2;
  root.add(fissure);

  // Cột dung nham phun trào (mạnh khi erupt, nhẹ khi đặt bẫy)
  const colMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf97316,
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: isErupt ? 0.92 : 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const lavaColumn = new THREE.Mesh(
    new THREE.CylinderGeometry(isErupt ? 0.34 : 0.16, isErupt ? 0.64 : 0.35, isErupt ? 4.4 : 1.3, 12, 1, true),
    colMat
  );
  lavaColumn.position.y = isErupt ? 2.2 : 0.65;
  root.add(lavaColumn);

  // Mảnh đá obsidian tối màu + giọt dung nham văng tung tóe
  const rockCount = Math.max(6, Math.round((isErupt ? 22 : 10) * Math.max(0.35, particleScale)));
  const rockGeo = new THREE.DodecahedronGeometry(isErupt ? 0.14 : 0.08, 0);
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    emissive: 0x991b1b,
    emissiveIntensity: 0.45,
    roughness: 0.85,
    transparent: true,
    opacity: 1,
  });
  const magmaMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf97316,
    emissiveIntensity: 1.9,
    transparent: true,
    opacity: 1,
  });

  const chunks = [];
  for (let i = 0; i < rockCount; i++) {
    const isLava = i % 2 === 0;
    const mesh = new THREE.Mesh(rockGeo, isLava ? magmaMat : obsidianMat);
    const a = (i / rockCount) * Math.PI * 2 + Math.random() * 0.4;
    const speed = (isErupt ? 2.2 : 1.0) + Math.random() * (isErupt ? 2.8 : 1.2);
    root.add(mesh);
    chunks.push({
      mesh,
      vx: Math.cos(a) * speed,
      vy: (isErupt ? 4.4 : 2.1) + Math.random() * (isErupt ? 3.2 : 1.3),
      vz: Math.sin(a) * speed,
    });
  }

  scene.add(root);

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const fade = Math.max(0, 1 - t);

      fissure.rotation.z = elapsed * 2.2;
      fissure.scale.setScalar(1 + Math.sin(elapsed * 14) * 0.08 + t * (isErupt ? 1.8 : 0.45));
      coreMat.opacity = fade * 0.95;

      const colScaleY = isErupt ? Math.sin(Math.min(1, t * 1.4) * Math.PI) : 1 - t;
      lavaColumn.scale.set(1 + t * 0.45, Math.max(0.05, colScaleY), 1 + t * 0.45);
      colMat.opacity = fade * (isErupt ? 0.92 : 0.45);

      for (const c of chunks) {
        c.mesh.position.x += c.vx * dt;
        c.mesh.position.y += c.vy * dt;
        c.mesh.position.z += c.vz * dt;
        c.vy -= 11.5 * dt;
        c.mesh.rotation.x += dt * 7;
        c.mesh.rotation.z += dt * 6;
      }
      obsidianMat.opacity = fade;
      magmaMat.opacity = fade;
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(root);
      fissure.geometry.dispose();
      coreMat.dispose();
      lavaColumn.geometry.dispose();
      colMat.dispose();
      rockGeo.dispose();
      obsidianMat.dispose();
      magmaMat.dispose();
    },
  };
}
