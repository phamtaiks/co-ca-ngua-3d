-- ============================================================
-- CỜ CÁ NGỰA 3D: TỨ GIỚI ĐẠI CHIẾN — PHASE 11 SCHEMA
-- Sảnh Phòng Công Khai, Đấu Hạng (Ranked), BXH Top 50,
-- Tiền tệ Vàng, Kho Vật Phẩm (Skin Xúc Xắc, Vệt Chạy, Thẻ Bảo Vệ Chuỗi)
-- Chạy file này trong Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Mở rộng bảng players thêm Vàng, Điểm Rank, Trang bị & Thẻ Bảo Vệ Chuỗi
ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS gold int NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS rank_points int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS equipped_dice text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS equipped_trail text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS streak_freezes int NOT NULL DEFAULT 0;

-- 2. Bảng player_inventory: vật phẩm vĩnh viễn đã sở hữu (skin xúc xắc, vệt chạy)
CREATE TABLE IF NOT EXISTS public.player_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid REFERENCES public.players(id) ON DELETE CASCADE NOT NULL,
  item_key text NOT NULL,
  category text NOT NULL,
  acquired_at timestamptz DEFAULT now(),
  UNIQUE(player_id, item_key)
);

-- 3. Index tối ưu tốc độ truy vấn Bảng Xếp Hạng Top 50 & Kho Đồ
CREATE INDEX IF NOT EXISTS idx_players_rank_points_desc
  ON public.players (rank_points DESC, wins DESC);

CREATE INDEX IF NOT EXISTS idx_players_level_desc
  ON public.players (level DESC, exp DESC);

CREATE INDEX IF NOT EXISTS idx_player_inventory_player
  ON public.player_inventory (player_id);

-- 4. Bật Row Level Security (RLS) & cấp quyền service_role cho Server
ALTER TABLE public.player_inventory ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.player_inventory TO service_role;
GRANT ALL ON TABLE public.players TO service_role;
