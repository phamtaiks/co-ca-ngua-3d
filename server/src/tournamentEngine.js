import express from 'express';
import { FACTION_IDS } from '../../shared/factions.js';
import { REWARD_RULES, formatVnd } from '../../shared/rewards.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import { adjustRewardPoints } from './rewardsEngine.js';
import { extractClientIp, hashIp, logAntiCheatEvent } from './antiCheat.js';

const CYCLE_MS = REWARD_RULES.TOURNAMENT_CYCLE_DAYS * 24 * 60 * 60 * 1000;
const MAX_PLAYERS = REWARD_RULES.TOURNAMENT_MAX_PLAYERS; // 8 người thật
const PRIZE_VND = REWARD_RULES.TOURNAMENT_PRIZE_VND; // 5.000đ

/**
 * Trạng thái nhánh đấu loại trực tiếp đang chạy trên RAM (kết hợp lưu bền trên Supabase):
 * - 8 người đăng ký -> chia 2 bàn Bán Kết (mỗi bàn 4 người, lấy Top 2 mỗi bàn)
 * - 4 người thắng Bán Kết -> vào bàn Chung Kết -> Quán Quân nhận +5.000đ!
 */
const liveTournamentState = {
  tournamentId: null,
  cycleNumber: 1,
  status: 'open', // 'open' | 'running' | 'finished'
  startsAt: new Date().toISOString(),
  endsAt: new Date(Date.now() + CYCLE_MS).toISOString(),
  entries: [], // [{ playerId, displayName, faction, ipHash, deviceHash, status, placement }]
  bracket: null, // { semifinals: [{ id, roomCode, players, winners, status }], final: { roomCode, players, winner, status } }
  lastChampion: null,
};

let hooks = {
  io: null,
  spawnTournamentMatchRoom: null,
  emitToPlayer: null,
};

export function configureTournamentHooks(newHooks = {}) {
  hooks = { ...hooks, ...newHooks };
}

function getOptionalAuth(req) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  return verifyAuthToken(token);
}

function requireAuth(req, res, next) {
  const decoded = getOptionalAuth(req);
  if (!decoded) {
    return res.status(401).json({ ok: false, error: 'Cần đăng nhập tài khoản để tham gia Giải Đấu.' });
  }
  req.auth = decoded;
  return next();
}

/**
 * Đảm bảo luôn có 1 kỳ Giải Đấu 3 ngày đang mở (đồng bộ với Supabase nếu đã chạy phase16_schema.sql).
 */
export async function syncActiveTournamentCycle() {
  if (!isSupabaseConfigured || !supabase) {
    if (Date.now() >= new Date(liveTournamentState.endsAt).getTime() && liveTournamentState.status === 'open') {
      liveTournamentState.cycleNumber += 1;
      liveTournamentState.startsAt = new Date().toISOString();
      liveTournamentState.endsAt = new Date(Date.now() + CYCLE_MS).toISOString();
      liveTournamentState.entries = [];
      liveTournamentState.bracket = null;
    }
    return liveTournamentState;
  }

  try {
    const { data: activeRow, error } = await supabase
      .from('tournaments')
      .select('*')
      .in('status', ['open', 'running'])
      .order('cycle_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      // Bảng tournaments chưa tạo -> dùng chế độ RAM tạm thời không crash
      return liveTournamentState;
    }

    // Lấy Quán Quân kỳ trước để vinh danh
    const { data: prevFinished } = await supabase
      .from('tournaments')
      .select('cycle_number, winner_id, winner_name, prize_vnd, ends_at')
      .eq('status', 'finished')
      .order('cycle_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (prevFinished?.winner_name) {
      liveTournamentState.lastChampion = {
        cycleNumber: prevFinished.cycle_number,
        winnerId: prevFinished.winner_id,
        winnerName: prevFinished.winner_name,
        prizeVnd: prevFinished.prize_vnd || PRIZE_VND,
      };
    }

    if (activeRow) {
      // Nếu kỳ đang 'open' đã quá hạn 3 ngày mà không đủ 8 người -> hủy kỳ & mở kỳ mới (không cho bot lấp để chống farm 5k!)
      if (activeRow.status === 'open' && Date.now() >= new Date(activeRow.ends_at).getTime()) {
        await supabase
          .from('tournaments')
          .update({ status: 'cancelled' })
          .eq('id', activeRow.id);
        return createNextTournamentCycle(Number(activeRow.cycle_number) + 1);
      }

      const { data: entryRows } = await supabase
        .from('tournament_entries')
        .select('*')
        .eq('tournament_id', activeRow.id)
        .order('joined_at', { ascending: true });

      liveTournamentState.tournamentId = activeRow.id;
      liveTournamentState.cycleNumber = Number(activeRow.cycle_number) || 1;
      liveTournamentState.status = activeRow.status;
      liveTournamentState.startsAt = activeRow.starts_at;
      liveTournamentState.endsAt = activeRow.ends_at;
      liveTournamentState.entries = (entryRows || []).map((r) => ({
        playerId: r.player_id,
        displayName: r.display_name,
        faction: r.faction || 'tutien',
        ipHash: r.ip_hash || null,
        deviceHash: r.device_hash || null,
        status: r.status || 'registered',
        placement: r.placement || null,
      }));
      if (activeRow.bracket_json && !liveTournamentState.bracket) {
        liveTournamentState.bracket = activeRow.bracket_json;
      }
      return liveTournamentState;
    }

    const { data: latest } = await supabase
      .from('tournaments')
      .select('cycle_number')
      .order('cycle_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextCycle = (Number(latest?.cycle_number) || 0) + 1;
    return createNextTournamentCycle(nextCycle);
  } catch {
    return liveTournamentState;
  }
}

async function createNextTournamentCycle(cycleNumber) {
  const now = new Date();
  const endsAt = new Date(now.getTime() + CYCLE_MS);

  liveTournamentState.cycleNumber = cycleNumber;
  liveTournamentState.status = 'open';
  liveTournamentState.startsAt = now.toISOString();
  liveTournamentState.endsAt = endsAt.toISOString();
  liveTournamentState.entries = [];
  liveTournamentState.bracket = null;

  if (isSupabaseConfigured && supabase) {
    try {
      const { data: created } = await supabase
        .from('tournaments')
        .insert({
          cycle_number: cycleNumber,
          starts_at: now.toISOString(),
          ends_at: endsAt.toISOString(),
          status: 'open',
          prize_vnd: PRIZE_VND,
        })
        .select('*')
        .single();
      if (created) {
        liveTournamentState.tournamentId = created.id;
      }
    } catch {}
  }

  return liveTournamentState;
}

function serializeTournamentPublic(myPlayerId = null) {
  const remainingMs = Math.max(0, new Date(liveTournamentState.endsAt).getTime() - Date.now());
  const isRegistered = Boolean(
    myPlayerId && liveTournamentState.entries.some((e) => e.playerId === myPlayerId)
  );
  const myRoomCode = findActiveRoomForPlayer(myPlayerId);

  return {
    tournamentId: liveTournamentState.tournamentId,
    cycleNumber: liveTournamentState.cycleNumber,
    status: liveTournamentState.status,
    startsAt: liveTournamentState.startsAt,
    endsAt: liveTournamentState.endsAt,
    remainingMs,
    cycleDays: REWARD_RULES.TOURNAMENT_CYCLE_DAYS,
    prizeVnd: PRIZE_VND,
    maxPlayers: MAX_PLAYERS,
    registeredCount: liveTournamentState.entries.length,
    isRegistered,
    myRoomCode,
    entries: liveTournamentState.entries.map((e) => ({
      playerId: e.playerId,
      displayName: e.displayName,
      faction: e.faction,
      status: e.status,
      placement: e.placement,
    })),
    bracket: liveTournamentState.bracket,
    lastChampion: liveTournamentState.lastChampion,
  };
}

function findActiveRoomForPlayer(playerId) {
  if (!playerId || !liveTournamentState.bracket) return null;
  const b = liveTournamentState.bracket;
  if (
    b.final?.status === 'playing' &&
    b.final.roomCode &&
    b.final.players?.some((p) => p.playerId === playerId)
  ) {
    return b.final.roomCode;
  }
  for (const sf of b.semifinals || []) {
    if (sf.status === 'playing' && sf.roomCode && sf.players?.some((p) => p.playerId === playerId)) {
      return sf.roomCode;
    }
  }
  return null;
}

function broadcastTournamentUpdate() {
  if (hooks.io) {
    hooks.io.emit('tournament:updated', serializeTournamentPublic(null));
  }
}

async function persistBracket() {
  if (!isSupabaseConfigured || !supabase || !liveTournamentState.tournamentId) return;
  try {
    await supabase
      .from('tournaments')
      .update({
        status: liveTournamentState.status,
        bracket_json: liveTournamentState.bracket,
      })
      .eq('id', liveTournamentState.tournamentId);
  } catch {}
}

/**
 * Khởi chạy vòng Bán Kết (2 bàn x 4 người) khi đã đủ 8 người thật (hoặc chế độ devFillBots).
 */
export async function launchTournamentSemifinals({ devFillBots = false } = {}) {
  if (liveTournamentState.status === 'running') {
    return { ok: false, error: 'Giải đấu đang diễn ra rồi!' };
  }

  const participants = [...liveTournamentState.entries];
  if (!devFillBots && participants.length < MAX_PLAYERS) {
    return {
      ok: false,
      error: `Cần đủ ${MAX_PLAYERS} người chơi thật để khai mạc Giải Đấu (hiện ${participants.length}/${MAX_PLAYERS}).`,
    };
  }

  // Chỉ chế độ ?dev=1 mới cho lấp Bot test thử toàn bộ nhánh đấu
  if (devFillBots) {
    let idx = 1;
    while (participants.length < MAX_PLAYERS) {
      participants.push({
        playerId: `bot_tour_${idx}`,
        displayName: `Bot Đấu Trường #${idx}`,
        faction: FACTION_IDS[(idx - 1) % FACTION_IDS.length],
        isBot: true,
        status: 'semifinal',
      });
      idx += 1;
    }
  }

  // Xáo trộn ngẫu nhiên chia 2 bàn Bán Kết (4 người / bàn)
  const shuffled = [...participants].sort(() => Math.random() - 0.5);
  const groupA = shuffled.slice(0, 4);
  const groupB = shuffled.slice(4, 8);

  liveTournamentState.status = 'running';
  liveTournamentState.bracket = {
    devMode: Boolean(devFillBots),
    semifinals: [
      { id: 'sf1', label: 'Bán Kết 1', roomCode: null, players: groupA, winners: [], status: 'pending' },
      { id: 'sf2', label: 'Bán Kết 2', roomCode: null, players: groupB, winners: [], status: 'pending' },
    ],
    final: {
      id: 'final',
      label: 'Chung Kết (Thưởng 5.000đ)',
      roomCode: null,
      players: [],
      winner: null,
      status: 'waiting',
    },
  };

  // Tạo 2 phòng Bán Kết (bật Chế độ Cân Bằng & tắt buff xúc xắc)
  for (const sf of liveTournamentState.bracket.semifinals) {
    if (typeof hooks.spawnTournamentMatchRoom === 'function') {
      const room = await hooks.spawnTournamentMatchRoom({
        tournamentId: liveTournamentState.tournamentId || `cycle_${liveTournamentState.cycleNumber}`,
        stage: sf.id,
        label: `🏟️ Giải Đấu #${liveTournamentState.cycleNumber} • ${sf.label}`,
        participants: sf.players,
      });
      if (room) {
        sf.roomCode = room.code;
        sf.status = 'playing';
      }
    }
  }

  await persistBracket();
  broadcastTournamentUpdate();

  return { ok: true, tournament: serializeTournamentPublic(null) };
}

/**
 * Callback được `server/src/index.js` gọi mỗi khi 1 phòng đấu Giải Đấu kết thúc!
 */
export async function handleTournamentMatchFinished(meta, standings = []) {
  const b = liveTournamentState.bracket;
  if (!b || liveTournamentState.status !== 'running') return;

  // 1. Kết thúc Bán Kết 1 hoặc Bán Kết 2 -> lấy Top 2 vào Chung Kết
  if (meta.stage === 'sf1' || meta.stage === 'sf2') {
    const sf = b.semifinals.find((s) => s.id === meta.stage);
    if (!sf || sf.status === 'finished') return;

    const top2 = standings.slice(0, 2).map((s) => ({
      playerId: s.accountPlayerId || s.playerId,
      displayName: s.playerName,
      faction: s.factionId,
      isBot: Boolean(s.isBot),
    }));

    sf.winners = top2;
    sf.status = 'finished';

    // Nếu cả 2 trận Bán Kết đã xong -> Tự động mở trận Chung Kết 4 người!
    const allSfDone = b.semifinals.every((s) => s.status === 'finished');
    if (allSfDone && b.final.status === 'waiting') {
      const finalists = [...b.semifinals[0].winners, ...b.semifinals[1].winners].slice(0, 4);
      b.final.players = finalists;

      if (typeof hooks.spawnTournamentMatchRoom === 'function') {
        const room = await hooks.spawnTournamentMatchRoom({
          tournamentId: liveTournamentState.tournamentId || `cycle_${liveTournamentState.cycleNumber}`,
          stage: 'final',
          label: `👑 Chung Kết Giải Đấu #${liveTournamentState.cycleNumber} (Thưởng ${formatVnd(PRIZE_VND)})`,
          participants: finalists,
        });
        if (room) {
          b.final.roomCode = room.code;
          b.final.status = 'playing';
        }
      }
    }

    await persistBracket();
    broadcastTournamentUpdate();
    return;
  }

  // 2. Kết thúc Chung Kết -> Trao giải +5.000đ cho Quán Quân!
  if (meta.stage === 'final') {
    if (b.final.status === 'finished') return;
    const champ = standings[0] || null;
    b.final.status = 'finished';
    b.final.winner = champ
      ? {
          playerId: champ.accountPlayerId || champ.playerId,
          displayName: champ.playerName,
          faction: champ.factionId,
          isBot: Boolean(champ.isBot),
        }
      : null;

    liveTournamentState.status = 'finished';

    // Trao thưởng 5.000đ thật nếu Quán Quân là người chơi thật (và không phải trận test dev có bot)
    if (champ && !champ.isBot && champ.accountPlayerId && !b.devMode) {
      await adjustRewardPoints(champ.accountPlayerId, PRIZE_VND, {
        source: 'tournament_champion',
        description: `🏟️ Quán Quân Giải Đấu Loại Trực Tiếp Kỳ #${liveTournamentState.cycleNumber}: +${formatVnd(PRIZE_VND)}`,
        meta: { cycleNumber: liveTournamentState.cycleNumber },
      });
    }

    if (champ) {
      liveTournamentState.lastChampion = {
        cycleNumber: liveTournamentState.cycleNumber,
        winnerId: champ.accountPlayerId || null,
        winnerName: champ.playerName,
        prizeVnd: PRIZE_VND,
      };
    }

    if (isSupabaseConfigured && supabase && liveTournamentState.tournamentId) {
      try {
        await supabase
          .from('tournaments')
          .update({
            status: 'finished',
            winner_id: champ && !champ.isBot ? champ.accountPlayerId : null,
            winner_name: champ?.playerName || null,
            bracket_json: b,
          })
          .eq('id', liveTournamentState.tournamentId);
      } catch {}
    }

    if (hooks.io && champ) {
      hooks.io.emit('tournament:champion', {
        cycleNumber: liveTournamentState.cycleNumber,
        winnerName: champ.playerName,
        prizeVnd: PRIZE_VND,
        devMode: Boolean(b.devMode),
      });
    }

    // Sau 8 giây tự mở kỳ mới cho chu kỳ 3 ngày tiếp theo
    setTimeout(async () => {
      await createNextTournamentCycle(liveTournamentState.cycleNumber + 1);
      broadcastTournamentUpdate();
    }, 8000);

    broadcastTournamentUpdate();
  }
}

// ================= EXPRESS ROUTES =================
const router = express.Router();

router.get('/tournament/current', async (req, res) => {
  await syncActiveTournamentCycle();
  const auth = getOptionalAuth(req);
  return res.json({
    ok: true,
    tournament: serializeTournamentPublic(auth?.playerId || null),
  });
});

router.post('/tournament/register', requireAuth, async (req, res) => {
  try {
    await syncActiveTournamentCycle();
    if (liveTournamentState.status !== 'open') {
      return res.status(400).json({ ok: false, error: 'Giải đấu đang diễn ra, hãy đợi kỳ sau nhé!' });
    }
    if (liveTournamentState.entries.length >= MAX_PLAYERS) {
      return res.status(400).json({ ok: false, error: `Giải đấu đã đủ ${MAX_PLAYERS}/${MAX_PLAYERS} chiến binh!` });
    }

    const playerId = req.auth.playerId;
    if (liveTournamentState.entries.some((e) => e.playerId === playerId)) {
      return res.status(400).json({ ok: false, error: 'Bạn đã đăng ký kỳ Giải Đấu này rồi!' });
    }

    const faction = FACTION_IDS.includes(req.body?.faction) ? req.body.faction : 'tutien';
    const ipHash = hashIp(extractClientIp(req));
    const deviceHash = String(req.body?.deviceFingerprint || '').trim().slice(0, 80) || null;

    // Chống clone farm giải 5k: không cho 2 tài khoản trùng IP hoặc trùng thiết bị đăng ký cùng 1 giải
    const dupDevice =
      deviceHash && liveTournamentState.entries.some((e) => e.deviceHash && e.deviceHash === deviceHash);
    const dupIp =
      ipHash &&
      liveTournamentState.entries.filter((e) => e.ipHash && e.ipHash === ipHash).length >= 1;

    if (dupDevice || dupIp) {
      await logAntiCheatEvent({
        playerId,
        eventType: 'tournament_clone_blocked',
        severity: 'high',
        ipHash,
        deviceFingerprint: deviceHash,
        details: { cycleNumber: liveTournamentState.cycleNumber, dupDevice, dupIp },
      });
      return res.status(403).json({
        ok: false,
        error: '🛡️ Phát hiện cùng thiết bị/mạng đã đăng ký giải này! Mỗi thiết bị/IP chỉ được 1 suất để đảm bảo công bằng.',
      });
    }

    let displayName = req.auth.displayName || 'Chiến Binh';
    if (isSupabaseConfigured && supabase) {
      const { data: pRow } = await supabase
        .from('players')
        .select('display_name, is_flagged_clone')
        .eq('id', playerId)
        .maybeSingle();
      if (pRow?.is_flagged_clone) {
        return res.status(403).json({
          ok: false,
          error: '🛡️ Tài khoản đang bị gắn cờ clone nên không thể tham gia Giải Đấu nhận thưởng.',
        });
      }
      if (pRow?.display_name) displayName = pRow.display_name;

      if (liveTournamentState.tournamentId) {
        await supabase.from('tournament_entries').upsert(
          {
            tournament_id: liveTournamentState.tournamentId,
            player_id: playerId,
            display_name: displayName,
            faction,
            ip_hash: ipHash,
            device_hash: deviceHash,
            status: 'registered',
          },
          { onConflict: 'tournament_id,player_id' }
        );
      }
    }

    liveTournamentState.entries.push({
      playerId,
      displayName,
      faction,
      ipHash,
      deviceHash,
      status: 'registered',
      placement: null,
    });

    broadcastTournamentUpdate();

    // Đủ 8 người thật -> Tự động khai mạc chia nhánh Bán Kết ngay lập tức!
    let autoStarted = false;
    if (liveTournamentState.entries.length >= MAX_PLAYERS) {
      const startRes = await launchTournamentSemifinals({ devFillBots: false });
      autoStarted = Boolean(startRes.ok);
    }

    return res.json({
      ok: true,
      autoStarted,
      message: autoStarted
        ? '🏟️ Đã đủ 8/8 chiến binh! Giải Đấu Loại Trực Tiếp chính thức khởi tranh!'
        : `✅ Đã đăng ký Giải Đấu #${liveTournamentState.cycleNumber} (${liveTournamentState.entries.length}/${MAX_PLAYERS})!`,
      tournament: serializeTournamentPublic(playerId),
    });
  } catch (err) {
    console.error('[Tournament] register error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi đăng ký Giải Đấu.' });
  }
});

router.post('/tournament/unregister', requireAuth, async (req, res) => {
  try {
    await syncActiveTournamentCycle();
    if (liveTournamentState.status !== 'open') {
      return res.status(400).json({ ok: false, error: 'Giải đã bắt đầu nên không thể hủy đăng ký.' });
    }
    const playerId = req.auth.playerId;
    liveTournamentState.entries = liveTournamentState.entries.filter((e) => e.playerId !== playerId);
    if (isSupabaseConfigured && supabase && liveTournamentState.tournamentId) {
      await supabase
        .from('tournament_entries')
        .delete()
        .eq('tournament_id', liveTournamentState.tournamentId)
        .eq('player_id', playerId);
    }
    broadcastTournamentUpdate();
    return res.json({
      ok: true,
      message: 'Đã hủy đăng ký kỳ Giải Đấu này.',
      tournament: serializeTournamentPublic(playerId),
    });
  } catch {
    return res.status(500).json({ ok: false, error: 'Lỗi hủy đăng ký.' });
  }
});

/**
 * POST /api/tournament/dev-start (?dev=1 test nhanh nhánh đấu loại trực tiếp)
 */
router.post('/tournament/dev-start', requireAuth, async (req, res) => {
  await syncActiveTournamentCycle();
  const playerId = req.auth.playerId;
  if (!liveTournamentState.entries.some((e) => e.playerId === playerId)) {
    liveTournamentState.entries.push({
      playerId,
      displayName: req.auth.displayName || 'Chiến Binh',
      faction: FACTION_IDS.includes(req.body?.faction) ? req.body.faction : 'tutien',
      status: 'registered',
      placement: null,
    });
  }
  const result = await launchTournamentSemifinals({ devFillBots: true });
  return res.json({
    ...result,
    tournament: serializeTournamentPublic(playerId),
  });
});

export default router;
