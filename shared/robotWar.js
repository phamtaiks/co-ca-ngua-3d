/**
 * Dữ liệu Robot Giới: 5 Nhánh Công Nghệ, 4 Khung Chiến Cơ Mecha, 4 Module Vũ Khí
 * và 10 Quốc Gia / Cứ Điểm Chiến Lược trên Bản Đồ Chiến Tranh Thế Giới.
 */

export const MAX_TECH_LEVEL = 10;
export const MAX_MECHA_LEVEL = 30;
export const TERRITORY_SHIELD_MINUTES = 10;
export const MAX_PASSIVE_INCOME_HOURS = 12;

export const ROBOT_TECHS = {
  armor_titan: {
    id: 'armor_titan',
    name: 'Giáp Hợp Kim Titan',
    icon: '🛡️',
    colorHex: '#38bdf8',
    desc: '+12% Máu & +10% Giáp toàn đội Mecha mỗi cấp.',
    statSummary(lv) {
      return `+${(lv - 1) * 12}% Máu • +${(lv - 1) * 10}% Giáp`;
    },
  },
  laser_plasma: {
    id: 'laser_plasma',
    name: 'Pháo Laser Plasma',
    icon: '🔫',
    colorHex: '#f43f5e',
    desc: '+12% Sát thương công kích toàn đội Mecha mỗi cấp.',
    statSummary(lv) {
      return `+${(lv - 1) * 12}% Sát thương`;
    },
  },
  drone_swarm: {
    id: 'drone_swarm',
    name: 'Bầy Drone Tự Hành',
    icon: '🛸',
    colorHex: '#a855f7',
    desc: '+4% Tỷ lệ Drone bắn bồi (gây thêm 45% sát thương) mỗi cấp.',
    statSummary(lv) {
      return `${Math.min(60, 8 + (lv - 1) * 4)}% Bắn bồi Drone (+45% DMG)`;
    },
  },
  emp_missile: {
    id: 'emp_missile',
    name: 'Tên Lửa Xung EMP',
    icon: '📡',
    colorHex: '#818cf8',
    desc: '+8% Xuyên giáp & tăng tỷ lệ khóa/giảm 30% sát thương vũ khí địch 1 lượt.',
    statSummary(lv) {
      return `+${(lv - 1) * 8}% Xuyên giáp • ${Math.min(55, 10 + (lv - 1) * 4)}% Xung EMP`;
    },
  },
  quantum_reactor: {
    id: 'quantum_reactor',
    name: 'Lò Phản Ứng Lượng Tử',
    icon: '⚛️',
    colorHex: '#2dd4bf',
    desc: '+10% Tốc độ ra đòn & +15% Sản lượng Lõi Năng Lượng thu hoạch từ lãnh thổ.',
    statSummary(lv) {
      return `+${(lv - 1) * 10}% Tốc độ • +${(lv - 1) * 15}% Thuế Lõi`;
    },
  },
};

export const ROBOT_TECH_LIST = Object.values(ROBOT_TECHS);

export function getDefaultTechLevels() {
  return {
    armor_titan: 1,
    laser_plasma: 1,
    drone_swarm: 1,
    emp_missile: 1,
    quantum_reactor: 1,
  };
}

export function getTechUpgradeCost(currentLevel = 1) {
  const lv = Math.max(1, Number(currentLevel) || 1);
  if (lv >= MAX_TECH_LEVEL) return null;
  return 35 + (lv - 1) * 28;
}

export function getTotalTechLevel(techLevels = {}) {
  let sum = 0;
  for (const key of Object.keys(ROBOT_TECHS)) {
    sum += Math.max(1, Number(techLevels?.[key]) || 1);
  }
  return sum;
}

export const MECHA_CHASSIS = {
  aegis_01: {
    id: 'aegis_01',
    name: 'Aegis-01',
    role: 'Tiên Phong Giáp Dày',
    icon: '🤖',
    colorHex: '#38bdf8',
    gradient: 'linear-gradient(145deg, #0284c7 0%, #1e293b 58%, #090e1c 100%)',
    unlockCost: 0,
    minTotalTech: 0,
    baseStats: { hp: 1280, atk: 118, armor: 96, spd: 96, crit: 0.14 },
    desc: 'Khung chiến cơ phòng thủ hạng nặng — chịu đòn tuyến đầu cực tốt.',
  },
  valkyrie_x: {
    id: 'valkyrie_x',
    name: 'Valkyrie-X',
    role: 'Hỏa Lực Laser',
    icon: '🦾',
    colorHex: '#f43f5e',
    gradient: 'linear-gradient(145deg, #be123c 0%, #312e81 58%, #090e1c 100%)',
    unlockCost: 0,
    minTotalTech: 0,
    baseStats: { hp: 980, atk: 164, armor: 64, spd: 116, crit: 0.24 },
    desc: 'Chiến cơ xung kích tầm xa với công suất pháo laser vượt trội.',
  },
  phantom_emp: {
    id: 'phantom_emp',
    name: 'Phantom-EMP',
    role: 'Đột Kích Xung EMP',
    icon: '🛸',
    colorHex: '#a855f7',
    gradient: 'linear-gradient(145deg, #7e22ce 0%, #1e1b4b 58%, #090e1c 100%)',
    unlockCost: 120,
    minTotalTech: 0,
    baseStats: { hp: 1060, atk: 176, armor: 72, spd: 132, crit: 0.28 },
    desc: 'Tốc độ ra đòn chớp nhoáng kèm khả năng gây nhiễu EMP áp đảo.',
  },
  titan_omega: {
    id: 'titan_omega',
    name: 'Titan-Omega',
    role: 'Siêu Chiến Cơ Toàn Diện',
    icon: '👾',
    colorHex: '#facc15',
    gradient: 'linear-gradient(145deg, #ca8a04 0%, #0f766e 52%, #0f172a 100%)',
    unlockCost: 250,
    minTotalTech: 12,
    baseStats: { hp: 1560, atk: 204, armor: 116, spd: 120, crit: 0.3 },
    desc: 'Đỉnh cao công nghệ Robot Giới — mở khóa khi tổng cấp Công Nghệ ≥ 12.',
  },
};

export const MECHA_CHASSIS_LIST = Object.values(MECHA_CHASSIS);

export const MECHA_WEAPONS = {
  railgun: {
    id: 'railgun',
    name: 'Pháo Railgun Điện Từ',
    icon: '⚡',
    colorHex: '#38bdf8',
    type: 'railgun',
    mult: 1.85,
    armorPierceBonus: 0.25,
    desc: 'Bắn xuyên giáp cực mạnh vào 1 mục tiêu (+25% Xuyên giáp).',
  },
  cruise_missile: {
    id: 'cruise_missile',
    name: 'Tên Lửa Hành Trình',
    icon: '🚀',
    colorHex: '#f97316',
    type: 'missile_aoe',
    mult: 1.18,
    desc: 'Phóng loạt tên lửa nổ lan gây sát thương lên toàn bộ 3 Chiến Cơ địch.',
  },
  orbital_laser: {
    id: 'orbital_laser',
    name: 'Tia Laser Quỹ Đạo',
    icon: '☄️',
    colorHex: '#f43f5e',
    type: 'laser_crit',
    mult: 1.65,
    critBonus: 0.3,
    burnPct: 0.22,
    desc: 'Triệu hồi tia laser quỹ đạo bạo kích cao (+30% Crit) + đốt cháy thêm 22% DMG.',
  },
  aegis_shield: {
    id: 'aegis_shield',
    name: 'Khiên Năng Lượng Aegis',
    icon: '🛡️',
    colorHex: '#2dd4bf',
    type: 'aegis_team_shield',
    shieldHpPct: 0.28,
    reflectPct: 0.22,
    desc: 'Dựng khiên năng lượng bảo vệ toàn đội + phản 22% sát thương trong 2 lượt.',
  },
};

export const MECHA_WEAPON_LIST = Object.values(MECHA_WEAPONS);

export function createDefaultMechaBay() {
  return [
    { slotIndex: 0, chassisId: 'aegis_01', weaponId: 'aegis_shield', level: 1 },
    { slotIndex: 1, chassisId: 'valkyrie_x', weaponId: 'orbital_laser', level: 1 },
    { slotIndex: 2, chassisId: 'aegis_01', weaponId: 'cruise_missile', level: 1 },
  ];
}

export function getMechaUpgradeCost(level = 1) {
  const lv = Math.max(1, Number(level) || 1);
  if (lv >= MAX_MECHA_LEVEL) return null;
  return 25 + (lv - 1) * 16;
}

/**
 * 10 Quốc Gia / Khu Vực Chiến Lược trên Bản Đồ Chiến Tranh Toàn Cầu.
 * Tọa độ (x, y) tính theo % trên ảnh nền thật /realms/robot_world_map.png (tỷ lệ 3:2).
 */
export const WORLD_TERRITORIES = [
  {
    id: 'sea_base',
    name: 'Đông Nam Á — Căn Cứ Tân Thủ',
    shortName: 'Đông Nam Á',
    icon: '🌴',
    x: 79,
    y: 53,
    defaultPower: 3800,
    aiLevel: 1,
    coresPerHour: 14,
    warPoints: 20,
    captureCores: 35,
    captureShards: 1,
    tier: 'Tân Thủ',
  },
  {
    id: 'japan_mecha',
    name: 'Nhật Bản — Xưởng Mecha',
    shortName: 'Nhật Bản',
    icon: '🗾',
    x: 88,
    y: 37,
    defaultPower: 4900,
    aiLevel: 3,
    coresPerHour: 20,
    warPoints: 30,
    captureCores: 48,
    captureShards: 1,
    tier: 'Trung Cấp',
  },
  {
    id: 'korea_cyber',
    name: 'Hàn Quốc — Mạng Lưới Drone',
    shortName: 'Hàn Quốc',
    icon: '🛸',
    x: 84,
    y: 35,
    defaultPower: 5200,
    aiLevel: 4,
    coresPerHour: 22,
    warPoints: 35,
    captureCores: 52,
    captureShards: 1,
    tier: 'Trung Cấp',
  },
  {
    id: 'australia_missile',
    name: 'Úc — Bãi Phóng Tên Lửa',
    shortName: 'Châu Úc',
    icon: '🚀',
    x: 86,
    y: 71,
    defaultPower: 5600,
    aiLevel: 5,
    coresPerHour: 24,
    warPoints: 40,
    captureCores: 56,
    captureShards: 1,
    tier: 'Trung Cấp',
  },
  {
    id: 'south_america',
    name: 'Nam Mỹ — Mỏ Hợp Kim Titan',
    shortName: 'Nam Mỹ',
    icon: '⛏️',
    x: 33,
    y: 65,
    defaultPower: 6200,
    aiLevel: 6,
    coresPerHour: 28,
    warPoints: 45,
    captureCores: 65,
    captureShards: 2,
    tier: 'Chiến Lược',
  },
  {
    id: 'middle_east',
    name: 'Trung Đông — Lò Phản Ứng',
    shortName: 'Trung Đông',
    icon: '⚛️',
    x: 61,
    y: 43,
    defaultPower: 6800,
    aiLevel: 8,
    coresPerHour: 32,
    warPoints: 55,
    captureCores: 72,
    captureShards: 2,
    tier: 'Chiến Lược',
  },
  {
    id: 'eu_union',
    name: 'Châu Âu — Liên Minh Giáp',
    shortName: 'Châu Âu',
    icon: '🛡️',
    x: 53,
    y: 29,
    defaultPower: 7600,
    aiLevel: 10,
    coresPerHour: 36,
    warPoints: 65,
    captureCores: 82,
    captureShards: 2,
    tier: 'Cường Quốc',
  },
  {
    id: 'nordic_emp',
    name: 'Bắc Âu — Trạm Xung EMP',
    shortName: 'Bắc Âu',
    icon: '📡',
    x: 56,
    y: 19,
    defaultPower: 8400,
    aiLevel: 12,
    coresPerHour: 40,
    warPoints: 75,
    captureCores: 90,
    captureShards: 2,
    tier: 'Cường Quốc',
  },
  {
    id: 'usa_fortress',
    name: 'Bắc Mỹ — Pháo Đài Lõi',
    shortName: 'Bắc Mỹ',
    icon: '🗽',
    x: 22,
    y: 36,
    defaultPower: 9400,
    aiLevel: 14,
    coresPerHour: 46,
    warPoints: 90,
    captureCores: 105,
    captureShards: 2,
    tier: 'Siêu Cường',
  },
  {
    id: 'core_capital',
    name: 'Thủ Đô Lõi Hành Tinh',
    shortName: 'Thủ Đô Lõi',
    icon: '👑',
    x: 54,
    y: 52,
    defaultPower: 11800,
    aiLevel: 18,
    coresPerHour: 68,
    warPoints: 150,
    captureCores: 160,
    captureShards: 3,
    tier: 'Thủ Đô',
    isCapital: true,
  },
];

export const TERRITORY_MAP = Object.fromEntries(WORLD_TERRITORIES.map((t) => [t.id, t]));

export function getTerritoryDef(id) {
  return TERRITORY_MAP[id] || null;
}

/**
 * Tính chỉ số thực tế của 1 Chiến Cơ dựa trên Khung, Vũ Khí, Cấp Mecha & 5 nhánh Công Nghệ.
 */
export function calculateMechaStats(mechaSlot, techLevels = {}) {
  const chassis = MECHA_CHASSIS[mechaSlot?.chassisId] || MECHA_CHASSIS.aegis_01;
  const weapon = MECHA_WEAPONS[mechaSlot?.weaponId] || MECHA_WEAPONS.railgun;
  const lv = Math.max(1, Math.min(MAX_MECHA_LEVEL, Number(mechaSlot?.level) || 1));

  const tArmor = Math.max(1, Number(techLevels?.armor_titan) || 1);
  const tLaser = Math.max(1, Number(techLevels?.laser_plasma) || 1);
  const tDrone = Math.max(1, Number(techLevels?.drone_swarm) || 1);
  const tEmp = Math.max(1, Number(techLevels?.emp_missile) || 1);
  const tQuantum = Math.max(1, Number(techLevels?.quantum_reactor) || 1);

  const lvScale = 1 + (lv - 1) * 0.1;
  const hpMult = 1 + (tArmor - 1) * 0.12;
  const armorMult = 1 + (tArmor - 1) * 0.1;
  const atkMult = 1 + (tLaser - 1) * 0.12;
  const spdMult = 1 + (tQuantum - 1) * 0.1;

  const maxHp = Math.round(chassis.baseStats.hp * lvScale * hpMult);
  const atk = Math.round(chassis.baseStats.atk * lvScale * atkMult);
  const armor = Math.round(chassis.baseStats.armor * lvScale * armorMult);
  const spd = Math.round(chassis.baseStats.spd * spdMult + (lv - 1) * 1.2);
  const crit = Math.min(0.85, chassis.baseStats.crit + (lv - 1) * 0.005);

  const droneChance = Math.min(0.6, 0.08 + (tDrone - 1) * 0.04);
  const empChance = Math.min(0.55, 0.1 + (tEmp - 1) * 0.04);
  const armorPierce = Math.min(0.75, (tEmp - 1) * 0.08 + (weapon.armorPierceBonus || 0));

  const power = Math.round(
    maxHp * 0.42 +
      atk * 3.9 +
      armor * 2.5 +
      spd * 2.3 +
      (droneChance + empChance + armorPierce) * 650
  );

  return {
    chassis,
    weapon,
    level: lv,
    maxHp,
    atk,
    armor,
    spd,
    crit,
    droneChance,
    empChance,
    armorPierce,
    power,
  };
}

export function calculateSquadPower(mechaBay = [], techLevels = {}) {
  let total = 0;
  for (const slot of (mechaBay || []).slice(0, 3)) {
    total += calculateMechaStats(slot, techLevels).power;
  }
  return total;
}
