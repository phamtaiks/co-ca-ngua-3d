import express from 'express';
import { getShopItem, SHOP_ITEMS } from '../../shared/shop.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import { formatPublicProfile } from './progressionEngine.js';

const router = express.Router();

function requireSupabase(_req, res, next) {
  if (!isSupabaseConfigured || !supabase) {
    return res.status(503).json({
      ok: false,
      error: 'Server chưa cấu hình Supabase để truy cập Cửa Hàng.',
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

async function fetchShopStateForPlayer(playerId) {
  const [{ data: playerRow, error: pErr }, { data: invRows, error: invErr }] = await Promise.all([
    supabase.from('players').select('*').eq('id', playerId).maybeSingle(),
    supabase.from('player_inventory').select('item_key, category, acquired_at').eq('player_id', playerId),
  ]);

  if (pErr || !playerRow) return null;

  const ownedSet = new Set(['classic', 'none']);
  if (!invErr && Array.isArray(invRows)) {
    for (const r of invRows) {
      ownedSet.add(r.item_key);
    }
  }

  const profile = formatPublicProfile(playerRow);
  return {
    playerRow,
    profile,
    ownedItems: Array.from(ownedSet),
  };
}

/**
 * GET /api/shop/me
 */
router.get('/shop/me', requireSupabase, requireAuth, async (req, res) => {
  try {
    const state = await fetchShopStateForPlayer(req.auth.playerId);
    if (!state) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }
    return res.json({
      ok: true,
      gold: state.profile.gold,
      streakFreezes: state.profile.streakFreezes,
      equippedDice: state.profile.equippedDice,
      equippedTrail: state.profile.equippedTrail,
      ownedItems: state.ownedItems,
      items: SHOP_ITEMS,
      profile: state.profile,
    });
  } catch (err) {
    console.error('[Shop] GET /shop/me error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi tải Cửa Hàng.' });
  }
});

/**
 * POST /api/shop/buy
 * Body: { itemKey }
 */
router.post('/shop/buy', requireSupabase, requireAuth, async (req, res) => {
  try {
    const itemKey = String(req.body?.itemKey || '').trim();
    const item = getShopItem(itemKey);
    if (!item) {
      return res.status(404).json({ ok: false, error: 'Vật phẩm không tồn tại trong Cửa Hàng.' });
    }
    if (item.isDefault || item.price <= 0) {
      return res.status(400).json({ ok: false, error: 'Vật phẩm mặc định này đã có sẵn!' });
    }

    const state = await fetchShopStateForPlayer(req.auth.playerId);
    if (!state) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }

    if (item.category !== 'consumable' && state.ownedItems.includes(item.key)) {
      return res.status(400).json({ ok: false, error: 'Bạn đã sở hữu vật phẩm này rồi.' });
    }

    const reqLevel = Math.max(1, Number(item.unlockLevel) || 1);
    const playerLevel = Math.max(1, Number(state.profile.level) || 1);
    if (playerLevel < reqLevel) {
      return res.status(403).json({
        ok: false,
        error: `Cần đạt cấp Lv.${reqLevel} để mở khóa mua "${item.name}" (hiện tại Lv.${playerLevel}).`,
      });
    }

    const currentGold = state.profile.gold;
    if (currentGold < item.price) {
      return res.status(400).json({
        ok: false,
        error: `Không đủ Vàng! Cần ${item.price} Vàng (hiện có ${currentGold} Vàng).`,
      });
    }

    const nextGold = currentGold - item.price;

    if (item.category === 'consumable' && item.key === 'streak_freeze') {
      const nextFreezes = state.profile.streakFreezes + 1;
      const { data: updated, error: upErr } = await supabase
        .from('players')
        .update({ gold: nextGold, streak_freezes: nextFreezes })
        .eq('id', req.auth.playerId)
        .select('*')
        .single();

      if (upErr || !updated) {
        return res.status(500).json({ ok: false, error: 'Không thể hoàn tất mua Thẻ Bảo Vệ Chuỗi.' });
      }

      const freshProfile = formatPublicProfile(updated);
      return res.json({
        ok: true,
        item,
        gold: freshProfile.gold,
        streakFreezes: freshProfile.streakFreezes,
        ownedItems: state.ownedItems,
        profile: freshProfile,
      });
    }

    // Vật phẩm vĩnh viễn (dice / trail)
    const { error: invErr } = await supabase.from('player_inventory').insert({
      player_id: req.auth.playerId,
      item_key: item.key,
      category: item.category,
    });

    if (invErr) {
      console.error('[Shop] Inventory insert error:', invErr.message);
      return res.status(500).json({ ok: false, error: 'Không thể lưu vật phẩm vào kho đồ.' });
    }

    const { data: updated, error: upErr } = await supabase
      .from('players')
      .update({ gold: nextGold })
      .eq('id', req.auth.playerId)
      .select('*')
      .single();

    if (upErr || !updated) {
      return res.status(500).json({ ok: false, error: 'Không thể trừ Vàng khi mua vật phẩm.' });
    }

    const freshProfile = formatPublicProfile(updated);
    const ownedItems = Array.from(new Set([...state.ownedItems, item.key]));
    return res.json({
      ok: true,
      item,
      gold: freshProfile.gold,
      streakFreezes: freshProfile.streakFreezes,
      ownedItems,
      profile: freshProfile,
    });
  } catch (err) {
    console.error('[Shop] POST /shop/buy error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi mua vật phẩm.' });
  }
});

/**
 * POST /api/shop/equip
 * Body: { category: 'dice' | 'trail', itemKey }
 */
router.post('/shop/equip', requireSupabase, requireAuth, async (req, res) => {
  try {
    const category = String(req.body?.category || '').trim();
    const itemKey = String(req.body?.itemKey || '').trim();

    if (category !== 'dice' && category !== 'trail') {
      return res.status(400).json({ ok: false, error: 'Danh mục trang bị phải là dice hoặc trail.' });
    }

    const item = getShopItem(itemKey);
    if (!item || item.category !== category) {
      return res.status(400).json({ ok: false, error: 'Vật phẩm không hợp lệ cho danh mục này.' });
    }

    const state = await fetchShopStateForPlayer(req.auth.playerId);
    if (!state) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }

    if (!item.isDefault && !state.ownedItems.includes(item.key)) {
      return res.status(403).json({ ok: false, error: 'Bạn chưa sở hữu vật phẩm này!' });
    }

    const updateCol = category === 'dice' ? { equipped_dice: item.key } : { equipped_trail: item.key };
    const { data: updated, error: upErr } = await supabase
      .from('players')
      .update(updateCol)
      .eq('id', req.auth.playerId)
      .select('*')
      .single();

    if (upErr || !updated) {
      return res.status(500).json({ ok: false, error: 'Không thể cập nhật trang bị.' });
    }

    const freshProfile = formatPublicProfile(updated);
    return res.json({
      ok: true,
      category,
      itemKey: item.key,
      equippedDice: freshProfile.equippedDice,
      equippedTrail: freshProfile.equippedTrail,
      profile: freshProfile,
    });
  } catch (err) {
    console.error('[Shop] POST /shop/equip error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi trang bị vật phẩm.' });
  }
});

/**
 * POST /api/dev/add-gold-rank
 * Dùng khi test với ?dev=1 để cộng nhanh +1000 Vàng và +250 Điểm Rank.
 */
router.post('/dev/add-gold-rank', requireSupabase, requireAuth, async (req, res) => {
  try {
    const addGold = Math.min(50000, Math.max(0, Number(req.body?.gold ?? 1000) || 0));
    const addRank = Math.min(5000, Math.max(0, Number(req.body?.rankPoints ?? 250) || 0));

    const { data: row, error: fetchErr } = await supabase
      .from('players')
      .select('*')
      .eq('id', req.auth.playerId)
      .maybeSingle();

    if (fetchErr || !row) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }

    const curGold = row.gold === undefined || row.gold === null ? 100 : Math.max(0, Number(row.gold) || 0);
    const curRank = Math.max(0, Number(row.rank_points) || 0);

    const { data: updated, error: upErr } = await supabase
      .from('players')
      .update({
        gold: curGold + addGold,
        rank_points: curRank + addRank,
      })
      .eq('id', req.auth.playerId)
      .select('*')
      .single();

    if (upErr || !updated) {
      return res.status(500).json({ ok: false, error: 'Không thể cộng Vàng & Điểm Rank test.' });
    }

    return res.json({
      ok: true,
      addedGold: addGold,
      addedRankPoints: addRank,
      profile: formatPublicProfile(updated),
    });
  } catch (err) {
    console.error('[Dev] add-gold-rank error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi dev add-gold-rank.' });
  }
});

export default router;
