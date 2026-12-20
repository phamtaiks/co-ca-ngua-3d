/**
 * SuThiArena25D.js — Sân Khấu Đánh World Boss 2.5D Phong Cách Game H5 Thẻ Tướng (60 FPS Canvas 2D)
 * - Nền chiến trường núi lửa /images/suthi_boss_bg.jpg + 55 tàn lửa bay lên + sương khói đỏ + ánh dung nham.
 * - Boss Rồng Ma Vương (/images/suthi_boss_dragon.png) giả lập Spine: thở nhịp sin, giật lùi + chớp trắng/đỏ
 *   120ms khi trúng đòn, gầm rung màn hình khi thả Thiên Thạch, vỡ giáp phát tia sét vàng.
 * - Đội hình 2.5D bên trái (chiến binh chính của bạn + đồng đội online / hộ vệ Tứ Giới sử dụng trọn bộ 5 sprite
 *   PNG tách nền sắc nét): nhún đà -> lướt vệt bóng mờ -> chém kiếm khí / bắn tên sét / đấm lửa -> lùi về.
 * - Mưa số sát thương (thường / Bạo Kích / Vỡ Giáp), đếm Combo, hiệu ứng Né Hoàn Hảo & mưa Thiên Thạch Tuyệt Kỹ.
 */

const SPRITE_PATHS = {
  bg: '/images/suthi_boss_bg.jpg',
  boss: '/images/suthi_boss_dragon.png',
  cavalry: '/images/suthi_hero_knight.png',
  catapult: '/images/suthi_hero_brawler.png',
  pyro_archer: '/images/suthi_hero_archer.png',
  assassin: '/images/suthi_hero_assassin.png',
  mage: '/images/suthi_hero_mage.png',
};

const SKILL_CALLIGRAPHY = {
  cavalry: {
    title: 'LIỆT HỎA PHÁ TRẬN',
    subtitle: 'XUNG PHONG THIẾT GIÁP • PHÁ GIÁP CỰC ĐẠI',
    accent: '#f59e0b',
    glow: '#ef4444',
    sprite: '/images/suthi_hero_knight.png',
  },
  catapult: {
    title: 'THIÊN THẠCH PHẦN THIÊN',
    subtitle: 'CUỒNG QUYỀN DUNG NHAM • OANH TẠC HỦY DIỆT',
    accent: '#fb923c',
    glow: '#dc2626',
    sprite: '/images/suthi_hero_brawler.png',
  },
  pyro_archer: {
    title: 'LÔI HỎA VẠN TIỄN',
    subtitle: 'HIỆU LỆNH TOÀN ĐỘI • +20% SÁT THƯƠNG',
    accent: '#38bdf8',
    glow: '#f97316',
    sprite: '/images/suthi_hero_archer.png',
  },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function fmtNum(n) {
  return Math.floor(Number(n) || 0).toLocaleString('vi-VN');
}

export class SuThiArena25D {
  constructor(hostEl, options = {}) {
    this.hostEl = hostEl;
    this.myPlayerId = options.myPlayerId || null;
    this.myDisplayName = options.myDisplayName || 'Chiến Binh';
    this.localClassId = options.initialClassId || 'cavalry';

    this.onRequestAction = options.onRequestAction || null;
    this.onDash = options.onDash || null;
    this.onPerfectDodge = options.onPerfectDodge || null;
    this.onAoeHit = options.onAoeHit || null;
    this.onUltimateCutIn = options.onUltimateCutIn || null;
    this.onComboChange = options.onComboChange || null;
    this.onRangeHint = options.onRangeHint || null;

    // Trạng thái Boss & Chiến đấu
    this.bossFlags = { status: 'active', isBroken: false, isServerBuffed: false };
    this.bossState = {
      hitFlash: 0, // 0..1 (120ms)
      recoilX: 0,
      roarTimer: 0,
      defeatedAlpha: 1,
      isDefeated: false,
      scalePulse: 0,
    };

    // Phòng thủ / Né đòn / Choáng / Auto
    this.dashCooldownLeft = 0;
    this.dodgeActiveTimer = 0; // Thời gian khung bất tử khi bấm Lộn Né (0.65s)
    this.stunTimeLeft = 0;
    this.autoAttackEnabled = false;
    this.autoAttackTick = 0;

    // Boss AoE (Thiên thạch / Nộ Hỏa)
    this.activeAoe = null; // { id, name, telegraphMs, elapsedMs, resolved, dodged, meteors }

    // Combo
    this.comboCount = 0;
    this.comboResetTimer = 0;

    // Rung màn hình & Chớp sáng toàn cảnh
    this.shakeTime = 0;
    this.shakeDuration = 0.25;
    this.shakePower = 0;
    this.screenFlashAlpha = 0;
    this.screenFlashColor = '#fde047';

    // Đội hình 2.5D bên trái (bạn + đồng đội online / hộ vệ)
    this.remotePlayers = [];
    this.squad = [];

    // VFX pools
    this.embers = [];
    this.mistBands = [];
    this.slashArcs = [];
    this.projectiles = [];
    this.explosions = [];
    this.afterimages = [];
    this.floatingNumbers = [];
    this.scheduledHits = [];

    // Canvas & Tài nguyên ảnh
    this.canvas = null;
    this.ctx = null;
    this.tintCanvas = document.createElement('canvas');
    this.tintCtx = this.tintCanvas.getContext('2d');
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.images = {};
    this.disposed = false;
    this.rafId = null;
    this.lastTimeMs = 0;
    this.elapsed = 0;

    this.loadSprites();
    this.initCanvas();
    this.initAtmosphere();
    this.rebuildSquad();
    this.bindInputs();

    this.lastTimeMs = performance.now();
    this.loop(this.lastTimeMs);
  }

  loadSprites() {
    for (const [key, src] of Object.entries(SPRITE_PATHS)) {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      this.images[key] = img;
    }
  }

  initCanvas() {
    if (!this.hostEl) return;
    this.hostEl.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.className = 'st-25d-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.hostEl.appendChild(canvas);

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();

    this.onResizeBound = () => this.resize();
    window.addEventListener('resize', this.onResizeBound);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.hostEl);
    }
  }

  resize() {
    if (!this.canvas || !this.hostEl) return;
    const rect = this.hostEl.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(260, Math.floor(rect.height || window.innerHeight - 56));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
  }

  initAtmosphere() {
    // 54 hạt tàn lửa cam/vàng bay ngược từ dưới lên
    this.embers = [];
    for (let i = 0; i < 54; i++) {
      this.embers.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.032,
        vy: -(0.065 + Math.random() * 0.14),
        size: 1.6 + Math.random() * 3.6,
        alpha: 0.45 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        hue: Math.random() < 0.35 ? '#fef08a' : Math.random() < 0.7 ? '#fb923c' : '#ef4444',
      });
    }

    // 5 dải sương khói đỏ trôi ngang phía sau Boss
    this.mistBands = [];
    for (let i = 0; i < 5; i++) {
      this.mistBands.push({
        x: i * 0.28,
        y: 0.34 + (i % 3) * 0.11,
        radius: 0.22 + (i % 3) * 0.08,
        speed: 0.014 + i * 0.005,
        alpha: 0.1 + (i % 2) * 0.05,
      });
    }
  }

  bindInputs() {
    this.onKeyDownBound = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        this.triggerDash();
      } else if (e.code === 'KeyJ') {
        e.preventDefault();
        this.triggerAttack();
      } else if (e.code === 'KeyK') {
        e.preventDefault();
        this.triggerSkill();
      }
    };
    window.addEventListener('keydown', this.onKeyDownBound);

    this.onCanvasClickBound = (e) => {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      // Click vào khu vực Boss (nửa phải) -> Tấn công ngay!
      if (nx >= 0.42) {
        this.triggerAttack();
      }
    };
    this.canvas?.addEventListener('pointerdown', this.onCanvasClickBound);
  }

  // ===== PUBLIC API (TƯƠNG THÍCH 100% VỚI SuThiRealmUI & SOCKET.IO) =====
  setLocalClass(classId) {
    if (!classId) return;
    this.localClassId = classId;
    this.rebuildSquad();
  }

  setAutoAttack(enabled) {
    this.autoAttackEnabled = Boolean(enabled);
    this.autoAttackTick = 0;
  }

  setBossFlags({ status, isBroken, isServerBuffed } = {}) {
    if (status) this.bossFlags.status = status;
    if (typeof isBroken === 'boolean') this.bossFlags.isBroken = isBroken;
    if (typeof isServerBuffed === 'boolean') this.bossFlags.isServerBuffed = isServerBuffed;

    if (status === 'active' && this.bossState.isDefeated) {
      this.bossState.isDefeated = false;
      this.bossState.defeatedAlpha = 1;
    }
  }

  syncPlayersList(players = []) {
    if (!Array.isArray(players)) return;
    this.remotePlayers = players.filter((p) => p && p.playerId !== this.myPlayerId).slice(0, 4);
    this.rebuildSquad();
  }

  applyRemotePlayerSync(_pkt) {
    // 2.5D H5 dàn đội hình tự động theo hàng chiến đấu; không cần tọa độ 3D tự do
  }

  setJoystickVector(_x, _y) {
    // Không cần joystick trong chế độ 2.5D H5
  }

  getDashState() {
    return {
      cooldownLeft: Math.max(0, this.dashCooldownLeft),
      stunTimeLeft: Math.max(0, this.stunTimeLeft),
      aoeActive: Boolean(this.activeAoe && !this.activeAoe.resolved),
    };
  }

  rebuildSquad() {
    // Vị trí đội hình 2.5D bên trái (tọa độ chuẩn hóa theo W/H)
    // Slot 0: Nhân vật chính của bạn (tiền tuyến nổi bật nhất)
    // Slot 1..3: Đồng đội online trong phòng (nếu chưa có ai online thì hiện 3 Hộ Vệ Tứ Giới để đội hình H5 luôn hoành tráng!)
    const prevById = new Map(this.squad.map((u) => [u.id, u]));

    const formationSlots = [
      { nx: 0.31, ny: 0.76, scale: 1.08 }, // Tiền tuyến trung tâm (BẠN)
      { nx: 0.19, ny: 0.67, scale: 0.88 }, // Cánh trên (Đồng đội 1 / Sát Thủ)
      { nx: 0.16, ny: 0.81, scale: 0.92 }, // Hậu tuyến dưới (Đồng đội 2 / Kiếm Tiên)
      { nx: 0.25, ny: 0.61, scale: 0.82 }, // Cánh xa trên (Đồng đội 3 / Binh chủng phụ)
    ];

    const fallbackCompanions = [
      { id: 'npc_assassin', name: 'Ảnh Hồn', spriteKey: 'assassin', classId: 'cavalry', isCompanion: true },
      { id: 'npc_mage', name: 'Kiếm Tiên', spriteKey: 'mage', classId: 'pyro_archer', isCompanion: true },
      {
        id: 'npc_alt',
        name: this.localClassId === 'pyro_archer' ? 'Hỏa Quyền' : 'Lôi Cung',
        spriteKey: this.localClassId === 'pyro_archer' ? 'catapult' : 'pyro_archer',
        classId: this.localClassId === 'pyro_archer' ? 'catapult' : 'pyro_archer',
        isCompanion: true,
      },
    ];

    const newSquad = [];

    // 1. Nhân vật chính của bạn
    const myPrev = prevById.get('local_me');
    newSquad.push({
      id: 'local_me',
      playerId: this.myPlayerId,
      name: this.myDisplayName || 'Bạn',
      isLocal: true,
      isCompanion: false,
      classId: this.localClassId,
      spriteKey: SPRITE_PATHS[this.localClassId] ? this.localClassId : 'cavalry',
      slot: formationSlots[0],
      phase: myPrev?.phase ?? 0,
      anim: myPrev?.anim || null, // { type: 'dash_slash'|'shoot'|'brawl'|'ult'|'dodge', elapsed, duration, ... }
      dodgeOffset: myPrev?.dodgeOffset || 0,
    });

    // 2. Đồng đội Online (tối đa 3 người) + lấp đủ đội hình 4 tướng H5 bằng Hộ Vệ
    const extraSprites = ['assassin', 'mage', 'catapult', 'pyro_archer', 'cavalry'];
    for (let i = 0; i < 3; i++) {
      const rp = this.remotePlayers[i];
      const slot = formationSlots[i + 1];
      if (rp) {
        const uid = `remote_${rp.playerId}`;
        const prev = prevById.get(uid);
        const spKey =
          i === 0 && rp.classId === this.localClassId
            ? 'assassin'
            : SPRITE_PATHS[rp.classId]
            ? rp.classId
            : extraSprites[i % extraSprites.length];
        newSquad.push({
          id: uid,
          playerId: rp.playerId,
          name: rp.displayName || 'Đồng Đội',
          isLocal: false,
          isCompanion: false,
          classId: rp.classId || 'cavalry',
          spriteKey: spKey,
          slot,
          phase: prev?.phase ?? (i + 1) * 1.4,
          anim: prev?.anim || null,
          dodgeOffset: prev?.dodgeOffset || 0,
        });
      } else {
        const comp = fallbackCompanions[i];
        const prev = prevById.get(comp.id);
        newSquad.push({
          id: comp.id,
          playerId: null,
          name: comp.name,
          isLocal: false,
          isCompanion: true,
          classId: comp.classId,
          spriteKey: comp.spriteKey,
          slot,
          phase: prev?.phase ?? (i + 1) * 1.6,
          anim: prev?.anim || null,
          dodgeOffset: prev?.dodgeOffset || 0,
        });
      }
    }

    this.squad = newSquad;
  }

  // ===== HÀNH ĐỘNG NGƯỜI CHƠI =====
  triggerAttack() {
    if (this.stunTimeLeft > 0.05 || this.bossFlags.status !== 'active') return;
    this.onRequestAction?.('attack');
  }

  triggerSkill() {
    if (this.stunTimeLeft > 0.05 || this.bossFlags.status !== 'active') return;
    this.onRequestAction?.('skill');
  }

  triggerDash() {
    if (this.stunTimeLeft > 0.05 || this.dashCooldownLeft > 0.02) return;

    this.dashCooldownLeft = 2.0;
    this.dodgeActiveTimer = 0.72;
    this.onDash?.();

    // Toàn bộ đội hình lướt giật lùi né đòn kèm bóng mờ xanh-vàng + khiên bảo hộ
    for (const unit of this.squad) {
      const pos = this.getUnitWorldPos(unit);
      this.spawnAfterimages(unit, pos.x, pos.y, pos.x - this.width * 0.08, pos.y, '#38bdf8', 3);
      unit.anim = {
        type: 'dodge',
        elapsed: 0,
        duration: 0.56,
      };
    }

    // Kiểm tra Né Hoàn Hảo ngay nếu Boss đang gồng chiêu AoE / Thiên Thạch!
    if (this.activeAoe && !this.activeAoe.resolved && !this.activeAoe.dodged) {
      this.activeAoe.dodged = true;
      const anchor = this.getSquadCenterPos();
      this.spawnExplosion(anchor.x, anchor.y - 40, '#34d399', 95, 22);
      this.addFloatingText(anchor.x, anchor.y - 110, '⚡ NÉ HOÀN HẢO! +NỘ', 'dodge');
      this.screenFlashColor = '#6ee7b7';
      this.screenFlashAlpha = 0.28;
      this.onPerfectDodge?.(this.activeAoe.id, { x: anchor.x, y: anchor.y - 90 });
    }
  }

  // ===== BOSS AOE / THIÊN THẠCH =====
  startBossAoe(aoe) {
    if (!aoe) return;
    const telegraphMs = Math.max(1800, Number(aoe.telegraphMs) || 2600);
    this.activeAoe = {
      id: aoe.id || `aoe_${Date.now()}`,
      name: aoe.name || 'Mưa Thiên Thạch Dung Nham',
      telegraphMs,
      elapsedMs: 0,
      resolved: false,
      dodged: false,
    };
    this.bossState.roarTimer = 1.1;
    this.triggerShake(11, 0.42);
  }

  resolveBossAoeImpact() {
    if (!this.activeAoe || this.activeAoe.resolved) return;
    this.activeAoe.resolved = true;

    const squadPos = this.getSquadCenterPos();
    // Dội 5 thiên thạch rơi ầm ầm xuống vùng đội hình
    for (let i = 0; i < 5; i++) {
      const tx = squadPos.x + (i - 2) * (this.width * 0.055);
      const ty = squadPos.y + ((i % 2) * 2 - 1) * 24;
      this.projectiles.push({
        kind: 'boss_meteor',
        x: tx + this.width * 0.24,
        y: -80 - i * 45,
        startX: tx + this.width * 0.24,
        startY: -80 - i * 45,
        targetX: tx,
        targetY: ty,
        elapsed: 0,
        duration: 0.28 + i * 0.04,
        color: '#ef4444',
        exploded: false,
      });
    }

    this.triggerShake(16, 0.48);
    this.screenFlashColor = '#ef4444';
    this.screenFlashAlpha = 0.34;

    const wasDodged = this.activeAoe.dodged || this.dodgeActiveTimer > 0;
    if (wasDodged) {
      if (!this.activeAoe.dodged) {
        this.activeAoe.dodged = true;
        this.addFloatingText(squadPos.x, squadPos.y - 115, '⚡ NÉ HOÀN HẢO! +NỘ', 'dodge');
        this.onPerfectDodge?.(this.activeAoe.id, { x: squadPos.x, y: squadPos.y - 90 });
      }
    } else {
      this.stunTimeLeft = 3.0;
      this.addFloatingText(squadPos.x, squadPos.y - 105, '💥 DÍNH THIÊN THẠCH! CHOÁNG 3s', 'stun');
      this.onAoeHit?.(this.activeAoe.id, { x: squadPos.x, y: squadPos.y - 90 });
    }

    setTimeout(() => {
      if (this.activeAoe?.resolved) {
        this.activeAoe = null;
      }
    }, 650);
  }

  // ===== REALTIME HIT EVENTS & MULTI-HIT ULTIMATE =====
  playHitEvent(ev) {
    if (!ev) return;
    const isMine = ev.playerId === this.myPlayerId;
    const unit = this.findUnitForEvent(ev, isMine);
    const bossPos = this.getBossCenterPos();

    if (isMine) {
      this.bumpCombo(ev.actionType === 'skill' ? 6 : 1);
    }

    if (ev.actionType === 'skill') {
      // TUYỆT KỸ TOÀN MÀN HÌNH + CUT-IN CHỮ THƯ PHÁP + 6 NHỊP MƯA SÁT THƯƠNG!
      const style = SKILL_CALLIGRAPHY[ev.classId] || SKILL_CALLIGRAPHY.cavalry;
      if (isMine) {
        this.onUltimateCutIn?.(style, ev);
      }
      this.startHeroAttackAnim(unit, ev.classId, true);

      // Chia tổng sát thương thật từ server thành 6 nhịp nổ liên hoàn cực đã mắt!
      const totalDmg = Math.max(1, Math.floor(Number(ev.damage) || 0));
      const hitsCount = 6;
      const weights = [0.11, 0.13, 0.14, 0.16, 0.18, 0.28];
      let used = 0;

      for (let i = 0; i < hitsCount; i++) {
        const partDmg =
          i === hitsCount - 1
            ? Math.max(1, totalDmg - used)
            : Math.max(1, Math.round(totalDmg * weights[i]));
        used += partDmg;

        const delay = (isMine ? 0.34 : 0.08) + i * 0.095;
        this.scheduledHits.push({
          delay,
          fn: () => {
            const ox = bossPos.x + (Math.random() - 0.5) * this.width * 0.16;
            const oy = bossPos.y + (Math.random() - 0.5) * this.height * 0.18;

            // Mưa thiên thạch / cột lửa / kiếm khí / mưa tên liên hoàn vào Boss
            if (ev.classId === 'catapult') {
              this.projectiles.push({
                kind: 'ult_meteor',
                x: ox - 160,
                y: -90,
                startX: ox - 160,
                startY: -90,
                targetX: ox,
                targetY: oy,
                elapsed: 0,
                duration: 0.16,
                color: '#f97316',
                exploded: false,
              });
            } else if (ev.classId === 'pyro_archer') {
              for (let k = 0; k < 3; k++) {
                this.projectiles.push({
                  kind: 'arrow',
                  x: ox - this.width * 0.25,
                  y: oy - 180 + k * 25,
                  startX: ox - this.width * 0.25,
                  startY: oy - 180 + k * 25,
                  targetX: ox + (k - 1) * 28,
                  targetY: oy + (k - 1) * 18,
                  elapsed: 0,
                  duration: 0.15,
                  color: '#38bdf8',
                  exploded: false,
                });
              }
            } else {
              this.spawnSlashArc(ox, oy, 110 + i * 12, i % 2 === 0 ? '#fde047' : '#fb923c', (i - 2.5) * 0.4);
            }

            this.spawnExplosion(ox, oy, i === hitsCount - 1 ? '#fde047' : '#f97316', i === hitsCount - 1 ? 125 : 72, 18);
            this.triggerBossHit(i === hitsCount - 1 ? 22 : 12);
            this.triggerShake(i === hitsCount - 1 ? 15 : 8, 0.22);
            if (i === hitsCount - 1) {
              this.screenFlashColor = '#fde047';
              this.screenFlashAlpha = 0.26;
            }

            const kind =
              i === hitsCount - 1 && ev.justBrokeArmor
                ? 'break'
                : i === hitsCount - 1 || ev.isCrit
                ? 'crit'
                : 'ult';
            const label =
              i === hitsCount - 1 && ev.justBrokeArmor
                ? `💥 VỠ GIÁP -${fmtNum(partDmg)}!`
                : i === hitsCount - 1
                ? `🔥 BẠO KÍCH -${fmtNum(partDmg)}!`
                : `-${fmtNum(partDmg)}`;
            this.addFloatingText(ox, oy - 35, label, kind, !isMine && i === 0 ? ev.playerName : '');
          },
        });
      }
      return;
    }

    // ĐÁNH THƯỜNG: Chiến binh chính lao chém / bắn tên + 1 Hộ Vệ phối hợp đánh bồi cho nhịp chiến đấu dồn dập!
    this.startHeroAttackAnim(unit, ev.classId, false);
    if (isMine) {
      const companions = this.squad.filter((u) => u.isCompanion);
      if (companions.length > 0) {
        const helper = companions[this.comboCount % companions.length];
        this.startHeroAttackAnim(helper, helper.spriteKey, false);
      }
    }

    const impactDelay = ev.classId === 'pyro_archer' ? 0.16 : 0.14;
    this.scheduledHits.push({
      delay: impactDelay,
      fn: () => {
        const ox = bossPos.x + (Math.random() - 0.5) * this.width * 0.11;
        const oy = bossPos.y + (Math.random() - 0.5) * this.height * 0.14;

        if (ev.classId === 'cavalry') {
          this.spawnSlashArc(ox, oy, 96, ev.isCrit ? '#fde047' : '#fb923c', -0.25 + Math.random() * 0.5);
        } else if (ev.classId === 'catapult') {
          this.spawnExplosion(ox, oy, '#f97316', 86, 20);
        } else {
          this.spawnExplosion(ox, oy, '#38bdf8', 68, 16);
        }

        this.triggerBossHit(ev.isCrit || ev.justBrokeArmor ? 16 : 10);
        if (ev.isCrit || ev.justBrokeArmor) {
          this.triggerShake(10, 0.2);
        } else if (isMine) {
          this.triggerShake(4.5, 0.12);
        }

        const kind = ev.justBrokeArmor
          ? 'break'
          : ev.isCrit
          ? 'crit'
          : isMine
          ? 'normal'
          : 'ally';
        let label = `-${fmtNum(ev.damage)}`;
        if (ev.justBrokeArmor) label = `💥 VỠ GIÁP -${fmtNum(ev.damage)}!`;
        else if (ev.isCrit) label = `⚡ BẠO KÍCH ${fmtNum(ev.damage)}!`;

        this.addFloatingText(ox, oy - 28, label, kind, !isMine ? ev.playerName : '');
      },
    });
  }

  playBossDefeated() {
    this.bossState.isDefeated = true;
    const bossPos = this.getBossCenterPos();
    this.triggerShake(20, 0.7);
    this.screenFlashColor = '#fde047';
    this.screenFlashAlpha = 0.55;
    for (let i = 0; i < 6; i++) {
      this.scheduledHits.push({
        delay: i * 0.12,
        fn: () => {
          this.spawnExplosion(
            bossPos.x + (Math.random() - 0.5) * 180,
            bossPos.y + (Math.random() - 0.5) * 150,
            i % 2 === 0 ? '#fde047' : '#f97316',
            120,
            26
          );
        },
      });
    }
  }

  // ===== HỖ TRỢ HOẠT ẢNH CHIẾN ĐẤU =====
  findUnitForEvent(ev, isMine) {
    if (isMine) return this.squad[0] || null;
    const remote = this.squad.find((u) => u.playerId && u.playerId === ev.playerId);
    if (remote) return remote;
    return this.squad[1] || this.squad[0] || null;
  }

  startHeroAttackAnim(unit, styleKey, isUlt) {
    if (!unit) return;
    const startPos = this.getUnitWorldPos(unit);
    const bossPos = this.getBossCenterPos();
    const isRanged = styleKey === 'pyro_archer' || styleKey === 'mage';

    if (isRanged) {
      unit.anim = {
        type: 'ranged',
        elapsed: 0,
        duration: isUlt ? 0.62 : 0.36,
        styleKey,
      };
      const count = isUlt ? 5 : styleKey === 'mage' ? 3 : 3;
      for (let i = 0; i < count; i++) {
        this.projectiles.push({
          kind: styleKey === 'mage' ? 'jade_sword' : 'arrow',
          x: startPos.x + 30,
          y: startPos.y - 70 + (i - 1) * 20,
          startX: startPos.x + 30,
          startY: startPos.y - 70 + (i - 1) * 20,
          targetX: bossPos.x + (Math.random() - 0.5) * 55,
          targetY: bossPos.y + (i - 1) * 24,
          elapsed: -i * 0.04,
          duration: 0.22,
          color: styleKey === 'mage' ? '#34d399' : '#38bdf8',
          exploded: false,
        });
      }
    } else {
      // Cận chiến (Hiệp sĩ / Cuồng Quyền / Sát Thủ): Lướt vệt bóng mờ lao sát tới Boss rồi giật về!
      const strikeX = bossPos.x - this.width * 0.13;
      const strikeY = bossPos.y + this.height * 0.07;
      const trailColor =
        styleKey === 'assassin' ? '#a855f7' : styleKey === 'catapult' ? '#f97316' : '#fbbf24';

      this.spawnAfterimages(unit, startPos.x, startPos.y, strikeX, strikeY, trailColor, isUlt ? 5 : 3);
      unit.anim = {
        type: 'melee_dash',
        elapsed: 0,
        duration: isUlt ? 0.68 : 0.44,
        strikeX,
        strikeY,
        styleKey,
        slashed: false,
      };
    }
  }

  spawnAfterimages(unit, x0, y0, x1, y1, tintColor, count = 3) {
    for (let i = 0; i < count; i++) {
      const f = (i + 1) / (count + 1);
      this.afterimages.push({
        spriteKey: unit.spriteKey,
        x: x0 + (x1 - x0) * f,
        y: y0 + (y1 - y0) * f,
        scale: unit.slot.scale,
        alpha: 0.52 * (1 - f * 0.35),
        life: 0.24 + i * 0.04,
        maxLife: 0.24 + i * 0.04,
        tintColor,
      });
    }
  }

  spawnSlashArc(x, y, radius, color, angleOffset = 0) {
    this.slashArcs.push({
      x,
      y,
      radius,
      color,
      angleOffset,
      elapsed: 0,
      duration: 0.28,
    });
  }

  spawnExplosion(x, y, color, radius = 80, sparkCount = 16) {
    const sparks = [];
    for (let i = 0; i < sparkCount; i++) {
      const a = (i / sparkCount) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 120 + Math.random() * 260;
      sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 50,
        size: 2.5 + Math.random() * 4.5,
      });
    }
    this.explosions.push({
      x,
      y,
      color,
      radius,
      sparks,
      elapsed: 0,
      duration: 0.42,
    });
  }

  addFloatingText(x, y, text, kind = 'normal', prefix = '') {
    this.floatingNumbers.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 90,
      vy: kind === 'crit' || kind === 'break' ? -220 : -155,
      text,
      prefix,
      kind,
      elapsed: 0,
      duration: kind === 'dodge' || kind === 'stun' ? 1.25 : 0.95,
    });
    if (this.floatingNumbers.length > 36) {
      this.floatingNumbers.shift();
    }
  }

  triggerBossHit(recoilPx = 12) {
    this.bossState.hitFlash = 1.0; // Giảm hết trong ~120ms
    this.bossState.recoilX = Math.max(this.bossState.recoilX, recoilPx);
    this.bossState.scalePulse = 0.06;
  }

  triggerShake(power = 10, duration = 0.25) {
    this.shakePower = Math.max(this.shakePower, power);
    this.shakeDuration = Math.max(duration, 0.1);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  bumpCombo(delta = 1) {
    this.comboCount += delta;
    this.comboResetTimer = 4.6;
    this.onComboChange?.(this.comboCount);
  }

  // ===== TỌA ĐỘ SÂN KHẤU 2.5D =====
  getBossFootPos() {
    return {
      x: this.width * 0.72,
      y: this.height * 0.74,
    };
  }

  getBossCenterPos() {
    const foot = this.getBossFootPos();
    return {
      x: foot.x,
      y: foot.y - this.height * 0.22,
    };
  }

  getUnitWorldPos(unit) {
    return {
      x: this.width * unit.slot.nx,
      y: this.height * unit.slot.ny,
    };
  }

  getSquadCenterPos() {
    return {
      x: this.width * 0.24,
      y: this.height * 0.74,
    };
  }

  // ===== MAIN 60 FPS GAME LOOP =====
  loop(nowMs) {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this.loop(t));

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.elapsed += dt;

    this.update(dt);
    this.render();
  }

  update(dt) {
    // 1. Timers cá nhân
    if (this.dashCooldownLeft > 0) this.dashCooldownLeft = Math.max(0, this.dashCooldownLeft - dt);
    if (this.dodgeActiveTimer > 0) this.dodgeActiveTimer = Math.max(0, this.dodgeActiveTimer - dt);
    if (this.stunTimeLeft > 0) this.stunTimeLeft = Math.max(0, this.stunTimeLeft - dt);

    if (this.comboCount > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) {
        this.comboCount = 0;
        this.onComboChange?.(0);
      }
    }

    // Auto-battle đánh dồn dập khi người chơi bật Tự Động Đánh
    if (this.autoAttackEnabled && this.bossFlags.status === 'active' && this.stunTimeLeft <= 0) {
      this.autoAttackTick -= dt;
      if (this.autoAttackTick <= 0) {
        this.autoAttackTick = 0.28;
        this.onRequestAction?.('auto_tick');
      }
    }

    // 2. Scheduled multi-hit queue
    for (let i = this.scheduledHits.length - 1; i >= 0; i--) {
      this.scheduledHits[i].delay -= dt;
      if (this.scheduledHits[i].delay <= 0) {
        const fn = this.scheduledHits[i].fn;
        this.scheduledHits.splice(i, 1);
        fn();
      }
    }

    // 3. Boss state
    if (this.bossState.hitFlash > 0) {
      this.bossState.hitFlash = Math.max(0, this.bossState.hitFlash - dt / 0.125); // đúng ~120ms!
    }
    if (this.bossState.recoilX > 0.1) {
      this.bossState.recoilX *= Math.pow(0.001, dt);
    } else {
      this.bossState.recoilX = 0;
    }
    if (this.bossState.roarTimer > 0) {
      this.bossState.roarTimer = Math.max(0, this.bossState.roarTimer - dt);
    }
    if (this.bossState.scalePulse > 0) {
      this.bossState.scalePulse = Math.max(0, this.bossState.scalePulse - dt * 0.45);
    }
    if (this.bossState.isDefeated) {
      this.bossState.defeatedAlpha = Math.max(0.08, this.bossState.defeatedAlpha - dt * 0.85);
    } else if (this.bossState.defeatedAlpha < 1) {
      this.bossState.defeatedAlpha = Math.min(1, this.bossState.defeatedAlpha + dt * 2.2);
    }

    // 4. Boss AoE countdown
    if (this.activeAoe && !this.activeAoe.resolved) {
      this.activeAoe.elapsedMs += dt * 1000;
      if (this.activeAoe.elapsedMs >= this.activeAoe.telegraphMs) {
        this.resolveBossAoeImpact();
      }
    }

    // 5. Screen shake & flash
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime <= 0) this.shakePower = 0;
    }
    if (this.screenFlashAlpha > 0) {
      this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 1.6);
    }

    // 6. Hero squad animations
    for (const unit of this.squad) {
      if (unit.anim) {
        unit.anim.elapsed += dt;
        if (unit.anim.type === 'melee_dash' && !unit.anim.slashed && unit.anim.elapsed >= unit.anim.duration * 0.34) {
          unit.anim.slashed = true;
          const col =
            unit.anim.styleKey === 'assassin'
              ? '#c084fc'
              : unit.anim.styleKey === 'catapult'
              ? '#f97316'
              : '#fde047';
          this.spawnSlashArc(unit.anim.strikeX + 65, unit.anim.strikeY - 60, 88, col, 0.25);
        }
        if (unit.anim.elapsed >= unit.anim.duration) {
          unit.anim = null;
        }
      }
    }

    // 7. Atmosphere embers & mist
    for (const em of this.embers) {
      em.y += em.vy * dt;
      em.x += (em.vx + Math.sin(this.elapsed * 2.2 + em.phase) * 0.015) * dt;
      if (em.y < -0.05) {
        em.y = 1.04;
        em.x = Math.random();
      }
      if (em.x < -0.05) em.x = 1.05;
      if (em.x > 1.05) em.x = -0.05;
    }
    for (const m of this.mistBands) {
      m.x += m.speed * dt;
      if (m.x > 1.35) m.x = -0.35;
    }

    // 8. Afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    // 9. Slash arcs
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      this.slashArcs[i].elapsed += dt;
      if (this.slashArcs[i].elapsed >= this.slashArcs[i].duration) {
        this.slashArcs.splice(i, 1);
      }
    }

    // 10. Projectiles (tên sét, phi kiếm, thiên thạch)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.elapsed += dt;
      if (p.elapsed < 0) continue;
      const t = clamp(p.elapsed / p.duration, 0, 1);
      p.x = p.startX + (p.targetX - p.startX) * t;
      p.y = p.startY + (p.targetY - p.startY) * t;
      if (t >= 1) {
        if (!p.exploded) {
          p.exploded = true;
          this.spawnExplosion(
            p.targetX,
            p.targetY,
            p.color,
            p.kind === 'boss_meteor' || p.kind === 'ult_meteor' ? 92 : 48,
            p.kind === 'boss_meteor' ? 18 : 10
          );
        }
        this.projectiles.splice(i, 1);
      }
    }

    // 11. Explosions
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.elapsed += dt;
      for (const s of ex.sparks) {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 420 * dt;
      }
      if (ex.elapsed >= ex.duration) this.explosions.splice(i, 1);
    }

    // 12. Floating Damage Numbers (Parabol + Pop scale)
    for (let i = this.floatingNumbers.length - 1; i >= 0; i--) {
      const fn = this.floatingNumbers[i];
      fn.elapsed += dt;
      fn.x += fn.vx * dt;
      fn.y += fn.vy * dt;
      fn.vy += 380 * dt; // Đường cong parabol nảy bật mượt!
      if (fn.elapsed >= fn.duration) this.floatingNumbers.splice(i, 1);
    }
  }

  // ===== RENDER 2.5D H5 STAGE =====
  render() {
    const ctx = this.ctx;
    if (!ctx) return;

    const W = this.width;
    const H = this.height;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Áp dụng Screen Shake
    if (this.shakeTime > 0 && this.shakePower > 0) {
      const decay = this.shakeTime / Math.max(0.01, this.shakeDuration);
      const sx = (Math.random() - 0.5) * 2 * this.shakePower * decay;
      const sy = (Math.random() - 0.5) * 2 * this.shakePower * decay;
      ctx.translate(sx, sy);
    }

    // 1. Nền chiến trường núi lửa (cover, căn sàn đá nham thạch)
    this.drawBackground(ctx, W, H);

    // 2. Sương khói đỏ nhẹ trôi ngang phía sau Boss + ánh dung nham nhấp nháy
    this.drawAtmosphericMist(ctx, W, H);

    // 3. Trận pháp lửa xoay nghiêng 2.5D dưới chân Boss & cảnh báo AoE dưới chân đội hình
    this.drawBossRuneCircle(ctx);
    this.drawAoeTelegraph(ctx);

    // 4. Nhân vật & Boss sắp xếp theo trục Y chuẩn 2.5D
    this.drawAfterimages(ctx);
    this.drawBoss(ctx);
    this.drawHeroSquad(ctx);

    // 5. Kiếm khí, đạn đạo, vụ nổ, tàn lửa bay lên
    this.drawSlashArcs(ctx);
    this.drawProjectiles(ctx);
    this.drawExplosions(ctx);
    this.drawEmbers(ctx, W, H);

    // 6. Mưa số sát thương (Floating Damage Numbers)
    this.drawFloatingNumbers(ctx);

    // 7. Chớp sáng màn hình khi nổ Tuyệt Kỹ / Né Hoàn Hảo
    if (this.screenFlashAlpha > 0.005) {
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillRect(-30, -30, W + 60, H + 60);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  drawBackground(ctx, W, H) {
    const bg = this.images.bg;
    if (bg && bg.complete && bg.naturalWidth > 0) {
      const imgAspect = bg.naturalWidth / bg.naturalHeight;
      const viewAspect = W / H;
      let drawW = W;
      let drawH = H;
      let ox = 0;
      let oy = 0;
      if (viewAspect > imgAspect) {
        drawW = W;
        drawH = W / imgAspect;
        oy = (H - drawH) * 0.58; // Căn chuẩn sàn đá nham thạch
      } else {
        drawH = H;
        drawW = H * imgAspect;
        ox = (W - drawW) * 0.5;
      }
      ctx.drawImage(bg, ox, oy, drawW, drawH);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#1c0805');
      g.addColorStop(0.5, '#3b1008');
      g.addColorStop(1, '#120504');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Nhấp nháy ánh dung nham dịu phía chân trời & vignette nhẹ tạo chiều sâu
    const pulse = 0.08 + Math.sin(this.elapsed * 2.1) * 0.035;
    const lavaGlow = ctx.createRadialGradient(W * 0.55, H * 0.62, 40, W * 0.55, H * 0.62, W * 0.65);
    lavaGlow.addColorStop(0, `rgba(251, 146, 60, ${pulse.toFixed(3)})`);
    lavaGlow.addColorStop(0.6, 'rgba(185, 28, 28, 0.06)');
    lavaGlow.addColorStop(1, 'rgba(8, 3, 2, 0.34)');
    ctx.fillStyle = lavaGlow;
    ctx.fillRect(0, 0, W, H);
  }

  drawAtmosphericMist(ctx, W, H) {
    ctx.save();
    for (const m of this.mistBands) {
      const cx = m.x * W;
      const cy = m.y * H;
      const r = m.radius * W;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      grad.addColorStop(0, `rgba(239, 68, 68, ${m.alpha})`);
      grad.addColorStop(0.55, `rgba(249, 115, 22, ${(m.alpha * 0.55).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.45, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawBossRuneCircle(ctx) {
    const foot = this.getBossFootPos();
    const rx = Math.min(this.width * 0.21, 240);
    const isBroken = this.bossFlags.isBroken;
    const rot = this.elapsed * (isBroken ? 1.55 : 0.65);

    ctx.save();
    ctx.translate(foot.x, foot.y + 8);
    ctx.scale(1, 0.33); // Nghiêng phối cảnh 2.5D nằm sát sàn đá!

    // Hào quang dung nham dưới vòng trận pháp
    const glow = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx * 1.15);
    if (isBroken) {
      glow.addColorStop(0, 'rgba(254, 240, 138, 0.58)');
      glow.addColorStop(0.55, 'rgba(245, 158, 11, 0.3)');
      glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    } else {
      glow.addColorStop(0, 'rgba(255, 110, 20, 0.52)');
      glow.addColorStop(0.55, 'rgba(220, 38, 38, 0.25)');
      glow.addColorStop(1, 'rgba(220, 38, 38, 0)');
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, rx * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // 2 vòng trận pháp cổ ngữ xoay ngược chiều
    ctx.rotate(rot);
    ctx.strokeStyle = isBroken ? '#fef08a' : '#fb923c';
    ctx.lineWidth = 4;
    ctx.setLineDash([20, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.rotate(-rot * 1.8);
    ctx.strokeStyle = isBroken ? '#f59e0b' : '#ef4444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, rx * 0.74, 0, Math.PI * 2);
    ctx.stroke();

    // Ngôi sao 6 cánh Hỏa Ngục
    ctx.strokeStyle = isBroken ? 'rgba(254, 240, 138, 0.75)' : 'rgba(253, 186, 116, 0.6)';
    ctx.lineWidth = 2.5;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + (k * Math.PI) / 3;
        const px = Math.cos(a) * rx * 0.72;
        const py = Math.sin(a) * rx * 0.72;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }

    ctx.restore();
  }

  drawAoeTelegraph(ctx) {
    if (!this.activeAoe || this.activeAoe.resolved) return;
    const prog = clamp(this.activeAoe.elapsedMs / Math.max(1, this.activeAoe.telegraphMs), 0, 1);
    const center = this.getSquadCenterPos();
    const rx = Math.min(this.width * 0.22, 245);

    ctx.save();
    ctx.translate(center.x, center.y + 10);
    ctx.scale(1, 0.36);

    // Vùng cảnh báo đỏ rực nhấp nháy
    const pulse = 0.25 + Math.sin(this.elapsed * 14) * 0.1;
    ctx.fillStyle = this.activeAoe.dodged
      ? 'rgba(52, 211, 153, 0.24)'
      : `rgba(239, 68, 68, ${(pulse + prog * 0.25).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();

    // Viền ngoài + vòng đếm ngược lan từ tâm ra rìa
    ctx.strokeStyle = this.activeAoe.dodged ? '#6ee7b7' : '#fca5a5';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = this.activeAoe.dodged ? '#34d399' : '#fde047';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, rx * Math.max(0.08, prog), 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();

    // Nhắc bấm Space nổi bật ngay trên vùng đỏ
    if (!this.activeAoe.dodged) {
      ctx.save();
      ctx.font = '900 17px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 5;
      const msg = '⚠️ BẤM [SPACE] HOẶC LỘN NÉ NGAY!';
      ctx.strokeText(msg, center.x, center.y - 165);
      ctx.fillText(msg, center.x, center.y - 165);
      ctx.restore();
    }
  }

  drawBoss(ctx) {
    const foot = this.getBossFootPos();
    const img = this.images.boss;
    const isBroken = this.bossFlags.isBroken;
    const t = this.elapsed;

    // Giả lập Spine mượt mà: thở nhịp sin + giật lùi khi trúng đòn + phóng to khi gầm AoE
    const breatheY = 1 + Math.sin(t * 2.7) * 0.026;
    const breatheX = 1 - Math.sin(t * 2.7) * 0.014;
    const roarBoost = this.bossState.roarTimer > 0 ? 1 + Math.sin(this.bossState.roarTimer * 8) * 0.075 : 1;
    const brokenCrouch = isBroken ? 0.94 : 1.0;
    const pulseBoost = 1 + this.bossState.scalePulse;

    const targetH = clamp(this.height * 0.62, 260, 520);
    const aspect = img && img.complete && img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : 1.31;
    const drawH = targetH;
    const drawW = drawH * aspect;

    const jitterX = isBroken ? Math.sin(t * 36) * 2.5 : 0;
    const bx = foot.x + this.bossState.recoilX + jitterX;
    const by = foot.y;

    ctx.save();
    ctx.globalAlpha = this.bossState.defeatedAlpha;

    // Bóng tiếp đất mềm của Boss
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.beginPath();
    ctx.ellipse(bx, by + 6, drawW * 0.32, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(bx, by);
    const tilt = this.bossState.recoilX * 0.004;
    ctx.rotate(tilt);
    ctx.scale(breatheX * roarBoost * pulseBoost, breatheY * roarBoost * brokenCrouch * pulseBoost);

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.92, drawW, drawH);

      // Chớp trắng / đỏ cam 120ms bám khít đúng hình dáng Rồng (không chớp ô vuông!)
      if (this.bossState.hitFlash > 0.02) {
        this.drawTintedSprite(
          ctx,
          img,
          -drawW * 0.5,
          -drawH * 0.92,
          drawW,
          drawH,
          this.bossState.hitFlash > 0.55 ? '#ffffff' : '#fb923c',
          this.bossState.hitFlash * 0.72
        );
      }
    } else {
      // Fallback rồng lửa sắc nét nếu chưa tải xong ảnh
      const grad = ctx.createRadialGradient(0, -drawH * 0.5, 20, 0, -drawH * 0.5, drawH * 0.5);
      grad.addColorStop(0, '#f97316');
      grad.addColorStop(1, '#450a0a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -drawH * 0.45, drawH * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hiệu ứng tia điện vàng vây quanh khi Boss đang VỠ GIÁP x1.8!
    if (isBroken && !this.bossState.isDefeated) {
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.75;
      for (let i = 0; i < 3; i++) {
        const a = t * 4 + i * 2.1;
        const px = Math.cos(a) * drawW * 0.26;
        const py = -drawH * 0.45 + Math.sin(a * 1.4) * drawH * 0.22;
        ctx.beginPath();
        ctx.moveTo(px - 18, py - 12);
        ctx.lineTo(px, py + 4);
        ctx.lineTo(px + 20, py - 8);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawHeroSquad(ctx) {
    // Sắp xếp đội hình theo footY (xa vẽ trước, gần vẽ sau -> chiều sâu 2.5D chuẩn)
    const sorted = [...this.squad].sort((a, b) => a.slot.ny - b.slot.ny);

    for (const unit of sorted) {
      this.drawSingleHero(ctx, unit);
    }
  }

  drawSingleHero(ctx, unit) {
    const base = this.getUnitWorldPos(unit);
    let x = base.x;
    let y = base.y;
    let extraScaleX = 1;
    let extraScaleY = 1;
    let rot = 0;

    // Tính vị trí chuyển động khi lao chém / bắn / né
    if (unit.anim) {
      const a = unit.anim;
      const p = clamp(a.elapsed / Math.max(0.01, a.duration), 0, 1);
      if (a.type === 'melee_dash') {
        if (p < 0.14) {
          // Nhún đà cực nhanh
          const k = p / 0.14;
          extraScaleY = 1 - k * 0.12;
          extraScaleX = 1 + k * 0.1;
          x -= k * 14;
        } else if (p < 0.36) {
          // Lao vọt sát Boss
          const k = easeOutCubic((p - 0.14) / 0.22);
          x = base.x + (a.strikeX - base.x) * k;
          y = base.y + (a.strikeY - base.y) * k;
          rot = 0.14 * k;
        } else if (p < 0.56) {
          // Dừng chém cực mạnh
          x = a.strikeX;
          y = a.strikeY;
          rot = -0.08 + ((p - 0.36) / 0.2) * 0.26;
          extraScaleX = 1.08;
          extraScaleY = 1.06;
        } else {
          // Lùi mượt về đội hình
          const k = easeInOutQuad((p - 0.56) / 0.44);
          x = a.strikeX + (base.x - a.strikeX) * k;
          y = a.strikeY + (base.y - a.strikeY) * k;
          rot = -0.06 * (1 - k);
        }
      } else if (a.type === 'ranged') {
        const recoil = Math.sin(p * Math.PI);
        x -= recoil * 18;
        extraScaleX = 1 + recoil * 0.06;
        rot = -recoil * 0.08;
      } else if (a.type === 'dodge') {
        const wave = Math.sin(p * Math.PI);
        x -= wave * this.width * 0.085;
        y -= wave * 18;
        rot = -wave * 0.18;
      }
    }

    const t = this.elapsed;
    const breatheY = 1 + Math.sin(t * 3.3 + unit.phase) * 0.025;
    const breatheX = 1 - Math.sin(t * 3.3 + unit.phase) * 0.012;

    const baseH = clamp(this.height * 0.31, 130, 255) * unit.slot.scale;
    const img = this.images[unit.spriteKey];
    const aspect = img && img.complete && img.naturalWidth > 0 ? img.naturalWidth / img.naturalHeight : 0.77;
    const drawH = baseH;
    const drawW = drawH * aspect;

    ctx.save();

    // Vòng hào quang dưới chân Nhân vật chính (BẠN) & vòng buff +20% toàn đội
    if (unit.isLocal) {
      ctx.save();
      ctx.translate(x, y + 4);
      ctx.scale(1, 0.34);
      const auraCol = this.bossFlags.isServerBuffed ? '#38bdf8' : '#fde047';
      const g = ctx.createRadialGradient(0, 0, 8, 0, 0, drawW * 0.52);
      g.addColorStop(0, this.bossFlags.isServerBuffed ? 'rgba(56,189,248,0.45)' : 'rgba(250,204,21,0.48)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, drawW * 0.52, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = auraCol;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, drawW * 0.42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Bóng tiếp đất
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(x, y + 4, drawW * 0.34, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Khiên năng lượng xanh-vàng khi đang bấm Lộn Né / Chặn Khiên
    if (this.dodgeActiveTimer > 0 && unit.isLocal) {
      ctx.save();
      ctx.strokeStyle = '#6ee7b7';
      ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(x, y - drawH * 0.48, drawH * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(breatheX * extraScaleX, breatheY * extraScaleY);

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.96, drawW, drawH);
    } else {
      ctx.fillStyle = unit.isLocal ? '#f59e0b' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(0, -drawH * 0.5, 36, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Nhãn tên nhỏ phía trên đầu nhân vật
    ctx.save();
    const labelY = y - drawH - 10;
    const tagText = unit.isLocal ? `★ ${unit.name}` : unit.name;
    ctx.font = unit.isLocal
      ? '800 13px "Be Vietnam Pro", sans-serif'
      : '700 11px "Be Vietnam Pro", sans-serif';
    const textW = ctx.measureText(tagText).width;
    const padX = 9;
    const pillW = textW + padX * 2;
    const pillH = unit.isLocal ? 21 : 18;

    ctx.fillStyle = unit.isLocal ? 'rgba(120, 53, 15, 0.86)' : 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = unit.isLocal ? '#fde047' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = unit.isLocal ? 1.5 : 1;
    ctx.beginPath();
    ctx.roundRect(x - pillW / 2, labelY - pillH / 2, pillW, pillH, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = unit.isLocal ? '#fef08a' : '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, x, labelY + 0.5);
    ctx.restore();
  }

  drawTintedSprite(ctx, img, dx, dy, dw, dh, color, alpha) {
    const tw = Math.max(32, Math.min(320, Math.round(dw * 0.6)));
    const th = Math.max(32, Math.min(320, Math.round(dh * 0.6)));
    if (this.tintCanvas.width !== tw || this.tintCanvas.height !== th) {
      this.tintCanvas.width = tw;
      this.tintCanvas.height = th;
    }
    const tctx = this.tintCtx;
    tctx.clearRect(0, 0, tw, th);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(img, 0, 0, tw, th);
    tctx.globalCompositeOperation = 'source-atop';
    tctx.fillStyle = color;
    tctx.fillRect(0, 0, tw, th);
    tctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(this.tintCanvas, dx, dy, dw, dh);
    ctx.restore();
  }

  drawAfterimages(ctx) {
    for (const af of this.afterimages) {
      const img = this.images[af.spriteKey];
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      const p = clamp(af.life / af.maxLife, 0, 1);
      const baseH = clamp(this.height * 0.31, 130, 255) * af.scale;
      const drawW = baseH * (img.naturalWidth / img.naturalHeight);
      this.drawTintedSprite(
        ctx,
        img,
        af.x - drawW * 0.5,
        af.y - baseH * 0.96,
        drawW,
        baseH,
        af.tintColor,
        af.alpha * p
      );
    }
  }

  drawSlashArcs(ctx) {
    for (const s of this.slashArcs) {
      const p = clamp(s.elapsed / s.duration, 0, 1);
      const alpha = 1 - p;
      const r = s.radius * (0.72 + p * 0.55);

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angleOffset);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;

      // Vòng cung kiếm khí sắc bén phát sáng rực
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(2, 22 * (1 - p));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, 8 * (1 - p));
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.96, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();

      ctx.restore();
    }
  }

  drawProjectiles(ctx) {
    for (const p of this.projectiles) {
      if (p.elapsed < 0) continue;
      const angle = Math.atan2(p.targetY - p.startY, p.targetX - p.startX);

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.globalCompositeOperation = 'lighter';

      if (p.kind === 'boss_meteor' || p.kind === 'ult_meteor') {
        // Thiên thạch rực lửa kèm đuôi sáng dài
        const tail = ctx.createLinearGradient(-120, 0, 20, 0);
        tail.addColorStop(0, 'rgba(239, 68, 68, 0)');
        tail.addColorStop(0.55, 'rgba(249, 115, 22, 0.78)');
        tail.addColorStop(1, '#fef08a');
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(-120, 0);
        ctx.lineTo(14, -22);
        ctx.lineTo(28, 0);
        ctx.lineTo(14, 22);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(10, 0, 13, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'jade_sword') {
        // Phi kiếm ngọc bích vút thẳng vào Boss
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.moveTo(34, 0);
        ctx.lineTo(-22, -7);
        ctx.lineTo(-34, 0);
        ctx.lineTo(-22, 7);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ecfdf5';
        ctx.fillRect(-16, -2.5, 42, 5);
      } else {
        // Mũi tên sét / lửa xuyên gió
        const grad = ctx.createLinearGradient(-64, 0, 24, 0);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
        grad.addColorStop(0.6, p.color);
        grad.addColorStop(1, '#ffffff');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-64, 0);
        ctx.lineTo(24, 0);
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(28, 0);
        ctx.lineTo(12, -7);
        ctx.lineTo(16, 0);
        ctx.lineTo(12, 7);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  drawExplosions(ctx) {
    for (const ex of this.explosions) {
      const p = clamp(ex.elapsed / ex.duration, 0, 1);
      const alpha = 1 - p;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Vòng sóng xung kích lan nhanh
      ctx.strokeStyle = ex.color;
      ctx.globalAlpha = alpha * 0.85;
      ctx.lineWidth = Math.max(2, 10 * alpha);
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, ex.radius * (0.25 + p * 0.95), 0, Math.PI * 2);
      ctx.stroke();

      // Lõi sáng vụ nổ
      const core = ctx.createRadialGradient(ex.x, ex.y, 2, ex.x, ex.y, ex.radius * (0.4 + p * 0.5));
      core.addColorStop(0, `rgba(255, 255, 240, ${(alpha * 0.85).toFixed(3)})`);
      core.addColorStop(0.45, ex.color);
      core.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = alpha * 0.72;
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, ex.radius * (0.4 + p * 0.5), 0, Math.PI * 2);
      ctx.fill();

      // Tia lửa bắn tung tóe
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fef08a';
      for (const s of ex.sparks) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  drawEmbers(ctx, W, H) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const em of this.embers) {
      const flicker = 0.55 + Math.sin(this.elapsed * 6 + em.phase) * 0.45;
      ctx.globalAlpha = em.alpha * flicker;
      ctx.fillStyle = em.hue;
      ctx.beginPath();
      ctx.arc(em.x * W, em.y * H, em.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawFloatingNumbers(ctx) {
    for (const fn of this.floatingNumbers) {
      const p = clamp(fn.elapsed / fn.duration, 0, 1);
      const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;

      // Bạo kích / Vỡ giáp: Pop Scale 1.65 -> 1.0 cực đã mắt!
      let popScale = 1;
      if (fn.kind === 'crit' || fn.kind === 'break' || fn.kind === 'ult') {
        popScale = p < 0.16 ? 1.65 - (p / 0.16) * 0.65 : 1.0;
      } else {
        popScale = p < 0.12 ? 1.25 - (p / 0.12) * 0.25 : 1.0;
      }

      ctx.save();
      ctx.translate(fn.x, fn.y);
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      if (fn.prefix) {
        ctx.font = '800 12px "Be Vietnam Pro", sans-serif';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 3.5;
        ctx.strokeText(fn.prefix, 0, -20);
        ctx.fillStyle = '#fed7aa';
        ctx.fillText(fn.prefix, 0, -20);
      }

      let fontSize = 23;
      let fill = '#fffbeb';
      let stroke = '#1c0a00';
      if (fn.kind === 'crit') {
        fontSize = 33;
        fill = '#fde047';
        stroke = '#991b1b';
      } else if (fn.kind === 'break') {
        fontSize = 35;
        fill = '#ffedd5';
        stroke = '#b91c1c';
      } else if (fn.kind === 'ult') {
        fontSize = 29;
        fill = '#fb923c';
        stroke = '#7f1d1d';
      } else if (fn.kind === 'ally') {
        fontSize = 18;
        fill = '#fed7aa';
        stroke = '#1e1b4b';
      } else if (fn.kind === 'dodge') {
        fontSize = 24;
        fill = '#6ee7b7';
        stroke = '#064e3b';
      } else if (fn.kind === 'stun') {
        fontSize = 23;
        fill = '#fecaca';
        stroke = '#7f1d1d';
      }

      ctx.font = `900 ${fontSize}px "Be Vietnam Pro", "Segoe UI", sans-serif`;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = fontSize >= 29 ? 7 : 5;
      ctx.strokeText(fn.text, 0, 0);
      ctx.fillStyle = fill;
      ctx.fillText(fn.text, 0, 0);

      ctx.restore();
    }
  }

  dispose() {
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.onResizeBound) window.removeEventListener('resize', this.onResizeBound);
    if (this.onKeyDownBound) window.removeEventListener('keydown', this.onKeyDownBound);
    if (this.onCanvasClickBound) {
      this.canvas?.removeEventListener('pointerdown', this.onCanvasClickBound);
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.hostEl) {
      this.hostEl.innerHTML = '';
    }
    this.canvas = null;
    this.ctx = null;
  }
}
