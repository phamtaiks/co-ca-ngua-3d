import crypto from 'node:crypto';
import {
  BOSS_CLASSES,
  getExpForBossLevel,
  getSkillUpgradeCost,
  MAX_BOSS_LEVEL,
} from '../../shared/bossClasses.js';
import {
  BOSS_ITEM_TEMPLATE_MAP,
  BOSS_SHOP_CONSUMABLES,
  BOSS_SHOP_SR_ITEMS,
  BOSS_SHOP_SSR_ITEMS,
  computeBossCharacterStats,
  createItemInstanceFromShop,
  EQUIP_SLOT_IDS,
  EQUIP_SLOTS,
  EQUIPMENT_SETS,
  getEnhanceCost,
  getReforgeCost,
  getSalvageReward,
  getShopItemById,
  getItemRecommendedClassesLabel,
  hydrateBossItem,
  isItemMatchedForClass,
  ITEM_RARITIES,
  rollBossDropItem,
  rollSubstatsForItem,
} from '../../shared/bossItems.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';

const MAX_INVENTORY_SIZE = 100;
const memBossRpgProfiles = new Map();
let tableUnavailable = false;

function secureRand() {
  return crypto.randomInt(0, 1_000_000) / 1_000_000;
}

export function createDefaultBossRpgProfile() {
  return {
    classId: null, // null = người chơi chưa chọn 1 trong 6 Class
    level: 1,
    exp: 0,
    bossSouls: 260, // Hồn Boss riêng biệt 100% với Cờ Cá Ngựa
    enhanceStones: 20, // Đá Cường Hóa
    skillBooks: 2, // Sách Kỹ Năng
    classChangeCards: 0, // Thẻ Chuyển Chức
    skillLevels: { basic: 1, skill1: 1, passive: 1, ulti: 1 },
    equipped: {
      weapon: null,
      helmet: null,
      armor: null,
      boots: null,
      ring: null,
      artifact: null,
    },
    inventory: [],
    totalBossDamage: 0,
    bossKills: 0,
    cultivationBonus: { atk: 0, hp: 0, def: 0, bossDmgPct: 0 },
  };
}

function normalizeBossRpgProfile(raw) {
  const def = createDefaultBossRpgProfile();
  if (!raw || typeof raw !== 'object') return def;

  const classId = raw.classId && BOSS_CLASSES[raw.classId] ? raw.classId : null;
  const sk = raw.skillLevels && typeof raw.skillLevels === 'object' ? raw.skillLevels : {};
  const eq = raw.equipped && typeof raw.equipped === 'object' ? raw.equipped : {};

  const equipped = {};
  for (const slotId of EQUIP_SLOT_IDS) {
    equipped[slotId] = eq[slotId] && typeof eq[slotId] === 'object' ? hydrateBossItem(eq[slotId]) : null;
  }

  const inventory = Array.isArray(raw.inventory)
    ? raw.inventory
        .slice(0, MAX_INVENTORY_SIZE)
        .map((it) => (it && typeof it === 'object' ? hydrateBossItem(it) : null))
        .filter(Boolean)
    : [];

  return {
    classId,
    level: Math.max(1, Math.min(MAX_BOSS_LEVEL, Math.floor(Number(raw.level) || 1))),
    exp: Math.max(0, Math.floor(Number(raw.exp) || 0)),
    bossSouls: Math.max(0, Math.floor(Number(raw.bossSouls ?? def.bossSouls))),
    enhanceStones: Math.max(0, Math.floor(Number(raw.enhanceStones ?? def.enhanceStones))),
    skillBooks: Math.max(0, Math.floor(Number(raw.skillBooks ?? def.skillBooks))),
    classChangeCards: Math.max(0, Math.floor(Number(raw.classChangeCards) || 0)),
    skillLevels: {
      basic: Math.max(1, Math.min(10, Math.floor(Number(sk.basic) || 1))),
      skill1: Math.max(1, Math.min(10, Math.floor(Number(sk.skill1) || 1))),
      passive: Math.max(1, Math.min(5, Math.floor(Number(sk.passive) || 1))),
      ulti: Math.max(1, Math.min(5, Math.floor(Number(sk.ulti) || 1))),
    },
    equipped,
    inventory,
    totalBossDamage: Math.max(0, Math.floor(Number(raw.totalBossDamage) || 0)),
    bossKills: Math.max(0, Math.floor(Number(raw.bossKills) || 0)),
    cultivationBonus: {
      atk: Math.max(0, Math.floor(Number(raw.cultivationBonus?.atk) || 0)),
      hp: Math.max(0, Math.floor(Number(raw.cultivationBonus?.hp) || 0)),
      def: Math.max(0, Math.floor(Number(raw.cultivationBonus?.def) || 0)),
      bossDmgPct: Math.max(0, Math.floor(Number(raw.cultivationBonus?.bossDmgPct) || 0)),
    },
  };
}

export async function getOrCreateBossRpgProfile(playerId) {
  if (!playerId) return createDefaultBossRpgProfile();
  if (memBossRpgProfiles.has(playerId)) {
    return memBossRpgProfiles.get(playerId);
  }

  if (!isSupabaseConfigured || !supabase || tableUnavailable) {
    const init = createDefaultBossRpgProfile();
    memBossRpgProfiles.set(playerId, init);
    return init;
  }

  try {
    const { data, error } = await supabase
      .from('boss_rpg_profiles')
      .select('data')
      .eq('player_id', playerId)
      .maybeSingle();

    if (error) {
      if (String(error.message || '').includes('does not exist')) {
        tableUnavailable = true;
      }
      const init = createDefaultBossRpgProfile();
      memBossRpgProfiles.set(playerId, init);
      return init;
    }

    if (data?.data) {
      const normalized = normalizeBossRpgProfile(data.data);
      memBossRpgProfiles.set(playerId, normalized);
      return normalized;
    }

    const init = createDefaultBossRpgProfile();
    memBossRpgProfiles.set(playerId, init);
    await saveBossRpgProfile(playerId, init);
    return init;
  } catch {
    const init = createDefaultBossRpgProfile();
    memBossRpgProfiles.set(playerId, init);
    return init;
  }
}

export async function saveBossRpgProfile(playerId, profile) {
  if (!playerId || !profile) return profile;
  const normalized = normalizeBossRpgProfile(profile);
  memBossRpgProfiles.set(playerId, normalized);

  if (!isSupabaseConfigured || !supabase || tableUnavailable) return normalized;
  try {
    const { error } = await supabase.from('boss_rpg_profiles').upsert(
      {
        player_id: playerId,
        data: normalized,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
    if (error && String(error.message || '').includes('does not exist')) {
      tableUnavailable = true;
    }
  } catch {}
  return normalized;
}

export function getBossShopCatalog() {
  return {
    sr: BOSS_SHOP_SR_ITEMS,
    ssr: BOSS_SHOP_SSR_ITEMS,
    consumables: BOSS_SHOP_CONSUMABLES,
    sets: EQUIPMENT_SETS,
  };
}

export function buildRpgClientBundle(profile) {
  const normalized = normalizeBossRpgProfile(profile);
  const computedStats = computeBossCharacterStats(normalized);
  const expNeeded = getExpForBossLevel(normalized.level);
  return {
    rpgProfile: normalized,
    computedStats,
    expNeeded,
  };
}

function locateItemInProfile(prof, { targetType, slot, uid }) {
  if (targetType === 'equipped' && slot && EQUIP_SLOTS[slot]) {
    return prof.equipped[slot] || null;
  }
  if (uid) {
    const bagIt = prof.inventory.find((it) => it && it.uid === uid);
    if (bagIt) return bagIt;
    for (const s of EQUIP_SLOT_IDS) {
      if (prof.equipped[s]?.uid === uid) return prof.equipped[s];
    }
  }
  return null;
}

// ===== 1. CHỌN 1 CLASS DUY NHẤT (KHÓA CỐ ĐỊNH) & ĐỔI CLASS BẰNG THẺ CHUYỂN CHỨC =====
export async function chooseInitialBossClass(playerId, classId) {
  const cls = BOSS_CLASSES[classId];
  if (!cls) return { ok: false, error: 'Class không hợp lệ.' };

  const prof = await getOrCreateBossRpgProfile(playerId);
  if (prof.classId) {
    return {
      ok: false,
      error: 'Bạn đã khóa Class rồi! Hãy mua "Thẻ Chuyển Chức" trong Shop Boss Riêng để đổi nghề.',
    };
  }

  prof.classId = cls.id;
  if (!prof.equipped.weapon) {
    const colByClass = { knight: 1, archer: 2, lancer: 3, assassin: 4, swordmage: 1, berserker: 5 };
    const col = colByClass[cls.id] || 1;
    const tpl = BOSS_ITEM_TEMPLATE_MAP[`weapon_N_${col}`];
    prof.equipped.weapon = hydrateBossItem({
      uid: `starter_wep_${Date.now()}`,
      templateId: tpl.templateId,
      slot: 'weapon',
      rarity: 'N',
      col: tpl.col,
      name: tpl.name,
      icon: tpl.icon,
      enhanceLevel: 0,
      mainStat: 'atk',
      mainValue: tpl.mainValue,
      substats: [{ key: 'critRate', value: 2.0, quality: 'blue' }],
      createdAt: Date.now(),
    });
  }

  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    ...buildRpgClientBundle(prof),
    message: `🎉 Đã khóa nghề nghiệp ${cls.icon} ${cls.name}! Sẵn sàng chinh phạt Ma Vương!`,
  };
}

export async function changeBossClassWithCard(playerId, newClassId) {
  const cls = BOSS_CLASSES[newClassId];
  if (!cls) return { ok: false, error: 'Class mới không hợp lệ.' };

  const prof = await getOrCreateBossRpgProfile(playerId);
  if (!prof.classId) {
    return chooseInitialBossClass(playerId, newClassId);
  }
  if (prof.classId === newClassId) {
    return { ok: false, error: `Bạn đang là ${cls.name} rồi!` };
  }
  if ((prof.classChangeCards || 0) < 1) {
    return {
      ok: false,
      error: 'Cần 1 Thẻ Chuyển Chức (mua trong Shop Boss Riêng bằng Hồn Boss) để đổi Class!',
    };
  }

  prof.classChangeCards -= 1;
  prof.classId = newClassId;
  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    ...buildRpgClientBundle(prof),
    message: `📜 Chuyển chức thành công sang ${cls.icon} ${cls.name} (giữ nguyên Lv.${prof.level})!`,
  };
}

// ===== 2. TRANG BỊ / THÁO ĐỒ / CƯỜNG HÓA +0..+15 & THỨC TỈNH / TẨY LUYỆN / TÁCH ĐỒ =====
export async function equipBossItem(playerId, uid) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  const idx = prof.inventory.findIndex((it) => it && it.uid === uid);
  if (idx === -1) {
    return { ok: false, error: 'Không tìm thấy trang bị trong túi đồ.' };
  }

  const item = prof.inventory[idx];
  const slotId = item.slot;
  if (!EQUIP_SLOTS[slotId]) {
    return { ok: false, error: 'Loại trang bị không hợp lệ.' };
  }

  const prevEquipped = prof.equipped[slotId];
  prof.inventory.splice(idx, 1);
  if (prevEquipped) {
    prof.inventory.unshift(prevEquipped);
  }
  prof.equipped[slotId] = item;

  await saveBossRpgProfile(playerId, prof);
  const matched = isItemMatchedForClass(item, prof.classId);
  const recLabel = getItemRecommendedClassesLabel(item);
  return {
    ok: true,
    classMatched: matched,
    ...buildRpgClientBundle(prof),
    message: matched
      ? `⚔️ Đã trang bị [${item.rarity}] ${item.name} (100% sức mạnh)!`
      : `⚠️ Đã trang bị [${item.rarity}] ${item.name} — KHÁC CLASS (dành cho ${recLabel}), hiệu quả bị GIẢM 20%!`,
  };
}

export async function unequipBossSlot(playerId, slotId) {
  if (!EQUIP_SLOTS[slotId]) return { ok: false, error: 'Ô trang bị không hợp lệ.' };
  const prof = await getOrCreateBossRpgProfile(playerId);
  const item = prof.equipped[slotId];
  if (!item) return { ok: false, error: 'Ô này chưa mặc trang bị.' };
  if (prof.inventory.length >= MAX_INVENTORY_SIZE) {
    return { ok: false, error: `Túi đồ đã đầy (${MAX_INVENTORY_SIZE}/${MAX_INVENTORY_SIZE})! Hãy tách bớt đồ thừa.` };
  }

  prof.equipped[slotId] = null;
  prof.inventory.unshift(item);
  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    ...buildRpgClientBundle(prof),
    message: `Đã tháo ${item.name} vào túi đồ.`,
  };
}

export async function enhanceBossItem(playerId, { targetType, slot, uid }) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  const item = locateItemInProfile(prof, { targetType, slot, uid });
  if (!item) return { ok: false, error: 'Không tìm thấy trang bị để cường hóa.' };

  const cost = getEnhanceCost(item);
  if (cost.isMax) {
    return { ok: false, error: `${item.name} đã đạt giới hạn tối đa +${cost.maxEnhance} của bậc ${item.rarity}!` };
  }
  if (prof.enhanceStones < cost.stones) {
    return {
      ok: false,
      error: `Thiếu Đá Cường Hóa! Cần ${cost.stones} 💎 (đang có ${prof.enhanceStones} 💎).`,
    };
  }
  if (prof.bossSouls < cost.souls) {
    return {
      ok: false,
      error: `Thiếu Hồn Boss! Cần ${cost.souls} 🔥 (đang có ${prof.bossSouls} 🔥).`,
    };
  }

  prof.enhanceStones -= cost.stones;
  prof.bossSouls -= cost.souls;

  const roll = crypto.randomInt(1, 101);
  const success = roll <= cost.successRate;
  let awakenedMsg = '';
  if (success) {
    item.enhanceLevel = (Number(item.enhanceLevel) || 0) + 1;
    if (item.enhanceLevel === 10 && item.awakening10) {
      awakenedMsg = ` 🔥 MỞ KHÓA THỨC TỈNH +10 (${item.awakening10.label})!`;
    } else if (item.enhanceLevel === 15 && item.awakening15) {
      awakenedMsg = ` 👑 MỞ KHÓA THỨC TỈNH TỐI THƯỢNG +15 (${item.awakening15.label})!`;
    }
  }

  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    success,
    newEnhanceLevel: item.enhanceLevel,
    item,
    ...buildRpgClientBundle(prof),
    message: success
      ? `✨ Cường hóa THÀNH CÔNG! ${item.name} lên +${item.enhanceLevel}!${awakenedMsg}`
      : `💨 Cường hóa thất bại (${cost.successRate}%), trang bị giữ nguyên +${item.enhanceLevel}.`,
  };
}

/**
 * TẨY LUYỆN DÒNG PHỤ (Chỉ dành cho SR & SSR):
 * Trừ Đá Cường Hóa + Hồn Boss → Roll ra bộ dòng phụ mới (Trắng / Lam / Tím / Vàng MAX)
 * lưu vào `item.pendingReforge` để người chơi so sánh và chọn "Giữ Cũ" hoặc "Lấy Mới"!
 */
export async function reforgeBossItem(playerId, { targetType, slot, uid }) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  const item = locateItemInProfile(prof, { targetType, slot, uid });
  if (!item) return { ok: false, error: 'Không tìm thấy trang bị để tẩy luyện.' };

  const cost = getReforgeCost(item);
  if (!cost.allowed) {
    return { ok: false, error: 'Chỉ trang bị phẩm chất SR và SSR mới được Tẩy Luyện Dòng Phụ!' };
  }
  if (prof.enhanceStones < cost.stones) {
    return {
      ok: false,
      error: `Thiếu Đá Cường Hóa! Cần ${cost.stones} 💎 (đang có ${prof.enhanceStones} 💎).`,
    };
  }
  if (prof.bossSouls < cost.souls) {
    return {
      ok: false,
      error: `Thiếu Hồn Boss! Cần ${cost.souls} 🔥 (đang có ${prof.bossSouls} 🔥).`,
    };
  }

  prof.enhanceStones -= cost.stones;
  prof.bossSouls -= cost.souls;
  const rolled = rollSubstatsForItem(item.slot, item.rarity, secureRand);
  item.pendingReforge = rolled;

  await saveBossRpgProfile(playerId, prof);
  const hasGold = rolled.some((s) => s.quality === 'gold');
  return {
    ok: true,
    item,
    pendingReforge: rolled,
    ...buildRpgClientBundle(prof),
    message: hasGold
      ? `🌟 TẨY LUYỆN ĐẠI CÁT! Xuất hiện dòng VÀNG MAX — Hãy chọn "Lấy Mới" hoặc "Giữ Cũ"!`
      : `🔮 Đã tẩy luyện dòng phụ mới cho ${item.name} — Hãy chọn "Lấy Mới" hoặc "Giữ Cũ"!`,
  };
}

export async function commitReforgeBossItem(playerId, { targetType, slot, uid, accept = false }) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  const item = locateItemInProfile(prof, { targetType, slot, uid });
  if (!item) return { ok: false, error: 'Không tìm thấy trang bị.' };
  if (!Array.isArray(item.pendingReforge) || item.pendingReforge.length === 0) {
    return { ok: false, error: 'Trang bị này không có kết quả tẩy luyện chờ xác nhận.' };
  }

  if (accept) {
    item.substats = item.pendingReforge.map((s) => ({ ...s }));
  }
  delete item.pendingReforge;

  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    accepted: Boolean(accept),
    item,
    ...buildRpgClientBundle(prof),
    message: accept
      ? `✅ Đã lưu bộ dòng phụ MỚI cho ${item.name}!`
      : `↩️ Đã giữ nguyên bộ dòng phụ CŨ của ${item.name}.`,
  };
}

export async function salvageBossItems(playerId, { uid, mode }) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  let totalSouls = 0;
  let totalStones = 0;
  let salvagedCount = 0;

  if (mode === 'all_n' || mode === 'all_nr') {
    const keep = [];
    for (const it of prof.inventory) {
      const shouldSalvage =
        mode === 'all_n' ? it?.rarity === 'N' : it?.rarity === 'N' || it?.rarity === 'R';
      if (shouldSalvage) {
        const rew = getSalvageReward(it);
        totalSouls += rew.bossSouls;
        totalStones += rew.enhanceStones;
        salvagedCount += 1;
      } else {
        keep.push(it);
      }
    }
    if (salvagedCount === 0) {
      return {
        ok: false,
        error: mode === 'all_n' ? 'Không có đồ phẩm chất N nào trong túi để tách!' : 'Không có đồ N/R nào để tách!',
      };
    }
    prof.inventory = keep;
  } else {
    const idx = prof.inventory.findIndex((it) => it && it.uid === uid);
    if (idx === -1) return { ok: false, error: 'Không tìm thấy trang bị trong túi đồ.' };
    const [removed] = prof.inventory.splice(idx, 1);
    const rew = getSalvageReward(removed);
    totalSouls = rew.bossSouls;
    totalStones = rew.enhanceStones;
    salvagedCount = 1;
  }

  prof.bossSouls += totalSouls;
  prof.enhanceStones += totalStones;
  await saveBossRpgProfile(playerId, prof);

  return {
    ok: true,
    salvagedCount,
    totalSouls,
    totalStones,
    ...buildRpgClientBundle(prof),
    message: `♻️ Đã tách ${salvagedCount} trang bị → +${totalSouls} 🔥 Hồn Boss & +${totalStones} 💎 Đá Cường Hóa!`,
  };
}

// ===== 3. NÂNG CẤP 4 KỸ NĂNG CLASS =====
export async function upgradeBossSkill(playerId, slot) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  if (!prof.classId || !BOSS_CLASSES[prof.classId]) {
    return { ok: false, error: 'Hãy chọn Class trước khi nâng cấp kỹ năng.' };
  }
  const cls = BOSS_CLASSES[prof.classId];
  const skillDef = cls.skills[slot];
  if (!skillDef) return { ok: false, error: 'Kỹ năng không hợp lệ.' };

  const curLv = prof.skillLevels[slot] || 1;
  if (curLv >= skillDef.maxLevel) {
    return { ok: false, error: `${skillDef.name} đã đạt cấp tối đa (${skillDef.maxLevel})!` };
  }

  const cost = getSkillUpgradeCost(slot, curLv);
  if (prof.bossSouls < cost.bossSouls) {
    return {
      ok: false,
      error: `Thiếu Hồn Boss! Cần ${cost.bossSouls} 🔥 (đang có ${prof.bossSouls} 🔥).`,
    };
  }
  if (prof.skillBooks < cost.skillBooks) {
    return {
      ok: false,
      error: `Thiếu Sách Kỹ Năng! Cần ${cost.skillBooks} 📘 (mua trong Shop Boss Riêng).`,
    };
  }

  prof.bossSouls -= cost.bossSouls;
  prof.skillBooks -= cost.skillBooks;
  prof.skillLevels[slot] = curLv + 1;
  await saveBossRpgProfile(playerId, prof);

  return {
    ok: true,
    slot,
    newLevel: prof.skillLevels[slot],
    ...buildRpgClientBundle(prof),
    message: `⚡ Nâng cấp ${skillDef.name} lên Cấp ${prof.skillLevels[slot]}/${skillDef.maxLevel}!`,
  };
}

// ===== 4. SHOP BOSS RIÊNG (30 SR + 30 SSR + VẬT PHẨM — 100% HỒN BOSS, TÁCH BIỆT 100% CỜ CÁ NGỰA) =====
export async function buyFromBossShop(playerId, shopId) {
  const shopDef = getShopItemById(shopId);
  if (!shopDef) return { ok: false, error: 'Vật phẩm Shop Boss không tồn tại.' };
  if (shopDef.category !== 'consumable' && shopDef.rarity !== 'SR' && shopDef.rarity !== 'SSR') {
    return { ok: false, error: 'Vật phẩm này không bán trong Shop Boss Riêng.' };
  }

  const prof = await getOrCreateBossRpgProfile(playerId);
  const price = Math.max(1, Math.floor(Number(shopDef.priceSouls) || 0));
  if (prof.bossSouls < price) {
    return {
      ok: false,
      error: `Không đủ Hồn Boss! Cần ${price.toLocaleString('vi-VN')} 🔥 (đang có ${prof.bossSouls.toLocaleString('vi-VN')} 🔥).`,
    };
  }

  if (shopDef.category === 'consumable') {
    prof.bossSouls -= price;
    if (shopDef.grant?.enhanceStones) prof.enhanceStones += shopDef.grant.enhanceStones;
    if (shopDef.grant?.skillBooks) prof.skillBooks += shopDef.grant.skillBooks;
    if (shopDef.grant?.classChangeCards) prof.classChangeCards += shopDef.grant.classChangeCards;
    await saveBossRpgProfile(playerId, prof);
    return {
      ok: true,
      purchased: shopDef,
      ...buildRpgClientBundle(prof),
      message: `🛒 Đã mua ${shopDef.icon} ${shopDef.name} (-${price} 🔥 Hồn Boss)!`,
    };
  }

  if (prof.inventory.length >= MAX_INVENTORY_SIZE) {
    return { ok: false, error: `Túi đồ đã đầy (${MAX_INVENTORY_SIZE}/${MAX_INVENTORY_SIZE})! Hãy tách bớt đồ N/R trước khi mua.` };
  }

  prof.bossSouls -= price;
  const newItem = createItemInstanceFromShop(shopDef, secureRand);
  prof.inventory.unshift(newItem);
  await saveBossRpgProfile(playerId, prof);

  const rarName = ITEM_RARITIES[newItem.rarity]?.name || newItem.rarity;
  const matched = isItemMatchedForClass(newItem, prof.classId);
  const recLabel = getItemRecommendedClassesLabel(newItem);
  return {
    ok: true,
    classMatched: matched,
    purchasedItem: newItem,
    ...buildRpgClientBundle(prof),
    message: matched
      ? `👑 Mua thành công [${newItem.rarity} - ${rarName}] ${newItem.name} (-${price} 🔥 Hồn Boss)!`
      : `⚠️ Đã mua [${newItem.rarity}] ${newItem.name} (-${price} 🔥) — Lưu ý: Đồ này dành cho ${recLabel}, bạn mặc sẽ bị GIẢM 20% hiệu quả!`,
  };
}

// ===== 5. PHẦN THƯỞNG KHI BOSS CHẾT (EXP + HỒN BOSS + ĐÁ CH + RƠI 1–3 ĐỒ CHỈ TRONG 60 MÓN N 70% / R 30%) =====
export async function grantBossKillLoot(playerId, { rank = 99, bossLevel = 1, isLastHit = false, damageDealt = 0 }) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  const stats = computeBossCharacterStats(prof);

  // Kiểm tra Nội Tại Mũ SSR (+15% Hồn Boss & +20% EXP!)
  let helmSoulsBonus = 0;
  let helmExpBonus = 0;
  for (const sp of stats.ssrPassives || []) {
    if (sp.bossSoulsBonusPct) helmSoulsBonus = Math.max(helmSoulsBonus, sp.bossSoulsBonusPct);
    if (sp.bossExpBonusPct) helmExpBonus = Math.max(helmExpBonus, sp.bossExpBonusPct);
  }

  const rankMult = rank === 1 ? 2.4 : rank <= 3 ? 1.75 : rank <= 10 ? 1.35 : 1.0;
  const baseSouls = 95 + (bossLevel - 1) * 28;
  let bossSoulsGained = Math.round((baseSouls * rankMult + (isLastHit ? 65 : 0)) * (1 + helmSoulsBonus));

  const baseExp = 240 + (bossLevel - 1) * 85;
  const expGained = Math.round(
    (baseExp * (rank === 1 ? 1.45 : rank <= 3 ? 1.25 : 1.0) + (isLastHit ? 90 : 0)) * (1 + helmExpBonus)
  );
  const stonesGained = Math.round((8 + (bossLevel - 1) * 2) * (rank <= 3 ? 1.4 : 1.0)) + (isLastHit ? 5 : 0);

  // Rơi ngẫu nhiên 1–3 trang bị: TUYỆT ĐỐI CHỈ RƠI N (70%) HOẶC R (30%) — KHÔNG BAO GIỜ SR/SSR!
  const dropCount =
    rank === 1 ? 3 : rank <= 3 ? crypto.randomInt(2, 4) : crypto.randomInt(1, 3);
  const drops = [];
  for (let i = 0; i < dropCount; i++) {
    const item = rollBossDropItem(bossLevel, secureRand, 'bossdrop');
    drops.push(item);
    if (prof.inventory.length < MAX_INVENTORY_SIZE) {
      prof.inventory.unshift(item);
    } else {
      const rew = getSalvageReward(item);
      bossSoulsGained += rew.bossSouls;
    }
  }

  prof.bossSouls += bossSoulsGained;
  prof.enhanceStones += stonesGained;
  prof.bossKills = (prof.bossKills || 0) + 1;
  if (damageDealt > 0) {
    prof.totalBossDamage = (prof.totalBossDamage || 0) + Math.floor(damageDealt);
  }

  prof.exp += expGained;
  let levelsGained = 0;
  while (prof.level < MAX_BOSS_LEVEL) {
    const need = getExpForBossLevel(prof.level);
    if (prof.exp >= need) {
      prof.exp -= need;
      prof.level += 1;
      levelsGained += 1;
      prof.skillBooks += 1;
    } else {
      break;
    }
  }

  await saveBossRpgProfile(playerId, prof);
  return {
    rank,
    isLastHit,
    expGained,
    levelsGained,
    newLevel: prof.level,
    bossSouls: bossSoulsGained,
    enhanceStones: stonesGained,
    helmLootBonus: helmSoulsBonus > 0 || helmExpBonus > 0,
    drops,
  };
}

export async function devGrantBossResources(playerId, { bossSouls = 5000, enhanceStones = 150, skillBooks = 10 }) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  prof.bossSouls += bossSouls;
  prof.enhanceStones += enhanceStones;
  prof.skillBooks += skillBooks;
  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    ...buildRpgClientBundle(prof),
    message: `⚡ [DEV] +${bossSouls.toLocaleString('vi-VN')} 🔥 Hồn Boss • +${enhanceStones} 💎 Đá CH • +${skillBooks} 📘 Sách KN!`,
  };
}

export function getMemBossRpgProfiles() {
  return memBossRpgProfiles;
}
