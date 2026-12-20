/**
 * Phase 18: Vũ Trụ Giới — Thám Hiểm Hố Đen & Cướp Tài Nguyên (Roguelike Extraction)
 * Dùng chung cho cả Server và Client.
 */

export const MAX_VUTRU_UPGRADE_LEVEL = 15;

export const VUTRU_SHIPS = {
  scout_nebula: {
    id: 'scout_nebula',
    name: 'Trinh Sát Tinh Hà',
    shortName: 'Trinh Sát',
    icon: '🚀',
    badge: 'Cân Bằng • Né +10%',
    color: '#a855f7',
    unlockCost: 0,
    desc: 'Phi thuyền cơ động cao, cân bằng công thủ, tăng +10% tỷ lệ né bão trọng lực & lẩn tránh tàu địch.',
    baseHp: 145,
    baseAtk: 34,
    hullMult: 1.0,
    atkMult: 1.0,
    evadeBonus: 0.1,
    lootMult: 1.0,
    pvpBonus: 0,
  },
  dreadnought_void: {
    id: 'dreadnought_void',
    name: 'Chiến Hạm Hố Đen',
    shortName: 'Chiến Hạm',
    icon: '🛸',
    badge: 'Pháo +25% • Chuyên PvP',
    color: '#ec4899',
    unlockCost: 180,
    desc: 'Chiến hạm hỏa lực hạng nặng: +25% sát thương pháo, chuyên săn Hải Tặc và Phục Kích cướp hàng PvP.',
    baseHp: 160,
    baseAtk: 40,
    hullMult: 1.05,
    atkMult: 1.25,
    evadeBonus: 0.02,
    lootMult: 1.08,
    pvpBonus: 0.18,
  },
  harvester_astral: {
    id: 'harvester_astral',
    name: 'Tàu Khai Thác Hư Không',
    shortName: 'Tàu Khai Thác',
    icon: '🛰️',
    badge: 'Khai Thác +30% • Giáp +15%',
    color: '#f59e0b',
    unlockCost: 220,
    desc: 'Khoang chứa siêu rộng gia cố hợp kim: +30% sản lượng khai thác Tinh Thể và +15% HP Vỏ Giáp tối đa.',
    baseHp: 165,
    baseAtk: 32,
    hullMult: 1.15,
    atkMult: 0.96,
    evadeBonus: 0.04,
    lootMult: 1.3,
    pvpBonus: 0,
  },
};

export const VUTRU_SHIP_LIST = Object.values(VUTRU_SHIPS);

export const VUTRU_UPGRADES = {
  hull: {
    key: 'hull',
    name: 'Vỏ Giáp Tinh Vân',
    icon: '🛡️',
    desc: '+25 HP tối đa mỗi cấp, giúp lặn sâu hơn vào tâm Hố Đen.',
    baseCost: 24,
    growth: 1.24,
    maxLevel: MAX_VUTRU_UPGRADE_LEVEL,
  },
  cannon: {
    key: 'cannon',
    name: 'Pháo Phản Vật Chất',
    icon: '⚡',
    desc: '+12 Sát thương pháo mỗi cấp, tiêu diệt Hải Tặc & tàu PvP nhanh hơn.',
    baseCost: 26,
    growth: 1.25,
    maxLevel: MAX_VUTRU_UPGRADE_LEVEL,
  },
  thruster: {
    key: 'thruster',
    name: 'Động Cơ Bước Nhảy',
    icon: '🔥',
    desc: '+3% Tỷ lệ né bão trọng lực và lẩn tránh tàu địch mỗi cấp.',
    baseCost: 22,
    growth: 1.23,
    maxLevel: MAX_VUTRU_UPGRADE_LEVEL,
  },
  scanner: {
    key: 'scanner',
    name: 'Radar Lượng Tử',
    icon: '📡',
    desc: '+10% Hệ số thưởng Tinh Thể & tăng cơ hội rớt Mảnh Thời Không ở tầng sâu.',
    baseCost: 28,
    growth: 1.25,
    maxLevel: MAX_VUTRU_UPGRADE_LEVEL,
  },
};

export const VUTRU_UPGRADE_LIST = Object.values(VUTRU_UPGRADES);

export const NODE_TYPES = {
  crystal_mine: {
    id: 'crystal_mine',
    name: 'Mỏ Tinh Thể',
    icon: '💎',
    riskLevel: 'safe',
    riskLabel: 'An Toàn',
    desc: 'Vành đai giàu Tinh Thể Hố Đen. Khai thác ổn định, chỉ có tỷ lệ nhỏ gặp bão thiên thạch nhẹ.',
    needsDecision: false,
  },
  ancient_wreck: {
    id: 'ancient_wreck',
    name: 'Tàn Tích Cổ',
    icon: '🛸',
    riskLevel: 'risky',
    riskLabel: 'Rủi Ro',
    desc: 'Xác chiến hạm Thượng Cổ trôi dạt. Có thể Cậy Khoang Hàng lấy đại bảo vật hoặc Quét Từ Xa an toàn.',
    needsDecision: true,
    decisions: [
      {
        id: 'pry_cargo',
        label: '🔓 Cậy Khoang Hàng',
        desc: 'Phần thưởng cực lớn + cơ hội rớt Mảnh Thời Không, nhưng có nguy cơ kích hoạt bẫy điện từ!',
        style: 'gold',
      },
      {
        id: 'remote_scan',
        label: '📡 Quét Từ Xa',
        desc: 'Thu thập lượng Tinh Thể nhỏ hơn nhưng hoàn toàn an toàn, không mất Vỏ Giáp.',
        style: 'ghost',
      },
    ],
  },
  pirate_ambush: {
    id: 'pirate_ambush',
    name: 'Hải Tặc Không Gian',
    icon: '☠️',
    riskLevel: 'danger',
    riskLabel: 'Nguy Hiểm',
    desc: 'Hạm đội cướp không gian mai phục! Giao tranh thắng đoạt lượng lớn Tinh Thể & Vàng.',
    needsDecision: false,
  },
  player_signal: {
    id: 'player_signal',
    name: 'Tín Hiệu Tàu Lạ (PvP)',
    icon: '⚔️',
    riskLevel: 'pvp',
    riskLabel: 'PvP Cướp Hàng',
    desc: 'Radar bắt được phi thuyền nhà thám hiểm khác cùng tầng! Chọn Phục Kích cướp hàng hoặc Lẩn Tránh.',
    needsDecision: true,
    decisions: [
      {
        id: 'ambush',
        label: '⚔️ Phục Kích Cướp Hàng',
        desc: 'Giao tranh trực diện: Thắng cướp thưởng cực đậm (+1 PvP Raid), Thua chịu sát thương nặng!',
        style: 'danger',
      },
      {
        id: 'evade',
        label: '💨 Lẩn Tránh',
        desc: 'Dùng Động Cơ Bước Nhảy cắt đuôi tàu địch. Né thành công không mất giọt máu nào.',
        style: 'ghost',
      },
    ],
  },
  repair_beacon: {
    id: 'repair_beacon',
    name: 'Trạm Sửa Chữa Thiên Hà',
    icon: '🔧',
    riskLevel: 'heal',
    riskLabel: 'Hồi Phục',
    desc: 'Đèn hiệu bảo trì tự động ngoài rìa chân trời sự kiện. Hồi phục 35%–45% HP Vỏ Giáp.',
    needsDecision: false,
  },
};

export function getDefaultShipUpgrades() {
  return { hull: 1, cannon: 1, thruster: 1, scanner: 1 };
}

export function getVutruUpgradeCost(upgradeKey, currentLevel = 1) {
  const def = VUTRU_UPGRADES[upgradeKey];
  if (!def) return 999999;
  const lv = Math.max(1, Math.floor(Number(currentLevel) || 1));
  if (lv >= def.maxLevel) return 0;
  return Math.round(def.baseCost * Math.pow(def.growth, lv - 1));
}

const DEPTH_TABLE = [1.0, 1.0, 1.22, 1.5, 1.82, 2.2, 2.6, 3.05, 3.5, 4.0, 4.5];

export function getDepthMultiplier(depth = 1) {
  const d = Math.max(1, Math.floor(Number(depth) || 1));
  if (d < DEPTH_TABLE.length) return DEPTH_TABLE[d];
  return Number((4.5 + (d - 10) * 0.55).toFixed(2));
}

export function calculateShipStats(profile = {}) {
  const shipId = VUTRU_SHIPS[profile?.selectedShip || profile?.selected_ship]
    ? profile?.selectedShip || profile?.selected_ship
    : 'scout_nebula';
  const shipDef = VUTRU_SHIPS[shipId];

  const rawUp = profile?.shipUpgrades || profile?.ship_upgrades || {};
  const upgrades = {
    hull: Math.max(1, Math.min(MAX_VUTRU_UPGRADE_LEVEL, Number(rawUp.hull) || 1)),
    cannon: Math.max(1, Math.min(MAX_VUTRU_UPGRADE_LEVEL, Number(rawUp.cannon) || 1)),
    thruster: Math.max(1, Math.min(MAX_VUTRU_UPGRADE_LEVEL, Number(rawUp.thruster) || 1)),
    scanner: Math.max(1, Math.min(MAX_VUTRU_UPGRADE_LEVEL, Number(rawUp.scanner) || 1)),
  };

  const maxHp = Math.round((shipDef.baseHp + (upgrades.hull - 1) * 25) * shipDef.hullMult);
  const atk = Math.round((shipDef.baseAtk + (upgrades.cannon - 1) * 12) * shipDef.atkMult);
  const evadeChance = Math.min(
    0.78,
    Number((0.12 + shipDef.evadeBonus + (upgrades.thruster - 1) * 0.03).toFixed(3))
  );
  const lootMultiplier = Number(
    (shipDef.lootMult * (1 + (upgrades.scanner - 1) * 0.1)).toFixed(2)
  );
  const shardChanceBonus = Number(((upgrades.scanner - 1) * 0.025).toFixed(3));

  const shipPower = Math.round(
    maxHp * 1.45 + atk * 6.8 + evadeChance * 520 + lootMultiplier * 140
  );

  return {
    shipId,
    shipDef,
    upgrades,
    maxHp,
    atk,
    evadeChance,
    lootMultiplier,
    shardChanceBonus,
    pvpBonus: shipDef.pvpBonus || 0,
    shipPower,
  };
}
