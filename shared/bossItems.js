/**
 * shared/bossItems.js — Hệ thống 120 Trang Bị RPG Chuyên Sâu (N / R / SR / SSR),
 * 5 Bộ Trang Bị (Set 2/4/6), 30 Nội Tại Thần Binh SSR, Thức Tỉnh +10/+15,
 * Tẩy Luyện Dòng Phụ (4 phẩm chất Trắng/Lam/Tím/Vàng MAX),
 * Quy Tắc Drop Nghiêm Ngặt (Boss CHỈ rơi 60 món N 70% / R 30%)
 * và Shop Boss Riêng (30 món SR + 30 Thần Binh SSR + Vật Phẩm, 100% Hồn Boss).
 */

import { BOSS_CLASSES, getBaseClassStatsAtLevel } from './bossClasses.js';

export const MAX_ENHANCE_BY_RARITY = {
  N: 5,
  R: 9,
  SR: 12,
  SSR: 15,
  UR: 20,
};

export const MAX_ENHANCE_LEVEL = 20;
export const CLASS_MISMATCH_PENALTY_PCT = 20;
export const CLASS_MISMATCH_MULT = 0.8;

/**
 * Xác định danh sách Class phù hợp (100% hiệu quả) cho từng món trong 120 trang bị
 * theo đúng tạo hình vũ khí/giáp ở 5 cột. Mặc sai Class sẽ bị giảm 20% hiệu quả chỉ số!
 */
export function getPreferredClassesForTemplate(slot, rarity, col) {
  if (col === 2) return ['archer']; // Cột 2: Cửu Tiêu Lôi Thần (Cung / Giáp Lôi) -> Lôi Đình Xạ Thủ
  if (col === 3) return ['lancer']; // Cột 3: Thái Cổ Thần Hoàng (Thương / Giáp Long) -> Xích Long Thương Thần
  if (col === 4) return ['assassin']; // Cột 4: Vô Ảnh Ma Đế (Song Đao / Giáp Ma) -> Ám Ảnh Sát Thần
  if (col === 5) {
    // Cột 5: Riêng Vũ Khí N_5 (Quyền Sáo) & SR_5 (Găng Dung Nham) là của Cuồng Chiến!
    if (slot === 'weapon' && (rarity === 'N' || rarity === 'SR')) return ['berserker'];
    return ['swordmage']; // Hỗn Nguyên Tiên Tôn -> Thanh Ngọc Kiếm Tiên
  }
  // Cột 1: Phần Thiên Long Đế (Hỏa Long / Dung Nham)
  if (slot === 'weapon' && (rarity === 'N' || rarity === 'SR')) {
    return ['knight', 'swordmage']; // Kiếm thép / Huyết Diễm Ma Kiếm hợp Kỵ Sĩ & Kiếm Tiên
  }
  return ['knight', 'berserker']; // Hỏa Long Kỵ Sĩ & Hổ Diệm Cuồng Chiến
}

export function isItemMatchedForClass(item, classId) {
  if (!item || !classId || !BOSS_CLASSES[classId]) return true;
  const h = hydrateBossItem(item);
  const allowed = Array.isArray(h.preferredClasses) && h.preferredClasses.length > 0
    ? h.preferredClasses
    : getPreferredClassesForTemplate(h.slot, h.rarity, h.col || 1);
  return allowed.includes(classId);
}

export function getItemRecommendedClassesLabel(item) {
  if (!item) return '';
  const h = hydrateBossItem(item);
  const allowed = Array.isArray(h.preferredClasses) && h.preferredClasses.length > 0
    ? h.preferredClasses
    : getPreferredClassesForTemplate(h.slot, h.rarity, h.col || 1);
  return allowed.map((cid) => BOSS_CLASSES[cid]?.name || cid).join(' / ');
}

export const EQUIP_SLOTS = {
  weapon: { id: 'weapon', name: 'Vũ Khí', icon: '⚔️', mainStat: 'atk', mainLabel: 'Tấn Công', side: 'left' },
  helmet: { id: 'helmet', name: 'Mũ / Khôi', icon: '🪖', mainStat: 'hp', mainLabel: 'Sinh Lực', side: 'left' },
  armor: { id: 'armor', name: 'Áo Giáp', icon: '🛡️', mainStat: 'def', mainLabel: 'Phòng Thủ', side: 'left' },
  boots: { id: 'boots', name: 'Giày / Hài', icon: '🥾', mainStat: 'aspdPct', mainLabel: 'Tốc Đánh', side: 'right' },
  ring: { id: 'ring', name: 'Nhẫn', icon: '💍', mainStat: 'critRate', mainLabel: 'Bạo Kích', side: 'right' },
  artifact: { id: 'artifact', name: 'Pháp Bảo', icon: '🔮', mainStat: 'armorPen', mainLabel: 'Xuyên Giáp', side: 'right' },
};

export const EQUIP_SLOT_LIST = Object.values(EQUIP_SLOTS);
export const EQUIP_SLOT_IDS = Object.keys(EQUIP_SLOTS);

export const ITEM_RARITIES = {
  N: {
    id: 'N',
    name: 'Thường',
    color: '#cbd5e1',
    border: '#6b7280',
    bg: 'linear-gradient(135deg, rgba(55,65,81,0.8), rgba(17,24,39,0.95))',
    glow: 'rgba(156, 163, 175, 0.35)',
    maxEnhance: 5,
    subCount: 1,
    salvageSouls: 20,
    salvageStones: 3,
  },
  R: {
    id: 'R',
    name: 'Hiếm',
    color: '#38bdf8',
    border: '#0ea5e9',
    bg: 'linear-gradient(135deg, rgba(12,74,110,0.88), rgba(15,23,42,0.96))',
    glow: 'rgba(56, 189, 248, 0.55)',
    maxEnhance: 9,
    subCount: 2,
    salvageSouls: 55,
    salvageStones: 7,
  },
  SR: {
    id: 'SR',
    name: 'Sử Thi',
    color: '#c084fc',
    border: '#a855f7',
    bg: 'linear-gradient(135deg, rgba(88,28,135,0.9), rgba(24,10,44,0.96))',
    glow: 'rgba(168, 85, 247, 0.72)',
    maxEnhance: 12,
    subCount: 3,
    salvageSouls: 180,
    salvageStones: 22,
  },
  SSR: {
    id: 'SSR',
    name: 'Truyền Thuyết',
    color: '#fde047',
    border: '#f59e0b',
    bg: 'linear-gradient(135deg, rgba(146,64,14,0.92), rgba(45,14,8,0.97))',
    glow: 'rgba(245, 158, 11, 0.88)',
    maxEnhance: 15,
    subCount: 4,
    salvageSouls: 550,
    salvageStones: 65,
  },
  UR: {
    id: 'UR',
    name: 'Siêu Việt Cơ Giới',
    color: '#38bdf8',
    border: '#fde047',
    bg: 'linear-gradient(135deg, rgba(6,182,212,0.92), rgba(147,51,234,0.82) 48%, rgba(234,179,8,0.88))',
    glow: 'rgba(56, 189, 248, 0.98)',
    maxEnhance: 20,
    subCount: 4,
    salvageSouls: 1500,
    salvageStones: 180,
  },
};

export const UR_QUANTUM_MODS = [
  { id: 'quantum_pen', key: 'armorPen', value: 18, label: '⚡ Phá Giáp Lượng Tử: +18% Xuyên Giáp' },
  { id: 'reflex_shield', key: 'dmgReduction', value: 15, label: '🛡️ Khiên Phản Xạ Cơ Giới: +15% Giảm Sát Thương' },
  { id: 'overdrive_boss', key: 'bossDmgPct', value: 25, label: '🔥 Quá Tải Sát Thương Boss: +25% ST Lên Boss' },
  { id: 'hyper_crit', key: 'critDmg', value: 55, label: '💥 Lõi Tụ Bạo Lượng Tử: +55% ST Bạo' },
  { id: 'quantum_reactor', key: 'rageGain', value: 30, label: '🌀 Lò Phản Ứng Siêu Việt: +30% Tốc Độ Tích Nộ' },
];

/**
 * 6 Nội Tại Cơ Giới Lượng Tử Độc Quyền của 30 món UR (phân theo Khe Trang Bị, có hiệu ứng VFX nổ thật trong trận Boss Sử Thi!)
 */
export const UR_QUANTUM_PASSIVES_BY_SLOT = {
  weapon: {
    id: 'ur_quantum_laser',
    name: 'Chùm Laser Lượng Tử',
    procId: 'ur_laser_beam',
    desc: 'Mỗi 4 đòn đánh phóng thêm Chùm Laser Lượng Tử xuyên giáp gây 280% ATK + phát sáng xanh điện!',
    atkPct: 12,
  },
  helmet: {
    id: 'ur_nano_neural',
    name: 'Mạng Lưới Thần Kinh Nano',
    procId: 'ur_nano_regen',
    desc: '+18% Sinh Lực tối đa & tự động phục hồi 6% HP mỗi 5 giây chiến đấu.',
    hpPct: 18,
  },
  armor: {
    id: 'ur_nano_reflect',
    name: 'Khiên Phản Xạ Nano',
    procId: 'ur_nano_shield',
    desc: '+16% Giảm Sát Thương & kích hoạt Khiên Nano xanh điện phản 220% ATK khi Boss tung AoE!',
    dmgReduction: 16,
  },
  boots: {
    id: 'ur_warp_step',
    name: 'Bước Nhảy Lượng Tử',
    procId: 'ur_warp_haste',
    desc: '+18% Tốc Đánh & +14% Né Tránh, mỗi lần né thành công tăng 30% ST đòn kế tiếp!',
    aspdPct: 18,
    dodgeRate: 14,
  },
  ring: {
    id: 'ur_singularity_crit',
    name: 'Nhẫn Kỳ Dị Bạo Kích',
    procId: 'ur_crit_nova',
    desc: '+12% Bạo Kích & +45% ST Bạo — đòn Bạo Kích có 30% nổ Sóng Xung Kích Lượng Tử 180% ATK!',
    critRate: 12,
    critDmg: 45,
  },
  artifact: {
    id: 'ur_space_overdrive',
    name: 'Quá Tải Không Gian',
    procId: 'ur_boss_overdrive',
    desc: '+25% Sát Thương Lên Boss & +25% ST Tuyệt Kỹ — toàn sân phủ hào quang Lượng Tử!',
    bossDmgPct: 25,
    ultiDmgPct: 25,
  },
};

export const UR_AWAKENING_20_BY_SLOT = {
  weapon: { key: 'atkPct', value: 24, label: 'Siêu Thức Tỉnh +20: +24% Tấn Công Tổng' },
  helmet: { key: 'hpPct', value: 26, label: 'Siêu Thức Tỉnh +20: +26% Sinh Lực Tổng' },
  armor: { key: 'dmgReduction', value: 15, label: 'Siêu Thức Tỉnh +20: +15% Giảm Sát Thương' },
  boots: { key: 'aspdPct', value: 22, label: 'Siêu Thức Tỉnh +20: +22% Tốc Đánh' },
  ring: { key: 'critDmg', value: 55, label: 'Siêu Thức Tỉnh +20: +55% Sát Thương Bạo' },
  artifact: { key: 'bossDmgPct', value: 28, label: 'Siêu Thức Tỉnh +20: +28% Sát Thương Lên Boss' },
};

export function getUrIconForItem(slot, col = 1) {
  const s = EQUIP_SLOTS[slot] ? slot : 'weapon';
  const c = Math.max(1, Math.min(5, Math.floor(Number(col) || 1)));
  return `/images/boss_mode/items/${s}_UR_${c}.png`;
}

export function getUrQuantumPassiveForSlot(slot) {
  return UR_QUANTUM_PASSIVES_BY_SLOT[slot]
    ? { ...UR_QUANTUM_PASSIVES_BY_SLOT[slot] }
    : { ...UR_QUANTUM_PASSIVES_BY_SLOT.weapon };
}

export function getUrAwakening20ForSlot(slot) {
  return UR_AWAKENING_20_BY_SLOT[slot]
    ? { ...UR_AWAKENING_20_BY_SLOT[slot] }
    : { ...UR_AWAKENING_20_BY_SLOT.weapon };
}

export const SUBSTAT_QUALITIES = {
  white: { id: 'white', label: 'Thường', color: '#d1d5db', mult: 0.78 },
  blue: { id: 'blue', label: 'Tốt', color: '#38bdf8', mult: 0.94 },
  purple: { id: 'purple', label: 'Hiếm', color: '#c084fc', mult: 1.12 },
  gold: { id: 'gold', label: 'MAX', color: '#fde047', mult: 1.32 },
};

export const STAT_LABELS = {
  hp: { label: 'Sinh Lực', icon: '❤️', suffix: '' },
  atk: { label: 'Tấn Công', icon: '⚔️', suffix: '' },
  def: { label: 'Phòng Thủ', icon: '🛡️', suffix: '' },
  critRate: { label: 'Bạo Kích', icon: '💥', suffix: '%' },
  critDmg: { label: 'ST Bạo', icon: '🔥', suffix: '%' },
  aspd: { label: 'Tốc Đánh', icon: '⚡', suffix: '' },
  aspdPct: { label: 'Tốc Đánh', icon: '⚡', suffix: '%' },
  armorPen: { label: 'Xuyên Giáp', icon: '🔱', suffix: '%' },
  cdr: { label: 'Giảm Hồi Chiêu', icon: '⏱️', suffix: '%' },
  dmgReduction: { label: 'Giảm Sát Thương', icon: '💠', suffix: '%' },
  dodgeRate: { label: 'Né Tránh', icon: '💨', suffix: '%' },
  rageGain: { label: 'Tốc Độ Tích Nộ', icon: '🌀', suffix: '%' },
  lifesteal: { label: 'Hút Máu', icon: '🩸', suffix: '%' },
  bossDmgPct: { label: 'ST Lên Boss', icon: '🐉', suffix: '%' },
  armorBreakPct: { label: 'Phá Giáp Boss', icon: '💥', suffix: '%' },
  ultiDmgPct: { label: 'ST Tuyệt Kỹ', icon: '👑', suffix: '%' },
};

// ===== 5 BỘ TRANG BỊ VIP (ÁP DỤNG CHO 30 MÓN SR & 30 THẦN TRANG SSR — KÍCH BỘ 2 / 4 / 6 MÓN) =====
export const EQUIPMENT_SETS = {
  set_1: {
    id: 'set_1',
    col: 1,
    name: 'Phần Thiên Long Đế',
    shortName: 'Phần Thiên',
    theme: 'Hỏa Long • Phần Thiên',
    icon: '🔥',
    color: '#f97316',
    bonuses: {
      2: {
        label: 'Bộ 2: +20% Tấn Công & +15% Phá Giáp Boss',
        atkPct: 20,
        armorBreakPct: 15,
      },
      4: {
        label: 'Bộ 4: Đòn đánh gây Thiêu Đốt 4% Công/giây (tối đa 5 tầng)',
        procId: 'set1_burn',
      },
      6: {
        label: 'Bộ 6: Đủ 5 tầng Thiêu Đốt tự giáng Thiên Thạch Hỏa Long nổ 450% Công (hồi 4s)',
        procId: 'set1_meteor',
      },
    },
  },
  set_2: {
    id: 'set_2',
    col: 2,
    name: 'Cửu Tiêu Lôi Thần',
    shortName: 'Cửu Tiêu',
    theme: 'Thiên Lôi • Cửu Tiêu',
    icon: '⚡',
    color: '#38bdf8',
    bonuses: {
      2: {
        label: 'Bộ 2: +22% Tốc Đánh & +10% Bạo Kích',
        aspdPct: 22,
        critRate: 10,
      },
      4: {
        label: 'Bộ 4: Mỗi 4 đòn kích hoạt Sét Dây Chuyền 180% Công (100% Bạo Kích)',
        procId: 'set2_chain_lightning',
      },
      6: {
        label: 'Bộ 6: Chiêu 1 / Tuyệt Kỹ mở Lôi Vực 6s (+35% Tốc Đánh & tia sét giật liên tục)',
        procId: 'set2_thunder_domain',
      },
    },
  },
  set_3: {
    id: 'set_3',
    col: 3,
    name: 'Thái Cổ Thần Hoàng',
    shortName: 'Thần Hoàng',
    theme: 'Xích Long • Thần Hoàng',
    icon: '🦅',
    color: '#ef4444',
    bonuses: {
      2: {
        label: 'Bộ 2: +25% Xuyên Giáp & +20% Sinh Lực',
        armorPen: 25,
        hpPct: 20,
      },
      4: {
        label: 'Bộ 4: +45% Sát Thương khi Boss đang Vỡ Giáp',
        procId: 'set3_broken_amp',
        brokenBonusPct: 45,
      },
      6: {
        label: 'Bộ 6: Khi Boss Vỡ Giáp lập tức hồi Chiêu 1 + hồi 50 Nộ + tăng 30% ST trong 8s',
        procId: 'set3_break_reset',
      },
    },
  },
  set_4: {
    id: 'set_4',
    col: 4,
    name: 'Vô Ảnh Ma Đế',
    shortName: 'Vô Ảnh',
    theme: 'U Minh • Ma Đế',
    icon: '🌑',
    color: '#a855f7',
    bonuses: {
      2: {
        label: 'Bộ 2: +18% Bạo Kích & +40% ST Bạo',
        critRate: 18,
        critDmg: 40,
      },
      4: {
        label: 'Bộ 4: Bạo Kích có 25% gọi Phân Thân Bóng Đêm chém thêm 160% Công',
        procId: 'set4_shadow_clone',
      },
      6: {
        label: 'Bộ 6: Boss dưới 40% HP: +30% Sát Thương Kết Liễu & +15% Hút Máu',
        procId: 'set4_execute',
        lifesteal: 15,
      },
    },
  },
  set_5: {
    id: 'set_5',
    col: 5,
    name: 'Hỗn Nguyên Tiên Tôn',
    shortName: 'Hỗn Nguyên',
    theme: 'Thanh Ngọc • Tiên Tôn',
    icon: '💎',
    color: '#10b981',
    bonuses: {
      2: {
        label: 'Bộ 2: +30% Tốc Độ Tích Nộ & +15% Giảm Hồi Chiêu',
        rageGain: 30,
        cdr: 15,
      },
      4: {
        label: 'Bộ 4: +50% Sát Thương Tuyệt Kỹ (Ulti)',
        ultiDmgPct: 50,
      },
      6: {
        label: 'Bộ 6: Sau Tuyệt Kỹ triệu hồi 3 Kiếm Tiên Hộ Thân bắn 10s (85% Công/s mỗi thanh) + hoàn 25% Nộ',
        procId: 'set5_immortal_swords',
      },
    },
  },
};

export const EQUIPMENT_SET_LIST = Object.values(EQUIPMENT_SETS);

// ===== CHỈ SỐ GỐC THEO 6 Ô & 4 BẬC (Ở +0) =====
const BASE_MAIN_TABLE = {
  weapon: { stat: 'atk', N: 80, R: 180, SR: 420, SSR: 950, ssrMain2: { key: 'critRate', value: 12 } },
  helmet: { stat: 'hp', N: 450, R: 1100, SR: 2600, SSR: 6000, ssrMain2: { key: 'cdr', value: 10 } },
  armor: { stat: 'def', N: 60, R: 145, SR: 340, SSR: 780, ssrMain2: { key: 'dmgReduction', value: 12 } },
  boots: { stat: 'aspdPct', N: 5, R: 10, SR: 18, SSR: 30, ssrMain2: { key: 'dodgeRate', value: 12 } },
  ring: { stat: 'critRate', N: 3, R: 7, SR: 13, SSR: 22, ssrMain2: { key: 'critDmg', value: 45 } },
  artifact: { stat: 'armorPen', N: 4, R: 9, SR: 16, SSR: 28, ssrMain2: { key: 'rageGain', value: 30 } },
};

// Dòng Thức Tỉnh ở +10 (SR & SSR) và +15 (SSR)
export const AWAKENING_TABLE = {
  weapon: {
    10: { key: 'atkPct', value: 15, label: 'Thức Tỉnh +10: +15% Tấn Công tổng' },
    15: { key: 'bossDmgPct', value: 25, label: 'Thức Tỉnh +15: +25% Sát Thương Lên Boss' },
  },
  helmet: {
    10: { key: 'hpPct', value: 18, label: 'Thức Tỉnh +10: +18% Sinh Lực tổng' },
    15: { key: 'cdr', value: 15, label: 'Thức Tỉnh +15: +15% Giảm Hồi Chiêu' },
  },
  armor: {
    10: { key: 'bossDmgPct', value: 12, label: 'Thức Tỉnh +10: +12% Sát Thương Lên Boss' },
    15: { key: 'atkPct', value: 20, label: 'Thức Tỉnh +15: +20% Tấn Công tổng' },
  },
  boots: {
    10: { key: 'aspdPct', value: 12, label: 'Thức Tỉnh +10: +12% Tốc Đánh' },
    15: { key: 'critRate', value: 16, label: 'Thức Tỉnh +15: +16% Bạo Kích' },
  },
  ring: {
    10: { key: 'critDmg', value: 28, label: 'Thức Tỉnh +10: +28% ST Bạo' },
    15: { key: 'critDmg', value: 52, label: 'Thức Tỉnh +15: +52% ST Bạo' },
  },
  artifact: {
    10: { key: 'armorPen', value: 15, label: 'Thức Tỉnh +10: +15% Xuyên Giáp' },
    15: { key: 'ultiDmgPct', value: 35, label: 'Thức Tỉnh +15: +35% Sát Thương Tuyệt Kỹ' },
  },
};

// ===== 120 TÊN TIẾNG VIỆT ĐỘC NHẤT KHỚP 6 SPRITE SHEET (5 CỘT × 4 HÀNG × 6 Ô) =====
const ITEM_NAMES_120 = {
  weapon: {
    N: [
      'Đoản Kiếm Thép Rèn',
      'Trường Cung Gỗ Sồi',
      'Thiết Thương Tân Binh',
      'Chủy Thủ Hắc Thiết',
      'Quyền Sáo Da Thô',
    ],
    R: [
      'Hàn Thiết Bạc Kiếm',
      'Băng Tinh Liệp Cung',
      'Huyền Thiết Chiến Kích',
      'Ám Phong Song Nhận',
      'Thanh Linh Ngọc Kiếm',
    ],
    SR: [
      'Huyết Diễm Ma Kiếm',
      'Tử Lôi Liệt Cung',
      'Xích Long Huyết Thương',
      'U Minh Tử Song Đao',
      'Hắc Diện Dung Nham Quyền',
    ],
    SSR: [
      'Phần Thiên Long Đế Kiếm',
      'Cửu Tiêu Lôi Thần Cung',
      'Thái Cổ Thần Hoàng Thương',
      'Vô Ảnh Nhật Thực Song Nhận',
      'Hỗn Nguyên Vạn Kiếm Tiên',
    ],
  },
  helmet: {
    N: [
      'Mũ Trùm Vải Thô',
      'Thiết Mão Bộ Binh',
      'Khăn Chiến Luyện Khí',
      'Đồng Khôi Cổ Điển',
      'Bì Khôi Đinh Tán',
    ],
    R: [
      'Ngân Thiết Kỵ Sĩ Khôi',
      'Mũ Trùm Du Hiệp Lam',
      'Nguyệt Ảnh Tinh Miện',
      'Bạch Vũ Chiến Thần Khôi',
      'Thanh Ngọc Đạo Quan',
    ],
    SR: [
      'Hắc Giác Ma Long Khôi',
      'Tử Điện U Linh Mão',
      'Xích Long Lân Khôi',
      'Vô Ảnh Thích Khách Diện',
      'Bích Liên Tiên Tôn Quan',
    ],
    SSR: [
      'Phần Thiên Viêm Đế Khôi',
      'Cửu Tiêu Lôi Dực Chiến Khôi',
      'Thái Cổ Thần Hoàng Miện',
      'Vô Ảnh Ma Đế Vương Miện',
      'Hỗn Nguyên Ngọc Đế Bình Thiên',
    ],
  },
  armor: {
    N: [
      'Bố Y Luyện Võ',
      'Bì Giáp Săn Bắn',
      'Tỏa Tử Thiết Giáp',
      'Võ Phục Khởi Nguyên',
      'Hộ Tâm Giáp Rỉ Sét',
    ],
    R: [
      'Bạch Ngân Thánh Kỵ Giáp',
      'Du Hiệp Lôi Văn Y',
      'Hải Phong Chiến Bào',
      'Thanh Vân Đạo Sĩ Bào',
      'Huyền Thiết Đinh Giáp',
    ],
    SR: [
      'Dung Nham Hắc Long Giáp',
      'Tử Lôi Thánh Chiến Giáp',
      'Xích Lân Phượng Vũ Giáp',
      'Ám Ảnh Dạ Hành Bào',
      'Thanh Ngọc Linh Tiêu Bào',
    ],
    SSR: [
      'Phần Thiên Hắc Long Bất Diệt Giáp',
      'Cửu Tiêu Thiên Lôi Thần Khải',
      'Thái Cổ Song Long Hoàng Giáp',
      'Vô Ảnh Thực Nhật Ma Khải',
      'Hỗn Nguyên Thái Cực Tiên Bào',
    ],
  },
  boots: {
    N: [
      'Hài Da Hành Quân',
      'Thảo Hài Khinh Công',
      'Ủng Thiết Tiền Tuyến',
      'Hài Săn Thú Cổ',
      'Thiết Hài Trấn Địa',
    ],
    R: [
      'Ngân Lân Chiến Hài',
      'Thanh Phong Liệp Hài',
      'Dực Ngân Kỵ Sĩ Hài',
      'Ngọc Vân Đạo Hài',
      'Hắc Thiết Cương Hài',
    ],
    SR: [
      'Hắc Diệm Long Trảo Hài',
      'Tử Điện Lôi Dực Hài',
      'Xích Long Liệt Hỏa Hài',
      'U Minh Ảnh Bộ Hài',
      'Bích Ngọc Đạp Vân Hài',
    ],
    SSR: [
      'Phần Thiên Dung Nham Chiến Hài',
      'Cửu Tiêu Thiên Dực Lôi Hài',
      'Thái Cổ Phượng Hỏa Thần Hài',
      'Vô Ảnh Hư Không Ma Hài',
      'Hỗn Nguyên Kim Liên Tiên Hài',
    ],
  },
  ring: {
    N: [
      'Nhẫn Thiết Thô',
      'Nhẫn Đồng Cổ Xưa',
      'Nhẫn Xương Thú',
      'Nhẫn Ấn Đá Mộc',
      'Nhẫn Bạc Tân Binh',
    ],
    R: [
      'Nhẫn Lam Bảo Thạch',
      'Nhẫn Khiên Kỵ Sĩ',
      'Nhẫn Băng Tinh Lệ',
      'Nhẫn Phỉ Thúy Linh',
      'Nhẫn Khắc Phù Văn',
    ],
    SR: [
      'Nhẫn Huyết Ngọc Long Trảo',
      'Nhẫn Tử Lôi Tinh Thạch',
      'Nhẫn Xích Xà Ma Hồn',
      'Nhẫn Khô Lâu U Minh',
      'Nhẫn Tử Liên Ngọc Bích',
    ],
    SSR: [
      'Nhẫn Phần Thiên Dung Nham',
      'Nhẫn Cửu Tiêu Tinh Hà',
      'Nhẫn Thái Cổ Hoàng Long',
      'Nhẫn Vô Ảnh Nhật Thực',
      'Nhẫn Hỗn Nguyên Thái Cực',
    ],
  },
  artifact: {
    N: [
      'Mộc Bài Hộ Thân',
      'Hồ Lô Đất Cổ',
      'Đạo Phù Khởi Nguyên',
      'La Bàn Định Hướng',
      'Linh Thạch Nguyên Khối',
    ],
    R: [
      'Thanh Ngọc Bình An Bội',
      'Linh Chung Trừ Tà',
      'Bình Lam Linh Dịch',
      'Đồng Đỉnh Luyện Đan',
      'Long Nha Hộ Phù',
    ],
    SR: [
      'Bát Quái Thái Cực Kính',
      'Phượng Vũ Hỏa Linh Phiến',
      'Tử Lôi Chấn Thiên Cổ',
      'Sa Lậu Nghịch Thời Không',
      'Bích Ngọc Tụ Linh Hồ Lô',
    ],
    SSR: [
      'Phần Thiên Long Châu',
      'Cửu Tiêu Linh Bảo Tháp',
      'Thái Cổ Nhật Luân Ấn',
      'Vô Ảnh Ma Đế Chi Tâm',
      'Hỗn Nguyên Đông Hoàng Chung',
    ],
  },
};

// ===== 30 NỘI TẠI ĐẶC BIỆT ĐỘC NHẤT CHO 30 MÓN THẦN TRANG SSR =====
const SSR_UNIQUE_PASSIVES = {
  // 5 VŨ KHÍ SSR
  weapon_SSR_1: {
    procId: 'ssr_lava_wave',
    name: 'Dung Nham Phá Thiên',
    label: '🔥 Nội Tại Thần Binh: 35% mỗi đòn tung Sóng Dung Nham nổ thêm +120% Công!',
    chance: 0.35,
    bonusAtkPct: 1.2,
  },
  weapon_SSR_2: {
    procId: 'ssr_homing_lightning',
    name: 'Lôi Tiễn Truy Hồn',
    label: '⚡ Nội Tại Thần Binh: Mỗi 3 đòn bắn thêm 2 Tia Sét Truy Hồn (95% Công, 100% Bạo)!',
    everyHits: 3,
    bonusAtkPct: 1.9,
  },
  weapon_SSR_3: {
    procId: 'ssr_armor_shred',
    name: 'Long Uy Phá Giáp',
    label: '🔱 Nội Tại Thần Binh: +35% Phá Giáp Boss & mỗi đòn xuyên thêm +12% thủ (tối đa 5 tầng)!',
    armorBreakBonusPct: 0.35,
    shredPerStack: 0.04,
  },
  weapon_SSR_4: {
    procId: 'ssr_eclipse_mark',
    name: 'Dấu Ấn Nhật Thực',
    label: '🌑 Nội Tại Thần Binh: Đòn thứ 4 kích nổ Ấn Nhật Thực gây thêm 240% Công sát thương chuẩn!',
    everyHits: 4,
    bonusAtkPct: 2.4,
  },
  weapon_SSR_5: {
    procId: 'ssr_flying_swords',
    name: 'Vạn Kiếm Tự Hành',
    label: '🗡️ Nội Tại Thần Binh: Phi Kiếm Ngọc tự động bắn bồi thêm +45% Công trên mọi đòn đánh!',
    bonusAtkPct: 0.45,
  },

  // 5 MŨ SSR (Miễn Choáng + +15% Hồn Boss & +20% EXP!)
  helmet_SSR_1: {
    procId: 'ssr_helm_loot',
    name: 'Long Đế Ban Phúc',
    label: '👑 Nội Tại Thần Khôi: Giảm 50% Choáng AoE, nhận thêm +15% Hồn Boss & +20% EXP khi hạ Boss!',
    bossSoulsBonusPct: 0.15,
    bossExpBonusPct: 0.2,
    stunResistPct: 0.5,
  },
  helmet_SSR_2: {
    procId: 'ssr_helm_loot',
    name: 'Lôi Thần Giáng Thế',
    label: '⚡ Nội Tại Thần Khôi: Miễn nhiễm Choáng 1 lần/20s, nhận thêm +15% Hồn Boss & +20% EXP!',
    bossSoulsBonusPct: 0.15,
    bossExpBonusPct: 0.2,
    stunImmuneCdMs: 20000,
  },
  helmet_SSR_3: {
    procId: 'ssr_helm_loot',
    name: 'Thần Hoàng Chi Mệnh',
    label: '🦅 Nội Tại Thần Khôi: +15% Sát Thương Boss, nhận thêm +15% Hồn Boss & +20% EXP khi hạ Boss!',
    bossSoulsBonusPct: 0.15,
    bossExpBonusPct: 0.2,
    bossDmgPct: 15,
  },
  helmet_SSR_4: {
    procId: 'ssr_helm_loot',
    name: 'Ma Đế Bất Khuất',
    label: '🌑 Nội Tại Thần Khôi: Miễn nhiễm Choáng khi Boss < 50% HP, +15% Hồn Boss & +20% EXP!',
    bossSoulsBonusPct: 0.15,
    bossExpBonusPct: 0.2,
    stunResistPct: 0.5,
  },
  helmet_SSR_5: {
    procId: 'ssr_helm_loot',
    name: 'Tiên Tôn Chứng Đạo',
    label: '💎 Nội Tại Thần Khôi: Miễn nhiễm Choáng khi Nộ ≥ 60%, nhận thêm +15% Hồn Boss & +20% EXP!',
    bossSoulsBonusPct: 0.15,
    bossExpBonusPct: 0.2,
    stunResistPct: 0.6,
  },

  // 5 GIÁP SSR
  armor_SSR_1: {
    procId: 'ssr_auto_shield',
    name: 'Hắc Long Bất Diệt',
    label: '🛡️ Nội Tại Thần Giáp: Tự bật Khiên 40% HP khi HP < 30% & tăng +20% Tấn Công!',
    atkBonusPct: 0.2,
    shieldOnLowHp: true,
  },
  armor_SSR_2: {
    procId: 'ssr_thunder_reflect',
    name: 'Lôi Giáp Phản Chấn',
    label: '⚡ Nội Tại Thần Giáp: Khi Né Thành Công hoặc bị đánh lập tức giật sét phản 180% Công!',
    reflectAtkPct: 1.8,
  },
  armor_SSR_3: {
    procId: 'ssr_emperor_guard',
    name: 'Hoàng Kim Hộ Thể',
    label: '🦅 Nội Tại Thần Giáp: Giảm 18% ST AoE & tăng +22% Sát Thương Phá Giáp Boss!',
    armorBreakBonusPct: 0.22,
  },
  armor_SSR_4: {
    procId: 'ssr_shadow_guard',
    name: 'Hư Không Ma Khải',
    label: '🌑 Nội Tại Thần Giáp: +15% ST Bạo & 25% tự hóa ảnh né sạch sát thương AoE!',
    critDmgBonus: 15,
    autoDodgeChance: 0.25,
  },
  armor_SSR_5: {
    procId: 'ssr_immortal_guard',
    name: 'Thái Cực Đạo Bào',
    label: '💎 Nội Tại Thần Giáp: Hồi phục sinh lực liên tục & tăng +20% Sát Thương Tuyệt Kỹ!',
    ultiBonusPct: 0.2,
  },

  // 5 GIÀY SSR (Né Hoàn Hảo hồi +20 Nộ + đòn kế +250% ST Bạo!)
  boots_SSR_1: {
    procId: 'ssr_dodge_super_crit',
    name: 'Phần Thiên Long Bộ',
    label: '🔥 Nội Tại Thần Hài: Né Hoàn Hảo hồi thêm +20 Nộ & đòn kế tiếp chắc chắn Bạo +250% ST Bạo!',
    dodgeExtraRage: 20,
    dodgeNextCritDmg: 250,
  },
  boots_SSR_2: {
    procId: 'ssr_dodge_super_crit',
    name: 'Cửu Tiêu Lôi Dực',
    label: '⚡ Nội Tại Thần Hài: Né Hoàn Hảo hồi +20 Nộ, giảm 2s Chiêu 1 & đòn kế +250% ST Bạo!',
    dodgeExtraRage: 20,
    dodgeNextCritDmg: 250,
    dodgeCdrMs: 2000,
  },
  boots_SSR_3: {
    procId: 'ssr_dodge_super_crit',
    name: 'Phượng Hỏa Thần Bộ',
    label: '🦅 Nội Tại Thần Hài: Né Hoàn Hảo hồi +20 Nộ & đòn kế +250% ST Bạo nổ Hỏa Long!',
    dodgeExtraRage: 20,
    dodgeNextCritDmg: 250,
  },
  boots_SSR_4: {
    procId: 'ssr_dodge_super_crit',
    name: 'Vô Ảnh Thuấn Bộ',
    label: '🌑 Nội Tại Thần Hài: Né Hoàn Hảo hồi +20 Nộ & đòn kế +250% ST Bạo (100% Xuyên Giáp)!',
    dodgeExtraRage: 20,
    dodgeNextCritDmg: 250,
  },
  boots_SSR_5: {
    procId: 'ssr_dodge_super_crit',
    name: 'Kim Liên Đạp Vân',
    label: '💎 Nội Tại Thần Hài: Né Hoàn Hảo hồi +20 Nộ, tăng tốc đánh & đòn kế +250% ST Bạo!',
    dodgeExtraRage: 20,
    dodgeNextCritDmg: 250,
  },

  // 5 NHẪN SSR (SIÊU BẠO KÍCH!, Hút Máu, Combo...)
  ring_SSR_1: {
    procId: 'ssr_super_crit',
    name: 'SIÊU BẠO KÍCH!',
    label: '💥 Nội Tại Thần Giới: Đòn Bạo Kích có 32% kích nổ SIÊU BẠO KÍCH (x1.65 sát thương, chữ đỏ khổng lồ)!',
    superCritChance: 0.32,
    superCritMult: 1.65,
  },
  ring_SSR_2: {
    procId: 'ssr_crit_chain',
    name: 'Tinh Hà Liên Kích',
    label: '⚡ Nội Tại Thần Giới: Bạo Kích tích tầng +12% ST Bạo (tối đa +60%) & 18% nổ SIÊU BẠO KÍCH!',
    superCritChance: 0.18,
    superCritMult: 1.55,
    critChainBonus: 12,
  },
  ring_SSR_3: {
    procId: 'ssr_combo_scale',
    name: 'Hoàng Long Bá Khí',
    label: '🐉 Nội Tại Thần Giới: Mỗi 5 Combo tăng +6% ST lên Boss (tối đa +36%) & 20% SIÊU BẠO KÍCH!',
    superCritChance: 0.2,
    superCritMult: 1.55,
    comboScalePct: 0.06,
  },
  ring_SSR_4: {
    procId: 'ssr_lifesteal_ring',
    name: 'Thực Nhật Hút Hồn',
    label: '🩸 Nội Tại Thần Giới: +15% Hút Máu, +22% ST khi HP > 60% & 22% nổ SIÊU BẠO KÍCH!',
    superCritChance: 0.22,
    superCritMult: 1.6,
    lifesteal: 15,
    highHpDmgPct: 0.22,
  },
  ring_SSR_5: {
    procId: 'ssr_rage_on_crit',
    name: 'Thái Cực Tụ Khí',
    label: '🌀 Nội Tại Thần Giới: Mỗi đòn Bạo Kích hồi +10 Nộ, giảm 0.5s Chiêu 1 & 18% SIÊU BẠO KÍCH!',
    superCritChance: 0.18,
    superCritMult: 1.55,
    rageOnCrit: 10,
  },

  // 5 PHÁP BẢO SSR
  artifact_SSR_1: {
    procId: 'ssr_fire_amp',
    name: 'Long Châu Phần Thiên',
    label: '🔥 Nội Tại Thần Bảo: Khuếch đại +28% toàn bộ sát thương Hỏa Long & Thiêu Đốt!',
    allDmgBonusPct: 0.28,
  },
  artifact_SSR_2: {
    procId: 'ssr_start_rage',
    name: 'Linh Bảo Tụ Nguyên Tháp',
    label: '⚡ Nội Tại Thần Bảo: Khởi đầu trận đấu với 50% Nộ sẵn sàng & hồi +14 Nộ mỗi Chiêu 1!',
    startRage: 50,
    extraSkill1Rage: 14,
  },
  artifact_SSR_3: {
    procId: 'ssr_fire_ring',
    name: 'Nhật Luân Hỏa Vòng',
    label: '☀️ Nội Tại Thần Bảo: Triệu hồi Vòng Lửa xoay quanh Boss đốt thêm +55% Công mỗi đòn!',
    bonusAtkPct: 0.55,
  },
  artifact_SSR_4: {
    procId: 'ssr_blood_pact',
    name: 'Ma Đế Huyết Thệ',
    label: '❤️‍🔥 Nội Tại Thần Bảo: Hiến tế 5% sinh lực mỗi đòn để bùng nổ +35% Tấn Công & +35% ST Bạo!',
    atkBonusPct: 0.35,
    critDmgBonus: 35,
  },
  artifact_SSR_5: {
    procId: 'ssr_golden_bell',
    name: 'Đông Hoàng Kim Chung',
    label: '🔔 Nội Tại Thần Bảo: Triệu hồi Chuông Vàng Tiên Đế tự động CHẶN 1 lần Thiên Thạch AoE (hồi 15s) & phản 220% Công!',
    bellCdMs: 15000,
    reflectAtkPct: 2.2,
  },
};

// ===== DÒNG PHỤ (SUBSTAT POOL & GIÁ TRỊ THEO PHẨM CHẤT) =====
const SUBSTAT_BASE_POOL = [
  { key: 'atk', N: 22, R: 54, SR: 125, SSR: 270 },
  { key: 'hp', N: 160, R: 400, SR: 920, SSR: 2050 },
  { key: 'def', N: 18, R: 46, SR: 105, SSR: 230 },
  { key: 'critRate', N: 1.5, R: 3.2, SR: 5.5, SSR: 9.0 },
  { key: 'critDmg', N: 5, R: 10, SR: 18, SSR: 32 },
  { key: 'aspdPct', N: 2, R: 4, SR: 7, SSR: 12 },
  { key: 'armorPen', N: 2, R: 4, SR: 7, SSR: 12 },
  { key: 'bossDmgPct', N: 2, R: 4, SR: 8, SSR: 14 },
  { key: 'rageGain', N: 3, R: 6, SR: 10, SSR: 18 },
  { key: 'cdr', N: 1.5, R: 3, SR: 5, SSR: 8.5 },
];

// ===== GIÁ SHOP BOSS RIÊNG (100% HỒN BOSS) =====
const SHOP_PRICE_BASE = {
  SR: { weapon: 420, helmet: 340, armor: 360, boots: 330, ring: 380, artifact: 410 },
  SSR: { weapon: 1580, helmet: 1180, armor: 1250, boots: 1150, ring: 1380, artifact: 1480 },
};

function roundStatVal(key, val) {
  if (key === 'aspd') return Number(Number(val).toFixed(2));
  if (key === 'critRate' || key === 'cdr') return Number(Number(val).toFixed(1));
  return Math.max(1, Math.round(Number(val)));
}

function makeFixedSubstats(slot, rarity, col) {
  const count = ITEM_RARITIES[rarity]?.subCount || 1;
  const mainStat = BASE_MAIN_TABLE[slot].stat;
  const mainStat2 = rarity === 'SSR' ? BASE_MAIN_TABLE[slot].ssrMain2.key : null;
  const preferredByCol = {
    1: ['atk', 'bossDmgPct', 'critDmg', 'armorPen', 'critRate', 'hp'],
    2: ['aspdPct', 'critRate', 'critDmg', 'atk', 'cdr', 'bossDmgPct'],
    3: ['armorPen', 'bossDmgPct', 'hp', 'atk', 'def', 'critDmg'],
    4: ['critRate', 'critDmg', 'atk', 'bossDmgPct', 'aspdPct', 'armorPen'],
    5: ['rageGain', 'cdr', 'atk', 'critDmg', 'bossDmgPct', 'hp'],
  };
  const order = (preferredByCol[col] || preferredByCol[1]).filter(
    (k) => k !== mainStat && k !== mainStat2
  );
  const subs = [];
  for (let i = 0; i < count && i < order.length; i++) {
    const key = order[i];
    const baseEntry = SUBSTAT_BASE_POOL.find((p) => p.key === key) || SUBSTAT_BASE_POOL[0];
    const qual = rarity === 'SSR' ? (i === 0 ? 'gold' : i < 3 ? 'purple' : 'blue') : rarity === 'SR' ? (i === 0 ? 'purple' : 'blue') : 'white';
    const mult = SUBSTAT_QUALITIES[qual].mult;
    subs.push({
      key,
      value: roundStatVal(key, baseEntry[rarity] * mult),
      quality: qual,
    });
  }
  return subs;
}

// ===== XÂY DỰNG TỰ ĐỘNG ĐÚNG 120 ĐỊNH NGHĨA TRANG BỊ (6 Ô × 4 BẬC × 5 CỘT) =====
export const BOSS_ITEM_TEMPLATES = [];
export const BOSS_ITEM_TEMPLATE_MAP = {};

for (const slot of EQUIP_SLOT_IDS) {
  const baseDef = BASE_MAIN_TABLE[slot];
  for (const rarity of ['N', 'R', 'SR', 'SSR']) {
    for (let col = 1; col <= 5; col++) {
      const templateId = `${slot}_${rarity}_${col}`;
      const name = ITEM_NAMES_120[slot][rarity][col - 1];
      const setId = rarity === 'SR' || rarity === 'SSR' ? `set_${col}` : null;
      const isShopExclusive = rarity === 'SR' || rarity === 'SSR';
      const priceSouls = isShopExclusive
        ? SHOP_PRICE_BASE[rarity][slot] + (col - 1) * (rarity === 'SSR' ? 30 : 15)
        : 0;

      const tpl = {
        templateId,
        shopId: isShopExclusive ? templateId : null,
        slot,
        rarity,
        col,
        name,
        icon: `/images/boss_mode/items/${templateId}.png`,
        setId,
        preferredClasses: getPreferredClassesForTemplate(slot, rarity, col),
        maxEnhance: MAX_ENHANCE_BY_RARITY[rarity],
        mainStat: baseDef.stat,
        mainValue: baseDef[rarity],
        mainStat2: rarity === 'SSR' ? { ...baseDef.ssrMain2 } : null,
        substats: makeFixedSubstats(slot, rarity, col),
        uniquePassive: rarity === 'SSR' ? { ...SSR_UNIQUE_PASSIVES[templateId] } : null,
        awakening10: rarity === 'SR' || rarity === 'SSR' ? { ...AWAKENING_TABLE[slot][10] } : null,
        awakening15: rarity === 'SSR' ? { ...AWAKENING_TABLE[slot][15] } : null,
        priceSouls,
      };
      BOSS_ITEM_TEMPLATES.push(tpl);
      BOSS_ITEM_TEMPLATE_MAP[templateId] = tpl;
    }
  }
}

export const BOSS_DROP_TEMPLATES_N = BOSS_ITEM_TEMPLATES.filter((t) => t.rarity === 'N'); // 30 món N
export const BOSS_DROP_TEMPLATES_R = BOSS_ITEM_TEMPLATES.filter((t) => t.rarity === 'R'); // 30 món R
export const BOSS_SHOP_SR_ITEMS = BOSS_ITEM_TEMPLATES.filter((t) => t.rarity === 'SR'); // 30 món SR
export const BOSS_SHOP_SSR_ITEMS = BOSS_ITEM_TEMPLATES.filter((t) => t.rarity === 'SSR'); // 30 Thần Trang SSR

export const BOSS_SHOP_CONSUMABLES = [
  {
    shopId: 'stone_pack_10',
    category: 'consumable',
    name: 'Túi 10 Đá Cường Hóa',
    icon: '💎',
    priceSouls: 90,
    grant: { enhanceStones: 10 },
    desc: 'Nhận ngay 10 Đá Cường Hóa để đập đồ (+0 → +15) và Tẩy Luyện dòng phụ SR/SSR.',
  },
  {
    shopId: 'stone_pack_30',
    category: 'consumable',
    name: 'Rương 30 Đá Cường Hóa',
    icon: '💠',
    priceSouls: 240,
    grant: { enhanceStones: 30 },
    desc: 'Gói tiết kiệm — nhận ngay 30 Đá Cường Hóa VIP.',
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
    desc: 'Cho phép chuyển sang 1 trong 6 Class khác mà vẫn GIỮ NGUYÊN Level, 120 Trang Bị & Hồn Boss!',
  },
];

export function getShopItemById(shopId) {
  return (
    BOSS_ITEM_TEMPLATE_MAP[shopId] ||
    BOSS_SHOP_SR_ITEMS.find((x) => x.shopId === shopId) ||
    BOSS_SHOP_SSR_ITEMS.find((x) => x.shopId === shopId) ||
    BOSS_SHOP_CONSUMABLES.find((x) => x.shopId === shopId) ||
    null
  );
}

/**
 * Chuẩn hóa tương thích ngược cho đồ đã lưu cũ (chưa có templateId/icon/awakening/quality).
 */
export function hydrateBossItem(item) {
  if (!item || typeof item !== 'object') return null;
  const slot = EQUIP_SLOTS[item.slot] ? item.slot : 'weapon';
  const rarity = ITEM_RARITIES[item.rarity] ? item.rarity : 'N';
  const baseTplRarity = rarity === 'UR' ? 'SSR' : rarity;
  const col = Math.max(1, Math.min(5, Number(item.col) || 1));
  const tplId = item.templateId && BOSS_ITEM_TEMPLATE_MAP[item.templateId]
    ? item.templateId
    : `${slot}_${baseTplRarity}_${col}`;
  const tpl = BOSS_ITEM_TEMPLATE_MAP[tplId];

  const maxEnh = MAX_ENHANCE_BY_RARITY[rarity] || 15;
  const enhanceLevel = Math.max(0, Math.min(maxEnh, Math.floor(Number(item.enhanceLevel) || 0)));

  return {
    ...item,
    templateId: tplId,
    slot,
    rarity,
    isUrAscended: rarity === 'UR' || Boolean(item.isUrAscended),
    urQuantumMod: item.urQuantumMod || null,
    urQuantumPassive:
      rarity === 'UR'
        ? item.urQuantumPassive || getUrQuantumPassiveForSlot(slot)
        : null,
    col: tpl.col,
    icon: rarity === 'UR' ? getUrIconForItem(slot, tpl.col) : item.icon || tpl.icon,
    preferredClasses:
      Array.isArray(item.preferredClasses) && item.preferredClasses.length > 0
        ? item.preferredClasses
        : [...tpl.preferredClasses],
    maxEnhance: maxEnh,
    enhanceLevel,
    setId: item.setId || tpl.setId || null,
    mainStat: item.mainStat || tpl.mainStat,
    mainValue: Number.isFinite(Number(item.mainValue)) ? Number(item.mainValue) : tpl.mainValue,
    mainStat2: item.mainStat2 !== undefined ? item.mainStat2 : tpl.mainStat2 ? { ...tpl.mainStat2 } : null,
    uniquePassive:
      item.uniquePassive !== undefined
        ? item.uniquePassive
        : tpl.uniquePassive
        ? { ...tpl.uniquePassive }
        : null,
    awakening10:
      item.awakening10 !== undefined
        ? item.awakening10
        : tpl.awakening10
        ? { ...tpl.awakening10 }
        : null,
    awakening15:
      item.awakening15 !== undefined
        ? item.awakening15
        : tpl.awakening15
        ? { ...tpl.awakening15 }
        : null,
    awakening20:
      rarity === 'UR'
        ? item.awakening20 || getUrAwakening20ForSlot(slot)
        : null,
    substats: Array.isArray(item.substats)
      ? item.substats.map((s) => ({
          key: s.key,
          value: Number(s.value) || 0,
          quality: SUBSTAT_QUALITIES[s.quality]
            ? s.quality
            : rarity === 'SSR' || rarity === 'UR'
            ? 'purple'
            : rarity === 'SR'
            ? 'blue'
            : 'white',
        }))
      : tpl.substats.map((s) => ({ ...s })),
  };
}

/**
 * Hệ số tăng chỉ số chính khi Cường Hóa:
 * +8% mỗi cấp từ +1..+10 (và +11..+12 trên SR);
 * Riêng bậc SSR & UR từ +11..+15 nhảy vọt +12% mỗi cấp!
 */
export function getEnhanceMultiplier(rarity, enhanceLevel) {
  const lv = Math.max(0, Math.min(MAX_ENHANCE_BY_RARITY[rarity] || 15, Math.floor(Number(enhanceLevel) || 0)));
  if (rarity === 'UR' && lv > 15) {
    return 1 + 10 * 0.08 + 5 * 0.12 + (lv - 15) * 0.16;
  }
  if ((rarity === 'SSR' || rarity === 'UR') && lv > 10) {
    return 1 + 10 * 0.08 + (lv - 10) * 0.12;
  }
  return 1 + lv * 0.08;
}

export function getItemEffectiveMainValue(item) {
  if (!item) return 0;
  const h = hydrateBossItem(item);
  const mult = getEnhanceMultiplier(h.rarity, h.enhanceLevel);
  return roundStatVal(h.mainStat, (Number(h.mainValue) || 0) * mult);
}

export function getItemEffectiveMain2Value(item) {
  if (!item) return null;
  const h = hydrateBossItem(item);
  if (!h.mainStat2) return null;
  // Dòng chính 2 của SSR tăng nhẹ +4% mỗi cấp cường hóa
  const mult = 1 + (h.enhanceLevel || 0) * 0.04;
  return {
    key: h.mainStat2.key,
    value: roundStatVal(h.mainStat2.key, (Number(h.mainStat2.value) || 0) * mult),
  };
}

export function getEnhanceCost(item) {
  const h = hydrateBossItem(item);
  if (!h) return { stones: 0, souls: 0, successRate: 0, isMax: true, maxEnhance: 5 };
  const maxEnh = MAX_ENHANCE_BY_RARITY[h.rarity] || 15;
  const lv = Math.max(0, Math.min(maxEnh, h.enhanceLevel || 0));
  if (lv >= maxEnh) {
    return { stones: 0, souls: 0, successRate: 0, isMax: true, maxEnhance: maxEnh };
  }
  const rarMult =
    h.rarity === 'UR' ? 2.1 : h.rarity === 'SSR' ? 1.85 : h.rarity === 'SR' ? 1.4 : h.rarity === 'R' ? 1.15 : 1.0;
  const stones = Math.max(2, Math.round((2 + lv * 1.9) * rarMult));
  const souls = Math.max(15, Math.round((18 + lv * 17) * rarMult));
  const successRate =
    lv < 5 ? 100 : lv < 10 ? 92 - (lv - 5) * 6 : lv < 15 ? 62 - (lv - 10) * 5 : 38 - (lv - 15) * 2;
  return { stones, souls, successRate: Math.max(28, successRate), isMax: false, maxEnhance: maxEnh };
}

export function getReforgeCost(item) {
  const h = hydrateBossItem(item);
  if (!h || (h.rarity !== 'SR' && h.rarity !== 'SSR' && h.rarity !== 'UR')) {
    return { allowed: false, stones: 0, souls: 0 };
  }
  return h.rarity === 'SSR' || h.rarity === 'UR'
    ? { allowed: true, stones: 12, souls: 120 }
    : { allowed: true, stones: 6, souls: 60 };
}

export function getSalvageReward(item) {
  const h = hydrateBossItem(item);
  const r = ITEM_RARITIES[h?.rarity] || ITEM_RARITIES.N;
  const enh = Math.max(0, Number(h?.enhanceLevel) || 0);
  return {
    bossSouls: Math.round(r.salvageSouls + enh * 15),
    enhanceStones: Math.round(r.salvageStones + enh * 2),
  };
}

/**
 * Random bộ dòng phụ mới có 4 phẩm chất (Trắng / Lam / Tím / Vàng MAX) cho Drop & Tẩy Luyện!
 */
export function rollSubstatsForItem(slot, rarity, randFn = Math.random) {
  const statTier = rarity === 'UR' ? 'SSR' : rarity;
  const rarDef = ITEM_RARITIES[rarity] || ITEM_RARITIES.N;
  const baseDef = BASE_MAIN_TABLE[slot] || BASE_MAIN_TABLE.weapon;
  const exclude = new Set([baseDef.stat]);
  if ((rarity === 'SSR' || rarity === 'UR') && baseDef.ssrMain2) exclude.add(baseDef.ssrMain2.key);

  const candidates = SUBSTAT_BASE_POOL.filter((s) => !exclude.has(s.key));
  const used = new Set();
  const picked = [];

  while (picked.length < rarDef.subCount && used.size < candidates.length) {
    const c = candidates[Math.floor(randFn() * candidates.length) % candidates.length];
    if (used.has(c.key)) continue;
    used.add(c.key);

    // Tỷ lệ phẩm chất dòng phụ: SR/SSR/UR có cơ hội cao ra Tím & Vàng MAX!
    const qRoll = randFn();
    let qual = 'white';
    if (rarity === 'UR') {
      qual = qRoll < 0.34 ? 'gold' : qRoll < 0.78 ? 'purple' : 'blue';
    } else if (rarity === 'SSR') {
      qual = qRoll < 0.24 ? 'gold' : qRoll < 0.62 ? 'purple' : qRoll < 0.9 ? 'blue' : 'white';
    } else if (rarity === 'SR') {
      qual = qRoll < 0.14 ? 'gold' : qRoll < 0.45 ? 'purple' : qRoll < 0.8 ? 'blue' : 'white';
    } else if (rarity === 'R') {
      qual = qRoll < 0.1 ? 'purple' : qRoll < 0.45 ? 'blue' : 'white';
    } else {
      qual = qRoll < 0.2 ? 'blue' : 'white';
    }

    const qDef = SUBSTAT_QUALITIES[qual];
    const jitter = 0.93 + randFn() * 0.14;
    const urBoost = rarity === 'UR' ? 1.25 : 1.0;
    picked.push({
      key: c.key,
      value: roundStatVal(c.key, c[statTier] * qDef.mult * jitter * urBoost),
      quality: qual,
    });
  }
  return picked;
}

/**
 * QUY TẮC DROP NGHIÊM NGẶT:
 * Boss chết CHỈ ĐƯỢC phép rơi trong 60 món phẩm chất N (70%) hoặc R (30%).
 * TUYỆT ĐỐI KHÔNG BAO GIỜ rơi SR hay SSR từ Boss!
 */
export function rollBossDropItem(bossLevel = 1, randFn = Math.random, idPrefix = 'drop') {
  const rarity = randFn() < 0.7 ? 'N' : 'R';
  const pool = rarity === 'N' ? BOSS_DROP_TEMPLATES_N : BOSS_DROP_TEMPLATES_R;
  const tpl = pool[Math.floor(randFn() * pool.length) % pool.length];

  const lvScale = 1 + Math.min(12, Math.max(0, bossLevel - 1)) * 0.035;
  const variance = 0.94 + randFn() * 0.12;
  const mainValue = roundStatVal(tpl.mainStat, tpl.mainValue * lvScale * variance);

  return {
    uid: `${idPrefix}_${Date.now()}_${Math.floor(randFn() * 1e6)}`,
    templateId: tpl.templateId,
    slot: tpl.slot,
    rarity: tpl.rarity,
    col: tpl.col,
    name: tpl.name,
    icon: tpl.icon,
    setId: null,
    maxEnhance: tpl.maxEnhance,
    enhanceLevel: 0,
    mainStat: tpl.mainStat,
    mainValue,
    mainStat2: null,
    substats: rollSubstatsForItem(tpl.slot, tpl.rarity, randFn),
    uniquePassive: null,
    awakening10: null,
    awakening15: null,
    createdAt: Date.now(),
  };
}

export function createItemInstanceFromShop(shopDef, randFn = Math.random) {
  const tpl = BOSS_ITEM_TEMPLATE_MAP[shopDef.templateId || shopDef.shopId] || shopDef;
  return {
    uid: `shop_${tpl.templateId}_${Date.now()}_${Math.floor(randFn() * 1e6)}`,
    templateId: tpl.templateId,
    shopId: tpl.shopId || tpl.templateId,
    slot: tpl.slot,
    rarity: tpl.rarity,
    col: tpl.col || 1,
    name: tpl.name,
    icon: tpl.icon,
    setId: tpl.setId || null,
    maxEnhance: tpl.maxEnhance || MAX_ENHANCE_BY_RARITY[tpl.rarity] || 15,
    enhanceLevel: 0,
    mainStat: tpl.mainStat,
    mainValue: tpl.mainValue,
    mainStat2: tpl.mainStat2 ? { ...tpl.mainStat2 } : null,
    substats: rollSubstatsForItem(tpl.slot, tpl.rarity, randFn),
    uniquePassive: tpl.uniquePassive ? { ...tpl.uniquePassive } : null,
    awakening10: tpl.awakening10 ? { ...tpl.awakening10 } : null,
    awakening15: tpl.awakening15 ? { ...tpl.awakening15 } : null,
    createdAt: Date.now(),
  };
}

export function formatStatValue(key, val) {
  const n = Number(val) || 0;
  if (key === 'aspd') return n.toFixed(2);
  if (key === 'critRate' || key === 'cdr') return `${n.toFixed(1)}%`;
  if (
    key === 'critDmg' ||
    key === 'armorPen' ||
    key === 'aspdPct' ||
    key === 'dmgReduction' ||
    key === 'dodgeRate' ||
    key === 'rageGain' ||
    key === 'lifesteal' ||
    key === 'bossDmgPct' ||
    key === 'armorBreakPct' ||
    key === 'ultiDmgPct' ||
    key === 'atkPct' ||
    key === 'hpPct'
  ) {
    return `${Math.round(n)}%`;
  }
  return Math.floor(n).toLocaleString('vi-VN');
}

/**
 * Tính toàn bộ chỉ số chiến đấu, 5 Bộ Trang Bị (2/4/6), Thức Tỉnh +10/+15,
 * 30 Nội Tại Thần Binh SSR, 3 tầng Hào Quang VIP (SR / SSR / MYTHIC_6) và Lực Chiến!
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
    aspdPct: 0,
    armorPen: base.armorPen,
    cdr: 0,
    dmgReduction: 0,
    dodgeRate: 0,
    rageGain: 0,
    lifesteal: 0,
    bossDmgPct: 0,
    armorBreakPct: 0,
    ultiDmgPct: 0,
  };

  let atkPctBonus = 0;
  let hpPctBonus = 0;

  const equipped =
    bossProfile?.equipped && typeof bossProfile.equipped === 'object' ? bossProfile.equipped : {};
  let srCount = 0;
  let ssrCount = 0;
  let urCount = 0;
  const setCounts = {}; // { set_1: count, ... }
  const activeSsrPassives = [];
  const activeAwakenings = [];
  const mismatchedSlots = [];

  const applyStat = (key, val, mult = 1.0) => {
    const n = (Number(val) || 0) * mult;
    if (!n) return;
    if (key === 'atkPct') {
      atkPctBonus += n;
    } else if (key === 'hpPct') {
      hpPctBonus += n;
    } else if (stats[key] !== undefined) {
      stats[key] += n;
    }
  };

  for (const slotId of EQUIP_SLOT_IDS) {
    const raw = equipped[slotId];
    if (!raw) continue;
    const item = hydrateBossItem(raw);

    // Kiểm tra tương thích Class: nếu mặc sai Class -> GIẢM 20% hiệu quả toàn bộ chỉ số món đồ đó!
    const classMatched = isItemMatchedForClass(item, classId);
    const effMult = classMatched ? 1.0 : CLASS_MISMATCH_MULT;
    if (!classMatched) {
      mismatchedSlots.push({
        slot: slotId,
        name: item.name,
        recommended: getItemRecommendedClassesLabel(item),
      });
    }

    // Dòng chính 1
    applyStat(item.mainStat, getItemEffectiveMainValue(item), effMult);

    // Dòng chính 2 (SSR)
    const m2 = getItemEffectiveMain2Value(item);
    if (m2) applyStat(m2.key, m2.value, effMult);

    // Dòng phụ
    for (const sub of item.substats || []) {
      applyStat(sub.key, sub.value, effMult);
    }

    // Thức Tỉnh +10 (SR/SSR) & +15 (SSR)
    if (item.enhanceLevel >= 10 && item.awakening10) {
      applyStat(item.awakening10.key, item.awakening10.value, effMult);
      activeAwakenings.push({ itemName: item.name, ...item.awakening10 });
    }
    if (item.enhanceLevel >= 15 && item.awakening15) {
      applyStat(item.awakening15.key, item.awakening15.value, effMult);
      activeAwakenings.push({ itemName: item.name, ...item.awakening15 });
    }
    if (item.rarity === 'UR' && item.enhanceLevel >= 20 && item.awakening20) {
      applyStat(item.awakening20.key, item.awakening20.value, effMult);
      activeAwakenings.push({ itemName: item.name, ...item.awakening20 });
    }

    // Thuộc tính Cơ Giới Độc Quyền & Nội Tại Lượng Tử của bậc UR
    if (item.rarity === 'UR') {
      if (item.urQuantumMod) {
        applyStat(item.urQuantumMod.key, item.urQuantumMod.value, effMult);
      }
      if (item.urQuantumPassive) {
        const up = item.urQuantumPassive;
        if (up.atkPct) applyStat('atkPct', up.atkPct, effMult);
        if (up.hpPct) applyStat('hpPct', up.hpPct, effMult);
        if (up.dmgReduction) applyStat('dmgReduction', up.dmgReduction, effMult);
        if (up.aspdPct) applyStat('aspdPct', up.aspdPct, effMult);
        if (up.dodgeRate) applyStat('dodgeRate', up.dodgeRate, effMult);
        if (up.critRate) applyStat('critRate', up.critRate, effMult);
        if (up.critDmg) applyStat('critDmg', up.critDmg, effMult);
        if (up.bossDmgPct) applyStat('bossDmgPct', up.bossDmgPct, effMult);
        if (up.ultiDmgPct) applyStat('ultiDmgPct', up.ultiDmgPct, effMult);
      }
    }

    // Đếm bậc & Bộ (UR vẫn tính là >= SSR để không mất Set 6/6 và Hào Quang!)
    if (item.rarity === 'SR') srCount += 1;
    if (item.rarity === 'SSR' || item.rarity === 'UR') {
      ssrCount += 1;
      if (item.rarity === 'UR') urCount += 1;
      if (item.uniquePassive) {
        activeSsrPassives.push({ slot: slotId, itemName: item.name, ...item.uniquePassive });
        if (item.uniquePassive.bossDmgPct) stats.bossDmgPct += item.uniquePassive.bossDmgPct;
        if (item.uniquePassive.critDmgBonus) stats.critDmg += item.uniquePassive.critDmgBonus;
        if (item.uniquePassive.lifesteal) stats.lifesteal += item.uniquePassive.lifesteal;
      }
    }
    if (item.setId && EQUIPMENT_SETS[item.setId]) {
      setCounts[item.setId] = (setCounts[item.setId] || 0) + 1;
    }
  }

  // Kích hoạt 5 Bộ Trang Bị (2 / 4 / 6 món)
  const setBonuses = [];
  const activeSetProcs = new Set();
  const activeSetSummary = [];

  for (const [setId, count] of Object.entries(setCounts)) {
    const def = EQUIPMENT_SETS[setId];
    if (!def || count < 2) continue;
    const tiers = [];
    for (const req of [2, 4, 6]) {
      if (count >= req) {
        const b = def.bonuses[req];
        tiers.push(req);
        setBonuses.push(`${def.icon} ${def.shortName} (${req}/6): ${b.label.replace(/^Bộ \d: /, '')}`);
        if (b.atkPct) atkPctBonus += b.atkPct;
        if (b.hpPct) hpPctBonus += b.hpPct;
        if (b.aspdPct) stats.aspdPct += b.aspdPct;
        if (b.critRate) stats.critRate += b.critRate;
        if (b.critDmg) stats.critDmg += b.critDmg;
        if (b.armorPen) stats.armorPen += b.armorPen;
        if (b.armorBreakPct) stats.armorBreakPct += b.armorBreakPct;
        if (b.rageGain) stats.rageGain += b.rageGain;
        if (b.cdr) stats.cdr += b.cdr;
        if (b.ultiDmgPct) stats.ultiDmgPct += b.ultiDmgPct;
        if (b.lifesteal) stats.lifesteal += b.lifesteal;
        if (b.procId) activeSetProcs.add(b.procId);
      }
    }
    activeSetSummary.push({
      setId,
      name: def.name,
      shortName: def.shortName,
      icon: def.icon,
      color: def.color,
      count,
      tiers,
    });
  }

  // Cộng vĩnh viễn chỉ số từ Cảnh Giới Tu Tiên (Luyện Khí -> Độ Kiếp)
  if (bossProfile?.cultivationBonus && typeof bossProfile.cultivationBonus === 'object') {
    const cb = bossProfile.cultivationBonus;
    stats.atk += Number(cb.atk) || 0;
    stats.hp += Number(cb.hp) || 0;
    stats.def += Number(cb.def) || 0;
    stats.bossDmgPct += Number(cb.bossDmgPct) || 0;
  }

  // Áp dụng % cộng thêm Tấn Công, Sinh Lực & Tốc Đánh
  stats.atk = Math.round(stats.atk * (1 + atkPctBonus / 100));
  stats.hp = Math.round(stats.hp * (1 + hpPctBonus / 100));
  stats.def = Math.round(stats.def);
  stats.aspd = Number(Math.min(3.2, stats.aspd * (1 + stats.aspdPct / 100)).toFixed(2));
  stats.critRate = Number(Math.min(95, stats.critRate).toFixed(1));
  stats.critDmg = Math.round(stats.critDmg);
  stats.armorPen = Math.min(90, Math.round(stats.armorPen));
  stats.cdr = Math.min(55, Number(stats.cdr.toFixed(1)));
  stats.dmgReduction = Math.min(60, Math.round(stats.dmgReduction));
  stats.dodgeRate = Math.min(55, Math.round(stats.dodgeRate));
  stats.rageGain = Math.round(stats.rageGain);
  stats.lifesteal = Math.min(50, Math.round(stats.lifesteal));
  stats.bossDmgPct = Math.round(stats.bossDmgPct);
  stats.armorBreakPct = Math.round(stats.armorBreakPct);
  stats.ultiDmgPct = Math.round(stats.ultiDmgPct);

  // Cộng Lực Chiến từ cấp Kỹ Năng + Nội Tại Thần Binh + Bộ Set
  const sk = bossProfile?.skillLevels || { basic: 1, skill1: 1, passive: 1, ulti: 1 };
  const skillPowerBonus =
    ((sk.basic || 1) - 1) * 450 +
    ((sk.skill1 || 1) - 1) * 620 +
    ((sk.passive || 1) - 1) * 1050 +
    ((sk.ulti || 1) - 1) * 1400;

  const setPowerBonus = activeSetSummary.reduce(
    (sum, s) => sum + (s.tiers.includes(6) ? 6500 : s.tiers.includes(4) ? 2800 : 1200),
    0
  );
  const passivePowerBonus = activeSsrPassives.length * 1650 + activeAwakenings.length * 900 + urCount * 3200;

  const combatPower = Math.round(
    stats.hp * 0.48 +
      stats.atk * 8.2 +
      stats.def * 4.5 +
      stats.critRate * 185 +
      (stats.critDmg - 100) * 58 +
      stats.aspd * 2100 +
      stats.armorPen * 145 +
      stats.cdr * 160 +
      stats.dmgReduction * 130 +
      stats.rageGain * 85 +
      stats.bossDmgPct * 195 +
      stats.ultiDmgPct * 110 +
      skillPowerBonus +
      setPowerBonus +
      passivePowerBonus
  );

  // 4 Bậc Hào Quang VIP: UR (>=1 UR) = UR_MYTHIC | 6/6 SSR = MYTHIC_6 | >=2 SSR = SSR | >=3 SR+ = SR | NONE
  const srOrHigherCount = srCount + ssrCount;
  const auraTier =
    urCount >= 1
      ? 'UR_MYTHIC'
      : ssrCount >= 6
      ? 'MYTHIC_6'
      : ssrCount >= 2
      ? 'SSR'
      : srOrHigherCount >= 3
      ? 'SR'
      : 'NONE';

  const activeUrPassives = [];
  for (const slotId of EQUIP_SLOT_IDS) {
    const raw = equipped[slotId];
    if (!raw) continue;
    const h = hydrateBossItem(raw);
    if (h?.rarity === 'UR' && h.urQuantumPassive) {
      activeUrPassives.push({ slot: slotId, itemName: h.name, ...h.urQuantumPassive });
    }
  }

  return {
    ...stats,
    combatPower,
    srCount,
    ssrCount,
    urCount,
    srOrHigherCount,
    setCounts,
    setBonuses,
    activeSetSummary,
    activeSetProcs: Array.from(activeSetProcs),
    ssrPassives: activeSsrPassives,
    urPassives: activeUrPassives,
    activeAwakenings,
    mismatchedSlots,
    auraTier,
    basicCooldownMs: Math.max(320, Math.round(1000 / Math.max(0.75, stats.aspd))),
  };
}

/**
 * Tính chính xác chênh lệch Lực Chiến (▲ +2,450 / ▼ -300) nếu mặc `candidateItem` vào ô tương ứng!
 */
export function computeItemDeltaCombatPower(bossProfile, candidateItem) {
  if (!bossProfile || !candidateItem) return 0;
  const h = hydrateBossItem(candidateItem);
  const currentStats = computeBossCharacterStats(bossProfile);
  const simulated = {
    ...bossProfile,
    equipped: {
      ...(bossProfile.equipped || {}),
      [h.slot]: h,
    },
  };
  const nextStats = computeBossCharacterStats(simulated);
  return nextStats.combatPower - currentStats.combatPower;
}
