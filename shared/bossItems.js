/**
 * shared/bossItems.js — Hệ thống Trang Bị 6 Ô, Phẩm Chất N/R/SR/SSR, Cường Hóa +0..+15,
 * Tách Đồ, Quy Tắc Drop Nghiêm Ngặt (Boss CHỈ rơi N 70% / R 30%) và Shop Boss Riêng (100% Hồn Boss).
 */

import { BOSS_CLASSES, getBaseClassStatsAtLevel } from './bossClasses.js';

export const MAX_ENHANCE_LEVEL = 15;

export const EQUIP_SLOTS = {
  weapon: { id: 'weapon', name: 'Vũ Khí', icon: '⚔️', mainStat: 'atk', mainLabel: 'Tấn Công', side: 'left' },
  helmet: { id: 'helmet', name: 'Mũ / Khôi', icon: '🪖', mainStat: 'hp', mainLabel: 'Sinh Lực', side: 'left' },
  armor: { id: 'armor', name: 'Áo Giáp', icon: '🛡️', mainStat: 'def', mainLabel: 'Phòng Thủ', side: 'left' },
  boots: { id: 'boots', name: 'Giày / Hài', icon: '🥾', mainStat: 'aspd', mainLabel: 'Tốc Đánh', side: 'right' },
  ring: { id: 'ring', name: 'Nhẫn', icon: '💍', mainStat: 'critRate', mainLabel: 'Bạo Kích', side: 'right' },
  artifact: { id: 'artifact', name: 'Pháp Bảo', icon: '🔮', mainStat: 'critDmg', mainLabel: 'ST Bạo', side: 'right' },
};

export const EQUIP_SLOT_LIST = Object.values(EQUIP_SLOTS);
export const EQUIP_SLOT_IDS = Object.keys(EQUIP_SLOTS);

export const ITEM_RARITIES = {
  N: {
    id: 'N',
    name: 'Thường',
    color: '#9ca3af',
    border: '#6b7280',
    bg: 'linear-gradient(135deg, rgba(55,65,81,0.75), rgba(17,24,39,0.92))',
    glow: 'rgba(156, 163, 175, 0.35)',
    mainMult: 1.0,
    subCount: 1,
    salvageSouls: 18,
    salvageStones: 2,
  },
  R: {
    id: 'R',
    name: 'Hiếm',
    color: '#38bdf8',
    border: '#0ea5e9',
    bg: 'linear-gradient(135deg, rgba(12,74,110,0.85), rgba(15,23,42,0.94))',
    glow: 'rgba(56, 189, 248, 0.5)',
    mainMult: 1.55,
    subCount: 2,
    salvageSouls: 48,
    salvageStones: 6,
  },
  SR: {
    id: 'SR',
    name: 'Sử Thi',
    color: '#c084fc',
    border: '#a855f7',
    bg: 'linear-gradient(135deg, rgba(88,28,135,0.88), rgba(24,10,44,0.95))',
    glow: 'rgba(168, 85, 247, 0.68)',
    mainMult: 2.35,
    subCount: 3,
    salvageSouls: 165,
    salvageStones: 18,
  },
  SSR: {
    id: 'SSR',
    name: 'Truyền Thuyết',
    color: '#fde047',
    border: '#f59e0b',
    bg: 'linear-gradient(135deg, rgba(146,64,14,0.9), rgba(45,14,8,0.96))',
    glow: 'rgba(245, 158, 11, 0.85)',
    mainMult: 3.45,
    subCount: 4,
    salvageSouls: 480,
    salvageStones: 55,
  },
};

export const STAT_LABELS = {
  hp: { label: 'Sinh Lực', icon: '❤️', suffix: '' },
  atk: { label: 'Tấn Công', icon: '⚔️', suffix: '' },
  def: { label: 'Phòng Thủ', icon: '🛡️', suffix: '' },
  critRate: { label: 'Bạo Kích', icon: '💥', suffix: '%' },
  critDmg: { label: 'ST Bạo', icon: '🔥', suffix: '%' },
  aspd: { label: 'Tốc Đánh', icon: '⚡', suffix: '' },
  armorPen: { label: 'Xuyên Giáp', icon: '🔱', suffix: '%' },
};

const BASE_MAIN_BY_SLOT = {
  weapon: 240,
  helmet: 1550,
  armor: 145,
  boots: 0.08,
  ring: 5.5,
  artifact: 18,
};

const SUBSTAT_POOL = [
  { key: 'atk', base: 46 },
  { key: 'hp', base: 360 },
  { key: 'def', base: 34 },
  { key: 'critRate', base: 2.4 },
  { key: 'critDmg', base: 6.5 },
  { key: 'aspd', base: 0.03 },
  { key: 'armorPen', base: 3.0 },
];

const DROP_NAMES = {
  N: {
    weapon: ['Trường Kiếm Thép Đen', 'Chiến Thương Rèn Thô', 'Cung Gỗ Dung Nham', 'Đoản Kiếm Hắc Thiết'],
    helmet: ['Khôi Sắt Chiến Binh', 'Mũ Trùm Du Hiệp', 'Trâm Ngọc Hộ Thân'],
    armor: ['Giáp Xích Hắc Diện', 'Áo Da Hỏa Thú', 'Đạo Bào Đá Cứng'],
    boots: ['Hài Chiến Thép Đen', 'Ủng Hành Quân Nhanh', 'Hài Vải Luyện Khí'],
    ring: ['Nhẫn Đá Dung Nham', 'Nhẫn Đồng Cổ', 'Nhẫn Bạc Hộ Mệnh'],
    artifact: ['Ngọc Bội Hỏa Tinh', 'Ấn Đá Cổ Xưa', 'Bùa Luyện Công'],
  },
  R: {
    weapon: ['Hỏa Diệm Trọng Kiếm', 'Lôi Quang Tinh Cung', 'Huyết Long Chiến Thương', 'Tử Ảnh Song Nhận'],
    helmet: ['Long Văn Chiến Khôi', 'Mũ Trùm Lôi Ảnh', 'Quán Miện Thanh Ngọc'],
    armor: ['Hắc Long Lân Giáp', 'Áo Choàng Bão Tố', 'Tiên Vân Hộ Tâm Giáp'],
    boots: ['Tật Phong Chiến Hài', 'Hài Đạp Hỏa', 'Bộ Pháp Lôi Điện'],
    ring: ['Nhẫn Long Huyết', 'Nhẫn Tinh Lôi', 'Nhẫn Hư Không'],
    artifact: ['Hỏa Châu Cửu Chuyển', 'Lôi Ấn Cổ Thần', 'Ngọc Bát Quái Linh'],
  },
};

// ===== SHOP BOSS RIÊNG: 6 MÓN SR + 6 THẦN BINH SSR + VẬT PHẨM (100% HỒN BOSS) =====
export const BOSS_SHOP_SR_ITEMS = [
  {
    shopId: 'sr_weapon',
    slot: 'weapon',
    rarity: 'SR',
    name: 'Phần Viêm Long Nha Kiếm',
    priceSouls: 380,
    setKey: 'sr_hellfire',
    mainValue: Math.round(BASE_MAIN_BY_SLOT.weapon * ITEM_RARITIES.SR.mainMult),
    substats: [
      { key: 'critRate', value: 5.5 },
      { key: 'critDmg', value: 16 },
      { key: 'armorPen', value: 7 },
    ],
  },
  {
    shopId: 'sr_helmet',
    slot: 'helmet',
    rarity: 'SR',
    name: 'Địa Ngục Ma Long Khôi',
    priceSouls: 320,
    setKey: 'sr_hellfire',
    mainValue: Math.round(BASE_MAIN_BY_SLOT.helmet * ITEM_RARITIES.SR.mainMult),
    substats: [
      { key: 'def', value: 85 },
      { key: 'atk', value: 110 },
      { key: 'critRate', value: 4.0 },
    ],
  },
  {
    shopId: 'sr_armor',
    slot: 'armor',
    rarity: 'SR',
    name: 'Hắc Diệm Long Lân Giáp',
    priceSouls: 340,
    setKey: 'sr_hellfire',
    mainValue: Math.round(BASE_MAIN_BY_SLOT.armor * ITEM_RARITIES.SR.mainMult),
    substats: [
      { key: 'hp', value: 1150 },
      { key: 'atk', value: 105 },
      { key: 'armorPen', value: 6 },
    ],
  },
  {
    shopId: 'sr_boots',
    slot: 'boots',
    rarity: 'SR',
    name: 'Truy Phong Liệt Hỏa Hài',
    priceSouls: 300,
    setKey: 'sr_hellfire',
    mainValue: Number((BASE_MAIN_BY_SLOT.boots * ITEM_RARITIES.SR.mainMult).toFixed(2)),
    substats: [
      { key: 'atk', value: 115 },
      { key: 'critRate', value: 4.5 },
      { key: 'hp', value: 820 },
    ],
  },
  {
    shopId: 'sr_ring',
    slot: 'ring',
    rarity: 'SR',
    name: 'Nhẫn Ấn Long Hồn',
    priceSouls: 360,
    setKey: 'sr_hellfire',
    mainValue: Number((BASE_MAIN_BY_SLOT.ring * ITEM_RARITIES.SR.mainMult).toFixed(1)),
    substats: [
      { key: 'atk', value: 130 },
      { key: 'critDmg', value: 18 },
      { key: 'aspd', value: 0.06 },
    ],
  },
  {
    shopId: 'sr_artifact',
    slot: 'artifact',
    rarity: 'SR',
    name: 'Hỏa Ngục Chấn Thiên Ấn',
    priceSouls: 400,
    setKey: 'sr_hellfire',
    mainValue: Math.round(BASE_MAIN_BY_SLOT.artifact * ITEM_RARITIES.SR.mainMult),
    substats: [
      { key: 'atk', value: 140 },
      { key: 'critRate', value: 5.0 },
      { key: 'armorPen', value: 8 },
    ],
  },
];

export const BOSS_SHOP_SSR_ITEMS = [
  {
    shopId: 'ssr_weapon',
    slot: 'weapon',
    rarity: 'SSR',
    name: 'Thần Binh: Phần Thiên Diệt Long Kiếm',
    priceSouls: 1450,
    setKey: 'ssr_emperor',
    mainValue: Math.round(BASE_MAIN_BY_SLOT.weapon * ITEM_RARITIES.SSR.mainMult),
    substats: [
      { key: 'critRate', value: 8.5 },
      { key: 'critDmg', value: 26 },
      { key: 'armorPen', value: 12 },
      { key: 'aspd', value: 0.09 },
    ],
    specialPassive: {
      id: 'fire_burst',
      label: '🔥 Nổ Hỏa Thần: Mọi đòn đánh có 35% tỷ lệ nổ thêm +25% Sát Thương Lửa!',
      fireBurstChance: 0.35,
      fireBurstPct: 0.25,
    },
  },
  {
    shopId: 'ssr_helmet',
    slot: 'helmet',
    rarity: 'SSR',
    name: 'Thần Khôi: Viêm Đế Long Miện',
    priceSouls: 1050,
    setKey: 'ssr_emperor',
    mainValue: Math.round(BASE_MAIN_BY_SLOT.helmet * ITEM_RARITIES.SSR.mainMult),
    substats: [
      { key: 'atk', value: 210 },
      { key: 'def', value: 145 },
      { key: 'critRate', value: 6.5 },
      { key: 'critDmg', value: 18 },
    ],
    specialPassive: {
      id: 'rage_surge',
      label: '⚡ Hấp Thụ Chiến Ý: Mỗi đòn đánh hồi thêm +8 Nộ!',
      extraRagePerHit: 8,
    },
  },
  {
    shopId: 'ssr_armor',
    slot: 'armor',
    rarity: 'SSR',
    name: 'Thần Giáp: Bất Diệt Hắc Long Bào',
    priceSouls: 1120,
    setKey: 'ssr_emperor',
    mainValue: Math.round(BASE_MAIN_BY_SLOT.armor * ITEM_RARITIES.SSR.mainMult),
    substats: [
      { key: 'hp', value: 2100 },
      { key: 'atk', value: 195 },
      { key: 'armorPen', value: 10 },
      { key: 'critDmg', value: 20 },
    ],
    specialPassive: {
      id: 'armor_shred',
      label: '🛡️ Phá Hủy Hắc Diện: Tăng +25% Sát Thương Phá Giáp Boss!',
      armorBreakBonusPct: 0.25,
    },
  },
  {
    shopId: 'ssr_boots',
    slot: 'boots',
    rarity: 'SSR',
    name: 'Thần Hài: Cửu Thiên Lôi Bộ',
    priceSouls: 980,
    setKey: 'ssr_emperor',
    mainValue: Number((BASE_MAIN_BY_SLOT.boots * ITEM_RARITIES.SSR.mainMult).toFixed(2)),
    substats: [
      { key: 'atk', value: 200 },
      { key: 'critRate', value: 7.0 },
      { key: 'critDmg', value: 16 },
      { key: 'hp', value: 1500 },
    ],
    specialPassive: {
      id: 'cdr_skill1',
      label: '🌀 Thần Tốc: Giảm 18% thời gian hồi Chiêu 1!',
      skill1CdrPct: 0.18,
    },
  },
  {
    shopId: 'ssr_ring',
    slot: 'ring',
    rarity: 'SSR',
    name: 'Thần Giới: Nhẫn Chúa Tể Dung Nham',
    priceSouls: 1220,
    setKey: 'ssr_emperor',
    mainValue: Number((BASE_MAIN_BY_SLOT.ring * ITEM_RARITIES.SSR.mainMult).toFixed(1)),
    substats: [
      { key: 'atk', value: 245 },
      { key: 'critDmg', value: 28 },
      { key: 'armorPen', value: 10 },
      { key: 'aspd', value: 0.08 },
    ],
    specialPassive: {
      id: 'broken_execute',
      label: '💥 Hành Quyết: Gây thêm +22% Sát Thương khi Boss đang Vỡ Giáp!',
      brokenBonusPct: 0.22,
    },
  },
  {
    shopId: 'ssr_artifact',
    slot: 'artifact',
    rarity: 'SSR',
    name: 'Thần Bảo: Trấn Giới Long Ngọc',
    priceSouls: 1350,
    setKey: 'ssr_emperor',
    mainValue: Math.round(BASE_MAIN_BY_SLOT.artifact * ITEM_RARITIES.SSR.mainMult),
    substats: [
      { key: 'atk', value: 260 },
      { key: 'critRate', value: 8.0 },
      { key: 'armorPen', value: 14 },
      { key: 'hp', value: 1800 },
    ],
    specialPassive: {
      id: 'ulti_overdrive',
      label: '👑 Đỉnh Phong Tuyệt Kỹ: Tăng +25% Sát Thương Tuyệt Kỹ (Ulti)!',
      ultiBonusPct: 0.25,
    },
  },
];

export const BOSS_SHOP_CONSUMABLES = [
  {
    shopId: 'stone_pack_10',
    category: 'consumable',
    name: 'Túi 10 Đá Cường Hóa',
    icon: '💎',
    priceSouls: 90,
    grant: { enhanceStones: 10 },
    desc: 'Nhận ngay 10 Đá Cường Hóa để đập đồ +0 → +15.',
  },
  {
    shopId: 'stone_pack_30',
    category: 'consumable',
    name: 'Rương 30 Đá Cường Hóa',
    icon: '💠',
    priceSouls: 240,
    grant: { enhanceStones: 30 },
    desc: 'Gói tiết kiệm — nhận ngay 30 Đá Cường Hóa.',
  },
  {
    shopId: 'skill_book_1',
    category: 'consumable',
    name: 'Sách Kỹ Năng Sử Thi',
    icon: '📘',
    priceSouls: 120,
    grant: { skillBooks: 1 },
    desc: 'Dùng để nâng cấp Chiêu 1, Nội Tại và Tuyệt Kỹ lên bậc cao.',
  },
  {
    shopId: 'class_change_card',
    category: 'consumable',
    name: 'Thẻ Chuyển Chức',
    icon: '📜',
    priceSouls: 500,
    grant: { classChangeCards: 1 },
    desc: 'Cho phép chuyển sang 1 trong 6 Class khác mà vẫn GIỮ NGUYÊN Level, Túi đồ & Hồn Boss!',
  },
];

export function getShopItemById(shopId) {
  return (
    BOSS_SHOP_SR_ITEMS.find((x) => x.shopId === shopId) ||
    BOSS_SHOP_SSR_ITEMS.find((x) => x.shopId === shopId) ||
    BOSS_SHOP_CONSUMABLES.find((x) => x.shopId === shopId) ||
    null
  );
}

export function getEnhanceCost(item) {
  const lv = Math.max(0, Math.min(MAX_ENHANCE_LEVEL, Math.floor(Number(item?.enhanceLevel) || 0)));
  if (lv >= MAX_ENHANCE_LEVEL) {
    return { stones: 0, souls: 0, successRate: 0, isMax: true };
  }
  const rarMult =
    item?.rarity === 'SSR' ? 1.8 : item?.rarity === 'SR' ? 1.4 : item?.rarity === 'R' ? 1.15 : 1.0;
  const stones = Math.max(2, Math.round((2 + lv * 1.8) * rarMult));
  const souls = Math.max(15, Math.round((18 + lv * 16) * rarMult));
  const successRate = lv < 5 ? 100 : lv < 10 ? 90 - (lv - 5) * 6 : 60 - (lv - 10) * 5;
  return { stones, souls, successRate: Math.max(35, successRate), isMax: false };
}

export function getItemEffectiveMainValue(item) {
  if (!item) return 0;
  const slot = EQUIP_SLOTS[item.slot];
  const base = Number(item.mainValue) || 0;
  const enh = Math.max(0, Math.min(MAX_ENHANCE_LEVEL, Number(item.enhanceLevel) || 0));
  const val = base * (1 + enh * 0.12);
  if (slot?.mainStat === 'aspd') return Number(val.toFixed(2));
  if (slot?.mainStat === 'critRate') return Number(val.toFixed(1));
  return Math.round(val);
}

export function getSalvageReward(item) {
  const r = ITEM_RARITIES[item?.rarity] || ITEM_RARITIES.N;
  const enh = Math.max(0, Number(item?.enhanceLevel) || 0);
  return {
    bossSouls: Math.round(r.salvageSouls + enh * 12),
    enhanceStones: Math.round(r.salvageStones + enh * 1.5),
  };
}

/**
 * QUY TẮC DROP NGHIÊM NGẶT:
 * Boss chết CHỈ ĐƯỢC phép rơi trang bị phẩm chất N (70%) hoặc R (30%).
 * TUYỆT ĐỐI KHÔNG BAO GIỜ rơi SR hay SSR từ Boss!
 */
export function rollBossDropItem(bossLevel = 1, randFn = Math.random, idPrefix = 'drop') {
  const rRoll = randFn();
  const rarity = rRoll < 0.7 ? 'N' : 'R'; // STRICT 70% N / 30% R!
  const rarDef = ITEM_RARITIES[rarity];
  const slotId = EQUIP_SLOT_IDS[Math.floor(randFn() * EQUIP_SLOT_IDS.length) % EQUIP_SLOT_IDS.length];
  const slotDef = EQUIP_SLOTS[slotId];

  const namePool = DROP_NAMES[rarity][slotId] || [`Trang Bị ${slotDef.name}`];
  const name = namePool[Math.floor(randFn() * namePool.length) % namePool.length];

  const lvScale = 1 + Math.min(12, Math.max(0, bossLevel - 1)) * 0.04;
  const variance = 0.92 + randFn() * 0.16;
  const rawMain = BASE_MAIN_BY_SLOT[slotId] * rarDef.mainMult * lvScale * variance;
  const mainValue =
    slotDef.mainStat === 'aspd'
      ? Number(rawMain.toFixed(2))
      : slotDef.mainStat === 'critRate'
      ? Number(rawMain.toFixed(1))
      : Math.round(rawMain);

  // Random substats (1 cho N, 2 cho R)
  const candidates = SUBSTAT_POOL.filter((s) => s.key !== slotDef.mainStat);
  const picked = [];
  const used = new Set();
  while (picked.length < rarDef.subCount && used.size < candidates.length) {
    const c = candidates[Math.floor(randFn() * candidates.length) % candidates.length];
    if (used.has(c.key)) continue;
    used.add(c.key);
    const sv = c.base * rarDef.mainMult * (0.85 + randFn() * 0.3);
    picked.push({
      key: c.key,
      value:
        c.key === 'aspd'
          ? Number(sv.toFixed(2))
          : c.key === 'critRate'
          ? Number(sv.toFixed(1))
          : Math.round(sv),
    });
  }

  return {
    uid: `${idPrefix}_${Date.now()}_${Math.floor(randFn() * 1e6)}`,
    slot: slotId,
    rarity,
    name,
    enhanceLevel: 0,
    mainStat: slotDef.mainStat,
    mainValue,
    substats: picked,
    setKey: null,
    specialPassive: null,
    createdAt: Date.now(),
  };
}

export function createItemInstanceFromShop(shopDef, randFn = Math.random) {
  const slotDef = EQUIP_SLOTS[shopDef.slot];
  return {
    uid: `shop_${shopDef.shopId}_${Date.now()}_${Math.floor(randFn() * 1e6)}`,
    shopId: shopDef.shopId,
    slot: shopDef.slot,
    rarity: shopDef.rarity,
    name: shopDef.name,
    enhanceLevel: 0,
    mainStat: slotDef.mainStat,
    mainValue: shopDef.mainValue,
    substats: (shopDef.substats || []).map((s) => ({ ...s })),
    setKey: shopDef.setKey || null,
    specialPassive: shopDef.specialPassive ? { ...shopDef.specialPassive } : null,
    createdAt: Date.now(),
  };
}

export function formatStatValue(key, val) {
  const n = Number(val) || 0;
  if (key === 'aspd') return n.toFixed(2);
  if (key === 'critRate') return `${n.toFixed(1)}%`;
  if (key === 'critDmg' || key === 'armorPen') return `${Math.round(n)}%`;
  return Math.floor(n).toLocaleString('vi-VN');
}

/**
 * Tính toán toàn bộ 6 Thuộc Tính + Xuyên Giáp + Set Bonus + Hào Quang + Lực Chiến (Combat Power).
 */
export function computeBossCharacterStats(bossProfile = {}) {
  const classId = BOSS_CLASSES[bossProfile?.classId] ? bossProfile.classId : 'knight';
  const level = Math.max(1, Math.floor(Number(bossProfile?.level) || 1));
  const base = getBaseClassStatsAtLevel(classId, level);

  const stats = {
    hp: base.hp,
    atk: base.atk,
    def: base.def,
    critRate: base.critRate,
    critDmg: base.critDmg,
    aspd: base.aspd,
    armorPen: base.armorPen,
  };

  const equipped = bossProfile?.equipped && typeof bossProfile.equipped === 'object' ? bossProfile.equipped : {};
  let srOrHigherCount = 0;
  let ssrCount = 0;
  const ssrPassives = [];

  for (const slotId of EQUIP_SLOT_IDS) {
    const item = equipped[slotId];
    if (!item) continue;
    const slotDef = EQUIP_SLOTS[slotId];
    const mainKey = item.mainStat || slotDef.mainStat;
    const effMain = getItemEffectiveMainValue(item);
    if (stats[mainKey] !== undefined) {
      stats[mainKey] += effMain;
    }

    for (const sub of item.substats || []) {
      if (stats[sub.key] !== undefined) {
        stats[sub.key] += Number(sub.value) || 0;
      }
    }

    if (item.rarity === 'SR' || item.rarity === 'SSR') srOrHigherCount += 1;
    if (item.rarity === 'SSR') {
      ssrCount += 1;
      if (item.specialPassive) ssrPassives.push(item.specialPassive);
    }
  }

  // Kích hoạt Bộ 2 / Bộ 4 món (SR hoặc SSR đều tính cộng dồn bộ Sử Thi+)
  const setBonuses = [];
  if (srOrHigherCount >= 2) {
    stats.atk = Math.round(stats.atk * 1.1);
    stats.critRate += 5;
    setBonuses.push('Bộ 2 món SR+: +10% Công, +5% Bạo Kích');
  }
  if (srOrHigherCount >= 4) {
    stats.atk = Math.round(stats.atk * 1.12);
    stats.critRate += 7;
    stats.critDmg += 25;
    setBonuses.push('Bộ 4 món SR+: +12% Công, +7% Bạo, +25% ST Bạo');
  }
  if (ssrCount >= 2) {
    stats.atk = Math.round(stats.atk * 1.1);
    stats.armorPen += 8;
    setBonuses.push('Bộ 2 Thần Binh SSR: +10% Công, +8% Xuyên Giáp');
  }

  // Cộng điểm từ cấp Kỹ Năng
  const sk = bossProfile?.skillLevels || { basic: 1, skill1: 1, passive: 1, ulti: 1 };
  const skillPowerBonus =
    ((sk.basic || 1) - 1) * 420 +
    ((sk.skill1 || 1) - 1) * 580 +
    ((sk.passive || 1) - 1) * 950 +
    ((sk.ulti || 1) - 1) * 1250;

  // Chuẩn hóa làm tròn & trần hợp lý
  stats.hp = Math.round(stats.hp);
  stats.atk = Math.round(stats.atk);
  stats.def = Math.round(stats.def);
  stats.critRate = Number(Math.min(92, stats.critRate).toFixed(1));
  stats.critDmg = Math.round(stats.critDmg);
  stats.aspd = Number(Math.min(2.6, stats.aspd).toFixed(2));
  stats.armorPen = Math.min(80, Math.round(stats.armorPen));

  // Tổng Lực Chiến (Combat Power)
  const combatPower = Math.round(
    stats.hp * 0.48 +
      stats.atk * 7.8 +
      stats.def * 4.2 +
      stats.critRate * 165 +
      (stats.critDmg - 100) * 52 +
      stats.aspd * 1850 +
      stats.armorPen * 120 +
      skillPowerBonus
  );

  // Bậc hào quang nhân vật trên sân đấu
  const auraTier = ssrCount >= 1 ? 'SSR' : srOrHigherCount >= 2 ? 'SR' : 'NONE';

  return {
    ...stats,
    combatPower,
    srOrHigherCount,
    ssrCount,
    setBonuses,
    ssrPassives,
    auraTier,
    basicCooldownMs: Math.max(420, Math.round(1000 / Math.max(0.75, stats.aspd))),
  };
}
