/**
 * Lớp Video Phông Nền Chuyển Động Mượt Vô Hạn (Dual-Video Seamless Crossfade Loop).
 * Dùng 2 thẻ <video> đồng bộ phía sau canvas WebGL trong suốt:
 * - Video A chạy gần cuối (còn ~2.8s) -> Video B bắt đầu từ 0s ở lớp trên và fade opacity 0 -> 1 theo đường cong smoothstep.
 * - Khi B đạt 100%, A dừng & reset về 0s chờ lượt kế tiếp -> TUYỆT ĐỐI KHÔNG BỊ GIẬT CẮT HAY CHỚP ĐEN!
 */
const CROSSFADE_SEC = 2.8;
const PLAYBACK_RATE = 0.88;

function smoothstep(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export class VideoBackgroundLayer {
  constructor() {
    this.active = false;
    this.currentSrc = '';
    this.rafId = null;
    this.crossfading = false;
    this.crossfadeStartMs = 0;

    this.stageEl = null;
    this.vidA = null;
    this.vidB = null;
    this.imgEl = null;
    this.vignetteEl = null;
    this.frontVid = null; // Video đang phát chính
    this.backVid = null; // Video dự bị chờ crossfade

    this.createDom();
    this.bindAutoplayUnlock();
  }

  createVideoEl(id) {
    const v = document.createElement('video');
    v.id = id;
    v.className = 'bg-video-el';
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto';
    v.loop = false;
    v.playbackRate = PLAYBACK_RATE;
    return v;
  }

  createDom() {
    if (typeof document === 'undefined') return;
    const existing = document.getElementById('bg-video-stage');
    if (existing) existing.remove();

    const stage = document.createElement('div');
    stage.id = 'bg-video-stage';
    stage.className = 'bg-video-stage hidden';

    this.vidA = this.createVideoEl('bg-video-a');
    this.vidB = this.createVideoEl('bg-video-b');

    this.imgEl = document.createElement('img');
    this.imgEl.id = 'bg-image-el';
    this.imgEl.className = 'bg-video-el bg-image-el hidden';
    this.imgEl.alt = '';
    this.imgEl.decoding = 'async';

    const vignette = document.createElement('div');
    vignette.className = 'bg-video-vignette';
    this.vignetteEl = vignette;

    stage.appendChild(this.vidA);
    stage.appendChild(this.vidB);
    stage.appendChild(this.imgEl);
    stage.appendChild(vignette);
    document.body.prepend(stage);

    this.stageEl = stage;
    this.frontVid = this.vidA;
    this.backVid = this.vidB;
  }

  bindAutoplayUnlock() {
    if (typeof window === 'undefined') return;
    this.unlockHandler = () => {
      if (!this.active) return;
      if (this.frontVid && this.frontVid.paused) {
        this.frontVid.play().catch(() => {});
      }
      if (this.crossfading && this.backVid && this.backVid.paused) {
        this.backVid.play().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', this.unlockHandler, { passive: true });
    window.addEventListener('keydown', this.unlockHandler, { passive: true });
  }

  showImage(imageSrc) {
    if (!this.stageEl || !this.imgEl || !imageSrc) return;
    this.active = false;
    this.crossfading = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.vidA?.pause();
    this.vidB?.pause();
    this.vidA?.classList.add('hidden');
    this.vidB?.classList.add('hidden');

    if (this.imgEl.getAttribute('src') !== imageSrc) {
      this.imgEl.src = imageSrc;
    }
    this.imgEl.classList.remove('hidden');
    this.stageEl.classList.remove('hidden');
    this.stageEl.classList.add('is-sunlit-image');
  }

  show(src) {
    if (!this.stageEl || !src) return;
    const srcChanged = this.currentSrc !== src;
    this.currentSrc = src;
    this.active = true;
    this.crossfading = false;
    this.imgEl?.classList.add('hidden');
    this.vidA?.classList.remove('hidden');
    this.vidB?.classList.remove('hidden');
    this.stageEl.classList.remove('hidden', 'is-sunlit-image');

    if (srcChanged) {
      this.vidA.src = src;
      this.vidB.src = src;
      this.vidA.load();
      this.vidB.load();
    }

    this.frontVid = this.vidA;
    this.backVid = this.vidB;

    this.frontVid.style.zIndex = '1';
    this.frontVid.style.opacity = '1';
    this.frontVid.playbackRate = PLAYBACK_RATE;

    this.backVid.style.zIndex = '2';
    this.backVid.style.opacity = '0';
    this.backVid.playbackRate = PLAYBACK_RATE;
    this.backVid.pause();
    try {
      this.backVid.currentTime = 0;
    } catch {}

    this.frontVid.play().catch(() => {});
    this.startLoopMonitor();
  }

  hide() {
    this.active = false;
    this.crossfading = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stageEl) {
      this.stageEl.classList.add('hidden');
      this.stageEl.classList.remove('is-sunlit-image');
    }
    this.imgEl?.classList.add('hidden');
    this.vidA?.pause();
    this.vidB?.pause();
  }

  startLoopMonitor() {
    if (this.rafId) cancelAnimationFrame(this.rafId);

    const tick = () => {
      if (!this.active) {
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);

      const front = this.frontVid;
      const back = this.backVid;
      if (!front || !back) return;

      const dur = front.duration;
      if (!Number.isFinite(dur) || dur <= 0.5) return;

      const fadeDur = Math.min(CROSSFADE_SEC, Math.max(0.8, dur * 0.25));
      const remaining = dur - front.currentTime;

      // Bắt đầu hòa chuyển mượt sang video thứ 2 trước khi video hiện tại kết thúc `fadeDur` giây
      if (!this.crossfading && remaining <= fadeDur) {
        this.crossfading = true;
        this.crossfadeStartMs = performance.now();
        try {
          back.currentTime = 0;
        } catch {}
        back.playbackRate = PLAYBACK_RATE;
        back.style.zIndex = '2';
        back.style.opacity = '0';
        front.style.zIndex = '1';
        front.style.opacity = '1';
        back.play().catch(() => {});
      }

      if (this.crossfading) {
        const elapsedSec = (performance.now() - this.crossfadeStartMs) / 1000;
        const p = smoothstep(elapsedSec / fadeDur);
        back.style.opacity = p.toFixed(3);

        if (p >= 1 || front.ended) {
          back.style.opacity = '1';
          back.style.zIndex = '1';
          front.pause();
          front.style.opacity = '0';
          front.style.zIndex = '2';
          try {
            front.currentTime = 0;
          } catch {}

          // Hoán đổi vai trò để lặp vô hạn
          this.frontVid = back;
          this.backVid = front;
          this.crossfading = false;
        }
      } else if (front.ended) {
        // Phòng hờ nếu trình duyệt tạm dừng tab nền khiến video kết thúc trước khi kịp crossfade
        try {
          front.currentTime = 0;
        } catch {}
        front.play().catch(() => {});
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  dispose() {
    this.hide();
    if (typeof window !== 'undefined' && this.unlockHandler) {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
    }
    this.stageEl?.remove();
  }
}
