/**
 * shared/tutienWorld.js — Dữ liệu dùng chung cho Thế Giới Mở Tu Tiên 20km² (góc nhìn 45° Võ Lâm/Kiếm Thế):
 * - 5 Vùng Địa Danh (20,000 × 20,000 px) + Vô Tận Hoang Nguyên vô hạn
 * - 3 NPC tương tác, Chuỗi Nhiệm Vụ Chính Tuyến & 3 Nhiệm Vụ Ngày
 * - Quái vật & 2 Đại Boss Dã Ngoại
 * - 7 Đại Cảnh Giới × 9 Tầng (Luyện Khí -> Độ Kiếp) cộng chỉ số vĩnh viễn cho cả Sử Thi & Tu Tiên
 * - Giới hạn chống lạm phát hàng ngày (1,500 Tiên Nguyên quái thường / 3 NV Ngày / 2 Boss Dã Ngoại)
 */

export const CHUNK_SIZE = 1024;
export const CORE_WORLD_RADIUS = 10000; // Vùng lõi 20,000 × 20,000 px (20km² quy ước)
export const SAFE_ZONE_RADIUS = 1400; // Thanh Vân Trấn quanh (0, 0)

// ===== GIỚI HẠN CHỐNG LẠM PHÁT (XÁC THỰC 100% SERVER, RESET 00:00 GMT+7) =====
export const DAILY_MOB_TIEN_NGUYEN_CAP = 1500;
export const DAILY_FIELD_BOSS_CAP = 2;
export const DAILY_QUEST_CAP = 3;
export const OUTER_REALM_TIEN_NGUYEN_REQ = 500;
export const OUTER_REALM_MIN_REALM_IDX = 4; // Hóa Thần Kỳ

// ===== 5 VÙNG ĐỊA DANH + VÔ TẬN HOANG NGUYÊN =====
export const WORLD_REGIONS = {
  thanh_van_tran: {
    id: 'thanh_van_tran',
    name: 'Thanh Vân Trấn',
    subtitle: 'Khu An Toàn • Cổ Trấn Tiên Đạo',
    safeZone: true,
    accent: '#2dd4bf',
    groundA: '#2a4134',
    groundB: '#354f3d',
    mistColor: 'rgba(167, 243, 208, 0.08)',
    levelRange: 'An Toàn',
    stelePos: { x: 0, y: -320 },
  },
  dao_hoa_lam: {
    id: 'dao_hoa_lam',
    name: 'Đào Hoa Lâm',
    subtitle: 'Đông Bắc • Rừng Đào Hoa Yêu (Lv.1–15)',
    safeZone: false,
    accent: '#f472b6',
    groundA: '#2e4736',
    groundB: '#3d5a42',
    mistColor: 'rgba(244, 114, 182, 0.08)',
    levelRange: 'Lv.1–15',
    stelePos: { x: 3000, y: -3000 },
    mobCenter: { x: 2500, y: -2300 },
  },
  truc_lam_kiem_coc: {
    id: 'truc_lam_kiem_coc',
    name: 'Trúc Lâm Kiếm Cốc',
    subtitle: 'Tây Bắc • Rừng Trúc & Linh Thạch (Lv.15–35)',
    safeZone: false,
    accent: '#34d399',
    groundA: '#1d3b32',
    groundB: '#264d40',
    mistColor: 'rgba(52, 211, 153, 0.09)',
    levelRange: 'Lv.15–35',
    stelePos: { x: -3000, y: -3000 },
    mobCenter: { x: -2700, y: -2500 },
  },
  van_hai_tien_son: {
    id: 'van_hai_tien_son',
    name: 'Vân Hải Tiên Sơn',
    subtitle: 'Đông Nam • Hồ Sen & Vân Hải Yêu Vương (Lv.35–60)',
    safeZone: false,
    accent: '#38bdf8',
    groundA: '#1f3b4d',
    groundB: '#294c61',
    mistColor: 'rgba(125, 211, 252, 0.12)',
    levelRange: 'Lv.35–60',
    stelePos: { x: 3200, y: 3100 },
    mobCenter: { x: 3900, y: 3600 },
    bossPos: { x: 4600, y: 4200 },
  },
  u_minh_huyet_coc: {
    id: 'u_minh_huyet_coc',
    name: 'U Minh Huyết Cốc',
    subtitle: 'Tây Nam • Huyết Sương & Huyết Ma Đế Quân (Lv.60–90)',
    safeZone: false,
    accent: '#ef4444',
    groundA: '#331c24',
    groundB: '#47222b',
    mistColor: 'rgba(239, 68, 68, 0.12)',
    levelRange: 'Lv.60–90',
    stelePos: { x: -3200, y: 3100 },
    mobCenter: { x: -4000, y: 3800 },
    bossPos: { x: -4800, y: 4500 },
  },
  vo_tan_hoang_nguyen: {
    id: 'vo_tan_hoang_nguyen',
    name: 'Vô Tận Hoang Nguyên',
    subtitle: 'Biên Giới Vô Hạn • Linh Khí Hỗn Độn (Lv.90+)',
    safeZone: false,
    accent: '#c084fc',
    groundA: '#1e1b38',
    groundB: '#2c254d',
    mistColor: 'rgba(192, 132, 252, 0.12)',
    levelRange: 'Lv.90+ ∞',
  },
};

export const WORLD_REGION_LIST = Object.values(WORLD_REGIONS);

export function getRegionAt(x, y) {
  const dist = Math.hypot(x, y);
  if (dist <= SAFE_ZONE_RADIUS) return WORLD_REGIONS.thanh_van_tran;
  if (dist > CORE_WORLD_RADIUS) return WORLD_REGIONS.vo_tan_hoang_nguyen;
  if (x >= 0 && y < 0) return WORLD_REGIONS.dao_hoa_lam;
  if (x < 0 && y < 0) return WORLD_REGIONS.truc_lam_kiem_coc;
  if (x >= 0 && y >= 0) return WORLD_REGIONS.van_hai_tien_son;
  return WORLD_REGIONS.u_minh_huyet_coc;
}

// ===== 5 BIA TRUYỀN TỐNG (DỊCH CHUYỂN NHANH TRÊN BẢN ĐỒ LỚN M) =====
export const TELEPORT_STELES = [
  { id: 'stele_town', regionId: 'thanh_van_tran', name: 'Bia Thanh Vân Trấn', x: 0, y: -320, unlockedByDefault: true },
  { id: 'stele_peach', regionId: 'dao_hoa_lam', name: 'Bia Đào Hoa Lâm', x: 3000, y: -3000, unlockedByDefault: false },
  { id: 'stele_bamboo', regionId: 'truc_lam_kiem_coc', name: 'Bia Trúc Lâm Kiếm Cốc', x: -3000, y: -3000, unlockedByDefault: false },
  { id: 'stele_cloud', regionId: 'van_hai_tien_son', name: 'Bia Vân Hải Tiên Sơn', x: 3200, y: 3100, unlockedByDefault: false },
  { id: 'stele_blood', regionId: 'u_minh_huyet_coc', name: 'Bia U Minh Huyết Cốc', x: -3200, y: 3100, unlockedByDefault: false },
];

// ===== 3 NPC TƯƠNG TÁC TẠI THANH VÂN TRẤN =====
export const WORLD_NPCS = [
  {
    id: 'thai_at',
    name: 'Thái Ất Chân Nhân',
    title: 'Chưởng Môn Thanh Vân • Chính Tuyến',
    x: 240,
    y: -150,
    color: '#fde047',
    robeColor: '#0f766e',
    icon: '🧙‍♂️',
    greeting:
      'Đạo hữu đã đặt chân tới Thanh Vân Trấn! Hãy thu thập Tiên Nguyên, trảm yêu trừ ma và đột phá Hóa Thần để giải khai Ấn Ký Tu Tiên mở Cánh Cổng Ngoại Giới!',
  },
  {
    id: 'tran_ma',
    name: 'Trưởng Lão Trấn Ma',
    title: 'Bảng Treo Thưởng Hàng Ngày',
    x: -290,
    y: -70,
    color: '#fb923c',
    robeColor: '#9a3412',
    icon: '⚔️',
    greeting:
      'Yêu ma bốn phương đang trỗi dậy! Mỗi ngày ta phát 3 Nhiệm Vụ Trấn Ma và treo thưởng 2 lượt săn Đại Boss Dã Ngoại — hoàn thành sẽ nhận hậu hĩnh Tiên Nguyên!',
  },
  {
    id: 'tien_duoc',
    name: 'Tiên Dược Sư',
    title: 'Đan Dược & Đột Phá Cảnh Giới',
    x: 90,
    y: 250,
    color: '#34d399',
    robeColor: '#065f46',
    icon: '🧪',
    greeting:
      'Linh dược nơi đây giúp đạo hữu hồi phục tức thì, tăng tốc Đằng Vân và giữ vững tâm ma khi độ Thiên Kiếp!',
  },
];

// ===== ĐAN DƯỢC TẠI TIÊN DƯỢC SƯ =====
export const ELIXIR_SHOP_ITEMS = [
  {
    id: 'hp_pill',
    name: 'Cửu Chuyển Hồi Huyết Đan',
    icon: '🔴',
    costTienNguyen: 15,
    desc: 'Hồi ngay 45% Sinh Lực khi chiến đấu (phím 1 / bấm bình đỏ).',
  },
  {
    id: 'mp_pill',
    name: 'Thanh Tâm Tụ Linh Đan',
    icon: '🔵',
    costTienNguyen: 15,
    desc: 'Hồi ngay 60% Linh Lực & +35 Nộ Tuyệt Kỹ (phím 2 / bấm bình xanh).',
  },
  {
    id: 'speed_pill',
    name: 'Thần Hành Đằng Vân Đan',
    icon: '💨',
    costTienNguyen: 25,
    desc: 'Tăng +40% tốc độ chạy & hồi Khinh Công nhanh gấp đôi trong 60 giây.',
  },
];

// ===== MẪU QUÁI VẬT & 2 ĐẠI BOSS DÃ NGOẠI =====
export const WORLD_MOB_TYPES = {
  yeu_lang: {
    id: 'yeu_lang',
    name: 'Yêu Lang Thanh Khâu',
    regionId: 'dao_hoa_lam',
    level: 6,
    hp: 3200,
    atk: 115,
    speed: 112,
    tienNguyenDrop: 12,
    color: '#38bdf8',
    bodyColor: '#1e3a5f',
    radius: 30,
    isBoss: false,
  },
  ho_yeu: {
    id: 'ho_yeu',
    name: 'Hồ Yêu Đào Hoa',
    regionId: 'dao_hoa_lam',
    level: 12,
    hp: 4600,
    atk: 155,
    speed: 124,
    tienNguyenDrop: 16,
    color: '#f472b6',
    bodyColor: '#831843',
    radius: 28,
    isBoss: false,
  },
  kiem_hon: {
    id: 'kiem_hon',
    name: 'Kiếm Hồn Cổ Cốc',
    regionId: 'truc_lam_kiem_coc',
    level: 24,
    hp: 11500,
    atk: 310,
    speed: 132,
    tienNguyenDrop: 24,
    color: '#34d399',
    bodyColor: '#064e3b',
    radius: 32,
    isBoss: false,
  },
  khoi_loi: {
    id: 'khoi_loi',
    name: 'Khôi Lỗi Đá Linh Thạch',
    regionId: 'truc_lam_kiem_coc',
    level: 32,
    hp: 17500,
    atk: 390,
    speed: 92,
    tienNguyenDrop: 30,
    color: '#2dd4bf',
    bodyColor: '#1e293b',
    radius: 38,
    isBoss: false,
  },
  loi_tuong: {
    id: 'loi_tuong',
    name: 'Lôi Tướng Vân Hải',
    regionId: 'van_hai_tien_son',
    level: 46,
    hp: 32000,
    atk: 640,
    speed: 128,
    tienNguyenDrop: 42,
    color: '#60a5fa',
    bodyColor: '#1e3a8a',
    radius: 36,
    isBoss: false,
  },
  hac_yeu: {
    id: 'hac_yeu',
    name: 'Hạc Yêu Tiên Sơn',
    regionId: 'van_hai_tien_son',
    level: 54,
    hp: 39000,
    atk: 760,
    speed: 145,
    tienNguyenDrop: 48,
    color: '#bae6fd',
    bodyColor: '#0c4a6e',
    radius: 33,
    isBoss: false,
  },
  huyet_ma: {
    id: 'huyet_ma',
    name: 'Huyết Ma U Minh',
    regionId: 'u_minh_huyet_coc',
    level: 72,
    hp: 68000,
    atk: 1180,
    speed: 136,
    tienNguyenDrop: 65,
    color: '#ef4444',
    bodyColor: '#450a0a',
    radius: 38,
    isBoss: false,
  },
  ta_tu: {
    id: 'ta_tu',
    name: 'Tà Tu Ma Đạo',
    regionId: 'u_minh_huyet_coc',
    level: 84,
    hp: 84000,
    atk: 1420,
    speed: 142,
    tienNguyenDrop: 78,
    color: '#c084fc',
    bodyColor: '#3b0764',
    radius: 34,
    isBoss: false,
  },
  // 2 ĐẠI BOSS DÃ NGOẠI
  boss_van_hai: {
    id: 'boss_van_hai',
    name: 'Vân Hải Yêu Vương',
    title: 'ĐẠI BOSS DÃ NGOẠI • VÂN HẢI TIÊN SƠN',
    regionId: 'van_hai_tien_son',
    level: 60,
    hp: 195000,
    atk: 1350,
    speed: 108,
    tienNguyenDrop: 240,
    color: '#38bdf8',
    bodyColor: '#0c4a6e',
    radius: 68,
    spawnPos: { x: 4600, y: 4200 },
    isBoss: true,
  },
  boss_huyet_ma: {
    id: 'boss_huyet_ma',
    name: 'Huyết Ma Đế Quân',
    title: 'ĐẠI BOSS DÃ NGOẠI • U MINH HUYẾT CỐC',
    regionId: 'u_minh_huyet_coc',
    level: 90,
    hp: 360000,
    atk: 2150,
    speed: 116,
    tienNguyenDrop: 380,
    color: '#ef4444',
    bodyColor: '#7f1d1d',
    radius: 74,
    spawnPos: { x: -4800, y: 4500 },
    isBoss: true,
  },
};

// ===== CHUỖI NHIỆM VỤ CHÍNH TUYẾN (CHUẨN VÕ LÂM) =====
export const MAIN_QUESTS = [
  {
    id: 'mq_1',
    order: 1,
    category: 'Chính',
    title: 'Gặp Thái Ất Chân Nhân',
    desc: 'Nói chuyện với Thái Ất Chân Nhân tại Thanh Vân Trấn để lĩnh ngộ đạo lộ Tu Tiên.',
    npcId: 'thai_at',
    objectiveType: 'talk',
    targetId: 'thai_at',
    targetCount: 1,
    targetPos: { x: 240, y: -150 },
    rewardTienNguyen: 80,
  },
  {
    id: 'mq_2',
    order: 2,
    category: 'Chính',
    title: 'Trừ Yêu Đào Hoa Lâm',
    desc: 'Tiến về Đông Bắc diệt 8 Yêu Lang hoặc Hồ Yêu đang quấy nhiễu Đào Hoa Lâm.',
    npcId: 'thai_at',
    objectiveType: 'kill',
    targetMobIds: ['yeu_lang', 'ho_yeu'],
    targetCount: 8,
    targetPos: { x: 2450, y: -2250 },
    rewardTienNguyen: 140,
  },
  {
    id: 'mq_3',
    order: 3,
    category: 'Chính',
    title: 'Thí Luyện Trúc Lâm Kiếm Cốc',
    desc: 'Xông vào Trúc Lâm Kiếm Cốc (Tây Bắc) diệt 10 Kiếm Hồn hoặc Khôi Lỗi Đá.',
    npcId: 'thai_at',
    objectiveType: 'kill',
    targetMobIds: ['kiem_hon', 'khoi_loi'],
    targetCount: 10,
    targetPos: { x: -2650, y: -2450 },
    rewardTienNguyen: 220,
  },
  {
    id: 'mq_4',
    order: 4,
    category: 'Chính',
    title: 'Trấn Áp Vân Hải Yêu Vương',
    desc: 'Săn hạ Đại Boss Dã Ngoại Vân Hải Yêu Vương ở Đông Nam (Vân Hải Tiên Sơn).',
    npcId: 'thai_at',
    objectiveType: 'kill',
    targetMobIds: ['boss_van_hai'],
    targetCount: 1,
    targetPos: { x: 4600, y: 4200 },
    rewardTienNguyen: 320,
  },
  {
    id: 'mq_5',
    order: 5,
    category: 'Chính',
    title: 'Trảm Diệt Huyết Ma Đế Quân',
    desc: 'Đột kích U Minh Huyết Cốc (Tây Nam) hạ gục Huyết Ma Đế Quân đoạt huyết tinh Tiên Nguyên.',
    npcId: 'thai_at',
    objectiveType: 'kill',
    targetMobIds: ['boss_huyet_ma'],
    targetCount: 1,
    targetPos: { x: -4800, y: 4500 },
    rewardTienNguyen: 450,
  },
  {
    id: 'mq_6',
    order: 6,
    category: 'Chính',
    title: 'Đột Phá Hóa Thần — Phá Ấn Ngoại Giới',
    desc: 'Tu luyện Đột Phá Cảnh Giới đạt Hóa Thần Kỳ (hoặc tích đủ 500 Tiên Nguyên) để mở Ấn Ký Tu Tiên!',
    npcId: 'thai_at',
    objectiveType: 'realm',
    targetRealmIndex: 4,
    targetCount: 1,
    targetPos: { x: 240, y: -150 },
    rewardTienNguyen: 600,
  },
];

// ===== 3 NHIỆM VỤ HÀNG NGÀY (RESET 00:00 GMT+7) =====
export const DAILY_QUESTS = [
  {
    id: 'dq_wolves',
    category: 'Tu Tiên',
    title: 'Diệt 10 Yêu Lang / Hồ Yêu',
    desc: 'Tuần tra Đào Hoa Lâm diệt 10 Yêu Lang hoặc Hồ Yêu.',
    npcId: 'tran_ma',
    objectiveType: 'kill',
    targetMobIds: ['yeu_lang', 'ho_yeu'],
    targetCount: 10,
    targetPos: { x: 2550, y: -2350 },
    rewardTienNguyen: 120,
  },
  {
    id: 'dq_demons',
    category: 'Tu Tiên',
    title: 'Diệt 10 Kiếm Hồn / Huyết Ma',
    desc: 'Thanh tẩy Trúc Lâm hoặc Huyết Cốc (diệt 10 quái tinh anh).',
    npcId: 'tran_ma',
    objectiveType: 'kill',
    targetMobIds: ['kiem_hon', 'khoi_loi', 'loi_tuong', 'hac_yeu', 'huyet_ma', 'ta_tu'],
    targetCount: 10,
    targetPos: { x: -2750, y: -2550 },
    rewardTienNguyen: 160,
  },
  {
    id: 'dq_boss',
    category: 'Săn Boss',
    title: 'Săn Boss Dã Ngoại (Vân Hải / Huyết Ma)',
    desc: 'Hạ gục 1 Đại Boss Dã Ngoại bất kỳ trong thế giới mở.',
    npcId: 'tran_ma',
    objectiveType: 'kill',
    targetMobIds: ['boss_van_hai', 'boss_huyet_ma'],
    targetCount: 1,
    targetPos: { x: -4800, y: 4500 },
    rewardTienNguyen: 240,
  },
];

// ===== 7 ĐẠI CẢNH GIỚI × 9 TẦNG (LUYỆN KHÍ -> ĐỘ KIẾP) =====
export const CULTIVATION_REALMS = [
  { index: 0, id: 'luyen_khi', name: 'Luyện Khí Kỳ', short: 'Luyện Khí', color: '#94a3b8', baseCost: 60, atkPerStage: 35, hpPerStage: 320, defPerStage: 18 },
  { index: 1, id: 'truc_co', name: 'Trúc Cơ Kỳ', short: 'Trúc Cơ', color: '#34d399', baseCost: 140, atkPerStage: 70, hpPerStage: 650, defPerStage: 36 },
  { index: 2, id: 'kim_dan', name: 'Kim Đan Kỳ', short: 'Kim Đan', color: '#38bdf8', baseCost: 280, atkPerStage: 130, hpPerStage: 1250, defPerStage: 68 },
  { index: 3, id: 'nguyen_anh', name: 'Nguyên Anh Kỳ', short: 'Nguyên Anh', color: '#a855f7', baseCost: 520, atkPerStage: 230, hpPerStage: 2200, defPerStage: 120 },
  { index: 4, id: 'hoa_than', name: 'Hóa Thần Kỳ', short: 'Hóa Thần', color: '#fde047', baseCost: 900, atkPerStage: 390, hpPerStage: 3800, defPerStage: 210 },
  { index: 5, id: 'dai_thua', name: 'Đại Thừa Kỳ', short: 'Đại Thừa', color: '#f97316', baseCost: 1450, atkPerStage: 640, hpPerStage: 6200, defPerStage: 340 },
  { index: 6, id: 'do_kiep', name: 'Độ Kiếp Chí Tôn', short: 'Độ Kiếp', color: '#22d3ee', baseCost: 2200, atkPerStage: 1050, hpPerStage: 10200, defPerStage: 550 },
];

export const MAX_REALM_INDEX = CULTIVATION_REALMS.length - 1;
export const MAX_STAGE_PER_REALM = 9;

export function getCultivationSummary(realmIndex = 0, realmStage = 1) {
  const rIdx = Math.max(0, Math.min(MAX_REALM_INDEX, Math.floor(Number(realmIndex) || 0)));
  const st = Math.max(1, Math.min(MAX_STAGE_PER_REALM, Math.floor(Number(realmStage) || 1)));
  const realm = CULTIVATION_REALMS[rIdx];
  const isMax = rIdx === MAX_REALM_INDEX && st === MAX_STAGE_PER_REALM;
  const isMajorBreakthrough = st === MAX_STAGE_PER_REALM && rIdx < MAX_REALM_INDEX;

  // Tổng chỉ số cộng vĩnh viễn cho CẢ Sử Thi & Tu Tiên!
  let bonusAtk = 0;
  let bonusHp = 0;
  let bonusDef = 0;
  for (let i = 0; i <= rIdx; i++) {
    const r = CULTIVATION_REALMS[i];
    const count = i < rIdx ? MAX_STAGE_PER_REALM : st - 1;
    bonusAtk += count * r.atkPerStage;
    bonusHp += count * r.hpPerStage;
    bonusDef += count * r.defPerStage;
  }
  const bonusBossDmgPct = rIdx * 4 + (rIdx >= 4 ? 10 : 0);

  const nextCost = isMax
    ? 0
    : Math.round(realm.baseCost * (1 + (st - 1) * 0.22) * (isMajorBreakthrough ? 1.85 : 1.0));

  const nextTitle = isMax
    ? 'ĐỈNH PHONG ĐỘ KIẾP'
    : isMajorBreakthrough
    ? `${CULTIVATION_REALMS[rIdx + 1].name} - Tầng 1`
    : `${realm.name} - Tầng ${st + 1}`;

  return {
    realmIndex: rIdx,
    realmStage: st,
    realmId: realm.id,
    realmName: realm.name,
    shortName: realm.short,
    color: realm.color,
    fullTitle: `${realm.name.toUpperCase()} - Tầng ${st}`,
    isMax,
    isMajorBreakthrough,
    nextCost,
    nextTitle,
    bonuses: {
      atk: Math.round(bonusAtk),
      hp: Math.round(bonusHp),
      def: Math.round(bonusDef),
      bossDmgPct: bonusBossDmgPct,
    },
  };
}
