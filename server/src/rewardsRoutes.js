import express from 'express';
import { FEEDBACK_CATEGORIES, formatVnd, REWARD_RULES } from '../../shared/rewards.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import { formatPublicProfile } from './progressionEngine.js';
import {
  adjustRewardPoints,
  claimDailyStreakReward,
  createRedemptionRequest,
  fetchRewardsOverview,
  unlockAdMatchSlot,
} from './rewardsEngine.js';

const router = express.Router();
const lastFeedbackAt = new Map();

function requireSupabase(_req, res, next) {
  if (!isSupabaseConfigured || !supabase) {
    return res.status(503).json({
      ok: false,
      error: 'Server chưa cấu hình Supabase cho hệ thống Điểm Thưởng & Phản Hồi.',
    });
  }
  return next();
}

function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    return res.status(401).json({ ok: false, error: 'Vui lòng đăng nhập để sử dụng tính năng này.' });
  }
  req.auth = decoded;
  return next();
}

function optionalAuth(req, _res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  req.auth = verifyAuthToken(token);
  return next();
}

/**
 * GET /api/rewards/overview
 */
router.get('/rewards/overview', requireSupabase, requireAuth, async (req, res) => {
  try {
    const overview = await fetchRewardsOverview(req.auth.playerId);
    if (!overview) {
      return res.status(404).json({ ok: false, error: 'Không tải được dữ liệu điểm thưởng.' });
    }
    return res.json({ ok: true, ...overview });
  } catch (err) {
    console.error('[Rewards] GET /overview error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi tải trung tâm thưởng.' });
  }
});

/**
 * POST /api/rewards/streak-claim
 * Nhận thưởng giữ chuỗi hàng ngày (Ngày 1-6: 500đ/bạn max 3k; Ngày 7: 2k)
 */
router.post('/rewards/streak-claim', requireSupabase, requireAuth, async (req, res) => {
  try {
    const result = await claimDailyStreakReward(req.auth.playerId);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    const [{ data: playerRow }, overview] = await Promise.all([
      supabase.from('players').select('*').eq('id', req.auth.playerId).maybeSingle(),
      fetchRewardsOverview(req.auth.playerId),
    ]);
    return res.json({
      ok: true,
      amount: result.amount,
      dayIndex: result.dayIndex,
      activeFriends: result.activeFriends,
      profile: formatPublicProfile(playerRow),
      overview,
    });
  } catch (err) {
    console.error('[Rewards] POST /streak-claim error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi nhận thưởng giữ chuỗi.' });
  }
});

/**
 * POST /api/rewards/ad-match
 * Mở khóa +1 lượt chơi nhận thưởng bằng Xem Quảng Cáo (tối đa 5 lượt QC/ngày)
 */
router.post('/rewards/ad-match', requireSupabase, requireAuth, async (req, res) => {
  try {
    const result = await unlockAdMatchSlot(req.auth.playerId);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    return res.json({
      ok: true,
      quota: result.quota,
      profile: formatPublicProfile(result.playerRow),
      message: `📺 Đã mở thêm +1 lượt chơi nhận thưởng! (${result.quota.adUnlocked}/${REWARD_RULES.DAILY_AD_MATCHES_MAX} lượt QC hôm nay)`,
    });
  } catch (err) {
    console.error('[Rewards] POST /ad-match error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi mở thêm lượt xem quảng cáo.' });
  }
});

/**
 * POST /api/rewards/redeem
 * Đổi thưởng 100k / 200k / 300k (Card hoặc Chuyển khoản)
 */
router.post('/rewards/redeem', requireSupabase, requireAuth, async (req, res) => {
  try {
    const result = await createRedemptionRequest(req.auth.playerId, req.body || {});
    if (!result.ok) {
      return res.status(400).json(result);
    }
    const [{ data: playerRow }, overview] = await Promise.all([
      supabase.from('players').select('*').eq('id', req.auth.playerId).maybeSingle(),
      fetchRewardsOverview(req.auth.playerId),
    ]);
    return res.json({
      ok: true,
      request: result.request,
      profile: formatPublicProfile(playerRow),
      overview,
      message: `✅ Đã gửi yêu cầu đổi ${formatVnd(result.request.amount)} thành công! Đơn đang chờ duyệt.`,
    });
  } catch (err) {
    console.error('[Rewards] POST /redeem error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi tạo yêu cầu đổi thưởng.' });
  }
});

/**
 * POST /api/dev/add-reward-points (chỉ dùng test nhanh khi bật ?dev=1)
 */
router.post('/dev/add-reward-points', requireSupabase, requireAuth, async (req, res) => {
  try {
    const addVnd = Math.min(500000, Math.max(1000, Number(req.body?.amount ?? 100000) || 100000));
    const adj = await adjustRewardPoints(req.auth.playerId, addVnd, {
      source: 'dev_test',
      description: `⚡ [DEV] Cộng nhanh ${formatVnd(addVnd)} để test đổi thưởng`,
    });
    if (!adj.ok) {
      return res.status(400).json(adj);
    }
    const overview = await fetchRewardsOverview(req.auth.playerId);
    return res.json({
      ok: true,
      added: adj.delta,
      profile: formatPublicProfile(adj.playerRow),
      overview,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Lỗi dev add reward points.' });
  }
});

/**
 * GET /api/feedback/me — Xem danh sách phản hồi đã gửi
 */
router.get('/feedback/me', requireSupabase, requireAuth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('feedback_reports')
      .select('*')
      .eq('player_id', req.auth.playerId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) {
      return res.status(500).json({ ok: false, error: 'Không tải được lịch sử phản hồi.' });
    }
    return res.json({ ok: true, reports: data || [] });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Lỗi tải phản hồi.' });
  }
});

/**
 * POST /api/feedback — Gửi phản hồi / báo lỗi / tố cáo clone (hỗ trợ cả Khách và Tài khoản)
 */
router.post('/feedback', requireSupabase, optionalAuth, async (req, res) => {
  try {
    const key = req.auth?.playerId || req.ip || 'guest';
    const now = Date.now();
    if (now - (lastFeedbackAt.get(key) || 0) < 15000) {
      return res.status(429).json({
        ok: false,
        error: 'Bạn vừa gửi phản hồi! Vui lòng chờ 15 giây trước khi gửi tiếp.',
      });
    }

    const validCats = new Set(FEEDBACK_CATEGORIES.map((c) => c.id));
    const category = validCats.has(req.body?.category) ? req.body.category : 'suggestion';
    const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating) || 5)));
    const title = String(req.body?.title || '').trim().slice(0, 100);
    const content = String(req.body?.content || '').trim().slice(0, 1000);
    const deviceInfo = String(req.body?.deviceInfo || '').trim().slice(0, 260);

    if (title.length < 3 || content.length < 6) {
      return res.status(400).json({
        ok: false,
        error: 'Vui lòng nhập tiêu đề (tối thiểu 3 ký tự) và nội dung phản hồi chi tiết hơn.',
      });
    }

    let playerName = String(req.body?.playerName || 'Khách').trim().slice(0, 30);
    if (req.auth?.playerId) {
      const { data: pRow } = await supabase
        .from('players')
        .select('display_name')
        .eq('id', req.auth.playerId)
        .maybeSingle();
      if (pRow?.display_name) playerName = pRow.display_name;
    }

    const { data: created, error } = await supabase
      .from('feedback_reports')
      .insert({
        player_id: req.auth?.playerId || null,
        player_name: playerName,
        category,
        rating,
        title,
        content,
        device_info: deviceInfo || null,
        status: 'open',
      })
      .select('*')
      .single();

    if (error || !created) {
      return res.status(500).json({ ok: false, error: 'Không thể lưu phản hồi lên hệ thống.' });
    }

    lastFeedbackAt.set(key, now);
    return res.status(201).json({
      ok: true,
      report: created,
      message: '💌 Cảm ơn bạn! Phản hồi của bạn đã được ghi nhận để đội ngũ nâng cấp game.',
    });
  } catch (err) {
    console.error('[Feedback] POST error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi gửi phản hồi.' });
  }
});

export default router;
