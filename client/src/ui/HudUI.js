import { FACTIONS } from '../../../shared/factions.js';
import { getSkillDef, SKILL_SLOT_2_UNLOCK_LEVEL } from '../../../shared/skills.js';
import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';
import { getAnimeSticker } from '../../../shared/social.js';

export class HudUI {
  constructor(rootEl, toastStageEl, handlers) {
    this.rootEl = rootEl;
    this.toastStageEl = toastStageEl;
    this.handlers = handlers;
    this.graphicsLevel = handlers.initialGraphicsLevel || 'medium';
    this.isMuted = Boolean(handlers.initialMuted);
    this.targetingSlot = null;

    this.rootEl.classList.add('xianxia-match-hud');
    this.renderShell();
    this.bindEvents();
    this.syncGraphicsButtons(this.graphicsLevel);
    this.syncAudioButton(this.isMuted);
  }

  renderShell() {
    this.rootEl.innerHTML = `
      <!-- Thanh trên cùng: Mã phòng + Vòng đấu + 4 người chơi -->
      <div style="display:flex; flex-direction:column; gap:4px;">
        <div class="hud-top-row">
          <div class="glass hud-room-pill">
            <span>Phòng</span>
            <strong id="hud-room-code">-----</strong>
            <span style="color:#64748b;">•</span>
            <span id="hud-round-label" style="color:#38bdf8; font-weight:700;">Vòng 1</span>
            <span id="hud-balanced-tag" class="balanced-badge hidden">⚖️ Cân Bằng</span>
            <span id="hud-spec-count" class="spec-count-pill hidden" title="Số khán giả đang theo dõi">👁️ 0</span>
            <button id="hud-btn-leave" type="button" class="btn btn-ghost" style="padding:4px 8px; font-size:11px;">
              Rời
            </button>
          </div>

          <div id="hud-players-strip" class="hud-players-strip"></div>
        </div>

        <!-- Banner Sự Kiện Toàn Bản Đồ -->
        <div id="hud-event-banner" class="glass hud-event-banner hidden"></div>
      </div>

      <!-- Góc phải: Thanh công cụ dọc Ngọc Bích – Vàng Kim liền mạch -->
      <div class="hud-right-rail" id="hud-right-rail">
        <div class="glass hud-rail-unified">
          <div class="hud-rail-box hud-rail-part" id="hud-emoji-rail">
            <button id="hud-btn-match-emote" type="button" class="rail-icon-btn" title="Chat nhanh & Bộ Icon theo cấp">💬</button>
            <button type="button" class="rail-icon-btn" data-emoji="😂" title="Cười lớn">😂</button>
            <button type="button" class="rail-icon-btn" data-emoji="🔥" title="Cháy lên">🔥</button>
            <button type="button" class="rail-icon-btn" data-emoji="👏" title="Vỗ tay">👏</button>
            <button type="button" class="rail-icon-btn" data-emoji="😎" title="Quá ngầu">😎</button>
          </div>
          <div class="hud-rail-divider" aria-hidden="true"></div>
          <div class="hud-rail-box hud-rail-part">
            <button id="hud-btn-cam-mode" type="button" class="rail-icon-btn cam-mode-btn" title="Chuyển góc nhìn 3D Điện Ảnh / 2.5D Chiến Thuật">
              🎥 3D
            </button>
            <button id="hud-btn-voice" type="button" class="rail-icon-btn" title="Bật/Tắt Voice Chat trực tiếp trong trận">🎙️</button>
            <button id="hud-btn-audio" type="button" class="rail-icon-btn" title="Bật / Tắt âm thanh">🔊</button>
            <button id="hud-btn-log" type="button" class="rail-icon-btn" title="Nhật ký trận đấu">📜</button>
            <button id="hud-btn-settings" type="button" class="rail-icon-btn" title="Cài đặt đồ họa & camera">⚙️</button>
          </div>
        </div>

        <div id="hud-log-popover" class="glass log-popover hidden">
          <div class="field-label">Nhật ký trận đấu</div>
          <div id="hud-log-scroll" class="log-scroll"></div>
        </div>

        <div id="hud-settings-popover" class="glass settings-popover hidden">
          <div class="field-label">Mức đồ họa (tối ưu 60fps)</div>
          <div class="seg-group" id="hud-graphics-switcher" style="justify-content:space-between;">
            <button type="button" class="seg-btn" data-level="low">Thấp</button>
            <button type="button" class="seg-btn" data-level="medium">Trung bình</button>
            <button type="button" class="seg-btn" data-level="high">Cao</button>
          </div>
          <button id="hud-btn-reset-cam" type="button" class="btn btn-ghost" style="width:100%;">
            🎥 Đặt lại góc camera
          </button>
          <label class="balanced-toggle" style="padding:4px 2px;">
            <input id="hud-action-cam-toggle" type="checkbox" checked />
            <span>🎬 Camera Điện Ảnh (Rung/Lia)</span>
          </label>
          <label class="balanced-toggle" style="padding:4px 2px;">
            <input id="hud-skill-video-toggle" type="checkbox" checked />
            <span>🎞️ Video Tuyệt Kỹ (Full Hoạt Ảnh)</span>
          </label>
          <div class="audio-slider-group">
            <div class="audio-slider-row">
              <div class="audio-slider-head">
                <span>🎵 Nhạc Nền (BGM)</span>
                <span id="hud-bgm-pct">22%</span>
              </div>
              <input id="hud-bgm-slider" class="audio-range" type="range" min="0" max="100" value="22" />
            </div>
            <div class="audio-slider-row">
              <div class="audio-slider-head">
                <span>🔊 Hiệu Ứng (SFX)</span>
                <span id="hud-sfx-pct">65%</span>
              </div>
              <input id="hud-sfx-slider" class="audio-range" type="range" min="0" max="100" value="65" />
            </div>
          </div>
          <button id="hud-btn-test-rage" type="button" class="btn btn-gold hidden" style="width:100%;">
            ⚡ Test Nộ 100%
          </button>
          <button id="hud-btn-dev-grant" type="button" class="btn btn-bot hidden" style="width:100%;">
            ⚡ +500 EXP & +10 Điểm KN
          </button>
          <button id="hud-btn-dev-gold-rank" type="button" class="btn btn-gold hidden" style="width:100%;">
            💰 +1000 Vàng & +250 Rank
          </button>
          <button id="hud-btn-dev-shards" type="button" class="btn btn-bot hidden" style="width:100%;">
            🌀 +50 Mảnh Thời Không
          </button>
          <button id="hud-btn-dev-wormhole" type="button" class="btn btn-primary hidden" style="width:100%;">
            🌀 Ép Mở Lỗ Giun Thế Giới
          </button>
          <div id="hud-dev-levels" class="hidden" style="display:grid; grid-template-columns:repeat(3,1fr); gap:4px;">
            <button type="button" class="btn btn-ghost hud-dev-lv" data-lv="10" style="padding:6px 4px; font-size:11px;">⚡ Lv 10</button>
            <button type="button" class="btn btn-ghost hud-dev-lv" data-lv="20" style="padding:6px 4px; font-size:11px;">⚡ Lv 20</button>
            <button type="button" class="btn btn-ghost hud-dev-lv" data-lv="30" style="padding:6px 4px; font-size:11px;">⚡ Lv 30</button>
          </div>
        </div>
      </div>

      <!-- Góc dưới giữa: Trạng thái lượt, chọn mục tiêu/nước đi nhanh, Đổ Xúc Xắc + 2 Thẻ Kỹ Năng -->
      <div class="hud-bottom-area">
        <div id="hud-status-strip" class="glass hud-status-strip"></div>
        <div id="hud-moves-bar" class="hud-moves-bar hidden"></div>

        <div id="hud-spectator-banner" class="glass spectator-bottom-banner hidden">
          <span>👁️ <strong>CHẾ ĐỘ KHÁN GIẢ</strong> — Đang theo dõi trận đấu trực tiếp (<span id="hud-spec-banner-count">1</span> người xem)</span>
          <button id="hud-btn-spec-leave" type="button" class="btn btn-ghost" style="padding:6px 12px; font-size:12px;">
            🚪 Rời khỏi bàn
          </button>
        </div>

        <div class="hud-bottom-dock" id="hud-bottom-dock">
          <button id="hud-btn-roll" type="button" class="roll-btn-hero">
            <span class="roll-shimmer" aria-hidden="true"></span>
            <span class="roll-btn-title">🎲 ĐỔ XÚC XẮC</span>
            <small id="hud-roll-sub">Chờ tới lượt...</small>
          </button>

          <div class="hud-skills-pair">
            <!-- Skill Slot 1 (100 Nộ) -->
            <button type="button" class="skill-card-hud" id="hud-skill-1">
              <div class="skill-tooltip" id="hud-skill1-tooltip"></div>
              <div class="skill-card-frame" id="hud-skill1-frame">
                <div class="skill-fallback-art" id="hud-skill1-fallback"></div>
                <img id="hud-skill1-img" src="/cards/skill_tutien.png" alt="Kỹ năng 1" />
                <span id="hud-skill1-lv" class="hud-skill-lv-badge">Lv.1</span>
              </div>
              <div class="skill-card-footer">
                <div class="rage-bar-track">
                  <div id="hud-skill1-rage-fill" class="rage-bar-fill" style="width:0%"></div>
                </div>
                <div class="skill-card-meta">
                  <span id="hud-skill1-status">100 Nộ</span>
                  <span id="hud-skill1-rage-text" class="skill-rage-label">0%</span>
                </div>
              </div>
            </button>

            <!-- Skill Slot 2 (75 Nộ, Mở khóa Lv.5) -->
            <button type="button" class="skill-card-hud" id="hud-skill-2">
              <div class="skill-tooltip" id="hud-skill2-tooltip"></div>
              <div class="skill-card-frame" id="hud-skill2-frame">
                <div class="skill-fallback-art" id="hud-skill2-fallback"></div>
                <img id="hud-skill2-img" src="" alt="Kỹ năng 2" />
                <span id="hud-skill2-lv" class="hud-skill-lv-badge">Lv.1</span>
                <div id="hud-skill2-lock" class="hud-skill-lock-overlay hidden">🔒 Lv.5</div>
              </div>
              <div class="skill-card-footer">
                <div class="rage-bar-track">
                  <div id="hud-skill2-rage-fill" class="rage-bar-fill skill2-fill" style="width:0%"></div>
                </div>
                <div class="skill-card-meta">
                  <span id="hud-skill2-status">75 Nộ</span>
                  <span id="hud-skill2-rage-text" class="skill-rage-label">0/75</span>
                </div>
              </div>
            </button>
          </div>
        </div>
      </div>

      <!-- Màn hình Chiến Thắng -->
      <div id="hud-victory-modal" class="victory-modal hidden">
        <div class="glass victory-box">
          <h2 id="hud-victory-title">🏆 CHIẾN THẮNG!</h2>
          <p id="hud-victory-sub" style="font-size:13px; color:#cbd5e1;"></p>
          <div id="hud-victory-exp" class="victory-exp-card hidden"></div>
          <div style="display:flex; gap:10px; justify-content:center; margin-top:6px;">
            <button id="hud-btn-rematch" type="button" class="btn btn-success hidden">🔄 Đấu lại trận mới</button>
            <button id="hud-btn-victory-leave" type="button" class="btn btn-ghost">🚪 Về Sảnh Chờ</button>
          </div>
        </div>
      </div>
    `;

    this.roomCodeEl = this.rootEl.querySelector('#hud-room-code');
    this.roundLabelEl = this.rootEl.querySelector('#hud-round-label');
    this.balancedTagEl = this.rootEl.querySelector('#hud-balanced-tag');
    this.specCountEl = this.rootEl.querySelector('#hud-spec-count');
    this.spectatorBannerEl = this.rootEl.querySelector('#hud-spectator-banner');
    this.specBannerCountEl = this.rootEl.querySelector('#hud-spec-banner-count');
    this.btnSpecLeave = this.rootEl.querySelector('#hud-btn-spec-leave');
    this.bottomDockEl = this.rootEl.querySelector('#hud-bottom-dock');
    this.eventBannerEl = this.rootEl.querySelector('#hud-event-banner');
    this.btnLeave = this.rootEl.querySelector('#hud-btn-leave');
    this.playersStrip = this.rootEl.querySelector('#hud-players-strip');
    this.rightRailEl = this.rootEl.querySelector('#hud-right-rail');
    this.btnMatchEmote = this.rootEl.querySelector('#hud-btn-match-emote');
    this.emojiRail = this.rootEl.querySelector('#hud-emoji-rail');
    this.btnCamMode = this.rootEl.querySelector('#hud-btn-cam-mode');
    this.btnVoice = this.rootEl.querySelector('#hud-btn-voice');
    this.btnAudio = this.rootEl.querySelector('#hud-btn-audio');
    this.btnLog = this.rootEl.querySelector('#hud-btn-log');
    this.btnSettings = this.rootEl.querySelector('#hud-btn-settings');
    this.logPopover = this.rootEl.querySelector('#hud-log-popover');
    this.logScroll = this.rootEl.querySelector('#hud-log-scroll');
    this.settingsPopover = this.rootEl.querySelector('#hud-settings-popover');
    this.graphicsSwitcher = this.rootEl.querySelector('#hud-graphics-switcher');
    this.btnResetCam = this.rootEl.querySelector('#hud-btn-reset-cam');
    this.actionCamToggle = this.rootEl.querySelector('#hud-action-cam-toggle');
    this.skillVideoToggle = this.rootEl.querySelector('#hud-skill-video-toggle');
    if (this.skillVideoToggle && typeof this.handlers.initialSkillVideoEnabled === 'boolean') {
      this.skillVideoToggle.checked = this.handlers.initialSkillVideoEnabled;
    }
    this.bgmSlider = this.rootEl.querySelector('#hud-bgm-slider');
    this.bgmPctEl = this.rootEl.querySelector('#hud-bgm-pct');
    this.sfxSlider = this.rootEl.querySelector('#hud-sfx-slider');
    this.sfxPctEl = this.rootEl.querySelector('#hud-sfx-pct');
    this.btnTestRage = this.rootEl.querySelector('#hud-btn-test-rage');
    this.btnDevGrant = this.rootEl.querySelector('#hud-btn-dev-grant');
    this.btnDevGoldRank = this.rootEl.querySelector('#hud-btn-dev-gold-rank');
    this.btnDevShards = this.rootEl.querySelector('#hud-btn-dev-shards');
    this.btnDevWormhole = this.rootEl.querySelector('#hud-btn-dev-wormhole');
    this.devLevelsBox = this.rootEl.querySelector('#hud-dev-levels');

    const isDevMode =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('dev') === '1';
    this.btnTestRage.classList.toggle('hidden', !isDevMode);
    this.btnDevGrant.classList.toggle('hidden', !isDevMode);
    this.btnDevGoldRank.classList.toggle('hidden', !isDevMode);
    this.btnDevShards?.classList.toggle('hidden', !isDevMode);
    this.btnDevWormhole?.classList.toggle('hidden', !isDevMode);
    this.devLevelsBox.classList.toggle('hidden', !isDevMode);

    this.statusStrip = this.rootEl.querySelector('#hud-status-strip');
    this.movesBar = this.rootEl.querySelector('#hud-moves-bar');
    this.btnRoll = this.rootEl.querySelector('#hud-btn-roll');
    this.rollSub = this.rootEl.querySelector('#hud-roll-sub');

    this.skill1 = {
      slotBtn: this.rootEl.querySelector('#hud-skill-1'),
      frame: this.rootEl.querySelector('#hud-skill1-frame'),
      fallback: this.rootEl.querySelector('#hud-skill1-fallback'),
      img: this.rootEl.querySelector('#hud-skill1-img'),
      lv: this.rootEl.querySelector('#hud-skill1-lv'),
      tooltip: this.rootEl.querySelector('#hud-skill1-tooltip'),
      rageFill: this.rootEl.querySelector('#hud-skill1-rage-fill'),
      rageText: this.rootEl.querySelector('#hud-skill1-rage-text'),
      status: this.rootEl.querySelector('#hud-skill1-status'),
      lastSrc: '',
    };

    this.skill2 = {
      slotBtn: this.rootEl.querySelector('#hud-skill-2'),
      frame: this.rootEl.querySelector('#hud-skill2-frame'),
      fallback: this.rootEl.querySelector('#hud-skill2-fallback'),
      img: this.rootEl.querySelector('#hud-skill2-img'),
      lv: this.rootEl.querySelector('#hud-skill2-lv'),
      lockOverlay: this.rootEl.querySelector('#hud-skill2-lock'),
      tooltip: this.rootEl.querySelector('#hud-skill2-tooltip'),
      rageFill: this.rootEl.querySelector('#hud-skill2-rage-fill'),
      rageText: this.rootEl.querySelector('#hud-skill2-rage-text'),
      status: this.rootEl.querySelector('#hud-skill2-status'),
      lastSrc: '',
    };

    // Không hiển thị ảnh vỡ nếu file skill2_<faction>.png chưa có
    for (const sk of [this.skill1, this.skill2]) {
      sk.img.addEventListener('error', () => {
        sk.img.style.display = 'none';
      });
      sk.img.addEventListener('load', () => {
        sk.img.style.display = 'block';
      });
    }

    this.victoryModal = this.rootEl.querySelector('#hud-victory-modal');
    this.victoryTitle = this.rootEl.querySelector('#hud-victory-title');
    this.victorySub = this.rootEl.querySelector('#hud-victory-sub');
    this.victoryExpEl = this.rootEl.querySelector('#hud-victory-exp');
    this.btnRematch = this.rootEl.querySelector('#hud-btn-rematch');
    this.btnVictoryLeave = this.rootEl.querySelector('#hud-btn-victory-leave');
  }

  bindEvents() {
    this.btnLeave.addEventListener('click', () => this.handlers.onLeaveRoom?.());
    this.btnSpecLeave.addEventListener('click', () => this.handlers.onLeaveRoom?.());
    this.btnVictoryLeave.addEventListener('click', () => this.handlers.onLeaveRoom?.());
    this.btnRematch.addEventListener('click', () => this.handlers.onRematch?.());
    this.btnRoll.addEventListener('click', () => this.handlers.onRollDice?.());
    this.skill1.slotBtn.addEventListener('click', () => this.handlers.onClickSkillCard?.(1));
    this.skill2.slotBtn.addEventListener('click', () => this.handlers.onClickSkillCard?.(2));

    this.btnCamMode.addEventListener('click', () => this.handlers.onToggleCameraMode?.());
    this.btnVoice?.addEventListener('click', () => this.handlers.onToggleVoiceChat?.());
    this.btnAudio.addEventListener('click', () => this.handlers.onToggleAudio?.());

    this.emojiRail.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-emoji]');
      if (!btn) return;
      this.handlers.onSendEmoji?.(btn.dataset.emoji);
    });

    this.btnSettings.addEventListener('click', () => {
      this.settingsPopover.classList.toggle('hidden');
      this.logPopover.classList.add('hidden');
    });

    this.btnLog.addEventListener('click', () => {
      this.logPopover.classList.toggle('hidden');
      this.settingsPopover.classList.add('hidden');
    });

    this.graphicsSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      this.handlers.onChangeGraphics?.(btn.dataset.level);
    });

    this.btnResetCam.addEventListener('click', () => {
      this.handlers.onResetCamera?.();
      this.settingsPopover.classList.add('hidden');
    });

    this.actionCamToggle.addEventListener('change', () => {
      this.handlers.onToggleActionCam?.(Boolean(this.actionCamToggle.checked));
    });

    this.skillVideoToggle?.addEventListener('change', () => {
      this.handlers.onToggleSkillVideo?.(Boolean(this.skillVideoToggle.checked));
    });

    this.bgmSlider?.addEventListener('input', () => {
      const pct = Number(this.bgmSlider.value);
      if (this.bgmPctEl) this.bgmPctEl.textContent = `${pct}%`;
      this.handlers.onChangeBgmVolume?.(pct / 100);
    });

    this.sfxSlider?.addEventListener('input', () => {
      const pct = Number(this.sfxSlider.value);
      if (this.sfxPctEl) this.sfxPctEl.textContent = `${pct}%`;
      this.handlers.onChangeSfxVolume?.(pct / 100);
    });

    this.btnTestRage.addEventListener('click', () => {
      this.handlers.onTestFillRage?.();
      this.settingsPopover.classList.add('hidden');
    });

    this.btnDevGrant.addEventListener('click', () => {
      this.handlers.onDevGrantProgress?.();
      this.settingsPopover.classList.add('hidden');
    });

    this.btnDevGoldRank.addEventListener('click', () => {
      this.handlers.onDevAddGoldRank?.();
      this.settingsPopover.classList.add('hidden');
    });

    this.btnDevShards?.addEventListener('click', () => {
      this.handlers.onDevAddTimeShards?.();
      this.settingsPopover.classList.add('hidden');
    });

    this.btnDevWormhole?.addEventListener('click', () => {
      this.handlers.onDevForceWormhole?.();
      this.settingsPopover.classList.add('hidden');
    });

    this.devLevelsBox.querySelectorAll('.hud-dev-lv').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlers.onDevSetLevel?.(Number(btn.dataset.lv));
        this.settingsPopover.classList.add('hidden');
      });
    });
  }

  syncGraphicsButtons(level) {
    this.graphicsLevel = level;
    this.graphicsSwitcher.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.level === level);
    });
    this.rootEl.classList.toggle('hud-gfx-low', level === 'low');
    this.rootEl.classList.toggle('hud-gfx-high', level === 'high');
  }

  syncAudioButton(muted, bgmVol = null, sfxVol = null) {
    this.isMuted = Boolean(muted);
    this.btnAudio.textContent = this.isMuted ? '🔇' : '🔊';
    this.btnAudio.title = this.isMuted
      ? 'Âm thanh đang tắt (Bấm để bật)'
      : 'Âm thanh đang bật (Bấm để tắt)';
    if (bgmVol !== null && this.bgmSlider) {
      const pct = Math.round(bgmVol * 100);
      this.bgmSlider.value = String(pct);
      if (this.bgmPctEl) this.bgmPctEl.textContent = `${pct}%`;
    }
    if (sfxVol !== null && this.sfxSlider) {
      const pct = Math.round(sfxVol * 100);
      this.sfxSlider.value = String(pct);
      if (this.sfxPctEl) this.sfxPctEl.textContent = `${pct}%`;
    }
  }

  syncVoiceButton({ inVoice = false, micMuted = false } = {}) {
    if (!this.btnVoice) return;
    this.btnVoice.classList.toggle('voice-active', Boolean(inVoice && !micMuted));
    this.btnVoice.textContent = inVoice ? (micMuted ? '🔇' : '🎙️') : '🎙️';
    this.btnVoice.title = inVoice
      ? 'Đang bật Voice Chat trong trận (Bấm để rời kênh thoại)'
      : 'Bấm để bật Voice Chat trực tiếp trong trận';
  }

  setPlayerSpeaking(playerId, speaking) {
    const chip = this.playersStrip?.querySelector(`[data-player-id="${playerId}"]`);
    if (!chip) return;
    chip.classList.toggle('is-speaking', Boolean(speaking));
  }

  syncCameraControls(viewMode = '3d', actionCamEnabled = true) {
    if (this.btnCamMode) {
      const is25d = viewMode === '2.5d';
      this.btnCamMode.textContent = is25d ? '🗺️ 2.5D' : '🎥 3D';
      this.btnCamMode.classList.toggle('is-25d', is25d);
      this.btnCamMode.title = is25d
        ? 'Đang ở góc nhìn 2.5D Chiến Thuật (Bấm để về 3D Điện Ảnh)'
        : 'Đang ở góc nhìn 3D Điện Ảnh (Bấm để sang 2.5D Chiến Thuật)';
    }
    if (this.actionCamToggle) {
      this.actionCamToggle.checked = Boolean(actionCamEnabled);
    }
  }

  appendLog(message, type = '') {
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`;
    const time = new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    entry.textContent = `[${time}] ${message}`;
    this.logScroll.prepend(entry);
    while (this.logScroll.children.length > 45) {
      this.logScroll.removeChild(this.logScroll.lastChild);
    }
  }

  getRightRailEl() {
    return this.rightRailEl;
  }

  getMatchEmoteTriggerBtn() {
    return this.btnMatchEmote;
  }

  closeRightPopovers() {
    this.settingsPopover.classList.add('hidden');
    this.logPopover.classList.add('hidden');
  }

  /**
   * Hiển thị bong bóng Chat Nhanh hoặc Emote phóng to ngay trên thẻ người chơi tương ứng.
   */
  showPlayerEmoteBubble(evt) {
    const chip = this.playersStrip?.querySelector(`[data-player-id="${evt.playerId}"]`);
    if (!chip) {
      this.showFloatingToast(`${evt.playerName}: ${evt.value}`);
      return;
    }

    const existing = chip.querySelector('.hud-emote-bubble');
    if (existing) existing.remove();

    const bubble = document.createElement('div');
    if (evt.kind === 'sticker') {
      const sticker = getAnimeSticker(evt.value);
      bubble.className = 'hud-emote-bubble kind-sticker';
      if (sticker) {
        const img = document.createElement('img');
        img.src = sticker.src;
        img.alt = sticker.label;
        img.className = 'hud-sticker-bubble-img';
        bubble.appendChild(img);
      } else {
        bubble.textContent = '🎌';
      }
    } else {
      bubble.className = `hud-emote-bubble ${evt.kind === 'emote' ? 'kind-emote' : 'kind-text'}`;
      bubble.textContent = evt.value;
    }
    chip.appendChild(bubble);
    setTimeout(() => bubble.remove(), 2900);
  }

  showFloatingToast(text, { borderColor = '', extraClass = '' } = {}) {
    const toast = document.createElement('div');
    toast.className = `floating-toast ${extraClass}`;
    if (borderColor) toast.style.borderColor = borderColor;
    toast.textContent = text;
    const randomOffset = (Math.random() - 0.5) * 140;
    toast.style.left = `calc(50% + ${randomOffset}px)`;
    this.toastStageEl.appendChild(toast);
    setTimeout(() => toast.remove(), 2350);
  }

  setProgressionSummary(data) {
    if (!this.victoryExpEl) return;
    if (!data) {
      this.victoryExpEl.classList.add('hidden');
      this.victoryExpEl.innerHTML = '';
      return;
    }

    this.victoryExpEl.classList.remove('hidden');

    if (data.isGuest) {
      this.victoryExpEl.innerHTML = `
        <div class="exp-summary-head">👤 Chế độ Khách (Hạng #${data.placement || '-'})</div>
        <div class="exp-breakdown">
          <span>Thưởng trận: +${data.baseExp} EXP</span>
          <span>Đá ngựa (${data.kicksCount}): +${data.kickBonus} EXP</span>
          ${data.gainedGold ? `<span style="color:#facc15;">💰 +${data.gainedGold} Vàng</span>` : ''}
        </div>
        <div style="font-size:11px; color:#94a3b8;">
          Đăng nhập tại Sảnh Chờ để lưu <strong>+${data.gainedExp} EXP</strong>, tích <strong>Vàng</strong> mua Skin 3D & leo BXH!
        </div>
      `;
      return;
    }

    const p = data.profile;
    const pct = Math.min(100, Math.round((p.exp / Math.max(1, p.nextLevelExp)) * 100));
    const unlocksBgHtml =
      data.newlyUnlockedBackgrounds?.length > 0
        ? `<div class="exp-unlock-note">🌌 Mở khóa Background: ${data.newlyUnlockedBackgrounds
            .map((b) => `${b.icon} <strong>${b.name}</strong>`)
            .join(', ')}</div>`
        : '';

    const unlocksTierHtml =
      data.newlyUnlockedTiers?.length > 0
        ? `<div class="exp-unlock-note" style="color:#fde047;">🎖️ Mở khóa Khung & Danh hiệu: ${data.newlyUnlockedTiers
            .map((t) => `${t.icon} <strong>${t.frameName}</strong> ("${t.title}")`)
            .join(', ')}</div>`
        : '';

    const rankRowHtml = data.isRanked
      ? `
        <div class="victory-rank-row">
          <span>🏆 Đấu Hạng (Hạng #${data.placement || '-'}):</span>
          <strong style="color:${data.rankDelta >= 0 ? '#4ade80' : '#fb7185'};">
            ${data.rankDelta >= 0 ? `+${data.rankDelta}` : data.rankDelta} ĐR
          </strong>
          <span style="color:${data.newRankTier?.colorHex || '#facc15'};">
            ${data.newRankTier?.icon || '🏆'} ${data.newRankTier?.name || ''} (${data.newRankPoints ?? p.rankPoints} ĐR)
          </span>
        </div>
      `
      : '';

    const fp = data.factionProgress;
    const fpFact = fp ? FACTIONS[fp.faction] : null;
    const factionProgHtml =
      fp && fpFact
        ? `
          <div class="exp-unlock-note" style="color:${fpFact.hexColor}; border-color:${fpFact.hexColor}55;">
            ${fpFact.icon} Cày Giới <strong>${fpFact.shortName}</strong>: <strong>+${fp.gainedExp} EXP</strong> •
            ${
              fp.levelUp
                ? `🎉 Lên <strong>Lv.${fp.prevLevel} → Lv.${fp.newLevel}</strong> (+${fp.levelsGained} ĐKN ${fpFact.shortName})`
                : `Lv.${fp.newLevel} (${fp.newExp}/${fp.nextLevelExp} EXP)`
            }
          </div>
        `
        : '';

    const mv = data.multiverseReward;
    const mvHtml = mv
      ? `
        <div class="exp-unlock-note" style="color:#7dd3fc; border-color:rgba(56,189,248,0.45);">
          🌀 Đa Vũ Trụ: <strong>+${mv.gainedShards} Mảnh Thời Không</strong>${
            mv.buffGranted && mv.buffFactionId
              ? ` • ✨ Buff +${mv.buffBonusPct}% tài nguyên <strong>${FACTIONS[mv.buffFactionId]?.shortName || mv.buffFactionId}</strong> (${mv.buffHours} giờ)`
              : ''
          }
        </div>
      `
      : '';

    this.victoryExpEl.innerHTML = `
      <div class="exp-summary-head">
        <span>✨ Nhận thưởng (Hạng #${data.placement || '-'})</span>
        <div style="display:flex; gap:8px; align-items:center;">
          <strong style="color:#fde047;">+${data.gainedExp} EXP</strong>
          ${data.gainedGold ? `<strong style="color:#facc15;">+${data.gainedGold} 💰</strong>` : ''}
        </div>
      </div>
      <div class="exp-breakdown">
        <span>${data.isWinner ? '🏆 Về Nhất' : '⚔️ Hoàn thành'}: +${data.baseExp} EXP</span>
        <span>💥 Đá ngựa (${data.kicksCount}): +${data.kickBonus} EXP</span>
        ${data.gainedGold ? `<span style="color:#fde047;">💰 Vàng: +${data.baseGold}${data.kickGold ? ` (+${data.kickGold} đá)` : ''}</span>` : ''}
        ${
          data.rewardNote
            ? `<span style="color:${(data.rewardDelta || 0) >= 0 ? '#34d399' : '#f87171'}; font-weight:800;">${data.rewardNote}</span>`
            : ''
        }
      </div>
      ${factionProgHtml}
      ${mvHtml}
      ${rankRowHtml}
      ${
        data.levelUp
          ? `<div class="levelup-banner">🎉 CHÚC MỪNG LÊN CẤP! Lv.${data.prevLevel} → Lv.${data.newLevel} (+${data.levelsGained} Điểm Kỹ Năng)</div>`
          : ''
      }
      ${unlocksTierHtml}
      ${unlocksBgHtml}
      <div class="profile-exp-row" style="margin-top:4px;">
        <span class="level-badge" style="font-size:11px; padding:2px 8px;">Lv.${p.level}</span>
        <div class="profile-exp-track">
          <div class="profile-exp-fill" style="width:${pct}%"></div>
        </div>
        <span class="profile-exp-text">${p.exp}/${p.nextLevelExp}</span>
      </div>
    `;
  }

  updateSkillCardView(uiObj, { faction, skillDef, level, rage, unlocked, silenced, isMyRollPhase, targets, isTargeting }) {
    if (!faction || !skillDef) return;

    uiObj.slotBtn.style.setProperty('--faction-color', faction.hexColor);
    uiObj.slotBtn.style.setProperty('--faction-glow', `${faction.hexColor}aa`);
    uiObj.frame.style.background = `linear-gradient(155deg, ${faction.hexColor}66, #080d1b 85%)`;
    uiObj.fallback.innerHTML = `
      <span class="skill-fb-icon">${skillDef.icon}</span>
      <span class="skill-fb-name">${skillDef.name}</span>
    `;

    if (uiObj.lastSrc !== skillDef.cardImage) {
      uiObj.lastSrc = skillDef.cardImage;
      uiObj.img.style.display = 'none';
      uiObj.img.setAttribute('src', skillDef.cardImage);
      uiObj.img.setAttribute('alt', skillDef.name);
    }

    uiObj.lv.textContent = `Lv.${level}`;
    if (uiObj.lockOverlay) {
      uiObj.lockOverlay.classList.toggle('hidden', unlocked);
      uiObj.lockOverlay.textContent = `🔒 Lv.${SKILL_SLOT_2_UNLOCK_LEVEL}`;
    }

    const statSummary = skillDef
      .statLines(level)
      .map((s) => `${s.label}: <strong>${s.value}</strong>`)
      .join(' • ');

    uiObj.tooltip.innerHTML = `
      <strong style="color:${faction.hexColor}">${skillDef.icon} ${skillDef.name} (Lv.${level})</strong><br/>
      ${skillDef.shortDesc}<br/>
      <span style="color:#fde047;">${statSummary}</span><br/>
      <span style="color:#94a3b8;">Tiêu hao: ${skillDef.rageCost} Nộ${
        !unlocked ? ` • Mở khóa ở Lv.${SKILL_SLOT_2_UNLOCK_LEVEL}` : ''
      }</span>
    `;

    const pct = Math.min(100, Math.round((rage / skillDef.rageCost) * 100));
    uiObj.rageFill.style.width = `${pct}%`;
    uiObj.rageText.textContent =
      skillDef.rageCost === 100 ? `${Math.min(100, rage)}%` : `${Math.min(75, rage)}/75`;

    const canCast =
      unlocked && !silenced && isMyRollPhase && rage >= skillDef.rageCost && targets.length > 0;

    uiObj.slotBtn.classList.toggle('skill-ready', canCast && !isTargeting);
    uiObj.slotBtn.classList.toggle('skill-targeting', isTargeting);
    uiObj.slotBtn.classList.toggle('skill-locked', !unlocked);
    uiObj.slotBtn.disabled = !canCast && !isTargeting;

    if (!unlocked) {
      uiObj.status.textContent = `🔒 Lv.${SKILL_SLOT_2_UNLOCK_LEVEL}`;
      uiObj.status.style.color = '#94a3b8';
    } else if (silenced) {
      uiObj.status.textContent = '📡 EMP';
      uiObj.status.style.color = '#c084fc';
    } else if (isTargeting) {
      uiObj.status.textContent = '🎯 Chọn đích';
      uiObj.status.style.color = '#fb7185';
    } else if (canCast) {
      uiObj.status.textContent = '⚡ SẴN SÀNG';
      uiObj.status.style.color = '#fde047';
    } else {
      uiObj.status.textContent = `${skillDef.rageCost} Nộ`;
      uiObj.status.style.color = '#94a3b8';
    }
  }

  update(room, mySocketId, { targetingSlot = null, isSpectator = false } = {}) {
    this.targetingSlot = targetingSlot;

    if (!room || room.status === 'waiting') {
      this.rootEl.classList.add('hidden');
      this.victoryModal.classList.add('hidden');
      return;
    }

    this.rootEl.classList.remove('hidden');
    this.roomCodeEl.textContent = room.code;
    this.roundLabelEl.textContent = `Vòng ${room.roundNumber || 1}`;
    this.balancedTagEl.classList.toggle(
      'hidden',
      !room.balancedMode && !room.isRanked && !room.tournamentLabel
    );
    this.balancedTagEl.textContent = room.tournamentLabel
      ? room.tournamentLabel
      : room.isRanked
        ? '🏆 Đấu Hạng'
        : '⚖️ Cân Bằng';

    const specCount = Math.max(0, Number(room.spectatorCount) || 0);
    this.specCountEl.classList.toggle('hidden', specCount <= 0);
    this.specCountEl.textContent = `👁️ ${specCount}`;
    this.spectatorBannerEl.classList.toggle('hidden', !isSpectator);
    if (this.specBannerCountEl) {
      this.specBannerCountEl.textContent = String(Math.max(1, specCount));
    }
    this.bottomDockEl.classList.toggle('hidden', Boolean(isSpectator));
    this.emojiRail.classList.toggle('hidden', Boolean(isSpectator));

    if (room.activeEvent && room.status === 'playing') {
      this.eventBannerEl.classList.remove('hidden');
      this.eventBannerEl.style.borderColor = room.activeEvent.color || '#38bdf8';
      this.eventBannerEl.innerHTML = `
        <span>${room.activeEvent.icon}</span>
        <span style="color:${room.activeEvent.color || '#38bdf8'}">${room.activeEvent.name}:</span>
        <span style="color:#e2e8f0; font-weight:500;">${room.activeEvent.description}</span>
      `;
    } else {
      this.eventBannerEl.classList.add('hidden');
    }

    const isHost = room.hostId === mySocketId;
    const isPlaying = room.status === 'playing';
    const isFinished = room.status === 'finished';
    const isMyTurn = isPlaying && room.currentTurnPlayerId === mySocketId;
    const isMyRollPhase = isMyTurn && room.turnPhase === 'waiting_roll';

    // Thanh 4 người chơi trên cùng (kèm Khung Avatar & Huy hiệu cấp độ)
    this.playersStrip.innerHTML = '';
    for (const p of room.players) {
      const f = FACTIONS[p.factionId];
      const tier = getCosmeticTierByLevel(p.accountLevel || 1);
      const homeCount = (room.pieces || []).filter(
        (pc) => pc.factionId === p.factionId && pc.state === 'home'
      ).length;
      const isActive = isPlaying && p.id === room.currentTurnPlayerId;
      const rageVal = Math.min(100, Math.max(0, p.rage || 0));
      const silencedTag = (p.silencedTurns || 0) > 0 ? ' • 📡EMP' : '';

      const chip = document.createElement('div');
      chip.className = `glass hud-player-chip ${isActive ? 'active-turn' : ''}`;
      chip.dataset.playerId = p.id;
      chip.style.position = 'relative';
      if (!isActive && f) {
        chip.style.borderColor = `${f.hexColor}55`;
      }

      const tag = `${p.id === mySocketId ? ' (Bạn)' : ''}${p.isBot ? ' 🤖' : ''}${
        p.disconnected ? ' ⚠️ Mất mạng' : ''
      }`;
      chip.classList.toggle('is-disconnected', Boolean(p.disconnected));
      chip.innerHTML = `
        <div class="avatar-frame avatar-frame-xs ${tier.cssClass}" title="${tier.frameName} • ${tier.title}">
          <span class="avatar-frame-icon">${p.isBot ? '🤖' : tier.icon}</span>
        </div>
        <div class="hud-player-meta" style="flex:1; min-width:0;">
          <span class="hud-player-name">${p.name}${tag} <small style="color:${tier.accentHex};">Lv.${p.accountLevel || 1}</small></span>
          <span class="hud-player-faction" style="color:${f?.hexColor || '#fff'}">
            ${f?.icon || ''} ${f?.shortName || p.factionId} • Nộ ${rageVal}%${silencedTag}
          </span>
          <div class="hud-mini-rage">
            <div class="hud-mini-rage-fill" style="width:${rageVal}%"></div>
          </div>
        </div>
        <div class="hud-home-score" title="Số quân đã vào chuồng đích">${homeCount}/4</div>
      `;
      this.playersStrip.appendChild(chip);
    }

    // Cập nhật 2 thẻ kỹ năng cho bản thân
    const me = room.players.find((p) => p.id === mySocketId);
    const myFaction = me ? FACTIONS[me.factionId] : null;
    const myRage = Math.min(100, Math.max(0, me?.rage || 0));
    const silenced = (me?.silencedTurns || 0) > 0;

    if (myFaction && me) {
      const s1Def = getSkillDef(me.factionId, 1);
      const s2Def = getSkillDef(me.factionId, 2);
      const targets1 = room.skillTargetsBySlot?.[1] || room.skillTargets || [];
      const targets2 = room.skillTargetsBySlot?.[2] || [];

      this.updateSkillCardView(this.skill1, {
        faction: myFaction,
        skillDef: s1Def,
        level: me.skillLevels?.[1] || 1,
        rage: myRage,
        unlocked: true,
        silenced,
        isMyRollPhase,
        targets: targets1,
        isTargeting: targetingSlot === 1,
      });

      this.updateSkillCardView(this.skill2, {
        faction: myFaction,
        skillDef: s2Def,
        level: me.skillLevels?.[2] || 1,
        rage: myRage,
        unlocked: Boolean(me.skill2Unlocked),
        silenced,
        isMyRollPhase,
        targets: targets2,
        isTargeting: targetingSlot === 2,
      });
    }

    // Dòng trạng thái lượt
    const activePlayer = room.players.find((p) => p.id === room.currentTurnPlayerId);
    const activeFaction = FACTIONS[room.currentTurnFactionId];
    const rollText = room.lastRoll
      ? `🎲 [${room.lastRoll.dice[0]} + ${room.lastRoll.dice[1]} = ${room.lastRoll.total}]${
          room.lastRoll.bonusTurn ? ' • Thưởng lượt!' : ''
        }`
      : 'Đổ Đôi hoặc 1-6 để xuất quân';

    const targetingDef =
      targetingSlot && me ? getSkillDef(me.factionId, targetingSlot) : null;

    let phaseText = '';
    if (isFinished) {
      phaseText = 'Trận đấu đã kết thúc';
    } else if (targetingDef) {
      phaseText =
        targetingDef.targetType === 'track_tile'
          ? `🌋 Click 1 ô phát sáng cam trên đường chính để đặt ${targetingDef.name}!`
          : `🎯 Chọn mục tiêu phát sáng đỏ cho ${targetingDef.name}!`;
    } else if (room.turnPhase === 'waiting_roll') {
      phaseText = isMyTurn ? '🔥 Tới lượt bạn đổ xúc xắc!' : `Lượt của ${activePlayer?.name || '...'}`;
    } else if (room.turnPhase === 'waiting_move') {
      phaseText = isMyTurn
        ? '✨ Click quân phát sáng trên bàn 3D để đi!'
        : `${activePlayer?.name || '...'} đang chọn quân...`;
    } else {
      phaseText = 'Đang thi triển hiệu ứng...';
    }

    this.statusStrip.style.borderColor = targetingSlot
      ? '#f43f5e'
      : activeFaction?.hexColor || 'rgba(148,163,184,0.25)';
    this.statusStrip.innerHTML = `
      <span style="color:${targetingSlot ? '#fb7185' : isMyTurn ? '#fde047' : '#f1f5f9'}">${phaseText}</span>
      <span style="color:#94a3b8;">|</span>
      <span style="color:#38bdf8;">${rollText}</span>
    `;

    // Nút Đổ Xúc Xắc lớn
    const canRoll = isMyRollPhase && !targetingSlot;
    this.btnRoll.disabled = !canRoll;
    this.btnRoll.classList.toggle('pulse-ready', canRoll);
    this.rollSub.textContent = targetingSlot
      ? 'Đang chọn mục tiêu Kỹ Năng'
      : canRoll
        ? 'Bấm để tung 2 xúc xắc 3D (+20 Nộ)'
        : isMyTurn && room.turnPhase === 'waiting_move'
          ? 'Hãy chọn quân phát sáng'
          : `Chờ ${activePlayer?.name || '...'}`;

    // Dải nút chọn nhanh mục tiêu hoặc nước đi
    const activeTargets = targetingSlot ? room.skillTargetsBySlot?.[targetingSlot] || [] : [];

    if (targetingSlot && targetingDef) {
      this.movesBar.classList.remove('hidden');
      this.movesBar.innerHTML = '';

      if (targetingDef.targetType === 'track_tile') {
        const hint = document.createElement('span');
        hint.className = 'move-chip kick';
        hint.style.cursor = 'default';
        hint.textContent = `🌋 Có ${activeTargets.length} ô trống — hãy click trực tiếp 1 ô cam trên bàn cờ 3D`;
        this.movesBar.appendChild(hint);
      } else {
        for (const target of activeTargets) {
          const tf = FACTIONS[target.factionId];
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'move-chip kick';
          if (target.kind === 'player') {
            btn.textContent = `📡 ${target.playerName} (${tf?.shortName || target.factionId})`;
            btn.addEventListener('click', () =>
              this.handlers.onSelectSkillTarget?.({ targetPlayerId: target.playerId })
            );
          } else {
            btn.textContent = `🎯 ${tf?.icon || ''} ${tf?.shortName || target.factionId} (ô #${target.trackIndex + 1})`;
            btn.addEventListener('click', () =>
              this.handlers.onSelectSkillTarget?.({ targetPieceId: target.pieceId })
            );
          }
          this.movesBar.appendChild(btn);
        }
      }

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'move-chip';
      cancelBtn.textContent = '✖ Hủy chọn chiêu';
      cancelBtn.addEventListener('click', () => this.handlers.onCancelSkillTarget?.());
      this.movesBar.appendChild(cancelBtn);
    } else if (isMyTurn && room.turnPhase === 'waiting_move' && room.validMoves?.length > 0) {
      this.movesBar.classList.remove('hidden');
      this.movesBar.innerHTML = '';
      for (const move of room.validMoves) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `move-chip ${move.kickTarget ? 'kick' : ''}`;
        btn.textContent = move.description;
        btn.addEventListener('click', () => this.handlers.onSelectMove?.(move.pieceId));
        this.movesBar.appendChild(btn);
      }
    } else {
      this.movesBar.classList.add('hidden');
      this.movesBar.innerHTML = '';
    }

    // Màn hình chiến thắng
    if (isFinished && room.winner) {
      this.victoryModal.classList.remove('hidden');
      const wf = FACTIONS[room.winner.factionId];
      this.victoryTitle.textContent = `🏆 ${room.winner.playerName} CHIẾN THẮNG!`;
      this.victorySub.textContent = `Phe ${wf?.name || room.winner.factionId} đã chinh phục Thánh Điện Tứ Giới (4/4 quân về đích).`;
      this.btnRematch.classList.toggle('hidden', !isHost || isSpectator);
    } else {
      this.victoryModal.classList.add('hidden');
    }
  }
}
