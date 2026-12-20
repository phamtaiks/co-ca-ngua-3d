-- ============================================================================
-- PHASE 14 MULTIVERSE: BẢNG HỒ SƠ ĐA VŨ TRỤ & LỖ GIUN THỜI KHÔNG
-- Chạy trong Supabase -> SQL Editor
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.multiverse_profiles (
  player_id UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  time_shards INT NOT NULL DEFAULT 5,
  spirit_stones INT NOT NULL DEFAULT 0,
  energy_cores INT NOT NULL DEFAULT 0,
  lava_souls INT NOT NULL DEFAULT 0,
  void_crystals INT NOT NULL DEFAULT 0,
  active_buff_faction TEXT,
  active_buff_expires_at TIMESTAMPTZ,
  personal_wormhole_realm TEXT,
  personal_wormhole_until TIMESTAMPTZ,
  last_harvest_map JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.multiverse_profiles ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.multiverse_profiles TO service_role;
