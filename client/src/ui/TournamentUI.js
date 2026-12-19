import { FACTIONS } from '../../../shared/factions.js';
import { formatVnd } from '../../../shared/rewards.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days} ngày ${hrs}g ${mins}p`;
  if (hrs > 0) return `${hrs}g ${mins}p ${secs}s`;
  return `${mins}p ${secs}s`;
}

export class TournamentUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.isLoggedIn = false;
    this.selectedFactionId = 'tutien';
    this.data = null;
    this.busy = false;
    this.countdownTimer = null;
    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';

    this.createModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'tournament-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass tour-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>🏟️ Giải Đấu Loại Trực Tiếp (3 Ngày / Lần)</h2>
            <p class="shop-sub">8 chiến binh thật tranh tài • 2 Bàn Bán Kết → Chung Kết 4 người • Quán Quân thưởng <strong style="color:#fde047;">+5.000đ</strong></p>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <button id="tour-btn-refresh" type="button" class="btn btn-ghost" style="padding:6px 10px; font-size:12px;">🔄</button>
            <button id="tour-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
          </div>
        </div>

        <div id="tour-body" class="tour-body"></div>
        <div id="tour-status-msg" class="shop-status-msg"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.bodyEl = overlay.querySelector('#tour-body');
    this.statusEl = overlay.querySelector('#tour-status-msg');

    overlay.querySelector('#tour-btn-close').addEventListener('click', () => this.close());
    overlay.querySelector('#tour-btn-refresh').addEventListener('click', () => this.handlers.onRefresh?.());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });
  }

  setContext({ isLoggedIn, selectedFactionId }) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (selectedFactionId) this.selectedFactionId = selectedFactionId;
    if (!this.modalEl.classList.contains('hidden')) this.render();
  }

  setData(tournament) {
    this.data = tournament || null;
    if (!this.modalEl.classList.contains('hidden')) this.render();
  }

  setMessage(text, isError = false) {
    this.statusEl.textContent = text || '';
    this.statusEl.className = `shop-status-msg ${isError ? 'err' : 'ok'}`;
  }

  open() {
    this.setMessage('');
    this.modalEl.classList.remove('hidden');
    this.render();
    this.handlers.onRefresh?.();
    clearInterval(this.countdownTimer);
    this.countdownTimer = setInterval(() => this.updateCountdownTick(), 1000);
  }

  close() {
    this.modalEl.classList.add('hidden');
    clearInterval(this.countdownTimer);
  }

  updateCountdownTick() {
    const el = this.bodyEl.querySelector('#tour-countdown-val');
    if (!el || !this.data?.endsAt) return;
    const ms = Math.max(0, new Date(this.data.endsAt).getTime() - Date.now());
    el.textContent = formatCountdown(ms);
  }

  renderBracketHtml(bracket) {
    if (!bracket) return '';
    const renderStageCard = (stage) => {
      const statusBadge =
        stage.status === 'finished'
          ? `<span class="tour-st-pill done">✓ Đã xong</span>`
          : stage.status === 'playing'
            ? `<span class="tour-st-pill live">🔴 Đang đấu</span>`
            : `<span class="tour-st-pill wait">⏳ Chờ</span>`;

      const playersHtml =
        !stage.players || stage.players.length === 0
          ? `<div class="tour-empty-slot">Đang chờ kết quả Bán Kết...</div>`
          : stage.players
              .map((p) => {
                const f = FACTIONS[p.faction];
                const isWinner =
                  stage.winner?.playerId === p.playerId ||
                  (stage.winners || []).some((w) => w.playerId === p.playerId);
                return `
                  <div class="tour-slot-row ${isWinner ? 'is-win' : ''}">
                    <span>${f?.icon || '⚔️'} ${escapeHtml(p.displayName)}</span>
                    ${isWinner ? '<span class="tour-win-tag">✓ Đi tiếp</span>' : ''}
                  </div>
                `;
              })
              .join('');

      const spectateBtn =
        stage.status === 'playing' && stage.roomCode
          ? `<button type="button" class="btn btn-ghost tour-spec-btn" data-room="${stage.roomCode}" style="padding:4px 8px; font-size:11px; margin-top:6px; width:100%;">👁️ Xem trận (${stage.roomCode})</button>`
          : '';

      return `
        <div class="tour-bracket-card">
          <div class="tour-bracket-head">
            <strong>${escapeHtml(stage.label)}</strong>
            ${statusBadge}
          </div>
          <div class="tour-slot-list">${playersHtml}</div>
          ${spectateBtn}
        </div>
      `;
    };

    return `
      <div class="tour-bracket-grid">
        <div class="tour-bracket-col">
          ${(bracket.semifinals || []).map(renderStageCard).join('')}
        </div>
        <div class="tour-bracket-col final-col">
          ${renderStageCard(bracket.final)}
        </div>
      </div>
    `;
  }

  render() {
    const t = this.data;
    if (!t) {
      this.bodyEl.innerHTML = `<div class="lb-empty">⏳ Đang tải thông tin Giải Đấu...</div>`;
      return;
    }

    const remainMs = Math.max(0, new Date(t.endsAt).getTime() - Date.now());
    const statusText =
      t.status === 'running'
        ? '🔴 ĐANG THI ĐẤU'
        : t.status === 'finished'
          ? '🏆 ĐÃ TÌM RA QUÁN QUÂN'
          : '🟢 ĐANG MỞ ĐĂNG KÝ';

    const champHtml = t.lastChampion
      ? `<div class="tour-last-champ">👑 Quán Quân Kỳ #${t.lastChampion.cycleNumber}: <strong>${escapeHtml(
          t.lastChampion.winnerName
        )}</strong> (+${formatVnd(t.lastChampion.prizeVnd)})</div>`
      : '';

    const entriesHtml =
      !t.entries || t.entries.length === 0
        ? `<div class="dm-empty">Chưa có chiến binh nào đăng ký. Hãy là người đầu tiên ghi danh!</div>`
        : t.entries
            .map((e, idx) => {
              const f = FACTIONS[e.faction];
              return `
                <div class="tour-entry-chip">
                  <span>#${idx + 1}</span>
                  <span>${f?.icon || '⚔️'}</span>
                  <strong>${escapeHtml(e.displayName)}</strong>
                </div>
              `;
            })
            .join('');

    let actionBtnHtml = '';
    if (!this.isLoggedIn) {
      actionBtnHtml = `<button id="tour-btn-login" type="button" class="btn btn-gold">🔑 Đăng nhập để đăng ký</button>`;
    } else if (t.status === 'open') {
      actionBtnHtml = t.isRegistered
        ? `<button id="tour-btn-unreg" type="button" class="btn btn-ghost" ${this.busy ? 'disabled' : ''}>✖ Hủy đăng ký (${t.registeredCount}/${t.maxPlayers})</button>`
        : `<button id="tour-btn-reg" type="button" class="btn btn-gold" ${this.busy ? 'disabled' : ''}>⚔️ Đăng Ký Ngay (${t.registeredCount}/${t.maxPlayers})</button>`;
    } else if (t.myRoomCode) {
      actionBtnHtml = `<button id="tour-btn-rejoin" type="button" class="btn btn-success">⚡ Vào bàn thi đấu của bạn (${t.myRoomCode})</button>`;
    }

    const devBtnHtml =
      this.isDevMode && this.isLoggedIn && t.status === 'open'
        ? `<button id="tour-btn-dev-start" type="button" class="btn btn-bot" style="padding:7px 11px; font-size:11.5px;">⚡ [DEV] Khởi tranh thử ngay</button>`
        : '';

    this.bodyEl.innerHTML = `
      <div class="tour-hero-banner">
        <div class="tour-hero-left">
          <div class="tour-cycle-tag">KỲ #${t.cycleNumber} • ${statusText}</div>
          <div class="tour-prize-big">🏆 Giải Thưởng Quán Quân: <span>${formatVnd(t.prizeVnd)}</span></div>
          <div class="tour-countdown-line">
            ⏳ Chu kỳ ${t.cycleDays} ngày kết thúc sau: <strong id="tour-countdown-val">${formatCountdown(remainMs)}</strong>
          </div>
        </div>
        <div class="tour-hero-actions">
          ${actionBtnHtml}
          ${devBtnHtml}
        </div>
      </div>

      ${champHtml}

      <div class="tour-rules-bar">
        ⚖️ Thể thức: <strong>8 người thật</strong> → 2 Bàn Bán Kết (lấy Top 2 mỗi bàn) → Chung Kết 4 người • Chế độ <strong>Cân Bằng (tắt buff Xúc Xắc)</strong> • 🛡️ Chặn trùng IP/thiết bị chống farm.
      </div>

      ${t.bracket ? this.renderBracketHtml(t.bracket) : ''}

      <div class="rw-section-card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong style="font-size:13px;">👥 Danh sách đã ghi danh (${t.registeredCount}/${t.maxPlayers})</strong>
          <span style="font-size:11px; color:#94a3b8;">Đủ 8/8 người tự động chia bảng đánh ngay!</span>
        </div>
        <div class="tour-entries-grid">${entriesHtml}</div>
      </div>
    `;

    this.bodyEl.querySelector('#tour-btn-login')?.addEventListener('click', () => {
      this.close();
      this.handlers.onRequireLogin?.();
    });

    this.bodyEl.querySelector('#tour-btn-reg')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      this.setMessage('');
      this.render();
      const res = await this.handlers.onRegister?.(this.selectedFactionId);
      this.busy = false;
      if (!res?.ok) {
        this.setMessage(res?.error || 'Không đăng ký được.', true);
      } else {
        this.data = res.tournament || this.data;
        this.setMessage(res.message || 'Đăng ký thành công!', false);
      }
      this.render();
    });

    this.bodyEl.querySelector('#tour-btn-unreg')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      this.setMessage('');
      this.render();
      const res = await this.handlers.onUnregister?.();
      this.busy = false;
      if (!res?.ok) {
        this.setMessage(res?.error || 'Không hủy được.', true);
      } else {
        this.data = res.tournament || this.data;
        this.setMessage(res.message || 'Đã hủy đăng ký.', false);
      }
      this.render();
    });

    this.bodyEl.querySelector('#tour-btn-dev-start')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      this.setMessage('');
      this.render();
      const res = await this.handlers.onDevStart?.(this.selectedFactionId);
      this.busy = false;
      if (!res?.ok) {
        this.setMessage(res?.error || 'Không khởi chạy được.', true);
      } else {
        this.data = res.tournament || this.data;
        this.close();
      }
    });

    this.bodyEl.querySelector('#tour-btn-rejoin')?.addEventListener('click', () => {
      this.close();
      this.handlers.onRejoinMatch?.(t.myRoomCode);
    });

    this.bodyEl.querySelectorAll('.tour-spec-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.room;
        if (!code) return;
        this.close();
        this.handlers.onSpectateRoom?.(code);
      });
    });
  }
}
