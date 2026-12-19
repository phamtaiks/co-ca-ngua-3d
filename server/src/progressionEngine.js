import { BACKGROUND_LIST, getExpForNextLevel } from '../../shared/backgrounds.js';
import { getCosmeticTierByLevel, getNewlyUnlockedTiers } from '../../shared/cosmetics.js';
import { FACTION_IDS } from '../../shared/factions.js';
import {
  createDefaultFactionMastery,
  getExpForNextFactionLevel,
} from '../../shared/skills.js';
import {
  calculateMatchGold,
  calculateRankedDelta,
  getRankTier,
} from '../../shared/rank.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { computeDailyQuota } from './rewardsEngine.js';

export const MATCH_EXP = {
  WINNER: 80,
  PARTICIPANT: 40,
  PER_KICK: 10,
  MAX_KICK_BONUS: 50,
};

export function calculateMatchExp({ isWinner = false, kicksCount = 0 }) {
  const baseExp = isWinner ? MATCH_EXP.WINNER : MATCH_EXP.PARTICIPANT;
  const kickBonus = Math.min(MATCH_EXP.MAX_KICK_BONUS, Math.max(0, kicksCount) * MATCH_EXP.PER_KICK);
  return {
    baseExp,
    kickBonus,
    totalGained: baseExp + kickBonus,
  };
}

/**
 * Cộng EXP và xử lý tự động tăng cấp (hỗ trợ lên nhiều cấp cùng lúc, mỗi cấp +1 skill_points).
 */
export function applyExpGain(profile, gainedExp) {
  const prevLevel = Math.max(1, Number(profile.level) || 1);
  let level = prevLevel;
  let exp = Math.max(0, Number(profile.exp) || 0) + Math.max(0, Number(gainedExp) || 0);
  let skillPoints = Math.max(0, Number(profile.skill_points) || 0);
  let levelsGained = 0;

  while (exp >= getExpForNextLevel(level)) {
    exp -= getExpForNextLevel(level);
    level += 1;
    skillPoints += 1;
    levelsGained += 1;
  }

  const newlyUnlockedBackgrounds = BACKGROUND_LIST.filter(
    (bg) => bg.unlockLevel > prevLevel && bg.unlockLevel <= level
  ).map((bg) => ({
    id: bg.id,
    name: bg.name,
    icon: bg.icon,
    unlockLevel: bg.unlockLevel,
  }));

  const newlyUnlockedTiers = getNewlyUnlockedTiers(prevLevel, level);

  return {
    prevLevel,
    newLevel: level,
    levelUp: levelsGained > 0,
    levelsGained,
    newExp: exp,
    nextLevelExp: getExpForNextLevel(level),
    newSkillPoints: skillPoints,
    newlyUnlockedBackgrounds,
    newlyUnlockedTiers,
  };
}

export function formatPublicProfile(row) {
  if (!row) return null;
  const level = Math.max(1, Number(row.level) || 1);
  const rankPoints = Math.max(0, Number(row.rank_points) || 0);
  const gold = row.gold === undefined || row.gold === null ? 100 : Math.max(0, Number(row.gold) || 0);
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    level,
    exp: Math.max(0, Number(row.exp) || 0),
    nextLevelExp: getExpForNextLevel(level),
    skillPoints: Math.max(0, Number(row.skill_points) || 0),
    gold,
    rewardPoints: Math.max(0, Number(row.reward_points) || 0),
    referralCode: row.referral_code || '',
    trustScore: row.trust_score ?? 100,
    isFlaggedClone: Boolean(row.is_flagged_clone),
    dailyQuota: computeDailyQuota(row),
    rankPoints,
    rankTier: getRankTier(rankPoints),
    equippedDice: row.equipped_dice || 'classic',
    equippedTrail: row.equipped_trail || 'none',
    streakFreezes: Math.max(0, Number(row.streak_freezes) || 0),
    wins: Math.max(0, Number(row.wins) || 0),
    matches: Math.max(0, Number(row.matches) || 0),
    selectedBg: row.selected_bg || 'default_four_realms',
    cosmetic: getCosmeticTierByLevel(level),
    createdAt: row.created_at,
  };
}

/**
 * Đọc tiến độ cày riêng của cả 4 Giới cho 1 tài khoản (tự fallback về mặc định nếu chưa chạy schema phase 16).
 */
export async function fetchPlayerFactions(playerId) {
  const map = createDefaultFactionMastery();
  if (!playerId || !isSupabaseConfigured || !supabase) return map;

  try {
    const { data: rows, error } = await supabase
      .from('player_factions')
      .select('*')
      .eq('player_id', playerId);

    if (error || !Array.isArray(rows)) return map;

    for (const r of rows) {
      if (!FACTION_IDS.includes(r.faction)) continue;
      const lv = Math.max(1, Number(r.level) || 1);
      map[r.faction] = {
        faction: r.faction,
        level: lv,
        exp: Math.max(0, Number(r.exp) || 0),
        nextLevelExp: getExpForNextFactionLevel(lv),
        skillPoints: Math.max(0, Number(r.skill_points) || 0),
        matches: Math.max(0, Number(r.matches) || 0),
        wins: Math.max(0, Number(r.wins) || 0),
        kicks: Math.max(0, Number(r.kicks) || 0),
      };
    }
  } catch {}
  return map;
}

/**
 * Cộng EXP & lên cấp riêng cho Giới mà người chơi vừa thi đấu (chơi giới nào lên giới đó).
 */
export async function awardFactionProgression(
  playerId,
  factionId,
  { isWinner = false, kicksCount = 0, extraExp = 0, extraSkillPoints = 0 } = {}
) {
  if (!playerId || !FACTION_IDS.includes(factionId) || !isSupabaseConfigured || !supabase) {
    return null;
  }

  try {
    const currentMap = await fetchPlayerFactions(playerId);
    const cur = currentMap[factionId];
    const expCalc =
      extraExp > 0
        ? { totalGained: extraExp }
        : calculateMatchExp({ isWinner, kicksCount });

    const prevLevel = cur.level;
    let level = prevLevel;
    let exp = cur.exp + expCalc.totalGained;
    let skillPoints = cur.skillPoints + Math.max(0, Number(extraSkillPoints) || 0);
    let levelsGained = 0;

    while (exp >= getExpForNextFactionLevel(level)) {
      exp -= getExpForNextFactionLevel(level);
      level += 1;
      skillPoints += 1;
      levelsGained += 1;
    }

    const nextMatches = extraExp > 0 ? cur.matches : cur.matches + 1;
    const nextWins = extraExp > 0 ? cur.wins : cur.wins + (isWinner ? 1 : 0);
    const nextKicks = extraExp > 0 ? cur.kicks : cur.kicks + Math.max(0, Number(kicksCount) || 0);

    const { error } = await supabase.from('player_factions').upsert(
      {
        player_id: playerId,
        faction: factionId,
        level,
        exp,
        skill_points: skillPoints,
        matches: nextMatches,
        wins: nextWins,
        kicks: nextKicks,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id,faction' }
    );

    if (error) {
      // Nếu bảng player_factions chưa được tạo trên Supabase, không làm gián đoạn ván đấu
      console.warn('[FactionMastery] upsert skipped:', error.message);
      return null;
    }

    return {
      faction: factionId,
      prevLevel,
      newLevel: level,
      levelUp: levelsGained > 0,
      levelsGained,
      gainedExp: expCalc.totalGained,
      newExp: exp,
      nextLevelExp: getExpForNextFactionLevel(level),
      skillPoints,
      matches: nextMatches,
      wins: nextWins,
      kicks: nextKicks,
    };
  } catch (err) {
    console.warn('[FactionMastery] award error:', err?.message);
    return null;
  }
}

/**
 * Lưu thưởng EXP, Vàng, Điểm Rank, số trận, số trận thắng và lên cấp vào Supabase cho 1 người chơi đã đăng nhập.
 */
export async function awardPlayerMatchProgression(
  playerId,
  { isWinner = false, placement = null, kicksCount = 0, isRanked = false, factionId = null }
) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return null;
  }

  const { data: row, error: fetchErr } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();

  if (fetchErr || !row) {
    console.error('[Progression] Không đọc được hồ sơ người chơi:', fetchErr?.message);
    return null;
  }

  const resolvedPlacement = placement ?? (isWinner ? 1 : 4);
  const expCalc = calculateMatchExp({ isWinner, kicksCount });
  const levelCalc = applyExpGain(row, expCalc.totalGained);
  const goldCalc = calculateMatchGold({ placement: resolvedPlacement, kicksCount });
  const rankCalc = calculateRankedDelta({
    placement: resolvedPlacement,
    currentRankPoints: row.rank_points,
    isRanked,
  });

  const currentGold =
    row.gold === undefined || row.gold === null ? 100 : Math.max(0, Number(row.gold) || 0);
  const nextGold = currentGold + goldCalc.totalGold;
  const nextWins = (Number(row.wins) || 0) + (isWinner ? 1 : 0);
  const nextMatches = (Number(row.matches) || 0) + 1;

  const { data: updated, error: updateErr } = await supabase
    .from('players')
    .update({
      level: levelCalc.newLevel,
      exp: levelCalc.newExp,
      skill_points: levelCalc.newSkillPoints,
      gold: nextGold,
      rank_points: rankCalc.newPoints,
      wins: nextWins,
      matches: nextMatches,
    })
    .eq('id', playerId)
    .select('*')
    .single();

  if (updateErr) {
    console.error('[Progression] Không cập nhật được tiến độ lên Supabase:', updateErr.message);
    return null;
  }

  // Cộng EXP & lên cấp riêng cho Giới người chơi vừa cầm ra trận
  const factionProgress = factionId
    ? await awardFactionProgression(playerId, factionId, { isWinner, kicksCount })
    : null;
  const factions = await fetchPlayerFactions(playerId);

  return {
    playerId,
    isWinner,
    placement: resolvedPlacement,
    kicksCount,
    baseExp: expCalc.baseExp,
    kickBonus: expCalc.kickBonus,
    gainedExp: expCalc.totalGained,
    baseGold: goldCalc.baseGold,
    kickGold: goldCalc.kickGold,
    gainedGold: goldCalc.totalGold,
    isRanked: Boolean(isRanked),
    rankDelta: rankCalc.delta,
    prevRankPoints: rankCalc.prevPoints,
    newRankPoints: rankCalc.newPoints,
    prevRankTier: rankCalc.prevTier,
    newRankTier: rankCalc.newTier,
    prevLevel: levelCalc.prevLevel,
    newLevel: levelCalc.newLevel,
    levelUp: levelCalc.levelUp,
    levelsGained: levelCalc.levelsGained,
    newlyUnlockedBackgrounds: levelCalc.newlyUnlockedBackgrounds,
    newlyUnlockedTiers: levelCalc.newlyUnlockedTiers,
    factionProgress,
    factions,
    profile: formatPublicProfile(updated),
  };
}
