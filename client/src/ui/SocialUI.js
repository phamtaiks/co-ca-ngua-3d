import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';
import {
  ANIME_STICKER_PACKS,
  EMOTE_PACKS,
  formatStickerToken,
  formatVoiceToken,
  getStreakTier,
  parseStickerToken,
  parseVoiceToken,
} from '../../../shared/social.js';
import { authClient } from '../network/authClient.js';
import { voiceManager } from '../network/voiceManager.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTimeHHMM(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export class SocialUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeTab = 'friends'; // 'friends' | 'discover'
    this.profile = null;
    this.currentRoom = null;

    this.friends = [];
    this.incomingRequests = [];
    this.outgoingRequests = [];
    this.searchResults = [];

    this.selectedFriendId = null;
    this.dmMessages = [];
    this.showEmotePicker = false;
    this.pickerTab = 'sticker'; // 'sticker' | 'emote'
    this.activeHeroTab = ANIME_STICKER_PACKS[0].id;
    this.recordingVoice = false;
    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';

    this.createModal();
    this.createInviteStage();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'social-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass social-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>👥 Bạn Bè & Nhắn Tin Riêng</h2>
            <p id="social-modal-sub" style="font-size:12px; color:#94a3b8; margin-top:2px;"></p>
          </div>
          <button id="social-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
        </div>

        <div class="mission-tabs">
          <button id="social-tab-friends" type="button" class="mission-tab-btn active">
            👥 Bạn Bè <span id="social-dm-dot" class="notif-dot hidden">0</span>
          </button>
          <button id="social-tab-discover" type="button" class="mission-tab-btn">
            🔍 Tìm Bạn & Lời Mời <span id="social-req-dot" class="notif-dot hidden">0</span>
          </button>
        </div>

        <div id="social-friends-view" class="social-friends-layout">
          <div id="social-friends-list" class="social-friends-list"></div>
          <div id="social-dm-pane" class="social-dm-pane"></div>
        </div>

        <div id="social-discover-view" class="social-discover-view hidden">
          <form id="social-search-form" class="inline-join">
            <input id="social-search-input" class="text-input" type="text" placeholder="Nhập username hoặc tên hiển thị để tìm..." />
            <button type="submit" class="btn btn-primary" style="white-space:nowrap;">🔍 Tìm kiếm</button>
          </form>
          <div id="social-search-results" class="social-list-col"></div>

          <div class="field-label" style="margin-top:6px;">Lời mời kết bạn đang chờ</div>
          <div id="social-incoming-list" class="social-list-col"></div>
        </div>

        <div id="social-error" class="lobby-error"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.subEl = overlay.querySelector('#social-modal-sub');
    this.tabFriends = overlay.querySelector('#social-tab-friends');
    this.tabDiscover = overlay.querySelector('#social-tab-discover');
    this.dmDot = overlay.querySelector('#social-dm-dot');
    this.reqDot = overlay.querySelector('#social-req-dot');
    this.friendsView = overlay.querySelector('#social-friends-view');
    this.discoverView = overlay.querySelector('#social-discover-view');
    this.friendsListEl = overlay.querySelector('#social-friends-list');
    this.dmPaneEl = overlay.querySelector('#social-dm-pane');
    this.searchForm = overlay.querySelector('#social-search-form');
    this.searchInput = overlay.querySelector('#social-search-input');
    this.searchResultsEl = overlay.querySelector('#social-search-results');
    this.incomingListEl = overlay.querySelector('#social-incoming-list');
    this.errorEl = overlay.querySelector('#social-error');

    overlay.querySelector('#social-btn-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    this.tabFriends.addEventListener('click', () => {
      this.activeTab = 'friends';
      this.render();
    });
    this.tabDiscover.addEventListener('click', () => {
      this.activeTab = 'discover';
      this.render();
    });

    this.searchForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.errorEl.textContent = '';
      const q = this.searchInput.value.trim();
      if (!q) return;
      const res = await this.handlers.onSearchPlayers?.(q);
      if (res?.ok) {
        this.searchResults = res.players || [];
        this.renderDiscover();
      } else {
        this.errorEl.textContent = res?.error || 'Lỗi tìm kiếm.';
      }
    });
  }

  createInviteStage() {
    const stage = document.createElement('div');
    stage.id = 'invite-toast-stage';
    stage.className = 'invite-toast-stage';
    document.body.appendChild(stage);
    this.inviteStage = stage;
  }

  open(defaultTab = 'friends') {
    this.activeTab = defaultTab;
    this.errorEl.textContent = '';
    this.render();
    this.modalEl.classList.remove('hidden');
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  isOpen() {
    return !this.modalEl.classList.contains('hidden');
  }

  setContext({ profile, currentRoom }) {
    if (profile !== undefined) this.profile = profile;
    if (currentRoom !== undefined) this.currentRoom = currentRoom;
    if (this.isOpen()) this.render();
  }

  setOverview(data) {
    if (!data) {
      this.friends = [];
      this.incomingRequests = [];
      this.outgoingRequests = [];
    } else {
      this.friends = data.friends || [];
      this.incomingRequests = data.incomingRequests || [];
      this.outgoingRequests = data.outgoingRequests || [];
    }
    if (
      this.selectedFriendId &&
      !this.friends.some((f) => f.player.id === this.selectedFriendId)
    ) {
      this.selectedFriendId = null;
      this.dmMessages = [];
    }
    if (this.isOpen()) this.render();
  }

  updateFriendStatus({ playerId, status, roomCode }) {
    const f = this.friends.find((item) => item.player.id === playerId);
    if (!f) return;
    f.onlineStatus = status;
    f.roomCode = roomCode || null;
    if (this.isOpen()) this.renderFriendsPane();
  }

  updateFriendStreak({ friendId, streakCount, streakBest, streakTier, expiringSoon }) {
    const f = this.friends.find((item) => item.player.id === friendId);
    if (!f) return;
    f.streakCount = streakCount;
    f.streakBest = streakBest;
    f.streakTier = streakTier || getStreakTier(streakCount);
    f.expiringSoon = Boolean(expiringSoon);
    if (this.isOpen()) {
      this.renderFriendsPane();
      if (this.selectedFriendId === friendId) this.renderDmPane();
    }
  }

  receiveRealtimeDm({ message, streak }) {
    if (!message || !this.profile) return;
    const myId = this.profile.id;
    const otherId = message.senderId === myId ? message.receiverId : message.senderId;

    if (streak) {
      this.updateFriendStreak({ friendId: otherId, ...streak });
    }

    if (this.isOpen() && this.selectedFriendId === otherId) {
      if (!this.dmMessages.some((m) => m.id === message.id)) {
        this.dmMessages.push(message);
      }
      this.renderDmPane();
      // Đánh dấu đã đọc nếu là tin người kia gửi khi đang mở chat
      if (message.senderId === otherId) {
        this.handlers.onLoadDm?.(otherId);
      }
    } else if (message.senderId === otherId) {
      const f = this.friends.find((item) => item.player.id === otherId);
      if (f) f.unreadCount = (f.unreadCount || 0) + 1;
      if (this.isOpen()) this.renderFriendsPane();
    }
  }

  async openChatWith(friendPlayerId) {
    this.selectedFriendId = friendPlayerId;
    this.showEmotePicker = false;
    const f = this.friends.find((item) => item.player.id === friendPlayerId);
    if (f) f.unreadCount = 0;

    this.renderFriendsPane();
    this.dmPaneEl.innerHTML = `<div class="dm-empty">Đang tải tin nhắn...</div>`;

    const res = await this.handlers.onLoadDm?.(friendPlayerId);
    if (res?.ok) {
      this.dmMessages = res.messages || [];
      if (res.streak && f) {
        Object.assign(f, res.streak);
      }
      this.renderFriendsPane();
      this.renderDmPane();
    } else {
      this.dmPaneEl.innerHTML = `<div class="dm-empty">${escapeHtml(res?.error || 'Không tải được tin nhắn.')}</div>`;
    }
  }

  getBadgeCount() {
    const unread = this.friends.reduce((sum, f) => sum + (f.unreadCount || 0), 0);
    return unread + this.incomingRequests.length;
  }

  render() {
    const unread = this.friends.reduce((sum, f) => sum + (f.unreadCount || 0), 0);
    const reqs = this.incomingRequests.length;

    this.dmDot.textContent = String(unread);
    this.dmDot.classList.toggle('hidden', unread <= 0);
    this.reqDot.textContent = String(reqs);
    this.reqDot.classList.toggle('hidden', reqs <= 0);

    this.tabFriends.classList.toggle('active', this.activeTab === 'friends');
    this.tabDiscover.classList.toggle('active', this.activeTab === 'discover');

    this.friendsView.classList.toggle('hidden', this.activeTab !== 'friends');
    this.discoverView.classList.toggle('hidden', this.activeTab !== 'discover');

    if (!this.profile) {
      this.subEl.textContent = 'Hãy đăng nhập tài khoản để kết bạn, mời chơi & giữ chuỗi lửa 🔥!';
      this.friendsListEl.innerHTML = `<div class="dm-empty">Cần đăng nhập để xem bạn bè.</div>`;
      this.dmPaneEl.innerHTML = `<div class="dm-empty">Đăng nhập để nhắn tin 1-1.</div>`;
      return;
    }

    this.subEl.textContent =
      'Nhắn tin mỗi ngày hoặc chơi cùng 1 ván để giữ chuỗi lửa 🔥 (reset 00:00 GMT+7).';

    if (this.activeTab === 'friends') {
      this.renderFriendsPane();
      this.renderDmPane();
    } else {
      this.renderDiscover();
    }
  }

  renderStreakBadgeHtml(f) {
    const days = f.streakCount || 0;
    if (days <= 0) {
      return `<span class="streak-pill streak-none" title="Nhắn tin hoặc chơi chung để bắt đầu chuỗi!">0🔥</span>`;
    }
    const tier = f.streakTier || getStreakTier(days);
    const expireHtml = f.expiringSoon
      ? `<span class="streak-expiring" title="Sắp hết ngày GMT+7! Hãy nhắn tin hoặc chơi 1 ván kẻo mất chuỗi!">⏳</span>`
      : '';
    return `
      <span class="streak-pill ${tier.cssClass}" title="${tier.name} • Kỷ lục: ${f.streakBest || days} ngày">
        ${tier.icon} ${days}${expireHtml}
      </span>
    `;
  }

  renderFriendsPane() {
    if (this.friends.length === 0) {
      this.friendsListEl.innerHTML = `<div class="dm-empty">Chưa có bạn bè nào.<br/>Qua tab "Tìm Bạn" để kết bạn nhé!</div>`;
      return;
    }

    const canInviteRoom = this.currentRoom && this.currentRoom.status === 'waiting';
    this.friendsListEl.innerHTML = '';

    for (const f of this.friends) {
      const p = f.player;
      const tier = p.cosmetic || getCosmeticTierByLevel(p.level);
      const isSelected = this.selectedFriendId === p.id;
      const statusText =
        f.onlineStatus === 'online'
          ? 'Online'
          : f.onlineStatus === 'in_match'
            ? 'Trong trận'
            : 'Offline';

      const card = document.createElement('div');
      card.className = `friend-row ${isSelected ? 'selected' : ''}`;
      card.innerHTML = `
        <div class="friend-row-top friend-inspect-trigger" data-act="inspect" title="Xem hồ sơ & lịch sử đấu">
          <div class="avatar-frame avatar-frame-sm ${tier.cssClass}" style="position:relative;">
            <span class="avatar-frame-icon">${tier.icon}</span>
            <span class="presence-dot status-${f.onlineStatus}" title="${statusText}"></span>
          </div>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:4px;">
              <strong style="font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(p.displayName)}</strong>
              ${f.unreadCount > 0 ? `<span class="notif-dot">${f.unreadCount}</span>` : ''}
            </div>
            <div style="display:flex; align-items:center; gap:6px; margin-top:2px;">
              <span style="font-size:10px; color:${tier.accentHex};">Lv.${p.level}</span>
              ${this.renderStreakBadgeHtml(f)}
            </div>
          </div>
        </div>
        <div class="friend-row-actions">
          <button type="button" class="btn btn-primary friend-act-btn" data-act="chat">💬 Chat</button>
          ${
            f.onlineStatus === 'in_match' && f.roomCode
              ? `<button type="button" class="btn btn-gold friend-act-btn" data-act="spectate">👁️ Xem</button>`
              : ''
          }
          ${
            canInviteRoom && f.onlineStatus !== 'offline'
              ? `<button type="button" class="btn btn-success friend-act-btn" data-act="invite">🎮 Mời chơi</button>`
              : ''
          }
          <button type="button" class="btn btn-ghost friend-act-btn" data-act="remove" title="Hủy kết bạn">✕</button>
        </div>
      `;

      card.querySelector('[data-act="inspect"]').addEventListener('click', () => {
        this.handlers.onInspectProfile?.(p.id);
      });
      card.querySelector('[data-act="chat"]').addEventListener('click', () => {
        this.openChatWith(p.id);
      });
      const specBtn = card.querySelector('[data-act="spectate"]');
      if (specBtn) {
        specBtn.addEventListener('click', () => {
          this.close();
          this.handlers.onSpectateRoom?.(f.roomCode);
        });
      }
      const invBtn = card.querySelector('[data-act="invite"]');
      if (invBtn) {
        invBtn.addEventListener('click', () => {
          this.handlers.onInviteFriend?.(p.id, this.currentRoom.code);
        });
      }
      card.querySelector('[data-act="remove"]').addEventListener('click', async () => {
        await this.handlers.onRemoveFriend?.(f.friendshipId);
      });

      this.friendsListEl.appendChild(card);
    }
  }

  renderDmPane() {
    if (!this.selectedFriendId) {
      this.dmPaneEl.innerHTML = `<div class="dm-empty">💬 Chọn 1 người bạn bên trái để mở khung Chat 1-1 & giữ chuỗi lửa 🔥</div>`;
      return;
    }

    const f = this.friends.find((item) => item.player.id === this.selectedFriendId);
    if (!f) {
      this.dmPaneEl.innerHTML = `<div class="dm-empty">Chọn 1 người bạn để nhắn tin.</div>`;
      return;
    }

    const p = f.player;
    const myLevel = this.profile?.level || 1;
    const tier = p.cosmetic || getCosmeticTierByLevel(p.level);

    const devStreakBtns = this.isDevMode
      ? `
        <div style="display:flex; gap:4px; align-items:center;">
          <button type="button" class="btn btn-bot dm-dev-streak" data-days="1" style="padding:2px 6px; font-size:10px;">+1🔥</button>
          <button type="button" class="btn btn-bot dm-dev-streak" data-days="10" style="padding:2px 6px; font-size:10px;">+10🔥</button>
          <button type="button" class="btn btn-bot dm-dev-streak" data-days="30" style="padding:2px 6px; font-size:10px;">+30🔥</button>
        </div>
      `
      : '';

    const bubblesHtml =
      this.dmMessages.length === 0
        ? `<div class="dm-empty">Hãy gửi lời chào, Sticker Anime hoặc Tin nhắn thoại 🎤 để bắt đầu chuỗi lửa 🔥 cùng ${escapeHtml(p.displayName)}!</div>`
        : this.dmMessages
            .map((m) => {
              const mine = m.senderId === this.profile.id;
              const timeStr = formatTimeHHMM(m.createdAt);
              const metaHtml = `<div class="dm-bubble-meta ${mine ? 'mine' : 'theirs'}">${timeStr ? `<span>${timeStr}</span>` : ''}${mine ? '<span class="dm-read-tick">✓✓</span>' : ''}</div>`;

              const sticker = parseStickerToken(m.content);
              if (sticker) {
                return `
                  <div class="dm-msg-wrap ${mine ? 'mine' : 'theirs'}">
                    <div class="dm-bubble dm-bubble-sticker ${mine ? 'mine' : 'theirs'}">
                      <img class="chat-sticker-img dm-sticker-img" src="${sticker.src}" alt="${escapeHtml(sticker.label)}" title="${escapeHtml(sticker.label)}" loading="lazy" />
                    </div>
                    ${metaHtml}
                  </div>
                `;
              }

              const voice = parseVoiceToken(m.content);
              if (voice) {
                const url = authClient.getVoiceNoteUrl(voice.id);
                return `
                  <div class="dm-msg-wrap ${mine ? 'mine' : 'theirs'}">
                    <div class="dm-bubble dm-bubble-voice ${mine ? 'mine' : 'theirs'}">
                      <div class="voice-note-card">
                        <span class="voice-note-badge">🎤 ${voice.durationSec}s</span>
                        <audio class="voice-note-audio" controls preload="none" src="${escapeHtml(url)}"></audio>
                      </div>
                    </div>
                    ${metaHtml}
                  </div>
                `;
              }

              return `
                <div class="dm-msg-wrap ${mine ? 'mine' : 'theirs'}">
                  <div class="dm-bubble pro-dm-bubble ${mine ? 'mine' : 'theirs'}">${escapeHtml(m.content)}</div>
                  ${metaHtml}
                </div>
              `;
            })
            .join('');

    const activeStickerPack =
      ANIME_STICKER_PACKS.find((pk) => pk.id === this.activeHeroTab) || ANIME_STICKER_PACKS[0];

    const emotePickerHtml = this.showEmotePicker
      ? `
        <div class="dm-emote-tray">
          <div class="dm-picker-tabs">
            <button type="button" class="dm-picker-tab ${this.pickerTab === 'sticker' ? 'active' : ''}" data-ptab="sticker">🎌 Sticker Anime</button>
            <button type="button" class="dm-picker-tab ${this.pickerTab === 'emote' ? 'active' : ''}" data-ptab="emote">😄 Icon Cấp Độ</button>
          </div>
          ${
            this.pickerTab === 'sticker'
              ? `
                <div class="sticker-hero-tabs">
                  ${ANIME_STICKER_PACKS.map(
                    (pk) => `
                      <button type="button" class="sticker-hero-tab ${pk.id === activeStickerPack.id ? 'active' : ''}" data-hero="${pk.id}">
                        ${pk.icon} ${pk.name}
                      </button>
                    `
                  ).join('')}
                </div>
                <div class="sticker-grid-6">
                  ${activeStickerPack.stickers
                    .map(
                      (st) => `
                        <button type="button" class="sticker-pick-btn" data-sticker="${st.id}" title="${st.label}">
                          <img src="${st.src}" alt="${st.label}" loading="lazy" />
                        </button>
                      `
                    )
                    .join('')}
                </div>
              `
              : EMOTE_PACKS.map((pack) => {
                  const unlocked = myLevel >= pack.unlockLevel;
                  return `
                    <div class="dm-emote-group">
                      <div class="dm-emote-label" style="color:${pack.accentHex};">
                        ${pack.name} ${unlocked ? '' : `(🔒 Lv.${pack.unlockLevel})`}
                      </div>
                      <div class="dm-emote-grid">
                        ${pack.emotes
                          .map(
                            (em) => `
                              <button type="button" class="dm-emote-btn ${unlocked ? '' : 'locked'}" data-em="${em}" ${
                                unlocked ? '' : `disabled title="Mở khóa ở Lv.${pack.unlockLevel}"`
                              }>${em}</button>
                            `
                          )
                          .join('')}
                      </div>
                    </div>
                  `;
                }).join('')
          }
        </div>
      `
      : '';

    this.dmPaneEl.innerHTML = `
      <div class="dm-header pro-dm-header">
        <div style="display:flex; align-items:center; gap:8px;">
          <div class="avatar-frame avatar-frame-xs ${tier.cssClass}" style="position:relative;">
            <span class="avatar-frame-icon">${tier.icon}</span>
            <span class="presence-dot status-${f.onlineStatus}"></span>
          </div>
          <div>
            <strong style="font-size:13px;">${escapeHtml(p.displayName)}</strong>
            <div style="display:flex; align-items:center; gap:6px; margin-top:1px;">
              ${this.renderStreakBadgeHtml(f)}
              <span style="font-size:10px; color:#94a3b8;">Kỷ lục: ${f.streakBest || 0} ngày</span>
            </div>
          </div>
        </div>
        ${devStreakBtns}
      </div>

      <div id="dm-scroll" class="dm-scroll pro-dm-scroll">${bubblesHtml}</div>
      ${emotePickerHtml}

      <form id="dm-form" class="dm-form pro-chat-form">
        <button id="dm-btn-emote" type="button" class="chat-tool-btn" title="Sticker Anime & Icon theo Level">🎌</button>
        <button id="dm-btn-voice" type="button" class="chat-tool-btn ${this.recordingVoice ? 'is-recording' : ''}" title="${
          this.recordingVoice ? 'Đang ghi âm... bấm để gửi ngay!' : 'Ghi âm tin nhắn thoại (tối đa 10s)'
        }">${this.recordingVoice ? '⏹️' : '🎤'}</button>
        <input id="dm-input" class="text-input pro-chat-input" type="text" maxlength="300" placeholder="Nhắn cho ${escapeHtml(p.displayName)}..." />
        <button type="submit" class="btn btn-gold pro-send-btn" title="Gửi">➤</button>
      </form>
    `;

    const scrollEl = this.dmPaneEl.querySelector('#dm-scroll');
    scrollEl.scrollTop = scrollEl.scrollHeight;

    this.dmPaneEl.querySelector('#dm-btn-emote').addEventListener('click', () => {
      this.showEmotePicker = !this.showEmotePicker;
      this.renderDmPane();
    });

    const dmVoiceBtn = this.dmPaneEl.querySelector('#dm-btn-voice');
    if (dmVoiceBtn) {
      dmVoiceBtn.addEventListener('click', async () => {
        this.errorEl.textContent = '';
        const targetId = p.id;
        if (!this.recordingVoice) {
          const startRes = await voiceManager.startVoiceNoteRecording(async (upRes) => {
            this.recordingVoice = false;
            if (this.selectedFriendId === targetId) this.renderDmPane();
            await this.sendUploadedVoiceDm(targetId, upRes);
          });
          if (!startRes.ok) {
            this.errorEl.textContent = startRes.error || 'Không mở được Micro.';
            return;
          }
          this.recordingVoice = true;
          this.renderDmPane();
        } else {
          this.recordingVoice = false;
          this.renderDmPane();
          const upRes = await voiceManager.stopVoiceNoteAndUpload();
          await this.sendUploadedVoiceDm(targetId, upRes);
        }
      });
    }

    this.dmPaneEl.querySelectorAll('.dm-picker-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.pickerTab = btn.dataset.ptab;
        this.renderDmPane();
      });
    });

    this.dmPaneEl.querySelectorAll('.sticker-hero-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeHeroTab = btn.dataset.hero;
        this.renderDmPane();
      });
    });

    this.dmPaneEl.querySelectorAll('.sticker-pick-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const sid = btn.dataset.sticker;
        this.showEmotePicker = false;
        await this.handlers.onSendDm?.(p.id, formatStickerToken(sid));
      });
    });

    this.dmPaneEl.querySelectorAll('.dm-emote-btn:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const em = btn.dataset.em;
        this.showEmotePicker = false;
        await this.handlers.onSendDm?.(p.id, em);
      });
    });

    this.dmPaneEl.querySelectorAll('.dm-dev-streak').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await this.handlers.onDevAddStreak?.(p.id, Number(btn.dataset.days));
      });
    });

    this.dmPaneEl.querySelector('#dm-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = this.dmPaneEl.querySelector('#dm-input');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      const res = await this.handlers.onSendDm?.(p.id, text);
      if (res && !res.ok) {
        this.errorEl.textContent = res.error || 'Lỗi gửi tin nhắn.';
      }
    });
  }

  async sendUploadedVoiceDm(receiverId, upRes) {
    if (!upRes?.ok || !upRes.id) {
      this.errorEl.textContent = upRes?.error || 'Không gửi được đoạn ghi âm.';
      return;
    }
    const token = formatVoiceToken(upRes.id, upRes.durationSec || 2);
    const res = await this.handlers.onSendDm?.(receiverId, token);
    if (res && !res.ok) {
      this.errorEl.textContent = res.error || 'Lỗi gửi tin nhắn thoại.';
    }
  }

  renderDiscover() {
    // Kết quả tìm kiếm
    if (this.searchResults.length === 0) {
      this.searchResultsEl.innerHTML = `<div style="font-size:11px; color:#64748b;">Nhập tên hoặc username rồi bấm Tìm kiếm.</div>`;
    } else {
      this.searchResultsEl.innerHTML = '';
      for (const u of this.searchResults) {
        const tier = u.cosmetic || getCosmeticTierByLevel(u.level);
        const row = document.createElement('div');
        row.className = 'discover-row';

        let btnHtml = '';
        if (u.relation === 'accepted') {
          btnHtml = `<span class="reward-pill sp">✓ Bạn bè</span>`;
        } else if (u.relation === 'pending_sent') {
          btnHtml = `<span class="reward-pill exp">⏳ Đã gửi</span>`;
        } else if (u.relation === 'pending_received') {
          btnHtml = `<button type="button" class="btn btn-success" data-accept-id="${u.friendshipId}" style="padding:5px 10px; font-size:11px;">✓ Chấp nhận</button>`;
        } else {
          btnHtml = `<button type="button" class="btn btn-primary" data-req-id="${u.id}" style="padding:5px 10px; font-size:11px;">➕ Kết bạn</button>`;
        }

        row.innerHTML = `
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="avatar-frame avatar-frame-xs ${tier.cssClass}">
              <span class="avatar-frame-icon">${tier.icon}</span>
            </div>
            <div>
              <strong style="font-size:12px;">${escapeHtml(u.displayName)}</strong>
              <span style="font-size:10px; color:#94a3b8;">@${escapeHtml(u.username)} • Lv.${u.level}</span>
            </div>
          </div>
          <div>${btnHtml}</div>
        `;

        const reqBtn = row.querySelector('[data-req-id]');
        if (reqBtn) {
          reqBtn.addEventListener('click', async () => {
            const res = await this.handlers.onSendFriendRequest?.(u.id);
            if (res?.ok) {
              u.relation = 'pending_sent';
              this.renderDiscover();
            } else {
              this.errorEl.textContent = res?.error || 'Không gửi được lời mời.';
            }
          });
        }
        const accBtn = row.querySelector('[data-accept-id]');
        if (accBtn) {
          accBtn.addEventListener('click', async () => {
            await this.handlers.onRespondRequest?.(u.friendshipId, 'accept');
          });
        }

        this.searchResultsEl.appendChild(row);
      }
    }

    // Lời mời đang chờ
    if (this.incomingRequests.length === 0) {
      this.incomingListEl.innerHTML = `<div style="font-size:11px; color:#64748b;">Không có lời mời kết bạn nào.</div>`;
    } else {
      this.incomingListEl.innerHTML = '';
      for (const req of this.incomingRequests) {
        const p = req.player;
        const tier = p.cosmetic || getCosmeticTierByLevel(p.level);
        const row = document.createElement('div');
        row.className = 'discover-row';
        row.innerHTML = `
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="avatar-frame avatar-frame-xs ${tier.cssClass}">
              <span class="avatar-frame-icon">${tier.icon}</span>
            </div>
            <div>
              <strong style="font-size:12px;">${escapeHtml(p.displayName)}</strong>
              <span style="font-size:10px; color:${tier.accentHex};">Lv.${p.level} • ${tier.title}</span>
            </div>
          </div>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn-success" data-act="accept" style="padding:5px 10px; font-size:11px;">✓ Chấp nhận</button>
            <button type="button" class="btn btn-ghost" data-act="decline" style="padding:5px 10px; font-size:11px;">✕ Từ chối</button>
          </div>
        `;
        row.querySelector('[data-act="accept"]').addEventListener('click', () => {
          this.handlers.onRespondRequest?.(req.friendshipId, 'accept');
        });
        row.querySelector('[data-act="decline"]').addEventListener('click', () => {
          this.handlers.onRespondRequest?.(req.friendshipId, 'decline');
        });
        this.incomingListEl.appendChild(row);
      }
    }
  }

  /**
   * Hiển thị Toast mời vào phòng nổi góc trên phải với 2 nút "Vào ngay" & "Bỏ qua".
   */
  showRoomInvite(invite) {
    const card = document.createElement('div');
    card.className = 'glass invite-toast-card';
    card.innerHTML = `
      <div style="font-size:13px; font-weight:800; color:#fde047;">🎮 Lời mời vào phòng!</div>
      <div style="font-size:12px; color:#e2e8f0;">
        <strong>${escapeHtml(invite.fromName)}</strong> mời bạn vào phòng
        <strong style="color:#38bdf8;">${escapeHtml(invite.roomCode)}</strong>
        ${invite.balancedMode ? ' (⚖️ Cân Bằng)' : ''}
      </div>
      <div style="display:flex; gap:8px; margin-top:4px;">
        <button type="button" class="btn btn-success" data-act="join" style="flex:1; padding:6px 10px; font-size:12px;">✓ Vào ngay</button>
        <button type="button" class="btn btn-ghost" data-act="ignore" style="padding:6px 10px; font-size:12px;">Bỏ qua</button>
      </div>
    `;

    const dismiss = () => card.remove();
    const timer = setTimeout(dismiss, 15000);

    card.querySelector('[data-act="join"]').addEventListener('click', () => {
      clearTimeout(timer);
      dismiss();
      this.handlers.onAcceptRoomInvite?.(invite.roomCode);
    });
    card.querySelector('[data-act="ignore"]').addEventListener('click', () => {
      clearTimeout(timer);
      dismiss();
    });

    this.inviteStage.appendChild(card);
  }
}
