import * as THREE from 'three';

/**
 * VFX Vũ Trụ Slot 2: Cổng Không Gian
 * Hai vòng cổng không gian xoáy tím-vàng xuất hiện ở ô xuất phát và ô đích lúc dịch chuyển.
 */
export function createCongKhongGianVFX(scene, { fromPos, toPos }, particleScale = 1) {
  const group = new THREE.Group();

  const buildPortal = (pos) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(pos.x, (pos.y || 0) + 0.85, pos.z);

    const outerGeo = new THREE.TorusGeometry(0.72, 0.06, 10, 32);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.95,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    pGroup.add(outer);

    const innerGeo = new THREE.TorusGeometry(0.54, 0.04, 8, 28);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xf5d061,
      transparent: true,
      opacity: 0.9,
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    pGroup.add(inner);

    const discGeo = new THREE.CircleGeometry(0.52, 24);
    const discMat = new THREE.MeshBasicMaterial({
      color: 0x3b0764,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    pGroup.add(disc);

    group.add(pGroup);
    return { pGroup, outer, inner, disc, outerGeo, outerMat, innerGeo, innerMat, discGeo, discMat };
  };

  const portalA = buildPortal(fromPos);
  const portalB = buildPortal(toPos);

  // Hướng 2 cổng về phía nhau
  portalA.pGroup.lookAt(toPos.x, (toPos.y || 0) + 0.85, toPos.z);
  portalB.pGroup.lookAt(fromPos.x, (fromPos.y || 0) + 0.85, fromPos.z);

  // Hạt ánh sao dịch chuyển giữa 2 cổng
  const sparkCount = Math.max(8, Math.round(22 * particleScale));
  const sparkGeo = new THREE.OctahedronGeometry(0.08, 0);
  const sparks = [];
  const pA = new THREE.Vector3(fromPos.x, (fromPos.y || 0) + 0.8, fromPos.z);
  const pB = new THREE.Vector3(toPos.x, (toPos.y || 0) + 0.8, toPos.z);

  for (let i = 0; i < sparkCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xf5d061 : 0xe879f9,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.position.copy(pA);
    group.add(mesh);
    sparks.push({
      mesh,
      mat,
      offset: new THREE.Vector3(
        (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 0.8
      ),
      delay: Math.random() * 0.25,
    });
  }

  scene.add(group);

  let elapsed = 0;
  const duration = 1.25;

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const scaleCurve = t < 0.2 ? t / 0.2 : t > 0.78 ? (1 - t) / 0.22 : 1;
      const s = Math.max(0.01, scaleCurve);

      for (const p of [portalA, portalB]) {
        p.pGroup.scale.setScalar(s);
        p.outer.rotation.z += dt * 4.5;
        p.inner.rotation.z -= dt * 6.0;
        p.outerMat.opacity = s * 0.95;
        p.innerMat.opacity = s * 0.9;
        p.discMat.opacity = s * 0.65;
      }

      for (const sp of sparks) {
        const localT = Math.max(0, Math.min(1, (elapsed - sp.delay) / 0.65));
        sp.mesh.position.lerpVectors(pA, pB, localT);
        sp.mesh.position.addScaledVector(sp.offset, Math.sin(localT * Math.PI));
        sp.mat.opacity = Math.sin(localT * Math.PI);
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      for (const p of [portalA, portalB]) {
        p.outerGeo.dispose();
        p.outerMat.dispose();
        p.innerGeo.dispose();
        p.innerMat.dispose();
        p.discGeo.dispose();
        p.discMat.dispose();
      }
      sparkGeo.dispose();
      for (const sp of sparks) sp.mat.dispose();
    },
  };
}
