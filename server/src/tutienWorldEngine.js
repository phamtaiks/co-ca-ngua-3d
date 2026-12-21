import {
  CULTIVATION_REALMS,
  DAILY_FIELD_BOSS_CAP,
  DAILY_MOB_TIEN_NGUYEN_CAP,
  DAILY_QUEST_CAP,
  DAILY_QUESTS,
  ELIXIR_SHOP_ITEMS,
  getCultivationSummary,
  MAIN_QUESTS,
  MAX_REALM_INDEX,
  MAX_STAGE_PER_REALM,
  OUTER_REALM_MIN_REALM_IDX,
  OUTER_REALM_TIEN_NGUYEN_REQ,
  TELEPORT_STELES,
  WORLD_MOB_TYPES,
  WORLD_NPCS,
} from '../../shared/tutienWorld.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import {
  buildRpgClientBundle,
  getOrCreateBossRpgProfile,
  saveBossRpgProfile,
} from './bossRpgEngine.js';

const memWorldProfiles = new Map();

export function getGmt7DateKey(nowMs = Date.now()) {
  const shifted = new Date(nowMs + 7 * 3600 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultTuTienWorld(nowMs = Date.now()) {
  const todayKey = getGmt7DateKey(nowMs);
  return {
    tienNguyen: 120,
    totalTienNguyenEarned: 120,
    realmIndex: 0,
    realmStage: 1,
    pos: { x: 0, y: 110 },
    unlockedSteles: ['stele_town'],
    elixirs: { hp_pill: 3, mp_pill: 3, speed_pill: 1 },
    mainQuestIndex: 0,
    mainQuestProgress: 0,
    mainQuestsDone: [],
    daily: {
      dateKey: todayKey,
      mobTienNguyen: 0,
      fieldBosses: 0,
      questProgress: { dq_wolves: 0, dq_demons: 0, dq_boss: 0 },
      questClaimed: [],
    },
    totalKills: 0,
    totalBossKills: 0,
  };
}

function normalizeTuTienWorld(raw, nowMs = Date.now()) {
  const def = createDefaultTuTienWorld(nowMs);
  if (!raw || typeof raw !== 'object') return def;

  const todayKey = getGmt7DateKey(nowMs);
  const rawDaily = raw.daily || {};
  const sameDay = rawDaily.dateKey === todayKey;

  const validSteles = new Set(TELEPORT_STELES.map((s) => s.id));
  const unlockedSteles = Array.from(
    new Set([
      'stele_town',
      ...(Array.isArray(raw.unlockedSteles) ? raw.unlockedSteles.filter((id) => validSteles.has(id)) : []),
    ])
  );

  const realmIndex = Math.max(0, Math.min(MAX_REALM_INDEX, Math.floor(Number(raw.realmIndex) || 0)));
  const realmStage = Math.max(1, Math.min(MAX_STAGE_PER_REALM, Math.floor(Number(raw.realmStage) || 1)));

  return {
    tienNguyen: Math.max(0, Math.floor(Number(raw.tienNguyen ?? def.tienNguyen))),
    totalTienNguyenEarned: Math.max(0, Math.floor(Number(raw.totalTienNguyenEarned ?? raw.tienNguyen ?? def.tienNguyen))),
    realmIndex,
    realmStage,
    pos: {
      x: Number.isFinite(Number(raw.pos?.x)) ? Math.round(Number(raw.pos.x)) : 0,
      y: Number.isFinite(Number(raw.pos?.y)) ? Math.round(Number(raw.pos.y)) : 110,
    },
    unlockedSteles,
    elixirs: {
      hp_pill: Math.max(0, Math.floor(Number(raw.elixirs?.hp_pill ?? 3))),
      mp_pill: Math.max(0, Math.floor(Number(raw.elixirs?.mp_pill ?? 3))),
      speed_pill: Math.max(0, Math.floor(Number(raw.elixirs?.speed_pill ?? 1))),
    },
    mainQuestIndex: Math.max(0, Math.min(MAIN_QUESTS.length, Math.floor(Number(raw.mainQuestIndex) || 0))),
    mainQuestProgress: Math.max(0, Math.floor(Number(raw.mainQuestProgress) || 0)),
    mainQuestsDone: Array.isArray(raw.mainQuestsDone) ? Array.from(new Set(raw.mainQuestsDone)) : [],
    daily: sameDay
      ? {
          dateKey: todayKey,
          mobTienNguyen: Math.max(0, Math.floor(Number(rawDaily.mobTienNguyen) || 0)),
          fieldBosses: Math.max(0, Math.floor(Number(rawDaily.fieldBosses) || 0)),
          questProgress: {
            dq_wolves: Math.max(0, Math.floor(Number(rawDaily.questProgress?.dq_wolves) || 0)),
            dq_demons: Math.max(0, Math.floor(Number(rawDaily.questProgress?.dq_demons) || 0)),
            dq_boss: Math.max(0, Math.floor(Number(rawDaily.questProgress?.dq_boss) || 0)),
          },
          questClaimed: Array.isArray(rawDaily.questClaimed) ? Array.from(new Set(rawDaily.questClaimed)) : [],
        }
      : {
          dateKey: todayKey,
          mobTienNguyen: 0,
          fieldBosses: 0,
          questProgress: { dq_wolves: 0, dq_demons: 0, dq_boss: 0 },
          questClaimed: [],
        },
    totalKills: Math.max(0, Math.floor(Number(raw.totalKills) || 0)),
    totalBossKills: Math.max(0, Math.floor(Number(raw.totalBossKills) || 0)),
  };
}

/**
 * Lưu bền vững vào `multiverse_profiles.last_harvest_map._tutienWorld` (JSONB có sẵn -> 0 SQL migration!).
 */
export async function getOrCreateTuTienWorld(playerId) {
  if (!playerId) return createDefaultTuTienWorld();
  if (memWorldProfiles.has(playerId)) {
    const norm = normalizeTuTienWorld(memWorldProfiles.get(playerId));
    memWorldProfiles.set(playerId, norm);
    return norm;
  }

  if (!isSupabaseConfigured || !supabase) {
    const init = createDefaultTuTienWorld();
    memWorldProfiles.set(playerId, init);
    return init;
  }

  try {
    const { data: row } = await supabase
      .from('multiverse_profiles')
      .select('last_harvest_map')
      .eq('player_id', playerId)
      .maybeSingle();

    if (row?.last_harvest_map?._tutienWorld) {
      const norm = normalizeTuTienWorld(row.last_harvest_map._tutienWorld);
      memWorldProfiles.set(playerId, norm);
      return norm;
    }

    const init = createDefaultTuTienWorld();
    memWorldProfiles.set(playerId, init);
    await saveTuTienWorld(playerId, init);
    return init;
  } catch {
    const init = createDefaultTuTienWorld();
    memWorldProfiles.set(playerId, init);
    return init;
  }
}

export async function saveTuTienWorld(playerId, prof) {
  if (!playerId || !prof) return prof;
  const normalized = normalizeTuTienWorld(prof);
  memWorldProfiles.set(playerId, normalized);

  if (!isSupabaseConfigured || !supabase) return normalized;
  try {
    const { data: existing } = await supabase
      .from('multiverse_profiles')
      .select('last_harvest_map')
      .eq('player_id', playerId)
      .maybeSingle();

    const mergedMap = {
      ...(existing?.last_harvest_map && typeof existing.last_harvest_map === 'object'
        ? existing.last_harvest_map
        : {}),
      _tutienWorld: normalized,
    };

    await supabase.from('multiverse_profiles').upsert(
      {
        player_id: playerId,
        last_harvest_map: mergedMap,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
  } catch {}
  return normalized;
}

export function buildQuestView(prof) {
  const curMain = MAIN_QUESTS[prof.mainQuestIndex] || null;
  let mainQuest = null;
  if (curMain) {
    let progress = prof.mainQuestProgress;
    if (curMain.objectiveType === 'realm') {
      const reached =
        prof.realmIndex >= (curMain.targetRealmIndex || OUTER_REALM_MIN_REALM_IDX) ||
        prof.tienNguyen >= OUTER_REALM_TIEN_NGUYEN_REQ;
      progress = reached ? 1 : 0;
    }
    const readyToClaim = progress >= curMain.targetCount;
    mainQuest = {
      ...curMain,
      progress: Math.min(curMain.targetCount, progress),
      readyToClaim,
    };
  }

  const dailyQuests = DAILY_QUESTS.map((dq) => {
    const progress = Math.min(dq.targetCount, Number(prof.daily?.questProgress?.[dq.id]) || 0);
    const claimed = (prof.daily?.questClaimed || []).includes(dq.id);
    return {
      ...dq,
      progress,
      claimed,
      readyToClaim: !claimed && progress >= dq.targetCount,
    };
  });

  return { mainQuest, dailyQuests };
}

export async function buildTuTienWorldBundle(playerId, profOverride = null) {
  const world = profOverride ? normalizeTuTienWorld(profOverride) : await getOrCreateTuTienWorld(playerId);
  const cultivation = getCultivationSummary(world.realmIndex, world.realmStage);
  const rpgProf = await getOrCreateBossRpgProfile(playerId);

  // Đồng bộ chỉ số Cảnh Giới sang hồ sơ Sử Thi để 2 thế giới dùng chung sức mạnh!
  const curB = rpgProf.cultivationBonus || {};
  if (
    curB.atk !== cultivation.bonuses.atk ||
    curB.hp !== cultivation.bonuses.hp ||
    curB.def !== cultivation.bonuses.def ||
    curB.bossDmgPct !== cultivation.bonuses.bossDmgPct
  ) {
    rpgProf.cultivationBonus = { ...cultivation.bonuses };
    await saveBossRpgProfile(playerId, rpgProf);
  }

  const bossRpg = buildRpgClientBundle(rpgProf);
  const { mainQuest, dailyQuests } = buildQuestView(world);
  const outerSealReady =
    world.tienNguyen >= OUTER_REALM_TIEN_NGUYEN_REQ ||
    world.totalTienNguyenEarned >= OUTER_REALM_TIEN_NGUYEN_REQ ||
    world.realmIndex >= OUTER_REALM_MIN_REALM_IDX;

  return {
    world,
    cultivation,
    bossRpg,
    mainQuest,
    dailyQuests,
    caps: {
      mobTienNguyenUsed: world.daily.mobTienNguyen,
      mobTienNguyenMax: DAILY_MOB_TIEN_NGUYEN_CAP,
      fieldBossUsed: world.daily.fieldBosses,
      fieldBossMax: DAILY_FIELD_BOSS_CAP,
      dailyQuestClaimed: world.daily.questClaimed.length,
      dailyQuestMax: DAILY_QUEST_CAP,
    },
    outerSealReady,
    outerReqTienNguyen: OUTER_REALM_TIEN_NGUYEN_REQ,
  };
}

/**
 * Ghi nhận hạ quái hoặc Đại Boss Dã Ngoại (áp dụng giới hạn chống lạm phát ở Server!).
 */
export async function recordWorldMobKill(playerId, { mobId, count = 1, distanceBonus = 1.0, x, y }) {
  const mobDef = WORLD_MOB_TYPES[mobId] || WORLD_MOB_TYPES.yeu_lang;
  const qty = Math.max(1, Math.min(10, Math.floor(Number(count) || 1)));
  const prof = await getOrCreateTuTienWorld(playerId);

  if (Number.isFinite(Number(x)) && Number.isFinite(Number(y))) {
    prof.pos = { x: Math.round(Number(x)), y: Math.round(Number(y)) };
  }

  let gainedTienNguyen = 0;
  let cappedMessage = '';

  if (mobDef.isBoss) {
    prof.totalBossKills += qty;
    const remBoss = Math.max(0, DAILY_FIELD_BOSS_CAP - prof.daily.fieldBosses);
    if (remBoss > 0) {
      const rewardCount = Math.min(qty, remBoss);
      gainedTienNguyen = Math.round(mobDef.tienNguyenDrop * rewardCount);
      prof.daily.fieldBosses += rewardCount;
      prof.tienNguyen += gainedTienNguyen;
      prof.totalTienNguyenEarned += gainedTienNguyen;
    } else {
      cappedMessage = `Đã hết lượt thưởng Boss Dã Ngoại hôm nay (${DAILY_FIELD_BOSS_CAP}/${DAILY_FIELD_BOSS_CAP}). Reset lúc 00:00!`;
    }
  } else {
    prof.totalKills += qty;
    const remMob = Math.max(0, DAILY_MOB_TIEN_NGUYEN_CAP - prof.daily.mobTienNguyen);
    if (remMob > 0) {
      const distMult = Math.max(1.0, Math.min(2.2, Number(distanceBonus) || 1.0));
      const rawDrop = Math.round(mobDef.tienNguyenDrop * qty * distMult);
      gainedTienNguyen = Math.min(remMob, rawDrop);
      prof.daily.mobTienNguyen += gainedTienNguyen;
      prof.tienNguyen += gainedTienNguyen;
      prof.totalTienNguyenEarned += gainedTienNguyen;
    } else {
      cappedMessage = `Đã chạm trần ${DAILY_MOB_TIEN_NGUYEN_CAP.toLocaleString('vi-VN')} Tiên Nguyên/ngày từ quái thường!`;
    }
  }

  // Cập nhật tiến độ Nhiệm Vụ Chính Tuyến
  const curMain = MAIN_QUESTS[prof.mainQuestIndex];
  if (curMain && curMain.objectiveType === 'kill' && curMain.targetMobIds?.includes(mobDef.id)) {
    prof.mainQuestProgress = Math.min(curMain.targetCount, prof.mainQuestProgress + qty);
  }

  // Cập nhật tiến độ 3 Nhiệm Vụ Ngày
  for (const dq of DAILY_QUESTS) {
    if ((prof.daily.questClaimed || []).includes(dq.id)) continue;
    if (dq.targetMobIds?.includes(mobDef.id)) {
      const cur = Number(prof.daily.questProgress[dq.id]) || 0;
      prof.daily.questProgress[dq.id] = Math.min(dq.targetCount, cur + qty);
    }
  }

  await saveTuTienWorld(playerId, prof);
  return {
    ok: true,
    mobId: mobDef.id,
    isBoss: mobDef.isBoss,
    gainedTienNguyen,
    cappedMessage,
    ...(await buildTuTienWorldBundle(playerId, prof)),
  };
}

/**
 * Tương tác NPC / Nhận & Trả Nhiệm Vụ Chính Tuyến hoặc Nhiệm Vụ Ngày.
 */
export async function handleNpcQuestAction(playerId, { npcId, questId = null }) {
  const prof = await getOrCreateTuTienWorld(playerId);
  let rewardGained = 0;
  let message = '';

  const curMain = MAIN_QUESTS[prof.mainQuestIndex];
  if (curMain && (!questId || questId === curMain.id)) {
    if (curMain.objectiveType === 'talk' && npcId === curMain.targetId) {
      prof.mainQuestProgress = curMain.targetCount;
    }
    const { mainQuest } = buildQuestView(prof);
    if (mainQuest?.readyToClaim && (!npcId || npcId === curMain.npcId || questId === curMain.id)) {
      rewardGained += curMain.rewardTienNguyen;
      prof.tienNguyen += curMain.rewardTienNguyen;
      prof.totalTienNguyenEarned += curMain.rewardTienNguyen;
      prof.mainQuestsDone.push(curMain.id);
      prof.mainQuestIndex = Math.min(MAIN_QUESTS.length, prof.mainQuestIndex + 1);
      prof.mainQuestProgress = 0;
      message = `📜 Hoàn thành [${curMain.title}]! Nhận +${curMain.rewardTienNguyen} Tiên Nguyên!`;
    }
  }

  // Kiểm tra trả Nhiệm Vụ Ngày
  if (questId) {
    const dq = DAILY_QUESTS.find((q) => q.id === questId);
    if (dq) {
      const prog = Number(prof.daily.questProgress[dq.id]) || 0;
      const already = prof.daily.questClaimed.includes(dq.id);
      if (already) {
        return { ok: false, error: 'Nhiệm vụ ngày này đã nhận thưởng hôm nay rồi!' };
      }
      if (prog < dq.targetCount) {
        return { ok: false, error: `Chưa đủ tiến độ (${prog}/${dq.targetCount})!` };
      }
      if (prof.daily.questClaimed.length >= DAILY_QUEST_CAP) {
        return { ok: false, error: `Đã hoàn thành tối đa ${DAILY_QUEST_CAP} Nhiệm Vụ Ngày hôm nay!` };
      }
      prof.daily.questClaimed.push(dq.id);
      rewardGained += dq.rewardTienNguyen;
      prof.tienNguyen += dq.rewardTienNguyen;
      prof.totalTienNguyenEarned += dq.rewardTienNguyen;
      message = `🎁 Trả Nhiệm Vụ Ngày [${dq.title}]! Nhận +${dq.rewardTienNguyen} Tiên Nguyên!`;
    }
  }

  await saveTuTienWorld(playerId, prof);
  return {
    ok: true,
    rewardGained,
    message: message || `${WORLD_NPCS.find((n) => n.id === npcId)?.name || 'NPC'}: Hãy tiếp tục tu luyện!`,
    ...(await buildTuTienWorldBundle(playerId, prof)),
  };
}

/**
 * ĐỘT PHÁ CẢNH GIỚI (7 Đại Cảnh Giới × 9 Tầng -> Thiên Lôi Giáng Thế + Cộng chỉ số vĩnh viễn Sử Thi & Tu Tiên!).
 */
export async function breakthroughCultivation(playerId) {
  const prof = await getOrCreateTuTienWorld(playerId);
  const cur = getCultivationSummary(prof.realmIndex, prof.realmStage);

  if (cur.isMax) {
    return { ok: false, error: 'Đạo hữu đã đạt đỉnh phong Độ Kiếp Chí Tôn Tầng 9!' };
  }
  if (prof.tienNguyen < cur.nextCost) {
    return {
      ok: false,
      error: `Thiếu Tiên Nguyên! Cần ${cur.nextCost.toLocaleString('vi-VN')} Tiên Nguyên để đột phá (đang có ${prof.tienNguyen.toLocaleString('vi-VN')}).`,
    };
  }

  prof.tienNguyen -= cur.nextCost;
  const wasMajor = cur.isMajorBreakthrough;
  if (prof.realmStage < MAX_STAGE_PER_REALM) {
    prof.realmStage += 1;
  } else if (prof.realmIndex < MAX_REALM_INDEX) {
    prof.realmIndex += 1;
    prof.realmStage = 1;
  }

  const next = getCultivationSummary(prof.realmIndex, prof.realmStage);
  await saveTuTienWorld(playerId, prof);

  return {
    ok: true,
    wasMajorBreakthrough: wasMajor,
    newTitle: next.fullTitle,
    ...(await buildTuTienWorldBundle(playerId, prof)),
    message: wasMajor
      ? `⚡ ĐỘ KIẾP ĐẠI CẢNH GIỚI THÀNH CÔNG! Chào mừng ${next.fullTitle} (+${next.bonuses.atk} Công, +${next.bonuses.hp} HP vĩnh viễn)!`
      : `⚡ Đột phá thành công lên ${next.fullTitle}!`,
  };
}

export async function handleElixirAction(playerId, { elixirId, action = 'buy' }) {
  const def = ELIXIR_SHOP_ITEMS.find((e) => e.id === elixirId);
  if (!def) return { ok: false, error: 'Đan dược không hợp lệ.' };
  const prof = await getOrCreateTuTienWorld(playerId);

  if (action === 'buy') {
    if (prof.tienNguyen < def.costTienNguyen) {
      return { ok: false, error: `Cần ${def.costTienNguyen} Tiên Nguyên để đổi ${def.name}!` };
    }
    prof.tienNguyen -= def.costTienNguyen;
    prof.elixirs[def.id] = (prof.elixirs[def.id] || 0) + 1;
    await saveTuTienWorld(playerId, prof);
    return {
      ok: true,
      ...(await buildTuTienWorldBundle(playerId, prof)),
      message: `🧪 Đã đổi 1 ${def.name}!`,
    };
  }

  if (action === 'use') {
    if ((prof.elixirs[def.id] || 0) <= 0) {
      return { ok: false, error: `Đã hết ${def.name}! Hãy gặp Tiên Dược Sư để đổi thêm.` };
    }
    prof.elixirs[def.id] -= 1;
    await saveTuTienWorld(playerId, prof);
    return {
      ok: true,
      usedElixirId: def.id,
      ...(await buildTuTienWorldBundle(playerId, prof)),
      message: `✨ Đã dùng ${def.name}!`,
    };
  }

  return { ok: false, error: 'Hành động không hợp lệ.' };
}

export async function unlockSteleAndSavePos(playerId, { steleId = null, x, y }) {
  const prof = await getOrCreateTuTienWorld(playerId);
  let newlyUnlocked = null;
  if (steleId && TELEPORT_STELES.some((s) => s.id === steleId)) {
    if (!prof.unlockedSteles.includes(steleId)) {
      prof.unlockedSteles.push(steleId);
      newlyUnlocked = TELEPORT_STELES.find((s) => s.id === steleId)?.name || steleId;
    }
  }
  if (Number.isFinite(Number(x)) && Number.isFinite(Number(y))) {
    prof.pos = { x: Math.round(Number(x)), y: Math.round(Number(y)) };
  }
  await saveTuTienWorld(playerId, prof);
  return {
    ok: true,
    newlyUnlocked,
    ...(await buildTuTienWorldBundle(playerId, prof)),
  };
}

export async function devGrantTuTienWorld(playerId, { tienNguyen = 1000 } = {}) {
  const prof = await getOrCreateTuTienWorld(playerId);
  const add = Math.max(10, Math.min(50000, Math.floor(Number(tienNguyen) || 1000)));
  prof.tienNguyen += add;
  prof.totalTienNguyenEarned += add;
  await saveTuTienWorld(playerId, prof);
  return {
    ok: true,
    ...(await buildTuTienWorldBundle(playerId, prof)),
    message: `⚡ [DEV] Đã cộng +${add.toLocaleString('vi-VN')} Tiên Nguyên Tu Tiên!`,
  };
}
