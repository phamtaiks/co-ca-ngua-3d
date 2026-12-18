import { getCosmeticTierByLevel } from '../../shared/cosmetics.js';
import { getStreakTier } from '../../shared/social.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';

// ================= PRESENCE MANAGER (IN-MEMORY) =================
/** @type {Map<string, { sockets: Set<string>, status: 'online' | 'in_match', roomCode: string | null }>} */
const presenceMap = new Map();

export function registerPlayerSocket(playerId, socketId) {
  if (!playerId || !socketId) return;
  let entry = presenceMap.get(playerId);
  if (!entry) {
    entry = { sockets: new Set(), status: 'online', roomCode: null };
    presenceMap.set(playerId, entry);
  }
  entry.sockets.add(socketId);
}

export function unregisterPlayerSocket(playerId, socketId) {
  if (!playerId || !socketId) return false;
  const entry = presenceMap.get(playerId);
  if (!entry) return false;
  entry.sockets.delete(socketId);
  if (entry.sockets.size === 0) {
    presenceMap.delete(playerId);
    return true; // Đã chuyển sang offline
  }
  return false;
}

export function setPlayerPresenceState(playerId, status = 'online', roomCode = null) {
  if (!playerId) return;
  const entry = presenceMap.get(playerId);
  if (!entry) return;
  entry.status = status === 'in_match' ? 'in_match' : 'online';
  entry.roomCode = roomCode || null;
}

export function getPlayerPresence(playerId) {
  if (!playerId) return { status: 'offline', roomCode: null };
  const entry = presenceMap.get(playerId);
  if (!entry || entry.sockets.size === 0) {
    return { status: 'offline', roomCode: null };
  }
  return { status: entry.status, roomCode: entry.roomCode };
}

export function getPlayerSocketIds(playerId) {
  const entry = presenceMap.get(playerId);
  return entry ? Array.from(entry.sockets) : [];
}

export function emitToPlayer(io, playerId, event, payload) {
  for (const sid of getPlayerSocketIds(playerId)) {
    io.to(sid).emit(event, payload);
  }
}

// ================= TIKTOK STREAK MATH (GMT+7) =================
const GMT7_OFFSET_MS = 7 * 3600 * 1000;

export function getGmt7DateParts(nowMs = Date.now()) {
  const vnDate = new Date(nowMs + GMT7_OFFSET_MS);
  const dateStr = vnDate.toISOString().slice(0, 10);
  const yesterdayStr = new Date(nowMs + GMT7_OFFSET_MS - 86400000).toISOString().slice(0, 10);
  const twoDaysAgoStr = new Date(nowMs + GMT7_OFFSET_MS - 2 * 86400000).toISOString().slice(0, 10);
  const hour = vnDate.getUTCHours();
  return { dateStr, yesterdayStr, twoDaysAgoStr, hour };
}

export function computeNextStreak(
  { streakCount = 0, streakBest = 0, streakLastDate = null, canUseFreeze = false },
  nowMs = Date.now()
) {
  const { dateStr, yesterdayStr, twoDaysAgoStr } = getGmt7DateParts(nowMs);
  const lastStr = streakLastDate ? String(streakLastDate).slice(0, 10) : null;
  const curCount = Math.max(0, Number(streakCount) || 0);
  const curBest = Math.max(0, Number(streakBest) || 0);

  if (lastStr === dateStr) {
    return {
      changed: false,
      usedFreeze: false,
      streakCount: Math.max(1, curCount),
      streakBest: Math.max(curBest, curCount),
      streakLastDate: dateStr,
    };
  }

  if (lastStr === yesterdayStr) {
    const nextCount = curCount + 1;
    return {
      changed: true,
      usedFreeze: false,
      streakCount: nextCount,
      streakBest: Math.max(curBest, nextCount),
      streakLastDate: dateStr,
    };
  }

  // Lỡ đúng 1 ngày (lần tương tác cuối cách 2 ngày theo GMT+7) + có Thẻ Bảo Vệ Chuỗi -> giữ chuỗi!
  if (lastStr === twoDaysAgoStr && curCount >= 1 && canUseFreeze) {
    const nextCount = curCount + 1;
    return {
      changed: true,
      usedFreeze: true,
      streakCount: nextCount,
      streakBest: Math.max(curBest, nextCount),
      streakLastDate: dateStr,
    };
  }

  // Cách hơn 1 ngày hoặc lần đầu tương tác -> bắt đầu lại từ 1
  return {
    changed: true,
    usedFreeze: false,
    streakCount: 1,
    streakBest: Math.max(curBest, 1),
    streakLastDate: dateStr,
  };
}

export function computeStreakDisplay(
  { streakCount = 0, streakBest = 0, streakLastDate = null },
  nowMs = Date.now()
) {
  const { dateStr, yesterdayStr, hour } = getGmt7DateParts(nowMs);
  const lastStr = streakLastDate ? String(streakLastDate).slice(0, 10) : null;
  const rawCount = Math.max(0, Number(streakCount) || 0);
  const best = Math.max(0, Number(streakBest) || 0);

  const isToday = lastStr === dateStr;
  const isYesterday = lastStr === yesterdayStr;
  const activeCount = isToday || isYesterday ? rawCount : 0;
  const expiringSoon = activeCount >= 1 && isYesterday && hour >= 20;

  return {
    streakCount: activeCount,
    streakBest: best,
    streakLastDate: lastStr,
    streakTier: getStreakTier(activeCount),
    expiringSoon,
  };
}

// ================= SUPABASE HELPERS =================
function formatMiniPlayer(row) {
  const level = Math.max(1, Number(row?.level) || 1);
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    level,
    cosmetic: getCosmeticTierByLevel(level),
  };
}

export async function getAcceptedFriendIds(playerId) {
  if (!playerId || !isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('friendships')
    .select('requester_id, addressee_id')
    .eq('status', 'accepted')
    .or(`requester_id.eq.${playerId},addressee_id.eq.${playerId}`);

  if (error || !Array.isArray(data)) return [];
  return data.map((row) => (row.requester_id === playerId ? row.addressee_id : row.requester_id));
}

export async function broadcastFriendPresence(io, playerId) {
  if (!playerId || !isSupabaseConfigured) return;
  const presence = getPlayerPresence(playerId);
  const friendIds = await getAcceptedFriendIds(playerId);
  for (const fid of friendIds) {
    emitToPlayer(io, fid, 'social:friend_status', {
      playerId,
      status: presence.status,
      roomCode: presence.roomCode,
    });
  }
}

export async function findFriendshipBetween(playerA, playerB) {
  if (!playerA || !playerB || !isSupabaseConfigured || !supabase) return null;
  const { data } = await supabase
    .from('friendships')
    .select('*')
    .or(
      `and(requester_id.eq.${playerA},addressee_id.eq.${playerB}),and(requester_id.eq.${playerB},addressee_id.eq.${playerA})`
    )
    .maybeSingle();
  return data || null;
}

/**
 * Cập nhật Giữ Chuỗi (TikTok Streak) giữa 2 người bạn khi nhắn tin riêng hoặc chơi xong 1 ván cờ chung.
 */
export async function touchFriendshipStreak(playerA, playerB) {
  if (!playerA || !playerB || playerA === playerB || !isSupabaseConfigured || !supabase) {
    return null;
  }

  const row = await findFriendshipBetween(playerA, playerB);
  if (!row || row.status !== 'accepted') return null;

  const { twoDaysAgoStr } = getGmt7DateParts();
  const lastStr = row.streak_last_date ? String(row.streak_last_date).slice(0, 10) : null;
  const curCount = Math.max(0, Number(row.streak_count) || 0);

  let canUseFreeze = false;
  let freezePayer = null;

  // Nếu lỡ đúng 1 ngày (khoảng cách 2 ngày GMT+7), kiểm tra Thẻ Bảo Vệ Chuỗi của 1 trong 2 người
  if (lastStr === twoDaysAgoStr && curCount >= 1) {
    const { data: candidates } = await supabase
      .from('players')
      .select('id, display_name, streak_freezes')
      .in('id', [playerA, playerB]);

    const pA = (candidates || []).find((p) => p.id === playerA);
    const pB = (candidates || []).find((p) => p.id === playerB);
    const chosen =
      (Number(pA?.streak_freezes) || 0) > 0
        ? pA
        : (Number(pB?.streak_freezes) || 0) > 0
        ? pB
        : null;

    if (chosen) {
      const remaining = Math.max(0, (Number(chosen.streak_freezes) || 0) - 1);
      const { error: freezeErr } = await supabase
        .from('players')
        .update({ streak_freezes: remaining })
        .eq('id', chosen.id);
      if (!freezeErr) {
        canUseFreeze = true;
        freezePayer = {
          usedByPlayerId: chosen.id,
          usedByName: chosen.display_name,
          remainingFreezes: remaining,
        };
      }
    }
  }

  const next = computeNextStreak({
    streakCount: row.streak_count,
    streakBest: row.streak_best,
    streakLastDate: row.streak_last_date,
    canUseFreeze,
  });

  if (next.changed) {
    await supabase
      .from('friendships')
      .update({
        streak_count: next.streakCount,
        streak_best: next.streakBest,
        streak_last_date: next.streakLastDate,
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id);
  }

  return {
    friendshipId: row.id,
    playerA,
    playerB,
    streakFrozen: next.usedFreeze && freezePayer ? { ...freezePayer, streakCount: next.streakCount } : null,
    ...computeStreakDisplay(next),
  };
}

// ================= WORLD CHAT =================
export async function fetchWorldChatHistory(limit = 50) {
  if (!isSupabaseConfigured || !supabase) return [];

  const { data: rows, error } = await supabase
    .from('world_messages')
    .select('id, player_id, content, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !Array.isArray(rows) || rows.length === 0) return [];

  const playerIds = [...new Set(rows.map((r) => r.player_id))];
  const { data: players } = await supabase
    .from('players')
    .select('id, username, display_name, level')
    .in('id', playerIds);

  const pMap = new Map((players || []).map((p) => [p.id, formatMiniPlayer(p)]));

  return rows.reverse().map((r) => ({
    id: r.id,
    content: r.content,
    createdAt: r.created_at,
    sender: pMap.get(r.player_id) || {
      id: r.player_id,
      username: 'unknown',
      displayName: 'Chiến Binh',
      level: 1,
      cosmetic: getCosmeticTierByLevel(1),
    },
  }));
}

export async function saveWorldChatMessage(playerId, rawContent) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Chưa kết nối cơ sở dữ liệu Chat Thế Giới.' };
  }

  const content = String(rawContent || '').trim().slice(0, 200);
  if (!content) {
    return { ok: false, error: 'Nội dung tin nhắn không được để trống.' };
  }

  const { data: playerRow } = await supabase
    .from('players')
    .select('id, username, display_name, level')
    .eq('id', playerId)
    .maybeSingle();

  if (!playerRow) {
    return { ok: false, error: 'Không tìm thấy tài khoản người gửi.' };
  }

  const { data: inserted, error } = await supabase
    .from('world_messages')
    .insert({ player_id: playerId, content })
    .select('id, player_id, content, created_at')
    .single();

  if (error || !inserted) {
    console.error('[WorldChat] Insert error:', error?.message);
    return { ok: false, error: 'Không thể gửi tin nhắn Chat Thế Giới.' };
  }

  // Tự dọn giữ lại tối đa 100 tin mới nhất
  supabase
    .from('world_messages')
    .select('id')
    .order('created_at', { ascending: false })
    .range(100, 150)
    .then(({ data: stale }) => {
      if (Array.isArray(stale) && stale.length > 0) {
        supabase
          .from('world_messages')
          .delete()
          .in(
            'id',
            stale.map((s) => s.id)
          )
          .then(() => {});
      }
    })
    .catch(() => {});

  return {
    ok: true,
    message: {
      id: inserted.id,
      content: inserted.content,
      createdAt: inserted.created_at,
      sender: formatMiniPlayer(playerRow),
    },
  };
}

// ================= FRIENDS & SEARCH =================
export async function searchPlayersByQuery(query, currentPlayerId) {
  if (!isSupabaseConfigured || !supabase) return [];
  const q = String(query || '').trim();
  if (q.length < 1) return [];

  const safePattern = `%${q.replace(/[%_,]/g, '')}%`;
  const { data: players, error } = await supabase
    .from('players')
    .select('id, username, display_name, level')
    .neq('id', currentPlayerId)
    .or(`username.ilike.${safePattern},display_name.ilike.${safePattern}`)
    .limit(15);

  if (error || !Array.isArray(players)) return [];

  const { data: rels } = await supabase
    .from('friendships')
    .select('id, requester_id, addressee_id, status')
    .or(`requester_id.eq.${currentPlayerId},addressee_id.eq.${currentPlayerId}`);

  const relMap = new Map();
  for (const r of rels || []) {
    const otherId = r.requester_id === currentPlayerId ? r.addressee_id : r.requester_id;
    let relStatus = r.status;
    if (r.status === 'pending') {
      relStatus = r.requester_id === currentPlayerId ? 'pending_sent' : 'pending_received';
    }
    relMap.set(otherId, { friendshipId: r.id, relation: relStatus });
  }

  return players.map((p) => {
    const rel = relMap.get(p.id) || { friendshipId: null, relation: 'none' };
    const pres = getPlayerPresence(p.id);
    return {
      ...formatMiniPlayer(p),
      onlineStatus: pres.status,
      roomCode: pres.roomCode,
      friendshipId: rel.friendshipId,
      relation: rel.relation,
    };
  });
}

export async function getFriendsOverview(playerId) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return {
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      totalUnreadDm: 0,
      badgeCount: 0,
    };
  }

  const [{ data: rels }, { data: unreadRows }] = await Promise.all([
    supabase
      .from('friendships')
      .select('*')
      .or(`requester_id.eq.${playerId},addressee_id.eq.${playerId}`)
      .order('updated_at', { ascending: false }),
    supabase
      .from('direct_messages')
      .select('sender_id')
      .eq('receiver_id', playerId)
      .eq('is_read', false),
  ]);

  const unreadBySender = new Map();
  for (const u of unreadRows || []) {
    unreadBySender.set(u.sender_id, (unreadBySender.get(u.sender_id) || 0) + 1);
  }

  const otherIds = [
    ...new Set(
      (rels || []).map((r) => (r.requester_id === playerId ? r.addressee_id : r.requester_id))
    ),
  ];

  const pMap = new Map();
  if (otherIds.length > 0) {
    const { data: players } = await supabase
      .from('players')
      .select('id, username, display_name, level')
      .in('id', otherIds);
    for (const p of players || []) {
      pMap.set(p.id, formatMiniPlayer(p));
    }
  }

  const friends = [];
  const incomingRequests = [];
  const outgoingRequests = [];

  for (const r of rels || []) {
    const isRequester = r.requester_id === playerId;
    const otherId = isRequester ? r.addressee_id : r.requester_id;
    const other = pMap.get(otherId);
    if (!other) continue;

    if (r.status === 'accepted') {
      const pres = getPlayerPresence(otherId);
      const streak = computeStreakDisplay({
        streakCount: r.streak_count,
        streakBest: r.streak_best,
        streakLastDate: r.streak_last_date,
      });
      friends.push({
        friendshipId: r.id,
        player: other,
        onlineStatus: pres.status,
        roomCode: pres.roomCode,
        unreadCount: unreadBySender.get(otherId) || 0,
        ...streak,
      });
    } else if (isRequester) {
      outgoingRequests.push({
        friendshipId: r.id,
        player: other,
        createdAt: r.created_at,
      });
    } else {
      incomingRequests.push({
        friendshipId: r.id,
        player: other,
        createdAt: r.created_at,
      });
    }
  }

  // Sắp xếp bạn bè: Online -> Trong trận -> Offline, ưu tiên chuỗi lửa cao
  const orderWeight = { online: 0, in_match: 1, offline: 2 };
  friends.sort((a, b) => {
    const diff = (orderWeight[a.onlineStatus] ?? 2) - (orderWeight[b.onlineStatus] ?? 2);
    if (diff !== 0) return diff;
    return (b.streakCount || 0) - (a.streakCount || 0);
  });

  const totalUnreadDm = friends.reduce((sum, f) => sum + (f.unreadCount || 0), 0);
  const badgeCount = totalUnreadDm + incomingRequests.length;

  return {
    friends,
    incomingRequests,
    outgoingRequests,
    totalUnreadDm,
    badgeCount,
  };
}

// ================= DIRECT MESSAGES =================
export async function fetchDirectMessages(userId, friendId, limit = 50) {
  if (!userId || !friendId || !isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Chưa cấu hình Supabase.' };
  }

  const rel = await findFriendshipBetween(userId, friendId);
  if (!rel || rel.status !== 'accepted') {
    return { ok: false, error: 'Hai bạn chưa kết bạn.' };
  }

  const { data: rows, error } = await supabase
    .from('direct_messages')
    .select('id, sender_id, receiver_id, content, is_read, created_at')
    .or(
      `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    return { ok: false, error: 'Không tải được lịch sử tin nhắn.' };
  }

  // Đánh dấu đã đọc các tin người kia gửi cho mình
  await supabase
    .from('direct_messages')
    .update({ is_read: true })
    .eq('sender_id', friendId)
    .eq('receiver_id', userId)
    .eq('is_read', false);

  const streak = computeStreakDisplay({
    streakCount: rel.streak_count,
    streakBest: rel.streak_best,
    streakLastDate: rel.streak_last_date,
  });

  return {
    ok: true,
    messages: (rows || []).reverse().map((m) => ({
      id: m.id,
      senderId: m.sender_id,
      receiverId: m.receiver_id,
      content: m.content,
      isRead: m.is_read,
      createdAt: m.created_at,
    })),
    streak,
  };
}

export async function saveDirectMessage(senderId, receiverId, rawContent) {
  if (!senderId || !receiverId || !isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Chưa cấu hình Supabase.' };
  }

  const content = String(rawContent || '').trim().slice(0, 300);
  if (!content) {
    return { ok: false, error: 'Tin nhắn không được để trống.' };
  }

  const rel = await findFriendshipBetween(senderId, receiverId);
  if (!rel || rel.status !== 'accepted') {
    return { ok: false, error: 'Chỉ có thể nhắn tin riêng với bạn bè đã kết bạn.' };
  }

  const { data: inserted, error } = await supabase
    .from('direct_messages')
    .insert({
      sender_id: senderId,
      receiver_id: receiverId,
      content,
      is_read: false,
    })
    .select('id, sender_id, receiver_id, content, is_read, created_at')
    .single();

  if (error || !inserted) {
    return { ok: false, error: 'Không thể gửi tin nhắn riêng.' };
  }

  const streak = await touchFriendshipStreak(senderId, receiverId);

  return {
    ok: true,
    message: {
      id: inserted.id,
      senderId: inserted.sender_id,
      receiverId: inserted.receiver_id,
      content: inserted.content,
      isRead: inserted.is_read,
      createdAt: inserted.created_at,
    },
    streak,
  };
}

export async function devAddFriendshipStreak(userId, friendId, addDays = 1) {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Chưa cấu hình Supabase.' };
  }
  const rel = await findFriendshipBetween(userId, friendId);
  if (!rel || rel.status !== 'accepted') {
    return { ok: false, error: 'Không tìm thấy quan hệ bạn bè này.' };
  }

  const { dateStr } = getGmt7DateParts();
  const nextCount = Math.max(1, (Number(rel.streak_count) || 0) + Math.max(1, Number(addDays) || 1));
  const nextBest = Math.max(Number(rel.streak_best) || 0, nextCount);

  const { error } = await supabase
    .from('friendships')
    .update({
      streak_count: nextCount,
      streak_best: nextBest,
      streak_last_date: dateStr,
      updated_at: new Date().toISOString(),
    })
    .eq('id', rel.id);

  if (error) {
    return { ok: false, error: 'Không thể cập nhật chuỗi lửa test.' };
  }

  return {
    ok: true,
    friendshipId: rel.id,
    ...computeStreakDisplay({
      streakCount: nextCount,
      streakBest: nextBest,
      streakLastDate: dateStr,
    }),
  };
}
