import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BOARD_SIZE, FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import { assetLoader } from '../core/assetLoader.js';
import { getDefaultGraphicsLevel, getGraphicsPreset, saveGraphicsLevel } from '../core/graphicsConfig.js';

export class SceneManager {
  constructor(container) {
    this.container = container;
    this.graphicsLevel = getDefaultGraphicsLevel();
    this.preset = getGraphicsPreset(this.graphicsLevel);

    this.pieces = [];
    this.activeFactionId = null;
    this.centerCrystal = null;
    this.particles = null;
    this.clock = new THREE.Clock();
    this.animationFrameId = null;
    this.disposed = false;

    this.initRenderer();
    this.initScene();
    this.initCameraAndControls();
    this.initLights();
    this.buildBoard();
    this.rebuildParticles();

    this.handleResize = this.onResize.bind(this);
    window.addEventListener('resize', this.handleResize);

    this.spawnAllStablePieces();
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

    this.container.appendChild(this.renderer.domElement);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1020);
    this.scene.fog = new THREE.FogExp2(0x0b1020, 0.014);

    // Ánh sáng môi trường PBR bằng RoomEnvironment
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = this.preset.envMapIntensity;
  }

  initCameraAndControls() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 150);
    this.camera.position.set(0, 15.5, 16.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.set(0, 0.2, 0);
    this.controls.minDistance = 8;
    this.controls.maxDistance = 32;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.update();
  }

  initLights() {
    this.hemiLight = new THREE.HemisphereLight(0xcbd5f5, 0x1e293b, 0.7);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff6e5, 1.8);
    this.dirLight.position.set(10, 19, 11);
    this.dirLight.castShadow = this.preset.shadows;
    this.dirLight.shadow.mapSize.set(this.preset.shadowMapSize, this.preset.shadowMapSize);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 48;
    const d = 11.5;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
    this.rimLight.position.set(-12, 9, -12);
    this.scene.add(this.rimLight);
  }

  buildBoard() {
    const boardGroup = new THREE.Group();
    boardGroup.name = 'board_root';

    // Bệ bàn cờ chính (mặt trên nằm chính xác tại y = 0)
    const baseHeight = 0.7;
    const baseGeo = new THREE.BoxGeometry(BOARD_SIZE + 1.4, baseHeight, BOARD_SIZE + 1.4);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.55,
      metalness: 0.35,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -baseHeight / 2;
    baseMesh.receiveShadow = true;
    boardGroup.add(baseMesh);

    // Viền vàng đồng quanh bàn cờ
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xd4a853,
      roughness: 0.3,
      metalness: 0.8,
    });
    const rimThickness = 0.26;
    const rimHeight = 0.22;
    const outerSpan = BOARD_SIZE + 1.4;

    const rimTop = new THREE.Mesh(new THREE.BoxGeometry(outerSpan + 0.1, rimHeight, rimThickness), rimMat);
    rimTop.position.set(0, rimHeight / 2 - 0.08, -outerSpan / 2);
    const rimBottom = rimTop.clone();
    rimBottom.position.z = outerSpan / 2;

    const rimLeft = new THREE.Mesh(new THREE.BoxGeometry(rimThickness, rimHeight, outerSpan + 0.1), rimMat);
    rimLeft.position.set(-outerSpan / 2, rimHeight / 2 - 0.08, 0);
    const rimRight = rimLeft.clone();
    rimRight.position.x = outerSpan / 2;

    boardGroup.add(rimTop, rimBottom, rimLeft, rimRight);

    // Mặt sàn nền bên trong bàn cờ
    const surfaceGeo = new THREE.BoxGeometry(BOARD_SIZE, 0.04, BOARD_SIZE);
    const surfaceMat = new THREE.MeshStandardMaterial({
      color: 0x182235,
      roughness: 0.7,
      metalness: 0.2,
    });
    const surface = new THREE.Mesh(surfaceGeo, surfaceMat);
    surface.position.y = -0.02;
    surface.receiveShadow = true;
    boardGroup.add(surface);

    // 4 khu chuồng phe ở 4 góc (6x6 ô mỗi góc)
    for (const faction of FACTION_LIST) {
      this.buildCornerStable(boardGroup, faction);
    }

    // Lưới đường đi chữ thập (15x15)
    this.buildTrackTiles(boardGroup);

    // Trung tâm Tứ Giới (3x3 ở giữa)
    this.buildCenterSanctuary(boardGroup);

    this.scene.add(boardGroup);
  }

  buildCornerStable(parent, faction) {
    const { x, z } = faction.stableCenter;

    const zoneMat = new THREE.MeshStandardMaterial({
      color: faction.color,
      roughness: 0.55,
      metalness: 0.25,
    });

    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.65,
      metalness: 0.2,
    });

    const accentMat = new THREE.MeshStandardMaterial({
      color: faction.accentColor,
      roughness: 0.28,
      metalness: 0.7,
      emissive: new THREE.Color(faction.accentColor),
      emissiveIntensity: 0.25,
    });

    // Nền khung chuồng 5.8x5.8
    const outerPad = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.03, 5.8), zoneMat);
    outerPad.position.set(x, -0.005, z);
    outerPad.receiveShadow = true;
    parent.add(outerPad);

    const innerPad = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.035, 5.2), innerMat);
    innerPad.position.set(x, -0.002, z);
    innerPad.receiveShadow = true;
    parent.add(innerPad);

    // 4 ô đứng trong chuồng (mặt trên ở đúng y = 0)
    for (const slot of faction.stableSlots) {
      const slotDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.03, 24), zoneMat);
      slotDisc.position.set(slot.x, -0.015, slot.z);
      slotDisc.receiveShadow = true;
      parent.add(slotDisc);

      const slotRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 8, 28), accentMat);
      slotRing.rotation.x = Math.PI / 2;
      slotRing.position.set(slot.x, 0.004, slot.z);
      parent.add(slotRing);
    }
  }

  buildTrackTiles(parent) {
    const tileGeo = new THREE.BoxGeometry(0.9, 0.03, 0.9);
    const neutralMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.5,
      metalness: 0.12,
    });
    const safeMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      roughness: 0.35,
      metalness: 0.3,
    });

    const factionMats = {};
    for (const faction of FACTION_LIST) {
      factionMats[faction.id] = new THREE.MeshStandardMaterial({
        color: faction.color,
        roughness: 0.4,
        metalness: 0.25,
      });
    }

    // Các ô xuất quân của 4 phe
    const startCells = new Map([
      ['-1,-6', 'tutien'],
      ['6,-1', 'suthi'],
      ['1,6', 'robot'],
      ['-6,1', 'vutru'],
    ]);

    const safeCells = new Set(['-1,-7', '7,-1', '1,7', '-7,1', '-2,-1', '1,-2', '2,1', '-1,2']);

    for (let gx = -7; gx <= 7; gx++) {
      for (let gz = -7; gz <= 7; gz++) {
        const inVerticalArm = Math.abs(gx) <= 1 && Math.abs(gz) >= 2;
        const inHorizontalArm = Math.abs(gz) <= 1 && Math.abs(gx) >= 2;
        if (!inVerticalArm && !inHorizontalArm) continue;

        let mat = neutralMat;
        let heightOffset = -0.015;

        // 4 đường về chuồng trung tâm (hàng giữa mỗi nhánh)
        if (gx === 0 && gz <= -2 && gz >= -6) {
          mat = factionMats.tutien;
        } else if (gz === 0 && gx >= 2 && gx <= 6) {
          mat = factionMats.suthi;
        } else if (gx === 0 && gz >= 2 && gz <= 6) {
          mat = factionMats.robot;
        } else if (gz === 0 && gx <= -2 && gx >= -6) {
          mat = factionMats.vutru;
        } else {
          const key = `${gx},${gz}`;
          if (startCells.has(key)) {
            mat = factionMats[startCells.get(key)];
            heightOffset = -0.01;
          } else if (safeCells.has(key)) {
            mat = safeMat;
          }
        }

        const tile = new THREE.Mesh(tileGeo, mat);
        tile.position.set(gx, heightOffset, gz);
        tile.receiveShadow = true;
        parent.add(tile);
      }
    }
  }

  buildCenterSanctuary(parent) {
    const centerBase = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 0.08, 2.9),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.35,
        metalness: 0.65,
      })
    );
    centerBase.position.y = 0.02;
    centerBase.receiveShadow = true;
    parent.add(centerBase);

    // 4 viên đá màu đại diện 4 phe hướng vào trung tâm
    const corners = [
      { id: 'tutien', x: 0, z: -0.95 },
      { id: 'suthi', x: 0.95, z: 0 },
      { id: 'robot', x: 0, z: 0.95 },
      { id: 'vutru', x: -0.95, z: 0 },
    ];

    for (const c of corners) {
      const f = FACTIONS[c.id];
      const gem = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.08, 0.7),
        new THREE.MeshStandardMaterial({
          color: f.color,
          emissive: new THREE.Color(f.color),
          emissiveIntensity: 0.3,
          roughness: 0.25,
          metalness: 0.5,
        })
      );
      gem.position.set(c.x, 0.05, c.z);
      gem.rotation.y = Math.PI / 4;
      parent.add(gem);
    }

    // Tinh thể Tứ Giới xoay nhẹ ở chính giữa
    this.centerCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0x6366f1,
        emissiveIntensity: 0.6,
        roughness: 0.15,
        metalness: 0.85,
      })
    );
    this.centerCrystal.position.set(0, 0.95, 0);
    this.centerCrystal.castShadow = true;
    parent.add(this.centerCrystal);
  }

  async spawnAllStablePieces() {
    const tasks = [];

    for (const faction of FACTION_LIST) {
      faction.stableSlots.forEach((slot, index) => {
        const task = assetLoader.cloneFactionPiece(faction).then((piece) => {
          if (this.disposed) return;
          piece.position.set(slot.x, 0, slot.z);
          piece.rotation.y = faction.facingAngle;
          piece.userData.pieceIndex = index;
          piece.userData.baseY = 0;

          this.scene.add(piece);
          this.pieces.push(piece);
        });
        tasks.push(task);
      });
    }

    await Promise.all(tasks);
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
      positions[i * 3] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 1] = 0.6 + Math.random() * 6.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20;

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
    this.activeFactionId = factionId;
    for (const piece of this.pieces) {
      piece.position.y = piece.userData.baseY || 0;
    }
  }

  pulseDiceEffect(factionId) {
    if (!this.centerCrystal) return;
    const faction = FACTIONS[factionId];
    if (faction) {
      this.centerCrystal.material.emissive.setHex(faction.color);
    }
    this.centerCrystal.scale.setScalar(1.45);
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

    const elapsed = this.clock.getElapsedTime();

    if (this.centerCrystal) {
      this.centerCrystal.rotation.y = elapsed * 0.9;
      this.centerCrystal.position.y = 0.95 + Math.sin(elapsed * 2.2) * 0.1;
      if (this.centerCrystal.scale.x > 1.001) {
        const nextScale = THREE.MathUtils.lerp(this.centerCrystal.scale.x, 1, 0.08);
        this.centerCrystal.scale.setScalar(nextScale);
      }
    }

    // Nhịp thở nhẹ cho quân của phe đang tới lượt
    if (this.activeFactionId) {
      for (const piece of this.pieces) {
        if (piece.userData.factionId === this.activeFactionId) {
          const phase = (piece.userData.pieceIndex || 0) * 0.7;
          piece.position.y = Math.max(0, Math.sin(elapsed * 4 + phase) * 0.12);
        }
      }
    }

    if (this.particles) {
      this.particles.rotation.y = elapsed * 0.04;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrameId);
    window.removeEventListener('resize', this.handleResize);
    this.controls.dispose();
    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.renderer.dispose();
  }
}
