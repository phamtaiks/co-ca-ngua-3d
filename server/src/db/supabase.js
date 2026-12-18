import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_KEY = String(process.env.SUPABASE_SERVICE_KEY || '').trim();

export const JWT_SECRET =
  String(process.env.JWT_SECRET || '').trim() || 'dev-co-ca-ngua-3d-local-jwt-secret';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })
  : null;

if (isSupabaseConfigured) {
  console.log('✅ Supabase client đã sẵn sàng kết nối.');
} else {
  console.warn(
    '⚠️ Chưa cấu hình SUPABASE_URL / SUPABASE_SERVICE_KEY trong server/.env — chế độ Chơi Khách vẫn hoạt động bình thường.'
  );
}
