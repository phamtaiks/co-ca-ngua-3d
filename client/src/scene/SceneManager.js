import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FACTION_LIST } from '../../../shared/factions.js';
import { getTrackCoord } from '../../../shared/boardLayout.js';
import {
  getDefaultGraphicsLevel,
  getGraphicsPreset,
  saveGraphicsLevel,
} from '../core/graphicsConfig.js';
import { BoardBuilder } from './BoardBuilder.js';
import { PieceManager } from './PieceManager.js';
import { DiceRoller3D } from './DiceRoller3D.js';
import { CameraDirector } from './CameraDirector.js';
import { VfxManager } from './vfx/VfxManager.js';
import { BackgroundManager } from './BackgroundManager.js';

const DEFAULT_CAM_POS = new THREE.Vector3(0, 17.2, 18.8);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.2, 0.5);

export class SceneManager {
  constructor(container) {
    this.container = container;
    this.graphicsLevel = getDefaultGraphicsLevel();
    this.preset = getGraphicsPreset(this.graphicsLevel);

    this.particles = null;
    this.clock = new THREE.Clock();
    this.animationFrameId = null;
    this.disposed = false;
    this.pointerDownPos = { x: 0, y: 0 };
    this.tileRaycaster = new THREE.Raycaster();
    this.tilePointer = new THREE.Vector2();
    this.tileTargetIndices = [];
    this.onSelectTileTarget = null;

    this.initRenderer();
    this.initScene();
    this.initCameraAndControls();
    this.initLights();

    this.cameraDirector = new CameraDirector(
      this.camera,
      this.controls,
      DEFAULT_CAM_POS,
      DEFAULT_CAM_TARGET
    );
    this.backgroundManager = new BackgroundManager(
      this.scene,
      {
        hemiLight: this.hemiLight,
        dirLight: this.dirLight,
        rimLight: this.rimLight,
      },
      this.preset
    );
    this.boardBuilder = new BoardBuilder(this.scene, this.preset);
    this.pieceManager = new PieceManager(this.scene, this.boardBuilder);
    this.diceRoller = new DiceRoller3D(this.scene);
    this.vfxManager = new VfxManager(this.scene, this.preset.particleScale ?? 0.7);

    this.bindEvents();
    this.animate();
  }

  initRenderer() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.preset.antialias,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.preset.maxPixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.preset.toneMappingExposure;
    this.renderer.shadowMap.enabled = this.preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.cursor = 'grab';

    this.container.appendChild(this.renderer.domElement);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060a16);
    this.scene.fog = new THREE.FogExp2(0x060a16, 0.011);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = this.preset.envMapIntensity;
  }

  initCameraAndControls() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 160);
    this.camera.position.copy(DEFAULT_CAM_POS);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.copy(DEFAULT_CAM_TARGET);
    this.controls.minDistance = 8;
    this.controls.maxDistance = 36;
    this.controls.minPolarAngle = 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.update();
  }

  initLights() {
    this.hemiLight = new THREE.HemisphereLight(0xcbd5f5, 0x1e293b, 0.72);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff6e5, 1.9);
    this.dirLight.position.set(11, 22, 13);
    this.dirLight.castShadow = this.preset.shadows;
    this.dirLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 55;
    const d = 13.5;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
    this.rimLight.position.set(-14, 10, -14);
    this.scene.add(this.rimLight);
  }

  bindEvents() {
    this.handleResize = this.onResize.bind(this);
    window.addEventListener('resize', this.handleResize);

    const dom = this.renderer.domElement;
    this.onPointerMove = (e) => {
      if (this.tileTargetIndices.length > 0) {
        const idx = this.pickTrapTile(e.clientX, e.clientY, dom);
        if (idx !== null) {
          const coord = getTrackCoord(idx);
          this.boardBuilder.showDestinationMarker(coord, 0xf97316, true);
          dom.style.cursor = 'pointer';
        } else {
          this.boardBuilder.hideDestinationMarker();
          dom.style.cursor = 'grab';
        }
        return;
      }
      this.pieceManager.handlePointerMove(e.clientX, e.clientY, dom, this.camera);
    };
    this.onPointerDown = (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.cameraDirector.cancelUserOverrides();
    };
    this.onPointerUp = (e) => {
      const dist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (dist <= 6) {
        if (this.tileTargetIndices.length > 0) {
          const idx = this.pickTrapTile(e.clientX, e.clientY, dom);
          if (idx !== null && typeof this.onSelectTileTarget === 'function') {
            this.onSelectTileTarget(idx);
            return;
          }
        }
        this.pieceManager.handleClick(e.clientX, e.clientY, dom, this.camera);
      }
    };

    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
  }

  resetCamera() {
    this.cameraDirector.resetToDefault();
  }

  setMoveSelectionHandler(callback) {
    this.pieceManager.onSelectMove = callback;
  }

  pickTrapTile(clientX, clientY, domElement) {
    const meshes = this.boardBuilder.getTrapTargetMeshes();
    if (meshes.length === 0) return null;

    const rect = domElement.getBoundingClientRect();
    this.tilePointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.tilePointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.tileRaycaster.setFromCamera(this.tilePointer, this.camera);
    const hits = this.tileRaycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return null;
    const idx = hits[0].object?.userData?.trackIndex;
    return typeof idx === 'number' ? idx : null;
  }

  setSkillTargetHandler(callback) {
    this.pieceManager.onSelectSkillTarget = callback;
  }

  setTileTargetHandler(callback) {
    this.onSelectTileTarget = callback;
  }

  setTileTargets(trackIndices = []) {
    this.tileTargetIndices = Array.isArray(trackIndices) ? trackIndices : [];
    this.boardBuilder.setTrapTargetTiles(this.tileTargetIndices);
    if (this.tileTargetIndices.length === 0) {
      this.boardBuilder.hideDestinationMarker();
    }
  }

  syncBoardTraps(boardTraps = []) {
    this.boardBuilder.syncBoardTraps(boardTraps);
  }

  syncPieces(serverPieces, isInMatch = false, shieldActive = false) {
    return this.pieceManager.syncPieces(serverPieces, isInMatch, shieldActive);
  }

  setValidMoves(validMoves) {
    this.pieceManager.setValidMoves(validMoves);
  }

  setSkillTargets(targetList) {
    this.pieceManager.setSkillTargets(targetList);
  }

  playMoveAnimation(move, trailKey = null) {
    return this.pieceManager.playMoveAnimation(move, trailKey);
  }

  setFactionTrails(players = []) {
    this.pieceManager.setFactionTrails(players);
  }

  setDiceSkin(diceSkinKey = 'classic') {
    this.diceRoller.applySkin(diceSkinKey);
  }

  playKickAnimation(kickData) {
    if (typeof kickData.atTrackIndex === 'number' && !kickData.fromSkill) {
      const impactPos = getTrackCoord(kickData.atTrackIndex);
      this.cameraDirector.focusOn(impactPos, {
        duration: 1.35,
        shakeIntensity: 0.3,
        shakeDelay: 0.18,
      });
    }
    return this.pieceManager.playKickAnimation(kickData, (intensity, duration) => {
      this.cameraDirector.triggerShake(intensity, duration);
    });
  }

  playSkillCast(skillEvent) {
    const impactCoord = this.vfxManager.playSkillVFX(skillEvent);
    this.cameraDirector.focusOn(impactCoord, {
      duration: 1.45,
      shakeIntensity: skillEvent.skillId === 'thien_thach' ? 0.38 : 0.24,
      shakeDelay: skillEvent.skillId === 'thien_thach' ? 0.42 : 0.2,
    });

    // Chuyển động quân cho Xung Điện Plasma, Cổng Không Gian và các quân bị đẩy lùi
    if (
      (skillEvent.skillId === 'xung_plasma' || skillEvent.skillId === 'cong_khong_gian') &&
      typeof skillEvent.toTrackIndex === 'number'
    ) {
      this.pieceManager.playSkillDisplacement(skillEvent.targetPieceId, skillEvent.toTrackIndex, {
        arcHeight: skillEvent.skillId === 'cong_khong_gian' ? 1.55 : 1.05,
        duration: 0.42,
      });
    }
    if (Array.isArray(skillEvent.pushedPieces)) {
      for (const pushed of skillEvent.pushedPieces) {
        if (pushed.pushedSteps > 0) {
          setTimeout(() => {
            this.pieceManager.playSkillDisplacement(pushed.pieceId, pushed.toTrackIndex, {
              arcHeight: 0.65,
              duration: 0.45,
            });
          }, 360);
        }
      }
    }
  }

  playCounterEffect(counterEvent) {
    const pos = this.vfxManager.playCounterVFX(counterEvent);
    this.cameraDirector.focusOn(pos, { duration: 1.25, shakeIntensity: 0.3, shakeDelay: 0.1 });
    if (typeof counterEvent.attackerToTrackIndex === 'number') {
      setTimeout(() => {
        this.pieceManager.playSkillDisplacement(
          counterEvent.attackerPieceId,
          counterEvent.attackerToTrackIndex,
          { arcHeight: 0.95, duration: 0.45 }
        );
      }, 280);
    }
  }

  playTrapEruptEffect(trapEvent) {
    const pos = this.vfxManager.playTrapEruptVFX(trapEvent);
    this.cameraDirector.focusOn(pos, { duration: 1.3, shakeIntensity: 0.34, shakeDelay: 0.08 });
    if (typeof trapEvent.toTrackIndex === 'number') {
      setTimeout(() => {
        this.pieceManager.playSkillDisplacement(trapEvent.victimPieceId, trapEvent.toTrackIndex, {
          arcHeight: 1.1,
          duration: 0.48,
        });
      }, 240);
    }
  }

  playDiceRoll(d1, d2, factionId, diceSkinKey = 'classic') {
    this.boardBuilder.pulseCenterCrystal(factionId);
    this.diceRoller.roll(d1, d2, factionId, diceSkinKey);
  }

  rebuildParticles() {
    if (this.particles) {
      this.scene.remove(this.particles);
      this.particles.geometry.dispose();
      this.particles.material.dispose();
      this.particles = null;
    }

    if (!this.preset.enableParticles || this.preset.particleCount <= 0) {
      return;
    }

    const count = this.preset.particleCount;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = FACTION_LIST.map((f) => new THREE.Color(f.accentColor));

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 24;
      positions[i * 3 + 1] = 0.8 + Math.random() * 6.8;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 24;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });

    this.particles = new THREE.Points(geo, mat);
    this.scene.add(this.particles);
  }

  setBackground(bgId) {
    return this.backgroundManager.applyBackground(bgId);
  }

  setGraphicsLevel(level) {
    const preset = getGraphicsPreset(level);
    this.graphicsLevel = preset.id;
    this.preset = preset;
    saveGraphicsLevel(preset.id);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio));
    this.renderer.toneMappingExposure = preset.toneMappingExposure;

    this.renderer.shadowMap.enabled = preset.shadows;
    this.dirLight.castShadow = preset.shadows;
    if (this.dirLight.shadow.mapSize.x !== preset.shadowMapSize) {
      this.dirLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      if (this.dirLight.shadow.map) {
        this.dirLight.shadow.map.dispose();
        this.dirLight.shadow.map = null;
      }
    }
    this.renderer.shadowMap.needsUpdate = true;

    this.scene.environmentIntensity = preset.envMapIntensity;
    this.backgroundManager.applyGraphicsPreset(preset);
    this.boardBuilder.applyGraphicsPreset(preset);
    this.vfxManager.setParticleScale(preset.particleScale ?? 0.7);
    this.pieceManager.setParticleScale(preset.particleScale ?? 0.7);

    return preset;
  }

  setActiveFaction(factionId) {
    this.pieceManager.setActiveFaction(factionId);
  }

  onResize() {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  animate() {
    if (this.disposed) return;
    this.animationFrameId = requestAnimationFrame(() => this.animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    this.cameraDirector.update(dt);
    this.backgroundManager.update(dt, elapsed);
    this.boardBuilder.update(dt, elapsed);
    this.pieceManager.update(dt, elapsed);
    this.diceRoller.update(dt);
    this.vfxManager.update(dt);

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrameId);
    window.removeEventListener('resize', this.handleResize);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);

    this.vfxManager.dispose();
    this.controls.dispose();
    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.renderer.dispose();
  }
}
