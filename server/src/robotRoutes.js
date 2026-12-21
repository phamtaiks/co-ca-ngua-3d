import crypto from 'node:crypto';
import express from 'express';
import {
  calculateSquadPower,
  createDefaultMechaBay,
  getDefaultTechLevels,
  getMechaUpgradeCost,
  getTechUpgradeCost,
  getTerritoryDef,
  getTotalTechLevel,
  MAX_MECHA_LEVEL,
  MAX_PASSIVE_INCOME_HOURS,
  MAX_TECH_LEVEL,
  MECHA_CHASSIS,
  MECHA_WEAPONS,
  ROBOT_TECHS,
  TERRITORY_SHIELD_MINUTES,
  WORLD_TERRITORIES,
} from '../../shared/robotWar.js';
import { isSupabaseConfigured, supabase } from './db/supabase.js';
import { verifyAuthToken } from './authRoutes.js';
import {
  adjustMultiverseCurrencies,
  getOrCreateMultiverseProfile,
  hasRealmAccess,
} from './multiverseEngine.js';
import {
  generateAiGarrisonForTerritory,
  simulateRobotWarBattle,
} from './robotWarEngine.js';
import {
  ascendItemSsrToUr,
  buildCyberClientBundle,
  completeCyberZoneBattle,
  devGrantCyberResources,
  getOrCreateCyberProfile,
  getRobotCyberLeaderboard,
  harvestCyberAfk,
  upgradeCyberMecha,
} from './robotCyberEngine.js';

// Fallback bộ nhớ RAM nếu server chạy local chưa cấu hình Supabase hoặc chưa chạy phase16_robot_schema.sql
const memRobotProfiles = new Map();
const memTerritories = new Map();

function ensureMemTerritories() {
  if (memTerritories.size === WORLD_TERRITORIES.length) return;
  for (const t of WORLD_TERRITORIES) {
    if (!memTerritories.has(t.id)) {
      memTerritories.set(t.id, {
        territory_id: t.id,
        owner_player_id: null,
        owner_name: 'Quân Đồn Trú AI',
        defense_power: t.defaultPower,
        garrison_snapshot: [],
        captured_at: new Date().toISOString(),
        shield_until: new Date(0).toISOString(),
      });
    }
  }
}

function normalizeTech(raw) {
  const def = getDefaultTechLevels();
  if (!raw || typeof raw !== 'object') return def;
  for (const key of Object.keys(def)) {
    def[key] = Math.max(1, Math.min(MAX_TECH_LEVEL, Number(raw[key]) || 1));
  }
  return def;
}

function normalizeMechaBay(raw) {
  const def = createDefaultMechaBay();
  if (!Array.isArray(raw) || raw.length === 0) return def;
  return [0, 1, 2].map((idx) => {
    const item = raw[idx] || def[idx];
    return {
      slotIndex: idx,
      chassisId: MECHA_CHASSIS[item?.chassisId] ? item.chassisId : def[idx].chassisId,
      weaponId: MECHA_WEAPONS[item?.weaponId] ? item.weaponId : def[idx].weaponId,
      level: Math.max(1, Math.min(MAX_MECHA_LEVEL, Number(item?.level) || 1)),
    };
  });
}

function normalizeUnlockedChassis(rawBay, rawTech) {
  // Lưu danh sách khung đã mở khóa trong tech_levels._unlocked hoặc suy ra từ mecha_bay + mặc định
  const set = new Set(['aegis_01', 'valkyrie_x']);
  if (Array.isArray(rawTech?._unlocked)) {
    for (const c of rawTech._unlocked) {
      if (MECHA_CHASSIS[c]) set.add(c);
    }
  }
  for (const m of rawBay || []) {
    if (MECHA_CHASSIS[m?.chassisId]) set.add(m.chassisId);
  }
  return Array.from(set);
}

function formatRobotProfile(row) {
  const techLevels = normalizeTech(row?.tech_levels);
  const mechaBay = normalizeMechaBay(row?.mecha_bay);
  const unlockedChassis = normalizeUnlockedChassis(mechaBay, row?.tech_levels);
  return {
    techLevels,
    mechaBay,
    unlockedChassis,
    warScore: Math.max(0, Number(row?.war_score) || 0),
    totalBattles: Math.max(0, Number(row?.total_battles) || 0),
    totalWins: Math.max(0, Number(row?.total_wins) || 0),
    lastIncomeClaimAt: row?.last_income_claim_at || new Date().toISOString(),
  };
}

function formatTerritoryRow(row) {
  const def = getTerritoryDef(row.territory_id);
  const shieldMs = row.shield_until ? new Date(row.shield_until).getTime() : 0;
  const nowMs = Date.now();
  return {
    id: row.territory_id,
    name: def?.name || row.territory_id,
    shortName: def?.shortName || row.territory_id,
    icon: def?.icon || '🌐',
    x: def?.x ?? 50,
    y: def?.y ?? 50,
    tier: def?.tier || 'Khu Vực',
    isCapital: Boolean(def?.isCapital),
    coresPerHour: def?.coresPerHour || 15,
    warPoints: def?.warPoints || 20,
    captureCores: def?.captureCores || 40,
    captureShards: def?.captureShards || 1,
    ownerPlayerId: row.owner_player_id || null,
    ownerName: row.owner_name || 'Quân Đồn Trú AI',
    defensePower: Math.max(500, Number(row.defense_power) || def?.defaultPower || 1000),
    garrisonSnapshot: Array.isArray(row.garrison_snapshot) ? row.garrison_snapshot : [],
    capturedAt: row.captured_at || null,
    shieldUntil: shieldMs > nowMs ? row.shield_until : null,
    shieldRemainingMs: Math.max(0, shieldMs - nowMs),
  };
}

async function getOrInitRobotProfile(playerId) {
  if (!isSupabaseConfigured || !supabase) {
    if (!memRobotProfiles.has(playerId)) {
      memRobotProfiles.set(playerId, formatRobotProfile({}));
    }
    return memRobotProfiles.get(playerId);
  }

  try {
    const { data: row, error } = await supabase
      .from('robot_profiles')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle();

    if (error) {
      if (!memRobotProfiles.has(playerId)) {
        memRobotProfiles.set(playerId, formatRobotProfile({}));
      }
      return memRobotProfiles.get(playerId);
    }

    if (row) return formatRobotProfile(row);

    const init = formatRobotProfile({});
    const techToSave = { ...init.techLevels, _unlocked: init.unlockedChassis };
    const { data: created } = await supabase
      .from('robot_profiles')
      .insert({
        player_id: playerId,
        tech_levels: techToSave,
        mecha_bay: init.mechaBay,
        war_score: 0,
        total_battles: 0,
        total_wins: 0,
        last_income_claim_at: init.lastIncomeClaimAt,
      })
      .select('*')
      .single();

    return created ? formatRobotProfile(created) : init;
  } catch {
    if (!memRobotProfiles.has(playerId)) {
      memRobotProfiles.set(playerId, formatRobotProfile({}));
    }
    return memRobotProfiles.get(playerId);
  }
}

async function saveRobotProfile(playerId, prof) {
  memRobotProfiles.set(playerId, prof);
  if (!isSupabaseConfigured || !supabase) return prof;

  try {
    const techToSave = { ...prof.techLevels, _unlocked: prof.unlockedChassis };
    await supabase.from('robot_profiles').upsert(
      {
        player_id: playerId,
        tech_levels: techToSave,
        mecha_bay: prof.mechaBay,
        war_score: prof.warScore,
        total_battles: prof.totalBattles,
        total_wins: prof.totalWins,
        last_income_claim_at: prof.lastIncomeClaimAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    );
  } catch {}
  return prof;
}

async function loadAllTerritories() {
  ensureMemTerritories();
  if (!isSupabaseConfigured || !supabase) {
    return WORLD_TERRITORIES.map((t) => formatTerritoryRow(memTerritories.get(t.id)));
  }

  try {
    const { data: rows, error } = await supabase.from('robot_territories').select('*');
    if (error) {
      return WORLD_TERRITORIES.map((t) => formatTerritoryRow(memTerritories.get(t.id)));
    }

    const byId = new Map((rows || []).map((r) => [r.territory_id, r]));
    const missing = WORLD_TERRITORIES.filter((t) => !byId.has(t.id));
    if (missing.length > 0) {
      const seedRows = missing.map((t) => ({
        territory_id: t.id,
        owner_player_id: null,
        owner_name: 'Quân Đồn Trú AI',
        defense_power: t.defaultPower,
        garrison_snapshot: [],
        captured_at: new Date().toISOString(),
        shield_until: new Date(0).toISOString(),
      }));
      await supabase.from('robot_territories').upsert(seedRows, { onConflict: 'territory_id' });
      for (const s of seedRows) byId.set(s.territory_id, s);
    }

    return WORLD_TERRITORIES.map((t) => formatTerritoryRow(byId.get(t.id)));
  } catch {
    return WORLD_TERRITORIES.map((t) => formatTerritoryRow(memTerritories.get(t.id)));
  }
}

async function saveTerritoryRow(row) {
  memTerritories.set(row.territory_id, row);
  if (!isSupabaseConfigured || !supabase) return;
  try {
    await supabase.from('robot_territories').upsert(row, { onConflict: 'territory_id' });
  } catch {}
}

function computePendingPassiveIncome(playerId, robotProfile, territories) {
  const owned = territories.filter((t) => t.ownerPlayerId === playerId);
  const basePerHour = owned.reduce((s, t) => s + (t.coresPerHour || 0), 0);
  const qLv = Math.max(1, Number(robotProfile?.techLevels?.quantum_reactor) || 1);
  const reactorMult = 1 + (qLv - 1) * 0.15;
  const effectivePerHour = Math.round(basePerHour * reactorMult);

  const lastMs = robotProfile?.lastIncomeClaimAt
    ? new Date(robotProfile.lastIncomeClaimAt).getTime()
    : Date.now();
  const elapsedHours = Math.min(
    MAX_PASSIVE_INCOME_HOURS,
    Math.max(0, (Date.now() - lastMs) / (60 * 60 * 1000))
  );
  const pendingCores = Math.floor(effectivePerHour * elapsedHours);

  return {
    ownedCount: owned.length,
    effectivePerHour,
    reactorBonusPct: (qLv - 1) * 15,
    elapsedMinutes: Math.floor(elapsedHours * 60),
    pendingCores,
  };
}

function requireAuth(req, res, next) {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    return res.status(401).json({ ok: false, error: 'Hãy đăng nhập để chỉ huy Robot Giới!' });
  }
  req.auth = decoded;
  return next();
}

export function createRobotRouter(io) {
  const router = express.Router();

  async function buildFullState(playerId) {
    const [robotProfile, territories, mvProfile] = await Promise.all([
      getOrInitRobotProfile(playerId),
      loadAllTerritories(),
      getOrCreateMultiverseProfile(playerId),
    ]);
    const squadPower = calculateSquadPower(robotProfile.mechaBay, robotProfile.techLevels);
    const totalTechLevel = getTotalTechLevel(robotProfile.techLevels);
    const passiveIncome = computePendingPassiveIncome(playerId, robotProfile, territories);

    return {
      profile: robotProfile,
      squadPower,
      totalTechLevel,
      territories,
      passiveIncome,
      energyCores: mvProfile.energyCores,
      timeShards: mvProfile.timeShards,
      mvProfile,
    };
  }

  /**
   * GET /api/robot/state
   */
  router.get('/robot/state', requireAuth, async (req, res) => {
    try {
      const payload = await buildFullState(req.auth.playerId);
      return res.json({ ok: true, ...payload });
    } catch (err) {
      console.error('[Robot] GET /state error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải dữ liệu Robot Giới.' });
    }
  });

  /**
   * POST /api/robot/research { techId }
   */
  router.post('/robot/research', requireAuth, async (req, res) => {
    try {
      const techId = String(req.body?.techId || '').trim();
      const techDef = ROBOT_TECHS[techId];
      if (!techDef) {
        return res.status(400).json({ ok: false, error: 'Nhánh công nghệ không hợp lệ.' });
      }

      const prof = await getOrInitRobotProfile(req.auth.playerId);
      const curLv = prof.techLevels[techId] || 1;
      const cost = getTechUpgradeCost(curLv);
      if (!cost) {
        return res.status(400).json({ ok: false, error: `${techDef.name} đã đạt tối đa Lv.${MAX_TECH_LEVEL}!` });
      }

      const mv = await getOrCreateMultiverseProfile(req.auth.playerId);
      if (mv.energyCores < cost) {
        return res.status(400).json({
          ok: false,
          error: `Cần ${cost} Lõi Năng Lượng ⚡ để nâng ${techDef.name} (hiện có ${mv.energyCores}).`,
        });
      }

      await adjustMultiverseCurrencies(req.auth.playerId, { energyCores: -cost });
      prof.techLevels[techId] = curLv + 1;
      await saveRobotProfile(req.auth.playerId, prof);

      const full = await buildFullState(req.auth.playerId);
      return res.json({
        ok: true,
        message: `🧬 Nghiên cứu ${techDef.name} đạt Lv.${curLv + 1}!`,
        ...full,
      });
    } catch (err) {
      console.error('[Robot] research error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi nghiên cứu công nghệ.' });
    }
  });

  /**
   * POST /api/robot/mecha { action: 'equip' | 'upgrade' | 'unlock_chassis', slotIndex, chassisId, weaponId }
   */
  router.post('/robot/mecha', requireAuth, async (req, res) => {
    try {
      const action = String(req.body?.action || '').trim();
      const prof = await getOrInitRobotProfile(req.auth.playerId);
      const mv = await getOrCreateMultiverseProfile(req.auth.playerId);

      if (action === 'unlock_chassis') {
        const chassisId = String(req.body?.chassisId || '').trim();
        const ch = MECHA_CHASSIS[chassisId];
        if (!ch) return res.status(400).json({ ok: false, error: 'Khung Chiến Cơ không hợp lệ.' });
        if (prof.unlockedChassis.includes(chassisId)) {
          return res.status(400).json({ ok: false, error: `Bạn đã mở khóa ${ch.name} rồi!` });
        }
        const totalTech = getTotalTechLevel(prof.techLevels);
        if (totalTech < (ch.minTotalTech || 0)) {
          return res.status(403).json({
            ok: false,
            error: `Cần tổng cấp Công Nghệ đạt ${ch.minTotalTech} để chế tạo ${ch.name} (hiện ${totalTech}/${ch.minTotalTech}).`,
          });
        }
        if (mv.energyCores < ch.unlockCost) {
          return res.status(400).json({
            ok: false,
            error: `Cần ${ch.unlockCost} Lõi Năng Lượng ⚡ để mở khóa ${ch.name} (hiện có ${mv.energyCores}).`,
          });
        }
        await adjustMultiverseCurrencies(req.auth.playerId, { energyCores: -ch.unlockCost });
        prof.unlockedChassis.push(chassisId);
        await saveRobotProfile(req.auth.playerId, prof);
        const full = await buildFullState(req.auth.playerId);
        return res.json({ ok: true, message: `🤖 Chế tạo thành công khung ${ch.name}!`, ...full });
      }

      const slotIndex = Number(req.body?.slotIndex);
      if (![0, 1, 2].includes(slotIndex)) {
        return res.status(400).json({ ok: false, error: 'Bệ phóng Mecha phải là 0, 1 hoặc 2.' });
      }
      const slot = prof.mechaBay[slotIndex];

      if (action === 'equip') {
        const chassisId = String(req.body?.chassisId || slot.chassisId).trim();
        const weaponId = String(req.body?.weaponId || slot.weaponId).trim();
        if (!MECHA_CHASSIS[chassisId] || !prof.unlockedChassis.includes(chassisId)) {
          return res.status(400).json({ ok: false, error: 'Khung Chiến Cơ chưa được mở khóa.' });
        }
        if (!MECHA_WEAPONS[weaponId]) {
          return res.status(400).json({ ok: false, error: 'Module Vũ Khí không hợp lệ.' });
        }
        slot.chassisId = chassisId;
        slot.weaponId = weaponId;
        await saveRobotProfile(req.auth.playerId, prof);
        const full = await buildFullState(req.auth.playerId);
        return res.json({
          ok: true,
          message: `🔧 Đã lắp ráp Bệ #${slotIndex + 1}: ${MECHA_CHASSIS[chassisId].name} + ${MECHA_WEAPONS[weaponId].name}!`,
          ...full,
        });
      }

      if (action === 'upgrade') {
        const cost = getMechaUpgradeCost(slot.level);
        if (!cost) {
          return res.status(400).json({ ok: false, error: `Chiến Cơ Bệ #${slotIndex + 1} đã đạt Max Lv.${MAX_MECHA_LEVEL}!` });
        }
        if (mv.energyCores < cost) {
          return res.status(400).json({
            ok: false,
            error: `Cần ${cost} Lõi Năng Lượng ⚡ để nâng cấp Bệ #${slotIndex + 1} (hiện có ${mv.energyCores}).`,
          });
        }
        await adjustMultiverseCurrencies(req.auth.playerId, { energyCores: -cost });
        slot.level += 1;
        await saveRobotProfile(req.auth.playerId, prof);
        const full = await buildFullState(req.auth.playerId);
        return res.json({
          ok: true,
          message: `⬆️ Chiến Cơ Bệ #${slotIndex + 1} thăng lên Lv.${slot.level}!`,
          ...full,
        });
      }

      return res.status(400).json({ ok: false, error: 'Thao tác Xưởng Mecha không hợp lệ.' });
    } catch (err) {
      console.error('[Robot] mecha error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi Xưởng Chế Tạo Mecha.' });
    }
  });

  /**
   * POST /api/robot/attack { territoryId, devBypass }
   */
  router.post('/robot/attack', requireAuth, async (req, res) => {
    try {
      const territoryId = String(req.body?.territoryId || '').trim();
      const devBypass = Boolean(req.body?.devBypass);
      const tDef = getTerritoryDef(territoryId);
      if (!tDef) {
        return res.status(400).json({ ok: false, error: 'Quốc gia / cứ điểm không tồn tại.' });
      }

      if (!devBypass) {
        const access = await hasRealmAccess(req.auth.playerId, 'robot');
        if (!access.allowed) {
          return res.status(403).json({
            ok: false,
            error: 'Lỗ Giun tới Robot Giới đã đóng! Hãy chờ mốc giờ Thế Giới hoặc mở Lỗ Giun Cá Nhân (10 Mảnh).',
          });
        }
      }

      const [prof, territories] = await Promise.all([
        getOrInitRobotProfile(req.auth.playerId),
        loadAllTerritories(),
      ]);
      const target = territories.find((t) => t.id === territoryId);
      if (!target) {
        return res.status(404).json({ ok: false, error: 'Không tìm thấy cứ điểm trên bản đồ.' });
      }

      if (target.ownerPlayerId && target.ownerPlayerId === req.auth.playerId) {
        return res.status(400).json({
          ok: false,
          error: `Cứ điểm "${target.name}" hiện đã thuộc quyền kiểm soát của bạn!`,
        });
      }

      if (target.ownerPlayerId && target.shieldRemainingMs > 0) {
        const minsLeft = Math.ceil(target.shieldRemainingMs / 60000);
        return res.status(400).json({
          ok: false,
          error: `🛡️ Cứ điểm của ${target.ownerName} đang có Khiên Bảo Vệ (còn ~${minsLeft} phút)!`,
        });
      }

      // Chuẩn bị đội phòng thủ (snapshot chủ cũ hoặc AI theo cấp khu vực)
      let defBay;
      let defTech;
      let defScale = 1;
      if (target.ownerPlayerId && Array.isArray(target.garrisonSnapshot) && target.garrisonSnapshot.length > 0) {
        defBay = normalizeMechaBay(target.garrisonSnapshot);
        defTech = target.garrisonSnapshot._tech || getDefaultTechLevels();
        // Tải tech mới nhất của chủ cũ nếu có
        const ownerProf = await getOrInitRobotProfile(target.ownerPlayerId);
        if (ownerProf?.techLevels) defTech = ownerProf.techLevels;
      } else {
        const ai = generateAiGarrisonForTerritory(tDef);
        defBay = ai.bay;
        defTech = ai.tech;
        defScale = ai.scale;
      }

      const battle = simulateRobotWarBattle(prof.mechaBay, prof.techLevels, defBay, defTech, defScale);
      const won = battle.winner === 'player';

      prof.totalBattles += 1;
      const rewards = {
        energyCores: 0,
        warScore: 0,
        timeShards: 0,
        captured: false,
      };

      if (won) {
        prof.totalWins += 1;
        rewards.captured = true;
        rewards.energyCores = tDef.captureCores;
        rewards.warScore = tDef.warPoints;
        rewards.timeShards = tDef.captureShards;
        prof.warScore += tDef.warPoints;

        let myName = req.auth.displayName || 'Tổng Tư Lệnh';
        if (isSupabaseConfigured && supabase) {
          const { data: pRow } = await supabase
            .from('players')
            .select('display_name')
            .eq('id', req.auth.playerId)
            .maybeSingle();
          if (pRow?.display_name) myName = pRow.display_name;
        }

        const myPower = calculateSquadPower(prof.mechaBay, prof.techLevels);
        const now = new Date();
        const shieldUntil = new Date(now.getTime() + TERRITORY_SHIELD_MINUTES * 60 * 1000);

        await saveTerritoryRow({
          territory_id: tDef.id,
          owner_player_id: req.auth.playerId,
          owner_name: myName,
          defense_power: myPower,
          garrison_snapshot: prof.mechaBay,
          captured_at: now.toISOString(),
          shield_until: shieldUntil.toISOString(),
        });

        await adjustMultiverseCurrencies(req.auth.playerId, {
          energyCores: rewards.energyCores,
          timeShards: rewards.timeShards,
        });

        const freshTerritories = await loadAllTerritories();
        io?.emit('robot:map_updated', {
          territoryId: tDef.id,
          ownerName: myName,
          territories: freshTerritories,
        });

        // Chiếm được Thủ Đô Lõi Hành Tinh -> Thông báo chấn động Chat Thế Giới!
        if (tDef.isCapital && io) {
          io.emit('world:message', {
            id: `sys_cap_${Date.now()}_${crypto.randomInt(100, 999)}`,
            content: `👑 CHIẾN BÁO ROBOT GIỚI: Tổng Tư Lệnh "${myName}" đã đánh chiếm thành công THỦ ĐÔ LÕI HÀNH TINH (+${tDef.warPoints} Chiến Công)!`,
            createdAt: now.toISOString(),
            isSystem: true,
            sender: {
              id: null,
              displayName: '🤖 Bộ Tư Lệnh Chiến Tranh',
              level: 99,
              cosmetic: {
                icon: '🤖',
                accentHex: '#38bdf8',
                cssClass: 'frame-supreme',
                frameName: 'Robot Giới',
              },
            },
          });
        }
      } else {
        // Thua vẫn nhận 12 Lõi khích lệ
        rewards.energyCores = 12;
        await adjustMultiverseCurrencies(req.auth.playerId, { energyCores: 12 });
      }

      await saveRobotProfile(req.auth.playerId, prof);
      const full = await buildFullState(req.auth.playerId);

      return res.json({
        ok: true,
        territory: tDef,
        previousOwnerName: target.ownerName,
        battle,
        rewards,
        ...full,
      });
    } catch (err) {
      console.error('[Robot] attack error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi xuất quân đánh chiếm cứ điểm.' });
    }
  });

  /**
   * POST /api/robot/claim-income
   */
  router.post('/robot/claim-income', requireAuth, async (req, res) => {
    try {
      const [prof, territories] = await Promise.all([
        getOrInitRobotProfile(req.auth.playerId),
        loadAllTerritories(),
      ]);
      const income = computePendingPassiveIncome(req.auth.playerId, prof, territories);
      if (income.ownedCount === 0) {
        return res.status(400).json({
          ok: false,
          error: 'Bạn chưa chiếm cứ điểm quốc gia nào để thu thuế Lõi Năng Lượng!',
        });
      }
      if (income.pendingCores <= 0) {
        return res.status(400).json({
          ok: false,
          error: 'Lõi Năng Lượng đang tích lũy — hãy chờ vài phút nữa rồi thu hoạch nhé!',
        });
      }

      await adjustMultiverseCurrencies(req.auth.playerId, { energyCores: income.pendingCores });
      prof.lastIncomeClaimAt = new Date().toISOString();
      await saveRobotProfile(req.auth.playerId, prof);

      const full = await buildFullState(req.auth.playerId);
      return res.json({
        ok: true,
        claimedCores: income.pendingCores,
        message: `⚡ Đã thu hoạch +${income.pendingCores} Lõi Năng Lượng từ ${income.ownedCount} quốc gia đang kiểm soát!`,
        ...full,
      });
    } catch (err) {
      console.error('[Robot] claim-income error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi thu hoạch thuế lãnh thổ.' });
    }
  });

  /**
   * GET /api/robot/leaderboard
   */
  router.get('/robot/leaderboard', async (_req, res) => {
    try {
      const territories = await loadAllTerritories();
      const territoryCountByOwner = new Map();
      for (const t of territories) {
        if (t.ownerPlayerId) {
          territoryCountByOwner.set(
            t.ownerPlayerId,
            (territoryCountByOwner.get(t.ownerPlayerId) || 0) + 1
          );
        }
      }

      if (!isSupabaseConfigured || !supabase) {
        return res.json({ ok: true, entries: [], offline: true });
      }

      const { data: rows, error } = await supabase
        .from('robot_profiles')
        .select('player_id, war_score, total_wins, total_battles')
        .order('war_score', { ascending: false })
        .order('total_wins', { ascending: false })
        .limit(30);

      if (error) {
        return res.json({ ok: true, entries: [], offline: true });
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
          displayName: p?.display_name || 'Tổng Tư Lệnh',
          level: p?.level || 1,
          warScore: Math.max(0, Number(r.war_score) || 0),
          totalWins: Math.max(0, Number(r.total_wins) || 0),
          territoriesHeld: territoryCountByOwner.get(r.player_id) || 0,
        };
      });

      return res.json({ ok: true, entries });
    } catch (err) {
      console.error('[Robot] leaderboard error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải Bảng Tư Lệnh.' });
    }
  });

  /**
   * POST /api/robot/dev/add-cores { amount } (?dev=1)
   */
  router.post('/robot/dev/add-cores', requireAuth, async (req, res) => {
    try {
      const add = Math.max(10, Math.min(5000, Number(req.body?.amount) || 500));
      await adjustMultiverseCurrencies(req.auth.playerId, { energyCores: add });
      const full = await buildFullState(req.auth.playerId);
      return res.json({ ok: true, added: add, ...full });
    } catch (err) {
      console.error('[Robot] dev add-cores error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi cộng Lõi Năng Lượng test.' });
    }
  });

  // ===== CYBER-MECHA 2.5D & LÒ THĂNG HOA LƯỢNG TỬ (SSR -> UR) ROUTES =====
  router.get('/robot/cyber/state', requireAuth, async (req, res) => {
    try {
      await getOrCreateCyberProfile(req.auth.playerId, req.auth.displayName || req.auth.username);
      const [bundle, mvProfile, access] = await Promise.all([
        buildCyberClientBundle(req.auth.playerId),
        getOrCreateMultiverseProfile(req.auth.playerId),
        hasRealmAccess(req.auth.playerId, 'robot'),
      ]);
      return res.json({
        ok: true,
        hasAccess: access.allowed,
        accessSource: access.source,
        multiverse: mvProfile,
        ...bundle,
      });
    } catch (err) {
      console.error('[RobotCyber] GET /state error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải dữ liệu Cơ Giới 2.5D.' });
    }
  });

  router.get('/robot/cyber/leaderboard', async (req, res) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      const auth = token ? verifyAuthToken(token) : null;
      const type = req.query?.type === 'power' ? 'power' : 'conquest';
      const lb = await getRobotCyberLeaderboard(auth?.playerId || null, type);
      return res.json(lb);
    } catch (err) {
      console.error('[RobotCyber] leaderboard error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi tải Bảng Xếp Hạng Robot.' });
    }
  });

  router.post('/robot/cyber/harvest', requireAuth, async (req, res) => {
    try {
      const result = await harvestCyberAfk(req.auth.playerId);
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[RobotCyber] harvest error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi thu hoạch AFK.' });
    }
  });

  router.post('/robot/cyber/upgrade', requireAuth, async (req, res) => {
    try {
      const { mechaId, action, moduleId } = req.body || {};
      const result = await upgradeCyberMecha(req.auth.playerId, { mechaId, action, moduleId });
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[RobotCyber] upgrade error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi nâng cấp Chiến Cơ.' });
    }
  });

  router.post('/robot/cyber/battle-result', requireAuth, async (req, res) => {
    try {
      const { mapId, zoneId, stage, victory, isSkip, usedSkip, stars } = req.body || {};
      const result = await completeCyberZoneBattle(req.auth.playerId, {
        mapId: String(mapId || zoneId || '').trim(),
        zoneId: String(zoneId || mapId || '').trim(),
        stage: Number(stage) || 1,
        victory: Boolean(victory),
        isSkip: Boolean(isSkip || usedSkip),
        stars: Number(stars) || 3,
      });
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[RobotCyber] battle-result error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi xác thực chiến dịch Robot.' });
    }
  });

  router.post('/robot/cyber/ascend-ur', requireAuth, async (req, res) => {
    try {
      const { uid, source, slot } = req.body || {};
      const result = await ascendItemSsrToUr(req.auth.playerId, { uid, source, slot });
      if (!result.ok) return res.status(400).json(result);
      return res.json(result);
    } catch (err) {
      console.error('[RobotCyber] ascend-ur error:', err);
      return res.status(500).json({ ok: false, error: 'Lỗi Thăng Hoa SSR -> UR.' });
    }
  });

  router.post('/robot/cyber/dev-grant', requireAuth, async (req, res) => {
    try {
      const result = await devGrantCyberResources(req.auth.playerId, {
        titanAlloy: Number(req.body?.titanAlloy) || 3500,
        dataChips: Number(req.body?.dataChips) || 500,
        quantumCores: Number(req.body?.quantumCores) || 300,
        fillEnergy: true,
      });
      return res.json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Lỗi dev grant Cyber.' });
    }
  });

  return router;
}
