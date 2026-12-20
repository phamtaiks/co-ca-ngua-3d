export const GRAPHICS_PRESETS = {
  low: {
    id: 'low',
    label: 'Thấp',
    maxPixelRatio: 1.0,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    enableEnvMap: false,
    envMapIntensity: 0,
    enableBloom: false,
    enableParticles: false,
    enableSpiritParticles: false,
    spiritParticleCount: 0,
    particleCount: 0,
    envParticleFactor: 0.15,
    particleScale: 0.3,
    maxConcurrentVfx: 4,
    envAnimSpeed: 0.45,
    enableZoneLights: false,
    starCount: 160,
    toneMappingExposure: 1.08,
  },
  medium: {
    id: 'medium',
    label: 'Trung bình',
    maxPixelRatio: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    enableEnvMap: true,
    envMapIntensity: 0.68,
    enableBloom: true,
    enableParticles: true,
    enableSpiritParticles: false,
    spiritParticleCount: 0,
    particleCount: 45,
    envParticleFactor: 0.65,
    particleScale: 0.7,
    maxConcurrentVfx: 8,
    envAnimSpeed: 0.85,
    enableZoneLights: true,
    starCount: 380,
    toneMappingExposure: 1.15,
  },
  high: {
    id: 'high',
    label: 'Cao',
    maxPixelRatio: 2.0,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    enableEnvMap: true,
    envMapIntensity: 0.85,
    enableBloom: true,
    enableParticles: true,
    enableSpiritParticles: true,
    spiritParticleCount: 54,
    particleCount: 110,
    envParticleFactor: 1.0,
    particleScale: 1.0,
    maxConcurrentVfx: 14,
    envAnimSpeed: 1.0,
    enableZoneLights: true,
    starCount: 720,
    toneMappingExposure: 1.18,
  },
};

const STORAGE_KEY = 'ccn3d_graphics_level';

export function isMobileDevice() {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const mobileRegex = /Android|iPhone|iPad|iPod|Opera Mini|IEMobile|WPDesktop|Mobile/i;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return mobileRegex.test(ua) || (coarsePointer && window.innerWidth <= 900);
}

export function isLowEndDevice() {
  if (typeof navigator === 'undefined') return false;
  const cores = Number(navigator.hardwareConcurrency) || 4;
  const mem = Number(navigator.deviceMemory) || 4;
  if (cores <= 4 && mem <= 4) return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      if (/SwiftShader|Software|llvmpipe|Mali-4|Adreno \(TM\) 3|Adreno \(TM\) 4|Intel\(R\) HD Graphics/i.test(renderer)) {
        return true;
      }
    }
  } catch {}
  return false;
}

export function getDefaultGraphicsLevel() {
  try {
    const saved = window.localStorage?.getItem(STORAGE_KEY);
    if (saved && GRAPHICS_PRESETS[saved]) {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  if (isLowEndDevice()) return 'low';
  return isMobileDevice() ? 'medium' : 'medium';
}

export function saveGraphicsLevel(level) {
  if (!GRAPHICS_PRESETS[level]) return;
  try {
    window.localStorage?.setItem(STORAGE_KEY, level);
  } catch {
    // Ignore storage access errors
  }
}

export function getGraphicsPreset(level) {
  return GRAPHICS_PRESETS[level] || GRAPHICS_PRESETS.medium;
}
