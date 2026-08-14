'use strict';
/**
 * Game — core game logic engine.
 * Manages: snake state, food, bonus food, collision, scoring, combo, difficulty.
 * Pure logic — no rendering, no RAF. Exposed as global `Game`.
 */
const Game = (() => {

  // ── Difficulty Presets ─────────────────────────────────────────────────────
  const DIFFICULTY = {
    easy: {
      baseInterval:  220,   // ms between ticks at score=0
      minInterval:   80,    // fastest possible tick rate
      speedFactor:   3.8,   // multiplied by √score to reduce interval
      pointsBase:    10,    // base points per food
      bonusThreshold:50     // spawn bonus food every N points
    },
    normal: {
      baseInterval:  160,
      minInterval:   52,
      speedFactor:   4.2,
      pointsBase:    15,
      bonusThreshold:75
    },
    hard: {
      baseInterval:  110,
      minInterval:   36,
      speedFactor:   3.6,
      pointsBase:    20,
      bonusThreshold:100
    }
  };

  // Bonus food on-screen durations per difficulty (ms)
  const BONUS_DURATION = { easy: 11000, normal: 8500, hard: 6000 };

  // ── Game State ─────────────────────────────────────────────────────────────
  let _snake       = [];
  let _direction   = 'RIGHT';
  let _food        = null;
  let _bonusFood   = null;
  let _score       = 0;
  let _highScore   = 0;
  let _combo       = 0;        // consecutive food pickups (resets only on death)
  let _difficulty  = 'normal';
  let _wallMode    = 'collision';
  let _tickInterval = 160;    // current ms per tick
  let _running     = false;
  let _lastBonusThreshold = 0; // last score threshold that triggered bonus food

  // ── Callbacks ──────────────────────────────────────────────────────────────
  let _onScoreUpdate = null;
  let _onGameOver    = null;
  let _onEat         = null;
  let _onCombo       = null;

  // ─── Initialise / Reset ────────────────────────────────────────────────────

  function init() {
    _difficulty  = Settings.get('difficulty') || 'normal';
    _wallMode    = Settings.get('wallMode')   || 'collision';

    const cfg = DIFFICULTY[_difficulty];
    _tickInterval = cfg.baseInterval;

    const { cols, rows } = Renderer.getDims();
    const sx = Math.floor(cols / 2);
    const sy = Math.floor(rows / 2);

    // Start with 3-segment snake pointing right
    _snake     = [{ x: sx, y: sy }, { x: sx-1, y: sy }, { x: sx-2, y: sy }];
    _direction = 'RIGHT';
    _food      = _spawnFood();
    _bonusFood = null;
    _score     = 0;
    _combo     = 0;
    _lastBonusThreshold = 0;
    _running   = true;

    InputHandler.clear();
    InputHandler.setCurrentDir('RIGHT');

    _notifyScore();
  }

  // ─── Spawning ──────────────────────────────────────────────────────────────

  function _spawnFood() {
    const { cols, rows } = Renderer.getDims();
    let pos;
    do {
      pos = { x: Math.floor(Math.random() * cols), y: Math.floor(Math.random() * rows) };
    } while (_isOccupied(pos));
    return pos;
  }

  function _spawnBonusFood() {
    const { cols, rows } = Renderer.getDims();
    const duration = BONUS_DURATION[_difficulty];
    let pos;
    do {
      pos = { x: Math.floor(Math.random() * cols), y: Math.floor(Math.random() * rows) };
    } while (
      _isOccupied(pos) ||
      (_food && pos.x === _food.x && pos.y === _food.y)
    );
    return { ...pos, active: true, timeLeft: duration, maxTime: duration };
  }

  function _isOccupied(pos) {
    return _snake.some(s => s.x === pos.x && s.y === pos.y);
  }

  // ─── Tick (one logical game step) ──────────────────────────────────────────

  /**
   * Advance game logic by one tick.
   * @param {number} dt - Milliseconds this tick represents (≈ _tickInterval)
   */
  function tick(dt) {
    if (!_running) return;

    // Countdown bonus food timer
    if (_bonusFood && _bonusFood.active) {
      _bonusFood.timeLeft -= dt;
      if (_bonusFood.timeLeft <= 0) {
        _bonusFood = null;
      }
    }

    // Consume next buffered input
    const queued = InputHandler.dequeue();
    if (queued) {
      _direction = queued;
      InputHandler.setCurrentDir(_direction);
    }

    // Compute new head position
    const { cols, rows } = Renderer.getDims();
    const head = { ..._snake[0] };

    switch (_direction) {
      case 'UP':    head.y--; break;
      case 'DOWN':  head.y++; break;
      case 'LEFT':  head.x--; break;
      case 'RIGHT': head.x++; break;
    }

    // ── Wall handling ─────────────────────────────────────────────────────
    if (_wallMode === 'wrap') {
      head.x = (head.x + cols) % cols;
      head.y = (head.y + rows) % rows;
    } else {
      if (head.x < 0 || head.x >= cols || head.y < 0 || head.y >= rows) {
        _end(); return;
      }
    }

    // ── Self-collision (check all body except the tail tip, which will move) ─
    const bodyExclTail = _snake.slice(0, _snake.length - 1);
    if (bodyExclTail.some(s => s.x === head.x && s.y === head.y)) {
      _end(); return;
    }

    // Prepend new head
    _snake.unshift(head);

    let ate      = false;
    let ateBonus = false;

    // ── Regular food check ────────────────────────────────────────────────
    if (_food && head.x === _food.x && head.y === _food.y) {
      ate = true;
      _combo++;

      const cfg        = DIFFICULTY[_difficulty];
      // Combo bonus: each consecutive eat after the first adds cfg.pointsBase * 0.4
      const comboBonus = Math.min(_combo - 1, 5) * Math.floor(cfg.pointsBase * 0.4);
      _score          += cfg.pointsBase + comboBonus;

      _food = _spawnFood();

      // Maybe spawn bonus food at score thresholds
      const threshold = Math.floor(_score / cfg.bonusThreshold) * cfg.bonusThreshold;
      if (threshold > 0 && threshold > _lastBonusThreshold && !_bonusFood) {
        _bonusFood = _spawnBonusFood();
        _lastBonusThreshold = threshold;
      }

      // Recalculate tick speed
      _tickInterval = Math.max(
        DIFFICULTY[_difficulty].minInterval,
        DIFFICULTY[_difficulty].baseInterval - Math.sqrt(_score) * DIFFICULTY[_difficulty].speedFactor
      );

      if (_onEat)   _onEat('normal', head.x, head.y);
      if (_combo >= 2 && _onCombo) _onCombo(_combo);
    }

    // ── Bonus food check ──────────────────────────────────────────────────
    if (_bonusFood && _bonusFood.active && head.x === _bonusFood.x && head.y === _bonusFood.y) {
      ateBonus = true;
      _score  += DIFFICULTY[_difficulty].pointsBase * 3;
      _bonusFood = null;
      if (_onEat) _onEat('bonus', head.x, head.y);
    }

    // Remove tail if didn't eat
    if (!ate && !ateBonus) {
      _snake.pop();
    }

    _notifyScore();
  }

  // ─── Game Over ─────────────────────────────────────────────────────────────

  function _end() {
    _running = false;
    const isNewRecord = _score > _highScore;
    if (isNewRecord) _highScore = _score;
    if (_onGameOver) _onGameOver(_score, _highScore, isNewRecord);
  }

  // ─── Internal helpers ──────────────────────────────────────────────────────

  function _getLevel() {
    const base = DIFFICULTY[_difficulty].pointsBase;
    return Math.floor(_score / (base * 5)) + 1;
  }

  function _notifyScore() {
    if (_onScoreUpdate) {
      _onScoreUpdate({
        score:        _score,
        highScore:    Math.max(_score, _highScore),
        combo:        _combo,
        level:        _getLevel(),
        tickInterval: _tickInterval
      });
    }
  }

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * Returns a snapshot of the current game state for rendering.
   * @returns {{snake, direction, food, bonusFood, score, highScore, combo, running}}
   */
  function getState() {
    return {
      snake:        _snake,
      direction:    _direction,
      food:         _food,
      bonusFood:    _bonusFood,
      score:        _score,
      highScore:    _highScore,
      combo:        _combo,
      running:      _running,
      tickInterval: _tickInterval
    };
  }

  function isRunning()          { return _running; }
  function getTickInterval()    { return _tickInterval; }
  function getHighScore()       { return _highScore; }
  function setHighScore(hs)     { _highScore = Math.max(_highScore, hs); }

  function onScoreUpdate(fn)    { _onScoreUpdate = fn; }
  function onGameOver(fn)       { _onGameOver    = fn; }
  function onEat(fn)            { _onEat         = fn; }
  function onCombo(fn)          { _onCombo       = fn; }

  return {
    init, tick, getState, isRunning, getTickInterval,
    getHighScore, setHighScore,
    onScoreUpdate, onGameOver, onEat, onCombo
  };
})();
