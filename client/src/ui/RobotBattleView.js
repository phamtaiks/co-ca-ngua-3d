import { audioManager } from '../core/audioManager.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Màn hình Chiến Trường Mecha 3v3 Sci-Fi có hoạt ảnh:
 * - Tia Laser / Railgun quét sáng, Tên lửa nổ rung màn hình, Sóng nhiễu EMP xanh-tím, Drone bắn bồi
 * - Thanh HP, Khiên năng lượng Aegis, thanh Năng Lượng Vũ Khí (0-100)
 * - Tốc độ 1x / 2x và nút Bỏ qua, bảng Tổng kết chiếm cứ điểm.
 */
export class RobotBattleView {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.speed = 1;
    this.aborted = false;
    this.skipped = false;
    this.overlayEl = null;
    this.unitsByUid = new Map();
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

  async play(payload) {
    this.close();
    this.aborted = false;
    this.skipped = false;

    const { battle, territory, previousOwnerName, rewards } = payload;
    if (!battle?.initialState) return;

    const overlay = document.createElement('div');
    overlay.id = 'robot-battle-overlay';
    overlay.className = 'tt-battle-overlay rb-battle-overlay';

    overlay.innerHTML = `
      <div class="tt-battle-box rb-battle-box">
        <div class="tt-battle-top">
          <div>
            <div class="tt-battle-title" style="color:#38bdf8;">
              🚀 CHIẾN DỊCH ĐÁNH CHIẾM: ${escapeHtml(territory?.name || 'Cứ Điểm')}
            </div>
            <div id="rb-battle-round" class="tt-battle-round">
              Hiệp 1 / 25 • Phòng thủ: ${escapeHtml(previousOwnerName || 'Quân Đồn Trú AI')}
            </div>
          </div>
          <div class="tt-battle-controls">
            <button id="rb-btn-speed" type="button" class="btn btn-ghost" style="padding:6px 11px; font-size:12px;">
              ⚡ Tốc độ ${this.speed}x
            </button>
            <button id="rb-btn-skip" type="button" class="btn btn-primary" style="padding:6px 12px; font-size:12px;">
              ⏭️ Bỏ qua
            </button>
          </div>
        </div>

        <div id="rb-arena-stage" class="tt-arena-stage rb-arena-stage">
          <div class="rb-holo-grid"></div>
          <div id="rb-fx-layer" class="rb-fx-layer"></div>

          <div class="tt-team-col enemy-side">
            <div class="tt-team-label enemy">🛡️ ĐỘI PHÒNG THỦ (${escapeHtml(previousOwnerName || 'AI')})</div>
            <div id="rb-def-cards" class="tt-cards-row"></div>
          </div>

          <div class="tt-vs-divider" style="color:#38bdf8;">⚡ VS ⚡</div>

          <div class="tt-team-col player-side">
            <div class="tt-team-label player">🤖 BIỆT ĐỘI CHIẾN CƠ CỦA BẠN</div>
            <div id="rb-player-cards" class="tt-cards-row"></div>
          </div>

          <div id="rb-special-banner" class="tt-ult-banner hidden"></div>
        </div>

        <div id="rb-battle-log" class="tt-battle-log">🤖 Hệ thống vũ khí đã khóa mục tiêu — Bắt đầu giao tranh!</div>
        <div id="rb-battle-summary" class="tt-battle-summary hidden"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.overlayEl = overlay;

    const stageEl = overlay.querySelector('#rb-arena-stage');
    const fxLayer = overlay.querySelector('#rb-fx-layer');
    const defWrap = overlay.querySelector('#rb-def-cards');
    const playerWrap = overlay.querySelector('#rb-player-cards');
    const roundEl = overlay.querySelector('#rb-battle-round');
    const specialBannerEl = overlay.querySelector('#rb-special-banner');
    const logEl = overlay.querySelector('#rb-battle-log');
    const summaryEl = overlay.querySelector('#rb-battle-summary');
    const btnSpeed = overlay.querySelector('#rb-btn-speed');
    const btnSkip = overlay.querySelector('#rb-btn-skip');

    btnSpeed.addEventListener('click', () => {
      this.speed = this.speed === 1 ? 2 : 1;
      btnSpeed.textContent = `⚡ Tốc độ ${this.speed}x`;
    });
    btnSkip.addEventListener('click', () => {
      this.skipped = true;
    });

    this.unitsByUid.clear();
    const mountSide = (list, container) => {
      for (const u of list) {
        const clone = { ...u };
        const el = this.createMechaCardEl(clone);
        container.appendChild(el);
        this.unitsByUid.set(clone.uid, { unit: clone, el });
      }
    };
    mountSide(battle.initialState.defenderTeam, defWrap);
    mountSide(battle.initialState.playerTeam, playerWrap);

    await this.sleep(420);

    for (const evt of battle.events || []) {
      if (this.aborted) return;
      if (this.skipped) {
        this.applyEventSilent(evt);
        continue;
      }

      roundEl.textContent = `Hiệp ${evt.round} / 25 • ${territory?.shortName || ''}`;
      const actorEntry = this.unitsByUid.get(evt.actorUid);

      if (evt.type === 'emp_locked') {
        audioManager.play('xung_emp');
        logEl.textContent = evt.text;
        if (actorEntry) this.spawnPopup(actorEntry.el, '📡 KHÓA EMP!', 'debuff');
        await this.sleep(400);
        continue;
      }

      if (evt.type === 'weapon_special') {
        audioManager.play(evt.vfxKind === 'shield' ? 'bat_quai' : 'xung_plasma');
        specialBannerEl.classList.remove('hidden');
        specialBannerEl.style.borderColor = evt.actorColor || '#38bdf8';
        specialBannerEl.innerHTML = `
          <span class="tt-ult-who">${escapeHtml(evt.actorName)}</span>
          <strong class="tt-ult-name" style="color:#38bdf8;">${escapeHtml(evt.actionLabel)}</strong>
        `;
        if (actorEntry) {
          actorEntry.unit.energy = evt.actorEnergy ?? 0;
          this.updateMechaVisual(actorEntry);
          actorEntry.el.classList.add('tt-ult-glow');
        }
        this.triggerStageFx(fxLayer, stageEl, evt.vfxKind);
        await this.sleep(540);
        specialBannerEl.classList.add('hidden');
        actorEntry?.el.classList.remove('tt-ult-glow');
      } else {
        audioManager.play('click');
        this.triggerStageFx(fxLayer, stageEl, 'laser');
      }

      if (actorEntry) {
        const lungeCls = evt.actorSide === 'player' ? 'tt-lunge-up' : 'tt-lunge-down';
        actorEntry.el.classList.add(lungeCls);
        if (typeof evt.actorEnergy === 'number') actorEntry.unit.energy = evt.actorEnergy;
        if (typeof evt.actorHp === 'number') actorEntry.unit.hp = evt.actorHp;
        this.updateMechaVisual(actorEntry);
        setTimeout(() => actorEntry.el.classList.remove(lungeCls), 260);
      }

      for (const eff of evt.effects || []) {
        const tEntry = this.unitsByUid.get(eff.targetUid);
        if (!tEntry) continue;
        tEntry.unit.hp = eff.targetHp;
        tEntry.unit.shield = eff.targetShield;
        tEntry.unit.energy = eff.targetEnergy;
        if (eff.died) tEntry.unit.alive = false;
        this.updateMechaVisual(tEntry);

        if (eff.damage) {
          tEntry.el.classList.add('tt-hit-shake');
          setTimeout(() => tEntry.el.classList.remove('tt-hit-shake'), 280);
          this.spawnPopup(
            tEntry.el,
            eff.isCrit ? `💥 -${eff.damage} CRIT!` : `-${eff.damage}`,
            eff.isCrit ? 'crit' : 'dmg'
          );
          if (eff.droneDmg > 0) {
            setTimeout(() => this.spawnPopup(tEntry.el, `🛸 DRONE -${eff.droneDmg}`, 'shield'), 130);
          }
          if (eff.empLockedApplied) {
            setTimeout(() => this.spawnPopup(tEntry.el, '📡 EMP KHÓA!', 'debuff'), 190);
          } else if (eff.empApplied) {
            setTimeout(() => this.spawnPopup(tEntry.el, '📡 EMP -30% DMG', 'debuff'), 190);
          }
          if (eff.reflectedDmg > 0 && actorEntry) {
            this.spawnPopup(actorEntry.el, `🛡️ PHẢN -${eff.reflectedDmg}`, 'debuff');
          }
          logEl.textContent = `${evt.actionLabel} đánh trúng ${eff.targetName} (-${eff.damage}${
            eff.droneDmg > 0 ? ` + Drone -${eff.droneDmg}` : ''
          }).`;
        } else if (eff.shieldGain > 0) {
          this.spawnPopup(tEntry.el, `🛡️ +${eff.shieldGain} AEGIS`, 'shield');
          logEl.textContent = `🛡️ ${evt.actorName} kích hoạt Khiên Năng Lượng Aegis cho toàn đội!`;
        }
      }

      await this.sleep(evt.type === 'weapon_special' ? 620 : 440);
    }

    if (this.aborted) return;

    for (const entry of this.unitsByUid.values()) {
      this.updateMechaVisual(entry);
    }

    const won = battle.winner === 'player';
    audioManager.play(won ? 'victory' : 'notify');

    const pills = [];
    if (rewards?.energyCores) {
      pills.push(`<span class="tt-rw-pill">⚡ +${rewards.energyCores} Lõi Năng Lượng</span>`);
    }
    if (rewards?.warScore) {
      pills.push(`<span class="tt-rw-pill">🏆 +${rewards.warScore} Điểm Chiến Công</span>`);
    }
    if (rewards?.timeShards) {
      pills.push(`<span class="tt-rw-pill">🌀 +${rewards.timeShards} Mảnh Thời Không</span>`);
    }

    summaryEl.classList.remove('hidden');
    summaryEl.innerHTML = `
      <div class="tt-summary-card ${won ? 'is-win' : 'is-lose'}" style="border-color:${
        won ? '#38bdf8' : '#fb7185'
      };">
        <div class="tt-summary-head" style="color:${won ? '#38bdf8' : '#fda4af'};">
          ${won ? '🚩 ĐÁNH CHIẾM THÀNH CÔNG!' : '⚠️ CHIẾN DỊCH THẤT BẠI!'}
        </div>
        <div class="tt-summary-sub">
          ${
            won
              ? `Bạn đã kiểm soát "${escapeHtml(territory?.name || '')}" (Khiên bảo vệ 10 phút • Thu thuế +${territory?.coresPerHour || 0} ⚡/giờ)!`
              : 'Lực phòng thủ đối phương quá mạnh — hãy nghiên cứu Công Nghệ & nâng cấp Chiến Cơ tại Xưởng Mecha!'
          }
        </div>
        <div class="tt-rw-row">${pills.join('')}</div>
        <div class="tt-summary-actions">
          <button id="rb-btn-back-map" type="button" class="btn btn-gold">🌍 Về Bản Đồ Chiến Tranh</button>
        </div>
      </div>
    `;

    summaryEl.querySelector('#rb-btn-back-map')?.addEventListener('click', () => {
      this.close();
      this.handlers.onClose?.();
    });
  }

  triggerStageFx(fxLayer, stageEl, kind) {
    if (!fxLayer) return;
    const fx = document.createElement('div');
    if (kind === 'missile') {
      fx.className = 'rb-fx-missile';
      stageEl?.classList.add('rb-stage-shake');
      setTimeout(() => stageEl?.classList.remove('rb-stage-shake'), 340);
    } else if (kind === 'shield') {
      fx.className = 'rb-fx-shield-wave';
    } else if (kind === 'railgun' || kind === 'orbital_laser') {
      fx.className = 'rb-fx-orbital';
      stageEl?.classList.add('rb-stage-shake');
      setTimeout(() => stageEl?.classList.remove('rb-stage-shake'), 260);
    } else {
      fx.className = 'rb-fx-laser';
    }
    fxLayer.appendChild(fx);
    setTimeout(() => fx.remove(), 460);
  }

  applyEventSilent(evt) {
    const actorEntry = this.unitsByUid.get(evt.actorUid);
    if (actorEntry) {
      if (typeof evt.actorEnergy === 'number') actorEntry.unit.energy = evt.actorEnergy;
      if (typeof evt.actorHp === 'number') actorEntry.unit.hp = evt.actorHp;
    }
    for (const eff of evt.effects || []) {
      const tEntry = this.unitsByUid.get(eff.targetUid);
      if (!tEntry) continue;
      tEntry.unit.hp = eff.targetHp;
      tEntry.unit.shield = eff.targetShield;
      tEntry.unit.energy = eff.targetEnergy;
      if (eff.died) tEntry.unit.alive = false;
    }
  }

  createMechaCardEl(u) {
    const card = document.createElement('div');
    card.className = 'tt-unit-card rb-mecha-card';
    card.style.background = u.gradient;
    card.style.borderColor = u.colorHex || '#38bdf8';
    card.innerHTML = `
      <div class="tt-unit-top">
        <span class="tt-el-badge" style="color:#7dd3fc; border-color:rgba(56,189,248,0.6);">Lv.${u.level}</span>
        <span class="tt-rar-tag sr" style="background:rgba(14,165,233,0.85);">${u.weaponIcon}</span>
      </div>
      <div class="tt-unit-avatar">${u.icon}</div>
      <div class="tt-unit-name">${escapeHtml(u.name)}</div>
      <div class="tt-unit-meta">${escapeHtml(u.weaponName)}</div>
      <div class="tt-bars">
        <div class="tt-hp-track">
          <div class="tt-hp-fill" style="width:100%"></div>
          <div class="tt-shield-fill" style="width:0%"></div>
          <span class="tt-hp-text">${u.hp}/${u.maxHp}</span>
        </div>
        <div class="tt-rage-track">
          <div class="tt-rage-fill rb-energy-fill" style="width:${u.energy}%"></div>
        </div>
      </div>
      <div class="tt-popup-layer"></div>
    `;
    return card;
  }

  updateMechaVisual(entry) {
    const { unit: u, el } = entry;
    const hpPct = Math.max(0, Math.min(100, Math.round((u.hp / Math.max(1, u.maxHp)) * 100)));
    const shPct = Math.max(0, Math.min(100, Math.round((u.shield / Math.max(1, u.maxHp)) * 100)));
    const enPct = Math.max(0, Math.min(100, Math.round(u.energy)));

    el.classList.toggle('is-dead', !u.alive || u.hp <= 0);
    el.querySelector('.tt-hp-fill').style.width = `${hpPct}%`;
    el.querySelector('.tt-shield-fill').style.width = `${shPct}%`;
    el.querySelector('.tt-hp-text').textContent = u.shield > 0 ? `${u.hp} (+${u.shield})` : `${u.hp}/${u.maxHp}`;
    const eFill = el.querySelector('.rb-energy-fill');
    eFill.style.width = `${enPct}%`;
    eFill.classList.toggle('full', enPct >= 100);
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
