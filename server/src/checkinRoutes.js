import express from 'express';
import {
  computeCheckinStatus,
  getCheckinRewardForDay,
  getGmt7TodayStr,
} from '../../shared/checkin.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import { applyExpGain, formatPublicProfile } from './progressionEngine.js';

const router = express.Router();

function requireSupabase(_req, res, next) {
  if (!isSupabaseConfigured || !supabase) {
    return res.status(503).json({
      ok: false,
      error: 'Server chưa cấu hình Supabase cho tính năng Điểm Danh 7 Ngày.',
    });
  }
  return next();
}

function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    return res.status(401).json({ ok: false, error: 'Vui lòng đăng nhập để điểm danh.' });
  }
  req.auth = decoded;
  return next();
}

/**
 * GET /api/checkin/status
 */
router.get('/checkin/status', requireSupabase, requireAuth, async (req, res) => {
  try {
    const { data: row, error } = await supabase
      .from('daily_checkins')
      .select('*')
      .eq('player_id', req.auth.playerId)
      .maybeSingle();

    if (error) {
      console.error('[Checkin] Status lookup error:', error.message);
      return res.status(500).json({ ok: false, error: 'Không tải được trạng thái điểm danh.' });
    }

    return res.json({
      ok: true,
      ...computeCheckinStatus(row),
    });
  } catch (err) {
    console.error('[Checkin] GET /checkin/status error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi tải điểm danh.' });
  }
});

/**
 * POST /api/checkin/claim
 */
router.post('/checkin/claim', requireSupabase, requireAuth, async (req, res) => {
  try {
    const playerId = req.auth.playerId;
    const todayStr = getGmt7TodayStr();

    const [{ data: checkinRow }, { data: playerRow, error: pErr }] = await Promise.all([
      supabase.from('daily_checkins').select('*').eq('player_id', playerId).maybeSingle(),
      supabase.from('players').select('*').eq('id', playerId).maybeSingle(),
    ]);

    if (pErr || !playerRow) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }

    const statusBefore = computeCheckinStatus(checkinRow, todayStr);
    if (!statusBefore.canClaimToday) {
      return res.status(400).json({
        ok: false,
        error: 'Bạn đã điểm danh hôm nay rồi! Hãy quay lại vào ngày mai (00:00 GMT+7).',
      });
    }

    const targetDay = statusBefore.nextClaimDay;
    const reward = getCheckinRewardForDay(targetDay);
    const nextTotal = statusBefore.totalCheckins + 1;

    const { error: upsertErr } = await supabase.from('daily_checkins').upsert(
      {
        player_id: playerId,
        current_day: targetDay,
        last_checkin_date: todayStr,
        total_checkins: nextTotal,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );

    if (upsertErr) {
      console.error('[Checkin] Upsert error:', upsertErr.message);
      return res.status(500).json({ ok: false, error: 'Không thể lưu điểm danh.' });
    }

    const levelCalc = applyExpGain(playerRow, reward.exp);
    const curGold =
      playerRow.gold === undefined || playerRow.gold === null
        ? 100
        : Math.max(0, Number(playerRow.gold) || 0);
    const curFreezes = Math.max(0, Number(playerRow.streak_freezes) || 0);

    const { data: updatedPlayer, error: upErr } = await supabase
      .from('players')
      .update({
        level: levelCalc.newLevel,
        exp: levelCalc.newExp,
        skill_points: levelCalc.newSkillPoints + reward.skillPoints,
        gold: curGold + reward.gold,
        streak_freezes: curFreezes + reward.streakFreezes,
      })
      .eq('id', playerId)
      .select('*')
      .single();

    if (upErr || !updatedPlayer) {
      return res.status(500).json({ ok: false, error: 'Không thể cộng quà điểm danh vào tài khoản.' });
    }

    const updatedStatus = computeCheckinStatus(
      {
        current_day: targetDay,
        last_checkin_date: todayStr,
        total_checkins: nextTotal,
      },
      todayStr
    );

    return res.json({
      ok: true,
      claimedDay: targetDay,
      reward,
      prevLevel: levelCalc.prevLevel,
      newLevel: levelCalc.newLevel,
      levelUp: levelCalc.levelUp,
      levelsGained: levelCalc.levelsGained,
      newlyUnlockedBackgrounds: levelCalc.newlyUnlockedBackgrounds,
      newlyUnlockedTiers: levelCalc.newlyUnlockedTiers,
      profile: formatPublicProfile(updatedPlayer),
      status: updatedStatus,
    });
  } catch (err) {
    console.error('[Checkin] POST /checkin/claim error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi nhận quà điểm danh.' });
  }
});

/**
 * POST /api/dev/checkin-reset
 * Cho phép test nhanh (?dev=1) điểm danh qua ngày tiếp theo ngay lập tức.
 */
router.post('/dev/checkin-reset', requireSupabase, requireAuth, async (req, res) => {
  try {
    const playerId = req.auth.playerId;
    const { data: row } = await supabase
      .from('daily_checkins')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle();

    const curDay = Math.max(0, Number(row?.current_day) || 0);
    const total = Math.max(0, Number(row?.total_checkins) || 0);

    await supabase.from('daily_checkins').upsert(
      {
        player_id: playerId,
        current_day: curDay,
        last_checkin_date: '2000-01-01',
        total_checkins: total,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );

    return res.json({
      ok: true,
      status: computeCheckinStatus({
        current_day: curDay,
        last_checkin_date: '2000-01-01',
        total_checkins: total,
      }),
    });
  } catch (err) {
    console.error('[Dev] checkin-reset error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi reset điểm danh dev.' });
  }
});

export default router;
