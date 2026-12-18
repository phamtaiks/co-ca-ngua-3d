/**
 * Danh mục Vật Phẩm Cửa Hàng (chỉ làm đẹp 3D & tiện ích, không Pay-to-Win)
 */

export const SHOP_CATEGORIES = [
  { id: 'dice', label: '🎲 Xúc Xắc 3D' },
  { id: 'trail', label: '✨ Vệt Chạy 3D' },
  { id: 'consumable', label: '❄️ Tiện Ích' },
];

export const SHOP_ITEMS = [
  // ================= XÚC XẮC 3D =================
  {
    key: 'classic',
    category: 'dice',
    name: 'Ngà Voi Cổ Điển',
    description: 'Bộ xúc xắc chuẩn Tứ Giới mặt ngà viền vàng đồng sang trọng.',
    price: 0,
    isDefault: true,
    icon: '🎲',
    previewGradient: 'linear-gradient(135deg, #f8fafc, #cbd5e1)',
    accentHex: '#d4a853',
    visual: {
      bgInner: '#ffffff',
      bgMid: '#f1f5f9',
      bgOuter: '#cbd5e1',
      border: '#d4a853',
      pipRed: ['#f87171', '#dc2626', '#7f1d1d'],
      pipDark: ['#334155', '#0f172a', '#020617'],
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.22,
      metalness: 0.14,
    },
  },
  {
    key: 'ice',
    category: 'dice',
    name: 'Băng Tinh Tuyệt Đỉnh',
    description: 'Xúc xắc tinh thể băng xanh trong suốt, tỏa ánh sáng hàn khí dịu nhẹ.',
    price: 150,
    isDefault: false,
    icon: '🧊',
    previewGradient: 'linear-gradient(135deg, #e0f2fe, #38bdf8, #0284c7)',
    accentHex: '#38bdf8',
    visual: {
      bgInner: '#f0f9ff',
      bgMid: '#bae6fd',
      bgOuter: '#0284c7',
      border: '#7dd3fc',
      pipRed: ['#67e8f9', '#06b6d4', '#164e63'],
      pipDark: ['#0369a1', '#0c4a6e', '#082f49'],
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.28,
      roughness: 0.12,
      metalness: 0.25,
    },
  },
  {
    key: 'lava',
    category: 'dice',
    name: 'Dung Nham Hỏa Ngục',
    description: 'Đá đen obsidian nứt rực lửa dung nham, chấm số phát sáng đỏ cam.',
    price: 250,
    isDefault: false,
    icon: '🌋',
    previewGradient: 'linear-gradient(135deg, #450a0a, #dc2626, #f97316)',
    accentHex: '#f97316',
    visual: {
      bgInner: '#292524',
      bgMid: '#1c1917',
      bgOuter: '#0c0a09',
      border: '#f97316',
      pipRed: ['#fef08a', '#fb923c', '#ea580c'],
      pipDark: ['#fca5a5', '#ef4444', '#991b1b'],
      emissive: 0xea580c,
      emissiveIntensity: 0.42,
      roughness: 0.35,
      metalness: 0.32,
    },
  },
  {
    key: 'gold',
    category: 'dice',
    name: 'Vàng Ròng Hoàng Kim',
    description: 'Đúc từ kim loại vàng ròng nguyên khối ánh kim lấp lánh quyền quý.',
    price: 400,
    isDefault: false,
    icon: '🏆',
    previewGradient: 'linear-gradient(135deg, #fef08a, #eab308, #854d0e)',
    accentHex: '#facc15',
    visual: {
      bgInner: '#fef9c3',
      bgMid: '#facc15',
      bgOuter: '#a16207',
      border: '#fffbeb',
      pipRed: ['#ef4444', '#b91c1c', '#450a0a'],
      pipDark: ['#422006', '#1c1917', '#000000'],
      emissive: 0xca8a04,
      emissiveIntensity: 0.3,
      roughness: 0.16,
      metalness: 0.85,
    },
  },
  {
    key: 'cosmic',
    category: 'dice',
    name: 'Tinh Vân Neon',
    description: 'Xúc xắc không gian sâu thẳm phát quang tím hồng rực rỡ giữa đấu trường.',
    price: 600,
    isDefault: false,
    icon: '🌌',
    previewGradient: 'linear-gradient(135deg, #3b0764, #a855f7, #ec4899)',
    accentHex: '#e879f9',
    visual: {
      bgInner: '#3b0764',
      bgMid: '#1e1b4b',
      bgOuter: '#09090b',
      border: '#e879f9',
      pipRed: ['#f5d0fe', '#e879f9', '#a21caf'],
      pipDark: ['#a5f3fc', '#38bdf8', '#0284c7'],
      emissive: 0xa855f7,
      emissiveIntensity: 0.55,
      roughness: 0.18,
      metalness: 0.5,
    },
  },

  // ================= VỆT CHẠY 3D =================
  {
    key: 'none',
    category: 'trail',
    name: 'Mặc Định',
    description: 'Di chuyển thanh thoát không kèm vệt hạt phía sau quân cờ.',
    price: 0,
    isDefault: true,
    icon: '⚪',
    previewGradient: 'linear-gradient(135deg, #334155, #1e293b)',
    accentHex: '#94a3b8',
    visual: null,
  },
  {
    key: 'spark',
    category: 'trail',
    name: 'Tia Lửa Rực Cháy',
    description: 'Mỗi bước nhảy của chiến mã để lại chùm tia lửa vàng-cam rực rỡ.',
    price: 200,
    isDefault: false,
    icon: '🔥',
    previewGradient: 'linear-gradient(135deg, #fef08a, #f97316, #dc2626)',
    accentHex: '#f97316',
    visual: {
      colors: [0xfef08a, 0xf97316, 0xef4444],
      size: 0.11,
      spread: 0.24,
      riseSpeed: 0.85,
      lifetime: 0.48,
      baseCount: 4,
    },
  },
  {
    key: 'jade',
    category: 'trail',
    name: 'Linh Khí Ngọc',
    description: 'Làn linh khí xanh ngọc tu tiên bồng bềnh theo từng nhịp bước.',
    price: 300,
    isDefault: false,
    icon: '💠',
    previewGradient: 'linear-gradient(135deg, #a7f3d0, #10b981, #06b6d4)',
    accentHex: '#34d399',
    visual: {
      colors: [0xa7f3d0, 0x34d399, 0x22d3ee],
      size: 0.12,
      spread: 0.28,
      riseSpeed: 0.65,
      lifetime: 0.56,
      baseCount: 4,
    },
  },
  {
    key: 'galaxy',
    category: 'trail',
    name: 'Dải Ngân Hà',
    description: 'Bụi sao tím-hồng-vàng tinh vân lấp lánh như bước đi giữa vũ trụ.',
    price: 500,
    isDefault: false,
    icon: '🌠',
    previewGradient: 'linear-gradient(135deg, #c084fc, #f472b6, #fde047)',
    accentHex: '#c084fc',
    visual: {
      colors: [0xc084fc, 0xf472b6, 0x38bdf8, 0xfde047],
      size: 0.13,
      spread: 0.32,
      riseSpeed: 0.55,
      lifetime: 0.64,
      baseCount: 5,
    },
  },

  // ================= TIỆN ÍCH =================
  {
    key: 'streak_freeze',
    category: 'consumable',
    name: 'Thẻ Bảo Vệ Chuỗi ❄️',
    description:
      'Tự động tiêu hao 1 thẻ để giữ nguyên Chuỗi Lửa 🔥 nếu bạn và bạn bè lỡ quên tương tác đúng 1 ngày (GMT+7).',
    price: 120,
    isDefault: false,
    icon: '❄️',
    previewGradient: 'linear-gradient(135deg, #bae6fd, #0ea5e9, #1d4ed8)',
    accentHex: '#38bdf8',
    visual: null,
  },
];

export const SHOP_ITEM_MAP = Object.fromEntries(SHOP_ITEMS.map((item) => [item.key, item]));

export function getShopItem(itemKey) {
  return SHOP_ITEM_MAP[itemKey] || null;
}

export function getShopItemsByCategory(category) {
  return SHOP_ITEMS.filter((item) => item.category === category);
}

export function getDiceSkinConfig(key = 'classic') {
  const item = SHOP_ITEM_MAP[key];
  if (item && item.category === 'dice') return item;
  return SHOP_ITEM_MAP.classic;
}

export function getTrailConfig(key = 'none') {
  const item = SHOP_ITEM_MAP[key];
  if (item && item.category === 'trail') return item;
  return SHOP_ITEM_MAP.none;
}
