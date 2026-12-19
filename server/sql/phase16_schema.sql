-- ============================================================================
-- PHASE 16: CÀY RIÊNG 4 GIỚI + THƯỞNG ĐẤU HẠNG 2 TUẦN + GIẢI ĐẤU 3 NGÀY (5K)
-- Chạy toàn bộ file này trong Supabase -> SQL Editor
-- ============================================================================

-- 1. Cấp độ & EXP riêng cho từng Giới của mỗi người chơi
CREATE TABLE IF NOT EXISTS public.player_factions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  faction TEXT NOT NULL CHECK (faction IN ('tutien', 'suthi', 'robot', 'vutru')),
  level INT NOT NULL DEFAULT 1,
  exp INT NOT NULL DEFAULT 0,
  skill_points INT NOT NULL DEFAULT 0,
  matches INT NOT NULL DEFAULT 0,
  wins INT NOT NULL DEFAULT 0,
  kicks INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(player_id, faction)
);

CREATE INDEX IF NOT EXISTS idx_player_factions_player
  ON public.player_factions(player_id);

-- 2. Chu kỳ Mùa Đấu Hạng 2 Tuần (14 ngày) & Bảng trao thưởng Top 3 (15k / 10k / 5k)
CREATE TABLE IF NOT EXISTS public.ranked_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_number INT NOT NULL UNIQUE,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'settled')),
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ranked_season_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES public.ranked_seasons(id) ON DELETE CASCADE,
  season_number INT NOT NULL,
  rank_position INT NOT NULL CHECK (rank_position IN (1, 2, 3)),
  player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  rank_points INT NOT NULL DEFAULT 0,
  reward_vnd INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(season_id, rank_position)
);

CREATE INDEX IF NOT EXISTS idx_ranked_payouts_season
  ON public.ranked_season_payouts(season_number DESC, rank_position ASC);

-- 3. Sự kiện Giải Đấu Loại Trực Tiếp 3 Ngày / Lần (Vô địch thưởng 5.000đ)
CREATE TABLE IF NOT EXISTS public.tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_number INT NOT NULL UNIQUE,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'running', 'finished', 'cancelled')),
  prize_vnd INT NOT NULL DEFAULT 5000,
  winner_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  winner_name TEXT,
  bracket_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tournament_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  faction TEXT NOT NULL DEFAULT 'tutien',
  ip_hash TEXT,
  device_hash TEXT,
  status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'semifinal', 'final', 'eliminated', 'champion')),
  placement INT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tournament_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_tournament_entries_tid
  ON public.tournament_entries(tournament_id, joined_at ASC);

-- Bật RLS & cấp toàn quyền cho service_role
ALTER TABLE public.player_factions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ranked_seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ranked_season_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_entries ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.player_factions TO service_role;
GRANT ALL ON TABLE public.ranked_seasons TO service_role;
GRANT ALL ON TABLE public.ranked_season_payouts TO service_role;
GRANT ALL ON TABLE public.tournaments TO service_role;
GRANT ALL ON TABLE public.tournament_entries TO service_role;
