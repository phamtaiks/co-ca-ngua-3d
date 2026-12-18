const TOKEN_KEY = 'ccn3d_auth_token';
const GUEST_BG_KEY = 'ccn3d_guest_bg';

const RAW_SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
const API_BASE = String(RAW_SERVER_URL).trim().replace(/\/+$/, '');

class AuthClient {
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
      return window.localStorage?.getItem(GUEST_BG_KEY) || 'default_four_realms';
    } catch {
      return 'default_four_realms';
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

  async register({ username, password, displayName }) {
    const res = await this.request('/api/auth/register', {
      method: 'POST',
      body: { username, password, displayName },
    });
    if (res.ok && res.token) {
      this.setToken(res.token);
    }
    return res;
  }

  async login({ username, password }) {
    const res = await this.request('/api/auth/login', {
      method: 'POST',
      body: { username, password },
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
}

export const authClient = new AuthClient();
