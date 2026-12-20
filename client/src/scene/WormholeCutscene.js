import * as THREE from 'three';
import { WORMHOLE_IMAGE } from '../../../shared/multiverse.js';
import { audioManager } from '../core/audioManager.js';

function createStarStreakTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(220,245,255,0.85)');
  g.addColorStop(0.65, 'rgba(120,200,255,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Hoạt cảnh 3D Xuyên Không toàn màn hình (~3.0 giây, có nút "Bỏ qua" sau 1s):
 * - Kết hợp ảnh `/realms/wormhole.png` xoay & zoom sâu vào tâm
 * - ~320 tia sao 3D lao tốc độ ánh sáng + 5 vòng năng lượng đồng tâm màu chủ đạo Giới đích
 * - Rung nhẹ, chớp sáng chuyển cảnh mượt và dispose() sạch hoàn toàn WebGL sau khi kết thúc.
 */
export class WormholeCutscene {
  constructor() {
    this.isPlaying = false;
    this.activeCleanup = null;
  }

  /**
   * @param {object} opts
   * @param {string} opts.title - Ví dụ: "TU TIÊN GIỚI" hoặc "ĐẤU TRƯỜNG CỜ CÁ NGỰA 3D"
   * @param {string} opts.era - Ví dụ: "Quá Khứ Thượng Cổ"
   * @param {string} opts.colorHex - Màu chủ đạo của Giới đích
   * @param {number} opts.colorInt - Màu Three.js hex int
   * @param {number} [opts.particleScale=1] - Tỉ lệ hạt theo mức đồ họa
   * @param {function} [opts.onMidFlash] - Gọi lúc chớp sáng đỉnh (~2.55s) để đổi màn hình phía sau
   * @param {function} [opts.onComplete] - Gọi khi hoạt cảnh khép lại hoàn toàn
   */
  play({
    title = 'ĐA VŨ TRỤ',
    era = 'Lỗ Giun Thời Không',
    colorHex = '#38bdf8',
    colorInt = 0x38bdf8,
    particleScale = 1,
    onMidFlash = null,
    onComplete = null,
  } = {}) {
    if (this.isPlaying && this.activeCleanup) {
      this.activeCleanup(false);
    }

    this.isPlaying = true;
    audioManager.play('wormhole_warp');

    const root = document.createElement('div');
    root.id = 'wormhole-cutscene-overlay';
    root.className = 'wormhole-cutscene-overlay';
    root.style.setProperty('--wh-color', colorHex);

    root.innerHTML = `
      <div class="wh-bg-vortex" style="background-image:url('${WORMHOLE_IMAGE}');"></div>
      <div class="wh-canvas-wrap"></div>
      <div class="wh-vignette"></div>
      <div class="wh-caption-box">
        <div class="wh-caption-sub">🌀 ĐANG XUYÊN KHÔNG TỚI</div>
        <div class="wh-caption-title">${title}</div>
        <div class="wh-caption-era">${era}</div>
      </div>
      <div class="wh-flash-layer"></div>
      <button type="button" class="wh-skip-btn hidden">Bỏ qua ⏭</button>
    `;

    document.body.appendChild(root);

    const canvasWrap = root.querySelector('.wh-canvas-wrap');
    const vortexEl = root.querySelector('.wh-bg-vortex');
    const flashEl = root.querySelector('.wh-flash-layer');
    const skipBtn = root.querySelector('.wh-skip-btn');

    // Dựng scene Three.js tạm thời (sẽ dispose sạch khi xong)
    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 720;
    let renderer = null;
    let scene = null;
    let camera = null;
    let starGeo = null;
    let starMat = null;
    let starTex = null;
    let ringGeo = null;
    const ringMats = [];
    const rings = [];
    let starPositions = null;
    let starSpeeds = null;
    let starCount = Math.round(320 * Math.max(0.55, Math.min(1.15, particleScale || 1)));

    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'high-performance' });
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height);
      canvasWrap.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(72, width / Math.max(1, height), 0.1, 120);
      camera.position.set(0, 0, 8);

      // 1. ~250–350 tia sao lao vút tốc độ ánh sáng qua camera
      starTex = createStarStreakTexture();
      starPositions = new Float32Array(starCount * 3);
      starSpeeds = new Float32Array(starCount);
      const starColors = new Float32Array(starCount * 3);
      const cTarget = new THREE.Color(colorInt);
      const cWhite = new THREE.Color(0xffffff);

      for (let i = 0; i < starCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 1.2 + Math.random() * 14;
        starPositions[i * 3] = Math.cos(angle) * radius;
        starPositions[i * 3 + 1] = Math.sin(angle) * radius;
        starPositions[i * 3 + 2] = -Math.random() * 90;
        starSpeeds[i] = 28 + Math.random() * 44;

        const mix = Math.random() < 0.55 ? cTarget : cWhite;
        starColors[i * 3] = mix.r;
        starColors[i * 3 + 1] = mix.g;
        starColors[i * 3 + 2] = mix.b;
      }

      starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
      starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
      starMat = new THREE.PointsMaterial({
        size: 0.55,
        map: starTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      scene.add(new THREE.Points(starGeo, starMat));

      // 2. 5 vòng năng lượng đồng tâm phát sáng theo màu chủ đạo Giới đích
      ringGeo = new THREE.TorusGeometry(3.4, 0.09, 12, 48);
      for (let i = 0; i < 5; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? colorInt : 0xfef08a,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        ringMats.push(mat);
        const mesh = new THREE.Mesh(ringGeo, mat);
        mesh.position.z = -12 - i * 14;
        mesh.rotation.z = (i * Math.PI) / 5;
        rings.push(mesh);
        scene.add(mesh);
      }
    } catch (err) {
      console.warn('[WormholeCutscene] WebGL fallback to CSS-only:', err?.message);
    }

    const TOTAL_MS = 3000;
    const FLASH_PEAK_MS = 2520;
    const startMs = performance.now();
    let lastMs = startMs;
    let rafId = null;
    let midFlashFired = false;

    const skipShowTimer = setTimeout(() => {
      skipBtn.classList.remove('hidden');
    }, 1000);

    const finish = (fireCallbacks = true) => {
      if (!this.isPlaying) return;
      this.isPlaying = false;
      this.activeCleanup = null;
      clearTimeout(skipShowTimer);
      if (rafId) cancelAnimationFrame(rafId);

      if (fireCallbacks && !midFlashFired) {
        midFlashFired = true;
        try {
          onMidFlash?.();
        } catch {}
      }

      // Giải phóng sạch toàn bộ tài nguyên WebGL tạm
      try {
        starGeo?.dispose();
        starMat?.dispose();
        starTex?.dispose();
        ringGeo?.dispose();
        for (const m of ringMats) m.dispose();
        renderer?.dispose();
      } catch {}

      root.remove();
      if (fireCallbacks) {
        try {
          onComplete?.();
        } catch {}
      }
    };

    this.activeCleanup = finish;
    skipBtn.addEventListener('click', () => finish(true));

    const tick = (nowMs) => {
      if (!this.isPlaying) return;
      const elapsed = nowMs - startMs;
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const t = Math.min(1, elapsed / TOTAL_MS);
      const speedMult = 1 + t * t * 3.2;

      // Xoay & zoom sâu dần lớp ảnh wormhole.png + rung nhẹ lúc cao trào
      const rotDeg = elapsed * 0.048 * (1 + t * 0.8);
      const scale = 1.05 + t * 1.15;
      const shakeAmp = t > 0.45 && t < 0.88 ? (t - 0.45) * 9 : 0;
      const sx = shakeAmp ? (Math.random() - 0.5) * shakeAmp : 0;
      const sy = shakeAmp ? (Math.random() - 0.5) * shakeAmp : 0;
      vortexEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(${scale.toFixed(
        3
      )}) rotate(${rotDeg.toFixed(1)}deg)`;

      // Cập nhật sao 3D & 5 vòng năng lượng
      if (renderer && scene && camera && starPositions) {
        for (let i = 0; i < starCount; i++) {
          let z = starPositions[i * 3 + 2] + starSpeeds[i] * speedMult * dt;
          if (z > 10) {
            z = -85 - Math.random() * 15;
          }
          starPositions[i * 3 + 2] = z;
        }
        starGeo.attributes.position.needsUpdate = true;

        rings.forEach((ring, idx) => {
          ring.position.z += 30 * speedMult * dt;
          ring.rotation.z += (idx % 2 === 0 ? 1.8 : -2.1) * dt;
          const pulse = 0.85 + Math.sin(elapsed * 0.012 + idx) * 0.22;
          ring.scale.set(pulse, pulse, 1);
          if (ring.position.z > 9) {
            ring.position.z = -62;
          }
        });

        camera.fov = 72 + t * 28;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      }

      // Chớp sáng chuyển cảnh mượt vào Giới đích
      if (elapsed >= FLASH_PEAK_MS - 320) {
        if (elapsed < FLASH_PEAK_MS) {
          const p = (elapsed - (FLASH_PEAK_MS - 320)) / 320;
          flashEl.style.opacity = Math.min(1, p).toFixed(3);
        } else {
          if (!midFlashFired) {
            midFlashFired = true;
            try {
              onMidFlash?.();
            } catch {}
          }
          const outP = (elapsed - FLASH_PEAK_MS) / (TOTAL_MS - FLASH_PEAK_MS);
          flashEl.style.opacity = Math.max(0, 1 - outP).toFixed(3);
          root.style.opacity = Math.max(0, 1 - outP * 1.15).toFixed(3);
        }
      }

      if (elapsed >= TOTAL_MS) {
        finish(true);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  }
}
