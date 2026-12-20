/**
 * Hệ thống Âm Thanh Cao Cấp (Chặng 13C)
 * - Mở khóa AudioContext an toàn ở cú chạm/click đầu tiên (PC & Mobile).
 * - Ưu tiên phát file ngoài trong /audio/ (bgm_lobby.mp3, bgm_match.mp3, sfx_*.mp3/.ogg) nếu có.
 * - Fallback sang bộ Web Audio Synthesizer chất lượng cao: lọc LPF/BPF, phong bì ADSR mềm mại,
 *   lớp vang (reverb delay) nhẹ và BGM ngũ cung chill 2 sắc thái (Sảnh Chờ / Trong Trận).
 */

const MUTE_KEY = 'ccn3d_audio_muted';
const BGM_VOL_KEY = 'ccn3d_bgm_volume';
const SFX_VOL_KEY = 'ccn3d_sfx_volume';

const DEFAULT_BGM_VOLUME = 0.22; // Nhạc nền nhẹ 22% mặc định
const DEFAULT_SFX_VOLUME = 0.65; // SFX rõ ràng 65% mặc định

// Thang âm ngũ cung C Major Pentatonic dịu tai (C4..C6)
const PENTATONIC_LOBBY = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
const PENTATONIC_MATCH = [293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];

const LOBBY_CHORDS = [
  [130.81, 196.0, 246.94, 329.63], // Cmaj7
  [110.0, 164.81, 196.0, 261.63],  // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 246.94, 293.66, 392.0],  // G6
];

const MATCH_CHORDS = [
  [146.83, 220.0, 261.63, 329.63], // Dm9 feel
  [130.81, 196.0, 261.63, 329.63], // C add9
  [174.61, 220.0, 293.66, 349.23], // F6
  [196.0, 246.94, 329.63, 392.0],  // G6
];

function readFloatPref(key, fallback) {
  try {
    const raw = window.localStorage?.getItem(key);
    if (raw !== null && raw !== undefined && raw !== '') {
      const val = Number(raw);
      if (Number.isFinite(val)) return Math.max(0, Math.min(1, val));
    }
  } catch {}
  return fallback;
}

class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.reverbSend = null;
    this.bgmGain = null;
    this.bgmLayerGain = null;

    this.muted = this.loadMutePref();
    this.bgmVolume = readFloatPref(BGM_VOL_KEY, DEFAULT_BGM_VOLUME);
    this.sfxVolume = readFloatPref(SFX_VOL_KEY, DEFAULT_SFX_VOLUME);
    this.bgmDucked = false;
    this.unlocked = false;

    this.bgmMode = 'lobby'; // 'lobby' | 'match'
    this.bgmRunning = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.customBgmAudio = null;
    this.customBgmUrl = null;
    this.customBgmModeLoaded = new Map(); // mode -> string|null

    /** @type {Map<string, AudioBuffer | null>} */
    this.customBuffers = new Map();
    this.pendingCustomLoads = new Set();

    // Bộ đếm bước nhảy liên tiếp để tăng nhẹ cao độ nghe vui tai
    this.hopCombo = 0;
    this.lastHopAt = 0;

    this.bindUnlockListeners();
  }

  loadMutePref() {
    try {
      return window.localStorage?.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  }

  savePref(key, value) {
    try {
      window.localStorage?.setItem(key, String(value));
    } catch {}
  }

  bindUnlockListeners() {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      this.unlocked = true;
      if (this.customBgmAudio && this.customBgmAudio.paused && !this.muted && this.bgmVolume > 0.005) {
        this.customBgmAudio.play().catch(() => {});
      } else if (!this.bgmRunning) {
        this.setBgmMode(this.bgmMode);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master Bus
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1.0;
    this.masterGain.connect(ctx.destination);

    // SFX Bus + Subtle Filtered Reverb Delay (tạo chiều sâu không bị khô hay chói)
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;
    this.sfxGain.connect(this.masterGain);

    const delay = ctx.createDelay(0.5);
    delay.delayTime.value = 0.145;
    const fbFilter = ctx.createBiquadFilter();
    fbFilter.type = 'lowpass';
    fbFilter.frequency.value = 2100;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.22;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.18;

    this.sfxGain.connect(delay);
    delay.connect(fbFilter);
    fbFilter.connect(feedback);
    feedback.connect(delay);
    fbFilter.connect(wetGain);
    wetGain.connect(this.masterGain);

    // BGM Bus (đi qua bộ lọc Low-pass 850Hz luôn êm dịu làm nền)
    const bgmLpf = ctx.createBiquadFilter();
    bgmLpf.type = 'lowpass';
    bgmLpf.frequency.value = 850;
    bgmLpf.Q.value = 0.6;

    this.bgmGain = ctx.createGain();
    this.bgmGain.gain.value = this.bgmVolume;

    this.bgmLayerGain = ctx.createGain();
    this.bgmLayerGain.gain.value = 1.0;

    this.bgmLayerGain.connect(bgmLpf);
    bgmLpf.connect(this.bgmGain);
    this.bgmGain.connect(this.masterGain);

    return ctx;
  }

  // ================= PUBLIC VOLUME & MUTE CONTROLS =================
  isMuted() {
    return this.muted;
  }

  getBgmVolume() {
    return this.bgmVolume;
  }

  getSfxVolume() {
    return this.sfxVolume;
  }

  toggleMute() {
    this.muted = !this.muted;
    this.savePref(MUTE_KEY, this.muted ? '1' : '0');
    const ctx = this.ensureContext();
    if (this.masterGain && ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1.0, ctx.currentTime, 0.03);
    }
    if (this.customBgmAudio) {
      this.customBgmAudio.muted = this.muted;
      if (!this.muted && this.bgmVolume > 0.005 && this.customBgmAudio.paused) {
        this.customBgmAudio.play().catch(() => {});
      }
    }
    return this.muted;
  }

  setBgmVolume(vol) {
    this.bgmVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    this.savePref(BGM_VOL_KEY, this.bgmVolume.toFixed(2));
    this.applyEffectiveBgmVolume();
    if (this.customBgmAudio && this.bgmVolume > 0.005 && !this.muted && this.customBgmAudio.paused && this.unlocked) {
      this.customBgmAudio.play().catch(() => {});
    }
    return this.bgmVolume;
  }

  setBgmDucking(ducked) {
    this.bgmDucked = Boolean(ducked);
    this.applyEffectiveBgmVolume();
  }

  applyEffectiveBgmVolume() {
    const effective = this.bgmDucked ? this.bgmVolume * 0.16 : this.bgmVolume;
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(effective, this.ctx.currentTime, 0.08);
    }
    if (this.customBgmAudio) {
      this.customBgmAudio.volume = Math.max(0, Math.min(1, effective));
    }
  }

  setSfxVolume(vol) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    this.savePref(SFX_VOL_KEY, this.sfxVolume.toFixed(2));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
    return this.sfxVolume;
  }

  // ================= BGM ENGINE (CUSTOM MP3 THEME + CHILL PENTATONIC FALLBACK) =================
  async tryAttachCustomBgm(mode) {
    if (this.customBgmModeLoaded.has(mode)) {
      return this.customBgmModeLoaded.get(mode);
    }
    const candidates = [
      `/audio/bgm_${mode}.mp3`,
      `/audio/bgm_${mode}.ogg`,
      '/audio/bgm_theme.mp3',
      '/audio/bgm_theme.ogg',
    ];
    for (const url of candidates) {
      try {
        const res = await fetch(url, { method: 'HEAD' });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && !ct.includes('text/html')) {
          this.customBgmModeLoaded.set(mode, url);
          return url;
        }
      } catch {}
    }
    this.customBgmModeLoaded.set(mode, null);
    return null;
  }

  async setBgmMode(mode = 'lobby') {
    const nextMode = mode === 'match' ? 'match' : 'lobby';
    const sameMode = this.bgmMode === nextMode;
    this.bgmMode = nextMode;

    const customUrl = await this.tryAttachCustomBgm(nextMode);
    if (customUrl) {
      this.stopSynthBgmTimer();
      // Nếu Sảnh Chờ và Trong Trận dùng chung 1 bài (bgm_theme.mp3) -> phát nối liền mượt không bị ngắt đoạn!
      if (this.customBgmAudio && this.customBgmUrl === customUrl) {
        this.customBgmAudio.volume = this.bgmVolume;
        this.customBgmAudio.muted = this.muted;
        if (this.unlocked && !this.muted && this.bgmVolume > 0.005 && this.customBgmAudio.paused) {
          this.customBgmAudio.play().catch(() => {});
        }
        this.bgmRunning = true;
        return;
      }

      if (this.customBgmAudio) {
        this.customBgmAudio.pause();
      }
      const el = new Audio(customUrl);
      el.loop = true;
      el.preload = 'auto';
      el.volume = this.bgmVolume;
      el.muted = this.muted;
      if (this.unlocked && !this.muted && this.bgmVolume > 0.005) {
        el.play().catch(() => {});
      }
      this.customBgmAudio = el;
      this.customBgmUrl = customUrl;
      this.bgmRunning = true;
      return;
    }

    if (sameMode && this.bgmRunning) return;

    // Crossfade mượt ~1.5s giữa nhạc Sảnh Chờ và nhạc Trong Trận (chế độ synth dự phòng)
    if (this.ctx && this.bgmLayerGain) {
      const now = this.ctx.currentTime;
      this.bgmLayerGain.gain.cancelScheduledValues(now);
      this.bgmLayerGain.gain.setValueAtTime(this.bgmLayerGain.gain.value, now);
      this.bgmLayerGain.gain.linearRampToValueAtTime(0.08, now + 0.65);
      this.bgmLayerGain.gain.linearRampToValueAtTime(1.0, now + 1.55);
    }

    if (this.customBgmAudio) {
      this.customBgmAudio.pause();
      this.customBgmAudio = null;
      this.customBgmUrl = null;
    }

    if (this.unlocked) {
      this.startBgmLoop();
    }
  }

  stopSynthBgmTimer() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  startBgmLoop() {
    if (!this.ctx || !this.bgmLayerGain || this.customBgmAudio) return;
    this.stopSynthBgmTimer();
    this.bgmRunning = true;

    // Phát 1 nhịp pad mở đầu nhẹ nhàng
    this.scheduleBgmTick();
    this.bgmTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.bgmVolume <= 0.005) {
        return;
      }
      this.scheduleBgmTick();
    }, 1350);
  }

  scheduleBgmTick() {
    if (!this.ctx || !this.bgmLayerGain) return;
    const isMatch = this.bgmMode === 'match';
    const step = this.bgmStep++;
    const chords = isMatch ? MATCH_CHORDS : LOBBY_CHORDS;
    const scale = isMatch ? PENTATONIC_MATCH : PENTATONIC_LOBBY;

    // Cứ mỗi 4 nhịp đánh 1 hợp âm pad cực mềm (ADSR 0.9s attack -> 4.6s release)
    if (step % 4 === 0) {
      const chord = chords[Math.floor(step / 4) % chords.length];
      for (let i = 0; i < chord.length; i++) {
        this.playBgmPadNote(chord[i], 5.4, i === 0 ? 0.14 : 0.09, i === 0 ? 'sine' : 'triangle');
      }
    }

    // Nốt giai điệu ngũ cung rải thưa, thư giãn
    const shouldPluck = isMatch ? step % 2 === 0 || Math.random() < 0.45 : step % 2 === 0;
    if (shouldPluck) {
      const noteFreq = scale[(step * 3 + Math.floor(Math.random() * 3)) % scale.length];
      this.playBgmPluckNote(noteFreq, isMatch ? 1.5 : 2.1, isMatch ? 0.11 : 0.09);
    }

    // Trong trận: thêm tiếng gõ gỗ cực nhẹ dịu giữ nhịp vui tươi (không dồn dập)
    if (isMatch && step % 2 === 1) {
      this.playBgmSoftWoodPulse(0.055);
    }
  }

  playBgmPadNote(freq, duration, peakVol, type = 'sine') {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakVol, now + 0.95);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.bgmLayerGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  playBgmPluckNote(freq, duration, peakVol) {
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.02;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakVol, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.bgmLayerGain);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  playBgmSoftWoodPulse(peakVol) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.07);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakVol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.bgmLayerGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  // ================= CUSTOM FILE LOADER FOR SFX =================
  preloadCustom(name) {
    if (this.customBuffers.has(name) || this.pendingCustomLoads.has(name)) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.pendingCustomLoads.add(name);
    const urls = [`/audio/sfx_${name}.mp3`, `/audio/${name}.mp3`, `/audio/sfx_${name}.ogg`];

    (async () => {
      for (const url of urls) {
        try {
          const res = await fetch(url);
          const ct = res.headers.get('content-type') || '';
          if (!res.ok || ct.includes('text/html')) continue;
          const buf = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(buf);
          this.customBuffers.set(name, decoded);
          return;
        } catch {}
      }
      this.customBuffers.set(name, null);
    })().finally(() => {
      this.pendingCustomLoads.delete(name);
    });
  }

  tryPlayCustom(name) {
    const buffer = this.customBuffers.get(name);
    if (!buffer || !this.ctx || !this.sfxGain) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.sfxGain);
    src.start();
    return true;
  }

  // ================= SMOOTH FILTERED SYNTH PRIMITIVES =================
  createNoiseBuffer(durationSec) {
    const ctx = this.ctx;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Phát nốt mềm mại đi qua bộ lọc Low-Pass + phong bì ADSR không bị tiếng click/pop.
   * Chỉ dùng 'sine' hoặc 'triangle' (tuyệt đối không dùng sóng vuông/răng cưa chói tai).
   */
  playSoftTone({
    freqStart,
    freqEnd = freqStart,
    duration = 0.2,
    type = 'sine',
    volume = 0.25,
    delay = 0,
    attack = 0.012,
    lpfFreq = 3200,
  }) {
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type === 'triangle' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(Math.max(24, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), now + duration);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lpfFreq, now);
    filter.Q.value = 0.7;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(attack, duration * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  playFilteredNoise({
    duration = 0.2,
    freqStart = 1200,
    freqEnd = freqStart,
    filterType = 'bandpass',
    q = 1.4,
    volume = 0.18,
    delay = 0,
    attack = 0.008,
  }) {
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(duration + 0.03);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(attack, duration * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  // ================= MAIN SFX ROUTER =================
  play(name) {
    if (this.muted || this.sfxVolume <= 0.005) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    this.preloadCustom(name);
    if (this.tryPlayCustom(name)) return;

    switch (name) {
      // 1. Lắc & nảy xúc xắc: 5–6 tiếng lách cách gỗ ngắn tự nhiên nhịp giảm dần
      case 'dice': {
        const offsets = [0, 0.065, 0.145, 0.24, 0.355, 0.485];
        offsets.forEach((delay, idx) => {
          const woodFreq = 920 + Math.random() * 580 - idx * 45;
          const vol = Math.max(0.08, 0.24 - idx * 0.025);
          this.playFilteredNoise({
            duration: 0.042,
            freqStart: woodFreq,
            freqEnd: woodFreq * 0.85,
            filterType: 'bandpass',
            q: 3.2,
            volume: vol,
            delay,
            attack: 0.003,
          });
          this.playSoftTone({
            freqStart: woodFreq * 0.9,
            freqEnd: woodFreq * 0.65,
            duration: 0.048,
            type: 'triangle',
            volume: vol * 0.55,
            delay,
            attack: 0.004,
            lpfFreq: 2200,
          });
        });
        break;
      }

      // 2. Ra 6 nút / Đôi / 1-6: Hợp âm chuông pha lê ấm áp C5 -> E5 -> G5 -> C6
      case 'dice_six': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, idx) => {
          this.playSoftTone({
            freqStart: f,
            duration: 0.38,
            type: 'sine',
            volume: 0.2,
            delay: idx * 0.075,
            attack: 0.01,
            lpfFreq: 3600,
          });
          this.playSoftTone({
            freqStart: f * 2,
            duration: 0.22,
            type: 'triangle',
            volume: 0.05,
            delay: idx * 0.075,
            attack: 0.01,
            lpfFreq: 3200,
          });
        });
        break;
      }

      // 3. Ngựa nhảy từng bước: tiếng "bộp" gỗ tròn trầm ấm tăng nhẹ cao độ dần
      case 'hop': {
        const nowMs = Date.now();
        if (nowMs - this.lastHopAt > 650) {
          this.hopCombo = 0;
        } else {
          this.hopCombo = Math.min(8, this.hopCombo + 1);
        }
        this.lastHopAt = nowMs;
        const pitchMult = 1 + this.hopCombo * 0.048;

        this.playSoftTone({
          freqStart: 220 * pitchMult,
          freqEnd: 95 * pitchMult,
          duration: 0.075,
          type: 'sine',
          volume: 0.28,
          attack: 0.005,
          lpfFreq: 1200,
        });
        this.playFilteredNoise({
          duration: 0.03,
          freqStart: 780 * pitchMult,
          filterType: 'bandpass',
          q: 2.8,
          volume: 0.09,
          attack: 0.003,
        });
        break;
      }

      // 4. Đá ngựa về chuồng: Sub-bass thump chắc + whoosh bay lên + âm rơi hài hước nhẹ
      case 'kick': {
        this.playSoftTone({
          freqStart: 135,
          freqEnd: 40,
          duration: 0.24,
          type: 'sine',
          volume: 0.42,
          attack: 0.006,
          lpfFreq: 450,
        });
        this.playFilteredNoise({
          duration: 0.32,
          freqStart: 360,
          freqEnd: 1550,
          filterType: 'bandpass',
          q: 1.3,
          volume: 0.2,
          delay: 0.05,
          attack: 0.02,
        });
        // Giai điệu vui tai nhẹ lúc rơi về chuồng
        this.playSoftTone({
          freqStart: 480,
          freqEnd: 240,
          duration: 0.26,
          type: 'triangle',
          volume: 0.14,
          delay: 0.18,
          attack: 0.015,
          lpfFreq: 1800,
        });
        this.playSoftTone({
          freqStart: 240,
          freqEnd: 310,
          duration: 0.14,
          type: 'sine',
          volume: 0.12,
          delay: 0.45,
          attack: 0.01,
          lpfFreq: 1400,
        });
        break;
      }

      // 5. Về đích / Chiến thắng / Nhận quà: hợp âm rải đàn harp/chuông sang trọng
      case 'home_enter': {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this.playSoftTone({
            freqStart: f,
            duration: 0.42,
            type: 'sine',
            volume: 0.19,
            delay: idx * 0.065,
            attack: 0.012,
            lpfFreq: 3200,
          });
        });
        break;
      }

      case 'victory': {
        const arpeggio = [392.0, 523.25, 659.25, 783.99, 1046.5, 1318.5];
        arpeggio.forEach((f, idx) => {
          this.playSoftTone({
            freqStart: f,
            duration: 0.65,
            type: 'sine',
            volume: 0.22,
            delay: idx * 0.09,
            attack: 0.015,
            lpfFreq: 3400,
          });
          this.playSoftTone({
            freqStart: f * 0.5,
            duration: 0.7,
            type: 'triangle',
            volume: 0.08,
            delay: idx * 0.09,
            attack: 0.02,
            lpfFreq: 1600,
          });
        });
        break;
      }

      // 6. 8 Tuyệt Kỹ 4 Phe (lọc mượt, êm tai, giàu sắc thái nguyên tố)
      case 'van_kiem': {
        // Tu Tiên 1: Chuông ngọc & gió kiếm lướt
        this.playFilteredNoise({
          duration: 0.36,
          freqStart: 1900,
          freqEnd: 650,
          filterType: 'bandpass',
          q: 2.2,
          volume: 0.18,
        });
        [783.99, 1046.5, 1318.5].forEach((f, i) => {
          this.playSoftTone({
            freqStart: f,
            freqEnd: f * 1.02,
            duration: 0.52,
            type: 'sine',
            volume: 0.16,
            delay: 0.08 + i * 0.075,
            attack: 0.01,
            lpfFreq: 3000,
          });
        });
        break;
      }

      case 'bat_quai': {
        // Tu Tiên 2: Tiếng chuông đồng thiền định ngân vang
        [392.0, 587.33, 783.99].forEach((f, i) => {
          this.playSoftTone({
            freqStart: f,
            duration: 0.78,
            type: 'sine',
            volume: 0.18 - i * 0.03,
            delay: i * 0.06,
            attack: 0.025,
            lpfFreq: 2400,
          });
        });
        break;
      }

      case 'thien_thach': {
        // Sử Thi 1: Tiếng rền lửa trầm ấm & thiên thạch giáng
        this.playFilteredNoise({
          duration: 0.52,
          freqStart: 580,
          freqEnd: 180,
          filterType: 'lowpass',
          q: 0.9,
          volume: 0.28,
        });
        this.playSoftTone({
          freqStart: 118,
          freqEnd: 38,
          duration: 0.55,
          type: 'sine',
          volume: 0.42,
          delay: 0.18,
          attack: 0.012,
          lpfFreq: 360,
        });
        this.playSoftTone({
          freqStart: 165,
          freqEnd: 52,
          duration: 0.42,
          type: 'triangle',
          volume: 0.18,
          delay: 0.2,
          attack: 0.015,
          lpfFreq: 520,
        });
        break;
      }

      case 'dia_liet': {
        // Sử Thi 2: Chấn động đất đá trầm & dòng nham thạch sôi
        this.playSoftTone({
          freqStart: 105,
          freqEnd: 42,
          duration: 0.44,
          type: 'sine',
          volume: 0.36,
          attack: 0.012,
          lpfFreq: 380,
        });
        this.playFilteredNoise({
          duration: 0.42,
          freqStart: 320,
          freqEnd: 680,
          filterType: 'lowpass',
          q: 1.1,
          volume: 0.22,
          delay: 0.06,
        });
        break;
      }

      case 'xung_plasma': {
        // Robot 1: Tiếng nạp năng lượng sci-fi mượt mà không chói
        this.playSoftTone({
          freqStart: 260,
          freqEnd: 880,
          duration: 0.38,
          type: 'triangle',
          volume: 0.2,
          attack: 0.02,
          lpfFreq: 2100,
        });
        this.playSoftTone({
          freqStart: 520,
          freqEnd: 1120,
          duration: 0.32,
          type: 'sine',
          volume: 0.15,
          delay: 0.06,
          attack: 0.018,
          lpfFreq: 2600,
        });
        this.playFilteredNoise({
          duration: 0.26,
          freqStart: 1400,
          freqEnd: 2400,
          filterType: 'bandpass',
          q: 2.5,
          volume: 0.1,
          delay: 0.1,
        });
        break;
      }

      case 'xung_emp': {
        // Robot 2: Xung sóng điện từ hạ tần mượt + tiếng tĩnh điện dịu
        this.playSoftTone({
          freqStart: 520,
          freqEnd: 88,
          duration: 0.48,
          type: 'sine',
          volume: 0.28,
          attack: 0.015,
          lpfFreq: 1600,
        });
        this.playFilteredNoise({
          duration: 0.34,
          freqStart: 1350,
          freqEnd: 520,
          filterType: 'bandpass',
          q: 2.0,
          volume: 0.14,
          delay: 0.08,
        });
        break;
      }

      case 'ho_den': {
        // Vũ Trụ 1: Ngân hà sâu lắng hút trầm rồi bùng ngân
        this.playSoftTone({
          freqStart: 165,
          freqEnd: 55,
          duration: 0.72,
          type: 'sine',
          volume: 0.32,
          attack: 0.06,
          lpfFreq: 600,
        });
        this.playSoftTone({
          freqStart: 330,
          freqEnd: 148,
          duration: 0.65,
          type: 'triangle',
          volume: 0.12,
          delay: 0.05,
          attack: 0.08,
          lpfFreq: 900,
        });
        this.playSoftTone({
          freqStart: 587.33,
          freqEnd: 440,
          duration: 0.55,
          type: 'sine',
          volume: 0.11,
          delay: 0.28,
          attack: 0.04,
          lpfFreq: 2200,
        });
        break;
      }

      case 'cong_khong_gian': {
        // Vũ Trụ 2: Cổng dịch chuyển huyền ảo lướt lên xuống
        this.playSoftTone({
          freqStart: 310,
          freqEnd: 740,
          duration: 0.32,
          type: 'sine',
          volume: 0.2,
          attack: 0.025,
          lpfFreq: 2400,
        });
        this.playSoftTone({
          freqStart: 740,
          freqEnd: 440,
          duration: 0.44,
          type: 'sine',
          volume: 0.18,
          delay: 0.26,
          attack: 0.02,
          lpfFreq: 2400,
        });
        this.playSoftTone({
          freqStart: 620,
          freqEnd: 987.77,
          duration: 0.38,
          type: 'triangle',
          volume: 0.08,
          delay: 0.28,
          attack: 0.02,
          lpfFreq: 2200,
        });
        break;
      }

      // 7. Sự kiện / Thông báo / UI Click / Emote
      case 'event': {
        [440, 587.33, 659.25, 880].forEach((f, idx) => {
          this.playSoftTone({
            freqStart: f,
            duration: 0.36,
            type: 'sine',
            volume: 0.17,
            delay: idx * 0.07,
            attack: 0.012,
            lpfFreq: 2800,
          });
        });
        break;
      }

      case 'notify': {
        this.playSoftTone({
          freqStart: 587.33,
          duration: 0.16,
          type: 'sine',
          volume: 0.16,
          attack: 0.01,
          lpfFreq: 2600,
        });
        this.playSoftTone({
          freqStart: 880,
          duration: 0.24,
          type: 'sine',
          volume: 0.16,
          delay: 0.08,
          attack: 0.01,
          lpfFreq: 2600,
        });
        break;
      }

      case 'wormhole_warp': {
        // Âm thanh hút không gian & tăng tốc ánh sáng êm tai (sub-bass + band-pass whoosh + hợp âm pha lê)
        this.playSoftTone({
          freqStart: 68,
          freqEnd: 210,
          duration: 2.35,
          type: 'sine',
          volume: 0.24,
          attack: 0.35,
          lpfFreq: 420,
        });
        this.playSoftTone({
          freqStart: 140,
          freqEnd: 520,
          duration: 2.2,
          type: 'triangle',
          volume: 0.14,
          delay: 0.15,
          attack: 0.4,
          lpfFreq: 950,
        });
        this.playFilteredNoise({
          duration: 2.3,
          freqStart: 220,
          freqEnd: 1600,
          filterType: 'bandpass',
          q: 1.8,
          volume: 0.16,
          delay: 0.08,
          attack: 0.35,
        });
        // Hợp âm mở cổng lúc hạ cánh (~2.35s)
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
          this.playSoftTone({
            freqStart: freq,
            duration: 0.55,
            type: 'sine',
            volume: 0.15,
            delay: 2.2 + idx * 0.06,
            attack: 0.02,
            lpfFreq: 2600,
          });
        });
        break;
      }

      case 'realm_harvest': {
        [587.33, 739.99, 880, 1174.66].forEach((freq, idx) => {
          this.playSoftTone({
            freqStart: freq,
            duration: 0.32,
            type: 'sine',
            volume: 0.16,
            delay: idx * 0.055,
            attack: 0.01,
            lpfFreq: 2800,
          });
        });
        break;
      }

      case 'emote': {
        this.playSoftTone({
          freqStart: 420,
          freqEnd: 690,
          duration: 0.12,
          type: 'sine',
          volume: 0.15,
          attack: 0.008,
          lpfFreq: 2400,
        });
        break;
      }

      case 'click':
      default: {
        this.playSoftTone({
          freqStart: 480,
          freqEnd: 320,
          duration: 0.045,
          type: 'sine',
          volume: 0.12,
          attack: 0.004,
          lpfFreq: 1800,
        });
        break;
      }
    }
  }
}

export const audioManager = new AudioManager();
