import express from 'express';
import {
  calculateSuthiStats,
  getSuthiUpgradeCost,
  RAID_MILESTONES,
  SUTHI_CLASSES,
  SUTHI_UPGRADES,
} from '../../shared/suthiRaid.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import {
  adjustMultiverseCurrencies,
  getOrCreateMultiverseProfile,
  hasRealmAccess,
} from './multiverseEngine.js';
import {
  addGoldToPlayer,
  devKillBossNow,
  devTriggerBossEnrage,
  getActiveRaidPlayersList,
  getBossPublicState,
  getMemSuthiProfilesForLeaderboard,
  getOrCreateSuthiProfile,
  getRaiderCombatSnapshot,
  loadWorldBossFromDb,
  performRaidAction,
  saveSuthiProfile,
  setRaiderClassAndBroadcast,
} from './suthiBossEngine.js';
import {
  buildRpgClientBundle,
  buyFromBossShop,
  changeBossClassWithCard,
  chooseInitialBossClass,
  commitReforgeBossItem,
  devGrantBossResources,
  enhanceBossItem,
  equipBossItem,
  getBossShopCatalog,
  getOrCreateBossRpgProfile,
  reforgeBossItem,
  salvageBossItems,
  unequipBossSlot,
  upgradeBossSkill,
} from './bossRpgEngine.js';

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded || !decoded.playerId) {
    return res.status(401).json({ ok: false, error: 'Cần đăng nhập tài khoản để tham gia Sử Thi Giới.' });
  }
  req.playerId = decoded.playerId;
  req.username = decoded.username || '';
  req.displayName = decoded.displayName || decoded.username || 'Chiến Binh';
  return next();
}

async function resolvePlayerDisplayName(playerId, fallbackName) {
  if (!isSupabaseConfigured || !supabase || !playerId) return fallbackName || 'Chiến Binh';
  try {
    const { data } = await supabase
      .from('players')
      .select('display_name')
      .eq('id', playerId)
      .maybeSingle();
    return data?.display_name || fallbackName || 'Chiến Binh';
  } catch {
    return fallbackName || 'Chiến Binh';
  }
}

export function createSuthiRouter(io) {
  const router = express.Router();

  // 1. Lấy toàn bộ trạng thái Sử Thi Giới: Boss realtime + hồ sơ 6-Class RPG + Shop Boss Riêng
  router.get('/state', requireAuth, async (req, res) => {
    try {
      await loadWorldBossFromDb();
      const [profile, rpgProf, mvProfile, access] = await Promise.all([
        getOrCreateSuthiProfile(req.playerId),
        getOrCreateBossRpgProfile(req.playerId),
        getOrCreateMultiverseProfile(req.playerId),
        hasRealmAccess(req.playerId, 'suthi'),
      ]);
      const stats = calculateSuthiStats(profile);
      const boss = getBossPublicState(Date.now());
      const combat = getRaiderCombatSnapshot(req.playerId, Date.now());
      const rpgBundle = buildRpgClientBundle(rpgProf);

      const upgradeCosts = {
        weapon: getSuthiUpgradeCost('weapon', profile.weaponLevel),
        armor: getSuthiUpgradeCost('armor', profile.armorLevel),
        siege: getSuthiUpgradeCost('siege', profile.siegeLevel),
      };

      const milestones = RAID_MILESTONES.map((m) => ({
        ...m,
        unlocked: profile.totalBossDamage >= m.target,
        claimed: profile.claimedMilestones.includes(m.id),
      }));

      return res.json({
        ok: true,
        hasAccess: access.allowed,
        accessSource: access.source,
        profile,
        stats,
        upgradeCosts,
        milestones,
        combat,
        boss,
        players: getActiveRaidPlayersList(Date.now()),
        multiverse: mvProfile,
        ...rpgBundle,
        shopCatalog: getBossShopCatalog(),
      });
    } catch (err) {
      console.error('[Suthi] GET /state error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải dữ liệu Sử Thi Giới.' });
    }
  });

  // ===== 6-CLASS RPG AUTHORITATIVE ROUTES =====
  router.post('/rpg/choose-class', requireAuth, async (req, res) => {
    try {
      const classId = String(req.body?.classId || '').trim();
      const result = await chooseInitialBossClass(req.playerId, classId);
      if (!result.ok) return res.status(400).json(result);
      setRaiderClassAndBroadcast(io, req.playerId, classId);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] choose-class error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi chọn Class.' });
    }
  });

  router.post('/rpg/use-class-card', requireAuth, async (req, res) => {
    try {
      const classId = String(req.body?.classId || '').trim();
      const result = await changeBossClassWithCard(req.playerId, classId);
      if (!result.ok) return res.status(400).json(result);
      setRaiderClassAndBroadcast(io, req.playerId, classId);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] use-class-card error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi dùng Thẻ Chuyển Chức.' });
    }
  });

  router.post('/rpg/equip', requireAuth, async (req, res) => {
    try {
      const uid = String(req.body?.uid || '').trim();
      const result = await equipBossItem(req.playerId, uid);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] equip error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi trang bị đồ.' });
    }
  });

  router.post('/rpg/unequip', requireAuth, async (req, res) => {
    try {
      const slot = String(req.body?.slot || '').trim();
      const result = await unequipBossSlot(req.playerId, slot);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] unequip error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tháo trang bị.' });
    }
  });

  router.post('/rpg/enhance', requireAuth, async (req, res) => {
    try {
      const { targetType, slot, uid } = req.body || {};
      const result = await enhanceBossItem(req.playerId, { targetType, slot, uid });
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] enhance error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi cường hóa trang bị.' });
    }
  });

  router.post('/rpg/reforge', requireAuth, async (req, res) => {
    try {
      const { targetType, slot, uid } = req.body || {};
      const result = await reforgeBossItem(req.playerId, { targetType, slot, uid });
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] reforge error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tẩy luyện dòng phụ.' });
    }
  });

  router.post('/rpg/reforge-commit', requireAuth, async (req, res) => {
    try {
      const { targetType, slot, uid, accept } = req.body || {};
      const result = await commitReforgeBossItem(req.playerId, {
        targetType,
        slot,
        uid,
        accept: Boolean(accept),
      });
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] reforge-commit error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi xác nhận tẩy luyện.' });
    }
  });

  router.post('/rpg/salvage', requireAuth, async (req, res) => {
    try {
      const { uid, mode } = req.body || {};
      const result = await salvageBossItems(req.playerId, { uid, mode });
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] salvage error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tách trang bị.' });
    }
  });

  router.post('/rpg/upgrade-skill', requireAuth, async (req, res) => {
    try {
      const slot = String(req.body?.slot || '').trim();
      const result = await upgradeBossSkill(req.playerId, slot);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] upgrade-skill error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi nâng cấp kỹ năng.' });
    }
  });

  router.post('/rpg/shop/buy', requireAuth, async (req, res) => {
    try {
      const shopId = String(req.body?.shopId || '').trim();
      const result = await buyFromBossShop(req.playerId, shopId);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Suthi RPG] shop/buy error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi mua vật phẩm Shop Boss.' });
    }
  });

  // 2. Đổi binh chủng (tự do trước/trong lúc đánh để phối hợp)
  router.post('/class', requireAuth, async (req, res) => {
    try {
      const classId = String(req.body?.classId || '').trim();
      if (!SUTHI_CLASSES[classId]) {
        return res.status(400).json({ ok: false, error: 'Binh chủng không hợp lệ.' });
      }
      const profile = await getOrCreateSuthiProfile(req.playerId);
      profile.selectedClass = classId;
      await saveSuthiProfile(req.playerId, profile);
      setRaiderClassAndBroadcast(io, req.playerId, classId);
      const stats = calculateSuthiStats(profile);
      return res.json({
        ok: true,
        profile,
        stats,
        players: getActiveRaidPlayersList(Date.now()),
        message: `Đã chuyển sang binh chủng ${SUTHI_CLASSES[classId].icon} ${SUTHI_CLASSES[classId].name}!`,
      });
    } catch (err) {
      console.error('[Suthi] POST /class error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi đổi binh chủng.' });
    }
  });

  // 3. Nâng cấp quân trang (weapon | armor | siege, tốn Hồn Dung Nham)
  router.post('/upgrade', requireAuth, async (req, res) => {
    try {
      const upgradeKey = String(req.body?.upgradeKey || '').trim();
      const def = SUTHI_UPGRADES[upgradeKey];
      if (!def) {
        return res.status(400).json({ ok: false, error: 'Nhánh quân trang không hợp lệ.' });
      }

      const [profile, mvProfile] = await Promise.all([
        getOrCreateSuthiProfile(req.playerId),
        getOrCreateMultiverseProfile(req.playerId),
      ]);

      const fieldMap = {
        weapon: 'weaponLevel',
        armor: 'armorLevel',
        siege: 'siegeLevel',
      };
      const field = fieldMap[upgradeKey];
      const curLv = profile[field] || 1;
      if (curLv >= def.maxLevel) {
        return res.status(400).json({ ok: false, error: `${def.name} đã đạt cấp tối đa Lv.${def.maxLevel}!` });
      }

      const cost = getSuthiUpgradeCost(upgradeKey, curLv);
      if ((mvProfile.lavaSouls || 0) < cost) {
        return res.status(400).json({
          ok: false,
          error: `Không đủ Hồn Dung Nham! Cần ${cost} 🔥 (hiện có ${mvProfile.lavaSouls || 0} 🔥).`,
        });
      }

      const nextMv = await adjustMultiverseCurrencies(req.playerId, { lavaSouls: -cost });
      profile[field] = curLv + 1;
      await saveSuthiProfile(req.playerId, profile);
      const stats = calculateSuthiStats(profile);

      return res.json({
        ok: true,
        profile,
        stats,
        upgradeCosts: {
          weapon: getSuthiUpgradeCost('weapon', profile.weaponLevel),
          armor: getSuthiUpgradeCost('armor', profile.armorLevel),
          siege: getSuthiUpgradeCost('siege', profile.siegeLevel),
        },
        multiverse: nextMv,
        message: `${def.icon} Nâng cấp ${def.name} lên Lv.${profile[field]} (-${cost} 🔥)!`,
      });
    } catch (err) {
      console.error('[Suthi] POST /upgrade error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi nâng cấp quân trang.' });
    }
  });

  // 4. Thực hiện hành động đánh Boss / tung Tuyệt Kỹ / Né chiêu
  router.post('/action', requireAuth, async (req, res) => {
    try {
      const devBypass = Boolean(req.body?.devBypass);
      if (!devBypass) {
        const access = await hasRealmAccess(req.playerId, 'suthi');
        if (!access.allowed) {
          return res.status(403).json({
            ok: false,
            error: 'Lỗ Giun tới Sử Thi Giới đang đóng! Hãy chờ mốc giờ hoặc mở Lỗ Giun Cá Nhân.',
          });
        }
      }

      const type = String(req.body?.type || '').trim();
      const displayName = await resolvePlayerDisplayName(req.playerId, req.displayName);
      const result = await performRaidAction(io, req.playerId, displayName, type);

      if (!result.ok) {
        return res.status(400).json(result);
      }

      // Trả kèm tiến độ mốc rương và số dư mới nếu Boss vừa bị hạ
      const mvProfile = result.bossDefeated
        ? await getOrCreateMultiverseProfile(req.playerId)
        : undefined;

      const milestones = RAID_MILESTONES.map((m) => ({
        ...m,
        unlocked: result.profile.totalBossDamage >= m.target,
        claimed: result.profile.claimedMilestones.includes(m.id),
      }));

      return res.json({
        ...result,
        milestones,
        multiverse: mvProfile,
      });
    } catch (err) {
      console.error('[Suthi] POST /action error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi xử lý hành động công thành.' });
    }
  });

  // 5. Nhận Rương Mốc Sát Thương Cá Nhân
  router.post('/claim-milestone', requireAuth, async (req, res) => {
    try {
      const milestoneId = String(req.body?.milestoneId || '').trim();
      const def = RAID_MILESTONES.find((m) => m.id === milestoneId);
      if (!def) {
        return res.status(400).json({ ok: false, error: 'Mốc thưởng không hợp lệ.' });
      }

      const profile = await getOrCreateSuthiProfile(req.playerId);
      if (profile.totalBossDamage < def.target) {
        return res.status(400).json({
          ok: false,
          error: `Chưa đạt mốc ${def.target.toLocaleString('vi-VN')} sát thương!`,
        });
      }
      if (profile.claimedMilestones.includes(def.id)) {
        return res.status(400).json({ ok: false, error: 'Bạn đã nhận rương mốc này rồi!' });
      }

      profile.claimedMilestones = [...profile.claimedMilestones, def.id];
      await saveSuthiProfile(req.playerId, profile);

      const nextMv = await adjustMultiverseCurrencies(req.playerId, {
        lavaSouls: def.rewards.lavaSouls,
        timeShards: def.rewards.timeShards,
      });
      const nextGold = await addGoldToPlayer(req.playerId, def.rewards.gold);

      const milestones = RAID_MILESTONES.map((m) => ({
        ...m,
        unlocked: profile.totalBossDamage >= m.target,
        claimed: profile.claimedMilestones.includes(m.id),
      }));

      return res.json({
        ok: true,
        milestone: def,
        rewards: def.rewards,
        profile,
        milestones,
        multiverse: nextMv,
        gold: nextGold,
        message: `🎁 Nhận Rương "${def.title}": +${def.rewards.lavaSouls} 🔥, +${def.rewards.gold} 💰, +${def.rewards.timeShards} 🌀!`,
      });
    } catch (err) {
      console.error('[Suthi] POST /claim-milestone error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi nhận rương sát thương.' });
    }
  });

  // 6. Bảng Chiến Thần: Top 10 Sát Thương Boss hiện tại + Top 20 Tích Lũy Toàn Server
  router.get('/leaderboard', async (_req, res) => {
    try {
      await loadWorldBossFromDb();
      const boss = getBossPublicState(Date.now());
      let allTime = [];

      if (isSupabaseConfigured && supabase) {
        try {
          const { data: rows } = await supabase
            .from('suthi_profiles')
            .select('player_id, selected_class, weapon_level, armor_level, siege_level, total_boss_damage, boss_kills')
            .order('total_boss_damage', { ascending: false })
            .limit(20);

          if (Array.isArray(rows) && rows.length > 0) {
            const ids = rows.map((r) => r.player_id);
            const { data: players } = await supabase
              .from('players')
              .select('id, display_name, level')
              .in('id', ids);
            const nameMap = new Map((players || []).map((p) => [p.id, p]));

            allTime = rows.map((r, idx) => {
              const p = nameMap.get(r.player_id);
              const stats = calculateSuthiStats(r);
              return {
                rank: idx + 1,
                playerId: r.player_id,
                displayName: p?.display_name || 'Chiến Binh',
                level: p?.level || 1,
                classId: stats.classId,
                totalBossDamage: Number(r.total_boss_damage) || 0,
                bossKills: Number(r.boss_kills) || 0,
                siegePower: stats.siegePower,
              };
            });
          }
        } catch {}
      }

      if (allTime.length === 0) {
        const memEntries = Array.from(getMemSuthiProfilesForLeaderboard().entries())
          .map(([pid, prof]) => {
            const stats = calculateSuthiStats(prof);
            return {
              playerId: pid,
              displayName: `Chiến Binh ${String(pid).slice(0, 6)}`,
              level: 1,
              classId: stats.classId,
              totalBossDamage: prof.totalBossDamage || 0,
              bossKills: prof.bossKills || 0,
              siegePower: stats.siegePower,
            };
          })
          .sort((a, b) => b.totalBossDamage - a.totalBossDamage)
          .slice(0, 20)
          .map((item, idx) => ({ rank: idx + 1, ...item }));
        allTime = memEntries;
      }

      return res.json({
        ok: true,
        currentBossTop: boss.topDamage,
        bossName: boss.bossName,
        bossLevel: boss.bossLevel,
        allTimeTop: allTime,
      });
    } catch (err) {
      console.error('[Suthi] GET /leaderboard error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải Bảng Chiến Thần.' });
    }
  });

  // 7. Dev test (?dev=1): Cộng nhanh Hồn Boss + Đá Cường Hóa + Sách KN (riêng Boss Mode!)
  router.post('/dev/add-souls', requireAuth, async (req, res) => {
    try {
      const amount = Math.max(50, Math.min(20000, Number(req.body?.amount) || 5000));
      const result = await devGrantBossResources(req.playerId, {
        bossSouls: amount,
        enhanceStones: 150,
        skillBooks: 10,
      });
      return res.json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Lỗi dev add-souls.' });
    }
  });

  // 8. Dev test (?dev=1): Kích hoạt ngay Boss gồng chiêu Thiên Thạch
  router.post('/dev/trigger-enrage', requireAuth, async (_req, res) => {
    try {
      const result = await devTriggerBossEnrage(io);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Lỗi dev trigger-enrage.' });
    }
  });

  // 9. Dev test (?dev=1): Test kết liễu Boss để kiểm tra rơi đồ N/R & lên cấp!
  router.post('/dev/kill-boss', requireAuth, async (req, res) => {
    try {
      const displayName = await resolvePlayerDisplayName(req.playerId, req.displayName);
      const result = await devKillBossNow(io, req.playerId, displayName);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Lỗi dev kill-boss.' });
    }
  });

  return router;
}
