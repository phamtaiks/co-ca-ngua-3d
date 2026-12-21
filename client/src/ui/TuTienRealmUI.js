import { BOSS_CLASSES } from '../../../shared/bossClasses.js';
import {
  CORE_WORLD_RADIUS,
  CULTIVATION_REALMS,
  ELIXIR_SHOP_ITEMS,
  TELEPORT_STELES,
  WORLD_MOB_TYPES,
  WORLD_NPCS,
  WORLD_REGION_LIST,
} from '../../../shared/tutienWorld.js';
import { authClient } from '../network/authClient.js';
import { audioManager } from '../core/audioManager.js';
import { TuTienOpenWorld } from '../scene/TuTienOpenWorld.js';

function isDevMode() {
  try {
    return new URLSearchParams(window.location.search).get('dev') === '1';
  } catch {
    return false;
  }
}

function fmtNum(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('vi-VN');
}

function clampPct(v) {
  return Math.max(2, Math.min(98, v));
}

function worldToMapPct(wx, wy) {
  const span = CORE_WORLD_RADIUS * 2;
  return {
    x: clampPct(((Number(wx) + CORE_WORLD_RADIUS) / span) * 100),
    y: clampPct(((Number(wy) + CORE_WORLD_RADIUS) / span) * 100),
  };
}

// Bộ icon SVG tông Vàng-Ngọc sắc nét cho Mini-Map & Bản Đồ Tiên Giới (xóa sạch emoji cũ!)
const MM_SVG_MAP = `<svg viewBox="0 0 24 24" fill="none"><path d="M3 6.5L9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 4v13.5M15 6.5V20" stroke="#5eead4" stroke-width="1.6"/></svg>`;
const MM_SVG_TOWN = `<svg viewBox="0 0 24 24" fill="none"><path d="M3 10.5L12 4l9 6.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 10.5v9h13v-9M9.5 19.5v-5h5v5" stroke="#5eead4" stroke-width="1.7" stroke-linejoin="round"/><path d="M7 7.5h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
const MM_SVG_COMPASS = `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><polygon points="15.5,8.5 13.5,13.5 8.5,15.5 10.5,10.5" fill="#5eead4" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
const WM_SVG_SKULL = `<svg viewBox="0 0 24 24" fill="none"><path d="M12 3C7.58 3 4 6.3 4 10.4c0 2.38 1.24 4.49 3.16 5.83V19a1.5 1.5 0 001.5 1.5h6.68a1.5 1.5 0 001.5-1.5v-2.77C18.76 14.89 20 12.78 20 10.4 20 6.3 16.42 3 12 3z" fill="#dc2626" stroke="#fde047" stroke-width="1.7"/><circle cx="9.2" cy="10.8" r="1.7" fill="#fef08a"/><circle cx="14.8" cy="10.8" r="1.7" fill="#fef08a"/><path d="M10 16.5v3M12 16.5v3M14 16.5v3" stroke="#fde047" stroke-width="1.5" stroke-linecap="round"/></svg>`;
const WM_SVG_STELE = `<svg viewBox="0 0 24 24" fill="none"><path d="M12 2.5L16.5 8v10.5H7.5V8L12 2.5z" fill="rgba(34,211,238,0.28)" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 6.5v8M9.5 10.5h5" stroke="#fef08a" stroke-width="1.7" stroke-linecap="round"/><path d="M5.5 20.5h13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const HUD_SVG_CHAT = `<svg viewBox="0 0 24 24" fill="none"><path d="M4 11.5C4 7.36 7.58 4 12 4s8 3.36 8 7.5S16.42 19 12 19c-1.22 0-2.38-.26-3.42-.72L4.5 19.8l1.12-3.45C4.59 15.05 4 13.34 4 11.5z" fill="#fde047" stroke="#78350f" stroke-width="1.4"/><circle cx="9" cy="11.5" r="1.2" fill="#451a03"/><circle cx="12" cy="11.5" r="1.2" fill="#451a03"/><circle cx="15" cy="11.5" r="1.2" fill="#451a03"/></svg>`;
const HUD_SVG_ARROW = `<svg viewBox="0 0 20 20" fill="none"><path d="M4 10h11M11 5.5L15.5 10 11 14.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const HUD_SVG_LOCK = `<svg viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="10" rx="2.5" stroke="currentColor" stroke-width="1.9" fill="rgba(253,224,71,0.12)"/><path d="M8 11V8a4 4 0 018 0v3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="16" r="1.5" fill="currentColor"/></svg>`;
const HUD_SVG_DRAGON_L = `<svg class="ttw-dock-dragon left" viewBox="0 0 72 64" fill="none" aria-hidden="true"><path d="M66 52C44 52 24 44 12 26C18 22 24 24 28 28C22 18 24 10 34 8C30 14 34 18 42 18C52 18 60 28 66 42Z" fill="url(#ttwDrgL)" stroke="#fef08a" stroke-width="1.4"/><path d="M18 32C10 36 8 44 16 50C24 56 44 56 64 54" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/><circle cx="29" cy="19" r="2.2" fill="#5eead4"/><defs><linearGradient id="ttwDrgL" x1="12" y1="8" x2="66" y2="52"><stop stop-color="#fef08a"/><stop offset="0.55" stop-color="#d97706"/><stop offset="1" stop-color="#78350f"/></linearGradient></defs></svg>`;
const HUD_SVG_DRAGON_R = `<svg class="ttw-dock-dragon right" viewBox="0 0 72 64" fill="none" aria-hidden="true"><path d="M6 52C28 52 48 44 60 26C54 22 48 24 44 28C50 18 48 10 38 8C42 14 38 18 30 18C20 18 12 28 6 42Z" fill="url(#ttwDrgR)" stroke="#fef08a" stroke-width="1.4"/><path d="M54 32C62 36 64 44 56 50C48 56 28 56 8 54" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/><circle cx="43" cy="19" r="2.2" fill="#5eead4"/><defs><linearGradient id="ttwDrgR" x1="60" y1="8" x2="6" y2="52"><stop stop-color="#fef08a"/><stop offset="0.55" stop-color="#d97706"/><stop offset="1" stop-color="#78350f"/></linearGradient></defs></svg>`;

const ELIXIR_ICON_MAP = {
  hp_pill: '/images/tutien_world/ui/icon_pill_hp.png',
  mp_pill: '/images/tutien_world/ui/icon_pill_mp.png',
  speed_pill: '/images/tutien_world/ui/icon_pill_speed.png',
};

/**
 * Giao diện Thế Giới Mở Tu Tiên 20km² (Phong cách Võ Lâm Truyền Kỳ / Kiếm Thế 45° Isometric MMORPG):
 * - HUD góc trái trên (Avatar Class + Cảnh Giới + HP/MP/Tiên Nguyên)
 * - Bảng Nhiệm Vụ giấy cổ trang góc trái (click bất kỳ dòng nào -> Tự Tìm Đường Auto-Quest!)
 * - Mini-Map tròn góc phải trên + tọa độ (X, Y) + Bản Đồ Lớn (M) Dịch Chuyển Nhanh
 * - Thanh kỹ năng cổ trang phía dưới (Đan Dược, 4 Skill PNG đồng bộ Sử Thi, Khinh Công, Auto, Ngự Kiếm)
 * - Cửa sổ Đối thoại NPC, Tu Luyện Cảnh Giới (Thiên Lôi giáng trực tiếp trên bản đồ) & Toast cố định.
 */
export class TuTienRealmUI {
  constructor(mountEl, handlers = {}) {
    this.mountEl = mountEl;
    this.handlers = handlers;

    this.isLoggedIn = false;
    this.myDisplayName = 'Tiên Tu';
    this.mvProfile = null;

    this.bundle = null;
    this.worldEngine = null;
    this.busy = false;
    this.activeModal = null; // null | 'npc' | 'cultivation' | 'map'
    this.activeNpc = null;
    this.lastNearNpc = null;

    this.toastTimer = null;
    this.ensureToastElement();
  }

  ensureToastElement() {
    let el = document.getElementById('ttw-floating-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ttw-floating-toast';
      el.className = 'ttw-floating-toast';
      document.body.appendChild(el);
    }
    this.toastEl = el;
  }

  showToast(msg, isError = false) {
    if (!msg) return;
    this.ensureToastElement();
    this.toastEl.textContent = msg;
    this.toastEl.className = `ttw-floating-toast show ${isError ? 'is-err' : ''}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastEl?.classList.remove('show');
    }, 3400);
  }

  setContext({ isLoggedIn, myDisplayName, mvProfile } = {}) {
    if (typeof isLoggedIn === 'boolean') this.isLoggedIn = isLoggedIn;
    if (myDisplayName) this.myDisplayName = myDisplayName;
    if (mvProfile !== undefined) this.mvProfile = mvProfile;
  }

  destroyActiveBattle() {
    if (this._onElixirKey) {
      window.removeEventListener('keydown', this._onElixirKey);
      this._onElixirKey = null;
    }
    if (this.worldEngine) {
      this.worldEngine.dispose();
      this.worldEngine = null;
    }
  }

  async openAndLoad() {
    this.destroyActiveBattle();
    this.activeModal = null;
    this.activeNpc = null;

    if (!this.isLoggedIn || !authClient.getToken()) {
      this.renderLoginGate();
      return;
    }

    const res = await authClient.fetchTuTienWorldState();
    if (res?.ok) {
      this.bundle = res;
    } else {
      this.showToast(res?.error || 'Không thể tải Thế Giới Mở Tu Tiên.', true);
    }
    this.mountWorldShell();
  }

  renderLoginGate() {
    if (!this.mountEl) return;
    this.mountEl.innerHTML = `
      <div class="ttw-screen ttw-login-gate">
        <div class="ttw-gate-card">
          <div class="ttw-gate-ic"><img src="/images/tutien_world/ui/icon_auto_battle.png" alt="" style="width:68px;height:68px;object-fit:contain;" /></div>
          <h2>TU TIÊN GIỚI — THẾ GIỚI MỞ 20KM²</h2>
          <p>Đăng nhập để phiêu du Thanh Vân Trấn, làm chuỗi nhiệm vụ Võ Lâm, nhảy Khinh Công, săn Boss Dã Ngoại và Đột Phá Độ Kiếp!</p>
          <button type="button" id="ttw-btn-login" class="ttw-btn-jade">Đăng Nhập Ngay</button>
        </div>
      </div>
    `;
    this.mountEl.querySelector('#ttw-btn-login')?.addEventListener('click', () => {
      this.handlers.onRequireLogin?.();
    });
  }

  mountWorldShell() {
    if (!this.mountEl) return;
    const b = this.bundle;
    const clsId = b?.bossRpg?.profile?.classId || 'swordmage';
    const cls = BOSS_CLASSES[clsId] || BOSS_CLASSES.swordmage;
    const cult = b?.cultivation || { fullTitle: 'LUYỆN KHÍ KỲ - Tầng 1', color: '#94a3b8', nextCost: 60 };
    const world = b?.world || { tienNguyen: 0, elixirs: { hp_pill: 3, mp_pill: 3, speed_pill: 1 }, pos: { x: 0, y: 110 } };

    this.mountEl.innerHTML = `
      <div class="ttw-screen">
        <canvas id="ttw-world-canvas" class="ttw-world-canvas"></canvas>

        <!-- CỘT TRÁI HỢP NHẤT (FLEX COLUMN GAP 10PX — TUYỆT ĐỐI KHÔNG BAO GIỜ ĐÈ BẢNG NHIỆM VỤ!) -->
        <div class="ttw-left-rail">
          <!-- CỤM 1: KHUNG THÔNG TIN NHÂN VẬT NGỌC BÍCH – KIM LONG -->
          <div class="ttw-char-frame">
            <div class="ttw-avatar-orb">
              <div class="ttw-avatar-aura" aria-hidden="true"></div>
              <div class="ttw-avatar-circle">
                <img src="/images/tutien_world/heroes/iso_${cls.id}.png" alt="${cls.name}" />
              </div>
              <span class="ttw-lv-pill">Lv.${b?.bossRpg?.profile?.level || 1}</span>
            </div>
            <div class="ttw-stats-plaque">
              <div id="ttw-realm-banner" class="ttw-realm-banner" style="color:${cult.color};">${cult.fullTitle}</div>
              <div class="ttw-bar-row hp">
                <div class="ttw-bar-track"><div id="ttw-hp-fill" class="ttw-bar-fill" style="width:100%"></div></div>
                <span class="ttw-bar-lbl">HP</span>
                <span id="ttw-hp-val" class="ttw-bar-num">--</span>
              </div>
              <div class="ttw-bar-row mp">
                <div class="ttw-bar-track"><div id="ttw-mp-fill" class="ttw-bar-fill" style="width:100%"></div></div>
                <span class="ttw-bar-lbl">MP</span>
                <span id="ttw-mp-val" class="ttw-bar-num">--</span>
              </div>
              <div class="ttw-bar-row tn">
                <div class="ttw-bar-track"><div id="ttw-tn-fill" class="ttw-bar-fill" style="width:50%"></div></div>
                <span class="ttw-bar-lbl">Tiên Nguyên</span>
                <span id="ttw-tn-val" class="ttw-bar-num">${fmtNum(world.tienNguyen)} / ${fmtNum(cult.nextCost || 500)}</span>
              </div>
            </div>
          </div>

          <!-- HÀNG NÚT CHỨC NĂNG NHANH (THẺ NGỌC VÁT GÓC VIỀN VÀNG KIM — 0 EMOJI!) -->
          <div class="ttw-quick-pills">
            <button type="button" id="ttw-btn-cultivation" class="ttw-jade-plaque-btn">
              <img src="/images/tutien_world/ui/icon_hud_cultivate.png" alt="" />
              <span>Tu Luyện</span>
            </button>
            <button type="button" id="ttw-btn-open-map" class="ttw-jade-plaque-btn">
              <img src="/images/tutien_world/ui/icon_hud_map.png" alt="" />
              <span>Bản Đồ</span>
            </button>
            ${
              isDevMode()
                ? `<button type="button" id="ttw-btn-dev-grant" class="ttw-jade-plaque-btn dev"><span>+1000 TN</span></button>`
                : ''
            }
          </div>

          <!-- CỤM 2: BẢNG NHIỆM VỤ CUỘN TRÚC NGỌC (NỀN TỐI SANG TRỌNG + SCROLLBAR VÀNG KIM 4PX) -->
          <aside id="ttw-quest-scroll" class="ttw-quest-scroll">
            <div class="ttw-scroll-roller top">
              <span class="ttw-roller-cap l"></span>
              <div class="ttw-scroll-title-plaque">
                <img src="/images/tutien_world/ui/icon_hud_quest.png" alt="" />
                <span>NHIỆM VỤ</span>
              </div>
              <button type="button" id="ttw-qs-toggle" class="ttw-qs-collapse-btn" title="Thu gọn / Mở rộng Bảng Nhiệm Vụ">▾</button>
              <span class="ttw-roller-cap r"></span>
            </div>
            <div class="ttw-scroll-body">
              <div id="ttw-quest-list" class="ttw-qs-list"></div>
              <div id="ttw-caps-foot" class="ttw-qs-caps"></div>
            </div>
            <div class="ttw-scroll-roller bottom">
              <span class="ttw-roller-cap l"></span>
              <span class="ttw-roller-cap r"></span>
            </div>
          </aside>
        </div>

        <!-- 3. GÓC PHẢI TRÊN: MINI-MAP LA BÀN RỒNG NGỌC PHÓNG TO + TỌA ĐỘ + 3 NÚT SVG VÀNG-NGỌC -->
        <div class="ttw-top-right-map">
          <div class="ttw-region-plaque">
            <div id="ttw-region-name" class="ttw-region-name">Thanh Vân Trấn</div>
            <div id="ttw-coords" class="ttw-coords">(0, 110)</div>
          </div>
          <div class="ttw-minimap-ornate" id="ttw-minimap-trigger" title="Bấm mở Bản Đồ Tiên Giới (Phím M)">
            <canvas id="ttw-minimap-canvas" width="160" height="160"></canvas>
            <img src="/images/tutien_world/env/minimap_frame.png" class="ttw-minimap-frame-img" alt="" aria-hidden="true" />
          </div>
          <div class="ttw-mm-svg-bar">
            <button type="button" id="ttw-mm-map-btn" class="ttw-mm-svg-btn" title="Mở Bản Đồ Tiên Giới (Phím M)">
              ${MM_SVG_MAP}<span>Bản Đồ</span>
            </button>
            <button type="button" id="ttw-mm-town-btn" class="ttw-mm-svg-btn" title="Hồi Thành Thanh Vân Trấn">
              ${MM_SVG_TOWN}<span>Về Trấn</span>
            </button>
            <button type="button" id="ttw-mm-quest-btn" class="ttw-mm-svg-btn accent" title="Tự Tìm Đường Nhiệm Vụ Hiện Tại">
              ${MM_SVG_COMPASS}<span>Tìm Đường</span>
            </button>
          </div>
        </div>

        <!-- CỤM 3: BANNER TƯƠNG TÁC [F] & BỆ ĐỠ KIM LONG THANH KỸ NĂNG ĐÁY MÀN HÌNH -->
        <button type="button" id="ttw-npc-prompt" class="ttw-npc-prompt hidden">
          <span class="ttw-prompt-ic">${HUD_SVG_CHAT}</span>
          <span>[F] Trò chuyện với <strong id="ttw-npc-prompt-name">NPC</strong></span>
        </button>

        <!-- JOYSTICK ẢO CHO MOBILE (GÓC DƯỚI TRÁI) -->
        <div id="ttw-joystick-zone" class="ttw-joystick-zone" aria-label="Di chuyển">
          <div class="ttw-joy-base">
            <div id="ttw-joy-knob" class="ttw-joy-knob"></div>
          </div>
        </div>

        <!-- BỆ ĐỠ KIM LONG THANH KỸ NĂNG (3 ĐAN DƯỢC 1/2/3 + 3 KỸ NĂNG Q/R/J + 3 TIỆN ÍCH KHINH CÔNG/AUTO/NGỰ KIẾM) -->
        <div class="ttw-bottom-bar">
          <span class="ttw-dock-mist left" aria-hidden="true"></span>
          <span class="ttw-dock-mist right" aria-hidden="true"></span>
          ${HUD_SVG_DRAGON_L}
          ${HUD_SVG_DRAGON_R}

          <!-- NHÓM TRÁI: 3 HUY HIỆU ĐAN DƯỢC TRÒN PHÁT SÁNG (PHÍM 1, 2, 3) -->
          <div class="ttw-potions-col">
            <button type="button" class="ttw-pot-btn hp" data-use-elixir="hp_pill" title="Cửu Chuyển Hồi Huyết Đan — Phím 1 (+45% HP)">
              <img src="/images/tutien_world/ui/icon_pill_hp.png" alt="Hồi Huyết Đan" />
              <span class="ttw-pot-key">1</span>
              <em id="ttw-pot-hp">x${world.elixirs?.hp_pill ?? 0}</em>
              <span class="ttw-pot-cd"></span>
            </button>
            <button type="button" class="ttw-pot-btn mp" data-use-elixir="mp_pill" title="Thanh Tâm Tụ Linh Đan — Phím 2 (+60% MP & +35 Nộ)">
              <img src="/images/tutien_world/ui/icon_pill_mp.png" alt="Tụ Linh Đan" />
              <span class="ttw-pot-key">2</span>
              <em id="ttw-pot-mp">x${world.elixirs?.mp_pill ?? 0}</em>
              <span class="ttw-pot-cd"></span>
            </button>
            <button type="button" class="ttw-pot-btn sp" data-use-elixir="speed_pill" title="Thần Hành Đằng Vân Đan — Phím 3 (+40% Tốc 60s)">
              <img src="/images/tutien_world/ui/icon_pill_speed.png" alt="Thần Hành Đan" />
              <span class="ttw-pot-key">3</span>
              <em id="ttw-pot-sp">x${world.elixirs?.speed_pill ?? 0}</em>
              <span class="ttw-pot-cd"></span>
            </button>
          </div>

          <!-- NHÓM GIỮA: 3 HUY HIỆU KỸ NĂNG CHÍNH (Q, R TRUNG TÂM LỚN, J) -->
          <div class="ttw-skills-deck">
            <button type="button" class="ttw-skill-orb" data-ttw-atk="skill1" title="${cls.skills.skill1.name} (Phím Q)">
              <span class="ttw-orb-inner"><img src="${cls.skills.skill1.iconImage}" alt="${cls.skills.skill1.name}" /></span>
              <span class="ttw-sk-key">Q</span>
              <span class="ttw-sk-cd" id="ttw-cd-skill1"></span>
            </button>
            <button type="button" class="ttw-skill-orb ulti" data-ttw-atk="ulti" title="${cls.skills.ulti.name} (Phím R • 100% Nộ)">
              <span class="ttw-ulti-halo" aria-hidden="true"></span>
              <span class="ttw-orb-inner"><img src="${cls.skills.ulti.iconImage}" alt="${cls.skills.ulti.name}" /></span>
              <span class="ttw-sk-key">R</span>
              <span class="ttw-sk-rage" id="ttw-rage-pill">30%</span>
              <span class="ttw-sk-cd" id="ttw-cd-ulti"></span>
            </button>
            <button type="button" class="ttw-basic-orb" data-ttw-atk="basic" title="${cls.skills.basic.name} (Phím J)">
              <span class="ttw-orb-inner"><img src="${cls.skills.basic.iconImage}" alt="${cls.skills.basic.name}" /></span>
              <span class="ttw-sk-key">J</span>
            </button>
          </div>

          <!-- NHÓM PHẢI: 3 HUY HIỆU TIỆN ÍCH (KHINH CÔNG / AUTO / NGỰ KIẾM — 0 EMOJI, 0 Ô VUÔNG!) -->
          <div class="ttw-utility-orbs">
            <button type="button" id="ttw-btn-khinhcong" class="ttw-util-orb kc" title="Nhảy Khinh Công (Phím Space)">
              <span class="ttw-util-halo" aria-hidden="true"></span>
              <img src="/images/tutien_world/ui/icon_khinh_cong.png" alt="Khinh Công" />
              <small>KHINH CÔNG</small>
              <span class="ttw-sk-cd" id="ttw-cd-kc"></span>
            </button>
            <button type="button" id="ttw-btn-auto" class="ttw-util-orb auto" title="Bật / Tắt Tự Động Đánh Quái">
              <span class="ttw-util-halo" aria-hidden="true"></span>
              <img src="/images/tutien_world/ui/icon_auto_battle.png" alt="Auto" />
              <small>AUTO</small>
            </button>
            <button type="button" id="ttw-btn-fly" class="ttw-util-orb fly" title="Bật / Tắt Ngự Kiếm Phi Hành (+35% tốc)">
              <span class="ttw-util-halo" aria-hidden="true"></span>
              <img src="/images/tutien_world/ui/icon_ngu_kiem.png" alt="Ngự Kiếm" />
              <small>NGỰ KIẾM</small>
            </button>
          </div>
        </div>

        <!-- LỚP MODAL CỔ TRANG (NPC / TU LUYỆN / BẢN ĐỒ LỚN) -->
        <div id="ttw-modal-host" class="ttw-modal-host hidden"></div>
      </div>
    `;

    this.initEngine();
    this.bindHudEvents();
    this.refreshDynamicPanels();
  }

  initEngine() {
    const canvas = this.mountEl.querySelector('#ttw-world-canvas');
    const miniCanvas = this.mountEl.querySelector('#ttw-minimap-canvas');
    if (!canvas) return;

    this.worldEngine = new TuTienOpenWorld(canvas, {
      miniCanvas,
      displayName: this.myDisplayName,
      startPos: this.bundle?.world?.pos || { x: 0, y: 110 },
      onHudTick: (snap) => this.handleEngineHudTick(snap),
      onMobKilled: (info) => this.handleMobKilled(info),
      onNpcInteract: (npc) => this.openNpcModal(npc),
      onSteleDiscovered: (stele) => this.handleSteleDiscovered(stele),
      onOpenWorldMap: () => this.openWorldMapModal(),
      onSfx: (kind) => {
        if (kind === 'ulti' || kind === 'skill1') audioManager.play('skill');
        else if (kind === 'dash') audioManager.play('click');
      },
    });

    if (this.bundle) {
      this.worldEngine.syncHeroProfile({
        displayName: this.myDisplayName,
        ...this.bundle,
      });
    }
    this.worldEngine.start();
  }

  bindHudEvents() {
    this.mountEl.querySelector('#ttw-btn-cultivation')?.addEventListener('click', () => this.openCultivationModal());
    this.mountEl.querySelector('#ttw-btn-open-map')?.addEventListener('click', () => this.openWorldMapModal());
    this.mountEl.querySelector('#ttw-mm-map-btn')?.addEventListener('click', () => this.openWorldMapModal());
    this.mountEl.querySelector('#ttw-minimap-trigger')?.addEventListener('click', () => this.openWorldMapModal());
    this.mountEl.querySelector('#ttw-mm-town-btn')?.addEventListener('click', () => {
      this.worldEngine?.teleportTo(0, 110, 'Thanh Vân Trấn');
      audioManager.play('event');
    });
    this.mountEl.querySelector('#ttw-mm-quest-btn')?.addEventListener('click', () => {
      const mq = this.bundle?.mainQuest;
      const dq = (this.bundle?.dailyQuests || []).find((q) => !q.claimed);
      const q = mq || dq;
      if (q) {
        this.worldEngine?.startAutoQuest(q);
        audioManager.play('click');
      } else {
        this.showToast('✨ Bạn đã hoàn thành toàn bộ nhiệm vụ hôm nay!');
      }
    });

    this.mountEl.querySelector('#ttw-btn-dev-grant')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      const res = await authClient.devGrantTuTienWorld(1000);
      this.busy = false;
      if (res?.ok) {
        this.applyBundle(res);
        this.showToast(res.message || '⚡ +1000 Tiên Nguyên!');
      }
    });

    this.mountEl.querySelector('#ttw-npc-prompt')?.addEventListener('click', () => {
      if (this.lastNearNpc) this.openNpcModal(this.lastNearNpc);
    });

    this.mountEl.querySelectorAll('[data-ttw-atk]').forEach((btn) => {
      btn.addEventListener('click', () => this.worldEngine?.triggerAttack(btn.dataset.ttwAtk));
    });

    this.mountEl.querySelector('#ttw-btn-khinhcong')?.addEventListener('click', () => {
      this.worldEngine?.triggerKhinhCong();
    });
    this.mountEl.querySelector('#ttw-btn-auto')?.addEventListener('click', () => {
      const next = !this.worldEngine?.autoCombat;
      this.worldEngine?.setAutoCombat(next);
    });
    this.mountEl.querySelector('#ttw-btn-fly')?.addEventListener('click', () => {
      const next = !this.worldEngine?.player?.flyingMode;
      this.worldEngine?.setFlyingMode(next);
    });

    // Thu gọn / Mở rộng Bảng Nhiệm Vụ Cuộn Trúc Ngọc
    this.mountEl.querySelector('#ttw-qs-toggle')?.addEventListener('click', () => {
      const box = this.mountEl.querySelector('#ttw-quest-scroll');
      const btn = this.mountEl.querySelector('#ttw-qs-toggle');
      if (!box) return;
      const collapsed = box.classList.toggle('is-collapsed');
      if (btn) btn.textContent = collapsed ? '▸' : '▾';
    });

    const drinkElixir = async (elixirId, btnEl = null) => {
      if (this.busy) return;
      this.busy = true;
      const res = await authClient.actionTuTienElixir({ elixirId, action: 'use' });
      this.busy = false;
      if (res?.ok) {
        this.applyBundle(res);
        this.worldEngine?.applyElixirEffect(elixirId);
        audioManager.play('event');
        const targetBtn = btnEl || this.mountEl.querySelector(`[data-use-elixir="${elixirId}"]`);
        if (targetBtn) {
          targetBtn.classList.remove('cooling');
          void targetBtn.offsetWidth;
          targetBtn.classList.add('cooling');
          setTimeout(() => targetBtn.classList.remove('cooling'), 1400);
        }
      } else {
        this.showToast(res?.error || 'Đã hết đan dược! Hãy gặp Tiên Dược Sư.', true);
      }
    };

    this.mountEl.querySelectorAll('[data-use-elixir]').forEach((btn) => {
      btn.addEventListener('click', () => drinkElixir(btn.dataset.useElixir, btn));
    });

    // Phím tắt 1 / 2 / 3 uống nhanh 3 loại Đan Dược
    if (this._onElixirKey) window.removeEventListener('keydown', this._onElixirKey);
    this._onElixirKey = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
      if (this.activeModal) return;
      if (e.key === '1') drinkElixir('hp_pill');
      else if (e.key === '2') drinkElixir('mp_pill');
      else if (e.key === '3') drinkElixir('speed_pill');
    };
    window.addEventListener('keydown', this._onElixirKey);

    // Virtual Joystick cho Mobile
    const joyZone = this.mountEl.querySelector('#ttw-joystick-zone');
    const joyKnob = this.mountEl.querySelector('#ttw-joy-knob');
    if (joyZone && joyKnob) {
      let activeId = null;
      const updateJoy = (clientX, clientY) => {
        const rect = joyZone.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const maxR = rect.width * 0.36;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.worldEngine?.setJoystickVector(dx / maxR, dy / maxR);
      };
      joyZone.addEventListener('pointerdown', (e) => {
        activeId = e.pointerId;
        joyZone.setPointerCapture(activeId);
        updateJoy(e.clientX, e.clientY);
      });
      joyZone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activeId) return;
        updateJoy(e.clientX, e.clientY);
      });
      const endJoy = (e) => {
        if (e.pointerId !== activeId) return;
        activeId = null;
        joyKnob.style.transform = 'translate(0px, 0px)';
        this.worldEngine?.setJoystickVector(0, 0);
      };
      joyZone.addEventListener('pointerup', endJoy);
      joyZone.addEventListener('pointercancel', endJoy);
    }
  }

  applyBundle(data) {
    if (!data) return;
    this.bundle = { ...(this.bundle || {}), ...data };
    this.worldEngine?.syncHeroProfile({
      displayName: this.myDisplayName,
      ...this.bundle,
    });
    this.refreshDynamicPanels();
    if (this.activeModal) {
      this.renderActiveModal(true);
    }
  }

  refreshDynamicPanels() {
    if (!this.mountEl || !this.bundle) return;
    const { world, cultivation, mainQuest, dailyQuests, caps } = this.bundle;

    const realmEl = this.mountEl.querySelector('#ttw-realm-banner');
    if (realmEl && cultivation) {
      realmEl.textContent = cultivation.fullTitle;
      realmEl.style.color = cultivation.color;
    }

    const tnFill = this.mountEl.querySelector('#ttw-tn-fill');
    const tnVal = this.mountEl.querySelector('#ttw-tn-val');
    const need = cultivation?.nextCost || 500;
    if (tnFill) tnFill.style.width = `${Math.min(100, Math.round(((world?.tienNguyen || 0) / Math.max(1, need)) * 100))}%`;
    if (tnVal) tnVal.textContent = `${fmtNum(world?.tienNguyen)} / ${fmtNum(need)}`;

    const elx = world?.elixirs || {};
    const hpPot = this.mountEl.querySelector('#ttw-pot-hp');
    const mpPot = this.mountEl.querySelector('#ttw-pot-mp');
    const spPot = this.mountEl.querySelector('#ttw-pot-sp');
    if (hpPot) hpPot.textContent = `x${elx.hp_pill ?? 0}`;
    if (mpPot) mpPot.textContent = `x${elx.mp_pill ?? 0}`;
    if (spPot) spPot.textContent = `x${elx.speed_pill ?? 0}`;

    // Bảng Nhiệm Vụ Cuộn Trúc Ngọc nền tối sang trọng (click để Tự Tìm Đường!)
    const qListEl = this.mountEl.querySelector('#ttw-quest-list');
    if (qListEl) {
      const items = [];
      if (mainQuest) items.push({ ...mainQuest, isMain: true });
      for (const dq of dailyQuests || []) {
        if (!dq.claimed) items.push({ ...dq, isMain: false });
      }
      qListEl.innerHTML =
        items.length === 0
          ? `<div class="ttw-qs-done-all">Đã hoàn thành toàn bộ nhiệm vụ hôm nay</div>`
          : items
              .map(
                (q) => `
              <button type="button" class="ttw-qs-item ${q.isMain ? 'is-main' : 'is-side'} ${q.readyToClaim ? 'ready' : ''}" data-auto-quest="${q.id}">
                <div class="ttw-qs-item-body">
                  <div class="ttw-qs-tag ${q.isMain ? 'main' : q.category === 'Săn Boss' ? 'boss' : 'daily'}">
                    • [${q.category}] ${q.readyToClaim ? 'TRẢ NGAY' : `+${q.rewardTienNguyen} Tiên Nguyên`}
                  </div>
                  <div class="ttw-qs-title">${q.title} ${q.targetCount > 1 ? `(${q.progress}/${q.targetCount})` : ''}</div>
                </div>
                ${
                  q.isMain
                    ? `<span class="ttw-qs-diamond" aria-hidden="true">${q.readyToClaim ? '?' : '!'}</span>`
                    : `<span class="ttw-qs-go-arrow" aria-hidden="true">${HUD_SVG_ARROW}</span>`
                }
              </button>
            `
              )
              .join('');

      qListEl.querySelectorAll('[data-auto-quest]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const qid = btn.dataset.autoQuest;
          const q = items.find((x) => x.id === qid);
          if (!q) return;
          this.worldEngine?.startAutoQuest(q);
        });
      });
    }

    const capsEl = this.mountEl.querySelector('#ttw-caps-foot');
    if (capsEl && caps) {
      capsEl.innerHTML = `
        <span>Quái hôm nay: <b>${fmtNum(caps.mobTienNguyenUsed)}/${fmtNum(caps.mobTienNguyenMax)}</b></span>
        <i class="ttw-caps-sep"></i>
        <span>Boss: <b>${caps.fieldBossUsed}/${caps.fieldBossMax}</b></span>
      `;
    }
  }

  handleEngineHudTick(snap) {
    if (!snap || !this.mountEl) return;
    const hpFill = this.mountEl.querySelector('#ttw-hp-fill');
    const hpVal = this.mountEl.querySelector('#ttw-hp-val');
    const mpFill = this.mountEl.querySelector('#ttw-mp-fill');
    const mpVal = this.mountEl.querySelector('#ttw-mp-val');
    if (hpFill) hpFill.style.width = `${Math.round((snap.hp / Math.max(1, snap.maxHp)) * 100)}%`;
    if (hpVal) hpVal.textContent = `${fmtNum(snap.hp)} / ${fmtNum(snap.maxHp)}`;
    if (mpFill) mpFill.style.width = `${Math.round((snap.mp / Math.max(1, snap.maxMp)) * 100)}%`;
    if (mpVal) mpVal.textContent = `${fmtNum(snap.mp)} / ${fmtNum(snap.maxMp)}`;

    const regEl = this.mountEl.querySelector('#ttw-region-name');
    const coordEl = this.mountEl.querySelector('#ttw-coords');
    if (regEl && snap.region) {
      regEl.textContent = snap.region.name;
      regEl.style.color = snap.region.accent;
    }
    if (coordEl) coordEl.textContent = `(${snap.x}, ${snap.y})`;

    const rageEl = this.mountEl.querySelector('#ttw-rage-pill');
    if (rageEl) rageEl.textContent = `${snap.rage}%`;
    const ultiBtn = this.mountEl.querySelector('[data-ttw-atk="ulti"]');
    if (ultiBtn) ultiBtn.classList.toggle('ready', snap.rage >= 100 && snap.ultiCd <= 0);

    const setCd = (id, val) => {
      const el = this.mountEl.querySelector(id);
      if (!el) return;
      el.textContent = val > 0 ? `${val.toFixed(1)}s` : '';
      el.classList.toggle('active', val > 0);
    };
    setCd('#ttw-cd-skill1', snap.skill1Cd);
    setCd('#ttw-cd-ulti', snap.ultiCd);
    setCd('#ttw-cd-kc', snap.khinhCongCd);

    this.mountEl.querySelector('#ttw-btn-auto')?.classList.toggle('active', snap.autoCombat);
    this.mountEl.querySelector('#ttw-btn-fly')?.classList.toggle('active', snap.flyingMode);

    this.lastNearNpc = snap.nearNpc || null;
    const promptBtn = this.mountEl.querySelector('#ttw-npc-prompt');
    const promptName = this.mountEl.querySelector('#ttw-npc-prompt-name');
    if (promptBtn && promptName) {
      promptBtn.classList.toggle('hidden', !snap.nearNpc);
      if (snap.nearNpc) promptName.textContent = snap.nearNpc.name;
    }
  }

  async handleMobKilled(info) {
    const res = await authClient.reportTuTienWorldKill(info);
    if (res?.ok) {
      this.applyBundle(res);
      if (res.gainedTienNguyen > 0) {
        this.showToast(`💎 +${res.gainedTienNguyen} Tiên Nguyên${info.isBoss ? ' (Đại Boss Dã Ngoại!)' : ''}`);
      } else if (res.cappedMessage) {
        this.showToast(res.cappedMessage, true);
      }
    }
  }

  async handleSteleDiscovered(stele) {
    const res = await authClient.saveTuTienStelePos({
      steleId: stele.id,
      x: stele.x,
      y: stele.y,
    });
    if (res?.ok) {
      this.applyBundle(res);
      audioManager.play('event');
      this.showToast(`🌀 Đã mở khóa điểm dịch chuyển: ${stele.name}!`);
    }
  }

  // ==================== 3 MODAL CỔ TRANG (GIỮ NGUYÊN SCROLLTOP) ====================
  openNpcModal(npc) {
    this.activeModal = 'npc';
    this.activeNpc = npc;
    this.worldEngine?.setActiveDialogNpc?.(npc?.id || null);
    this.renderActiveModal(false);
  }

  openCultivationModal() {
    this.activeModal = 'cultivation';
    this.renderActiveModal(false);
  }

  openWorldMapModal() {
    this.activeModal = 'map';
    this.renderActiveModal(false);
  }

  closeModal() {
    this.activeModal = null;
    this.activeNpc = null;
    this.worldEngine?.setActiveDialogNpc?.(null);
    const host = this.mountEl?.querySelector('#ttw-modal-host');
    if (host) {
      host.classList.add('hidden');
      host.innerHTML = '';
    }
  }

  renderActiveModal(preserveScroll = true) {
    const host = this.mountEl?.querySelector('#ttw-modal-host');
    if (!host || !this.activeModal) return;

    const prevCard = host.querySelector('.ttw-modal-card');
    const savedScroll = preserveScroll && prevCard ? prevCard.scrollTop : 0;

    host.classList.remove('hidden');
    if (this.activeModal === 'npc') host.innerHTML = this.buildNpcModalHtml();
    else if (this.activeModal === 'cultivation') host.innerHTML = this.buildCultivationModalHtml();
    else if (this.activeModal === 'map') host.innerHTML = this.buildWorldMapModalHtml();

    this.bindModalEvents(host);
    if (preserveScroll) {
      const nextCard = host.querySelector('.ttw-modal-card');
      if (nextCard) {
        nextCard.scrollTop = savedScroll;
        requestAnimationFrame(() => {
          nextCard.scrollTop = savedScroll;
        });
      }
    }
  }

  buildNpcModalHtml() {
    const npc = this.activeNpc || WORLD_NPCS[0];
    const { mainQuest, dailyQuests } = this.bundle || {};
    const myDaily = (dailyQuests || []).filter((q) => q.npcId === npc.id);
    const isMainHere = mainQuest && mainQuest.npcId === npc.id;
    const npcPortrait = npc.image || '/images/tutien_world/ui/icon_alchemy_gourd.png';

    return `
      <div class="ttw-modal-card npc ornate-jade">
        <div class="ttw-m-head ornate">
          <div class="ttw-npc-head-l">
            <div class="ttw-npc-portrait-ring">
              <img src="${npcPortrait}" alt="${npc.name}" />
            </div>
            <div>
              <h3 class="ttw-serif-gold">${npc.name}</h3>
              <div class="ttw-npc-sub">${npc.title}</div>
            </div>
          </div>
          <button type="button" class="ttw-m-close ornate" data-close-modal="1">✕</button>
        </div>

        <div class="ttw-npc-speech-scroll">
          <span class="ttw-speech-roller l"></span>
          <div class="ttw-npc-speech-txt">“${npc.greeting}”</div>
          <span class="ttw-speech-roller r"></span>
        </div>

        <div class="ttw-npc-actions">
          ${
            isMainHere
              ? `
            <div class="ttw-q-card ornate">
              <div class="ttw-q-card-l">
                <img src="/images/tutien_world/ui/icon_quest_scroll.png" class="ttw-modal-badge-ic" alt="" />
                <div>
                  <div class="ttw-q-kicker">[CHÍNH TUYẾN] ${mainQuest.title}</div>
                  <p>${mainQuest.desc}</p>
                  <small>Tiến độ: ${mainQuest.progress}/${mainQuest.targetCount} • Thưởng: +${mainQuest.rewardTienNguyen} Tiên Nguyên</small>
                </div>
              </div>
              ${
                mainQuest.readyToClaim || mainQuest.objectiveType === 'talk'
                  ? `<button type="button" class="ttw-btn-gold" data-claim-quest="${mainQuest.id}" data-npc-id="${npc.id}">Hoàn Thành &amp; Nhận Thưởng</button>`
                  : `<button type="button" class="ttw-btn-jade" data-go-quest="${mainQuest.id}">Tự Tìm Đường</button>`
              }
            </div>
          `
              : ''
          }

          ${myDaily
            .map(
              (dq) => `
            <div class="ttw-q-card ornate ${dq.claimed ? 'done' : ''}">
              <div class="ttw-q-card-l">
                <img src="/images/tutien_world/ui/icon_hud_quest.png" class="ttw-modal-badge-ic" alt="" />
                <div>
                  <div class="ttw-q-kicker">[${dq.category.toUpperCase()}] ${dq.title}</div>
                  <p>${dq.desc}</p>
                  <small>Tiến độ: ${dq.progress}/${dq.targetCount} • Thưởng: +${dq.rewardTienNguyen} Tiên Nguyên</small>
                </div>
              </div>
              ${
                dq.claimed
                  ? `<span class="ttw-done-tag">ĐÃ NHẬN</span>`
                  : dq.readyToClaim
                  ? `<button type="button" class="ttw-btn-gold" data-claim-quest="${dq.id}" data-npc-id="${npc.id}">Trả Nhiệm Vụ</button>`
                  : `<button type="button" class="ttw-btn-jade" data-go-quest="${dq.id}">Đi Làm Ngay</button>`
              }
            </div>
          `
            )
            .join('')}

          ${
            npc.id === 'tien_duoc'
              ? `
            <div class="ttw-elixir-rows">
              ${ELIXIR_SHOP_ITEMS.map((el) => {
                const iconUrl = ELIXIR_ICON_MAP[el.id] || '/images/tutien_world/ui/icon_alchemy_gourd.png';
                return `
                <div class="ttw-elx-row ${el.id}">
                  <img src="${iconUrl}" class="ttw-elx-medallion" alt="${el.name}" />
                  <div class="ttw-elx-info">
                    <strong>${el.name}</strong>
                    <p>${el.desc}</p>
                  </div>
                  <button type="button" class="ttw-btn-jade ornate-buy" data-buy-elixir="${el.id}">
                    Đổi (${el.costTienNguyen} Tiên Nguyên)
                  </button>
                </div>
              `;
              }).join('')}
            </div>
          `
              : ''
          }
        </div>
      </div>
    `;
  }

  buildCultivationModalHtml() {
    const b = this.bundle || {};
    const cult = b.cultivation || {
      realmIndex: 0,
      realmStage: 1,
      fullTitle: 'LUYỆN KHÍ KỲ - Tầng 1',
      color: '#94a3b8',
      nextCost: 60,
      nextTitle: 'Luyện Khí Kỳ - Tầng 2',
      bonuses: { atk: 0, hp: 0, def: 0, bossDmgPct: 0 },
    };
    const tn = b.world?.tienNguyen || 0;
    const canBreak = !cult.isMax && tn >= cult.nextCost;

    return `
      <div class="ttw-modal-card cult ornate-jade">
        <!-- NHÂN VẬT TỌA THIỀN TRÊN ĐÀI SEN + VÒNG BÁT QUÁI PHÁT SÁNG -->
        <div class="ttw-cult-meditate-stage">
          <div class="ttw-cult-meditate-glow" aria-hidden="true"></div>
          <img src="/images/tutien_world/ui/cultivation_meditate.png" class="ttw-cult-meditate-img" alt="Tọa Thiền Tu Luyện" />
        </div>

        <div class="ttw-m-head ornate">
          <div class="ttw-npc-head-l">
            <img src="/images/tutien_world/ui/icon_breakthrough.png" class="ttw-modal-badge-ic lg" alt="" />
            <div>
              <h3 class="ttw-serif-gold">TU LUYỆN CẢNH GIỚI &amp; ĐỘ THIÊN KIẾP</h3>
              <div class="ttw-npc-sub">Chỉ số Cảnh Giới cộng vĩnh viễn cho CẢ Sử Thi Giới &amp; Tu Tiên Giới!</div>
            </div>
          </div>
          <button type="button" class="ttw-m-close ornate" data-close-modal="1">✕</button>
        </div>

        <div class="ttw-cult-hero-box ornate">
          <div class="ttw-cult-badge" style="color:${cult.color}; border-color:${cult.color};">${cult.fullTitle}</div>
          <div class="ttw-cult-bonuses">
            <span>+${fmtNum(cult.bonuses.atk)} Công</span>
            <span>+${fmtNum(cult.bonuses.hp)} Sinh Lực</span>
            <span>+${fmtNum(cult.bonuses.def)} Thủ</span>
            <span>+${cult.bonuses.bossDmgPct}% ST Boss</span>
          </div>
          <div class="ttw-outer-seal-pill ${b.outerSealReady ? 'ok' : ''}">
            <img src="/images/tutien_world/ui/icon_spirit_orb.png" class="ttw-seal-mini-ic" alt="" />
            <span>${
              b.outerSealReady
                ? 'ẤN KÝ TU TIÊN ĐÃ SÁNG XANH TRÊN CÁNH CỔNG NGOẠI GIỚI!'
                : `Tích đủ ${fmtNum(b.outerReqTienNguyen || 500)} Tiên Nguyên hoặc đạt Hóa Thần Kỳ để mở Ấn Ký Ngoại Giới.`
            }</span>
          </div>
        </div>

        <div class="ttw-realms-ladder">
          ${CULTIVATION_REALMS.map((r) => {
            const passed = r.index < cult.realmIndex;
            const current = r.index === cult.realmIndex;
            return `
              <div class="ttw-realm-step ${passed ? 'passed' : current ? 'current' : 'locked'}" style="--rc:${r.color};">
                <div class="ttw-realm-step-txt">
                  <strong>${r.name}</strong>
                  <span>${passed ? 'Đạt Đỉnh Tầng 9/9' : current ? `Tầng ${cult.realmStage}/9` : 'Chưa đạt'}</span>
                </div>
                <div class="ttw-realm-step-ic">
                  ${
                    passed || current
                      ? `<img src="/images/tutien_world/ui/${current ? 'icon_lotus_dais.png' : 'icon_breakthrough.png'}" alt="" />`
                      : `<span class="ttw-realm-lock-badge">${HUD_SVG_LOCK}</span>`
                  }
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="ttw-cult-action-bar">
          <div class="ttw-cult-cost">
            Tiên Nguyên hiện có: <strong>${fmtNum(tn)}</strong>
            ${!cult.isMax ? ` &nbsp;|&nbsp; Đột phá <b>${cult.nextTitle}</b> cần: <strong>${fmtNum(cult.nextCost)}</strong>` : ''}
          </div>
          <button type="button" id="ttw-btn-do-breakthrough" class="ttw-btn-gold big ornate-break" ${!canBreak || this.busy ? 'disabled' : ''}>
            <img src="/images/tutien_world/ui/icon_hud_cultivate.png" alt="" />
            <span>${
              cult.isMax
                ? 'ĐÃ ĐẠT ĐỈNH PHONG ĐỘ KIẾP'
                : cult.isMajorBreakthrough
                ? `ĐỘ THIÊN KIẾP LÊN ${cult.nextTitle.toUpperCase()} (${fmtNum(cult.nextCost)} Tiên Nguyên)`
                : `ĐỘT PHÁ TẦNG KẾ TIẾP (${fmtNum(cult.nextCost)} Tiên Nguyên)`
            }</span>
          </button>
        </div>
      </div>
    `;
  }

  buildWorldMapModalHtml() {
    const unlocked = new Set(this.bundle?.world?.unlockedSteles || ['stele_town']);
    const snap = this.worldEngine?.getWorldMapSnapshot?.() || {
      player: { x: 0, y: 110, moveAngle: 0 },
      npcs: WORLD_NPCS,
      bosses: ['boss_cuu_vi', 'boss_kiem_ma', 'boss_van_hai', 'boss_huyet_ma'].map((bid) => {
        const d = WORLD_MOB_TYPES[bid];
        return { id: bid, name: d.name, level: d.level, color: d.color, tienNguyenDrop: d.tienNguyenDrop, x: d.spawnPos.x, y: d.spawnPos.y, alive: true, respawnSec: 0 };
      }),
      objective: null,
    };

    const pPct = worldToMapPct(snap.player.x, snap.player.y);
    const pDeg = Math.round(((snap.player.moveAngle || 0) * 180) / Math.PI);
    const objPct = snap.objective ? worldToMapPct(snap.objective.x, snap.objective.y) : null;

    // 5 Nhãn Địa Danh Thư Pháp đặt đúng vị trí trên tranh Bản Đồ Tiên Giới
    const REGION_LABELS = [
      { name: 'Thanh Vân Trấn', sub: 'Khu An Toàn • Trung Tâm', x: 50, y: 49, color: '#fde047' },
      { name: 'Trúc Lâm Kiếm Cốc', sub: 'Lv.20–40', x: 24, y: 19, color: '#34d399' },
      { name: 'Đào Hoa Lâm', sub: 'Lv.1–20', x: 76, y: 20, color: '#f9a8d4' },
      { name: 'Vân Hải Tiên Sơn', sub: 'Lv.40–65', x: 77, y: 78, color: '#7dd3fc' },
      { name: 'U Minh Huyết Cốc', sub: 'Lv.65–99', x: 23, y: 78, color: '#f87171' },
    ];

    return `
      <div class="ttw-modal-card worldmap-painted">
        <div class="ttw-m-head">
          <div>
            <h3>🗺️ BẢN ĐỒ TIÊN GIỚI — THANH VÂN ĐẠI LỤC (20KM²)</h3>
            <div class="ttw-npc-sub">Bấm vào bất kỳ điểm nào trên bản đồ để tự động chạy &amp; Khinh Công tới thẳng đó • Bấm Bia Xanh để Dịch Chuyển Tức Thì!</div>
          </div>
          <button type="button" class="ttw-m-close" data-close-modal="1">✕</button>
        </div>

        <div class="ttw-wm-split">
          <!-- CỘT TRÁI: TRANH BẢN ĐỒ TƯƠNG TÁC TRỰC TIẾP -->
          <div class="ttw-wm-canvas-wrap">
            <div id="ttw-wm-interactive-stage" class="ttw-wm-stage" title="Bấm bất kỳ vị trí nào để đặt cờ & tự chạy tới!">
              <img src="/images/tutien_world/env/world_map_tutien.jpg" class="ttw-wm-bg-img" alt="Bản Đồ Tiên Giới" draggable="false" />

              <!-- Đường nét đứt Tự Tìm Đường nối Nhân Vật tới Mục Tiêu Nhiệm Vụ -->
              ${
                objPct
                  ? `
                <svg class="ttw-wm-path-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <line x1="${pPct.x.toFixed(2)}" y1="${pPct.y.toFixed(2)}" x2="${objPct.x.toFixed(2)}" y2="${objPct.y.toFixed(2)}" class="ttw-wm-dash-line" />
                </svg>
                <div class="ttw-wm-pin objective" style="left:${objPct.x.toFixed(2)}%; top:${objPct.y.toFixed(2)}%;" title="Mục tiêu: ${snap.objective.label}">
                  <span class="ttw-wm-obj-pulse"></span>
                  <span class="ttw-wm-obj-core"></span>
                  <span class="ttw-wm-tip">${snap.objective.label}</span>
                </div>
              `
                  : ''
              }

              <!-- Nhãn tên 5 Vùng Địa Danh chữ cổ trang viền tối nổi bật -->
              ${REGION_LABELS.map(
                (rl) => `
                <div class="ttw-wm-region-lbl" style="left:${rl.x}%; top:${rl.y}%; --reg-col:${rl.color};">
                  <strong>${rl.name}</strong>
                  <small>${rl.sub}</small>
                </div>
              `
              ).join('')}

              <!-- 5 Bia Truyền Tống (Click để Dịch Chuyển Tức Thì hoặc Tự Chạy Mở Khóa) -->
              ${TELEPORT_STELES.map((st) => {
                const pos = worldToMapPct(st.x, st.y);
                const isOpen = unlocked.has(st.id);
                return `
                  <button type="button"
                    class="ttw-wm-pin stele ${isOpen ? 'unlocked' : 'locked'}"
                    style="left:${pos.x.toFixed(2)}%; top:${pos.y.toFixed(2)}%;"
                    ${isOpen ? `data-tp-x="${st.x}" data-tp-y="${st.y}" data-tp-name="${st.name}"` : `data-walk-x="${st.x}" data-walk-y="${st.y}" data-walk-name="${st.name}"`}
                    title="${st.name} — ${isOpen ? 'Bấm để Dịch Chuyển Tức Thì' : 'Chưa mở khóa (Bấm để tự chạy tới)'}">
                    ${WM_SVG_STELE}
                    <span class="ttw-wm-tip">${isOpen ? '🌀 ' : '🔒 '}${st.name}</span>
                  </button>
                `;
              }).join('')}

              <!-- 6 NPC tại Thanh Vân Trấn (Chấm vàng + Tooltip khi rê chuột) -->
              ${snap.npcs
                .map((npc) => {
                  const pos = worldToMapPct(npc.x, npc.y);
                  return `
                    <button type="button"
                      class="ttw-wm-pin npc"
                      style="left:${pos.x.toFixed(2)}%; top:${pos.y.toFixed(2)}%;"
                      data-walk-x="${npc.x}" data-walk-y="${npc.y}" data-walk-name="${npc.name}"
                      title="${npc.name}">
                      <span class="ttw-wm-npc-dot"></span>
                      <span class="ttw-wm-tip">${npc.name}</span>
                    </button>
                  `;
                })
                .join('')}

              <!-- 4 Đại Boss Dã Ngoại (Icon Đầu Lâu Đỏ-Vàng + Trạng Thái Xuất Hiện / Hồi Sinh) -->
              ${snap.bosses
                .map((b) => {
                  const pos = worldToMapPct(b.x, b.y);
                  const statusTxt = b.alive ? 'Đang Xuất Hiện' : `Hồi sinh sau ${b.respawnSec}s`;
                  return `
                    <button type="button"
                      class="ttw-wm-pin boss ${b.alive ? 'alive' : 'respawning'}"
                      style="left:${pos.x.toFixed(2)}%; top:${pos.y.toFixed(2)}%;"
                      data-walk-x="${b.x}" data-walk-y="${b.y}" data-walk-name="${b.name}"
                      title="${b.name} (${statusTxt})">
                      <span class="ttw-wm-boss-halo"></span>
                      ${WM_SVG_SKULL}
                      <span class="ttw-wm-tip"><b>${b.name} (Lv.${b.level})</b><br/>${statusTxt}</span>
                    </button>
                  `;
                })
                .join('')}

              <!-- Vị Trí Nhân Vật Chính -->
              <div class="ttw-wm-pin player" style="left:${pPct.x.toFixed(2)}%; top:${pPct.y.toFixed(2)}%;" title="Vị trí của bạn (${snap.player.x}, ${snap.player.y})">
                <span class="ttw-wm-player-arrow" style="transform:rotate(${pDeg}deg);"></span>
                <span class="ttw-wm-tip">Bạn (${snap.player.x}, ${snap.player.y})</span>
              </div>
            </div>
          </div>

          <!-- CỘT PHẢI: CHÚ GIẢI & DỊCH CHUYỂN NHANH + 4 ĐẠI BOSS -->
          <div class="ttw-wm-sidebar">
            <div class="ttw-wm-legend">
              <div class="ttw-wm-sec-title">CHÚ GIẢI BẢN ĐỒ</div>
              <div class="ttw-wm-legend-grid">
                <span><i class="lg-dot player"></i> Nhân Vật</span>
                <span><i class="lg-dot npc"></i> 6 NPC Trấn</span>
                <span><i class="lg-dot stele"></i> Bia Truyền Tống</span>
                <span><i class="lg-dot boss"></i> 4 Đại Boss</span>
                <span><i class="lg-dot obj"></i> Mục Tiêu NV</span>
              </div>
            </div>

            <div class="ttw-wm-side-block">
              <div class="ttw-wm-sec-title">BIA TRUYỀN TỐNG (DỊCH CHUYỂN NHANH)</div>
              <div class="ttw-wm-list">
                ${TELEPORT_STELES.map((st) => {
                  const isOpen = unlocked.has(st.id);
                  return `
                    <div class="ttw-wm-item">
                      <div>
                        <strong>${st.name}</strong>
                        <small>(${st.x}, ${st.y})</small>
                      </div>
                      ${
                        isOpen
                          ? `<button type="button" class="ttw-btn-jade sm" data-tp-x="${st.x}" data-tp-y="${st.y}" data-tp-name="${st.name}">Dịch Chuyển</button>`
                          : `<button type="button" class="ttw-btn-gold sm" data-walk-x="${st.x}" data-walk-y="${st.y}" data-walk-name="${st.name}">Tự Chạy</button>`
                      }
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div class="ttw-wm-side-block">
              <div class="ttw-wm-sec-title">4 ĐẠI BOSS DÃ NGOẠI</div>
              <div class="ttw-wm-list">
                ${snap.bosses
                  .map(
                    (b) => `
                  <div class="ttw-wm-item boss">
                    <div>
                      <strong>${b.name} <em class="ttw-wm-lv">Lv.${b.level}</em></strong>
                      <small class="${b.alive ? 'status-alive' : 'status-cd'}">${
                        b.alive ? '● Đang Xuất Hiện' : `⏳ Hồi sinh sau ${b.respawnSec}s`
                      } • +${b.tienNguyenDrop} TN</small>
                    </div>
                    <button type="button" class="ttw-btn-gold sm" data-walk-x="${b.x}" data-walk-y="${b.y}" data-walk-name="${b.name}">Săn Boss</button>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </div>

            <div class="ttw-wm-hint">
              💡 <b>Mẹo Võ Lâm:</b> Bấm thẳng vào bất kỳ vùng đất nào trên tranh bản đồ bên trái để đặt cờ và tự động Khinh Công tới đó!
            </div>
          </div>
        </div>
      </div>
    `;
  }

  bindModalEvents(host) {
    host.addEventListener(
      'click',
      (e) => {
        if (e.target === host) this.closeModal();
      },
      { once: true }
    );
    host.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', () => this.closeModal()));

    // Trả / nhận nhiệm vụ NPC
    host.querySelectorAll('[data-claim-quest]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.busy) return;
        this.busy = true;
        const res = await authClient.triggerTuTienWorldQuest({
          npcId: btn.dataset.npcId,
          questId: btn.dataset.claimQuest,
        });
        this.busy = false;
        if (res?.ok) {
          this.applyBundle(res);
          audioManager.play('win');
          this.showToast(res.message || '🎁 Hoàn thành nhiệm vụ!');
        } else {
          this.showToast(res?.error || 'Chưa hoàn thành nhiệm vụ.', true);
        }
      });
    });

    // Tự tìm đường nhiệm vụ từ khung NPC
    host.querySelectorAll('[data-go-quest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.dataset.goQuest;
        const all = [this.bundle?.mainQuest, ...(this.bundle?.dailyQuests || [])].filter(Boolean);
        const q = all.find((x) => x.id === qid);
        this.closeModal();
        if (q) this.worldEngine?.startAutoQuest(q);
      });
    });

    // Đổi đan dược tại Tiên Dược Sư
    host.querySelectorAll('[data-buy-elixir]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.busy) return;
        this.busy = true;
        const res = await authClient.actionTuTienElixir({ elixirId: btn.dataset.buyElixir, action: 'buy' });
        this.busy = false;
        if (res?.ok) {
          this.applyBundle(res);
          audioManager.play('click');
          this.showToast(res.message || '🧪 Đổi đan dược thành công!');
        } else {
          this.showToast(res?.error || 'Không đủ Tiên Nguyên.', true);
        }
      });
    });

    // Đột phá Cảnh Giới (Thiên Lôi giáng trực tiếp trên bản đồ!)
    host.querySelector('#ttw-btn-do-breakthrough')?.addEventListener('click', async () => {
      if (this.busy) return;
      this.busy = true;
      const res = await authClient.breakthroughTuTienRealm();
      this.busy = false;
      if (res?.ok) {
        this.applyBundle(res);
        audioManager.play('win');
        this.worldEngine?.triggerBreakthroughLightning(res.newTitle);
        this.showToast(res.message || '⚡ Đột phá thành công!');
      } else {
        this.showToast(res?.error || 'Không đủ Tiên Nguyên để đột phá.', true);
      }
    });

    // Dịch chuyển Bia Truyền Tống
    host.querySelectorAll('[data-tp-x]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const x = Number(btn.dataset.tpX);
        const y = Number(btn.dataset.tpY);
        const name = btn.dataset.tpName;
        this.closeModal();
        this.worldEngine?.teleportTo(x, y, name);
        audioManager.play('event');
      });
    });

    // Tự chạy tới Bia chưa mở khóa, NPC hoặc Đại Boss Dã Ngoại
    host.querySelectorAll('[data-walk-x]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const x = Number(btn.dataset.walkX);
        const y = Number(btn.dataset.walkY);
        const name = btn.dataset.walkName;
        this.closeModal();
        this.worldEngine?.startAutoMoveTo(x, y, name);
        audioManager.play('click');
      });
    });

    // Click vào BẤT KỲ ĐIỂM NÀO trên mặt tranh Bản Đồ Lớn -> đặt cờ, đóng bản đồ & tự chạy/Khinh Công tới thẳng đó!
    const mapStage = host.querySelector('#ttw-wm-interactive-stage');
    if (mapStage) {
      mapStage.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const rect = mapStage.getBoundingClientRect();
        const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
        const wx = Math.round((u - 0.5) * CORE_WORLD_RADIUS * 2);
        const wy = Math.round((v - 0.5) * CORE_WORLD_RADIUS * 2);
        this.closeModal();
        this.worldEngine?.startAutoMoveTo(wx, wy, `(${wx}, ${wy})`);
        audioManager.play('click');
      });
    }
  }
}
