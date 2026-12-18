import crypto from 'node:crypto';
import { FACTIONS } from '../../shared/factions.js';
import { FACTION_TRACK_CONFIG, TRACK_LENGTH } from '../../shared/boardLayout.js';

export const MAX_RAGE = 100;
export const RAGE_GAIN = {
  ROLL: 20,
  KICK_ENEMY: 30,
  BEING_KICKED: 35,
  RAGE_STORM_EVENT: 45,
  BLACK_HOLE_STEAL: 25,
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

function getPieceAtTrack(pieces, trackIndex, excludePieceId = null) {
  return (
    pieces.find(
      (p) => p.state === 'track' && p.trackIndex === trackIndex && p.id !== excludePieceId
    ) || null
  );
}

/**
 * Đẩy lùi 1 quân trên đường đi chính `stepsBack` ô (không vượt dưới 0 và tránh đè lên quân khác).
 */
function pushPieceBackward(pieces, piece, stepsBack) {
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

/**
 * Tìm danh sách mục tiêu hợp lệ cho Tuyệt Kỹ của 1 phe.
 */
export function getSkillTargets(gameState, factionId) {
  if (!gameState) return [];
  const pieces = gameState.pieces;

  if (factionId === 'tutien' || factionId === 'suthi') {
    return pieces
      .filter((p) => p.factionId !== factionId && p.state === 'track')
      .map((p) => ({
        pieceId: p.id,
        factionId: p.factionId,
        trackIndex: p.trackIndex,
        progress: p.progress,
      }));
  }

  if (factionId === 'robot') {
    return pieces
      .filter((p) => p.factionId === factionId && p.state === 'track' && p.progress < TRACK_LENGTH - 1)
      .map((p) => ({
        pieceId: p.id,
        factionId: p.factionId,
        trackIndex: p.trackIndex,
        progress: p.progress,
      }));
  }

  if (factionId === 'vutru') {
    const enemies = pieces.filter((p) => p.factionId !== factionId && p.state === 'track');
    if (enemies.length === 0) return [];
    const leader = enemies.reduce((best, cur) => (cur.progress > best.progress ? cur : best));
    return [
      {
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
 * Kiểm tra người chơi có thể kích hoạt Tuyệt Kỹ ngay lúc này không.
 */
export function canPlayerCastSkill(room, player) {
  if (!room || !player || room.status !== 'playing' || room.turnPhase !== 'waiting_roll') {
    return { ok: false, reason: 'Chỉ dùng Tuyệt Kỹ trước khi đổ xúc xắc trong lượt mình.' };
  }
  if ((player.rage || 0) < MAX_RAGE) {
    return { ok: false, reason: 'Chưa đủ 100 Nộ để kích hoạt Tuyệt Kỹ.' };
  }
  const targets = getSkillTargets(room.gameState, player.factionId);
  if (targets.length === 0) {
    return { ok: false, reason: 'Hiện chưa có mục tiêu hợp lệ trên đường đi chính.' };
  }
  return { ok: true, targets };
}

/**
 * Thực thi Tuyệt Kỹ trên Server (tốn 100 Nộ) và trả về dữ liệu VFX + trạng thái mới.
 */
export function castFactionSkill(room, caster, targetPieceId = null) {
  const check = canPlayerCastSkill(room, caster);
  if (!check.ok) {
    return { ok: false, error: check.reason };
  }

  const faction = FACTIONS[caster.factionId];
  const skillId = faction.skillId;
  const pieces = room.gameState.pieces;
  const shieldActive = room.activeEvent?.id === 'sanctuary_shield';

  // 1. TU TIÊN: Vạn Kiếm Quy Tông (khóa chân 1 lượt + đẩy lùi 2 ô)
  if (skillId === 'van_kiem') {
    const target = pieces.find(
      (p) => p.id === targetPieceId && p.factionId !== caster.factionId && p.state === 'track'
    );
    if (!target) {
      return { ok: false, error: 'Vui lòng chọn 1 quân địch đang trên đường đi chính.' };
    }

    caster.rage = 0;
    const impactTrackIndex = target.trackIndex;
    target.lockedTurns = Math.max(target.lockedTurns || 0, 1);
    const pushInfo = pushPieceBackward(pieces, target, 2);
    const victimPlayer = room.players.find((p) => p.factionId === target.factionId);

    return {
      ok: true,
      event: {
        skillId,
        skillName: faction.ultimateName,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: target.id,
        targetFactionId: target.factionId,
        victimName: victimPlayer?.name || FACTIONS[target.factionId]?.shortName,
        impactTrackIndex,
        toTrackIndex: pushInfo.toTrackIndex,
        pushedPieces: [pushInfo],
        kicked: null,
        summary: `⚔️ ${caster.name} tung Vạn Kiếm Quy Tông: khóa chân & đẩy lùi quân ${victimPlayer?.name || target.factionId} ${pushInfo.pushedSteps} ô!`,
      },
    };
  }

  // 2. SỬ THI: Thiên Thạch Phần Thiên (hất văng mục tiêu về chuồng nếu không có khiên + đẩy lùi địch bán kính 2 ô lùi 2 ô)
  if (skillId === 'thien_thach') {
    const target = pieces.find(
      (p) => p.id === targetPieceId && p.factionId !== caster.factionId && p.state === 'track'
    );
    if (!target) {
      return { ok: false, error: 'Vui lòng chọn 1 quân địch đang trên đường đi chính.' };
    }

    caster.rage = 0;
    const impactTrackIndex = target.trackIndex;
    const victimPlayer = room.players.find((p) => p.factionId === target.factionId);
    let kicked = null;
    const pushedPieces = [];

    if (!shieldActive) {
      kicked = {
        attackerPieceId: `${caster.factionId}_skill`,
        attackerFactionId: caster.factionId,
        attackerName: caster.name,
        victimPieceId: target.id,
        victimFactionId: target.factionId,
        victimPieceIndex: target.pieceIndex,
        victimName: victimPlayer?.name || FACTIONS[target.factionId]?.shortName,
        atTrackIndex: impactTrackIndex,
        returnSlotIndex: target.pieceIndex,
      };
      target.state = 'stable';
      target.progress = -1;
      target.trackIndex = null;
      target.homeStep = 0;
      target.lockedTurns = 0;

      if (victimPlayer) addRage(victimPlayer, RAGE_GAIN.BEING_KICKED);
    }

    // Đẩy lùi các quân địch khác trong bán kính 2 ô quanh điểm nổ lùi 2 ô
    const nearbyEnemies = pieces.filter(
      (p) =>
        p.id !== target.id &&
        p.factionId !== caster.factionId &&
        p.state === 'track' &&
        circularTrackDistance(p.trackIndex, impactTrackIndex) <= 2
    );

    for (const enemy of nearbyEnemies) {
      pushedPieces.push(pushPieceBackward(pieces, enemy, 2));
    }

    const summary = shieldActive
      ? `☄️ ${caster.name} giáng Thiên Thạch Phần Thiên! Hộ Thuẫn chặn đá ngựa, đẩy lùi ${pushedPieces.length} quân địch xung quanh.`
      : `☄️ ${caster.name} giáng Thiên Thạch Phần Thiên: hất văng quân ${kicked.victimName} về chuồng${
          pushedPieces.length > 0 ? ` và đẩy lùi ${pushedPieces.length} quân gần đó!` : '!'
        }`;

    return {
      ok: true,
      event: {
        skillId,
        skillName: faction.ultimateName,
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

  // 3. ROBOT: Xung Điện Plasma (chọn quân mình phóng tiến lên 4 ô xuyên vật cản; đáp trúng địch thì đá)
  if (skillId === 'xung_plasma') {
    const piece = pieces.find(
      (p) => p.id === targetPieceId && p.factionId === caster.factionId && p.state === 'track'
    );
    if (!piece) {
      return { ok: false, error: 'Vui lòng chọn 1 quân của bạn đang trên đường đi chính.' };
    }

    const cfg = FACTION_TRACK_CONFIG[caster.factionId];
    const fromTrackIndex = piece.trackIndex;
    const maxProgress = Math.min(TRACK_LENGTH - 1, piece.progress + 4);

    // Tìm ô đáp hợp lệ (không đè quân mình; nếu có khiên thì không đè quân địch)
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

    caster.rage = 0;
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

      if (victimPlayer) addRage(victimPlayer, RAGE_GAIN.BEING_KICKED);
    }

    const dashedSteps = chosenProgress - piece.progress;
    piece.progress = chosenProgress;
    piece.trackIndex = chosenTrack;
    piece.lockedTurns = 0; // Xung điện phá khóa bản thân nếu có

    return {
      ok: true,
      event: {
        skillId,
        skillName: faction.ultimateName,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: piece.id,
        targetFactionId: piece.factionId,
        fromTrackIndex,
        toTrackIndex: chosenTrack,
        impactTrackIndex: chosenTrack,
        dashedSteps,
        kicked,
        pushedPieces: [],
        summary: kicked
          ? `⚡ ${caster.name} kích hoạt Xung Điện Plasma phóng tiến ${dashedSteps} ô và ĐÁ bay ${kicked.victimName}!`
          : `⚡ ${caster.name} kích hoạt Xung Điện Plasma phóng vọt tiến lên ${dashedSteps} ô xuyên vật cản!`,
      },
    };
  }

  // 4. VŨ TRỤ: Hố Đen Tinh Hà (tự động hút địch dẫn đầu gần cửa chuồng nhất lùi 5 ô + cướp 25 Nộ)
  if (skillId === 'ho_den') {
    const enemies = pieces.filter((p) => p.factionId !== caster.factionId && p.state === 'track');
    if (enemies.length === 0) {
      return { ok: false, error: 'Chưa có quân địch nào trên đường đi chính để hút.' };
    }

    const leader = enemies.reduce((best, cur) => (cur.progress > best.progress ? cur : best));
    const victimPlayer = room.players.find((p) => p.factionId === leader.factionId);

    caster.rage = 0;
    const impactTrackIndex = leader.trackIndex;
    const pushInfo = pushPieceBackward(pieces, leader, 5);

    let stolenRage = 0;
    if (victimPlayer) {
      stolenRage = Math.min(RAGE_GAIN.BLACK_HOLE_STEAL, victimPlayer.rage || 0);
      victimPlayer.rage = Math.max(0, (victimPlayer.rage || 0) - stolenRage);
      addRage(caster, stolenRage);
    }

    return {
      ok: true,
      event: {
        skillId,
        skillName: faction.ultimateName,
        casterId: caster.id,
        casterName: caster.name,
        casterFactionId: caster.factionId,
        targetPieceId: leader.id,
        targetFactionId: leader.factionId,
        victimName: victimPlayer?.name || FACTIONS[leader.factionId]?.shortName,
        impactTrackIndex,
        fromTrackIndex: pushInfo.fromTrackIndex,
        toTrackIndex: pushInfo.toTrackIndex,
        stolenRage,
        pushedPieces: [pushInfo],
        kicked: null,
        summary: `🌌 ${caster.name} mở Hố Đen Tinh Hà: hút quân dẫn đầu của ${
          victimPlayer?.name || leader.factionId
        } lùi ${pushInfo.pushedSteps} ô và cướp ${stolenRage} Nộ!`,
      },
    };
  }

  return { ok: false, error: 'Tuyệt kỹ không xác định.' };
}

/**
 * Kích hoạt ngẫu nhiên 1 trong 3 Sự kiện toàn bản đồ (mỗi 4 vòng đấu, có hiệu lực 1 vòng).
 */
export function triggerRandomGlobalEvent(room) {
  const picked = GLOBAL_EVENTS[crypto.randomInt(0, GLOBAL_EVENTS.length)];

  const activeEvent = {
    ...picked,
    startRound: room.roundNumber,
    endRound: room.roundNumber, // Có hiệu lực trọn vòng hiện tại (tới khi sang vòng kế tiếp)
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
