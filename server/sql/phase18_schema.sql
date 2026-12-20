-- Phase 18: Vũ Trụ Giới — Thám Hiểm Hố Đen & Cướp Tài Nguyên (Roguelike Extraction)
-- Chạy file này trong Supabase SQL Editor sau các schema Phase 7–17

CREATE TABLE IF NOT EXISTS public.vutru_profiles (
  player_id uuid PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  selected_ship text NOT NULL DEFAULT 'scout_nebula',
  unlocked_ships jsonb NOT NULL DEFAULT '["scout_nebula"]'::jsonb,
  ship_upgrades jsonb NOT NULL DEFAULT '{"hull":1,"cannon":1,"thruster":1,"scanner":1}'::jsonb,
  active_run jsonb,
  max_depth int NOT NULL DEFAULT 0,
  total_extracted bigint NOT NULL DEFAULT 0,
  pvp_raids_won int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vutru_profiles_total_extracted
  ON public.vutru_profiles (total_extracted DESC);

CREATE INDEX IF NOT EXISTS idx_vutru_profiles_max_depth
  ON public.vutru_profiles (max_depth DESC);

-- Bật Row Level Security (RLS)
ALTER TABLE public.vutru_profiles ENABLE ROW LEVEL SECURITY;

-- Cấp toàn quyền cho service_role để Backend Server truy cập không bị chặn
GRANT ALL ON TABLE public.vutru_profiles TO service_role;
