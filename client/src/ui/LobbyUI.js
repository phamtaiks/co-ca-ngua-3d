import { FACTIONS, FACTION_LIST } from '../../../shared/factions.js';
import { getCosmeticTierByLevel } from '../../../shared/cosmetics.js';
import { createDefaultFactionMastery } from '../../../shared/skills.js';
import { getRealmById, WORMHOLE_IMAGE } from '../../../shared/multiverse.js';
import { LobbyVFXCanvas } from './LobbyVFXCanvas.js';

function formatWormholeClock(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Trận Pháp SVG phát sáng dưới chân mỗi thẻ phe (nghiêng phối cảnh 3D rotateX(68deg)).
 */
function buildFormationSvg(colorHex) {
  return `
    <svg class="xx-formation-svg" viewBox="0 0 200 200" fill="none" aria-hidden="true">
      <circle cx="100" cy="100" r="90" stroke="${colorHex}" stroke-width="2.4" stroke-dasharray="14 8" opacity="0.88" />
      <circle cx="100" cy="100" r="76" stroke="${colorHex}" stroke-width="1.6" opacity="0.95" />
      <polygon points="100,18 171,59 171,141 100,182 29,141 29,59" stroke="${colorHex}" stroke-width="1.6" opacity="0.72" />
      <polygon points="100,26 164,136 36,136" stroke="#ffffff" stroke-width="1.1" opacity="0.55" />
      <polygon points="100,174 36,64 164,64" stroke="${colorHex}" stroke-width="1.1" opacity="0.65" />
      <circle cx="100" cy="100" r="42" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.78" />
      <circle cx="100" cy="100" r="22" stroke="${colorHex}" stroke-width="2" opacity="0.95" />
    </svg>
  `;
}

/**
 * Biểu tượng Vòng Xoáy Thái Cực / Hố Giun SVG ở giữa banner Lỗ Giun Thời Không.
 */
function buildTaijiWormholeSvg() {
  return `
    <div class="xx-taiji-core" aria-hidden="true">
      <svg class="xx-taiji-rune-outer" viewBox="0 0 120 120" fill="none">
        <circle cx="60" cy="60" r="54" stroke="#fde047" stroke-width="1.6" stroke-dasharray="9 6" opacity="0.88" />
        <circle cx="60" cy="60" r="46" stroke="#5eead4" stroke-width="1.3" stroke-dasharray="4 8" opacity="0.75" />
      </svg>
      <svg class="xx-taiji-rune-inner" viewBox="0 0 100 100" fill="none">
        <circle cx="50" cy="50" r="38" stroke="#fef08a" stroke-width="1.4" stroke-dasharray="12 6" opacity="0.8" />
      </svg>
      <svg class="xx-taiji-orb" viewBox="0 0 100 100">
        <defs>
          <radialGradient id="taijiGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#fef08a" />
            <stop offset="65%" stop-color="#2dd4bf" />
            <stop offset="100%" stop-color="#0f3d3e" />
          </radialGradient>
        </defs>
        <circle cx="50" cy="50" r="32" fill="#062229" stroke="#fde047" stroke-width="2.5" />
        <path d="M50 18 A32 32 0 0 1 50 82 A16 16 0 0 1 50 50 A16 16 0 0 0 50 18 Z" fill="url(#taijiGlow)" />
        <circle cx="50" cy="34" r="5" fill="#062229" />
        <circle cx="50" cy="66" r="5" fill="#fef08a" />
      </svg>
    </div>
  `;
}

const SETTINGS_ICON_SVG = `<svg class="rpg-svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3.4" stroke="#fde047" stroke-width="1.9"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" stroke="currentColor" stroke-width="1.7"/></svg>`;

const DRAGON_FLANK_LEFT = `<svg class="xx-title-flank left" viewBox="0 0 90 48" fill="none" aria-hidden="true"><path d="M86 24C66 24 58 10 38 10C22 10 12 18 6 24C16 20 28 22 36 28C46 35 64 36 86 24Z" fill="url(#xxGoldL)" opacity="0.88"/><path d="M82 16C68 12 52 4 32 6" stroke="#fef08a" stroke-width="1.5" stroke-linecap="round" opacity="0.75"/><path d="M78 33C60 39 40 42 22 36" stroke="#f59e0b" stroke-width="1.4" stroke-linecap="round" opacity="0.72"/><defs><linearGradient id="xxGoldL" x1="6" y1="24" x2="86" y2="24"><stop stop-color="#f59e0b" stop-opacity="0.1"/><stop offset="1" stop-color="#fef08a"/></linearGradient></defs></svg>`;

const DRAGON_FLANK_RIGHT = `<svg class="xx-title-flank right" viewBox="0 0 90 48" fill="none" aria-hidden="true"><path d="M4 24C24 24 32 10 52 10C68 10 78 18 84 24C74 20 62 22 54 28C44 35 26 36 4 24Z" fill="url(#xxGoldR)" opacity="0.88"/><path d="M8 16C22 12 38 4 58 6" stroke="#fef08a" stroke-width="1.5" stroke-linecap="round" opacity="0.75"/><path d="M12 33C30 39 50 42 68 36" stroke="#f59e0b" stroke-width="1.4" stroke-linecap="round" opacity="0.72"/><defs><linearGradient id="xxGoldR" x1="84" y1="24" x2="4" y2="24"><stop stop-color="#f59e0b" stop-opacity="0.1"/><stop offset="1" stop-color="#fef08a"/></linearGradient></defs></svg>`;

export class LobbyUI {
  constructor(rootEl, handlers) {
    this.rootEl = rootEl;
    this.handlers = handlers;
    this.selectedFactionId = FACTION_LIST[0].id;
    this.factionMastery = createDefaultFactionMastery();
    this.worldWormhole = null;
    this.mvProfile = null;
    this.wormholeTickTimer = null;
    this.graphicsLevel = handlers.initialGraphicsLevel || 'medium';
    this.settingsOpen = false;
    this.roomsDrawerOpen = false;
    this.vfxCanvas = null;

    this.rootEl.classList.add('xianxia-lobby');
    this.renderShell();
    this.initVfxAndParallax();
    this.bindEvents();
    this.renderFactionCards();
    this.syncSelectedFactionTheme();
    this.renderWormholeCard();
    this.syncGraphicsButtons(this.graphicsLevel);
    this.wormholeTickTimer = setInterval(() => this.updateWormholeCountdownTick(), 1000);
  }

  renderShell() {
    this.rootEl.innerHTML = `
      <!-- LỚP NỀN TIÊN CẢNH TRÀN 100% MÀN HÌNH + PARALLAX + CANVAS LINH KHÍ / PHI KIẾM -->
      <div class="xx-bg-backdrop" id="xx-bg-backdrop"></div>
      <div class="xx-bg-vignette"></div>
      <canvas id="lobby-vfx-canvas" class="lobby-vfx-canvas" aria-hidden="true"></canvas>

      <div class="xx-lobby-viewport">
        <!-- ===== THANH TOP HUD CỐ ĐỊNH SÁT MÉP TRÊN ===== -->
        <header class="xx-top-hud">
          <!-- ProfileUI gắn trực tiếp vào đây (display: contents -> Cột 1 Avatar/EXP + Cột 3 Icon Bar + Side Ribbon) -->
          <div id="lobby-profile-slot" class="xx-profile-slot"></div>

          <!-- Cột 2: Tiêu Đề Tiên Hiệp Vàng Kim Phát Sáng -->
          <div class="xx-title-emblem">
            ${DRAGON_FLANK_LEFT}
            <div class="xx-title-text">
              <div class="xx-title-top">CỜ CÁ NGỰA 3D:</div>
              <h1 class="xx-title-main">TỨ GIỚI ĐẠI CHIẾN</h1>
              <div class="xx-title-sub">Đấu Trường Chiến Thuật 4 Thế Giới • Xúc Xắc 3D</div>
            </div>
            ${DRAGON_FLANK_RIGHT}
          </div>

          <!-- Cột 4: Nút Cài Đặt mở Popover (Trạng thái Server, Âm thanh, Chất lượng Đồ Họa) -->
          <div class="xx-settings-wrap">
            <button id="lobby-btn-settings" type="button" class="xx-icon-btn xx-settings-trigger" title="Cài đặt Đồ họa, Âm thanh & Kết nối">
              <span class="xx-ic-box">${SETTINGS_ICON_SVG}</span>
              <span class="xx-ic-lbl">Cài Đặt</span>
              <span id="lobby-settings-conn-dot" class="xx-conn-dot connecting" title="Trạng thái Server"></span>
            </button>

            <div id="lobby-settings-popover" class="xx-settings-popover hidden">
              <div class="xx-pop-head">
                <strong>⚙️ Cài Đặt Sảnh</strong>
                <button id="lobby-btn-settings-close" type="button" class="xx-pop-close" title="Đóng">✕</button>
              </div>
              <div class="xx-pop-row">
                <span class="xx-pop-lbl">Máy chủ</span>
                <span id="lobby-conn-badge" class="conn-badge">Đang kết nối...</span>
              </div>
              <div class="xx-pop-row">
                <span class="xx-pop-lbl">Âm thanh</span>
                <button id="lobby-btn-audio" type="button" class="btn btn-ghost xx-audio-btn" title="Bật / Tắt âm thanh">
                  🔊 Đang bật
                </button>
              </div>
              <div class="xx-pop-col">
                <span class="xx-pop-lbl">Chất lượng Đồ họa 3D & VFX</span>
                <div class="seg-group xx-gfx-seg" id="lobby-graphics-switcher" title="Mức đồ họa 3D">
                  <button type="button" class="seg-btn" data-level="low">Thấp</button>
                  <button type="button" class="seg-btn" data-level="medium">Trung bình</button>
                  <button type="button" class="seg-btn" data-level="high">Cao</button>
                </div>
              </div>
            </div>
          </div>
        </header>

        <!-- THÔNG BÁO ĐÁNH THỨC SERVER & KẾT NỐI LẠI TRẬN (NỔI GỌN, KHÔNG CHẶN CẢNH) -->
        <div class="xx-floating-alerts">
          <div id="lobby-wakeup-banner" class="lobby-wakeup-banner xx-alert-pill">
            <span class="wakeup-spinner"></span>
            <span>Đang đánh thức máy chủ (có thể mất 30–50 giây lần đầu)...</span>
          </div>

          <div id="lobby-reconnect-banner" class="lobby-reconnect-banner xx-alert-pill hidden">
            <div style="display:flex; align-items:center; gap:8px;">
              <span>⚡</span>
              <span id="lobby-reconnect-text">Bạn đang có trận đấu dở!</span>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <button id="lobby-btn-reconnect" type="button" class="btn btn-gold" style="padding:5px 12px; font-size:12px;">
                ⚡ Vào lại trận ngay
              </button>
              <button id="lobby-btn-reconnect-dismiss" type="button" class="btn btn-ghost" style="padding:5px 8px; font-size:11px;" title="Ẩn thông báo">
                ✕
              </button>
            </div>
          </div>

          <div id="lobby-error" class="lobby-error xx-error-pill"></div>
        </div>

        <!-- ===== KHU VỰC TRUNG TÂM: CỔNG LỖ GIUN + CÁNH CỔNG NGOẠI GIỚI + 4 THẺ PHE ===== -->
        <main class="xx-center-stage" id="xx-parallax-stage">
          <div class="xx-portal-plaque-row">
            <!-- Hoành Phi Ngọc Bích: Lỗ Giun Thời Không & Đa Vũ Trụ -->
            <div id="lobby-wormhole-card" class="lobby-wormhole-card xx-wormhole-plaque"></div>

            <!-- Cánh Cổng Xoáy NGOẠI GIỚI -->
            <button id="lobby-outer-portal-btn" type="button" class="xx-outer-portal-btn" title="Phong Ấn Cánh Cổng Ngoại Giới — Kiểm tra tiến độ 4 Giới">
              <span class="xx-portal-aura" aria-hidden="true"></span>
              <span class="xx-portal-ring" aria-hidden="true"></span>
              <span class="xx-portal-sparks" aria-hidden="true">
                <i></i><i></i><i></i><i></i><i></i><i></i>
              </span>
              <span class="xx-portal-img-wrap">
                <img src="/images/portal_ngoai_gioi.png" alt="Cánh Cổng Ngoại Giới" class="xx-portal-img" />
              </span>
              <span class="xx-portal-label-wrap">
                <span class="xx-portal-name">NGOẠI GIỚI</span>
                <span id="lobby-outer-portal-prog" class="xx-portal-prog">0 / 4 Ấn</span>
              </span>
            </button>
          </div>

          <!-- Bước 1: 4 Thẻ Bài Phe đứng trên 4 Trận Pháp SVG phát sáng -->
          <div id="lobby-setup-section" class="xx-setup-stage">
            <div id="lobby-faction-grid" class="faction-cards-grid xx-faction-stage"></div>
            <div class="xx-pedestal-glow" aria-hidden="true"></div>
          </div>

          <!-- Bước 2: Phòng Chờ Tiên Hiệp (khi đã Tạo / Vào phòng) -->
          <div id="lobby-waiting-section" class="waiting-room-panel xx-waiting-panel hidden">
            <div class="waiting-top-bar">
              <div>
                <div class="field-label">
                  Mã phòng chiến đấu
                  <span id="waiting-ranked-badge" class="ranked-badge hidden">🏆 Đấu Hạng</span>
                  <span id="waiting-balanced-badge" class="balanced-badge hidden">⚖️ Cân Bằng (Lv.1)</span>
                  <span id="waiting-visibility-badge" class="visibility-badge">🌐 Công Khai</span>
                </div>
                <div id="waiting-room-code" class="room-code-big">-----</div>
              </div>
              <div style="display:flex; gap:8px;">
                <button id="waiting-btn-copy" type="button" class="btn btn-ghost">📋 Sao chép mã</button>
                <button id="waiting-btn-leave" type="button" class="btn btn-ghost">🚪 Rời phòng</button>
              </div>
            </div>

            <div id="waiting-slots-grid" class="waiting-slots-grid"></div>

            <div class="waiting-actions">
              <button id="waiting-btn-fill-bots" type="button" class="btn btn-bot hidden">
                🤖 Lấp đầy Bot (đủ 4 phe)
              </button>
              <button id="waiting-btn-start" type="button" class="btn btn-success hidden">
                ⚔️ Bắt đầu trận
              </button>
            </div>
          </div>
        </main>

        <!-- ===== THANH KHAI CHIẾN DƯỚI ĐÁY (BOTTOM COMMAND DOCK) ===== -->
        <footer id="xx-bottom-dock" class="xx-bottom-dock">
          <!-- Cánh Trái: Tùy chọn phòng + Tìm Trận Nhanh + Nút mở Phòng Công Khai -->
          <div class="xx-dock-wing xx-dock-left">
            <div class="xx-dock-options">
              <label class="xx-chk-label">
                <input id="lobby-public-mode" type="checkbox" checked />
                <span>🌐 Phòng Công Khai</span>
              </label>
              <label class="xx-chk-label">
                <input id="lobby-ranked-mode" type="checkbox" />
                <span>🏆 Đấu Hạng (Ranked)</span>
              </label>
              <label class="xx-chk-label">
                <input id="lobby-balanced-mode" type="checkbox" />
                <span>⚖️ Cân Bằng (Skill Lv.1)</span>
              </label>
            </div>

            <div class="xx-dock-quick-row">
              <div class="seg-group xx-qm-seg" id="qm-mode-switch" title="Chế độ Tìm Trận Nhanh">
                <button type="button" class="seg-btn active" data-mode="casual">Thường</button>
                <button type="button" class="seg-btn" data-mode="ranked">Hạng</button>
              </div>

              <div id="qm-idle-row" class="xx-qm-idle">
                <button id="lobby-btn-quickmatch" type="button" class="xx-dock-btn xx-btn-jade">
                  ⚡ TÌM TRẬN NHANH
                </button>
              </div>

              <div id="qm-searching-box" class="xx-qm-searching hidden">
                <span class="wakeup-spinner"></span>
                <div class="xx-qm-search-txt">
                  <div id="qm-search-title">Đang tìm...</div>
                  <div id="qm-search-sub">1/4 • 15s</div>
                </div>
                <button id="lobby-btn-qm-cancel" type="button" class="xx-qm-cancel-btn" title="Hủy tìm trận">✕</button>
              </div>

              <button id="lobby-btn-open-rooms" type="button" class="xx-dock-btn xx-btn-outline" title="Xem danh sách Phòng Công Khai">
                🌐 Phòng (<span id="public-rooms-count-pill">0</span>)
              </button>
            </div>
          </div>

          <!-- Chính Giữa: Ấn Tín Ngọc-Vàng TẠO PHÒNG MỚI phát sáng rực rỡ -->
          <div class="xx-dock-center">
            <div class="xx-dock-center-cap">MỞ BÀN ĐẤU MỚI</div>
            <button id="lobby-btn-create" type="button" class="xx-seal-create-btn">
              <span class="xx-seal-shimmer" aria-hidden="true"></span>
              <span class="xx-seal-label">✨ TẠO PHÒNG MỚI</span>
            </button>
          </div>

          <!-- Cánh Phải: Tên Chiến Binh + Mã Phòng + Vào Phòng -->
          <div class="xx-dock-wing xx-dock-right">
            <div class="xx-right-inputs">
              <div class="xx-input-unit xx-name-unit">
                <label class="xx-mini-lbl" for="lobby-player-name">Tên Chiến Binh</label>
                <input id="lobby-player-name" class="xx-jade-input" type="text" maxlength="20" placeholder="Nhập tên..." />
              </div>
              <div class="xx-input-unit xx-code-unit">
                <label class="xx-mini-lbl" for="lobby-room-code">Vào Phòng (Mã 5 ký tự)</label>
                <div class="xx-code-join-row">
                  <input id="lobby-room-code" class="xx-jade-input xx-code-input" type="text" maxlength="5" placeholder="VD: AB23X" />
                  <button id="lobby-btn-join" type="button" class="xx-dock-btn xx-btn-azure">Vào Phòng</button>
                </div>
              </div>
            </div>
          </div>
        </footer>
      </div>

      <!-- MODAL PHONG ẤN CÁNH CỔNG NGOẠI GIỚI -->
      <div id="lobby-outer-realm-modal" class="modal-backdrop hidden">
        <div class="glass xx-outer-modal">
          <div class="xx-outer-modal-head">
            <div class="xx-outer-head-left">
              <div class="xx-outer-mini-vortex">
                <img src="/images/portal_ngoai_gioi.png" alt="" />
              </div>
              <div>
                <div class="xx-outer-kicker">🌀 ĐẠI PHONG ẤN TỨ GIỚI</div>
                <h2 class="xx-outer-title">PHONG ẤN CÁNH CỔNG NGOẠI GIỚI</h2>
              </div>
            </div>
            <button id="lobby-btn-close-outer" type="button" class="modal-close-btn" title="Đóng">✕</button>
          </div>

          <div id="lobby-outer-modal-body" class="xx-outer-modal-body">
            <div class="xx-outer-loading">🌀 Đang đồng bộ dữ liệu phong ấn 4 Giới...</div>
          </div>
        </div>
      </div>

      <!-- NGĂN KÉO / MODAL PHÒNG CÔNG KHAI GỌN ĐẸP (GIỮ SẢNH KHÔNG BỊ KÉO DÀI) -->
      <div id="lobby-rooms-drawer" class="modal-backdrop hidden">
        <div class="glass xx-rooms-modal">
          <div class="modal-header-row">
            <div style="display:flex; align-items:center; gap:8px;">
              <h2 style="margin:0; font-size:17px;">🌐 Sảnh Phòng Công Khai</h2>
              <span id="public-rooms-count" class="public-rooms-count">0</span>
            </div>
            <div style="display:flex; gap:8px; align-items:center;">
              <button id="lobby-btn-refresh-rooms" type="button" class="btn btn-ghost" style="padding:5px 10px; font-size:12px;">
                🔄 Làm mới
              </button>
              <button id="lobby-btn-close-rooms" type="button" class="modal-close-btn" title="Đóng">✕</button>
            </div>
          </div>
          <div id="public-rooms-list" class="public-rooms-list xx-rooms-list">
            <div class="public-rooms-empty">Chưa có phòng công khai nào đang chờ. Tạo phòng mới hoặc bấm Tìm Trận Nhanh!</div>
          </div>
        </div>
      </div>
    `;

    this.bgBackdropEl = this.rootEl.querySelector('#xx-bg-backdrop');
    this.parallaxStageEl = this.rootEl.querySelector('#xx-parallax-stage');
    this.vfxCanvasEl = this.rootEl.querySelector('#lobby-vfx-canvas');
    this.bottomDockEl = this.rootEl.querySelector('#xx-bottom-dock');

    this.btnSettings = this.rootEl.querySelector('#lobby-btn-settings');
    this.btnSettingsClose = this.rootEl.querySelector('#lobby-btn-settings-close');
    this.settingsPopover = this.rootEl.querySelector('#lobby-settings-popover');
    this.settingsConnDot = this.rootEl.querySelector('#lobby-settings-conn-dot');
    this.connBadge = this.rootEl.querySelector('#lobby-conn-badge');
    this.btnAudio = this.rootEl.querySelector('#lobby-btn-audio');
    this.wakeupBanner = this.rootEl.querySelector('#lobby-wakeup-banner');
    this.reconnectBanner = this.rootEl.querySelector('#lobby-reconnect-banner');
    this.reconnectTextEl = this.rootEl.querySelector('#lobby-reconnect-text');
    this.btnReconnect = this.rootEl.querySelector('#lobby-btn-reconnect');
    this.btnReconnectDismiss = this.rootEl.querySelector('#lobby-btn-reconnect-dismiss');
    this.activeReconnectSession = null;
    this.profileSlot = this.rootEl.querySelector('#lobby-profile-slot');
    this.wormholeCardEl = this.rootEl.querySelector('#lobby-wormhole-card');
    this.btnOuterPortal = this.rootEl.querySelector('#lobby-outer-portal-btn');
    this.outerPortalProgEl = this.rootEl.querySelector('#lobby-outer-portal-prog');
    this.outerModalEl = this.rootEl.querySelector('#lobby-outer-realm-modal');
    this.outerModalBodyEl = this.rootEl.querySelector('#lobby-outer-modal-body');
    this.btnCloseOuterModal = this.rootEl.querySelector('#lobby-btn-close-outer');
    this.outerRealmStatus = null;
    this.graphicsSwitcher = this.rootEl.querySelector('#lobby-graphics-switcher');
    this.setupSection = this.rootEl.querySelector('#lobby-setup-section');
    this.waitingSection = this.rootEl.querySelector('#lobby-waiting-section');
    this.factionGrid = this.rootEl.querySelector('#lobby-faction-grid');
    this.nameInput = this.rootEl.querySelector('#lobby-player-name');
    this.codeInput = this.rootEl.querySelector('#lobby-room-code');
    this.publicCheckbox = this.rootEl.querySelector('#lobby-public-mode');
    this.rankedCheckbox = this.rootEl.querySelector('#lobby-ranked-mode');
    this.balancedCheckbox = this.rootEl.querySelector('#lobby-balanced-mode');
    this.waitingRankedBadge = this.rootEl.querySelector('#waiting-ranked-badge');
    this.waitingBalancedBadge = this.rootEl.querySelector('#waiting-balanced-badge');
    this.waitingVisibilityBadge = this.rootEl.querySelector('#waiting-visibility-badge');
    this.qmMode = 'casual';
    this.qmModeSwitch = this.rootEl.querySelector('#qm-mode-switch');
    this.qmIdleRow = this.rootEl.querySelector('#qm-idle-row');
    this.qmSearchingBox = this.rootEl.querySelector('#qm-searching-box');
    this.qmSearchTitle = this.rootEl.querySelector('#qm-search-title');
    this.qmSearchSub = this.rootEl.querySelector('#qm-search-sub');
    this.btnQuickMatch = this.rootEl.querySelector('#lobby-btn-quickmatch');
    this.btnQmCancel = this.rootEl.querySelector('#lobby-btn-qm-cancel');
    this.btnOpenRooms = this.rootEl.querySelector('#lobby-btn-open-rooms');
    this.btnCloseRooms = this.rootEl.querySelector('#lobby-btn-close-rooms');
    this.roomsDrawerEl = this.rootEl.querySelector('#lobby-rooms-drawer');
    this.publicRoomsCountPill = this.rootEl.querySelector('#public-rooms-count-pill');
    this.publicRoomsCountEl = this.rootEl.querySelector('#public-rooms-count');
    this.publicRoomsListEl = this.rootEl.querySelector('#public-rooms-list');
    this.btnRefreshRooms = this.rootEl.querySelector('#lobby-btn-refresh-rooms');
    this.btnCreate = this.rootEl.querySelector('#lobby-btn-create');
    this.btnJoin = this.rootEl.querySelector('#lobby-btn-join');
    this.waitingCodeEl = this.rootEl.querySelector('#waiting-room-code');
    this.waitingSlotsGrid = this.rootEl.querySelector('#waiting-slots-grid');
    this.btnCopy = this.rootEl.querySelector('#waiting-btn-copy');
    this.btnLeave = this.rootEl.querySelector('#waiting-btn-leave');
    this.btnFillBots = this.rootEl.querySelector('#waiting-btn-fill-bots');
    this.btnStart = this.rootEl.querySelector('#waiting-btn-start');
    this.errorEl = this.rootEl.querySelector('#lobby-error');
  }

  initVfxAndParallax() {
    this.vfxCanvas = new LobbyVFXCanvas(this.vfxCanvasEl, this.graphicsLevel);

    // Parallax chiều sâu nhẹ theo chuột trên PC (tự tắt ở mức Thấp hoặc mobile touch)
    const isTouchDevice = 'ontouchstart' in window && navigator.maxTouchPoints > 0;
    if (!isTouchDevice) {
      let targetX = 0;
      let targetY = 0;
      let curX = 0;
      let curY = 0;
      let parallaxRaf = null;

      const stepParallax = () => {
        curX += (targetX - curX) * 0.12;
        curY += (targetY - curY) * 0.12;
        if (this.bgBackdropEl) {
          this.bgBackdropEl.style.transform = `translate3d(${(-curX * 10).toFixed(2)}px, ${(-curY * 8).toFixed(2)}px, 0) scale(1.045)`;
        }
        if (this.parallaxStageEl) {
          this.parallaxStageEl.style.transform = `translate3d(${(curX * 4).toFixed(2)}px, ${(curY * 3).toFixed(2)}px, 0)`;
        }
        if (Math.abs(targetX - curX) > 0.002 || Math.abs(targetY - curY) > 0.002) {
          parallaxRaf = requestAnimationFrame(stepParallax);
        } else {
          parallaxRaf = null;
        }
      };

      window.addEventListener(
        'mousemove',
        (e) => {
          if (this.graphicsLevel === 'low' || this.rootEl.classList.contains('hidden')) return;
          targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
          targetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
          if (!parallaxRaf) parallaxRaf = requestAnimationFrame(stepParallax);
        },
        { passive: true }
      );
    }
  }

  bindEvents() {
    // Settings Popover toggle
    this.btnSettings?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.settingsOpen = !this.settingsOpen;
      this.settingsPopover?.classList.toggle('hidden', !this.settingsOpen);
    });

    this.btnSettingsClose?.addEventListener('click', () => {
      this.settingsOpen = false;
      this.settingsPopover?.classList.add('hidden');
    });

    document.addEventListener('click', (e) => {
      if (
        this.settingsOpen &&
        this.settingsPopover &&
        !this.settingsPopover.contains(e.target) &&
        !this.btnSettings?.contains(e.target)
      ) {
        this.settingsOpen = false;
        this.settingsPopover.classList.add('hidden');
      }
    });

    // Public Rooms Drawer modal
    this.btnOpenRooms?.addEventListener('click', () => {
      this.roomsDrawerOpen = true;
      this.roomsDrawerEl?.classList.remove('hidden');
      this.handlers.onRefreshPublicRooms?.();
    });
    this.btnCloseRooms?.addEventListener('click', () => {
      this.roomsDrawerOpen = false;
      this.roomsDrawerEl?.classList.add('hidden');
    });

    // Cánh Cổng Xoáy Ngoại Giới Modal
    this.btnOuterPortal?.addEventListener('click', (e) => {
      this.vfxCanvas?.spawnClickSparks(e.clientX, e.clientY, '#c084fc', 24);
      this.openOuterRealmModal();
    });
    this.btnCloseOuterModal?.addEventListener('click', () => {
      this.closeOuterRealmModal();
    });
    this.outerModalEl?.addEventListener('click', (e) => {
      if (e.target === this.outerModalEl) {
        this.closeOuterRealmModal();
      }
    });
    this.roomsDrawerEl?.addEventListener('click', (e) => {
      if (e.target === this.roomsDrawerEl) {
        this.roomsDrawerOpen = false;
        this.roomsDrawerEl.classList.add('hidden');
      }
    });

    this.btnAudio?.addEventListener('click', () => {
      this.handlers.onToggleAudio?.();
    });

    this.graphicsSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      this.handlers.onChangeGraphics?.(btn.dataset.level);
    });

    this.rankedCheckbox?.addEventListener('change', () => {
      if (this.rankedCheckbox.checked && this.balancedCheckbox) {
        this.balancedCheckbox.checked = true;
        this.balancedCheckbox.disabled = true;
      } else if (this.balancedCheckbox) {
        this.balancedCheckbox.disabled = false;
      }
    });

    this.qmModeSwitch?.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      this.qmMode = btn.dataset.mode === 'ranked' ? 'ranked' : 'casual';
      this.qmModeSwitch.querySelectorAll('.seg-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === this.qmMode);
      });
    });

    this.btnQuickMatch?.addEventListener('click', (e) => {
      this.setError('');
      this.vfxCanvas?.spawnClickSparks(e.clientX, e.clientY, '#2dd4bf', 14);
      this.handlers.onJoinMatchmaking?.({
        mode: this.qmMode,
        playerName: this.nameInput.value,
        factionId: this.selectedFactionId,
      });
    });

    this.btnQmCancel?.addEventListener('click', () => {
      this.handlers.onCancelMatchmaking?.();
    });

    this.btnRefreshRooms?.addEventListener('click', () => {
      this.handlers.onRefreshPublicRooms?.();
    });

    this.btnReconnect?.addEventListener('click', () => {
      if (!this.activeReconnectSession) return;
      this.setError('');
      this.handlers.onReconnectMatch?.(this.activeReconnectSession);
    });

    this.btnReconnectDismiss?.addEventListener('click', () => {
      this.setReconnectSession(null);
    });

    this.btnCreate.addEventListener('click', (e) => {
      this.setError('');
      const f = FACTIONS[this.selectedFactionId];
      this.vfxCanvas?.spawnClickSparks(e.clientX, e.clientY, f?.hexColor || '#fde047', 22);
      this.handlers.onCreateRoom?.({
        playerName: this.nameInput.value,
        factionId: this.selectedFactionId,
        balancedMode: Boolean(this.balancedCheckbox?.checked || this.rankedCheckbox?.checked),
        isPublic: this.publicCheckbox ? Boolean(this.publicCheckbox.checked) : true,
        isRanked: Boolean(this.rankedCheckbox?.checked),
      });
    });

    this.btnJoin.addEventListener('click', (e) => {
      this.setError('');
      this.vfxCanvas?.spawnClickSparks(e.clientX, e.clientY, '#38bdf8', 12);
      this.handlers.onJoinRoom?.({
        roomCode: this.codeInput.value,
        playerName: this.nameInput.value,
        factionId: this.selectedFactionId,
      });
    });

    this.btnCopy.addEventListener('click', () => {
      this.handlers.onCopyCode?.();
    });

    this.btnLeave.addEventListener('click', () => {
      this.setError('');
      this.handlers.onLeaveRoom?.();
    });

    this.btnFillBots.addEventListener('click', () => {
      this.setError('');
      this.handlers.onFillBots?.();
    });

    this.btnStart.addEventListener('click', () => {
      this.setError('');
      this.handlers.onStartGame?.();
    });
  }

  syncSelectedFactionTheme() {
    const f = FACTIONS[this.selectedFactionId] || FACTION_LIST[0];
    if (!f) return;
    this.rootEl.style.setProperty('--selected-faction-color', f.hexColor);
    this.rootEl.style.setProperty('--selected-faction-glow', `${f.hexColor}99`);
  }

  setFactionMastery(factions) {
    this.factionMastery = factions || createDefaultFactionMastery();
    this.renderFactionCards();
  }

  setWormholeState(worldWormhole, mvProfile = undefined) {
    if (worldWormhole) this.worldWormhole = worldWormhole;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
    this.renderWormholeCard();
  }

  setOuterRealmStatus(status) {
    if (!status) return;
    this.outerRealmStatus = status;
    const done = Number(status.completedCount) || 0;
    const total = Number(status.totalCount) || 4;
    if (this.outerPortalProgEl) {
      this.outerPortalProgEl.textContent = status.unlocked ? '✨ ĐÃ MỞ ẤN' : `${done} / ${total} Ấn`;
    }
    this.btnOuterPortal?.classList.toggle('is-unlocked', Boolean(status.unlocked));
    if (this.outerModalEl && !this.outerModalEl.classList.contains('hidden')) {
      this.renderOuterRealmModalBody();
    }
  }

  async openOuterRealmModal() {
    if (!this.outerModalEl) return;
    this.outerModalEl.classList.remove('hidden');
    if (this.outerModalBodyEl) {
      this.outerModalBodyEl.innerHTML = `<div class="xx-outer-loading">🌀 Đang đồng bộ dữ liệu phong ấn 4 Giới...</div>`;
    }
    const res = await this.handlers.onFetchOuterRealmStatus?.();
    if (res?.ok) {
      this.setOuterRealmStatus(res);
    } else if (this.outerModalBodyEl) {
      this.outerModalBodyEl.innerHTML = `<div class="xx-outer-loading">⚠️ ${res?.error || 'Không thể tải dữ liệu Ngoại Giới.'}</div>`;
    }
  }

  closeOuterRealmModal() {
    this.outerModalEl?.classList.add('hidden');
  }

  renderOuterRealmModalBody() {
    if (!this.outerModalBodyEl) return;
    const st = this.outerRealmStatus;
    if (!st) return;

    const done = Number(st.completedCount) || 0;
    const total = Number(st.totalCount) || 4;
    const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100));
    const unlocked = Boolean(st.unlocked);
    const conditions = Array.isArray(st.conditions) ? st.conditions : [];

    this.outerModalBodyEl.innerHTML = `
      ${
        !st.loggedIn
          ? `<div class="xx-outer-login-warn">
              <span>🔒 Bạn chưa đăng nhập tài khoản — tiến độ Ngoại Giới cần tài khoản để lưu vĩnh viễn.</span>
              <button type="button" class="btn btn-gold xx-outer-login-btn" id="outer-btn-login">Đăng Nhập Ngay</button>
            </div>`
          : ''
      }

      <div class="xx-outer-progress-box ${unlocked ? 'is-unlocked' : ''}">
        <div class="xx-outer-prog-top">
          <span>TIẾN ĐỘ PHÁ PHONG ẤN TỨ GIỚI</span>
          <strong>${done} / ${total} Điều Kiện (${pct}%)</strong>
        </div>
        <div class="xx-outer-prog-track">
          <div class="xx-outer-prog-fill" style="width:${pct}%"></div>
        </div>
        <div class="xx-outer-prog-note">
          ${
            unlocked
              ? '✨ Toàn bộ 4 phong ấn đã vỡ! Cánh Cổng Ngoại Giới đang rung chuyển sẵn sàng khai mở!'
              : 'Chinh phục đủ cả 4 cột mốc tối thượng tại Tứ Giới để phá vỡ Đại Phong Ấn và bước sang Ngoại Giới.'
          }
        </div>
      </div>

      <div class="xx-outer-cond-list">
        ${conditions
          .map(
            (c) => `
          <div class="xx-outer-cond-card ${c.completed ? 'is-done' : ''}">
            <div class="xx-outer-cond-icon">${c.icon || '🌀'}</div>
            <div class="xx-outer-cond-info">
              <div class="xx-outer-cond-realm">${c.realmName}</div>
              <div class="xx-outer-cond-title">${c.title}</div>
              <div class="xx-outer-cond-prog">${c.progressText}</div>
            </div>
            <div class="xx-outer-cond-action">
              ${
                c.completed
                  ? `<span class="xx-outer-done-pill">✅ ĐÃ ĐẠT</span>`
                  : `<button type="button" class="xx-outer-go-btn" data-go-realm="${c.realmId}">Đi Tới Ngay ➜</button>`
              }
            </div>
          </div>
        `
          )
          .join('')}
      </div>

      <div class="xx-outer-cta-wrap">
        <button type="button" id="outer-btn-enter-main" class="xx-outer-cta-btn ${unlocked ? 'is-unlocked' : 'is-locked'}">
          ${
            unlocked
              ? '✨ TIẾN VÀO NGOẠI GIỚI'
              : '🔒 TIẾN VÀO NGOẠI GIỚI (ĐANG PHONG ẤN)'
          }
        </button>
        <div id="outer-cta-msg" class="xx-outer-cta-msg">
          ${
            unlocked
              ? '🌟 Đã Phá Phong Ấn — Khu Vực Ngoại Giới Sắp Khai Mở!'
              : `Còn thiếu ${Math.max(0, total - done)} điều kiện nữa để giải ấn cánh cổng.`
          }
        </div>
      </div>
    `;

    this.outerModalBodyEl.querySelector('#outer-btn-login')?.addEventListener('click', () => {
      this.closeOuterRealmModal();
      this.handlers.onRequireLogin?.();
    });

    this.outerModalBodyEl.querySelectorAll('[data-go-realm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const realmId = btn.dataset.goRealm;
        this.closeOuterRealmModal();
        if (realmId) {
          this.handlers.onEnterRealmDirect?.(realmId);
        }
      });
    });

    this.outerModalBodyEl.querySelector('#outer-btn-enter-main')?.addEventListener('click', () => {
      const msgEl = this.outerModalBodyEl.querySelector('#outer-cta-msg');
      if (unlocked) {
        if (msgEl) {
          msgEl.textContent = '🌌 ĐÃ PHÁ PHONG ẤN! Khu Vực Ngoại Giới (Đại Chiến Liên Vũ Trụ) sắp khai mở trong bản cập nhật tới!';
          msgEl.classList.add('is-radiant');
        }
        this.handlers.onOuterRealmUnlockedClick?.();
      } else {
        if (msgEl) {
          msgEl.textContent = `🔒 Phong ấn còn quá mạnh! Hãy hoàn thành nốt ${Math.max(0, total - done)} điều kiện còn lại.`;
          msgEl.classList.add('is-shake');
          setTimeout(() => msgEl.classList.remove('is-shake'), 420);
        }
      }
    });
  }

  getPersonalOpenInfo() {
    const p = this.mvProfile;
    if (!p?.personalWormholeRealm || !p?.personalWormholeUntil) return null;
    const remain = new Date(p.personalWormholeUntil).getTime() - Date.now();
    if (remain <= 0) return null;
    return {
      realmId: p.personalWormholeRealm,
      closesAt: p.personalWormholeUntil,
      remainingMs: remain,
    };
  }

  renderWormholeCard() {
    if (!this.wormholeCardEl) return;
    const wh = this.worldWormhole;
    const personal = this.getPersonalOpenInfo();
    const shards = this.mvProfile?.timeShards ?? 0;

    let modeClass = 'state-idle';
    let accentHex = '#2dd4bf';
    let titleHtml = 'LỖ GIUN THỜI KHÔNG';
    let subHtml = '4 mốc giờ GMT+7/ngày (08h · 12h · 17h · 20h)';
    let clockIso = null;
    let clockLabel = 'ĐỢT KẾ';
    let activeEnterRealmId = null;

    if (wh?.status === 'open' && wh.realmId) {
      const r = getRealmById(wh.realmId);
      modeClass = 'state-open';
      accentHex = r?.colorHex || '#2dd4bf';
      titleHtml = `ĐANG MỞ: ${r?.icon || ''} ${r?.name || wh.realmId}`;
      subHtml = `${r?.era || ''} • Xuyên không thu thập ${r?.currencyIcon || ''} ${r?.currencyName || ''}!`;
      clockIso = wh.closesAt;
      clockLabel = 'ĐÓNG SAU';
      activeEnterRealmId = wh.realmId;
    } else if (personal) {
      const r = getRealmById(personal.realmId);
      modeClass = 'state-open';
      accentHex = r?.colorHex || '#a855f7';
      titleHtml = `CỔNG RIÊNG: ${r?.icon || ''} ${r?.name || personal.realmId}`;
      subHtml = `Lỗ giun cá nhân đang mở • 🌀 ${shards} Mảnh Thời Không`;
      clockIso = personal.closesAt;
      clockLabel = 'CÒN LẠI';
      activeEnterRealmId = personal.realmId;
    } else if (wh?.status === 'warning' && wh.realmId) {
      const r = getRealmById(wh.realmId);
      modeClass = 'state-warning';
      accentHex = r?.colorHex || '#fde047';
      titleHtml = `⚡ SẮP MỞ: ${r?.icon || ''} ${r?.name || wh.realmId}`;
      subHtml = `Dị tượng thời không xuất hiện • 🌀 ${shards} Mảnh`;
      clockIso = wh.opensAt;
      clockLabel = 'MỞ SAU';
    } else if (wh?.nextSlot) {
      titleHtml = `LỖ GIUN THỜI KHÔNG`;
      subHtml = `Đợt kế: ${wh.nextSlot.realmName} • 🌀 ${shards} Mảnh Thời Không`;
      clockIso = wh.nextSlot.opensAt;
      clockLabel = 'MỞ SAU';
    }

    const clockMs = clockIso ? Math.max(0, new Date(clockIso).getTime() - Date.now()) : 0;

    this.wormholeCardEl.className = `lobby-wormhole-card xx-wormhole-plaque ${modeClass}`;
    this.wormholeCardEl.style.setProperty('--wh-accent', accentHex);
    this.wormholeCardEl.innerHTML = `
      <div class="xx-wh-left">
        <div class="xx-wh-title">${titleHtml}</div>
        <div class="xx-wh-sub">${subHtml}</div>
      </div>

      <div class="xx-wh-center" style="--wh-bg:url('${WORMHOLE_IMAGE}')">
        ${buildTaijiWormholeSvg()}
      </div>

      <div class="xx-wh-right">
        ${
          clockIso
            ? `<div class="xx-wh-clock">
                <span>${clockLabel}</span>
                <strong id="lwh-clock-val" data-iso="${clockIso}">${formatWormholeClock(clockMs)}</strong>
              </div>`
            : ''
        }
        <div class="xx-wh-btns">
          ${
            activeEnterRealmId
              ? `<button id="lwh-btn-warp" type="button" class="xx-wh-btn xx-wh-warp">🌀 Xuyên Không</button>`
              : ''
          }
          <button id="lwh-btn-hub" type="button" class="xx-wh-btn xx-wh-hub">
            <span class="xx-seal-shimmer" aria-hidden="true"></span>
            <span>ĐA VŨ TRỤ</span>
          </button>
        </div>
      </div>
    `;

    this.wormholeCardEl.querySelector('#lwh-btn-hub')?.addEventListener('click', (e) => {
      this.vfxCanvas?.spawnClickSparks(e.clientX, e.clientY, '#2dd4bf', 14);
      this.handlers.onOpenMultiverseHub?.();
    });
    this.wormholeCardEl.querySelector('#lwh-btn-warp')?.addEventListener('click', (e) => {
      this.vfxCanvas?.spawnClickSparks(e.clientX, e.clientY, accentHex, 18);
      if (activeEnterRealmId) {
        this.handlers.onQuickEnterRealm?.(activeEnterRealmId);
      }
    });
  }

  updateWormholeCountdownTick() {
    const el = this.wormholeCardEl?.querySelector('#lwh-clock-val');
    if (!el) return;
    const iso = el.dataset.iso;
    if (!iso) return;
    const remain = Math.max(0, new Date(iso).getTime() - Date.now());
    el.textContent = formatWormholeClock(remain);
    if (remain <= 0) {
      this.renderWormholeCard();
    }
  }

  renderFactionCards(triggerRippleFactionId = null) {
    this.factionGrid.innerHTML = '';

    for (const f of FACTION_LIST) {
      const isSelected = this.selectedFactionId === f.id;
      const fm = this.factionMastery?.[f.id] || {
        level: 1,
        exp: 0,
        nextLevelExp: 80,
        skillPoints: 0,
        wins: 0,
        matches: 0,
      };
      const pct = Math.min(100, Math.round((fm.exp / Math.max(1, fm.nextLevelExp || 80)) * 100));

      const slot = document.createElement('div');
      slot.className = `xx-faction-slot ${isSelected ? 'is-selected' : ''}`;
      slot.style.setProperty('--faction-color', f.hexColor);
      slot.style.setProperty('--faction-glow', `${f.hexColor}99`);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `faction-card xx-faction-card ${isSelected ? 'selected' : ''}`;
      card.title = `${f.name} (Cấp Giới Lv.${fm.level} • ${fm.wins} thắng/${fm.matches} trận) — ${f.ultimateName}: ${f.ultimateDesc}`;
      card.style.setProperty('--faction-color', f.hexColor);
      card.style.setProperty('--faction-glow', `${f.hexColor}88`);

      card.innerHTML = `
        <div class="faction-card-poster xx-card-poster" style="background: linear-gradient(145deg, ${f.hexColor}44, #091318 88%);">
          <img src="${f.cardImage}" alt="${f.name} - ${f.ultimateName}" loading="eager" />
          <div class="xx-card-sheen" aria-hidden="true"></div>
          <span class="faction-card-lv-badge" style="border-color:${f.hexColor};">
            Lv.${fm.level}${fm.skillPoints > 0 ? ` • +${fm.skillPoints}Đ` : ''}
          </span>
          <span class="faction-card-check" aria-hidden="true">✓</span>
          <div class="faction-card-mastery-bar" title="EXP giới ${f.shortName}: ${fm.exp}/${fm.nextLevelExp}">
            <div class="faction-card-mastery-fill" style="width:${pct}%; background:${f.hexColor};"></div>
          </div>
        </div>
        ${
          isSelected
            ? `<div class="xx-aura-streams" aria-hidden="true">
                <span class="xx-aura-beam left"></span>
                <span class="xx-aura-beam right"></span>
              </div>`
            : ''
        }
      `;

      // Tương tác 3D Tilt & Holographic Foil Sheen khi rê chuột
      card.addEventListener('mousemove', (e) => {
        if (this.graphicsLevel === 'low') return;
        const rect = card.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        card.style.setProperty('--tilt-y', `${(nx * 14).toFixed(2)}deg`);
        card.style.setProperty('--tilt-x', `${(-ny * 12).toFixed(2)}deg`);
        card.style.setProperty('--sheen-x', `${((nx + 0.5) * 100).toFixed(1)}%`);
        card.style.setProperty('--sheen-y', `${((ny + 0.5) * 100).toFixed(1)}%`);
      });

      card.addEventListener('mouseleave', () => {
        card.style.setProperty('--tilt-y', '0deg');
        card.style.setProperty('--tilt-x', '0deg');
      });

      card.addEventListener('click', (e) => {
        this.selectedFactionId = f.id;
        this.syncSelectedFactionTheme();
        this.vfxCanvas?.spawnClickSparks(e.clientX, e.clientY, f.hexColor, 18);
        this.renderFactionCards(f.id);
        this.handlers.onSelectFaction?.(f.id);
      });

      // Vòng Trận Pháp SVG nghiêng phối cảnh 3D dưới chân thẻ phe
      const formationWrap = document.createElement('div');
      formationWrap.className = 'xx-formation-wrap';
      formationWrap.innerHTML = `
        <div class="xx-formation-plane">
          ${buildFormationSvg(f.hexColor)}
          ${triggerRippleFactionId === f.id ? `<span class="xx-formation-ripple"></span>` : ''}
        </div>
        <div class="xx-formation-pillar"></div>
      `;

      slot.appendChild(card);
      slot.appendChild(formationWrap);
      this.factionGrid.appendChild(slot);
    }
  }

  setConnectionState(status, text) {
    if (this.connBadge) {
      this.connBadge.textContent = text;
      this.connBadge.className = `conn-badge ${status}`;
    }
    if (this.settingsConnDot) {
      this.settingsConnDot.className = `xx-conn-dot ${status}`;
      this.settingsConnDot.title = text;
    }
    if (this.wakeupBanner) {
      this.wakeupBanner.classList.toggle('hidden', status === 'online');
    }
  }

  syncGraphicsButtons(level) {
    this.graphicsLevel = level;
    this.graphicsSwitcher.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.level === level);
    });
    this.rootEl.classList.toggle('gfx-low', level === 'low');
    this.rootEl.classList.toggle('gfx-medium', level === 'medium');
    this.rootEl.classList.toggle('gfx-high', level === 'high');
    this.vfxCanvas?.setGraphicsLevel(level);
  }

  setVfxPaused(paused) {
    this.vfxCanvas?.setVisible(!paused && !this.rootEl.classList.contains('hidden'));
  }

  syncAudioButton(muted) {
    if (!this.btnAudio) return;
    this.btnAudio.textContent = muted ? '🔇 Đã tắt' : '🔊 Đang bật';
    this.btnAudio.title = muted ? 'Âm thanh đang tắt (Bấm để bật)' : 'Âm thanh đang bật (Bấm để tắt)';
  }

  getProfileSlot() {
    return this.profileSlot;
  }

  setDefaultPlayerName(name) {
    if (name && this.nameInput) {
      this.nameInput.value = name;
    }
  }

  setError(msg = '') {
    if (!this.errorEl) return;
    this.errorEl.textContent = msg;
    this.errorEl.classList.toggle('has-error', Boolean(msg));
  }

  setReconnectSession(session) {
    this.activeReconnectSession = session || null;
    if (!this.reconnectBanner) return;
    if (!session) {
      this.reconnectBanner.classList.add('hidden');
      return;
    }
    this.reconnectBanner.classList.remove('hidden');
    if (this.reconnectTextEl) {
      this.reconnectTextEl.innerHTML = `<strong>Bạn đang có trận đấu dở!</strong> (Phòng <strong>${session.roomCode}</strong>${
        session.isRanked ? ' • 🏆 Đấu Hạng' : ''
      } • Vòng ${session.roundNumber || 1})`;
    }
  }

  setMatchmakingStatus(status) {
    const inQueue = Boolean(status?.inQueue);
    this.qmIdleRow?.classList.toggle('hidden', inQueue);
    this.qmSearchingBox?.classList.toggle('hidden', !inQueue);
    if (inQueue) {
      const modeLabel = status.mode === 'ranked' ? '🏆 Hạng' : '⚔️ Thường';
      if (this.qmSearchTitle) {
        this.qmSearchTitle.textContent = `Tìm ${modeLabel}...`;
      }
      if (this.qmSearchSub) {
        this.qmSearchSub.textContent = `${status.count || 1}/4 • Bot sau ${status.remainingSeconds ?? 15}s`;
      }
    }
  }

  setPublicRooms(rooms = []) {
    if (!this.publicRoomsListEl) return;
    const list = Array.isArray(rooms) ? rooms : [];
    if (this.publicRoomsCountEl) {
      this.publicRoomsCountEl.textContent = String(list.length);
    }
    if (this.publicRoomsCountPill) {
      this.publicRoomsCountPill.textContent = String(list.length);
    }

    if (list.length === 0) {
      this.publicRoomsListEl.innerHTML = `<div class="public-rooms-empty">Chưa có phòng công khai nào đang chờ. Tạo phòng mới hoặc bấm Tìm Trận Nhanh!</div>`;
      return;
    }

    this.publicRoomsListEl.innerHTML = '';
    for (const r of list) {
      const isPlaying = r.status === 'playing' && r.canSpectate;
      const item = document.createElement('div');
      item.className = `public-room-item ${r.isRanked ? 'is-ranked' : ''} ${isPlaying ? 'is-live' : ''}`;
      item.innerHTML = `
        <div class="public-room-meta">
          <div class="public-room-top">
            <strong class="public-room-code">${r.code}</strong>
            <span class="public-room-host">👑 ${r.hostName}</span>
            <span class="public-room-mode ${r.isRanked ? 'ranked' : 'casual'}">
              ${r.isRanked ? '🏆 Hạng' : r.balancedMode ? '⚖️ Cân Bằng' : '⚔️ Thường'}
            </span>
            ${isPlaying ? `<span class="public-room-live-tag">🔴 Đang đánh</span>` : ''}
          </div>
          <div class="public-room-sub">
            Người chơi: <strong>${r.playerCount}/${r.maxPlayers}</strong>
            ${isPlaying ? ` • 👁️ ${r.spectatorCount || 0} khán giả` : ''}
          </div>
        </div>
        ${
          isPlaying
            ? `<button type="button" class="btn btn-ghost public-room-join-btn public-room-spec-btn">👁️ Xem trận</button>`
            : `<button type="button" class="btn btn-primary public-room-join-btn">Vào ngay</button>`
        }
      `;

      if (isPlaying) {
        item.querySelector('.public-room-spec-btn').addEventListener('click', () => {
          this.setError('');
          this.roomsDrawerOpen = false;
          this.roomsDrawerEl?.classList.add('hidden');
          this.handlers.onSpectateRoom?.(r.code);
        });
      } else {
        item.querySelector('.public-room-join-btn').addEventListener('click', () => {
          this.setError('');
          this.roomsDrawerOpen = false;
          this.roomsDrawerEl?.classList.add('hidden');
          this.handlers.onJoinRoom?.({
            roomCode: r.code,
            playerName: this.nameInput.value,
            factionId: this.selectedFactionId,
            autoPickFaction: true,
          });
        });
      }

      this.publicRoomsListEl.appendChild(item);
    }
  }

  update(room, mySocketId) {
    // Ẩn hoàn toàn Lobby & tạm dừng Canvas VFX khi trận đang diễn ra
    if (room && (room.status === 'playing' || room.status === 'finished')) {
      this.rootEl.classList.add('hidden');
      this.vfxCanvas?.setVisible(false);
      return;
    }

    this.rootEl.classList.remove('hidden');
    this.vfxCanvas?.setVisible(true);

    if (!room) {
      this.setupSection.classList.remove('hidden');
      this.bottomDockEl?.classList.remove('hidden');
      this.waitingSection.classList.add('hidden');
      return;
    }

    // Đang ở phòng chờ
    this.setupSection.classList.add('hidden');
    this.bottomDockEl?.classList.add('hidden');
    this.waitingSection.classList.remove('hidden');
    this.waitingCodeEl.textContent = room.code;
    this.waitingRankedBadge?.classList.toggle('hidden', !room.isRanked);
    this.waitingBalancedBadge?.classList.toggle('hidden', !room.balancedMode);
    if (this.waitingVisibilityBadge) {
      this.waitingVisibilityBadge.textContent = room.isPublic !== false ? '🌐 Công Khai' : '🔒 Riêng Tư';
    }

    const isHost = room.hostId === mySocketId;
    this.waitingSlotsGrid.innerHTML = '';

    for (let i = 0; i < 4; i++) {
      const p = room.players[i];
      const slot = document.createElement('div');
      if (!p) {
        slot.className = 'waiting-slot empty';
        slot.textContent = `Ô trống #${i + 1}`;
      } else {
        const f = FACTIONS[p.factionId];
        const tier = getCosmeticTierByLevel(p.accountLevel || 1);
        slot.className = 'waiting-slot';
        slot.style.borderColor = f?.hexColor || '';
        const tags = [
          p.id === mySocketId ? '(Bạn)' : '',
          p.isHost ? '👑 Chủ phòng' : '',
          p.isBot ? '🤖 Bot AI' : tier.title,
        ]
          .filter(Boolean)
          .join(' • ');

        slot.innerHTML = `
          <div style="display:flex; align-items:center; gap:8px;">
            <div class="avatar-frame avatar-frame-sm ${tier.cssClass}" title="${tier.frameName}">
              <span class="avatar-frame-icon">${p.isBot ? '🤖' : tier.icon}</span>
            </div>
            <div>
              <div style="font-size:13px; font-weight:800;">${p.name} <span style="font-size:10px; color:${tier.accentHex};">Lv.${p.accountLevel || 1}</span></div>
              <div style="font-size:11px; font-weight:700; color:${f?.hexColor || '#fff'}">
                ${f?.icon || ''} ${f?.name || p.factionId}
              </div>
            </div>
          </div>
          <div style="font-size:11px; color:#94a3b8;">${tags}</div>
        `;
      }
      this.waitingSlotsGrid.appendChild(slot);
    }

    if (isHost) {
      this.btnFillBots.classList.toggle('hidden', room.players.length >= 4);
      this.btnStart.classList.remove('hidden');
      this.btnStart.disabled = room.players.length < 2;
      this.btnStart.textContent =
        room.players.length < 2
          ? '⏳ Cần ≥ 2 phe (hoặc Lấp đầy Bot)'
          : `⚔️ Bắt đầu trận (${room.players.length} phe)`;
    } else {
      this.btnFillBots.classList.add('hidden');
      this.btnStart.classList.add('hidden');
    }
  }
}
