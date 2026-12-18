import { FACTIONS } from '../../../shared/factions.js';
import { getSkillDef } from '../../../shared/skills.js';

export class SkillCutIn {
  constructor() {
    this.activeEl = null;
    this.cleanupTimer = null;
  }

  /**
   * Hiển thị lớp phủ Cut-in điện ảnh 0.85s cho cả Skill 1 và Skill 2.
   * Nếu chưa có ảnh skill2_<faction>.png thì hiển thị khung thẻ thiết kế đẹp theo màu phe.
   */
  play(factionId, skillSlot = 1) {
    const faction = FACTIONS[factionId];
    if (!faction) return;
    const skillDef = getSkillDef(factionId, skillSlot);
    const cardImage = skillDef?.cardImage || faction.cardImage;

    this.clear();

    const overlay = document.createElement('div');
    overlay.className = 'skill-cutin-overlay';
    overlay.style.setProperty('--cutin-color', faction.hexColor);

    overlay.innerHTML = `
      <div class="skill-cutin-slash"></div>
      <div class="skill-cutin-card-wrap" style="background: linear-gradient(155deg, ${faction.hexColor}cc, #090e1c 82%);">
        <div class="skill-cutin-fallback">
          <div class="skill-cutin-fallback-icon">${skillDef?.icon || faction.icon}</div>
          <div class="skill-cutin-fallback-faction">${faction.shortName}</div>
          <div class="skill-cutin-fallback-name">${skillDef?.name || faction.ultimateName}</div>
        </div>
        <img src="${cardImage}" alt="${skillDef?.name || faction.ultimateName}" onerror="this.style.display='none'" />
      </div>
    `;

    document.body.appendChild(overlay);
    this.activeEl = overlay;

    this.cleanupTimer = setTimeout(() => {
      this.clear();
    }, 860);
  }

  clear() {
    if (this.cleanupTimer) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.activeEl) {
      this.activeEl.remove();
      this.activeEl = null;
    }
  }
}
