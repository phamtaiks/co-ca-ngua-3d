import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import { getTrackCoord } from '../../../shared/boardLayout.js';
import {
  getDefaultGraphicsLevel,
  getGraphicsPreset,
  saveGraphicsLevel,
} from '../core/graphicsConfig.js';
import { BoardBuilder } from './BoardBuilder.js';
import { PieceManager } from './PieceManager.js';
import { DiceRoller3D } from './DiceRoller3D.js';
import { CameraController } from './CameraController.js';
import {
  applyFillTintForBackground,
  createBloomComposer,
  createThreePointLighting,
} from './LightingConfig.js';
import { VfxManager } from './VFXManager.js';
import { BackgroundManager } from './BackgroundManager.js';
import { VideoBackgroundLayer } from './VideoBackgroundLayer.js';

const DEFAULT_CAM_POS = new THREE.Vector3(0, 17.2, 18.8);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.2, 0.5);

export class SceneManager {
  constructor(container) {
    this.container = container;
    this.graphicsLevel = getDefaultGraphicsLevel();
    this.preset = getGraphicsPreset(this.graphicsLevel);

    this.particles = null;
    this.clock = new THREE.Clock();
    this.hitStopLeft = 0;
    this.animationFrameId = null;
    this.paused = false;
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
    this.initPostProcessing();

    this.cameraController = new CameraController(this.camera, this.controls);
    this.cameraDirector = this.cameraController;
    this.videoBgLayer = new VideoBackgroundLayer();
    this.isVideoBackgroundActive = false;
    this.backgroundManager = new BackgroundManager(
      this.scene,
      {
        hemiLight: this.hemiLight,
        dirLight: this.dirLight,
        rimLight: this.rimLight,
      },
      this.preset
    );
    const initBg = this.backgroundManager.currentBg;
    if (initBg?.isVideoBg && initBg?.videoSrc) {
      this.isVideoBackgroundActive = true;
      this.videoBgLayer.show(initBg.videoSrc);
    } else if (initBg?.isImageBg && initBg?.imageSrc) {
      this.isVideoBackgroundActive = true;
      this.videoBgLayer.showImage(initBg.imageSrc);
    }
    this.boardBuilder = new BoardBuilder(this.scene, this.preset);
    this.pieceManager = new PieceManager(this.scene, this.boardBuilder);
    this.pieceManager.setParticleScale(this.preset.particleScale ?? 0.7);
    this.diceRoller = new DiceRoller3D(this.scene);
    this.vfxManager = new VfxManager(
      this.scene,
      this.preset.particleScale ?? 0.7,
      this.preset.maxConcurrentVfx ?? 8
    );
    this.rebuildParticles();

    this.bindEvents();
    this.animate();
  }

  initRenderer() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.preset.antialias,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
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
    this.scene.environment = this.preset.enableEnvMap ? this.envRT.texture : null;
    this.scene.environmentIntensity = this.preset.envMapIntensity;
  }

  initCameraAndControls() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 260);
    this.camera.position.copy(DEFAULT_CAM_POS);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.copy(DEFAULT_CAM_TARGET);
    this.controls.minDistance = 8;
    this.controls.maxDistance = 36;
    this.controls.minPolarAngle = 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.update();
  }

  initLights() {
    const lights = createThreePointLighting(this.scene, this.preset);
    this.hemiLight = lights.hemiLight;
    this.dirLight = lights.dirLight;
    this.fillLight = lights.fillLight;
    this.rimLight = lights.rimLight;
  }

  initPostProcessing() {
    try {
      const width = this.container.clientWidth || window.innerWidth;
      const height = this.container.clientHeight || window.innerHeight;
      const { composer, bloomPass } = createBloomComposer(
        this.renderer,
        this.scene,
        this.camera,
        width,
        height
      );
      this.composer = composer;
      this.bloomPass = bloomPass;
      this.composer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, this.preset.maxPixelRatio)
      );
    } catch (err) {
      console.warn('[SceneManager] Bloom composer fallback to direct WebGL render:', err);
      this.composer = null;
      this.bloomPass = null;
    }
  }

  bindEvents() {
    this.handleResize = this.onResize.bind(this);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);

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
    this.cameraController.resetToDefault();
  }

  /**
   * Định hướng bàn cờ 3D + khay xúc xắc sao cho phe người chơi chọn luôn nằm ngay phía dưới trước mặt.
   */
  setPlayerPerspective(factionId, { instant = false } = {}) {
    const yaw = factionId ? FACTIONS[factionId]?.cameraYaw ?? 0 : 0;
    this.cameraController.setPlayerFaction(factionId, { instant });
    this.diceRoller.setOrientationYaw(yaw);
  }

  getCameraViewMode() {
    return this.cameraController.getViewMode();
  }

  setCameraViewMode(mode) {
    return this.cameraController.setViewMode(mode);
  }

  toggleCameraViewMode() {
    return this.cameraController.toggleViewMode();
  }

  isActionCamEnabled() {
    return this.cameraController.isActionCamEnabled();
  }

  setActionCamEnabled(enabled) {
    return this.cameraController.setActionCamEnabled(enabled);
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
    if (move && (move.type === 'enter_home' || move.type === 'climb_home')) {
      const lastNode = move.path?.[move.path.length - 1];
      if (lastNode) {
        this.cameraController.focusOn({ x: 0, y: 0.6, z: 0 }, { duration: 0.78, shakeIntensity: 0 });
      }
    }
    return this.pieceManager.playMoveAnimation(move, trailKey);
  }

  setFactionTrails(players = []) {
    this.pieceManager.setFactionTrails(players);
  }

  setDiceSkin(diceSkinKey = 'classic') {
    this.diceRoller.applySkin(diceSkinKey);
  }

  playKickAnimation(kickData) {
    if (typeof kickData.atTrackIndex === 'number') {
      const impactPos = getTrackCoord(kickData.atTrackIndex);
      this.vfxManager.playKickVFX(kickData);
      // Khựng nhẹ hit-stop ~0.08s cho cảm giác va chạm "đã lực"
      if (this.cameraController.isActionCamEnabled()) {
        this.hitStopLeft = 0.08;
      }
      if (!kickData.fromSkill) {
        this.cameraController.focusKick(impactPos, {
          duration: 0.86,
          shakeIntensity: 0.28,
          shakeDelay: 0.06,
        });
      }
    }
    return this.pieceManager.playKickAnimation(kickData, (intensity, duration) => {
      this.cameraController.triggerShake(intensity, duration);
    });
  }

  playSkillCast(skillEvent) {
    const impactCoord = this.vfxManager.playSkillVFX(skillEvent);
    this.cameraController.focusOn(impactCoord, {
      duration: 0.92,
      shakeIntensity: skillEvent.skillId === 'thien_thach' ? 0.34 : 0.24,
      shakeDelay: skillEvent.skillId === 'thien_thach' ? 0.35 : 0.16,
    });

    // Chuyển động quân cho Xung Điện Plasma, Cổng Không Gian và các quân bị đẩy lùi
    if (
      skillEvent.skillId === 'cong_khong_gian' &&
      typeof skillEvent.toTrackIndex === 'number'
    ) {
      this.pieceManager.playPortalTeleport(skillEvent.targetPieceId, skillEvent.toTrackIndex);
    } else if (
      skillEvent.skillId === 'xung_plasma' &&
      typeof skillEvent.toTrackIndex === 'number'
    ) {
      this.pieceManager.playSkillDisplacement(skillEvent.targetPieceId, skillEvent.toTrackIndex, {
        arcHeight: 1.05,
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
      this.particles.material.map?.dispose?.();
      this.particles.material.dispose();
      this.particles = null;
      this.spiritParticleMeta = null;
    }

    if (!this.preset.enableSpiritParticles || (this.preset.spiritParticleCount || 0) <= 0) {
      return;
    }

    // Sinh texture hạt linh khí mềm tỏa sáng vàng / ngọc bích
    const dotC = document.createElement('canvas');
    dotC.width = 64;
    dotC.height = 64;
    const dCtx = dotC.getContext('2d');
    const g = dCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.4, 'rgba(255, 255, 255, 0.78)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    dCtx.fillStyle = g;
    dCtx.fillRect(0, 0, 64, 64);
    const dotTex = new THREE.CanvasTexture(dotC);
    dotTex.colorSpace = THREE.SRGBColorSpace;

    const count = this.preset.spiritParticleCount || 52;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const meta = [];
    const jadeCol = new THREE.Color(0x5eead4);
    const goldCol = new THREE.Color(0xfde047);

    // Trải hạt linh khí xung quanh rìa ngoài bàn cờ (r = 9.8..15.2) để KHÔNG che mặt cờ
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const radius = 9.8 + Math.random() * 5.4;
      const y = 0.6 + Math.random() * 5.2;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      const c = i % 2 === 0 ? jadeCol : goldCol;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
      meta.push({ angle, radius, speed: 0.28 + Math.random() * 0.45, phase: Math.random() * Math.PI * 2 });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      map: dotTex,
      size: 0.36,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.spiritParticleMeta = meta;
    this.particles = new THREE.Points(geo, mat);
    this.scene.add(this.particles);
  }

  setBackground(bgId) {
    applyFillTintForBackground(this.fillLight, bgId);
    const bg = this.backgroundManager.applyBackground(bgId);
    if (bg?.isVideoBg && bg.videoSrc) {
      this.isVideoBackgroundActive = true;
      this.videoBgLayer.show(bg.videoSrc);
    } else if (bg?.isImageBg && bg.imageSrc) {
      this.isVideoBackgroundActive = true;
      this.videoBgLayer.showImage(bg.imageSrc);
    } else {
      this.isVideoBackgroundActive = false;
      this.videoBgLayer.hide();
    }
    return bg;
  }

  waitUntilReady() {
    return this.pieceManager.readyPromise;
  }

  cleanupMatchTransientResources() {
    this.hitStopLeft = 0;
    this.vfxManager.clearAll();
    this.pieceManager.clearTransientEffects();
    this.boardBuilder.syncBoardTraps([]);
    this.boardBuilder.setTrapTargetTiles([]);
    this.boardBuilder.hideDestinationMarker();
    this.boardBuilder.showValidDestinations([]);
  }

  setGraphicsLevel(level) {
    const preset = getGraphicsPreset(level);
    this.graphicsLevel = preset.id;
    this.preset = preset;
    saveGraphicsLevel(preset.id);

    const dpr = Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio);
    this.renderer.setPixelRatio(dpr);
    this.renderer.toneMappingExposure = preset.toneMappingExposure;
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
    }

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

    this.scene.environment = preset.enableEnvMap ? this.envRT?.texture || null : null;
    this.scene.environmentIntensity = preset.envMapIntensity;
    this.rebuildParticles();
    this.backgroundManager.applyGraphicsPreset(preset);
    this.boardBuilder.applyGraphicsPreset(preset);
    this.vfxManager.setParticleScale(preset.particleScale ?? 0.7, preset.maxConcurrentVfx ?? 8);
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
    this.cameraController?.updateViewportAspect(width, height);
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (this.paused === next) return;
    this.paused = next;
    if (this.paused) {
      if (this.animationFrameId) {
        cancelAnimationFrame(this.animationFrameId);
        this.animationFrameId = null;
      }
    } else if (!this.disposed) {
      this.clock.getDelta();
      this.animate();
    }
  }

  animate() {
    if (this.disposed || this.paused) return;
    this.animationFrameId = requestAnimationFrame(() => this.animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    this.cameraController.update(dt);
    this.backgroundManager.update(dt, elapsed);
    this.boardBuilder.update(dt, elapsed, this.camera);

    // Trôi nhẹ lớp hạt linh khí vàng/ngọc quanh rìa ngoài bàn cờ (mức Cao)
    if (this.particles && this.spiritParticleMeta) {
      const posAttr = this.particles.geometry.attributes.position;
      for (let i = 0; i < this.spiritParticleMeta.length; i++) {
        const m = this.spiritParticleMeta[i];
        let y = posAttr.getY(i) + m.speed * dt;
        if (y > 6.0) y = 0.5;
        const a = m.angle + elapsed * 0.06;
        posAttr.setXYZ(
          i,
          Math.cos(a) * m.radius + Math.sin(elapsed * 0.9 + m.phase) * 0.18,
          y,
          Math.sin(a) * m.radius + Math.cos(elapsed * 0.9 + m.phase) * 0.18
        );
      }
      posAttr.needsUpdate = true;
    }

    if (this.hitStopLeft > 0) {
      this.hitStopLeft = Math.max(0, this.hitStopLeft - dt);
    } else {
      this.pieceManager.update(dt, elapsed, this.camera);
      this.diceRoller.update(dt);
      this.vfxManager.update(dt);
    }

    if (!this.isVideoBackgroundActive && this.preset.enableBloom && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);

    this.vfxManager.dispose();
    this.videoBgLayer?.dispose();
    this.controls.dispose();
    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.renderer.dispose();
  }
}
