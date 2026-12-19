import crypto from 'node:crypto';
import { FACTIONS } from '../../shared/factions.js';
import { FACTION_TRACK_CONFIG, TRACK_LENGTH } from '../../shared/boardLayout.js';
import {
  getSkillDef,
  getSkillValue,
  SKILL_SLOT_2_UNLOCK_LEVEL,
} from '../../shared/skills.js';

export const MAX_RAGE = 100;
export const RAGE_GAIN = {
  ROLL: 20,
  KICK_ENEMY: 30,
  BEING_KICKED: 35,
  RAGE_STORM_EVENT: 45,
};

export const GLOBAL_EVENTS = [
  {
    id: 'rage_storm',
    name: 'Bão Nộ Khí',
    icon: '⚡',
    color: '#f59e0b',
    description: 'Tất cả chiến binh lập tức nhận +45 Nộ!',
  },
  {
    id: 'gale_boost',
    name: 'Cuồng Phong Tốc Biến',
    icon: '🌪️',
    color: '#38bdf8',
    description: 'Mọi bước di chuyển trên đường chính trong vòng này được cộng thêm +2 ô!',
  },
  {
    id: 'sanctuary_shield',
    name: 'Hộ Thuẫn Thánh Điện',
    icon: '🛡️',
    color: '#34d399',
    description: 'Toàn bộ quân cờ trên bàn được bọc khiên miễn nhiễm bị đá trong 1 vòng!',
  },
];

export function addRage(player, amount) {
  if (!player) return 0;
  const current = typeof player.rage === 'number' ? player.rage : 0;
  player.rage = Math.max(0, Math.min(MAX_RAGE, current + amount));
  return player.rage;
}

export function circularTrackDistance(a, b) {
  const diff = Math.abs(a - b) % TRACK_LENGTH;
  return Math.min(diff, TRACK_LENGTH - diff);
}

export function getPieceAtTrack(pieces, trackIndex, excludePieceId = null) {
  return (
    pieces.find(
      (p) => p.state === 'track' && p.trackIndex === trackIndex && p.id !== excludePieceId
    ) || null
  );
}

/**
 * Đẩy lùi 1 quân trên đường đi chính `stepsBack` ô (không dưới 0 và tránh đè lên quân khác).
 */
export function pushPieceBackward(pieces, piece, stepsBack) {
  const cfg = FACTION_TRACK_CONFIG[piece.factionId];
  const fromTrackIndex = piece.trackIndex;
  const fromProgress = piece.progress;

  for (let delta = stepsBack; delta >= 0; delta--) {
    const candidateProgress = Math.max(0, fromProgress - delta);
    const candidateTrack = (cfg.startIndex + candidateProgress) % TRACK_LENGTH;
    const occupant = getPieceAtTrack(pieces, candidateTrack, piece.id);
    if (!occupant) {
      piece.progress = candidateProgress;
      piece.trackIndex = candidateTrack;
      return {
        pieceId: piece.id,
        factionId: piece.factionId,
        fromTrackIndex,
        toTrackIndex: candidateTrack,
        pushedSteps: fromProgress - candidateProgress,
      };
    }
  }

  return {
    pieceId: piece.id,
    factionId: piece.factionId,
    fromTrackIndex,
    toTrackIndex: fromTrackIndex,
    pushedSteps: 0,
  };
}

export function getEffectiveSkillLevel(room, player, slot) {
  if (room?.balancedMode) return 1;
  const lv = player?.skillLevels?.[slot] ?? player?.skillLevels?.[String(slot)] ?? 1;
  return Math.max(1, Math.min(5, Number(lv) || 1));
}

export function isSkillSlotUnlockedForPlayer(player, slot) {
  if (Number(slot) === 1) return true;
  if (player?.isBot) return true;
  const factionLv = Number(player?.factionLevel);
  if (Number.isFinite(factionLv) && factionLv >= 1) {
    return factionLv >= SKILL_SLOT_2_UNLOCK_LEVEL;
  }
  return (Number(player?.accountLevel) || 1) >= SKILL_SLOT_2_UNLOCK_LEVEL;
}

/**
 * Trả về danh sách mục tiêu hợp lệ theo từng phe & slot kỹ năng (1 hoặc 2).
 */
export function getSkillTargets(room, player, slot = 1) {
  const gameState = room?.gameState;
  if (!gameState || !player) return [];
  const pieces = gameState.pieces;
  const factionId = player.factionId;
  const skillDef = getSkillDef(factionId, slot);
  if (!skillDef) return [];

  if (skillDef.id === 'van_kiem' || skillDef.id === 'thien_thach') {
    return pieces
      .filter((p) => p.factionId !== factionId && p.state === 'track')
      .map((p) => ({
        kind: 'piece',
        pieceId: p.id,
        factionId: p.factionId,
        trackIndex: p.trackIndex,
        progress: p.progress,
      }));
  }

  if (skillDef.id === 'bat_quai') {
    return pieces
      .filter((p) => p.factionId === factionId && p.state === 'track')
      .map((p) => ({
        kind: 'piece',
        pieceId: p.id,
        factionId: p.factionId,
        trackIndex: p.trackIndex,
        progress: p.progress,
      }));
  }

  if (skillDef.id === 'dia_liet') {
    // Mọi ô trên đường chính 0..55 chưa có quân đứng và chưa có bẫy
    const occupied = new Set(pieces.filter((p) => p.state === 'track').map((p) => p.trackIndex));
    const trapped = new Set((room.boardTraps || []).map((t) => t.trackIndex));
    const tiles = [];
    for (let idx = 0; idx < TRACK_LENGTH; idx++) {
      if (!occupied.has(idx) && !trapped.has(idx)) {
        tiles.push({ kind: 'tile', trackIndex: idx });
      }
    }
    return tiles;
  }

  if (skillDef.id === 'xung_plasma' || skillDef.id === 'cong_khong_gian') {
    return pieces
      .filter((p) => p.factionId === factionId && p.state === 'track' && p.progress < TRACK_LENGTH - 1)
      .map((p) => ({
        kind: 'piece',
        pieceId: p.id,
        factionId: p.factionId,
        trackIndex: p.trackIndex,
        progress: p.progress,
      }));
  }

  if (skillDef.id === 'xung_emp') {
    // Ưu tiên chọn quân địch trên đường chính, hoặc chọn trực tiếp đối thủ khác phe
    const enemyPieces = pieces
      .filter((p) => p.factionId !== factionId && p.state === 'track')
      .map((p) => ({
        kind: 'piece',
        pieceId: p.id,
        factionId: p.factionId,
        trackIndex: p.trackIndex,
        progress: p.progress,
      }));
    if (enemyPieces.length > 0) return enemyPieces;

    return (room.players || [])
      .filter((p) => p.factionId !== factionId)
      .map((p) => ({
        kind: 'player',
        playerId: p.id,
        playerName: p.name,
        factionId: p.factionId,
      }));
  }

  if (skillDef.id === 'ho_den') {
    const enemies = pieces.filter((p) => p.factionId !== factionId && p.state === 'track');
    if (enemies.length === 0) return [];
    const leader = enemies.reduce((best, cur) => (cur.progress > best.progress ? cur : best));
    return [
      {
        kind: 'piece',
        pieceId: leader.id,
        factionId: leader.factionId,
        trackIndex: leader.trackIndex,
        progress: leader.progress,
      },
    ];
  }

  return [];
}

/**
 * Kiểm tra người chơi có thể kích hoạt kỹ năng ở `slot` (1 hoặc 2) ngay lúc này không.
 */
export function canPlayerCastSkill(room, player, slot = 1) {
  if (!room || !player || room.status !== 'playing' || room.turnPhase !== 'waiting_roll') {
    return { ok: false, reason: 'Chỉ dùng Kỹ Năng trước khi đổ xúc xắc trong lượt mình.' };
  }
  if ((player.silencedTurns || 0) > 0) {
    return { ok: false, reason: 'Bạn đang bị Xung Nhiễu EMP khóa kỹ năng trong lượt này!' };
  }

  const skillDef = getSkillDef(player.factionId, slot);
  if (!skillDef) {
    return { ok: false, reason: 'Kỹ năng không tồn tại.' };
  }

  if (!isSkillSlotUnlockedForPlayer(player, slot)) {
    const fName = FACTIONS[player.factionId]?.shortName || player.factionId;
    return {
      ok: false,
      reason: `Kỹ năng "${skillDef.name}" mở khóa khi giới ${fName} đạt Cấp Lv.${SKILL_SLOT_2_UNLOCK_LEVEL}!`,
    };
  }

  if ((player.rage || 0) < skillDef.rageCost) {
    return {
      ok: false,
      reason: `Cần ${skillDef.rageCost} Nộ để dùng "${skillDef.name}" (hiện có ${player.rage || 0}).`,
    };
  }

  const targets = getSkillTargets(room, player, slot);
  if (targets.length === 0) {
    return { ok: false, reason: 'Hiện chưa có mục tiêu hợp lệ trên bàn cờ.' };
  }

  return { ok: true, skillDef, targets };
}

/**
 * Thực thi 1 trong 8 Kỹ Năng trên Server (có scaling Lv 1→5 & chế độ Cân Bằng).
 */
export function castFactionSkill(
  room,
  caster,
  { skillSlot = 1, targetPieceId = null, targetTrackIndex = null, targetPlayerId = null } = {}
) {
  const slot = Number(skillSlot) === 2 ? 2 : 1;
  const check = canPlayerCastSkill(room, caster, slot);
  if (!check.ok) {
    return { ok: false, error: check.reason };
  }

  const skillDef = check.skillDef;
  const skillLevel = getEffectiveSkillLevel(room, caster, slot);
  const pieces = room.gameState.pieces;
  const shieldActive = room.activeEvent?.id === 'sanctuary_shield';

  // =================== SLOT 1 SKILLS (100 NỘ) ===================

  // 1A. TU TIÊN Slot 1: Vạn Kiếm Quy Tông (khóa chân 1 lượt + đẩy lùi [1..5] ô)
  if (skillDef.id === 'van_kiem') {
    const target = pieces.find(
      (p) => p.id === targetPieceId && p.factionId !== caster.factionId && p.state === 'track'
    );
    if (!target) {
      return { ok: false, error: 'Vui lòng chọn 1 quân địch đang trên đường đi chính.' };
    }

    const pushSteps = getSkillValue(skillDef, 'pushBack', skillLevel);
    caster.rage = Math.max(0, (caster.rage || 0) - skillDef.rageCost);
    const impactTrackIndex = target.trackIndex;
    target.lockedTurns = Math.max(target.lockedTurns || 0, 1);
    const pushInfo = pushPieceBackward(pieces, target, pushSteps);
    const victimPlayer = room.players.find((p) => p.factionId === target.factionId);

    return {
      ok: true,
      event: {
        skillId: skillDef.id,
        skillSlot: 1,
        skillLevel,
        skillName: skillDef.name,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: target.id,
        targetFactionId: target.factionId,
        impactTrackIndex,
        toTrackIndex: pushInfo.toTrackIndex,
        pushedPieces: [pushInfo],
        kicked: null,
        summary: `⚔️ ${caster.name} tung Vạn Kiếm Quy Tông (Lv.${skillLevel}): khóa chân & đẩy lùi quân ${
          victimPlayer?.name || target.factionId
        } ${pushInfo.pushedSteps} ô!`,
      },
    };
  }

  // 2A. SỬ THI Slot 1: Thiên Thạch Phần Thiên (cân bằng: đẩy lùi mạnh [5..9] ô, chỉ hất về chuồng nếu địch ở ≤10 ô đầu + sóng nổ AOE [1..4] ô)
  if (skillDef.id === 'thien_thach') {
    const target = pieces.find(
      (p) => p.id === targetPieceId && p.factionId !== caster.factionId && p.state === 'track'
    );
    if (!target) {
      return { ok: false, error: 'Vui lòng chọn 1 quân địch đang trên đường đi chính.' };
    }

    const mainPush = getSkillValue(skillDef, 'mainPush', skillLevel) || 5;
    const execThreshold = getSkillValue(skillDef, 'executeThreshold', skillLevel) || 10;
    const aoePush = getSkillValue(skillDef, 'aoePush', skillLevel);
    caster.rage = Math.max(0, (caster.rage || 0) - skillDef.rageCost);
    const impactTrackIndex = target.trackIndex;
    const victimPlayer = room.players.find((p) => p.factionId === target.factionId);
    const victimDisplayName = victimPlayer?.name || FACTIONS[target.factionId]?.shortName;
    let kicked = null;
    const pushedPieces = [];
    let mainPushedSteps = 0;

    if (!shieldActive) {
      if (target.progress <= execThreshold) {
        kicked = {
          attackerPieceId: `${caster.factionId}_skill`,
          attackerFactionId: caster.factionId,
          attackerName: caster.name,
          victimPieceId: target.id,
          victimFactionId: target.factionId,
          victimPieceIndex: target.pieceIndex,
          victimName: victimDisplayName,
          atTrackIndex: impactTrackIndex,
          returnSlotIndex: target.pieceIndex,
        };
        target.state = 'stable';
        target.progress = -1;
        target.trackIndex = null;
        target.homeStep = 0;
        target.lockedTurns = 0;
        target.counterShield = null;

        if (victimPlayer) addRage(victimPlayer, RAGE_GAIN.BEING_KICKED);
      } else {
        const pushMain = pushPieceBackward(pieces, target, mainPush);
        pushedPieces.push(pushMain);
        mainPushedSteps = pushMain.pushedSteps;
        if (victimPlayer) addRage(victimPlayer, 15);
      }
    }

    const nearbyEnemies = pieces.filter(
      (p) =>
        p.id !== target.id &&
        p.factionId !== caster.factionId &&
        p.state === 'track' &&
        circularTrackDistance(p.trackIndex, impactTrackIndex) <= 2
    );

    for (const enemy of nearbyEnemies) {
      pushedPieces.push(pushPieceBackward(pieces, enemy, aoePush));
    }

    const aoeCount = nearbyEnemies.length;
    const summary = shieldActive
      ? `☄️ ${caster.name} giáng Thiên Thạch (Lv.${skillLevel})! Hộ Thuẫn chặn sát thương chính, đẩy lùi ${aoeCount} quân địch quanh đó.`
      : kicked
        ? `☄️ ${caster.name} giáng Thiên Thạch (Lv.${skillLevel}): hất văng quân ${victimDisplayName} (≤10 ô đầu) về chuồng${
            aoeCount > 0 ? ` & đẩy lùi ${aoeCount} địch ${aoePush} ô!` : '!'
          }`
        : `☄️ ${caster.name} giáng Thiên Thạch (Lv.${skillLevel}): đẩy lùi mạnh quân ${victimDisplayName} ${mainPushedSteps} ô${
            aoeCount > 0 ? ` & sóng nổ đẩy ${aoeCount} địch ${aoePush} ô!` : '!'
          }`;

    return {
      ok: true,
      event: {
        skillId: skillDef.id,
        skillSlot: 1,
        skillLevel,
        skillName: skillDef.name,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: target.id,
        targetFactionId: target.factionId,
        impactTrackIndex,
        kicked,
        pushedPieces,
        shieldBlocked: shieldActive,
        summary,
      },
    };
  }

  // 3A. ROBOT Slot 1: Xung Điện Plasma (phóng tiến [2..6] ô vượt vật cản, đáp trúng địch thì đá)
  if (skillDef.id === 'xung_plasma') {
    const piece = pieces.find(
      (p) => p.id === targetPieceId && p.factionId === caster.factionId && p.state === 'track'
    );
    if (!piece) {
      return { ok: false, error: 'Vui lòng chọn 1 quân của bạn đang trên đường đi chính.' };
    }

    const dashRange = getSkillValue(skillDef, 'dashSteps', skillLevel);
    const cfg = FACTION_TRACK_CONFIG[caster.factionId];
    const fromTrackIndex = piece.trackIndex;
    const maxProgress = Math.min(TRACK_LENGTH - 1, piece.progress + dashRange);

    let chosenProgress = null;
    let chosenTrack = null;
    let enemyAtDest = null;

    for (let prog = maxProgress; prog > piece.progress; prog--) {
      const idx = (cfg.startIndex + prog) % TRACK_LENGTH;
      const occupant = getPieceAtTrack(pieces, idx, piece.id);
      if (!occupant) {
        chosenProgress = prog;
        chosenTrack = idx;
        enemyAtDest = null;
        break;
      }
      if (occupant.factionId !== caster.factionId && !shieldActive) {
        chosenProgress = prog;
        chosenTrack = idx;
        enemyAtDest = occupant;
        break;
      }
    }

    if (chosenProgress === null) {
      return { ok: false, error: 'Ô đích bị chặn (quân đồng minh hoặc Hộ Thuẫn), hãy chọn quân khác.' };
    }

    caster.rage = Math.max(0, (caster.rage || 0) - skillDef.rageCost);
    let kicked = null;
    if (enemyAtDest) {
      const victimPlayer = room.players.find((p) => p.factionId === enemyAtDest.factionId);
      kicked = {
        attackerPieceId: piece.id,
        attackerFactionId: caster.factionId,
        attackerName: caster.name,
        victimPieceId: enemyAtDest.id,
        victimFactionId: enemyAtDest.factionId,
        victimPieceIndex: enemyAtDest.pieceIndex,
        victimName: victimPlayer?.name || FACTIONS[enemyAtDest.factionId]?.shortName,
        atTrackIndex: chosenTrack,
        returnSlotIndex: enemyAtDest.pieceIndex,
      };
      enemyAtDest.state = 'stable';
      enemyAtDest.progress = -1;
      enemyAtDest.trackIndex = null;
      enemyAtDest.homeStep = 0;
      enemyAtDest.lockedTurns = 0;
      enemyAtDest.counterShield = null;

      if (victimPlayer) addRage(victimPlayer, RAGE_GAIN.BEING_KICKED);
    }

    const dashedSteps = chosenProgress - piece.progress;
    piece.progress = chosenProgress;
    piece.trackIndex = chosenTrack;
    piece.lockedTurns = 0;

    // Xung Plasma có thể kích hoạt bẫy dung nham nếu đáp trúng bẫy địch
    const trapTriggered = checkAndTriggerBoardTrap(room, piece, caster);

    return {
      ok: true,
      event: {
        skillId: skillDef.id,
        skillSlot: 1,
        skillLevel,
        skillName: skillDef.name,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: piece.id,
        targetFactionId: piece.factionId,
        fromTrackIndex,
        toTrackIndex: piece.trackIndex,
        impactTrackIndex: chosenTrack,
        dashedSteps,
        kicked,
        trapTriggered,
        pushedPieces: [],
        summary: kicked
          ? `⚡ ${caster.name} phóng Xung Điện Plasma (Lv.${skillLevel}) tiến ${dashedSteps} ô và ĐÁ bay ${kicked.victimName}!`
          : `⚡ ${caster.name} phóng Xung Điện Plasma (Lv.${skillLevel}) tiến vọt ${dashedSteps} ô xuyên vật cản!`,
      },
    };
  }

  // 4A. VŨ TRỤ Slot 1: Hố Đen Tinh Hà (tự hút địch dẫn đầu lùi [1..5] ô + cướp [10..30] Nộ)
  if (skillDef.id === 'ho_den') {
    const enemies = pieces.filter((p) => p.factionId !== caster.factionId && p.state === 'track');
    if (enemies.length === 0) {
      return { ok: false, error: 'Chưa có quân địch nào trên đường đi chính để hút.' };
    }

    const pullSteps = getSkillValue(skillDef, 'pullBack', skillLevel);
    const stealAmt = getSkillValue(skillDef, 'rageSteal', skillLevel);
    const leader = enemies.reduce((best, cur) => (cur.progress > best.progress ? cur : best));
    const victimPlayer = room.players.find((p) => p.factionId === leader.factionId);

    caster.rage = Math.max(0, (caster.rage || 0) - skillDef.rageCost);
    const impactTrackIndex = leader.trackIndex;
    const pushInfo = pushPieceBackward(pieces, leader, pullSteps);

    let stolenRage = 0;
    if (victimPlayer) {
      stolenRage = Math.min(stealAmt, victimPlayer.rage || 0);
      victimPlayer.rage = Math.max(0, (victimPlayer.rage || 0) - stolenRage);
      addRage(caster, stolenRage);
    }

    return {
      ok: true,
      event: {
        skillId: skillDef.id,
        skillSlot: 1,
        skillLevel,
        skillName: skillDef.name,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: leader.id,
        targetFactionId: leader.factionId,
        impactTrackIndex,
        fromTrackIndex: pushInfo.fromTrackIndex,
        toTrackIndex: pushInfo.toTrackIndex,
        stolenRage,
        pushedPieces: [pushInfo],
        kicked: null,
        summary: `🌌 ${caster.name} mở Hố Đen Tinh Hà (Lv.${skillLevel}): hút quân đầu của ${
          victimPlayer?.name || leader.factionId
        } lùi ${pushInfo.pushedSteps} ô & cướp ${stolenRage} Nộ!`,
      },
    };
  }

  // =================== SLOT 2 SKILLS (75 NỘ, MỞ KHÓA LV.5) ===================

  // 1B. TU TIÊN Slot 2: Bát Quái Hộ Thể (bọc khiên phản đòn [1..2] lượt, hất lùi [1..5] ô)
  if (skillDef.id === 'bat_quai') {
    const piece = pieces.find(
      (p) => p.id === targetPieceId && p.factionId === caster.factionId && p.state === 'track'
    );
    if (!piece) {
      return { ok: false, error: 'Vui lòng chọn 1 quân của bạn trên đường đi chính để bọc khiên.' };
    }

    const shieldTurns = getSkillValue(skillDef, 'shieldTurns', skillLevel);
    const counterPush = getSkillValue(skillDef, 'counterPush', skillLevel);
    caster.rage = Math.max(0, (caster.rage || 0) - skillDef.rageCost);

    piece.counterShield = {
      turnsLeft: shieldTurns,
      counterPush,
      level: skillLevel,
    };

    return {
      ok: true,
      event: {
        skillId: skillDef.id,
        skillSlot: 2,
        skillLevel,
        skillName: skillDef.name,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: piece.id,
        targetFactionId: piece.factionId,
        impactTrackIndex: piece.trackIndex,
        shieldTurns,
        counterPush,
        kicked: null,
        pushedPieces: [],
        summary: `☯️ ${caster.name} kích hoạt Bát Quái Hộ Thể (Lv.${skillLevel}): bọc khiên phản đòn ${shieldTurns} lượt (hất lùi ${counterPush} ô)!`,
      },
    };
  }

  // 2B. SỬ THI Slot 2: Địa Liệt Dung Nham (đặt bẫy 3 vòng tại 1 ô trên đường chính)
  if (skillDef.id === 'dia_liet') {
    const idx = Number(targetTrackIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= TRACK_LENGTH) {
      return { ok: false, error: 'Vui lòng chọn 1 ô hợp lệ trên đường đi chính.' };
    }
    if (getPieceAtTrack(pieces, idx)) {
      return { ok: false, error: 'Ô này đang có quân đứng, hãy chọn ô trống khác!' };
    }
    if ((room.boardTraps || []).some((t) => t.trackIndex === idx)) {
      return { ok: false, error: 'Ô này đã có bẫy dung nham rồi!' };
    }

    const trapPush = getSkillValue(skillDef, 'trapPush', skillLevel);
    const rageDrain = getSkillValue(skillDef, 'rageDrain', skillLevel);
    caster.rage = Math.max(0, (caster.rage || 0) - skillDef.rageCost);

    if (!Array.isArray(room.boardTraps)) room.boardTraps = [];
    const trap = {
      id: `trap_${Date.now()}_${crypto.randomInt(100, 999)}`,
      ownerFactionId: caster.factionId,
      ownerPlayerId: caster.id,
      ownerName: caster.name,
      trackIndex: idx,
      pushSteps: trapPush,
      rageDrain,
      level: skillLevel,
      expiresAfterRound: (room.roundNumber || 1) + 3,
    };
    room.boardTraps.push(trap);

    return {
      ok: true,
      event: {
        skillId: skillDef.id,
        skillSlot: 2,
        skillLevel,
        skillName: skillDef.name,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        impactTrackIndex: idx,
        trap,
        kicked: null,
        pushedPieces: [],
        summary: `🌋 ${caster.name} khắc Địa Liệt Dung Nham (Lv.${skillLevel}) tại ô #${idx + 1} (tồn tại 3 vòng: nổ lùi ${trapPush} ô & -${rageDrain} Nộ)!`,
      },
    };
  }

  // 3B. ROBOT Slot 2: Xung Nhiễu EMP (rút [15..55] Nộ & câm lặng kỹ năng 1 lượt)
  if (skillDef.id === 'xung_emp') {
    let targetPiece = targetPieceId
      ? pieces.find(
          (p) => p.id === targetPieceId && p.factionId !== caster.factionId && p.state === 'track'
        )
      : null;

    let victimPlayer = null;
    if (targetPiece) {
      victimPlayer = room.players.find((p) => p.factionId === targetPiece.factionId);
    } else if (targetPlayerId) {
      victimPlayer = room.players.find(
        (p) => p.id === targetPlayerId && p.factionId !== caster.factionId
      );
      if (victimPlayer) {
        targetPiece =
          pieces.find((p) => p.factionId === victimPlayer.factionId && p.state === 'track') || null;
      }
    }

    if (!victimPlayer) {
      return { ok: false, error: 'Vui lòng chọn 1 quân địch hoặc đối thủ để tung Xung Nhiễu EMP.' };
    }

    const drainAmt = getSkillValue(skillDef, 'rageDrain', skillLevel);
    const leaderPushAmt = getSkillValue(skillDef, 'leaderPush', skillLevel) || 1;
    caster.rage = Math.max(0, (caster.rage || 0) - skillDef.rageCost);

    const drained = Math.min(drainAmt, victimPlayer.rage || 0);
    victimPlayer.rage = Math.max(0, (victimPlayer.rage || 0) - drained);
    victimPlayer.silencedTurns = Math.max(victimPlayer.silencedTurns || 0, 1);

    // Giật lùi thêm quân địch dẫn đầu (hoặc quân bị chọn) [1..3] ô để tăng tác động lên bàn cờ
    const victimTrackPieces = pieces.filter(
      (p) => p.factionId === victimPlayer.factionId && p.state === 'track'
    );
    const pushTarget =
      targetPiece ||
      (victimTrackPieces.length > 0
        ? victimTrackPieces.reduce((best, cur) => (cur.progress > best.progress ? cur : best))
        : null);

    const impactTrackIndex =
      pushTarget?.trackIndex ?? FACTION_TRACK_CONFIG[victimPlayer.factionId]?.startIndex ?? 0;

    const pushedPieces = [];
    let pushedSteps = 0;
    if (pushTarget) {
      const pushInfo = pushPieceBackward(pieces, pushTarget, leaderPushAmt);
      pushedPieces.push(pushInfo);
      pushedSteps = pushInfo.pushedSteps;
    }

    return {
      ok: true,
      event: {
        skillId: skillDef.id,
        skillSlot: 2,
        skillLevel,
        skillName: skillDef.name,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: pushTarget?.id || null,
        targetFactionId: victimPlayer.factionId,
        victimName: victimPlayer.name,
        impactTrackIndex,
        drainedRage: drained,
        kicked: null,
        pushedPieces,
        summary: `📡 ${caster.name} phóng Xung Nhiễu EMP (Lv.${skillLevel}) vào ${victimPlayer.name}: rút -${drained} Nộ, khóa kỹ năng 1 lượt${
          pushedSteps > 0 ? ` & giật lùi ${pushedSteps} ô!` : '!'
        }`,
      },
    };
  }

  // 4B. VŨ TRỤ Slot 2: Cổng Không Gian (dịch chuyển quân mình tiến [1..5] ô, bỏ qua vật cản & bỏ qua bẫy dung nham, đáp trúng vẫn đá địch)
  if (skillDef.id === 'cong_khong_gian') {
    const piece = pieces.find(
      (p) => p.id === targetPieceId && p.factionId === caster.factionId && p.state === 'track'
    );
    if (!piece) {
      return { ok: false, error: 'Vui lòng chọn 1 quân của bạn trên đường chính để dịch chuyển.' };
    }

    const tpSteps = getSkillValue(skillDef, 'teleportSteps', skillLevel);
    const cfg = FACTION_TRACK_CONFIG[caster.factionId];
    const fromTrackIndex = piece.trackIndex;
    const maxProgress = Math.min(TRACK_LENGTH - 1, piece.progress + tpSteps);

    let chosenProgress = null;
    let chosenTrack = null;
    let enemyAtDest = null;

    for (let prog = maxProgress; prog > piece.progress; prog--) {
      const idx = (cfg.startIndex + prog) % TRACK_LENGTH;
      const occupant = getPieceAtTrack(pieces, idx, piece.id);
      if (!occupant) {
        chosenProgress = prog;
        chosenTrack = idx;
        enemyAtDest = null;
        break;
      }
      if (occupant.factionId !== caster.factionId && !shieldActive) {
        chosenProgress = prog;
        chosenTrack = idx;
        enemyAtDest = occupant;
        break;
      }
    }

    if (chosenProgress === null) {
      return { ok: false, error: 'Không có ô đích trống hoặc hợp lệ phía trước để mở Cổng Không Gian.' };
    }

    caster.rage = Math.max(0, (caster.rage || 0) - skillDef.rageCost);
    let kicked = null;
    if (enemyAtDest) {
      const victimPlayer = room.players.find((p) => p.factionId === enemyAtDest.factionId);
      kicked = {
        attackerPieceId: piece.id,
        attackerFactionId: caster.factionId,
        attackerName: caster.name,
        victimPieceId: enemyAtDest.id,
        victimFactionId: enemyAtDest.factionId,
        victimPieceIndex: enemyAtDest.pieceIndex,
        victimName: victimPlayer?.name || FACTIONS[enemyAtDest.factionId]?.shortName,
        atTrackIndex: chosenTrack,
        returnSlotIndex: enemyAtDest.pieceIndex,
      };
      enemyAtDest.state = 'stable';
      enemyAtDest.progress = -1;
      enemyAtDest.trackIndex = null;
      enemyAtDest.homeStep = 0;
      enemyAtDest.lockedTurns = 0;
      enemyAtDest.counterShield = null;

      if (victimPlayer) addRage(victimPlayer, RAGE_GAIN.BEING_KICKED);
    }

    const movedSteps = chosenProgress - piece.progress;
    piece.progress = chosenProgress;
    piece.trackIndex = chosenTrack;
    piece.lockedTurns = 0;
    // KHÔNG kích hoạt bẫy dung nham theo đúng đặc tả Cổng Không Gian!

    return {
      ok: true,
      event: {
        skillId: skillDef.id,
        skillSlot: 2,
        skillLevel,
        skillName: skillDef.name,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: piece.id,
        targetFactionId: piece.factionId,
        fromTrackIndex,
        toTrackIndex: chosenTrack,
        impactTrackIndex: chosenTrack,
        movedSteps,
        kicked,
        pushedPieces: [],
        summary: kicked
          ? `🌀 ${caster.name} mở Cổng Không Gian (Lv.${skillLevel}) dịch chuyển +${movedSteps} ô & ĐÁ bay ${kicked.victimName}!`
          : `🌀 ${caster.name} mở Cổng Không Gian (Lv.${skillLevel}) dịch chuyển an toàn +${movedSteps} ô (bỏ qua vật cản & bẫy)!`,
      },
    };
  }

  return { ok: false, error: 'Kỹ năng không xác định.' };
}

/**
 * Kiểm tra & kích nổ bẫy Địa Liệt Dung Nham nếu 1 quân địch dừng đúng ô bẫy.
 */
export function checkAndTriggerBoardTrap(room, piece, victimPlayer) {
  if (!room?.boardTraps || room.boardTraps.length === 0) return null;
  if (!piece || piece.state !== 'track') return null;

  const trapIdx = room.boardTraps.findIndex(
    (t) => t.trackIndex === piece.trackIndex && t.ownerFactionId !== piece.factionId
  );
  if (trapIdx === -1) return null;

  const [trap] = room.boardTraps.splice(trapIdx, 1);
  const pushInfo = pushPieceBackward(room.gameState.pieces, piece, trap.pushSteps);
  const drainedRage = victimPlayer ? Math.min(trap.rageDrain, victimPlayer.rage || 0) : 0;
  if (victimPlayer) {
    victimPlayer.rage = Math.max(0, (victimPlayer.rage || 0) - drainedRage);
  }

  return {
    trap,
    victimPieceId: piece.id,
    victimFactionId: piece.factionId,
    victimName: victimPlayer?.name || FACTIONS[piece.factionId]?.shortName,
    atTrackIndex: trap.trackIndex,
    toTrackIndex: pushInfo.toTrackIndex,
    pushedSteps: pushInfo.pushedSteps,
    drainedRage,
    summary: `🌋 ${victimPlayer?.name || piece.factionId} giẫm trúng Địa Liệt Dung Nham của ${
      trap.ownerName
    }: nổ lùi ${pushInfo.pushedSteps} ô & mất ${drainedRage} Nộ!`,
  };
}

export function expireOldBoardTraps(room) {
  if (!Array.isArray(room?.boardTraps)) return;
  const round = room.roundNumber || 1;
  room.boardTraps = room.boardTraps.filter((t) => round <= t.expiresAfterRound);
}

/**
 * Kích hoạt ngẫu nhiên 1 trong 3 Sự kiện toàn bản đồ (mỗi 4 vòng đấu, có hiệu lực 1 vòng).
 */
export function triggerRandomGlobalEvent(room) {
  const picked = GLOBAL_EVENTS[crypto.randomInt(0, GLOBAL_EVENTS.length)];

  const activeEvent = {
    ...picked,
    startRound: room.roundNumber,
    endRound: room.roundNumber,
    triggeredAt: Date.now(),
  };

  room.activeEvent = activeEvent;

  if (picked.id === 'rage_storm') {
    for (const p of room.players) {
      addRage(p, RAGE_GAIN.RAGE_STORM_EVENT);
    }
  }

  return activeEvent;
}
