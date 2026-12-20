-- =====================================================================
-- PHASE 14: HỆ THỐNG ĐIỂM THƯỞNG VNĐ (đ), GIỮ CHUỖI 7 NGÀY, LINK REF 30P,
-- 10 LƯỢT/NGÀY (5 FREE + 5 QC), ĐỔI THƯỞNG 100K-300K, CHỐNG CLONE & PHẢN HỒI
-- Chạy file này trong Supabase SQL Editor.
-- =====================================================================

-- 1. Mở rộng bảng players
ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS reward_points INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referral_code TEXT,
  ADD COLUMN IF NOT EXISTS referred_by UUID REFERENCES public.players(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS device_fingerprint TEXT,
  ADD COLUMN IF NOT EXISTS last_ip_hash TEXT,
  ADD COLUMN IF NOT EXISTS total_play_seconds INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS continuous_play_seconds INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_play_seconds INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_play_date DATE,
  ADD COLUMN IF NOT EXISTS daily_reward_matches_date DATE,
  ADD COLUMN IF NOT EXISTS daily_free_matches_used INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_ad_matches_unlocked INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_ad_matches_used INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS streak_reward_day INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS streak_reward_last_date DATE,
  ADD COLUMN IF NOT EXISTS trust_score INT NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS is_flagged_clone BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS flag_reason TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_players_referral_code
  ON public.players(referral_code) WHERE referral_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_players_device_fp ON public.players(device_fingerprint);
CREATE INDEX IF NOT EXISTS idx_players_ip_hash ON public.players(last_ip_hash);

-- Tự sinh mã referral_code cho tài khoản cũ chưa có
UPDATE public.players
SET referral_code = UPPER(SUBSTRING(MD5(id::text || created_at::text) FROM 1 FOR 8))
WHERE referral_code IS NULL;

-- 2. Sổ cái lịch sử cộng/trừ điểm thưởng VNĐ (minh bạch 100%)
CREATE TABLE IF NOT EXISTS public.reward_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  amount INT NOT NULL,
  source TEXT NOT NULL,
  description TEXT NOT NULL,
  meta_json JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reward_ledger_player
  ON public.reward_ledger(player_id, created_at DESC);

-- 3. Lịch sử nhận thưởng giữ chuỗi theo ngày (GMT+7)
CREATE TABLE IF NOT EXISTS public.streak_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  claim_date DATE NOT NULL,
  day_index INT NOT NULL,
  active_friends_count INT NOT NULL DEFAULT 0,
  amount INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(player_id, claim_date)
);

-- 4. Bảng theo dõi Link Ref mời bạn (30 phút liên tiếp -> 1.000đ, max 15 bạn = 15.000đ)
CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  referee_id UUID NOT NULL UNIQUE REFERENCES public.players(id) ON DELETE CASCADE,
  referee_play_seconds INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'qualified', 'paid', 'rejected_cheat')),
  reward_amount INT NOT NULL DEFAULT 0,
  cheat_reason TEXT,
  qualified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON public.referrals(referrer_id, created_at DESC);

-- 5. Bảng yêu cầu Đổi Thưởng 100k / 200k / 300k (Thẻ cào hoặc Chuyển khoản)
CREATE TABLE IF NOT EXISTS public.redemption_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  amount INT NOT NULL CHECK (amount IN (100000, 200000, 300000)),
  method TEXT NOT NULL CHECK (method IN ('card', 'bank')),
  provider_or_bank TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_holder TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
  risk_flags TEXT,
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_redemptions_player ON public.redemption_requests(player_id, created_at DESC);

-- 6. Bảng Phản Hồi / Báo Lỗi / Tố Cáo Gian Lận
CREATE TABLE IF NOT EXISTS public.feedback_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  player_name TEXT,
  category TEXT NOT NULL DEFAULT 'suggestion',
  rating INT NOT NULL DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  device_info TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_feedback_player ON public.feedback_reports(player_id, created_at DESC);

-- 7. Nhật ký Chống Gian Lận / Phát Hiện Clone
CREATE TABLE IF NOT EXISTS public.anti_cheat_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id UUID REFERENCES public.players(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  ip_hash TEXT,
  device_fingerprint TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_anticheat_created ON public.anti_cheat_logs(created_at DESC);

-- 8. Bật RLS & cấp full quyền cho service_role
ALTER TABLE public.reward_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.streak_reward_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.redemption_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anti_cheat_logs ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.reward_ledger TO service_role;
GRANT ALL ON TABLE public.streak_reward_claims TO service_role;
GRANT ALL ON TABLE public.referrals TO service_role;
GRANT ALL ON TABLE public.redemption_requests TO service_role;
GRANT ALL ON TABLE public.feedback_reports TO service_role;
GRANT ALL ON TABLE public.anti_cheat_logs TO service_role;


-- ============================================================================
-- PHASE 14B: ĐA VŨ TRỤ (MULTIVERSE HUB) & LỖ GIUN THỜI KHÔNG 4 GIỚI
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
