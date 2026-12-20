import crypto from 'node:crypto';
import {
  calculateShipStats,
  getDefaultShipUpgrades,
  getDepthMultiplier,
  MAX_VUTRU_UPGRADE_LEVEL,
  NODE_TYPES,
  VUTRU_SHIPS,
} from '../../shared/vutruExpedition.js';
import { FACTION_BUFF_BONUS_PCT } from '../../shared/multiverse.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { adjustMultiverseCurrencies, getOrCreateMultiverseProfile } from './multiverseEngine.js';
import { addGoldToPlayer } from './suthiBossEngine.js';

// Fallback RAM khi chạy local chưa có bảng vutru_profiles
const memVutruProfiles = new Map();

const AI_RIVAL_NAMES = [
  'Thuyền Trưởng Hư Không',
  'Sát Thủ Tinh Vân',
  'Kẻ Săn Lỗ Giun',
  'Đô Đốc Ngân Hà',
  'Bóng Ma Trọng Lực',
  'Thợ Săn Hố Đen',
  'Chiến Binh Thiên Thạch',
];

function normalizeUpgrades(raw) {
  const def = getDefaultShipUpgrades();
  if (!raw || typeof raw !== 'object') return def;
  for (const k of Object.keys(def)) {
    def[k] = Math.max(1, Math.min(MAX_VUTRU_UPGRADE_LEVEL, Number(raw[k]) || 1));
  }
  return def;
}

function normalizeUnlockedShips(raw, selectedShip) {
  const set = new Set(['scout_nebula']);
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (VUTRU_SHIPS[id]) set.add(id);
    }
  }
  if (VUTRU_SHIPS[selectedShip]) set.add(selectedShip);
  return Array.from(set);
}

function formatVutruProfile(row) {
  const selectedShip = VUTRU_SHIPS[row?.selected_ship] ? row.selected_ship : 'scout_nebula';
  return {
    selectedShip,
    unlockedShips: normalizeUnlockedShips(row?.unlocked_ships, selectedShip),
    shipUpgrades: normalizeUpgrades(row?.ship_upgrades),
    activeRun: row?.active_run && typeof row.active_run === 'object' ? row.active_run : null,
    maxDepth: Math.max(0, Number(row?.max_depth) || 0),
    totalExtracted: Math.max(0, Number(row?.total_extracted) || 0),
    pvpRaidsWon: Math.max(0, Number(row?.pvp_raids_won) || 0),
  };
}

export async function getOrCreateVutruProfile(playerId) {
  if (!playerId) return formatVutruProfile({});
  if (memVutruProfiles.has(playerId)) {
    return memVutruProfiles.get(playerId);
  }
  if (!isSupabaseConfigured || !supabase) {
    const init = formatVutruProfile({});
    memVutruProfiles.set(playerId, init);
    return init;
  }

  try {
    const { data, error } = await supabase
      .from('vutru_profiles')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle();

    if (!error && data) {
      const formatted = formatVutruProfile(data);
      memVutruProfiles.set(playerId, formatted);
      return formatted;
    }

    const init = formatVutruProfile({});
    const { data: created } = await supabase
      .from('vutru_profiles')
      .upsert(
        {
          player_id: playerId,
          selected_ship: init.selectedShip,
          unlocked_ships: init.unlockedShips,
          ship_upgrades: init.shipUpgrades,
          active_run: null,
          max_depth: 0,
          total_extracted: 0,
          pvp_raids_won: 0,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'player_id' }
      )
      .select('*')
      .single();

    const formatted = created ? formatVutruProfile(created) : init;
    memVutruProfiles.set(playerId, formatted);
    return formatted;
  } catch {
    const init = formatVutruProfile({});
    memVutruProfiles.set(playerId, init);
    return init;
  }
}

export async function saveVutruProfile(playerId, prof) {
  if (!playerId || !prof) return prof;
  memVutruProfiles.set(playerId, prof);

  if (!isSupabaseConfigured || !supabase) return prof;
  try {
    await supabase.from('vutru_profiles').upsert(
      {
        player_id: playerId,
        selected_ship: prof.selectedShip,
        unlocked_ships: prof.unlockedShips,
        ship_upgrades: prof.shipUpgrades,
        active_run: prof.activeRun || null,
        max_depth: Math.floor(Number(prof.maxDepth) || 0),
        total_extracted: Math.floor(Number(prof.totalExtracted) || 0),
        pvp_raids_won: Math.floor(Number(prof.pvpRaidsWon) || 0),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
  } catch {}
  return prof;
}

export function getMemVutruProfilesMap() {
  return memVutruProfiles;
}

/**
 * Sinh 3 tín hiệu Radar cho tầng `depth` dựa trên độ sâu và tình trạng HP hiện tại.
 */
export function generateRadarChoices(depth, hp, maxHp, lootMultiplier = 1) {
  const mult = getDepthMultiplier(depth) * lootMultiplier;
  const lowHp = hp < maxHp * 0.65;
  const picked = [];

  // Tầng 1 luôn có 1 Mỏ Tinh Thể an toàn để mở màn mượt
  if (depth === 1) {
    picked.push('crystal_mine');
  } else if (lowHp && Math.random() < 0.55) {
    picked.push('repair_beacon');
  }

  const weightedPool = [
    { type: 'crystal_mine', w: depth <= 2 ? 32 : 22 },
    { type: 'ancient_wreck', w: 24 },
    { type: 'pirate_ambush', w: depth === 1 ? 16 : 26 },
    { type: 'player_signal', w: depth === 1 ? 12 : 24 },
    { type: 'repair_beacon', w: lowHp ? 24 : 12 },
  ];

  const pickOne = () => {
    const available = weightedPool.filter((item) => !picked.includes(item.type));
    const pool = available.length > 0 ? available : weightedPool;
    const total = pool.reduce((s, i) => s + i.w, 0);
    let r = Math.random() * total;
    for (const item of pool) {
      r -= item.w;
      if (r <= 0) return item.type;
    }
    return pool[0].type;
  };

  while (picked.length < 3) {
    picked.push(pickOne());
  }

  // Trộn thứ tự 3 thẻ Radar cho tự nhiên
  for (let i = picked.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }

  return picked.map((type, idx) => {
    const def = NODE_TYPES[type];
    let estMin = Math.round(14 * mult);
    let estMax = Math.round(24 * mult);
    let subtitle = def.desc;

    if (type === 'ancient_wreck') {
      estMin = Math.round(22 * mult);
      estMax = Math.round(42 * mult);
    } else if (type === 'pirate_ambush') {
      estMin = Math.round(26 * mult);
      estMax = Math.round(44 * mult);
    } else if (type === 'player_signal') {
      estMin = Math.round(32 * mult);
      estMax = Math.round(56 * mult);
    } else if (type === 'repair_beacon') {
      estMin = Math.round(4 * mult);
      estMax = Math.round(8 * mult);
      subtitle = 'Hồi 35%–45% HP Vỏ Giáp + thu nhặt vài Tinh Thể trôi dạt.';
    }

    return {
      index: idx,
      type,
      name: def.name,
      icon: def.icon,
      riskLevel: def.riskLevel,
      riskLabel: def.riskLabel,
      needsDecision: Boolean(def.needsDecision),
      estCrystals: `${estMin}–${estMax} 🌌`,
      subtitle,
    };
  });
}

/**
 * Tìm đối thủ PvP ngẫu nhiên từ bảng vutru_profiles (nếu chưa có ai khác thì sinh AI Cao Thủ).
 */
async function findPvpRivalShip(playerId, depth) {
  const depthScale = 1 + (depth - 1) * 0.14;

  if (isSupabaseConfigured && supabase) {
    try {
      const { data: rows } = await supabase
        .from('vutru_profiles')
        .select('player_id, selected_ship, ship_upgrades, max_depth')
        .neq('player_id', playerId)
        .limit(20);

      if (Array.isArray(rows) && rows.length > 0) {
        const picked = rows[crypto.randomInt(0, rows.length)];
        const { data: pRow } = await supabase
          .from('players')
          .select('display_name, level')
          .eq('id', picked.player_id)
          .maybeSingle();

        const stats = calculateShipStats(picked);
        // Cân bằng sức mạnh đối thủ theo tầng để không quá chênh lệch
        const scaledHp = Math.round(Math.min(stats.maxHp, 105 + depth * 32) * 0.92);
        const scaledAtk = Math.round(Math.min(stats.atk, 24 + depth * 7.5) * 0.9);
        return {
          isRealPlayer: true,
          rivalId: picked.player_id,
          name: pRow?.display_name || 'Nhà Thám Hiểm Ẩn Danh',
          level: pRow?.level || 1,
          shipId: stats.shipId,
          shipName: stats.shipDef.name,
          shipIcon: stats.shipDef.icon,
          hp: Math.max(70, scaledHp),
          atk: Math.max(16, scaledAtk),
          evadeChance: Math.min(0.32, stats.evadeChance * 0.65),
          shipPower: stats.shipPower,
        };
      }
    } catch {}
  }

  // AI Cao Thủ mô phỏng tàu người chơi khác
  const shipIds = Object.keys(VUTRU_SHIPS);
  const sid = shipIds[crypto.randomInt(0, shipIds.length)];
  const sDef = VUTRU_SHIPS[sid];
  const aiName = AI_RIVAL_NAMES[crypto.randomInt(0, AI_RIVAL_NAMES.length)];
  const hp = Math.round((95 + depth * 28) * (0.9 + Math.random() * 0.2));
  const atk = Math.round((19 + depth * 6.5) * depthScale * 0.78);
  return {
    isRealPlayer: false,
    rivalId: null,
    name: `${aiName} [AI]`,
    level: Math.max(3, depth * 2),
    shipId: sid,
    shipName: sDef.name,
    shipIcon: sDef.icon,
    hp,
    atk,
    evadeChance: Math.min(0.28, 0.08 + depth * 0.015),
    shipPower: Math.round(hp * 1.4 + atk * 6.5),
  };
}

/**
 * Mô phỏng giao tranh không gian nhanh (3–6 lượt bắn pháo/né đòn).
 */
export function simulateSpaceSkirmish(playerStats, currentHp, enemy, { isPvp = false } = {}) {
  let myHp = Math.max(1, currentHp);
  let enemyHp = Math.max(20, enemy.hp);
  const combatLog = [];
  const maxRounds = 6;
  const myAtkBase = Math.round(playerStats.atk * (isPvp ? 1 + (playerStats.pvpBonus || 0) : 1));

  for (let round = 1; round <= maxRounds; round++) {
    // Lượt tàu người chơi bắn trước
    const enemyEvaded = Math.random() < (enemy.evadeChance || 0.08);
    if (enemyEvaded) {
      combatLog.push(`Hiệp ${round}: 🚀 Pháo phản vật chất bắn trượt — ${enemy.name} kịp lách né!`);
    } else {
      const isCrit = Math.random() < 0.22;
      const dmg = Math.max(8, Math.round(myAtkBase * (0.9 + Math.random() * 0.22) * (isCrit ? 1.5 : 1)));
      enemyHp = Math.max(0, enemyHp - dmg);
      combatLog.push(
        `Hiệp ${round}: ${isCrit ? '💥 BẠO KÍCH! ' : '⚡ '}Tàu bạn nã pháo gây ${dmg} ST lên ${enemy.name} (còn ${enemyHp} HP).`
      );
      if (enemyHp <= 0) break;
    }

    // Lượt tàu địch phản pháo
    const playerEvaded = Math.random() < Math.min(0.7, playerStats.evadeChance);
    if (playerEvaded) {
      combatLog.push(`Hiệp ${round}: 💨 Động cơ bước nhảy né gọn loạt đạn của ${enemy.name}!`);
    } else {
      const eDmg = Math.max(6, Math.round(enemy.atk * (0.85 + Math.random() * 0.25)));
      myHp = Math.max(0, myHp - eDmg);
      combatLog.push(`Hiệp ${round}: 🔥 ${enemy.name} bắn trúng Vỏ Giáp (-${eDmg} HP, còn ${myHp} HP).`);
      if (myHp <= 0) break;
    }
  }

  // Nếu hết 6 hiệp cả 2 còn sống -> phân thắng bại theo % HP còn lại
  const victory =
    enemyHp <= 0 || (myHp > 0 && myHp / Math.max(1, playerStats.maxHp) >= enemyHp / Math.max(1, enemy.hp));
  const hpLost = Math.max(0, currentHp - myHp);

  return {
    victory,
    finalHp: myHp,
    hpLost,
    enemyRemainingHp: enemyHp,
    combatLog,
  };
}

/**
 * Khởi hành chuyến Thám Hiểm Hố Đen mới ở tầng 1.
 */
export async function startExpeditionRun(playerId) {
  const profile = await getOrCreateVutruProfile(playerId);
  const stats = calculateShipStats(profile);

  if (profile.activeRun && profile.activeRun.hp > 0) {
    return {
      ok: true,
      resumed: true,
      profile,
      stats,
      activeRun: profile.activeRun,
      message: `Tiếp tục hành trình tại Hố Đen Tầng ${profile.activeRun.depth}!`,
    };
  }

  const run = {
    startedAt: new Date().toISOString(),
    depth: 1,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    cargo: {
      voidCrystals: 0,
      gold: 0,
      timeShards: 0,
    },
    choices: generateRadarChoices(1, stats.maxHp, stats.maxHp, stats.lootMultiplier),
    pendingEncounter: null,
    logs: [
      `🚀 ${stats.shipDef.name} đã nhảy vào Hố Đen Tầng 1 (Vỏ Giáp ${stats.maxHp}/${stats.maxHp})! Chọn 1 tín hiệu Radar.`,
    ],
  };

  profile.activeRun = run;
  profile.maxDepth = Math.max(profile.maxDepth || 0, 1);
  await saveVutruProfile(playerId, profile);

  return {
    ok: true,
    resumed: false,
    profile,
    stats,
    activeRun: run,
    message: `🚀 Khởi hành thành công với ${stats.shipDef.name}!`,
  };
}

/**
 * Xử lý chọn 1 trong 3 tín hiệu Radar hoặc đưa ra quyết định chiến thuật (Cậy khoang / Quét / Phục kích / Lẩn tránh).
 */
export async function chooseExpeditionNode(playerId, { choiceIndex, decision } = {}) {
  const profile = await getOrCreateVutruProfile(playerId);
  const run = profile.activeRun;
  if (!run) {
    return { ok: false, error: 'Bạn chưa khởi hành chuyến thám hiểm nào!' };
  }

  const stats = calculateShipStats(profile);
  const depth = Math.max(1, Number(run.depth) || 1);
  const depthMult = getDepthMultiplier(depth);
  const lootMult = depthMult * stats.lootMultiplier;
  const shardChance = Math.min(0.65, Math.max(0, (depth - 2) * 0.07) + stats.shardChanceBonus);

  // Xác định node đang xử lý (từ pendingEncounter hoặc từ choiceIndex)
  let nodeType = null;
  let encounter = run.pendingEncounter || null;

  if (encounter) {
    nodeType = encounter.type;
  } else {
    const idx = Number(choiceIndex);
    const chosen = Array.isArray(run.choices) ? run.choices[idx] : null;
    if (!chosen) {
      return { ok: false, error: 'Tín hiệu Radar không hợp lệ!' };
    }
    nodeType = chosen.type;

    // Nếu là node cần quyết định chiến thuật mà client chưa gửi decision -> mở hộp lựa chọn
    if (NODE_TYPES[nodeType]?.needsDecision && !decision) {
      if (nodeType === 'player_signal') {
        const rival = await findPvpRivalShip(playerId, depth);
        encounter = {
          type: 'player_signal',
          choiceIndex: idx,
          title: `⚔️ Phát hiện tàu ${rival.name}!`,
          desc: `${rival.shipIcon} ${rival.shipName} (HP ~${rival.hp} • Pháo ~${rival.atk}) đang khai thác cùng Tầng ${depth}. Bạn muốn Phục Kích cướp khoang hàng hay Lẩn Tránh?`,
          rival,
          decisions: NODE_TYPES.player_signal.decisions,
        };
      } else if (nodeType === 'ancient_wreck') {
        encounter = {
          type: 'ancient_wreck',
          choiceIndex: idx,
          title: `🛸 Xác Chiến Hạm Thượng Cổ — Tầng ${depth}`,
          desc: 'Cảm biến phát hiện khoang năng lượng vẫn còn phát sáng nhưng có dấu hiệu bẫy điện từ. Bạn chọn phương án nào?',
          decisions: NODE_TYPES.ancient_wreck.decisions,
        };
      }

      run.pendingEncounter = encounter;
      await saveVutruProfile(playerId, profile);
      return {
        ok: true,
        status: 'pending_decision',
        pendingEncounter: encounter,
        activeRun: run,
        profile,
        stats,
      };
    }

    // Nếu gửi luôn decision cùng choiceIndex cho player_signal
    if (nodeType === 'player_signal' && !encounter) {
      const rival = await findPvpRivalShip(playerId, depth);
      encounter = { type: 'player_signal', rival };
    }
  }

  let hpDelta = 0;
  let crystalsGained = 0;
  let goldGained = 0;
  let shardsGained = 0;
  let combatLog = [];
  let summary = '';
  let outcomeKind = 'loot'; // 'loot' | 'heal' | 'combat_win' | 'combat_lose' | 'trap' | 'evade'
  let pvpWon = false;

  if (nodeType === 'crystal_mine') {
    crystalsGained = Math.round(crypto.randomInt(14, 24) * lootMult);
    goldGained = Math.round(crypto.randomInt(8, 16) * depthMult);
    if (depth >= 4 && Math.random() < shardChance * 0.55) shardsGained = 1;

    // 22% gặp bão thiên thạch nhẹ (có thể né bằng Động Cơ Bước Nhảy)
    if (Math.random() < 0.22) {
      if (Math.random() < stats.evadeChance) {
        summary = `💎 Khai thác Mỏ Tinh Thể Tầng ${depth} (+${crystalsGained} 🌌) và né gọn mưa thiên thạch!`;
      } else {
        const meteorDmg = Math.max(8, Math.round((10 + depth * 3.5) * (0.85 + Math.random() * 0.3)));
        hpDelta = -meteorDmg;
        outcomeKind = 'trap';
        summary = `💎 Khai thác +${crystalsGained} 🌌 nhưng trúng mảnh thiên thạch (-${meteorDmg} HP)!`;
      }
    } else {
      summary = `💎 Khai thác an toàn Mỏ Tinh Thể Tầng ${depth}: +${crystalsGained} 🌌, +${goldGained} 💰!`;
    }
  } else if (nodeType === 'repair_beacon') {
    const healPct = 0.35 + Math.random() * 0.1;
    const healAmt = Math.max(20, Math.round(run.maxHp * healPct));
    hpDelta = Math.min(run.maxHp - run.hp, healAmt);
    crystalsGained = Math.round(crypto.randomInt(4, 9) * lootMult);
    outcomeKind = 'heal';
    summary = `🔧 Trạm Sửa Chữa hồi +${hpDelta} HP Vỏ Giáp và thu nhặt +${crystalsGained} 🌌!`;
  } else if (nodeType === 'ancient_wreck') {
    const act = decision === 'remote_scan' ? 'remote_scan' : 'pry_cargo';
    if (act === 'remote_scan') {
      crystalsGained = Math.round(crypto.randomInt(12, 20) * lootMult);
      goldGained = Math.round(crypto.randomInt(10, 18) * depthMult);
      summary = `📡 Quét Từ Xa Tàn Tích Cổ an toàn: +${crystalsGained} 🌌, +${goldGained} 💰.`;
    } else {
      // Cậy Khoang Hàng: 64% đại thắng, 36% dính bẫy điện từ
      if (Math.random() < 0.64) {
        crystalsGained = Math.round(crypto.randomInt(26, 44) * lootMult);
        goldGained = Math.round(crypto.randomInt(20, 36) * depthMult);
        if (Math.random() < Math.min(0.75, 0.25 + shardChance)) {
          shardsGained = depth >= 7 ? 2 : 1;
        }
        summary = `🔓 Cậy Khoang Hàng THÀNH CÔNG! Kho báu Thượng Cổ: +${crystalsGained} 🌌, +${goldGained} 💰${
          shardsGained > 0 ? `, +${shardsGained} 🌀` : ''
        }!`;
      } else {
        const trapDmg = Math.max(14, Math.round((18 + depth * 6.5) * (1 - stats.evadeChance * 0.35)));
        hpDelta = -trapDmg;
        crystalsGained = Math.round(crypto.randomInt(10, 18) * lootMult);
        outcomeKind = 'trap';
        summary = `⚠️ Kích hoạt BẪY ĐIỆN TỪ khi cậy Tàn Tích (-${trapDmg} HP)! Kịp vơ vét +${crystalsGained} 🌌.`;
      }
    }
  } else if (nodeType === 'pirate_ambush') {
    const pirate = {
      name: `Hải Tặc Tầng ${depth}`,
      hp: Math.round(75 + depth * 28),
      atk: Math.round(14 + depth * 6.2),
      evadeChance: Math.min(0.25, 0.06 + depth * 0.015),
    };
    const sim = simulateSpaceSkirmish(stats, run.hp, pirate, { isPvp: false });
    combatLog = sim.combatLog;
    hpDelta = -sim.hpLost;

    if (sim.victory && sim.finalHp > 0) {
      crystalsGained = Math.round(crypto.randomInt(26, 44) * lootMult);
      goldGained = Math.round(crypto.randomInt(24, 42) * depthMult);
      if (depth >= 4 && Math.random() < Math.min(0.6, 0.18 + shardChance)) shardsGained = 1;
      outcomeKind = 'combat_win';
      summary = `☠️ Đánh tan ${pirate.name}! Chiến lợi phẩm: +${crystalsGained} 🌌, +${goldGained} 💰${
        shardsGained > 0 ? `, +${shardsGained} 🌀` : ''
      } (mất ${sim.hpLost} HP).`;
    } else {
      const extraDmg = sim.finalHp > 0 ? Math.min(sim.finalHp - 1, Math.round(run.maxHp * 0.1)) : 0;
      hpDelta -= extraDmg;
      outcomeKind = 'combat_lose';
      summary = `💥 Bị ${pirate.name} áp đảo (-${sim.hpLost + extraDmg} HP)!`;
    }
  } else if (nodeType === 'player_signal') {
    const rival = encounter?.rival || (await findPvpRivalShip(playerId, depth));
    const act = decision === 'evade' ? 'evade' : 'ambush';

    if (act === 'evade') {
      const escapeChance = Math.min(0.92, stats.evadeChance + 0.36);
      if (Math.random() < escapeChance) {
        crystalsGained = Math.round(crypto.randomInt(5, 10) * lootMult);
        outcomeKind = 'evade';
        summary = `💨 Lẩn tránh thành công khỏi ${rival.name} (không mất HP, nhặt +${crystalsGained} 🌌)!`;
      } else {
        const grazeDmg = Math.max(10, Math.round(run.maxHp * (0.1 + Math.random() * 0.08)));
        hpDelta = -grazeDmg;
        outcomeKind = 'trap';
        summary = `🔥 Lẩn tránh bị lộ! ${rival.name} kịp bắn sượt Vỏ Giáp (-${grazeDmg} HP) trước khi bạn thoát.`;
      }
    } else {
      const sim = simulateSpaceSkirmish(stats, run.hp, rival, { isPvp: true });
      combatLog = sim.combatLog;
      hpDelta = -sim.hpLost;

      if (sim.victory && sim.finalHp > 0) {
        pvpWon = true;
        crystalsGained = Math.round(crypto.randomInt(34, 58) * lootMult);
        goldGained = Math.round(crypto.randomInt(30, 55) * depthMult);
        if (Math.random() < Math.min(0.75, 0.25 + shardChance)) {
          shardsGained = depth >= 6 ? 2 : 1;
        }
        profile.pvpRaidsWon = (Number(profile.pvpRaidsWon) || 0) + 1;
        outcomeKind = 'combat_win';
        summary = `⚔️ PHỤC KÍCH THẮNG ${rival.name}! Cướp khoang hàng: +${crystalsGained} 🌌, +${goldGained} 💰${
          shardsGained > 0 ? `, +${shardsGained} 🌀` : ''
        } (mất ${sim.hpLost} HP).`;
      } else {
        outcomeKind = 'combat_lose';
        summary = `💥 Phục kích ${rival.name} thất bại! Vỏ giáp hư hại nặng (-${sim.hpLost} HP)!`;
      }
    }
  }

  // Cập nhật HP và Khoang Hàng tạm
  run.hp = Math.max(0, Math.min(run.maxHp, run.hp + hpDelta));
  run.cargo.voidCrystals = (Number(run.cargo.voidCrystals) || 0) + crystalsGained;
  run.cargo.gold = (Number(run.cargo.gold) || 0) + goldGained;
  run.cargo.timeShards = (Number(run.cargo.timeShards) || 0) + shardsGained;
  run.pendingEncounter = null;

  const outcome = {
    nodeType,
    outcomeKind,
    hpDelta,
    crystalsGained,
    goldGained,
    shardsGained,
    pvpWon,
    summary,
  };

  // Kiểm tra NỔ TÀU (HP <= 0) -> mất trắng 100% khoang hàng chưa rút lui!
  if (run.hp <= 0) {
    const lostCargo = { ...run.cargo };
    const depthReached = run.depth;
    profile.activeRun = null;
    await saveVutruProfile(playerId, profile);

    return {
      ok: true,
      status: 'destroyed',
      depthReached,
      lostCargo,
      outcome,
      combatLog,
      activeRun: null,
      profile,
      stats,
      message: `💥 VỎ GIÁP VỠ TAN TẠI TẦNG ${depthReached}! Phi thuyền phát nổ — mất trắng ${lostCargo.voidCrystals} 🌌 trong khoang hàng!`,
    };
  }

  // Còn sống -> Nhảy sang tầng kế tiếp
  run.depth = depth + 1;
  profile.maxDepth = Math.max(profile.maxDepth || 0, run.depth);
  run.choices = generateRadarChoices(run.depth, run.hp, run.maxHp, stats.lootMultiplier);
  run.logs = [summary, ...(Array.isArray(run.logs) ? run.logs : [])].slice(0, 14);

  profile.activeRun = run;
  await saveVutruProfile(playerId, profile);

  return {
    ok: true,
    status: 'continued',
    outcome,
    combatLog,
    activeRun: run,
    profile,
    stats,
    message: summary,
  };
}

/**
 * Rút lui qua Cổng Không Gian: Bảo toàn toàn bộ khoang hàng về tài khoản vĩnh viễn!
 */
export async function extractExpeditionRun(io, playerId, displayName) {
  const profile = await getOrCreateVutruProfile(playerId);
  const run = profile.activeRun;
  if (!run) {
    return { ok: false, error: 'Không có chuyến thám hiểm nào đang diễn ra để rút lui!' };
  }

  const mvCur = await getOrCreateMultiverseProfile(playerId);
  const nowMs = Date.now();
  const buffActive =
    mvCur.activeBuffFaction === 'vutru' &&
    mvCur.activeBuffExpiresAt &&
    new Date(mvCur.activeBuffExpiresAt).getTime() > nowMs;

  const baseCrystals = Math.max(0, Math.floor(Number(run.cargo?.voidCrystals) || 0));
  const buffBonusCrystals =
    buffActive && baseCrystals > 0
      ? Math.max(1, Math.round((baseCrystals * FACTION_BUFF_BONUS_PCT) / 100))
      : 0;
  const totalCrystals = baseCrystals + buffBonusCrystals;
  const totalGold = Math.max(0, Math.floor(Number(run.cargo?.gold) || 0));
  const totalShards = Math.max(0, Math.floor(Number(run.cargo?.timeShards) || 0));
  const extractedDepth = Math.max(1, Number(run.depth) || 1);

  const nextMv = await adjustMultiverseCurrencies(playerId, {
    voidCrystals: totalCrystals,
    timeShards: totalShards,
  });
  const nextGold = totalGold > 0 ? await addGoldToPlayer(playerId, totalGold) : null;

  profile.totalExtracted = (Number(profile.totalExtracted) || 0) + totalCrystals;
  profile.maxDepth = Math.max(profile.maxDepth || 0, extractedDepth);
  profile.activeRun = null;
  await saveVutruProfile(playerId, profile);

  // Vinh danh lên Chat Thế Giới nếu rút lui thành công từ tầng >= 8 với lượng lớn Tinh Thể
  if (io && extractedDepth >= 8 && totalCrystals >= 100) {
    io.emit('world:message', {
      id: `sys_vutru_${Date.now()}_${crypto.randomInt(100, 999)}`,
      content: `🌌 ${displayName || 'Nhà Thám Hiểm'} vừa thoát khỏi Hố Đen Tầng ${extractedDepth} an toàn, mang về ${totalCrystals.toLocaleString('vi-VN')} Tinh Thể Hố Đen!`,
      createdAt: new Date().toISOString(),
      isSystem: true,
      sender: {
        id: null,
        displayName: '🌌 Tin Báo Tinh Hà',
        level: 99,
        cosmetic: {
          icon: '🌌',
          accentHex: '#a855f7',
          cssClass: 'frame-supreme',
          frameName: 'Vũ Trụ Giới',
        },
      },
    });
  }

  return {
    ok: true,
    extracted: {
      depth: extractedDepth,
      baseCrystals,
      buffBonusCrystals,
      voidCrystals: totalCrystals,
      gold: totalGold,
      timeShards: totalShards,
      buffApplied: buffActive,
    },
    profile,
    stats: calculateShipStats(profile),
    multiverse: nextMv,
    gold: nextGold,
    message: `🌀 RÚT LUI THÀNH CÔNG từ Tầng ${extractedDepth}! Đã bảo toàn +${totalCrystals} 🌌${
      buffBonusCrystals > 0 ? ` (gồm +${buffBonusCrystals} Buff Phe)` : ''
    }${totalGold > 0 ? `, +${totalGold} 💰` : ''}${totalShards > 0 ? `, +${totalShards} 🌀` : ''}!`,
  };
}
