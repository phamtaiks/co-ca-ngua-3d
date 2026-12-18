import { formatVnd, REWARD_RULES } from '../../shared/rewards.js';
import { getDiceSkinConfig } from '../../shared/shop.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import {
  checkMatchCollusionRisk,
  checkReferralCloneRisk,
  generateReferralCode,
  logAntiCheatEvent,
} from './antiCheat.js';
import { getGmt7DateString } from './missionEngine.js';

const redeemLocks = new Set();

function getYesterdayGmt7(todayStr) {
  const dt = new Date(`${todayStr}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Tính toán hạn mức 10 lượt chơi nhận thưởng/ngày (5 Free + 5 Xem QC) theo GMT+7.
 */
export function computeDailyQuota(playerRow, nowMs = Date.now()) {
  const today = getGmt7DateString(nowMs);
  const sameDay = playerRow?.daily_reward_matches_date === today;

  const freeUsed = sameDay ? Math.max(0, Number(playerRow?.daily_free_matches_used) || 0) : 0;
  const adUnlocked = sameDay
    ? Math.min(REWARD_RULES.DAILY_AD_MATCHES_MAX, Math.max(0, Number(playerRow?.daily_ad_matches_unlocked) || 0))
    : 0;
  const adUsed = sameDay ? Math.max(0, Number(playerRow?.daily_ad_matches_used) || 0) : 0;

  const freeRemaining = Math.max(0, REWARD_RULES.DAILY_FREE_MATCHES - freeUsed);
  const adRemaining = Math.max(0, adUnlocked - adUsed);
  const adUnlockableLeft = Math.max(0, REWARD_RULES.DAILY_AD_MATCHES_MAX - adUnlocked);
  const totalUsed = freeUsed + adUsed;
  const totalAvailableNow = freeRemaining + adRemaining;

  return {
    date: today,
    freeMax: REWARD_RULES.DAILY_FREE_MATCHES,
    adMax: REWARD_RULES.DAILY_AD_MATCHES_MAX,
    totalMax: REWARD_RULES.DAILY_TOTAL_MATCHES_MAX,
    freeUsed,
    freeRemaining,
    adUnlocked,
    adUsed,
    adRemaining,
    adUnlockableLeft,
    totalUsed,
    totalAvailableNow,
    canWatchAd: adUnlockableLeft > 0,
  };
}

/**
 * Cộng hoặc trừ `reward_points` (đơn vị đồng VNĐ) và ghi sổ cái `reward_ledger`.
 */
export async function adjustRewardPoints(
  playerId,
  delta,
  { source = 'system', description = 'Điều chỉnh điểm thưởng', meta = {} } = {}
) {
  if (!playerId || !delta || !isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Chưa kết nối cơ sở dữ liệu.' };
  }

  const { data: row, error: fetchErr } = await supabase
    .from('players')
    .select('id, reward_points')
    .eq('id', playerId)
    .maybeSingle();

  if (fetchErr || !row) {
    return { ok: false, error: 'Không tìm thấy tài khoản.' };
  }

  const cur = Math.max(0, Number(row.reward_points) || 0);
  const actualDelta = delta < 0 ? -Math.min(cur, Math.abs(delta)) : Math.round(delta);
  const nextBalance = Math.max(0, cur + actualDelta);

  const { data: updated, error: upErr } = await supabase
    .from('players')
    .update({ reward_points: nextBalance })
    .eq('id', playerId)
    .select('*')
    .single();

  if (upErr || !updated) {
    return { ok: false, error: 'Lỗi cập nhật số dư điểm thưởng.' };
  }

  if (actualDelta !== 0) {
    try {
      await supabase.from('reward_ledger').insert({
        player_id: playerId,
        amount: actualDelta,
        source,
        description,
        meta_json: meta,
      });
    } catch (err) {
      console.warn('[Rewards] ledger insert warn:', err?.message);
    }
  }

  return {
    ok: true,
    delta: actualDelta,
    newBalance: nextBalance,
    playerRow: updated,
  };
}

/**
 * Đảm bảo tài khoản có referral_code duy nhất.
 */
export async function ensureReferralCode(playerRow) {
  if (!playerRow || !isSupabaseConfigured || !supabase) return null;
  if (playerRow.referral_code) return playerRow.referral_code;

  const code = generateReferralCode(playerRow.id);
  const { error } = await supabase
    .from('players')
    .update({ referral_code: code })
    .eq('id', playerRow.id);

  return error ? null : code;
}

/**
 * Mở khóa +1 lượt chơi từ nút Xem Quảng Cáo (tối đa 5 lượt QC/ngày).
 */
export async function unlockAdMatchSlot(playerId) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server chưa cấu hình Supabase.' };
  }

  const { data: row, error } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, error: 'Không tìm thấy tài khoản.' };
  }

  const quota = computeDailyQuota(row);
  if (quota.adUnlockableLeft <= 0) {
    return {
      ok: false,
      error: `Bạn đã mở đủ ${REWARD_RULES.DAILY_AD_MATCHES_MAX}/${REWARD_RULES.DAILY_AD_MATCHES_MAX} lượt Xem Quảng Cáo hôm nay rồi!`,
      quota,
    };
  }

  const nextUnlocked = quota.adUnlocked + 1;
  const { data: updated, error: upErr } = await supabase
    .from('players')
    .update({
      daily_reward_matches_date: quota.date,
      daily_free_matches_used: quota.freeUsed,
      daily_ad_matches_unlocked: nextUnlocked,
      daily_ad_matches_used: quota.adUsed,
    })
    .eq('id', playerId)
    .select('*')
    .single();

  if (upErr || !updated) {
    return { ok: false, error: 'Không thể cộng thêm lượt chơi QC.' };
  }

  return {
    ok: true,
    quota: computeDailyQuota(updated),
    playerRow: updated,
  };
}

/**
 * Tiêu hao 1 lượt chơi nhận thưởng trong ngày (ưu tiên lượt Free trước, rồi lượt QC).
 */
export async function consumeDailyRewardMatch(playerId) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return { allowed: false, reason: 'no_db', quota: null };
  }

  const { data: row } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();

  if (!row) return { allowed: false, reason: 'not_found', quota: null };

  const quota = computeDailyQuota(row);
  if (quota.totalAvailableNow <= 0) {
    return {
      allowed: false,
      reason: quota.canWatchAd ? 'need_ad' : 'daily_limit_reached',
      quota,
    };
  }

  const useFree = quota.freeRemaining > 0;
  const nextFreeUsed = useFree ? quota.freeUsed + 1 : quota.freeUsed;
  const nextAdUsed = useFree ? quota.adUsed : quota.adUsed + 1;

  const { data: updated } = await supabase
    .from('players')
    .update({
      daily_reward_matches_date: quota.date,
      daily_free_matches_used: nextFreeUsed,
      daily_ad_matches_unlocked: quota.adUnlocked,
      daily_ad_matches_used: nextAdUsed,
    })
    .eq('id', playerId)
    .select('*')
    .single();

  return {
    allowed: true,
    usedType: useFree ? 'free' : 'ad',
    quota: computeDailyQuota(updated || row),
  };
}

/**
 * Thanh toán điểm thưởng thắng-thua cuối ván (500đ):
 * - Mỗi tài khoản tối đa 10 lượt nhận thưởng/ngày (5 Free + 5 QC).
 * - Thắng nhận +500đ (nếu PvP có người chơi thật thua -> trừ tối đa 500đ của người thua hạng cuối).
 * - Chống gian lận 2 acc cùng thiết bị / cùng IP bơm điểm cho nhau.
 */
export async function settleMatchRewardStake(room, standings = []) {
  const resultsByAccountId = new Map();
  if (!isSupabaseConfigured || !supabase || !Array.isArray(standings) || standings.length === 0) {
    return resultsByAccountId;
  }

  const humanStandings = standings.filter((s) => !s.isBot && s.accountId);
  if (humanStandings.length === 0) return resultsByAccountId;

  const winner = standings[0];
  const humanLosers = humanStandings.filter((s) => s.accountId !== winner?.accountId);
  const primaryLoser = humanLosers.length > 0 ? humanLosers[humanLosers.length - 1] : null;

  // Chống bắt tay bơm điểm giữa người thắng & người thua
  if (winner?.accountId && primaryLoser?.accountId) {
    const winRoomP = room.players.find((p) => p.playerId === winner.accountId);
    const loseRoomP = room.players.find((p) => p.playerId === primaryLoser.accountId);
    const collusion = checkMatchCollusionRisk(winRoomP, loseRoomP);
    if (collusion.isCollusion) {
      await logAntiCheatEvent({
        playerId: winner.accountId,
        eventType: 'match_collusion_blocked',
        severity: 'high',
        ipHash: winRoomP?.ipHash || null,
        deviceFingerprint: winRoomP?.deviceFingerprint || null,
        details: {
          roomCode: room.code,
          winnerAccountId: winner.accountId,
          loserAccountId: primaryLoser.accountId,
          reason: collusion.reason,
        },
      });
      for (const hs of humanStandings) {
        resultsByAccountId.set(hs.accountId, {
          rewardDelta: 0,
          note: '🛡️ Hệ thống chống gian lận tạm giữ thưởng ván này (trùng thiết bị/IP).',
          quota: null,
        });
      }
      return resultsByAccountId;
    }
  }

  // Trừ 1 lượt chơi ngày cho mỗi người chơi thật có tài khoản
  const quotaResultByAcc = new Map();
  for (const hs of humanStandings) {
    const consumed = await consumeDailyRewardMatch(hs.accountId);
    quotaResultByAcc.set(hs.accountId, consumed);
  }

  const stake = REWARD_RULES.MATCH_WIN_STAKE_VND; // 500đ

  // 1. Nếu người thắng là tài khoản thật & còn lượt ngày -> thưởng +500đ (+10%..+20% nếu dùng Xúc Xắc Anime)
  if (winner?.accountId && !winner.isBot) {
    const wQuota = quotaResultByAcc.get(winner.accountId);
    if (wQuota?.allowed) {
      const winRoomP = room.players.find((p) => p.playerId === winner.accountId);
      const diceCfg = !room.balancedMode
        ? getDiceSkinConfig(winRoomP?.equippedDice || 'classic')
        : null;
      const bonusPct = diceCfg?.stats?.winBonusPct || 0;
      const bonusVnd = bonusPct > 0 ? Math.round((stake * bonusPct) / 100) : 0;
      const totalWinVnd = stake + bonusVnd;

      const bonusTag = bonusPct > 0 ? ` (+${bonusPct}% ${diceCfg.name})` : '';
      const fromText = primaryLoser
        ? `Thắng trận phòng ${room.code} (giành ${formatVnd(totalWinVnd)} từ ${primaryLoser.name}${bonusTag})`
        : `Thắng trận phòng ${room.code} (+${formatVnd(totalWinVnd)}${bonusTag})`;

      const adj = await adjustRewardPoints(winner.accountId, totalWinVnd, {
        source: 'match_win',
        description: fromText,
        meta: {
          roomCode: room.code,
          loserAccountId: primaryLoser?.accountId || null,
          diceKey: diceCfg?.key || 'classic',
          winBonusPct: bonusPct,
        },
      });
      resultsByAccountId.set(winner.accountId, {
        rewardDelta: adj.ok ? adj.delta : 0,
        newBalance: adj.newBalance,
        note: adj.ok ? `💵 Thắng trận: +${formatVnd(adj.delta)}${bonusTag}` : '',
        quota: wQuota.quota,
      });
    } else {
      resultsByAccountId.set(winner.accountId, {
        rewardDelta: 0,
        note:
          wQuota?.reason === 'need_ad'
            ? '🎟️ Đã hết 5 lượt Free hôm nay — Xem QC để mở thêm 5 lượt nhận thưởng!'
            : '🎟️ Đã đạt tối đa 10/10 lượt nhận thưởng hôm nay.',
        quota: wQuota?.quota || null,
      });
    }
  }

  // 2. Nếu là trận có người thật thua (PvP) -> người thua hạng cuối mất tối đa 500đ (nếu còn lượt ngày)
  if (primaryLoser?.accountId) {
    const lQuota = quotaResultByAcc.get(primaryLoser.accountId);
    if (lQuota?.allowed) {
      const adj = await adjustRewardPoints(primaryLoser.accountId, -stake, {
        source: 'match_loss_stake',
        description: `Thua trận phòng ${room.code} (mất ${formatVnd(stake)} cho ${winner?.name || 'người thắng'})`,
        meta: { roomCode: room.code, winnerAccountId: winner?.accountId || null },
      });
      resultsByAccountId.set(primaryLoser.accountId, {
        rewardDelta: adj.ok ? adj.delta : 0,
        newBalance: adj.newBalance,
        note: adj.ok && adj.delta < 0 ? `💸 Thua cược: ${formatVnd(adj.delta)}` : 'Đã trừ 1 lượt chơi ngày.',
        quota: lQuota.quota,
      });
    } else {
      resultsByAccountId.set(primaryLoser.accountId, {
        rewardDelta: 0,
        note: '🎟️ Ván giải trí (đã hết lượt nhận thưởng hôm nay).',
        quota: lQuota?.quota || null,
      });
    }
  }

  // Các người chơi thật còn lại (hạng 2, 3 không bị trừ cược)
  for (const hs of humanStandings) {
    if (!resultsByAccountId.has(hs.accountId)) {
      const q = quotaResultByAcc.get(hs.accountId);
      resultsByAccountId.set(hs.accountId, {
        rewardDelta: 0,
        note: q?.allowed ? 'Hoàn thành trận đấu.' : '🎟️ Đã hết lượt nhận thưởng hôm nay.',
        quota: q?.quota || null,
      });
    }
  }

  return resultsByAccountId;
}

/**
 * Đếm số bạn bè đang giữ chuỗi hợp lệ hôm nay (GMT+7) cho 1 người chơi.
 */
export async function countActiveStreakFriendsToday(playerId, todayStr = getGmt7DateString()) {
  if (!playerId || !isSupabaseConfigured || !supabase) return 0;
  const { data: rows } = await supabase
    .from('friendships')
    .select('id, streak_count, streak_last_date')
    .eq('status', 'accepted')
    .or(`requester_id.eq.${playerId},addressee_id.eq.${playerId}`);

  if (!Array.isArray(rows)) return 0;
  return rows.filter((r) => (Number(r.streak_count) || 0) >= 1 && r.streak_last_date === todayStr).length;
}

/**
 * Lấy trạng thái Thưởng Giữ Chuỗi 7 Ngày:
 * - Ngày 1–6: 500đ × số bạn giữ chuỗi hôm nay (tối đa 6 bạn = 3.000đ/ngày)
 * - Ngày 7: 2.000đ thưởng mốc tuần
 */
export async function getStreakRewardStatus(playerId) {
  if (!playerId || !isSupabaseConfigured || !supabase) return null;

  const { data: playerRow } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();

  if (!playerRow) return null;

  const today = getGmt7DateString();
  const yesterday = getYesterdayGmt7(today);
  const activeFriendsRaw = await countActiveStreakFriendsToday(playerId, today);
  const activeFriendsCapped = Math.min(REWARD_RULES.STREAK_MAX_FRIENDS, activeFriendsRaw);

  const lastClaimDate = playerRow.streak_reward_last_date || null;
  const claimedToday = lastClaimDate === today;
  const prevDay = Math.max(0, Number(playerRow.streak_reward_day) || 0);

  let nextDay = 1;
  if (claimedToday) {
    nextDay = prevDay;
  } else if (lastClaimDate === yesterday) {
    nextDay = prevDay >= 7 ? 1 : prevDay + 1;
  } else {
    nextDay = 1;
  }

  const isDay7 = nextDay === 7;
  const potentialReward =
    activeFriendsCapped <= 0
      ? 0
      : isDay7
        ? REWARD_RULES.STREAK_DAY7_VND
        : activeFriendsCapped * REWARD_RULES.STREAK_PER_FRIEND_VND;

  return {
    today,
    claimedToday,
    currentDay: claimedToday ? prevDay : Math.max(0, nextDay - 1),
    nextDay,
    isDay7,
    activeFriendsToday: activeFriendsRaw,
    activeFriendsCapped,
    maxFriends: REWARD_RULES.STREAK_MAX_FRIENDS,
    perFriendVnd: REWARD_RULES.STREAK_PER_FRIEND_VND,
    day7Vnd: REWARD_RULES.STREAK_DAY7_VND,
    potentialReward,
    canClaim: !claimedToday && activeFriendsCapped >= 1 && potentialReward > 0,
  };
}

/**
 * Nhận thưởng Giữ Chuỗi hôm nay (Ngày 1-6: 500đ/bạn tối đa 3.000đ; Ngày 7: 2.000đ).
 */
export async function claimDailyStreakReward(playerId) {
  const status = await getStreakRewardStatus(playerId);
  if (!status) return { ok: false, error: 'Không tải được trạng thái giữ chuỗi.' };
  if (status.claimedToday) {
    return { ok: false, error: 'Bạn đã nhận thưởng giữ chuỗi hôm nay rồi! Hẹn ngày mai nhé.' };
  }
  if (status.activeFriendsCapped < 1) {
    return {
      ok: false,
      error:
        'Hôm nay bạn chưa giữ chuỗi với người bạn nào! Hãy nhắn tin 1-1 hoặc chơi chung 1 ván với bạn bè (tối đa 6 bạn = 3.000đ/ngày).',
    };
  }

  const amount = status.potentialReward;
  const dayIndex = status.nextDay;

  const { error: claimErr } = await supabase.from('streak_reward_claims').insert({
    player_id: playerId,
    claim_date: status.today,
    day_index: dayIndex,
    active_friends_count: status.activeFriendsCapped,
    amount,
  });

  if (claimErr) {
    return { ok: false, error: 'Bạn đã nhận thưởng giữ chuỗi hôm nay rồi!' };
  }

  const desc =
    dayIndex === 7
      ? `🔥 Thưởng mốc Ngày 7 Giữ Chuỗi (+${formatVnd(amount)})`
      : `🔥 Thưởng Giữ Chuỗi Ngày ${dayIndex} (${status.activeFriendsCapped}/${REWARD_RULES.STREAK_MAX_FRIENDS} bạn = +${formatVnd(amount)})`;

  const adj = await adjustRewardPoints(playerId, amount, {
    source: 'streak_reward',
    description: desc,
    meta: { dayIndex, activeFriends: status.activeFriendsCapped },
  });

  await supabase
    .from('players')
    .update({
      streak_reward_day: dayIndex,
      streak_reward_last_date: status.today,
    })
    .eq('id', playerId);

  const nextStatus = await getStreakRewardStatus(playerId);
  return {
    ok: true,
    amount,
    dayIndex,
    activeFriends: status.activeFriendsCapped,
    newBalance: adj.newBalance,
    status: nextStatus,
  };
}

/**
 * Ghi nhận Link Ref khi người mới đăng ký bằng mã mời `refCode`.
 */
export async function registerReferralOnSignup({ refereeRow, referralCode }) {
  if (!refereeRow || !referralCode || !isSupabaseConfigured || !supabase) return null;
  const cleanCode = String(referralCode).trim().toUpperCase();
  if (!cleanCode) return null;

  const { data: referrerRow } = await supabase
    .from('players')
    .select('*')
    .eq('referral_code', cleanCode)
    .maybeSingle();

  if (!referrerRow || referrerRow.id === refereeRow.id) return null;

  const cheatCheck = checkReferralCloneRisk(referrerRow, refereeRow);
  const status = cheatCheck.isCheat ? 'rejected_cheat' : 'pending';

  await supabase
    .from('players')
    .update({ referred_by: referrerRow.id })
    .eq('id', refereeRow.id);

  await supabase.from('referrals').insert({
    referrer_id: referrerRow.id,
    referee_id: refereeRow.id,
    referee_play_seconds: 0,
    status,
    reward_amount: 0,
    cheat_reason: cheatCheck.reason,
  });

  if (cheatCheck.isCheat) {
    await logAntiCheatEvent({
      playerId: refereeRow.id,
      eventType: 'self_referral_clone_detected',
      severity: 'high',
      ipHash: refereeRow.last_ip_hash,
      deviceFingerprint: refereeRow.device_fingerprint,
      details: {
        referrerId: referrerRow.id,
        refereeId: refereeRow.id,
        reason: cheatCheck.reason,
      },
    });
  }

  return { referrerId: referrerRow.id, status, cheatReason: cheatCheck.reason };
}

/**
 * Cập nhật thời gian chơi liên tiếp thật (gọi từ heartbeat trong trận khi người chơi đang hoạt động)
 * -> Tự động trả thưởng +1.000đ cho người mời khi bạn mới chơi đủ 30 phút (1800s) liên tiếp (max 15 bạn = 15k)!
 */
export async function recordActivePlayTick(playerId, deltaSeconds = 30, onReferrerPaid = null) {
  if (!playerId || deltaSeconds <= 0 || !isSupabaseConfigured || !supabase) return null;

  const { data: row } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();

  if (!row) return null;

  const today = getGmt7DateString();
  const nextTotal = (Number(row.total_play_seconds) || 0) + deltaSeconds;
  const nextContinuous = (Number(row.continuous_play_seconds) || 0) + deltaSeconds;
  const prevDaily = row.daily_play_date === today ? Number(row.daily_play_seconds) || 0 : 0;
  const nextDaily = prevDaily + deltaSeconds;

  await supabase
    .from('players')
    .update({
      total_play_seconds: nextTotal,
      continuous_play_seconds: nextContinuous,
      daily_play_seconds: nextDaily,
      daily_play_date: today,
    })
    .eq('id', playerId);

  // Cập nhật nhiệm vụ hằng ngày "Chơi 15 phút" (900 giây -> tiến độ theo phút 0..15)
  const minsToday = Math.min(15, Math.floor(nextDaily / 60));
  if (minsToday > 0) {
    try {
      const { data: mRow } = await supabase
        .from('player_missions')
        .select('*')
        .eq('player_id', playerId)
        .eq('mission_key', 'daily_play_15m')
        .maybeSingle();
      if (!mRow || !mRow.is_claimed) {
        await supabase.from('player_missions').upsert(
          {
            player_id: playerId,
            mission_key: 'daily_play_15m',
            progress: minsToday,
            target: 15,
            is_completed: minsToday >= 15,
            is_claimed: Boolean(mRow?.is_claimed),
            type: 'daily',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'player_id,mission_key' }
        );
      }
    } catch {}
  }

  // Kiểm tra thưởng Link Ref (30 phút liên tiếp = 1800 giây)
  if (!row.referred_by) return { continuousSeconds: nextContinuous };

  const { data: refRow } = await supabase
    .from('referrals')
    .select('*')
    .eq('referee_id', playerId)
    .maybeSingle();

  if (!refRow || refRow.status !== 'pending') {
    return { continuousSeconds: nextContinuous };
  }

  const nextRefSeconds = Math.max(Number(refRow.referee_play_seconds) || 0, nextContinuous);
  if (nextRefSeconds < REWARD_RULES.REFERRAL_REQUIRED_SECONDS) {
    await supabase
      .from('referrals')
      .update({
        referee_play_seconds: nextRefSeconds,
        updated_at: new Date().toISOString(),
      })
      .eq('id', refRow.id);
    return { continuousSeconds: nextContinuous, refProgress: nextRefSeconds };
  }

  // Đạt đủ 30 phút liên tiếp! Kiểm tra chống gian lận lần cuối & giới hạn tối đa 15 bạn (15k)
  const { data: referrerRow } = await supabase
    .from('players')
    .select('*')
    .eq('id', refRow.referrer_id)
    .maybeSingle();

  const cheatCheck = checkReferralCloneRisk(referrerRow, row);
  if (cheatCheck.isCheat) {
    await supabase
      .from('referrals')
      .update({
        referee_play_seconds: nextRefSeconds,
        status: 'rejected_cheat',
        cheat_reason: cheatCheck.reason,
        updated_at: new Date().toISOString(),
      })
      .eq('id', refRow.id);
    await logAntiCheatEvent({
      playerId,
      eventType: 'referral_payout_rejected_clone',
      severity: 'high',
      ipHash: row.last_ip_hash,
      deviceFingerprint: row.device_fingerprint,
      details: { referrerId: refRow.referrer_id, reason: cheatCheck.reason },
    });
    return { continuousSeconds: nextContinuous, refRejected: true };
  }

  const { count: paidCount } = await supabase
    .from('referrals')
    .select('id', { count: 'exact', head: true })
    .eq('referrer_id', refRow.referrer_id)
    .eq('status', 'paid');

  if ((Number(paidCount) || 0) >= REWARD_RULES.REFERRAL_MAX_FRIENDS) {
    await supabase
      .from('referrals')
      .update({
        referee_play_seconds: nextRefSeconds,
        status: 'qualified',
        reward_amount: 0,
        qualified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', refRow.id);
    return { continuousSeconds: nextContinuous, refCapReached: true };
  }

  // Trả thưởng +1.000đ cho người mời!
  const rewardVnd = REWARD_RULES.REFERRAL_REWARD_VND;
  await supabase
    .from('referrals')
    .update({
      referee_play_seconds: nextRefSeconds,
      status: 'paid',
      reward_amount: rewardVnd,
      qualified_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', refRow.id);

  await adjustRewardPoints(refRow.referrer_id, rewardVnd, {
    source: 'referral_reward',
    description: `🔗 Thưởng mời bạn "${row.display_name}" chơi đủ 30 phút liên tiếp (+${formatVnd(rewardVnd)})`,
    meta: { refereeId: playerId, refereeName: row.display_name },
  });

  if (typeof onReferrerPaid === 'function') {
    onReferrerPaid({
      referrerId: refRow.referrer_id,
      refereeName: row.display_name,
      amount: rewardVnd,
    });
  }

  return { continuousSeconds: nextContinuous, refPaid: true };
}

/**
 * Reset thời gian chơi liên tiếp nếu người chơi rời trận / ngắt kết nối lâu.
 */
export async function resetContinuousPlay(playerId) {
  if (!playerId || !isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('players').update({ continuous_play_seconds: 0 }).eq('id', playerId);
  } catch {}
}

/**
 * Tạo yêu cầu Đổi Thưởng 100k / 200k / 300k (Thẻ cào hoặc Chuyển khoản).
 */
export async function createRedemptionRequest(
  playerId,
  { amount, method, providerOrBank, accountNumber, accountHolder = '', note = '' }
) {
  if (!playerId || !isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Server chưa cấu hình Supabase.' };
  }

  const parsedAmount = Number(amount);
  if (!REWARD_RULES.REDEEM_TIERS.includes(parsedAmount)) {
    return {
      ok: false,
      error: 'Chỉ hỗ trợ đổi các mốc: 100.000đ, 200.000đ hoặc 300.000đ (tối thiểu 100.000đ).',
    };
  }

  const cleanMethod = method === 'bank' ? 'bank' : method === 'card' ? 'card' : null;
  if (!cleanMethod) {
    return { ok: false, error: 'Vui lòng chọn hình thức Thẻ Cào hoặc Chuyển Khoản.' };
  }

  const cleanProvider = String(providerOrBank || '').trim().slice(0, 60);
  const cleanAccount = String(accountNumber || '').trim().slice(0, 60);
  const cleanHolder = String(accountHolder || '').trim().slice(0, 60);
  const cleanNote = String(note || '').trim().slice(0, 200);

  if (!cleanProvider || !cleanAccount) {
    return {
      ok: false,
      error:
        cleanMethod === 'bank'
          ? 'Vui lòng nhập đầy đủ Tên ngân hàng và Số tài khoản.'
          : 'Vui lòng chọn Nhà mạng và nhập Số điện thoại / Email nhận mã thẻ.',
    };
  }
  if (cleanMethod === 'bank' && !cleanHolder) {
    return { ok: false, error: 'Vui lòng nhập Tên chủ tài khoản ngân hàng.' };
  }

  if (redeemLocks.has(playerId)) {
    return { ok: false, error: 'Yêu cầu trước đang được xử lý, vui lòng chờ giây lát.' };
  }
  redeemLocks.add(playerId);

  try {
    const { data: row, error } = await supabase
      .from('players')
      .select('*')
      .eq('id', playerId)
      .maybeSingle();

    if (error || !row) {
      return { ok: false, error: 'Không tìm thấy tài khoản.' };
    }

    const trustScore = row.trust_score ?? 100;
    if (row.is_flagged_clone || trustScore < REWARD_RULES.MIN_TRUST_SCORE_TO_REDEEM) {
      await logAntiCheatEvent({
        playerId,
        eventType: 'redemption_blocked_clone',
        severity: 'high',
        ipHash: row.last_ip_hash,
        deviceFingerprint: row.device_fingerprint,
        details: { amount: parsedAmount, trustScore, flagReason: row.flag_reason },
      });
      return {
        ok: false,
        error: `🛡️ Tài khoản đang bị giới hạn đổi thưởng do hệ thống chống Clone (${row.flag_reason || 'Điểm uy tín thấp'}). Vui lòng gửi Phản Hồi để hỗ trợ kiểm tra!`,
      };
    }

    const balance = Math.max(0, Number(row.reward_points) || 0);
    if (balance < parsedAmount) {
      return {
        ok: false,
        error: `Số dư không đủ! Cần ${formatVnd(parsedAmount)} (hiện có ${formatVnd(balance)}).`,
      };
    }

    const adj = await adjustRewardPoints(playerId, -parsedAmount, {
      source: 'redemption_request',
      description: `💳 Yêu cầu đổi ${formatVnd(parsedAmount)} (${cleanMethod === 'bank' ? 'CK' : 'Thẻ'} - ${cleanProvider})`,
      meta: { method: cleanMethod, provider: cleanProvider },
    });

    if (!adj.ok) {
      return { ok: false, error: adj.error || 'Không thể trừ số dư để tạo đơn đổi thưởng.' };
    }

    const { data: reqRow, error: insErr } = await supabase
      .from('redemption_requests')
      .insert({
        player_id: playerId,
        amount: parsedAmount,
        method: cleanMethod,
        provider_or_bank: cleanProvider,
        account_number: cleanAccount,
        account_holder: cleanHolder || null,
        note: cleanNote || null,
        status: 'pending',
        risk_flags: trustScore < 85 ? `trust:${trustScore}` : null,
      })
      .select('*')
      .single();

    if (insErr || !reqRow) {
      // Hoàn tiền lại nếu tạo đơn thất bại
      await adjustRewardPoints(playerId, parsedAmount, {
        source: 'redemption_refund',
        description: 'Hoàn điểm do lỗi tạo yêu cầu đổi thưởng',
      });
      return { ok: false, error: 'Lỗi lưu yêu cầu đổi thưởng.' };
    }

    return {
      ok: true,
      request: reqRow,
      newBalance: adj.newBalance,
    };
  } finally {
    redeemLocks.delete(playerId);
  }
}

/**
 * Tổng hợp toàn bộ dữ liệu Trung Tâm Đổi Thưởng cho 1 người chơi.
 */
export async function fetchRewardsOverview(playerId) {
  if (!playerId || !isSupabaseConfigured || !supabase) return null;

  const { data: playerRow } = await supabase
    .from('players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();

  if (!playerRow) return null;

  const refCode = await ensureReferralCode(playerRow);
  const quota = computeDailyQuota(playerRow);
  const streak = await getStreakRewardStatus(playerId);

  const [refRes, redRes, ledRes] = await Promise.all([
    supabase
      .from('referrals')
      .select('id, referee_id, referee_play_seconds, status, reward_amount, cheat_reason, created_at')
      .eq('referrer_id', playerId)
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('redemption_requests')
      .select('*')
      .eq('player_id', playerId)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('reward_ledger')
      .select('*')
      .eq('player_id', playerId)
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  const refRows = refRes.data || [];
  const refereeIds = refRows.map((r) => r.referee_id).filter(Boolean);
  let refereeMap = new Map();
  if (refereeIds.length > 0) {
    const { data: pRows } = await supabase
      .from('players')
      .select('id, display_name, level')
      .in('id', refereeIds);
    for (const pr of pRows || []) {
      refereeMap.set(pr.id, pr);
    }
  }

  const referrals = refRows.map((r) => {
    const info = refereeMap.get(r.referee_id);
    return {
      id: r.id,
      refereeName: info?.display_name || 'Chiến Binh',
      refereeLevel: info?.level || 1,
      playSeconds: Number(r.referee_play_seconds) || 0,
      requiredSeconds: REWARD_RULES.REFERRAL_REQUIRED_SECONDS,
      status: r.status,
      rewardAmount: Number(r.reward_amount) || 0,
      cheatReason: r.cheat_reason || null,
      createdAt: r.created_at,
    };
  });

  const paidRefCount = referrals.filter((r) => r.status === 'paid').length;
  const totalRefEarned = referrals.reduce((sum, r) => sum + (r.rewardAmount || 0), 0);

  return {
    rewardPoints: Math.max(0, Number(playerRow.reward_points) || 0),
    referralCode: refCode || '',
    trustScore: playerRow.trust_score ?? 100,
    isFlaggedClone: Boolean(playerRow.is_flagged_clone),
    flagReason: playerRow.flag_reason || null,
    quota,
    streak,
    referralSummary: {
      paidCount: paidRefCount,
      maxFriends: REWARD_RULES.REFERRAL_MAX_FRIENDS,
      rewardPerFriend: REWARD_RULES.REFERRAL_REWARD_VND,
      maxTotalEarned: REWARD_RULES.REFERRAL_MAX_TOTAL_VND,
      totalEarned: totalRefEarned,
      requiredMinutes: Math.round(REWARD_RULES.REFERRAL_REQUIRED_SECONDS / 60),
      list: referrals,
    },
    redemptions: redRes.data || [],
    ledger: ledRes.data || [],
  };
}
