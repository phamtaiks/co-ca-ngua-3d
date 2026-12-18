-- ============================================================
-- CỜ CÁ NGỰA 3D: TỨ GIỚI ĐẠI CHIẾN — PHASE 12 SCHEMA
-- Lịch sử đấu (match_history) & Điểm danh 7 ngày (daily_checkins)
-- Chạy file này trong Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Bảng lưu lịch sử đấu cho mỗi tài khoản đã đăng nhập
CREATE TABLE IF NOT EXISTS public.match_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid REFERENCES public.players(id) ON DELETE CASCADE NOT NULL,
  room_code text NOT NULL,
  faction text NOT NULL,
  placement int NOT NULL,
  is_ranked boolean NOT NULL DEFAULT false,
  kicks int NOT NULL DEFAULT 0,
  skills_cast int NOT NULL DEFAULT 0,
  exp_gained int NOT NULL DEFAULT 0,
  gold_gained int NOT NULL DEFAULT 0,
  rank_delta int NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

-- 2. Bảng lưu trạng thái điểm danh 7 ngày (GMT+7)
CREATE TABLE IF NOT EXISTS public.daily_checkins (
  player_id uuid REFERENCES public.players(id) ON DELETE CASCADE PRIMARY KEY,
  current_day int NOT NULL DEFAULT 0,
  last_checkin_date date,
  total_checkins int NOT NULL DEFAULT 0,
  updated_at timestamptz DEFAULT now()
);

-- 3. Index tối ưu truy vấn lịch sử đấu mới nhất theo người chơi
CREATE INDEX IF NOT EXISTS idx_match_history_player_created
  ON public.match_history (player_id, created_at DESC);

-- 4. Bật Row Level Security (RLS) & cấp quyền service_role cho Server
ALTER TABLE public.match_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_checkins ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.match_history TO service_role;
GRANT ALL ON TABLE public.daily_checkins TO service_role;
