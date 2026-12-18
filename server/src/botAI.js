import { FACTION_TRACK_CONFIG, TRACK_LENGTH } from '../../shared/boardLayout.js';
import {
  canPlayerCastSkill,
  circularTrackDistance,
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
 * Quyết định xem Bot có nên tung Tuyệt Kỹ trước khi đổ xúc xắc hay không.
 */
export function chooseBotSkillAction(room, botPlayer) {
  const check = canPlayerCastSkill(room, botPlayer);
  if (!check.ok) return { shouldCast: false };

  const targets = getSkillTargets(room.gameState, botPlayer.factionId);
  if (targets.length === 0) return { shouldCast: false };

  const pieces = room.gameState.pieces;
  const shieldActive = room.activeEvent?.id === 'sanctuary_shield';

  // Tu Tiên: khóa chân & đẩy lùi quân địch đi xa nhất
  if (botPlayer.factionId === 'tutien') {
    const best = targets.reduce((a, b) => (b.progress > a.progress ? b : a));
    return { shouldCast: true, targetPieceId: best.pieceId };
  }

  // Sử Thi: tránh lãng phí Thiên Thạch nếu đang có Hộ Thuẫn Thánh Điện; ưu tiên địch đi xa nhất + nhiều địch xung quanh
  if (botPlayer.factionId === 'suthi') {
    if (shieldActive) return { shouldCast: false };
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
    return { shouldCast: true, targetPieceId: bestTarget.pieceId };
  }

  // Robot: ưu tiên phóng 4 ô đá được địch, hoặc đẩy quân dẫn đầu tiến nhanh về đích
  if (botPlayer.factionId === 'robot') {
    const cfg = FACTION_TRACK_CONFIG.robot;
    let bestTarget = targets[0];
    let bestScore = -1;

    for (const t of targets) {
      const targetProg = Math.min(TRACK_LENGTH - 1, t.progress + 4);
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
      return { shouldCast: true, targetPieceId: bestTarget.pieceId };
    }
    return { shouldCast: false };
  }

  // Vũ Trụ: tự động hút địch dẫn đầu lùi 5 ô + cướp 25 Nộ
  if (botPlayer.factionId === 'vutru') {
    const leader = targets[0];
    if (leader && leader.progress >= 3) {
      return { shouldCast: true, targetPieceId: null };
    }
    return { shouldCast: false };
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
      score += 1000 + (move.kickTarget.progress || 0) * 4;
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
