-- World Boss RPG 2.5D (6 Classes, Gear N/R/SR/SSR, Exclusive Boss Shop & Currencies)
-- Tách biệt hoàn toàn với hệ thống Cờ Cá Ngựa 3D (tiền tệ, túi đồ, trang bị riêng 100%).

CREATE TABLE IF NOT EXISTS public.boss_rpg_profiles (
  player_id uuid PRIMARY KEY REFERENCES public.players(id) ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_boss_rpg_profiles_updated
  ON public.boss_rpg_profiles (updated_at DESC);

ALTER TABLE public.boss_rpg_profiles ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.boss_rpg_profiles TO service_role;
