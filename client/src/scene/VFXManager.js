import * as THREE from 'three';
import { FACTIONS } from '../../../shared/factions.js';
import { getStableCoord, getTrackCoord } from '../../../shared/boardLayout.js';
import { createVanKiemVFX } from './vfx/VanKiemVFX.js';
import { createThienThachVFX } from './vfx/ThienThachVFX.js';
import { createPlasmaVFX } from './vfx/PlasmaVFX.js';
import { createHoDenVFX } from './vfx/HoDenVFX.js';
import { createBatQuaiVFX } from './vfx/BatQuaiVFX.js';
import { createDiaLietVFX } from './vfx/DiaLietVFX.js';
import { createEmpVFX } from './vfx/EmpVFX.js';
import { createCongKhongGianVFX } from './vfx/CongKhongGianVFX.js';
import { createImpactShockwaveVFX } from './vfx/ImpactShockwaveVFX.js';

/**
 * Hiệu ứng Đá Ngựa (Kick VFX): vòng sóng xung kích màu phe tấn công + chùm tia lửa
 * văng mạnh theo đúng hướng quân bị đá bay về chuồng.
 */
function createDirectionalKickVFX(scene, { impactPos, stablePos, colorHex, accentHex }, particleScale = 1) {
  const group = new THREE.Group();
  group.position.set(impactPos.x, (impactPos.y || 0) + 0.25, impactPos.z);

  const dirVec = new THREE.Vector3(
    (stablePos?.x || 0) - impactPos.x,
    0,
    (stablePos?.z || 0) - impactPos.z
  );
  if (dirVec.lengthSq() < 0.01) dirVec.set(0, 0, 1);
  dirVec.normalize();

  // 1. Vòng sóng xung kích màu phe tấn công (Bloom sáng rõ)
  const waveMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: new THREE.Color(colorHex),
    emissiveIntensity: 1.6,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const shockwave = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.45, 32), waveMat);
  shockwave.rotation.x = -Math.PI / 2;
  group.add(shockwave);

  // Vòng lõi sáng thứ 2
  const innerMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const innerWave = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.24, 24), innerMat);
  innerWave.rotation.x = -Math.PI / 2;
  innerWave.position.y = 0.03;
  group.add(innerWave);

  // 2. Chùm tia lửa văng theo hướng quân bị đá
  const count = Math.max(8, Math.round(24 * Math.max(0.35, particleScale)));
  const sparkGeo = new THREE.OctahedronGeometry(0.095, 0);
  const sparks = [];

  for (let i = 0; i < count; i++) {
    const isAccent = i % 3 === 0;
    const mat = new THREE.MeshStandardMaterial({
      color: isAccent ? 0xfef08a : colorHex,
      emissive: new THREE.Color(isAccent ? accentHex : colorHex),
      emissiveIntensity: 1.8,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(sparkGeo, mat);
    mesh.scale.set(0.65, 1.8, 0.65);

    // 70% tia văng tập trung thành hình nón theo hướng bay của nạn nhân
    const spreadAngle = (Math.random() - 0.5) * (i < count * 0.7 ? 1.15 : Math.PI * 2);
    const cosA = Math.cos(spreadAngle);
    const sinA = Math.sin(spreadAngle);
    const vxDir = dirVec.x * cosA - dirVec.z * sinA;
    const vzDir = dirVec.x * sinA + dirVec.z * cosA;
    const speed = 3.4 + Math.random() * 4.4;

    group.add(mesh);
    sparks.push({
      mesh,
      vx: vxDir * speed,
      vy: 2.0 + Math.random() * 3.8,
      vz: vzDir * speed,
    });
  }

  scene.add(group);
  let elapsed = 0;
  const duration = 0.72;

  return {
    update(dt) {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);

      shockwave.scale.setScalar(1 + eased * 4.8);
      waveMat.opacity = (1 - t) * 0.95;

      innerWave.scale.setScalar(1 + eased * 3.1);
      innerMat.opacity = (1 - t) * 0.85;

      for (const s of sparks) {
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.vy -= 10.5 * dt;
        s.mesh.rotation.x += dt * 10;
        s.mesh.rotation.z += dt * 8;
        s.mesh.material.opacity = Math.max(0, 1 - t);
      }
    },
    isDone() {
      return elapsed >= duration;
    },
    dispose() {
      scene.remove(group);
      shockwave.geometry.dispose();
      waveMat.dispose();
      innerWave.geometry.dispose();
      innerMat.dispose();
      sparkGeo.dispose();
      for (const s of sparks) s.mesh.material.dispose();
    },
  };
}

export class VfxManager {
  constructor(scene, particleScale = 1, maxConcurrent = 8) {
    this.scene = scene;
    this.particleScale = particleScale;
    this.maxConcurrent = Math.max(2, Number(maxConcurrent) || 8);
    this.effects = [];
  }

  setParticleScale(scale, maxConcurrent = null) {
    this.particleScale = scale ?? 1;
    if (typeof maxConcurrent === 'number') {
      this.maxConcurrent = Math.max(2, maxConcurrent);
    }
  }

  pushEffect(fx) {
    if (!fx) return;
    while (this.effects.length >= this.maxConcurrent) {
      const oldest = this.effects.shift();
      oldest?.dispose();
    }
    this.effects.push(fx);
  }

  clearAll() {
    for (const fx of this.effects) fx.dispose();
    this.effects = [];
  }

  playKickVFX(kickData) {
    if (typeof kickData?.atTrackIndex !== 'number') return;
    const impactPos = getTrackCoord(kickData.atTrackIndex);
    const stablePos = getStableCoord(kickData.victimFactionId, kickData.returnSlotIndex || 0);
    const attacker = FACTIONS[kickData.attackerFactionId];
    const colorHex = attacker ? attacker.color : 0xf97316;
    const accentHex = attacker ? attacker.accentColor : 0xfde047;

    this.pushEffect(
      createDirectionalKickVFX(
        this.scene,
        { impactPos, stablePos, colorHex, accentHex },
        this.particleScale
      )
    );
  }

  playSkillVFX(skillEvent) {
    const impactCoord =
      typeof skillEvent.impactTrackIndex === 'number'
        ? getTrackCoord(skillEvent.impactTrackIndex)
        : { x: 0, y: 0, z: 0 };

    const faction = FACTIONS[skillEvent.casterFactionId];
    const color = faction ? faction.color : 0xf5d061;
    const accentColor = faction ? faction.accentColor : 0xffffff;

    let fx = null;
    let shockDelay = 0.22;

    if (skillEvent.skillId === 'van_kiem') {
      const toCoord =
        typeof skillEvent.pushedPieces?.[0]?.toTrackIndex === 'number'
          ? getTrackCoord(skillEvent.pushedPieces[0].toTrackIndex)
          : impactCoord;
      fx = createVanKiemVFX(this.scene, { targetPos: impactCoord, endPos: toCoord }, this.particleScale);
      shockDelay = 0.26;
    } else if (skillEvent.skillId === 'bat_quai') {
      fx = createBatQuaiVFX(
        this.scene,
        { targetPos: impactCoord, isCounter: false },
        this.particleScale
      );
      shockDelay = 0.16;
    } else if (skillEvent.skillId === 'thien_thach') {
      fx = createThienThachVFX(this.scene, { targetPos: impactCoord }, this.particleScale);
      shockDelay = 0.36;
    } else if (skillEvent.skillId === 'dia_liet') {
      fx = createDiaLietVFX(
        this.scene,
        { targetPos: impactCoord, mode: 'place' },
        this.particleScale
      );
      shockDelay = 0.14;
    } else if (skillEvent.skillId === 'xung_plasma') {
      const fromCoord =
        typeof skillEvent.fromTrackIndex === 'number'
          ? getTrackCoord(skillEvent.fromTrackIndex)
          : impactCoord;
      const toCoord =
        typeof skillEvent.toTrackIndex === 'number'
          ? getTrackCoord(skillEvent.toTrackIndex)
          : impactCoord;
      fx = createPlasmaVFX(
        this.scene,
        { fromPos: fromCoord, toPos: toCoord },
        this.particleScale
      );
      shockDelay = 0.12;
    } else if (skillEvent.skillId === 'xung_emp') {
      const affectedCoords = Array.isArray(skillEvent.affectedTrackIndices)
        ? skillEvent.affectedTrackIndices.map((idx) => getTrackCoord(idx))
        : [];
      fx = createEmpVFX(
        this.scene,
        { targetPos: impactCoord, affectedCoords },
        this.particleScale
      );
      shockDelay = 0.15;
    } else if (skillEvent.skillId === 'ho_den') {
      fx = createHoDenVFX(this.scene, { targetPos: impactCoord }, this.particleScale);
      shockDelay = 0.24;
    } else if (skillEvent.skillId === 'cong_khong_gian') {
      const fromCoord =
        typeof skillEvent.fromTrackIndex === 'number'
          ? getTrackCoord(skillEvent.fromTrackIndex)
          : impactCoord;
      const toCoord =
        typeof skillEvent.toTrackIndex === 'number'
          ? getTrackCoord(skillEvent.toTrackIndex)
          : impactCoord;
      fx = createCongKhongGianVFX(
        this.scene,
        { fromPos: fromCoord, toPos: toCoord },
        this.particleScale
      );
      shockDelay = 0.18;
    }

    if (fx) this.pushEffect(fx);

    const shockwave = createImpactShockwaveVFX(
      this.scene,
      { targetPos: impactCoord, color, accentColor, delay: shockDelay },
      this.particleScale
    );
    this.pushEffect(shockwave);

    return impactCoord;
  }

  playCounterVFX(counterEvent) {
    const pos = getTrackCoord(counterEvent.impactTrackIndex || 0);
    this.effects.push(
      createBatQuaiVFX(this.scene, { targetPos: pos, isCounter: true }, this.particleScale)
    );
    this.effects.push(
      createImpactShockwaveVFX(
        this.scene,
        { targetPos: pos, color: 0xf5d061, accentColor: 0x34d399, delay: 0.05 },
        this.particleScale
      )
    );
    return pos;
  }

  playTrapEruptVFX(trapEvent) {
    const pos = getTrackCoord(trapEvent.atTrackIndex || 0);
    this.effects.push(
      createDiaLietVFX(this.scene, { targetPos: pos, mode: 'erupt' }, this.particleScale)
    );
    this.effects.push(
      createImpactShockwaveVFX(
        this.scene,
        { targetPos: pos, color: 0xf97316, accentColor: 0xfde047, delay: 0.05 },
        this.particleScale
      )
    );
    return pos;
  }

  update(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.update(dt);
      if (fx.isDone()) {
        fx.dispose();
        this.effects.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const fx of this.effects) fx.dispose();
    this.effects = [];
  }
}
