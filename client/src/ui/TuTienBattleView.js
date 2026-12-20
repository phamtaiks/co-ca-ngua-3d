import { ELEMENTS, getHeroDef, getHeroSpriteStyle } from '../../../shared/tutienHeroes.js';
import { audioManager } from '../core/audioManager.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStarsText(stars = 1) {
  return '★'.repeat(Math.max(1, Math.min(5, Number(stars) || 1)));
}

/**
 * Màn hình Trận Đấu Thẻ Bài 3v3 có hoạt ảnh diễn hoạt từng bước từ `battle.events`:
 * - Hỗ trợ tốc độ 1x / 2x và nút Bỏ qua
 * - Thanh HP, Khiên, Nộ (0-100), Ngũ Hành, trạng thái Choáng
 * - Thẻ lao tới tấn công, chớp sáng, số sát thương/bạo kích/khắc hệ/hồi máu bay lên
 * - Banner Tuyệt Kỹ sáng rực khi tung chiêu & bảng Tổng Kết kèm nút Đánh Tầng Tiếp 1 chạm.
 */
export class TuTienBattleView {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.speed = 1; // 1 | 2
    this.aborted = false;
    this.skipped = false;
    this.overlayEl = null;
    this.unitsByUid = new Map();
    this.activeResult = null;
  }

  sleep(ms) {
    return new Promise((resolve) => {
      if (this.aborted || this.skipped) return resolve();
      setTimeout(resolve, Math.max(40, Math.round(ms / this.speed)));
    });
  }

  close() {
    this.aborted = true;
    this.overlayEl?.remove();
    this.overlayEl = null;
    this.unitsByUid.clear();
  }

  async play(battlePayload) {
    this.close();
    this.aborted = false;
    this.skipped = false;
    this.activeResult = battlePayload;

    const { battle, mode, floorPlayed, isBoss, opponentName, rewards } = battlePayload;
    if (!battle?.initialState) return;

    const overlay = document.createElement('div');
    overlay.id = 'tutien-battle-overlay';
    overlay.className = 'tt-battle-overlay';

    const titleText =
      mode === 'tower'
        ? isBoss
          ? `👹 THÁP LUYỆN TIÊN — ẢI BOSS TẦNG ${floorPlayed}`
          : `⚔️ THÁP LUYỆN TIÊN — TẦNG ${floorPlayed}`
        : `🏆 LUẬN KIẾM ĐÀI PvP • ${opponentName || 'Đạo Hữu'}`;

    overlay.innerHTML = `
      <div class="tt-battle-box">
        <div class="tt-battle-top">
          <div>
            <div class="tt-battle-title">${escapeHtml(titleText)}</div>
            <div id="tt-battle-round" class="tt-battle-round">Hiệp 1 / 25 • ${escapeHtml(opponentName || '')}</div>
          </div>
          <div class="tt-battle-controls">
            <button id="tt-btn-speed" type="button" class="btn btn-ghost" style="padding:6px 11px; font-size:12px;">
              ⚡ Tốc độ ${this.speed}x
            </button>
            <button id="tt-btn-skip" type="button" class="btn btn-primary" style="padding:6px 12px; font-size:12px;">
              ⏭️ Bỏ qua
            </button>
          </div>
        </div>

        <div class="tt-arena-stage">
          <div class="tt-bagua-ring"></div>

          <div class="tt-team-col enemy-side">
            <div class="tt-team-label enemy">🔥 ĐỘI ĐỊCH (${escapeHtml(opponentName || 'Đối Thủ')})</div>
            <div id="tt-enemy-cards" class="tt-cards-row"></div>
          </div>

          <div class="tt-vs-divider">VS</div>

          <div class="tt-team-col player-side">
            <div class="tt-team-label player">⚔️ ĐỘI TIÊN TƯỚNG CỦA BẠN</div>
            <div id="tt-player-cards" class="tt-cards-row"></div>
          </div>

          <div id="tt-ult-banner" class="tt-ult-banner hidden"></div>
        </div>

        <div id="tt-battle-log" class="tt-battle-log">⚔️ Trận đấu bắt đầu! Tốc độ cao xuất chiêu trước...</div>
        <div id="tt-battle-summary" class="tt-battle-summary hidden"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.overlayEl = overlay;

    const enemyWrap = overlay.querySelector('#tt-enemy-cards');
    const playerWrap = overlay.querySelector('#tt-player-cards');
    const roundEl = overlay.querySelector('#tt-battle-round');
    const ultBannerEl = overlay.querySelector('#tt-ult-banner');
    const logEl = overlay.querySelector('#tt-battle-log');
    const summaryEl = overlay.querySelector('#tt-battle-summary');
    const btnSpeed = overlay.querySelector('#tt-btn-speed');
    const btnSkip = overlay.querySelector('#tt-btn-skip');

    btnSpeed.addEventListener('click', () => {
      this.speed = this.speed === 1 ? 2 : 1;
      btnSpeed.textContent = `⚡ Tốc độ ${this.speed}x`;
    });

    btnSkip.addEventListener('click', () => {
      this.skipped = true;
    });

    this.unitsByUid.clear();
    const mountTeam = (list, container) => {
      for (const u of list) {
        const clone = { ...u };
        const el = this.createUnitCardEl(clone);
        container.appendChild(el);
        this.unitsByUid.set(clone.uid, { unit: clone, el });
      }
    };

    mountTeam(battle.initialState.enemyTeam, enemyWrap);
    mountTeam(battle.initialState.playerTeam, playerWrap);

    await this.sleep(450);

    // Diễn hoạt từng sự kiện
    for (const evt of battle.events || []) {
      if (this.aborted) return;
      if (this.skipped) {
        this.applyEventStateOnly(evt);
        continue;
      }

      roundEl.textContent = `Hiệp ${evt.round} / 25 • ${opponentName || ''}`;
      const actorEntry = this.unitsByUid.get(evt.actorUid);

      if (evt.type === 'poison_tick') {
        logEl.textContent = evt.text || `☠️ ${evt.actorName} chịu sát thương Độc!`;
        for (const eff of evt.effects || []) {
          const tEntry = this.unitsByUid.get(eff.targetUid);
          if (!tEntry) continue;
          tEntry.unit.hp = eff.targetHp;
          tEntry.unit.shield = eff.targetShield;
          tEntry.unit.rage = eff.targetRage;
          if (eff.died) tEntry.unit.alive = false;
          this.updateUnitCardVisual(tEntry);
          this.spawnPopup(tEntry.el, `☠️ -${eff.damage} ĐỘC`, 'debuff');
        }
        await this.sleep(360);
        continue;
      }

      if (evt.type === 'stunned') {
        logEl.textContent = `💫 ${evt.text}`;
        if (actorEntry) {
          this.spawnPopup(actorEntry.el, '💫 CHOÁNG!', 'stun');
        }
        await this.sleep(420);
        continue;
      }

      if (evt.type === 'ultimate') {
        audioManager.play('van_kiem');
        const actorDef = getHeroDef(evt.actorHeroId || actorEntry?.unit?.heroId);
        ultBannerEl.classList.remove('hidden');
        ultBannerEl.style.borderColor = evt.actorColor || '#fde047';
        ultBannerEl.innerHTML = `
          <div class="tt-ult-cutin-row">
            ${
              actorDef
                ? `<div class="tt-card-art tt-ult-portrait"><div class="tt-card-art-img" style="${getHeroSpriteStyle(
                    actorDef
                  )}"></div></div>`
                : ''
            }
            <div class="tt-ult-text-col">
              <span class="tt-ult-who">${escapeHtml(evt.actorName)} • TUYỆT KỸ</span>
              <strong class="tt-ult-name">✨ ${escapeHtml(evt.skillName)} ✨</strong>
              ${evt.skillDesc ? `<small class="tt-ult-desc">${escapeHtml(evt.skillDesc)}</small>` : ''}
            </div>
          </div>
        `;
        logEl.textContent = `🔥 ${evt.actorName} kích hoạt Tuyệt Kỹ: ${evt.skillName}!`;
        if (actorEntry) {
          actorEntry.unit.rage = evt.actorRage ?? 0;
          this.updateUnitCardVisual(actorEntry);
          actorEntry.el.classList.add('tt-ult-glow');
        }
        await this.sleep(720);
        ultBannerEl.classList.add('hidden');
        actorEntry?.el.classList.remove('tt-ult-glow');
      } else {
        audioManager.play('click');
      }

      // Thẻ tấn công lao tới
      if (actorEntry) {
        const lungeCls = evt.actorSide === 'player' ? 'tt-lunge-up' : 'tt-lunge-down';
        actorEntry.el.classList.add(lungeCls);
        if (typeof evt.actorRage === 'number') actorEntry.unit.rage = evt.actorRage;
        if (typeof evt.actorHp === 'number') actorEntry.unit.hp = evt.actorHp;
        this.updateUnitCardVisual(actorEntry);
        setTimeout(() => actorEntry.el.classList.remove(lungeCls), 280);
      }

      // Áp dụng hiệu ứng lên từng mục tiêu
      for (const eff of evt.effects || []) {
        const tEntry = this.unitsByUid.get(eff.targetUid);
        if (!tEntry) continue;

        tEntry.unit.hp = eff.targetHp;
        tEntry.unit.shield = eff.targetShield;
        tEntry.unit.rage = eff.targetRage;
        if (eff.died) tEntry.unit.alive = false;
        if (eff.stunApplied) tEntry.unit.stunned = true;
        else if (eff.damage) tEntry.unit.stunned = false;

        this.updateUnitCardVisual(tEntry);

        if (eff.damage) {
          tEntry.el.classList.add('tt-hit-shake');
          setTimeout(() => tEntry.el.classList.remove('tt-hit-shake'), 300);

          let label = `-${eff.damage}`;
          let kind = 'dmg';
          if (eff.isCrit) {
            label = `💥 -${eff.damage} BẠO KÍCH!`;
            kind = 'crit';
          }
          if (eff.isCounter) {
            label += ' • KHẮC +20%';
          }
          this.spawnPopup(tEntry.el, label, kind);
          if (eff.stunApplied) {
            setTimeout(() => this.spawnPopup(tEntry.el, '💫 CHOÁNG!', 'stun'), 140);
          }
          if (eff.poisonApplied) {
            setTimeout(() => this.spawnPopup(tEntry.el, '☠️ TRÚNG ĐỘC!', 'debuff'), 150);
          }
          if (eff.atkDownApplied) {
            setTimeout(() => this.spawnPopup(tEntry.el, '⬇️ GIẢM CÔNG', 'debuff'), 170);
          }
          if (eff.rageDrained > 0) {
            setTimeout(() => this.spawnPopup(tEntry.el, `❄️ -${eff.rageDrained} NỘ`, 'debuff'), 160);
          }
          if (eff.reflectedDmg > 0 && actorEntry) {
            this.spawnPopup(actorEntry.el, `🛡️ PHẢN -${eff.reflectedDmg}`, 'debuff');
          }
          logEl.textContent = `⚔️ ${evt.actorName} đánh ${eff.targetName} gây ${eff.damage} sát thương${
            eff.isCrit ? ' (Bạo Kích!)' : ''
          }${eff.isCounter ? ' (Khắc Hệ +20%!)' : ''}.`;
        } else if (eff.heal > 0) {
          this.spawnPopup(tEntry.el, `+${eff.heal} 💚 ${eff.buffLabel || 'HỒI MÁU'}`, 'heal');
        } else if (eff.shieldGain > 0) {
          this.spawnPopup(tEntry.el, `+${eff.shieldGain} 🛡️ ${eff.buffLabel || 'KHIÊN'}`, 'shield');
        } else if (eff.buffLabel) {
          this.spawnPopup(tEntry.el, `✨ ${eff.buffLabel}`, 'heal');
        }
      }

      await this.sleep(evt.type === 'ultimate' ? 680 : 480);
    }

    if (this.aborted) return;

    // Nếu người chơi bấm Bỏ qua -> cập nhật visual tất cả thẻ về trạng thái cuối
    for (const entry of this.unitsByUid.values()) {
      this.updateUnitCardVisual(entry);
    }

    // Hiện bảng Tổng Kết Chiến Thắng / Thất Bại
    const won = battle.winner === 'player';
    audioManager.play(won ? 'victory' : 'notify');

    const rewardPills = [];
    if (rewards?.spiritStones) {
      rewardPills.push(`<span class="tt-rw-pill">💎 +${rewards.spiritStones} Linh Thạch</span>`);
    }
    if (rewards?.timeShards) {
      rewardPills.push(`<span class="tt-rw-pill">🌀 +${rewards.timeShards} Mảnh Thời Không</span>`);
    }
    if (rewards?.bonusHeroShard) {
      rewardPills.push(
        `<span class="tt-rw-pill">✨ +${rewards.bonusHeroShard.amount} Mảnh ${escapeHtml(
          rewards.bonusHeroShard.heroName
        )}</span>`
      );
    }
    if (mode === 'pvp' && rewards?.arenaDelta) {
      const sign = rewards.arenaDelta > 0 ? '+' : '';
      rewardPills.push(
        `<span class="tt-rw-pill ${rewards.arenaDelta >= 0 ? 'pos' : 'neg'}">🏆 ${sign}${rewards.arenaDelta} Điểm Luận Kiếm</span>`
      );
    }

    const nextBtnLabel =
      mode === 'tower'
        ? won
          ? `⚔️ Đánh Tầng Tiếp (Tầng ${rewards?.newTowerFloor || floorPlayed + 1})`
          : `🔄 Thử Lại Tầng ${floorPlayed}`
        : '🏆 Đấu Luận Kiếm Tiếp';

    summaryEl.classList.remove('hidden');
    summaryEl.innerHTML = `
      <div class="tt-summary-card ${won ? 'is-win' : 'is-lose'}">
        <div class="tt-summary-head">${won ? '🏆 ĐẠI THẮNG TU TIÊN!' : '💔 THẤT BẠI — HÃY TĂNG LỰC CHIẾN!'}</div>
        <div class="tt-summary-sub">
          ${
            won
              ? mode === 'tower'
                ? `Chinh phục thành công Tầng ${floorPlayed} sau ${battle.roundsPlayed} hiệp!`
                : `Đánh bại ${escapeHtml(opponentName || 'đối thủ')} sau ${battle.roundsPlayed} hiệp!`
              : 'Nâng cấp Tiên Tướng, Triệu hồi SSR hoặc tận dụng khắc hệ Ngũ Hành (+20%) để lật kèo!'
          }
        </div>
        <div class="tt-rw-row">${rewardPills.join('')}</div>
        <div class="tt-summary-actions">
          <button id="tt-btn-next-battle" type="button" class="btn btn-gold">${nextBtnLabel}</button>
          <button id="tt-btn-back-hall" type="button" class="btn btn-ghost">✓ Về Đấu Đài</button>
        </div>
      </div>
    `;

    summaryEl.querySelector('#tt-btn-back-hall')?.addEventListener('click', () => {
      this.close();
      this.handlers.onClose?.();
    });

    summaryEl.querySelector('#tt-btn-next-battle')?.addEventListener('click', () => {
      this.close();
      this.handlers.onBattleAgain?.(mode);
    });
  }

  applyEventStateOnly(evt) {
    const actorEntry = this.unitsByUid.get(evt.actorUid);
    if (actorEntry) {
      if (typeof evt.actorRage === 'number') actorEntry.unit.rage = evt.actorRage;
      if (typeof evt.actorHp === 'number') actorEntry.unit.hp = evt.actorHp;
    }
    for (const eff of evt.effects || []) {
      const tEntry = this.unitsByUid.get(eff.targetUid);
      if (!tEntry) continue;
      tEntry.unit.hp = eff.targetHp;
      tEntry.unit.shield = eff.targetShield;
      tEntry.unit.rage = eff.targetRage;
      if (eff.died) tEntry.unit.alive = false;
    }
  }

  createUnitCardEl(u) {
    const def = getHeroDef(u.heroId) || u;
    const card = document.createElement('div');
    card.className = `tt-unit-card tt-unit-art-card rarity-${u.rarity.toLowerCase()}`;
    card.innerHTML = `
      <div class="tt-card-art tt-art-battle">
        <div class="tt-card-art-img" style="${getHeroSpriteStyle(def)}"></div>
        <span class="tt-battle-lv-pill">Lv.${u.level} • ${renderStarsText(u.stars)}</span>
      </div>
      <div class="tt-bars">
        <div class="tt-hp-track">
          <div class="tt-hp-fill" style="width:100%"></div>
          <div class="tt-shield-fill" style="width:0%"></div>
          <span class="tt-hp-text">${u.hp}/${u.maxHp}</span>
        </div>
        <div class="tt-rage-track">
          <div class="tt-rage-fill" style="width:${u.rage}%"></div>
        </div>
      </div>
      <div class="tt-popup-layer"></div>
    `;
    return card;
  }

  updateUnitCardVisual(entry) {
    const { unit: u, el } = entry;
    const hpPct = Math.max(0, Math.min(100, Math.round((u.hp / Math.max(1, u.maxHp)) * 100)));
    const shPct = Math.max(0, Math.min(100, Math.round((u.shield / Math.max(1, u.maxHp)) * 100)));
    const ragePct = Math.max(0, Math.min(100, Math.round(u.rage)));

    el.classList.toggle('is-dead', !u.alive || u.hp <= 0);
    el.querySelector('.tt-hp-fill').style.width = `${hpPct}%`;
    el.querySelector('.tt-shield-fill').style.width = `${shPct}%`;
    el.querySelector('.tt-hp-text').textContent = u.shield > 0 ? `${u.hp} (+${u.shield})` : `${u.hp}/${u.maxHp}`;
    const rFill = el.querySelector('.tt-rage-fill');
    rFill.style.width = `${ragePct}%`;
    rFill.classList.toggle('full', ragePct >= 100);
  }

  spawnPopup(cardEl, text, kind = 'dmg') {
    const layer = cardEl.querySelector('.tt-popup-layer');
    if (!layer) return;
    const pop = document.createElement('div');
    pop.className = `tt-dmg-pop kind-${kind}`;
    pop.textContent = text;
    layer.appendChild(pop);
    setTimeout(() => pop.remove(), 1100);
  }
}
