/**
 * Lớp Canvas 2D Hiệu Ứng Động Tiên Hiệp cho Sảnh Chính (60 FPS nhẹ mượt):
 * - Mức 'high': 55 hạt linh khí vàng & ngọc bích bay lơ lửng + Phi Kiếm ánh sáng lướt chéo mỗi 4–7s + sương mây mép dưới.
 * - Mức 'medium': giảm 50% hạt linh khí, tắt Phi Kiếm.
 * - Mức 'low': tự động tắt hoàn toàn vòng lặp Canvas để tiết kiệm pin & GPU tối đa.
 * - Tự tạm dừng khi sảnh đang ẩn (vào trận hoặc xuyên không sang giới khác).
 */
export class LobbyVFXCanvas {
  constructor(canvasEl, initialLevel = 'medium') {
    this.canvas = canvasEl;
    this.ctx = canvasEl?.getContext?.('2d') || null;
    this.level = initialLevel || 'medium';
    this.running = false;
    this.visible = true;
    this.rafId = null;
    this.lastTime = 0;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    this.fireflies = [];
    this.swords = [];
    this.mists = [];
    this.burstParticles = [];
    this.nextSwordInSec = 2.6;

    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize, { passive: true });

    this.resize();
    this.initEntities();
    this.setGraphicsLevel(this.level);
  }

  resize() {
    if (!this.canvas) return;
    this.width = Math.max(320, window.innerWidth);
    this.height = Math.max(320, window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
  }

  initEntities() {
    this.fireflies = [];
    const targetCount = this.level === 'high' ? 56 : this.level === 'medium' ? 28 : 0;
    for (let i = 0; i < targetCount; i++) {
      this.fireflies.push(this.createFirefly(true));
    }

    this.mists = [];
    const mistCount = this.level === 'low' ? 0 : 4;
    for (let i = 0; i < mistCount; i++) {
      this.mists.push({
        x: (i / Math.max(1, mistCount)) * this.width,
        y: this.height - 45 - Math.random() * 85,
        rx: 220 + Math.random() * 240,
        ry: 46 + Math.random() * 38,
        vx: (i % 2 === 0 ? 1 : -1) * (10 + Math.random() * 14),
        alpha: 0.055 + Math.random() * 0.045,
        tint: i % 2 === 0 ? '45, 212, 191' : '253, 224, 71',
      });
    }
  }

  createFirefly(randomY = false) {
    const isJade = Math.random() < 0.54;
    return {
      x: Math.random() * this.width,
      y: randomY ? Math.random() * this.height : this.height + 16 + Math.random() * 40,
      vx: (Math.random() - 0.5) * 14,
      vy: -(12 + Math.random() * 24),
      radius: 1.6 + Math.random() * 2.8,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 1.6 + Math.random() * 2.6,
      swayAmp: 8 + Math.random() * 18,
      color: isJade ? [94, 234, 212] : [253, 224, 71],
    };
  }

  spawnFlyingSword() {
    const leftToRight = Math.random() < 0.65;
    const startX = leftToRight ? -90 : this.width + 90;
    const startY = 70 + Math.random() * (this.height * 0.34);
    const speed = 420 + Math.random() * 260;
    const angle = leftToRight
      ? -0.18 + (Math.random() - 0.5) * 0.24
      : Math.PI + 0.18 + (Math.random() - 0.5) * 0.24;
    const isGold = Math.random() < 0.45;
    this.swords.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle,
      length: 110 + Math.random() * 85,
      color: isGold ? '#fde047' : '#5eead4',
      glow: isGold ? 'rgba(250, 204, 21, 0.7)' : 'rgba(45, 212, 191, 0.75)',
      life: 0,
      maxLife: 3.4,
    });
  }

  /**
   * Bung tia hạt linh khí khi người chơi click nút Ấn Tín hoặc đổi phe.
   */
  spawnClickSparks(clientX, clientY, hexColor = '#fde047', count = 14) {
    if (this.level === 'low' || !this.visible) return;
    const actualCount = this.level === 'medium' ? Math.ceil(count * 0.55) : count;
    for (let i = 0; i < actualCount; i++) {
      const ang = (i / actualCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = 48 + Math.random() * 125;
      this.burstParticles.push({
        x: clientX,
        y: clientY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 22,
        r: 2 + Math.random() * 2.5,
        color: hexColor,
        age: 0,
        dur: 0.52 + Math.random() * 0.26,
      });
    }
  }

  setGraphicsLevel(level) {
    this.level = level || 'medium';
    if (!this.canvas) return;

    if (this.level === 'low') {
      this.canvas.classList.add('hidden');
      this.stop();
      if (this.ctx) this.ctx.clearRect(0, 0, this.width, this.height);
      return;
    }

    this.canvas.classList.remove('hidden');
    this.swords = [];
    this.initEntities();
    if (this.visible) {
      this.start();
    }
  }

  setVisible(flag) {
    this.visible = Boolean(flag);
    if (!this.visible || this.level === 'low') {
      this.stop();
    } else {
      this.start();
    }
  }

  start() {
    if (this.running || !this.ctx || this.level === 'low' || !this.visible) return;
    this.running = true;
    this.lastTime = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.updateAndDraw(dt, now / 1000);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  updateAndDraw(dt, tSec) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Sương mây linh khí mỏng trôi ngang mép dưới màn hình
    ctx.save();
    for (const m of this.mists) {
      m.x += m.vx * dt;
      if (m.x > this.width + m.rx) m.x = -m.rx;
      if (m.x < -m.rx) m.x = this.width + m.rx;

      const grad = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, m.rx);
      grad.addColorStop(0, `rgba(${m.tint}, ${m.alpha})`);
      grad.addColorStop(0.55, `rgba(${m.tint}, ${m.alpha * 0.4})`);
      grad.addColorStop(1, `rgba(${m.tint}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, m.rx, m.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. Phi Kiếm ánh sáng (chỉ chạy ở mức 'high' mỗi 4–7 giây)
    if (this.level === 'high') {
      this.nextSwordInSec -= dt;
      if (this.nextSwordInSec <= 0) {
        this.spawnFlyingSword();
        if (Math.random() < 0.35) {
          setTimeout(() => {
            if (this.running && this.level === 'high') this.spawnFlyingSword();
          }, 320);
        }
        this.nextSwordInSec = 4.2 + Math.random() * 2.8;
      }

      const aliveSwords = [];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.swords) {
        s.life += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;

        const tailX = s.x - Math.cos(s.angle) * s.length;
        const tailY = s.y - Math.sin(s.angle) * s.length;
        const fade = Math.max(0, 1 - Math.max(0, s.life - 2.2) / 1.2);

        const grad = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
        grad.addColorStop(0, `rgba(255, 255, 255, ${0.95 * fade})`);
        grad.addColorStop(0.22, s.glow);
        grad.addColorStop(1, 'rgba(45, 212, 191, 0)');

        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        // Đầu mũi kiếm lóe sáng
        ctx.fillStyle = `rgba(255, 255, 255, ${0.95 * fade})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 2.4, 0, Math.PI * 2);
        ctx.fill();

        const inBounds = s.x > -240 && s.x < this.width + 240 && s.y > -160 && s.y < this.height + 160;
        if (inBounds && s.life < s.maxLife) {
          aliveSwords.push(s);
        }
      }
      ctx.restore();
      this.swords = aliveSwords;
    }

    // 3. Hạt đom đóm linh khí vàng & ngọc bích bay lơ lửng
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.fireflies) {
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(tSec * 1.1 + f.phase) * f.swayAmp) * dt;
      if (f.y < -20 || f.x < -30 || f.x > this.width + 30) {
        Object.assign(f, this.createFirefly(false));
      }

      const alpha = 0.28 + (Math.sin(tSec * f.twinkleSpeed + f.phase) * 0.5 + 0.5) * 0.62;
      const [r, g, b] = f.color;
      const haloR = f.radius * 3.8;
      const grad = ctx.createRadialGradient(f.x, f.y, 0.3, f.x, f.y, haloR);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(0.35, `rgba(${r}, ${g}, ${b}, ${alpha * 0.85})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, haloR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Tia sáng bung ra khi bấm nút Ấn Tín / đổi phe
    const aliveBursts = [];
    for (const p of this.burstParticles) {
      p.age += dt;
      const k = 1 - p.age / p.dur;
      if (k <= 0) continue;
      p.vy += 120 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      ctx.globalAlpha = k;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * k, 0, Math.PI * 2);
      ctx.fill();
      aliveBursts.push(p);
    }
    ctx.restore();
    this.burstParticles = aliveBursts;
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this.onResize);
  }
}
