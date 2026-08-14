'use strict';
/**
 * Renderer — Canvas 2D rendering engine.
 * Handles: snake, food, bonus food, particles, splash background animation.
 * DPR-aware for crisp HiDPI/Retina rendering.
 * Exposed as global `Renderer`.
 */
const Renderer = (() => {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // Grid constants (25×25 cells)
  const COLS = 25;
  const ROWS = 25;
  let CELL = 20;   // pixels per cell (updated on resize)
  let CW = 500;    // canvas logical width
  let CH = 500;    // canvas logical height

  // ── Particle pool ──────────────────────────────────────────────────────────
  /** @type {Array<{x,y,vx,vy,life,decay,radius,color}>} */
  let _particles = [];

  // ── Splash dot network ─────────────────────────────────────────────────────
  /** @type {Array<{x,y,vx,vy,r,alpha}>} */
  let _dots = [];

  // ─── Resize ────────────────────────────────────────────────────────────────

  function resize() {
    const dpr = window.devicePixelRatio || 1;

    // Detect if a fine-pointer (mouse) is the primary input
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    // Reserve vertical space for touch controls on mobile
    const vReserve = (isTouch || window.innerWidth < 640) ? 180 : 0;

    const maxSize = Math.min(
      window.innerWidth - 32,
      window.innerHeight - vReserve - 40,
      560
    );

    CELL = Math.max(14, Math.floor(maxSize / COLS));
    CW   = CELL * COLS;
    CH   = CELL * ROWS;

    canvas.style.width  = CW + 'px';
    canvas.style.height = CH + 'px';
    canvas.width        = Math.round(CW * dpr);
    canvas.height       = Math.round(CH * dpr);

    // setTransform is absolute (not cumulative), safe to call on every resize
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    _initDots();
  }

  function _initDots() {
    _dots = [];
    for (let i = 0; i < 60; i++) {
      _dots.push({
        x:     Math.random() * CW,
        y:     Math.random() * CH,
        vx:    (Math.random() - 0.5) * 0.45,
        vy:    (Math.random() - 0.5) * 0.45,
        r:     Math.random() * 1.8 + 0.7,
        alpha: Math.random() * 0.55 + 0.12
      });
    }
  }

  window.addEventListener('resize', resize);

  // ─── Primitives ────────────────────────────────────────────────────────────

  function _clear() {
    ctx.fillStyle = '#0a0e1a';
    ctx.fillRect(0, 0, CW, CH);
  }

  function _lerp(a, b, t) { return a + (b - a) * t; }

  function _roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  // ─── Grid ──────────────────────────────────────────────────────────────────

  function _drawGrid() {
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= COLS; x++) {
      ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, CH); ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
      ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(CW, y * CELL); ctx.stroke();
    }
  }

  // ─── Snake ─────────────────────────────────────────────────────────────────

  /**
   * Draw the full snake body with glow head and directional eyes.
   * @param {Array<{x:number,y:number}>} snake
   * @param {string} direction - 'UP'|'DOWN'|'LEFT'|'RIGHT'
   */
  function drawSnake(snake, direction) {
    if (!snake || snake.length === 0) return;
    const len = snake.length;

    // Draw from tail to head so head renders on top
    for (let i = len - 1; i >= 0; i--) {
      const seg = snake[i];
      const t   = len > 1 ? i / (len - 1) : 0;
      const pad = 2;
      const x   = seg.x * CELL + pad;
      const y   = seg.y * CELL + pad;
      const sz  = CELL - pad * 2;
      const r   = i === 0 ? Math.max(4, sz * 0.38) : Math.max(2, sz * 0.28);

      // Gradient: bright teal head (#00e5a0) → dark teal tail (#004030)
      const g     = Math.round(_lerp(229, 64,  t));
      const b     = Math.round(_lerp(160, 48,  t));
      const alpha = _lerp(1.0, 0.6, t);

      if (i === 0) {
        ctx.shadowColor = '#00e5a0';
        ctx.shadowBlur  = 20;
      } else {
        ctx.shadowBlur = 0;
      }

      ctx.fillStyle = `rgba(0,${g},${b},${alpha})`;
      _roundRect(x, y, sz, sz, r);
      ctx.fill();

      if (i === 0) {
        ctx.shadowBlur = 0;
        _drawEyes(seg, direction, sz, pad);
      }
    }

    ctx.shadowBlur = 0;
  }

  function _drawEyes(seg, direction, sz, pad) {
    const cx   = seg.x * CELL + pad + sz / 2;
    const cy   = seg.y * CELL + pad + sz / 2;
    const eyeR = Math.max(1.5, sz * 0.11);
    const dist = sz * 0.24;

    let e1x, e1y, e2x, e2y;
    const od = dist * 0.85;

    switch (direction) {
      case 'RIGHT': e1x = cx+dist; e1y = cy-od; e2x = cx+dist; e2y = cy+od; break;
      case 'LEFT':  e1x = cx-dist; e1y = cy-od; e2x = cx-dist; e2y = cy+od; break;
      case 'UP':    e1x = cx-od;   e1y = cy-dist; e2x = cx+od; e2y = cy-dist; break;
      default:      e1x = cx-od;   e1y = cy+dist; e2x = cx+od; e2y = cy+dist;
    }

    // Pupils
    ctx.fillStyle = '#05080f';
    ctx.beginPath(); ctx.arc(e1x, e1y, eyeR, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(e2x, e2y, eyeR, 0, Math.PI*2); ctx.fill();

    // Gleam
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const gR = eyeR * 0.38;
    const gO = eyeR * 0.28;
    ctx.beginPath(); ctx.arc(e1x-gO, e1y-gO, gR, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(e2x-gO, e2y-gO, gR, 0, Math.PI*2); ctx.fill();
  }

  // ─── Regular Food ──────────────────────────────────────────────────────────

  /**
   * Draw pulsing red food circle.
   * @param {{x:number,y:number}} food
   * @param {number} time - elapsed seconds (for pulse animation)
   */
  function drawFood(food, time) {
    if (!food) return;
    const cx    = food.x * CELL + CELL / 2;
    const cy    = food.y * CELL + CELL / 2;
    const pulse = 1 + Math.sin(time * 2.8) * 0.11;
    const r     = (CELL / 2 - 3) * pulse;

    ctx.shadowColor = '#ff4757';
    ctx.shadowBlur  = 14;

    ctx.fillStyle = '#ff4757';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;

    // Highlight
    ctx.fillStyle = 'rgba(255,255,255,0.40)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.26, cy - r * 0.26, r * 0.30, 0, Math.PI * 2);
    ctx.fill();
  }

  // ─── Bonus Food ────────────────────────────────────────────────────────────

  /**
   * Draw golden star with animated countdown arc.
   * @param {{x,y,active,timeLeft,maxTime}} bonus
   * @param {number} time - elapsed seconds
   */
  function drawBonusFood(bonus, time) {
    if (!bonus || !bonus.active) return;
    const cx       = bonus.x * CELL + CELL / 2;
    const cy       = bonus.y * CELL + CELL / 2;
    const outerR   = CELL / 2 - 2;
    const innerR   = outerR * 0.42;
    const progress = Math.max(0, bonus.timeLeft / bonus.maxTime);
    const wobble   = 1 + Math.sin(time * 5.5) * 0.07;

    // Glow
    ctx.shadowColor = '#ffd700';
    ctx.shadowBlur  = 24;

    // Star body
    ctx.fillStyle = '#ffd700';
    _drawStar(cx, cy, 5, outerR * wobble, innerR * wobble);
    ctx.fill();

    ctx.shadowBlur = 0;

    // Countdown arc ring
    ctx.save();
    ctx.strokeStyle = 'rgba(255,215,0,0.65)';
    ctx.lineWidth   = 2.5;
    ctx.lineCap     = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();
    ctx.restore();

    // Seconds countdown label (only if cell is large enough)
    if (CELL >= 18) {
      const secs = Math.ceil(bonus.timeLeft / 1000);
      ctx.fillStyle    = 'rgba(255,215,0,0.9)';
      ctx.font         = `700 ${Math.round(CELL * 0.34)}px "JetBrains Mono",monospace`;
      ctx.textAlign    = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(secs), cx, cy + 0.5);
    }
  }

  function _drawStar(cx, cy, spikes, outerR, innerR) {
    const step  = Math.PI / spikes;
    let angle   = -Math.PI / 2;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      if (i === 0) ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
      else          ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
      angle += step;
    }
    ctx.closePath();
  }

  // ─── Particles ─────────────────────────────────────────────────────────────

  /**
   * Spawn a burst of particles at a grid cell position.
   * @param {number} gridX
   * @param {number} gridY
   * @param {string} color
   * @param {number} [count=8]
   */
  function spawnParticles(gridX, gridY, color, count = 8) {
    const cx = gridX * CELL + CELL / 2;
    const cy = gridY * CELL + CELL / 2;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i / count) + Math.random() * 0.6;
      const speed = Math.random() * 4 + 2;
      _particles.push({
        x:      cx,
        y:      cy,
        vx:     Math.cos(angle) * speed,
        vy:     Math.sin(angle) * speed,
        life:   1.0,
        decay:  Math.random() * 0.032 + 0.022,
        radius: Math.random() * 3.5 + 1.5,
        color
      });
    }
  }

  function _updateParticles(dt) {
    const factor = dt / 16.67; // normalize to 60fps
    for (let i = _particles.length - 1; i >= 0; i--) {
      const p = _particles[i];
      p.x    += p.vx * factor;
      p.y    += p.vy * factor;
      p.vx   *= 0.92;
      p.vy   *= 0.92;
      p.life -= p.decay * factor;
      if (p.life <= 0) _particles.splice(i, 1);
    }
  }

  function _drawParticles() {
    for (const p of _particles) {
      const a = Math.max(0, p.life);
      ctx.globalAlpha = a;
      ctx.fillStyle   = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ─── Splash Background ─────────────────────────────────────────────────────

  /**
   * Render animated dot-network splash background.
   * Called every frame while in 'splash' state.
   */
  function drawSplashBackground() {
    _clear();

    // Move dots
    for (const d of _dots) {
      d.x = (d.x + d.vx + CW) % CW;
      d.y = (d.y + d.vy + CH) % CH;
    }

    // Draw connecting lines between nearby dots
    for (let i = 0; i < _dots.length; i++) {
      for (let j = i + 1; j < _dots.length; j++) {
        const a = _dots[i], b = _dots[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < 95) {
          ctx.strokeStyle = `rgba(0,229,160,${(1 - dist / 95) * 0.14})`;
          ctx.lineWidth   = 0.5;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // Draw dots
    for (const d of _dots) {
      ctx.fillStyle = `rgba(0,229,160,${d.alpha})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ─── Main Game Frame ────────────────────────────────────────────────────────

  /**
   * Render a full game frame.
   * @param {Array}   snake
   * @param {object}  food
   * @param {object}  bonusFood
   * @param {string}  direction
   * @param {number}  time       - elapsed game time in seconds
   * @param {number}  dt         - frame delta in ms (0 = paused, don't update particles)
   * @param {boolean} gridVisible
   */
  function drawFrame(snake, food, bonusFood, direction, time, dt, gridVisible) {
    _clear();
    if (gridVisible) _drawGrid();

    // Particles
    if (dt > 0) _updateParticles(dt);
    _drawParticles();

    // Game objects
    drawFood(food, time);
    if (bonusFood && bonusFood.active) drawBonusFood(bonusFood, time);
    drawSnake(snake, direction);
  }

  // ─── Public ────────────────────────────────────────────────────────────────

  function getDims() { return { cols: COLS, rows: ROWS, cell: CELL }; }

  return {
    resize,
    drawFrame,
    drawSplashBackground,
    drawSnake,
    drawFood,
    drawBonusFood,
    spawnParticles,
    getDims
  };
})();
