import express from 'express';
import { FACTIONS, FACTION_IDS } from '../../shared/factions.js';
import {
  createDefaultFactionMastery,
  createDefaultSkillLevels,
  MAX_SKILL_LEVEL,
  SKILL_SLOT_2_UNLOCK_LEVEL,
} from '../../shared/skills.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import {
  applyExpGain,
  awardFactionProgression,
  fetchPlayerFactions,
  formatPublicProfile,
} from './progressionEngine.js';

const router = express.Router();

function requireSupabase(_req, res, next) {
  if (!isSupabaseConfigured || !supabase) {
    return res.status(503).json({
      ok: false,
      error: 'Server chưa cấu hình Supabase để lưu nâng cấp kỹ năng.',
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
 * Đọc cấp độ 8 kỹ năng + level tài khoản từ Supabase cho 1 playerId.
 */
export async function loadPlayerSkillData(playerId) {
  const defaults = {
    level: 1,
    skillPoints: 0,
    skillLevels: createDefaultSkillLevels(),
    factions: createDefaultFactionMastery(),
    profile: null,
  };

  if (!playerId || !isSupabaseConfigured || !supabase) {
    return defaults;
  }

  const [{ data: playerRow, error: pErr }, { data: skillRows, error: sErr }, factions] =
    await Promise.all([
      supabase.from('players').select('*').eq('id', playerId).maybeSingle(),
      supabase.from('player_skills').select('*').eq('player_id', playerId),
      fetchPlayerFactions(playerId),
    ]);

  if (pErr || !playerRow) {
    return defaults;
  }

  const skillLevels = createDefaultSkillLevels();
  if (!sErr && Array.isArray(skillRows)) {
    for (const row of skillRows) {
      if (skillLevels[row.faction] && (row.skill_slot === 1 || row.skill_slot === 2)) {
        skillLevels[row.faction][row.skill_slot] = Math.max(
          1,
          Math.min(MAX_SKILL_LEVEL, Number(row.skill_level) || 1)
        );
      }
    }
  }

  return {
    level: Math.max(1, Number(playerRow.level) || 1),
    skillPoints: Math.max(0, Number(playerRow.skill_points) || 0),
    skillLevels,
    factions,
    profile: formatPublicProfile(playerRow),
  };
}

/**
 * GET /api/skills/me
 */
router.get('/skills/me', requireSupabase, requireAuth, async (req, res) => {
  try {
    const data = await loadPlayerSkillData(req.auth.playerId);
    if (!data.profile) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }
    return res.json({
      ok: true,
      level: data.level,
      skillPoints: data.skillPoints,
      skillLevels: data.skillLevels,
      factions: data.factions,
      profile: data.profile,
    });
  } catch (err) {
    console.error('[Skills] GET /skills/me error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi tải kỹ năng.' });
  }
});

/**
 * POST /api/skills/upgrade
 * Body: { faction, skillSlot }
 */
router.post('/skills/upgrade', requireSupabase, requireAuth, async (req, res) => {
  try {
    const faction = String(req.body?.faction || '').trim();
    const skillSlot = Number(req.body?.skillSlot);

    if (!FACTION_IDS.includes(faction)) {
      return res.status(400).json({ ok: false, error: 'Phe không hợp lệ.' });
    }
    if (skillSlot !== 1 && skillSlot !== 2) {
      return res.status(400).json({ ok: false, error: 'Ô kỹ năng phải là 1 hoặc 2.' });
    }

    const current = await loadPlayerSkillData(req.auth.playerId);
    if (!current.profile) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }

    const factionState = current.factions?.[faction] || { level: 1, skillPoints: 0 };
    const factionName = FACTIONS[faction]?.shortName || faction;

    if (skillSlot === 2 && factionState.level < SKILL_SLOT_2_UNLOCK_LEVEL) {
      return res.status(403).json({
        ok: false,
        error: `Cần cày giới ${factionName} đạt Lv.${SKILL_SLOT_2_UNLOCK_LEVEL} (hiện Lv.${factionState.level}) để mở khóa & nâng cấp Kỹ năng 2!`,
      });
    }

    const useFactionSp = factionState.skillPoints >= 1;
    if (!useFactionSp && current.skillPoints < 1) {
      return res.status(400).json({
        ok: false,
        error: `Bạn không đủ Điểm Kỹ Năng ${factionName} (hoặc Điểm KN chung) để nâng cấp!`,
      });
    }

    const curLv = current.skillLevels[faction][skillSlot] || 1;
    if (curLv >= MAX_SKILL_LEVEL) {
      return res.status(400).json({
        ok: false,
        error: `Kỹ năng này đã đạt cấp tối đa Lv.${MAX_SKILL_LEVEL}!`,
      });
    }

    const nextLv = curLv + 1;

    const { error: upsertErr } = await supabase.from('player_skills').upsert(
      {
        player_id: req.auth.playerId,
        faction,
        skill_slot: skillSlot,
        skill_level: nextLv,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id,faction,skill_slot' }
    );

    if (upsertErr) {
      console.error('[Skills] Upsert error:', upsertErr.message);
      return res.status(500).json({ ok: false, error: 'Không thể lưu cấp độ kỹ năng mới.' });
    }

    if (useFactionSp) {
      const { error: decF } = await supabase
        .from('player_factions')
        .update({
          skill_points: Math.max(0, factionState.skillPoints - 1),
          updated_at: new Date().toISOString(),
        })
        .eq('player_id', req.auth.playerId)
        .eq('faction', faction);

      if (decF) {
        console.error('[Skills] Decrement faction skill_points error:', decF.message);
        return res.status(500).json({ ok: false, error: 'Lỗi trừ Điểm Kỹ Năng của giới.' });
      }
    } else {
      const { error: decErr } = await supabase
        .from('players')
        .update({ skill_points: Math.max(0, current.skillPoints - 1) })
        .eq('id', req.auth.playerId);

      if (decErr) {
        console.error('[Skills] Decrement skill_points error:', decErr.message);
        return res.status(500).json({ ok: false, error: 'Lỗi trừ Điểm Kỹ Năng.' });
      }
    }

    const updated = await loadPlayerSkillData(req.auth.playerId);
    return res.json({
      ok: true,
      upgraded: { faction, skillSlot, newLevel: nextLv },
      level: updated.level,
      skillPoints: updated.skillPoints,
      skillLevels: updated.skillLevels,
      factions: updated.factions,
      profile: updated.profile,
    });
  } catch (err) {
    console.error('[Skills] Upgrade exception:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi nâng cấp kỹ năng.' });
  }
});

/**
 * POST /api/dev/grant-progress
 * Dùng cho chế độ test nhanh (?dev=1): cộng +500 EXP và +10 Điểm Kỹ Năng cho tài khoản hiện tại.
 */
router.post('/dev/grant-progress', requireSupabase, requireAuth, async (req, res) => {
  try {
    const { data: row, error: fetchErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', req.auth.playerId)
      .maybeSingle();

    if (fetchErr || !row) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }

    const levelCalc = applyExpGain(row, 500);
    const totalSkillPoints = levelCalc.newSkillPoints + 10;

    const { error: updateErr } = await supabase
      .from('players')
      .update({
        level: levelCalc.newLevel,
        exp: levelCalc.newExp,
        skill_points: totalSkillPoints,
      })
      .eq('id', req.auth.playerId);

    if (updateErr) {
      return res.status(500).json({ ok: false, error: 'Không thể cộng EXP/Điểm KN test.' });
    }

    // Đồng thời cộng EXP & Điểm KN test cho các giới (mặc định cả 4 giới nếu không chỉ định)
    const reqFaction = String(req.body?.faction || '').trim();
    const targetFactions = FACTION_IDS.includes(reqFaction) ? [reqFaction] : FACTION_IDS;
    for (const fid of targetFactions) {
      await awardFactionProgression(req.auth.playerId, fid, {
        extraExp: 450,
        extraSkillPoints: 4,
      });
    }

    const updated = await loadPlayerSkillData(req.auth.playerId);
    return res.json({
      ok: true,
      gainedExp: 500,
      gainedSkillPoints: 10 + levelCalc.levelsGained,
      levelUp: levelCalc.levelUp,
      prevLevel: levelCalc.prevLevel,
      newLevel: levelCalc.newLevel,
      level: updated.level,
      skillPoints: updated.skillPoints,
      skillLevels: updated.skillLevels,
      factions: updated.factions,
      profile: updated.profile,
    });
  } catch (err) {
    console.error('[Dev] grant-progress error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi chạy dev grant.' });
  }
});

export default router;
