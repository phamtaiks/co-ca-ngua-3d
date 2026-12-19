import express from 'express';
import { getCosmeticTierByLevel } from '../../shared/cosmetics.js';
import { getRankTier } from '../../shared/rank.js';
import { getStreakTier } from '../../shared/social.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import { computeStreakDisplay } from './socialEngine.js';
import {
  checkAndSettleRankedSeason,
  getRankedSeasonOverview,
} from './rankedSeasonEngine.js';

const router = express.Router();

function getOptionalPlayerId(req) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  return decoded?.playerId || null;
}

function buildEntryFromPlayer(row, rank, value, valueLabel, extra = {}) {
  const level = Math.max(1, Number(row.level) || 1);
  const rankPoints = Math.max(0, Number(row.rank_points) || 0);
  return {
    rank,
    playerId: row.id,
    username: row.username,
    displayName: row.display_name,
    level,
    cosmetic: getCosmeticTierByLevel(level),
    rankPoints,
    rankTier: getRankTier(rankPoints),
    wins: Math.max(0, Number(row.wins) || 0),
    matches: Math.max(0, Number(row.matches) || 0),
    value,
    valueLabel,
    ...extra,
  };
}

/**
 * GET /api/leaderboard?type=rank|level|kicks|streak
 */
router.get('/leaderboard', async (req, res) => {
  const rawType = String(req.query?.type || 'rank').trim().toLowerCase();
  const type = ['rank', 'level', 'kicks', 'streak'].includes(rawType) ? rawType : 'rank';
  const myPlayerId = getOptionalPlayerId(req);

  if (!isSupabaseConfigured || !supabase) {
    const season = type === 'rank' ? await getRankedSeasonOverview() : null;
    return res.json({
      ok: true,
      type,
      entries: [],
      myRank: null,
      season,
      offline: true,
    });
  }

  try {
    // 1. TOP CAO THỦ RANK
    if (type === 'rank') {
      const { data: rows, error } = await supabase
        .from('players')
        .select('id, username, display_name, level, rank_points, wins, matches')
        .order('rank_points', { ascending: false })
        .order('wins', { ascending: false })
        .limit(50);

      if (error) {
        return res.status(500).json({ ok: false, error: 'Lỗi tải BXH Đấu Hạng.' });
      }

      const entries = (rows || []).map((r, idx) => {
        const rp = Math.max(0, Number(r.rank_points) || 0);
        return buildEntryFromPlayer(r, idx + 1, rp, `${rp} ĐR`);
      });

      let myRank = myPlayerId ? entries.find((e) => e.playerId === myPlayerId) || null : null;
      if (myPlayerId && !myRank) {
        const { data: me } = await supabase
          .from('players')
          .select('id, username, display_name, level, rank_points, wins, matches')
          .eq('id', myPlayerId)
          .maybeSingle();
        if (me) {
          const myPoints = Math.max(0, Number(me.rank_points) || 0);
          const { count } = await supabase
            .from('players')
            .select('id', { count: 'exact', head: true })
            .gt('rank_points', myPoints);
          myRank = buildEntryFromPlayer(me, (count || 0) + 1, myPoints, `${myPoints} ĐR`);
        }
      }

      const season = await getRankedSeasonOverview();
      return res.json({ ok: true, type, entries, myRank, season });
    }

    // 2. TOP CẤP ĐỘ
    if (type === 'level') {
      const { data: rows, error } = await supabase
        .from('players')
        .select('id, username, display_name, level, exp, rank_points, wins, matches')
        .order('level', { ascending: false })
        .order('exp', { ascending: false })
        .limit(50);

      if (error) {
        return res.status(500).json({ ok: false, error: 'Lỗi tải BXH Cấp Độ.' });
      }

      const entries = (rows || []).map((r, idx) => {
        const lv = Math.max(1, Number(r.level) || 1);
        return buildEntryFromPlayer(r, idx + 1, lv, `Lv.${lv}`);
      });

      let myRank = myPlayerId ? entries.find((e) => e.playerId === myPlayerId) || null : null;
      if (myPlayerId && !myRank) {
        const { data: me } = await supabase
          .from('players')
          .select('id, username, display_name, level, exp, rank_points, wins, matches')
          .eq('id', myPlayerId)
          .maybeSingle();
        if (me) {
          const myLv = Math.max(1, Number(me.level) || 1);
          const { count } = await supabase
            .from('players')
            .select('id', { count: 'exact', head: true })
            .gt('level', myLv);
          myRank = buildEntryFromPlayer(me, (count || 0) + 1, myLv, `Lv.${myLv}`);
        }
      }

      const season = await getRankedSeasonOverview();
      return res.json({ ok: true, type, entries, myRank, season });
    }

    // 3. TOP ĐÁ NGỰA
    if (type === 'kicks') {
      const { data: statRows, error } = await supabase
        .from('player_stats')
        .select('player_id, total_kicks, total_wins, total_matches')
        .order('total_kicks', { ascending: false })
        .limit(50);

      if (error) {
        return res.status(500).json({ ok: false, error: 'Lỗi tải BXH Đá Ngựa.' });
      }

      const pIds = (statRows || []).map((s) => s.player_id);
      const { data: pRows } =
        pIds.length > 0
          ? await supabase
              .from('players')
              .select('id, username, display_name, level, rank_points, wins, matches')
              .in('id', pIds)
          : { data: [] };

      const pMap = new Map((pRows || []).map((p) => [p.id, p]));
      const entries = [];
      let rankCounter = 1;
      for (const s of statRows || []) {
        const p = pMap.get(s.player_id);
        if (!p) continue;
        const kicks = Math.max(0, Number(s.total_kicks) || 0);
        entries.push(buildEntryFromPlayer(p, rankCounter++, kicks, `💥 ${kicks} lần`));
      }

      let myRank = myPlayerId ? entries.find((e) => e.playerId === myPlayerId) || null : null;
      if (myPlayerId && !myRank) {
        const [{ data: me }, { data: myStat }] = await Promise.all([
          supabase
            .from('players')
            .select('id, username, display_name, level, rank_points, wins, matches')
            .eq('id', myPlayerId)
            .maybeSingle(),
          supabase
            .from('player_stats')
            .select('total_kicks')
            .eq('player_id', myPlayerId)
            .maybeSingle(),
        ]);
        if (me) {
          const myKicks = Math.max(0, Number(myStat?.total_kicks) || 0);
          const { count } = await supabase
            .from('player_stats')
            .select('player_id', { count: 'exact', head: true })
            .gt('total_kicks', myKicks);
          myRank = buildEntryFromPlayer(me, (count || 0) + 1, myKicks, `💥 ${myKicks} lần`);
        }
      }

      const season = await getRankedSeasonOverview();
      return res.json({ ok: true, type, entries, myRank, season });
    }

    // 4. TOP CHUỖI LỬA 🔥
    const { data: relRows, error } = await supabase
      .from('friendships')
      .select('id, requester_id, addressee_id, streak_count, streak_best, streak_last_date')
      .eq('status', 'accepted')
      .gt('streak_count', 0)
      .order('streak_count', { ascending: false })
      .order('streak_best', { ascending: false })
      .limit(120);

    if (error) {
      return res.status(500).json({ ok: false, error: 'Lỗi tải BXH Chuỗi Lửa.' });
    }

    const activePairs = [];
    const playerBestMap = new Map(); // playerId -> best active streak record

    for (const r of relRows || []) {
      const disp = computeStreakDisplay({
        streakCount: r.streak_count,
        streakBest: r.streak_best,
        streakLastDate: r.streak_last_date,
      });
      const score = disp.streakCount > 0 ? disp.streakCount : Math.max(0, Number(r.streak_best) || 0);
      if (score <= 0) continue;

      activePairs.push({
        requesterId: r.requester_id,
        addresseeId: r.addressee_id,
        streakCount: disp.streakCount,
        streakBest: disp.streakBest,
        effectiveDays: score,
        isActive: disp.streakCount > 0,
      });
    }

    const allIds = new Set();
    for (const pair of activePairs) {
      allIds.add(pair.requesterId);
      allIds.add(pair.addresseeId);
    }
    if (myPlayerId) allIds.add(myPlayerId);

    const { data: pRows } =
      allIds.size > 0
        ? await supabase
            .from('players')
            .select('id, username, display_name, level, rank_points, wins, matches')
            .in('id', Array.from(allIds))
        : { data: [] };

    const pMap = new Map((pRows || []).map((p) => [p.id, p]));

    for (const pair of activePairs) {
      for (const [uid, partnerId] of [
        [pair.requesterId, pair.addresseeId],
        [pair.addresseeId, pair.requesterId],
      ]) {
        const cur = playerBestMap.get(uid);
        if (!cur || pair.effectiveDays > cur.effectiveDays) {
          playerBestMap.set(uid, {
            playerId: uid,
            partnerName: pMap.get(partnerId)?.display_name || 'Bạn bè',
            effectiveDays: pair.effectiveDays,
            streakCount: pair.streakCount,
            streakBest: pair.streakBest,
            isActive: pair.isActive,
          });
        }
      }
    }

    const sortedList = Array.from(playerBestMap.values()).sort(
      (a, b) => b.effectiveDays - a.effectiveDays || b.streakBest - a.streakBest
    );

    const entries = sortedList
      .slice(0, 50)
      .map((item, idx) => {
        const p = pMap.get(item.playerId);
        if (!p) return null;
        const tier = getStreakTier(item.effectiveDays);
        return buildEntryFromPlayer(
          p,
          idx + 1,
          item.effectiveDays,
          `${tier.icon || '🔥'} ${item.effectiveDays} ngày`,
          {
            partnerName: item.partnerName,
            streakTier: tier,
            isActiveStreak: item.isActive,
          }
        );
      })
      .filter(Boolean);

    let myRank = myPlayerId ? entries.find((e) => e.playerId === myPlayerId) || null : null;
    if (myPlayerId && !myRank) {
      const me = pMap.get(myPlayerId);
      const myRec = playerBestMap.get(myPlayerId);
      if (me) {
        const days = myRec?.effectiveDays || 0;
        const tier = getStreakTier(days);
        const rankPos = myRec
          ? sortedList.findIndex((s) => s.playerId === myPlayerId) + 1
          : sortedList.length + 1;
        myRank = buildEntryFromPlayer(
          me,
          rankPos,
          days,
          days > 0 ? `${tier.icon || '🔥'} ${days} ngày` : 'Chưa có chuỗi',
          {
            partnerName: myRec?.partnerName || null,
            streakTier: tier,
          }
        );
      }
    }

    return res.json({ ok: true, type, entries, myRank });
  } catch (err) {
    console.error('[Leaderboard] GET /leaderboard error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi tải Bảng Xếp Hạng.' });
  }
});

/**
 * POST /api/leaderboard/dev-settle-season (?dev=1 test chốt mùa Đấu Hạng 2 tuần & trao thưởng Top 3)
 */
router.post('/leaderboard/dev-settle-season', async (req, res) => {
  const myPlayerId = getOptionalPlayerId(req);
  if (!myPlayerId) {
    return res.status(401).json({ ok: false, error: 'Cần đăng nhập để chạy test chốt mùa.' });
  }
  const settled = await checkAndSettleRankedSeason({ force: true });
  const season = await getRankedSeasonOverview();
  return res.json({ ok: true, settled, season });
});

export default router;
