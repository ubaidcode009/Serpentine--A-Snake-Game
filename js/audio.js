'use strict';
/**
 * AudioEngine — synthesized sound effects via Web Audio API.
 * No external audio files. All sounds are procedurally generated.
 * Exposed as global `AudioEngine`.
 */
const AudioEngine = (() => {
  /** @type {AudioContext|null} */
  let _ctx = null;
  let _muted = false;
  const BASE_GAIN = 0.38;

  /** Lazy-create AudioContext (must be after a user gesture). */
  function _getCtx() {
    if (!_ctx) {
      _ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    // Resume if browser suspended it
    if (_ctx.state === 'suspended') {
      _ctx.resume().catch(() => {});
    }
    return _ctx;
  }

  /**
   * Play a single synthesized note.
   * @param {number} freq      - Frequency in Hz
   * @param {OscillatorType} type - Oscillator type
   * @param {number} duration  - Duration in seconds
   * @param {number} [gain]    - Peak gain (0–1)
   * @param {number} [delay]   - Start delay in seconds
   */
  function _note(freq, type, duration, gain = BASE_GAIN, delay = 0) {
    if (_muted) return;
    try {
      const ctx = _getCtx();
      const startTime = ctx.currentTime + delay;
      const endTime = startTime + duration;

      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);

      // Attack + exponential decay envelope
      gainNode.gain.setValueAtTime(0, startTime);
      gainNode.gain.linearRampToValueAtTime(gain, startTime + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

      osc.start(startTime);
      osc.stop(endTime + 0.02);
    } catch (_) { /* AudioContext not available */ }
  }

  // ─── Sound Events ─────────────────────────────────────────────────────────

  /** Short ascending blip when snake eats regular food. */
  function eat() {
    _note(523, 'square',   0.08, 0.22);
    _note(784, 'square',   0.06, 0.16, 0.07);
  }

  /** Fanfare when snake eats the golden bonus food. */
  function eatBonus() {
    const melody = [523, 659, 784, 1047];
    melody.forEach((f, i) => _note(f, 'triangle', 0.18, 0.28, i * 0.08));
  }

  /**
   * Rising chord for a combo streak milestone.
   * @param {number} streak - Current combo count (≥ 2)
   */
  function combo(streak) {
    const freqs   = [392, 494, 587, 698, 880];
    const idx     = Math.min(streak - 2, freqs.length - 1);
    _note(freqs[idx],        'triangle', 0.22, 0.28);
    _note(freqs[idx] * 1.5,  'sine',     0.16, 0.20, 0.10);
  }

  /** Descending arpeggio on death. */
  function gameOver() {
    [523, 440, 370, 294].forEach((f, i) => {
      _note(f, 'sawtooth', 0.32, 0.30, i * 0.17);
    });
  }

  /** Soft tick for button clicks. */
  function click() {
    _note(880, 'square', 0.04, 0.08);
  }

  // ─── Control ──────────────────────────────────────────────────────────────

  /** Force AudioContext creation (call after first user gesture). */
  function init() {
    _getCtx();
  }

  /** @param {boolean} val */
  function setMuted(val) {
    _muted = Boolean(val);
  }

  /** @returns {boolean} */
  function isMuted() {
    return _muted;
  }

  return { eat, eatBonus, combo, gameOver, click, init, setMuted, isMuted };
})();
