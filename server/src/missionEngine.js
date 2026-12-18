import { ALL_MISSIONS, getMissionDef } from '../../shared/missions.js';
import { formatVnd } from '../../shared/rewards.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { applyExpGain, formatPublicProfile } from './progressionEngine.js';
import { adjustRewardPoints, countActiveStreakFriendsToday } from './rewardsEngine.js';

export function getGmt7DateString(dateInput = Date.now()) {
  const ts = typeof dateInput === 'number' ? dateInput : new Date(dateInput).getTime();
  return new Date(ts + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

export function isDailyRowStaleGmt7(updatedAt, nowMs = Date.now()) {
  if (!updatedAt) return true;
  return getGmt7DateString(updatedAt) < getGmt7DateString(nowMs);
}

/**
 * Tính tiến độ thành tựu từ level & player_stats (hàm thuần để dễ unit-test).
 */
export function computeAchievementProgress(missionKey, { level = 1, stats = {} }) {
  switch (missionKey) {
    case 'ach_lvl_10':
    case 'ach_lvl_20':
    case 'ach_lvl_30':
      return Math.max(1, Number(level) || 1);
    case 'ach_kicks_20':
      return Math.max(0, Number(stats.total_kicks) || 0);
    case 'ach_wins_10':
      return Math.max(0, Number(stats.total_wins) || 0);
    case 'ach_skills_25':
      return Math.max(0, Number(stats.total_skills_cast) || 0);
    default:
      return 0;
  }
}

async function ensureStatsRow(playerId, fallbackPlayerRow = null) {
  const { data: existing } = await supabase
    .from('player_stats')
    .select('*')
    .eq('player_id', playerId)
    .maybeSingle();

  if (existing) return existing;

  const initial = {
    player_id: playerId,
    total_kicks: 0,
    total_wins: Number(fallbackPlayerRow?.wins) || 0,
    total_matches: Number(fallbackPlayerRow?.matches) || 0,
    total_skills_cast: 0,
  };

  const { data: inserted } = await supabase
    .from('player_stats')
    .upsert(initial, { onConflict: 'player_id' })
    .select('*')
    .single();

  return inserted || initial;
}

/**
 * Đồng bộ toàn bộ nhiệm vụ Hàng ngày (tự reset theo GMT+7) & Thành tựu cho 1 người chơi.
 */
export async function syncAndFetchPlayerMissions(playerId, { markLogin = false } = {}) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return null;
  }

  // Gọi RPC reset ngày mới theo GMT+7 nếu đã chạy schema SQL
  try {
    await supabase.rpc('reset_daily_missions_gmt7', { p_player_id: playerId });
  } catch {
    // Fallback JS reset phía dưới sẽ xử lý
  }

  const { data: playerRow, error: pErr } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();

  if (pErr || !playerRow) return null;

  const statsRow = await ensureStatsRow(playerId, playerRow);
  const { data: existingRows, error: mErr } = await supabase
    .from('player_missions')
    .select('*')
    .eq('player_id', playerId);

  if (mErr) {
    console.error('[Missions] Lỗi đọc player_missions:', mErr.message);
    return null;
  }

  const rowMap = new Map((existingRows || []).map((r) => [r.mission_key, r]));
  const toUpsert = [];
  const nowIso = new Date().toISOString();
  const todayStr = getGmt7DateString();
  const activeStreakFriendsToday = await countActiveStreakFriendsToday(playerId, todayStr);
  const dailyPlayMins =
    playerRow.daily_play_date === todayStr
      ? Math.floor((Number(playerRow.daily_play_seconds) || 0) / 60)
      : 0;

  for (const def of ALL_MISSIONS) {
    const existing = rowMap.get(def.key);

    if (def.type === 'daily') {
      const stale = existing ? isDailyRowStaleGmt7(existing.updated_at) : true;
      let progress = !existing || stale ? 0 : Math.max(0, Number(existing.progress) || 0);
      let isClaimed = !existing || stale ? false : Boolean(existing.is_claimed);
      let claimedAt = !existing || stale ? null : existing.claimed_at;

      if (def.key === 'daily_login' && markLogin && progress < 1) {
        progress = 1;
      } else if (def.key === 'daily_streak_keep' && activeStreakFriendsToday >= 1) {
        progress = Math.max(progress, 1);
      } else if (def.key === 'daily_play_15m' && dailyPlayMins > progress) {
        progress = Math.min(def.target, dailyPlayMins);
      }
      const clamped = Math.min(def.target, progress);
      const isCompleted = clamped >= def.target;

      if (
        !existing ||
        stale ||
        existing.progress !== clamped ||
        existing.is_completed !== isCompleted ||
        existing.is_claimed !== isClaimed
      ) {
        toUpsert.push({
          player_id: playerId,
          mission_key: def.key,
          progress: clamped,
          target: def.target,
          is_completed: isCompleted,
          is_claimed: isClaimed,
          type: 'daily',
          claimed_at: claimedAt,
          updated_at: nowIso,
        });
      }
    } else {
      const rawProg = computeAchievementProgress(def.key, {
        level: playerRow.level,
        stats: statsRow,
      });
      const clamped = Math.min(def.target, rawProg);
      const isCompleted = clamped >= def.target || Boolean(existing?.is_completed);
      const isClaimed = Boolean(existing?.is_claimed);

      if (
        !existing ||
        existing.progress !== clamped ||
        existing.is_completed !== isCompleted
      ) {
        toUpsert.push({
          player_id: playerId,
          mission_key: def.key,
          progress: clamped,
          target: def.target,
          is_completed: isCompleted,
          is_claimed: isClaimed,
          type: 'achievement',
          claimed_at: existing?.claimed_at || null,
          updated_at: nowIso,
        });
      }
    }
  }

  if (toUpsert.length > 0) {
    const { error: upsertErr } = await supabase
      .from('player_missions')
      .upsert(toUpsert, { onConflict: 'player_id,mission_key' });
    if (upsertErr) {
      console.error('[Missions] Lỗi upsert player_missions:', upsertErr.message);
    }
  }

  const { data: freshRows } = await supabase
    .from('player_missions')
    .select('*')
    .eq('player_id', playerId);

  const freshMap = new Map((freshRows || []).map((r) => [r.mission_key, r]));
  const formatItem = (def) => {
    const row = freshMap.get(def.key);
    const progress = Math.min(def.target, Number(row?.progress) || 0);
    const isCompleted = Boolean(row?.is_completed) || progress >= def.target;
    const isClaimed = Boolean(row?.is_claimed);
    return {
      key: def.key,
      type: def.type,
      name: def.name,
      description: def.description,
      icon: def.icon,
      progress,
      target: def.target,
      rewardExp: def.rewardExp,
      rewardSkillPoints: def.rewardSkillPoints,
      rewardGold: def.rewardGold || 0,
      rewardPoints: def.rewardPoints || 0,
      isCompleted,
      isClaimed,
      canClaim: isCompleted && !isClaimed,
    };
  };

  const daily = ALL_MISSIONS.filter((m) => m.type === 'daily').map(formatItem);
  const achievements = ALL_MISSIONS.filter((m) => m.type === 'achievement').map(formatItem);
  const unclaimedCount = [...daily, ...achievements].filter((m) => m.canClaim).length;

  return {
    daily,
    achievements,
    unclaimedCount,
    stats: statsRow,
    profile: formatPublicProfile(playerRow),
  };
}

/**
 * Cập nhật thống kê trọn đời (player_stats) & tiến độ nhiệm vụ sau khi kết thúc ván đấu.
 */
export async function recordMatchMissions(
  playerId,
  { isWinner = false, kicksCount = 0, skillsCastCount = 0 } = {}
) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return null;
  }

  // Đảm bảo daily đã reset đúng ngày GMT+7 trước khi cộng tiến độ
  const synced = await syncAndFetchPlayerMissions(playerId, { markLogin: true });
  if (!synced) return null;

  const curStats = synced.stats;
  const nextStats = {
    player_id: playerId,
    total_kicks: (Number(curStats.total_kicks) || 0) + Math.max(0, kicksCount),
    total_wins: (Number(curStats.total_wins) || 0) + (isWinner ? 1 : 0),
    total_matches: (Number(curStats.total_matches) || 0) + 1,
    total_skills_cast: (Number(curStats.total_skills_cast) || 0) + Math.max(0, skillsCastCount),
    updated_at: new Date().toISOString(),
  };

  await supabase.from('player_stats').upsert(nextStats, { onConflict: 'player_id' });

  // Cộng tiến độ nhiệm vụ Hàng ngày
  const dailyIncrements = {
    daily_match: 1,
    daily_win: isWinner ? 1 : 0,
    daily_kicks: Math.max(0, kicksCount),
    daily_skills: Math.max(0, skillsCastCount),
  };

  const dailyUpdates = [];
  const nowIso = new Date().toISOString();

  for (const m of synced.daily) {
    const inc = dailyIncrements[m.key] || 0;
    if (inc <= 0) continue;
    const nextProg = Math.min(m.target, m.progress + inc);
    dailyUpdates.push({
      player_id: playerId,
      mission_key: m.key,
      progress: nextProg,
      target: m.target,
      is_completed: nextProg >= m.target,
      is_claimed: m.isClaimed,
      type: 'daily',
      updated_at: nowIso,
    });
  }

  if (dailyUpdates.length > 0) {
    await supabase
      .from('player_missions')
      .upsert(dailyUpdates, { onConflict: 'player_id,mission_key' });
  }

  // Đồng bộ lại Thành tựu sau khi player_stats & players.level đã cập nhật
  return syncAndFetchPlayerMissions(playerId, { markLogin: true });
}

/**
 * Nhận quà cho 1 hoặc nhiều nhiệm vụ đã hoàn thành và cộng EXP + Điểm Kỹ Năng vào tài khoản.
 */
export async function claimMissionsForPlayer(playerId, missionKeys = []) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server chưa cấu hình Supabase.' };
  }

  const current = await syncAndFetchPlayerMissions(playerId, { markLogin: true });
  if (!current) {
    return { ok: false, error: 'Không tải được danh sách nhiệm vụ.' };
  }

  const allItems = [...current.daily, ...current.achievements];
  const claimables =
    missionKeys.length > 0
      ? allItems.filter((m) => missionKeys.includes(m.key) && m.canClaim)
      : allItems.filter((m) => m.canClaim);

  if (claimables.length === 0) {
    return { ok: false, error: 'Không có nhiệm vụ nào đủ điều kiện nhận quà.' };
  }

  let totalRewardExp = 0;
  let totalRewardSkillPoints = 0;
  let totalRewardGold = 0;
  let totalRewardPoints = 0;
  const nowIso = new Date().toISOString();

  const claimRows = claimables.map((m) => {
    const def = getMissionDef(m.key);
    totalRewardExp += def.rewardExp;
    totalRewardSkillPoints += def.rewardSkillPoints;
    totalRewardGold += def.rewardGold || 0;
    totalRewardPoints += def.rewardPoints || 0;
    return {
      player_id: playerId,
      mission_key: m.key,
      progress: m.target,
      target: m.target,
      is_completed: true,
      is_claimed: true,
      type: m.type,
      claimed_at: nowIso,
      updated_at: nowIso,
    };
  });

  const { error: claimErr } = await supabase
    .from('player_missions')
    .upsert(claimRows, { onConflict: 'player_id,mission_key' });

  if (claimErr) {
    console.error('[Missions] Lỗi claim:', claimErr.message);
    return { ok: false, error: 'Không thể cập nhật trạng thái nhận quà.' };
  }

  const { data: playerRow, error: pErr } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .single();

  if (pErr || !playerRow) {
    return { ok: false, error: 'Không tìm thấy tài khoản để cộng thưởng.' };
  }

  const levelCalc = applyExpGain(playerRow, totalRewardExp);
  const finalSkillPoints = levelCalc.newSkillPoints + totalRewardSkillPoints;
  const currentGold =
    playerRow.gold === undefined || playerRow.gold === null
      ? 100
      : Math.max(0, Number(playerRow.gold) || 0);
  const finalGold = currentGold + totalRewardGold;

  const { error: upErr } = await supabase
    .from('players')
    .update({
      level: levelCalc.newLevel,
      exp: levelCalc.newExp,
      skill_points: finalSkillPoints,
      gold: finalGold,
    })
    .eq('id', playerId);

  if (upErr) {
    return { ok: false, error: 'Lỗi cộng EXP / Điểm Kỹ Năng lên Supabase.' };
  }

  if (totalRewardPoints > 0) {
    await adjustRewardPoints(playerId, totalRewardPoints, {
      source: 'daily_mission',
      description: `📜 Hoàn thành ${claimables.length} nhiệm vụ hằng ngày (+${formatVnd(totalRewardPoints)})`,
      meta: { keys: claimables.map((m) => m.key) },
    });
  }

  // Đồng bộ lại nhiệm vụ (vì nhận EXP có thể làm hoàn thành thêm Thành tựu mốc Level!)
  const refreshed = await syncAndFetchPlayerMissions(playerId, { markLogin: true });

  return {
    ok: true,
    claimedCount: claimables.length,
    claimedKeys: claimables.map((m) => m.key),
    totalRewardExp,
    totalRewardSkillPoints: totalRewardSkillPoints + levelCalc.levelsGained,
    totalRewardGold,
    totalRewardPoints,
    prevLevel: levelCalc.prevLevel,
    newLevel: levelCalc.newLevel,
    levelUp: levelCalc.levelUp,
    levelsGained: levelCalc.levelsGained,
    newlyUnlockedBackgrounds: levelCalc.newlyUnlockedBackgrounds,
    newlyUnlockedTiers: levelCalc.newlyUnlockedTiers,
    profile: refreshed.profile,
    missions: {
      daily: refreshed.daily,
      achievements: refreshed.achievements,
      unclaimedCount: refreshed.unclaimedCount,
    },
  };
}
