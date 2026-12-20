/**
 * Cấu hình Đa Vũ Trụ (Multiverse Hub) & Lỗ Giun Thời Không 4 Mốc Giờ/Ngày (GMT+7).
 */

export const WORMHOLE_IMAGE = '/realms/wormhole.png';

export const WORMHOLE_OPEN_MINUTES = 30;
export const WORMHOLE_WARNING_MINUTES = 5;
export const PERSONAL_WORMHOLE_COST = 10; // 10 Mảnh Thời Không
export const PERSONAL_WORMHOLE_MINUTES = 10; // 10 phút mở cổng cá nhân
export const HARVEST_COOLDOWN_SECONDS = 60; // Hồi chiêu 60s mỗi lần thu thập/thám hiểm

// Liên thông Cờ Cá Ngựa 3D -> Mảnh Thời Không theo thứ hạng kết thúc trận
export const MATCH_SHARD_REWARDS = {
  1: 5,
  2: 3,
  3: 2,
  4: 1,
};

export const FACTION_BUFF_BONUS_PCT = 15; // +15% sản lượng tài nguyên Giới tương ứng phe thắng
export const FACTION_BUFF_HOURS = 2; // Hiệu lực 2 giờ

// 4 Mốc Giờ cố định mỗi ngày theo múi giờ GMT+7
export const WORMHOLE_SLOTS = [
  { id: 1, label: 'Mốc 1 (08:00 – 10:00)', startHour: 8, endHour: 10 },
  { id: 2, label: 'Mốc 2 (12:00 – 14:00)', startHour: 12, endHour: 14 },
  { id: 3, label: 'Mốc 3 (17:00 – 19:00)', startHour: 17, endHour: 19 },
  { id: 4, label: 'Mốc 4 (20:00 – 22:00)', startHour: 20, endHour: 22 },
];

export const REALMS = {
  tutien: {
    id: 'tutien',
    name: 'Tu Tiên Giới',
    shortName: 'Tu Tiên',
    era: 'Quá Khứ Thượng Cổ',
    genre: 'Thẻ Bài Đấu Tướng / Tiền đề MOBA',
    icon: '⚔️',
    image: '/realms/realm_tutien.png',
    colorHex: '#2dd4bf',
    colorInt: 0x2dd4bf,
    glowRgba: 'rgba(45, 212, 191, 0.45)',
    currencyColumn: 'spirit_stones',
    currencyKey: 'spiritStones',
    currencyName: 'Linh Thạch',
    currencyIcon: '💎',
    harvestRange: [18, 32],
    actionLabel: '⚔️ Tụ Linh Đấu Đài',
    actionDesc: 'Hấp thụ linh khí thượng cổ quanh Đấu Đài để ngưng tụ Linh Thạch tinh khiết.',
    particleTheme: 'jade',
    roadmapTitle: 'Đấu Tướng Thẻ Bài & Tiền Đề MOBA (Giai đoạn 15)',
    roadmapBullets: [
      'Chiêu mộ Kiếm Tu, Đan Sư & Thần Thú bằng Linh Thạch 💎.',
      'Đấu trường 3v3 theo lượt & nâng cảnh giới Trúc Cơ → Kim Đan → Đại Thừa.',
      'Kỹ năng Tứ Giới liên thông trực tiếp từ Cấp Giới Cờ Cá Ngựa.',
    ],
  },
  robot: {
    id: 'robot',
    name: 'Robot Giới',
    shortName: 'Robot',
    era: 'Tương Lai Cận Đại',
    genre: 'Chế Tạo Mecha & Chiến Tranh Thế Giới',
    icon: '🤖',
    image: '/realms/realm_robot.png',
    colorHex: '#38bdf8',
    colorInt: 0x38bdf8,
    glowRgba: 'rgba(56, 189, 248, 0.45)',
    currencyColumn: 'energy_cores',
    currencyKey: 'energyCores',
    currencyName: 'Lõi Năng Lượng',
    currencyIcon: '⚡',
    harvestRange: [18, 32],
    actionLabel: '🤖 Quét Công Nghệ Chiến Cơ',
    actionDesc: 'Đột nhập trạm truyền tải Neo-Core để trích xuất Lõi Năng Lượng cao áp.',
    particleTheme: 'cyan',
    roadmapTitle: 'Xưởng Chế Tạo Mecha & Bản Đồ Chiến Tranh (Giai đoạn 16)',
    roadmapBullets: [
      'Lắp ráp khung giáp Titan, pháo Plasma & lõi phản ứng bằng Lõi Năng Lượng ⚡.',
      'Chiến tranh liên minh chiếm cứ điểm tài nguyên trên bản đồ toàn cầu.',
      'Nâng cấp module AI hỗ trợ chiến đấu tự động.',
    ],
  },
  suthi: {
    id: 'suthi',
    name: 'Sử Thi Giới',
    shortName: 'Sử Thi',
    era: 'Quá Khứ Hỏa Ngục',
    genre: 'Hợp Lực Săn World Boss Ma Vương',
    icon: '🔥',
    image: '/realms/realm_suthi.png',
    colorHex: '#f97316',
    colorInt: 0xf97316,
    glowRgba: 'rgba(249, 115, 22, 0.45)',
    currencyColumn: 'lava_souls',
    currencyKey: 'lavaSouls',
    currencyName: 'Hồn Dung Nham',
    currencyIcon: '🔥',
    harvestRange: [18, 32],
    actionLabel: '🔥 Khiêu Chiến Ma Vương',
    actionDesc: 'Đột kích tiền đồn Hỏa Ngục, chặt đứt mạch dung nham để đoạt Hồn Dung Nham.',
    particleTheme: 'ember',
    roadmapTitle: 'Săn World Boss Ma Vương Toàn Server (Giai đoạn 17)',
    roadmapBullets: [
      'Hợp lực toàn server công kích Ma Vương Hỏa Ngục máu hàng triệu HP.',
      'Xếp hạng sát thương theo đợt Lỗ Giun — chia kho báu Hồn Dung Nham 🔥 & Vàng.',
      'Rèn vũ khí Thần Binh Hỏa Ngục mở khóa hiệu ứng 3D độc quyền.',
    ],
  },
  vutru: {
    id: 'vutru',
    name: 'Vũ Trụ Giới',
    shortName: 'Vũ Trụ',
    era: 'Tương Lai Viễn Cổ',
    genre: 'Thám Hiểm Hố Đen & Cướp Tài Nguyên',
    icon: '🌌',
    image: '/realms/realm_vutru.png',
    colorHex: '#a855f7',
    colorInt: 0xa855f7,
    glowRgba: 'rgba(168, 85, 247, 0.45)',
    currencyColumn: 'void_crystals',
    currencyKey: 'voidCrystals',
    currencyName: 'Tinh Thể Hố Đen',
    currencyIcon: '🌌',
    harvestRange: [18, 32],
    actionLabel: '🚀 Quét Vành Đai Hố Đen',
    actionDesc: 'Điều khiển tàu trinh sát lướt qua chân trời sự kiện thu gom Tinh Thể Hố Đen.',
    particleTheme: 'void',
    roadmapTitle: 'Thám Hiểm Hố Đen Extraction (Giai đoạn 18)',
    roadmapBullets: [
      'Lặn sâu vào tầng dị thường không gian — càng sâu càng nhiều Tinh Thể Hố Đen 🌌.',
      'Quyết định rút lui an toàn hay mạo hiểm đụng độ người chơi khác để cướp chiến lợi phẩm.',
      'Tinh luyện Di Vật Vũ Trụ tăng tốc thu hoạch toàn Đa Vũ Trụ.',
    ],
  },
};

export const REALM_IDS = Object.keys(REALMS);
export const REALM_LIST = Object.values(REALMS);

export function getRealmById(id) {
  return REALMS[id] || null;
}

export function createDefaultMultiverseProfile() {
  return {
    timeShards: 5,
    spiritStones: 0,
    energyCores: 0,
    lavaSouls: 0,
    voidCrystals: 0,
    activeBuffFaction: null,
    activeBuffExpiresAt: null,
    personalWormholeRealm: null,
    personalWormholeUntil: null,
    lastHarvestMap: {},
  };
}
