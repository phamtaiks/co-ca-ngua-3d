import crypto from 'node:crypto';
import {
  computeCyberSquadSummary,
  CYBER_MECHA_IDS,
  CYBER_MECHAS,
  CYBER_MODULES,
  DAILY_BOSS_SWEEP_LIMIT,
  ENERGY_REGEN_MINUTES,
  getCyberMechaUpgradeCost,
  getCyberModuleUpgradeCost,
  getRobotStageConfig,
  MAX_AFK_HOURS,
  MAX_ROBOT_ENERGY,
  MAX_ROBOT_MECHA_LEVEL,
  MAX_ROBOT_MODULE_LEVEL,
  ROBOT_MAP_BY_ID,
  ROBOT_MAPS,
  STAGES_PER_MAP,
  summarizeCampaignProgress,
  SWEEP_ENERGY_COST,
  UR_ASCENSION_COST,
} from '../../shared/robotCampaign.js';
import {
  EQUIP_SLOT_IDS,
  getUrAwakening20ForSlot,
  getUrIconForItem,
  getUrQuantumPassiveForSlot,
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
const memPlayerNames = new Map();

/**
 * Trả về khóa ngày theo múi giờ GMT+7 (`YYYY-MM-DD`) dùng cho reset 00:00 Pin & Lượt càn quét Boss Ải 10.
 */
export function getGmt7DateKey(nowMs = Date.now()) {
  const shifted = new Date(nowMs + 7 * 3600 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultCyberProfile(nowMs = Date.now()) {
  const iso = new Date(nowMs).toISOString();
  const todayKey = getGmt7DateKey(nowMs);
  const clearedStages = {};
  for (const m of ROBOT_MAPS) clearedStages[m.id] = 0;

  return {
    titanAlloy: 360, // Hợp Kim Titan (nâng Level Mecha & Thăng Hoa UR)
    dataChips: 90, // Chip Dữ Liệu (nâng 4 Khe Module Mecha)
    quantumCores: 40, // Lõi Lượng Tử (rơi từ Ải 5 & Đại Boss Ải 10 -> Thăng Hoa UR)
    clearedZones: [], // giữ tương thích ngược
    clearedStages, // { sea_outpost: 0..10, ... }
    stageStars: {}, // { 'sea_outpost:1': 3 }
    mechas: {
      aegis: { level: 1, modules: { nano_armor: 1, pierce_barrel: 1, reactor_core: 1, emp_amp: 1 } },
      valkyrie: { level: 1, modules: { nano_armor: 1, pierce_barrel: 1, reactor_core: 1, emp_amp: 1 } },
      striker: { level: 1, modules: { nano_armor: 1, pierce_barrel: 1, reactor_core: 1, emp_amp: 1 } },
    },
    robotEnergy: MAX_ROBOT_ENERGY,
    lastEnergyUpdateAt: iso,
    energyResetDate: todayKey,
    dailyBossSweeps: {
      dateKey: todayKey,
      counts: {},
    },
    urAscendedCount: 0,
    totalCampaignWins: 0,
    lastHarvestAt: iso,
  };
}

function normalizeCyberProfile(raw, nowMs = Date.now()) {
  const def = createDefaultCyberProfile(nowMs);
  if (!raw || typeof raw !== 'object') return def;

  const validMapIds = new Set(ROBOT_MAPS.map((m) => m.id));
  const clearedStages = { ...def.clearedStages };
  if (raw.clearedStages && typeof raw.clearedStages === 'object') {
    for (const id of validMapIds) {
      clearedStages[id] = Math.max(0, Math.min(STAGES_PER_MAP, Math.floor(Number(raw.clearedStages[id]) || 0)));
    }
  }
  // Tương thích ngược dữ liệu bản cũ (`clearedZones`)
  if (Array.isArray(raw.clearedZones)) {
    for (const zid of raw.clearedZones) {
      if (validMapIds.has(zid) && clearedStages[zid] === 0) {
        clearedStages[zid] = 1;
      }
    }
  }
  const clearedZones = ROBOT_MAPS.filter((m) => clearedStages[m.id] >= STAGES_PER_MAP).map((m) => m.id);

  const stageStars = {};
  if (raw.stageStars && typeof raw.stageStars === 'object') {
    for (const [k, v] of Object.entries(raw.stageStars)) {
      const s = Math.max(1, Math.min(3, Math.floor(Number(v) || 0)));
      if (s > 0) stageStars[k] = s;
    }
  }

  const mechas = {};
  for (const id of CYBER_MECHA_IDS) {
    const m = raw.mechas?.[id] || def.mechas[id];
    const mods = m.modules || {};
    mechas[id] = {
      level: Math.max(1, Math.min(MAX_ROBOT_MECHA_LEVEL, Math.floor(Number(m.level) || 1))),
      modules: {
        nano_armor: Math.max(1, Math.min(MAX_ROBOT_MODULE_LEVEL, Math.floor(Number(mods.nano_armor) || 1))),
        pierce_barrel: Math.max(
          1,
          Math.min(MAX_ROBOT_MODULE_LEVEL, Math.floor(Number(mods.pierce_barrel ?? mods.plasma_barrel) || 1))
        ),
        reactor_core: Math.max(
          1,
          Math.min(MAX_ROBOT_MODULE_LEVEL, Math.floor(Number(mods.reactor_core ?? mods.reflex_chip) || 1))
        ),
        emp_amp: Math.max(1, Math.min(MAX_ROBOT_MODULE_LEVEL, Math.floor(Number(mods.emp_amp) || 1))),
      },
    };
  }

  // Đồng bộ Pin Năng Lượng & Reset 00:00 GMT+7
  const todayKey = getGmt7DateKey(nowMs);
  let robotEnergy = Math.max(0, Math.min(MAX_ROBOT_ENERGY, Math.floor(Number(raw.robotEnergy ?? MAX_ROBOT_ENERGY))));
  let lastEnergyUpdateAt = raw.lastEnergyUpdateAt || def.lastEnergyUpdateAt;
  let energyResetDate = raw.energyResetDate || todayKey;

  if (energyResetDate !== todayKey) {
    robotEnergy = MAX_ROBOT_ENERGY;
    lastEnergyUpdateAt = new Date(nowMs).toISOString();
    energyResetDate = todayKey;
  } else if (robotEnergy < MAX_ROBOT_ENERGY) {
    const lastMs = new Date(lastEnergyUpdateAt).getTime() || nowMs;
    const intervalMs = ENERGY_REGEN_MINUTES * 60 * 1000;
    const elapsedMs = Math.max(0, nowMs - lastMs);
    const gained = Math.floor(elapsedMs / intervalMs);
    if (gained > 0) {
      robotEnergy = Math.min(MAX_ROBOT_ENERGY, robotEnergy + gained);
      lastEnergyUpdateAt =
        robotEnergy >= MAX_ROBOT_ENERGY
          ? new Date(nowMs).toISOString()
          : new Date(lastMs + gained * intervalMs).toISOString();
    }
  }

  // Đồng bộ lượt càn quét Boss Ải 10/ngày (reset 00:00 GMT+7)
  const rawSweeps = raw.dailyBossSweeps || {};
  const dailyBossSweeps =
    rawSweeps.dateKey === todayKey && rawSweeps.counts && typeof rawSweeps.counts === 'object'
      ? {
          dateKey: todayKey,
          counts: { ...rawSweeps.counts },
        }
      : {
          dateKey: todayKey,
          counts: {},
        };

  return {
    titanAlloy: Math.max(0, Math.floor(Number(raw.titanAlloy ?? def.titanAlloy))),
    dataChips: Math.max(0, Math.floor(Number(raw.dataChips ?? def.dataChips))),
    quantumCores: Math.max(0, Math.floor(Number(raw.quantumCores ?? def.quantumCores))),
    clearedZones,
    clearedStages,
    stageStars,
    mechas,
    robotEnergy,
    lastEnergyUpdateAt,
    energyResetDate,
    dailyBossSweeps,
    urAscendedCount: Math.max(0, Math.floor(Number(raw.urAscendedCount) || 0)),
    totalCampaignWins: Math.max(0, Math.floor(Number(raw.totalCampaignWins) || 0)),
    lastHarvestAt: raw.lastHarvestAt || def.lastHarvestAt,
  };
}

export function computeEnergyMeta(prof, nowMs = Date.now()) {
  const cur = Math.max(0, Math.min(MAX_ROBOT_ENERGY, Number(prof?.robotEnergy ?? MAX_ROBOT_ENERGY)));
  if (cur >= MAX_ROBOT_ENERGY) {
    return { current: cur, max: MAX_ROBOT_ENERGY, nextRegenSec: 0 };
  }
  const intervalMs = ENERGY_REGEN_MINUTES * 60 * 1000;
  const lastMs = new Date(prof?.lastEnergyUpdateAt || nowMs).getTime() || nowMs;
  const remMs = Math.max(0, intervalMs - ((nowMs - lastMs) % intervalMs));
  return {
    current: cur,
    max: MAX_ROBOT_ENERGY,
    nextRegenSec: Math.ceil(remMs / 1000),
  };
}

export async function getOrCreateCyberProfile(playerId, displayName = null) {
  if (!playerId) return createDefaultCyberProfile();
  if (displayName) memPlayerNames.set(playerId, displayName);

  if (memCyberProfiles.has(playerId)) {
    const refreshed = normalizeCyberProfile(memCyberProfiles.get(playerId));
    memCyberProfiles.set(playerId, refreshed);
    return refreshed;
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

    const squad = computeCyberSquadSummary(normalized);
    const prog = summarizeCampaignProgress(normalized.clearedStages);
    // war_score kết hợp ải + lực chiến giúp truy vấn BXH nhanh
    const compositeScore = prog.totalCleared * 1000000 + Math.min(999999, squad.totalPower);

    const mergedTech = {
      ...(existing?.tech_levels && typeof existing.tech_levels === 'object' ? existing.tech_levels : {}),
      _cyber: normalized,
      _lbSummary: {
        totalCleared: prog.totalCleared,
        progressLabel: prog.label,
        squadPower: squad.totalPower,
        urCount: normalized.urAscendedCount,
      },
    };

    await supabase.from('robot_profiles').upsert(
      {
        player_id: playerId,
        tech_levels: mergedTech,
        mecha_bay: existing?.mecha_bay || [],
        war_score: Math.max(Number(existing?.war_score) || 0, compositeScore),
        total_battles: existing?.total_battles || normalized.totalCampaignWins,
        total_wins: Math.max(Number(existing?.total_wins) || 0, normalized.totalCampaignWins),
        last_income_claim_at: existing?.last_income_claim_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
  } catch {}
  return normalized;
}

/**
 * Kho thu hoạch AFK tích lũy Hợp Kim Titan + Chip Dữ Liệu theo số ải đã vượt.
 * CHẶN TRẦN NGHIÊM NGẶT ở mức tối đa 12 GIỜ (`MAX_AFK_HOURS = 12`).
 */
export function computePendingCyberAfk(cyberProfile, nowMs = Date.now()) {
  let titanPerHour = 0;
  let chipsPerHour = 0;
  const cs = cyberProfile?.clearedStages || {};
  for (const m of ROBOT_MAPS) {
    const cnt = Math.max(0, Math.min(STAGES_PER_MAP, Math.floor(Number(cs[m.id]) || 0)));
    if (cnt > 0) {
      titanPerHour += Math.round(cnt * m.afkTitanPerStage);
      chipsPerHour += Number((cnt * m.afkChipsPerStage).toFixed(1));
    }
  }

  const lastMs = cyberProfile?.lastHarvestAt ? new Date(cyberProfile.lastHarvestAt).getTime() : nowMs;
  const rawSec = Math.max(0, Math.floor((nowMs - lastMs) / 1000));
  const capSec = MAX_AFK_HOURS * 3600;
  const clampedSec = Math.min(capSec, rawSec);
  const elapsedHours = clampedSec / 3600;
  const isCapped = rawSec >= capSec && titanPerHour > 0;

  const hh = String(Math.floor(clampedSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((clampedSec % 3600) / 60)).padStart(2, '0');

  return {
    titanPerHour,
    chipsPerHour: Math.round(chipsPerHour),
    elapsedSeconds: clampedSec,
    maxSeconds: capSec,
    fillPct: Math.min(100, Math.round((clampedSec / capSec) * 100)),
    clockText: `${hh}:${mm} / 12:00`,
    isCapped,
    pendingTitan: Math.floor(titanPerHour * elapsedHours),
    pendingChips: Math.floor(chipsPerHour * elapsedHours),
  };
}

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
  const cyberProfile = profOverride ? normalizeCyberProfile(profOverride) : await getOrCreateCyberProfile(playerId);
  const squad = computeCyberSquadSummary(cyberProfile);
  const afk = computePendingCyberAfk(cyberProfile);
  const forge = await getForgeEligibleItems(playerId);
  const progress = summarizeCampaignProgress(cyberProfile.clearedStages);
  const energy = computeEnergyMeta(cyberProfile);

  // Xây bảng lượt càn quét Boss Ải 10 còn lại trong ngày cho 6 map
  const bossSweeps = {};
  for (const m of ROBOT_MAPS) {
    const used = Math.max(0, Math.floor(Number(cyberProfile.dailyBossSweeps?.counts?.[m.id]) || 0));
    bossSweeps[m.id] = {
      used,
      limit: DAILY_BOSS_SWEEP_LIMIT,
      remaining: Math.max(0, DAILY_BOSS_SWEEP_LIMIT - used),
    };
  }

  return {
    cyberProfile,
    squad,
    afk,
    energy,
    progress,
    bossSweeps,
    forge,
    maps: ROBOT_MAPS,
    zones: ROBOT_MAPS,
    ascensionCost: UR_ASCENSION_COST,
  };
}

export async function harvestCyberAfk(playerId) {
  const prof = await getOrCreateCyberProfile(playerId);
  const afk = computePendingCyberAfk(prof);
  if (afk.titanPerHour <= 0) {
    return { ok: false, error: 'Hãy vượt ít nhất 1 ải trên bản đồ để kích hoạt kho sản xuất AFK!' };
  }
  if (afk.pendingTitan <= 0 && afk.pendingChips <= 0) {
    return { ok: false, error: 'Kho AFK đang bắt đầu tích lũy, hãy quay lại sau vài phút!' };
  }

  prof.titanAlloy += afk.pendingTitan;
  prof.dataChips += afk.pendingChips;
  prof.lastHarvestAt = new Date().toISOString();
  await saveCyberProfile(playerId, prof);

  return {
    ok: true,
    gainedTitan: afk.pendingTitan,
    gainedChips: afk.pendingChips,
    ...(await buildCyberClientBundle(playerId, prof)),
    message: `⚡ Thu hoạch kho AFK thành công: +${afk.pendingTitan} 🔩 Hợp Kim Titan & +${afk.pendingChips} 💾 Chip Dữ Liệu!`,
  };
}

export async function upgradeCyberMecha(playerId, { mechaId, action = 'level', moduleId = null }) {
  if (!CYBER_MECHAS[mechaId]) return { ok: false, error: 'Chiến cơ không hợp lệ.' };
  const prof = await getOrCreateCyberProfile(playerId);
  const m = prof.mechas[mechaId];

  if (action === 'level') {
    if (m.level >= MAX_ROBOT_MECHA_LEVEL) {
      return { ok: false, error: `${CYBER_MECHAS[mechaId].name} đã đạt cấp tối đa Lv.${MAX_ROBOT_MECHA_LEVEL}!` };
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

    const unlockedPassive = (CYBER_MECHAS[mechaId].passives || []).find((p) => p.unlockLevel === m.level);
    return {
      ok: true,
      ...(await buildCyberClientBundle(playerId, prof)),
      message: unlockedPassive
        ? `🌟 ${CYBER_MECHAS[mechaId].name} đạt Lv.${m.level} — MỞ KHÓA NỘI TẠI: [${unlockedPassive.name}]!`
        : `⬆️ Đã nâng ${CYBER_MECHAS[mechaId].name} lên Lv.${m.level}!`,
    };
  }

  if (action === 'module') {
    if (!CYBER_MODULES[moduleId]) return { ok: false, error: 'Module không hợp lệ.' };
    const curLv = m.modules[moduleId] || 1;
    if (curLv >= MAX_ROBOT_MODULE_LEVEL) {
      return { ok: false, error: `${CYBER_MODULES[moduleId].name} đã đạt cấp tối đa Lv.${MAX_ROBOT_MODULE_LEVEL}!` };
    }
    const cost = getCyberModuleUpgradeCost(curLv);
    if (prof.dataChips < cost) {
      return {
        ok: false,
        error: `Thiếu Chip Dữ Liệu! Cần ${cost.toLocaleString('vi-VN')} 💾 (đang có ${prof.dataChips.toLocaleString('vi-VN')} 💾).`,
      };
    }
    prof.dataChips -= cost;
    m.modules[moduleId] = curLv + 1;
    await saveCyberProfile(playerId, prof);
    return {
      ok: true,
      ...(await buildCyberClientBundle(playerId, prof)),
      message: `🔧 Nâng ${CYBER_MODULES[moduleId].name} của ${CYBER_MECHAS[mechaId].name} lên Lv.${curLv + 1}!`,
    };
  }

  return { ok: false, error: 'Hành động nâng cấp không hợp lệ.' };
}

/**
 * Kiểm tra xem ải `(mapId, stage)` đã được mở khóa để tiến công hay chưa.
 */
export function isStageUnlockedForProfile(prof, mapId, stage) {
  const map = ROBOT_MAP_BY_ID[mapId];
  if (!map) return false;
  const st = Math.max(1, Math.min(STAGES_PER_MAP, Math.floor(Number(stage) || 1)));
  const cs = prof?.clearedStages || {};

  // Map sau chỉ mở khi đã hạ Đại Boss Ải 10 của Map trước!
  if (map.order > 1) {
    const prevMap = ROBOT_MAPS.find((m) => m.order === map.order - 1);
    if (prevMap && (cs[prevMap.id] || 0) < STAGES_PER_MAP) {
      return false;
    }
  }
  const clearedInMap = Math.max(0, Math.floor(Number(cs[map.id]) || 0));
  return st <= clearedInMap + 1;
}

/**
 * Xác thực kết quả chiến đấu / Càn Quét (Sweep) cho hệ thống 60 Ải (6 Map × 10 Ải).
 * - Đánh vượt ải mới lần đầu KHÔNG tốn Pin & thua KHÔNG mất Pin.
 * - Càn Quét (isSkip) ải đã vượt tốn 2 Pin (`SWEEP_ENERGY_COST`).
 * - Càn Quét Đại Boss Ải 10 giới hạn tối đa 3 lần / Map / Ngày (reset 00:00 GMT+7).
 */
export async function completeCyberZoneBattle(
  playerId,
  { mapId, zoneId, stage = 1, victory = true, isSkip = false, usedSkip = false, stars = 3 }
) {
  const resolvedMapId = mapId || zoneId;
  const map = ROBOT_MAP_BY_ID[resolvedMapId];
  if (!map) return { ok: false, error: 'Khu vực chiến dịch không hợp lệ.' };

  const stageNum = Math.max(1, Math.min(STAGES_PER_MAP, Math.floor(Number(stage) || 1)));
  const stageCfg = getRobotStageConfig(map.id, stageNum);
  const skipFlag = Boolean(isSkip || usedSkip);

  const prof = await getOrCreateCyberProfile(playerId);
  const clearedInMap = Math.max(0, Math.floor(Number(prof.clearedStages[map.id]) || 0));
  const alreadyCleared = stageNum <= clearedInMap;

  // 1. Kiểm tra điều kiện mở khóa theo thứ tự 60 ải
  if (!isStageUnlockedForProfile(prof, map.id, stageNum)) {
    if (map.order > 1) {
      const prevMap = ROBOT_MAPS.find((m) => m.order === map.order - 1);
      if (prevMap && (prof.clearedStages[prevMap.id] || 0) < STAGES_PER_MAP) {
        return {
          ok: false,
          error: `Cần hạ Đại Boss Ải 10 của ${prevMap.name} trước khi mở khóa ${map.name}!`,
        };
      }
    }
    return {
      ok: false,
      error: `Cần vượt qua ${map.name} - Ải ${stageNum - 1} trước!`,
    };
  }

  // 2. Luật Càn Quét (Bỏ Qua): chỉ mở sau khi tự tay thắng ải >= 1 lần + tốn 2 Pin + Giới hạn 3 lần/ngày cho Boss Ải 10!
  if (skipFlag) {
    if (!alreadyCleared) {
      return {
        ok: false,
        error: 'Chức năng Càn Quét / Bỏ Qua chỉ mở khóa sau khi bạn tự tay vượt qua ải này ít nhất 1 lần!',
      };
    }
    if (prof.robotEnergy < SWEEP_ENERGY_COST) {
      return {
        ok: false,
        error: `Không đủ Pin Năng Lượng! Cần ${SWEEP_ENERGY_COST} Pin để Càn Quét (đang có ${prof.robotEnergy}/${MAX_ROBOT_ENERGY} Pin).`,
      };
    }
    if (stageNum === STAGES_PER_MAP) {
      const usedToday = Math.max(0, Math.floor(Number(prof.dailyBossSweeps?.counts?.[map.id]) || 0));
      if (usedToday >= DAILY_BOSS_SWEEP_LIMIT) {
        return {
          ok: false,
          error: `Đã hết lượt càn quét Đại Boss ${map.name} hôm nay (${usedToday}/${DAILY_BOSS_SWEEP_LIMIT}). Reset lúc 00:00!`,
        };
      }
    }
  }

  // 3. Chống gian lận Lực Chiến (không thể đứng Lv.1 gửi victory giả xuyên Map 3-6!)
  const squad = computeCyberSquadSummary(prof);
  const minRatio = stageCfg.isGrandBoss ? 0.56 : 0.45;
  const minRequired = Math.round(stageCfg.recommendedPower * minRatio);
  const effectiveVictory = Boolean(victory) && squad.totalPower >= minRequired;

  if (!effectiveVictory) {
    // Thua KHÔNG mất Pin! Thưởng nhẹ 20% Hợp Kim Titan an ủi để nâng Mecha
    const consolation = Math.round(stageCfg.rewardTitan * 0.2);
    prof.titanAlloy += consolation;
    await saveCyberProfile(playerId, prof);
    return {
      ok: true,
      victory: false,
      stage: stageNum,
      mapId: map.id,
      gainedTitan: consolation,
      gainedChips: 0,
      gainedCores: 0,
      ...(await buildCyberClientBundle(playerId, prof)),
      message:
        squad.totalPower < minRequired
          ? `💥 Lực chiến quá thấp (${squad.totalPower.toLocaleString('vi-VN')} / đề xuất ${stageCfg.recommendedPower.toLocaleString('vi-VN')})! Hãy nâng cấp Chiến Cơ & Module!`
          : `💥 Thất bại tại ${map.name} - Ải ${stageNum} (Không tốn Pin)! Thu hồi +${consolation} 🔩 Hợp Kim Titan.`,
    };
  }

  // Trừ Pin & lượt Boss Ải 10 NẾU là Càn Quét (vượt ải mới lần đầu KHÔNG tốn Pin!)
  if (skipFlag) {
    const wasFull = prof.robotEnergy >= MAX_ROBOT_ENERGY;
    prof.robotEnergy = Math.max(0, prof.robotEnergy - SWEEP_ENERGY_COST);
    if (wasFull) {
      prof.lastEnergyUpdateAt = new Date().toISOString();
    }
    if (stageNum === STAGES_PER_MAP) {
      const todayKey = getGmt7DateKey();
      if (prof.dailyBossSweeps.dateKey !== todayKey) {
        prof.dailyBossSweeps = { dateKey: todayKey, counts: {} };
      }
      prof.dailyBossSweeps.counts[map.id] = (prof.dailyBossSweeps.counts[map.id] || 0) + 1;
    }
  }

  const firstClear = !alreadyCleared;
  const firstBonus = firstClear ? 1.5 : 1.0;
  const gainedTitan = Math.round(stageCfg.rewardTitan * firstBonus);
  const gainedChips = Math.round(stageCfg.rewardChips * firstBonus);
  const gainedCores = Math.round(stageCfg.rewardCores * firstBonus);

  prof.titanAlloy += gainedTitan;
  prof.dataChips += gainedChips;
  prof.quantumCores += gainedCores;
  prof.totalCampaignWins += 1;

  if (firstClear) {
    const hadZeroBefore = summarizeCampaignProgress(prof.clearedStages).totalCleared === 0;
    prof.clearedStages[map.id] = Math.max(clearedInMap, stageNum);
    if (hadZeroBefore) {
      prof.lastHarvestAt = new Date().toISOString();
    }
  }

  const prevStars = prof.stageStars[stageCfg.key] || 0;
  prof.stageStars[stageCfg.key] = Math.max(prevStars, Math.max(1, Math.min(3, Math.floor(Number(stars) || 3))));
  await saveCyberProfile(playerId, prof);

  const rewardParts = [`+${gainedTitan} 🔩 Titan`, `+${gainedChips} 💾 Chip`];
  if (gainedCores > 0) rewardParts.push(`+${gainedCores} ⚛️ Lõi Lượng Tử`);

  return {
    ok: true,
    victory: true,
    firstClear,
    stage: stageNum,
    mapId: map.id,
    gainedTitan,
    gainedChips,
    gainedCores,
    ...(await buildCyberClientBundle(playerId, prof)),
    message: firstClear
      ? `🏆 VƯỢT LẦN ĐẦU ${map.name.toUpperCase()} - ẢI ${stageNum} (x1.5): ${rewardParts.join(' • ')}!`
      : `⚡ Hoàn thành ${map.name} - Ải ${stageNum}: ${rewardParts.join(' • ')}!`,
  };
}

/**
 * LÒ THĂNG HOA LƯỢNG TỬ (SSR -> UR Siêu Việt):
 * - Tốn 350 Hợp Kim Titan + 80 Lõi Lượng Tử.
 * - Tăng +45% toàn bộ chỉ số gốc, mở khóa cường hóa +20 + Siêu Thức Tỉnh +20!
 * - Gắn chính xác 1 trong 30 icon UR (<slot>_UR_<col>.png), 1 dòng urQuantumMod & 1 Nội Tại Lượng Tử urQuantumPassive!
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

  cyberProf.titanAlloy -= UR_ASCENSION_COST.titanAlloy;
  cyberProf.quantumCores -= UR_ASCENSION_COST.quantumCores;
  cyberProf.urAscendedCount = (cyberProf.urAscendedCount || 0) + 1;

  const h = hydrateBossItem(targetItem);
  targetItem.rarity = 'UR';
  targetItem.isUrAscended = true;
  targetItem.maxEnhance = 20;
  targetItem.icon = getUrIconForItem(h.slot, h.col || 1);

  // Tăng +45% toàn bộ chỉ số gốc!
  targetItem.mainValue =
    h.mainStat === 'critRate' || h.mainStat === 'cdr'
      ? Number((h.mainValue * 1.45).toFixed(1))
      : Math.round(h.mainValue * 1.45);

  if (h.mainStat2) {
    targetItem.mainStat2 = {
      key: h.mainStat2.key,
      value:
        h.mainStat2.key === 'critRate' || h.mainStat2.key === 'cdr'
          ? Number((h.mainStat2.value * 1.45).toFixed(1))
          : Math.round(h.mainStat2.value * 1.45),
    };
  }

  targetItem.substats = (h.substats || []).map((sub) => ({
    ...sub,
    value:
      sub.key === 'critRate' || sub.key === 'cdr'
        ? Number((sub.value * 1.45).toFixed(1))
        : Math.max(1, Math.round(sub.value * 1.45)),
  }));

  const pickedMod = UR_QUANTUM_MODS[crypto.randomInt(0, UR_QUANTUM_MODS.length)];
  const urPassive = getUrQuantumPassiveForSlot(h.slot);
  const aw20 = getUrAwakening20ForSlot(h.slot);
  targetItem.urQuantumMod = { ...pickedMod };
  targetItem.urQuantumPassive = { ...urPassive };
  targetItem.awakening20 = { ...aw20 };

  if (!String(targetItem.name || '').includes('Lượng Tử')) {
    targetItem.name = `${targetItem.name} • Lượng Tử`;
  }

  await Promise.all([
    saveCyberProfile(playerId, cyberProf),
    saveBossRpgProfile(playerId, rpgProf),
  ]);

  const hydratedUr = hydrateBossItem(targetItem);
  return {
    ok: true,
    ascendedItem: hydratedUr,
    quantumMod: pickedMod,
    quantumPassive: urPassive,
    bossRpg: buildRpgClientBundle(rpgProf),
    ...(await buildCyberClientBundle(playerId, cyberProf)),
    message: `⚡ THĂNG HOA UR THÀNH CÔNG! ${hydratedUr.name} (+45% chỉ số gốc, max +20 & ${urPassive.name})!`,
  };
}

/**
 * BẢNG XẾP HẠNG CHẾ ĐỘ ROBOT:
 * - `conquest`: Top Chinh Phạt 60 Ải (tổng số ải vượt -> hòa xếp Lực Chiến).
 * - `power`: Top Lực Chiến Biệt Đội 3 Chiến Cơ + huy hiệu số món UR.
 */
export async function getRobotCyberLeaderboard(currentPlayerId = null, type = 'conquest') {
  const entriesById = new Map();

  if (isSupabaseConfigured && supabase) {
    try {
      const { data: rows } = await supabase
        .from('robot_profiles')
        .select('player_id, tech_levels, players(display_name, level)')
        .order('war_score', { ascending: false })
        .limit(120);

      for (const r of rows || []) {
        const cyber = r.tech_levels?._cyber ? normalizeCyberProfile(r.tech_levels._cyber) : null;
        if (!cyber) continue;
        const squad = computeCyberSquadSummary(cyber);
        const prog = summarizeCampaignProgress(cyber.clearedStages);
        entriesById.set(r.player_id, {
          playerId: r.player_id,
          displayName: r.players?.display_name || 'Chỉ Huy Cơ Giới',
          accountLevel: r.players?.level || 1,
          totalCleared: prog.totalCleared,
          progressLabel: prog.label,
          squadPower: squad.totalPower,
          urCount: cyber.urAscendedCount || 0,
        });
      }
    } catch {}
  }

  // Merge thêm dữ liệu RAM (cho chế độ local hoặc bản mới nhất vừa cập nhật)
  for (const [pid, prof] of memCyberProfiles.entries()) {
    const norm = normalizeCyberProfile(prof);
    const squad = computeCyberSquadSummary(norm);
    const prog = summarizeCampaignProgress(norm.clearedStages);
    const prev = entriesById.get(pid);
    entriesById.set(pid, {
      playerId: pid,
      displayName: memPlayerNames.get(pid) || prev?.displayName || 'Chỉ Huy Cơ Giới',
      accountLevel: prev?.accountLevel || 1,
      totalCleared: prog.totalCleared,
      progressLabel: prog.label,
      squadPower: squad.totalPower,
      urCount: norm.urAscendedCount || 0,
    });
  }

  // Đảm bảo người chơi hiện tại luôn có mặt trong danh sách để tính hạng của bản thân
  if (currentPlayerId && !entriesById.has(currentPlayerId)) {
    const myProf = await getOrCreateCyberProfile(currentPlayerId);
    const squad = computeCyberSquadSummary(myProf);
    const prog = summarizeCampaignProgress(myProf.clearedStages);
    entriesById.set(currentPlayerId, {
      playerId: currentPlayerId,
      displayName: memPlayerNames.get(currentPlayerId) || 'Bạn',
      accountLevel: 1,
      totalCleared: prog.totalCleared,
      progressLabel: prog.label,
      squadPower: squad.totalPower,
      urCount: myProf.urAscendedCount || 0,
    });
  }

  const all = Array.from(entriesById.values());
  if (type === 'power') {
    all.sort((a, b) => b.squadPower - a.squadPower || b.totalCleared - a.totalCleared);
  } else {
    all.sort((a, b) => b.totalCleared - a.totalCleared || b.squadPower - a.squadPower);
  }

  const ranked = all.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
    isMe: Boolean(currentPlayerId && entry.playerId === currentPlayerId),
  }));

  const myEntry = currentPlayerId ? ranked.find((x) => x.playerId === currentPlayerId) || null : null;

  return {
    ok: true,
    type: type === 'power' ? 'power' : 'conquest',
    entries: ranked.slice(0, 50),
    myEntry,
    totalPlayers: ranked.length,
  };
}

export async function devGrantCyberResources(
  playerId,
  { titanAlloy = 3500, dataChips = 500, quantumCores = 300, fillEnergy = true } = {}
) {
  const prof = await getOrCreateCyberProfile(playerId);
  prof.titanAlloy += Math.max(0, Math.floor(Number(titanAlloy) || 0));
  prof.dataChips += Math.max(0, Math.floor(Number(dataChips) || 0));
  prof.quantumCores += Math.max(0, Math.floor(Number(quantumCores) || 0));
  if (fillEnergy) {
    prof.robotEnergy = MAX_ROBOT_ENERGY;
    prof.lastEnergyUpdateAt = new Date().toISOString();
  }
  await saveCyberProfile(playerId, prof);
  return {
    ok: true,
    ...(await buildCyberClientBundle(playerId, prof)),
    message: `⚡ [DEV] Đã cộng +${titanAlloy} 🔩 Titan, +${dataChips} 💾 Chip, +${quantumCores} ⚛️ Lõi & Đầy 20/20 Pin!`,
  };
}
