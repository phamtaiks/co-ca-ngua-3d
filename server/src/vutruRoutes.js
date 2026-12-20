import express from 'express';
import {
  calculateShipStats,
  getVutruUpgradeCost,
  VUTRU_SHIPS,
  VUTRU_UPGRADES,
} from '../../shared/vutruExpedition.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import {
  adjustMultiverseCurrencies,
  getOrCreateMultiverseProfile,
  hasRealmAccess,
} from './multiverseEngine.js';
import {
  chooseExpeditionNode,
  extractExpeditionRun,
  getMemVutruProfilesMap,
  getOrCreateVutruProfile,
  saveVutruProfile,
  startExpeditionRun,
} from './vutruEngine.js';

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded || !decoded.playerId) {
    return res.status(401).json({ ok: false, error: 'Cần đăng nhập tài khoản để thám hiểm Vũ Trụ Giới.' });
  }
  req.playerId = decoded.playerId;
  req.displayName = decoded.displayName || decoded.username || 'Nhà Thám Hiểm';
  return next();
}

async function resolvePlayerName(playerId, fallback) {
  if (!isSupabaseConfigured || !supabase || !playerId) return fallback || 'Nhà Thám Hiểm';
  try {
    const { data } = await supabase
      .from('players')
      .select('display_name')
      .eq('id', playerId)
      .maybeSingle();
    return data?.display_name || fallback || 'Nhà Thám Hiểm';
  } catch {
    return fallback || 'Nhà Thám Hiểm';
  }
}

function buildUpgradeCosts(upgrades = {}) {
  return {
    hull: getVutruUpgradeCost('hull', upgrades.hull || 1),
    cannon: getVutruUpgradeCost('cannon', upgrades.cannon || 1),
    thruster: getVutruUpgradeCost('thruster', upgrades.thruster || 1),
    scanner: getVutruUpgradeCost('scanner', upgrades.scanner || 1),
  };
}

export function createVutruRouter(io) {
  const router = express.Router();

  // 1. Lấy trạng thái Vũ Trụ Giới (profile, active_run, thông số tàu, chi phí nâng cấp, tài nguyên)
  router.get('/state', requireAuth, async (req, res) => {
    try {
      const [profile, mvProfile, access] = await Promise.all([
        getOrCreateVutruProfile(req.playerId),
        getOrCreateMultiverseProfile(req.playerId),
        hasRealmAccess(req.playerId, 'vutru'),
      ]);
      const stats = calculateShipStats(profile);
      return res.json({
        ok: true,
        hasAccess: access.allowed,
        accessSource: access.source,
        profile,
        stats,
        upgradeCosts: buildUpgradeCosts(profile.shipUpgrades),
        multiverse: mvProfile,
      });
    } catch (err) {
      console.error('[Vutru] GET /state error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải dữ liệu Vũ Trụ Giới.' });
    }
  });

  // 2. Xưởng Phi Thuyền: Chọn tàu / Mở khóa tàu / Nâng cấp 4 module
  router.post('/ship', requireAuth, async (req, res) => {
    try {
      const action = String(req.body?.action || '').trim();
      const shipId = String(req.body?.shipId || '').trim();
      const upgradeKey = String(req.body?.upgradeKey || '').trim();

      const [profile, mvProfile] = await Promise.all([
        getOrCreateVutruProfile(req.playerId),
        getOrCreateMultiverseProfile(req.playerId),
      ]);

      if (action === 'select') {
        if (profile.activeRun) {
          return res.status(400).json({
            ok: false,
            error: 'Không thể đổi Phi Thuyền khi đang trong chuyến thám hiểm Hố Đen! Hãy rút lui trước.',
          });
        }
        if (!VUTRU_SHIPS[shipId]) {
          return res.status(400).json({ ok: false, error: 'Mẫu Phi Thuyền không hợp lệ.' });
        }
        if (!profile.unlockedShips.includes(shipId)) {
          return res.status(400).json({ ok: false, error: 'Bạn chưa mở khóa mẫu Phi Thuyền này!' });
        }
        profile.selectedShip = shipId;
        await saveVutruProfile(req.playerId, profile);
        return res.json({
          ok: true,
          profile,
          stats: calculateShipStats(profile),
          upgradeCosts: buildUpgradeCosts(profile.shipUpgrades),
          multiverse: mvProfile,
          message: `🚀 Đã chuyển sang điều khiển ${VUTRU_SHIPS[shipId].name}!`,
        });
      }

      if (action === 'unlock') {
        const shipDef = VUTRU_SHIPS[shipId];
        if (!shipDef) {
          return res.status(400).json({ ok: false, error: 'Mẫu Phi Thuyền không hợp lệ.' });
        }
        if (profile.unlockedShips.includes(shipId)) {
          return res.status(400).json({ ok: false, error: 'Bạn đã sở hữu mẫu Phi Thuyền này rồi!' });
        }
        const cost = shipDef.unlockCost || 0;
        if ((mvProfile.voidCrystals || 0) < cost) {
          return res.status(400).json({
            ok: false,
            error: `Không đủ Tinh Thể Hố Đen! Cần ${cost} 🌌 (hiện có ${mvProfile.voidCrystals || 0} 🌌).`,
          });
        }
        const nextMv = await adjustMultiverseCurrencies(req.playerId, { voidCrystals: -cost });
        profile.unlockedShips = [...profile.unlockedShips, shipId];
        if (!profile.activeRun) {
          profile.selectedShip = shipId;
        }
        await saveVutruProfile(req.playerId, profile);
        return res.json({
          ok: true,
          profile,
          stats: calculateShipStats(profile),
          upgradeCosts: buildUpgradeCosts(profile.shipUpgrades),
          multiverse: nextMv,
          message: `🛸 Đã chế tạo thành công ${shipDef.name} (-${cost} 🌌)!`,
        });
      }

      if (action === 'upgrade') {
        const upgDef = VUTRU_UPGRADES[upgradeKey];
        if (!upgDef) {
          return res.status(400).json({ ok: false, error: 'Module nâng cấp không hợp lệ.' });
        }
        const curLv = profile.shipUpgrades[upgradeKey] || 1;
        if (curLv >= upgDef.maxLevel) {
          return res.status(400).json({
            ok: false,
            error: `${upgDef.name} đã đạt cấp tối đa Lv.${upgDef.maxLevel}!`,
          });
        }
        const cost = getVutruUpgradeCost(upgradeKey, curLv);
        if ((mvProfile.voidCrystals || 0) < cost) {
          return res.status(400).json({
            ok: false,
            error: `Không đủ Tinh Thể Hố Đen! Cần ${cost} 🌌 (hiện có ${mvProfile.voidCrystals || 0} 🌌).`,
          });
        }
        const nextMv = await adjustMultiverseCurrencies(req.playerId, { voidCrystals: -cost });
        profile.shipUpgrades = {
          ...profile.shipUpgrades,
          [upgradeKey]: curLv + 1,
        };
        await saveVutruProfile(req.playerId, profile);
        return res.json({
          ok: true,
          profile,
          stats: calculateShipStats(profile),
          upgradeCosts: buildUpgradeCosts(profile.shipUpgrades),
          multiverse: nextMv,
          message: `${upgDef.icon} Nâng cấp ${upgDef.name} lên Lv.${curLv + 1} (-${cost} 🌌)!`,
        });
      }

      return res.status(400).json({ ok: false, error: 'Hành động xưởng tàu không hợp lệ.' });
    } catch (err) {
      console.error('[Vutru] POST /ship error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi xử lý Xưởng Phi Thuyền.' });
    }
  });

  // 3. Khởi hành vào Hố Đen
  router.post('/expedition/start', requireAuth, async (req, res) => {
    try {
      const devBypass = Boolean(req.body?.devBypass);
      if (!devBypass) {
        const access = await hasRealmAccess(req.playerId, 'vutru');
        if (!access.allowed) {
          return res.status(403).json({
            ok: false,
            error: 'Lỗ Giun tới Vũ Trụ Giới đang đóng! Hãy chờ mốc giờ Thế Giới hoặc mở Lỗ Giun Cá Nhân.',
          });
        }
      }
      const result = await startExpeditionRun(req.playerId);
      return res.json(result);
    } catch (err) {
      console.error('[Vutru] POST /expedition/start error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi khởi hành phi thuyền.' });
    }
  });

  // 4. Chọn tín hiệu Radar / Quyết định chiến thuật
  router.post('/expedition/choose', requireAuth, async (req, res) => {
    try {
      const result = await chooseExpeditionNode(req.playerId, {
        choiceIndex: req.body?.choiceIndex,
        decision: req.body?.decision,
      });
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Vutru] POST /expedition/choose error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi xử lý bước nhảy không gian.' });
    }
  });

  // 5. Rút lui qua Cổng Không Gian (Bảo toàn khoang hàng)
  router.post('/expedition/extract', requireAuth, async (req, res) => {
    try {
      const displayName = await resolvePlayerName(req.playerId, req.displayName);
      const result = await extractExpeditionRun(io, req.playerId, displayName);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[Vutru] POST /expedition/extract error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi mở Cổng Không Gian rút lui.' });
    }
  });

  // 6. Bảng Thiên Hà Top 30
  router.get('/leaderboard', async (_req, res) => {
    try {
      let entries = [];
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: rows } = await supabase
            .from('vutru_profiles')
            .select('player_id, selected_ship, ship_upgrades, max_depth, total_extracted, pvp_raids_won')
            .order('total_extracted', { ascending: false })
            .order('max_depth', { ascending: false })
            .limit(30);

          if (Array.isArray(rows) && rows.length > 0) {
            const ids = rows.map((r) => r.player_id);
            const { data: players } = await supabase
              .from('players')
              .select('id, display_name, level')
              .in('id', ids);
            const nameMap = new Map((players || []).map((p) => [p.id, p]));

            entries = rows.map((r, idx) => {
              const p = nameMap.get(r.player_id);
              const stats = calculateShipStats(r);
              return {
                rank: idx + 1,
                playerId: r.player_id,
                displayName: p?.display_name || 'Nhà Thám Hiểm',
                level: p?.level || 1,
                shipId: stats.shipId,
                shipName: stats.shipDef.name,
                shipIcon: stats.shipDef.icon,
                shipPower: stats.shipPower,
                maxDepth: Number(r.max_depth) || 0,
                totalExtracted: Number(r.total_extracted) || 0,
                pvpRaidsWon: Number(r.pvp_raids_won) || 0,
              };
            });
          }
        } catch {}
      }

      if (entries.length === 0) {
        entries = Array.from(getMemVutruProfilesMap().entries())
          .map(([pid, prof]) => {
            const stats = calculateShipStats(prof);
            return {
              playerId: pid,
              displayName: `Nhà Thám Hiểm ${String(pid).slice(0, 6)}`,
              level: 1,
              shipId: stats.shipId,
              shipName: stats.shipDef.name,
              shipIcon: stats.shipDef.icon,
              shipPower: stats.shipPower,
              maxDepth: prof.maxDepth || 0,
              totalExtracted: prof.totalExtracted || 0,
              pvpRaidsWon: prof.pvpRaidsWon || 0,
            };
          })
          .sort((a, b) => b.totalExtracted - a.totalExtracted || b.maxDepth - a.maxDepth)
          .slice(0, 30)
          .map((item, idx) => ({ rank: idx + 1, ...item }));
      }

      return res.json({ ok: true, entries });
    } catch (err) {
      console.error('[Vutru] GET /leaderboard error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải Bảng Thiên Hà.' });
    }
  });

  // 7. Dev test (?dev=1): Cộng nhanh +500 Tinh Thể Hố Đen
  router.post('/dev/add-crystals', requireAuth, async (req, res) => {
    try {
      const amount = Math.max(10, Math.min(5000, Number(req.body?.amount) || 500));
      const nextMv = await adjustMultiverseCurrencies(req.playerId, { voidCrystals: amount });
      return res.json({
        ok: true,
        added: amount,
        multiverse: nextMv,
        message: `⚡ [DEV] Đã cộng +${amount} 🌌 Tinh Thể Hố Đen!`,
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'Lỗi dev add-crystals.' });
    }
  });

  return router;
}
