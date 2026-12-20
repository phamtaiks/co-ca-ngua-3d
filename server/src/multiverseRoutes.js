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
