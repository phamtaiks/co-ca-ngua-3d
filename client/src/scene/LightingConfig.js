import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Cấu hình Bloom nhẹ có kiểm soát: chỉ phát sáng các chi tiết năng lượng (emissiveIntensity > 1)
 * mà không làm lóa mặt bàn cờ đá cẩm thạch.
 */
export const BLOOM_CONFIG = {
  threshold: 1.18,
  strength: 0.16,
  radius: 0.2,
};

const BG_FILL_TINTS = {
  default_four_realms: { color: 0x38bdf8, intensity: 0.34 },
  moonlit_citadel: { color: 0x93c5fd, intensity: 0.36 },
  celestial_clouds: { color: 0x6ee7b7, intensity: 0.36 },
  inferno_volcano: { color: 0xfb923c, intensity: 0.4 },
  cosmic_nebula: { color: 0xc084fc, intensity: 0.38 },
};

/**
 * Thiết lập hệ thống đèn 3 điểm cân bằng (không cháy sáng vùng trắng)
 * giúp nổi khối Chiến Mã 3D và giữ rõ từng đường vát PBR.
 */
export function createThreePointLighting(scene, preset) {
  // Ánh sáng cân bằng sâu màu — giữ tương phản cao, tuyệt đối không làm lóa số & ô cờ
  const hemiLight = new THREE.HemisphereLight(0xffe8c2, 0x0f2626, 0.58);
  scene.add(hemiLight);

  // 1. Key Light chính chiếu xiên ấm áp tạo bóng đổ rõ khối
  const dirLight = new THREE.DirectionalLight(0xfff0d4, 1.28);
  dirLight.position.set(11, 22, 13);
  dirLight.castShadow = Boolean(preset.shadows);
  dirLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 56;
  const d = 14.2;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.bias = -0.0004;
  dirLight.shadow.normalBias = 0.02;
  scene.add(dirLight);

  // 2. Fill Light dịu nhẹ không làm bạc màu vùng tối
  const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.22);
  fillLight.position.set(-14, 11, 10);
  scene.add(fillLight);

  // 3. Rim Light vàng đồng phía sau tạo viền sáng sang trọng
  const rimLight = new THREE.DirectionalLight(0xf59e0b, 0.46);
  rimLight.position.set(-10, 13, -16);
  scene.add(rimLight);

  return { hemiLight, dirLight, fillLight, rimLight };
}

export function applyFillTintForBackground(fillLight, bgId) {
  if (!fillLight) return;
  const cfg = BG_FILL_TINTS[bgId] || BG_FILL_TINTS.default_four_realms;
  fillLight.color.setHex(cfg.color);
  fillLight.intensity = cfg.intensity;
}

/**
 * Dựng chuỗi hậu kỳ EffectComposer + RenderPass + UnrealBloomPass + OutputPass.
 */
export function createBloomComposer(renderer, scene, camera, width, height) {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
    BLOOM_CONFIG.strength,
    BLOOM_CONFIG.radius,
    BLOOM_CONFIG.threshold
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  return { composer, bloomPass };
}
