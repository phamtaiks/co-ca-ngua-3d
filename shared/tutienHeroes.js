/**
 * Dữ liệu 8 Tiên Tướng Tu Tiên Giới, Vai Trò MOBA, Ngũ Hành tương khắc (+20% sát thương)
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
  kiem_tien: {
    id: 'kiem_tien',
    name: 'Lý Thanh Vân',
    title: 'Kiếm Tiên Thanh Vân',
    rarity: 'SR',
    element: 'kim',
    role: 'Sát Thủ',
    icon: '🗡️',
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
    colorHex: '#38bdf8',
    cardGradient: 'linear-gradient(145deg, #0284c7 0%, #1e3a8a 55%, #0f172a 100%)',
    baseStats: { hp: 1320, atk: 104, def: 98, spd: 94, crit: 0.1 },
    skill: {
      id: 'bat_quai_kim_chung',
      name: 'Bát Quái Kim Chung',
      type: 'team_shield_reflect',
      baseMult: 0.28, // % Max HP bản thân tạo khiên toàn đội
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
  loi_de: {
    id: 'loi_de',
    name: 'Lôi Chấn Tử',
    title: 'Cửu Thiên Lôi Đế',
    rarity: 'SSR',
    element: 'hoa',
    role: 'Pháp Sư',
    icon: '⚡',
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

  const power = Math.round(
    maxHp * 0.42 + atk * 3.8 + def * 2.6 + spd * 2.2 + skillLv * 140 + stars * 220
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

export function calculateTeamPower(teamSlots = [], heroMap = {}) {
  let sum = 0;
  for (const hid of teamSlots || []) {
    const def = getHeroDef(hid);
    const st = heroMap[hid];
    if (def && st) {
      sum += calculateHeroStats(def, st).power;
    }
  }
  return sum;
}
