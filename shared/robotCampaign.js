/**
 * shared/robotCampaign.js — Hệ thống 6 Map × 10 Ải = 60 Ải Cơ Giới Giới,
 * 6 Đại Boss riêng biệt (2 Pha HP & Cơ chế chiến thuật),
 * 3 Chiến Cơ (Lv.1..100 + 4 Khe Module + Nội tại mốc Lv.10/25/50),
 * 5 Kỹ Năng Chiến Thuật Chỉ Huy, và Giới Hạn Tài Nguyên chống lạm phát.
 */

export const MAX_ROBOT_MECHA_LEVEL = 100;
export const MAX_ROBOT_MODULE_LEVEL = 30;
export const STAGES_PER_MAP = 10;
export const TOTAL_CAMPAIGN_STAGES = 60;

// ===== GIỚI HẠN CHỐNG LẠM PHÁT (XÁC THỰC 100% SERVER) =====
export const MAX_AFK_HOURS = 12;
export const MAX_ROBOT_ENERGY = 20;
export const ENERGY_REGEN_MINUTES = 30; // +1 Pin mỗi 30 phút (và hồi đầy 20/20 lúc 00:00 GMT+7)
export const SWEEP_ENERGY_COST = 2; // Chỉ tốn 2 Pin khi Càn Quét (vượt ải mới & thua KHÔNG tốn Pin)
export const DAILY_BOSS_SWEEP_LIMIT = 3; // Tối đa 3 lần càn quét Boss Ải 10 / Map / Ngày (reset 00:00)

export const UR_ASCENSION_COST = {
  titanAlloy: 350,
  quantumCores: 80,
};

// ===== 3 CHIẾN CƠ CHỦ LỰC + NỘI TẠI MỐC LV.10 / LV.25 / LV.50 =====
export const CYBER_MECHAS = {
  aegis: {
    id: 'aegis',
    name: 'Aegis-01',
    role: 'Tanker • Tên Lửa Vai & Khiên Phản Đòn',
    image: '/images/robot_mode/mecha_aegis.png',
    color: '#38bdf8',
    accent: '#bae6fd',
    baseStats: { hp: 5600, atk: 540, def: 400, critRate: 14, aspd: 1.05 },
    growth: { hp: 640, atk: 62, def: 48 },
    personalSkill: {
      name: 'Loạt Tên Lửa & Khiên Phản Đòn',
      desc: 'Đầy 100% Năng Lượng: Phóng 4 tên lửa truy đuổi + bật khiên phản 25% ST trong 4s.',
    },
    passives: [
      { unlockLevel: 10, name: 'Giáp Hợp Kim Titan', desc: '+18% Sinh Lực tối đa & -8% ST gánh chịu.' },
      { unlockLevel: 25, name: 'Lá Chắn Đồng Đội', desc: 'Khi Khiên Aegis bật, hồi thêm +10% HP toàn đội.' },
      { unlockLevel: 50, name: 'Pháo Đài Bất Hoại', desc: '+30% Phòng Thủ & tự tạo giáp hấp thụ khi HP < 40%.' },
    ],
  },
  valkyrie: {
    id: 'valkyrie',
    name: 'Valkyrie-X',
    role: 'Xạ Thủ • Bắn Xuyên Giáp & Đánh Dấu Điểm Yếu',
    image: '/images/robot_mode/mecha_valkyrie.png',
    color: '#22d3ee',
    accent: '#a5f3fc',
    baseStats: { hp: 3600, atk: 780, def: 230, critRate: 24, aspd: 1.26 },
    growth: { hp: 380, atk: 90, def: 28 },
    personalSkill: {
      name: 'Xuyên Giáp & Đánh Dấu Điểm Yếu',
      desc: 'Đầy 100% Năng Lượng: Bắn tia Railgun xuyên 50% giáp & gắn dấu Điểm Yếu (+25% ST nhận vào 5s).',
    },
    passives: [
      { unlockLevel: 10, name: 'Ống Ngắm Lượng Tử', desc: '+10% Bạo Kích & +15% Xuyên Giáp.' },
      { unlockLevel: 25, name: 'Truy Kích Điểm Yếu', desc: '+22% ST lên Boss đang có Khiên hoặc đang Vỡ Giáp.' },
      { unlockLevel: 50, name: 'Vệ Tinh Cộng Hưởng', desc: '+35% ST kỹ năng Laser Quỹ Đạo & +20% Tấn Công.' },
    ],
  },
  striker: {
    id: 'striker',
    name: 'Striker-09',
    role: 'Đột Kích • Lướt Song Kiếm 4 Hit & Hút Năng Lượng',
    image: '/images/robot_mode/mecha_striker.png',
    color: '#f97316',
    accent: '#fde047',
    baseStats: { hp: 4000, atk: 840, def: 260, critRate: 30, aspd: 1.42 },
    growth: { hp: 430, atk: 96, def: 31 },
    personalSkill: {
      name: 'Liên Trảm Song Kiếm Plasma (4 Hit)',
      desc: 'Đầy 100% Năng Lượng: Lướt chém 4 nhát liên hoàn bạo kích cao & hút +15% Lò Phản Ứng.',
    },
    passives: [
      { unlockLevel: 10, name: 'Lưỡi Kiếm Siêu Nhiệt', desc: '+20% ST Bạo Kích & +12% Tốc Đánh.' },
      { unlockLevel: 25, name: 'Cướp Năng Lượng', desc: 'Mỗi đòn Bạo Kích hồi thêm +2% Lò Phản Ứng cho Chỉ Huy.' },
      { unlockLevel: 50, name: 'Hóa Thần Quá Tải', desc: '+28% Tấn Công & khi Quá Tải bật, đòn chém chắc chắn Bạo Kích.' },
    ],
  },
};

export const CYBER_MECHA_LIST = Object.values(CYBER_MECHAS);
export const CYBER_MECHA_IDS = Object.keys(CYBER_MECHAS);

// ===== 4 KHE MODULE CHUYÊN BIỆT (NÂNG BẰNG CHIP DỮ LIỆU) =====
export const CYBER_MODULES = {
  nano_armor: {
    id: 'nano_armor',
    name: 'Giáp Nano',
    icon: '🛡️',
    desc: '+11% Sinh Lực & +10% Phòng Thủ/cấp (Khắc chế Boss Pháo/Hạt Nhân).',
  },
  pierce_barrel: {
    id: 'pierce_barrel',
    name: 'Nòng Xuyên Phá',
    icon: '🔫',
    desc: '+13% Tấn Công & +3% Xuyên Giáp/cấp (Phá Khiên Kaiser-Aegis & Viper).',
  },
  reactor_core: {
    id: 'reactor_core',
    name: 'Lõi Lò Phản Ứng',
    icon: '⚛️',
    desc: '+4% Tốc hồi Lò Phản Ứng & +3.5% Tốc Đánh/cấp (Ra chiêu liên tục).',
  },
  emp_amp: {
    id: 'emp_amp',
    name: 'Bộ Khuếch Đại EMP',
    icon: '⚡',
    desc: '+2.2% Bạo Kích & +5% Kháng Hiệu Ứng / ST EMP/cấp (Khắc chế Raijin & Seraph).',
  },
};

export const CYBER_MODULE_LIST = Object.values(CYBER_MODULES);
export const CYBER_MODULE_IDS = Object.keys(CYBER_MODULES);

// ===== 5 KỸ NĂNG CHIẾN THUẬT CHỈ HUY (PHÍM 1 -> 5) =====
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
    desc: 'Vòng khiên lục giác chặn 65% ST trong 4.2s — dùng đỡ Tên Lửa Hạt Nhân ICBM / Pháo Tổng Lực!',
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
    desc: 'Khóa mục tiêu HUD & giáng cột Laser khổng lồ từ vệ tinh phá mạnh Giáp & HP Boss!',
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
    desc: 'Sóng điện tím làm tê liệt Boss 3.2s & NGẮT NGAY chiêu Tụ Lực Đỏ (Bạt Kiếm / ICBM / Chùm Quỹ Đạo)!',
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
    desc: 'Hào quang cam rực quanh 3 chiến cơ: +45% tốc bắn & sát thương trong 6 giây!',
  },
  {
    id: 'nano_repair',
    name: 'Sửa Chữa Nano',
    short: 'SỬA CHỮA NANO',
    key: '5',
    icon: '💚',
    reactorCost: 30,
    cooldownMs: 9500,
    color: '#34d399',
    desc: 'Bơm bầy Drone Nano hồi +30% HP toàn đội & GIẢI SẠCH hiệu ứng Độc Axit / Phóng Xạ!',
  },
];

// ===== 6 KHU VỰC × 10 ẢI = 60 ẢI + 6 ĐẠI BOSS ĐẶC TRƯNG =====
export const ROBOT_MAPS = [
  {
    id: 'sea_outpost',
    order: 1,
    name: 'Đông Nam Á',
    subtitle: 'Vùng Rừng Axit & Căn Cứ Tân Thủ',
    x: 78,
    y: 56,
    accent: '#34d399',
    basePower: 3400,
    powerStep: 780,
    baseBossHp: 16000,
    baseBossAtk: 310,
    baseTitan: 95,
    baseChips: 16,
    bossCores: 24,
    afkTitanPerStage: 14,
    afkChipsPerStage: 2.4,
    boss: {
      id: 'viper_mk4',
      name: 'Viper-MK4',
      title: 'Cơ Giáp Độc Xà Đông Nam Á',
      image: '/images/robot_mode/boss_sea.png',
      accent: '#22c55e',
      mechanics: 'Pháo Axit rút máu/giây • Bẫy Độc • Hồi Giáp Pha 2 (Khuyên dùng Sửa Chữa Nano)',
      signatureHint: 'Dùng 💚 Sửa Chữa Nano để giải Độc Axit!',
    },
  },
  {
    id: 'east_asia_neon',
    order: 2,
    name: 'Đông Á',
    subtitle: 'Siêu Đô Thị Neon & Lôi Điện',
    x: 84,
    y: 35,
    accent: '#a855f7',
    basePower: 13500,
    powerStep: 1950,
    baseBossHp: 46000,
    baseBossAtk: 680,
    baseTitan: 175,
    baseChips: 28,
    bossCores: 40,
    afkTitanPerStage: 24,
    afkChipsPerStage: 4.0,
    boss: {
      id: 'raijin_ronin',
      name: 'Raijin-Ronin',
      title: 'Lôi Thần Võ Sĩ Đạo Cyber',
      image: '/images/robot_mode/boss_eastasia.png',
      accent: '#c084fc',
      mechanics: 'Kiếm Quang Tím • Vòng Trống Sét Tê Liệt • Tụ Lực Bạt Kiếm (cảnh báo đỏ 2.5s)',
      signatureHint: 'Bấm ⚡ Xung EMP khi cảnh báo đỏ 2.5s để NGẮT chiêu Bạt Kiếm!',
    },
  },
  {
    id: 'eu_iron_fortress',
    order: 3,
    name: 'Châu Âu',
    subtitle: 'Pháo Đài Thép Hoàng Gia',
    x: 52,
    y: 28,
    accent: '#60a5fa',
    basePower: 36000,
    powerStep: 4200,
    baseBossHp: 118000,
    baseBossAtk: 1280,
    baseTitan: 290,
    baseChips: 46,
    bossCores: 64,
    afkTitanPerStage: 38,
    afkChipsPerStage: 6.2,
    boss: {
      id: 'kaiser_aegis',
      name: 'Kaiser-Aegis',
      title: 'Thiết Giáp Hoàng Đế Châu Âu',
      image: '/images/robot_mode/boss_europe.png',
      accent: '#60a5fa',
      mechanics: 'Khiên Pháo Đài giảm 60% ST • Mưa Đạn 6 Nòng • Chùy Chấn Động',
      signatureHint: 'Nâng 🔫 Nòng Xuyên Phá & dùng 🛰️ Laser Quỹ Đạo phá Khiên Pháo Đài!',
    },
  },
  {
    id: 'na_reactor',
    order: 4,
    name: 'Bắc Mỹ',
    subtitle: 'Khu Liên Hợp Lò Hạt Nhân',
    x: 22,
    y: 34,
    accent: '#fbbf24',
    basePower: 82000,
    powerStep: 7800,
    baseBossHp: 265000,
    baseBossAtk: 2250,
    baseTitan: 460,
    baseChips: 72,
    bossCores: 96,
    afkTitanPerStage: 58,
    afkChipsPerStage: 9.2,
    boss: {
      id: 'hyperion_nuke',
      name: 'Hyperion-Nuke',
      title: 'Khổng Lồ Hạt Nhân Bắc Mỹ',
      image: '/images/robot_mode/boss_northamerica.png',
      accent: '#f59e0b',
      mechanics: 'Sóng Phóng Xạ giảm Thủ • Đếm ngược ICBM Hạt Nhân • Quá Nhiệt +50% Công',
      signatureHint: 'Bật 🛡️ Khiên Aegis hoặc ⚡ EMP khi đếm ngược ICBM & 💚 Nano giải Phóng Xạ!',
    },
  },
  {
    id: 'orbital_station',
    order: 5,
    name: 'Trạm Quỹ Đạo',
    subtitle: 'Vành Đai Vệ Tinh Thiên Thần',
    x: 42,
    y: 16,
    accent: '#22d3ee',
    basePower: 168000,
    powerStep: 14500,
    baseBossHp: 560000,
    baseBossAtk: 3750,
    baseTitan: 720,
    baseChips: 112,
    bossCores: 140,
    afkTitanPerStage: 86,
    afkChipsPerStage: 13.5,
    boss: {
      id: 'seraph_zero',
      name: 'Seraph-Zero',
      title: 'Thiên Sứ Cơ Giới Quỹ Đạo',
      image: '/images/robot_mode/boss_orbital.png',
      accent: '#22d3ee',
      mechanics: '6 Pháo Phễu Laser bắn chéo • Thanh Tẩy hồi máu • Chùm Sáng Quỹ Đạo toàn sàn',
      signatureHint: 'Dùng ⚡ Xung EMP ngắt Thanh Tẩy hồi máu & Chùm Sáng Quỹ Đạo!',
    },
  },
  {
    id: 'titan_omega_core',
    order: 6,
    name: 'Lõi Titan-Omega',
    subtitle: 'Đại Bản Doanh Tối Thượng Hành Tinh',
    x: 56,
    y: 52,
    accent: '#f97316',
    basePower: 325000,
    powerStep: 26000,
    baseBossHp: 1150000,
    baseBossAtk: 6100,
    baseTitan: 1150,
    baseChips: 175,
    bossCores: 220,
    afkTitanPerStage: 130,
    afkChipsPerStage: 20,
    boss: {
      id: 'titan_omega',
      name: 'Titan-Omega',
      title: 'Chúa Tể Lõi Cơ Giới Hành Tinh',
      image: '/images/robot_mode/mecha_boss.png',
      accent: '#f97316',
      mechanics: 'Pháo Plasma Đôi • Bão Sét Đỏ • Lõi Hủy Diệt Omega (2 Pha siêu cường)',
      signatureHint: 'Phối hợp đủ 5 Kỹ Năng Chiến Thuật & nâng Mecha Lv.60+ để sống sót!',
    },
  },
];

export const ROBOT_MAP_BY_ID = Object.fromEntries(ROBOT_MAPS.map((m) => [m.id, m]));

/**
 * Tạo cấu hình chi tiết cho từng ải trong tổng số 60 ải (6 Map × 10 Ải).
 */
export function getRobotStageConfig(mapId, stageNum = 1) {
  const map = ROBOT_MAP_BY_ID[mapId] || ROBOT_MAPS[0];
  const stage = Math.max(1, Math.min(STAGES_PER_MAP, Math.floor(Number(stageNum) || 1)));
  const isMiniBoss = stage === 5;
  const isGrandBoss = stage === 10;
  const isElite = stage >= 6 && stage <= 9;

  const stageIdx = stage - 1;
  const multHp = isGrandBoss ? 2.45 : isMiniBoss ? 1.55 : isElite ? 1.2 + (stage - 6) * 0.14 : 0.65 + stageIdx * 0.16;
  const multAtk = isGrandBoss ? 1.55 : isMiniBoss ? 1.25 : 0.72 + stageIdx * 0.085;
  const multPow = isGrandBoss ? 1.22 : isMiniBoss ? 1.08 : 1.0;

  const recommendedPower = Math.round((map.basePower + map.powerStep * stageIdx) * multPow);
  const bossHp = Math.round(map.baseBossHp * multHp);
  const bossAtk = Math.round(map.baseBossAtk * multAtk);
  const shieldMax = isGrandBoss ? Math.round(bossHp * 0.22) : isMiniBoss ? Math.round(bossHp * 0.3) : 0;

  const rewardTitan = Math.round(map.baseTitan * (1 + stageIdx * 0.16) * (isGrandBoss ? 1.65 : isMiniBoss ? 1.25 : 1));
  const rewardChips = Math.round(map.baseChips * (1 + stageIdx * 0.16) * (isGrandBoss ? 1.6 : isMiniBoss ? 1.25 : 1));
  // Lõi Lượng Tử chỉ rơi từ Ải 5 (nhỏ) và Ải 10 Đại Boss (chính — giới hạn 3 lần càn quét/ngày)!
  const rewardCores = isGrandBoss ? map.bossCores : isMiniBoss ? Math.round(map.bossCores * 0.25) : 0;

  let tierLabel = 'Đội Hình Cơ Giới';
  let enemyName = `Đội Tuần Tra ${map.name} #${stage}`;
  let enemyArchetype = 'normal';
  if (isGrandBoss) {
    tierLabel = 'ĐẠI BOSS KHU VỰC (2 PHA)';
    enemyName = map.boss.name;
    enemyArchetype = 'grand_boss';
  } else if (isMiniBoss) {
    tierLabel = 'MINI-BOSS GIÁP NĂNG LƯỢNG';
    enemyName = `Chỉ Huy Tiền Đồn ${map.name}`;
    enemyArchetype = 'mini_boss';
  } else if (isElite) {
    tierLabel = 'ĐỘI HÌNH TINH ANH (PHÁO + DRONE HỒI MÁU)';
    enemyName = `Biệt Đội Tinh Anh ${map.name} #${stage}`;
    enemyArchetype = 'elite';
  }

  return {
    key: `${map.id}:${stage}`,
    mapId: map.id,
    mapOrder: map.order,
    mapName: map.name,
    stage,
    globalStageNumber: (map.order - 1) * STAGES_PER_MAP + stage,
    isMiniBoss,
    isGrandBoss,
    isElite,
    enemyArchetype,
    tierLabel,
    enemyName,
    bossId: map.boss.id,
    bossName: enemyName,
    bossImage: map.boss.image,
    accent: map.accent,
    mechanics: isGrandBoss
      ? map.boss.mechanics
      : isMiniBoss
      ? 'Có thanh Giáp Năng Lượng hấp thụ ST & bắn pháo tầm xa.'
      : isElite
      ? 'Đội tinh anh gồm pháo hạng nặng, khiên chắn & Drone hồi máu mỗi 4s.'
      : 'Đội cơ giới tiêu chuẩn trấn giữ tuyến ngoài.',
    signatureHint: isGrandBoss ? map.boss.signatureHint : '',
    recommendedPower,
    bossHp,
    bossAtk,
    shieldMax,
    rewardTitan,
    rewardChips,
    rewardCores,
  };
}

/**
 * Chi phí nâng Level Chiến Cơ (Lv.1 -> Lv.100) bằng Hợp Kim Titan.
 */
export function getCyberMechaUpgradeCost(level = 1) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return Math.round(50 * Math.pow(1.135, lv - 1) + lv * 14);
}

/**
 * Chi phí nâng Module chuyên biệt (Lv.1 -> Lv.30) bằng Chip Dữ Liệu.
 */
export function getCyberModuleUpgradeCost(level = 1) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  return Math.round(14 * Math.pow(1.22, lv - 1) + lv * 5);
}

export function computeCyberMechaStats(mechaId, state = {}) {
  const def = CYBER_MECHAS[mechaId] || CYBER_MECHAS.aegis;
  const lv = Math.max(1, Math.min(MAX_ROBOT_MECHA_LEVEL, Math.floor(Number(state.level) || 1)));
  const mods = state.modules || {};
  const mNano = Math.max(1, Math.min(MAX_ROBOT_MODULE_LEVEL, Math.floor(Number(mods.nano_armor) || 1)));
  const mPierce = Math.max(
    1,
    Math.min(MAX_ROBOT_MODULE_LEVEL, Math.floor(Number(mods.pierce_barrel ?? mods.plasma_barrel) || 1))
  );
  const mReactor = Math.max(
    1,
    Math.min(MAX_ROBOT_MODULE_LEVEL, Math.floor(Number(mods.reactor_core ?? mods.reflex_chip) || 1))
  );
  const mEmp = Math.max(1, Math.min(MAX_ROBOT_MODULE_LEVEL, Math.floor(Number(mods.emp_amp) || 1)));

  const d = lv - 1;
  // Đường cong tăng trưởng mạnh dần lên Lv.100 để đáp ứng 60 ải
  const tierScale = 1 + Math.pow(d / 20, 1.55) * 0.85;

  let hpMult = 1 + (mNano - 1) * 0.11;
  let defMult = 1 + (mNano - 1) * 0.1;
  let atkMult = 1 + (mPierce - 1) * 0.13;
  let critBonus = (mEmp - 1) * 2.2;
  let aspdMult = 1 + (mReactor - 1) * 0.035;
  let armorPen = (mPierce - 1) * 3;
  let reactorRegenBonus = (mReactor - 1) * 4;
  let empBonusPct = (mEmp - 1) * 5;

  // Nội tại mở khóa theo mốc Lv.10 / Lv.25 / Lv.50
  const unlockedPassives = (def.passives || []).filter((p) => lv >= p.unlockLevel);
  if (mechaId === 'aegis') {
    if (lv >= 10) hpMult += 0.18;
    if (lv >= 50) defMult += 0.3;
  } else if (mechaId === 'valkyrie') {
    if (lv >= 10) {
      critBonus += 10;
      armorPen += 15;
    }
    if (lv >= 50) atkMult += 0.2;
  } else if (mechaId === 'striker') {
    if (lv >= 10) aspdMult += 0.12;
    if (lv >= 50) atkMult += 0.28;
  }

  const hp = Math.round((def.baseStats.hp + def.growth.hp * d) * tierScale * hpMult);
  const defVal = Math.round((def.baseStats.def + def.growth.def * d) * tierScale * defMult);
  const atk = Math.round((def.baseStats.atk + def.growth.atk * d) * tierScale * atkMult);
  const critRate = Number(Math.min(90, def.baseStats.critRate + critBonus).toFixed(1));
  const aspd = Number(Math.min(3.1, def.baseStats.aspd * aspdMult).toFixed(2));
  const power = Math.round(
    hp * 0.42 +
      atk * 4.5 +
      defVal * 2.6 +
      critRate * 60 +
      armorPen * 75 +
      empBonusPct * 40 +
      aspd * 700 +
      unlockedPassives.length * 1400
  );

  return {
    id: def.id,
    name: def.name,
    role: def.role,
    image: def.image,
    color: def.color,
    level: lv,
    modules: {
      nano_armor: mNano,
      pierce_barrel: mPierce,
      reactor_core: mReactor,
      emp_amp: mEmp,
    },
    personalSkill: def.personalSkill,
    passives: def.passives,
    unlockedPassives,
    hp,
    atk,
    def: defVal,
    critRate,
    aspd,
    armorPen: Math.min(85, Math.round(armorPen)),
    reactorRegenBonus,
    empBonusPct,
    power,
  };
}

export function computeCyberSquadSummary(cyberProfile = {}) {
  const mechasState = cyberProfile.mechas || {};
  const units = CYBER_MECHA_IDS.map((id) => computeCyberMechaStats(id, mechasState[id] || {}));
  const totalPower = units.reduce((s, u) => s + u.power, 0);
  const reactorSpeedPct = Math.round(units.reduce((s, u) => s + (u.reactorRegenBonus || 0), 0) / 3);
  const empPowerPct = Math.round(units.reduce((s, u) => s + (u.empBonusPct || 0), 0) / 3);
  return { units, totalPower, reactorSpeedPct, empPowerPct };
}

/**
 * Đếm tổng số ải đã vượt (0..60) và mốc cao nhất (VD: "Châu Âu - Ải 6").
 */
export function summarizeCampaignProgress(clearedStages = {}) {
  let totalCleared = 0;
  let highestMap = ROBOT_MAPS[0];
  let highestStage = 0;

  for (const m of ROBOT_MAPS) {
    const c = Math.max(0, Math.min(STAGES_PER_MAP, Math.floor(Number(clearedStages?.[m.id]) || 0)));
    totalCleared += c;
    if (c > 0) {
      highestMap = m;
      highestStage = c;
    }
  }

  return {
    totalCleared,
    maxStages: TOTAL_CAMPAIGN_STAGES,
    highestMapId: highestMap.id,
    highestMapName: highestMap.name,
    highestStage,
    label: totalCleared === 0 ? 'Chưa vượt ải' : `${highestMap.name} - Ải ${highestStage}`,
  };
}
