import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { BACKGROUNDS, isBackgroundUnlocked } from '../../shared/backgrounds.js';
import { isSupabaseConfigured, JWT_SECRET, supabase } from './db/supabase.js';
import { formatPublicProfile } from './progressionEngine.js';
import {
  evaluateRegistrationAntiCheat,
  extractClientIp,
  generateReferralCode,
  hashIp,
  sanitizeFingerprint,
} from './antiCheat.js';
import { registerReferralOnSignup } from './rewardsEngine.js';

const router = express.Router();
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

export function signAuthToken(player) {
  return jwt.sign(
    {
      playerId: player.id,
      username: player.username,
    },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
}

export function verifyAuthToken(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const decoded = jwt.verify(token.trim(), JWT_SECRET);
    if (!decoded?.playerId) return null;
    return decoded;
  } catch {
    return null;
  }
}

function requireSupabase(_req, res, next) {
  if (!isSupabaseConfigured || !supabase) {
    return res.status(503).json({
      ok: false,
      error:
        'Server chưa cấu hình Supabase (SUPABASE_URL / SUPABASE_SERVICE_KEY). Bạn vẫn có thể chọn Chơi Khách!',
    });
  }
  return next();
}

function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    return res.status(401).json({ ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
  }
  req.auth = decoded;
  return next();
}

/**
 * POST /api/auth/register
 */
router.post('/auth/register', requireSupabase, async (req, res) => {
  try {
    const rawUsername = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const displayName = String(req.body?.displayName || '').trim().slice(0, 20) || rawUsername;
    const referralCode = String(req.body?.referralCode || '').trim().toUpperCase().slice(0, 16);
    const deviceFingerprint = sanitizeFingerprint(req.body?.deviceFingerprint);
    const ipHash = hashIp(extractClientIp(req));

    if (!USERNAME_REGEX.test(rawUsername)) {
      return res.status(400).json({
        ok: false,
        error: 'Tên đăng nhập phải từ 3–24 ký tự (chỉ gồm chữ cái, số và dấu gạch dưới _).',
      });
    }

    if (password.length < 6 || password.length > 72) {
      return res.status(400).json({
        ok: false,
        error: 'Mật khẩu phải từ 6 ký tự trở lên.',
      });
    }

    const { data: existing, error: checkErr } = await supabase
      .from('players')
      .select('id')
      .eq('username', rawUsername)
      .maybeSingle();

    if (checkErr) {
      console.error('[Auth] Register lookup error:', checkErr.message);
      return res.status(500).json({ ok: false, error: 'Lỗi kiểm tra tài khoản trên cơ sở dữ liệu.' });
    }

    if (existing) {
      return res.status(409).json({ ok: false, error: 'Tên đăng nhập này đã có người sử dụng.' });
    }

    // Chống tạo tài khoản Clone hàng loạt theo thiết bị & IP
    const ac = await evaluateRegistrationAntiCheat({ ipHash, deviceFingerprint });
    if (!ac.allowed) {
      return res.status(403).json({ ok: false, error: ac.error });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const myRefCode = generateReferralCode(rawUsername);

    const insertPayload = {
      username: rawUsername,
      password_hash: passwordHash,
      display_name: displayName,
      level: 1,
      exp: 0,
      skill_points: 0,
      wins: 0,
      matches: 0,
      selected_bg: 'default_four_realms',
      referral_code: myRefCode,
      device_fingerprint: deviceFingerprint,
      last_ip_hash: ipHash,
      trust_score: ac.trustScore ?? 100,
      is_flagged_clone: Boolean(ac.isFlaggedClone),
      flag_reason: ac.flagReason || null,
    };

    let { data: created, error: insertErr } = await supabase
      .from('players')
      .insert(insertPayload)
      .select('*')
      .single();

    // Fallback an toàn nếu người dùng chưa kịp chạy phase14_schema.sql trên Supabase
    if (insertErr && /column .* does not exist/i.test(insertErr.message || '')) {
      const retry = await supabase
        .from('players')
        .insert({
          username: rawUsername,
          password_hash: passwordHash,
          display_name: displayName,
          level: 1,
          exp: 0,
          skill_points: 0,
          wins: 0,
          matches: 0,
          selected_bg: 'default_four_realms',
        })
        .select('*')
        .single();
      created = retry.data;
      insertErr = retry.error;
    }

    if (insertErr || !created) {
      console.error('[Auth] Register insert error:', insertErr?.message);
      return res.status(500).json({ ok: false, error: 'Không thể tạo tài khoản mới.' });
    }

    if (referralCode) {
      registerReferralOnSignup({ refereeRow: created, referralCode }).catch((e) =>
        console.warn('[Auth] registerReferral warn:', e?.message)
      );
    }

    const token = signAuthToken(created);
    return res.status(201).json({
      ok: true,
      token,
      profile: formatPublicProfile(created),
    });
  } catch (err) {
    console.error('[Auth] Register exception:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi đăng ký.' });
  }
});

/**
 * POST /api/auth/login
 */
router.post('/auth/login', requireSupabase, async (req, res) => {
  try {
    const rawUsername = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!rawUsername || !password) {
      return res.status(400).json({ ok: false, error: 'Vui lòng nhập đầy đủ tài khoản và mật khẩu.' });
    }

    const { data: row, error: fetchErr } = await supabase
      .from('players')
      .select('*')
      .eq('username', rawUsername)
      .maybeSingle();

    if (fetchErr) {
      console.error('[Auth] Login lookup error:', fetchErr.message);
      return res.status(500).json({ ok: false, error: 'Lỗi truy vấn tài khoản.' });
    }

    if (!row) {
      return res.status(401).json({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' });
    }

    const matched = await bcrypt.compare(password, row.password_hash);
    if (!matched) {
      return res.status(401).json({ ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' });
    }

    // Cập nhật dấu vân tay thiết bị & IP hash khi đăng nhập (phục vụ chống clone)
    const deviceFingerprint = sanitizeFingerprint(req.body?.deviceFingerprint);
    const ipHash = hashIp(extractClientIp(req));
    try {
      const updates = { last_ip_hash: ipHash };
      if (deviceFingerprint) updates.device_fingerprint = deviceFingerprint;
      await supabase.from('players').update(updates).eq('id', row.id);
    } catch {}

    const token = signAuthToken(row);
    return res.json({
      ok: true,
      token,
      profile: formatPublicProfile(row),
    });
  } catch (err) {
    console.error('[Auth] Login exception:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi đăng nhập.' });
  }
});

/**
 * GET /api/profile/me
 */
router.get('/profile/me', requireSupabase, requireAuth, async (req, res) => {
  try {
    const { data: row, error } = await supabase
      .from('players')
      .select('*')
      .eq('id', req.auth.playerId)
      .maybeSingle();

    if (error || !row) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy hồ sơ người chơi.' });
    }

    return res.json({
      ok: true,
      profile: formatPublicProfile(row),
    });
  } catch (err) {
    console.error('[Profile] Fetch me exception:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi tải hồ sơ.' });
  }
});

/**
 * POST /api/profile/background
 */
router.post('/profile/background', requireSupabase, requireAuth, async (req, res) => {
  try {
    const bgId = String(req.body?.selectedBg || req.body?.backgroundId || '').trim();
    const bgConfig = BACKGROUNDS[bgId];
    if (!bgConfig) {
      return res.status(400).json({ ok: false, error: 'Background không tồn tại.' });
    }

    const { data: row, error: fetchErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', req.auth.playerId)
      .maybeSingle();

    if (fetchErr || !row) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy hồ sơ người chơi.' });
    }

    if (!isBackgroundUnlocked(bgId, row.level)) {
      return res.status(403).json({
        ok: false,
        error: `Cần đạt cấp Lv.${bgConfig.unlockLevel} để mở khóa "${bgConfig.name}".`,
      });
    }

    const { data: updated, error: updateErr } = await supabase
      .from('players')
      .update({ selected_bg: bgId })
      .eq('id', req.auth.playerId)
      .select('*')
      .single();

    if (updateErr || !updated) {
      return res.status(500).json({ ok: false, error: 'Không thể lưu Background mới.' });
    }

    return res.json({
      ok: true,
      profile: formatPublicProfile(updated),
    });
  } catch (err) {
    console.error('[Profile] Update bg exception:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi đổi Background.' });
  }
});

export default router;
