'use strict';
/**
 * Settings — persistent game settings via localStorage.
 * Exposed as global `Settings` for use by other modules.
 */
const Settings = (() => {
  const DEFAULTS = {
    difficulty:  'normal',   // 'easy' | 'normal' | 'hard'
    sound:       true,       // boolean
    wallMode:    'collision', // 'collision' | 'wrap'
    gridVisible: false,      // boolean
    playerName:  ''          // last-used player name
  };

  const STORAGE_KEY = 'serpentine_v1_settings';
  let _data = { ...DEFAULTS };

  function _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // Merge saved values over defaults (safe migration)
        _data = { ...DEFAULTS, ...parsed };
      }
    } catch (_) {
      _data = { ...DEFAULTS };
    }
  }

  function _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_data));
    } catch (_) { /* storage quota or private mode — ignore */ }
  }

  /**
   * Get a setting value by key.
   * @param {string} key
   * @returns {*}
   */
  function get(key) {
    return _data[key];
  }

  /**
   * Set a setting value and persist immediately.
   * @param {string} key
   * @param {*} value
   */
  function set(key, value) {
    _data[key] = value;
    _save();
  }

  /**
   * Return a shallow copy of all settings.
   * @returns {object}
   */
  function getAll() {
    return { ..._data };
  }

  // Load on module init
  _load();

  return { get, set, getAll };
})();
