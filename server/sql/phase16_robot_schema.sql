-- ============================================================================
-- PHASE 16: ROBOT GIỚI — CÔNG NGHỆ, XƯỞNG MECHA & CHIẾN TRANH THẾ GIỚI
-- Chạy toàn bộ file này trong Supabase -> SQL Editor
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.robot_profiles (
  player_id UUID PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  tech_levels JSONB NOT NULL DEFAULT '{"armor_titan":1,"laser_plasma":1,"drone_swarm":1,"emp_missile":1,"quantum_reactor":1}'::jsonb,
  mecha_bay JSONB NOT NULL DEFAULT '[]'::jsonb,
  war_score INT NOT NULL DEFAULT 0,
  total_battles INT NOT NULL DEFAULT 0,
  total_wins INT NOT NULL DEFAULT 0,
  last_income_claim_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.robot_territories (
  territory_id TEXT PRIMARY KEY,
  owner_player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  owner_name TEXT NOT NULL DEFAULT 'Quân Đồn Trú AI',
  defense_power INT NOT NULL DEFAULT 1000,
  garrison_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  shield_until TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_robot_profiles_war_score
  ON public.robot_profiles(war_score DESC);

ALTER TABLE public.robot_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.robot_territories ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.robot_profiles TO service_role;
GRANT ALL ON TABLE public.robot_territories TO service_role;
