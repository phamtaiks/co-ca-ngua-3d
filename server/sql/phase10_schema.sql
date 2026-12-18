-- =====================================================================
-- CỜ CÁ NGỰA 3D: TỨ GIỚI ĐẠI CHIẾN — PHASE 10 DATABASE SCHEMA (SUPABASE)
-- Chạy toàn bộ file này trong Supabase Dashboard -> SQL Editor -> Run
-- =====================================================================

-- 1. Bảng Chat Thế Giới
CREATE TABLE IF NOT EXISTS public.world_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_world_messages_created_at
  ON public.world_messages (created_at DESC);

-- 2. Bảng Quan Hệ Bạn Bè & Giữ Chuỗi Lửa (TikTok Streak)
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  streak_count int NOT NULL DEFAULT 0,
  streak_best int NOT NULL DEFAULT 0,
  streak_last_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (requester_id, addressee_id),
  CHECK (requester_id <> addressee_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_requester ON public.friendships (requester_id, status);
CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON public.friendships (addressee_id, status);

-- 3. Bảng Tin Nhắn Riêng 1-1
CREATE TABLE IF NOT EXISTS public.direct_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  content text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dm_pair_created
  ON public.direct_messages (sender_id, receiver_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dm_receiver_unread
  ON public.direct_messages (receiver_id, is_read);

-- 4. Bật Row Level Security (RLS) cho cả 3 bảng
ALTER TABLE public.world_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;

-- 5. Cấp toàn quyền truy cập cho service_role (Server dùng SUPABASE_SERVICE_KEY)
GRANT ALL ON TABLE public.world_messages TO service_role;
GRANT ALL ON TABLE public.friendships TO service_role;
GRANT ALL ON TABLE public.direct_messages TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
