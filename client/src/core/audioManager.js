const MUTE_STORAGE_KEY = 'ccn3d_audio_muted';

class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.muted = this.loadMutePref();
    this.unlocked = false;

    /** @type {Map<string, AudioBuffer | null>} */
    this.customBuffers = new Map();
    this.pendingCustomLoads = new Set();

    this.bindUnlockListeners();
  }

  loadMutePref() {
    try {
      return window.localStorage?.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  saveMutePref() {
    try {
      window.localStorage?.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }

  bindUnlockListeners() {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.45;
    this.masterGain.connect(this.ctx.destination);
    return this.ctx;
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    this.saveMutePref();
    this.ensureContext();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  /**
   * Thử nạp âm thanh tùy chỉnh từ /audio/<name>.mp3 nếu người dùng đặt file sau này.
   */
  preloadCustom(name) {
    if (this.customBuffers.has(name) || this.pendingCustomLoads.has(name)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.pendingCustomLoads.add(name);
    const url = `/audio/${name}.mp3`;
    fetch(url)
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || ct.includes('text/html')) throw new Error('not found');
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        this.customBuffers.set(name, decoded);
      })
      .catch(() => {
        this.customBuffers.set(name, null);
      })
      .finally(() => {
        this.pendingCustomLoads.delete(name);
      });
  }

  tryPlayCustom(name) {
    const buffer = this.customBuffers.get(name);
    if (!buffer || !this.ctx || !this.masterGain) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.masterGain);
    src.start();
    return true;
  }

  createNoiseBuffer(durationSec) {
    const ctx = this.ctx;
    const sampleCount = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  playTone(freqStart, freqEnd, duration, type = 'sine', volume = 0.3, delay = 0) {
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playNoise(duration, filterFreq, volume = 0.25, delay = 0, filterType = 'bandpass') {
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(duration);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  play(name) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!this.customBuffers.has(name)) {
      this.preloadCustom(name);
    }
    if (this.tryPlayCustom(name)) return;

    switch (name) {
      case 'dice': {
        // Tiếng lắc & 2 nhịp rơi nảy xúc xắc
        this.playNoise(0.07, 1800, 0.24, 0);
        this.playNoise(0.06, 2200, 0.2, 0.12);
        this.playTone(320, 140, 0.08, 'triangle', 0.22, 0.42);
        this.playTone(390, 170, 0.07, 'triangle', 0.18, 0.56);
        this.playTone(460, 220, 0.06, 'triangle', 0.14, 0.68);
        break;
      }

      case 'hop': {
        this.playTone(380, 620, 0.09, 'sine', 0.22, 0);
        break;
      }

      case 'kick': {
        // Va chạm mạnh + tiếng bay vút
        this.playTone(170, 42, 0.28, 'sawtooth', 0.42, 0);
        this.playNoise(0.22, 950, 0.36, 0, 'lowpass');
        this.playTone(680, 220, 0.32, 'triangle', 0.22, 0.08);
        break;
      }

      case 'van_kiem': {
        // Tiếng phi kiếm reo thanh cao xếp lớp
        const notes = [1180, 1480, 1760, 2093, 1568, 2349];
        notes.forEach((f, idx) => {
          this.playTone(f, f * 0.92, 0.35, 'triangle', 0.2, idx * 0.065);
        });
        this.playNoise(0.28, 3600, 0.18, 0.18, 'highpass');
        break;
      }

      case 'thien_thach': {
        // Thiên thạch rơi rít + vụ nổ dung nham trầm hùng
        this.playTone(540, 95, 0.45, 'sawtooth', 0.22, 0);
        this.playNoise(0.45, 700, 0.22, 0, 'bandpass');
        this.playTone(130, 32, 0.75, 'sawtooth', 0.5, 0.38);
        this.playNoise(0.68, 420, 0.48, 0.38, 'lowpass');
        break;
      }

      case 'xung_plasma': {
        // Tiếng xung điện tử & phóng tốc Sci-Fi
        this.playTone(260, 1520, 0.24, 'sawtooth', 0.26, 0);
        this.playTone(880, 2200, 0.22, 'square', 0.15, 0.08);
        this.playNoise(0.25, 2800, 0.24, 0.05, 'bandpass');
        this.playTone(420, 120, 0.28, 'sine', 0.3, 0.26);
        break;
      }

      case 'ho_den': {
        // Tiếng hút trầm không gian xoắn ốc sâu
        this.playTone(220, 48, 0.85, 'sine', 0.42, 0);
        this.playTone(145, 36, 0.9, 'triangle', 0.34, 0.06);
        this.playNoise(0.7, 340, 0.26, 0.05, 'lowpass');
        this.playTone(620, 140, 0.55, 'sine', 0.18, 0.2);
        break;
      }

      case 'bat_quai': {
        // Tiếng chuông bát quái vàng ngọc + cộng hưởng hộ thuẫn
        this.playTone(528, 528, 0.55, 'sine', 0.3, 0);
        this.playTone(792, 1056, 0.45, 'triangle', 0.22, 0.06);
        this.playTone(264, 396, 0.5, 'sine', 0.24, 0.1);
        break;
      }

      case 'dia_liet': {
        // Tiếng khắc ấn dung nham sôi & phun trào
        this.playTone(140, 46, 0.52, 'sawtooth', 0.38, 0);
        this.playNoise(0.45, 580, 0.35, 0.04, 'lowpass');
        this.playTone(320, 110, 0.3, 'triangle', 0.22, 0.12);
        break;
      }

      case 'xung_emp': {
        // Tiếng xung nhiễu EMP hạ tần & tĩnh điện
        this.playTone(1350, 140, 0.42, 'sawtooth', 0.26, 0);
        this.playNoise(0.32, 2400, 0.25, 0.05, 'bandpass');
        this.playTone(640, 90, 0.36, 'square', 0.14, 0.1);
        break;
      }

      case 'cong_khong_gian': {
        // Tiếng mở cổng dịch chuyển không gian lấp lánh
        this.playTone(310, 1180, 0.32, 'sine', 0.25, 0);
        this.playTone(620, 1560, 0.35, 'triangle', 0.2, 0.08);
        this.playTone(980, 1960, 0.28, 'sine', 0.18, 0.18);
        break;
      }

      case 'event': {
        // Hồi kèn thông báo sự kiện toàn bản đồ
        [440, 554.37, 659.25, 880].forEach((f, idx) => {
          this.playTone(f, f, 0.42, 'triangle', 0.25, idx * 0.09);
        });
        break;
      }

      case 'victory': {
        // Khúc khải hoàn chiến thắng
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
          this.playTone(f, f, 0.55, 'triangle', 0.28, idx * 0.11);
        });
        break;
      }

      case 'notify': {
        // Âm thanh chuông nhẹ thông báo mời phòng / tin nhắn riêng
        this.playTone(660, 880, 0.16, 'sine', 0.22, 0);
        this.playTone(880, 1174, 0.22, 'sine', 0.18, 0.11);
        break;
      }

      case 'emote': {
        // Tiếng pop ngắn vui tai khi thả chat nhanh / emote trong trận
        this.playTone(460, 780, 0.11, 'sine', 0.2, 0);
        break;
      }

      default:
        break;
    }
  }
}

export const audioManager = new AudioManager();
