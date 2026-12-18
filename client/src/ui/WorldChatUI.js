import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class WorldChatUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.messages = [];
    this.collapsed = true;
    this.unreadWhileCollapsed = 0;
    this.currentProfile = null;
    this.openPopupSenderId = null;

    this.createWidget();
    this.bindEvents();
  }

  createWidget() {
    const el = document.createElement('div');
    el.id = 'world-chat-drawer';
    el.className = 'glass world-chat-drawer collapsed';
    el.innerHTML = `
      <div class="world-chat-header" id="wc-toggle-header">
        <div style="display:flex; align-items:center; gap:7px;">
          <span>🌍 Chat Thế Giới</span>
          <span id="wc-unread-dot" class="notif-dot hidden">0</span>
        </div>
        <button id="wc-toggle-btn" type="button" class="wc-toggle-btn">▴</button>
      </div>

      <div id="wc-body" class="world-chat-body hidden">
        <div id="wc-messages" class="world-chat-messages"></div>
        <div id="wc-error" class="wc-error"></div>
        <form id="wc-form" class="world-chat-form">
          <input id="wc-input" class="text-input" type="text" maxlength="200" placeholder="Nhắn tin toàn server..." style="padding:7px 10px; font-size:12px;" />
          <button id="wc-send-btn" type="submit" class="btn btn-primary" style="padding:7px 12px; font-size:12px;">Gửi</button>
        </form>
      </div>
    `;

    document.body.appendChild(el);
    this.rootEl = el;
    this.headerEl = el.querySelector('#wc-toggle-header');
    this.toggleBtn = el.querySelector('#wc-toggle-btn');
    this.unreadDot = el.querySelector('#wc-unread-dot');
    this.bodyEl = el.querySelector('#wc-body');
    this.messagesEl = el.querySelector('#wc-messages');
    this.errorEl = el.querySelector('#wc-error');
    this.formEl = el.querySelector('#wc-form');
    this.inputEl = el.querySelector('#wc-input');
    this.sendBtn = el.querySelector('#wc-send-btn');
  }

  bindEvents() {
    this.headerEl.addEventListener('click', () => {
      this.setCollapsed(!this.collapsed);
    });

    this.formEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.errorEl.textContent = '';
      if (!this.currentProfile) {
        this.errorEl.textContent = 'Hãy đăng nhập để nhắn Chat Thế Giới!';
        return;
      }
      const text = this.inputEl.value.trim();
      if (!text) return;

      this.sendBtn.disabled = true;
      const res = await this.handlers.onSendMessage?.(text);
      this.sendBtn.disabled = false;

      if (res?.ok) {
        this.inputEl.value = '';
      } else {
        this.errorEl.textContent = res?.error || 'Không gửi được tin nhắn.';
      }
    });

    this.messagesEl.addEventListener('click', (e) => {
      const inspectBtn = e.target.closest('[data-inspect-id]');
      if (inspectBtn) {
        const pid = inspectBtn.dataset.inspectId;
        this.openPopupSenderId = null;
        this.renderMessages();
        this.handlers.onInspectProfile?.(pid);
        return;
      }

      const addBtn = e.target.closest('[data-add-friend-id]');
      if (addBtn) {
        const pid = addBtn.dataset.addFriendId;
        this.openPopupSenderId = null;
        this.renderMessages();
        this.handlers.onQuickAddFriend?.(pid);
        return;
      }

      const senderBtn = e.target.closest('[data-sender-id]');
      if (senderBtn) {
        const sid = senderBtn.dataset.senderId;
        if (!sid) return;
        this.openPopupSenderId = this.openPopupSenderId === sid ? null : sid;
        this.renderMessages();
      }
    });
  }

  setCollapsed(flag) {
    this.collapsed = Boolean(flag);
    this.rootEl.classList.toggle('collapsed', this.collapsed);
    this.bodyEl.classList.toggle('hidden', this.collapsed);
    this.toggleBtn.textContent = this.collapsed ? '▴' : '▾';
    if (!this.collapsed) {
      this.unreadWhileCollapsed = 0;
      this.unreadDot.classList.add('hidden');
      this.scrollToBottom();
    }
  }

  setVisible(visible) {
    this.rootEl.classList.toggle('hidden', !visible);
  }

  setProfile(profile) {
    this.currentProfile = profile || null;
    this.inputEl.placeholder = this.currentProfile
      ? 'Nhắn Chat Thế Giới (3s/tin)...'
      : 'Đăng nhập để tham gia Chat Thế Giới...';
    this.inputEl.disabled = !this.currentProfile;
    this.sendBtn.disabled = !this.currentProfile;
  }

  setMessages(messages = []) {
    this.messages = Array.isArray(messages) ? messages.slice(-60) : [];
    this.renderMessages();
    this.scrollToBottom();
  }

  appendMessage(msg) {
    if (!msg) return;
    if (this.messages.some((m) => m.id === msg.id)) return;
    this.messages.push(msg);
    if (this.messages.length > 60) this.messages.shift();
    this.renderMessages();

    if (this.collapsed) {
      this.unreadWhileCollapsed += 1;
      this.unreadDot.textContent = String(this.unreadWhileCollapsed);
      this.unreadDot.classList.remove('hidden');
    } else {
      this.scrollToBottom();
    }
  }

  scrollToBottom() {
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  renderMessages() {
    if (this.messages.length === 0) {
      this.messagesEl.innerHTML = `<div style="font-size:11px; color:#64748b; text-align:center; padding:18px 0;">Chưa có tin nhắn nào. Hãy là người mở lời!</div>`;
      return;
    }

    this.messagesEl.innerHTML = this.messages
      .map((m) => {
        const s = m.sender || {};
        const tier = s.cosmetic || getCosmeticTierByLevel(s.level || 1);
        const canMenu = Boolean(s.id);
        const showMenu = canMenu && this.openPopupSenderId === s.id;
        const canAddFriend = this.currentProfile && s.id && s.id !== this.currentProfile.id;
        return `
          <div class="wc-msg-row">
            <div class="avatar-frame avatar-frame-xs ${tier.cssClass}" title="${tier.frameName}">
              <span class="avatar-frame-icon">${tier.icon}</span>
            </div>
            <div class="wc-msg-content">
              <div class="wc-msg-head">
                <button type="button" class="wc-sender-btn" data-sender-id="${escapeHtml(s.id || '')}" style="color:${tier.accentHex};">
                  [Lv.${s.level || 1}] ${escapeHtml(s.displayName || 'Chiến Binh')}
                </button>
                ${
                  showMenu
                    ? `<button type="button" class="wc-add-friend-pill" data-inspect-id="${escapeHtml(s.id)}">🪪 Hồ sơ</button>${
                        canAddFriend
                          ? `<button type="button" class="wc-add-friend-pill" data-add-friend-id="${escapeHtml(s.id)}">➕ Kết bạn</button>`
                          : ''
                      }`
                    : ''
                }
              </div>
              <div class="wc-msg-text">${escapeHtml(m.content)}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }
}
