import { FACTIONS } from '../../../shared/factions.js';

export class SkillCutIn {
  constructor() {
    this.activeEl = null;
    this.cleanupTimer = null;
  }

  /**
   * Hiển thị lớp phủ Cut-in điện ảnh trong 0.85 giây:
   * nền tối vignette, vệt sáng chéo theo màu phe quét ngang màn hình,
   * và lá bài tuyệt kỹ phóng to lướt qua giữa màn hình phát hào quang.
   */
  play(factionId) {
    const faction = FACTIONS[factionId];
    if (!faction) return;

    this.clear();

    const overlay = document.createElement('div');
    overlay.className = 'skill-cutin-overlay';
    overlay.style.setProperty('--cutin-color', faction.hexColor);

    overlay.innerHTML = `
      <div class="skill-cutin-slash"></div>
      <div class="skill-cutin-card-wrap">
        <img src="${faction.cardImage}" alt="${faction.ultimateName}" />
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
