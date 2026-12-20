-- ============================================================================
-- PHASE 15: TU TIÊN GIỚI — THẺ BÀI ĐẤU TƯỚNG 3v3
-- Chạy toàn bộ file này trong Supabase -> SQL Editor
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
