import express from 'express';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import {
  devAddFriendshipStreak,
  emitToPlayer,
  fetchDirectMessages,
  fetchWorldChatHistory,
  findFriendshipBetween,
  getFriendsOverview,
  searchPlayersByQuery,
} from './socialEngine.js';

export function createSocialRouter(io) {
  const router = express.Router();

  function requireSupabase(_req, res, next) {
    if (!isSupabaseConfigured || !supabase) {
      return res.status(503).json({
        ok: false,
        error: 'Server chưa cấu hình Supabase cho tính năng Mạng Xã Hội.',
      });
    }
    return next();
  }

  function requireAuth(req, res, next) {
    const header = String(req.headers.authorization || '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const decoded = verifyAuthToken(token);
    if (!decoded) {
      return res.status(401).json({ ok: false, error: 'Vui lòng đăng nhập để dùng tính năng này.' });
    }
    req.auth = decoded;
    return next();
  }

  // GET /api/social/world-chat (mở cho cả khách xem 50 tin gần nhất)
  router.get('/social/world-chat', async (_req, res) => {
    try {
      const messages = await fetchWorldChatHistory(50);
      return res.json({ ok: true, messages });
    } catch (err) {
      console.error('[Social] world-chat error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải Chat Thế Giới.' });
    }
  });

  // GET /api/social/search?q=...
  router.get('/social/search', requireSupabase, requireAuth, async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const players = await searchPlayersByQuery(q, req.auth.playerId);
      return res.json({ ok: true, players });
    } catch (err) {
      console.error('[Social] search error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tìm kiếm người chơi.' });
    }
  });

  // GET /api/social/friends
  router.get('/social/friends', requireSupabase, requireAuth, async (req, res) => {
    try {
      const data = await getFriendsOverview(req.auth.playerId);
      return res.json({ ok: true, ...data });
    } catch (err) {
      console.error('[Social] friends error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải danh sách bạn bè.' });
    }
  });

  // POST /api/social/friends/request { targetPlayerId }
  router.post('/social/friends/request', requireSupabase, requireAuth, async (req, res) => {
    try {
      const targetPlayerId = String(req.body?.targetPlayerId || '').trim();
      const me = req.auth.playerId;

      if (!targetPlayerId || targetPlayerId === me) {
        return res.status(400).json({ ok: false, error: 'Người chơi mục tiêu không hợp lệ.' });
      }

      const existing = await findFriendshipBetween(me, targetPlayerId);
      if (existing) {
        if (existing.status === 'accepted') {
          return res.status(400).json({ ok: false, error: 'Hai bạn đã là bạn bè rồi!' });
        }
        return res.status(400).json({ ok: false, error: 'Đã có lời mời kết bạn đang chờ giữa hai người.' });
      }

      const { data: inserted, error } = await supabase
        .from('friendships')
        .insert({
          requester_id: me,
          addressee_id: targetPlayerId,
          status: 'pending',
        })
        .select('*')
        .single();

      if (error || !inserted) {
        return res.status(500).json({ ok: false, error: 'Không thể gửi lời mời kết bạn.' });
      }

      const { data: senderRow } = await supabase
        .from('players')
        .select('id, display_name, level')
        .eq('id', me)
        .maybeSingle();

      emitToPlayer(io, targetPlayerId, 'social:friend_request', {
        friendshipId: inserted.id,
        fromPlayerId: me,
        fromDisplayName: senderRow?.display_name || 'Chiến Binh',
        fromLevel: senderRow?.level || 1,
      });

      const overview = await getFriendsOverview(me);
      return res.json({ ok: true, friendship: inserted, ...overview });
    } catch (err) {
      console.error('[Social] friend request error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi gửi lời mời kết bạn.' });
    }
  });

  // POST /api/social/friends/respond { friendshipId, action: 'accept' | 'decline' }
  router.post('/social/friends/respond', requireSupabase, requireAuth, async (req, res) => {
    try {
      const friendshipId = String(req.body?.friendshipId || '').trim();
      const action = String(req.body?.action || '').trim();
      const me = req.auth.playerId;

      if (!friendshipId || !['accept', 'decline'].includes(action)) {
        return res.status(400).json({ ok: false, error: 'Yêu cầu phản hồi không hợp lệ.' });
      }

      const { data: row } = await supabase
        .from('friendships')
        .select('*')
        .eq('id', friendshipId)
        .maybeSingle();

      if (!row || row.addressee_id !== me || row.status !== 'pending') {
        return res.status(404).json({ ok: false, error: 'Không tìm thấy lời mời kết bạn phù hợp.' });
      }

      if (action === 'decline') {
        await supabase.from('friendships').delete().eq('id', friendshipId);
      } else {
        await supabase
          .from('friendships')
          .update({ status: 'accepted', updated_at: new Date().toISOString() })
          .eq('id', friendshipId);

        const { data: meRow } = await supabase
          .from('players')
          .select('id, display_name, level')
          .eq('id', me)
          .maybeSingle();

        emitToPlayer(io, row.requester_id, 'social:friend_accepted', {
          friendshipId,
          byPlayerId: me,
          byDisplayName: meRow?.display_name || 'Chiến Binh',
        });
      }

      const overview = await getFriendsOverview(me);
      return res.json({ ok: true, action, ...overview });
    } catch (err) {
      console.error('[Social] friend respond error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi phản hồi kết bạn.' });
    }
  });

  // DELETE /api/social/friends/:id (nhận friendshipId hoặc friendPlayerId)
  router.delete('/social/friends/:id', requireSupabase, requireAuth, async (req, res) => {
    try {
      const idParam = String(req.params.id || '').trim();
      const me = req.auth.playerId;

      let { data: row } = await supabase
        .from('friendships')
        .select('*')
        .eq('id', idParam)
        .maybeSingle();

      if (!row) {
        row = await findFriendshipBetween(me, idParam);
      }

      if (!row || (row.requester_id !== me && row.addressee_id !== me)) {
        return res.status(404).json({ ok: false, error: 'Không tìm thấy quan hệ bạn bè.' });
      }

      const otherId = row.requester_id === me ? row.addressee_id : row.requester_id;
      await supabase.from('friendships').delete().eq('id', row.id);
      emitToPlayer(io, otherId, 'social:friend_removed', { byPlayerId: me });

      const overview = await getFriendsOverview(me);
      return res.json({ ok: true, ...overview });
    } catch (err) {
      console.error('[Social] friend delete error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi hủy kết bạn.' });
    }
  });

  // GET /api/social/dm/:friendId
  router.get('/social/dm/:friendId', requireSupabase, requireAuth, async (req, res) => {
    try {
      const friendId = String(req.params.friendId || '').trim();
      const result = await fetchDirectMessages(req.auth.playerId, friendId, 50);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Social] dm fetch error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải tin nhắn riêng.' });
    }
  });

  // POST /api/dev/add-streak { friendId, days } (?dev=1 test lửa chuỗi)
  router.post('/dev/add-streak', requireSupabase, requireAuth, async (req, res) => {
    try {
      const friendId = String(req.body?.friendId || '').trim();
      const days = Number(req.body?.days) || 1;
      const resData = await devAddFriendshipStreak(req.auth.playerId, friendId, days);
      if (!resData.ok) return res.status(400).json(resData);

      emitToPlayer(io, friendId, 'social:streak_updated', {
        friendId: req.auth.playerId,
        ...resData,
      });
      emitToPlayer(io, req.auth.playerId, 'social:streak_updated', {
        friendId,
        ...resData,
      });

      return res.json(resData);
    } catch (err) {
      console.error('[Dev] add-streak error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi cộng ngày chuỗi test.' });
    }
  });

  return router;
}
