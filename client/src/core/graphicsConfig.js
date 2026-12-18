export const GRAPHICS_PRESETS = {
  low: {
    id: 'low',
    label: 'Thấp',
    maxPixelRatio: 1.0,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    envMapIntensity: 0.5,
    enableParticles: false,
    particleCount: 0,
    toneMappingExposure: 1.05,
  },
  medium: {
    id: 'medium',
    label: 'Trung bình',
    maxPixelRatio: 1.5,
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    envMapIntensity: 0.8,
    enableParticles: true,
    particleCount: 45,
    toneMappingExposure: 1.1,
  },
  high: {
    id: 'high',
    label: 'Cao',
    maxPixelRatio: 2.0,
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    envMapIntensity: 1.05,
    enableParticles: true,
    particleCount: 110,
    toneMappingExposure: 1.15,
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
