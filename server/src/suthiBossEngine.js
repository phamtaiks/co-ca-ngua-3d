import crypto from 'node:crypto';
import {
  ARCHER_SERVER_BUFF_MS,
  BOSS_ARMOR_DR_PCT,
  BOSS_BASE_MAX_ARMOR,
  BOSS_BASE_MAX_HP,
  BOSS_BROKEN_DURATION_MS,
  BOSS_BROKEN_MULT,
  BOSS_ENRAGE_TELEGRAPH_MS,
  BOSS_RESPAWN_DURATION_MS,
  calculateSuthiStats,
  getBossMaxHpForLevel,
  getBossNameForLevel,
  MAX_SUTHI_UPGRADE_LEVEL,
  SUTHI_CLASSES,
} from '../../shared/suthiRaid.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { adjustMultiverseCurrencies } from './multiverseEngine.js';

// Fallback lưu RAM khi chưa cấu hình Supabase hoặc chưa chạy phase17_schema.sql
const memSuthiProfiles = new Map();
const dirtyProfileIds = new Set();

// Trạng thái chiến đấu tạm thời trong phiên Raid theo playerId
const raiderCombatMap = new Map();
// Theo dõi socket đang ở trong phòng 'suthi:raid': socketId -> { playerId, displayName }
const activeRaidSockets = new Map();

let bossState = {
  id: 1,
  bossName: 'Ma Vương Dung Nham',
  bossLevel: 1,
  maxHp: BOSS_BASE_MAX_HP,
  currentHp: BOSS_BASE_MAX_HP,
  maxArmor: BOSS_BASE_MAX_ARMOR,
  currentArmor: BOSS_BASE_MAX_ARMOR,
  status: 'active', // 'active' | 'respawning'
  respawnAtMs: null,
  damageLog: {}, // { [playerId]: { name, damage, classId, hits } }
  brokenUntilMs: 0,
  serverBuffUntilMs: 0,
  serverBuffBy: null,
  enrageId: 0,
  enrageTelegraphUntilMs: 0,
  nextEnrageAtMs: 0,
  lastKillReport: null,
  dirty: false,
  loaded: false,
};

let loopTimer = null;
let lastDbFlushMs = 0;

function formatSuthiProfileRow(row) {
  const selectedClass = SUTHI_CLASSES[row?.selected_class] ? row.selected_class : 'cavalry';
  return {
    selectedClass,
    weaponLevel: Math.max(1, Math.min(MAX_SUTHI_UPGRADE_LEVEL, Number(row?.weapon_level) || 1)),
    armorLevel: Math.max(1, Math.min(MAX_SUTHI_UPGRADE_LEVEL, Number(row?.armor_level) || 1)),
    siegeLevel: Math.max(1, Math.min(MAX_SUTHI_UPGRADE_LEVEL, Number(row?.siege_level) || 1)),
    totalBossDamage: Math.max(0, Number(row?.total_boss_damage) || 0),
    bossKills: Math.max(0, Number(row?.boss_kills) || 0),
    claimedMilestones: Array.isArray(row?.claimed_milestones) ? row.claimed_milestones : [],
  };
}

export async function getOrCreateSuthiProfile(playerId) {
  if (!playerId) return formatSuthiProfileRow({});
  if (memSuthiProfiles.has(playerId)) {
    return memSuthiProfiles.get(playerId);
  }
  if (!isSupabaseConfigured || !supabase) {
    const init = formatSuthiProfileRow({});
    memSuthiProfiles.set(playerId, init);
    return init;
  }

  try {
    const { data, error } = await supabase
      .from('suthi_profiles')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle();

    if (!error && data) {
      const formatted = formatSuthiProfileRow(data);
      memSuthiProfiles.set(playerId, formatted);
      return formatted;
    }

    const init = formatSuthiProfileRow({});
    const { data: created } = await supabase
      .from('suthi_profiles')
      .upsert(
        {
          player_id: playerId,
          selected_class: init.selectedClass,
          weapon_level: init.weaponLevel,
          armor_level: init.armorLevel,
          siege_level: init.siegeLevel,
          total_boss_damage: 0,
          boss_kills: 0,
          claimed_milestones: [],
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'player_id' }
      )
      .select('*')
      .single();

    const formatted = created ? formatSuthiProfileRow(created) : init;
    memSuthiProfiles.set(playerId, formatted);
    return formatted;
  } catch {
    const init = formatSuthiProfileRow({});
    memSuthiProfiles.set(playerId, init);
    return init;
  }
}

export async function saveSuthiProfile(playerId, prof) {
  if (!playerId || !prof) return prof;
  memSuthiProfiles.set(playerId, prof);
  dirtyProfileIds.delete(playerId);

  if (!isSupabaseConfigured || !supabase) return prof;
  try {
    await supabase.from('suthi_profiles').upsert(
      {
        player_id: playerId,
        selected_class: prof.selectedClass,
        weapon_level: prof.weaponLevel,
        armor_level: prof.armorLevel,
        siege_level: prof.siegeLevel,
        total_boss_damage: Math.floor(Number(prof.totalBossDamage) || 0),
        boss_kills: Math.floor(Number(prof.bossKills) || 0),
        claimed_milestones: Array.isArray(prof.claimedMilestones) ? prof.claimedMilestones : [],
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
  } catch {}
  return prof;
}

export async function addGoldToPlayer(playerId, amount) {
  const delta = Math.floor(Number(amount) || 0);
  if (!playerId || delta <= 0) return null;
  if (!isSupabaseConfigured || !supabase) return null;

  try {
    const { data: row } = await supabase
      .from('players')
      .select('gold')
      .eq('id', playerId)
      .maybeSingle();
    if (!row) return null;
    const nextGold = Math.max(0, (Number(row.gold) || 0) + delta);
    await supabase.from('players').update({ gold: nextGold }).eq('id', playerId);
    return nextGold;
  } catch {
    return null;
  }
}

// Tọa độ 3D mặc định xếp đội hình bán nguyệt trên sàn tròn R=22 đối diện Boss (0, -10)
const ARENA_3D_RADIUS = 20.6;
const BOSS_3D_X = 0;
const BOSS_3D_Z = -10;
const SEMICIRCLE_3D_SLOTS = [
  { x3d: 0, z3d: 10 },
  { x3d: -7, z3d: 8 },
  { x3d: 7, z3d: 8 },
  { x3d: -12, z3d: 3 },
  { x3d: 12, z3d: 3 },
  { x3d: -4, z3d: 13 },
  { x3d: 4, z3d: 13 },
  { x3d: -11, z3d: 10 },
  { x3d: 11, z3d: 10 },
  { x3d: -8, z3d: 1 },
  { x3d: 8, z3d: 1 },
  { x3d: 0, z3d: 15 },
];

let aoeSeqId = 0;
let nextAoeAtMs = 0;
let activeBossAoe = null; // { aoeId, type, name, telegraphMs, explodeAtMs, circles, ring, safeZones }
let devAoeCycleIdx = 0;

function pickDefaultSlotPos(playerId) {
  let hash = 0;
  const s = String(playerId || 'guest');
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  const used = new Set();
  for (const st of raiderCombatMap.values()) {
    if (typeof st.slotIdx === 'number') used.add(st.slotIdx);
  }
  for (let i = 0; i < SEMICIRCLE_3D_SLOTS.length; i++) {
    if (!used.has(i)) return { ...SEMICIRCLE_3D_SLOTS[i], slotIdx: i };
  }
  const idx = hash % SEMICIRCLE_3D_SLOTS.length;
  return { ...SEMICIRCLE_3D_SLOTS[idx], slotIdx: idx };
}

function clampArena3D(x, z) {
  let nx = Number.isFinite(Number(x)) ? Number(x) : 0;
  let nz = Number.isFinite(Number(z)) ? Number(z) : 10;
  const dist = Math.hypot(nx, nz);
  if (dist > ARENA_3D_RADIUS) {
    const k = ARENA_3D_RADIUS / dist;
    nx *= k;
    nz *= k;
  }
  return { x3d: Number(nx.toFixed(2)), z3d: Number(nz.toFixed(2)) };
}

function getOrCreateRaiderCombat(playerId, displayName = 'Chiến Binh') {
  if (!raiderCombatMap.has(playerId)) {
    const pos = pickDefaultSlotPos(playerId);
    raiderCombatMap.set(playerId, {
      rage: 0,
      hp: 100,
      maxHp: 100,
      lastAttackAtMs: 0,
      stunUntilMs: 0,
      dodgedEnrageId: 0,
      lastPerfectDodgeAoeId: 0,
      lastPerfectDodgeAtMs: 0,
      displayName,
      classId: memSuthiProfiles.get(playerId)?.selectedClass || 'cavalry',
      x: 50,
      y: 78,
      x3d: pos.x3d,
      z3d: pos.z3d,
      rotY: Math.atan2(BOSS_3D_X - pos.x3d, BOSS_3D_Z - pos.z3d),
      animState: 'idle',
      slotIdx: pos.slotIdx,
    });
  }
  const st = raiderCombatMap.get(playerId);
  if (displayName) st.displayName = displayName;
  const cachedProf = memSuthiProfiles.get(playerId);
  if (cachedProf?.selectedClass) st.classId = cachedProf.selectedClass;
  return st;
}

export function setRaiderClassAndBroadcast(io, playerId, classId) {
  const st = raiderCombatMap.get(playerId);
  if (st && SUTHI_CLASSES[classId]) {
    st.classId = classId;
  }
  if (io) {
    io.to('suthi:raid').emit('suthi:players_update', getActiveRaidPlayersList(Date.now()));
  }
}

export function updateRaiderTransform3D(socket, playerId, payload = {}) {
  if (!playerId) return null;
  const st = getOrCreateRaiderCombat(playerId);
  const { x3d, z3d } = clampArena3D(payload.x, payload.z);
  const rotY = Number.isFinite(Number(payload.rotY)) ? Number(Number(payload.rotY).toFixed(2)) : st.rotY;
  const animState = ['idle', 'run', 'dash', 'attack', 'skill', 'stun'].includes(payload.state)
    ? payload.state
    : 'idle';
  st.x3d = x3d;
  st.z3d = z3d;
  st.rotY = rotY;
  st.animState = animState;

  const syncPacket = {
    playerId,
    displayName: st.displayName || 'Chiến Binh',
    classId: memSuthiProfiles.get(playerId)?.selectedClass || st.classId || 'cavalry',
    x: x3d,
    z: z3d,
    rotY,
    state: animState,
    hp: Math.round(st.hp ?? 100),
    rage: Math.floor(st.rage || 0),
    stunRemainingMs: Math.max(0, (st.stunUntilMs || 0) - Date.now()),
  };
  if (socket) {
    socket.to('suthi:raid').emit('suthi:players_sync', syncPacket);
  }
  return syncPacket;
}

export function recordPerfectDodge3D(io, playerId, aoeId) {
  const nowMs = Date.now();
  if (!playerId) return { ok: false, error: 'Thiếu thông tin người chơi.' };
  const st = getOrCreateRaiderCombat(playerId);
  const idNum = Number(aoeId) || 0;
  if (idNum > 0 && st.lastPerfectDodgeAoeId === idNum) {
    return { ok: false, error: 'Đã nhận thưởng né cho đợt này.' };
  }
  if (nowMs - (st.lastPerfectDodgeAtMs || 0) < 2200) {
    return { ok: false, error: 'Đang hồi thưởng né.' };
  }
  st.lastPerfectDodgeAoeId = idNum;
  st.lastPerfectDodgeAtMs = nowMs;
  const prevRage = st.rage || 0;
  st.rage = Math.min(100, prevRage + 30);
  const rageGained = st.rage - prevRage;

  if (io) {
    io.to('suthi:raid').emit('suthi:dodge_event', {
      playerId,
      playerName: st.displayName || 'Chiến Binh',
      classId: st.classId || 'cavalry',
      rageGained: 30,
      timestamp: nowMs,
    });
  }
  return {
    ok: true,
    rage: Math.floor(st.rage),
    rageGained,
    combat: getRaiderCombatSnapshot(playerId, nowMs),
  };
}

export function recordAoeStun3D(io, playerId, aoeId) {
  const nowMs = Date.now();
  if (!playerId) return { ok: false };
  const st = getOrCreateRaiderCombat(playerId);
  const prof = memSuthiProfiles.get(playerId) || formatSuthiProfileRow({});
  const stats = calculateSuthiStats(prof);
  const stunMs = Math.max(1800, Math.min(3000, stats.stunDurationMs - 800));
  st.stunUntilMs = nowMs + stunMs;
  st.hp = Math.max(20, (st.hp || 100) - 35);
  st.animState = 'stun';

  if (io) {
    io.to('suthi:raid').emit('suthi:players_update', getActiveRaidPlayersList(nowMs));
  }
  return {
    ok: true,
    stunMs,
    aoeId,
    combat: getRaiderCombatSnapshot(playerId, nowMs),
  };
}

export function moveRaiderPosition(io, playerId, rawX, rawY) {
  if (!playerId) return null;
  const st = getOrCreateRaiderCombat(playerId);
  const x = Math.max(10, Math.min(90, Number(rawX) || st.x || 50));
  const y = Math.max(58, Math.min(88, Number(rawY) || st.y || 78));
  st.x = Number(x.toFixed(1));
  st.y = Number(y.toFixed(1));
  const list = getActiveRaidPlayersList(Date.now());
  if (io) {
    io.to('suthi:raid').emit('suthi:players_update', list);
  }
  return list;
}

export function getActiveRaidPlayersList(nowMs = Date.now()) {
  const seen = new Set();
  const list = [];
  for (const info of activeRaidSockets.values()) {
    const pid = info.playerId || info.socketId;
    if (seen.has(pid)) continue;
    seen.add(pid);

    const st = getOrCreateRaiderCombat(pid, info.displayName);
    const prof = info.playerId ? memSuthiProfiles.get(info.playerId) : null;
    const classId = SUTHI_CLASSES[prof?.selectedClass || st.classId]
      ? prof?.selectedClass || st.classId
      : 'cavalry';
    const isStunned = (st.stunUntilMs || 0) > nowMs;
    if (!isStunned && st.hp < 100) {
      st.hp = Math.min(100, st.hp + 12);
    }

    const dmgEntry = info.playerId ? bossState.damageLog?.[info.playerId] : null;
    list.push({
      playerId: info.playerId || info.socketId,
      displayName: st.displayName || info.displayName || 'Chiến Binh',
      classId,
      x: st.x3d ?? 0,
      z: st.z3d ?? 10,
      rotY: st.rotY ?? Math.PI,
      state: isStunned ? 'stun' : st.animState || 'idle',
      hp: Math.max(10, Math.min(100, Math.round(st.hp ?? 100))),
      maxHp: 100,
      rage: Math.max(0, Math.min(100, Math.floor(st.rage || 0))),
      stunRemainingMs: Math.max(0, (st.stunUntilMs || 0) - nowMs),
      dodgedCurrentEnrage: bossState.enrageId > 0 && st.dodgedEnrageId === bossState.enrageId,
      damage: Number(dmgEntry?.damage) || 0,
    });
    if (list.length >= 16) break;
  }
  return list;
}

export function getRaiderCombatSnapshot(playerId, nowMs = Date.now()) {
  const st = raiderCombatMap.get(playerId);
  if (!st) {
    return {
      rage: 0,
      stunRemainingMs: 0,
      dodgedCurrentEnrage: false,
      lastAttackAtMs: 0,
    };
  }
  return {
    rage: Math.max(0, Math.min(100, Math.floor(st.rage))),
    stunRemainingMs: Math.max(0, (st.stunUntilMs || 0) - nowMs),
    dodgedCurrentEnrage: bossState.enrageId > 0 && st.dodgedEnrageId === bossState.enrageId,
    lastAttackAtMs: st.lastAttackAtMs || 0,
  };
}

export function getActiveRaiderCount() {
  const uniquePlayers = new Set();
  for (const info of activeRaidSockets.values()) {
    uniquePlayers.add(info.playerId || info.socketId);
  }
  return uniquePlayers.size;
}

export function registerRaiderSocket(socketId, playerId, displayName = 'Chiến Binh') {
  if (!socketId) return;
  activeRaidSockets.set(socketId, {
    socketId,
    playerId: playerId || null,
    displayName: displayName || 'Chiến Binh',
  });
  if (playerId) {
    getOrCreateRaiderCombat(playerId, displayName);
  }
  const nowMs = Date.now();
  if (bossState.status === 'active' && bossState.nextEnrageAtMs === 0) {
    bossState.nextEnrageAtMs = nowMs + crypto.randomInt(22000, 28001);
  }
}

export function unregisterRaiderSocket(socketId) {
  if (!socketId) return false;
  return activeRaidSockets.delete(socketId);
}

export function getTopBossDamageList(limit = 10) {
  const entries = Object.entries(bossState.damageLog || {}).map(([playerId, info]) => ({
    playerId,
    name: info?.name || 'Chiến Binh',
    damage: Math.max(0, Math.floor(Number(info?.damage) || 0)),
    classId: SUTHI_CLASSES[info?.classId] ? info.classId : 'cavalry',
    hits: Math.max(0, Number(info?.hits) || 0),
  }));
  entries.sort((a, b) => b.damage - a.damage);
  return entries.slice(0, limit).map((e, idx) => ({ rank: idx + 1, ...e }));
}

export function getBossPublicState(nowMs = Date.now()) {
  const isBroken = bossState.status === 'active' && bossState.brokenUntilMs > nowMs;
  const isServerBuffed = bossState.status === 'active' && bossState.serverBuffUntilMs > nowMs;
  const isEnraging = bossState.status === 'active' && bossState.enrageTelegraphUntilMs > nowMs;

  return {
    id: bossState.id,
    bossName: bossState.bossName,
    bossLevel: bossState.bossLevel,
    maxHp: bossState.maxHp,
    currentHp: bossState.currentHp,
    maxArmor: bossState.maxArmor,
    currentArmor: isBroken ? 0 : bossState.currentArmor,
    status: bossState.status,
    respawnAt: bossState.respawnAtMs ? new Date(bossState.respawnAtMs).toISOString() : null,
    respawnRemainingMs:
      bossState.status === 'respawning' && bossState.respawnAtMs
        ? Math.max(0, bossState.respawnAtMs - nowMs)
        : 0,
    isBroken,
    brokenRemainingMs: isBroken ? Math.max(0, bossState.brokenUntilMs - nowMs) : 0,
    isServerBuffed,
    serverBuffRemainingMs: isServerBuffed ? Math.max(0, bossState.serverBuffUntilMs - nowMs) : 0,
    serverBuffBy: isServerBuffed ? bossState.serverBuffBy : null,
    enrageId: bossState.enrageId,
    isEnraging,
    enrageRemainingMs: isEnraging ? Math.max(0, bossState.enrageTelegraphUntilMs - nowMs) : 0,
    enrageTotalMs: BOSS_ENRAGE_TELEGRAPH_MS,
    activeRaiders: getActiveRaiderCount(),
    topDamage: getTopBossDamageList(10),
    totalParticipants: Object.keys(bossState.damageLog || {}).length,
    lastKillReport: bossState.lastKillReport,
    serverTimeMs: nowMs,
  };
}

export async function loadWorldBossFromDb() {
  if (bossState.loaded) return bossState;
  bossState.loaded = true;

  if (!isSupabaseConfigured || !supabase) {
    return bossState;
  }

  try {
    const { data, error } = await supabase
      .from('suthi_world_boss')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (!error && data) {
      bossState.bossName = data.boss_name || getBossNameForLevel(data.boss_level || 1);
      bossState.bossLevel = Math.max(1, Number(data.boss_level) || 1);
      bossState.maxHp = Math.max(1000, Number(data.max_hp) || getBossMaxHpForLevel(bossState.bossLevel));
      bossState.currentHp = Math.max(0, Math.min(bossState.maxHp, Number(data.current_hp) || bossState.maxHp));
      bossState.maxArmor = Math.max(20, Number(data.max_armor) || BOSS_BASE_MAX_ARMOR);
      bossState.currentArmor = Math.max(
        0,
        Math.min(bossState.maxArmor, Number(data.current_armor) ?? bossState.maxArmor)
      );
      bossState.status = data.status === 'respawning' ? 'respawning' : 'active';
      bossState.respawnAtMs = data.respawn_at ? new Date(data.respawn_at).getTime() : null;
      bossState.damageLog =
        data.damage_log && typeof data.damage_log === 'object' ? data.damage_log : {};

      // Nếu đang ở trạng thái chết nhưng đã qua giờ hồi sinh thì hồi sinh ngay
      if (bossState.status === 'respawning' && (!bossState.respawnAtMs || Date.now() >= bossState.respawnAtMs)) {
        spawnNextBossLevel(Date.now());
        await persistWorldBossNow();
      }
      return bossState;
    }

    // Chưa có dòng id = 1 → khởi tạo
    await persistWorldBossNow();
  } catch (err) {
    console.warn('[SuthiBoss] Fallback RAM (chưa có bảng suthi_world_boss):', err?.message || err);
  }
  return bossState;
}

export async function persistWorldBossNow() {
  bossState.dirty = false;
  lastDbFlushMs = Date.now();
  if (!isSupabaseConfigured || !supabase) return;

  try {
    await supabase.from('suthi_world_boss').upsert(
      {
        id: 1,
        boss_name: bossState.bossName,
        boss_level: bossState.bossLevel,
        max_hp: Math.floor(bossState.maxHp),
        current_hp: Math.floor(bossState.currentHp),
        max_armor: Math.floor(bossState.maxArmor),
        current_armor: Math.floor(bossState.currentArmor),
        status: bossState.status,
        respawn_at: bossState.respawnAtMs ? new Date(bossState.respawnAtMs).toISOString() : null,
        damage_log: bossState.damageLog || {},
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch {}
}

async function flushDirtyProfiles() {
  if (dirtyProfileIds.size === 0) return;
  const ids = Array.from(dirtyProfileIds);
  for (const pid of ids) {
    const prof = memSuthiProfiles.get(pid);
    if (prof) {
      await saveSuthiProfile(pid, prof);
    } else {
      dirtyProfileIds.delete(pid);
    }
  }
}

function spawnNextBossLevel(nowMs = Date.now()) {
  const nextLv = bossState.bossLevel + 1;
  const nextMaxHp = getBossMaxHpForLevel(nextLv);
  bossState.bossLevel = nextLv;
  bossState.bossName = getBossNameForLevel(nextLv);
  bossState.maxHp = nextMaxHp;
  bossState.currentHp = nextMaxHp;
  bossState.maxArmor = BOSS_BASE_MAX_ARMOR;
  bossState.currentArmor = BOSS_BASE_MAX_ARMOR;
  bossState.status = 'active';
  bossState.respawnAtMs = null;
  bossState.damageLog = {};
  bossState.brokenUntilMs = 0;
  bossState.serverBuffUntilMs = 0;
  bossState.serverBuffBy = null;
  bossState.enrageTelegraphUntilMs = 0;
  bossState.nextEnrageAtMs = nowMs + crypto.randomInt(22000, 28001);
  bossState.dirty = true;
}

function broadcastWorldBossChat(io, content) {
  if (!io || !content) return;
  io.emit('world:message', {
    id: `sys_suthi_${Date.now()}_${crypto.randomInt(100, 999)}`,
    content,
    createdAt: new Date().toISOString(),
    isSystem: true,
    sender: {
      id: null,
      displayName: '🔥 Chiến Báo Hỏa Ngục',
      level: 99,
      cosmetic: {
        icon: '🔥',
        accentHex: '#f97316',
        cssClass: 'frame-supreme',
        frameName: 'Sử Thi Giới',
      },
    },
  });
}

async function handleBossDefeated(io, killerPlayerId, killerName, nowMs) {
  const defeatedName = bossState.bossName;
  const defeatedLevel = bossState.bossLevel;

  bossState.status = 'respawning';
  bossState.currentHp = 0;
  bossState.respawnAtMs = nowMs + BOSS_RESPAWN_DURATION_MS;
  bossState.brokenUntilMs = 0;
  bossState.enrageTelegraphUntilMs = 0;
  bossState.nextEnrageAtMs = 0;
  bossState.dirty = true;

  const ranked = getTopBossDamageList(200);
  const rewardSummaryByPlayer = {};

  for (const entry of ranked) {
    const pid = entry.playerId;
    let lavaSouls = 45 + (defeatedLevel - 1) * 12;
    let gold = 55 + (defeatedLevel - 1) * 15;
    let timeShards = 2;

    if (entry.rank === 1) {
      lavaSouls += 75;
      gold += 100;
      timeShards += 3; // Tổng +5 Mảnh Thời Không
    } else if (entry.rank === 2) {
      lavaSouls += 45;
      gold += 60;
      timeShards += 2; // Tổng +4 Mảnh
    } else if (entry.rank === 3) {
      lavaSouls += 25;
      gold += 35;
      timeShards += 1; // Tổng +3 Mảnh
    }

    const isLastHit = pid === killerPlayerId;
    if (isLastHit) {
      lavaSouls += 30;
      gold += 40;
      timeShards += 1;
    }

    rewardSummaryByPlayer[pid] = {
      rank: entry.rank,
      lavaSouls,
      gold,
      timeShards,
      isLastHit,
    };

    try {
      await adjustMultiverseCurrencies(pid, { lavaSouls, timeShards });
      await addGoldToPlayer(pid, gold);
      const prof = await getOrCreateSuthiProfile(pid);
      prof.bossKills = (Number(prof.bossKills) || 0) + 1;
      await saveSuthiProfile(pid, prof);
    } catch {}
  }

  const top3 = ranked.slice(0, 3);
  bossState.lastKillReport = {
    bossName: defeatedName,
    bossLevel: defeatedLevel,
    killerPlayerId,
    killerName: killerName || 'Chiến Binh',
    top3,
    rewardsByPlayer: rewardSummaryByPlayer,
    killedAt: new Date(nowMs).toISOString(),
  };

  await persistWorldBossNow();

  const top1Text = top3[0]
    ? ` Top 1 Sát Thương: ${top3[0].name} (${top3[0].damage.toLocaleString('vi-VN')} ST)!`
    : '';
  broadcastWorldBossChat(
    io,
    `🔥 ĐẠI THẮNG HỎA NGỤC! ${killerName || 'Chiến Binh'} đã tung đòn kết liễu ${defeatedName} (Lv.${defeatedLevel})!${top1Text} Boss cấp ${defeatedLevel + 1} sẽ hồi sinh sau 25 giây!`
  );

  if (io) {
    io.to('suthi:raid').emit('suthi:boss_defeated', bossState.lastKillReport);
    io.to('suthi:raid').emit('suthi:boss_state', getBossPublicState(nowMs));
  }
}

/**
 * Xử lý hành động của người chơi: 'attack' | 'skill' | 'dodge'
 */
export async function performRaidAction(io, playerId, displayName, actionType) {
  await loadWorldBossFromDb();
  const nowMs = Date.now();

  if (bossState.status !== 'active') {
    const leftSec = Math.max(1, Math.ceil(((bossState.respawnAtMs || nowMs) - nowMs) / 1000));
    return {
      ok: false,
      error: `Boss đã bị hạ gục! Boss Lv.${bossState.bossLevel + 1} sẽ hồi sinh sau ${leftSec}s.`,
      boss: getBossPublicState(nowMs),
    };
  }

  const profile = await getOrCreateSuthiProfile(playerId);
  const stats = calculateSuthiStats(profile);
  const combat = getOrCreateRaiderCombat(playerId, displayName);

  // Kiểm tra đang bị Choáng từ Nộ Hỏa Diệt Thế
  if (combat.stunUntilMs > nowMs) {
    const leftSec = ((combat.stunUntilMs - nowMs) / 1000).toFixed(1);
    return {
      ok: false,
      stunned: true,
      stunRemainingMs: combat.stunUntilMs - nowMs,
      error: `🔥 Bạn đang bị Choáng bởi Nộ Hỏa Diệt Thế (${leftSec}s)!`,
      combat: getRaiderCombatSnapshot(playerId, nowMs),
      boss: getBossPublicState(nowMs),
    };
  }

  // 1. NÉ CHIÊU DIỆN RỘNG (DODGE)
  if (actionType === 'dodge') {
    if (bossState.enrageTelegraphUntilMs <= nowMs) {
      return {
        ok: false,
        error: 'Boss chưa tung Nộ Hỏa Diệt Thế! Hãy chờ cảnh báo đỏ để Né.',
        combat: getRaiderCombatSnapshot(playerId, nowMs),
        boss: getBossPublicState(nowMs),
      };
    }
    if (combat.dodgedEnrageId === bossState.enrageId) {
      return {
        ok: false,
        error: 'Bạn đã né chiêu Nộ Hỏa lần này rồi!',
        combat: getRaiderCombatSnapshot(playerId, nowMs),
        boss: getBossPublicState(nowMs),
      };
    }
    combat.dodgedEnrageId = bossState.enrageId;
    const prevRage = combat.rage;
    combat.rage = Math.min(100, combat.rage + stats.dodgeRageReward);
    const rageGained = combat.rage - prevRage;

    if (io) {
      io.to('suthi:raid').emit('suthi:dodge_event', {
        playerId,
        playerName: displayName || 'Chiến Binh',
        classId: stats.classId,
        rageGained: stats.dodgeRageReward,
        timestamp: nowMs,
      });
      io.to('suthi:raid').emit('suthi:players_update', getActiveRaidPlayersList(nowMs));
    }

    return {
      ok: true,
      action: 'dodge',
      rageGained,
      message: `🛡️ Né chiêu hoàn hảo! Miễn nhiễm Choáng & +${stats.dodgeRageReward} Nộ!`,
      combat: getRaiderCombatSnapshot(playerId, nowMs),
      boss: getBossPublicState(nowMs),
      players: getActiveRaidPlayersList(nowMs),
      profile,
      stats,
    };
  }

  // 2. TẤN CÔNG THƯỜNG / TUYỆT KỸ
  if (actionType !== 'attack' && actionType !== 'skill') {
    return { ok: false, error: 'Hành động không hợp lệ.' };
  }

  const isSkill = actionType === 'skill';
  if (isSkill) {
    if (combat.rage < 100) {
      return {
        ok: false,
        error: `Cần 100 Nộ để tung ${stats.classDef.skillName} (hiện có ${Math.floor(combat.rage)}/100).`,
        combat: getRaiderCombatSnapshot(playerId, nowMs),
      };
    }
    combat.rage = 0;
  } else {
    const elapsed = nowMs - (combat.lastAttackAtMs || 0);
    if (elapsed < stats.cooldownMs - 80) {
      return {
        ok: false,
        cooldownLeftMs: Math.max(0, stats.cooldownMs - elapsed),
        error: 'Đang hồi chiêu tấn công!',
        combat: getRaiderCombatSnapshot(playerId, nowMs),
      };
    }
    combat.lastAttackAtMs = nowMs;
  }

  const isBroken = bossState.brokenUntilMs > nowMs;
  const isServerBuffed = bossState.serverBuffUntilMs > nowMs;

  const variance = 0.94 + Math.random() * 0.12;
  const effectiveCritChance = Math.min(0.9, stats.critChance + (isSkill ? 0.15 : 0));
  const isCrit = Math.random() < effectiveCritChance;

  let rawDamage = stats.baseDamage * variance;
  if (isSkill) {
    rawDamage *= stats.skillMultiplier;
    if (isBroken && stats.classDef.skillBrokenBonus > 0) {
      rawDamage *= 1 + stats.classDef.skillBrokenBonus;
    }
  }
  if (isCrit) {
    rawDamage *= stats.critMultiplier;
  }

  // Áp dụng cơ chế Giáp / Vỡ Giáp
  if (isBroken) {
    rawDamage *= BOSS_BROKEN_MULT;
  } else if (bossState.currentArmor > 0) {
    rawDamage *= 1 - BOSS_ARMOR_DR_PCT;
  }

  // Áp dụng Buff +20% toàn server của Cung Thủ Hỏa Long
  let triggeredServerBuff = false;
  if (isSkill && stats.classDef.serverBuffPct > 0) {
    bossState.serverBuffUntilMs = nowMs + ARCHER_SERVER_BUFF_MS;
    bossState.serverBuffBy = displayName || 'Cung Thủ';
    triggeredServerBuff = true;
    rawDamage *= 1 + stats.classDef.serverBuffPct;
  } else if (isServerBuffed) {
    rawDamage *= 1.2;
  }

  const hpDamage = Math.max(10, Math.round(rawDamage));

  // Sát thương phá giáp
  let armorDamage = 0;
  let justBrokeArmor = false;
  if (!isBroken && bossState.currentArmor > 0) {
    armorDamage = isSkill ? stats.classDef.skillArmorDmg : stats.armorDamage;
    if (isCrit) armorDamage = Math.round(armorDamage * 1.2);
    bossState.currentArmor = Math.max(0, bossState.currentArmor - armorDamage);
    if (bossState.currentArmor === 0) {
      justBrokeArmor = true;
      bossState.brokenUntilMs = nowMs + BOSS_BROKEN_DURATION_MS;
    }
  }

  // Tích Nộ cho đòn đánh thường
  if (!isSkill) {
    combat.rage = Math.min(100, combat.rage + stats.ragePerHit);
  }

  // Trừ HP Boss & ghi nhận sát thương
  const actualDamage = Math.min(bossState.currentHp, hpDamage);
  bossState.currentHp = Math.max(0, bossState.currentHp - hpDamage);
  bossState.dirty = true;

  const existingLog = bossState.damageLog[playerId] || {
    name: displayName || 'Chiến Binh',
    damage: 0,
    classId: stats.classId,
    hits: 0,
  };
  existingLog.name = displayName || existingLog.name;
  existingLog.classId = stats.classId;
  existingLog.damage += hpDamage;
  existingLog.hits += 1;
  bossState.damageLog[playerId] = existingLog;

  profile.totalBossDamage = (Number(profile.totalBossDamage) || 0) + hpDamage;
  memSuthiProfiles.set(playerId, profile);
  dirtyProfileIds.add(playerId);

  const hitEvent = {
    playerId,
    playerName: displayName || 'Chiến Binh',
    classId: stats.classId,
    fromX: combat.x3d ?? 0,
    fromZ: combat.z3d ?? 10,
    actionType,
    skillName: isSkill ? stats.classDef.skillName : null,
    damage: hpDamage,
    actualHpDamage: actualDamage,
    armorDamage,
    isCrit,
    isBrokenHit: isBroken,
    justBrokeArmor,
    triggeredServerBuff,
    bossHp: bossState.currentHp,
    bossMaxHp: bossState.maxHp,
    bossArmor: bossState.brokenUntilMs > nowMs ? 0 : bossState.currentArmor,
    bossMaxArmor: bossState.maxArmor,
    topDamage: getTopBossDamageList(10),
    timestamp: nowMs,
  };

  if (io) {
    io.to('suthi:raid').emit('suthi:hit_event', hitEvent);
    if (justBrokeArmor || triggeredServerBuff) {
      io.to('suthi:raid').emit('suthi:boss_state', getBossPublicState(nowMs));
    }
    io.to('suthi:raid').emit('suthi:players_update', getActiveRaidPlayersList(nowMs));
  }

  let bossDefeated = false;
  if (bossState.currentHp <= 0) {
    bossDefeated = true;
    await handleBossDefeated(io, playerId, displayName, nowMs);
  }

  return {
    ok: true,
    action: actionType,
    hit: hitEvent,
    bossDefeated,
    combat: getRaiderCombatSnapshot(playerId, nowMs),
    boss: getBossPublicState(nowMs),
    profile,
    stats,
  };
}

/**
 * Sinh 1 đợt chiêu thức AoE 3D của Ma Vương Dung Nham (3 dạng: Mưa Thiên Thạch / Sóng Nhiệt / Nộ Hỏa Diệt Thế).
 */
export function spawnBossAoeWave(io, forcedType = null) {
  const nowMs = Date.now();
  const types = ['meteor_rain', 'heat_wave', 'inferno_nova'];
  const type = types.includes(forcedType) ? forcedType : types[crypto.randomInt(0, types.length)];
  aoeSeqId += 1;

  let aoe = null;
  if (type === 'meteor_rain') {
    const count = crypto.randomInt(5, 8);
    const circles = [];
    // Nhắm gần các người chơi đang đứng + thêm vài vòng ngẫu nhiên trên sàn
    const raiders = getActiveRaidPlayersList(nowMs);
    for (let i = 0; i < count; i++) {
      let cx = 0;
      let cz = 4;
      if (i < raiders.length && Math.random() < 0.75) {
        cx = raiders[i].x + (Math.random() - 0.5) * 4.5;
        cz = raiders[i].z + (Math.random() - 0.5) * 4.5;
      } else {
        const ang = Math.random() * Math.PI * 2;
        const r = 4 + Math.random() * 14;
        cx = Math.cos(ang) * r;
        cz = Math.sin(ang) * r;
      }
      const clamped = clampArena3D(cx, cz);
      if (Math.hypot(clamped.x3d - BOSS_3D_X, clamped.z3d - BOSS_3D_Z) < 4.5) {
        clamped.z3d = 2 + Math.random() * 10;
      }
      circles.push({ x: clamped.x3d, z: clamped.z3d, radius: 3.4 });
    }
    aoe = {
      aoeId: aoeSeqId,
      type: 'meteor_rain',
      name: '☄️ Mưa Thiên Thạch',
      telegraphMs: 2200,
      explodeAtMs: nowMs + 2200,
      circles,
      ring: null,
      safeZones: [],
      bossX: BOSS_3D_X,
      bossZ: BOSS_3D_Z,
    };
  } else if (type === 'heat_wave') {
    aoe = {
      aoeId: aoeSeqId,
      type: 'heat_wave',
      name: '🔥 Sóng Nhiệt Quét Vòng',
      telegraphMs: 2500,
      explodeAtMs: nowMs + 2500,
      circles: [],
      ring: { x: BOSS_3D_X, z: BOSS_3D_Z, innerRadius: 3.5, outerRadius: 16.2 },
      safeZones: [],
      bossX: BOSS_3D_X,
      bossZ: BOSS_3D_Z,
    };
  } else {
    // Nộ Hỏa Diệt Thế: 2–3 vùng an toàn màu xanh ngọc
    const safeCount = crypto.randomInt(2, 4);
    const safeZones = [];
    for (let i = 0; i < safeCount; i++) {
      const ang = (Math.PI * (0.15 + (0.7 * i) / Math.max(1, safeCount - 1))) + (Math.random() - 0.5) * 0.25;
      const r = 9 + Math.random() * 6.5;
      const clamped = clampArena3D(Math.cos(ang) * r, Math.sin(ang) * r + 1.5);
      safeZones.push({ x: clamped.x3d, z: clamped.z3d, radius: 3.7 });
    }
    aoe = {
      aoeId: aoeSeqId,
      type: 'inferno_nova',
      name: '🌋 Nộ Hỏa Diệt Thế (Vào Vùng Xanh!)',
      telegraphMs: 3500,
      explodeAtMs: nowMs + 3500,
      circles: [],
      ring: null,
      safeZones,
      bossX: BOSS_3D_X,
      bossZ: BOSS_3D_Z,
    };
  }

  activeBossAoe = aoe;
  nextAoeAtMs = aoe.explodeAtMs + crypto.randomInt(8000, 12001);

  if (io) {
    io.to('suthi:raid').emit('suthi:boss_aoe', aoe);
  }
  return aoe;
}

/**
 * Dev helper (?dev=1): Gọi ngay 1 đợt AoE 3D (xoay vòng Mưa Thiên Thạch -> Sóng Nhiệt -> Nộ Hỏa Diệt Thế).
 */
export async function devTriggerBossEnrage(io) {
  await loadWorldBossFromDb();
  if (bossState.status !== 'active') {
    return { ok: false, error: 'Boss đang hồi sinh.' };
  }
  const cycle = ['meteor_rain', 'heat_wave', 'inferno_nova'];
  const picked = cycle[devAoeCycleIdx % cycle.length];
  devAoeCycleIdx += 1;
  const aoe = spawnBossAoeWave(io, picked);
  return {
    ok: true,
    aoe,
    boss: getBossPublicState(Date.now()),
    message: `☄️ [DEV] Boss vừa kích hoạt ${aoe.name}!`,
  };
}

/**
 * Vòng lặp 1 giây quản lý World Boss: Hồi sinh, Vỡ giáp, Buff, lịch AoE 3D mỗi 8–12s & đồng bộ DB mỗi 5s.
 */
export function startSuthiBossLoop(io) {
  loadWorldBossFromDb().catch(() => {});

  if (loopTimer) clearInterval(loopTimer);
  loopTimer = setInterval(async () => {
    const nowMs = Date.now();
    let shouldBroadcast = false;

    // 1. Kiểm tra hồi sinh Boss cấp mới
    if (bossState.status === 'respawning' && bossState.respawnAtMs && nowMs >= bossState.respawnAtMs) {
      spawnNextBossLevel(nowMs);
      activeBossAoe = null;
      nextAoeAtMs = nowMs + crypto.randomInt(7000, 10001);
      await persistWorldBossNow();
      shouldBroadcast = true;
      broadcastWorldBossChat(
        io,
        `🌋 ${bossState.bossName} (Lv.${bossState.bossLevel} — ${bossState.maxHp.toLocaleString('vi-VN')} HP) vừa trỗi dậy tại Sử Thi Giới! Hãy hợp lực công thành!`
      );
    }

    // 2. Khi Boss đang hoạt động
    if (bossState.status === 'active') {
      if (bossState.brokenUntilMs > 0 && nowMs >= bossState.brokenUntilMs) {
        bossState.brokenUntilMs = 0;
        bossState.currentArmor = bossState.maxArmor;
        bossState.dirty = true;
        shouldBroadcast = true;
      }

      if (bossState.serverBuffUntilMs > 0 && nowMs >= bossState.serverBuffUntilMs) {
        bossState.serverBuffUntilMs = 0;
        bossState.serverBuffBy = null;
        shouldBroadcast = true;
      }

      // Dọn AoE đã nổ
      if (activeBossAoe && nowMs >= activeBossAoe.explodeAtMs + 600) {
        activeBossAoe = null;
      }

      // Sinh lịch chiêu AoE 3D mỗi 8–12 giây khi có người chơi trên sân & Boss không đang bị Vỡ Giáp
      const isBroken = bossState.brokenUntilMs > nowMs;
      if (!activeBossAoe && !isBroken && getActiveRaiderCount() > 0) {
        if (nextAoeAtMs === 0) {
          nextAoeAtMs = nowMs + crypto.randomInt(6000, 9500);
        } else if (nowMs >= nextAoeAtMs) {
          spawnBossAoeWave(io);
        }
      }
    }

    // 3. Phát trạng thái cập nhật khi có thay đổi
    if (io && shouldBroadcast) {
      io.to('suthi:raid').emit('suthi:boss_state', getBossPublicState(nowMs));
    }

    // 4. Lưu DB định kỳ mỗi 5 giây khi có thay đổi
    if (nowMs - lastDbFlushMs >= 5000) {
      if (bossState.dirty) {
        await persistWorldBossNow();
      }
      if (dirtyProfileIds.size > 0) {
        await flushDirtyProfiles();
      }
      lastDbFlushMs = nowMs;
    }
  }, 1000);
}

export function stopSuthiBossLoop() {
  if (loopTimer) {
    clearInterval(loopTimer);
    loopTimer = null;
  }
}

export function getMemSuthiProfilesForLeaderboard() {
  return memSuthiProfiles;
}
