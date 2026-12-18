import { FACTION_TRACK_CONFIG, TRACK_LENGTH } from '../../shared/boardLayout.js';
import { getSkillDef, getSkillValue } from '../../shared/skills.js';
import {
  canPlayerCastSkill,
  circularTrackDistance,
  getEffectiveSkillLevel,
  getSkillTargets,
} from './skillEngine.js';

function hasEnemyBehind(pieces, factionId, trackIndex) {
  for (let dist = 2; dist <= 9; dist++) {
    const checkIndex = (trackIndex - dist + TRACK_LENGTH) % TRACK_LENGTH;
    const enemy = pieces.find(
      (p) => p.state === 'track' && p.factionId !== factionId && p.trackIndex === checkIndex
    );
    if (enemy) return true;
  }
  return false;
}

/**
 * Quyết định Bot tung Skill 1 (100 Nộ) hoặc Skill 2 (75 Nộ) trước khi đổ xúc xắc.
 */
export function chooseBotSkillAction(room, botPlayer) {
  if (!room || !botPlayer || (botPlayer.silencedTurns || 0) > 0) {
    return { shouldCast: false };
  }

  const pieces = room.gameState.pieces;
  const shieldActive = room.activeEvent?.id === 'sanctuary_shield';

  // 1. Ưu tiên kiểm tra Skill 1 khi đạt 100 Nộ
  const check1 = canPlayerCastSkill(room, botPlayer, 1);
  if (check1.ok) {
    const targets = check1.targets;
    if (botPlayer.factionId === 'tutien') {
      const best = targets.reduce((a, b) => (b.progress > a.progress ? b : a));
      return { shouldCast: true, skillSlot: 1, targetPieceId: best.pieceId };
    }

    if (botPlayer.factionId === 'suthi' && !shieldActive) {
      let bestTarget = targets[0];
      let bestScore = -1;
      for (const t of targets) {
        const nearby = pieces.filter(
          (p) =>
            p.id !== t.pieceId &&
            p.factionId !== botPlayer.factionId &&
            p.state === 'track' &&
            circularTrackDistance(p.trackIndex, t.trackIndex) <= 2
        ).length;
        const score = t.progress * 3 + nearby * 40;
        if (score > bestScore) {
          bestScore = score;
          bestTarget = t;
        }
      }
      return { shouldCast: true, skillSlot: 1, targetPieceId: bestTarget.pieceId };
    }

    if (botPlayer.factionId === 'robot') {
      const cfg = FACTION_TRACK_CONFIG.robot;
      const sDef = getSkillDef('robot', 1);
      const dash = getSkillValue(sDef, 'dashSteps', getEffectiveSkillLevel(room, botPlayer, 1));
      let bestTarget = targets[0];
      let bestScore = -1;

      for (const t of targets) {
        const targetProg = Math.min(TRACK_LENGTH - 1, t.progress + dash);
        const destTrack = (cfg.startIndex + targetProg) % TRACK_LENGTH;
        const occupant = pieces.find(
          (p) => p.state === 'track' && p.trackIndex === destTrack && p.id !== t.pieceId
        );
        if (occupant && occupant.factionId === botPlayer.factionId) continue;

        let score = t.progress * 3;
        if (occupant && occupant.factionId !== botPlayer.factionId && !shieldActive) {
          score += 500 + occupant.progress * 3;
        }
        if (score > bestScore) {
          bestScore = score;
          bestTarget = t;
        }
      }

      if (bestScore >= 0) {
        return { shouldCast: true, skillSlot: 1, targetPieceId: bestTarget.pieceId };
      }
    }

    if (botPlayer.factionId === 'vutru') {
      const leader = targets[0];
      if (leader && leader.progress >= 3) {
        return { shouldCast: true, skillSlot: 1, targetPieceId: null };
      }
    }
  }

  // 2. Kiểm tra tung Skill 2 (75 Nộ) thông minh khi tình huống phù hợp
  const check2 = canPlayerCastSkill(room, botPlayer, 2);
  if (check2.ok) {
    const targets = check2.targets;

    // Tu Tiên Skill 2 (Bát Quái Hộ Thể): bọc khiên cho quân mình đang bị địch bám đuôi
    if (botPlayer.factionId === 'tutien') {
      const endangered = targets.find((t) => {
        const pc = pieces.find((p) => p.id === t.pieceId);
        return pc && !pc.counterShield && hasEnemyBehind(pieces, 'tutien', t.trackIndex);
      });
      if (endangered) {
        return { shouldCast: true, skillSlot: 2, targetPieceId: endangered.pieceId };
      }
    }

    // Sử Thi Skill 2 (Địa Liệt Dung Nham): đặt bẫy trước mặt quân địch dẫn đầu 4–7 ô
    if (botPlayer.factionId === 'suthi') {
      const enemies = pieces.filter((p) => p.factionId !== 'suthi' && p.state === 'track');
      if (enemies.length > 0) {
        const leader = enemies.reduce((a, b) => (b.progress > a.progress ? b : a));
        const tileSet = new Set(targets.map((t) => t.trackIndex));
        for (const ahead of [5, 6, 4, 7, 3]) {
          const candidateTile = (leader.trackIndex + ahead) % TRACK_LENGTH;
          if (tileSet.has(candidateTile)) {
            return { shouldCast: true, skillSlot: 2, targetTrackIndex: candidateTile };
          }
        }
      }
    }

    // Robot Skill 2 (Xung Nhiễu EMP): nhắm vào đối thủ có nhiều Nộ nhất (>= 60 Nộ)
    if (botPlayer.factionId === 'robot') {
      const highRageEnemy = room.players
        .filter((p) => p.factionId !== 'robot' && (p.rage || 0) >= 60)
        .sort((a, b) => (b.rage || 0) - (a.rage || 0))[0];
      if (highRageEnemy) {
        const pieceTarget = targets.find(
          (t) => t.kind === 'piece' && t.factionId === highRageEnemy.factionId
        );
        if (pieceTarget) {
          return { shouldCast: true, skillSlot: 2, targetPieceId: pieceTarget.pieceId };
        }
        return { shouldCast: true, skillSlot: 2, targetPlayerId: highRageEnemy.id };
      }
    }

    // Vũ Trụ Skill 2 (Cổng Không Gian): dịch chuyển quân mình tiến gần cửa chuồng hoặc né bẫy
    if (botPlayer.factionId === 'vutru') {
      const bestOwn = targets.reduce((a, b) => (b.progress > a.progress ? b : a));
      if (bestOwn && bestOwn.progress >= 8) {
        return { shouldCast: true, skillSlot: 2, targetPieceId: bestOwn.pieceId };
      }
    }
  }

  return { shouldCast: false };
}

/**
 * Chọn nước đi thông minh cho Bot:
 * Ưu tiên: Đá ngựa -> Vào chuồng đích -> Ra quân -> Leo bậc chuồng -> Chạy quân dẫn đầu.
 */
export function chooseBestMove(gameState, factionId, validMoves) {
  if (!validMoves || validMoves.length === 0) return null;
  if (validMoves.length === 1) return validMoves[0];

  const activeOnTrackCount = gameState.pieces.filter(
    (p) => p.factionId === factionId && p.state === 'track'
  ).length;

  let bestMove = validMoves[0];
  let bestScore = -Infinity;

  for (const move of validMoves) {
    let score = 0;

    if (move.kickTarget) {
      // Hạn chế lao đầu vào quân đang bọc Bát Quái Hộ Thể
      const victim = gameState.pieces.find((p) => p.id === move.kickTarget.pieceId);
      if (victim?.counterShield?.turnsLeft > 0) {
        score -= 220;
      } else {
        score += 1000 + (move.kickTarget.progress || 0) * 4;
      }
    }

    if (move.type === 'enter_home') {
      score += 750 + (move.to.homeStep || 1) * 20;
    }

    if (move.type === 'spawn') {
      score += 560 + (activeOnTrackCount < 2 ? 90 : 0);
    }

    if (move.type === 'climb_home') {
      score += 380 + (move.to.homeStep || 1) * 18;
    }

    if (move.type === 'move') {
      score += 160 + (move.to.progress || 0) * 4;

      if (move.to.progress === TRACK_LENGTH - 1) {
        score += 75;
      }

      if (
        typeof move.from.trackIndex === 'number' &&
        hasEnemyBehind(gameState.pieces, factionId, move.from.trackIndex)
      ) {
        score += 45;
      }

      if (
        typeof move.to.trackIndex === 'number' &&
        hasEnemyBehind(gameState.pieces, factionId, move.to.trackIndex)
      ) {
        score -= 30;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}
