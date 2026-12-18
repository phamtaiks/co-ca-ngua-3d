import { FACTIONS } from '../../../shared/factions.js';
import { getSkillDef } from '../../../shared/skills.js';
import { audioManager } from '../core/audioManager.js';

const VIDEO_PREF_KEY = 'ccn3d_skill_video_enabled';

/**
 * Bản đồ chính xác 8 tuyệt kỹ -> file video & khung thời gian cao trào (giây).
 * - Các clip đọc tên chiêu 2 lần (Vạn Kiếm Quy Tông, Xung Điện Plasma) được cắt gọn đúng lần cao trào đầu tiên.
 * - Các clip đọc tên chiêu 1 lần trọn vẹn (~9.5s) phát đủ cả đoạn cao trào.
 * - File 20s `thien_thach_and_emp.mp4` chứa 2 kỹ năng: Thiên Thạch Phần Thiên (0 -> 9.35s) & Xung Nhiễu EMP (9.75 -> 19.3s).
 */
const SKILL_VIDEO_MAP = {
  van_kiem: {
    src: '/videos/van_kiem.mp4',
    start: 0,
    end: 4.5,
  },
  bat_quai: {
    src: '/videos/bat_quai.mp4',
    start: 0,
    end: 9.6,
  },
  thien_thach: {
    src: '/videos/thien_thach_and_emp.mp4',
    start: 0,
    end: 9.35,
  },
  dia_liet: {
    src: '/videos/dia_liet.mp4',
    start: 0,
    end: 9.6,
  },
  xung_plasma: {
    src: '/videos/xung_plasma.mp4',
    start: 0,
    end: 6.2,
  },
  xung_emp: {
    src: '/videos/thien_thach_and_emp.mp4',
    start: 9.75,
    end: 19.3,
  },
  ho_den: {
    src: '/videos/ho_den.mp4',
    start: 0,
    end: 9.6,
  },
  cong_khong_gian: {
    src: '/videos/cong_khong_gian.mp4',
    start: 0,
    end: 9.6,
  },
};

function loadVideoPref() {
  try {
    const raw = window.localStorage?.getItem(VIDEO_PREF_KEY);
    if (raw === '0') return false;
  } catch {}
  return true;
}

export class SkillCutIn {
  constructor() {
    this.activeEl = null;
    this.activeVideo = null;
    this.cleanupTimer = null;
    this.safetyTimer = null;
    this.videoEnabled = loadVideoPref();
    this.onDoneCallback = null;
  }

  isVideoEnabled() {
    return this.videoEnabled;
  }

  setVideoEnabled(enabled) {
    this.videoEnabled = Boolean(enabled);
    try {
      window.localStorage?.setItem(VIDEO_PREF_KEY, this.videoEnabled ? '1' : '0');
    } catch {}
    return this.videoEnabled;
  }

  /**
   * Hiển thị Cut-in Video điện ảnh (nếu bật & có video) hoặc Cut-in Thẻ Bài động 0.85s.
   * Trả về { isVideo: boolean } để caller biết có giữ VFX 3D đợi kết thúc video không.
   */
  play(factionId, skillSlot = 1, { onComplete = null, skillId = null } = {}) {
    const faction = FACTIONS[factionId];
    if (!faction) {
      onComplete?.();
      return { isVideo: false };
    }
    const skillDef = getSkillDef(factionId, skillSlot);
    const resolvedSkillId = skillId || skillDef?.id || null;
    const videoCfg = resolvedSkillId ? SKILL_VIDEO_MAP[resolvedSkillId] : null;

    this.clear(true);
    this.onDoneCallback = onComplete;

    if (this.videoEnabled && videoCfg) {
      this.playVideoCutIn(faction, skillDef, videoCfg);
      return { isVideo: true };
    }

    this.playCardCutIn(faction, skillDef);
    return { isVideo: false };
  }

  playVideoCutIn(faction, skillDef, videoCfg) {
    const startSec = Math.max(0, Number(videoCfg.start) || 0);
    const endSec = Math.max(startSec + 1.5, Number(videoCfg.end) || startSec + 9.5);
    const clipDuration = endSec - startSec;

    const overlay = document.createElement('div');
    overlay.className = 'skill-video-overlay';
    overlay.style.setProperty('--cutin-color', faction.hexColor);

    overlay.innerHTML = `
      <div class="skill-video-aura"></div>
      <div class="skill-video-frame">
        <video
          class="skill-video-el"
          playsinline
          webkit-playsinline
          preload="auto"
        ></video>
        <div class="skill-video-top-badge">
          <span>${skillDef?.icon || faction.icon}</span>
          <span>${skillDef?.name || faction.ultimateName}</span>
        </div>
        <div class="skill-video-progress-track">
          <div class="skill-video-progress-fill" style="width:0%"></div>
        </div>
      </div>
      <button type="button" class="btn btn-ghost skill-video-skip-btn">
        ⏭ Bỏ qua
      </button>
    `;

    document.body.appendChild(overlay);
    this.activeEl = overlay;

    const video = overlay.querySelector('video');
    const progressFill = overlay.querySelector('.skill-video-progress-fill');
    const skipBtn = overlay.querySelector('.skill-video-skip-btn');
    this.activeVideo = video;

    audioManager.setBgmDucking(true);

    const muted = audioManager.isMuted();
    const sfxVol = audioManager.getSfxVolume();
    video.muted = muted;
    video.volume = Math.max(0.25, Math.min(1, sfxVol > 0 ? sfxVol * 1.18 : 0.75));
    video.src = videoCfg.src;

    let finished = false;
    const finishVideo = () => {
      if (finished) return;
      finished = true;
      overlay.classList.add('fade-out');
      audioManager.setBgmDucking(false);

      const cb = this.onDoneCallback;
      this.onDoneCallback = null;

      this.cleanupTimer = setTimeout(() => {
        this.clear(false);
        cb?.();
      }, 240);
    };

    const startPlayback = () => {
      if (finished) return;
      if (startSec > 0 && Math.abs(video.currentTime - startSec) > 0.25) {
        try {
          video.currentTime = startSec;
        } catch {}
      }
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          // Nếu trình duyệt chặn autoplay có tiếng, tự động phát dạng muted để không bao giờ đứng hình
          if (finished) return;
          video.muted = true;
          video.play().catch(() => {
            this.clear(false);
            this.playCardCutIn(faction, skillDef);
          });
        });
      }
    };

    video.addEventListener(
      'loadedmetadata',
      () => {
        if (startSec > 0) {
          try {
            video.currentTime = startSec;
          } catch {}
        }
        startPlayback();
      },
      { once: true }
    );

    video.addEventListener('timeupdate', () => {
      if (finished) return;
      const elapsed = Math.max(0, video.currentTime - startSec);
      const pct = Math.max(0, Math.min(100, (elapsed / clipDuration) * 100));
      if (progressFill) progressFill.style.width = `${pct.toFixed(1)}%`;
      if (video.currentTime >= endSec - 0.06) {
        finishVideo();
      }
    });

    video.addEventListener('ended', finishVideo, { once: true });
    video.addEventListener(
      'error',
      () => {
        if (finished) return;
        finished = true;
        audioManager.setBgmDucking(false);
        const cb = this.onDoneCallback;
        this.onDoneCallback = null;
        this.clear(false);
        this.onDoneCallback = cb;
        this.playCardCutIn(faction, skillDef);
      },
      { once: true }
    );

    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      finishVideo();
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.classList.contains('skill-video-aura')) {
        finishVideo();
      }
    });

    // Cơ chế an toàn tuyệt đối (không bao giờ kẹt overlay nếu mạng yếu)
    this.safetyTimer = setTimeout(() => {
      finishVideo();
    }, Math.round((clipDuration + 2.6) * 1000));
  }

  playCardCutIn(faction, skillDef) {
    const cardImage = skillDef?.cardImage || faction.cardImage;

    const overlay = document.createElement('div');
    overlay.className = 'skill-cutin-overlay';
    overlay.style.setProperty('--cutin-color', faction.hexColor);

    overlay.innerHTML = `
      <div class="skill-cutin-slash"></div>
      <div class="skill-cutin-card-wrap" style="background: linear-gradient(155deg, ${faction.hexColor}cc, #090e1c 82%);">
        <div class="skill-cutin-fallback">
          <div class="skill-cutin-fallback-icon">${skillDef?.icon || faction.icon}</div>
          <div class="skill-cutin-fallback-faction">${faction.shortName}</div>
          <div class="skill-cutin-fallback-name">${skillDef?.name || faction.ultimateName}</div>
        </div>
        <img src="${cardImage}" alt="${skillDef?.name || faction.ultimateName}" onerror="this.style.display='none'" />
      </div>
    `;

    document.body.appendChild(overlay);
    this.activeEl = overlay;

    const cb = this.onDoneCallback;
    this.onDoneCallback = null;
    if (cb) {
      setTimeout(() => cb(), 220);
    }

    this.cleanupTimer = setTimeout(() => {
      this.clear(false);
    }, 860);
  }

  clear(invokePending = false) {
    if (this.cleanupTimer) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    if (this.safetyTimer) {
      clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
    if (this.activeVideo) {
      try {
        this.activeVideo.pause();
        this.activeVideo.removeAttribute('src');
        this.activeVideo.load();
      } catch {}
      this.activeVideo = null;
    }
    audioManager.setBgmDucking(false);
    if (this.activeEl) {
      this.activeEl.remove();
      this.activeEl = null;
    }
    if (invokePending && this.onDoneCallback) {
      const cb = this.onDoneCallback;
      this.onDoneCallback = null;
      cb();
    }
  }
}
