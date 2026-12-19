import { FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import {
  createDefaultFactionMastery,
  createDefaultSkillLevels,
  getFactionSkills,
  MAX_SKILL_LEVEL,
  SKILL_SLOT_2_UNLOCK_LEVEL,
} from '../../../shared/skills.js';

export class SkillUpgradeUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeFactionId = FACTION_LIST[0].id;
    this.profile = null;
    this.skillLevels = createDefaultSkillLevels();
    this.factions = createDefaultFactionMastery();
    this.busy = false;

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'skill-upgrade-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass skill-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>⚡ Kho Kỹ Năng Tứ Giới</h2>
            <div id="skill-modal-meta" class="skill-modal-meta"></div>
          </div>
          <button id="skill-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
        </div>

        <div id="skill-faction-tabs" class="skill-faction-tabs"></div>
        <div id="skill-upgrade-grid" class="skill-upgrade-grid"></div>
        <div id="skill-modal-error" class="lobby-error"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.metaEl = overlay.querySelector('#skill-modal-meta');
    this.tabsEl = overlay.querySelector('#skill-faction-tabs');
    this.gridEl = overlay.querySelector('#skill-upgrade-grid');
    this.errorEl = overlay.querySelector('#skill-modal-error');

    overlay.querySelector('#skill-btn-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
  }

  setState({ profile, skillLevels, factions }) {
    this.profile = profile || null;
    this.skillLevels = skillLevels || createDefaultSkillLevels();
    if (factions) {
      this.factions = factions;
    } else if (!this.profile) {
      this.factions = createDefaultFactionMastery();
    }
    if (!this.modalEl.classList.contains('hidden')) {
      this.render();
    }
  }

  open() {
    this.errorEl.textContent = '';
    this.render();
    this.modalEl.classList.remove('hidden');
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  render() {
    const accountLevel = this.profile?.level || 1;
    const sharedSkillPoints = this.profile?.skillPoints || 0;
    const isGuest = !this.profile;
    const activeFaction = FACTIONS[this.activeFactionId];
    const fm = this.factions?.[this.activeFactionId] || {
      level: 1,
      exp: 0,
      nextLevelExp: 80,
      skillPoints: 0,
      matches: 0,
      wins: 0,
    };
    const totalUsablePoints = (fm.skillPoints || 0) + sharedSkillPoints;
    const fmPct = Math.min(100, Math.round((fm.exp / Math.max(1, fm.nextLevelExp || 80)) * 100));

    this.metaEl.innerHTML = isGuest
      ? `<span>Chế độ Khách — Đăng nhập để cày riêng 4 Giới (chơi giới nào lên cấp giới đó) & nâng kỹ năng vĩnh viễn.</span>`
      : `
        <span class="level-badge" style="font-size:11px; padding:2px 8px; border-color:${activeFaction.hexColor};">
          ${activeFaction.icon} ${activeFaction.shortName} Lv.${fm.level}
        </span>
        <span class="skill-pts-badge">✦ ${fm.skillPoints || 0} ĐKN ${activeFaction.shortName}</span>
        ${sharedSkillPoints > 0 ? `<span class="skill-pts-badge" style="opacity:0.82;">+${sharedSkillPoints} ĐKN Chung</span>` : ''}
        <span style="color:#94a3b8; font-size:11px;">EXP giới: ${fm.exp}/${fm.nextLevelExp} (${fmPct}%) • Mở Skill 2 ở Giới Lv.${SKILL_SLOT_2_UNLOCK_LEVEL}</span>
        ${
          typeof window !== 'undefined' &&
          new URLSearchParams(window.location.search).get('dev') === '1'
            ? `<button id="skill-dev-grant-btn" type="button" class="btn btn-bot" style="padding:3px 9px; font-size:11px;">⚡ +EXP & ĐKN 4 Giới</button>`
            : ''
        }
      `;

    const devBtn = this.metaEl.querySelector('#skill-dev-grant-btn');
    if (devBtn) {
      devBtn.addEventListener('click', () => this.handlers.onDevGrantProgress?.());
    }

    // 4 tab theo 4 phe kèm Cấp riêng của từng giới
    this.tabsEl.innerHTML = '';
    for (const f of FACTION_LIST) {
      const fInfo = this.factions?.[f.id] || { level: 1, skillPoints: 0 };
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `skill-tab-btn ${this.activeFactionId === f.id ? 'active' : ''}`;
      if (this.activeFactionId === f.id) {
        btn.style.borderColor = f.hexColor;
        btn.style.color = f.hexColor;
      }
      btn.textContent = `${f.icon} ${f.shortName} (Lv.${fInfo.level})`;
      btn.addEventListener('click', () => {
        this.activeFactionId = f.id;
        this.errorEl.textContent = '';
        this.render();
      });
      this.tabsEl.appendChild(btn);
    }

    // 2 thẻ kỹ năng của phe đang chọn
    const faction = FACTIONS[this.activeFactionId];
    const skills = getFactionSkills(this.activeFactionId);
    this.gridEl.innerHTML = '';

    for (const sk of skills) {
      const curLv = this.skillLevels?.[this.activeFactionId]?.[sk.slot] || 1;
      const isLocked = sk.slot === 2 && fm.level < sk.unlockLevel;
      const isMax = curLv >= MAX_SKILL_LEVEL;
      const canUpgrade = !isGuest && !isLocked && !isMax && totalUsablePoints >= 1 && !this.busy;

      const curStats = sk.statLines(curLv);
      const nextStats = !isMax ? sk.statLines(curLv + 1) : null;

      const statsHtml = curStats
        .map((st, idx) => {
          const nextVal = nextStats?.[idx]?.value;
          const arrowHtml =
            nextVal && nextVal !== st.value
              ? ` <span style="color:#34d399; font-weight:800;">→ ${nextVal}</span>`
              : '';
          return `
            <div class="skill-stat-row">
              <span>${st.label}</span>
              <span><strong>${st.value}</strong>${arrowHtml}</span>
            </div>
          `;
        })
        .join('');

      const card = document.createElement('div');
      card.className = `skill-upgrade-card ${isLocked ? 'locked' : ''}`;
      card.style.borderColor = isLocked ? '' : `${faction.hexColor}66`;

      card.innerHTML = `
        <div class="skill-upgrade-head">
          <div class="skill-upgrade-thumb" style="background: linear-gradient(145deg, ${faction.hexColor}55, #090e1c 88%);">
            <img src="${sk.cardImage}" alt="${sk.name}" onerror="this.style.display='none'" />
            <span class="skill-fallback-icon">${sk.icon}</span>
            ${isLocked ? `<div class="skill-thumb-lock">🔒 Lv.${sk.unlockLevel}</div>` : ''}
          </div>
          <div style="flex:1; display:flex; flex-direction:column; gap:4px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
              <span style="font-size:11px; color:#94a3b8; font-weight:700;">KỸ NĂNG ${sk.slot} • ${sk.rageCost} NỘ</span>
              <span class="skill-lv-pill" style="background:${faction.hexColor}33; color:${faction.hexColor};">Lv.${curLv}/${MAX_SKILL_LEVEL}</span>
            </div>
            <div style="font-size:15px; font-weight:800; color:${faction.hexColor};">${sk.icon} ${sk.name}</div>
            <div style="font-size:11px; color:#cbd5e1; line-height:1.35;">${sk.shortDesc}</div>
            <div class="skill-lv-bar">
              <div class="skill-lv-bar-fill" style="width:${(curLv / MAX_SKILL_LEVEL) * 100}%; background:${faction.hexColor};"></div>
            </div>
          </div>
        </div>

        <div class="skill-stats-box">${statsHtml}</div>

        <button type="button" class="btn ${canUpgrade ? 'btn-gold' : 'btn-ghost'} skill-btn-up" ${
          canUpgrade ? '' : 'disabled'
        }>
          ${
            isGuest
              ? '🔑 Đăng nhập để nâng cấp'
              : isLocked
                ? `🔒 Cày ${faction.shortName} lên Lv.${sk.unlockLevel}`
                : isMax
                  ? '✦ Đã đạt cấp tối đa (Lv.5)'
                  : totalUsablePoints < 1
                    ? `Thiếu ĐKN ${faction.shortName} (cày thêm trận)`
                    : `⬆️ Nâng Cấp lên Lv.${curLv + 1} (-1 Điểm)`
          }
        </button>
      `;

      const upBtn = card.querySelector('.skill-btn-up');
      if (canUpgrade) {
        upBtn.addEventListener('click', async () => {
          this.busy = true;
          this.errorEl.textContent = '';
          this.render();
          const res = await this.handlers.onUpgradeSkill?.(this.activeFactionId, sk.slot);
          this.busy = false;
          if (!res?.ok) {
            this.errorEl.textContent = res?.error || 'Nâng cấp thất bại.';
          }
          this.render();
        });
      }

      this.gridEl.appendChild(card);
    }
  }
}
