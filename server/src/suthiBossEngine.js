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
import { BOSS_CLASSES } from '../../shared/bossClasses.js';
import { computeBossCharacterStats } from '../../shared/bossItems.js';
import {
  buildRpgClientBundle,
  getMemBossRpgProfiles,
  getOrCreateBossRpgProfile,
  grantBossKillLoot,
  saveBossRpgProfile,
} from './bossRpgEngine.js';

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
  bossDefDebuffUntilMs: 0, // Giảm 20% thủ Boss 6s từ Hỏa Long Toàn Phong (Lancer)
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
      skill1CooldownUntilMs: 0,
      berserkerAspdUntilMs: 0,
      knightShieldUntilMs: 0,
      hitCounter: 0,
      assassinStacks: 0,
      comboCount: 0,
      lastHitAtMs: 0,
      stunUntilMs: 0,
      dodgedEnrageId: 0,
      lastPerfectDodgeAoeId: 0,
      lastPerfectDodgeAtMs: 0,
      // 5 Bộ Set & 30 Nội Tại SSR combat tracking
      burnStacks: 0,
      burnUntilMs: 0,
      set1MeteorCdUntilMs: 0,
      thunderDomainUntilMs: 0,
      set3BreakBuffUntilMs: 0,
      immortalSwordsUntilMs: 0,
      goldenBellCdUntilMs: 0,
      stunImmuneCdUntilMs: 0,
      dodgeNextSuperCrit: false,
      armorShredStacks: 0,
      critChainStacks: 0,
      startedBossId: 0,
      displayName,
      classId:
        getMemBossRpgProfiles().get(playerId)?.classId ||
        memSuthiProfiles.get(playerId)?.selectedClass ||
        'knight',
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
  const rpgProf = getMemBossRpgProfiles().get(playerId);
  if (rpgProf?.classId && BOSS_CLASSES[rpgProf.classId]) {
    st.classId = rpgProf.classId;
  }
  return st;
}

export function setRaiderClassAndBroadcast(io, playerId, classId) {
  const st = raiderCombatMap.get(playerId);
  if (st && (BOSS_CLASSES[classId] || SUTHI_CLASSES[classId])) {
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

  // Kiểm tra Giày SSR (+20 Nộ + đòn kế +250% ST Bạo!) & Giáp Lôi SSR
  const rpgProf = getMemBossRpgProfiles().get(playerId);
  const rpgStats = rpgProf ? computeBossCharacterStats(rpgProf) : null;
  let extraDodgeRage = 0;
  let bootsSuperCrit = false;
  let bootsCdrMs = 0;
  let reflectDmg = 0;
  for (const sp of rpgStats?.ssrPassives || []) {
    if (sp.dodgeExtraRage) extraDodgeRage = Math.max(extraDodgeRage, sp.dodgeExtraRage);
    if (sp.dodgeNextCritDmg) bootsSuperCrit = true;
    if (sp.dodgeCdrMs) bootsCdrMs = Math.max(bootsCdrMs, sp.dodgeCdrMs);
    if (sp.procId === 'ssr_thunder_reflect' && rpgStats?.atk) {
      reflectDmg = Math.round(rpgStats.atk * (sp.reflectAtkPct || 1.8));
    }
  }

  const prevRage = st.rage || 0;
  const totalAddRage = 30 + extraDodgeRage;
  st.rage = Math.min(100, prevRage + totalAddRage);
  const rageGained = st.rage - prevRage;
  if (bootsSuperCrit) {
    st.dodgeNextSuperCrit = true;
  }
  if (bootsCdrMs > 0 && st.skill1CooldownUntilMs > nowMs) {
    st.skill1CooldownUntilMs = Math.max(nowMs, st.skill1CooldownUntilMs - bootsCdrMs);
  }
  if (reflectDmg > 0 && bossState.status === 'active' && bossState.currentHp > 0) {
    bossState.currentHp = Math.max(1, bossState.currentHp - reflectDmg);
    bossState.dirty = true;
  }

  if (io) {
    io.to('suthi:raid').emit('suthi:dodge_event', {
      playerId,
      playerName: st.displayName || 'Chiến Binh',
      classId: st.classId || 'knight',
      rageGained: totalAddRage,
      bootsSuperCrit,
      reflectDmg,
      timestamp: nowMs,
    });
  }
  return {
    ok: true,
    rage: Math.floor(st.rage),
    rageGained,
    bootsSuperCrit,
    reflectDmg,
    combat: getRaiderCombatSnapshot(playerId, nowMs),
  };
}

export function recordAoeStun3D(io, playerId, aoeId) {
  const nowMs = Date.now();
  if (!playerId) return { ok: false };
  const st = getOrCreateRaiderCombat(playerId);
  const rpgProf = getMemBossRpgProfiles().get(playerId);
  const rpgStats = rpgProf ? computeBossCharacterStats(rpgProf) : null;
  const ssrPassives = rpgStats?.ssrPassives || [];

  // 1. Kiểm tra Đông Hoàng Kim Chung (artifact_SSR_5): CHẶN 1 lần AoE Boss (hồi 15s) & phản 220% Công!
  const goldenBell = ssrPassives.find((sp) => sp.procId === 'ssr_golden_bell');
  if (goldenBell && (st.goldenBellCdUntilMs || 0) <= nowMs) {
    st.goldenBellCdUntilMs = nowMs + (goldenBell.bellCdMs || 15000);
    const reflectDmg = Math.round((rpgStats?.atk || 600) * (goldenBell.reflectAtkPct || 2.2));
    if (bossState.status === 'active' && bossState.currentHp > 0) {
      bossState.currentHp = Math.max(1, bossState.currentHp - reflectDmg);
      bossState.dirty = true;
    }
    if (io) {
      io.to('suthi:raid').emit('suthi:hit_event', {
        playerId,
        playerName: st.displayName || 'Chiến Binh',
        classId: st.classId || 'knight',
        auraTier: rpgStats?.auraTier || 'SSR',
        actionType: 'proc',
        skillName: 'Đông Hoàng Kim Chung',
        hitCount: 1,
        damage: reflectDmg,
        actualHpDamage: reflectDmg,
        armorDamage: 0,
        isCrit: true,
        isSuperCrit: false,
        procsTriggered: [
          {
            procId: 'ssr_golden_bell',
            label: `🔔 ĐÔNG HOÀNG KIM CHUNG CHẶN AOE! PHẢN -${reflectDmg.toLocaleString('vi-VN')}`,
            bonusDmg: reflectDmg,
          },
        ],
        bossHp: bossState.currentHp,
        bossMaxHp: bossState.maxHp,
        bossArmor: bossState.brokenUntilMs > nowMs ? 0 : bossState.currentArmor,
        bossMaxArmor: bossState.maxArmor,
        topDamage: getTopBossDamageList(10),
        timestamp: nowMs,
      });
    }
    return {
      ok: true,
      blockedByBell: true,
      reflectDmg,
      stunMs: 0,
      aoeId,
      combat: getRaiderCombatSnapshot(playerId, nowMs),
    };
  }

  // 2. Kiểm tra Giáp Ảo Ảnh / Né Tránh tự động & Mũ SSR Miễn Choáng
  const autoDodgeChance = Math.min(0.45, (rpgStats?.dodgeRate || 0) / 100);
  if (autoDodgeChance > 0 && Math.random() < autoDodgeChance) {
    return {
      ok: true,
      autoDodged: true,
      stunMs: 0,
      aoeId,
      combat: getRaiderCombatSnapshot(playerId, nowMs),
    };
  }

  let stunResist = 0;
  for (const sp of ssrPassives) {
    if (sp.stunImmuneCdMs && (st.stunImmuneCdUntilMs || 0) <= nowMs) {
      st.stunImmuneCdUntilMs = nowMs + sp.stunImmuneCdMs;
      return {
        ok: true,
        immuneStun: true,
        stunMs: 0,
        aoeId,
        combat: getRaiderCombatSnapshot(playerId, nowMs),
      };
    }
    if (sp.stunResistPct) stunResist = Math.max(stunResist, sp.stunResistPct);
  }

  const prof = memSuthiProfiles.get(playerId) || formatSuthiProfileRow({});
  const stats = calculateSuthiStats(prof);
  const rawStunMs = Math.max(1800, Math.min(3000, stats.stunDurationMs - 800));
  const stunMs = Math.max(800, Math.round(rawStunMs * (1 - stunResist)));
  const drFactor = 1 - Math.min(0.6, (rpgStats?.dmgReduction || 0) / 100);
  st.stunUntilMs = nowMs + stunMs;
  st.hp = Math.max(20, Math.round((st.hp || 100) - 35 * drFactor));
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
    const rpgProf = info.playerId ? getMemBossRpgProfiles().get(info.playerId) : null;
    const classId = BOSS_CLASSES[rpgProf?.classId]
      ? rpgProf.classId
      : BOSS_CLASSES[st.classId]
      ? st.classId
      : 'knight';
    const rpgStats = rpgProf ? computeBossCharacterStats(rpgProf) : null;
    const eq = rpgProf?.equipped || {};
    const wep = eq.weapon || null;
    const arm = eq.armor || null;
    const art = eq.artifact || null;
    const srCnt = rpgStats?.srCount || 0;
    const ssrCnt = rpgStats?.ssrCount || 0;
    const runeTier = ssrCnt >= 6 ? 3 : ssrCnt >= 1 || srCnt >= 3 ? 2 : srCnt >= 1 ? 1 : 0;
    const backTier =
      ssrCnt >= 6 ? 3 : arm?.rarity === 'SSR' || ssrCnt >= 2 ? 2 : arm?.rarity === 'SR' || srCnt + ssrCnt >= 3 ? 1 : 0;
    const orbitArtifact =
      art && (art.rarity === 'R' || art.rarity === 'SR' || art.rarity === 'SSR')
        ? { icon: art.icon, rarity: art.rarity, enhanceLevel: art.enhanceLevel || 0 }
        : null;
    const isStunned = (st.stunUntilMs || 0) > nowMs;
    if (!isStunned && st.hp < 100) {
      st.hp = Math.min(100, st.hp + 12);
    }

    const dmgEntry = info.playerId ? bossState.damageLog?.[info.playerId] : null;
    list.push({
      playerId: info.playerId || info.socketId,
      displayName: st.displayName || info.displayName || 'Chiến Binh',
      classId,
      level: rpgProf?.level || 1,
      auraTier: rpgStats?.auraTier || 'NONE',
      visualLoadout: {
        runeTier,
        backTier,
        weaponRarity: wep?.rarity || null,
        weaponEnhance: wep?.enhanceLevel || 0,
        orbitArtifact,
      },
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
      skill1CooldownRemainingMs: 0,
      berserkerAspdRemainingMs: 0,
      knightShieldRemainingMs: 0,
      assassinStacks: 0,
      comboCount: 0,
      dodgedCurrentEnrage: false,
      lastAttackAtMs: 0,
    };
  }
  return {
    rage: Math.max(0, Math.min(100, Math.floor(st.rage))),
    stunRemainingMs: Math.max(0, (st.stunUntilMs || 0) - nowMs),
    skill1CooldownRemainingMs: Math.max(0, (st.skill1CooldownUntilMs || 0) - nowMs),
    berserkerAspdRemainingMs: Math.max(0, (st.berserkerAspdUntilMs || 0) - nowMs),
    knightShieldRemainingMs: Math.max(0, (st.knightShieldUntilMs || 0) - nowMs),
    assassinStacks: st.assassinStacks || 0,
    comboCount: nowMs - (st.lastHitAtMs || 0) < 5000 ? st.comboCount || 0 : 0,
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
    classId: BOSS_CLASSES[info?.classId] ? info.classId : 'knight',
    hits: Math.max(0, Number(info?.hits) || 0),
  }));
  entries.sort((a, b) => b.damage - a.damage);
  return entries.slice(0, limit).map((e, idx) => ({ rank: idx + 1, ...e }));
}

export function getBossPublicState(nowMs = Date.now()) {
  const isBroken = bossState.status === 'active' && bossState.brokenUntilMs > nowMs;
  const isServerBuffed = bossState.status === 'active' && bossState.serverBuffUntilMs > nowMs;
  const isDefDebuffed = bossState.status === 'active' && bossState.bossDefDebuffUntilMs > nowMs;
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
    isDefDebuffed,
    defDebuffRemainingMs: isDefDebuffed ? Math.max(0, bossState.bossDefDebuffUntilMs - nowMs) : 0,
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
  bossState.bossDefDebuffUntilMs = 0;
  bossState.enrageTelegraphUntilMs = 0;
  bossState.nextEnrageAtMs = 0;
  bossState.dirty = true;

  const ranked = getTopBossDamageList(200);
  // Nếu test kill Boss chưa có damageLog, vẫn đưa người kết liễu vào danh sách nhận loot
  if (killerPlayerId && !ranked.some((r) => r.playerId === killerPlayerId)) {
    ranked.unshift({
      rank: 1,
      playerId: killerPlayerId,
      name: killerName || 'Chiến Binh',
      damage: 1000,
      classId: getMemBossRpgProfiles().get(killerPlayerId)?.classId || 'knight',
    });
  }

  const rewardSummaryByPlayer = {};

  for (const entry of ranked) {
    const pid = entry.playerId;
    const isLastHit = pid === killerPlayerId;
    try {
      const loot = await grantBossKillLoot(pid, {
        rank: entry.rank,
        bossLevel: defeatedLevel,
        isLastHit,
        damageDealt: 0, // totalBossDamage đã cộng từng đòn
      });
      rewardSummaryByPlayer[pid] = loot;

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
    ? ` Top 1 DPS: ${top3[0].name} (${top3[0].damage.toLocaleString('vi-VN')} ST)!`
    : '';
  broadcastWorldBossChat(
    io,
    `🔥 ĐẠI THẮNG BOSS THẾ GIỚI! ${killerName || 'Chiến Binh'} đã hạ gục ${defeatedName} (Lv.${defeatedLevel})!${top1Text} Boss cấp ${defeatedLevel + 1} sẽ hồi sinh sau 25 giây!`
  );

  if (io) {
    io.to('suthi:raid').emit('suthi:boss_defeated', bossState.lastKillReport);
    io.to('suthi:raid').emit('suthi:boss_state', getBossPublicState(nowMs));
  }
}

/**
 * Xử lý hành động chiến đấu 6-Class RPG 2.5D:
 * 'basic' (hoặc 'attack') | 'skill1' | 'ulti' (hoặc 'skill') | 'dodge'
 */
export async function performRaidAction(io, playerId, displayName, rawActionType) {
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

  const rpgProf = await getOrCreateBossRpgProfile(playerId);
  if (!rpgProf.classId || !BOSS_CLASSES[rpgProf.classId]) {
    return {
      ok: false,
      needClassSelection: true,
      error: 'Hãy chọn 1 trong 6 Class trước khi vào đánh Boss!',
      boss: getBossPublicState(nowMs),
    };
  }

  const cls = BOSS_CLASSES[rpgProf.classId];
  const rpgStats = computeBossCharacterStats(rpgProf);
  const profile = await getOrCreateSuthiProfile(playerId);
  const combat = getOrCreateRaiderCombat(playerId, displayName);
  combat.classId = cls.id;

  // Chuẩn hóa actionType tương thích cũ/mới
  const actionType =
    rawActionType === 'attack'
      ? 'basic'
      : rawActionType === 'skill'
      ? 'ulti'
      : rawActionType;

  if (combat.stunUntilMs > nowMs) {
    const leftSec = ((combat.stunUntilMs - nowMs) / 1000).toFixed(1);
    return {
      ok: false,
      stunned: true,
      stunRemainingMs: combat.stunUntilMs - nowMs,
      error: `⚡ Bạn đang bị Choáng (${leftSec}s)!`,
      combat: getRaiderCombatSnapshot(playerId, nowMs),
      boss: getBossPublicState(nowMs),
    };
  }

  if (actionType !== 'basic' && actionType !== 'skill1' && actionType !== 'ulti') {
    return { ok: false, error: 'Hành động không hợp lệ.' };
  }

  // Kiểm tra 5 Bộ Trang Bị (Set 2/4/6) & 30 Nội Tại Thần Binh SSR
  const setProcs = new Set(rpgStats.activeSetProcs || []);
  const ssrPassives = rpgStats.ssrPassives || [];
  const procsTriggered = [];

  // Khởi đầu trận với 50% Nộ nếu mang Pháp Bảo Lôi Đỉnh (artifact_SSR_2)
  const startRagePassive = ssrPassives.find((sp) => sp.startRage);
  if (startRagePassive && combat.startedBossId !== bossState.bossLevel) {
    combat.startedBossId = bossState.bossLevel;
    combat.rage = Math.max(combat.rage || 0, startRagePassive.startRage);
  }

  let ssrArmorBreakPct = (rpgStats.armorBreakPct || 0) / 100;
  let ssrUltiBonusPct = (rpgStats.ultiDmgPct || 0) / 100;
  let ssrAtkBonusPct = 0;
  let ssrAllDmgBonusPct = 0;
  let ssrSuperCritChance = 0;
  let ssrSuperCritMult = 1.6;
  let ssrRageOnCrit = 0;
  let ssrSkill1ExtraRage = 0;
  for (const sp of ssrPassives) {
    if (sp.armorBreakBonusPct) ssrArmorBreakPct += sp.armorBreakBonusPct;
    if (sp.ultiBonusPct) ssrUltiBonusPct += sp.ultiBonusPct;
    if (sp.atkBonusPct) ssrAtkBonusPct += sp.atkBonusPct;
    if (sp.allDmgBonusPct) ssrAllDmgBonusPct += sp.allDmgBonusPct;
    if (sp.extraSkill1Rage) ssrSkill1ExtraRage += sp.extraSkill1Rage;
    if (sp.rageOnCrit) ssrRageOnCrit += sp.rageOnCrit;
    if (sp.superCritChance && sp.superCritChance > ssrSuperCritChance) {
      ssrSuperCritChance = sp.superCritChance;
      ssrSuperCritMult = sp.superCritMult || 1.6;
    }
  }

  const skLv = rpgProf.skillLevels || { basic: 1, skill1: 1, passive: 1, ulti: 1 };
  const isSkill1 = actionType === 'skill1';
  const isUlti = actionType === 'ulti';

  // Kiểm tra hồi chiêu / Nộ (áp dụng Giảm Hồi Chiêu CDR & Lôi Vực Bộ 2 6 món)
  if (isUlti) {
    if (combat.rage < 100) {
      return {
        ok: false,
        error: `Cần 100 Nộ để tung ${cls.skills.ulti.name} (hiện có ${Math.floor(combat.rage)}/100).`,
        combat: getRaiderCombatSnapshot(playerId, nowMs),
      };
    }
    combat.rage = 0;
    // Bộ 5 (6 món): Sau Ulti hoàn ngay 25% Nộ + triệu hồi 3 Kiếm Tiên Hộ Thân 10s!
    if (setProcs.has('set5_immortal_swords')) {
      combat.rage = 25;
      combat.immortalSwordsUntilMs = nowMs + 10000;
      procsTriggered.push({
        procId: 'set5_immortal_swords',
        label: '🗡️ 3 KIẾM TIÊN HỘ THÂN (10s) +25 NỘ!',
      });
    }
    // Bộ 2 (6 món): Mở Lôi Vực 6s (+35% ASPD + sét liên tục)
    if (setProcs.has('set2_thunder_domain')) {
      combat.thunderDomainUntilMs = nowMs + 6000;
      procsTriggered.push({ procId: 'set2_thunder_domain', label: '⚡ LÔI VỰC CỬU TIÊU (6s)!' });
    }
  } else if (isSkill1) {
    if ((combat.skill1CooldownUntilMs || 0) > nowMs) {
      const left = ((combat.skill1CooldownUntilMs - nowMs) / 1000).toFixed(1);
      return {
        ok: false,
        cooldownLeftMs: combat.skill1CooldownUntilMs - nowMs,
        error: `${cls.skills.skill1.name} đang hồi chiêu (${left}s)!`,
        combat: getRaiderCombatSnapshot(playerId, nowMs),
      };
    }
    const baseCd = cls.skills.skill1.cooldownMs || 6500;
    const cdrRatio = Math.min(0.55, (rpgStats.cdr || 0) / 100);
    const effectiveCd = Math.max(2200, Math.round(baseCd * (1 - cdrRatio)));
    combat.skill1CooldownUntilMs = nowMs + effectiveCd;

    if (setProcs.has('set2_thunder_domain')) {
      combat.thunderDomainUntilMs = nowMs + 6000;
      procsTriggered.push({ procId: 'set2_thunder_domain', label: '⚡ LÔI VỰC CỬU TIÊU (6s)!' });
    }
  } else {
    let effAspd = rpgStats.aspd;
    if (cls.id === 'berserker' && (combat.berserkerAspdUntilMs || 0) > nowMs) {
      effAspd *= 1.4;
    }
    if (cls.id === 'assassin' && combat.assassinStacks > 0) {
      effAspd *= 1 + combat.assassinStacks * 0.05;
    }
    if ((combat.thunderDomainUntilMs || 0) > nowMs) {
      effAspd *= 1.35; // Lôi Vực Bộ 2 (6 món): +35% Tốc Đánh!
    }
    const basicCdMs = Math.max(280, Math.round(1000 / Math.max(0.7, effAspd)));
    const elapsed = nowMs - (combat.lastAttackAtMs || 0);
    if (elapsed < basicCdMs - 70) {
      return {
        ok: false,
        cooldownLeftMs: Math.max(0, basicCdMs - elapsed),
        error: 'Đang hồi đòn đánh!',
        combat: getRaiderCombatSnapshot(playerId, nowMs),
      };
    }
    combat.lastAttackAtMs = nowMs;
  }

  // Cập nhật Combo & đòn tích lũy nội tại
  if (nowMs - (combat.lastHitAtMs || 0) > 5000) {
    combat.comboCount = 0;
    combat.assassinStacks = 0;
    combat.critChainStacks = 0;
  }
  combat.lastHitAtMs = nowMs;
  combat.hitCounter = (combat.hitCounter || 0) + 1;
  combat.comboCount = (combat.comboCount || 0) + (isUlti ? 5 : isSkill1 ? 2 : 1);

  if (cls.id === 'assassin') {
    combat.assassinStacks = Math.min(5, (combat.assassinStacks || 0) + 1);
  }

  // Hiệu ứng đặc biệt của Chiêu 1 theo từng Class
  let triggeredServerBuff = false;
  let triggeredDefDebuff = false;
  if (isSkill1) {
    if (cls.id === 'knight') {
      combat.knightShieldUntilMs = nowMs + (cls.skills.skill1.grantsShieldMs || 4500);
    } else if (cls.id === 'lancer') {
      bossState.bossDefDebuffUntilMs = nowMs + (cls.skills.skill1.debuffDurationMs || 6000);
      triggeredDefDebuff = true;
    } else if (cls.id === 'berserker') {
      combat.berserkerAspdUntilMs = nowMs + (cls.skills.skill1.buffDurationMs || 6000);
    }
  }

  // Tính hệ số kỹ năng + nội tại Class
  const passiveLv = skLv.passive || 1;
  const skillDef = isUlti ? cls.skills.ulti : isSkill1 ? cls.skills.skill1 : cls.skills.basic;
  const skillLv = isUlti ? skLv.ulti : isSkill1 ? skLv.skill1 : skLv.basic;
  let skillMult = skillDef.baseMult + (skillLv - 1) * (skillDef.perLevelMult || 0.08);
  if (isUlti && ssrUltiBonusPct > 0) {
    skillMult *= 1 + ssrUltiBonusPct;
  }

  // Nội tại 6 Class + Giày SSR Né Hoàn Hảo (+250% ST Bạo!)
  let guaranteedCrit = Boolean(skillDef.guaranteedCrit);
  let passiveBonusMult = 1.0 + (rpgStats.bossDmgPct || 0) / 100 + ssrAllDmgBonusPct;
  let extraCritDmgPct = 0;
  let passiveTriggerNote = null;

  if (combat.dodgeNextSuperCrit) {
    combat.dodgeNextSuperCrit = false;
    guaranteedCrit = true;
    extraCritDmgPct += 250;
    procsTriggered.push({ procId: 'ssr_dodge_super_crit', label: '🥾 THẦN HÀI PHẢN KÍCH +250% ST BẠO!' });
  }

  if (cls.id === 'archer' && combat.hitCounter % 5 === 0) {
    guaranteedCrit = true;
    passiveBonusMult += 0.55 + (passiveLv - 1) * 0.12;
    passiveTriggerNote = '⚡ Tích Điện Bão Tố!';
  } else if (cls.id === 'assassin' && combat.assassinStacks > 0) {
    extraCritDmgPct += combat.assassinStacks * (8 + (passiveLv - 1) * 2);
  } else if (cls.id === 'swordmage') {
    const swords = Math.min(4, Math.max(1, combat.hitCounter));
    passiveBonusMult += swords * (0.09 + (passiveLv - 1) * 0.02);
  } else if (cls.id === 'berserker') {
    const maxPct = 0.5 + (passiveLv - 1) * 0.06;
    const ramp = Math.min(maxPct, combat.comboCount * 0.025);
    passiveBonusMult += ramp;
  }

  const isBroken = bossState.brokenUntilMs > nowMs;
  const isServerBuffed = bossState.serverBuffUntilMs > nowMs;
  const isDefDebuffed = bossState.bossDefDebuffUntilMs > nowMs;

  if (cls.id === 'lancer' && isBroken) {
    passiveBonusMult += 0.35 + (passiveLv - 1) * 0.06;
  }
  // Bộ 3 (6 món) buff +30% ST trong 8s sau Vỡ Giáp
  if ((combat.set3BreakBuffUntilMs || 0) > nowMs) {
    passiveBonusMult += 0.3;
  }
  // Bộ 4 (6 món) Boss dưới 40% HP: +30% Sát Thương Kết Liễu!
  if (setProcs.has('set4_execute') && bossState.maxHp > 0 && bossState.currentHp / bossState.maxHp < 0.4) {
    passiveBonusMult += 0.3;
  }

  // Nội tại Nhẫn SSR (Combo Scale / High HP / Crit Chain) & Thương SSR (Armor Shred stacks)
  for (const sp of ssrPassives) {
    if (sp.comboScalePct) {
      passiveBonusMult += Math.min(0.36, Math.floor(combat.comboCount / 5) * sp.comboScalePct);
    }
    if (sp.highHpDmgPct && (combat.hp || 100) >= 60) {
      passiveBonusMult += sp.highHpDmgPct;
    }
    if (sp.critChainBonus && combat.critChainStacks > 0) {
      extraCritDmgPct += Math.min(60, combat.critChainStacks * sp.critChainBonus);
    }
    if (sp.shredPerStack) {
      combat.armorShredStacks = Math.min(5, (combat.armorShredStacks || 0) + 1);
      passiveBonusMult += combat.armorShredStacks * sp.shredPerStack;
    }
  }

  const effAtk = rpgStats.atk * (1 + ssrAtkBonusPct);
  const variance = 0.94 + Math.random() * 0.12;
  const effCritChance = guaranteedCrit
    ? 1.0
    : Math.min(0.96, rpgStats.critRate / 100 + (isUlti ? 0.15 : 0));
  const isCrit = Math.random() < effCritChance;

  let isSuperCrit = false;
  let rawDamage = effAtk * skillMult * passiveBonusMult * variance;
  if (isCrit) {
    combat.critChainStacks = Math.min(5, (combat.critChainStacks || 0) + 1);
    rawDamage *= (rpgStats.critDmg + extraCritDmgPct) / 100;
    if (ssrSuperCritChance > 0 && Math.random() < ssrSuperCritChance) {
      isSuperCrit = true;
      rawDamage *= ssrSuperCritMult;
      procsTriggered.push({ procId: 'ssr_super_crit', label: '💥 SIÊU BẠO KÍCH!' });
    }
    if (ssrRageOnCrit > 0 && !isUlti) {
      combat.rage = Math.min(100, (combat.rage || 0) + ssrRageOnCrit);
    }
  }

  // Áp dụng Giáp / Xuyên Giáp / Vỡ Giáp (+45% Bộ 3 4 món) / Debuff Thủ Boss
  if (isBroken) {
    const set3BrokenBonus = setProcs.has('set3_broken_amp') ? 0.45 : 0;
    rawDamage *= BOSS_BROKEN_MULT * (1 + set3BrokenBonus);
  } else if (bossState.currentArmor > 0) {
    const penFactor = Math.min(0.9, rpgStats.armorPen / 100);
    const effectiveDr = BOSS_ARMOR_DR_PCT * (1 - penFactor * 0.78);
    rawDamage *= 1 - effectiveDr;
  }

  if (isDefDebuffed) {
    rawDamage *= 1.2;
  }

  if (isUlti && cls.skills.ulti.serverBuffPct > 0) {
    bossState.serverBuffUntilMs = nowMs + ARCHER_SERVER_BUFF_MS;
    bossState.serverBuffBy = displayName || cls.name;
    triggeredServerBuff = true;
    rawDamage *= 1 + cls.skills.ulti.serverBuffPct;
  } else if (isServerBuffed) {
    rawDamage *= 1.2;
  }

  // ===== KÍCH NỔ HIỆU ỨNG BỘ 4/6 MÓN & NỘI TẠI VŨ KHÍ / PHÁP BẢO SSR =====
  let bonusProcDamage = 0;

  // Bộ 1 (4 & 6 món): Tích 5 tầng Thiêu Đốt -> Tự giáng THIÊN THẠCH HỎA LONG (450% ATK, CD 4s)!
  if (setProcs.has('set1_burn')) {
    combat.burnStacks = Math.min(5, (combat.burnStacks || 0) + 1);
    combat.burnUntilMs = nowMs + 6000;
    bonusProcDamage += Math.round(effAtk * 0.04 * combat.burnStacks);
    if (
      setProcs.has('set1_meteor') &&
      combat.burnStacks >= 5 &&
      (combat.set1MeteorCdUntilMs || 0) <= nowMs
    ) {
      combat.burnStacks = 0;
      combat.set1MeteorCdUntilMs = nowMs + 4000;
      const mDmg = Math.round(effAtk * 4.5);
      bonusProcDamage += mDmg;
      procsTriggered.push({
        procId: 'set1_meteor',
        label: `☄️ THIÊN THẠCH HỎA LONG -${mDmg.toLocaleString('vi-VN')}!`,
        bonusDmg: mDmg,
      });
    }
  }

  // Bộ 2 (4 & 6 món): Mỗi 4 đòn giật SÉT DÂY CHUYỀN (180% ATK, 100% Bạo!) + Sét phụ trong Lôi Vực
  if (setProcs.has('set2_chain_lightning') && combat.hitCounter % 4 === 0) {
    const lDmg = Math.round(effAtk * 1.8 * (rpgStats.critDmg / 100));
    bonusProcDamage += lDmg;
    procsTriggered.push({
      procId: 'set2_chain_lightning',
      label: `⚡ SÉT DÂY CHUYỀN -${lDmg.toLocaleString('vi-VN')}!`,
      bonusDmg: lDmg,
    });
  } else if ((combat.thunderDomainUntilMs || 0) > nowMs) {
    const dDmg = Math.round(effAtk * 0.75);
    bonusProcDamage += dDmg;
    procsTriggered.push({ procId: 'set2_thunder_domain', label: '⚡ Lôi Vực giật sét!', bonusDmg: dDmg });
  }

  // Bộ 4 (4 món): Bạo Kích có 25% gọi PHÂN THÂN BÓNG ĐÊM chém 160% ATK!
  if (setProcs.has('set4_shadow_clone') && isCrit && Math.random() < 0.25) {
    const cDmg = Math.round(effAtk * 1.6);
    bonusProcDamage += cDmg;
    procsTriggered.push({
      procId: 'set4_shadow_clone',
      label: `🌑 PHÂN THÂN BÓNG ĐÊM -${cDmg.toLocaleString('vi-VN')}!`,
      bonusDmg: cDmg,
    });
  }

  // Bộ 5 (6 món): 3 Kiếm Tiên Hộ Thân bắn liên hoàn trong 10s sau Ulti!
  if ((combat.immortalSwordsUntilMs || 0) > nowMs) {
    const swDmg = Math.round(effAtk * 1.35);
    bonusProcDamage += swDmg;
    if (!procsTriggered.some((p) => p.procId === 'set5_immortal_swords')) {
      procsTriggered.push({
        procId: 'set5_immortal_swords',
        label: `🗡️ 3 KIẾM TIÊN XẢ KIẾM -${swDmg.toLocaleString('vi-VN')}!`,
        bonusDmg: swDmg,
      });
    }
  }

  // Nội Tại 5 Vũ Khí SSR & Nhật Luân Hỏa Vòng
  let ssrFireBurstTriggered = false;
  for (const sp of ssrPassives) {
    if (sp.procId === 'ssr_lava_wave' && Math.random() < (sp.chance || 0.35)) {
      const b = Math.round(effAtk * (sp.bonusAtkPct || 1.2));
      bonusProcDamage += b;
      ssrFireBurstTriggered = true;
      procsTriggered.push({
        procId: 'ssr_lava_wave',
        label: `🌋 SÓNG DUNG NHAM -${b.toLocaleString('vi-VN')}!`,
        bonusDmg: b,
      });
    } else if (sp.procId === 'ssr_homing_lightning' && combat.hitCounter % (sp.everyHits || 3) === 0) {
      const b = Math.round(effAtk * (sp.bonusAtkPct || 1.9));
      bonusProcDamage += b;
      procsTriggered.push({
        procId: 'ssr_homing_lightning',
        label: `⚡ LÔI TIỄN TRUY HỒN -${b.toLocaleString('vi-VN')}!`,
        bonusDmg: b,
      });
    } else if (sp.procId === 'ssr_eclipse_mark' && combat.hitCounter % (sp.everyHits || 4) === 0) {
      const b = Math.round(effAtk * (sp.bonusAtkPct || 2.4));
      bonusProcDamage += b;
      procsTriggered.push({
        procId: 'ssr_eclipse_mark',
        label: `🌑 NỔ ẤN NHẬT THỰC -${b.toLocaleString('vi-VN')}!`,
        bonusDmg: b,
      });
    } else if (sp.procId === 'ssr_flying_swords') {
      const b = Math.round(effAtk * (sp.bonusAtkPct || 0.45));
      bonusProcDamage += b;
      procsTriggered.push({ procId: 'ssr_flying_swords', label: '🗡️ Phi Kiếm phụ trợ!', bonusDmg: b });
    } else if (sp.procId === 'ssr_fire_ring') {
      const b = Math.round(effAtk * (sp.bonusAtkPct || 0.55));
      bonusProcDamage += b;
      procsTriggered.push({ procId: 'ssr_fire_ring', label: '☀️ Nhật Luân thiêu đốt!', bonusDmg: b });
    }
  }

  const hpDamage = Math.max(25, Math.round(rawDamage + bonusProcDamage));

  // Hút máu (Lifesteal)
  if ((rpgStats.lifesteal || 0) > 0 && combat.hp < 100) {
    combat.hp = Math.min(100, combat.hp + Math.max(3, Math.round(rpgStats.lifesteal * 0.4)));
  }

  // Sát thương phá giáp Boss
  let armorDamage = 0;
  let justBrokeArmor = false;
  if (!isBroken && bossState.currentArmor > 0) {
    const baseArm = skillDef.armorBreakBase || 7;
    const bonusArm = 1 + (skillDef.armorBreakBonus || 0) + ssrArmorBreakPct;
    armorDamage = Math.max(3, Math.round(baseArm * bonusArm * (isCrit ? 1.2 : 1)));
    bossState.currentArmor = Math.max(0, bossState.currentArmor - armorDamage);
    if (bossState.currentArmor === 0) {
      justBrokeArmor = true;
      bossState.brokenUntilMs = nowMs + BOSS_BROKEN_DURATION_MS;
      // Bộ 3 (6 món): Boss Vỡ Giáp lập tức hồi Chiêu 1 + hồi 50 Nộ + tăng 30% ST 8s!
      if (setProcs.has('set3_break_reset')) {
        combat.skill1CooldownUntilMs = 0;
        combat.rage = Math.min(100, (combat.rage || 0) + 50);
        combat.set3BreakBuffUntilMs = nowMs + 8000;
        procsTriggered.push({
          procId: 'set3_break_reset',
          label: '🦅 THẦN HOÀNG BÙNG NỔ: HỒI CHIÊU 1 +50 NỘ +30% ST!',
        });
      }
    }
  }

  // Tích Nộ (áp dụng chỉ số rageGain% & artifact_SSR_2!)
  if (!isUlti) {
    const baseGain = (skillDef.rageGain || 18) + (isSkill1 ? ssrSkill1ExtraRage : 0);
    const gain = Math.round(baseGain * (1 + (rpgStats.rageGain || 0) / 100));
    combat.rage = Math.min(100, combat.rage + gain);
  }

  // Trừ HP Boss & ghi nhận sát thương
  const actualDamage = Math.min(bossState.currentHp, hpDamage);
  bossState.currentHp = Math.max(0, bossState.currentHp - hpDamage);
  bossState.dirty = true;

  const existingLog = bossState.damageLog[playerId] || {
    name: displayName || 'Chiến Binh',
    damage: 0,
    classId: cls.id,
    hits: 0,
  };
  existingLog.name = displayName || existingLog.name;
  existingLog.classId = cls.id;
  existingLog.damage += hpDamage;
  existingLog.hits += 1;
  bossState.damageLog[playerId] = existingLog;

  profile.totalBossDamage = (Number(profile.totalBossDamage) || 0) + hpDamage;
  memSuthiProfiles.set(playerId, profile);
  dirtyProfileIds.add(playerId);

  rpgProf.totalBossDamage = (Number(rpgProf.totalBossDamage) || 0) + hpDamage;

  const hitEvent = {
    playerId,
    playerName: displayName || 'Chiến Binh',
    classId: cls.id,
    auraTier: rpgStats.auraTier,
    actionType,
    skillName: skillDef.name,
    hitCount: isUlti ? cls.skills.ulti.hitCount || 6 : isSkill1 ? 3 : 1,
    damage: hpDamage,
    actualHpDamage: actualDamage,
    armorDamage,
    isCrit,
    isSuperCrit,
    procsTriggered,
    isBrokenHit: isBroken,
    justBrokeArmor,
    triggeredServerBuff,
    triggeredDefDebuff,
    ssrFireBurstTriggered,
    passiveTriggerNote,
    bossHp: bossState.currentHp,
    bossMaxHp: bossState.maxHp,
    bossArmor: bossState.brokenUntilMs > nowMs ? 0 : bossState.currentArmor,
    bossMaxArmor: bossState.maxArmor,
    topDamage: getTopBossDamageList(10),
    timestamp: nowMs,
  };

  if (io) {
    io.to('suthi:raid').emit('suthi:hit_event', hitEvent);
    if (justBrokeArmor || triggeredServerBuff || triggeredDefDebuff) {
      io.to('suthi:raid').emit('suthi:boss_state', getBossPublicState(nowMs));
    }
    io.to('suthi:raid').emit('suthi:players_update', getActiveRaidPlayersList(nowMs));
  }

  let bossDefeated = false;
  if (bossState.currentHp <= 0) {
    bossDefeated = true;
    await handleBossDefeated(io, playerId, displayName, nowMs);
  }

  const latestRpg = await getOrCreateBossRpgProfile(playerId);
  return {
    ok: true,
    action: actionType,
    hit: hitEvent,
    bossDefeated,
    combat: getRaiderCombatSnapshot(playerId, nowMs),
    boss: getBossPublicState(nowMs),
    profile,
    ...buildRpgClientBundle(latestRpg),
  };
}

export async function devKillBossNow(io, playerId, displayName) {
  await loadWorldBossFromDb();
  const nowMs = Date.now();
  if (bossState.status !== 'active') {
    return { ok: false, error: 'Boss đang hồi sinh.' };
  }
  await handleBossDefeated(io, playerId, displayName, nowMs);
  const latestRpg = await getOrCreateBossRpgProfile(playerId);
  return {
    ok: true,
    boss: getBossPublicState(nowMs),
    killReport: bossState.lastKillReport,
    ...buildRpgClientBundle(latestRpg),
    message: '💀 [DEV] Đã kết liễu Boss để kiểm tra rơi đồ N/R & EXP!',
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
