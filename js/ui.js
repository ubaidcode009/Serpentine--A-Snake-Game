'use strict';
/**
 * UI — Main RAF loop and UI state machine.
 * Orchestrates: splash → playing → paused → gameover transitions.
 * Wires together: Settings, AudioEngine, InputHandler, Renderer, Game.
 *
 * App states: 'splash' | 'playing' | 'paused' | 'gameover'
 */
(() => {
  // ── State ────────────────────────────────────────────────────────────────────
  let _appState = 'splash';

  // Tracks where Settings / Leaderboard panel was opened from (for back-nav)
  let _settingsOrigin    = 'splash';
  let _leaderboardOrigin = 'splash';

  // ── DOM Shortcuts ────────────────────────────────────────────────────────────
  const $ = id => document.getElementById(id);

  // Panels
  const _panels = {
    splash:       $('splash'),
    hud:          $('hud'),
    pause:        $('pause-menu'),
    gameover:     $('gameover'),
    settings:     $('settings-panel'),
    leaderboard:  $('leaderboard-panel'),
    comboToast:   $('combo-toast'),
    touchControls:$('touch-controls')
  };

  // ── RAF Timing ────────────────────────────────────────────────────────────────
  let _lastTs     = 0;
  let _gameTime   = 0;   // cumulative playing time (seconds)
  let _splashTime = 0;   // cumulative splash time for any future use
  let _tickAccum  = 0;   // accumulator for game ticks (ms)

  // ── Panel Helpers ─────────────────────────────────────────────────────────────

  /** Show an overlay panel (add .active, remove .hidden). */
  function _show(name) {
    const el = _panels[name];
    if (el) { el.classList.add('active'); el.classList.remove('hidden'); }
  }

  /** Hide an overlay panel. */
  function _hide(name) {
    const el = _panels[name];
    if (el) { el.classList.remove('active'); el.classList.add('hidden'); }
  }

  /** Hide the HUD (uses a different class scheme). */
  function _showHUD() { _panels.hud && _panels.hud.classList.add('visible'); }
  function _hideHUD() { _panels.hud && _panels.hud.classList.remove('visible'); }

  // ── HUD Updates ───────────────────────────────────────────────────────────────

  let _displayedScore = -1;

  function _updateHUD({ score, highScore, combo, level }) {
    const scoreEl = $('hud-score');
    const hiEl    = $('hud-highscore');
    const levelEl = $('hud-level');
    const comboEl = $('hud-combo');
    const combTxt = $('hud-combo-text');

    if (scoreEl && score !== _displayedScore) {
      scoreEl.textContent = score.toLocaleString();
      scoreEl.classList.remove('flash');
      // Force reflow to restart CSS animation
      void scoreEl.offsetWidth;
      scoreEl.classList.add('flash');
      _displayedScore = score;
    }

    if (hiEl)    hiEl.textContent    = highScore.toLocaleString();
    if (levelEl) levelEl.textContent = level;

    if (comboEl && combTxt) {
      if (combo >= 2) {
        combTxt.textContent = `×${combo} COMBO`;
        comboEl.classList.remove('hidden');
      } else {
        comboEl.classList.add('hidden');
      }
    }
  }

  // ── Combo Toast ───────────────────────────────────────────────────────────────

  let _toastTimer = null;

  function _showComboToast(streak) {
    const el = _panels.comboToast;
    if (!el) return;
    const msgs = { 2:'×2 STREAK!', 3:'×3 HOT! 🔥', 4:'×4 BLAZING!', 5:'×5 ON FIRE!! 🔥🔥' };
    el.textContent = msgs[streak] || `×${streak} COMBO!`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => el.classList.remove('show'), 1050);
  }

  // ── Game State Transitions ────────────────────────────────────────────────────

  function _startGame() {
    _displayedScore = -1;
    _appState  = 'playing';
    _tickAccum = 0;
    _gameTime  = 0;

    Game.init();
    InputHandler.setActive(true);

    // Show HUD, hide all overlay panels
    _hide('splash');
    _hide('pause');
    _hide('gameover');
    _hide('settings');
    _hide('leaderboard');
    _showHUD();

    // Sync HUD high score immediately
    $('hud-highscore').textContent = Game.getHighScore().toLocaleString();
  }

  function _pauseGame() {
    if (_appState === 'playing') {
      _appState = 'paused';
      InputHandler.setActive(false);
      _show('pause');
      AudioEngine.click();
    } else if (_appState === 'paused') {
      _resumeGame();
    }
  }

  function _resumeGame() {
    if (_appState !== 'paused') return;
    _appState = 'playing';
    _tickAccum = 0;
    InputHandler.setActive(true);
    _hide('pause');
    AudioEngine.click();
  }

  function _restartGame() {
    AudioEngine.click();
    _hide('pause');
    _hide('gameover');
    _startGame();
  }

  function _goToMainMenu() {
    AudioEngine.click();
    InputHandler.setActive(false);
    _appState = 'splash';
    _splashTime = 0;
    _hideHUD();
    _hide('pause');
    _hide('gameover');
    _hide('settings');
    _hide('leaderboard');
    _show('splash');
  }

  // ── Game Over Handler ─────────────────────────────────────────────────────────

  function _handleGameOver(score, highScore, isNewRecord) {
    _appState = 'gameover';
    InputHandler.setActive(false);

    // Persist high score to localStorage
    if (isNewRecord) {
      localStorage.setItem('serpentine_v1_highscore', String(score));
    }

    // Update game-over screen
    $('final-score').textContent     = score.toLocaleString();
    $('final-highscore').textContent = highScore.toLocaleString();

    const badge = $('new-record-badge');
    badge && (isNewRecord ? badge.classList.remove('hidden') : badge.classList.add('hidden'));

    // Reset & restore the name-entry section (may have been replaced by "saved" msg)
    _resetNameEntry(score);

    _hideHUD();
    _hide('pause');
    _show('gameover');
  }

  function _resetNameEntry(score) {
    const section = $('name-entry-section');
    if (!section) return;
    section.innerHTML = `
      <label for="player-name" class="form-label">SAVE YOUR SCORE</label>
      <div class="name-input-row">
        <input type="text" id="player-name" class="name-input"
               maxlength="15" placeholder="Enter your name"
               autocomplete="off" spellcheck="false">
        <button id="save-score-btn" class="btn btn-primary">Save</button>
      </div>`;

    // Prefill saved name
    const nameInput = $('player-name');
    if (nameInput) nameInput.value = Settings.get('playerName') || '';

    // Re-attach save listener (element was recreated)
    $('save-score-btn')?.addEventListener('click', () => {
      AudioEngine.click();
      _submitScore(score);
    });
  }

  // ── Score Submission ──────────────────────────────────────────────────────────

  function _submitScore(score) {
    const nameInput = $('player-name');
    const rawName   = (nameInput ? nameInput.value.trim() : '') || 'Anonymous';
    if (score <= 0) return;

    Settings.set('playerName', rawName);

    fetch('php/scores.php', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ name: rawName, score, difficulty: Settings.get('difficulty') })
    })
      .then(r => r.json())
      .then(data => {
        const section = $('name-entry-section');
        if (!section) return;
        if (data.success) {
          section.innerHTML = `<p class="save-success">✓ Score saved to leaderboard!</p>`;
        } else {
          section.innerHTML = `<p class="save-error">Could not save: ${_esc(data.error || 'unknown error')}</p>`;
        }
      })
      .catch(() => {
        const section = $('name-entry-section');
        if (section) {
          section.innerHTML = `<p class="save-warn">⚠ PHP not running — score not persisted on server.</p>`;
        }
      });
  }

  // ── Leaderboard ───────────────────────────────────────────────────────────────

  function _openLeaderboard(origin) {
    _leaderboardOrigin = origin || _appState;
    AudioEngine.click();
    _show('leaderboard');
    _loadLeaderboard();
  }

  function _closeLeaderboard() {
    AudioEngine.click();
    _hide('leaderboard');
  }

  function _loadLeaderboard() {
    const tbody = $('leaderboard-tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="4" class="loading-cell">Loading…</td></tr>';

    fetch('php/scores.php')
      .then(r => r.json())
      .then(data => {
        if (!data.success || !data.scores || data.scores.length === 0) {
          tbody.innerHTML = '<tr><td colspan="4" class="loading-cell">No scores yet — play to be first! 🏆</td></tr>';
          return;
        }
        const medals = ['🥇', '🥈', '🥉'];
        tbody.innerHTML = data.scores.map((s, i) => `
          <tr class="${i < 3 ? 'rank-' + (i + 1) : ''}">
            <td class="rank-cell">${medals[i] || (i + 1)}</td>
            <td>${_esc(s.name)}</td>
            <td class="score-cell">${Number(s.score).toLocaleString()}</td>
            <td class="diff-cell ${s.difficulty}">${s.difficulty}</td>
          </tr>`).join('');
      })
      .catch(() => {
        tbody.innerHTML = '<tr><td colspan="4" class="loading-cell">⚠ PHP server not reachable.</td></tr>';
      });
  }

  // ── Settings Panel ────────────────────────────────────────────────────────────

  function _openSettings(origin) {
    _settingsOrigin = origin || _appState;
    AudioEngine.click();
    _syncSettingsUI();
    _show('settings');
  }

  function _closeSettings() {
    AudioEngine.click();
    _applySettings();
    _hide('settings');
  }

  function _syncSettingsUI() {
    const diff  = Settings.get('difficulty');
    const wall  = Settings.get('wallMode');
    const sound = Settings.get('sound');
    const grid  = Settings.get('gridVisible');

    // Difficulty radios
    ['easy', 'normal', 'hard'].forEach(d => {
      const el = $(`settings-diff-${d}`);
      if (el) el.checked = (d === diff);
    });

    // Wall mode radios
    const wallEl = $(wall === 'collision' ? 'wall-collision' : 'wall-wrap');
    if (wallEl) wallEl.checked = true;

    // Toggles
    const soundEl = $('sound-toggle');
    if (soundEl) soundEl.checked = sound;

    const gridEl = $('grid-toggle');
    if (gridEl) gridEl.checked = grid;
  }

  function _applySettings() {
    const diff = document.querySelector('input[name="settings-difficulty"]:checked');
    if (diff) Settings.set('difficulty', diff.value);

    const wall = document.querySelector('input[name="wall-mode"]:checked');
    if (wall) Settings.set('wallMode', wall.value);

    const soundEl = $('sound-toggle');
    if (soundEl) {
      Settings.set('sound', soundEl.checked);
      AudioEngine.setMuted(!soundEl.checked);
    }

    const gridEl = $('grid-toggle');
    if (gridEl) Settings.set('gridVisible', gridEl.checked);

    // Keep splash difficulty selector in sync
    const splashDiff = $(`diff-${Settings.get('difficulty')}`);
    if (splashDiff) splashDiff.checked = true;
  }

  // ── High Score Bootstrap ──────────────────────────────────────────────────────

  function _bootstrapHighScore() {
    // Load local high score from localStorage
    const local = parseInt(localStorage.getItem('serpentine_v1_highscore') || '0', 10);
    Game.setHighScore(local);

    // Attempt to fetch server top score and use it if higher
    fetch('php/scores.php')
      .then(r => r.json())
      .then(data => {
        if (data.success && data.scores && data.scores.length > 0) {
          const serverBest = parseInt(data.scores[0].score, 10);
          Game.setHighScore(serverBest);
        }
      })
      .catch(() => {}); // offline — that's fine
  }

  // ── Button Wiring ─────────────────────────────────────────────────────────────

  function _initButtons() {
    // ── Splash ──────────────────────────────────────────────────────────────
    $('play-btn')?.addEventListener('click', () => {
      AudioEngine.init();
      // Read difficulty from splash radio
      const d = document.querySelector('input[name="difficulty"]:checked');
      if (d) Settings.set('difficulty', d.value);
      _startGame();
    });
    $('leaderboard-btn')?.addEventListener('click', () => _openLeaderboard('splash'));
    $('splash-settings-btn')?.addEventListener('click', () => _openSettings('splash'));

    // ── HUD Pause Button ─────────────────────────────────────────────────────
    $('pause-btn')?.addEventListener('click', () => _pauseGame());

    // ── Pause Menu ───────────────────────────────────────────────────────────
    $('resume-btn')?.addEventListener('click',        () => _resumeGame());
    $('restart-btn')?.addEventListener('click',       () => _restartGame());
    $('pause-settings-btn')?.addEventListener('click',() => _openSettings('pause'));
    $('mainmenu-btn')?.addEventListener('click',      () => _goToMainMenu());

    // ── Game Over ────────────────────────────────────────────────────────────
    $('play-again-btn')?.addEventListener('click',          () => _restartGame());
    $('gameover-leaderboard-btn')?.addEventListener('click',() => _openLeaderboard('gameover'));
    $('gameover-mainmenu-btn')?.addEventListener('click',   () => _goToMainMenu());
    // save-score-btn is wired dynamically in _resetNameEntry()

    // ── Settings ─────────────────────────────────────────────────────────────
    $('settings-close-btn')?.addEventListener('click', () => _closeSettings());
    $('settings-done-btn')?.addEventListener('click',  () => _closeSettings());

    // ── Leaderboard ───────────────────────────────────────────────────────────
    $('leaderboard-close-btn')?.addEventListener('click', () => _closeLeaderboard());
    $('leaderboard-back-btn')?.addEventListener('click',  () => _closeLeaderboard());

    // ── Touch D-Pad ───────────────────────────────────────────────────────────
    document.querySelectorAll('.dpad-btn').forEach(btn => {
      const dir = btn.dataset.dir;
      if (!dir) return;

      // Touch (mobile)
      btn.addEventListener('touchstart', e => {
        e.preventDefault();
        InputHandler.pushDir(dir);
      }, { passive: false });

      // Mouse fallback (desktop testing)
      btn.addEventListener('mousedown', e => {
        e.preventDefault();
        InputHandler.pushDir(dir);
      });
    });
  }

  // ── Input Callbacks ───────────────────────────────────────────────────────────

  function _initInputCallbacks() {
    InputHandler.onPause(() => {
      if (_appState === 'playing' || _appState === 'paused') _pauseGame();
    });

    InputHandler.onStartRequest(() => {
      if (_appState === 'splash') {
        AudioEngine.init();
        const d = document.querySelector('input[name="difficulty"]:checked');
        if (d) Settings.set('difficulty', d.value);
        _startGame();
      } else if (_appState === 'gameover') {
        _restartGame();
      }
    });
  }

  // ── Game Event Callbacks ──────────────────────────────────────────────────────

  function _initGameCallbacks() {
    Game.onScoreUpdate(data => _updateHUD(data));

    Game.onGameOver((score, highScore, isNewRecord) => {
      _handleGameOver(score, highScore, isNewRecord);
    });

    Game.onEat((type, x, y) => {
      if (type === 'normal') {
        AudioEngine.eat();
        Renderer.spawnParticles(x, y, '#ff4757', 9);
      } else {
        AudioEngine.eatBonus();
        Renderer.spawnParticles(x, y, '#ffd700', 16);
      }
    });

    Game.onCombo(streak => {
      _showComboToast(streak);
      AudioEngine.combo(streak);
    });
  }

  // ── Main RAF Loop ─────────────────────────────────────────────────────────────

  function _loop(timestamp) {
    const dt = Math.min(timestamp - (_lastTs || timestamp), 100);
    _lastTs = timestamp;

    switch (_appState) {
      // ── SPLASH ─────────────────────────────────────────────────────────────
      case 'splash':
        _splashTime += dt;
        Renderer.drawSplashBackground();
        break;

      // ── PLAYING ────────────────────────────────────────────────────────────
      case 'playing': {
        _gameTime  += dt;
        _tickAccum += dt;

        // Fire game ticks using accumulator (handles frame drops correctly)
        while (_tickAccum >= Game.getTickInterval()) {
          const ti = Game.getTickInterval(); // capture before tick (tick may change it)
          Game.tick(ti);
          _tickAccum -= ti;
          if (!Game.isRunning()) { _tickAccum = 0; break; }
        }

        const gs = Game.getState();
        Renderer.drawFrame(
          gs.snake, gs.food, gs.bonusFood, gs.direction,
          _gameTime / 1000, dt, Settings.get('gridVisible')
        );
        break;
      }

      // ── PAUSED ─────────────────────────────────────────────────────────────
      case 'paused': {
        const gs = Game.getState();
        // Render static frozen frame (dt=0 so particles don't update)
        Renderer.drawFrame(
          gs.snake, gs.food, gs.bonusFood, gs.direction,
          _gameTime / 1000, 0, Settings.get('gridVisible')
        );
        break;
      }

      // ── GAME OVER ──────────────────────────────────────────────────────────
      case 'gameover': {
        const gs = Game.getState();
        // Render final frozen frame; particles still decay for visual polish
        Renderer.drawFrame(
          gs.snake, gs.food, gs.bonusFood, gs.direction,
          _gameTime / 1000, dt * 0.5, Settings.get('gridVisible')
        );
        break;
      }
    }

    requestAnimationFrame(_loop);
  }

  // ── Utility ───────────────────────────────────────────────────────────────────

  function _esc(str) {
    return String(str)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  // ── Boot ──────────────────────────────────────────────────────────────────────

  function _init() {
    // Size canvas before first paint
    Renderer.resize();

    // Apply persisted settings
    AudioEngine.setMuted(!Settings.get('sound'));

    // Sync splash difficulty radio to saved setting
    const savedDiff = Settings.get('difficulty');
    const diffEl    = $(`diff-${savedDiff}`);
    if (diffEl) diffEl.checked = true;

    _initButtons();
    _initInputCallbacks();
    _initGameCallbacks();
    _bootstrapHighScore();

    // Start the RAF loop
    requestAnimationFrame(_loop);
  }

  // Boot after DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _init);
  } else {
    _init();
  }
})();
