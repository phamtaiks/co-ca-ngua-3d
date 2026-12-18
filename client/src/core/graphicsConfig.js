export const GRAPHICS_PRESETS = {
  low: {
    id: 'low',
    label: 'Thấp',
    maxPixelRatio: 1.0,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    envMapIntensity: 0.35,
    enableBloom: false,
    enableParticles: false,
    particleCount: 0,
    envParticleFactor: 0.2,
    particleScale: 0.35,
    envAnimSpeed: 0.45,
    enableZoneLights: false,
    starCount: 160,
    toneMappingExposure: 0.85,
  },
  medium: {
    id: 'medium',
    label: 'Trung bình',
    maxPixelRatio: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    envMapIntensity: 0.4,
    enableBloom: true,
    enableParticles: true,
    particleCount: 45,
    envParticleFactor: 0.65,
    particleScale: 0.7,
    envAnimSpeed: 0.85,
    enableZoneLights: true,
    starCount: 380,
    toneMappingExposure: 0.88,
  },
  high: {
    id: 'high',
    label: 'Cao',
    maxPixelRatio: 2.0,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    envMapIntensity: 0.45,
    enableBloom: true,
    enableParticles: true,
    particleCount: 110,
    envParticleFactor: 1.0,
    particleScale: 1.0,
    envAnimSpeed: 1.0,
    enableZoneLights: true,
    starCount: 720,
    toneMappingExposure: 0.9,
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

export function getDefaultGraphicsLevel() {
  try {
    const saved = window.localStorage?.getItem(STORAGE_KEY);
    if (saved && GRAPHICS_PRESETS[saved]) {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return isMobileDevice() ? 'low' : 'medium';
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
