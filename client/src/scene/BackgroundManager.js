import * as THREE from 'three';
import { DEFAULT_BACKGROUND_ID, getBackgroundById } from '../../../shared/backgrounds.js';

function createSkyGradientTexture(colors) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);

  const stops = [0, 0.42, 0.75, 1];
  colors.forEach((hex, idx) => {
    grad.addColorStop(stops[idx] ?? idx / Math.max(1, colors.length - 1), hex);
  });

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BackgroundManager {
  constructor(scene, lights, preset) {
    this.scene = scene;
    this.lights = lights; // { hemiLight, dirLight, rimLight }
    this.preset = preset;
    this.currentBgId = DEFAULT_BACKGROUND_ID;
    this.currentBg = getBackgroundById(DEFAULT_BACKGROUND_ID);

    this.root = new THREE.Group();
    this.root.name = 'background_manager';

    this.skyDome = null;
    this.skyTexture = null;
    this.starPoints = null;
    this.starMaxCount = 720;

    this.ambientParticles = null;
    this.ambientBase = null;
    this.featureGroup = new THREE.Group();
    this.featureAnimators = [];

    this.buildSkyDome();
    this.buildStarfield();
    this.root.add(this.featureGroup);
    this.scene.add(this.root);

    this.applyBackground(DEFAULT_BACKGROUND_ID);
  }

  buildSkyDome() {
    this.skyTexture = createSkyGradientTexture(this.currentBg.skyColors);
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(76, 24, 16),
      new THREE.MeshBasicMaterial({
        map: this.skyTexture,
        side: THREE.BackSide,
        fog: false,
      })
    );
    this.root.add(this.skyDome);
  }

  buildStarfield() {
    const positions = new Float32Array(this.starMaxCount * 3);
    const colors = new Float32Array(this.starMaxCount * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0x93c5fd),
      new THREE.Color(0xfde68a),
      new THREE.Color(0xf0abfc),
      new THREE.Color(0x6ee7b7),
    ];

    for (let i = 0; i < this.starMaxCount; i++) {
      const r = 36 + Math.random() * 28;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) * 0.85 - 4;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.25,
      vertexColors: true,
      transparent: true,
      opacity: 0.86,
      fog: false,
      depthWrite: false,
    });

    this.starPoints = new THREE.Points(geo, mat);
    this.root.add(this.starPoints);
  }

  clearFeatureGroup() {
    this.featureAnimators = [];
    while (this.featureGroup.children.length > 0) {
      const child = this.featureGroup.children[0];
      this.featureGroup.remove(child);
      child.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  }

  buildThemeFeatures(bg) {
    this.clearFeatureGroup();
    if (this.preset?.id === 'low' && bg.skyFeature === 'four_realms') {
      return;
    }

    if (bg.skyFeature === 'four_realms') {
      const colors = [0x10b981, 0xef4444, 0x3b82f6, 0xa855f7];
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const cloud = new THREE.Mesh(
          new THREE.SphereGeometry(5.2 + (i % 3) * 1.6, 12, 8),
          new THREE.MeshBasicMaterial({
            color: colors[i % 4],
            transparent: true,
            opacity: 0.058,
            depthWrite: false,
            fog: false,
          })
        );
        cloud.scale.set(2.2, 0.48, 1.4);
        cloud.position.set(Math.cos(angle) * 29, 3.2 + (i % 3) * 3.2, Math.sin(angle) * 29);
        this.featureGroup.add(cloud);
        this.featureAnimators.push((t) => {
          const a = angle + t * (0.014 + (i % 3) * 0.004);
          cloud.position.x = Math.cos(a) * 29;
          cloud.position.z = Math.sin(a) * 29;
        });
      }
      return;
    }

    if (bg.skyFeature === 'full_moon') {
      // Mặt trăng tròn rực sáng bạc trên bầu trời cổ thành
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(4.8, 24, 18),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc, fog: false })
      );
      moon.position.set(-16, 20, -34);
      this.featureGroup.add(moon);

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(5.4, 8.6, 36),
        new THREE.MeshBasicMaterial({
          color: 0x93c5fd,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          fog: false,
          depthWrite: false,
        })
      );
      halo.position.copy(moon.position);
      halo.lookAt(0, 0, 0);
      this.featureGroup.add(halo);

      // Mây đêm bạc trôi ngang
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const mist = new THREE.Mesh(
          new THREE.SphereGeometry(4.5, 10, 8),
          new THREE.MeshBasicMaterial({
            color: 0x60a5fa,
            transparent: true,
            opacity: 0.075,
            depthWrite: false,
            fog: false,
          })
        );
        mist.scale.set(2.8, 0.35, 1.3);
        mist.position.set(Math.cos(a) * 27, 2.2 + (i % 2) * 3, Math.sin(a) * 27);
        this.featureGroup.add(mist);
        this.featureAnimators.push((t) => {
          const cur = a + t * 0.018;
          mist.position.x = Math.cos(cur) * 27;
          mist.position.z = Math.sin(cur) * 27;
        });
      }
      return;
    }

    if (bg.skyFeature === 'celestial_clouds') {
      // Biển mây ngọc & hào quang tiên giới
      const sunOrb = new THREE.Mesh(
        new THREE.SphereGeometry(4.2, 20, 16),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7, fog: false })
      );
      sunOrb.position.set(14, 22, -36);
      this.featureGroup.add(sunOrb);

      const cloudMat = new THREE.MeshBasicMaterial({
        color: 0xa7f3d0,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        fog: false,
      });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const c = new THREE.Mesh(new THREE.SphereGeometry(4.6 + (i % 3), 12, 8), cloudMat);
        c.scale.set(2.4, 0.38, 1.5);
        const radius = 22 + (i % 2) * 6;
        const baseY = -2.2 + (i % 3) * 1.4;
        c.position.set(Math.cos(a) * radius, baseY, Math.sin(a) * radius);
        this.featureGroup.add(c);
        this.featureAnimators.push((t) => {
          const cur = a + t * 0.02;
          c.position.x = Math.cos(cur) * radius;
          c.position.z = Math.sin(cur) * radius;
          c.position.y = baseY + Math.sin(t * 0.8 + i) * 0.45;
        });
      }
      return;
    }

    if (bg.skyFeature === 'inferno_sun') {
      // Mặt trời huyết nhật rực lửa + khói đỏ hỏa ngục
      const bloodSun = new THREE.Mesh(
        new THREE.SphereGeometry(6.2, 22, 16),
        new THREE.MeshBasicMaterial({ color: 0xf97316, fog: false })
      );
      bloodSun.position.set(0, 18, -38);
      this.featureGroup.add(bloodSun);

      const corona = new THREE.Mesh(
        new THREE.RingGeometry(6.8, 10.5, 32),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          fog: false,
          depthWrite: false,
        })
      );
      corona.position.copy(bloodSun.position);
      corona.lookAt(0, 0, 0);
      this.featureGroup.add(corona);

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const smoke = new THREE.Mesh(
          new THREE.SphereGeometry(5.5, 10, 8),
          new THREE.MeshBasicMaterial({
            color: 0x991b1b,
            transparent: true,
            opacity: 0.12,
            depthWrite: false,
            fog: false,
          })
        );
        smoke.scale.set(2.1, 0.65, 1.5);
        smoke.position.set(Math.cos(a) * 26, 2 + (i % 3) * 2.5, Math.sin(a) * 26);
        this.featureGroup.add(smoke);
        this.featureAnimators.push((t) => {
          const cur = a + t * 0.025;
          smoke.position.x = Math.cos(cur) * 26;
          smoke.position.z = Math.sin(cur) * 26;
        });
      }
      return;
    }

    if (bg.skyFeature === 'cosmic_rings') {
      // Hành tinh có vành đai + vòng xoáy tinh vân tím hồng
      const planetGroup = new THREE.Group();
      planetGroup.position.set(-18, 19, -34);

      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(4.2, 22, 16),
        new THREE.MeshBasicMaterial({ color: 0x7e22ce, fog: false })
      );
      planetGroup.add(planet);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(5.5, 8.8, 40),
        new THREE.MeshBasicMaterial({
          color: 0xf472b6,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          fog: false,
          depthWrite: false,
        })
      );
      ring.rotation.set(Math.PI * 0.42, 0.28, 0);
      planetGroup.add(ring);
      this.featureGroup.add(planetGroup);

      const giantHalo = new THREE.Mesh(
        new THREE.TorusGeometry(26, 0.14, 8, 64),
        new THREE.MeshBasicMaterial({
          color: 0xc084fc,
          transparent: true,
          opacity: 0.3,
          fog: false,
        })
      );
      giantHalo.rotation.set(Math.PI * 0.48, 0.25, 0);
      giantHalo.position.y = 6;
      this.featureGroup.add(giantHalo);

      this.featureAnimators.push((t) => {
        ring.rotation.z = t * 0.25;
        giantHalo.rotation.z = -t * 0.1;
      });
    }
  }

  rebuildAmbientParticles() {
    if (this.ambientParticles) {
      this.root.remove(this.ambientParticles);
      this.ambientParticles.geometry.dispose();
      this.ambientParticles.material.dispose();
      this.ambientParticles = null;
      this.ambientBase = null;
    }

    const baseCount = this.preset?.enableParticles ? this.preset.particleCount || 45 : 0;
    if (baseCount <= 0) return;

    const positions = new Float32Array(baseCount * 3);
    const baseData = new Float32Array(baseCount * 3);
    const colors = new Float32Array(baseCount * 3);
    const palette = this.currentBg.particleColors.map((hex) => new THREE.Color(hex));

    for (let i = 0; i < baseCount; i++) {
      const x = (Math.random() - 0.5) * 28;
      const y = 0.5 + Math.random() * 8.5;
      const z = (Math.random() - 0.5) * 28;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      baseData[i * 3] = x;
      baseData[i * 3 + 1] = y;
      baseData[i * 3 + 2] = z;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: this.currentBg.particleMotion === 'embers_rise' ? 0.18 : 0.15,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    this.ambientParticles = new THREE.Points(geo, mat);
    this.ambientBase = baseData;
    this.root.add(this.ambientParticles);
  }

  applyBackground(bgId) {
    const bg = getBackgroundById(bgId);
    this.currentBgId = bg.id;
    this.currentBg = bg;

    // 1. Cập nhật bầu trời 3D
    if (this.skyTexture) this.skyTexture.dispose();
    this.skyTexture = createSkyGradientTexture(bg.skyColors);
    this.skyDome.material.map = this.skyTexture;
    this.skyDome.material.needsUpdate = true;

    // 2. Cập nhật nền & sương mù
    this.scene.background = new THREE.Color(bg.fogColor);
    this.scene.fog = new THREE.FogExp2(bg.fogColor, bg.fogDensity);

    // 3. Cập nhật ánh sáng môi trường (hạ cường độ có kiểm soát để không cháy sáng vùng trắng)
    if (this.lights.hemiLight) {
      this.lights.hemiLight.color.setHex(bg.hemiSkyColor);
      this.lights.hemiLight.groundColor.setHex(bg.hemiGroundColor);
      this.lights.hemiLight.intensity = Math.min(0.54, (bg.hemiIntensity || 0.7) * 0.65);
    }
    if (this.lights.dirLight) {
      this.lights.dirLight.color.setHex(bg.dirColor);
      this.lights.dirLight.intensity = Math.min(1.32, (bg.dirIntensity || 1.9) * 0.64);
    }
    if (this.lights.rimLight) {
      this.lights.rimLight.color.setHex(bg.rimColor);
      this.lights.rimLight.intensity = Math.min(0.58, (bg.rimIntensity || 0.6) * 0.72);
    }

    // 4. Cập nhật tông nền Sảnh chờ
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--lobby-bg-tint', bg.lobbyOverlayBg);
    }

    // 5. Dựng cảnh quan bầu trời đặc trưng + hạt khí quyển
    this.buildThemeFeatures(bg);
    this.rebuildAmbientParticles();
    this.applyGraphicsPreset(this.preset);

    return bg;
  }

  applyGraphicsPreset(preset) {
    this.preset = preset;
    if (this.starPoints) {
      const count = Math.min(this.starMaxCount, preset?.starCount ?? 380);
      this.starPoints.geometry.setDrawRange(0, count);
    }
    this.rebuildAmbientParticles();
  }

  update(dt, elapsed) {
    const speed = this.preset?.envAnimSpeed ?? 1;
    const t = elapsed * speed;

    if (this.starPoints) {
      this.starPoints.rotation.y = t * (this.currentBg.id === 'cosmic_nebula' ? 0.032 : 0.015);
    }

    for (const fn of this.featureAnimators) {
      fn(t, dt);
    }

    if (this.ambientParticles && this.ambientBase) {
      const motion = this.currentBg.particleMotion;
      if (motion === 'orbit' || motion === 'swirl') {
        this.ambientParticles.rotation.y = t * (motion === 'swirl' ? 0.08 : 0.038);
      } else {
        this.ambientParticles.rotation.y = t * 0.015;
        const pos = this.ambientParticles.geometry.getAttribute('position');
        const riseSpeed = motion === 'embers_rise' ? 1.55 : 0.55;
        for (let i = 0; i < pos.count; i++) {
          const bx = this.ambientBase[i * 3];
          const by = this.ambientBase[i * 3 + 1];
          const bz = this.ambientBase[i * 3 + 2];
          const ny = 0.5 + ((by + t * riseSpeed) % 8.5);
          const sway = Math.sin(t * 1.4 + i) * 0.25;
          pos.setXYZ(i, bx + sway, ny, bz + Math.cos(t * 1.2 + i) * 0.25);
        }
        pos.needsUpdate = true;
      }
    }
  }
}
