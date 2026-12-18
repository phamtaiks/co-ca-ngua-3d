import express from 'express';
import { BACKGROUND_LIST } from '../../shared/backgrounds.js';
import { getNewlyUnlockedTiers } from '../../shared/cosmetics.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import {
  claimMissionsForPlayer,
  syncAndFetchPlayerMissions,
} from './missionEngine.js';
import { loadPlayerSkillData } from './skillRoutes.js';

const router = express.Router();

function requireSupabase(_req, res, next) {
  if (!isSupabaseConfigured || !supabase) {
    return res.status(503).json({
      ok: false,
      error: 'Server chưa cấu hình Supabase để lưu Nhiệm Vụ.',
    });
  }
  return next();
}

function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    return res.status(401).json({ ok: false, error: 'Phiên đăng nhập không hợp lệ.' });
  }
  req.auth = decoded;
  return next();
}

/**
 * GET /api/missions
 */
router.get('/missions', requireSupabase, requireAuth, async (req, res) => {
  try {
    const data = await syncAndFetchPlayerMissions(req.auth.playerId, { markLogin: true });
    if (!data) {
      return res.status(404).json({ ok: false, error: 'Không tải được dữ liệu nhiệm vụ.' });
    }
    return res.json({
      ok: true,
      daily: data.daily,
      achievements: data.achievements,
      unclaimedCount: data.unclaimedCount,
      stats: data.stats,
      profile: data.profile,
    });
  } catch (err) {
    console.error('[Missions] GET /missions error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi tải nhiệm vụ.' });
  }
});

/**
 * POST /api/missions/claim
 * Body: { mission_key } (hoặc { missionKey })
 */
router.post('/missions/claim', requireSupabase, requireAuth, async (req, res) => {
  try {
    const key = String(req.body?.mission_key || req.body?.missionKey || '').trim();
    if (!key) {
      return res.status(400).json({ ok: false, error: 'Thiếu mã nhiệm vụ cần nhận quà.' });
    }

    const result = await claimMissionsForPlayer(req.auth.playerId, [key]);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (err) {
    console.error('[Missions] POST /missions/claim error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi nhận quà nhiệm vụ.' });
  }
});

/**
 * POST /api/missions/claim-all
 */
router.post('/missions/claim-all', requireSupabase, requireAuth, async (req, res) => {
  try {
    const result = await claimMissionsForPlayer(req.auth.playerId, []);
    if (!result.ok) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (err) {
    console.error('[Missions] POST /missions/claim-all error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi nhận nhanh nhiệm vụ.' });
  }
});

/**
 * POST /api/dev/set-level
 * Nút test nhanh (?dev=1): nhảy thẳng đến mốc Lv 10 / 20 / 30 để kiểm tra mở khóa Khung, Icon, Background & Thành Tựu.
 */
router.post('/dev/set-level', requireSupabase, requireAuth, async (req, res) => {
  try {
    const targetLevel = Math.max(1, Math.min(50, Number(req.body?.targetLevel) || 10));
    const { data: row, error: fetchErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', req.auth.playerId)
      .maybeSingle();

    if (fetchErr || !row) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }

    const prevLevel = Math.max(1, Number(row.level) || 1);
    const levelsGained = Math.max(0, targetLevel - prevLevel);
    const nextSkillPoints = (Number(row.skill_points) || 0) + levelsGained;

    const { error: upErr } = await supabase
      .from('players')
      .update({
        level: targetLevel,
        exp: 0,
        skill_points: nextSkillPoints,
      })
      .eq('id', req.auth.playerId);

    if (upErr) {
      return res.status(500).json({ ok: false, error: 'Không thể cập nhật cấp độ test.' });
    }

    const [missionsData, skillData] = await Promise.all([
      syncAndFetchPlayerMissions(req.auth.playerId, { markLogin: true }),
      loadPlayerSkillData(req.auth.playerId),
    ]);

    const newlyUnlockedTiers = getNewlyUnlockedTiers(prevLevel, targetLevel);
    const newlyUnlockedBackgrounds = BACKGROUND_LIST.filter(
      (bg) => bg.unlockLevel > prevLevel && bg.unlockLevel <= targetLevel
    ).map((bg) => ({
      id: bg.id,
      name: bg.name,
      icon: bg.icon,
      unlockLevel: bg.unlockLevel,
    }));

    return res.json({
      ok: true,
      prevLevel,
      newLevel: targetLevel,
      levelUp: targetLevel > prevLevel,
      levelsGained,
      newlyUnlockedTiers,
      newlyUnlockedBackgrounds,
      profile: missionsData?.profile || skillData.profile,
      skillLevels: skillData.skillLevels,
      missions: missionsData
        ? {
            daily: missionsData.daily,
            achievements: missionsData.achievements,
            unclaimedCount: missionsData.unclaimedCount,
          }
        : null,
    });
  } catch (err) {
    console.error('[Dev] set-level error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi đặt cấp độ test.' });
  }
});

export default router;
