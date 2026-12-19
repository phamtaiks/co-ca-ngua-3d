import { REWARD_RULES, formatVnd } from '../../shared/rewards.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { adjustRewardPoints } from './rewardsEngine.js';

const SEASON_DURATION_MS = REWARD_RULES.RANKED_SEASON_DAYS * 24 * 60 * 60 * 1000;

let activeSeasonCache = null;
let settleInProgress = false;

/**
 * Đảm bảo luôn có 1 mùa Đấu Hạng 14 ngày đang hoạt động trong bảng `ranked_seasons`.
 * Nếu chưa chạy schema phase16, tự trả về mùa mặc định an toàn không gây lỗi.
 */
export async function ensureActiveRankedSeason() {
  if (!isSupabaseConfigured || !supabase) {
    const now = Date.now();
    return {
      id: 'local_season_1',
      season_number: 1,
      starts_at: new Date(now).toISOString(),
      ends_at: new Date(now + SEASON_DURATION_MS).toISOString(),
      status: 'active',
      fallback: true,
    };
  }

  try {
    const { data: activeRow, error } = await supabase
      .from('ranked_seasons')
      .select('*')
      .eq('status', 'active')
      .order('season_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      // Bảng chưa tồn tại trên Supabase -> fallback an toàn
      const now = Date.now();
      return {
        id: 'fallback_season_1',
        season_number: 1,
        starts_at: new Date(now).toISOString(),
        ends_at: new Date(now + SEASON_DURATION_MS).toISOString(),
        status: 'active',
        fallback: true,
      };
    }

    if (activeRow) {
      activeSeasonCache = activeRow;
      return activeRow;
    }

    const { data: latest } = await supabase
      .from('ranked_seasons')
      .select('season_number')
      .order('season_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextNum = (Number(latest?.season_number) || 0) + 1;
    const now = new Date();
    const endsAt = new Date(now.getTime() + SEASON_DURATION_MS);

    const { data: created, error: createErr } = await supabase
      .from('ranked_seasons')
      .insert({
        season_number: nextNum,
        starts_at: now.toISOString(),
        ends_at: endsAt.toISOString(),
        status: 'active',
      })
      .select('*')
      .single();

    if (createErr || !created) {
      return {
        id: `fallback_season_${nextNum}`,
        season_number: nextNum,
        starts_at: now.toISOString(),
        ends_at: endsAt.toISOString(),
        status: 'active',
        fallback: true,
      };
    }

    activeSeasonCache = created;
    return created;
  } catch {
    const now = Date.now();
    return {
      id: 'fallback_season_1',
      season_number: 1,
      starts_at: new Date(now).toISOString(),
      ends_at: new Date(now + SEASON_DURATION_MS).toISOString(),
      status: 'active',
      fallback: true,
    };
  }
}

/**
 * Kiểm tra & tự động chốt mùa Đấu Hạng 2 tuần khi đã hết thời gian (hoặc force = true ở chế độ Dev).
 * - Trao thưởng Top 1: 15.000đ, Top 2: 10.000đ, Top 3: 5.000đ vào reward_points.
 * - Lưu bảng vàng `ranked_season_payouts`.
 * - Reset `rank_points` về 0 cho toàn server để mở mùa mới công bằng.
 */
export async function checkAndSettleRankedSeason({ force = false, onSettled = null } = {}) {
  if (!isSupabaseConfigured || !supabase || settleInProgress) {
    return { settled: false };
  }

  settleInProgress = true;
  try {
    const season = await ensureActiveRankedSeason();
    if (!season || season.fallback) return { settled: false };

    const endMs = new Date(season.ends_at).getTime();
    if (!force && Date.now() < endMs) {
      return { settled: false, season };
    }

    // Lấy Top 3 Đấu Hạng có điểm > 0
    const { data: topPlayers } = await supabase
      .from('players')
      .select('id, display_name, rank_points, wins')
      .gt('rank_points', 0)
      .order('rank_points', { ascending: false })
      .order('wins', { ascending: false })
      .limit(3);

    const payouts = [];
    const list = Array.isArray(topPlayers) ? topPlayers : [];

    for (let i = 0; i < list.length; i++) {
      const rankPos = i + 1;
      const prizeVnd = REWARD_RULES.RANKED_SEASON_PRIZES[rankPos] || 0;
      const p = list[i];
      if (!p || prizeVnd <= 0) continue;

      await adjustRewardPoints(p.id, prizeVnd, {
        source: 'ranked_season_top3',
        description: `🏆 Thưởng Top ${rankPos} Đấu Hạng Mùa ${season.season_number} (2 tuần): +${formatVnd(prizeVnd)}`,
        meta: { seasonNumber: season.season_number, rankPosition: rankPos, rankPoints: p.rank_points },
      });

      const entry = {
        season_id: season.id,
        season_number: season.season_number,
        rank_position: rankPos,
        player_id: p.id,
        display_name: p.display_name || 'Cao Thủ',
        rank_points: Number(p.rank_points) || 0,
        reward_vnd: prizeVnd,
      };
      payouts.push(entry);

      await supabase
        .from('ranked_season_payouts')
        .upsert(entry, { onConflict: 'season_id,rank_position' });
    }

    // Đánh dấu mùa cũ đã chốt
    await supabase
      .from('ranked_seasons')
      .update({ status: 'settled', settled_at: new Date().toISOString() })
      .eq('id', season.id);

    // Reset rank_points toàn server về 0 cho mùa mới
    await supabase.from('players').update({ rank_points: 0 }).gt('rank_points', 0);

    // Mở ngay mùa tiếp theo (14 ngày)
    const nextNum = Number(season.season_number) + 1;
    const now = new Date();
    const nextEndsAt = new Date(now.getTime() + SEASON_DURATION_MS);
    const { data: nextSeason } = await supabase
      .from('ranked_seasons')
      .insert({
        season_number: nextNum,
        starts_at: now.toISOString(),
        ends_at: nextEndsAt.toISOString(),
        status: 'active',
      })
      .select('*')
      .single();

    activeSeasonCache = nextSeason || null;

    const result = {
      settled: true,
      settledSeasonNumber: season.season_number,
      payouts,
      nextSeason,
    };

    if (typeof onSettled === 'function') {
      onSettled(result);
    }
    return result;
  } catch (err) {
    console.error('[RankedSeason] settle error:', err?.message);
    return { settled: false, error: err?.message };
  } finally {
    settleInProgress = false;
  }
}

/**
 * Tổng quan Mùa Đấu Hạng 2 tuần hiện tại + Bảng Vàng Top 3 mùa gần nhất.
 */
export async function getRankedSeasonOverview() {
  await checkAndSettleRankedSeason();
  const season = await ensureActiveRankedSeason();
  const endsMs = new Date(season.ends_at).getTime();
  const remainingMs = Math.max(0, endsMs - Date.now());

  let lastSeasonNumber = null;
  let lastPayouts = [];

  if (isSupabaseConfigured && supabase && !season.fallback) {
    try {
      const { data: settledRow } = await supabase
        .from('ranked_seasons')
        .select('id, season_number, settled_at')
        .eq('status', 'settled')
        .order('season_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (settledRow) {
        lastSeasonNumber = settledRow.season_number;
        const { data: rows } = await supabase
          .from('ranked_season_payouts')
          .select('*')
          .eq('season_id', settledRow.id)
          .order('rank_position', { ascending: true });
        lastPayouts = (rows || []).map((r) => ({
          rankPosition: r.rank_position,
          playerId: r.player_id,
          displayName: r.display_name,
          rankPoints: r.rank_points,
          rewardVnd: r.reward_vnd,
        }));
      }
    } catch {}
  }

  return {
    seasonNumber: Number(season.season_number) || 1,
    startsAt: season.starts_at,
    endsAt: season.ends_at,
    remainingMs,
    durationDays: REWARD_RULES.RANKED_SEASON_DAYS,
    prizes: REWARD_RULES.RANKED_SEASON_PRIZES,
    lastSeasonNumber,
    lastPayouts,
    needsSchema: Boolean(season.fallback),
  };
}
