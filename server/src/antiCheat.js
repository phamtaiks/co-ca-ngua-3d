import crypto from 'node:crypto';
import { REWARD_RULES } from '../../shared/rewards.js';
import { isSupabaseConfigured, JWT_SECRET, supabase } from './db/supabase.js';

/**
 * Lấy IP thực của request (hỗ trợ Render / Vercel reverse proxy x-forwarded-for)
 * và băm SHA-256 kèm salt để bảo mật riêng tư nhưng vẫn phát hiện được trùng IP/clone.
 */
export function extractClientIp(reqOrSocket) {
  const headers = reqOrSocket?.headers || reqOrSocket?.handshake?.headers || {};
  const forwarded = String(headers['x-forwarded-for'] || '').split(',')[0].trim();
  const realIp = String(headers['x-real-ip'] || '').trim();
  const raw =
    forwarded ||
    realIp ||
    reqOrSocket?.ip ||
    reqOrSocket?.socket?.remoteAddress ||
    reqOrSocket?.handshake?.address ||
    'unknown';
  return raw.replace(/^::ffff:/, '');
}

export function hashIp(ip) {
  const clean = String(ip || 'unknown').trim();
  return crypto
    .createHash('sha256')
    .update(`${clean}|${JWT_SECRET}|ccn3d_ac_v1`)
    .digest('hex')
    .slice(0, 32);
}

export function sanitizeFingerprint(fp) {
  const clean = String(fp || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean.length >= 8 ? clean : null;
}

export function generateReferralCode(seedStr = '') {
  const rnd = crypto.randomBytes(6).toString('hex');
  return crypto
    .createHash('sha256')
    .update(`${seedStr}|${rnd}|${Date.now()}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
}

export async function logAntiCheatEvent({
  playerId = null,
  eventType,
  severity = 'medium',
  ipHash = null,
  deviceFingerprint = null,
  details = {},
}) {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('anti_cheat_logs').insert({
      player_id: playerId,
      event_type: eventType,
      severity,
      ip_hash: ipHash,
      device_fingerprint: deviceFingerprint,
      details,
    });
  } catch (err) {
    console.warn('[AntiCheat] log error:', err?.message);
  }
}

/**
 * Kiểm tra rủi ro tạo tài khoản Clone hàng loạt trước khi đăng ký.
 * - Chặn cứng nếu 1 thiết bị tạo quá MAX_ACCOUNTS_PER_DEVICE (5) tài khoản.
 * - Gắn cờ `isFlaggedClone` & hạ `trustScore` nếu >= 3 tài khoản/thiết bị hoặc >= 4 tài khoản/IP trong 24h.
 */
export async function evaluateRegistrationAntiCheat({ ipHash, deviceFingerprint }) {
  if (!isSupabaseConfigured || !supabase) {
    return { allowed: true, isFlaggedClone: false, trustScore: 100, flagReason: null };
  }

  let sameDeviceCount = 0;
  let sameIp24hCount = 0;

  try {
    if (deviceFingerprint) {
      const { count } = await supabase
        .from('players')
        .select('id', { count: 'exact', head: true })
        .eq('device_fingerprint', deviceFingerprint);
      sameDeviceCount = Number(count) || 0;
    }

    if (ipHash) {
      const since24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { count } = await supabase
        .from('players')
        .select('id', { count: 'exact', head: true })
        .eq('last_ip_hash', ipHash)
        .gte('created_at', since24h);
      sameIp24hCount = Number(count) || 0;
    }
  } catch {
    // Nếu chưa chạy SQL phase14_schema, vẫn cho đăng ký bình thường
    return { allowed: true, isFlaggedClone: false, trustScore: 100, flagReason: null };
  }

  if (deviceFingerprint && sameDeviceCount >= REWARD_RULES.MAX_ACCOUNTS_PER_DEVICE) {
    await logAntiCheatEvent({
      eventType: 'clone_register_blocked',
      severity: 'high',
      ipHash,
      deviceFingerprint,
      details: { sameDeviceCount, sameIp24hCount },
    });
    return {
      allowed: false,
      error: `Thiết bị này đã vượt quá giới hạn đăng ký (${REWARD_RULES.MAX_ACCOUNTS_PER_DEVICE} tài khoản) để chống tạo clone trục lợi.`,
    };
  }

  const reasons = [];
  let trustScore = 100;

  if (deviceFingerprint && sameDeviceCount >= REWARD_RULES.FLAG_CLONE_DEVICE_THRESHOLD - 1) {
    reasons.push(`Trùng thiết bị với ${sameDeviceCount} tài khoản khác`);
    trustScore -= 35;
  }
  if (ipHash && sameIp24hCount >= REWARD_RULES.FLAG_CLONE_IP_24H_THRESHOLD - 1) {
    reasons.push(`Cùng IP tạo ${sameIp24hCount + 1} tài khoản trong 24h`);
    trustScore -= 30;
  }

  const isFlaggedClone = reasons.length > 0;
  return {
    allowed: true,
    isFlaggedClone,
    trustScore: Math.max(10, trustScore),
    flagReason: reasons.length > 0 ? reasons.join('; ') : null,
    sameDeviceCount,
    sameIp24hCount,
  };
}

/**
 * Kiểm tra gian lận tự mời clone (Self-Referral) giữa người mời & người được mời.
 */
export function checkReferralCloneRisk(referrerRow, refereeRow) {
  if (!referrerRow || !refereeRow) {
    return { isCheat: true, reason: 'Thiếu thông tin người mời hoặc người được mời.' };
  }
  if (referrerRow.id === refereeRow.id) {
    return { isCheat: true, reason: 'Không thể tự mời chính mình.' };
  }
  if (
    referrerRow.device_fingerprint &&
    refereeRow.device_fingerprint &&
    referrerRow.device_fingerprint === refereeRow.device_fingerprint
  ) {
    return { isCheat: true, reason: 'Phát hiện trùng thiết bị (Clone tự mời bản thân).' };
  }
  if (
    referrerRow.last_ip_hash &&
    refereeRow.last_ip_hash &&
    referrerRow.last_ip_hash === refereeRow.last_ip_hash
  ) {
    return { isCheat: true, reason: 'Phát hiện trùng địa chỉ mạng/IP với người mời.' };
  }
  if (refereeRow.is_flagged_clone) {
    return {
      isCheat: true,
      reason: `Tài khoản được mời bị gắn cờ Clone (${refereeRow.flag_reason || 'nhiều tài khoản cùng máy'}).`,
    };
  }
  return { isCheat: false, reason: null };
}

/**
 * Kiểm tra gian lận bơm điểm thắng-thua (Win-trading giữa 2 acc cùng máy / cùng IP).
 */
export function checkMatchCollusionRisk(winnerPlayer, loserPlayer) {
  if (!winnerPlayer || !loserPlayer) return { isCollusion: false };
  if (winnerPlayer.isBot || loserPlayer.isBot) return { isCollusion: false };
  if (
    winnerPlayer.deviceFingerprint &&
    loserPlayer.deviceFingerprint &&
    winnerPlayer.deviceFingerprint === loserPlayer.deviceFingerprint
  ) {
    return { isCollusion: true, reason: 'Trùng thiết bị giữa người thắng và người thua.' };
  }
  if (
    winnerPlayer.ipHash &&
    loserPlayer.ipHash &&
    winnerPlayer.ipHash === loserPlayer.ipHash
  ) {
    return { isCollusion: true, reason: 'Trùng địa chỉ IP giữa người thắng và người thua.' };
  }
  return { isCollusion: false };
}
