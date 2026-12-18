/**
 * Hệ thống 6 Bậc Đấu Hạng (Ranked) & Thưởng Vàng / Điểm Rank
 */

export const RANK_TIERS = [
  {
    id: 'bronze',
    name: 'Đồng',
    icon: '🥉',
    minPoints: 0,
    maxPoints: 199,
    colorHex: '#cd7f32',
    glowHex: 'rgba(205, 127, 50, 0.45)',
    cssClass: 'rank-bronze',
  },
  {
    id: 'silver',
    name: 'Bạc',
    icon: '🥈',
    minPoints: 200,
    maxPoints: 499,
    colorHex: '#cbd5e1',
    glowHex: 'rgba(203, 213, 225, 0.5)',
    cssClass: 'rank-silver',
  },
  {
    id: 'gold',
    name: 'Vàng',
    icon: '🥇',
    minPoints: 500,
    maxPoints: 899,
    colorHex: '#facc15',
    glowHex: 'rgba(250, 204, 21, 0.55)',
    cssClass: 'rank-gold',
  },
  {
    id: 'platinum',
    name: 'Bạch Kim',
    icon: '💠',
    minPoints: 900,
    maxPoints: 1399,
    colorHex: '#38bdf8',
    glowHex: 'rgba(56, 189, 248, 0.58)',
    cssClass: 'rank-platinum',
  },
  {
    id: 'diamond',
    name: 'Kim Cương',
    icon: '💎',
    minPoints: 1400,
    maxPoints: 1999,
    colorHex: '#c084fc',
    glowHex: 'rgba(192, 132, 252, 0.65)',
    cssClass: 'rank-diamond',
  },
  {
    id: 'supreme',
    name: 'Chí Tôn',
    icon: '👑',
    minPoints: 2000,
    maxPoints: Infinity,
    colorHex: '#f472b6',
    glowHex: 'rgba(244, 114, 182, 0.72)',
    cssClass: 'rank-supreme',
  },
];

export function getRankTier(points = 0) {
  const rp = Math.max(0, Number(points) || 0);
  let matched = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (rp >= tier.minPoints) {
      matched = tier;
    }
  }
  return matched;
}

export const MATCH_GOLD_BY_RANK = {
  1: 60,
  2: 40,
  3: 25,
  4: 15,
};

export const MATCH_GOLD_PER_KICK = 5;

export const RANKED_POINTS_BY_PLACEMENT = {
  1: 30,
  2: 15,
  3: -10,
  4: -20,
};

export function calculateMatchGold({ placement = 4, kicksCount = 0 }) {
  const rank = Math.min(4, Math.max(1, Number(placement) || 4));
  const baseGold = MATCH_GOLD_BY_RANK[rank] ?? 15;
  const kickGold = Math.max(0, Number(kicksCount) || 0) * MATCH_GOLD_PER_KICK;
  return {
    baseGold,
    kickGold,
    totalGold: baseGold + kickGold,
  };
}

export function calculateRankedDelta({ placement = 4, currentRankPoints = 0, isRanked = false }) {
  const prevPoints = Math.max(0, Number(currentRankPoints) || 0);
  if (!isRanked) {
    return {
      delta: 0,
      prevPoints,
      newPoints: prevPoints,
      prevTier: getRankTier(prevPoints),
      newTier: getRankTier(prevPoints),
    };
  }
  const rank = Math.min(4, Math.max(1, Number(placement) || 4));
  const rawDelta = RANKED_POINTS_BY_PLACEMENT[rank] ?? -20;
  const newPoints = Math.max(0, prevPoints + rawDelta);
  const actualDelta = newPoints - prevPoints;
  return {
    delta: actualDelta,
    prevPoints,
    newPoints,
    prevTier: getRankTier(prevPoints),
    newTier: getRankTier(newPoints),
  };
}
