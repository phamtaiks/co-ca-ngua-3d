/**
 * Dữ liệu trọn bộ 16 Tiên Tướng Tu Tiên Giới (8 SR + 8 SSR), Vai Trò MOBA, Ngũ Hành tương khắc (+20% ST)
 * gắn 2 bộ ảnh thẻ bài sprite 4x2 (/realms/tutien_cards_1.png & /realms/tutien_cards_2.png)
 * & công thức tính chỉ số theo Cấp (1-50), Sao (1-5), Cấp Tuyệt Kỹ (1-5) và Lực Chiến.
 */

export const MAX_HERO_LEVEL = 50;
export const MAX_HERO_STARS = 5;
export const MAX_HERO_SKILL_LEVEL = 5;

export const SUMMON_COSTS = {
  1: 50, // 50 Linh Thạch / 1 lượt
  5: 225, // 225 Linh Thạch / 5 lượt (tiết kiệm 10%)
};

export const DUPLICATE_SHARD_YIELD = {
  SR: 15,
  SSR: 25,
};

// Ngũ Hành tương khắc vòng tròn: Kim > Mộc > Thổ > Thủy > Hỏa > Kim (+20% sát thương)
export const ELEMENTS = {
  kim: {
    id: 'kim',
    name: 'Kim',
    icon: '⚔️',
    colorHex: '#facc15',
    counters: 'moc',
  },
  moc: {
    id: 'moc',
    name: 'Mộc',
    icon: '🌿',
    colorHex: '#34d399',
    counters: 'tho',
  },
  tho: {
    id: 'tho',
    name: 'Thổ',
    icon: '⛰️',
    colorHex: '#d97706',
    counters: 'thuy',
  },
  thuy: {
    id: 'thuy',
    name: 'Thủy',
    icon: '💧',
    colorHex: '#38bdf8',
    counters: 'hoa',
  },
  hoa: {
    id: 'hoa',
    name: 'Hỏa',
    icon: '🔥',
    colorHex: '#fb7185',
    counters: 'kim',
  },
};

export function isElementCounter(attackerElement, defenderElement) {
  const el = ELEMENTS[attackerElement];
  return Boolean(el && el.counters === defenderElement);
}

export const TUTIEN_HEROES = {
  // ================= BỘ 1 (/realms/tutien_cards_1.png) — HÀNG 1 (SR) =================
  kiem_tien: {
    id: 'kiem_tien',
    name: 'Lý Thanh Vân',
    title: 'Kiếm Tiên Thanh Vân',
    rarity: 'SR',
    element: 'kim',
    role: 'Sát Thủ',
    icon: '🗡️',
    sheet: '/realms/tutien_cards_1.png',
    col: 0,
    row: 0,
    colorHex: '#2dd4bf',
    cardGradient: 'linear-gradient(145deg, #0d9488 0%, #1e293b 55%, #0f172a 100%)',
    baseStats: { hp: 960, atk: 148, def: 62, spd: 118, crit: 0.22 },
    skill: {
      id: 'van_kiem_quy_tong',
      name: 'Vạn Kiếm Quy Tông',
      type: 'aoe_damage',
      baseMult: 1.28,
      perLevelMult: 0.14,
      desc: 'Gọi vạn thanh linh kiếm gây sát thương lên toàn bộ 3 kẻ địch.',
    },
  },
  dan_su: {
    id: 'dan_su',
    name: 'Bạch Tố Trinh',
    title: 'Thanh Xà Đan Sư',
    rarity: 'SR',
    element: 'moc',
    role: 'Hỗ Trợ',
    icon: '🪷',
    sheet: '/realms/tutien_cards_1.png',
    col: 1,
    row: 0,
    colorHex: '#34d399',
    cardGradient: 'linear-gradient(145deg, #059669 0%, #164e63 55%, #0f172a 100%)',
    baseStats: { hp: 1080, atk: 112, def: 74, spd: 108, crit: 0.12 },
    skill: {
      id: 'hoi_xuan_tien_lo',
      name: 'Hồi Xuân Tiên Lộ',
      type: 'team_heal_buff',
      baseMult: 1.65,
      perLevelMult: 0.18,
      atkBuffPct: 0.2,
      buffTurns: 2,
      desc: 'Hồi máu cho toàn đội theo Công & tăng +20% Công cho đồng minh trong 2 lượt.',
    },
  },
  than_quy: {
    id: 'than_quy',
    name: 'Huyền Vũ Tôn',
    title: 'Bắc Hải Thần Quy',
    rarity: 'SR',
    element: 'thuy',
    role: 'Đỡ Đòn',
    icon: '🛡️',
    sheet: '/realms/tutien_cards_1.png',
    col: 2,
    row: 0,
    colorHex: '#38bdf8',
    cardGradient: 'linear-gradient(145deg, #0284c7 0%, #1e3a8a 55%, #0f172a 100%)',
    baseStats: { hp: 1320, atk: 104, def: 98, spd: 94, crit: 0.1 },
    skill: {
      id: 'bat_quai_kim_chung',
      name: 'Bát Quái Kim Chung',
      type: 'team_shield_reflect',
      baseMult: 0.28,
      perLevelMult: 0.04,
      reflectPct: 0.25,
      desc: 'Tạo Khiên Bát Quái bảo vệ toàn đội & kích hoạt phản đòn 25% sát thương trong 2 lượt.',
    },
  },
  thach_hoang: {
    id: 'thach_hoang',
    name: 'Thạch Hoàng',
    title: 'Bất Động Sơn Vương',
    rarity: 'SR',
    element: 'tho',
    role: 'Đỡ Đòn',
    icon: '🗿',
    sheet: '/realms/tutien_cards_1.png',
    col: 3,
    row: 0,
    colorHex: '#f59e0b',
    cardGradient: 'linear-gradient(145deg, #b45309 0%, #451a03 55%, #0f172a 100%)',
    baseStats: { hp: 1360, atk: 116, def: 102, spd: 88, crit: 0.12 },
    skill: {
      id: 'son_ha_tran_ap',
      name: 'Sơn Hà Trấn Áp',
      type: 'front_smash_def_down',
      baseMult: 1.85,
      perLevelMult: 0.2,
      defDownPct: 0.25,
      desc: 'Nện mạnh vào mục tiêu hàng trước & giảm -25% Thủ địch trong 2 lượt.',
    },
  },

  // ================= BỘ 1 (/realms/tutien_cards_1.png) — HÀNG 2 (SSR) =================
  loi_de: {
    id: 'loi_de',
    name: 'Lôi Chấn Tử',
    title: 'Cửu Thiên Lôi Đế',
    rarity: 'SSR',
    element: 'hoa',
    role: 'Pháp Sư',
    icon: '⚡',
    sheet: '/realms/tutien_cards_1.png',
    col: 0,
    row: 1,
    colorHex: '#facc15',
    cardGradient: 'linear-gradient(145deg, #ca8a04 0%, #7c2d12 55%, #1e1b4b 100%)',
    baseStats: { hp: 1040, atk: 186, def: 70, spd: 122, crit: 0.25 },
    skill: {
      id: 'cuu_thien_than_loi',
      name: 'Cửu Thiên Thần Lôi',
      type: 'single_nuke_stun',
      baseMult: 2.35,
      perLevelMult: 0.24,
      stunTurns: 1,
      desc: 'Giáng Thần Lôi gây sát thương cực lớn lên 1 mục tiêu & Choáng 1 lượt.',
    },
  },
  hoa_phuong: {
    id: 'hoa_phuong',
    name: 'Hỏa Phượng Nương',
    title: 'Xích Diễm Thần Nữ',
    rarity: 'SSR',
    element: 'hoa',
    role: 'Đấu Sĩ',
    icon: '🦅',
    sheet: '/realms/tutien_cards_1.png',
    col: 1,
    row: 1,
    colorHex: '#f97316',
    cardGradient: 'linear-gradient(145deg, #dc2626 0%, #9a3412 55%, #1c1917 100%)',
    baseStats: { hp: 1240, atk: 168, def: 82, spd: 112, crit: 0.22 },
    skill: {
      id: 'phuong_hoang_niet_ban',
      name: 'Phượng Hoàng Niết Bàn',
      type: 'aoe_lifesteal',
      baseMult: 1.42,
      perLevelMult: 0.16,
      lifestealPct: 0.35,
      desc: 'Phóng biển lửa thiêu rụi toàn đội địch & hút 35% sát thương gây ra để hồi máu.',
    },
  },
  bang_tam: {
    id: 'bang_tam',
    name: 'Băng Tâm Tiên Tử',
    title: 'Hàn Băng Thánh Nữ',
    rarity: 'SSR',
    element: 'thuy',
    role: 'Pháp Sư',
    icon: '❄️',
    sheet: '/realms/tutien_cards_1.png',
    col: 2,
    row: 1,
    colorHex: '#7dd3fc',
    cardGradient: 'linear-gradient(145deg, #0ea5e9 0%, #312e81 55%, #0f172a 100%)',
    baseStats: { hp: 1080, atk: 174, def: 76, spd: 120, crit: 0.2 },
    skill: {
      id: 'van_ly_bang_phong',
      name: 'Vạn Lý Băng Phong',
      type: 'aoe_rage_drain',
      baseMult: 1.38,
      perLevelMult: 0.15,
      rageDrain: 30,
      desc: 'Đóng băng toàn đội địch, gây sát thương diện rộng & giảm -30 Nộ của tất cả địch.',
    },
  },
  anh_ma: {
    id: 'anh_ma',
    name: 'Ảnh Ma Tôn',
    title: 'U Minh Kiếm Ma',
    rarity: 'SSR',
    element: 'kim',
    role: 'Sát Thủ',
    icon: '🌑',
    sheet: '/realms/tutien_cards_1.png',
    col: 3,
    row: 1,
    colorHex: '#c084fc',
    cardGradient: 'linear-gradient(145deg, #7e22ce 0%, #3b0764 55%, #09090b 100%)',
    baseStats: { hp: 1020, atk: 192, def: 66, spd: 130, crit: 0.36 },
    skill: {
      id: 'doat_hon_tram',
      name: 'Đoạt Hồn Trảm',
      type: 'execute_lowest',
      baseMult: 2.55,
      perLevelMult: 0.26,
      bonusCrit: 0.35,
      desc: 'Ám sát kẻ địch ít máu nhất với sát thương cực đại & +35% tỷ lệ Bạo Kích.',
    },
  },

  // ================= BỘ 2 (/realms/tutien_cards_2.png) — HÀNG 1 (SR) =================
  moc_thanh_phong: {
    id: 'moc_thanh_phong',
    name: 'Mộc Thanh Phong',
    title: 'Trúc Lâm Độc Kiếm',
    rarity: 'SR',
    element: 'moc',
    role: 'Sát Thủ',
    icon: '🎋',
    sheet: '/realms/tutien_cards_2.png',
    col: 0,
    row: 0,
    colorHex: '#22c55e',
    cardGradient: 'linear-gradient(145deg, #15803d 0%, #064e3b 55%, #0f172a 100%)',
    baseStats: { hp: 950, atk: 152, def: 60, spd: 124, crit: 0.24 },
    skill: {
      id: 'thanh_truc_doc_kiem',
      name: 'Thanh Trúc Độc Kiếm',
      type: 'single_poison',
      baseMult: 1.92,
      perLevelMult: 0.2,
      poisonTurns: 2,
      poisonAtkPct: 0.48,
      desc: 'Đâm xuyên mục tiêu gây sát thương lớn & hạ Độc rút máu mỗi đầu lượt trong 2 lượt.',
    },
  },
  viem_dao_khach: {
    id: 'viem_dao_khach',
    name: 'Viêm Đao Khách',
    title: 'Phần Viêm Cuồng Đao',
    rarity: 'SR',
    element: 'hoa',
    role: 'Đấu Sĩ',
    icon: '🔥',
    sheet: '/realms/tutien_cards_2.png',
    col: 1,
    row: 0,
    colorHex: '#f97316',
    cardGradient: 'linear-gradient(145deg, #c2410c 0%, #7c2d12 55%, #1c1917 100%)',
    baseStats: { hp: 1180, atk: 146, def: 78, spd: 104, crit: 0.18 },
    skill: {
      id: 'liet_hoa_tram',
      name: 'Liệt Hỏa Trảm',
      type: 'front_poison_self_buff',
      baseMult: 1.98,
      perLevelMult: 0.21,
      poisonTurns: 2,
      poisonAtkPct: 0.42,
      atkBuffPct: 0.25,
      buffTurns: 2,
      desc: 'Chém liệt hỏa đốt cháy mục tiêu 2 lượt & tự tăng +25% Công bản thân trong 2 lượt.',
    },
  },
  nguyet_cam_tien: {
    id: 'nguyet_cam_tien',
    name: 'Nguyệt Cầm Tiên',
    title: 'Thủy Nguyệt Cầm Sư',
    rarity: 'SR',
    element: 'thuy',
    role: 'Hỗ Trợ',
    icon: '🌙',
    sheet: '/realms/tutien_cards_2.png',
    col: 2,
    row: 0,
    colorHex: '#38bdf8',
    cardGradient: 'linear-gradient(145deg, #0369a1 0%, #1e3a8a 55%, #0f172a 100%)',
    baseStats: { hp: 1060, atk: 116, def: 72, spd: 115, crit: 0.12 },
    skill: {
      id: 'nguyet_ha_tien_am',
      name: 'Nguyệt Hạ Tiên Âm',
      type: 'team_heal_rage',
      baseMult: 1.48,
      perLevelMult: 0.16,
      rageGain: 30,
      desc: 'Gảy khúc tiên âm hồi máu toàn đội & tăng ngay +30 Nộ cho tất cả đồng minh.',
    },
  },
  dia_long_su: {
    id: 'dia_long_su',
    name: 'Địa Long Sư',
    title: 'Hoàng Thổ Long Sư',
    rarity: 'SR',
    element: 'tho',
    role: 'Pháp Sư',
    icon: '🐉',
    sheet: '/realms/tutien_cards_2.png',
    col: 3,
    row: 0,
    colorHex: '#eab308',
    cardGradient: 'linear-gradient(145deg, #a16207 0%, #451a03 55%, #0f172a 100%)',
    baseStats: { hp: 1090, atk: 144, def: 80, spd: 102, crit: 0.16 },
    skill: {
      id: 'dia_long_no_hong',
      name: 'Địa Long Nộ Hống',
      type: 'aoe_atk_down',
      baseMult: 1.24,
      perLevelMult: 0.14,
      atkDownPct: 0.25,
      debuffTurns: 2,
      desc: 'Triệu hồi Địa Long gây sát thương toàn đội địch & giảm -25% Công địch trong 2 lượt.',
    },
  },

  // ================= BỘ 2 (/realms/tutien_cards_2.png) — HÀNG 2 (SSR) =================
  cuu_vi_ho_co: {
    id: 'cuu_vi_ho_co',
    name: 'Cửu Vĩ Hồ Cơ',
    title: 'Thanh Khâu Hồ Tiên',
    rarity: 'SSR',
    element: 'moc',
    role: 'Pháp Sư',
    icon: '🦊',
    sheet: '/realms/tutien_cards_2.png',
    col: 0,
    row: 1,
    colorHex: '#4ade80',
    cardGradient: 'linear-gradient(145deg, #16a34a 0%, #14532d 55%, #0f172a 100%)',
    baseStats: { hp: 1070, atk: 182, def: 72, spd: 125, crit: 0.24 },
    skill: {
      id: 'cuu_vi_me_hon_doc',
      name: 'Cửu Vĩ Mê Hồn Độc',
      type: 'aoe_poison_atk_down',
      baseMult: 1.32,
      perLevelMult: 0.15,
      poisonTurns: 2,
      poisonAtkPct: 0.36,
      atkDownPct: 0.2,
      debuffTurns: 2,
      desc: 'Phóng mê độc toàn đội địch: gây sát thương diện rộng, trúng Độc 2 lượt & giảm -20% Công địch.',
    },
  },
  thai_cuc_dao_ton: {
    id: 'thai_cuc_dao_ton',
    name: 'Thái Cực Đạo Tôn',
    title: 'Hỗn Nguyên Đạo Tổ',
    rarity: 'SSR',
    element: 'tho',
    role: 'Hỗ Trợ',
    icon: '☯️',
    sheet: '/realms/tutien_cards_2.png',
    col: 1,
    row: 1,
    colorHex: '#fde047',
    cardGradient: 'linear-gradient(145deg, #ca8a04 0%, #44403c 55%, #0f172a 100%)',
    baseStats: { hp: 1260, atk: 138, def: 92, spd: 116, crit: 0.15 },
    skill: {
      id: 'thai_cuc_hon_nguyen',
      name: 'Thái Cực Hỗn Nguyên',
      type: 'team_cleanse_heal_rage',
      baseMult: 1.65,
      perLevelMult: 0.18,
      rageGain: 25,
      shieldPct: 0.14,
      desc: 'Giải toàn bộ Choáng/Độc/Giảm Công cho đồng minh, hồi máu, tạo Khiên & cộng +25 Nộ toàn đội.',
    },
  },
  kim_long_chien_de: {
    id: 'kim_long_chien_de',
    name: 'Kim Long Chiến Đế',
    title: 'Hoàng Kim Long Đế',
    rarity: 'SSR',
    element: 'kim',
    role: 'Đấu Sĩ',
    icon: '👑',
    sheet: '/realms/tutien_cards_2.png',
    col: 2,
    row: 1,
    colorHex: '#f59e0b',
    cardGradient: 'linear-gradient(145deg, #d97706 0%, #78350f 55%, #1c1917 100%)',
    baseStats: { hp: 1290, atk: 178, def: 88, spd: 114, crit: 0.26 },
    skill: {
      id: 'kim_long_pha_thien',
      name: 'Kim Long Phá Thiên',
      type: 'pierce_nuke_atk_buff',
      baseMult: 2.38,
      perLevelMult: 0.24,
      armorPierce: 0.4,
      atkBuffPct: 0.3,
      buffTurns: 2,
      desc: 'Đòn Kim Long xuyên 40% Thủ gây sát thương cực đại & tự tăng +30% Công trong 2 lượt.',
    },
  },
  thuong_hai_long_vuong: {
    id: 'thuong_hai_long_vuong',
    name: 'Thương Hải Long Vương',
    title: 'Tứ Hải Long Tôn',
    rarity: 'SSR',
    element: 'thuy',
    role: 'Đỡ Đòn',
    icon: '🔱',
    sheet: '/realms/tutien_cards_2.png',
    col: 3,
    row: 1,
    colorHex: '#0ea5e9',
    cardGradient: 'linear-gradient(145deg, #0284c7 0%, #172554 55%, #0f172a 100%)',
    baseStats: { hp: 1480, atk: 136, def: 112, spd: 98, crit: 0.14 },
    skill: {
      id: 'thuong_hai_no_dao',
      name: 'Thương Hải Nộ Đào',
      type: 'aoe_atk_down_team_shield',
      baseMult: 1.26,
      perLevelMult: 0.14,
      atkDownPct: 0.25,
      debuffTurns: 2,
      shieldHpPct: 0.22,
      desc: 'Sóng thần càn quét toàn đội địch, giảm -25% Công địch 2 lượt & tạo Khiên bảo vệ toàn đội.',
    },
  },
};

export const TUTIEN_HERO_LIST = Object.values(TUTIEN_HEROES);
export const TUTIEN_HERO_IDS = Object.keys(TUTIEN_HEROES);

export function getHeroDef(heroId) {
  return TUTIEN_HEROES[heroId] || null;
}

export function getStarterHeroIds() {
  return ['kiem_tien', 'dan_su', 'than_quy'];
}

/**
 * Helper tạo style CSS Sprite 4x2 cho ảnh thẻ bài thật của từng Tiên Tướng.
 */
export function getHeroSpriteStyle(heroDef) {
  const sheet = heroDef?.sheet || '/realms/tutien_cards_1.png';
  const col = Math.max(0, Math.min(3, Number(heroDef?.col) || 0));
  const row = Math.max(0, Math.min(1, Number(heroDef?.row) || 0));
  const posX = (col * (100 / 3)).toFixed(4);
  const posY = row * 100;
  return `background-image:url('${sheet}'); background-size:400% 200%; background-position:${posX}% ${posY}%;`;
}

/**
 * Chi phí nâng cấp Cấp độ / Tuyệt Kỹ / Đột phá Sao cho Tiên Tướng.
 */
export function getHeroUpgradeCost(action, heroState) {
  const lv = Math.max(1, Number(heroState?.level) || 1);
  const stars = Math.max(1, Number(heroState?.stars) || 1);
  const skLv = Math.max(1, Number(heroState?.skillLevel ?? heroState?.skill_level) || 1);

  if (action === 'level') {
    if (lv >= MAX_HERO_LEVEL) return null;
    return { spiritStones: 20 + (lv - 1) * 12, shards: 0 };
  }
  if (action === 'skill') {
    if (skLv >= MAX_HERO_SKILL_LEVEL) return null;
    return { spiritStones: 45 * skLv, shards: 0 };
  }
  if (action === 'star') {
    if (stars >= MAX_HERO_STARS) return null;
    const shardTable = { 1: 15, 2: 30, 3: 50, 4: 80 };
    const stoneTable = { 1: 60, 2: 120, 3: 220, 4: 360 };
    return {
      shards: shardTable[stars] || 30,
      spiritStones: stoneTable[stars] || 100,
    };
  }
  return null;
}

/**
 * Tính chỉ số chiến đấu thực tế của 1 Tiên Tướng dựa trên Level (1-50), Sao (1-5) & Cấp Kỹ Năng (1-5).
 */
export function calculateHeroStats(heroDef, heroState = {}) {
  if (!heroDef) {
    return { maxHp: 800, atk: 100, def: 50, spd: 100, crit: 0.15, skillMult: 1.5, power: 1000 };
  }
  const lv = Math.max(1, Math.min(MAX_HERO_LEVEL, Number(heroState.level) || 1));
  const stars = Math.max(1, Math.min(MAX_HERO_STARS, Number(heroState.stars) || 1));
  const skillLv = Math.max(
    1,
    Math.min(MAX_HERO_SKILL_LEVEL, Number(heroState.skillLevel ?? heroState.skill_level) || 1)
  );

  const lvScale = 1 + (lv - 1) * 0.085;
  const starScale = 1 + (stars - 1) * 0.22;
  const totalScale = lvScale * starScale;

  const maxHp = Math.round(heroDef.baseStats.hp * totalScale);
  const atk = Math.round(heroDef.baseStats.atk * totalScale);
  const def = Math.round(heroDef.baseStats.def * totalScale);
  const spd = Math.round(heroDef.baseStats.spd + (stars - 1) * 4 + Math.floor((lv - 1) * 0.4));
  const crit = Math.min(0.85, Number((heroDef.baseStats.crit + (stars - 1) * 0.03).toFixed(3)));
  const skillMult = Number(
    (heroDef.skill.baseMult + (skillLv - 1) * (heroDef.skill.perLevelMult || 0.15)).toFixed(3)
  );

  const rarityFactor = heroDef.rarity === 'SSR' ? 1.1 : 1.0;
  const power = Math.round(
    (maxHp * 0.65 + atk * 4.2 + def * 3.1 + spd * 3.5 + skillLv * 95) * rarityFactor
  );

  return {
    level: lv,
    stars,
    skillLevel: skillLv,
    maxHp,
    atk,
    def,
    spd,
    crit,
    skillMult,
    power,
  };
}

export function calculateTeamPower(teamSlots = [], ownedHeroesMap = {}) {
  let total = 0;
  for (const hid of teamSlots || []) {
    const def = getHeroDef(hid);
    const st = ownedHeroesMap[hid];
    if (def && st) {
      total += calculateHeroStats(def, st).power;
    }
  }
  return total;
}
