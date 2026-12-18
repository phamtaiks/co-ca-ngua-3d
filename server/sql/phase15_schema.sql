-- =====================================================================
-- PHASE 15: XÚC XẮC ANIME THUÊ THEO NGÀY (750đ - 1.500đ/ngày, 60-75% ĐÔI,
-- +10-20% TIỀN THẮNG) & VOICE CHAT / VOICE NOTE
-- Chạy file này trong Supabase SQL Editor.
-- =====================================================================

ALTER TABLE public.player_inventory
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_player_inventory_expires
  ON public.player_inventory(player_id, expires_at);

-- Đảm bảo quyền service_role
GRANT ALL ON TABLE public.player_inventory TO service_role;
