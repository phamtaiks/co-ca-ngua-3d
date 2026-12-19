/**
 * Cấu hình tập trung cho Hệ thống Điểm Thưởng VNĐ (đ),
 * Giữ Chuỗi 7 Ngày, Link Ref 30 Phút, 10 Lượt Chơi/Ngày (5 Free + 5 QC),
 * Đổi Thưởng 100k/200k/300k & Phản Hồi.
 */

export const REWARD_RULES = {
  // Giữ chuỗi theo ngày 1-6: 500đ/bạn, tối đa 6 bạn = 3.000đ/ngày; Ngày 7: 2.000đ
  STREAK_PER_FRIEND_VND: 500,
  STREAK_MAX_FRIENDS: 6,
  STREAK_DAY1_6_MAX_VND: 3000,
  STREAK_DAY7_VND: 2000,

  // Link Ref mời bạn: chơi liên tiếp 30 phút -> nhận 1.000đ, tối đa 15 bạn = 15.000đ
  REFERRAL_REQUIRED_SECONDS: 30 * 60, // 1800 giây = 30 phút liên tiếp
  REFERRAL_REWARD_VND: 1000,
  REFERRAL_MAX_FRIENDS: 15,
  REFERRAL_MAX_TOTAL_VND: 15000,

  // Cược thắng/thua & giới hạn lượt chơi mỗi ngày (GMT+7)
  MATCH_WIN_STAKE_VND: 500,
  DAILY_FREE_MATCHES: 5,
  DAILY_AD_MATCHES_MAX: 5,
  DAILY_TOTAL_MATCHES_MAX: 10,

  // Đổi thưởng min 200k (200k / 300k / 400k — đã bỏ mốc 100k)
  MIN_REDEEM_VND: 200000,
  REDEEM_TIERS: [200000, 300000, 400000],

  // Đấu Hạng mùa 2 tuần (14 ngày): Top 1 = 15k, Top 2 = 10k, Top 3 = 5k
  RANKED_SEASON_DAYS: 14,
  RANKED_SEASON_PRIZES: {
    1: 15000,
    2: 10000,
    3: 5000,
  },

  // Giải đấu Loại Trực Tiếp 3 ngày / lần: 8 người thật (2 Bán Kết -> 1 Chung Kết), Quán Quân +5.000đ
  TOURNAMENT_CYCLE_DAYS: 3,
  TOURNAMENT_PRIZE_VND: 5000,
  TOURNAMENT_MAX_PLAYERS: 8,

  // Ngưỡng chống clone / gian lận
  MAX_ACCOUNTS_PER_DEVICE: 5,
  FLAG_CLONE_DEVICE_THRESHOLD: 3,
  FLAG_CLONE_IP_24H_THRESHOLD: 4,
  MIN_TRUST_SCORE_TO_REDEEM: 50,
};

export const REDEMPTION_METHODS = [
  {
    id: 'card',
    label: '📱 Thẻ Cào Điện Thoại / Game',
    providers: ['Viettel', 'Mobifone', 'Vinaphone', 'Zing', 'Garena'],
  },
  {
    id: 'bank',
    label: '🏦 Chuyển Khoản Ngân Hàng (CK)',
    providers: [
      'Vietcombank',
      'MB Bank',
      'Techcombank',
      'BIDV',
      'VietinBank',
      'ACB',
      'TPBank',
      'VPBank',
      'Agribank',
      'MoMo / ZaloPay',
    ],
  },
];

export const FEEDBACK_CATEGORIES = [
  { id: 'bug', label: '🐛 Báo lỗi game / kẹt lượt' },
  { id: 'suggestion', label: '💡 Góp ý tính năng mới' },
  { id: 'cheat_report', label: '🛡️ Tố cáo gian lận / Clone' },
  { id: 'redemption', label: '💳 Hỗ trợ đổi thưởng / Ref' },
];

export function formatVnd(amount = 0) {
  const num = Math.round(Number(amount) || 0);
  return `${num.toLocaleString('vi-VN')}đ`;
}
