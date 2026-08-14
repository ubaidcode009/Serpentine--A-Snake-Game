'use strict';
/**
 * InputHandler — keyboard, touch swipe, and D-pad button input.
 * Maintains a 2-slot directional input buffer to prevent missed rapid inputs.
 * Exposed as global `InputHandler`.
 */
const InputHandler = (() => {
  // Direction constants
  const OPPOSITE = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' };

  /** Maps key strings to direction strings */
  const KEY_MAP = {
    'ArrowUp':    'UP',    'w': 'UP',    'W': 'UP',
    'ArrowDown':  'DOWN',  's': 'DOWN',  'S': 'DOWN',
    'ArrowLeft':  'LEFT',  'a': 'LEFT',  'A': 'LEFT',
    'ArrowRight': 'RIGHT', 'd': 'RIGHT', 'D': 'RIGHT'
  };

  /** @type {string[]} Up to 2 buffered direction inputs */
  let _buffer = [];

  /** Currently active snake direction (used to validate buffer) */
  let _currentDir = 'RIGHT';

  /** Whether to accept directional input */
  let _active = false;

  // Callbacks
  let _onPause = null;
  let _onStartRequest = null;

  // Touch start coordinates
  let _touchStartX = 0;
  let _touchStartY = 0;

  // ─── Buffer Management ─────────────────────────────────────────────────────

  /**
   * Push a direction into the buffer (validates against reversal & duplicates).
   * @param {string} dir
   */
  function _push(dir) {
    if (_buffer.length >= 2) return; // buffer full
    const lastDir = _buffer.length > 0 ? _buffer[_buffer.length - 1] : _currentDir;
    if (dir === OPPOSITE[lastDir]) return; // can't reverse 180°
    if (dir === lastDir) return; // no duplicate same direction
    _buffer.push(dir);
  }

  /**
   * Dequeue and return the next buffered direction, or null.
   * @returns {string|null}
   */
  function dequeue() {
    return _buffer.length > 0 ? _buffer.shift() : null;
  }

  /** Clear the input buffer. */
  function clear() {
    _buffer = [];
  }

  // ─── Configuration ─────────────────────────────────────────────────────────

  /**
   * Enable or disable directional input processing.
   * @param {boolean} v
   */
  function setActive(v) {
    _active = Boolean(v);
  }

  /**
   * Sync the internal current direction tracker.
   * @param {string} dir
   */
  function setCurrentDir(dir) {
    _currentDir = dir;
  }

  /**
   * Register a callback for pause/resume requests.
   * @param {Function} fn
   */
  function onPause(fn) {
    _onPause = fn;
  }

  /**
   * Register a callback for "start game" requests from keyboard.
   * @param {Function} fn
   */
  function onStartRequest(fn) {
    _onStartRequest = fn;
  }

  /**
   * Push a direction from an external source (D-pad buttons).
   * @param {string} dir
   */
  function pushDir(dir) {
    if (_active) _push(dir);
  }

  // ─── Keyboard ─────────────────────────────────────────────────────────────

  document.addEventListener('keydown', (e) => {
    const dir = KEY_MAP[e.key];

    if (dir) {
      e.preventDefault(); // prevent page scroll
      if (_active) {
        _push(dir);
      } else if (_onStartRequest) {
        _onStartRequest();
      }
      return;
    }

    if (e.key === ' ' || e.key === 'Escape') {
      e.preventDefault();
      if (_onPause) _onPause();
      return;
    }

    if (e.key === 'Enter') {
      if (_onStartRequest) _onStartRequest();
    }
  });

  // ─── Touch / Swipe ────────────────────────────────────────────────────────

  document.addEventListener('touchstart', (e) => {
    // Only track swipes on the canvas area (ignore overlay UI touches)
    if (e.target.closest('.overlay') || e.target.closest('#touch-controls')) return;
    _touchStartX = e.touches[0].clientX;
    _touchStartY = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (!_active) return;
    if (e.target.closest('.overlay') || e.target.closest('#touch-controls')) return;
    const dx = e.changedTouches[0].clientX - _touchStartX;
    const dy = e.changedTouches[0].clientY - _touchStartY;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < 18) return; // ignore micro-taps
    if (ax > ay) {
      _push(dx > 0 ? 'RIGHT' : 'LEFT');
    } else {
      _push(dy > 0 ? 'DOWN' : 'UP');
    }
  }, { passive: true });

  return { dequeue, clear, setActive, setCurrentDir, onPause, onStartRequest, pushDir };
})();
