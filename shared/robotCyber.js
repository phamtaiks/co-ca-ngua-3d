/**
 * shared/robotCyber.js — Cấu hình Chế Độ Cyber-Mecha 2.5D & Lò Thăng Hoa Lượng Tử (SSR -> UR).
 * Tách biệt tài nguyên: `titanAlloy` (Hợp Kim Titan) & `quantumCores` (Lõi Lượng Tử).
 */

export const MAX_CYBER_MECHA_LEVEL = 60;
export const MAX_CYBER_MODULE_LEVEL = 20;
export const MAX_AFK_HOURS = 12;

export const UR_ASCENSION_COST = {
  titanAlloy: 350,
  quantumCores: 80,
};

export const CYBER_MECHAS = {
  aegis: {
    id: 'aegis',
    name: 'Aegis-01',
    role: 'Tanker • Khiên Lục Giác & Tên Lửa Vai',
    image: '/images/robot_mode/mecha_aegis.png',
    color: '#38bdf8',
    accent: '#bae6fd',
    baseStats: { hp: 5200, atk: 540, def: 380, critRate: 14, aspd: 1.05 },
    growth: { hp: 560, atk: 55, def: 42 },
  },
  valkyrie: {
    id: 'valkyrie',
    name: 'Valkyrie-X',
    role: 'Xạ Thủ • Laser Quỹ Đạo Xuyên Giáp',
    image: '/images/robot_mode/mecha_valkyrie.png',
    color: '#22d3ee',
    accent: '#a5f3fc',
    baseStats: { hp: 3400, atk: 740, def: 220, critRate: 24, aspd: 1.25 },
    growth: { hp: 340, atk: 78, def: 24 },
  },
  striker: {
    id: 'striker',
    name: 'Striker-09',
    role: 'Đột Kích • Song Kiếm Plasma Bạo Kích',
    image: '/images/robot_mode/mecha_striker.png',
    color: '#f97316',
    accent: '#fde047',
    baseStats: { hp: 3800, atk: 790, def: 250, critRate: 30, aspd: 1.42 },
    growth: { hp: 390, atk: 84, def: 27 },
  },
};

export const CYBER_MECHA_LIST = Object.values(CYBER_MECHAS);
export const CYBER_MECHA_IDS = Object.keys(CYBER_MECHAS);

export const CYBER_MODULES = {
  nano_armor: {
    id: 'nano_armor',
    name: 'Giáp Nano',
    icon: '🛡️',
    desc: 'Tăng +12% Sinh Lực & +10% Phòng Thủ mỗi cấp.',
  },
  plasma_barrel: {
    id: 'plasma_barrel',
    name: 'Nòng Plasma',
    icon: '⚡',
    desc: 'Tăng +14% Tấn Công & Xuyên Giáp mỗi cấp.',
  },
  reflex_chip: {
    id: 'reflex_chip',
    name: 'Chip Phản Xạ',
    icon: '🎯',
    desc: 'Tăng +2.5% Bạo Kích & +4% Tốc Bắn mỗi cấp.',
  },
};

export const CYBER_MODULE_LIST = Object.values(CYBER_MODULES);

export const CYBER_ZONES = [
  {
    id: 'sea_outpost',
    order: 1,
    name: 'Đông Nam Á',
    subtitle: 'Căn Cứ Tân Thủ',
    bossName: 'Mecha Phòng Tuyến MK-I',
    x: 78,
    y: 56,
    recommendedPower: 3200,
    bossHp: 18500,
    bossAtk: 340,
    rewardTitan: 140,
    rewardCores: 22,
    afkTitanPerHour: 48,
    afkCoresPerHour: 7,
    accent: '#34d399',
  },
  {
    id: 'east_asia_neon',
    order: 2,
    name: 'Đông Á',
    subtitle: 'Thành Phố Neon',
    bossName: 'Shogun Cyber-X9',
    x: 84,
    y: 35,
    recommendedPower: 6800,
    bossHp: 38000,
    bossAtk: 580,
    rewardTitan: 240,
    rewardCores: 38,
    afkTitanPerHour: 80,
    afkCoresPerHour: 12,
    accent: '#38bdf8',
  },
  {
    id: 'eu_iron_fortress',
    order: 3,
    name: 'Châu Âu',
    subtitle: 'Pháo Đài Sắt',
    bossName: 'Iron Colossus V4',
    x: 52,
    y: 28,
    recommendedPower: 12500,
    bossHp: 74000,
    bossAtk: 920,
    rewardTitan: 400,
    rewardCores: 62,
    afkTitanPerHour: 125,
    afkCoresPerHour: 20,
    accent: '#818cf8',
  },
  {
    id: 'na_reactor',
    order: 4,
    name: 'Bắc Mỹ',
    subtitle: 'Lò Hạt Nhân',
    bossName: 'Nuclear Dreadnought',
    x: 22,
    y: 34,
    recommendedPower: 22000,
    bossHp: 135000,
    bossAtk: 1450,
    rewardTitan: 660,
    rewardCores: 100,
    afkTitanPerHour: 190,
    afkCoresPerHour: 32,
    accent: '#fbbf24',
  },
  {
    id: 'orbital_station',
    order: 5,
    name: 'Trạm Quỹ Đạo',
    subtitle: 'Vành Đai Vệ Tinh',
    bossName: 'Vệ Tinh Hủy Diệt Aether',
    x: 42,
    y: 16,
    recommendedPower: 36000,
    bossHp: 230000,
    bossAtk: 2150,
    rewardTitan: 1050,
    rewardCores: 160,
    afkTitanPerHour: 280,
    afkCoresPerHour: 48,
    accent: '#c084fc',
  },
  {
    id: 'titan_omega_core',
    order: 6,
    name: 'Lõi Titan-Omega',
    subtitle: 'Đại Bản Doanh Tối Thượng',
    bossName: 'CHÚA TỂ TITAN-OMEGA',
    x: 56,
    y: 52,
    recommendedPower: 56000,
    bossHp: 390000,
    bossAtk: 3100,
    rewardTitan: 1750,
    rewardCores: 265,
    afkTitanPerHour: 440,
    afkCoresPerHour: 76,
    accent: '#f97316',
  },
];

export const CYBER_TACTICAL_SKILLS = [
  {
    id: 'aegis_shield',
    name: 'Khiên Aegis',
    short: 'KHIÊN AEGIS',
    key: '1',
    icon: '🛡️',
    reactorCost: 25,
    cooldownMs: 7000,
    color: '#38bdf8',
    desc: 'Vòng khiên lục giác xanh che 3 chiến cơ, chặn 60% ST trong 4 giây.',
  },
  {
    id: 'orbital_laser',
    name: 'Laser Quỹ Đạo',
    short: 'LASER QUỸ ĐẠO',
    key: '2',
    icon: '🛰️',
    reactorCost: 45,
    cooldownMs: 9000,
    color: '#22d3ee',
    desc: 'Khóa mục tiêu HUD & chiếu cột Laser khổng lồ từ vệ tinh quét nổ Boss!',
  },
  {
    id: 'emp_pulse',
    name: 'Xung EMP',
    short: 'XUNG EMP',
    key: '3',
    icon: '⚡',
    reactorCost: 30,
    cooldownMs: 8000,
    color: '#c084fc',
    desc: 'Sóng điện tím lan toàn sân làm tê liệt & khóa chiêu địch 3 giây.',
  },
  {
    id: 'overdrive',
    name: 'Quá Tải',
    short: 'QUÁ TẢI',
    key: '4',
    icon: '🔥',
    reactorCost: 35,
    cooldownMs: 10000,
    color: '#f97316',
    desc: 'Bật hào quang cam rực quanh 3 chiến cơ: +45% tốc bắn & sát thương trong 6 giây!',
  },
];

export function getCyberMechaUpgradeCost(level = 1) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return Math.round(55 * Math.pow(1.18, lv - 1));
}

export function getCyberModuleUpgradeCost(level = 1) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return Math.round(70 * Math.pow(1.24, lv - 1));
}

export function computeCyberMechaStats(mechaId, state = {}) {
  const def = CYBER_MECHAS[mechaId] || CYBER_MECHAS.aegis;
  const lv = Math.max(1, Math.min(MAX_CYBER_MECHA_LEVEL, Math.floor(Number(state.level) || 1)));
  const mods = state.modules || {};
  const mNano = Math.max(1, Math.min(MAX_CYBER_MODULE_LEVEL, Math.floor(Number(mods.nano_armor) || 1)));
  const mPlasma = Math.max(1, Math.min(MAX_CYBER_MODULE_LEVEL, Math.floor(Number(mods.plasma_barrel) || 1)));
  const mReflex = Math.max(1, Math.min(MAX_CYBER_MODULE_LEVEL, Math.floor(Number(mods.reflex_chip) || 1)));

  const d = lv - 1;
  const hp = Math.round((def.baseStats.hp + def.growth.hp * d) * (1 + (mNano - 1) * 0.12));
  const defVal = Math.round((def.baseStats.def + def.growth.def * d) * (1 + (mNano - 1) * 0.1));
  const atk = Math.round((def.baseStats.atk + def.growth.atk * d) * (1 + (mPlasma - 1) * 0.14));
  const critRate = Number(Math.min(85, def.baseStats.critRate + (mReflex - 1) * 2.5).toFixed(1));
  const aspd = Number(Math.min(2.8, def.baseStats.aspd * (1 + (mReflex - 1) * 0.04)).toFixed(2));
  const power = Math.round(hp * 0.45 + atk * 4.2 + defVal * 2.5 + critRate * 45 + aspd * 650);

  return {
    id: def.id,
    name: def.name,
    role: def.role,
    image: def.image,
    color: def.color,
    level: lv,
    modules: { nano_armor: mNano, plasma_barrel: mPlasma, reflex_chip: mReflex },
    hp,
    atk,
    def: defVal,
    critRate,
    aspd,
    power,
  };
}

export function computeCyberSquadSummary(cyberProfile = {}) {
  const mechasState = cyberProfile.mechas || {};
  const units = CYBER_MECHA_IDS.map((id) => computeCyberMechaStats(id, mechasState[id] || {}));
  const totalPower = units.reduce((s, u) => s + u.power, 0);
  return { units, totalPower };
}
