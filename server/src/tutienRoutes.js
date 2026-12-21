import crypto from 'node:crypto';
import express from 'express';
import {
  calculateHeroStats,
  calculateTeamPower,
  DUPLICATE_SHARD_YIELD,
  getHeroDef,
  getHeroUpgradeCost,
  getStarterHeroIds,
  MAX_HERO_LEVEL,
  MAX_HERO_SKILL_LEVEL,
  MAX_HERO_STARS,
  SUMMON_COSTS,
  TUTIEN_HERO_IDS,
  TUTIEN_HERO_LIST,
} from '../../shared/tutienHeroes.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import {
  adjustMultiverseCurrencies,
  getOrCreateMultiverseProfile,
  hasRealmAccess,
} from './multiverseEngine.js';
import {
  generateAiArenaOpponent,
  generateTowerEnemyTeam,
  simulateTuTienBattle,
} from './tutienBattleEngine.js';

import {
  breakthroughCultivation,
  buildTuTienWorldBundle,
  devGrantTuTienWorld,
  handleElixirAction,
  handleNpcQuestAction,
  recordWorldMobKill,
  unlockSteleAndSavePos,
} from './tutienWorldEngine.js';

const router = express.Router();

// Fallback bộ nhớ RAM nếu chạy local chưa cấu hình Supabase hoặc chưa chạy phase15_tutien_schema.sql
const memHeroes = new Map(); // playerId -> Map(heroId -> heroState)
const memProgress = new Map(); // playerId -> { teamSlots, towerFloor, arenaPoints, totalWins }

function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    return res.status(401).json({ ok: false, error: 'Hãy đăng nhập để tham gia Tu Tiên Giới!' });
  }
  req.auth = decoded;
  return next();
}

function formatHeroRow(r) {
  return {
    heroId: r.hero_id || r.heroId,
    level: Math.max(1, Number(r.level) || 1),
    stars: Math.max(1, Number(r.stars) || 1),
    shards: Math.max(0, Number(r.shards) || 0),
    skillLevel: Math.max(1, Number(r.skill_level ?? r.skillLevel) || 1),
  };
}

function ensureMemState(playerId) {
  if (!memHeroes.has(playerId)) {
    const hm = new Map();
    for (const hid of getStarterHeroIds()) {
      hm.set(hid, { heroId: hid, level: 1, stars: 1, shards: 0, skillLevel: 1 });
    }
    memHeroes.set(playerId, hm);
  }
  if (!memProgress.has(playerId)) {
    memProgress.set(playerId, {
      teamSlots: getStarterHeroIds(),
      towerFloor: 1,
      arenaPoints: 1000,
      totalWins: 0,
    });
  }
  return {
    heroMap: Object.fromEntries(memHeroes.get(playerId).entries()),
    progress: memProgress.get(playerId),
  };
}

async function getOrInitTuTienState(playerId) {
  const mv = await getOrCreateMultiverseProfile(playerId);

  if (!isSupabaseConfigured || !supabase) {
    const m = ensureMemState(playerId);
    return {
      heroes: m.heroMap,
      progress: m.progress,
      spiritStones: mv.spiritStones,
      timeShards: mv.timeShards,
      mvProfile: mv,
    };
  }

  try {
    const [{ data: hRows, error: hErr }, { data: pRow, error: pErr }] = await Promise.all([
      supabase.from('tutien_heroes').select('*').eq('player_id', playerId),
      supabase.from('tutien_progress').select('*').eq('player_id', playerId).maybeSingle(),
    ]);

    if (hErr || pErr) {
      // Bảng chưa tạo trên Supabase -> fallback RAM an toàn
      const m = ensureMemState(playerId);
      return {
        heroes: m.heroMap,
        progress: m.progress,
        spiritStones: mv.spiritStones,
        timeShards: mv.timeShards,
        mvProfile: mv,
      };
    }

    const heroMap = {};
    if (!hRows || hRows.length === 0) {
      const starters = getStarterHeroIds();
      const rowsToInsert = starters.map((hid) => ({
        player_id: playerId,
        hero_id: hid,
        level: 1,
        stars: 1,
        shards: 0,
        skill_level: 1,
      }));
      await supabase.from('tutien_heroes').upsert(rowsToInsert, { onConflict: 'player_id,hero_id' });
      for (const hid of starters) {
        heroMap[hid] = { heroId: hid, level: 1, stars: 1, shards: 0, skillLevel: 1 };
      }
    } else {
      for (const r of hRows) {
        if (getHeroDef(r.hero_id)) {
          heroMap[r.hero_id] = formatHeroRow(r);
        }
      }
    }

    let progress;
    if (!pRow) {
      const initSlots = getStarterHeroIds().filter((id) => heroMap[id]).slice(0, 3);
      const insertProg = {
        player_id: playerId,
        team_slots: initSlots,
        tower_floor: 1,
        arena_points: 1000,
        total_wins: 0,
      };
      await supabase.from('tutien_progress').upsert(insertProg, { onConflict: 'player_id' });
      progress = {
        teamSlots: initSlots,
        towerFloor: 1,
        arenaPoints: 1000,
        totalWins: 0,
      };
    } else {
      const rawSlots = Array.isArray(pRow.team_slots) ? pRow.team_slots : [];
      let validSlots = rawSlots.filter((id) => Boolean(heroMap[id])).slice(0, 3);
      if (validSlots.length === 0) {
        validSlots = Object.keys(heroMap).slice(0, 3);
      }
      progress = {
        teamSlots: validSlots,
        towerFloor: Math.max(1, Number(pRow.tower_floor) || 1),
        arenaPoints: Math.max(800, Number(pRow.arena_points) || 1000),
        totalWins: Math.max(0, Number(pRow.total_wins) || 0),
      };
    }

    return {
      heroes: heroMap,
      progress,
      spiritStones: mv.spiritStones,
      timeShards: mv.timeShards,
      mvProfile: mv,
    };
  } catch {
    const m = ensureMemState(playerId);
    return {
      heroes: m.heroMap,
      progress: m.progress,
      spiritStones: mv.spiritStones,
      timeShards: mv.timeShards,
      mvProfile: mv,
    };
  }
}

async function saveHeroRow(playerId, heroState) {
  if (memHeroes.has(playerId)) {
    memHeroes.get(playerId).set(heroState.heroId, heroState);
  }
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('tutien_heroes').upsert(
      {
        player_id: playerId,
        hero_id: heroState.heroId,
        level: heroState.level,
        stars: heroState.stars,
        shards: heroState.shards,
        skill_level: heroState.skillLevel,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id,hero_id' }
    );
  } catch {}
}

async function saveProgressRow(playerId, progress) {
  memProgress.set(playerId, progress);
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('tutien_progress').upsert(
      {
        player_id: playerId,
        team_slots: progress.teamSlots,
        tower_floor: progress.towerFloor,
        arena_points: progress.arenaPoints,
        total_wins: progress.totalWins,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
  } catch {}
}

function buildStateResponse(state) {
  const teamPower = calculateTeamPower(state.progress.teamSlots, state.heroes);
  return {
    heroes: state.heroes,
    progress: state.progress,
    teamPower,
    spiritStones: state.spiritStones,
    timeShards: state.timeShards,
    mvProfile: state.mvProfile,
  };
}

/**
 * GET /api/tutien/state
 */
router.get('/tutien/state', requireAuth, async (req, res) => {
  try {
    const state = await getOrInitTuTienState(req.auth.playerId);
    return res.json({ ok: true, ...buildStateResponse(state) });
  } catch (err) {
    console.error('[TuTien] GET /state error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi tải dữ liệu Tu Tiên Giới.' });
  }
});

/**
 * POST /api/tutien/summon { count: 1 | 5 }
 * Tỷ lệ SSR 20% / SR 80%; trùng tướng -> +15 Mảnh (SR) hoặc +25 Mảnh (SSR).
 */
router.post('/tutien/summon', requireAuth, async (req, res) => {
  try {
    const count = Number(req.body?.count) === 5 ? 5 : 1;
    const cost = SUMMON_COSTS[count];
    const state = await getOrInitTuTienState(req.auth.playerId);

    if (state.spiritStones < cost) {
      return res.status(400).json({
        ok: false,
        error: `Cần ${cost} Linh Thạch 💎 để Triệu Hồi x${count} (hiện có ${state.spiritStones}). Hãy Tụ Linh hoặc Leo Tháp kiếm thêm!`,
      });
    }

    const updatedMv = await adjustMultiverseCurrencies(req.auth.playerId, { spiritStones: -cost });
    state.spiritStones = updatedMv.spiritStones;
    state.mvProfile = updatedMv;

    const ssrPool = TUTIEN_HERO_LIST.filter((h) => h.rarity === 'SSR');
    const srPool = TUTIEN_HERO_LIST.filter((h) => h.rarity === 'SR');
    const pulls = [];

    for (let i = 0; i < count; i++) {
      const isSsr = crypto.randomInt(0, 100) < 20;
      const pool = isSsr ? ssrPool : srPool;
      const heroDef = pool[crypto.randomInt(0, pool.length)];

      const existing = state.heroes[heroDef.id];
      if (!existing) {
        const freshHero = {
          heroId: heroDef.id,
          level: 1,
          stars: 1,
          shards: 0,
          skillLevel: 1,
        };
        state.heroes[heroDef.id] = freshHero;
        await saveHeroRow(req.auth.playerId, freshHero);
        pulls.push({
          heroId: heroDef.id,
          name: heroDef.name,
          rarity: heroDef.rarity,
          element: heroDef.element,
          role: heroDef.role,
          icon: heroDef.icon,
          isNew: true,
          shardsGained: 0,
        });
      } else {
        const gained = DUPLICATE_SHARD_YIELD[heroDef.rarity] || 15;
        existing.shards += gained;
        await saveHeroRow(req.auth.playerId, existing);
        pulls.push({
          heroId: heroDef.id,
          name: heroDef.name,
          rarity: heroDef.rarity,
          element: heroDef.element,
          role: heroDef.role,
          icon: heroDef.icon,
          isNew: false,
          shardsGained: gained,
        });
      }
    }

    return res.json({
      ok: true,
      count,
      cost,
      pulls,
      ...buildStateResponse(state),
    });
  } catch (err) {
    console.error('[TuTien] summon error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi triệu hồi Tiên Tướng.' });
  }
});

/**
 * POST /api/tutien/upgrade { heroId, action: 'level' | 'skill' | 'star' }
 */
router.post('/tutien/upgrade', requireAuth, async (req, res) => {
  try {
    const heroId = String(req.body?.heroId || '').trim();
    const action = String(req.body?.action || '').trim();
    if (!['level', 'skill', 'star'].includes(action)) {
      return res.status(400).json({ ok: false, error: 'Loại nâng cấp không hợp lệ.' });
    }

    const state = await getOrInitTuTienState(req.auth.playerId);
    const hero = state.heroes[heroId];
    const def = getHeroDef(heroId);
    if (!hero || !def) {
      return res.status(404).json({ ok: false, error: 'Bạn chưa sở hữu Tiên Tướng này.' });
    }

    const cost = getHeroUpgradeCost(action, hero);
    if (!cost) {
      return res.status(400).json({ ok: false, error: 'Tiên Tướng đã đạt giới hạn tối đa ở mục này!' });
    }

    if (state.spiritStones < cost.spiritStones) {
      return res.status(400).json({
        ok: false,
        error: `Cần ${cost.spiritStones} Linh Thạch 💎 (hiện có ${state.spiritStones}).`,
      });
    }
    if (hero.shards < cost.shards) {
      return res.status(400).json({
        ok: false,
        error: `Cần ${cost.shards} Mảnh ${def.name} để đột phá Sao (hiện có ${hero.shards}).`,
      });
    }

    const updatedMv = await adjustMultiverseCurrencies(req.auth.playerId, {
      spiritStones: -cost.spiritStones,
    });
    state.spiritStones = updatedMv.spiritStones;
    state.mvProfile = updatedMv;

    let msg = '';
    if (action === 'level') {
      hero.level = Math.min(MAX_HERO_LEVEL, hero.level + 1);
      msg = `⬆️ ${def.name} thăng lên Cấp ${hero.level}!`;
    } else if (action === 'skill') {
      hero.skillLevel = Math.min(MAX_HERO_SKILL_LEVEL, hero.skillLevel + 1);
      msg = `✨ Tuyệt kỹ "${def.skill.name}" đạt Lv.${hero.skillLevel}!`;
    } else if (action === 'star') {
      hero.shards -= cost.shards;
      hero.stars = Math.min(MAX_HERO_STARS, hero.stars + 1);
      msg = `⭐ ${def.name} đột phá thành công lên ${hero.stars} Sao!`;
    }

    await saveHeroRow(req.auth.playerId, hero);

    return res.json({
      ok: true,
      message: msg,
      upgradedHero: hero,
      ...buildStateResponse(state),
    });
  } catch (err) {
    console.error('[TuTien] upgrade error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi nâng cấp Tiên Tướng.' });
  }
});

/**
 * POST /api/tutien/formation { slots: [heroId1, heroId2, heroId3] }
 */
router.post('/tutien/formation', requireAuth, async (req, res) => {
  try {
    const rawSlots = Array.isArray(req.body?.slots) ? req.body.slots : [];
    const state = await getOrInitTuTienState(req.auth.playerId);

    const unique = [];
    for (const id of rawSlots) {
      const clean = String(id || '').trim();
      if (clean && state.heroes[clean] && !unique.includes(clean)) {
        unique.push(clean);
      }
      if (unique.length >= 3) break;
    }

    if (unique.length === 0) {
      return res.status(400).json({ ok: false, error: 'Đội hình phải có ít nhất 1 Tiên Tướng.' });
    }

    state.progress.teamSlots = unique;
    await saveProgressRow(req.auth.playerId, state.progress);

    return res.json({
      ok: true,
      message: `⚔️ Đã lưu đội hình xuất chiến (${unique.length} Tiên Tướng)!`,
      ...buildStateResponse(state),
    });
  } catch (err) {
    console.error('[TuTien] formation error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi lưu đội hình.' });
  }
});

/**
 * POST /api/tutien/battle { mode: 'tower' | 'pvp', devBypass?: boolean }
 */
router.post('/tutien/battle', requireAuth, async (req, res) => {
  try {
    const mode = req.body?.mode === 'pvp' ? 'pvp' : 'tower';
    const devBypass = Boolean(req.body?.devBypass);

    if (!devBypass) {
      const access = await hasRealmAccess(req.auth.playerId, 'tutien');
      if (!access.allowed) {
        return res.status(403).json({
          ok: false,
          error: 'Lỗ Giun tới Tu Tiên Giới hiện đã đóng! Hãy chờ mốc giờ Thế Giới hoặc mở Lỗ Giun Cá Nhân (10 Mảnh).',
        });
      }
    }

    const state = await getOrInitTuTienState(req.auth.playerId);
    const playerSlots = state.progress.teamSlots.filter((id) => state.heroes[id]).slice(0, 3);
    if (playerSlots.length === 0) {
      return res.status(400).json({ ok: false, error: 'Hãy xếp ít nhất 1 Tiên Tướng vào đội hình trước!' });
    }

    const playerSpecs = playerSlots.map((hid) => ({
      heroId: hid,
      state: state.heroes[hid],
    }));

    let enemyInfo;
    let floorPlayed = state.progress.towerFloor;

    if (mode === 'tower') {
      enemyInfo = generateTowerEnemyTeam(floorPlayed);
    } else {
      // Luận Kiếm PvP: tìm ngẫu nhiên 1 đội hình thực của người chơi khác trên Supabase
      let pvpFound = null;
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: oppProgs } = await supabase
            .from('tutien_progress')
            .select('player_id, team_slots, arena_points')
            .neq('player_id', req.auth.playerId)
            .limit(20);

          const validOpps = (oppProgs || []).filter(
            (o) => Array.isArray(o.team_slots) && o.team_slots.length > 0
          );
          if (validOpps.length > 0) {
            const pickedOpp = validOpps[crypto.randomInt(0, validOpps.length)];
            const [{ data: oppPlayer }, { data: oppHeroes }] = await Promise.all([
              supabase
                .from('players')
                .select('display_name')
                .eq('id', pickedOpp.player_id)
                .maybeSingle(),
              supabase
                .from('tutien_heroes')
                .select('*')
                .eq('player_id', pickedOpp.player_id)
                .in('hero_id', pickedOpp.team_slots),
            ]);
            const hMap = new Map((oppHeroes || []).map((r) => [r.hero_id, formatHeroRow(r)]));
            const specs = pickedOpp.team_slots
              .filter((id) => hMap.has(id))
              .slice(0, 3)
              .map((id) => ({ heroId: id, state: hMap.get(id) }));

            if (specs.length > 0) {
              pvpFound = {
                opponentName: `⚔️ ${oppPlayer?.display_name || 'Đạo Hữu Tu Tiên'}`,
                opponentPoints: Number(pickedOpp.arena_points) || 1000,
                specs,
              };
            }
          }
        } catch {}
      }

      if (pvpFound) {
        enemyInfo = pvpFound;
      } else {
        const avgLv =
          playerSpecs.reduce((s, p) => s + (p.state?.level || 1), 0) / Math.max(1, playerSpecs.length);
        enemyInfo = generateAiArenaOpponent(state.progress.arenaPoints, avgLv);
      }
    }

    const battle = simulateTuTienBattle(playerSpecs, enemyInfo.specs);
    const won = battle.winner === 'player';

    const rewards = {
      spiritStones: 0,
      timeShards: 0,
      arenaDelta: 0,
      newTowerFloor: state.progress.towerFloor,
      bonusHeroShard: null,
    };

    if (mode === 'tower') {
      if (won) {
        const isBoss = Boolean(enemyInfo.isBoss);
        rewards.spiritStones = isBoss ? 80 + floorPlayed * 8 : 30 + floorPlayed * 4;
        rewards.timeShards = isBoss ? 3 : 1;
        state.progress.towerFloor += 1;
        state.progress.totalWins += 1;
        rewards.newTowerFloor = state.progress.towerFloor;

        // Tặng thêm Mảnh Tướng ngẫu nhiên cho ải Boss hoặc 45% tỉ lệ ở ải thường
        if (isBoss || crypto.randomInt(0, 100) < 45) {
          const randHid = TUTIEN_HERO_IDS[crypto.randomInt(0, TUTIEN_HERO_IDS.length)];
          const shardAmt = isBoss ? 10 : 5;
          if (state.heroes[randHid]) {
            state.heroes[randHid].shards += shardAmt;
            await saveHeroRow(req.auth.playerId, state.heroes[randHid]);
          } else {
            // Nếu chưa mở khóa, ưu tiên tặng mảnh cho 1 tướng đang sở hữu để dễ lên sao
            const ownId = playerSlots[crypto.randomInt(0, playerSlots.length)];
            state.heroes[ownId].shards += shardAmt;
            await saveHeroRow(req.auth.playerId, state.heroes[ownId]);
            rewards.bonusHeroShard = {
              heroId: ownId,
              heroName: getHeroDef(ownId)?.name || ownId,
              amount: shardAmt,
            };
          }
          if (!rewards.bonusHeroShard) {
            rewards.bonusHeroShard = {
              heroId: randHid,
              heroName: getHeroDef(randHid)?.name || randHid,
              amount: shardAmt,
            };
          }
        }
      } else {
        // Thua vẫn nhận chút Linh Thạch khích lệ để nâng cấp tướng
        rewards.spiritStones = 10;
      }
    } else {
      // Luận Kiếm Đài PvP
      if (won) {
        rewards.arenaDelta = 25;
        rewards.spiritStones = 45;
        rewards.timeShards = 1;
        state.progress.arenaPoints += 25;
        state.progress.totalWins += 1;
      } else {
        const nextPts = Math.max(800, state.progress.arenaPoints - 10);
        rewards.arenaDelta = nextPts - state.progress.arenaPoints;
        rewards.spiritStones = 15;
        state.progress.arenaPoints = nextPts;
      }
    }

    const updatedMv = await adjustMultiverseCurrencies(req.auth.playerId, {
      spiritStones: rewards.spiritStones,
      timeShards: rewards.timeShards,
    });
    state.spiritStones = updatedMv.spiritStones;
    state.timeShards = updatedMv.timeShards;
    state.mvProfile = updatedMv;

    await saveProgressRow(req.auth.playerId, state.progress);

    return res.json({
      ok: true,
      mode,
      floorPlayed,
      isBoss: Boolean(enemyInfo.isBoss),
      opponentName: enemyInfo.opponentName,
      opponentPoints: enemyInfo.opponentPoints || null,
      battle,
      rewards,
      ...buildStateResponse(state),
    });
  } catch (err) {
    console.error('[TuTien] battle error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi mô phỏng trận đấu Tu Tiên.' });
  }
});

/**
 * GET /api/tutien/leaderboard?type=tower|arena
 */
router.get('/tutien/leaderboard', async (req, res) => {
  const type = req.query?.type === 'arena' ? 'arena' : 'tower';

  if (!isSupabaseConfigured || !supabase) {
    return res.json({ ok: true, type, entries: [], offline: true });
  }

  try {
    const orderCol = type === 'arena' ? 'arena_points' : 'tower_floor';
    const { data: rows, error } = await supabase
      .from('tutien_progress')
      .select('player_id, tower_floor, arena_points, total_wins')
      .order(orderCol, { ascending: false })
      .order('total_wins', { ascending: false })
      .limit(30);

    if (error) {
      return res.json({ ok: true, type, entries: [], offline: true });
    }

    const ids = (rows || []).map((r) => r.player_id);
    const { data: pRows } =
      ids.length > 0
        ? await supabase.from('players').select('id, display_name, level').in('id', ids)
        : { data: [] };

    const pMap = new Map((pRows || []).map((p) => [p.id, p]));
    const entries = (rows || []).map((r, idx) => {
      const p = pMap.get(r.player_id);
      return {
        rank: idx + 1,
        playerId: r.player_id,
        displayName: p?.display_name || 'Tiên Tu Ẩn Danh',
        level: p?.level || 1,
        towerFloor: Math.max(1, Number(r.tower_floor) || 1),
        arenaPoints: Math.max(800, Number(r.arena_points) || 1000),
        totalWins: Math.max(0, Number(r.total_wins) || 0),
      };
    });

    return res.json({ ok: true, type, entries });
  } catch (err) {
    console.error('[TuTien] leaderboard error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi tải Bảng Phong Thần.' });
  }
});

/**
 * POST /api/tutien/dev/add-stones { amount } (?dev=1)
 */
router.post('/tutien/dev/add-stones', requireAuth, async (req, res) => {
  try {
    const add = Math.max(10, Math.min(5000, Number(req.body?.amount) || 500));
    const updatedMv = await adjustMultiverseCurrencies(req.auth.playerId, { spiritStones: add });
    const state = await getOrInitTuTienState(req.auth.playerId);
    state.spiritStones = updatedMv.spiritStones;
    state.mvProfile = updatedMv;
    return res.json({
      ok: true,
      added: add,
      ...buildStateResponse(state),
    });
  } catch (err) {
    console.error('[TuTien] dev add-stones error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi cộng Linh Thạch test.' });
  }
});

// ===== TU TIÊN THẾ GIỚI MỞ 20KM² (VÕ LÂM / KIẾM THẾ ISOMETRIC MMORPG) =====
router.get('/tutien/world/state', requireAuth, async (req, res) => {
  try {
    const bundle = await buildTuTienWorldBundle(req.auth.playerId);
    return res.json({ ok: true, ...bundle });
  } catch (err) {
    console.error('[TuTienWorld] state error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi tải Thế Giới Mở Tu Tiên.' });
  }
});

router.post('/tutien/world/kill', requireAuth, async (req, res) => {
  try {
    const { mobId, count, distanceBonus, x, y } = req.body || {};
    const result = await recordWorldMobKill(req.auth.playerId, {
      mobId: String(mobId || 'yeu_lang').trim(),
      count: Number(count) || 1,
      distanceBonus: Number(distanceBonus) || 1,
      x,
      y,
    });
    return res.json(result);
  } catch (err) {
    console.error('[TuTienWorld] kill error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi ghi nhận diệt quái.' });
  }
});

router.post('/tutien/world/quest', requireAuth, async (req, res) => {
  try {
    const { npcId, questId } = req.body || {};
    const result = await handleNpcQuestAction(req.auth.playerId, {
      npcId: npcId ? String(npcId).trim() : null,
      questId: questId ? String(questId).trim() : null,
    });
    if (!result.ok) return res.status(400).json(result);
    return res.json(result);
  } catch (err) {
    console.error('[TuTienWorld] quest error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi xử lý nhiệm vụ.' });
  }
});

router.post('/tutien/world/breakthrough', requireAuth, async (req, res) => {
  try {
    const result = await breakthroughCultivation(req.auth.playerId);
    if (!result.ok) return res.status(400).json(result);
    return res.json(result);
  } catch (err) {
    console.error('[TuTienWorld] breakthrough error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi Đột Phá Cảnh Giới.' });
  }
});

router.post('/tutien/world/elixir', requireAuth, async (req, res) => {
  try {
    const { elixirId, action } = req.body || {};
    const result = await handleElixirAction(req.auth.playerId, {
      elixirId: String(elixirId || '').trim(),
      action: action === 'use' ? 'use' : 'buy',
    });
    if (!result.ok) return res.status(400).json(result);
    return res.json(result);
  } catch (err) {
    console.error('[TuTienWorld] elixir error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi Đan Dược.' });
  }
});

router.post('/tutien/world/stele', requireAuth, async (req, res) => {
  try {
    const { steleId, x, y } = req.body || {};
    const result = await unlockSteleAndSavePos(req.auth.playerId, { steleId, x, y });
    return res.json(result);
  } catch (err) {
    console.error('[TuTienWorld] stele error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi lưu Bia Truyền Tống.' });
  }
});

router.post('/tutien/world/dev-grant', requireAuth, async (req, res) => {
  try {
    const result = await devGrantTuTienWorld(req.auth.playerId, {
      tienNguyen: Number(req.body?.tienNguyen) || 1000,
    });
    return res.json(result);
  } catch {
    return res.status(500).json({ ok: false, error: 'Lỗi dev grant Tu Tiên.' });
  }
});

export default router;
