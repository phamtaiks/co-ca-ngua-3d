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
  threshold: 0.85,
  strength: 0.45,
  radius: 0.35,
};

const BG_FILL_TINTS = {
  default_four_realms: { color: 0x38bdf8, intensity: 0.52 },
  moonlit_citadel: { color: 0x93c5fd, intensity: 0.58 },
  celestial_clouds: { color: 0x6ee7b7, intensity: 0.62 },
  inferno_volcano: { color: 0xfb923c, intensity: 0.68 },
  cosmic_nebula: { color: 0xc084fc, intensity: 0.64 },
};

/**
 * Thiết lập hệ thống đèn 3 điểm (Key Light + Fill Light ấm/lạnh theo Background + Rim Light)
 * giúp nổi khối Chiến Mã 3D và phản xạ đẹp trên vật liệu PBR kim loại.
 */
export function createThreePointLighting(scene, preset) {
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.68);
  scene.add(hemiLight);

  // 1. Key Light (Đèn chính chiếu xiên tạo bóng đổ sắc nét)
  const dirLight = new THREE.DirectionalLight(0xfff5e4, 1.95);
  dirLight.position.set(11, 22, 13);
  dirLight.castShadow = Boolean(preset.shadows);
  dirLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 56;
  const d = 13.8;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.bias = -0.00045;
  scene.add(dirLight);

  // 2. Fill Light (Đèn phụ ấm/lạnh tự đổi sắc thái theo Background 3D hiện tại)
  const fillLight = new THREE.DirectionalLight(0x38bdf8, 0.52);
  fillLight.position.set(-14, 11, 10);
  scene.add(fillLight);

  // 3. Rim Light (Đèn viền phía sau tách nổi khối Chiến Mã khỏi nền bàn cờ tối)
  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.85);
  rimLight.position.set(-10, 12, -16);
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
