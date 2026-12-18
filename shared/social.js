export const STREAK_TIERS = [
  {
    id: 'none',
    minDays: 0,
    name: 'Chưa có chuỗi',
    icon: '',
    colorHex: '#64748b',
    cssClass: 'streak-none',
  },
  {
    id: 'ember',
    minDays: 1,
    name: 'Lửa Nhỏ',
    icon: '🔥',
    colorHex: '#fdba74',
    cssClass: 'streak-ember',
  },
  {
    id: 'flame',
    minDays: 3,
    name: 'Lửa Rực',
    icon: '🔥',
    colorHex: '#f97316',
    cssClass: 'streak-flame',
  },
  {
    id: 'blue',
    minDays: 10,
    name: 'Lửa Lam',
    icon: '💙🔥',
    colorHex: '#38bdf8',
    cssClass: 'streak-blue',
  },
  {
    id: 'galaxy',
    minDays: 30,
    name: 'Lửa Tinh Hà',
    icon: '💜🔥',
    colorHex: '#c084fc',
    cssClass: 'streak-galaxy',
  },
  {
    id: 'supreme',
    minDays: 100,
    name: 'Lửa Chí Tôn',
    icon: '👑🔥',
    colorHex: '#facc15',
    cssClass: 'streak-supreme',
  },
];

export function getStreakTier(streakCount = 0) {
  const days = Math.max(0, Number(streakCount) || 0);
  let matched = STREAK_TIERS[0];
  for (const tier of STREAK_TIERS) {
    if (days >= tier.minDays) matched = tier;
  }
  return matched;
}

export const QUICK_CHAT_PHRASES = [
  'Chạy đâu cho thoát!',
  'Xin lỗi nha!',
  'Đừng đá mình!',
  'Nhanh tay lên nào!',
  'Tuyệt kỹ tới đây!',
  'Chơi hay quá!',
  'Hên quá trời!',
  'Chuẩn bị về đích!',
];

export const EMOTE_PACKS = [
  {
    id: 'basic',
    name: 'Cơ Bản',
    unlockLevel: 1,
    accentHex: '#cbd5e1',
    emotes: ['😄', '😎', '😭', '😤', '👍', '🔥'],
  },
  {
    id: 'bronze',
    name: 'Bộ Lửa Lam & Chiến Binh',
    unlockLevel: 10,
    accentHex: '#38bdf8',
    emotes: ['🔹', '⚔️', '🛡️', '🐉'],
  },
  {
    id: 'silver',
    name: 'Bộ Dung Nham & Chiến Cơ',
    unlockLevel: 20,
    accentHex: '#f97316',
    emotes: ['🌋', '👹', '⚡', '🤖'],
  },
  {
    id: 'gold',
    name: 'Bộ Huyền Thoại & Tinh Vân',
    unlockLevel: 30,
    accentHex: '#facc15',
    emotes: ['✨', '🌌', '🕳️', '🦅'],
  },
  {
    id: 'supreme',
    name: 'Bộ Chí Tôn Phát Sáng',
    unlockLevel: 40,
    accentHex: '#e879f9',
    emotes: ['👑', '💎', '🌟', '🏆'],
  },
];

const EMOTE_UNLOCK_MAP = new Map();
for (const pack of EMOTE_PACKS) {
  for (const em of pack.emotes) {
    EMOTE_UNLOCK_MAP.set(em, pack.unlockLevel);
  }
}

export function getEmoteUnlockLevel(emote) {
  return EMOTE_UNLOCK_MAP.has(emote) ? EMOTE_UNLOCK_MAP.get(emote) : null;
}

export function isEmoteUnlocked(emote, level = 1) {
  const req = getEmoteUnlockLevel(emote);
  if (req === null) return false;
  return (Number(level) || 1) >= req;
}

export function isQuickChatValid(text) {
  return QUICK_CHAT_PHRASES.includes(text);
}

// ================= BỘ 36 STICKER ANIME (6 NHÂN VẬT x 6 BIỂU CẢM) =================
const ANIME_POSES = [
  { key: 'idle', label: 'Chào' },
  { key: 'run', label: 'Chạy' },
  { key: 'attack', label: 'Đánh' },
  { key: 'special', label: 'Chiêu' },
  { key: 'ultimate', label: 'Tuyệt Kỹ' },
  { key: 'victory', label: 'Thắng' },
];

export const ANIME_STICKER_PACKS = [
  { id: 'doraemon', name: 'Doraemon', icon: '🔔', accentHex: '#38bdf8' },
  { id: 'naruto', name: 'Naruto', icon: '🦊', accentHex: '#fb923c' },
  { id: 'luffy', name: 'Luffy', icon: '🏴‍☠️', accentHex: '#f87171' },
  { id: 'goku', name: 'Goku', icon: '🐉', accentHex: '#facc15' },
  { id: 'tanjiro', name: 'Tanjiro', icon: '🔥', accentHex: '#34d399' },
  { id: 'gojo', name: 'Gojo Satoru', icon: '♾️', accentHex: '#c084fc' },
].map((hero) => ({
  ...hero,
  stickers: ANIME_POSES.map((pose) => ({
    id: `${hero.id}_${pose.key}`,
    heroId: hero.id,
    label: `${hero.name} - ${pose.label}`,
    src: `/stickers/${hero.id}_${pose.key}.png`,
  })),
}));

const ANIME_STICKER_MAP = new Map();
for (const pack of ANIME_STICKER_PACKS) {
  for (const st of pack.stickers) {
    ANIME_STICKER_MAP.set(st.id, st);
  }
}

export function getAnimeSticker(id) {
  return ANIME_STICKER_MAP.get(String(id || '').trim()) || null;
}

export function isAnimeStickerValid(id) {
  return ANIME_STICKER_MAP.has(String(id || '').trim());
}

export function formatStickerToken(id) {
  return `[sticker:${id}]`;
}

export function parseStickerToken(text) {
  const m = /^\[sticker:([a-z0-9_]+)\]$/i.exec(String(text || '').trim());
  if (!m) return null;
  return getAnimeSticker(m[1]);
}

export function formatVoiceToken(id, durationSec = 1) {
  const cleanId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const dur = Math.max(1, Math.min(15, Math.round(Number(durationSec) || 1)));
  return `[voice:${cleanId}:${dur}]`;
}

export function parseVoiceToken(text) {
  const m = /^\[voice:([a-zA-Z0-9_-]{6,32}):(\d{1,2})\]$/.exec(String(text || '').trim());
  if (!m) return null;
  return {
    id: m[1],
    durationSec: Math.max(1, Math.min(15, Number(m[2]) || 1)),
  };
}
