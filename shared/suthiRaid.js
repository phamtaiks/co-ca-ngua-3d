/**
 * Phase 17: Sử Thi Giới — Hợp Lực Săn World Boss Ma Vương Dung Nham
 * Dùng chung cho cả Server và Client.
 */

export const MAX_SUTHI_UPGRADE_LEVEL = 20;
export const BOSS_BASE_MAX_HP = 120000;
export const BOSS_BASE_MAX_ARMOR = 100;
export const BOSS_ARMOR_DR_PCT = 0.35; // Khi còn giáp, Boss giảm 35% sát thương HP
export const BOSS_BROKEN_MULT = 1.8; // Khi Vỡ Giáp, nhận x1.8 sát thương HP
export const BOSS_BROKEN_DURATION_MS = 15000; // Vỡ giáp kéo dài 15 giây
export const BOSS_RESPAWN_DURATION_MS = 25000; // Hồi sinh sau 25 giây
export const BOSS_ENRAGE_TELEGRAPH_MS = 4500; // Cảnh báo 4.5 giây trước khi Boss tung Nộ Hỏa
export const BOSS_BASE_STUN_MS = 4000; // Bị choáng 4 giây nếu không né
export const DODGE_BASE_RAGE_REWARD = 45; // Né thành công nhận +45 Nộ
export const ARCHER_SERVER_BUFF_PCT = 0.2; // +20% sát thương toàn server
export const ARCHER_SERVER_BUFF_MS = 12000; // Kéo dài 12 giây

export const SUTHI_CLASSES = {
  cavalry: {
    id: 'cavalry',
    name: 'Kỵ Binh Thiết Giáp',
    shortName: 'Kỵ Binh',
    icon: '🐎',
    badge: 'Phá Giáp x2.2',
    color: '#f59e0b',
    roleDesc: 'Chuyên húc vỡ Giáp Hắc Diện của Boss, mở cửa x1.8 sát thương cho toàn server.',
    cooldownMs: 1300,
    baseDmgMult: 1.0,
    armorBreakMult: 2.2,
    baseCritChance: 0.12,
    ragePerHit: 22,
    skillName: 'Xung Phong Phá Trận',
    skillIcon: '🛡️',
    skillDesc: 'Đột kích toàn lực gây sát thương lớn và phá mạnh Giáp Boss.',
    skillDmgMult: 2.55,
    skillArmorDmg: 28,
    skillBrokenBonus: 0,
    serverBuffPct: 0,
    serverBuffMs: 0,
  },
  catapult: {
    id: 'catapult',
    name: 'Pháo Đá Công Thành',
    shortName: 'Pháo Đá',
    icon: '☄️',
    badge: 'Sát Thương Cực Đại',
    color: '#ef4444',
    roleDesc: 'Hỏa lực công thành nặng nề, tỷ lệ bạo kích cao, kết liễu khi Boss Vỡ Giáp.',
    cooldownMs: 1600,
    baseDmgMult: 1.38,
    armorBreakMult: 1.15,
    baseCritChance: 0.22,
    ragePerHit: 26,
    skillName: 'Oanh Tạc Thiên Thạch',
    skillIcon: '💥',
    skillDesc: 'Dội mưa thiên thạch bùng nổ (+40% sát thương nếu Boss đang Vỡ Giáp).',
    skillDmgMult: 3.35,
    skillArmorDmg: 14,
    skillBrokenBonus: 0.4,
    serverBuffPct: 0,
    serverBuffMs: 0,
  },
  pyro_archer: {
    id: 'pyro_archer',
    name: 'Cung Thủ Hỏa Long',
    shortName: 'Cung Thủ',
    icon: '🏹',
    badge: 'Tốc Độ & Buff +20%',
    color: '#fb923c',
    roleDesc: 'Bắn tên siêu nhanh, tích Nộ thần tốc và Buff +20% Sát thương toàn server.',
    cooldownMs: 1000,
    baseDmgMult: 0.88,
    armorBreakMult: 1.0,
    baseCritChance: 0.16,
    ragePerHit: 30,
    skillName: 'Mưa Tên Hiệu Lệnh',
    skillIcon: '🔥',
    skillDesc: 'Liên xạ hỏa tiễn + Buff +20% Sát thương cho toàn bộ người chơi trong 12 giây.',
    skillDmgMult: 2.2,
    skillArmorDmg: 10,
    skillBrokenBonus: 0,
    serverBuffPct: ARCHER_SERVER_BUFF_PCT,
    serverBuffMs: ARCHER_SERVER_BUFF_MS,
  },
};

export const SUTHI_CLASS_LIST = Object.values(SUTHI_CLASSES);

export const SUTHI_UPGRADES = {
  weapon: {
    key: 'weapon',
    col: 'weapon_level',
    name: 'Vũ Khí Hắc Diện',
    icon: '⚔️',
    desc: '+15% Sát thương cơ bản mỗi cấp',
    baseCost: 25,
    growth: 1.22,
    maxLevel: MAX_SUTHI_UPGRADE_LEVEL,
  },
  armor: {
    key: 'armor',
    col: 'armor_level',
    name: 'Giáp Kháng Dung Nham',
    icon: '🛡️',
    desc: 'Giảm 0.14s Choáng & +2 Nộ khi né thành công mỗi cấp',
    baseCost: 22,
    growth: 1.21,
    maxLevel: MAX_SUTHI_UPGRADE_LEVEL,
  },
  siege: {
    key: 'siege',
    col: 'siege_level',
    name: 'Khí Giới Công Thành',
    icon: '🔥',
    desc: '+3% Tỷ lệ Bạo kích & +12% Sát thương Tuyệt Kỹ mỗi cấp',
    baseCost: 28,
    growth: 1.23,
    maxLevel: MAX_SUTHI_UPGRADE_LEVEL,
  },
};

export const SUTHI_UPGRADE_LIST = Object.values(SUTHI_UPGRADES);

export const RAID_MILESTONES = [
  {
    id: 'dmg_10k',
    target: 10000,
    label: '10.000 ST',
    title: 'Tân Binh Công Thành',
    rewards: { lavaSouls: 60, gold: 80, timeShards: 2 },
  },
  {
    id: 'dmg_50k',
    target: 50000,
    label: '50.000 ST',
    title: 'Kỵ Sĩ Hỏa Ngục',
    rewards: { lavaSouls: 140, gold: 160, timeShards: 4 },
  },
  {
    id: 'dmg_150k',
    target: 150000,
    label: '150.000 ST',
    title: 'Phá Giáp Chiến Tướng',
    rewards: { lavaSouls: 260, gold: 300, timeShards: 6 },
  },
  {
    id: 'dmg_500k',
    target: 500000,
    label: '500.000 ST',
    title: 'Diệt Ma Thống Soái',
    rewards: { lavaSouls: 480, gold: 550, timeShards: 10 },
  },
  {
    id: 'dmg_1500k',
    target: 1500000,
    label: '1.500.000 ST',
    title: 'Chiến Thần Sử Thi',
    rewards: { lavaSouls: 900, gold: 1000, timeShards: 18 },
  },
];

export function getSuthiUpgradeCost(upgradeKey, currentLevel = 1) {
  const def = SUTHI_UPGRADES[upgradeKey];
  if (!def) return 999999;
  const lv = Math.max(1, Math.floor(Number(currentLevel) || 1));
  if (lv >= def.maxLevel) return 0;
  return Math.round(def.baseCost * Math.pow(def.growth, lv - 1));
}

export function getBossMaxHpForLevel(bossLevel = 1) {
  const lv = Math.max(1, Math.floor(Number(bossLevel) || 1));
  return Math.round(BOSS_BASE_MAX_HP * (1 + (lv - 1) * 0.45));
}

export function getBossNameForLevel(bossLevel = 1) {
  const lv = Math.max(1, Math.floor(Number(bossLevel) || 1));
  if (lv === 1) return 'Ma Vương Dung Nham';
  if (lv === 2) return 'Hỏa Ngục Cự Ma';
  if (lv === 3) return 'Viêm Đế Hủy Diệt';
  if (lv === 4) return 'Cổ Long Nhung Nham';
  return `Ma Vương Dung Nham (Tầng ${lv})`;
}

export function calculateSuthiStats(profile = {}) {
  const classId = SUTHI_CLASSES[profile?.selectedClass || profile?.selected_class]
    ? profile?.selectedClass || profile?.selected_class
    : 'cavalry';
  const classDef = SUTHI_CLASSES[classId];

  const weaponLevel = Math.max(
    1,
    Math.min(MAX_SUTHI_UPGRADE_LEVEL, Number(profile?.weaponLevel ?? profile?.weapon_level) || 1)
  );
  const armorLevel = Math.max(
    1,
    Math.min(MAX_SUTHI_UPGRADE_LEVEL, Number(profile?.armorLevel ?? profile?.armor_level) || 1)
  );
  const siegeLevel = Math.max(
    1,
    Math.min(MAX_SUTHI_UPGRADE_LEVEL, Number(profile?.siegeLevel ?? profile?.siege_level) || 1)
  );

  // Sát thương cơ bản (nền 420) * hệ số binh chủng * (1 + 15% * (weaponLevel - 1))
  const weaponBonus = 1 + (weaponLevel - 1) * 0.15;
  const baseDamage = Math.round(420 * classDef.baseDmgMult * weaponBonus);

  // Tỷ lệ bạo kích tối đa 75%
  const critChance = Math.min(0.75, classDef.baseCritChance + (siegeLevel - 1) * 0.03);
  const critMultiplier = 1.65;

  // Sát thương phá giáp mỗi đòn đánh thường
  const armorDamage = Math.max(3, Math.round(5.5 * classDef.armorBreakMult * (1 + (weaponLevel - 1) * 0.04)));

  // Hệ số Tuyệt Kỹ tăng +12% mỗi cấp Khí Giới Công Thành
  const skillMultiplier = Number((classDef.skillDmgMult * (1 + (siegeLevel - 1) * 0.12)).toFixed(2));

  // Thời gian bị choáng (nền 4000ms, giảm 140ms mỗi cấp Giáp, tối thiểu 1200ms)
  const stunDurationMs = Math.max(1200, BOSS_BASE_STUN_MS - (armorLevel - 1) * 140);

  // Thưởng Nộ khi né thành công (nền 45 + 2 mỗi cấp Giáp)
  const dodgeRageReward = DODGE_BASE_RAGE_REWARD + (armorLevel - 1) * 2;

  // Lực Chiến Công Thành tổng hợp
  const expectedCritFactor = 1 + critChance * (critMultiplier - 1);
  const dpsEstimate = (baseDamage * expectedCritFactor) / (classDef.cooldownMs / 1000);
  const siegePower = Math.round(
    dpsEstimate * 2.2 + armorDamage * 38 + armorLevel * 95 + siegeLevel * 120
  );

  return {
    classId,
    classDef,
    weaponLevel,
    armorLevel,
    siegeLevel,
    baseDamage,
    critChance,
    critMultiplier,
    armorDamage,
    skillMultiplier,
    cooldownMs: classDef.cooldownMs,
    ragePerHit: classDef.ragePerHit,
    stunDurationMs,
    dodgeRageReward,
    siegePower,
  };
}
