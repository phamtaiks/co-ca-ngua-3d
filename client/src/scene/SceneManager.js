import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FACTION_LIST } from '../../../shared/factions.js';
import { getDefaultGraphicsLevel, getGraphicsPreset, saveGraphicsLevel } from '../core/graphicsConfig.js';
import { BoardBuilder } from './BoardBuilder.js';
import { PieceManager } from './PieceManager.js';

export class SceneManager {
  constructor(container) {
    this.container = container;
    this.graphicsLevel = getDefaultGraphicsLevel();
    this.preset = getGraphicsPreset(this.graphicsLevel);

    this.particles = null;
    this.clock = new THREE.Clock();
    this.animationFrameId = null;
    this.disposed = false;

    // Trạng thái rung camera nhẹ khi đá ngựa
    this.shakeTimeLeft = 0;
    this.shakeDuration = 0.35;
    this.shakeIntensity = 0;
    this.lastShakeOffset = new THREE.Vector3();

    // Theo dõi kéo chuột để phân biệt Click quân cờ vs xoay OrbitControls
    this.pointerDownPos = { x: 0, y: 0 };

    this.initRenderer();
    this.initScene();
    this.initCameraAndControls();
    this.initLights();

    this.boardBuilder = new BoardBuilder(this.scene);
    this.pieceManager = new PieceManager(this.scene, this.boardBuilder);

    this.rebuildParticles();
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
    this.scene.background = new THREE.Color(0x0b1020);
    this.scene.fog = new THREE.FogExp2(0x0b1020, 0.013);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = this.preset.envMapIntensity;
  }

  initCameraAndControls() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 150);
    this.camera.position.set(0, 16.5, 17);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.set(0, 0.25, 0);
    this.controls.minDistance = 8.5;
    this.controls.maxDistance = 33;
    this.controls.minPolarAngle = 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.update();
  }

  initLights() {
    this.hemiLight = new THREE.HemisphereLight(0xcbd5f5, 0x1e293b, 0.72);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff6e5, 1.85);
    this.dirLight.position.set(10, 20, 11);
    this.dirLight.castShadow = this.preset.shadows;
    this.dirLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 50;
    const d = 12;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.58);
    this.rimLight.position.set(-12, 9, -12);
    this.scene.add(this.rimLight);
  }

  bindEvents() {
    this.handleResize = this.onResize.bind(this);
    window.addEventListener('resize', this.handleResize);

    const dom = this.renderer.domElement;
    this.onPointerMove = (e) => {
      this.pieceManager.handlePointerMove(e.clientX, e.clientY, dom, this.camera);
    };
    this.onPointerDown = (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    this.onPointerUp = (e) => {
      const dist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (dist <= 6) {
        this.pieceManager.handleClick(e.clientX, e.clientY, dom, this.camera);
      }
    };

    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
  }

  setMoveSelectionHandler(callback) {
    this.pieceManager.onSelectMove = callback;
  }

  syncPieces(serverPieces, isInMatch = false) {
    return this.pieceManager.syncPieces(serverPieces, isInMatch);
  }

  setValidMoves(validMoves) {
    this.pieceManager.setValidMoves(validMoves);
  }

  playMoveAnimation(move) {
    return this.pieceManager.playMoveAnimation(move);
  }

  playKickAnimation(kickData) {
    return this.pieceManager.playKickAnimation(kickData, (intensity, duration) => {
      this.triggerCameraShake(intensity, duration);
    });
  }

  triggerCameraShake(intensity = 0.3, duration = 0.35) {
    this.shakeIntensity = intensity;
    this.shakeDuration = duration;
    this.shakeTimeLeft = duration;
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
      positions[i * 3] = (Math.random() - 0.5) * 21;
      positions[i * 3 + 1] = 0.7 + Math.random() * 6.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 21;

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
      opacity: 0.65,
      depthWrite: false,
    });

    this.particles = new THREE.Points(geo, mat);
    this.scene.add(this.particles);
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
    this.rebuildParticles();

    return preset;
  }

  setActiveFaction(factionId) {
    this.pieceManager.setActiveFaction(factionId);
  }

  pulseDiceEffect(factionId) {
    this.boardBuilder.pulseCenterCrystal(factionId);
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

    // Trả lại vị trí camera trước khi OrbitControls cập nhật (tránh trôi camera do shake)
    if (this.lastShakeOffset.lengthSq() > 0) {
      this.camera.position.sub(this.lastShakeOffset);
      this.lastShakeOffset.set(0, 0, 0);
    }

    this.controls.update();

    if (this.shakeTimeLeft > 0) {
      this.shakeTimeLeft = Math.max(0, this.shakeTimeLeft - dt);
      const decay = this.shakeTimeLeft / this.shakeDuration;
      const amp = this.shakeIntensity * decay;
      this.lastShakeOffset.set(
        (Math.random() - 0.5) * 2 * amp,
        (Math.random() - 0.5) * 1.4 * amp,
        (Math.random() - 0.5) * 2 * amp
      );
      this.camera.position.add(this.lastShakeOffset);
    }

    this.boardBuilder.update(elapsed);
    this.pieceManager.update(dt, elapsed);

    if (this.particles) {
      this.particles.rotation.y = elapsed * 0.04;
    }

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

    this.controls.dispose();
    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.renderer.dispose();
  }
}
