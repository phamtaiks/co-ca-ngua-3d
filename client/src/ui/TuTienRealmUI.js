import { BOSS_CLASSES } from '../../../shared/bossClasses.js';
import {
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
          <div class="ttw-gate-ic">⚔️</div>
          <h2>TU TIÊN GIỚI — THẾ GIỚI MỞ 20KM²</h2>
          <p>Đăng nhập để phiêu du Thanh Vân Trấn, làm chuỗi nhiệm vụ Võ Lâm, nhảy Khinh Công, săn Boss Dã Ngoại và Đột Phá Độ Kiếp!</p>
          <button type="button" id="ttw-btn-login" class="ttw-btn-jade">🔐 Đăng Nhập Ngay</button>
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

        <!-- 1. GÓC TRÁI TRÊN: PORTRAIT + CẢNH GIỚI + HP / MP / TIÊN NGUYÊN -->
        <div class="ttw-top-left-hud">
          <div class="ttw-char-frame">
            <div class="ttw-avatar-hex">
              <img src="/images/tutien_world/heroes/iso_${cls.id}.png" alt="${cls.name}" />
              <span class="ttw-lv-pill">Lv.${b?.bossRpg?.profile?.level || 1}</span>
            </div>
            <div class="ttw-bars-col">
              <div id="ttw-realm-banner" class="ttw-realm-banner" style="color:${cult.color};">${cult.fullTitle}</div>
              <div class="ttw-bar-row hp">
                <span class="ttw-bar-lbl">HP</span>
                <div class="ttw-bar-track"><div id="ttw-hp-fill" class="ttw-bar-fill" style="width:100%"></div></div>
                <span id="ttw-hp-val" class="ttw-bar-num">--</span>
              </div>
              <div class="ttw-bar-row mp">
                <span class="ttw-bar-lbl">MP</span>
                <div class="ttw-bar-track"><div id="ttw-mp-fill" class="ttw-bar-fill" style="width:100%"></div></div>
                <span id="ttw-mp-val" class="ttw-bar-num">--</span>
              </div>
              <div class="ttw-bar-row tn">
                <span class="ttw-bar-lbl">Tiên Nguyên</span>
                <div class="ttw-bar-track"><div id="ttw-tn-fill" class="ttw-bar-fill" style="width:50%"></div></div>
                <span id="ttw-tn-val" class="ttw-bar-num">${fmtNum(world.tienNguyen)} / ${fmtNum(cult.nextCost || 500)}</span>
              </div>
            </div>
          </div>

          <div class="ttw-quick-pills">
            <button type="button" id="ttw-btn-cultivation" class="ttw-mini-pill gold">⚡ Tu Luyện / Đột Phá</button>
            <button type="button" id="ttw-btn-open-map" class="ttw-mini-pill jade">🗺️ Bản Đồ (M)</button>
            ${
              isDevMode()
                ? `<button type="button" id="ttw-btn-dev-grant" class="ttw-mini-pill dev">⚡ +1000 Tiên Nguyên</button>`
                : ''
            }
          </div>
        </div>

        <!-- 2. BẢNG NHIỆM VỤ GIẤY CỔ TRANG BÊN TRÁI (CLICK TỰ TÌM ĐƯỜNG!) -->
        <aside class="ttw-quest-scroll">
          <div class="ttw-qs-header">📜 NHIỆM VỤ <small>(Bấm để tự chạy)</small></div>
          <div id="ttw-quest-list" class="ttw-qs-list"></div>
          <div id="ttw-caps-foot" class="ttw-qs-caps"></div>
        </aside>

        <!-- 3. GÓC PHẢI TRÊN: MINI-MAP TRÒN + TỌA ĐỘ (X, Y) + TÊN VÙNG -->
        <div class="ttw-top-right-map">
          <div class="ttw-region-plaque">
            <div id="ttw-region-name" class="ttw-region-name">Thanh Vân Trấn</div>
            <div id="ttw-coords" class="ttw-coords">(0, 110)</div>
          </div>
          <div class="ttw-minimap-ring">
            <span class="ttw-compass n">N</span>
            <span class="ttw-compass s">S</span>
            <span class="ttw-compass e">E</span>
            <span class="ttw-compass w">W</span>
            <canvas id="ttw-minimap-canvas" width="144" height="144"></canvas>
            <button type="button" id="ttw-mm-map-btn" class="ttw-mm-rim-btn b1" title="Bản Đồ Lớn (M)">🗺️</button>
            <button type="button" id="ttw-mm-town-btn" class="ttw-mm-rim-btn b2" title="Hồi Thành Thanh Vân Trấn">🏠</button>
            <button type="button" id="ttw-mm-cult-btn" class="ttw-mm-rim-btn b3" title="Tu Luyện Cảnh Giới">⚡</button>
          </div>
        </div>

        <!-- GỢI Ý TƯƠNG TÁC NPC [F] -->
        <button type="button" id="ttw-npc-prompt" class="ttw-npc-prompt hidden">
          💬 [F] Trò chuyện với <strong id="ttw-npc-prompt-name">NPC</strong>
        </button>

        <!-- JOYSTICK ẢO CHO MOBILE (GÓC DƯỚI TRÁI) -->
        <div id="ttw-joystick-zone" class="ttw-joystick-zone" aria-label="Di chuyển">
          <div class="ttw-joy-base">
            <div id="ttw-joy-knob" class="ttw-joy-knob"></div>
          </div>
        </div>

        <!-- 4. THANH KỸ NĂNG CỔ TRANG PHÍA DƯỚI (ĐAN DƯỢC + 4 SKILL PNG + KHINH CÔNG + AUTO + NGỰ KIẾM) -->
        <div class="ttw-bottom-bar">
          <div class="ttw-potions-col">
            <button type="button" class="ttw-pot-btn hp" data-use-elixir="hp_pill" title="Dùng Hồi Huyết Đan (+45% HP)">
              <span>🔴</span><em id="ttw-pot-hp">${world.elixirs?.hp_pill ?? 0}</em>
            </button>
            <button type="button" class="ttw-pot-btn mp" data-use-elixir="mp_pill" title="Dùng Tụ Linh Đan (+60% MP & +35 Nộ)">
              <span>🔵</span><em id="ttw-pot-mp">${world.elixirs?.mp_pill ?? 0}</em>
            </button>
            <button type="button" class="ttw-pot-btn sp" data-use-elixir="speed_pill" title="Dùng Thần Hành Đan (+40% Tốc 60s)">
              <span>💨</span><em id="ttw-pot-sp">${world.elixirs?.speed_pill ?? 0}</em>
            </button>
          </div>

          <div class="ttw-skills-deck">
            <button type="button" class="ttw-skill-orb" data-ttw-atk="skill1" title="${cls.skills.skill1.name} (Phím Q)">
              <img src="${cls.skills.skill1.iconImage}" alt="${cls.skills.skill1.name}" />
              <span class="ttw-sk-key">Q</span>
              <span class="ttw-sk-cd" id="ttw-cd-skill1"></span>
            </button>
            <button type="button" class="ttw-skill-orb ulti" data-ttw-atk="ulti" title="${cls.skills.ulti.name} (Phím R • 100 Nộ)">
              <img src="${cls.skills.ulti.iconImage}" alt="${cls.skills.ulti.name}" />
              <span class="ttw-sk-key">R</span>
              <span class="ttw-sk-rage" id="ttw-rage-pill">30%</span>
              <span class="ttw-sk-cd" id="ttw-cd-ulti"></span>
            </button>
            <button type="button" class="ttw-basic-orb" data-ttw-atk="basic" title="${cls.skills.basic.name} (Phím J)">
              <img src="${cls.skills.basic.iconImage}" alt="${cls.skills.basic.name}" />
              <span class="ttw-sk-key">J</span>
            </button>
          </div>

          <div class="ttw-utility-orbs">
            <button type="button" id="ttw-btn-khinhcong" class="ttw-util-orb kc" title="Nhảy Khinh Công (Space)">
              <span>🪽</span><small>KHINH CÔNG</small>
              <span class="ttw-sk-cd" id="ttw-cd-kc"></span>
            </button>
            <button type="button" id="ttw-btn-auto" class="ttw-util-orb auto" title="Bật/Tắt Tự Động Đánh Quái">
              <span>⚔️</span><small>AUTO</small>
            </button>
            <button type="button" id="ttw-btn-fly" class="ttw-util-orb fly" title="Bật/Tắt Ngự Kiếm Phi Hành (+35% tốc)">
              <span>✨</span><small>NGỰ KIẾM</small>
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
    this.mountEl.querySelector('#ttw-mm-cult-btn')?.addEventListener('click', () => this.openCultivationModal());
    this.mountEl.querySelector('#ttw-btn-open-map')?.addEventListener('click', () => this.openWorldMapModal());
    this.mountEl.querySelector('#ttw-mm-map-btn')?.addEventListener('click', () => this.openWorldMapModal());
    this.mountEl.querySelector('#ttw-mm-town-btn')?.addEventListener('click', () => {
      this.worldEngine?.teleportTo(0, 110, 'Thanh Vân Trấn');
      audioManager.play('event');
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

    this.mountEl.querySelectorAll('[data-use-elixir]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (this.busy) return;
        const elixirId = btn.dataset.useElixir;
        this.busy = true;
        const res = await authClient.actionTuTienElixir({ elixirId, action: 'use' });
        this.busy = false;
        if (res?.ok) {
          this.applyBundle(res);
          this.worldEngine?.applyElixirEffect(elixirId);
          audioManager.play('event');
        } else {
          this.showToast(res?.error || 'Đã hết đan dược! Hãy gặp Tiên Dược Sư.', true);
        }
      });
    });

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
    if (hpPot) hpPot.textContent = String(elx.hp_pill ?? 0);
    if (mpPot) mpPot.textContent = String(elx.mp_pill ?? 0);
    if (spPot) spPot.textContent = String(elx.speed_pill ?? 0);

    // Bảng Nhiệm Vụ Cổ Trang bên trái (click để Tự Tìm Đường!)
    const qListEl = this.mountEl.querySelector('#ttw-quest-list');
    if (qListEl) {
      const items = [];
      if (mainQuest) items.push({ ...mainQuest, isMain: true });
      for (const dq of dailyQuests || []) {
        if (!dq.claimed) items.push({ ...dq, isMain: false });
      }
      qListEl.innerHTML =
        items.length === 0
          ? `<div class="ttw-qs-done-all">✨ Đã hoàn thành toàn bộ nhiệm vụ hôm nay!</div>`
          : items
              .map(
                (q) => `
              <button type="button" class="ttw-qs-item ${q.readyToClaim ? 'ready' : ''}" data-auto-quest="${q.id}">
                <div class="ttw-qs-tag ${q.isMain ? 'main' : q.category === 'Săn Boss' ? 'boss' : 'daily'}">
                  • [${q.category}] ${q.readyToClaim ? '✅ TRẢ NGAY' : `+${q.rewardTienNguyen} Tiên Nguyên`}
                </div>
                <div class="ttw-qs-title">${q.title} ${q.targetCount > 1 ? `(${q.progress}/${q.targetCount})` : ''}</div>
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

    return `
      <div class="ttw-modal-card npc">
        <div class="ttw-m-head">
          <div class="ttw-npc-head-l">
            <span class="ttw-npc-ic">${npc.icon}</span>
            <div>
              <h3>${npc.name}</h3>
              <div class="ttw-npc-sub">${npc.title}</div>
            </div>
          </div>
          <button type="button" class="ttw-m-close" data-close-modal="1">✕</button>
        </div>

        <div class="ttw-npc-speech">“${npc.greeting}”</div>

        <div class="ttw-npc-actions">
          ${
            isMainHere
              ? `
            <div class="ttw-q-card">
              <div>
                <div class="ttw-q-kicker">[CHÍNH TUYẾN] ${mainQuest.title}</div>
                <p>${mainQuest.desc}</p>
                <small>Tiến độ: ${mainQuest.progress}/${mainQuest.targetCount} • Thưởng: +${mainQuest.rewardTienNguyen} Tiên Nguyên</small>
              </div>
              ${
                mainQuest.readyToClaim || mainQuest.objectiveType === 'talk'
                  ? `<button type="button" class="ttw-btn-gold" data-claim-quest="${mainQuest.id}" data-npc-id="${npc.id}">🎁 Hoàn Thành &amp; Nhận Thưởng</button>`
                  : `<button type="button" class="ttw-btn-jade" data-go-quest="${mainQuest.id}">🧭 Tự Tìm Đường</button>`
              }
            </div>
          `
              : ''
          }

          ${myDaily
            .map(
              (dq) => `
            <div class="ttw-q-card ${dq.claimed ? 'done' : ''}">
              <div>
                <div class="ttw-q-kicker">[${dq.category.toUpperCase()}] ${dq.title}</div>
                <p>${dq.desc}</p>
                <small>Tiến độ: ${dq.progress}/${dq.targetCount} • Thưởng: +${dq.rewardTienNguyen} Tiên Nguyên</small>
              </div>
              ${
                dq.claimed
                  ? `<span class="ttw-done-tag">✅ ĐÃ NHẬN</span>`
                  : dq.readyToClaim
                  ? `<button type="button" class="ttw-btn-gold" data-claim-quest="${dq.id}" data-npc-id="${npc.id}">🎁 Trả Nhiệm Vụ</button>`
                  : `<button type="button" class="ttw-btn-jade" data-go-quest="${dq.id}">🧭 Đi Làm Ngay</button>`
              }
            </div>
          `
            )
            .join('')}

          ${
            npc.id === 'tien_duoc'
              ? `
            <div class="ttw-elixir-grid">
              ${ELIXIR_SHOP_ITEMS.map(
                (el) => `
                <div class="ttw-elx-card">
                  <div class="ttw-elx-top"><span>${el.icon}</span><strong>${el.name}</strong></div>
                  <p>${el.desc}</p>
                  <button type="button" class="ttw-btn-jade sm" data-buy-elixir="${el.id}">
                    Đổi (${el.costTienNguyen} Tiên Nguyên)
                  </button>
                </div>
              `
              ).join('')}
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
      <div class="ttw-modal-card cult">
        <div class="ttw-m-head">
          <div>
            <h3>⚡ TU LUYỆN CẢNH GIỚI &amp; ĐỘ THIÊN KIẾP</h3>
            <div class="ttw-npc-sub">Chỉ số Cảnh Giới cộng vĩnh viễn cho CẢ Sử Thi Giới &amp; Tu Tiên Giới!</div>
          </div>
          <button type="button" class="ttw-m-close" data-close-modal="1">✕</button>
        </div>

        <div class="ttw-cult-hero-box">
          <div class="ttw-cult-badge" style="color:${cult.color}; border-color:${cult.color};">${cult.fullTitle}</div>
          <div class="ttw-cult-bonuses">
            <span>⚔️ +${fmtNum(cult.bonuses.atk)} Công</span>
            <span>❤️ +${fmtNum(cult.bonuses.hp)} Sinh Lực</span>
            <span>🛡️ +${fmtNum(cult.bonuses.def)} Thủ</span>
            <span>🐉 +${cult.bonuses.bossDmgPct}% ST Boss</span>
          </div>
          <div class="ttw-outer-seal-pill ${b.outerSealReady ? 'ok' : ''}">
            ${
              b.outerSealReady
                ? '✨ ẤN KÝ TU TIÊN ĐÃ SÁNG XANH TRÊN CÁNH CỔNG NGOẠI GIỚI!'
                : `🔒 Tích đủ ${fmtNum(b.outerReqTienNguyen || 500)} Tiên Nguyên hoặc đạt Hóa Thần Kỳ để mở Ấn Ký Ngoại Giới.`
            }
          </div>
        </div>

        <div class="ttw-realms-ladder">
          ${CULTIVATION_REALMS.map((r) => {
            const passed = r.index < cult.realmIndex;
            const current = r.index === cult.realmIndex;
            return `
              <div class="ttw-realm-step ${passed ? 'passed' : current ? 'current' : ''}" style="--rc:${r.color};">
                <strong>${r.name}</strong>
                <span>${passed ? '✅ Tầng 9/9' : current ? `🔥 Tầng ${cult.realmStage}/9` : '🔒 Chưa đạt'}</span>
              </div>
            `;
          }).join('')}
        </div>

        <div class="ttw-cult-action-bar">
          <div class="ttw-cult-cost">
            Tiên Nguyên hiện có: <strong>${fmtNum(tn)}</strong>
            ${!cult.isMax ? ` &nbsp;|&nbsp; Đột phá <b>${cult.nextTitle}</b> cần: <strong>${fmtNum(cult.nextCost)}</strong>` : ''}
          </div>
          <button type="button" id="ttw-btn-do-breakthrough" class="ttw-btn-gold big" ${!canBreak || this.busy ? 'disabled' : ''}>
            ${
              cult.isMax
                ? '👑 ĐÃ ĐẠT ĐỈNH PHONG ĐỘ KIẾP'
                : cult.isMajorBreakthrough
                ? `⚡ ĐỘ THIÊN KIẾP LÊN ${cult.nextTitle.toUpperCase()} (${fmtNum(cult.nextCost)} Tiên Nguyên)`
                : `⚡ ĐỘT PHÁ TẦNG KẾ TIẾP (${fmtNum(cult.nextCost)} Tiên Nguyên)`
            }
          </button>
        </div>
      </div>
    `;
  }

  buildWorldMapModalHtml() {
    const unlocked = new Set(this.bundle?.world?.unlockedSteles || ['stele_town']);
    return `
      <div class="ttw-modal-card worldmap">
        <div class="ttw-m-head">
          <div>
            <h3>🗺️ BẢN ĐỒ ĐẠI LỤC TU TIÊN 20KM² — BIA TRUYỀN TỐNG</h3>
            <div class="ttw-npc-sub">Dịch chuyển tức thì tới các Bia Truyền Tống đã mở khóa hoặc xem vị trí 2 Đại Boss Dã Ngoại.</div>
          </div>
          <button type="button" class="ttw-m-close" data-close-modal="1">✕</button>
        </div>

        <div class="ttw-map-regions-grid">
          ${WORLD_REGION_LIST.map(
            (r) => `
            <div class="ttw-reg-card" style="border-color:${r.accent}66;">
              <strong style="color:${r.accent};">${r.name}</strong>
              <span>${r.subtitle}</span>
              <small>Cấp độ: ${r.levelRange}</small>
            </div>
          `
          ).join('')}
        </div>

        <div class="ttw-stele-list">
          <h4>🌀 5 BIA TRUYỀN TỐNG &amp; 4 ĐẠI BOSS DÃ NGOẠI</h4>
          ${TELEPORT_STELES.map((st) => {
            const isOpen = unlocked.has(st.id);
            return `
              <div class="ttw-stele-row">
                <div>
                  <strong>${isOpen ? '🌀' : '🔒'} ${st.name}</strong>
                  <small>Tọa độ (${st.x}, ${st.y})</small>
                </div>
                ${
                  isOpen
                    ? `<button type="button" class="ttw-btn-jade sm" data-tp-x="${st.x}" data-tp-y="${st.y}" data-tp-name="${st.name}">Dịch Chuyển</button>`
                    : `<button type="button" class="ttw-btn-gold sm" data-walk-x="${st.x}" data-walk-y="${st.y}" data-walk-name="${st.name}">🧭 Tự Chạy Mở Khóa</button>`
                }
              </div>
            `;
          }).join('')}

          ${['boss_cuu_vi', 'boss_kiem_ma', 'boss_van_hai', 'boss_huyet_ma']
            .map((bid) => {
              const b = WORLD_MOB_TYPES[bid];
              return `
                <div class="ttw-stele-row boss">
                  <div>
                    <strong>👑 ${b.name} (Lv.${b.level})</strong>
                    <small>Tọa độ (${b.spawnPos.x}, ${b.spawnPos.y}) • Thưởng +${b.tienNguyenDrop} Tiên Nguyên</small>
                  </div>
                  <button type="button" class="ttw-btn-gold sm" data-walk-x="${b.spawnPos.x}" data-walk-y="${b.spawnPos.y}" data-walk-name="${b.name}">⚔️ Tự Chạy Săn Boss</button>
                </div>
              `;
            })
            .join('')}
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
      btn.addEventListener('click', () => {
        const x = Number(btn.dataset.tpX);
        const y = Number(btn.dataset.tpY);
        const name = btn.dataset.tpName;
        this.closeModal();
        this.worldEngine?.teleportTo(x, y, name);
        audioManager.play('event');
      });
    });

    // Tự chạy tới Bia chưa mở khóa hoặc Đại Boss Dã Ngoại
    host.querySelectorAll('[data-walk-x]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const x = Number(btn.dataset.walkX);
        const y = Number(btn.dataset.walkY);
        const name = btn.dataset.walkName;
        this.closeModal();
        this.worldEngine?.startAutoQuest({
          title: name,
          targetPos: { x, y },
          objectiveType: 'kill',
          readyToClaim: false,
        });
      });
    });
  }
}
