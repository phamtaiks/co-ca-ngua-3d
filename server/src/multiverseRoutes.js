import express from 'express';
import { verifyAuthToken } from './authRoutes.js';
import {
  devAddTimeShards,
  devForceOpenWorldWormhole,
  getOrCreateMultiverseProfile,
  getWorldWormholeState,
  harvestRealmResource,
  openPersonalWormhole,
} from './multiverseEngine.js';
import { getOrCreateBossRpgProfile } from './bossRpgEngine.js';
import { getOrCreateCyberProfile } from './robotCyberEngine.js';
import { getOrCreateVutruProfile } from './vutruEngine.js';
import { getOrCreateTuTienWorld } from './tutienWorldEngine.js';
import { getCultivationSummary } from '../../shared/tutienWorld.js';
import { EQUIP_SLOT_IDS } from '../../shared/bossItems.js';

function getOptionalAuth(req) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  return verifyAuthToken(token);
}

function requireAuth(req, res, next) {
  const decoded = getOptionalAuth(req);
  if (!decoded) {
    return res.status(401).json({
      ok: false,
      error: 'Hãy đăng nhập tài khoản để dùng Lỗ Giun & lưu tài nguyên Đa Vũ Trụ!',
    });
  }
  req.auth = decoded;
  return next();
}

export function createMultiverseRouter(io) {
  const router = express.Router();

  /**
   * GET /api/multiverse/state
   */
  router.get('/multiverse/state', async (req, res) => {
    try {
      const auth = getOptionalAuth(req);
      const worldWormhole = getWorldWormholeState();
      const profile = auth?.playerId ? await getOrCreateMultiverseProfile(auth.playerId) : null;
      return res.json({
        ok: true,
        worldWormhole,
        profile,
      });
    } catch (err) {
      console.error('[Multiverse] GET /multiverse/state error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải trạng thái Đa Vũ Trụ.' });
    }
  });

  /**
   * GET /api/multiverse/outer-realm-status
   * Kiểm tra tự động 4 điều kiện thật mở Phong Ấn Cánh Cổng Ngoại Giới!
   */
  router.get('/multiverse/outer-realm-status', async (req, res) => {
    try {
      const auth = getOptionalAuth(req);
      if (!auth?.playerId) {
        return res.json({
          ok: true,
          loggedIn: false,
          completedCount: 0,
          totalCount: 4,
          unlocked: false,
          conditions: [
            {
              id: 'suthi',
              realmId: 'suthi',
              realmName: 'Sử Thi Giới',
              icon: '🔥',
              title: 'Chiến Thần Sử Thi (Lv.20+ & mặc ≥ 1 món SSR/UR)',
              progressText: 'Đăng nhập để kiểm tra',
              completed: false,
            },
            {
              id: 'tutien',
              realmId: 'tutien',
              realmName: 'Tu Tiên Giới',
              icon: '💎',
              title: 'Tụ Tập Tiên Nguyên (≥ 500 Linh Thạch)',
              progressText: '0 / 500 Tiên Nguyên',
              completed: false,
            },
            {
              id: 'robot',
              realmId: 'robot',
              realmName: 'Cơ Giới Giới (Robot)',
              icon: '🤖',
              title: 'Thăng Hoa Lượng Tử (≥ 1 trang bị UR)',
              progressText: '0 / 1 món UR',
              completed: false,
            },
            {
              id: 'vutru',
              realmId: 'vutru',
              realmName: 'Vũ Trụ Giới',
              icon: '🌌',
              title: 'Mở Khóa Bước Nhảy Không Gian (Động Cơ Lv.3+ hoặc Tầng Hố Đen ≥ 3)',
              progressText: 'Chưa mở khóa',
              completed: false,
            },
          ],
        });
      }

      const [mvProf, bossProf, cyberProf, vutruProf, tutienWorld] = await Promise.all([
        getOrCreateMultiverseProfile(auth.playerId),
        getOrCreateBossRpgProfile(auth.playerId),
        getOrCreateCyberProfile(auth.playerId),
        getOrCreateVutruProfile(auth.playerId),
        getOrCreateTuTienWorld(auth.playerId),
      ]);

      // 1. Sử Thi: Lv.20+ và đang mặc ít nhất 1 món SSR hoặc UR
      const equippedSsrOrUr = EQUIP_SLOT_IDS.filter((s) => {
        const rar = bossProf?.equipped?.[s]?.rarity;
        return rar === 'SSR' || rar === 'UR';
      }).length;
      const bossLv = Number(bossProf?.level) || 1;
      const condSuthi = bossLv >= 20 && equippedSsrOrUr >= 1;

      // 2. Tu Tiên: Thu thập đủ 500 Tiên Nguyên HOẶC Đột Phá Cảnh Giới Hóa Thần Kỳ!
      const spiritStones = Number(mvProf?.spiritStones) || 0;
      const tienNguyen = Math.max(
        spiritStones,
        Number(tutienWorld?.tienNguyen) || 0,
        Number(tutienWorld?.totalTienNguyenEarned) || 0
      );
      const cultSummary = getCultivationSummary(tutienWorld?.realmIndex || 0, tutienWorld?.realmStage || 1);
      const condTutien = tienNguyen >= 500 || (tutienWorld?.realmIndex || 0) >= 4;

      // 3. Cơ Giới (Robot): Đã Thăng Hoa ít nhất 1 món SSR lên UR
      const ownedUrCount =
        EQUIP_SLOT_IDS.filter((s) => bossProf?.equipped?.[s]?.rarity === 'UR').length +
        (bossProf?.inventory || []).filter((it) => it?.rarity === 'UR').length;
      const urTotal = Math.max(Number(cyberProf?.urAscendedCount) || 0, ownedUrCount);
      const condRobot = urTotal >= 1;

      // 4. Vũ Trụ: Mở khóa Bước Nhảy Không Gian (Warp Skill: Động Cơ thruster Lv.3+ hoặc đạt Tầng Hố Đen >= 3)
      const thrusterLv = Number(vutruProf?.shipUpgrades?.thruster) || 1;
      const maxDepth = Number(vutruProf?.maxDepth) || 0;
      const condVutru = thrusterLv >= 3 || maxDepth >= 3;

      const conditions = [
        {
          id: 'suthi',
          realmId: 'suthi',
          realmName: 'Sử Thi Giới',
          icon: '🔥',
          title: 'Chiến Thần Sử Thi (Lv.20+ & mặc ≥ 1 món SSR/UR)',
          progressText: `Lv.${bossLv}/20 • Đang mặc ${equippedSsrOrUr} món SSR/UR`,
          completed: condSuthi,
        },
        {
          id: 'tutien',
          realmId: 'tutien',
          realmName: 'Tu Tiên Giới',
          icon: '💎',
          title: 'Tụ Tập 500 Tiên Nguyên hoặc Đạt Cảnh Giới Hóa Thần',
          progressText: `${tienNguyen.toLocaleString('vi-VN')} / 500 Tiên Nguyên • ${cultSummary.fullTitle}`,
          completed: condTutien,
        },
        {
          id: 'robot',
          realmId: 'robot',
          realmName: 'Cơ Giới Giới (Robot)',
          icon: '🤖',
          title: 'Thăng Hoa Lượng Tử (≥ 1 trang bị SSR → UR)',
          progressText: `${urTotal} / 1 món UR Siêu Việt`,
          completed: condRobot,
        },
        {
          id: 'vutru',
          realmId: 'vutru',
          realmName: 'Vũ Trụ Giới',
          icon: '🌌',
          title: 'Mở Khóa Kỹ Năng Bước Nhảy Không Gian (Warp Skill)',
          progressText: condVutru
            ? `Đã mở khóa (Động Cơ Lv.${thrusterLv} • Tầng ${maxDepth})`
            : `Động Cơ Lv.${thrusterLv}/3 hoặc Tầng Hố Đen ${maxDepth}/3`,
          completed: condVutru,
        },
      ];

      const completedCount = conditions.filter((c) => c.completed).length;
      return res.json({
        ok: true,
        loggedIn: true,
        completedCount,
        totalCount: 4,
        unlocked: completedCount >= 4,
        conditions,
      });
    } catch (err) {
      console.error('[Multiverse] outer-realm-status error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi kiểm tra Phong Ấn Ngoại Giới.' });
    }
  });

  /**
   * POST /api/multiverse/personal-open { realmId }
   */
  router.post('/multiverse/personal-open', requireAuth, async (req, res) => {
    try {
      const realmId = String(req.body?.realmId || '').trim();
      const result = await openPersonalWormhole(req.auth.playerId, realmId);
      if (!result.ok) {
        return res.status(400).json(result);
      }
      return res.json({
        ...result,
        worldWormhole: getWorldWormholeState(),
      });
    } catch (err) {
      console.error('[Multiverse] personal-open error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi mở Lỗ Giun Cá Nhân.' });
    }
  });

  /**
   * POST /api/multiverse/harvest { realmId }
   */
  router.post('/multiverse/harvest', requireAuth, async (req, res) => {
    try {
      const realmId = String(req.body?.realmId || '').trim();
      const result = await harvestRealmResource(req.auth.playerId, realmId);
      if (!result.ok) {
        return res.status(400).json(result);
      }
      return res.json({
        ...result,
        worldWormhole: getWorldWormholeState(),
      });
    } catch (err) {
      console.error('[Multiverse] harvest error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi thu thập tài nguyên.' });
    }
  });

  /**
   * POST /api/multiverse/dev/force-open { realmId, durationMinutes } (?dev=1)
   */
  router.post('/multiverse/dev/force-open', (req, res) => {
    const realmId = String(req.body?.realmId || 'tutien').trim();
    const durationMinutes = Number(req.body?.durationMinutes) || 10;
    const worldWormhole = devForceOpenWorldWormhole(io, realmId, durationMinutes);
    return res.json({ ok: true, worldWormhole });
  });

  /**
   * POST /api/multiverse/dev/add-shards { amount } (?dev=1)
   */
  router.post('/multiverse/dev/add-shards', requireAuth, async (req, res) => {
    try {
      const amount = Number(req.body?.amount) || 50;
      const result = await devAddTimeShards(req.auth.playerId, amount);
      return res.json({
        ...result,
        worldWormhole: getWorldWormholeState(),
      });
    } catch (err) {
      console.error('[Multiverse] dev/add-shards error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi cộng Mảnh Thời Không test.' });
    }
  });

  return router;
}
