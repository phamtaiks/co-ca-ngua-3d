import express from 'express';
import { getShopItem, SHOP_ITEMS } from '../../shared/shop.js';
import { formatVnd } from '../../shared/rewards.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import { formatPublicProfile } from './progressionEngine.js';
import { adjustRewardPoints } from './rewardsEngine.js';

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
  const [{ data: playerRow, error: pErr }, invRes] = await Promise.all([
    supabase.from('players').select('*').eq('id', playerId).maybeSingle(),
    supabase
      .from('player_inventory')
      .select('item_key, category, acquired_at, expires_at')
      .eq('player_id', playerId),
  ]);

  if (pErr || !playerRow) return null;

  let invRows = invRes.data;
  if (invRes.error && /expires_at/i.test(invRes.error.message || '')) {
    const fallback = await supabase
      .from('player_inventory')
      .select('item_key, category, acquired_at')
      .eq('player_id', playerId);
    invRows = fallback.data;
  }

  const nowMs = Date.now();
  const ownedSet = new Set(['classic', 'none']);
  const itemExpiries = {};

  if (Array.isArray(invRows)) {
    for (const r of invRows) {
      if (r.expires_at) {
        const expMs = new Date(r.expires_at).getTime();
        if (Number.isFinite(expMs) && expMs <= nowMs) {
          continue; // Hết hạn thuê theo ngày
        }
        itemExpiries[r.item_key] = r.expires_at;
      }
      ownedSet.add(r.item_key);
    }
  }

  // Nếu xúc xắc đang trang bị đã hết hạn thuê -> tự trả về classic
  const activeDice = playerRow.equipped_dice || 'classic';
  if (activeDice !== 'classic' && !ownedSet.has(activeDice)) {
    playerRow.equipped_dice = 'classic';
    try {
      await supabase.from('players').update({ equipped_dice: 'classic' }).eq('id', playerId);
    } catch {}
  }

  const profile = formatPublicProfile(playerRow);
  return {
    playerRow,
    profile,
    ownedItems: Array.from(ownedSet),
    itemExpiries,
  };
}

export async function getActiveEquippedDiceForPlayer(playerId, fallbackDice = 'classic') {
  if (!playerId || !isSupabaseConfigured || !supabase) return fallbackDice || 'classic';
  try {
    const state = await fetchShopStateForPlayer(playerId);
    return state?.profile?.equippedDice || 'classic';
  } catch {
    return fallbackDice || 'classic';
  }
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
      rewardPoints: state.profile.rewardPoints,
      streakFreezes: state.profile.streakFreezes,
      equippedDice: state.profile.equippedDice,
      equippedTrail: state.profile.equippedTrail,
      ownedItems: state.ownedItems,
      itemExpiries: state.itemExpiries || {},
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
      rewardPoints: freshProfile.rewardPoints,
      streakFreezes: freshProfile.streakFreezes,
      ownedItems,
      itemExpiries: state.itemExpiries || {},
      profile: freshProfile,
    });
  } catch (err) {
    console.error('[Shop] POST /shop/buy error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi mua vật phẩm.' });
  }
});

/**
 * POST /api/shop/rent-dice
 * Thuê/mua theo ngày 4 Xúc Xắc Anime (750đ / 1.000đ / 1.250đ / 1.500đ mỗi ngày) bằng điểm thưởng VNĐ.
 * Body: { itemKey, days: 1 | 3 | 7 }
 */
router.post('/shop/rent-dice', requireSupabase, requireAuth, async (req, res) => {
  try {
    const itemKey = String(req.body?.itemKey || '').trim();
    const days = [1, 3, 7].includes(Number(req.body?.days)) ? Number(req.body.days) : 1;
    const item = getShopItem(itemKey);

    if (!item || item.category !== 'dice' || !item.dailyVndPrice) {
      return res.status(400).json({ ok: false, error: 'Xúc xắc này không hỗ trợ thuê theo ngày.' });
    }

    const state = await fetchShopStateForPlayer(req.auth.playerId);
    if (!state) {
      return res.status(404).json({ ok: false, error: 'Không tìm thấy tài khoản.' });
    }

    const reqLevel = Math.max(1, Number(item.unlockLevel) || 1);
    if (state.profile.level < reqLevel) {
      return res.status(403).json({
        ok: false,
        error: `Cần đạt cấp Lv.${reqLevel} để mở khóa thuê "${item.name}" (hiện tại Lv.${state.profile.level}).`,
      });
    }

    const totalCost = item.dailyVndPrice * days;
    if (state.profile.rewardPoints < totalCost) {
      return res.status(400).json({
        ok: false,
        error: `Không đủ điểm thưởng! Cần ${formatVnd(totalCost)} cho ${days} ngày (hiện có ${formatVnd(
          state.profile.rewardPoints
        )}).`,
      });
    }

    const adj = await adjustRewardPoints(req.auth.playerId, -totalCost, {
      source: 'rent_dice',
      description: `🎲 Thuê "${item.name}" ${days} ngày (${formatVnd(totalCost)})`,
      meta: { itemKey: item.key, days, dailyPrice: item.dailyVndPrice },
    });
    if (!adj.ok) {
      return res.status(400).json({ ok: false, error: adj.error || 'Không thể trừ điểm thưởng.' });
    }

    const curExpiryMs = state.itemExpiries?.[item.key]
      ? new Date(state.itemExpiries[item.key]).getTime()
      : 0;
    const baseMs = Math.max(Date.now(), Number.isFinite(curExpiryMs) ? curExpiryMs : 0);
    const nextExpiryIso = new Date(baseMs + days * 24 * 3600 * 1000).toISOString();

    const { error: invErr } = await supabase.from('player_inventory').upsert(
      {
        player_id: req.auth.playerId,
        item_key: item.key,
        category: 'dice',
        expires_at: nextExpiryIso,
      },
      { onConflict: 'player_id,item_key' }
    );

    if (invErr) {
      console.error('[Shop] rent-dice inventory error:', invErr.message);
      await adjustRewardPoints(req.auth.playerId, totalCost, {
        source: 'rent_dice_refund',
        description: `Hoàn điểm do lỗi lưu hạn thuê ${item.name}`,
      });
      return res.status(500).json({
        ok: false,
        error: 'Hãy chạy file server/sql/phase15_schema.sql trên Supabase để lưu hạn thuê theo ngày.',
      });
    }

    // Tự động trang bị xúc xắc vừa thuê
    await supabase
      .from('players')
      .update({ equipped_dice: item.key })
      .eq('id', req.auth.playerId);

    const fresh = await fetchShopStateForPlayer(req.auth.playerId);
    return res.json({
      ok: true,
      item,
      days,
      totalCost,
      expiresAt: nextExpiryIso,
      gold: fresh.profile.gold,
      rewardPoints: fresh.profile.rewardPoints,
      equippedDice: fresh.profile.equippedDice,
      ownedItems: fresh.ownedItems,
      itemExpiries: fresh.itemExpiries,
      profile: fresh.profile,
      message: `🎲 Đã thuê & trang bị "${item.name}" (${days} ngày) — ${Math.round(
        (item.stats?.doubleChance || 0) * 100
      )}% ra Đôi & +${item.stats?.winBonusPct || 0}% tiền thắng!`,
    });
  } catch (err) {
    console.error('[Shop] POST /shop/rent-dice error:', err);
    return res.status(500).json({ ok: false, error: 'Lỗi máy chủ khi thuê xúc xắc.' });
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
