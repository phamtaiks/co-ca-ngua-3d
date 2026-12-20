-- Phase 17: Sử Thi Giới — Hợp Lực Săn World Boss Ma Vương Dung Nham (Co-op Raid)
-- Chạy file này trong Supabase SQL Editor sau các schema Phase 7–16

CREATE TABLE IF NOT EXISTS public.suthi_profiles (
  player_id uuid PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  selected_class text NOT NULL DEFAULT 'cavalry',
  weapon_level int NOT NULL DEFAULT 1,
  armor_level int NOT NULL DEFAULT 1,
  siege_level int NOT NULL DEFAULT 1,
  total_boss_damage bigint NOT NULL DEFAULT 0,
  boss_kills int NOT NULL DEFAULT 0,
  claimed_milestones jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.suthi_world_boss (
  id int PRIMARY KEY DEFAULT 1,
  boss_name text NOT NULL DEFAULT 'Ma Vương Dung Nham',
  boss_level int NOT NULL DEFAULT 1,
  max_hp bigint NOT NULL DEFAULT 120000,
  current_hp bigint NOT NULL DEFAULT 120000,
  max_armor int NOT NULL DEFAULT 100,
  current_armor int NOT NULL DEFAULT 100,
  status text NOT NULL DEFAULT 'active',
  respawn_at timestamptz,
  damage_log jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_suthi_profiles_total_damage
  ON public.suthi_profiles (total_boss_damage DESC);

-- Seed World Boss mặc định (id = 1)
INSERT INTO public.suthi_world_boss (
  id, boss_name, boss_level, max_hp, current_hp, max_armor, current_armor, status, damage_log
)
VALUES (
  1, 'Ma Vương Dung Nham', 1, 120000, 120000, 100, 100, 'active', '{}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

-- Bật Row Level Security (RLS)
ALTER TABLE public.suthi_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suthi_world_boss ENABLE ROW LEVEL SECURITY;

-- Cấp toàn quyền cho service_role để Backend Server truy cập không bị chặn
GRANT ALL ON TABLE public.suthi_profiles TO service_role;
GRANT ALL ON TABLE public.suthi_world_boss TO service_role;
