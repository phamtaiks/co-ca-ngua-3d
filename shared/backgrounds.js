export const BACKGROUNDS = {
  default_four_realms: {
    id: 'default_four_realms',
    name: 'Tứ Giới Nguyên Sơ',
    icon: '🌌',
    unlockLevel: 1,
    description: 'Bầu trời đêm nguyên sơ giao hòa 4 luồng nguyên tố Tứ Giới.',
    previewGradient: 'linear-gradient(135deg, #040712 0%, #10254a 48%, #2e1065 100%)',
    lobbyOverlayBg:
      'radial-gradient(circle at center, rgba(6, 10, 22, 0.45), rgba(4, 7, 16, 0.86))',
    accentHex: '#38bdf8',
    skyColors: ['#040712', '#0b1430', '#131b38', '#070a14'],
    fogColor: 0x060a16,
    fogDensity: 0.011,
    hemiSkyColor: 0xcbd5f5,
    hemiGroundColor: 0x1e293b,
    hemiIntensity: 0.72,
    dirColor: 0xfff6e5,
    dirIntensity: 1.9,
    rimColor: 0x60a5fa,
    rimIntensity: 0.55,
    particleColors: [0x34d399, 0xf97316, 0x38bdf8, 0xe879f9],
    particleMotion: 'orbit',
    skyFeature: 'four_realms',
  },
  moonlit_citadel: {
    id: 'moonlit_citadel',
    name: 'Đêm Trăng Cổ Thành',
    icon: '🌕',
    unlockLevel: 1,
    description: 'Ánh trăng bạc huyền ảo phủ sương xanh trên tường thành cổ kính.',
    previewGradient: 'linear-gradient(135deg, #020617 0%, #1e3a5f 55%, #93c5fd 100%)',
    lobbyOverlayBg:
      'radial-gradient(circle at center, rgba(11, 24, 48, 0.42), rgba(3, 8, 22, 0.86))',
    accentHex: '#93c5fd',
    skyColors: ['#020614', '#0b1c3a', '#1d3a64', '#081120'],
    fogColor: 0x0b182e,
    fogDensity: 0.013,
    hemiSkyColor: 0xdbeafe,
    hemiGroundColor: 0x172554,
    hemiIntensity: 0.82,
    dirColor: 0xdbeafe,
    dirIntensity: 1.75,
    rimColor: 0x93c5fd,
    rimIntensity: 0.75,
    particleColors: [0xe0f2fe, 0x93c5fd, 0xfef08a],
    particleMotion: 'drift_up',
    skyFeature: 'full_moon',
  },
  celestial_clouds: {
    id: 'celestial_clouds',
    name: 'Tiên Cảnh Mây Ngàn',
    icon: '☁️',
    unlockLevel: 10,
    description: 'Biển mây ngọc bích ngập tràn linh khí và ánh ráng vàng tiên giới.',
    previewGradient: 'linear-gradient(135deg, #062a35 0%, #0d9488 55%, #fde68a 100%)',
    lobbyOverlayBg:
      'radial-gradient(circle at center, rgba(9, 44, 56, 0.4), rgba(5, 22, 30, 0.84))',
    accentHex: '#34d399',
    skyColors: ['#062432', '#0f4c5c', '#1c7c7d', '#0b2d36'],
    fogColor: 0x0d3340,
    fogDensity: 0.012,
    hemiSkyColor: 0xa7f3d0,
    hemiGroundColor: 0x134e4a,
    hemiIntensity: 0.92,
    dirColor: 0xfef3c7,
    dirIntensity: 2.05,
    rimColor: 0x34d399,
    rimIntensity: 0.7,
    particleColors: [0x6ee7b7, 0xfde68a, 0xa5f3fc],
    particleMotion: 'drift_up',
    skyFeature: 'celestial_clouds',
  },
  inferno_volcano: {
    id: 'inferno_volcano',
    name: 'Hỏa Ngục Dung Nham',
    icon: '🌋',
    unlockLevel: 20,
    description: 'Bầu trời rực lửa dung nham cùng tro tàn và tia lửa bốc cao ngút trời.',
    previewGradient: 'linear-gradient(135deg, #180305 0%, #7f1d1d 55%, #f97316 100%)',
    lobbyOverlayBg:
      'radial-gradient(circle at center, rgba(48, 9, 10, 0.44), rgba(16, 3, 5, 0.88))',
    accentHex: '#f97316',
    skyColors: ['#140305', '#3b080a', '#7c1d12', '#1a0505'],
    fogColor: 0x200708,
    fogDensity: 0.013,
    hemiSkyColor: 0xfdba74,
    hemiGroundColor: 0x450a0a,
    hemiIntensity: 0.78,
    dirColor: 0xffedd5,
    dirIntensity: 1.95,
    rimColor: 0xf97316,
    rimIntensity: 0.95,
    particleColors: [0xf97316, 0xef4444, 0xfde047],
    particleMotion: 'embers_rise',
    skyFeature: 'inferno_sun',
  },
  cosmic_nebula: {
    id: 'cosmic_nebula',
    name: 'Tinh Vân Hắc Động',
    icon: '🪐',
    unlockLevel: 30,
    description: 'Không gian tinh vân tím rực rỡ xoay quanh hố đen và tinh cầu xa xăm.',
    previewGradient: 'linear-gradient(135deg, #060212 0%, #581c87 52%, #ec4899 100%)',
    lobbyOverlayBg:
      'radial-gradient(circle at center, rgba(36, 8, 69, 0.44), rgba(6, 2, 18, 0.88))',
    accentHex: '#e879f9',
    skyColors: ['#050110', '#1f073d', '#4c116a', '#0c041e'],
    fogColor: 0x0e0422,
    fogDensity: 0.01,
    hemiSkyColor: 0xf0abfc,
    hemiGroundColor: 0x2e1065,
    hemiIntensity: 0.85,
    dirColor: 0xf5d0fe,
    dirIntensity: 1.85,
    rimColor: 0xe879f9,
    rimIntensity: 0.95,
    particleColors: [0xe879f9, 0xf472b6, 0x38bdf8, 0xc084fc],
    particleMotion: 'swirl',
    skyFeature: 'cosmic_rings',
  },
};

export const BACKGROUND_LIST = Object.values(BACKGROUNDS);
export const DEFAULT_BACKGROUND_ID = 'default_four_realms';

export function getBackgroundById(id) {
  return BACKGROUNDS[id] || BACKGROUNDS[DEFAULT_BACKGROUND_ID];
}

export function isBackgroundUnlocked(bgId, level = 1) {
  const bg = BACKGROUNDS[bgId];
  if (!bg) return false;
  return (level || 1) >= bg.unlockLevel;
}

export function getExpForNextLevel(level = 1) {
  const lv = Math.max(1, Number(level) || 1);
  return 100 + (lv - 1) * 50;
}
