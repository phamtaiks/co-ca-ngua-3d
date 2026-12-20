import crypto from 'node:crypto';
import {
  createDefaultMultiverseProfile,
  FACTION_BUFF_BONUS_PCT,
  FACTION_BUFF_HOURS,
  getRealmById,
  HARVEST_COOLDOWN_SECONDS,
  MATCH_SHARD_REWARDS,
  PERSONAL_WORMHOLE_COST,
  PERSONAL_WORMHOLE_MINUTES,
  REALM_IDS,
  REALMS,
  WORMHOLE_OPEN_MINUTES,
  WORMHOLE_SLOTS,
  WORMHOLE_WARNING_MINUTES,
} from '../../shared/multiverse.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';

const GMT7_OFFSET_MS = 7 * 60 * 60 * 1000;

// Fallback bộ nhớ RAM nếu server chạy local chưa cấu hình Supabase hoặc chưa chạy phase14_multiverse_schema.sql
const memoryProfiles = new Map();

// Lịch Lỗ Giun trong ngày GMT+7 hiện tại
let dailyScheduleDateKey = null;
let dailySchedule = []; // [{ slotId, label, realmId, opensAtMs, closesAtMs, warningAtMs, warned, opened }]

// Ghi đè Lỗ Giun Thế Giới phục vụ chế độ test (?dev=1)
let devOverride = null; // { realmId, opensAtMs, closesAtMs, warned, opened }

let lastBroadcastKey = '';
let schedulerInterval = null;

function getGmt7DateParts(nowMs = Date.now()) {
  const shifted = new Date(nowMs + GMT7_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  // 00:00:00 GMT+7 quy đổi về UTC ms
  const midnightUtcMs = Date.UTC(year, month, day, 0, 0, 0) - GMT7_OFFSET_MS;
  return { dateKey, midnightUtcMs };
}

function shuffledRealms() {
  const arr = [...REALM_IDS];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Đảm bảo đã sinh lịch 4 đợt Lỗ Giun cho ngày GMT+7 hiện tại (đủ cả 4 Giới, mỗi đợt 30 phút nằm gọn trong khung 2 tiếng).
 */
export function ensureDailyWormholeSchedule(nowMs = Date.now()) {
  const { dateKey, midnightUtcMs } = getGmt7DateParts(nowMs);
  if (dailyScheduleDateKey === dateKey && dailySchedule.length === WORMHOLE_SLOTS.length) {
    return dailySchedule;
  }

  const order = shuffledRealms();
  const maxOffsetMin = 120 - WORMHOLE_OPEN_MINUTES; // 90 phút để trọn 30 phút nằm trong khung 2h

  dailySchedule = WORMHOLE_SLOTS.map((slot, idx) => {
    const offsetMin = crypto.randomInt(0, maxOffsetMin + 1);
    const opensAtMs = midnightUtcMs + (slot.startHour * 60 + offsetMin) * 60 * 1000;
    const closesAtMs = opensAtMs + WORMHOLE_OPEN_MINUTES * 60 * 1000;
    const warningAtMs = opensAtMs - WORMHOLE_WARNING_MINUTES * 60 * 1000;
    return {
      slotId: slot.id,
      label: slot.label,
      startHour: slot.startHour,
      endHour: slot.endHour,
      realmId: order[idx],
      opensAtMs,
      closesAtMs,
      warningAtMs,
      warned: nowMs >= opensAtMs,
      opened: nowMs >= closesAtMs,
    };
  });

  dailyScheduleDateKey = dateKey;
  return dailySchedule;
}

/**
 * Trả về trạng thái Lỗ Giun Thế Giới tại thời điểm hiện tại.
 */
export function getWorldWormholeState(nowMs = Date.now()) {
  const schedule = ensureDailyWormholeSchedule(nowMs);

  // Kiểm tra override test (?dev=1) còn hiệu lực không
  if (devOverride && nowMs < devOverride.closesAtMs) {
    const realm = getRealmById(devOverride.realmId);
    return {
      dateKey: dailyScheduleDateKey,
      status: 'open',
      isDevForced: true,
      slotId: 0,
      realmId: devOverride.realmId,
      realmName: realm?.name || devOverride.realmId,
      opensAt: new Date(devOverride.opensAtMs).toISOString(),
      closesAt: new Date(devOverride.closesAtMs).toISOString(),
      remainingMs: Math.max(0, devOverride.closesAtMs - nowMs),
      nextSlot: findNextSlotInfo(schedule, nowMs),
      schedule: formatSchedulePublic(schedule, nowMs),
      serverTimeMs: nowMs,
    };
  } else if (devOverride && nowMs >= devOverride.closesAtMs) {
    devOverride = null;
  }

  // Kiểm tra có đợt nào đang MỞ (open) hoặc CẢNH BÁO 5 phút (warning) không
  for (const s of schedule) {
    if (nowMs >= s.opensAtMs && nowMs < s.closesAtMs) {
      const realm = getRealmById(s.realmId);
      return {
        dateKey: dailyScheduleDateKey,
        status: 'open',
        isDevForced: false,
        slotId: s.slotId,
        realmId: s.realmId,
        realmName: realm?.name || s.realmId,
        opensAt: new Date(s.opensAtMs).toISOString(),
        closesAt: new Date(s.closesAtMs).toISOString(),
        remainingMs: Math.max(0, s.closesAtMs - nowMs),
        nextSlot: findNextSlotInfo(schedule, nowMs),
        schedule: formatSchedulePublic(schedule, nowMs),
        serverTimeMs: nowMs,
      };
    }
    if (nowMs >= s.warningAtMs && nowMs < s.opensAtMs) {
      const realm = getRealmById(s.realmId);
      return {
        dateKey: dailyScheduleDateKey,
        status: 'warning',
        isDevForced: false,
        slotId: s.slotId,
        realmId: s.realmId,
        realmName: realm?.name || s.realmId,
        opensAt: new Date(s.opensAtMs).toISOString(),
        closesAt: new Date(s.closesAtMs).toISOString(),
        remainingMs: Math.max(0, s.opensAtMs - nowMs),
        nextSlot: {
          slotId: s.slotId,
          label: s.label,
          realmId: s.realmId,
          realmName: realm?.name || s.realmId,
          opensAt: new Date(s.opensAtMs).toISOString(),
          startsInMs: Math.max(0, s.opensAtMs - nowMs),
        },
        schedule: formatSchedulePublic(schedule, nowMs),
        serverTimeMs: nowMs,
      };
    }
  }

  const nextSlot = findNextSlotInfo(schedule, nowMs);
  return {
    dateKey: dailyScheduleDateKey,
    status: 'idle',
    isDevForced: false,
    slotId: null,
    realmId: null,
    realmName: null,
    opensAt: nextSlot?.opensAt || null,
    closesAt: null,
    remainingMs: nextSlot?.startsInMs || 0,
    nextSlot,
    schedule: formatSchedulePublic(schedule, nowMs),
    serverTimeMs: nowMs,
  };
}

function findNextSlotInfo(schedule, nowMs) {
  const upcoming = schedule.find((s) => s.opensAtMs > nowMs);
  if (upcoming) {
    const realm = getRealmById(upcoming.realmId);
    return {
      slotId: upcoming.slotId,
      label: upcoming.label,
      realmId: upcoming.realmId,
      realmName: realm?.name || upcoming.realmId,
      opensAt: new Date(upcoming.opensAtMs).toISOString(),
      startsInMs: Math.max(0, upcoming.opensAtMs - nowMs),
    };
  }
  // Đã qua hết 4 mốc hôm nay -> tính tới Mốc 1 (08:00 GMT+7) ngày mai
  const { midnightUtcMs } = getGmt7DateParts(nowMs);
  const tomorrowSlot1Ms = midnightUtcMs + (24 + WORMHOLE_SLOTS[0].startHour) * 60 * 60 * 1000;
  return {
    slotId: 1,
    label: 'Ngày mai • Mốc 1 (08:00 – 10:00)',
    realmId: null,
    realmName: 'Bí ẩn (Ngẫu nhiên 4 Giới)',
    opensAt: new Date(tomorrowSlot1Ms).toISOString(),
    startsInMs: Math.max(0, tomorrowSlot1Ms - nowMs),
  };
}

function formatSchedulePublic(schedule, nowMs) {
  return schedule.map((s) => {
    const realm = getRealmById(s.realmId);
    let state = 'upcoming';
    if (nowMs >= s.closesAtMs) state = 'closed';
    else if (nowMs >= s.opensAtMs) state = 'open';
    else if (nowMs >= s.warningAtMs) state = 'warning';

    return {
      slotId: s.slotId,
      label: s.label,
      realmId: s.realmId,
      realmName: realm?.name || s.realmId,
      realmIcon: realm?.icon || '🌀',
      colorHex: realm?.colorHex || '#38bdf8',
      opensAt: new Date(s.opensAtMs).toISOString(),
      closesAt: new Date(s.closesAtMs).toISOString(),
      state,
    };
  });
}

function emitSystemWorldAnnouncement(io, content) {
  if (!io || !content) return;
  io.emit('world:message', {
    id: `sys_wh_${Date.now()}_${crypto.randomInt(100, 999)}`,
    content,
    createdAt: new Date().toISOString(),
    isSystem: true,
    sender: {
      id: null,
      displayName: '🌀 Hệ Thống Thời Không',
      level: 99,
      cosmetic: {
        icon: '🌀',
        accentHex: '#fde047',
        cssClass: 'frame-supreme',
        frameName: 'Lỗ Giun Thời Không',
      },
    },
  });
}

/**
 * Ép mở Lỗ Giun Thế Giới ngay lập tức phục vụ chế độ test (?dev=1).
 */
export function devForceOpenWorldWormhole(io, realmId, durationMinutes = 10) {
  const realm = getRealmById(realmId) || REALMS.tutien;
  const mins = Math.max(1, Math.min(60, Number(durationMinutes) || 10));
  const nowMs = Date.now();
  devOverride = {
    realmId: realm.id,
    opensAtMs: nowMs,
    closesAtMs: nowMs + mins * 60 * 1000,
    warned: true,
    opened: true,
  };
  const state = getWorldWormholeState(nowMs);
  lastBroadcastKey = `dev_open_${realm.id}_${nowMs}`;
  if (io) {
    io.emit('wormhole:state', state);
    emitSystemWorldAnnouncement(
      io,
      `🌀 [TEST] Lỗ Giun tới ${realm.name} ĐÃ MỞ trong ${mins} phút! Hãy xuyên không ngay!`
    );
  }
  return state;
}

/**
 * Vòng lặp kiểm tra Lỗ Giun mỗi 5 giây (cảnh báo trước 5p -> mở 30p -> đóng cổng).
 */
export function startWormholeScheduler(io) {
  if (schedulerInterval) clearInterval(schedulerInterval);
  ensureDailyWormholeSchedule(Date.now());

  const tick = () => {
    const nowMs = Date.now();
    const schedule = ensureDailyWormholeSchedule(nowMs);

    // Phát cảnh báo 5 phút & thông báo mở cổng vào Chat Thế Giới đúng 1 lần cho mỗi đợt
    for (const s of schedule) {
      const realm = getRealmById(s.realmId);
      if (!s.warned && nowMs >= s.warningAtMs && nowMs < s.opensAtMs) {
        s.warned = true;
        emitSystemWorldAnnouncement(
          io,
          `⚡ Dị tượng thời không! Lỗ Giun dẫn tới ${realm?.name || s.realmId} sắp mở sau ${WORMHOLE_WARNING_MINUTES} phút!`
        );
      }
      if (!s.opened && nowMs >= s.opensAtMs && nowMs < s.closesAtMs) {
        s.opened = true;
        emitSystemWorldAnnouncement(
          io,
          `🌀 Lỗ Giun tới ${realm?.name || s.realmId} ĐÃ MỞ trong ${WORMHOLE_OPEN_MINUTES} phút! Hãy xuyên không ngay!`
        );
      }
    }

    const state = getWorldWormholeState(nowMs);
    const key = `${state.status}_${state.realmId || 'none'}_${state.slotId || 0}_${state.isDevForced ? 1 : 0}`;
    if (key !== lastBroadcastKey) {
      lastBroadcastKey = key;
      io?.emit('wormhole:state', state);
    }
  };

  tick();
  schedulerInterval = setInterval(tick, 5000);
}

// ================= HỒ SƠ ĐA VŨ TRỤ (SUPABASE + FALLBACK) =================

function formatProfileRow(row) {
  if (!row) return createDefaultMultiverseProfile();
  const nowMs = Date.now();
  const buffExp = row.active_buff_expires_at ? new Date(row.active_buff_expires_at).getTime() : 0;
  const personalUntil = row.personal_wormhole_until
    ? new Date(row.personal_wormhole_until).getTime()
    : 0;

  return {
    timeShards: Math.max(0, Number(row.time_shards) || 0),
    spiritStones: Math.max(0, Number(row.spirit_stones) || 0),
    energyCores: Math.max(0, Number(row.energy_cores) || 0),
    lavaSouls: Math.max(0, Number(row.lava_souls) || 0),
    voidCrystals: Math.max(0, Number(row.void_crystals) || 0),
    activeBuffFaction: buffExp > nowMs ? row.active_buff_faction || null : null,
    activeBuffExpiresAt: buffExp > nowMs ? row.active_buff_expires_at : null,
    personalWormholeRealm: personalUntil > nowMs ? row.personal_wormhole_realm || null : null,
    personalWormholeUntil: personalUntil > nowMs ? row.personal_wormhole_until : null,
    lastHarvestMap:
      row.last_harvest_map && typeof row.last_harvest_map === 'object' ? row.last_harvest_map : {},
  };
}

function toDbRow(playerId, p) {
  return {
    player_id: playerId,
    time_shards: Math.max(0, Number(p.timeShards) || 0),
    spirit_stones: Math.max(0, Number(p.spiritStones) || 0),
    energy_cores: Math.max(0, Number(p.energyCores) || 0),
    lava_souls: Math.max(0, Number(p.lavaSouls) || 0),
    void_crystals: Math.max(0, Number(p.voidCrystals) || 0),
    active_buff_faction: p.activeBuffFaction || null,
    active_buff_expires_at: p.activeBuffExpiresAt || null,
    personal_wormhole_realm: p.personalWormholeRealm || null,
    personal_wormhole_until: p.personalWormholeUntil || null,
    last_harvest_map: p.lastHarvestMap || {},
    updated_at: new Date().toISOString(),
  };
}

export async function getOrCreateMultiverseProfile(playerId) {
  if (!playerId) return createDefaultMultiverseProfile();

  if (!isSupabaseConfigured || !supabase) {
    if (!memoryProfiles.has(playerId)) {
      memoryProfiles.set(playerId, createDefaultMultiverseProfile());
    }
    return formatProfileRow(toDbRow(playerId, memoryProfiles.get(playerId)));
  }

  try {
    const { data: row, error } = await supabase
      .from('multiverse_profiles')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle();

    if (error) {
      // Nếu bảng chưa được tạo trên Supabase, tự fallback sang RAM không làm sập API
      if (!memoryProfiles.has(playerId)) {
        memoryProfiles.set(playerId, createDefaultMultiverseProfile());
      }
      return formatProfileRow(toDbRow(playerId, memoryProfiles.get(playerId)));
    }

    if (row) return formatProfileRow(row);

    const def = createDefaultMultiverseProfile();
    const { data: created, error: insErr } = await supabase
      .from('multiverse_profiles')
      .insert(toDbRow(playerId, def))
      .select('*')
      .single();

    if (insErr || !created) return def;
    return formatProfileRow(created);
  } catch {
    if (!memoryProfiles.has(playerId)) {
      memoryProfiles.set(playerId, createDefaultMultiverseProfile());
    }
    return formatProfileRow(toDbRow(playerId, memoryProfiles.get(playerId)));
  }
}

async function saveMultiverseProfile(playerId, profile) {
  memoryProfiles.set(playerId, profile);
  if (!isSupabaseConfigured || !supabase) return profile;

  try {
    const { data, error } = await supabase
      .from('multiverse_profiles')
      .upsert(toDbRow(playerId, profile), { onConflict: 'player_id' })
      .select('*')
      .single();
    if (!error && data) {
      const formatted = formatProfileRow(data);
      memoryProfiles.set(playerId, formatted);
      return formatted;
    }
  } catch {}
  return profile;
}

/**
 * Liên thông sau mỗi trận Cờ Cá Ngựa 3D:
 * - Cộng Mảnh Thời Không (Top 1: +5, Top 2: +3, Top 3: +2, Top 4: +1).
 * - Hạng 1 nhận thêm Buff +15% sản lượng tài nguyên cho đúng Giới của phe thắng (hiệu lực 2 giờ).
 */
export async function awardMatchMultiverseRewards(
  playerId,
  { placement = 4, factionId = null, isWinner = false } = {}
) {
  if (!playerId) return null;
  const gainedShards = MATCH_SHARD_REWARDS[placement] || 1;
  const cur = await getOrCreateMultiverseProfile(playerId);
  cur.timeShards += gainedShards;

  let buffGranted = false;
  let buffExpiresAt = cur.activeBuffExpiresAt;
  if (isWinner && factionId && REALMS[factionId]) {
    buffGranted = true;
    cur.activeBuffFaction = factionId;
    buffExpiresAt = new Date(Date.now() + FACTION_BUFF_HOURS * 60 * 60 * 1000).toISOString();
    cur.activeBuffExpiresAt = buffExpiresAt;
  }

  const saved = await saveMultiverseProfile(playerId, cur);
  return {
    gainedShards,
    buffGranted,
    buffFactionId: buffGranted ? factionId : null,
    buffBonusPct: FACTION_BUFF_BONUS_PCT,
    buffHours: FACTION_BUFF_HOURS,
    buffExpiresAt,
    profile: saved,
  };
}

/**
 * Mở Lỗ Giun Cá Nhân (tốn 10 Mảnh Thời Không, mở 1 trong 4 Giới trong 10 phút).
 */
export async function openPersonalWormhole(playerId, realmId) {
  const realm = getRealmById(realmId);
  if (!realm) return { ok: false, error: 'Giới không hợp lệ.' };

  const cur = await getOrCreateMultiverseProfile(playerId);
  if (cur.timeShards < PERSONAL_WORMHOLE_COST) {
    return {
      ok: false,
      error: `Cần ${PERSONAL_WORMHOLE_COST} Mảnh Thời Không để mở Lỗ Giun Cá Nhân (hiện có ${cur.timeShards}). Hãy chơi Cờ Cá Ngựa 3D để kiếm thêm!`,
    };
  }

  cur.timeShards -= PERSONAL_WORMHOLE_COST;
  cur.personalWormholeRealm = realm.id;
  cur.personalWormholeUntil = new Date(
    Date.now() + PERSONAL_WORMHOLE_MINUTES * 60 * 1000
  ).toISOString();

  const saved = await saveMultiverseProfile(playerId, cur);
  return {
    ok: true,
    realmId: realm.id,
    expiresAt: saved.personalWormholeUntil,
    message: `🌀 Đã mở Lỗ Giun Cá Nhân tới ${realm.name} trong ${PERSONAL_WORMHOLE_MINUTES} phút (-${PERSONAL_WORMHOLE_COST} Mảnh)!`,
    profile: saved,
  };
}

/**
 * Thu thập / Thám hiểm tài nguyên trong Giới đang mở (cooldown 60s/lần, áp dụng buff +15% nếu có).
 */
export async function harvestRealmResource(playerId, realmId) {
  const realm = getRealmById(realmId);
  if (!realm) return { ok: false, error: 'Giới không hợp lệ.' };

  const nowMs = Date.now();
  const worldState = getWorldWormholeState(nowMs);
  const cur = await getOrCreateMultiverseProfile(playerId);

  const worldOpenHere = worldState.status === 'open' && worldState.realmId === realm.id;
  const personalOpenHere =
    cur.personalWormholeRealm === realm.id &&
    cur.personalWormholeUntil &&
    new Date(cur.personalWormholeUntil).getTime() > nowMs;

  if (!worldOpenHere && !personalOpenHere) {
    return {
      ok: false,
      error: `Lỗ Giun tới ${realm.name} hiện đang đóng! Hãy chờ mốc giờ Thế Giới hoặc mở Lỗ Giun Cá Nhân (10 Mảnh).`,
    };
  }

  const lastAt = Number(cur.lastHarvestMap?.[realm.id]) || 0;
  const elapsedSec = Math.floor((nowMs - lastAt) / 1000);
  if (lastAt > 0 && elapsedSec < HARVEST_COOLDOWN_SECONDS) {
    const waitLeft = HARVEST_COOLDOWN_SECONDS - elapsedSec;
    return {
      ok: false,
      cooldownLeftSec: waitLeft,
      error: `Đang hồi linh lực! Vui lòng chờ ${waitLeft} giây nữa để tiếp tục.`,
    };
  }

  const [minYield, maxYield] = realm.harvestRange || [18, 32];
  const baseAmount = crypto.randomInt(minYield, maxYield + 1);

  const buffActive =
    cur.activeBuffFaction === realm.id &&
    cur.activeBuffExpiresAt &&
    new Date(cur.activeBuffExpiresAt).getTime() > nowMs;
  const bonusAmount = buffActive ? Math.max(1, Math.round((baseAmount * FACTION_BUFF_BONUS_PCT) / 100)) : 0;
  const totalAmount = baseAmount + bonusAmount;

  cur[realm.currencyKey] = (Number(cur[realm.currencyKey]) || 0) + totalAmount;
  cur.lastHarvestMap = { ...(cur.lastHarvestMap || {}), [realm.id]: nowMs };

  const saved = await saveMultiverseProfile(playerId, cur);
  return {
    ok: true,
    realmId: realm.id,
    baseAmount,
    bonusAmount,
    amount: totalAmount,
    buffApplied: buffActive,
    currencyKey: realm.currencyKey,
    currencyName: realm.currencyName,
    currencyIcon: realm.currencyIcon,
    cooldownSeconds: HARVEST_COOLDOWN_SECONDS,
    nextHarvestAt: new Date(nowMs + HARVEST_COOLDOWN_SECONDS * 1000).toISOString(),
    message: buffActive
      ? `${realm.currencyIcon} Thu thập +${totalAmount} ${realm.currencyName} (gồm +${bonusAmount} từ Buff Phe +${FACTION_BUFF_BONUS_PCT}%)!`
      : `${realm.currencyIcon} Thu thập thành công +${totalAmount} ${realm.currencyName}!`,
    profile: saved,
  };
}

export async function devAddTimeShards(playerId, amount = 50) {
  const cur = await getOrCreateMultiverseProfile(playerId);
  const add = Math.max(1, Math.min(500, Number(amount) || 50));
  cur.timeShards += add;
  const saved = await saveMultiverseProfile(playerId, cur);
  return { ok: true, added: add, profile: saved };
}

/**
 * Cộng/trừ tài nguyên Đa Vũ Trụ (ví dụ Linh Thạch, Mảnh Thời Không) dùng chung cho Tu Tiên Giới & các Giới khác.
 */
export async function adjustMultiverseCurrencies(playerId, deltas = {}) {
  const cur = await getOrCreateMultiverseProfile(playerId);
  const keys = ['timeShards', 'spiritStones', 'energyCores', 'lavaSouls', 'voidCrystals'];
  for (const k of keys) {
    if (typeof deltas[k] === 'number' && deltas[k] !== 0) {
      cur[k] = Math.max(0, (Number(cur[k]) || 0) + Math.round(deltas[k]));
    }
  }
  return saveMultiverseProfile(playerId, cur);
}

/**
 * Kiểm tra người chơi hiện có quyền truy cập vào `realmId` (qua Lỗ Giun Thế Giới hoặc Lỗ Giun Cá Nhân) không.
 */
export async function hasRealmAccess(playerId, realmId) {
  const nowMs = Date.now();
  const worldState = getWorldWormholeState(nowMs);
  if (worldState.status === 'open' && worldState.realmId === realmId) {
    return { allowed: true, source: 'world' };
  }
  const cur = await getOrCreateMultiverseProfile(playerId);
  if (
    cur.personalWormholeRealm === realmId &&
    cur.personalWormholeUntil &&
    new Date(cur.personalWormholeUntil).getTime() > nowMs
  ) {
    return { allowed: true, source: 'personal' };
  }
  return { allowed: false, source: null };
}
