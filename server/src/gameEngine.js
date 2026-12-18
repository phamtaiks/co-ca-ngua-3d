import crypto from 'node:crypto';
import {
  FACTION_TRACK_CONFIG,
  HOME_STEPS,
  PIECES_PER_FACTION,
  TRACK_LENGTH,
} from '../../shared/boardLayout.js';

export function rollDicePair({ doubleChance = 0 } = {}) {
  const clampedChance = Math.max(0, Math.min(0.95, Number(doubleChance) || 0));
  let d1;
  let d2;

  if (clampedChance > 0) {
    const rollProb = crypto.randomInt(0, 10000) / 10000;
    if (rollProb < clampedChance) {
      d1 = crypto.randomInt(1, 7);
      d2 = d1;
    } else {
      d1 = crypto.randomInt(1, 7);
      const offset = crypto.randomInt(1, 6);
      d2 = ((d1 - 1 + offset) % 6) + 1;
    }
  } else {
    d1 = crypto.randomInt(1, 7);
    d2 = crypto.randomInt(1, 7);
  }

  const total = d1 + d2;
  const isDouble = d1 === d2;
  const isOneSix = (d1 === 1 && d2 === 6) || (d1 === 6 && d2 === 1);
  const canSpawn = isDouble || isOneSix;

  return {
    dice: [d1, d2],
    total,
    isDouble,
    isOneSix,
    canSpawn,
    bonusTurn: canSpawn,
    boostedDouble: clampedChance > 0 && isDouble,
  };
}

export function createInitialGameState(players) {
  const pieces = [];
  for (const player of players) {
    for (let i = 0; i < PIECES_PER_FACTION; i++) {
      pieces.push({
        id: `${player.factionId}_${i}`,
        factionId: player.factionId,
        pieceIndex: i,
        state: 'stable', // 'stable' | 'track' | 'home'
        progress: -1, // 0..55 trên đường vòng ngoài
        trackIndex: null, // 0..55 tọa độ tuyệt đối
        homeStep: 0, // 1..6 bậc thang về đích
        lockedTurns: 0, // Bị khóa chân bởi Vạn Kiếm Quy Tông
        counterShield: null, // Khiên phản đòn từ Bát Quái Hộ Thể
      });
    }
  }

  return {
    pieces,
    winnerFactionId: null,
  };
}

function getPieceAtTrackIndex(pieces, trackIndex) {
  return pieces.find((p) => p.state === 'track' && p.trackIndex === trackIndex) || null;
}

function getOwnPieceAtHomeStep(pieces, factionId, step) {
  return (
    pieces.find(
      (p) => p.factionId === factionId && p.state === 'home' && p.homeStep === step
    ) || null
  );
}

function isTrackPathBlocked(pieces, startIndex, fromProgress, steps) {
  for (let s = 1; s < steps; s++) {
    const midIndex = (startIndex + fromProgress + s) % TRACK_LENGTH;
    if (getPieceAtTrackIndex(pieces, midIndex)) {
      return true;
    }
  }
  return false;
}

function isHomePathBlocked(pieces, factionId, fromStep, toStep) {
  for (let step = fromStep + 1; step <= toStep; step++) {
    if (getOwnPieceAtHomeStep(pieces, factionId, step)) {
      return true;
    }
  }
  return false;
}

/**
 * Tính danh sách toàn bộ nước đi hợp lệ của 1 phe dựa trên kết quả 2 viên xúc xắc
 * và các hiệu ứng sự kiện toàn bản đồ (tùy chọn).
 */
export function computeValidMoves(gameState, factionId, roll, options = {}) {
  const cfg = FACTION_TRACK_CONFIG[factionId];
  if (!cfg) return [];

  const moveBonusSteps = options.moveBonusSteps || 0;
  const shieldActive = Boolean(options.shieldActive);

  const [d1, d2] = roll.dice;
  const total = roll.total;
  const trackSteps = total + moveBonusSteps;
  const highDie = Math.max(d1, d2);
  const lowDie = Math.min(d1, d2);

  const pieces = gameState.pieces;
  const myPieces = pieces.filter((p) => p.factionId === factionId);
  const validMoves = [];

  for (const piece of myPieces) {
    // Quân đang bị khóa chân (Vạn Kiếm Quy Tông) không thể di chuyển lượt này
    if ((piece.lockedTurns || 0) > 0) {
      continue;
    }

    // 1. Ra chuồng (khi đổ đôi hoặc cặp 1-6)
    if (piece.state === 'stable') {
      if (!roll.canSpawn) continue;

      const occupant = getPieceAtTrackIndex(pieces, cfg.startIndex);
      if (occupant && occupant.factionId === factionId) {
        continue;
      }
      if (occupant && occupant.factionId !== factionId && shieldActive) {
        continue; // Hộ Thuẫn Thánh Điện: không thể đá quân địch
      }

      validMoves.push({
        pieceId: piece.id,
        pieceIndex: piece.pieceIndex,
        factionId,
        type: 'spawn',
        from: { state: 'stable', slotIndex: piece.pieceIndex },
        to: { state: 'track', trackIndex: cfg.startIndex, progress: 0 },
        path: [{ type: 'track', index: cfg.startIndex }],
        kickTarget: occupant
          ? {
              pieceId: occupant.id,
              factionId: occupant.factionId,
              pieceIndex: occupant.pieceIndex,
              trackIndex: occupant.trackIndex,
              progress: occupant.progress,
            }
          : null,
        description: occupant
          ? `Xuất quân #${piece.pieceIndex + 1} và ĐÁ quân địch tại ô xuất phát!`
          : `Xuất quân #${piece.pieceIndex + 1} ra ô xuất phát`,
      });
      continue;
    }

    // 2. Di chuyển trên đường vòng ngoài 56 ô
    if (piece.state === 'track') {
      const targetProgress = piece.progress + trackSteps;

      // 2a. Vẫn nằm trên đường vòng ngoài (0..55)
      if (targetProgress <= TRACK_LENGTH - 1) {
        if (isTrackPathBlocked(pieces, cfg.startIndex, piece.progress, trackSteps)) {
          continue; // Không được nhảy qua đầu quân khác
        }

        const destIndex = (cfg.startIndex + targetProgress) % TRACK_LENGTH;
        const occupant = getPieceAtTrackIndex(pieces, destIndex);
        if (occupant && occupant.factionId === factionId) {
          continue;
        }
        if (occupant && occupant.factionId !== factionId && shieldActive) {
          continue; // Hộ Thuẫn Thánh Điện bảo vệ địch khỏi bị đá
        }

        const path = [];
        for (let s = 1; s <= trackSteps; s++) {
          path.push({
            type: 'track',
            index: (cfg.startIndex + piece.progress + s) % TRACK_LENGTH,
          });
        }

        const bonusTag = moveBonusSteps > 0 ? ` (+${moveBonusSteps} gió)` : '';
        validMoves.push({
          pieceId: piece.id,
          pieceIndex: piece.pieceIndex,
          factionId,
          type: 'move',
          from: {
            state: 'track',
            trackIndex: piece.trackIndex,
            progress: piece.progress,
          },
          to: {
            state: 'track',
            trackIndex: destIndex,
            progress: targetProgress,
          },
          path,
          kickTarget: occupant
            ? {
                pieceId: occupant.id,
                factionId: occupant.factionId,
                pieceIndex: occupant.pieceIndex,
                trackIndex: occupant.trackIndex,
                progress: occupant.progress,
              }
            : null,
          description: occupant
            ? `Quân #${piece.pieceIndex + 1} tiến ${trackSteps} bước${bonusTag} và ĐÁ quân địch!`
            : `Quân #${piece.pieceIndex + 1} tiến ${trackSteps} bước${bonusTag}`,
        });
        continue;
      }

      // 2b. Rẽ vào chuồng đích (bậc 1 -> 6)
      const stepsToEntry = TRACK_LENGTH - 1 - piece.progress;
      let outerBlocked = false;
      for (let s = 1; s <= stepsToEntry; s++) {
        const midIndex = (cfg.startIndex + piece.progress + s) % TRACK_LENGTH;
        if (getPieceAtTrackIndex(pieces, midIndex)) {
          outerBlocked = true;
          break;
        }
      }
      if (outerBlocked) continue;

      const candidateSteps = [];
      const exactHomeStep = targetProgress - (TRACK_LENGTH - 1);
      if (exactHomeStep >= 1 && exactHomeStep <= HOME_STEPS) {
        candidateSteps.push(exactHomeStep);
      } else if (piece.progress === TRACK_LENGTH - 1) {
        candidateSteps.push(highDie);
        if (lowDie !== highDie) candidateSteps.push(lowDie);
      }

      let chosenHomeStep = null;
      for (const step of candidateSteps) {
        if (step >= 1 && step <= HOME_STEPS && !isHomePathBlocked(pieces, factionId, 0, step)) {
          chosenHomeStep = step;
          break;
        }
      }

      if (chosenHomeStep !== null) {
        const path = [];
        for (let s = 1; s <= stepsToEntry; s++) {
          path.push({
            type: 'track',
            index: (cfg.startIndex + piece.progress + s) % TRACK_LENGTH,
          });
        }
        for (let step = 1; step <= chosenHomeStep; step++) {
          path.push({ type: 'home', step });
        }

        validMoves.push({
          pieceId: piece.id,
          pieceIndex: piece.pieceIndex,
          factionId,
          type: 'enter_home',
          from: {
            state: 'track',
            trackIndex: piece.trackIndex,
            progress: piece.progress,
          },
          to: {
            state: 'home',
            homeStep: chosenHomeStep,
          },
          path,
          kickTarget: null,
          description: `Quân #${piece.pieceIndex + 1} vào chuồng đích bậc ${chosenHomeStep}!`,
        });
      }
      continue;
    }

    // 3. Leo bậc cao hơn trong chuồng đích (bậc 1 -> 6)
    if (piece.state === 'home' && piece.homeStep < HOME_STEPS) {
      const candidates = [total, highDie, lowDie];
      const tried = new Set();
      let chosenTargetStep = null;

      for (const inc of candidates) {
        if (tried.has(inc)) continue;
        tried.add(inc);
        const nextStep = piece.homeStep + inc;
        if (
          nextStep <= HOME_STEPS &&
          !isHomePathBlocked(pieces, factionId, piece.homeStep, nextStep)
        ) {
          chosenTargetStep = nextStep;
          break;
        }
      }

      if (chosenTargetStep !== null) {
        const path = [];
        for (let step = piece.homeStep + 1; step <= chosenTargetStep; step++) {
          path.push({ type: 'home', step });
        }

        validMoves.push({
          pieceId: piece.id,
          pieceIndex: piece.pieceIndex,
          factionId,
          type: 'climb_home',
          from: { state: 'home', homeStep: piece.homeStep },
          to: { state: 'home', homeStep: chosenTargetStep },
          path,
          kickTarget: null,
          description: `Quân #${piece.pieceIndex + 1} leo lên bậc ${chosenTargetStep}`,
        });
      }
    }
  }

  return validMoves;
}

/**
 * Thực thi nước đi đã xác thực trên server, xử lý đá ngựa và kiểm tra thắng trận.
 */
export function applyMove(gameState, move) {
  const piece = gameState.pieces.find((p) => p.id === move.pieceId);
  if (!piece) {
    throw new Error('Không tìm thấy quân cờ.');
  }

  let kicked = null;
  let countered = null;

  if (move.kickTarget) {
    const victim = gameState.pieces.find((p) => p.id === move.kickTarget.pieceId);
    if (victim) {
      // Kiểm tra Khiên Phản Đòn (Bát Quái Hộ Thể): chặn đá & hất lùi kẻ lao vào!
      if (victim.counterShield && victim.counterShield.turnsLeft > 0) {
        const impactTrack = victim.trackIndex;
        const pushSteps = victim.counterShield.counterPush || 1;
        const cfg = FACTION_TRACK_CONFIG[piece.factionId];
        const baseProgress = move.to.state === 'track' ? move.to.progress : 0;

        let finalProgress = null;
        let finalTrack = null;
        for (let delta = pushSteps; delta >= 1; delta--) {
          const candProg = baseProgress - delta;
          if (candProg < 0) continue;
          const candTrack = (cfg.startIndex + candProg) % TRACK_LENGTH;
          const occ = gameState.pieces.find(
            (p) => p.state === 'track' && p.trackIndex === candTrack && p.id !== piece.id
          );
          if (!occ) {
            finalProgress = candProg;
            finalTrack = candTrack;
            break;
          }
        }

        if (finalTrack === null) {
          // Nếu đang xuất quân tại ô 0 bị Bát Quái phản đòn hoặc phía sau kín quân -> đẩy ngược về vị trí cũ / chuồng
          if (move.from?.state === 'track') {
            finalProgress = move.from.progress;
            finalTrack = move.from.trackIndex;
            piece.state = 'track';
            piece.progress = finalProgress;
            piece.trackIndex = finalTrack;
            piece.homeStep = 0;
          } else {
            piece.state = 'stable';
            piece.progress = -1;
            piece.trackIndex = null;
            piece.homeStep = 0;
          }
        } else {
          piece.state = 'track';
          piece.progress = finalProgress;
          piece.trackIndex = finalTrack;
          piece.homeStep = 0;
        }

        countered = {
          defenderPieceId: victim.id,
          defenderFactionId: victim.factionId,
          attackerPieceId: piece.id,
          attackerFactionId: piece.factionId,
          impactTrackIndex: impactTrack,
          attackerToTrackIndex: piece.trackIndex,
          pushedSteps:
            finalProgress !== null ? Math.max(0, baseProgress - finalProgress) : pushSteps,
        };

        return {
          movedPiece: { ...piece },
          kicked: null,
          countered,
          winnerFactionId: gameState.winnerFactionId,
        };
      }

      kicked = {
        attackerPieceId: piece.id,
        attackerFactionId: piece.factionId,
        victimPieceId: victim.id,
        victimFactionId: victim.factionId,
        victimPieceIndex: victim.pieceIndex,
        atTrackIndex: victim.trackIndex,
        returnSlotIndex: victim.pieceIndex,
      };
      victim.state = 'stable';
      victim.progress = -1;
      victim.trackIndex = null;
      victim.homeStep = 0;
      victim.lockedTurns = 0;
      victim.counterShield = null;
    }
  }

  if (move.to.state === 'track') {
    piece.state = 'track';
    piece.trackIndex = move.to.trackIndex;
    piece.progress = move.to.progress;
    piece.homeStep = 0;
  } else if (move.to.state === 'home') {
    piece.state = 'home';
    piece.trackIndex = null;
    piece.progress = TRACK_LENGTH - 1 + move.to.homeStep;
    piece.homeStep = move.to.homeStep;
    piece.counterShield = null;
  }

  const myPieces = gameState.pieces.filter((p) => p.factionId === piece.factionId);
  const allInHome =
    myPieces.length === PIECES_PER_FACTION && myPieces.every((p) => p.state === 'home');

  if (allInHome) {
    gameState.winnerFactionId = piece.factionId;
  }

  return {
    movedPiece: { ...piece },
    kicked,
    countered,
    winnerFactionId: gameState.winnerFactionId,
  };
}

/**
 * Giảm 1 lượt khóa chân & khiên phản đòn của toàn bộ quân thuộc phe vừa kết thúc lượt.
 */
export function decayFactionLocks(gameState, factionId) {
  if (!gameState) return;
  for (const p of gameState.pieces) {
    if (p.factionId === factionId) {
      if ((p.lockedTurns || 0) > 0) {
        p.lockedTurns = Math.max(0, p.lockedTurns - 1);
      }
      if (p.counterShield && p.counterShield.turnsLeft > 0) {
        p.counterShield.turnsLeft -= 1;
        if (p.counterShield.turnsLeft <= 0) {
          p.counterShield = null;
        }
      }
    }
  }
}

/**
 * Xếp hạng 1..N toàn bộ người chơi khi ván đấu kết thúc để tính thưởng Vàng & Điểm Rank.
 */
export function computeMatchStandings(gameState, players, winnerFactionId) {
  const pieces = gameState?.pieces || [];
  const scored = players.map((p) => {
    const mine = pieces.filter((pc) => pc.factionId === p.factionId);
    let homeCount = 0;
    let progressScore = 0;
    for (const pc of mine) {
      if (pc.state === 'home') {
        homeCount += 1;
        progressScore += 70 + (pc.homeStep || 1) * 5;
      } else if (pc.state === 'track') {
        progressScore += 10 + (pc.progress || 0);
      }
    }
    return {
      player: p,
      isWinner: p.factionId === winnerFactionId,
      homeCount,
      progressScore,
      kicksCount: p.kicksCount || 0,
    };
  });

  scored.sort((a, b) => {
    if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
    if (b.homeCount !== a.homeCount) return b.homeCount - a.homeCount;
    if (b.progressScore !== a.progressScore) return b.progressScore - a.progressScore;
    return b.kicksCount - a.kicksCount;
  });

  return scored.map((entry, idx) => ({
    placement: idx + 1,
    playerId: entry.player.id,
    accountId: entry.player.playerId || null,
    name: entry.player.name,
    factionId: entry.player.factionId,
    isBot: Boolean(entry.player.isBot),
    isWinner: entry.isWinner,
    homeCount: entry.homeCount,
    kicksCount: entry.kicksCount,
  }));
}
