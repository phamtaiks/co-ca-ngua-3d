import { TRACK_LENGTH } from '../../shared/boardLayout.js';

/**
 * Đếm xem có quân địch nào đứng phía sau trong tầm nguy hiểm (1..9 ô) hay không.
 */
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

    // 1. Ưu tiên cao nhất: Đá ngựa địch (ưu tiên đá quân địch đã đi xa)
    if (move.kickTarget) {
      score += 1000 + (move.kickTarget.progress || 0) * 4;
    }

    // 2. Vào chuồng đích
    if (move.type === 'enter_home') {
      score += 750 + (move.to.homeStep || 1) * 20;
    }

    // 3. Ra quân khỏi chuồng
    if (move.type === 'spawn') {
      score += 560 + (activeOnTrackCount < 2 ? 90 : 0);
    }

    // 4. Leo bậc trong chuồng để nhường bậc thấp cho quân sau
    if (move.type === 'climb_home') {
      score += 380 + (move.to.homeStep || 1) * 18;
    }

    // 5. Chạy quân dẫn đầu trên vòng ngoài
    if (move.type === 'move') {
      score += 160 + (move.to.progress || 0) * 4;

      // Thưởng nếu áp sát cửa chuồng
      if (move.to.progress === TRACK_LENGTH - 1) {
        score += 75;
      }

      // Thưởng nếu thoát khỏi vị trí đang bị địch bám đuôi
      if (
        typeof move.from.trackIndex === 'number' &&
        hasEnemyBehind(gameState.pieces, factionId, move.from.trackIndex)
      ) {
        score += 45;
      }

      // Phạt nhẹ nếu đáp ngay trước mặt địch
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
