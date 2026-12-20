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


-- ============================================================================
-- PHASE 15B: TU TIÊN GIỚI — THẺ BÀI ĐẤU TƯỚNG 3v3 (TIỀN ĐỀ MOBA)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tutien_heroes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  hero_id TEXT NOT NULL,
  level INT NOT NULL DEFAULT 1,
  stars INT NOT NULL DEFAULT 1,
  shards INT NOT NULL DEFAULT 0,
  skill_level INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(player_id, hero_id)
);

CREATE TABLE IF NOT EXISTS public.tutien_progress (
  player_id UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  team_slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  tower_floor INT NOT NULL DEFAULT 1,
  arena_points INT NOT NULL DEFAULT 1000,
  total_wins INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tutien_progress_tower
  ON public.tutien_progress(tower_floor DESC);

CREATE INDEX IF NOT EXISTS idx_tutien_progress_arena
  ON public.tutien_progress(arena_points DESC);

ALTER TABLE public.tutien_heroes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutien_progress ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.tutien_heroes TO service_role;
GRANT ALL ON TABLE public.tutien_progress TO service_role;
