import * as THREE from 'three';

/**
 * Vũ Trụ — Skill 2 (Cổng Không Gian):
 * Mở đồng thời 2 vòng xoáy thiên hà 3D (Cổng Vào tím-xanh, Cổng Ra vàng-tím) có viền sao xoay ngược chiều
 * kèm tia sáng kết nối bùng lóe lúc chiến mã dịch chuyển ra khỏi cổng đến.
 */
export function createCongKhongGianVFX(scene, { fromPos, toPos }, particleScale = 1) {
  const root = new THREE.Group();
  const duration = 1.45;
  let elapsed = 0;

  function buildPortal(pos, primaryHex, rimHex) {
    const g = new THREE.Group();
    g.position.set(pos.x, (pos.y || 0) + 0.06, pos.z);

    const coreMat = new THREE.MeshStandardMaterial({
      color: primaryHex,
      emissive: new THREE.Color(primaryHex),
      emissiveIntensity: 1.7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const coreDisc = new THREE.Mesh(new THREE.CircleGeometry(0.66, 28), coreMat);
    coreDisc.rotation.x = -Math.PI / 2;
    g.add(coreDisc);

    const rimMat = new THREE.MeshStandardMaterial({
      color: rimHex,
      emissive: new THREE.Color(rimHex),
      emissiveIntensity: 2.0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    const outerRim = new THREE.Mesh(new THREE.RingGeometry(0.68, 0.94, 32), rimMat);
    outerRim.rotation.x = -Math.PI / 2;
    outerRim.position.y = 0.02;
    g.add(outerRim);

    const innerRim = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.45, 6), rimMat);
    innerRim.rotation.x = -Math.PI / 2;
    innerRim.position.y = 0.04;
    g.add(innerRim);

    // Cột ánh sáng bùng lên lúc dịch chuyển
    const beamMat = new THREE.MeshStandardMaterial({
      color: rimHex,
      emissive: new THREE.Color(rimHex),
      emissiveIntensity: 1.9,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.7, 3.2, 16, 1, true), beamMat);
    beam.position.y = 1.6;
    g.add(beam);

    root.add(g);
    return { g, coreDisc, coreMat, outerRim, innerRim, rimMat, beam, beamMat };
  }

  // Cổng Vào (tím-xanh) & Cổng Ra (vàng-tím)
  const entryPortal = buildPortal(fromPos, 0x7c3aed, 0x38bdf8);
  const exitPortal = buildPortal(toPos, 0xa855f7, 0xfacc15);

  // Hạt sao xoay quanh cả 2 cổng
  const starCount = Math.max(8, Math.round(20 * Math.max(0.4, particleScale)));
  const starGeo = new THREE.OctahedronGeometry(0.068, 0);
  const starMatA = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: 0.95,
  });
  const starMatB = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: 0.95,
  });

  const stars = [];
  for (let i = 0; i < starCount; i++) {
    const isExit = i >= starCount / 2;
    const m = new THREE.Mesh(starGeo, isExit ? starMatB : starMatA);
    const parent = isExit ? exitPortal.g : entryPortal.g;
    parent.add(m);
    stars.push({
      mesh: m,
      angle: (i / (starCount / 2)) * Math.PI * 2,
      radius: 0.65 + (i % 3) * 0.16,
      dir: isExit ? -1 : 1,
      speed: 1.2 + Math.random() * 1.4,
    });
  }

  scene.add(root);

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const openScale = t < 0.18 ? t / 0.18 : t > 0.78 ? Math.max(0.05, (1 - t) / 0.22) : 1;
      const fade = t > 0.72 ? Math.max(0, 1 - (t - 0.72) / 0.28) : 1;

      entryPortal.g.scale.set(openScale, 1, openScale);
      exitPortal.g.scale.set(openScale, 1, openScale);

      // 2 cổng xoay ngược chiều nhau
      entryPortal.outerRim.rotation.z = elapsed * 4.2;
      entryPortal.innerRim.rotation.z = -elapsed * 5.8;
      exitPortal.outerRim.rotation.z = -elapsed * 4.2;
      exitPortal.innerRim.rotation.z = elapsed * 5.8;

      entryPortal.coreMat.opacity = 0.78 * fade;
      entryPortal.rimMat.opacity = 0.96 * fade;
      entryPortal.beamMat.opacity = 0.45 * fade;

      // Cổng Ra lóe sáng bùng lên lúc quân cờ xuất hiện (t ~ 0.45)
      const exitFlash = Math.exp(-Math.pow((t - 0.45) / 0.18, 2));
      exitPortal.coreMat.opacity = (0.78 + exitFlash * 0.22) * fade;
      exitPortal.rimMat.opacity = 0.96 * fade;
      exitPortal.beamMat.opacity = (0.4 + exitFlash * 0.55) * fade;
      exitPortal.beam.scale.set(1 + exitFlash * 0.45, 1 + exitFlash * 0.4, 1 + exitFlash * 0.45);

      for (const s of stars) {
        const a = s.angle + elapsed * 4.4 * s.dir;
        s.mesh.position.set(Math.cos(a) * s.radius, 0.2 + ((elapsed * s.speed) % 2.1), Math.sin(a) * s.radius);
      }
      starMatA.opacity = fade;
      starMatB.opacity = fade;
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(root);
      for (const p of [entryPortal, exitPortal]) {
        p.coreDisc.geometry.dispose();
        p.coreMat.dispose();
        p.outerRim.geometry.dispose();
        p.innerRim.geometry.dispose();
        p.rimMat.dispose();
        p.beam.geometry.dispose();
        p.beamMat.dispose();
      }
      starGeo.dispose();
      starMatA.dispose();
      starMatB.dispose();
    },
  };
}
