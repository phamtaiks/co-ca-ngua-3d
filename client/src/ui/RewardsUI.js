import { formatVnd, REDEMPTION_METHODS, REWARD_RULES } from '../../../shared/rewards.js';

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class RewardsUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeTab = 'streak'; // 'streak' | 'referral' | 'redeem' | 'ledger'
    this.isLoggedIn = false;
    this.overview = null;
    this.busy = false;
    this.selectedAmount = REWARD_RULES.REDEEM_TIERS[0] || 200000;
    this.selectedMethod = 'card';
    this.isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';

    this.createModal();
    this.createAdModal();
  }

  createModal() {
    const overlay = document.createElement('div');
    overlay.id = 'rewards-modal';
    overlay.className = 'modal-backdrop hidden';
    overlay.innerHTML = `
      <div class="glass rewards-modal-box">
        <div class="modal-header-row">
          <div>
            <h2>🎁 Trung Tâm Điểm Thưởng & Đổi Quà</h2>
            <p class="shop-sub">Giữ chuỗi 7 ngày • Mời bạn Ref 30p • Thắng trận +500đ • Đổi Thẻ/CK từ ${formatVnd(REWARD_RULES.MIN_REDEEM_VND)}</p>
          </div>
          <div class="shop-wallet-pills">
            <span id="rw-balance-pill" class="vnd-pill">💵 0đ</span>
            <span id="rw-trust-pill" class="trust-pill" title="Điểm uy tín chống gian lận / Clone">🛡️ 100/100</span>
            <button id="rw-btn-close" type="button" class="modal-close-btn" title="Đóng">✕</button>
          </div>
        </div>

        <div class="rw-tabs" id="rw-tabs">
          <button type="button" class="shop-tab-btn active" data-tab="streak">🔥 Chuỗi 7 Ngày</button>
          <button type="button" class="shop-tab-btn" data-tab="referral">🔗 Mời Bạn (15k)</button>
          <button type="button" class="shop-tab-btn" data-tab="redeem">💳 Đổi Thưởng</button>
          <button type="button" class="shop-tab-btn" data-tab="ledger">📜 Sao Kê</button>
        </div>

        <div id="rw-body" class="rw-body"></div>
        <div id="rw-status-msg" class="shop-status-msg"></div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.modalEl = overlay;
    this.balancePillEl = overlay.querySelector('#rw-balance-pill');
    this.trustPillEl = overlay.querySelector('#rw-trust-pill');
    this.tabsEl = overlay.querySelector('#rw-tabs');
    this.bodyEl = overlay.querySelector('#rw-body');
    this.statusEl = overlay.querySelector('#rw-status-msg');

    overlay.querySelector('#rw-btn-close').addEventListener('click', () => this.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close();
    });

    this.tabsEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        this.setMessage('');
        this.render();
      });
    });
  }

  /**
   * Modal mô phỏng Xem Quảng Cáo 5 giây (để sẵn hook tích hợp Ad SDK thực tế sau này)
   */
  createAdModal() {
    const adOverlay = document.createElement('div');
    adOverlay.id = 'ad-watch-modal';
    adOverlay.className = 'modal-backdrop hidden';
    adOverlay.innerHTML = `
      <div class="glass auth-modal-box" style="text-align:center; gap:14px;">
        <div style="font-size:42px;">📺</div>
        <h2 style="color:#fde047; font-size:18px;">Đang xem Quảng Cáo nhận +1 Lượt Chơi</h2>
        <p id="ad-watch-sub" style="font-size:12.5px; color:#cbd5e1; line-height:1.5;">
          (Vùng chờ tích hợp Quảng Cáo thưởng — sau khi đếm xong sẽ tự cộng +1 lượt chơi nhận thưởng 500đ!)
        </p>
        <div style="font-size:28px; font-weight:900; color:#38bdf8;" id="ad-countdown-num">5s</div>
        <button id="ad-btn-claim" type="button" class="btn btn-gold hidden" style="width:100%;">
          ✨ Nhận +1 Lượt Chơi Ngay
        </button>
        <button id="ad-btn-cancel" type="button" class="btn btn-ghost" style="width:100%;">
          Hủy
        </button>
      </div>
    `;
    document.body.appendChild(adOverlay);
    this.adModalEl = adOverlay;
    this.adNumEl = adOverlay.querySelector('#ad-countdown-num');
    this.adClaimBtn = adOverlay.querySelector('#ad-btn-claim');
    this.adCancelBtn = adOverlay.querySelector('#ad-btn-cancel');
    this.adTimer = null;

    this.adCancelBtn.addEventListener('click', () => this.closeAdModal());
    this.adClaimBtn.addEventListener('click', async () => {
      this.adClaimBtn.disabled = true;
      this.adClaimBtn.textContent = 'Đang cộng lượt...';
      const res = await this.handlers.onUnlockAdMatch?.();
      this.adClaimBtn.disabled = false;
      this.adClaimBtn.textContent = '✨ Nhận +1 Lượt Chơi Ngay';
      this.closeAdModal();
      if (res?.ok && !this.modalEl.classList.contains('hidden')) {
        this.handlers.onRefresh?.();
      }
    });
  }

  openWatchAdModal() {
    if (!this.isLoggedIn) {
      this.handlers.onRequireLogin?.();
      return;
    }
    clearInterval(this.adTimer);
    let left = 5;
    this.adNumEl.textContent = `${left}s`;
    this.adClaimBtn.classList.add('hidden');
    this.adModalEl.classList.remove('hidden');

    this.adTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(this.adTimer);
        this.adNumEl.textContent = '✅ Sẵn sàng!';
        this.adClaimBtn.classList.remove('hidden');
      } else {
        this.adNumEl.textContent = `${left}s`;
      }
    }, 1000);
  }

  closeAdModal() {
    clearInterval(this.adTimer);
    this.adModalEl.classList.add('hidden');
  }

  setState({ isLoggedIn = false, overview = null }) {
    this.isLoggedIn = Boolean(isLoggedIn);
    this.overview = overview || null;
    if (!this.modalEl.classList.contains('hidden')) {
      this.render();
    }
  }

  open(defaultTab = 'streak') {
    this.activeTab = defaultTab || 'streak';
    this.setMessage('');
    this.render();
    this.modalEl.classList.remove('hidden');
    if (this.isLoggedIn) {
      this.handlers.onRefresh?.();
    }
  }

  close() {
    this.modalEl.classList.add('hidden');
  }

  setMessage(text, isError = false) {
    this.statusEl.textContent = text || '';
    this.statusEl.className = `shop-status-msg ${isError ? 'err' : 'ok'}`;
  }

  render() {
    const ov = this.overview;
    const balance = ov?.rewardPoints || 0;
    const trust = ov?.trustScore ?? 100;

    this.balancePillEl.textContent = `💵 ${formatVnd(balance)}`;
    this.trustPillEl.textContent = `🛡️ ${trust}/100`;
    this.trustPillEl.style.color = trust >= 80 ? '#34d399' : trust >= 50 ? '#fde047' : '#f87171';

    this.tabsEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
    });

    if (!this.isLoggedIn) {
      this.bodyEl.innerHTML = `
        <div class="rw-guest-box">
          <div style="font-size:36px;">🎁</div>
          <h3>Đăng nhập để tích Điểm Thưởng & Đổi Quà!</h3>
          <p>
            • Giữ chuỗi với bạn bè Ngày 1–6 nhận <strong>500đ/bạn</strong> (tối đa 6 bạn = <strong>3.000đ/ngày</strong>), Ngày 7 nhận <strong>2.000đ</strong>.<br/>
            • Mời bạn qua Link Ref chơi 30 phút liên tiếp nhận <strong>1.000đ/bạn</strong> (tối đa 15 bạn = <strong>15.000đ</strong>).<br/>
            • Thắng trận giành <strong>+500đ</strong> (10 lượt/ngày: 5 Free + 5 QC) & Nhiệm vụ ngày <strong>100đ–500đ</strong>.<br/>
            • Đổi Thẻ Cào hoặc Chuyển Khoản mốc <strong>100.000đ / 200.000đ / 300.000đ</strong>!
          </p>
          <button id="rw-guest-login" type="button" class="btn btn-gold">🔑 Đăng nhập / Đăng ký ngay</button>
        </div>
      `;
      this.bodyEl.querySelector('#rw-guest-login')?.addEventListener('click', () => {
        this.close();
        this.handlers.onRequireLogin?.();
      });
      return;
    }

    if (!ov) {
      this.bodyEl.innerHTML = `<div class="dm-empty">Đang tải dữ liệu Trung Tâm Điểm Thưởng...</div>`;
      return;
    }

    if (this.activeTab === 'streak') this.renderStreakTab(ov);
    else if (this.activeTab === 'referral') this.renderReferralTab(ov);
    else if (this.activeTab === 'redeem') this.renderRedeemTab(ov);
    else this.renderLedgerTab(ov);
  }

  renderStreakTab(ov) {
    const st = ov.streak || {};
    const q = ov.quota || {};
    const daysHtml = [1, 2, 3, 4, 5, 6, 7]
      .map((d) => {
        const isDone = st.claimedToday ? d <= st.currentDay : d < st.nextDay;
        const isToday = st.claimedToday ? d === st.currentDay : d === st.nextDay;
        const prizeText = d === 7 ? '2.000đ' : 'Tối đa 3.000đ';
        return `
          <div class="rw-day-card ${isDone ? 'done' : ''} ${isToday ? 'today' : ''} ${d === 7 ? 'day7' : ''}">
            <div class="rw-day-label">Ngày ${d}</div>
            <div class="rw-day-icon">${d === 7 ? '👑' : '🔥'}</div>
            <div class="rw-day-val">${prizeText}</div>
            <div class="rw-day-sub">${d === 7 ? 'Mốc Tuần' : '500đ × bạn'}</div>
          </div>
        `;
      })
      .join('');

    this.bodyEl.innerHTML = `
      <div class="rw-section-card">
        <div class="rw-section-head">
          <div>
            <strong>🔥 Thưởng Giữ Chuỗi Bạn Bè 7 Ngày</strong>
            <div class="rw-sub">Ngày 1–6: 500đ/bạn giữ chuỗi hôm nay (tối đa 6 bạn = 3.000đ) • Ngày 7: 2.000đ</div>
          </div>
          <span class="rw-chip-gold">${st.activeFriendsCapped || 0}/${st.maxFriends || 6} bạn hôm nay</span>
        </div>

        <div class="rw-7day-grid">${daysHtml}</div>

        <div class="rw-claim-bar">
          <div>
            <div style="font-size:12.5px; color:#cbd5e1;">
              Hôm nay (Ngày ${st.nextDay || 1}): bạn đang giữ chuỗi với <strong style="color:#fde047;">${st.activeFriendsToday || 0} người bạn</strong>
            </div>
            <div style="font-size:13px; color:#34d399; font-weight:800; margin-top:2px;">
              ${
                st.claimedToday
                  ? '✅ Đã nhận thưởng giữ chuỗi hôm nay! Hãy tiếp tục giữ lửa vào ngày mai.'
                  : st.canClaim
                    ? `🎁 Sẵn sàng nhận: +${formatVnd(st.potentialReward)}`
                    : '⚠️ Hãy nhắn tin 1-1 hoặc chơi chung 1 ván với ít nhất 1 bạn bè hôm nay để mở khóa nhận thưởng!'
              }
            </div>
          </div>
          <button id="rw-btn-claim-streak" type="button" class="btn btn-gold" ${
            this.busy || !st.canClaim ? 'disabled' : ''
          }>
            ${st.claimedToday ? '✓ Đã nhận hôm nay' : `🎁 Nhận ${formatVnd(st.potentialReward || 0)}`}
          </button>
        </div>
      </div>

      <div class="rw-section-card">
        <div class="rw-section-head">
          <div>
            <strong>🎟️ Hạn Mức Chơi Nhận Thưởng 500đ/Trận Hôm Nay</strong>
            <div class="rw-sub">Thắng trận giành +500đ từ người thua • Tối đa 10 lượt/ngày (5 Free + 5 Xem QC)</div>
          </div>
          <span class="rw-chip-blue">${q.totalUsed || 0}/${q.totalMax || 10} lượt đã dùng</span>
        </div>
        <div class="rw-quota-row">
          <div class="rw-quota-stat">🆓 Miễn phí còn: <strong>${q.freeRemaining ?? 5}/${q.freeMax ?? 5}</strong></div>
          <div class="rw-quota-stat">📺 Lượt QC còn: <strong>${q.adRemaining ?? 0}/${q.adUnlocked ?? 0}</strong> (mở tối đa 5)</div>
          <button id="rw-btn-watch-ad" type="button" class="btn btn-primary" ${
            q.canWatchAd ? '' : 'disabled'
          }>
            📺 Xem QC (+1 Lượt)
          </button>
        </div>
      </div>
    `;

    this.bodyEl.querySelector('#rw-btn-claim-streak')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      this.render();
      const res = await this.handlers.onClaimStreak?.();
      this.busy = false;
      if (res?.ok) {
        this.setMessage(`🔥 Đã nhận thành công +${formatVnd(res.amount)} thưởng giữ chuỗi Ngày ${res.dayIndex}!`, false);
      } else {
        this.setMessage(res?.error || 'Không thể nhận thưởng giữ chuỗi.', true);
      }
      this.render();
    });

    this.bodyEl.querySelector('#rw-btn-watch-ad')?.addEventListener('click', () => {
      this.openWatchAdModal();
    });
  }

  renderReferralTab(ov) {
    const rs = ov.referralSummary || {};
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const refLink = `${origin}/?ref=${ov.referralCode || ''}`;
    const pct = Math.min(100, Math.round(((rs.paidCount || 0) / (rs.maxFriends || 15)) * 100));

    const listHtml =
      !rs.list || rs.list.length === 0
        ? `<div class="dm-empty">Chưa có bạn bè nào đăng ký qua link của bạn. Hãy copy link mời gửi cho bạn bè ngay!</div>`
        : rs.list
            .map((item) => {
              const mins = Math.min(30, Math.floor((item.playSeconds || 0) / 60));
              const progPct = Math.min(100, Math.round(((item.playSeconds || 0) / (item.requiredSeconds || 1800)) * 100));
              let badge = `<span class="rw-ref-pill pending">⏱️ ${mins}/30 phút</span>`;
              if (item.status === 'paid') {
                badge = `<span class="rw-ref-pill paid">✅ +${formatVnd(item.rewardAmount)}</span>`;
              } else if (item.status === 'rejected_cheat') {
                badge = `<span class="rw-ref-pill cheat" title="${escapeHtml(item.cheatReason || '')}">🚫 Anti-Cheat</span>`;
              } else if (item.status === 'qualified') {
                badge = `<span class="rw-ref-pill pending">Đạt mốc (đã đủ 15/15)</span>`;
              }
              return `
                <div class="rw-ref-row">
                  <div style="flex:1; min-width:0;">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                      <strong>${escapeHtml(item.refereeName)} <span style="color:#94a3b8; font-size:11px;">(Lv.${item.refereeLevel})</span></strong>
                      ${badge}
                    </div>
                    <div class="mission-prog-track" style="margin-top:5px;">
                      <div class="mission-prog-fill" style="width:${progPct}%"></div>
                    </div>
                    ${
                      item.cheatReason
                        ? `<div style="font-size:10.5px; color:#fca5a5; margin-top:3px;">🛡️ ${escapeHtml(item.cheatReason)}</div>`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('');

    this.bodyEl.innerHTML = `
      <div class="rw-section-card">
        <div class="rw-section-head">
          <div>
            <strong>🔗 Link Giới Thiệu Của Bạn</strong>
            <div class="rw-sub">Mỗi bạn đăng ký qua link & chơi <strong>30 phút liên tiếp</strong> → bạn nhận <strong>+1.000đ</strong> (tối đa 15 bạn = <strong>15.000đ</strong>)</div>
          </div>
          <span class="rw-chip-gold">${rs.paidCount || 0}/${rs.maxFriends || 15} bạn (${formatVnd(rs.totalEarned || 0)})</span>
        </div>

        <div class="rw-ref-copy-row">
          <input id="rw-ref-link-input" class="text-input" type="text" readonly value="${escapeHtml(refLink)}" style="font-size:12px;" />
          <button id="rw-btn-copy-ref" type="button" class="btn btn-gold" style="white-space:nowrap;">📋 Copy Link</button>
        </div>

        <div class="mission-prog-track" style="margin-top:6px;">
          <div class="mission-prog-fill" style="width:${pct}%"></div>
        </div>

        <div class="rw-anticheat-note">
          🛡️ <strong>Chống gian lận Clone:</strong> Hệ thống tự kiểm tra IP, dấu vân tay thiết bị & thời gian chơi thật (không tính AFK). Tài khoản tự tạo clone mời bản thân sẽ bị từ chối thưởng & hạ điểm uy tín.
        </div>
      </div>

      <div class="rw-section-card">
        <strong style="font-size:13px;">👥 Danh sách bạn đã mời (${rs.list?.length || 0})</strong>
        <div class="rw-ref-list">${listHtml}</div>
      </div>
    `;

    this.bodyEl.querySelector('#rw-btn-copy-ref')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(refLink);
        this.setMessage('📋 Đã sao chép Link mời bạn! Gửi cho bạn bè để nhận 1.000đ/người nhé!', false);
      } catch {
        const inp = this.bodyEl.querySelector('#rw-ref-link-input');
        inp?.select();
        document.execCommand('copy');
        this.setMessage('📋 Đã sao chép Link mời bạn!', false);
      }
    });
  }

  renderRedeemTab(ov) {
    const balance = ov.rewardPoints || 0;
    const activeMethodObj =
      REDEMPTION_METHODS.find((m) => m.id === this.selectedMethod) || REDEMPTION_METHODS[0];

    const tierCardsHtml = REWARD_RULES.REDEEM_TIERS.map((amt) => {
      const can = balance >= amt;
      return `
        <button type="button" class="rw-tier-btn ${this.selectedAmount === amt ? 'active' : ''} ${
          can ? '' : 'insufficient'
        }" data-amt="${amt}">
          <strong>${formatVnd(amt)}</strong>
          <span>${can ? 'Đủ số dư ✓' : `Thiếu ${formatVnd(amt - balance)}`}</span>
        </button>
      `;
    }).join('');

    const historyHtml =
      !ov.redemptions || ov.redemptions.length === 0
        ? `<div class="dm-empty">Chưa có yêu cầu đổi thưởng nào.</div>`
        : ov.redemptions
            .map((r) => {
              const stLabel =
                r.status === 'paid'
                  ? '✅ Đã trả thưởng'
                  : r.status === 'approved'
                    ? '⏳ Đã duyệt'
                    : r.status === 'rejected'
                      ? '❌ Từ chối'
                      : '🕒 Chờ duyệt';
              return `
                <div class="rw-ledger-row">
                  <div>
                    <strong>${formatVnd(r.amount)}</strong> • ${r.method === 'bank' ? '🏦 CK' : '📱 Thẻ'} (${escapeHtml(r.provider_or_bank)})
                    <div style="font-size:11px; color:#94a3b8;">${escapeHtml(r.account_number)} ${
                r.account_holder ? `— ${escapeHtml(r.account_holder)}` : ''
              }</div>
                  </div>
                  <span class="rw-ref-pill ${r.status === 'paid' ? 'paid' : r.status === 'rejected' ? 'cheat' : 'pending'}">${stLabel}</span>
                </div>
              `;
            })
            .join('');

    const devBtn = this.isDevMode
      ? `<button id="rw-btn-dev-100k" type="button" class="btn btn-bot" style="padding:5px 10px; font-size:11px;">⚡ [DEV] +200.000đ Test</button>`
      : '';

    this.bodyEl.innerHTML = `
      <div class="rw-section-card">
        <div class="rw-section-head">
          <div>
            <strong>💳 Đổi Thưởng Thẻ Cào / Chuyển Khoản (Min ${formatVnd(REWARD_RULES.MIN_REDEEM_VND)} — 200k / 300k / 400k)</strong>
            <div class="rw-sub">Số dư hiện tại: <strong style="color:#34d399;">${formatVnd(balance)}</strong> • Điểm uy tín: <strong>${ov.trustScore ?? 100}/100</strong></div>
          </div>
          ${devBtn}
        </div>

        ${
          ov.isFlaggedClone
            ? `<div class="rw-anticheat-note" style="border-color:#ef4444; color:#fecaca;">🚫 Tài khoản đang bị gắn cờ Anti-Clone (${escapeHtml(ov.flagReason || '')}). Vui lòng gửi Phản Hồi nếu có nhầm lẫn.</div>`
            : ''
        }

        <div class="rw-tier-grid">${tierCardsHtml}</div>

        <div class="rw-method-tabs">
          ${REDEMPTION_METHODS.map(
            (m) => `
              <button type="button" class="shop-tab-btn ${m.id === this.selectedMethod ? 'active' : ''}" data-method="${m.id}">
                ${m.label}
              </button>
            `
          ).join('')}
        </div>

        <form id="rw-redeem-form" class="auth-form">
          <div class="field-group">
            <label class="field-label">${this.selectedMethod === 'bank' ? 'Ngân hàng / Ví điện tử' : 'Loại thẻ cào'}</label>
            <select id="rw-provider" class="text-input">
              ${activeMethodObj.providers.map((pr) => `<option value="${pr}">${pr}</option>`).join('')}
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">${
              this.selectedMethod === 'bank'
                ? 'Số tài khoản ngân hàng / Số MoMo'
                : 'Số điện thoại hoặc Email nhận mã thẻ'
            }</label>
            <input id="rw-account" class="text-input" type="text" maxlength="60" placeholder="${
              this.selectedMethod === 'bank' ? 'VD: 1903xxxxxxx' : 'VD: 09xx.xxx.xxx hoặc email@...'
            }" required />
          </div>
          ${
            this.selectedMethod === 'bank'
              ? `
                <div class="field-group">
                  <label class="field-label">Tên chủ tài khoản (IN HOA không dấu)</label>
                  <input id="rw-holder" class="text-input" type="text" maxlength="60" placeholder="VD: NGUYEN VAN A" required />
                </div>
              `
              : ''
          }
          <div class="field-group">
            <label class="field-label">Ghi chú thêm (không bắt buộc)</label>
            <input id="rw-note" class="text-input" type="text" maxlength="160" placeholder="Ghi chú cho quản trị viên..." />
          </div>
          <button type="submit" class="btn btn-gold" style="width:100%;" ${
            this.busy || balance < this.selectedAmount || ov.isFlaggedClone ? 'disabled' : ''
          }>
            ${
              balance < this.selectedAmount
                ? `🔒 Cần tối thiểu ${formatVnd(this.selectedAmount)}`
                : `💳 Gửi Yêu Cầu Đổi ${formatVnd(this.selectedAmount)}`
            }
          </button>
        </form>
      </div>

      <div class="rw-section-card">
        <strong style="font-size:13px;">📋 Lịch sử yêu cầu đổi thưởng</strong>
        <div class="rw-ref-list">${historyHtml}</div>
      </div>
    `;

    this.bodyEl.querySelectorAll('.rw-tier-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedAmount = Number(btn.dataset.amt);
        this.renderRedeemTab(ov);
      });
    });

    this.bodyEl.querySelectorAll('[data-method]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMethod = btn.dataset.method;
        this.renderRedeemTab(ov);
      });
    });

    this.bodyEl.querySelector('#rw-btn-dev-100k')?.addEventListener('click', async () => {
      const res = await this.handlers.onDevAddRewardPoints?.(200000);
      if (res?.ok) {
        this.setMessage('⚡ [DEV] Đã cộng nhanh +200.000đ test đổi thưởng!', false);
      }
    });

    this.bodyEl.querySelector('#rw-redeem-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (this.busy) return;
      this.busy = true;
      this.setMessage('');
      const payload = {
        amount: this.selectedAmount,
        method: this.selectedMethod,
        providerOrBank: this.bodyEl.querySelector('#rw-provider')?.value || '',
        accountNumber: this.bodyEl.querySelector('#rw-account')?.value.trim() || '',
        accountHolder: this.bodyEl.querySelector('#rw-holder')?.value.trim() || '',
        note: this.bodyEl.querySelector('#rw-note')?.value.trim() || '',
      };
      const res = await this.handlers.onSubmitRedemption?.(payload);
      this.busy = false;
      if (res?.ok) {
        this.setMessage(res.message || '✅ Đã gửi yêu cầu đổi thưởng thành công!', false);
      } else {
        this.setMessage(res?.error || 'Không thể gửi yêu cầu đổi thưởng.', true);
      }
      this.render();
    });
  }

  renderLedgerTab(ov) {
    const rows = ov.ledger || [];
    const html =
      rows.length === 0
        ? `<div class="dm-empty">Chưa có giao dịch điểm thưởng nào.</div>`
        : rows
            .map((item) => {
              const pos = item.amount >= 0;
              return `
                <div class="rw-ledger-row">
                  <div>
                    <div style="font-size:12px; color:#e2e8f0;">${escapeHtml(item.description)}</div>
                    <div style="font-size:10px; color:#64748b;">${new Date(item.created_at).toLocaleString('vi-VN')}</div>
                  </div>
                  <strong style="color:${pos ? '#34d399' : '#f87171'}; white-space:nowrap;">
                    ${pos ? '+' : ''}${formatVnd(item.amount)}
                  </strong>
                </div>
              `;
            })
            .join('');

    this.bodyEl.innerHTML = `
      <div class="rw-section-card">
        <div class="rw-section-head">
          <strong>📜 Sao Kê Điểm Thưởng Minh Bạch</strong>
          <span class="rw-chip-blue">🛡️ Uy tín Anti-Cheat: ${ov.trustScore ?? 100}/100</span>
        </div>
        <div class="rw-ref-list">${html}</div>
      </div>
    `;
  }
}
