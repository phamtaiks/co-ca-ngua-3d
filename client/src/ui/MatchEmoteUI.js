import { EMOTE_PACKS, QUICK_CHAT_PHRASES } from '../../../shared/social.js';

export class MatchEmoteUI {
  constructor(popoverHostEl, triggerBtnEl, handlers) {
    this.popoverHostEl = popoverHostEl;
    this.triggerBtnEl = triggerBtnEl;
    this.handlers = handlers;
    this.activeTab = 'text'; // 'text' | 'emote'
    this.accountLevel = 1;
    this.isOpen = false;

    this.createPopover();
    this.bindEvents();
  }

  createPopover() {
    const el = document.createElement('div');
    el.id = 'match-emote-popover';
    el.className = 'glass match-emote-popover hidden';
    el.innerHTML = `
      <div class="me-tabs">
        <button type="button" class="me-tab-btn active" data-tab="text">💬 Chat Nhanh</button>
        <button type="button" class="me-tab-btn" data-tab="emote">😄 Icon Cấp Độ</button>
      </div>
      <div id="me-content" class="me-content"></div>
    `;

    this.popoverHostEl.appendChild(el);
    this.popoverEl = el;
    this.contentEl = el.querySelector('#me-content');
    this.tabBtns = el.querySelectorAll('.me-tab-btn');
  }

  bindEvents() {
    this.triggerBtnEl.addEventListener('click', () => {
      this.toggle();
    });

    this.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this.render();
      });
    });
  }

  setAccountLevel(level = 1) {
    this.accountLevel = Math.max(1, Number(level) || 1);
    if (this.isOpen) this.render();
  }

  toggle(force = null) {
    this.isOpen = force === null ? !this.isOpen : Boolean(force);
    this.popoverEl.classList.toggle('hidden', !this.isOpen);
    if (this.isOpen) {
      this.handlers.onOpen?.();
      this.render();
    }
  }

  close() {
    this.toggle(false);
  }

  render() {
    this.tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === this.activeTab));

    if (this.activeTab === 'text') {
      this.contentEl.innerHTML = `<div class="me-phrases-list">${QUICK_CHAT_PHRASES.map(
        (phrase) => `<button type="button" class="me-phrase-btn">${phrase}</button>`
      ).join('')}</div>`;

      this.contentEl.querySelectorAll('.me-phrase-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.handlers.onSendMatchEmote?.({ kind: 'text', value: btn.textContent });
          this.close();
        });
      });
      return;
    }

    this.contentEl.innerHTML = EMOTE_PACKS.map((pack) => {
      const unlocked = this.accountLevel >= pack.unlockLevel;
      return `
        <div class="dm-emote-group">
          <div class="dm-emote-label" style="color:${pack.accentHex};">
            ${pack.name} ${unlocked ? '' : `• 🔒 Lv.${pack.unlockLevel}`}
          </div>
          <div class="me-emote-grid">
            ${pack.emotes
              .map(
                (em) => `
                  <button type="button" class="me-emote-btn ${unlocked ? '' : 'locked'}" data-em="${em}" ${
                    unlocked ? '' : `disabled title="Mở khóa ở Lv.${pack.unlockLevel}"`
                  }>${em}</button>
                `
              )
              .join('')}
          </div>
        </div>
      `;
    }).join('');

    this.contentEl.querySelectorAll('.me-emote-btn:not(:disabled)').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onSendMatchEmote?.({ kind: 'emote', value: btn.dataset.em });
        this.close();
      });
    });
  }
}
