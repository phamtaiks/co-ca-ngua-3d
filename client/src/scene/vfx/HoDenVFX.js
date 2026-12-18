import * as THREE from 'three';

/**
 * Vũ Trụ — Skill 1 (Hố Đen Tinh Hà / Bẻ Cong Trọng Lực):
 * Vòng xoáy tinh vân tím-vàng hút hạt sao vào tâm rồi bùng nổ sóng ánh sáng thiên hà.
 */
export function createHoDenVFX(scene, { targetPos }, particleScale = 1) {
  const root = new THREE.Group();
  root.position.set(targetPos.x, (targetPos.y || 0) + 0.55, targetPos.z);

  const duration = 1.5;
  const burstPhase = 0.68;
  let elapsed = 0;

  // 1. Lõi hố đen tuyệt đối + vòng chân trời sự kiện tím-vàng rực sáng
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x05020d });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 14), coreMat);
  root.add(core);

  const diskMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xc026d3,
    emissiveIntensity: 2.0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const accretionDisk = new THREE.Mesh(new THREE.RingGeometry(0.52, 1.35, 36), diskMat);
  accretionDisk.rotation.x = -Math.PI / 2 + 0.25;
  root.add(accretionDisk);

  // Vòng sáng thiên hà bùng nổ ở pha cuối
  const burstMat = new THREE.MeshStandardMaterial({
    color: 0xe879f9,
    emissive: 0xfacc15,
    emissiveIntensity: 2.1,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const galaxyWave = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.72, 36), burstMat);
  galaxyWave.rotation.x = -Math.PI / 2;
  galaxyWave.position.y = -0.45;
  root.add(galaxyWave);

  // 2. Hạt sao bị hút xoắn ốc vào tâm rồi bắn tung ra khi bùng nổ
  const starCount = Math.max(12, Math.round(32 * Math.max(0.35, particleScale)));
  const starGeo = new THREE.OctahedronGeometry(0.075, 0);
  const stars = [];
  for (let i = 0; i < starCount; i++) {
    const sMat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? 0xfef08a : 0xe879f9,
      emissive: new THREE.Color(i % 2 === 0 ? 0xfacc15 : 0xa855f7),
      emissiveIntensity: 1.9,
      transparent: true,
      opacity: 0.95,
    });
    const m = new THREE.Mesh(starGeo, sMat);
    const angle = (i / starCount) * Math.PI * 2;
    const startRadius = 2.0 + Math.random() * 1.4;
    const height = (Math.random() - 0.5) * 1.2;
    root.add(m);
    stars.push({ mesh: m, angle, startRadius, height });
  }

  scene.add(root);

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);

      accretionDisk.rotation.z = elapsed * 5.8;

      if (t < burstPhase) {
        const pullT = t / burstPhase;
        const coreScale = 0.5 + pullT * 0.9;
        core.scale.setScalar(coreScale);
        accretionDisk.scale.setScalar(0.75 + pullT * 0.55);

        for (const s of stars) {
          const r = THREE.MathUtils.lerp(s.startRadius, 0.25, pullT * pullT);
          const a = s.angle + pullT * 7.5;
          s.mesh.position.set(Math.cos(a) * r, s.height * (1 - pullT), Math.sin(a) * r);
          s.mesh.rotation.y += dt * 8;
        }
      } else {
        const bT = (t - burstPhase) / (1 - burstPhase);
        const fade = Math.max(0, 1 - bT);

        core.scale.setScalar(Math.max(0.05, 1.4 * fade));
        accretionDisk.scale.setScalar(1.3 + bT * 2.2);
        diskMat.opacity = fade * 0.95;

        galaxyWave.scale.setScalar(1 + bT * 6.2);
        burstMat.opacity = fade * 0.95;

        for (const s of stars) {
          const r = 0.25 + bT * 3.8;
          const a = s.angle + 7.5 + bT * 2.0;
          s.mesh.position.set(Math.cos(a) * r, bT * 0.8, Math.sin(a) * r);
          s.mesh.material.opacity = fade;
        }
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(root);
      core.geometry.dispose();
      coreMat.dispose();
      accretionDisk.geometry.dispose();
      diskMat.dispose();
      galaxyWave.geometry.dispose();
      burstMat.dispose();
      starGeo.dispose();
      for (const s of stars) s.mesh.material.dispose();
    },
  };
}
