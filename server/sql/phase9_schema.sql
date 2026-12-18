-- =====================================================================
-- CỜ CÁ NGỰA 3D: TỨ GIỚI ĐẠI CHIẾN — PHASE 9 DATABASE SCHEMA (SUPABASE)
-- Chạy toàn bộ file này trong Supabase Dashboard -> SQL Editor -> Run
-- =====================================================================

-- 1. Bảng tiến độ nhiệm vụ hàng ngày & thành tựu của từng người chơi
CREATE TABLE IF NOT EXISTS public.player_missions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  mission_key text NOT NULL,
  progress int NOT NULL DEFAULT 0,
  target int NOT NULL,
  is_completed boolean NOT NULL DEFAULT false,
  is_claimed boolean NOT NULL DEFAULT false,
  type text NOT NULL CHECK (type IN ('daily', 'achievement')),
  claimed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, mission_key)
);

CREATE INDEX IF NOT EXISTS idx_player_missions_player_id ON public.player_missions (player_id);
CREATE INDEX IF NOT EXISTS idx_player_missions_type ON public.player_missions (player_id, type);

-- 2. Bảng thống kê tích lũy trọn đời phục vụ Thành Tựu
CREATE TABLE IF NOT EXISTS public.player_stats (
  player_id uuid PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  total_kicks int NOT NULL DEFAULT 0,
  total_wins int NOT NULL DEFAULT 0,
  total_matches int NOT NULL DEFAULT 0,
  total_skills_cast int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Hàm tự động làm mới nhiệm vụ hàng ngày khi bước sang ngày mới theo GMT+7 (Asia/Ho_Chi_Minh)
CREATE OR REPLACE FUNCTION public.reset_daily_missions_gmt7(p_player_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_today_vn date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  v_reset_count integer := 0;
BEGIN
  UPDATE public.player_missions
  SET
    progress = 0,
    is_completed = false,
    is_claimed = false,
    claimed_at = NULL,
    updated_at = now()
  WHERE player_id = p_player_id
    AND type = 'daily'
    AND (updated_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date < v_today_vn;

  GET DIAGNOSTICS v_reset_count = ROW_COUNT;
  RETURN v_reset_count;
END;
$$;

-- Trigger tự cập nhật cột updated_at mỗi khi sửa bảng player_missions / player_stats
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_player_missions_updated_at ON public.player_missions;
CREATE TRIGGER trg_player_missions_updated_at
  BEFORE UPDATE ON public.player_missions
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_player_stats_updated_at ON public.player_stats;
CREATE TRIGGER trg_player_stats_updated_at
  BEFORE UPDATE ON public.player_stats
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Bật Row Level Security (Server dùng SUPABASE_SERVICE_KEY sẽ bypass RLS an toàn)
ALTER TABLE public.player_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_stats ENABLE ROW LEVEL SECURITY;
