import { authClient } from './authClient.js';
import { socketClient } from './socketClient.js';

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

class VoiceManager {
  constructor() {
    this.inVoice = false;
    this.micMuted = false;
    this.localStream = null;
    this.peers = new Map(); // socketId -> { pc, audioEl }
    this.analyserCtx = null;
    this.speakingTimer = null;
    this.isSpeaking = false;
    this.onStateChange = null;
    this.onPeerSpeaking = null;

    // Trạng thái ghi âm Voice Note (Chat Thế Giới & Chat 1-1)
    this.recorder = null;
    this.recordChunks = [];
    this.recordStartedAt = 0;
    this.recordAutoStopTimer = null;
    this.recordStream = null;

    this.bindSocketSignaling();
  }

  bindSocketSignaling() {
    socketClient.on('voice:peer_joined', ({ socketId }) => {
      // Người mới vào sẽ chủ động gửi Offer tới các peer đang có mặt để tránh glare
      if (!this.inVoice || !socketId || socketId === socketClient.id) return;
    });

    socketClient.on('voice:peer_left', ({ socketId }) => {
      this.closePeer(socketId);
    });

    socketClient.on('voice:signal', async ({ fromSocketId, data }) => {
      if (!this.inVoice || !fromSocketId || !data) return;
      let entry = this.peers.get(fromSocketId);
      if (!entry) {
        entry = await this.createPeerConnection(fromSocketId, false);
      }
      if (!entry) return;

      try {
        if (data.type === 'offer') {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(data));
          const answer = await entry.pc.createAnswer();
          await entry.pc.setLocalDescription(answer);
          socketClient.socket.emit('voice:signal', {
            targetSocketId: fromSocketId,
            data: entry.pc.localDescription,
          });
        } else if (data.type === 'answer') {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(data));
        } else if (data.candidate) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(data.candidate));
        }
      } catch (err) {
        console.warn('[Voice] signal err:', err?.message);
      }
    });

    socketClient.on('voice:speaking', ({ playerId, speaking }) => {
      this.onPeerSpeaking?.(playerId, Boolean(speaking));
    });
  }

  async createPeerConnection(targetSocketId, isInitiator) {
    if (!this.localStream || typeof RTCPeerConnection === 'undefined') return null;
    this.closePeer(targetSocketId);

    const pc = new RTCPeerConnection(ICE_CONFIG);
    for (const track of this.localStream.getTracks()) {
      pc.addTrack(track, this.localStream);
    }

    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.playsInline = true;
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);

    pc.ontrack = (evt) => {
      if (evt.streams?.[0]) {
        audioEl.srcObject = evt.streams[0];
        audioEl.play().catch(() => {});
      }
    };

    pc.onicecandidate = (evt) => {
      if (evt.candidate) {
        socketClient.socket.emit('voice:signal', {
          targetSocketId,
          data: { candidate: evt.candidate },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(targetSocketId);
      }
    };

    const entry = { pc, audioEl };
    this.peers.set(targetSocketId, entry);

    if (isInitiator) {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socketClient.socket.emit('voice:signal', {
          targetSocketId,
          data: pc.localDescription,
        });
      } catch (err) {
        console.warn('[Voice] offer err:', err?.message);
      }
    }

    return entry;
  }

  closePeer(socketId) {
    const entry = this.peers.get(socketId);
    if (!entry) return;
    try {
      entry.pc.close();
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    } catch {}
    this.peers.delete(socketId);
  }

  startSpeakingMonitor() {
    this.stopSpeakingMonitor();
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx || !this.localStream) return;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(this.localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      this.analyserCtx = ctx;

      this.speakingTimer = setInterval(() => {
        if (!this.inVoice || this.micMuted) {
          if (this.isSpeaking) {
            this.isSpeaking = false;
            socketClient.socket.emit('voice:speaking', { speaking: false });
            this.onPeerSpeaking?.(socketClient.id, false);
          }
          return;
        }
        analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length;
        const speakingNow = avg > 22;
        if (speakingNow !== this.isSpeaking) {
          this.isSpeaking = speakingNow;
          socketClient.socket.emit('voice:speaking', { speaking: speakingNow });
          this.onPeerSpeaking?.(socketClient.id, speakingNow);
        }
      }, 180);
    } catch {}
  }

  stopSpeakingMonitor() {
    if (this.speakingTimer) {
      clearInterval(this.speakingTimer);
      this.speakingTimer = null;
    }
    if (this.analyserCtx) {
      this.analyserCtx.close().catch(() => {});
      this.analyserCtx = null;
    }
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.onPeerSpeaking?.(socketClient.id, false);
    }
  }

  async joinRoomVoice() {
    if (this.inVoice) return { ok: true };
    if (!navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: 'Trình duyệt hoặc kết nối hiện tại không hỗ trợ Micro (cần HTTPS/localhost).' };
    }

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch {
      return { ok: false, error: 'Chưa cấp quyền Micro! Vui lòng bật quyền Micro cho trình duyệt để dùng Voice Chat.' };
    }

    const res = await new Promise((resolve) => {
      socketClient.socket.emit('voice:join', {}, (ack) => resolve(ack || { ok: false }));
    });
    if (!res?.ok) {
      this.leaveRoomVoice();
      return { ok: false, error: res?.error || 'Không thể tham gia kênh thoại.' };
    }

    this.inVoice = true;
    this.micMuted = false;
    this.startSpeakingMonitor();
    this.onStateChange?.({ inVoice: true, micMuted: false });

    // Kết nối với những người đã ở sẵn trong kênh thoại
    for (const peerSid of res.peers || []) {
      await this.createPeerConnection(peerSid, true);
    }
    return { ok: true, peerCount: (res.peers || []).length };
  }

  leaveRoomVoice() {
    const wasIn = this.inVoice;
    this.inVoice = false;
    this.micMuted = false;
    this.stopSpeakingMonitor();

    for (const sid of Array.from(this.peers.keys())) {
      this.closePeer(sid);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    if (wasIn) {
      socketClient.socket.emit('voice:leave');
    }
    this.onStateChange?.({ inVoice: false, micMuted: false });
  }

  async toggleRoomVoice() {
    if (!this.inVoice) {
      return this.joinRoomVoice();
    }
    this.leaveRoomVoice();
    return { ok: true, left: true };
  }

  // ================= GHI ÂM TIN NHẮN THOẠI (VOICE NOTE 1-10s) =================
  isRecordingNote() {
    return Boolean(this.recorder && this.recorder.state === 'recording');
  }

  async startVoiceNoteRecording(onAutoFinish = null) {
    if (this.isRecordingNote()) return { ok: false, error: 'Đang ghi âm...' };
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return { ok: false, error: 'Trình duyệt không hỗ trợ ghi âm Voice Note.' };
    }

    try {
      this.recordStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return { ok: false, error: 'Vui lòng cấp quyền Micro để ghi âm tin nhắn thoại!' };
    }

    const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

    this.recordChunks = [];
    this.recordStartedAt = Date.now();
    this.recorder = preferredMime
      ? new MediaRecorder(this.recordStream, { mimeType: preferredMime, audioBitsPerSecond: 24000 })
      : new MediaRecorder(this.recordStream);

    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.recordChunks.push(e.data);
    };

    this.recorder.start();

    // Tự dừng sau tối đa 10 giây để nhẹ băng thông
    clearTimeout(this.recordAutoStopTimer);
    this.recordAutoStopTimer = setTimeout(async () => {
      if (this.isRecordingNote()) {
        const res = await this.stopVoiceNoteAndUpload();
        onAutoFinish?.(res);
      }
    }, 10000);

    return { ok: true };
  }

  stopVoiceNoteAndUpload() {
    clearTimeout(this.recordAutoStopTimer);
    return new Promise((resolve) => {
      if (!this.recorder || this.recorder.state !== 'recording') {
        resolve({ ok: false, error: 'Không có phiên ghi âm.' });
        return;
      }

      const rec = this.recorder;
      const durSec = Math.max(1, Math.min(10, Math.round((Date.now() - this.recordStartedAt) / 1000)));
      const mimeType = rec.mimeType || 'audio/webm';

      rec.onstop = async () => {
        try {
          this.recordStream?.getTracks().forEach((t) => t.stop());
          this.recordStream = null;
          this.recorder = null;

          const blob = new Blob(this.recordChunks, { type: mimeType });
          this.recordChunks = [];
          if (blob.size < 200) {
            resolve({ ok: false, error: 'Đoạn ghi âm quá ngắn.' });
            return;
          }

          const base64 = await new Promise((rBase) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const str = String(reader.result || '');
              const idx = str.indexOf(',');
              rBase(idx >= 0 ? str.slice(idx + 1) : '');
            };
            reader.readAsDataURL(blob);
          });

          const up = await authClient.uploadVoiceNote({
            audioBase64: base64,
            mimeType,
            durationSec: durSec,
          });
          resolve(up);
        } catch {
          resolve({ ok: false, error: 'Lỗi tải đoạn ghi âm.' });
        }
      };

      rec.stop();
    });
  }
}

export const voiceManager = new VoiceManager();
