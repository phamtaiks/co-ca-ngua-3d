-- =====================================================================
-- CỜ CÁ NGỰA 3D: TỨ GIỚI ĐẠI CHIẾN — PHASE 7 DATABASE SCHEMA (SUPABASE)
-- Chạy toàn bộ file này trong Supabase Dashboard -> SQL Editor -> Run
-- =====================================================================

-- 1. Bảng hồ sơ người chơi (tài khoản, cấp độ, EXP, điểm kỹ năng, background)
CREATE TABLE IF NOT EXISTS public.players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  level int NOT NULL DEFAULT 1,
  exp int NOT NULL DEFAULT 0,
  skill_points int NOT NULL DEFAULT 0,
  wins int NOT NULL DEFAULT 0,
  matches int NOT NULL DEFAULT 0,
  selected_bg text NOT NULL DEFAULT 'default_four_realms',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_players_username ON public.players (username);

-- 2. Bảng kỹ năng nâng cấp theo phe (nền tảng cho Giai đoạn 8)
CREATE TABLE IF NOT EXISTS public.player_skills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  faction text NOT NULL,
  skill_slot int NOT NULL DEFAULT 1,
  skill_level int NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, faction, skill_slot)
);

CREATE INDEX IF NOT EXISTS idx_player_skills_player_id ON public.player_skills (player_id);

-- 3. Bật Row Level Security (Server dùng SUPABASE_SERVICE_KEY sẽ bypass RLS an toàn)
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_skills ENABLE ROW LEVEL SECURITY;
