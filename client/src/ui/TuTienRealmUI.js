import {
  calculateHeroStats,
  calculateTeamPower,
  ELEMENTS,
  getHeroDef,
  getHeroUpgradeCost,
  MAX_HERO_LEVEL,
  MAX_HERO_SKILL_LEVEL,
  MAX_HERO_STARS,
  SUMMON_COSTS,
  TUTIEN_HERO_LIST,
} from '../../../shared/tutienHeroes.js';
import { HARVEST_COOLDOWN_SECONDS } from '../../../shared/multiverse.js';
import { audioManager } from '../core/audioManager.js';
import { TuTienBattleView } from './TuTienBattleView.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStars(n = 1) {
  const s = Math.max(1, Math.min(5, Number(n) || 1));
  return '★'.repeat(s) + '☆'.repeat(5 - s);
}

/**
 * Giao diện 4 Tab hoàn chỉnh của Tu Tiên Giới bên trong RealmViewUI:
 * 1. Đấu Đài (Đội hình 3v3, Lực Chiến, Leo Tháp, Luận Kiếm PvP, Tụ Linh Nhanh)
 * 2. Tướng & Đội Hình (8 Tiên Tướng SR/SSR, Ngũ Hành, Nâng Cấp/Kỹ Năng/Sao, Xếp đội 1-3)
 * 3. Triệu Hồi (Gacha x1 / x5 + Hoạt ảnh lật thẻ vàng/tím)
 * 4. Bảng Phong Thần (Top Tháp Luyện Tiên & Top Luận Kiếm)
 */
export class TuTienRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;
    this.activeTab = 'arena'; // 'arena' | 'heroes' | 'summon' | 'leaderboard'
    this.lbType = 'tower'; // 'tower' | 'arena'
    this.isLoggedIn = false;
    this.state = null; // { heroes, progress, teamPower, spiritStones, timeShards }
    this.mvProfile = null;
    this.selectedHeroId = 'kiem_tien';
    this.lastSummonPulls = null;
    this.lbEntries = [];
    this.busy = false;
    this.statusMsg = '';
    this.statusIsErr = false;
    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';

    this.battleView = new TuTienBattleView({
      onClose: () => this.render(),
      onBattleAgain: (mode) => this.handleStartBattle(mode),
    });
  }

  setContext({ isLoggedIn, mvProfile }) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
    if (this.state && mvProfile) {
      this.state.spiritStones = mvProfile.spiritStones ?? this.state.spiritStones;
      this.state.timeShards = mvProfile.timeShards ?? this.state.timeShards;
    }
  }

  setMessage(text, isError = false) {
    this.statusMsg = text || '';
    this.statusIsErr = Boolean(isError);
  }

  async openAndLoad() {
    this.setMessage('');
    this.render();
    if (this.isLoggedIn) {
      const res = await this.handlers.onFetchState?.();
      if (res?.ok) {
        this.state = res;
        this.render();
      }
    }
  }

  destroyActiveBattle() {
    this.battleView.close();
  }

  getHarvestCooldownLeft() {
    const lastAt = Number(this.mvProfile?.lastHarvestMap?.tutien) || 0;
    if (!lastAt) return 0;
    const elapsed = Math.floor((Date.now() - lastAt) / 1000);
    return Math.max(0, HARVEST_COOLDOWN_SECONDS - elapsed);
  }

  render() {
    if (!this.mountEl) return;

    if (!this.isLoggedIn) {
      this.mountEl.innerHTML = `
        <div class="glass tt-guest-panel">
          <h3>⚔️ Tu Tiên Giới — Thẻ Bài Đấu Tướng 3v3</h3>
          <p>Đăng nhập để nhận ngay <strong>3 Tiên Tướng tân thủ</strong> (Lý Thanh Vân, Bạch Tố Trinh, Huyền Vũ Tôn), triệu hồi SSR, Leo Tháp Luyện Tiên & Luận Kiếm PvP!</p>
          <button id="tt-btn-login" type="button" class="btn btn-gold">🔑 Đăng nhập / Đăng ký ngay</button>
        </div>
      `;
      this.mountEl.querySelector('#tt-btn-login')?.addEventListener('click', () => {
        this.handlers.onRequireLogin?.();
      });
      return;
    }

    if (!this.state) {
      this.mountEl.innerHTML = `<div class="glass tt-guest-panel">⏳ Đang khai mở Linh Đài Tu Tiên...</div>`;
      return;
    }

    const tabs = [
      { id: 'arena', label: '⚔️ Đấu Đài' },
      { id: 'heroes', label: '🎴 Tướng & Đội Hình' },
      { id: 'summon', label: '✨ Triệu Hồi' },
      { id: 'leaderboard', label: '📜 Bảng Phong Thần' },
    ];

    const devBtnHtml = this.isDevMode
      ? `<button id="tt-btn-dev-stones" type="button" class="btn btn-bot" style="padding:6px 11px; font-size:11.5px;">⚡ +500 Linh Thạch 💎</button>`
      : '';

    this.mountEl.innerHTML = `
      <div class="tt-main-wrap">
        <div class="tt-tabs-bar">
          <div class="tt-tabs-left">
            ${tabs
              .map(
                (t) =>
                  `<button type="button" class="tt-tab-btn ${this.activeTab === t.id ? 'active' : ''}" data-tt-tab="${t.id}">${t.label}</button>`
              )
              .join('')}
          </div>
          ${devBtnHtml}
        </div>

        <div id="tt-tab-content" class="tt-tab-content"></div>
        <div id="tt-status-line" class="shop-status-msg ${this.statusIsErr ? 'err' : 'ok'}">${escapeHtml(
      this.statusMsg
    )}</div>
      </div>
    `;

    this.mountEl.querySelectorAll('[data-tt-tab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.activeTab = btn.dataset.ttTab;
        this.setMessage('');
        if (this.activeTab === 'leaderboard') {
          await this.loadLeaderboard(this.lbType);
        }
        this.render();
      });
    });

    this.mountEl.querySelector('#tt-btn-dev-stones')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevAddStones?.(500);
      if (res?.ok) {
        this.state = res;
        audioManager.play('realm_harvest');
        this.setMessage('⚡ [DEV] Đã cộng +500 Linh Thạch 💎!', false);
        this.render();
      }
    });

    const contentEl = this.mountEl.querySelector('#tt-tab-content');
    if (this.activeTab === 'arena') this.renderArenaTab(contentEl);
    else if (this.activeTab === 'heroes') this.renderHeroesTab(contentEl);
    else if (this.activeTab === 'summon') this.renderSummonTab(contentEl);
    else this.renderLeaderboardTab(contentEl);
  }

  renderArenaTab(container) {
    const { heroes, progress, teamPower } = this.state;
    const slots = progress.teamSlots || [];
    const isBossFloor = progress.towerFloor % 5 === 0;
    const cdLeft = this.getHarvestCooldownLeft();

    const teamCardsHtml = [0, 1, 2]
      .map((idx) => {
        const hid = slots[idx];
        const def = hid ? getHeroDef(hid) : null;
        const st = hid ? heroes[hid] : null;
        if (!def || !st) {
          return `<div class="tt-slot-empty">Vị trí #${idx + 1}<br/><small>Chưa xếp tướng</small></div>`;
        }
        const calc = calculateHeroStats(def, st);
        const elMeta = ELEMENTS[def.element];
        return `
          <div class="tt-mini-hero rarity-${def.rarity.toLowerCase()}" style="background:${def.cardGradient};" data-jump-hero="${def.id}">
            <div class="tt-mini-top">
              <span style="color:${elMeta.colorHex};">${elMeta.icon} ${elMeta.name}</span>
              <span class="tt-rar-tag ${def.rarity.toLowerCase()}">${def.rarity}</span>
            </div>
            <div class="tt-mini-icon">${def.icon}</div>
            <div class="tt-mini-name">${def.name}</div>
            <div class="tt-mini-sub">Lv.${st.level} • <span style="color:#fde047;">${renderStars(st.stars)}</span></div>
            <div class="tt-mini-pwr">⚡ ${calc.power.toLocaleString('vi-VN')}</div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="tt-arena-layout">
        <section class="glass tt-panel">
          <div class="tt-panel-head">
            <div>
              <strong>⚔️ Đội Hình Xuất Chiến 3v3</strong>
              <div style="font-size:11.5px; color:#94a3b8;">Ngũ Hành: Kim &gt; Mộc &gt; Thổ &gt; Thủy &gt; Hỏa &gt; Kim (Khắc hệ +20% Sát Thương)</div>
            </div>
            <span class="tt-power-pill">⚡ Lực Chiến: ${Number(teamPower || 0).toLocaleString('vi-VN')}</span>
          </div>
          <div class="tt-team-3-grid">${teamCardsHtml}</div>
          <div style="display:flex; justify-content:flex-end;">
            <button id="tt-go-heroes" type="button" class="btn btn-ghost" style="padding:6px 12px; font-size:12px;">
              🎴 Đổi đội hình & Nâng cấp tướng →
            </button>
          </div>
        </section>

        <section class="glass tt-panel tt-battle-modes">
          <div class="tt-mode-card tower ${isBossFloor ? 'is-boss' : ''}">
            <div class="tt-mode-info">
              <div class="tt-mode-tag">${isBossFloor ? '👹 ẢI BOSS — THƯỞNG LỚN' : '🏔️ PvE LEO THÁP'}</div>
              <h4>Tháp Luyện Tiên — Tầng ${progress.towerFloor}</h4>
              <p>Chinh phục ải nhận Linh Thạch 💎, Mảnh Thời Không 🌀 & Mảnh Tướng đột phá Sao.</p>
            </div>
            <button id="tt-btn-tower" type="button" class="btn btn-gold tt-big-act" ${this.busy ? 'disabled' : ''}>
              ${this.busy ? '⏳ Đang giao chiến...' : `⚔️ Leo Tháp Tầng ${progress.towerFloor}`}
            </button>
          </div>

          <div class="tt-mode-card pvp">
            <div class="tt-mode-info">
              <div class="tt-mode-tag">🏆 PvP LUẬN KIẾM</div>
              <h4>Luận Kiếm Đài • ${progress.arenaPoints} Điểm</h4>
              <p>So tài đội hình 3v3 với đạo hữu toàn server (Thắng +25 điểm & +45 💎, Thua -10).</p>
            </div>
            <button id="tt-btn-pvp" type="button" class="btn btn-primary tt-big-act" ${this.busy ? 'disabled' : ''}>
              ${this.busy ? '⏳ Đang ghép...' : '🏆 Luận Kiếm PvP'}
            </button>
          </div>

          <div class="tt-quick-harvest-row">
            <div>
              <strong>💎 Tụ Linh Nhanh (Đấu Đài)</strong>
              <div style="font-size:11px; color:#94a3b8;">Thu hoạch miễn phí 18–32 Linh Thạch mỗi 60 giây (+15% nếu có Buff Phe).</div>
            </div>
            <button id="tt-btn-quick-harvest" type="button" class="btn btn-success" ${
              cdLeft > 0 || this.busy ? 'disabled' : ''
            } style="white-space:nowrap;">
              ${cdLeft > 0 ? `⏳ Hồi ${cdLeft}s` : '💎 Tụ Linh Nhanh'}
            </button>
          </div>
        </section>
      </div>
    `;

    container.querySelector('#tt-go-heroes')?.addEventListener('click', () => {
      this.activeTab = 'heroes';
      this.render();
    });

    container.querySelectorAll('[data-jump-hero]').forEach((card) => {
      card.addEventListener('click', () => {
        this.selectedHeroId = card.dataset.jumpHero;
        this.activeTab = 'heroes';
        this.render();
      });
    });

    container.querySelector('#tt-btn-tower')?.addEventListener('click', () => this.handleStartBattle('tower'));
    container.querySelector('#tt-btn-pvp')?.addEventListener('click', () => this.handleStartBattle('pvp'));
    container.querySelector('#tt-btn-quick-harvest')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      this.render();
      const res = await this.handlers.onQuickHarvest?.();
      this.busy = false;
      if (res?.ok) {
        audioManager.play('realm_harvest');
        this.setMessage(res.message || `💎 +${res.amount} Linh Thạch!`, false);
      } else {
        this.setMessage(res?.error || 'Đang hồi chiêu.', true);
      }
      this.render();
    });
  }

  renderHeroesTab(container) {
    const { heroes, progress, spiritStones } = this.state;
    const slots = progress.teamSlots || [];

    if (!heroes[this.selectedHeroId]) {
      this.selectedHeroId = slots[0] || Object.keys(heroes)[0] || 'kiem_tien';
    }

    const gridHtml = TUTIEN_HERO_LIST.map((def) => {
      const owned = heroes[def.id];
      const slotIdx = slots.indexOf(def.id);
      const elMeta = ELEMENTS[def.element];
      const isSelected = this.selectedHeroId === def.id;

      return `
        <button type="button" class="tt-roster-card rarity-${def.rarity.toLowerCase()} ${
          owned ? '' : 'is-locked'
        } ${isSelected ? 'selected' : ''}" data-pick-hero="${def.id}" style="background:${def.cardGradient};">
          <div class="tt-mini-top">
            <span style="color:${elMeta.colorHex};">${elMeta.icon} ${elMeta.name}</span>
            <span class="tt-rar-tag ${def.rarity.toLowerCase()}">${def.rarity}</span>
          </div>
          ${slotIdx >= 0 ? `<span class="tt-in-team-badge">Đội #${slotIdx + 1}</span>` : ''}
          <div class="tt-mini-icon">${def.icon}</div>
          <div class="tt-mini-name">${def.name}</div>
          <div class="tt-mini-sub">${def.role}</div>
          <div class="tt-roster-foot">
            ${
              owned
                ? `<span>Lv.${owned.level}</span><span style="color:#fde047;">${renderStars(owned.stars)}</span>`
                : `<span style="color:#94a3b8;">🔒 Triệu hồi</span>`
            }
          </div>
        </button>
      `;
    }).join('');

    const selDef = getHeroDef(this.selectedHeroId) || TUTIEN_HERO_LIST[0];
    const selOwned = heroes[selDef.id] || null;
    const selEl = ELEMENTS[selDef.element];
    const stats = calculateHeroStats(selDef, selOwned || { level: 1, stars: 1, skillLevel: 1 });
    const lvCost = selOwned ? getHeroUpgradeCost('level', selOwned) : null;
    const skCost = selOwned ? getHeroUpgradeCost('skill', selOwned) : null;
    const stCost = selOwned ? getHeroUpgradeCost('star', selOwned) : null;
    const curSlotIdx = slots.indexOf(selDef.id);

    const detailHtml = `
      <div class="glass tt-hero-detail rarity-${selDef.rarity.toLowerCase()}">
        <div class="tt-detail-head">
          <div class="tt-detail-avatar" style="background:${selDef.cardGradient};">${selDef.icon}</div>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span class="tt-rar-tag ${selDef.rarity.toLowerCase()}">${selDef.rarity}</span>
              <span style="color:${selEl.colorHex}; font-size:12px; font-weight:800;">${selEl.icon} Hệ ${selEl.name}</span>
              <span class="tt-role-pill">${selDef.role}</span>
            </div>
            <h3 style="margin-top:4px; font-size:18px;">${selDef.name}</h3>
            <div style="font-size:11.5px; color:#94a3b8;">${selDef.title} • ⚡ Lực Chiến: <strong style="color:#fde047;">${stats.power.toLocaleString('vi-VN')}</strong></div>
            ${
              selOwned
                ? `<div style="font-size:12px; margin-top:3px; color:#fde047;">${renderStars(selOwned.stars)} • Lv.${selOwned.level}/${MAX_HERO_LEVEL} • Mảnh: <strong>${selOwned.shards}</strong></div>`
                : `<div style="font-size:12px; margin-top:3px; color:#fda4af;">🔒 Chưa sở hữu — Hãy qua tab Triệu Hồi để chiêu mộ!</div>`
            }
          </div>
        </div>

        <div class="tt-stats-grid">
          <div class="tt-stat-box"><span>❤️ Máu (HP)</span><strong>${stats.maxHp}</strong></div>
          <div class="tt-stat-box"><span>⚔️ Công (ATK)</span><strong>${stats.atk}</strong></div>
          <div class="tt-stat-box"><span>🛡️ Thủ (DEF)</span><strong>${stats.def}</strong></div>
          <div class="tt-stat-box"><span>💨 Tốc (SPD)</span><strong>${stats.spd}</strong></div>
        </div>

        <div class="tt-skill-box">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong style="color:${selDef.colorHex};">✨ Tuyệt Kỹ: ${selDef.skill.name}</strong>
            <span style="font-size:11px; color:#fde047; font-weight:800;">Lv.${stats.skillLevel}/${MAX_HERO_SKILL_LEVEL}</span>
          </div>
          <p style="font-size:12px; color:#cbd5e1; margin-top:4px; line-height:1.45;">${selDef.skill.desc}</p>
        </div>

        ${
          selOwned
            ? `
              <div class="tt-upgrade-btns">
                <button type="button" class="btn btn-gold tt-up-btn" data-up="level" ${
                  !lvCost || spiritStones < lvCost.spiritStones || this.busy ? 'disabled' : ''
                }>
                  ${lvCost ? `⬆️ Nâng Cấp (${lvCost.spiritStones} 💎)` : '✓ Max Cấp 50'}
                </button>
                <button type="button" class="btn btn-primary tt-up-btn" data-up="skill" ${
                  !skCost || spiritStones < skCost.spiritStones || this.busy ? 'disabled' : ''
                }>
                  ${skCost ? `✨ Nâng Chiêu (${skCost.spiritStones} 💎)` : '✓ Max Chiêu 5'}
                </button>
                <button type="button" class="btn btn-bot tt-up-btn" data-up="star" ${
                  !stCost ||
                  spiritStones < stCost.spiritStones ||
                  selOwned.shards < stCost.shards ||
                  this.busy
                    ? 'disabled'
                    : ''
                }>
                  ${
                    stCost
                      ? `⭐ Đột Phá (${stCost.shards} Mảnh + ${stCost.spiritStones} 💎)`
                      : '★ Max 5 Sao'
                  }
                </button>
              </div>

              <div class="tt-slot-assign-row">
                <span style="font-size:11.5px; color:#94a3b8; font-weight:700;">Đưa vào đội hình:</span>
                ${[0, 1, 2]
                  .map(
                    (idx) => `
                      <button type="button" class="btn ${curSlotIdx === idx ? 'btn-success' : 'btn-ghost'} tt-assign-btn" data-slot-idx="${idx}" style="padding:5px 10px; font-size:11.5px;">
                        ${curSlotIdx === idx ? `✓ Vị trí ${idx + 1}` : `Vị trí ${idx + 1}`}
                      </button>
                    `
                  )
                  .join('')}
              </div>
            `
            : `<button id="tt-go-summon" type="button" class="btn btn-gold" style="width:100%;">✨ Tới Đài Triệu Hồi ngay</button>`
        }
      </div>
    `;

    container.innerHTML = `
      <div class="tt-heroes-layout">
        <div class="tt-roster-grid">${gridHtml}</div>
        ${detailHtml}
      </div>
    `;

    container.querySelectorAll('[data-pick-hero]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedHeroId = btn.dataset.pickHero;
        this.setMessage('');
        this.render();
      });
    });

    container.querySelector('#tt-go-summon')?.addEventListener('click', () => {
      this.activeTab = 'summon';
      this.render();
    });

    container.querySelectorAll('.tt-up-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.busy) return;
        this.busy = true;
        this.render();
        const res = await this.handlers.onUpgradeHero?.(selDef.id, btn.dataset.up);
        this.busy = false;
        if (res?.ok) {
          this.state = res;
          audioManager.play('realm_harvest');
          this.setMessage(res.message || 'Nâng cấp thành công!', false);
        } else {
          this.setMessage(res?.error || 'Nâng cấp thất bại.', true);
        }
        this.render();
      });
    });

    container.querySelectorAll('.tt-assign-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const targetIdx = Number(btn.dataset.slotIdx);
        const nextSlots = [...slots];
        const existingIdx = nextSlots.indexOf(selDef.id);
        if (existingIdx >= 0) {
          // Hoán đổi vị trí nếu tướng đã ở ô khác
          const tmp = nextSlots[targetIdx];
          nextSlots[targetIdx] = selDef.id;
          if (tmp) nextSlots[existingIdx] = tmp;
          else nextSlots.splice(existingIdx, 1);
        } else {
          nextSlots[targetIdx] = selDef.id;
        }
        const cleaned = nextSlots.filter(Boolean).slice(0, 3);
        const res = await this.handlers.onSaveFormation?.(cleaned);
        if (res?.ok) {
          this.state = res;
          audioManager.play('notify');
          this.setMessage(res.message || 'Đã cập nhật đội hình!', false);
        } else {
          this.setMessage(res?.error || 'Không lưu được đội hình.', true);
        }
        this.render();
      });
    });
  }

  renderSummonTab(container) {
    const stones = this.state.spiritStones || 0;
    const pullsHtml = this.lastSummonPulls
      ? `
        <div class="tt-summon-results">
          <div style="font-size:12px; font-weight:800; color:#fde047; margin-bottom:8px;">✨ KẾT QUẢ TRIỆU HỒI VỪA RỒI:</div>
          <div class="tt-pulls-grid">
            ${this.lastSummonPulls
              .map((p, idx) => {
                const def = getHeroDef(p.heroId);
                const elMeta = ELEMENTS[p.element] || ELEMENTS.kim;
                return `
                  <div class="tt-pull-card rarity-${p.rarity.toLowerCase()}" style="background:${
                    def?.cardGradient || '#0f172a'
                  }; animation-delay:${idx * 90}ms;">
                    <span class="tt-rar-tag ${p.rarity.toLowerCase()}">${p.rarity}</span>
                    <div class="tt-mini-icon">${p.icon}</div>
                    <div class="tt-mini-name">${escapeHtml(p.name)}</div>
                    <div style="font-size:10.5px; color:${elMeta.colorHex};">${elMeta.icon} ${p.role}</div>
                    <div class="tt-pull-tag ${p.isNew ? 'is-new' : ''}">
                      ${p.isNew ? '🌟 TƯỚNG MỚI!' : `+${p.shardsGained} Mảnh`}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : '';

    container.innerHTML = `
      <div class="glass tt-summon-altar">
        <div class="tt-summon-header">
          <div>
            <h3>✨ Tế Đàn Triệu Hồi Tiên Tướng</h3>
            <p style="font-size:12px; color:#cbd5e1; margin-top:3px;">
              Tỷ lệ: <strong style="color:#fde047;">SSR 20%</strong> (Lôi Chấn Tử, Hỏa Phượng Nương, Băng Tâm, Ảnh Ma) • <strong style="color:#c084fc;">SR 80%</strong> • Trùng tướng tự chuyển thành +15/+25 Mảnh Đột Phá Sao!
            </p>
          </div>
          <span class="tt-power-pill">💎 Hiện có: ${stones.toLocaleString('vi-VN')} Linh Thạch</span>
        </div>

        <div class="tt-summon-btns">
          <button id="tt-btn-sum1" type="button" class="btn btn-primary tt-sum-btn" ${
            this.busy || stones < SUMMON_COSTS[1] ? 'disabled' : ''
          }>
            <span>✨ Triệu Hồi x1</span>
            <small>💎 ${SUMMON_COSTS[1]} Linh Thạch</small>
          </button>
          <button id="tt-btn-sum5" type="button" class="btn btn-gold tt-sum-btn" ${
            this.busy || stones < SUMMON_COSTS[5] ? 'disabled' : ''
          }>
            <span>🌟 Triệu Hồi x5 (Giảm 10%)</span>
            <small>💎 ${SUMMON_COSTS[5]} Linh Thạch</small>
          </button>
        </div>

        ${pullsHtml}
      </div>
    `;

    const doSummon = async (count) => {
      if (this.busy) return;
      this.busy = true;
      this.setMessage('');
      this.render();
      const res = await this.handlers.onSummon?.(count);
      this.busy = false;
      if (res?.ok) {
        this.state = res;
        this.lastSummonPulls = res.pulls || [];
        const hasSsr = this.lastSummonPulls.some((p) => p.rarity === 'SSR');
        audioManager.play(hasSsr ? 'victory' : 'realm_harvest');
        this.setMessage(
          hasSsr ? '🌟 KIM QUANG XUẤT THẾ! Chúc mừng triệu hồi trúng Tiên Tướng SSR!' : `✨ Hoàn tất triệu hồi x${count}!`,
          false
        );
      } else {
        this.setMessage(res?.error || 'Không thể triệu hồi lúc này.', true);
      }
      this.render();
    };

    container.querySelector('#tt-btn-sum1')?.addEventListener('click', () => doSummon(1));
    container.querySelector('#tt-btn-sum5')?.addEventListener('click', () => doSummon(5));
  }

  async loadLeaderboard(type = 'tower') {
    this.lbType = type;
    const res = await this.handlers.onFetchLeaderboard?.(type);
    if (res?.ok) {
      this.lbEntries = res.entries || [];
    }
  }

  renderLeaderboardTab(container) {
    const rowsHtml =
      this.lbEntries.length === 0
        ? `<div class="dm-empty">Chưa có đạo hữu nào ghi danh trên Bảng Phong Thần. Hãy Leo Tháp hoặc Luận Kiếm ngay!</div>`
        : this.lbEntries
            .map((e) => {
              const medal = e.rank === 1 ? '🥇' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : `#${e.rank}`;
              return `
                <div class="tt-lb-row ${e.rank <= 3 ? `top-${e.rank}` : ''}">
                  <span class="tt-lb-pos">${medal}</span>
                  <div style="flex:1;">
                    <strong>${escapeHtml(e.displayName)}</strong>
                    <span style="font-size:11px; color:#94a3b8; margin-left:6px;">Lv.${e.level} • ${e.totalWins} thắng</span>
                  </div>
                  <strong style="color:#fde047;">
                    ${this.lbType === 'tower' ? `🏔️ Tầng ${e.towerFloor}` : `🏆 ${e.arenaPoints} Đ`}
                  </strong>
                </div>
              `;
            })
            .join('');

    container.innerHTML = `
      <div class="glass tt-panel">
        <div class="tt-panel-head">
          <strong>📜 Bảng Phong Thần Tu Tiên Giới (Top 30)</strong>
          <div style="display:flex; gap:6px;">
            <button id="tt-lb-tower" type="button" class="btn ${this.lbType === 'tower' ? 'btn-gold' : 'btn-ghost'}" style="padding:5px 10px; font-size:11.5px;">🏔️ Top Tháp</button>
            <button id="tt-lb-arena" type="button" class="btn ${this.lbType === 'arena' ? 'btn-gold' : 'btn-ghost'}" style="padding:5px 10px; font-size:11.5px;">🏆 Top Luận Kiếm</button>
          </div>
        </div>
        <div class="tt-lb-list">${rowsHtml}</div>
      </div>
    `;

    container.querySelector('#tt-lb-tower')?.addEventListener('click', async () => {
      await this.loadLeaderboard('tower');
      this.render();
    });
    container.querySelector('#tt-lb-arena')?.addEventListener('click', async () => {
      await this.loadLeaderboard('arena');
      this.render();
    });
  }

  async handleStartBattle(mode = 'tower') {
    if (this.busy) return;
    this.busy = true;
    this.setMessage('');
    this.render();

    const res = await this.handlers.onStartBattle?.(mode, this.isDevMode);
    this.busy = false;
    if (!res?.ok) {
      this.setMessage(res?.error || 'Không thể bắt đầu trận đấu.', true);
      this.render();
      return;
    }

    this.state = res;
    this.render();
    await this.battleView.play(res);
  }
}
