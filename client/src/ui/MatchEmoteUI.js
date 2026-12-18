import {
  ANIME_STICKER_PACKS,
  EMOTE_PACKS,
  QUICK_CHAT_PHRASES,
} from '../../../shared/social.js';

export class MatchEmoteUI {
  constructor(popoverHostEl, triggerBtnEl, handlers) {
    this.popoverHostEl = popoverHostEl;
    this.triggerBtnEl = triggerBtnEl;
    this.handlers = handlers;
    this.activeTab = 'sticker'; // 'sticker' | 'text' | 'emote'
    this.activeHeroTab = ANIME_STICKER_PACKS[0].id;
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
        <button type="button" class="me-tab-btn active" data-tab="sticker">🎌 Anime</button>
        <button type="button" class="me-tab-btn" data-tab="text">💬 Chat</button>
        <button type="button" class="me-tab-btn" data-tab="emote">😄 Icon</button>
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

    if (this.activeTab === 'sticker') {
      const pack =
        ANIME_STICKER_PACKS.find((p) => p.id === this.activeHeroTab) || ANIME_STICKER_PACKS[0];
      this.contentEl.innerHTML = `
        <div class="sticker-hero-tabs">
          ${ANIME_STICKER_PACKS.map(
            (p) => `
              <button type="button" class="sticker-hero-tab ${p.id === pack.id ? 'active' : ''}" data-hero="${p.id}">
                ${p.icon} ${p.name}
              </button>
            `
          ).join('')}
        </div>
        <div class="sticker-grid-3">
          ${pack.stickers
            .map(
              (st) => `
                <button type="button" class="sticker-pick-btn" data-sticker="${st.id}" title="${st.label}">
                  <img src="${st.src}" alt="${st.label}" loading="lazy" />
                </button>
              `
            )
            .join('')}
        </div>
      `;

      this.contentEl.querySelectorAll('.sticker-hero-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.activeHeroTab = btn.dataset.hero;
          this.render();
        });
      });

      this.contentEl.querySelectorAll('.sticker-pick-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.handlers.onSendMatchEmote?.({ kind: 'sticker', value: btn.dataset.sticker });
          this.close();
        });
      });
      return;
    }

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
