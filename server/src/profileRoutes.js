import express from 'express';
import { getCosmeticTierByLevel } from '../../shared/cosmetics.js';
import { getRankTier } from '../../shared/rank.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import { findFriendshipBetween } from './socialEngine.js';

const router = express.Router();

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getOptionalViewerId(req) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  return decoded?.playerId || null;
}

/**
 * Ghi 1 bản ghi lịch sử đấu vào bảng public.match_history sau khi kết thúc trận.
 */
export async function recordMatchHistoryEntry({
  playerId,
  roomCode,
  faction,
  placement = 4,
  isRanked = false,
  kicks = 0,
  skillsCast = 0,
  expGained = 0,
  goldGained = 0,
  rankDelta = 0,
}) {
  if (!playerId || !isSupabaseConfigured || !supabase) return false;

  try {
    const { error } = await supabase.from('match_history').insert({
      player_id: playerId,
      room_code: String(roomCode || '-----').slice(0, 12),
      faction: String(faction || 'tutien'),
      placement: Math.max(1, Math.min(4, Number(placement) || 4)),
      is_ranked: Boolean(isRanked),
      kicks: Math.max(0, Number(kicks) || 0),
      skills_cast: Math.max(0, Number(skillsCast) || 0),
      exp_gained: Math.max(0, Number(expGained) || 0),
      gold_gained: Math.max(0, Number(goldGained) || 0),
      rank_delta: Number(rankDelta) || 0,
    });
    if (error) {
      console.error('[MatchHistory] Insert error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[MatchHistory] Exception:', err);
    return false;
  }
}

/**
 * GET /api/profile/:playerId
 * Trả về thông tin công khai của người chơi + thống kê tích lũy + 20 trận gần nhất.
 */
router.get('/profile/:playerId', async (req, res, next) => {
  const targetId = String(req.params.playerId || '').trim();
  if (targetId === 'me' || targetId === 'background') {
    return next();
  }

  if (!isSupabaseConfigured || !supabase) {
    return res.status(503).json({
      ok: false,
      error: 'Server chưa cấu hình Supabase để xem hồ sơ người chơi.',
    });
  }

  if (!UUID_REGEX.test(targetId)) {
    return res.status(400).json({ ok: false, error: 'ID người chơi không hợp lệ.' });
  }

  try {
    const viewerId = getOptionalViewerId(req);

    const [{ data: playerRow, error: pErr }, { data: statsRow }, { data: historyRows }] =
      await Promise.all([
        supabase
          .from('players')
          .select(
            'id, username, display_name, level, exp, wins, matches, rank_points, equipped_dice, equipped_trail, selected_bg, created_at'
          )
          .eq('id', targetId)
          .maybeSingle(),
        supabase.from('player_stats').select('*').eq('player_id', targetId).maybeSingle(),
        supabase
          .from('match_history')
          .select('*')
          .eq('player_id', targetId)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

    if (pErr) {
      return res.status(500).json({ ok: false, error: 'Lỗi tải hồ sơ người chơi.' });
    }
    if (!playerRow) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy người chơi này.' });
    }

    let relation = 'none';
    if (viewerId) {
      if (viewerId === targetId) {
        relation = 'self';
      } else {
        const rel = await findFriendshipBetween(viewerId, targetId);
        if (rel) {
          if (rel.status === 'accepted') relation = 'accepted';
          else relation = rel.requester_id === viewerId ? 'pending_sent' : 'pending_received';
        }
      }
    }

    const level = Math.max(1, Number(playerRow.level) || 1);
    const rankPoints = Math.max(0, Number(playerRow.rank_points) || 0);
    const wins = Math.max(0, Number(playerRow.wins) || 0);
    const matches = Math.max(0, Number(playerRow.matches) || 0);
    const winRate = matches > 0 ? Math.round((wins / matches) * 100) : 0;

    return res.json({
      ok: true,
      relation,
      profile: {
        id: playerRow.id,
        username: playerRow.username,
        displayName: playerRow.display_name,
        level,
        cosmetic: getCosmeticTierByLevel(level),
        rankPoints,
        rankTier: getRankTier(rankPoints),
        wins,
        matches,
        winRate,
        equippedDice: playerRow.equipped_dice || 'classic',
        equippedTrail: playerRow.equipped_trail || 'none',
        selectedBg: playerRow.selected_bg || 'default_four_realms',
        createdAt: playerRow.created_at,
      },
      stats: {
        totalKicks: Math.max(0, Number(statsRow?.total_kicks) || 0),
        totalWins: Math.max(0, Number(statsRow?.total_wins) || wins),
        totalMatches: Math.max(0, Number(statsRow?.total_matches) || matches),
        totalSkillsCast: Math.max(0, Number(statsRow?.total_skills_cast) || 0),
      },
      matchHistory: (historyRows || []).map((h) => ({
        id: h.id,
        roomCode: h.room_code,
        faction: h.faction,
        placement: h.placement,
        isRanked: Boolean(h.is_ranked),
        kicks: h.kicks || 0,
        skillsCast: h.skills_cast || 0,
        expGained: h.exp_gained || 0,
        goldGained: h.gold_gained || 0,
        rankDelta: h.rank_delta || 0,
        createdAt: h.created_at,
      })),
    });
  } catch (err) {
    console.error('[Profile] GET /profile/:playerId error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi soi hồ sơ.' });
  }
});

export default router;
