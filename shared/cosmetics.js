export const COSMETIC_TIERS = [
  {
    id: 'rookie',
    minLevel: 1,
    rankName: 'Tân Binh',
    title: 'Tân Binh Tứ Giới',
    frameName: 'Khung Gỗ Mộc',
    icon: '🪵',
    badgeIcon: '🛡️',
    cssClass: 'frame-rookie',
    accentHex: '#b48a60',
    glowHex: 'rgba(180, 138, 96, 0.35)',
    unlocksBgId: null,
  },
  {
    id: 'bronze',
    minLevel: 10,
    rankName: 'Đồng',
    title: 'Tập Sự Tứ Giới',
    frameName: 'Khung Đồng Chạm Khắc Cổ',
    icon: '🔹',
    badgeIcon: '🥉',
    cssClass: 'frame-bronze',
    accentHex: '#38bdf8',
    glowHex: 'rgba(56, 189, 248, 0.55)',
    unlocksBgId: 'celestial_clouds',
  },
  {
    id: 'silver',
    minLevel: 20,
    rankName: 'Bạc',
    title: 'Cao Thủ Tứ Giới',
    frameName: 'Khung Bạc Phát Sáng',
    icon: '🔥',
    badgeIcon: '🐉',
    cssClass: 'frame-silver',
    accentHex: '#e2e8f0',
    glowHex: 'rgba(248, 113, 113, 0.65)',
    unlocksBgId: 'inferno_volcano',
  },
  {
    id: 'gold',
    minLevel: 30,
    rankName: 'Vàng Kim',
    title: 'Huyền Thoại Tứ Giới',
    frameName: 'Khung Vàng Hoàng Gia',
    icon: '✨',
    badgeIcon: '⚡',
    cssClass: 'frame-gold',
    accentHex: '#facc15',
    glowHex: 'rgba(250, 204, 21, 0.8)',
    unlocksBgId: 'cosmic_nebula',
  },
  {
    id: 'supreme',
    minLevel: 40,
    rankName: 'Chí Tôn',
    title: 'Chí Tôn Tứ Giới',
    frameName: 'Khung Ngọc Chí Tôn',
    icon: '👑',
    badgeIcon: '🌈',
    cssClass: 'frame-supreme',
    accentHex: '#e879f9',
    glowHex: 'rgba(232, 121, 249, 0.88)',
    unlocksBgId: null,
  },
];

export function getCosmeticTierByLevel(level = 1) {
  const lv = Math.max(1, Number(level) || 1);
  let matched = COSMETIC_TIERS[0];
  for (const tier of COSMETIC_TIERS) {
    if (lv >= tier.minLevel) {
      matched = tier;
    }
  }
  return matched;
}

export function getNewlyUnlockedTiers(prevLevel, newLevel) {
  const p = Math.max(1, Number(prevLevel) || 1);
  const n = Math.max(1, Number(newLevel) || 1);
  return COSMETIC_TIERS.filter((tier) => tier.minLevel > p && tier.minLevel <= n);
}
