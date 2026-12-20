import crypto from 'node:crypto';
import {
  BOSS_CLASSES,
  getExpForBossLevel,
  getSkillUpgradeCost,
  MAX_BOSS_LEVEL,
} from '../../shared/bossClasses.js';
import {
  BOSS_SHOP_CONSUMABLES,
  BOSS_SHOP_SR_ITEMS,
  BOSS_SHOP_SSR_ITEMS,
  computeBossCharacterStats,
  createItemInstanceFromShop,
  EQUIP_SLOT_IDS,
  EQUIP_SLOTS,
  getEnhanceCost,
  getSalvageReward,
  getShopItemById,
  ITEM_RARITIES,
  rollBossDropItem,
} from '../../shared/bossItems.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';

const MAX_INVENTORY_SIZE = 80;
const memBossRpgProfiles = new Map();
let tableUnavailable = false;

function secureRand() {
  return crypto.randomInt(0, 1_000_000) / 1_000_000;
}

export function createDefaultBossRpgProfile() {
  return {
    classId: null, // null = người chơi chưa chọn 1 trong 6 Class (sẽ hiện màn hình Chọn Nghề Nghiệp!)
    level: 1,
    exp: 0,
    bossSouls: 260, // Hồn Boss riêng biệt 100% với Cờ Cá Ngựa
    enhanceStones: 16, // Đá Cường Hóa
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
    equipped[slotId] = eq[slotId] && typeof eq[slotId] === 'object' ? eq[slotId] : null;
  }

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
    inventory: Array.isArray(raw.inventory) ? raw.inventory.slice(0, MAX_INVENTORY_SIZE) : [],
    totalBossDamage: Math.max(0, Math.floor(Number(raw.totalBossDamage) || 0)),
    bossKills: Math.max(0, Math.floor(Number(raw.bossKills) || 0)),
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
  // Tặng 1 vũ khí N khởi đầu để tân thủ có sẵn trang bị cảm nhận hệ thống đồ
  if (!prof.equipped.weapon) {
    const starterWeapon = {
      uid: `starter_wep_${Date.now()}`,
      slot: 'weapon',
      rarity: 'N',
      name: `Vũ Khí Khởi Nguyên • ${cls.name}`,
      enhanceLevel: 0,
      mainStat: 'atk',
      mainValue: 245,
      substats: [{ key: 'critRate', value: 2.5 }],
      setKey: null,
      specialPassive: null,
      createdAt: Date.now(),
    };
    prof.equipped.weapon = starterWeapon;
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
  prof.classId = newClassId; // Giữ nguyên 100% Level, EXP, Kỹ Năng, Hồn Boss & Trang Bị!
  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    ...buildRpgClientBundle(prof),
    message: `📜 Chuyển chức thành công sang ${cls.icon} ${cls.name} (giữ nguyên Lv.${prof.level})!`,
  };
}

// ===== 2. TRANG BỊ / THÁO ĐỒ / CƯỜNG HÓA +0..+15 / TÁCH ĐỒ =====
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
  return {
    ok: true,
    ...buildRpgClientBundle(prof),
    message: `⚔️ Đã trang bị [${item.rarity}] ${item.name}!`,
  };
}

export async function unequipBossSlot(playerId, slotId) {
  if (!EQUIP_SLOTS[slotId]) return { ok: false, error: 'Ô trang bị không hợp lệ.' };
  const prof = await getOrCreateBossRpgProfile(playerId);
  const item = prof.equipped[slotId];
  if (!item) return { ok: false, error: 'Ô này chưa mặc trang bị.' };
  if (prof.inventory.length >= MAX_INVENTORY_SIZE) {
    return { ok: false, error: 'Túi đồ đã đầy (80/80)! Hãy tách bớt đồ thừa.' };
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
  let item = null;
  if (targetType === 'equipped' && slot && EQUIP_SLOTS[slot]) {
    item = prof.equipped[slot];
  } else if (uid) {
    item = prof.inventory.find((it) => it && it.uid === uid) || null;
    if (!item) {
      for (const s of EQUIP_SLOT_IDS) {
        if (prof.equipped[s]?.uid === uid) {
          item = prof.equipped[s];
          break;
        }
      }
    }
  }
  if (!item) return { ok: false, error: 'Không tìm thấy trang bị để cường hóa.' };

  const cost = getEnhanceCost(item);
  if (cost.isMax) {
    return { ok: false, error: `${item.name} đã đạt cấp tối đa +15!` };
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
  if (success) {
    item.enhanceLevel = (Number(item.enhanceLevel) || 0) + 1;
  }

  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    success,
    newEnhanceLevel: item.enhanceLevel,
    item,
    ...buildRpgClientBundle(prof),
    message: success
      ? `✨ Cường hóa THÀNH CÔNG! ${item.name} lên +${item.enhanceLevel}!`
      : `💨 Cường hóa thất bại (${cost.successRate}%), trang bị giữ nguyên +${item.enhanceLevel}.`,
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

// ===== 4. SHOP BOSS RIÊNG (100% HỒN BOSS — KHÔNG ĐỤNG VÀNG / CỜ CÁ NGỰA) =====
export async function buyFromBossShop(playerId, shopId) {
  const shopDef = getShopItemById(shopId);
  if (!shopDef) return { ok: false, error: 'Vật phẩm Shop Boss không tồn tại.' };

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

  // Trang bị SR hoặc Thần Binh SSR độc quyền Shop Boss
  if (prof.inventory.length >= MAX_INVENTORY_SIZE) {
    return { ok: false, error: 'Túi đồ đã đầy (80/80)! Hãy tách bớt đồ N/R trước khi mua.' };
  }

  prof.bossSouls -= price;
  const newItem = createItemInstanceFromShop(shopDef, secureRand);
  prof.inventory.unshift(newItem);
  await saveBossRpgProfile(playerId, prof);

  const rarName = ITEM_RARITIES[newItem.rarity]?.name || newItem.rarity;
  return {
    ok: true,
    purchasedItem: newItem,
    ...buildRpgClientBundle(prof),
    message: `👑 Mua thành công [${newItem.rarity} - ${rarName}] ${newItem.name} (-${price} 🔥 Hồn Boss)!`,
  };
}

// ===== 5. PHẦN THƯỞNG KHI BOSS CHẾT (EXP + HỒN BOSS + ĐÁ CƯỜNG HÓA + RƠI 1–3 ĐỒ CHỈ N 70% / R 30%) =====
export async function grantBossKillLoot(playerId, { rank = 99, bossLevel = 1, isLastHit = false, damageDealt = 0 }) {
  const prof = await getOrCreateBossRpgProfile(playerId);

  // Hệ số thưởng Hồn Boss theo Top DPS
  const rankMult = rank === 1 ? 2.4 : rank <= 3 ? 1.75 : rank <= 10 ? 1.35 : 1.0;
  const baseSouls = 95 + (bossLevel - 1) * 28;
  let bossSoulsGained = Math.round(baseSouls * rankMult) + (isLastHit ? 65 : 0);

  const baseExp = 240 + (bossLevel - 1) * 85;
  const expGained = Math.round(baseExp * (rank === 1 ? 1.45 : rank <= 3 ? 1.25 : 1.0)) + (isLastHit ? 90 : 0);
  const stonesGained = Math.round((7 + (bossLevel - 1) * 2) * (rank <= 3 ? 1.4 : 1.0)) + (isLastHit ? 5 : 0);

  // Rơi ngẫu nhiên 1–3 trang bị: Top 1-3 chắc chắn 2-3 món, còn lại 1-2 món
  // TUYỆT ĐỐI CHỈ RƠI N (70%) HOẶC R (30%) — KHÔNG BAO GIỜ SR/SSR!
  const dropCount =
    rank === 1 ? 3 : rank <= 3 ? crypto.randomInt(2, 4) : crypto.randomInt(1, 3);
  const drops = [];
  for (let i = 0; i < dropCount; i++) {
    const item = rollBossDropItem(bossLevel, secureRand, 'bossdrop');
    drops.push(item);
    if (prof.inventory.length < MAX_INVENTORY_SIZE) {
      prof.inventory.unshift(item);
    } else {
      // Nếu túi đầy, tự chuyển thành Hồn Boss để người chơi không mất thưởng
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

  // Cộng EXP & tự động lên cấp
  prof.exp += expGained;
  let levelsGained = 0;
  while (prof.level < MAX_BOSS_LEVEL) {
    const need = getExpForBossLevel(prof.level);
    if (prof.exp >= need) {
      prof.exp -= need;
      prof.level += 1;
      levelsGained += 1;
      prof.skillBooks += 1; // Thưởng 1 Sách Kỹ Năng mỗi lần lên cấp!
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
    drops,
  };
}

export async function devGrantBossResources(playerId, { bossSouls = 2000, enhanceStones = 60, skillBooks = 6 }) {
  const prof = await getOrCreateBossRpgProfile(playerId);
  prof.bossSouls += bossSouls;
  prof.enhanceStones += enhanceStones;
  prof.skillBooks += skillBooks;
  await saveBossRpgProfile(playerId, prof);
  return {
    ok: true,
    ...buildRpgClientBundle(prof),
    message: `⚡ [DEV] +${bossSouls} 🔥 Hồn Boss • +${enhanceStones} 💎 Đá Cường Hóa • +${skillBooks} 📘 Sách KN!`,
  };
}

export function getMemBossRpgProfiles() {
  return memBossRpgProfiles;
}
