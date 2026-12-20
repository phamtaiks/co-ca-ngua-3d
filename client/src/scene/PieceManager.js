import * as THREE from 'three';
import { FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import { getTrailConfig } from '../../../shared/shop.js';
import {
  getPieceWorldPosition,
  getStableCoord,
  getStepWorldPosition,
  getTrackCoord,
} from '../../../shared/boardLayout.js';
import { assetLoader } from '../core/assetLoader.js';
import { audioManager } from '../core/audioManager.js';

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class PieceManager {
  constructor(scene, boardBuilder) {
    this.scene = scene;
    this.boardBuilder = boardBuilder;

    /** @type {Map<string, object>} */
    this.pieces = new Map();
    this.validMovesMap = new Map(); // pieceId -> move
    this.skillTargetIds = new Set(); // Khi đang chọn mục tiêu Tuyệt Kỹ
    this.hoveredPieceId = null;
    this.activeFactionId = null;
    this.shieldActive = false;

    this.readyPromise = this.spawnInitialPieces();

    this.moveAnimations = [];
    this.kickAnimations = [];
    this.portalAnimations = [];
    this.burstEffects = [];
    this.landingRipples = [];
    this.trailParticles = [];
    this.trailGeo = new THREE.OctahedronGeometry(1, 0);
    this.particleScale = 0.7;
    this.factionTrails = new Map();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._tmpParentQuat = new THREE.Quaternion();
    this._tmpCamRight = new THREE.Vector3();
    this.onSelectMove = null;
    this.onSelectSkillTarget = null;
  }

  async spawnInitialPieces() {
    const tasks = [];
    const shieldGeo = new THREE.SphereGeometry(0.62, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65);
    const lockGeo = new THREE.TorusGeometry(0.46, 0.045, 8, 24);

    for (const faction of FACTION_LIST) {
      for (let i = 0; i < 4; i++) {
        const pieceId = `${faction.id}_${i}`;
        const slot = getStableCoord(faction.id, i);

        const task = assetLoader.cloneFactionPiece(faction).then((mesh) => {
          mesh.position.set(slot.x, slot.y, slot.z);
          mesh.rotation.y = faction.facingAngle;
          mesh.userData.pieceId = pieceId;
          mesh.userData.factionId = faction.id;
          mesh.userData.pieceIndex = i;

          mesh.traverse((child) => {
            if (child.isMesh) {
              child.userData.pieceId = pieceId;
            }
          });

          // Vòng tròn chọn dưới chân (dùng cho cả chọn nước đi và chọn mục tiêu Tuyệt Kỹ)
          const ringMat = new THREE.MeshBasicMaterial({
            color: 0xfde047,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.92,
          });
          const selectionRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.64, 28), ringMat);
          selectionRing.rotation.x = -Math.PI / 2;
          selectionRing.position.set(slot.x, slot.y + 0.025, slot.z);
          selectionRing.visible = false;

          // Biểu tượng vòng xích băng/kiếm khóa chân (Vạn Kiếm Quy Tông)
          const lockRing = new THREE.Mesh(
            lockGeo,
            new THREE.MeshBasicMaterial({
              color: 0x34d399,
              transparent: true,
              opacity: 0.9,
            })
          );
          lockRing.rotation.x = Math.PI / 2;
          lockRing.position.set(0, 0.62, 0);
          lockRing.visible = false;
          mesh.add(lockRing);

          // Biểu tượng Hộ Thuẫn Thánh Điện (khiên năng lượng bọc quanh quân)
          const shieldDome = new THREE.Mesh(
            shieldGeo,
            new THREE.MeshBasicMaterial({
              color: 0x34d399,
              transparent: true,
              opacity: 0.24,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          shieldDome.position.set(0, 0.2, 0);
          shieldDome.visible = false;
          mesh.add(shieldDome);

          // Biểu tượng khiên phản đòn Bát Quái Hộ Thể (vàng-ngọc)
          const counterRing = new THREE.Mesh(
            new THREE.RingGeometry(0.5, 0.64, 8),
            new THREE.MeshBasicMaterial({
              color: 0xf5d061,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.92,
              depthWrite: false,
            })
          );
          counterRing.rotation.x = -Math.PI / 2;
          counterRing.position.set(0, 0.06, 0);
          counterRing.visible = false;
          mesh.add(counterRing);

          this.scene.add(mesh);
          this.scene.add(selectionRing);

          const fxNodes = {
            baguaRing: mesh.getObjectByName('anim_bagua_ring') || null,
            orbitSwords: mesh.getObjectByName('anim_orbit_swords') || null,
            lavaRing: mesh.getObjectByName('anim_lava_ring') || null,
            energyShields: mesh.getObjectByName('anim_energy_shields') || null,
            orbitRingA: mesh.getObjectByName('anim_orbit_ring_a') || null,
            orbitRingB: mesh.getObjectByName('anim_orbit_ring_b') || null,
            starMotes: mesh.getObjectByName('anim_star_motes') || null,
            hd2dBillboard: mesh.getObjectByName('hd2d_horse_billboard') || null,
            hd2dSprite: mesh.getObjectByName('hd2d_horse_sprite') || null,
          };

          this.pieces.set(pieceId, {
            id: pieceId,
            factionId: faction.id,
            pieceIndex: i,
            mesh,
            fxNodes,
            selectionRing,
            lockRing,
            shieldDome,
            counterRing,
            lockedTurns: 0,
            hasCounterShield: false,
            state: 'stable',
            spriteFlip: faction.id === 'suthi' || faction.id === 'robot' ? -1 : 1,
            basePos: new THREE.Vector3(slot.x, slot.y, slot.z),
            settleTimer: 0,
            isAnimating: false,
            visible: true,
          });
        });

        tasks.push(task);
      }
    }
    await Promise.all(tasks);
  }

  setShieldActive(active) {
    this.shieldActive = Boolean(active);
    for (const entry of this.pieces.values()) {
      entry.shieldDome.visible = this.shieldActive && entry.visible && entry.state === 'track';
    }
  }

  async syncPieces(serverPieces, isInMatch = false, shieldActive = false) {
    await this.readyPromise;
    this.shieldActive = Boolean(shieldActive);

    if (!isInMatch || !serverPieces || serverPieces.length === 0) {
      for (const entry of this.pieces.values()) {
        const slot = getStableCoord(entry.factionId, entry.pieceIndex);
        entry.mesh.visible = true;
        entry.visible = true;
        entry.state = 'stable';
        entry.lockedTurns = 0;
        entry.hasCounterShield = false;
        entry.lockRing.visible = false;
        entry.shieldDome.visible = false;
        entry.counterRing.visible = false;
        if (!entry.isAnimating) {
          entry.basePos.set(slot.x, slot.y, slot.z);
          entry.mesh.position.copy(entry.basePos);
          entry.mesh.rotation.y = FACTIONS[entry.factionId].facingAngle;
          entry.selectionRing.position.set(slot.x, slot.y + 0.025, slot.z);
        }
      }
      return;
    }

    const activeIds = new Set(serverPieces.map((p) => p.id));
    for (const entry of this.pieces.values()) {
      const shouldShow = activeIds.has(entry.id);
      entry.visible = shouldShow;
      entry.mesh.visible = shouldShow;
      if (!shouldShow) {
        entry.selectionRing.visible = false;
        entry.lockRing.visible = false;
        entry.shieldDome.visible = false;
        entry.counterRing.visible = false;
      }
    }

    for (const sp of serverPieces) {
      const entry = this.pieces.get(sp.id);
      if (!entry) continue;

      entry.state = sp.state;
      entry.lockedTurns = sp.lockedTurns || 0;
      entry.hasCounterShield = Boolean(sp.counterShield && sp.counterShield.turnsLeft > 0);
      entry.lockRing.visible = entry.visible && entry.lockedTurns > 0;
      entry.shieldDome.visible = entry.visible && this.shieldActive && sp.state === 'track';
      entry.counterRing.visible = entry.visible && entry.hasCounterShield && sp.state === 'track';

      if (entry.isAnimating) continue;

      const worldPos = getPieceWorldPosition(sp);
      entry.basePos.set(worldPos.x, worldPos.y, worldPos.z);
      entry.mesh.position.copy(entry.basePos);
      entry.selectionRing.position.set(worldPos.x, worldPos.y + 0.025, worldPos.z);
    }
  }

  setActiveFaction(factionId) {
    this.activeFactionId = factionId;
  }

  refreshSelectionRings() {
    const targetingSkill = this.skillTargetIds.size > 0;

    for (const entry of this.pieces.values()) {
      if (!entry.visible) {
        entry.selectionRing.visible = false;
        continue;
      }

      if (targetingSkill) {
        const isTarget = this.skillTargetIds.has(entry.id);
        entry.selectionRing.visible = isTarget;
        if (isTarget) {
          entry.selectionRing.material.color.setHex(0xf43f5e);
          entry.selectionRing.position.set(
            entry.basePos.x,
            entry.basePos.y + 0.032,
            entry.basePos.z
          );
        }
      } else {
        const isSelectable = this.validMovesMap.has(entry.id);
        entry.selectionRing.visible = isSelectable;
        if (isSelectable) {
          const move = this.validMovesMap.get(entry.id);
          entry.selectionRing.material.color.setHex(move.kickTarget ? 0xf97316 : 0xfde047);
          entry.selectionRing.position.set(
            entry.basePos.x,
            entry.basePos.y + 0.028,
            entry.basePos.z
          );
        }
      }
    }
  }

  setValidMoves(validMoves = []) {
    this.validMovesMap.clear();
    const destinations = [];
    for (const move of validMoves) {
      this.validMovesMap.set(move.pieceId, move);
      const lastStep = move.path?.[move.path.length - 1];
      if (lastStep) {
        const pos = getStepWorldPosition(lastStep, move.factionId);
        destinations.push({ ...pos, isKick: Boolean(move.kickTarget) });
      }
    }
    this.refreshSelectionRings();
    this.boardBuilder.showValidDestinations(destinations);

    if (!this.validMovesMap.has(this.hoveredPieceId) && this.skillTargetIds.size === 0) {
      this.hoveredPieceId = null;
      this.boardBuilder.hideDestinationMarker();
    }
  }

  /**
   * Dọn sạch hiệu ứng tạm (hạt, gợn sóng, hoạt ảnh dở) khi thoát trận về Sảnh chờ để chống tràn RAM.
   */
  clearTransientEffects() {
    this.moveAnimations = [];
    this.kickAnimations = [];
    this.portalAnimations = [];
    this.validMovesMap.clear();
    this.skillTargetIds.clear();
    this.hoveredPieceId = null;
    this.boardBuilder.hideDestinationMarker();
    this.boardBuilder.showValidDestinations([]);

    for (const fx of this.burstEffects) {
      this.scene.remove(fx.group);
      fx.shockwave.geometry.dispose();
      fx.shockwave.material.dispose();
      fx.sparkGeo.dispose();
      for (const s of fx.sparks) s.mesh.material.dispose();
    }
    this.burstEffects = [];

    for (const tp of this.trailParticles) {
      this.scene.remove(tp.mesh);
      tp.mesh.material.dispose();
    }
    this.trailParticles = [];

    for (const rp of this.landingRipples) {
      this.scene.remove(rp.mesh);
      rp.mesh.geometry.dispose();
      rp.mesh.material.dispose();
    }
    this.landingRipples = [];

    for (const entry of this.pieces.values()) {
      entry.isAnimating = false;
      entry.isKicking = false;
      entry.settleTimer = 0;
      entry.mesh.scale.set(1, 1, 1);
      entry.mesh.rotation.x = 0;
      entry.mesh.rotation.z = 0;
      if (entry.fxNodes?.hd2dSprite) {
        entry.fxNodes.hd2dSprite.rotation.z = 0;
      }
    }
  }

  setSkillTargets(targetList = []) {
    this.skillTargetIds.clear();
    for (const t of targetList) {
      this.skillTargetIds.add(typeof t === 'string' ? t : t.pieceId);
    }
    this.refreshSelectionRings();

    if (this.skillTargetIds.size === 0) {
      this.boardBuilder.hideDestinationMarker();
    }
  }

  setParticleScale(scale = 0.7) {
    this.particleScale = Math.max(0, Math.min(1.5, Number(scale) ?? 0.7));
  }

  setFactionTrails(players = []) {
    this.factionTrails.clear();
    for (const p of players || []) {
      if (p?.factionId) {
        this.factionTrails.set(p.factionId, p.equippedTrail || 'none');
      }
    }
  }

  spawnLandingRipple(pos, colorHex = 0xfde047, maxScale = 2.1, duration = 0.36) {
    if (this.landingRipples.length > 24) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.34, 24), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, (pos.y || 0) + 0.024, pos.z);
    this.scene.add(ring);
    this.landingRipples.push({
      mesh: ring,
      elapsed: 0,
      duration,
      maxScale,
    });
  }

  spawnTrailParticles(pos, trailKey) {
    if (!trailKey || trailKey === 'none' || this.particleScale <= 0.05) return;
    const cfg = getTrailConfig(trailKey);
    const visual = cfg?.visual;
    if (!visual) return;

    const count = Math.max(1, Math.min(8, Math.round(visual.baseCount * this.particleScale)));
    if (this.trailParticles.length > 140) return;

    for (let i = 0; i < count; i++) {
      const colorHex = visual.colors[Math.floor(Math.random() * visual.colors.length)];
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.trailGeo, mat);
      const size = visual.size * (0.75 + Math.random() * 0.55);
      mesh.scale.setScalar(size);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * visual.spread,
        pos.y + 0.16 + Math.random() * 0.25,
        pos.z + (Math.random() - 0.5) * visual.spread
      );
      this.scene.add(mesh);

      this.trailParticles.push({
        mesh,
        baseSize: size,
        vx: (Math.random() - 0.5) * 0.7,
        vy: visual.riseSpeed * (0.65 + Math.random() * 0.6),
        vz: (Math.random() - 0.5) * 0.7,
        elapsed: 0,
        lifetime: visual.lifetime * (0.8 + Math.random() * 0.4),
      });
    }
  }

  async playMoveAnimation(move, trailKey = null) {
    await this.readyPromise;
    const entry = this.pieces.get(move.pieceId);
    if (!entry) return;

    this.boardBuilder.hideDestinationMarker();
    this.hoveredPieceId = null;

    const waypoints = [entry.mesh.position.clone()];
    for (const node of move.path) {
      const pos = getStepWorldPosition(node, move.factionId);
      waypoints.push(new THREE.Vector3(pos.x, pos.y, pos.z));
    }

    if (waypoints.length < 2) return;

    this.moveAnimations = this.moveAnimations.filter((a) => a.pieceId !== move.pieceId);
    entry.isAnimating = true;
    entry.selectionRing.visible = false;

    const stepDuration = move.path.length === 1 ? 0.28 : 0.16;
    const arcHeight = move.type === 'spawn' ? 0.9 : 0.58;
    const resolvedTrail = trailKey || this.factionTrails.get(move.factionId) || 'none';

    audioManager.play('hop');

    this.moveAnimations.push({
      pieceId: move.pieceId,
      entry,
      waypoints,
      segmentIndex: 0,
      segmentElapsed: 0,
      stepDuration,
      arcHeight,
      playHopSound: true,
      trailKey: resolvedTrail,
      trailTimer: 0,
    });
  }

  /**
   * Di chuyển mượt cho quân bị đẩy lùi hoặc phóng vọt từ Tuyệt Kỹ (Xung Plasma / Vạn Kiếm / Hố Đen / Thiên Thạch).
   */
  async playSkillDisplacement(pieceId, toTrackIndex, { arcHeight = 0.85, duration = 0.45 } = {}) {
    await this.readyPromise;
    const entry = this.pieces.get(pieceId);
    if (!entry || typeof toTrackIndex !== 'number') return;

    const dest = getTrackCoord(toTrackIndex);
    const waypoints = [entry.mesh.position.clone(), new THREE.Vector3(dest.x, dest.y, dest.z)];

    this.moveAnimations = this.moveAnimations.filter((a) => a.pieceId !== pieceId);
    entry.isAnimating = true;
    entry.selectionRing.visible = false;

    this.moveAnimations.push({
      pieceId,
      entry,
      waypoints,
      segmentIndex: 0,
      segmentElapsed: 0,
      stepDuration: duration,
      arcHeight,
      playHopSound: false,
    });
  }

  /**
   * Hiệu ứng dịch chuyển Cổng Không Gian (Vũ Trụ Skill 2):
   * Quân cờ thu nhỏ lóe sáng chui vào cổng đi rồi phóng to bùng ra từ cổng đích.
   */
  async playPortalTeleport(pieceId, toTrackIndex) {
    await this.readyPromise;
    const entry = this.pieces.get(pieceId);
    if (!entry || typeof toTrackIndex !== 'number') return;

    const dest = getTrackCoord(toTrackIndex);
    this.moveAnimations = this.moveAnimations.filter((a) => a.pieceId !== pieceId);
    this.portalAnimations = this.portalAnimations.filter((a) => a.pieceId !== pieceId);
    entry.isAnimating = true;
    entry.selectionRing.visible = false;

    this.portalAnimations.push({
      pieceId,
      entry,
      startPos: entry.mesh.position.clone(),
      endPos: new THREE.Vector3(dest.x, dest.y, dest.z),
      elapsed: 0,
      duration: 0.64,
      warped: false,
    });
  }

  async playKickAnimation(kickData, onCameraShake) {
    await this.readyPromise;
    const entry = this.pieces.get(kickData.victimPieceId);
    if (!entry) return;

    const impactCoord =
      typeof kickData.atTrackIndex === 'number'
        ? getTrackCoord(kickData.atTrackIndex)
        : entry.mesh.position;

    const startPos = new THREE.Vector3(impactCoord.x, impactCoord.y || 0, impactCoord.z);
    const stableCoord = getStableCoord(kickData.victimFactionId, kickData.returnSlotIndex);
    const endPos = new THREE.Vector3(stableCoord.x, stableCoord.y, stableCoord.z);

    setTimeout(() => {
      audioManager.play('kick');
      const attackerFaction = FACTIONS[kickData.attackerFactionId];
      this.spawnKickBurst(startPos, attackerFaction ? attackerFaction.accentColor : 0xf97316);
      if (typeof onCameraShake === 'function') {
        onCameraShake(0.32, 0.36);
      }

      this.kickAnimations = this.kickAnimations.filter(
        (a) => a.pieceId !== kickData.victimPieceId
      );
      entry.isAnimating = true;
      entry.isKicking = true;
      entry.selectionRing.visible = false;

      this.kickAnimations.push({
        pieceId: kickData.victimPieceId,
        entry,
        startPos,
        endPos,
        elapsed: 0,
        duration: 0.72,
        arcHeight: 4.1,
        finalFacing: FACTIONS[kickData.victimFactionId]?.facingAngle || 0,
      });
    }, 180);
  }

  spawnKickBurst(origin, colorHex) {
    const group = new THREE.Group();
    group.position.set(origin.x, origin.y + 0.45, origin.z);

    const shockwave = new THREE.Mesh(
      new THREE.RingGeometry(0.15, 0.34, 24),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
      })
    );
    shockwave.rotation.x = -Math.PI / 2;
    group.add(shockwave);

    const sparks = [];
    const sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 14; i++) {
      const sparkMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfde047 : colorHex,
        transparent: true,
        opacity: 1,
      });
      const spark = new THREE.Mesh(sparkGeo, sparkMat);
      const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const speed = 2.6 + Math.random() * 2.4;
      const vy = 2.2 + Math.random() * 2.5;
      group.add(spark);
      sparks.push({
        mesh: spark,
        vx: Math.cos(angle) * speed,
        vy,
        vz: Math.sin(angle) * speed,
      });
    }

    this.scene.add(group);
    this.burstEffects.push({
      group,
      shockwave,
      sparks,
      sparkGeo,
      elapsed: 0,
      duration: 0.62,
    });
  }

  getPickableIds() {
    return this.skillTargetIds.size > 0 ? this.skillTargetIds : new Set(this.validMovesMap.keys());
  }

  pickInteractablePiece(clientX, clientY, domElement, camera) {
    const idSet = this.getPickableIds();
    if (idSet.size === 0) return null;

    const rect = domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, camera);

    const targets = [];
    for (const pieceId of idSet) {
      const entry = this.pieces.get(pieceId);
      if (entry && entry.visible && !entry.isAnimating) {
        targets.push(entry.mesh);
      }
    }
    if (targets.length === 0) return null;

    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;

    let obj = hits[0].object;
    while (obj) {
      if (obj.userData?.pieceId && idSet.has(obj.userData.pieceId)) {
        return obj.userData.pieceId;
      }
      obj = obj.parent;
    }
    return null;
  }

  handlePointerMove(clientX, clientY, domElement, camera) {
    const pieceId = this.pickInteractablePiece(clientX, clientY, domElement, camera);
    if (pieceId === this.hoveredPieceId) {
      return Boolean(pieceId);
    }

    this.hoveredPieceId = pieceId;
    if (pieceId) {
      if (this.skillTargetIds.size > 0) {
        const entry = this.pieces.get(pieceId);
        if (entry) {
          this.boardBuilder.showDestinationMarker(entry.basePos, 0xf43f5e, true);
        }
      } else {
        const move = this.validMovesMap.get(pieceId);
        if (move) {
          const lastNode = move.path[move.path.length - 1];
          const destPos = getStepWorldPosition(lastNode, move.factionId);
          const faction = FACTIONS[move.factionId];
          this.boardBuilder.showDestinationMarker(
            destPos,
            faction ? faction.accentColor : 0x38bdf8,
            Boolean(move.kickTarget)
          );
        }
      }
      domElement.style.cursor = 'pointer';
      return true;
    }

    this.boardBuilder.hideDestinationMarker();
    domElement.style.cursor = 'grab';
    return false;
  }

  handleClick(clientX, clientY, domElement, camera) {
    const pieceId = this.pickInteractablePiece(clientX, clientY, domElement, camera);
    if (!pieceId) return false;

    if (this.skillTargetIds.size > 0) {
      if (typeof this.onSelectSkillTarget === 'function') {
        this.onSelectSkillTarget(pieceId);
        return true;
      }
      return false;
    }

    const move = this.validMovesMap.get(pieceId);
    if (move && typeof this.onSelectMove === 'function') {
      this.onSelectMove(move);
      return true;
    }
    return false;
  }

  update(dt, elapsed, camera = null) {
    if (camera) {
      this._tmpCamRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    }

    // 1. Nhảy từng bước parabol
    for (let i = this.moveAnimations.length - 1; i >= 0; i--) {
      const anim = this.moveAnimations[i];
      anim.segmentElapsed += dt;

      const p0 = anim.waypoints[anim.segmentIndex];
      const p1 = anim.waypoints[anim.segmentIndex + 1];
      const rawT = Math.min(1, anim.segmentElapsed / anim.stepDuration);
      const easedT = easeInOutQuad(rawT);

      // 1. Nhảy từng bước parabol (nghiêng thân đón gió, xoay hướng mượt, gợn sóng tiếp đất)
      const x = THREE.MathUtils.lerp(p0.x, p1.x, easedT);
      const z = THREE.MathUtils.lerp(p0.z, p1.z, easedT);
      const baseY = THREE.MathUtils.lerp(p0.y, p1.y, easedT);
      const sinT = Math.sin(Math.PI * rawT);
      const y = baseY + sinT * anim.arcHeight;

      anim.entry.mesh.position.set(x, y, z);

      if (anim.trailKey && anim.trailKey !== 'none') {
        anim.trailTimer = (anim.trailTimer || 0) + dt;
        if (anim.trailTimer >= 0.032) {
          anim.trailTimer = 0;
          this.spawnTrailParticles(anim.entry.mesh.position, anim.trailKey);
        }
      }

      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      if (Math.abs(dx) > 0.001 || Math.abs(dz) > 0.001) {
        const targetYaw = Math.atan2(dx, dz);
        anim.entry.mesh.rotation.y = lerpAngle(anim.entry.mesh.rotation.y, targetYaw, 0.42);
        if (camera) {
          const screenDot = dx * this._tmpCamRight.x + dz * this._tmpCamRight.z;
          if (Math.abs(screenDot) > 0.08) {
            anim.entry.spriteFlip = screenDot >= 0 ? 1 : -1;
          }
        }
      }

      // Nghiêng thân chúi nhẹ về trước lúc bật nhảy và ngả nhẹ khi chạm đất
      anim.entry.mesh.rotation.x = Math.sin(Math.PI * 2 * rawT) * 0.2;

      const stretch = 1 + sinT * 0.14;
      anim.entry.mesh.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

      if (rawT >= 1) {
        const landedPos = anim.waypoints[anim.segmentIndex + 1];
        const accentHex = FACTIONS[anim.entry.factionId]?.accentColor || 0xfde047;
        anim.segmentIndex += 1;
        anim.segmentElapsed = 0;

        if (anim.segmentIndex >= anim.waypoints.length - 1) {
          const finalPos = anim.waypoints[anim.waypoints.length - 1];
          anim.entry.basePos.copy(finalPos);
          anim.entry.mesh.position.copy(finalPos);
          anim.entry.mesh.rotation.x = 0;
          anim.entry.mesh.scale.set(1, 1, 1);
          anim.entry.settleTimer = 0.22;
          anim.entry.selectionRing.position.set(finalPos.x, finalPos.y + 0.028, finalPos.z);
          anim.entry.isAnimating = false;
          this.spawnLandingRipple(finalPos, accentHex, 2.6, 0.42);
          this.moveAnimations.splice(i, 1);
        } else {
          this.spawnLandingRipple(landedPos, accentHex, 1.85, 0.28);
          if (anim.playHopSound) {
            audioManager.play('hop');
          }
        }
      }
    }

    // 2. Quân bị đá bay vòng cung kịch tính về chuồng (lộn nhào đa trục + vệt lửa + sóng đáp)
    for (let i = this.kickAnimations.length - 1; i >= 0; i--) {
      const anim = this.kickAnimations[i];
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);

      const x = THREE.MathUtils.lerp(anim.startPos.x, anim.endPos.x, t);
      const z = THREE.MathUtils.lerp(anim.startPos.z, anim.endPos.z, t);
      const baseY = THREE.MathUtils.lerp(anim.startPos.y, anim.endPos.y, t);
      const y = baseY + Math.sin(Math.PI * t) * anim.arcHeight;

      anim.entry.mesh.position.set(x, y, z);

      anim.trailTimer = (anim.trailTimer || 0) + dt;
      if (anim.trailTimer >= 0.036) {
        anim.trailTimer = 0;
        this.spawnTrailParticles(anim.entry.mesh.position, 'spark');
      }
      anim.entry.mesh.rotation.y += dt * 15;
      anim.entry.mesh.rotation.x = Math.sin(Math.PI * t) * 1.15;
      anim.entry.mesh.rotation.z = Math.sin(Math.PI * 2 * t) * 0.72;

      if (t >= 1) {
        anim.entry.basePos.copy(anim.endPos);
        anim.entry.mesh.position.copy(anim.endPos);
        anim.entry.mesh.rotation.set(0, anim.finalFacing, 0);
        anim.entry.settleTimer = 0.28;
        anim.entry.selectionRing.position.set(
          anim.endPos.x,
          anim.endPos.y + 0.028,
          anim.endPos.z
        );
        this.spawnLandingRipple(anim.endPos, 0xf97316, 2.8, 0.45);
        anim.entry.isAnimating = false;
        anim.entry.isKicking = false;
        if (anim.entry.fxNodes?.hd2dSprite) {
          anim.entry.fxNodes.hd2dSprite.rotation.z = 0;
        }
        this.kickAnimations.splice(i, 1);
      }
    }

    // 2b. Quân dịch chuyển qua Cổng Không Gian (thu nhỏ vào cổng đi -> bùng ra ở cổng đích)
    for (let i = this.portalAnimations.length - 1; i >= 0; i--) {
      const anim = this.portalAnimations[i];
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);

      if (t < 0.48) {
        const p = t / 0.48;
        const s = Math.max(0.05, 1 - p * 0.95);
        anim.entry.mesh.scale.set(s, s * (1 + p * 0.6), s);
        anim.entry.mesh.position.y = anim.startPos.y + p * 0.45;
        anim.entry.mesh.rotation.y += dt * 12;
      } else {
        if (!anim.warped) {
          anim.warped = true;
          anim.entry.mesh.position.copy(anim.endPos);
          this.spawnLandingRipple(anim.endPos, 0xfacc15, 3.0, 0.48);
        }
        const p = (t - 0.48) / 0.52;
        const eased = 1 - Math.pow(1 - p, 3);
        const s = Math.max(0.08, eased);
        anim.entry.mesh.scale.set(s, s * (1 + (1 - p) * 0.35), s);
        anim.entry.mesh.position.y = anim.endPos.y + (1 - eased) * 0.65;
        anim.entry.mesh.rotation.y += dt * 6 * (1 - p);
      }

      if (t >= 1) {
        anim.entry.basePos.copy(anim.endPos);
        anim.entry.mesh.position.copy(anim.endPos);
        anim.entry.mesh.scale.set(1, 1, 1);
        anim.entry.settleTimer = 0.22;
        anim.entry.selectionRing.position.set(anim.endPos.x, anim.endPos.y + 0.028, anim.endPos.z);
        anim.entry.isAnimating = false;
        this.portalAnimations.splice(i, 1);
      }
    }

    // 3. Hiệu ứng nổ khi đá ngựa
    for (let i = this.burstEffects.length - 1; i >= 0; i--) {
      const fx = this.burstEffects[i];
      fx.elapsed += dt;
      const t = Math.min(1, fx.elapsed / fx.duration);

      fx.shockwave.scale.setScalar(1 + t * 4.2);
      fx.shockwave.material.opacity = (1 - t) * 0.9;

      for (const s of fx.sparks) {
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        s.vy -= 9.5 * dt;
        s.mesh.rotation.x += dt * 8;
        s.mesh.rotation.y += dt * 8;
        s.mesh.material.opacity = Math.max(0, 1 - t);
      }

      if (t >= 1) {
        this.scene.remove(fx.group);
        fx.shockwave.geometry.dispose();
        fx.shockwave.material.dispose();
        fx.sparkGeo.dispose();
        for (const s of fx.sparks) s.mesh.material.dispose();
        this.burstEffects.splice(i, 1);
      }
    }

    // 3b. Hạt vệt chạy (Trail VFX theo trang bị của người chơi)
    for (let i = this.trailParticles.length - 1; i >= 0; i--) {
      const tp = this.trailParticles[i];
      tp.elapsed += dt;
      const t = Math.min(1, tp.elapsed / tp.lifetime);
      tp.mesh.position.x += tp.vx * dt;
      tp.mesh.position.y += tp.vy * dt;
      tp.mesh.position.z += tp.vz * dt;
      tp.mesh.rotation.x += dt * 5;
      tp.mesh.rotation.y += dt * 6;
      tp.mesh.scale.setScalar(tp.baseSize * Math.max(0.05, 1 - t * 0.85));
      tp.mesh.material.opacity = Math.max(0, (1 - t) * 0.9);

      if (t >= 1) {
        this.scene.remove(tp.mesh);
        tp.mesh.material.dispose();
        this.trailParticles.splice(i, 1);
      }
    }

    // 3c. Gợn sóng tiếp đất khi chiến mã chạm ô
    for (let i = this.landingRipples.length - 1; i >= 0; i--) {
      const rp = this.landingRipples[i];
      rp.elapsed += dt;
      const t = Math.min(1, rp.elapsed / rp.duration);
      const eased = 1 - Math.pow(1 - t, 2);
      rp.mesh.scale.setScalar(0.8 + eased * rp.maxScale);
      rp.mesh.material.opacity = (1 - t) * 0.78;
      if (t >= 1) {
        this.scene.remove(rp.mesh);
        rp.mesh.geometry.dispose();
        rp.mesh.material.dispose();
        this.landingRipples.splice(i, 1);
      }
    }

    // 4. Phụ kiện động 4 phe + Nhịp nhấp nhô & đàn hồi tiếp đất
    const targetingSkill = this.skillTargetIds.size > 0;
    for (const entry of this.pieces.values()) {
      if (!entry.visible) continue;

      const fx = entry.fxNodes;
      if (fx) {
        if (camera && fx.hd2dBillboard) {
          this._tmpParentQuat.copy(entry.mesh.quaternion).invert().multiply(camera.quaternion);
          fx.hd2dBillboard.quaternion.copy(this._tmpParentQuat);
          if (fx.hd2dSprite) {
            fx.hd2dSprite.scale.x = entry.spriteFlip || 1;
            fx.hd2dSprite.rotation.z = entry.isKicking ? elapsed * 12 : 0;
          }
        }
        const phase = entry.pieceIndex * 1.1;
        if (fx.baguaRing) fx.baguaRing.rotation.z = elapsed * 0.65 + phase;
        if (fx.orbitSwords) {
          fx.orbitSwords.rotation.y = elapsed * 1.65 + phase;
          fx.orbitSwords.position.y = 0.72 + Math.sin(elapsed * 2.8 + phase) * 0.05;
        }
        if (fx.lavaRing) {
          fx.lavaRing.rotation.z = -elapsed * 0.32 + phase;
          fx.lavaRing.material.opacity = 0.72 + Math.sin(elapsed * 3.8 + phase) * 0.22;
        }
        if (fx.energyShields) {
          fx.energyShields.position.y = Math.sin(elapsed * 3.2 + phase) * 0.035;
        }
        if (fx.orbitRingA) fx.orbitRingA.rotation.z = elapsed * 1.25 + phase;
        if (fx.orbitRingB) fx.orbitRingB.rotation.z = -elapsed * 1.55 + phase;
        if (fx.starMotes) fx.starMotes.rotation.y = elapsed * 1.4 + phase;
      }

      if (entry.lockRing.visible) {
        entry.lockRing.rotation.z = elapsed * 2.6;
        entry.lockRing.position.y = 0.58 + Math.sin(elapsed * 4) * 0.06;
      }
      if (entry.counterRing.visible) {
        entry.counterRing.rotation.z = -elapsed * 2.2;
      }
      if (entry.shieldDome.visible) {
        entry.shieldDome.material.opacity = 0.2 + Math.sin(elapsed * 3.5) * 0.08;
      }

      if (entry.isAnimating) continue;

      // Hiệu ứng nhún đàn hồi (squash & stretch) nhẹ sau khi tiếp đất
      if (entry.settleTimer > 0) {
        entry.settleTimer = Math.max(0, entry.settleTimer - dt);
        const st = entry.settleTimer / 0.22;
        const squash = 1 - Math.sin(st * Math.PI) * 0.14;
        entry.mesh.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
      } else {
        entry.mesh.scale.set(1, 1, 1);
      }

      const isSelectable = targetingSkill
        ? this.skillTargetIds.has(entry.id)
        : this.validMovesMap.has(entry.id);
      const isHovered = this.hoveredPieceId === entry.id;

      if (isSelectable) {
        const ringPulse = isHovered ? 1.24 : 1 + Math.sin(elapsed * 6) * 0.1;
        entry.selectionRing.scale.setScalar(ringPulse);
        const hoverLift = isHovered
          ? 0.25
          : Math.max(0, Math.sin(elapsed * 4.5 + entry.pieceIndex) * 0.1);
        entry.mesh.position.y = entry.basePos.y + hoverLift;
      } else if (this.activeFactionId && entry.factionId === this.activeFactionId) {
        entry.mesh.position.y =
          entry.basePos.y + Math.max(0, Math.sin(elapsed * 3.5 + entry.pieceIndex * 0.7) * 0.06);
      } else {
        entry.mesh.position.y = entry.basePos.y;
      }
    }
  }
}
