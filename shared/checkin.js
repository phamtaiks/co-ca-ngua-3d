/**
 * Cấu hình Điểm Danh 7 Ngày (Daily Check-in, tính theo múi giờ GMT+7)
 */

export const CHECKIN_REWARDS = [
  {
    day: 1,
    title: 'Ngày 1',
    icon: '💰',
    gold: 40,
    exp: 30,
    skillPoints: 0,
    streakFreezes: 0,
    highlight: false,
  },
  {
    day: 2,
    title: 'Ngày 2',
    icon: '✨',
    gold: 60,
    exp: 40,
    skillPoints: 0,
    streakFreezes: 0,
    highlight: false,
  },
  {
    day: 3,
    title: 'Ngày 3',
    icon: '⚡',
    gold: 80,
    exp: 50,
    skillPoints: 1,
    streakFreezes: 0,
    highlight: false,
  },
  {
    day: 4,
    title: 'Ngày 4',
    icon: '💰',
    gold: 100,
    exp: 60,
    skillPoints: 0,
    streakFreezes: 0,
    highlight: false,
  },
  {
    day: 5,
    title: 'Ngày 5',
    icon: '⚡',
    gold: 120,
    exp: 80,
    skillPoints: 1,
    streakFreezes: 0,
    highlight: false,
  },
  {
    day: 6,
    title: 'Ngày 6',
    icon: '🏆',
    gold: 150,
    exp: 100,
    skillPoints: 0,
    streakFreezes: 0,
    highlight: false,
  },
  {
    day: 7,
    title: 'Ngày 7 • ĐẠI QUÀ',
    icon: '👑',
    gold: 300,
    exp: 200,
    skillPoints: 3,
    streakFreezes: 1,
    highlight: true,
  },
];

export function getCheckinRewardForDay(day) {
  const d = Math.max(1, Math.min(7, Number(day) || 1));
  return CHECKIN_REWARDS[d - 1];
}

export function getGmt7TodayStr(nowMs = Date.now()) {
  return new Date(nowMs + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * Tính trạng thái điểm danh hiện tại (xoay vòng 1 -> 7, mỗi ngày GMT+7 nhận 1 lần).
 */
export function computeCheckinStatus(row = null, todayStr = getGmt7TodayStr()) {
  const rawDay = Math.max(0, Number(row?.current_day) || 0);
  const lastDate = row?.last_checkin_date ? String(row.last_checkin_date).slice(0, 10) : null;
  const totalCheckins = Math.max(0, Number(row?.total_checkins) || 0);

  const claimedToday = lastDate === todayStr;
  const canClaimToday = !claimedToday;

  // Nếu đã nhận đủ ngày 7 từ hôm trước -> hôm nay xoay vòng về Ngày 1
  const effectiveCycleDay = claimedToday
    ? rawDay
    : rawDay >= 7
      ? 0
      : rawDay;
  const nextClaimDay = claimedToday ? Math.min(7, rawDay) : effectiveCycleDay + 1;

  return {
    currentDay: effectiveCycleDay,
    nextClaimDay,
    claimedToday,
    canClaimToday,
    lastCheckinDate: lastDate,
    totalCheckins,
    todayGmt7: todayStr,
    days: CHECKIN_REWARDS.map((r) => {
      const isClaimed = r.day <= effectiveCycleDay;
      const isTodayTarget = canClaimToday && r.day === nextClaimDay;
      return {
        ...r,
        isClaimed,
        isTodayTarget,
      };
    }),
  };
}
