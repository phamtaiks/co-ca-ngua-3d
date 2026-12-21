const TOKEN_KEY = 'ccn3d_auth_token';
const GUEST_BG_KEY = 'ccn3d_guest_bg';
const DEVICE_FP_KEY = 'ccn3d_device_fp_v1';
const PENDING_REF_KEY = 'ccn3d_pending_ref_v1';

const RAW_SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
export const API_BASE = String(RAW_SERVER_URL).trim().replace(/\/+$/, '');

function buildStableDeviceFingerprint() {
  try {
    let saved = window.localStorage?.getItem(DEVICE_FP_KEY);
    if (saved && saved.length >= 12) return saved;
    const raw = [
      navigator.userAgent || '',
      navigator.language || '',
      screen?.width || 0,
      screen?.height || 0,
      screen?.colorDepth || 0,
      Intl?.DateTimeFormat?.().resolvedOptions?.().timeZone || '',
      navigator.hardwareConcurrency || 0,
      Math.random().toString(36).slice(2, 10),
    ].join('|');
    let hash = 2166136261;
    for (let i = 0; i < raw.length; i++) {
      hash ^= raw.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const rnd = Math.random().toString(36).slice(2, 10);
    saved = `fp_${(hash >>> 0).toString(36)}_${rnd}`;
    window.localStorage?.setItem(DEVICE_FP_KEY, saved);
    return saved;
  } catch {
    return `fp_fallback_${Date.now().toString(36)}`;
  }
}

function captureRefCodeFromUrl() {
  try {
    if (typeof window === 'undefined') return '';
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref) {
      const clean = ref.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
      if (clean.length >= 4) {
        window.localStorage?.setItem(PENDING_REF_KEY, clean);
        return clean;
      }
    }
    return window.localStorage?.getItem(PENDING_REF_KEY) || '';
  } catch {
    return '';
  }
}

class AuthClient {
  constructor() {
    this.deviceFingerprint = buildStableDeviceFingerprint();
    captureRefCodeFromUrl();
  }

  getDeviceFingerprint() {
    return this.deviceFingerprint;
  }

  getPendingRefCode() {
    return captureRefCodeFromUrl();
  }

  clearPendingRefCode() {
    try {
      window.localStorage?.removeItem(PENDING_REF_KEY);
    } catch {}
  }
  getToken() {
    try {
      return window.localStorage?.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  }

  setToken(token) {
    try {
      if (token) window.localStorage?.setItem(TOKEN_KEY, token);
      else window.localStorage?.removeItem(TOKEN_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  clearToken() {
    this.setToken('');
  }

  getGuestBackground() {
    try {
      return window.localStorage?.getItem(GUEST_BG_KEY) || 'xianxia_sunlit_valley';
    } catch {
      return 'xianxia_sunlit_valley';
    }
  }

  setGuestBackground(bgId) {
    try {
      window.localStorage?.setItem(GUEST_BG_KEY, bgId);
    } catch {
      // Ignore storage errors
    }
  }

  async request(path, { method = 'GET', body = null, auth = false } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (auth) {
      const token = this.getToken();
      if (!token) {
        return { ok: false, error: 'Bạn chưa đăng nhập.' };
      }
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, status: res.status, error: data.error || `Lỗi máy chủ (${res.status}).` };
      }
      return data;
    } catch {
      return { ok: false, error: 'Không thể kết nối tới máy chủ. Vui lòng thử lại sau giây lát.' };
    }
  }

  async register({ username, password, displayName, referralCode = '' }) {
    const cleanRef = (referralCode || this.getPendingRefCode() || '').trim().toUpperCase();
    const res = await this.request('/api/auth/register', {
      method: 'POST',
      body: {
        username,
        password,
        displayName,
        referralCode: cleanRef,
        deviceFingerprint: this.deviceFingerprint,
      },
    });
    if (res.ok && res.token) {
      this.setToken(res.token);
      this.clearPendingRefCode();
    }
    return res;
  }

  async login({ username, password }) {
    const res = await this.request('/api/auth/login', {
      method: 'POST',
      body: {
        username,
        password,
        deviceFingerprint: this.deviceFingerprint,
      },
    });
    if (res.ok && res.token) {
      this.setToken(res.token);
    }
    return res;
  }

  async fetchProfile() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    const res = await this.request('/api/profile/me', { method: 'GET', auth: true });
    if (!res.ok && res.status === 401) {
      this.clearToken();
    }
    return res;
  }

  async updateBackground(selectedBg) {
    return this.request('/api/profile/background', {
      method: 'POST',
      auth: true,
      body: { selectedBg },
    });
  }

  async fetchSkills() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/skills/me', { method: 'GET', auth: true });
  }

  async upgradeSkill(faction, skillSlot) {
    return this.request('/api/skills/upgrade', {
      method: 'POST',
      auth: true,
      body: { faction, skillSlot },
    });
  }

  async devGrantProgress() {
    return this.request('/api/dev/grant-progress', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async fetchMissions() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/missions', { method: 'GET', auth: true });
  }

  async claimMission(missionKey) {
    return this.request('/api/missions/claim', {
      method: 'POST',
      auth: true,
      body: { mission_key: missionKey },
    });
  }

  async claimAllMissions() {
    return this.request('/api/missions/claim-all', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async devSetLevel(targetLevel) {
    return this.request('/api/dev/set-level', {
      method: 'POST',
      auth: true,
      body: { targetLevel },
    });
  }

  // ===== PHASE 10 SOCIAL REST APIs =====
  async fetchWorldChat() {
    return this.request('/api/social/world-chat', { method: 'GET', auth: false });
  }

  async searchPlayers(query) {
    return this.request(`/api/social/search?q=${encodeURIComponent(query)}`, {
      method: 'GET',
      auth: true,
    });
  }

  async fetchFriends() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/social/friends', { method: 'GET', auth: true });
  }

  async sendFriendRequest(targetPlayerId) {
    return this.request('/api/social/friends/request', {
      method: 'POST',
      auth: true,
      body: { targetPlayerId },
    });
  }

  async respondFriendRequest(friendshipId, action) {
    return this.request('/api/social/friends/respond', {
      method: 'POST',
      auth: true,
      body: { friendshipId, action },
    });
  }

  async removeFriend(id) {
    return this.request(`/api/social/friends/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      auth: true,
    });
  }

  async fetchDirectMessages(friendId) {
    return this.request(`/api/social/dm/${encodeURIComponent(friendId)}`, {
      method: 'GET',
      auth: true,
    });
  }

  async devAddStreak(friendId, days) {
    return this.request('/api/dev/add-streak', {
      method: 'POST',
      auth: true,
      body: { friendId, days },
    });
  }

  // ===== PHASE 11 SHOP & LEADERBOARD REST APIs =====
  async fetchShop() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/shop/me', { method: 'GET', auth: true });
  }

  async buyShopItem(itemKey) {
    return this.request('/api/shop/buy', {
      method: 'POST',
      auth: true,
      body: { itemKey },
    });
  }

  async equipShopItem(category, itemKey) {
    return this.request('/api/shop/equip', {
      method: 'POST',
      auth: true,
      body: { category, itemKey },
    });
  }

  async rentDice(itemKey, days = 1) {
    return this.request('/api/shop/rent-dice', {
      method: 'POST',
      auth: true,
      body: { itemKey, days },
    });
  }

  async uploadVoiceNote({ audioBase64, mimeType, durationSec }) {
    return this.request('/api/voice-notes', {
      method: 'POST',
      auth: true,
      body: { audioBase64, mimeType, durationSec },
    });
  }

  getVoiceNoteUrl(id) {
    return `${API_BASE}/api/voice-notes/${encodeURIComponent(id)}`;
  }

  async fetchLeaderboard(type = 'rank') {
    return this.request(`/api/leaderboard?type=${encodeURIComponent(type)}`, {
      method: 'GET',
      auth: Boolean(this.getToken()),
    });
  }

  async devAddGoldRank(gold = 1000, rankPoints = 250) {
    return this.request('/api/dev/add-gold-rank', {
      method: 'POST',
      auth: true,
      body: { gold, rankPoints },
    });
  }

  // ===== PHASE 12 PROFILE INSPECTION & DAILY CHECK-IN =====
  async fetchPublicProfile(playerId) {
    return this.request(`/api/profile/${encodeURIComponent(playerId)}`, {
      method: 'GET',
      auth: Boolean(this.getToken()),
    });
  }

  async fetchCheckinStatus() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/checkin/status', { method: 'GET', auth: true });
  }

  async claimDailyCheckin() {
    return this.request('/api/checkin/claim', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async devResetCheckin() {
    return this.request('/api/dev/checkin-reset', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  // ===== PHASE 14 REWARDS, STREAK, REFERRAL, AD QUOTA, REDEMPTION & FEEDBACK =====
  async fetchRewardsOverview() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/rewards/overview', { method: 'GET', auth: true });
  }

  async claimStreakReward() {
    return this.request('/api/rewards/streak-claim', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async unlockAdMatchSlot() {
    return this.request('/api/rewards/ad-match', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async submitRedemption(payload) {
    return this.request('/api/rewards/redeem', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async devAddRewardPoints(amount = 100000) {
    return this.request('/api/dev/add-reward-points', {
      method: 'POST',
      auth: true,
      body: { amount },
    });
  }

  async submitFeedback(payload) {
    return this.request('/api/feedback', {
      method: 'POST',
      auth: Boolean(this.getToken()),
      body: payload,
    });
  }

  async fetchMyFeedback() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/feedback/me', { method: 'GET', auth: true });
  }

  // ===== PHASE 16 RANKED SEASON (2 TUẦN) & GIẢI ĐẤU 3 NGÀY (5K) =====
  async devSettleRankedSeason() {
    return this.request('/api/leaderboard/dev-settle-season', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async fetchTournament() {
    return this.request('/api/tournament/current', {
      method: 'GET',
      auth: Boolean(this.getToken()),
    });
  }

  async registerTournament(faction = 'tutien') {
    return this.request('/api/tournament/register', {
      method: 'POST',
      auth: true,
      body: { faction, deviceFingerprint: this.getDeviceFingerprint() },
    });
  }

  async unregisterTournament() {
    return this.request('/api/tournament/unregister', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async devStartTournament(faction = 'tutien') {
    return this.request('/api/tournament/dev-start', {
      method: 'POST',
      auth: true,
      body: { faction },
    });
  }

  // ===== PHASE 14 MULTIVERSE & WORMHOLE APIs =====
  async fetchMultiverseState() {
    return this.request('/api/multiverse/state', {
      method: 'GET',
      auth: Boolean(this.getToken()),
    });
  }

  async fetchOuterRealmStatus() {
    return this.request('/api/multiverse/outer-realm-status', {
      method: 'GET',
      auth: Boolean(this.getToken()),
    });
  }

  async openPersonalWormhole(realmId) {
    return this.request('/api/multiverse/personal-open', {
      method: 'POST',
      auth: true,
      body: { realmId },
    });
  }

  async harvestRealm(realmId) {
    return this.request('/api/multiverse/harvest', {
      method: 'POST',
      auth: true,
      body: { realmId },
    });
  }

  async devForceOpenWormhole(realmId = 'tutien', durationMinutes = 10) {
    return this.request('/api/multiverse/dev/force-open', {
      method: 'POST',
      auth: false,
      body: { realmId, durationMinutes },
    });
  }

  async devAddTimeShards(amount = 50) {
    return this.request('/api/multiverse/dev/add-shards', {
      method: 'POST',
      auth: true,
      body: { amount },
    });
  }

  // ===== PHASE 15 TU TIÊN GIỚI 3v3 CARD BATTLER APIs =====
  async fetchTuTienState() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/tutien/state', { method: 'GET', auth: true });
  }

  async summonTuTienHeroes(count = 1) {
    return this.request('/api/tutien/summon', {
      method: 'POST',
      auth: true,
      body: { count },
    });
  }

  async upgradeTuTienHero(heroId, action) {
    return this.request('/api/tutien/upgrade', {
      method: 'POST',
      auth: true,
      body: { heroId, action },
    });
  }

  async saveTuTienFormation(slots) {
    return this.request('/api/tutien/formation', {
      method: 'POST',
      auth: true,
      body: { slots },
    });
  }

  async startTuTienBattle(mode = 'tower', devBypass = false) {
    return this.request('/api/tutien/battle', {
      method: 'POST',
      auth: true,
      body: { mode, devBypass },
    });
  }

  async fetchTuTienLeaderboard(type = 'tower') {
    return this.request(`/api/tutien/leaderboard?type=${encodeURIComponent(type)}`, {
      method: 'GET',
      auth: false,
    });
  }

  async devAddTuTienStones(amount = 500) {
    return this.request('/api/tutien/dev/add-stones', {
      method: 'POST',
      auth: true,
      body: { amount },
    });
  }

  // ===== TU TIÊN THẾ GIỚI MỞ 20KM² (ISOMETRIC MMORPG) APIs =====
  async fetchTuTienWorldState() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/tutien/world/state', { method: 'GET', auth: true });
  }

  async reportTuTienWorldKill(payload) {
    return this.request('/api/tutien/world/kill', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async triggerTuTienWorldQuest(payload) {
    return this.request('/api/tutien/world/quest', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async breakthroughTuTienRealm() {
    return this.request('/api/tutien/world/breakthrough', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async actionTuTienElixir(payload) {
    return this.request('/api/tutien/world/elixir', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async saveTuTienStelePos(payload) {
    return this.request('/api/tutien/world/stele', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async devGrantTuTienWorld(tienNguyen = 1000) {
    return this.request('/api/tutien/world/dev-grant', {
      method: 'POST',
      auth: true,
      body: { tienNguyen },
    });
  }

  // ===== PHASE 16 ROBOT GIỚI — TECH TREE, MECHA HANGAR & GLOBAL WAR APIs =====
  async fetchRobotState() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/robot/state', { method: 'GET', auth: true });
  }

  async researchRobotTech(techId) {
    return this.request('/api/robot/research', {
      method: 'POST',
      auth: true,
      body: { techId },
    });
  }

  async manageRobotMecha(payload) {
    return this.request('/api/robot/mecha', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async attackRobotTerritory(territoryId, devBypass = false) {
    return this.request('/api/robot/attack', {
      method: 'POST',
      auth: true,
      body: { territoryId, devBypass },
    });
  }

  async claimRobotIncome() {
    return this.request('/api/robot/claim-income', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async fetchRobotLeaderboard() {
    return this.request('/api/robot/leaderboard', { method: 'GET', auth: false });
  }

  async devAddRobotCores(amount = 500) {
    return this.request('/api/robot/dev/add-cores', {
      method: 'POST',
      auth: true,
      body: { amount },
    });
  }

  // ===== CYBER-MECHA 2.5D & QUANTUM FORGE (SSR -> UR) APIs =====
  async fetchRobotCyberState() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/robot/cyber/state', { method: 'GET', auth: true });
  }

  async harvestRobotCyberAfk() {
    return this.request('/api/robot/cyber/harvest', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async upgradeRobotCyberMecha(payload) {
    return this.request('/api/robot/cyber/upgrade', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async submitRobotCyberBattle(payload) {
    return this.request('/api/robot/cyber/battle-result', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async ascendRobotItemToUr(payload) {
    return this.request('/api/robot/cyber/ascend-ur', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async devGrantRobotCyber(payload = {}) {
    return this.request('/api/robot/cyber/dev-grant', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async fetchRobotCyberLeaderboard(type = 'conquest') {
    return this.request(`/api/robot/cyber/leaderboard?type=${encodeURIComponent(type)}`, {
      method: 'GET',
      auth: Boolean(this.getToken()),
    });
  }

  // ===== PHASE 17 SỬ THI GIỚI — CO-OP WORLD BOSS RAID APIs =====
  async fetchSuthiState() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/suthi/state', { method: 'GET', auth: true });
  }

  async selectSuthiClass(classId) {
    return this.request('/api/suthi/class', {
      method: 'POST',
      auth: true,
      body: { classId },
    });
  }

  async upgradeSuthiGear(upgradeKey) {
    return this.request('/api/suthi/upgrade', {
      method: 'POST',
      auth: true,
      body: { upgradeKey },
    });
  }

  async performSuthiAction(type, devBypass = false) {
    return this.request('/api/suthi/action', {
      method: 'POST',
      auth: true,
      body: { type, devBypass },
    });
  }

  async claimSuthiMilestone(milestoneId) {
    return this.request('/api/suthi/claim-milestone', {
      method: 'POST',
      auth: true,
      body: { milestoneId },
    });
  }

  async fetchSuthiLeaderboard() {
    return this.request('/api/suthi/leaderboard', { method: 'GET', auth: false });
  }

  async devAddSuthiSouls(amount = 500) {
    return this.request('/api/suthi/dev/add-souls', {
      method: 'POST',
      auth: true,
      body: { amount },
    });
  }

  async devTriggerSuthiEnrage() {
    return this.request('/api/suthi/dev/trigger-enrage', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async devKillSuthiBoss() {
    return this.request('/api/suthi/dev/kill-boss', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  // ===== 6-CLASS WORLD BOSS RPG API =====
  async bossRpgChooseClass(classId) {
    return this.request('/api/suthi/rpg/choose-class', {
      method: 'POST',
      auth: true,
      body: { classId },
    });
  }

  async bossRpgUseClassCard(classId) {
    return this.request('/api/suthi/rpg/use-class-card', {
      method: 'POST',
      auth: true,
      body: { classId },
    });
  }

  async bossRpgEquip(uid) {
    return this.request('/api/suthi/rpg/equip', {
      method: 'POST',
      auth: true,
      body: { uid },
    });
  }

  async bossRpgUnequip(slot) {
    return this.request('/api/suthi/rpg/unequip', {
      method: 'POST',
      auth: true,
      body: { slot },
    });
  }

  async bossRpgEnhance(payload) {
    return this.request('/api/suthi/rpg/enhance', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async bossRpgReforge(payload) {
    return this.request('/api/suthi/rpg/reforge', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async bossRpgReforgeCommit(payload) {
    return this.request('/api/suthi/rpg/reforge-commit', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async bossRpgSalvage(payload) {
    return this.request('/api/suthi/rpg/salvage', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async bossRpgUpgradeSkill(slot) {
    return this.request('/api/suthi/rpg/upgrade-skill', {
      method: 'POST',
      auth: true,
      body: { slot },
    });
  }

  async bossRpgShopBuy(shopId) {
    return this.request('/api/suthi/rpg/shop/buy', {
      method: 'POST',
      auth: true,
      body: { shopId },
    });
  }

  // ===== PHASE 18 VŨ TRỤ GIỚI — BLACK HOLE ROGUELIKE EXTRACTION APIs =====
  async fetchVutruState() {
    if (!this.getToken()) return { ok: false, unauthenticated: true };
    return this.request('/api/vutru/state', { method: 'GET', auth: true });
  }

  async manageVutruShip(payload) {
    return this.request('/api/vutru/ship', {
      method: 'POST',
      auth: true,
      body: payload,
    });
  }

  async startVutruExpedition(devBypass = false) {
    return this.request('/api/vutru/expedition/start', {
      method: 'POST',
      auth: true,
      body: { devBypass },
    });
  }

  async chooseVutruNode({ choiceIndex, decision } = {}) {
    return this.request('/api/vutru/expedition/choose', {
      method: 'POST',
      auth: true,
      body: { choiceIndex, decision },
    });
  }

  async extractVutruExpedition() {
    return this.request('/api/vutru/expedition/extract', {
      method: 'POST',
      auth: true,
      body: {},
    });
  }

  async fetchVutruLeaderboard() {
    return this.request('/api/vutru/leaderboard', { method: 'GET', auth: false });
  }

  async devAddVutruCrystals(amount = 500) {
    return this.request('/api/vutru/dev/add-crystals', {
      method: 'POST',
      auth: true,
      body: { amount },
    });
  }
}

export const authClient = new AuthClient();
