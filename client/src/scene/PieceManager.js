import * as THREE from 'three';
import { FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import {
  getPieceWorldPosition,
  getStableCoord,
  getStepWorldPosition,
  getTrackCoord,
} from '../../../shared/boardLayout.js';
import { assetLoader } from '../core/assetLoader.js';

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
    this.hoveredPieceId = null;
    this.activeFactionId = null;
    this.readyPromise = this.spawnInitialPieces();

    /** @type {Array<object>} */
    this.moveAnimations = [];
    /** @type {Array<object>} */
    this.kickAnimations = [];
    /** @type {Array<object>} */
    this.burstEffects = [];

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.onSelectMove = null;
  }

  async spawnInitialPieces() {
    const tasks = [];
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

          // Vòng tròn chọn phát sáng dưới chân quân đi được
          const ringMat = new THREE.MeshBasicMaterial({
            color: 0xfde047,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
          });
          const selectionRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.62, 28), ringMat);
          selectionRing.rotation.x = -Math.PI / 2;
          selectionRing.position.set(slot.x, slot.y + 0.025, slot.z);
          selectionRing.visible = false;

          this.scene.add(mesh);
          this.scene.add(selectionRing);

          this.pieces.set(pieceId, {
            id: pieceId,
            factionId: faction.id,
            pieceIndex: i,
            mesh,
            selectionRing,
            basePos: new THREE.Vector3(slot.x, slot.y, slot.z),
            targetFacing: faction.facingAngle,
            isAnimating: false,
            visible: true,
          });
        });

        tasks.push(task);
      }
    }
    await Promise.all(tasks);
  }

  isAnyAnimating(pieceId) {
    const entry = this.pieces.get(pieceId);
    return Boolean(entry?.isAnimating);
  }

  /**
   * Đồng bộ vị trí toàn bộ quân cờ từ trạng thái server.
   */
  async syncPieces(serverPieces, isInMatch = false) {
    await this.readyPromise;

    if (!isInMatch || !serverPieces || serverPieces.length === 0) {
      for (const entry of this.pieces.values()) {
        const slot = getStableCoord(entry.factionId, entry.pieceIndex);
        entry.mesh.visible = true;
        entry.visible = true;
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
      }
    }

    for (const sp of serverPieces) {
      const entry = this.pieces.get(sp.id);
      if (!entry || entry.isAnimating) continue;

      const worldPos = getPieceWorldPosition(sp);
      entry.basePos.set(worldPos.x, worldPos.y, worldPos.z);
      entry.mesh.position.copy(entry.basePos);
      entry.selectionRing.position.set(worldPos.x, worldPos.y + 0.025, worldPos.z);
    }
  }

  setActiveFaction(factionId) {
    this.activeFactionId = factionId;
  }

  setValidMoves(validMoves = []) {
    this.validMovesMap.clear();
    for (const move of validMoves) {
      this.validMovesMap.set(move.pieceId, move);
    }

    for (const entry of this.pieces.values()) {
      const isSelectable = this.validMovesMap.has(entry.id) && entry.visible;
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

    if (!this.validMovesMap.has(this.hoveredPieceId)) {
      this.hoveredPieceId = null;
      this.boardBuilder.hideDestinationMarker();
    }
  }

  /**
   * Nhảy từng bước theo đường cong parabol qua từng ô và xoay mặt theo hướng đi.
   */
  async playMoveAnimation(move) {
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

    // Hủy animation cũ của quân này nếu còn
    this.moveAnimations = this.moveAnimations.filter((a) => a.pieceId !== move.pieceId);

    entry.isAnimating = true;
    entry.selectionRing.visible = false;

    const stepDuration = move.path.length === 1 ? 0.28 : 0.16;
    const arcHeight = move.type === 'spawn' ? 0.9 : 0.58;

    this.moveAnimations.push({
      pieceId: move.pieceId,
      entry,
      waypoints,
      segmentIndex: 0,
      segmentElapsed: 0,
      stepDuration,
      arcHeight,
      startAngle: entry.mesh.rotation.y,
    });
  }

  /**
   * Hiệu ứng quân bị đá: tia sáng nổ + rung camera + bay vòng cung về chuồng.
   */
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

    // Chờ nhẹ để quân tấn công gần chạm tới ô rồi mới kích nổ & đá bay
    setTimeout(() => {
      const attackerFaction = FACTIONS[kickData.attackerFactionId];
      this.spawnKickBurst(startPos, attackerFaction ? attackerFaction.accentColor : 0xf97316);
      if (typeof onCameraShake === 'function') {
        onCameraShake(0.32, 0.35);
      }

      this.kickAnimations = this.kickAnimations.filter(
        (a) => a.pieceId !== kickData.victimPieceId
      );
      entry.isAnimating = true;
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

    // Vòng sóng xung kích lan rộng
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

    // 14 tia sáng nổ bắn tung ra xung quanh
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

  getSelectableMeshes() {
    const meshes = [];
    for (const pieceId of this.validMovesMap.keys()) {
      const entry = this.pieces.get(pieceId);
      if (entry && entry.visible && !entry.isAnimating) {
        meshes.push(entry.mesh);
      }
    }
    return meshes;
  }

  pickValidPiece(clientX, clientY, domElement, camera) {
    if (this.validMovesMap.size === 0) return null;

    const rect = domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, camera);
    const targets = this.getSelectableMeshes();
    if (targets.length === 0) return null;

    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;

    let obj = hits[0].object;
    while (obj) {
      if (obj.userData?.pieceId && this.validMovesMap.has(obj.userData.pieceId)) {
        return obj.userData.pieceId;
      }
      obj = obj.parent;
    }
    return null;
  }

  handlePointerMove(clientX, clientY, domElement, camera) {
    const pieceId = this.pickValidPiece(clientX, clientY, domElement, camera);
    if (pieceId === this.hoveredPieceId) {
      return Boolean(pieceId);
    }

    this.hoveredPieceId = pieceId;
    if (pieceId) {
      const move = this.validMovesMap.get(pieceId);
      const lastNode = move.path[move.path.length - 1];
      const destPos = getStepWorldPosition(lastNode, move.factionId);
      const faction = FACTIONS[move.factionId];
      this.boardBuilder.showDestinationMarker(
        destPos,
        faction ? faction.accentColor : 0x38bdf8,
        Boolean(move.kickTarget)
      );
      domElement.style.cursor = 'pointer';
      return true;
    }

    this.boardBuilder.hideDestinationMarker();
    domElement.style.cursor = 'grab';
    return false;
  }

  handleClick(clientX, clientY, domElement, camera) {
    const pieceId = this.pickValidPiece(clientX, clientY, domElement, camera);
    if (!pieceId) return false;
    const move = this.validMovesMap.get(pieceId);
    if (move && typeof this.onSelectMove === 'function') {
      this.onSelectMove(move);
      return true;
    }
    return false;
  }

  update(dt, elapsed) {
    // 1. Cập nhật hoạt ảnh nhảy từng ô theo đường cong parabol
    for (let i = this.moveAnimations.length - 1; i >= 0; i--) {
      const anim = this.moveAnimations[i];
      anim.segmentElapsed += dt;

      const p0 = anim.waypoints[anim.segmentIndex];
      const p1 = anim.waypoints[anim.segmentIndex + 1];
      const rawT = Math.min(1, anim.segmentElapsed / anim.stepDuration);
      const easedT = easeInOutQuad(rawT);

      const x = THREE.MathUtils.lerp(p0.x, p1.x, easedT);
      const z = THREE.MathUtils.lerp(p0.z, p1.z, easedT);
      const baseY = THREE.MathUtils.lerp(p0.y, p1.y, easedT);
      const y = baseY + Math.sin(Math.PI * rawT) * anim.arcHeight;

      anim.entry.mesh.position.set(x, y, z);

      // Xoay mặt quân ngựa theo hướng di chuyển
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      if (Math.abs(dx) > 0.001 || Math.abs(dz) > 0.001) {
        const targetYaw = Math.atan2(dx, dz);
        anim.entry.mesh.rotation.y = lerpAngle(anim.entry.mesh.rotation.y, targetYaw, 0.35);
      }

      // Co giãn nhẹ khi nhảy/chạm đất
      const stretch = 1 + Math.sin(Math.PI * rawT) * 0.08;
      anim.entry.mesh.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));

      if (rawT >= 1) {
        anim.segmentIndex += 1;
        anim.segmentElapsed = 0;

        if (anim.segmentIndex >= anim.waypoints.length - 1) {
          const finalPos = anim.waypoints[anim.waypoints.length - 1];
          anim.entry.basePos.copy(finalPos);
          anim.entry.mesh.position.copy(finalPos);
          anim.entry.mesh.scale.set(1, 1, 1);
          anim.entry.selectionRing.position.set(finalPos.x, finalPos.y + 0.028, finalPos.z);
          anim.entry.isAnimating = false;
          this.moveAnimations.splice(i, 1);
        }
      }
    }

    // 2. Cập nhật hoạt ảnh quân bị đá bay vòng cung về chuồng
    for (let i = this.kickAnimations.length - 1; i >= 0; i--) {
      const anim = this.kickAnimations[i];
      anim.elapsed += dt;
      const t = Math.min(1, anim.elapsed / anim.duration);

      const x = THREE.MathUtils.lerp(anim.startPos.x, anim.endPos.x, t);
      const z = THREE.MathUtils.lerp(anim.startPos.z, anim.endPos.z, t);
      const baseY = THREE.MathUtils.lerp(anim.startPos.y, anim.endPos.y, t);
      const y = baseY + Math.sin(Math.PI * t) * anim.arcHeight;

      anim.entry.mesh.position.set(x, y, z);
      anim.entry.mesh.rotation.y += dt * 13;
      anim.entry.mesh.rotation.z = Math.sin(Math.PI * t) * 0.55;

      if (t >= 1) {
        anim.entry.basePos.copy(anim.endPos);
        anim.entry.mesh.position.copy(anim.endPos);
        anim.entry.mesh.rotation.set(0, anim.finalFacing, 0);
        anim.entry.selectionRing.position.set(
          anim.endPos.x,
          anim.endPos.y + 0.028,
          anim.endPos.z
        );
        anim.entry.isAnimating = false;
        this.kickAnimations.splice(i, 1);
      }
    }

    // 3. Cập nhật tia sáng nổ khi đá ngựa
    for (let i = this.burstEffects.length - 1; i >= 0; i--) {
      const fx = this.burstEffects[i];
      fx.elapsed += dt;
      const t = Math.min(1, fx.elapsed / fx.duration);

      const waveScale = 1 + t * 4.2;
      fx.shockwave.scale.setScalar(waveScale);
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
        for (const s of fx.sparks) {
          s.mesh.material.dispose();
        }
        this.burstEffects.splice(i, 1);
      }
    }

    // 4. Nhịp nhấp nhô nhẹ cho quân đi được / quân đang rê chuột
    for (const entry of this.pieces.values()) {
      if (!entry.visible || entry.isAnimating) continue;

      const isSelectable = this.validMovesMap.has(entry.id);
      const isHovered = this.hoveredPieceId === entry.id;

      if (isSelectable) {
        const ringPulse = isHovered ? 1.2 : 1 + Math.sin(elapsed * 5.5) * 0.09;
        entry.selectionRing.scale.setScalar(ringPulse);
        const hoverLift = isHovered ? 0.24 : Math.max(0, Math.sin(elapsed * 4.5 + entry.pieceIndex) * 0.1);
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
