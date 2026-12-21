import crypto from 'node:crypto';
import {
  computeCyberSquadSummary,
  CYBER_MECHA_IDS,
  CYBER_MECHAS,
  CYBER_MODULES,
  CYBER_ZONES,
  getCyberMechaUpgradeCost,
  getCyberModuleUpgradeCost,
  MAX_AFK_HOURS,
  MAX_CYBER_MECHA_LEVEL,
  MAX_CYBER_MODULE_LEVEL,
  UR_ASCENSION_COST,
} from '../../shared/robotCyber.js';
import {
  EQUIP_SLOT_IDS,
  hydrateBossItem,
  UR_QUANTUM_MODS,
} from '../../shared/bossItems.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import {
  buildRpgClientBundle,
  getOrCreateBossRpgProfile,
  saveBossRpgProfile,
} from './bossRpgEngine.js';

const memCyberProfiles = new Map();

export function createDefaultCyberProfile() {
  return {
    titanAlloy: 320, // Hợp Kim Titan (riêng biệt)
    quantumCores: 40, // Lõi Lượng Tử (riêng biệt)
    clearedZones: [], // ['sea_outpost', ...] — mở khóa AFK & nút BỎ QUA
    mechas: {
      aegis: { level: 1, modules: { nano_armor: 1, plasma_barrel: 1, reflex_chip: 1 } },
      valkyrie: { level: 1, modules: { nano_armor: 1, plasma_barrel: 1, reflex_chip: 1 } },
      striker: { level: 1, modules: { nano_armor: 1, plasma_barrel: 1, reflex_chip: 1 } },
    },
    urAscendedCount: 0,
    totalCampaignWins: 0,
    lastHarvestAt: new Date().toISOString(),
  };
}

function normalizeCyberProfile(raw) {
  const def = createDefaultCyberProfile();
  if (!raw || typeof raw !== 'object') return def;

  const validZoneIds = new Set(CYBER_ZONES.map((z) => z.id));
  const clearedZones = Array.isArray(raw.clearedZones)
    ? Array.from(new Set(raw.clearedZones.filter((id) => validZoneIds.has(id))))
    : [];

  const mechas = {};
  for (const id of CYBER_MECHA_IDS) {
    const m = raw.mechas?.[id] || def.mechas[id];
    const mods = m.modules || {};
    mechas[id] = {
      level: Math.max(1, Math.min(MAX_CYBER_MECHA_LEVEL, Math.floor(Number(m.level) || 1))),
      modules: {
        nano_armor: Math.max(1, Math.min(MAX_CYBER_MODULE_LEVEL, Math.floor(Number(mods.nano_armor) || 1))),
        plasma_barrel: Math.max(1, Math.min(MAX_CYBER_MODULE_LEVEL, Math.floor(Number(mods.plasma_barrel) || 1))),
        reflex_chip: Math.max(1, Math.min(MAX_CYBER_MODULE_LEVEL, Math.floor(Number(mods.reflex_chip) || 1))),
      },
    };
  }

  return {
    titanAlloy: Math.max(0, Math.floor(Number(raw.titanAlloy ?? def.titanAlloy))),
    quantumCores: Math.max(0, Math.floor(Number(raw.quantumCores ?? def.quantumCores))),
    clearedZones,
    mechas,
    urAscendedCount: Math.max(0, Math.floor(Number(raw.urAscendedCount) || 0)),
    totalCampaignWins: Math.max(0, Math.floor(Number(raw.totalCampaignWins) || 0)),
    lastHarvestAt: raw.lastHarvestAt || def.lastHarvestAt,
  };
}

/**
 * Lưu bền vững vào bảng `robot_profiles` (nhúng trong cột JSONB `tech_levels._cyber`)
 * để hoạt động 100% không cần chạy thêm migration SQL mới!
 */
export async function getOrCreateCyberProfile(playerId) {
  if (!playerId) return createDefaultCyberProfile();
  if (memCyberProfiles.has(playerId)) {
    return memCyberProfiles.get(playerId);
  }

  if (!isSupabaseConfigured || !supabase) {
    const init = createDefaultCyberProfile();
    memCyberProfiles.set(playerId, init);
    return init;
  }

  try {
    const { data: row } = await supabase
      .from('robot_profiles')
      .select('tech_levels')
      .eq('player_id', playerId)
      .maybeSingle();

    if (row?.tech_levels?._cyber) {
      const norm = normalizeCyberProfile(row.tech_levels._cyber);
      memCyberProfiles.set(playerId, norm);
      return norm;
    }

    const init = createDefaultCyberProfile();
    memCyberProfiles.set(playerId, init);
    await saveCyberProfile(playerId, init);
    return init;
  } catch {
    const init = createDefaultCyberProfile();
    memCyberProfiles.set(playerId, init);
    return init;
  }
}

export async function saveCyberProfile(playerId, prof) {
  if (!playerId || !prof) return prof;
  const normalized = normalizeCyberProfile(prof);
  memCyberProfiles.set(playerId, normalized);

  if (!isSupabaseConfigured || !supabase) return normalized;
  try {
    const { data: existing } = await supabase
      .from('robot_profiles')
      .select('tech_levels, mecha_bay, war_score, total_battles, total_wins, last_income_claim_at')
      .eq('player_id', playerId)
      .maybeSingle();

    const mergedTech = {
      ...(existing?.tech_levels && typeof existing.tech_levels === 'object' ? existing.tech_levels : {}),
      _cyber: normalized,
    };

    await supabase.from('robot_profiles').upsert(
      {
        player_id: playerId,
        tech_levels: mergedTech,
        mecha_bay: existing?.mecha_bay || [],
        war_score: existing?.war_score || 0,
        total_battles: existing?.total_battles || 0,
        total_wins: existing?.total_wins || 0,
        last_income_claim_at: existing?.last_income_claim_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
  } catch {}
  return normalized;
}

export function computePendingCyberAfk(cyberProfile, nowMs = Date.now()) {
  const clearedSet = new Set(cyberProfile?.clearedZones || []);
  let titanPerHour = 0;
  let coresPerHour = 0;
  for (const z of CYBER_ZONES) {
    if (clearedSet.has(z.id)) {
      titanPerHour += z.afkTitanPerHour;
      coresPerHour += z.afkCoresPerHour;
    }
  }
  const lastMs = cyberProfile?.lastHarvestAt ? new Date(cyberProfile.lastHarvestAt).getTime() : nowMs;
  const elapsedHours = Math.min(MAX_AFK_HOURS, Math.max(0, (nowMs - lastMs) / 3_600_000));
  return {
    titanPerHour,
    coresPerHour,
    elapsedMinutes: Math.floor(elapsedHours * 60),
    pendingTitan: Math.floor(titanPerHour * elapsedHours),
    pendingCores: Math.floor(coresPerHour * elapsedHours),
  };
}

/**
 * Lấy danh sách trang bị SSR & UR từ kho đồ / đang mặc bên Sử Thi để đưa vào Lò Thăng Hoa Lượng Tử!
 */
export async function getForgeEligibleItems(playerId) {
  const rpg = await getOrCreateBossRpgProfile(playerId);
  const ssrList = [];
  const urList = [];

  for (const slot of EQUIP_SLOT_IDS) {
    const it = rpg.equipped?.[slot];
    if (!it) continue;
    const h = hydrateBossItem(it);
    if (h.rarity === 'SSR') ssrList.push({ source: 'equipped', slot, item: h });
    else if (h.rarity === 'UR') urList.push({ source: 'equipped', slot, item: h });
  }
  for (const it of rpg.inventory || []) {
    if (!it) continue;
    const h = hydrateBossItem(it);
    if (h.rarity === 'SSR') ssrList.push({ source: 'inventory', slot: h.slot, item: h });
    else if (h.rarity === 'UR') urList.push({ source: 'inventory', slot: h.slot, item: h });
  }

  return { ssrList, urList, bossClassId: rpg.classId };
}

export async function buildCyberClientBundle(playerId, profOverride = null) {
  const cyberProfile = profOverride || (await getOrCreateCyberProfile(playerId));
  const squad = computeCyberSquadSummary(cyberProfile);
  const afk = computePendingCyberAfk(cyberProfile);
  const forge = await getForgeEligibleItems(playerId);
  return {
    cyberProfile,
    squad,
    afk,
    forge,
    zones: CYBER_ZONES,
    ascensionCost: UR_ASCENSION_COST,
  };
}

export async function harvestCyberAfk(playerId) {
  const prof = await getOrCreateCyberProfile(playerId);
  const afk = computePendingCyberAfk(prof);
  if (afk.titanPerHour <= 0) {
    return { ok: false, error: 'Hãy đánh chiếm ít nhất 1 khu vực trên bản đồ để bắt đầu sản xuất AFK!' };
  }
  if (afk.pendingTitan <= 0 && afk.pendingCores <= 0) {
    return { ok: false, error: 'Tài nguyên đang tích lũy, hãy quay lại sau ít phút!' };
  }

  prof.titanAlloy += afk.pendingTitan;
  prof.quantumCores += afk.pendingCores;
  prof.lastHarvestAt = new Date().toISOString();
  await saveCyberProfile(playerId, prof);

  return {
    ok: true,
    gainedTitan: afk.pendingTitan,
    gainedCores: afk.pendingCores,
    ...(await buildCyberClientBundle(playerId, prof)),
    message: `⚡ Thu hoạch thành công: +${afk.pendingTitan} Hợp Kim Titan & +${afk.pendingCores} Lõi Lượng Tử!`,
  };
}

export async function upgradeCyberMecha(playerId, { mechaId, action = 'level', moduleId = null }) {
  if (!CYBER_MECHAS[mechaId]) return { ok: false, error: 'Chiến cơ không hợp lệ.' };
  const prof = await getOrCreateCyberProfile(playerId);
  const m = prof.mechas[mechaId];

  if (action === 'level') {
    if (m.level >= MAX_CYBER_MECHA_LEVEL) {
      return { ok: false, error: `${CYBER_MECHAS[mechaId].name} đã đạt cấp tối đa Lv.${MAX_CYBER_MECHA_LEVEL}!` };
    }
    const cost = getCyberMechaUpgradeCost(m.level);
    if (prof.titanAlloy < cost) {
      return {
        ok: false,
        error: `Thiếu Hợp Kim Titan! Cần ${cost.toLocaleString('vi-VN')} 🔩 (đang có ${prof.titanAlloy.toLocaleString('vi-VN')} 🔩).`,
      };
    }
    prof.titanAlloy -= cost;
    m.level += 1;
    await saveCyberProfile(playerId, prof);
    return {
      ok: true,
      ...(await buildCyberClientBundle(playerId, prof)),
      message: `🤖 Nâng cấp ${CYBER_MECHAS[mechaId].name} lên Lv.${m.level} (-${cost} 🔩)!`,
    };
  }

  if (action === 'module') {
    if (!CYBER_MODULES[moduleId]) return { ok: false, error: 'Module không hợp lệ.' };
    const curLv = m.modules[moduleId] || 1;
    if (curLv >= MAX_CYBER_MODULE_LEVEL) {
      return { ok: false, error: `${CYBER_MODULES[moduleId].name} đã đạt tối đa Lv.${MAX_CYBER_MODULE_LEVEL}!` };
    }
    const cost = getCyberModuleUpgradeCost(curLv);
    if (prof.titanAlloy < cost) {
      return {
        ok: false,
        error: `Thiếu Hợp Kim Titan! Cần ${cost.toLocaleString('vi-VN')} 🔩.`,
      };
    }
    prof.titanAlloy -= cost;
    m.modules[moduleId] = curLv + 1;
    await saveCyberProfile(playerId, prof);
    return {
      ok: true,
      ...(await buildCyberClientBundle(playerId, prof)),
      message: `⚡ Nâng ${CYBER_MODULES[moduleId].name} (${CYBER_MECHAS[mechaId].name}) lên Lv.${curLv + 1} (-${cost} 🔩)!`,
    };
  }

  return { ok: false, error: 'Hành động nâng cấp không hợp lệ.' };
}

/**
 * Xác thực kết quả chiến đấu / Càn quét (Bỏ Qua) 1 khu vực Chiến Dịch Robot 2.5D!
 */
export async function completeCyberZoneBattle(
  playerId,
  { zoneId, victory = true, isSkip = false, usedSkip = false }
) {
  const skipFlag = Boolean(isSkip || usedSkip);
  const zone = CYBER_ZONES.find((z) => z.id === zoneId);
  if (!zone) return { ok: false, error: 'Khu vực chiến dịch không hợp lệ.' };

  const prof = await getOrCreateCyberProfile(playerId);
  const alreadyCleared = prof.clearedZones.includes(zone.id);

  // Kiểm tra điều kiện mở khóa ải theo thứ tự
  if (zone.order > 1) {
    const prevZone = CYBER_ZONES.find((z) => z.order === zone.order - 1);
    if (prevZone && !prof.clearedZones.includes(prevZone.id)) {
      return {
        ok: false,
        error: `Cần đánh chiếm ${prevZone.name} (${prevZone.subtitle}) trước khi tiến công ${zone.name}!`,
      };
    }
  }

  if (skipFlag && !alreadyCleared) {
    return {
      ok: false,
      error: 'Nút BỎ QUA chỉ mở khóa sau khi bạn đã tự tay đánh thắng khu vực này ít nhất 1 lần!',
    };
  }

  // Xác thực Lực Chiến tối thiểu (chống gian lận gửi victory giả với đội quá yếu)
  const squad = computeCyberSquadSummary(prof);
  const minRequired = Math.round(zone.recommendedPower * 0.42);
  const effectiveVictory = Boolean(victory) && squad.totalPower >= minRequired;

  if (!effectiveVictory) {
    // Thất bại vẫn thưởng 25% Hợp Kim Titan an ủi để nâng Mecha!
    const consolation = Math.round(zone.rewardTitan * 0.25);
    prof.titanAlloy += consolation;
    await saveCyberProfile(playerId, prof);
    return {
      ok: true,
      victory: false,
      gainedTitan: consolation,
      gainedCores: 0,
      ...(await buildCyberClientBundle(playerId, prof)),
      message: `💥 Chiến dịch ${zone.name} thất bại! Thu hồi +${consolation} 🔩 Hợp Kim Titan để nâng cấp Chiến Cơ.`,
    };
  }

  const firstClearBonus = !alreadyCleared ? 1.5 : 1.0;
  const gainedTitan = Math.round(zone.rewardTitan * firstClearBonus);
  const gainedCores = Math.round(zone.rewardCores * firstClearBonus);

  prof.titanAlloy += gainedTitan;
  prof.quantumCores += gainedCores;
  prof.totalCampaignWins += 1;
  if (!alreadyCleared) {
    prof.clearedZones.push(zone.id);
    if (prof.clearedZones.length === 1) {
      prof.lastHarvestAt = new Date().toISOString();
    }
  }
  await saveCyberProfile(playerId, prof);

  return {
    ok: true,
    victory: true,
    firstClear: !alreadyCleared,
    gainedTitan,
    gainedCores,
    ...(await buildCyberClientBundle(playerId, prof)),
    message: !alreadyCleared
      ? `🏆 CHIẾM THÀNH CÔNG ${zone.name.toUpperCase()}! (Thưởng lần đầu x1.5): +${gainedTitan} 🔩 & +${gainedCores} ⚛️ Lõi Lượng Tử!`
      : `⚡ Quét sạch ${zone.name}! Nhận +${gainedTitan} 🔩 Hợp Kim Titan & +${gainedCores} ⚛️ Lõi Lượng Tử!`,
  };
}

/**
 * LÒ THĂNG HOA LƯỢNG TỬ (SSR -> UR):
 * Tiêu tốn Lõi Lượng Tử + Hợp Kim Titan -> Thăng Hoa trực tiếp 1 món SSR trong kho/đang mặc
 * của Nhân Vật Chính Sử Thi lên bậc UR (+40% toàn bộ chỉ số gốc + 1 dòng Cơ Giới Độc Quyền)!
 */
export async function ascendItemSsrToUr(playerId, { uid, source, slot }) {
  const cyberProf = await getOrCreateCyberProfile(playerId);
  if (cyberProf.titanAlloy < UR_ASCENSION_COST.titanAlloy) {
    return {
      ok: false,
      error: `Thiếu Hợp Kim Titan! Cần ${UR_ASCENSION_COST.titanAlloy} 🔩 (đang có ${cyberProf.titanAlloy} 🔩).`,
    };
  }
  if (cyberProf.quantumCores < UR_ASCENSION_COST.quantumCores) {
    return {
      ok: false,
      error: `Thiếu Lõi Lượng Tử! Cần ${UR_ASCENSION_COST.quantumCores} ⚛️ (đang có ${cyberProf.quantumCores} ⚛️).`,
    };
  }

  const rpgProf = await getOrCreateBossRpgProfile(playerId);
  let targetItem = null;

  if (source === 'equipped' && slot && rpgProf.equipped?.[slot]) {
    if (!uid || rpgProf.equipped[slot].uid === uid) {
      targetItem = rpgProf.equipped[slot];
    }
  }
  if (!targetItem && uid) {
    targetItem = (rpgProf.inventory || []).find((it) => it && it.uid === uid) || null;
    if (!targetItem) {
      for (const s of EQUIP_SLOT_IDS) {
        if (rpgProf.equipped?.[s]?.uid === uid) {
          targetItem = rpgProf.equipped[s];
          break;
        }
      }
    }
  }

  if (!targetItem) {
    return { ok: false, error: 'Không tìm thấy trang bị SSR này trong hồ sơ Sử Thi.' };
  }
  if (targetItem.rarity === 'UR') {
    return { ok: false, error: `${targetItem.name} đã là Siêu Việt Cơ Giới (UR) rồi!` };
  }
  if (targetItem.rarity !== 'SSR') {
    return { ok: false, error: 'Lò Lượng Tử chỉ nhận trang bị phẩm chất SSR để Thăng Hoa lên UR!' };
  }

  // Trừ tài nguyên Robot
  cyberProf.titanAlloy -= UR_ASCENSION_COST.titanAlloy;
  cyberProf.quantumCores -= UR_ASCENSION_COST.quantumCores;
  cyberProf.urAscendedCount = (cyberProf.urAscendedCount || 0) + 1;

  // Thăng Hoa món đồ SSR -> UR (+40% toàn bộ chỉ số gốc + 1 dòng Thuộc Tính Cơ Giới Độc Quyền!)
  const h = hydrateBossItem(targetItem);
  targetItem.rarity = 'UR';
  targetItem.isUrAscended = true;
  targetItem.mainValue =
    h.mainStat === 'critRate' || h.mainStat === 'cdr'
      ? Number((h.mainValue * 1.4).toFixed(1))
      : Math.round(h.mainValue * 1.4);

  if (h.mainStat2) {
    targetItem.mainStat2 = {
      key: h.mainStat2.key,
      value:
        h.mainStat2.key === 'critRate' || h.mainStat2.key === 'cdr'
          ? Number((h.mainStat2.value * 1.4).toFixed(1))
          : Math.round(h.mainStat2.value * 1.4),
    };
  }

  // Tăng +40% các dòng phụ hiện có!
  targetItem.substats = (h.substats || []).map((sub) => ({
    ...sub,
    value:
      sub.key === 'critRate' || sub.key === 'cdr'
        ? Number((sub.value * 1.4).toFixed(1))
        : Math.max(1, Math.round(sub.value * 1.4)),
  }));

  // Mở khóa 1 dòng Thuộc Tính Cơ Giới Độc Quyền!
  const pickedMod = UR_QUANTUM_MODS[crypto.randomInt(0, UR_QUANTUM_MODS.length)];
  targetItem.urQuantumMod = { ...pickedMod };
  if (!String(targetItem.name || '').includes('[UR]')) {
    targetItem.name = `${targetItem.name} • Lượng Tử`;
  }

  await Promise.all([
    saveCyberProfile(playerId, cyberProf),
    saveBossRpgProfile(playerId, rpgProf),
  ]);

  return {
    ok: true,
    ascendedItem: hydrateBossItem(targetItem),
    quantumMod: pickedMod,
    ...(await buildCyberClientBundle(playerId, cyberProf)),
    bossRpgBundle: buildRpgClientBundle(rpgProf),
    message: `⚛️ THĂNG HOA THÀNH CÔNG! [${targetItem.name}] đột phá lên bậc UR (+40% chỉ số gốc & ${pickedMod.label})!`,
  };
}

export async function devGrantCyberResources(playerId, { titanAlloy = 1500, quantumCores = 300 } = {}) {
  const prof = await getOrCreateCyberProfile(playerId);
  prof.titanAlloy += titanAlloy;
  prof.quantumCores += quantumCores;
  await saveCyberProfile(playerId, prof);
  return {
    ok: true,
    ...(await buildCyberClientBundle(playerId, prof)),
    message: `⚡ [DEV] +${titanAlloy} 🔩 Hợp Kim Titan & +${quantumCores} ⚛️ Lõi Lượng Tử!`,
  };
}
