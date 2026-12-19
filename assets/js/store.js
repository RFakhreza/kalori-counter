/* =========================================================
   store.js — penyimpanan lokal (localStorage) & data harian
   ========================================================= */
(function (root) {
  'use strict';

  var KC = root.KC = root.KC || {};
  var KEY = 'kalori.v1';

  var DEFAULT_AI = {
    mode: 'free',                              // 'off' | 'free' | 'openai'
    base: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    key: ''
  };

  var DEFAULTS = {
    v: 1,
    target: 2000,
    theme: 'light',                            // 'light' | 'dark'
    ai: DEFAULT_AI,
    profile: { sex: 'm', weight: 65, height: 170, age: 25, activity: 1.375, goal: 0 },
    days: {}                                   // { 'YYYY-MM-DD': [item, ...] }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function keyOf(date) {
    var d = date instanceof Date ? date : new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function dateOf(key) {
    var p = String(key).split('-');
    return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  }

  function shiftKey(key, delta) {
    var d = dateOf(key);
    d.setDate(d.getDate() + delta);
    return keyOf(d);
  }

  function diffDays(a, b) {
    // selisih hari kalender a - b
    var da = dateOf(a), db = dateOf(b);
    return Math.round((da.getTime() - db.getTime()) / 86400000);
  }

  function load() {
    var state = clone(DEFAULTS);
    var themeSet = false;
    try {
      var raw = root.localStorage.getItem(KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved && typeof saved === 'object') {
          if (typeof saved.target === 'number' && saved.target >= 500) state.target = saved.target;
          if (saved.theme === 'dark' || saved.theme === 'light') { state.theme = saved.theme; themeSet = true; }
          if (saved.ai && typeof saved.ai === 'object') {
            state.ai.mode = saved.ai.mode || state.ai.mode;
            state.ai.base = saved.ai.base || state.ai.base;
            state.ai.model = saved.ai.model || state.ai.model;
            state.ai.key = saved.ai.key || '';
          }
          if (saved.profile && typeof saved.profile === 'object') {
            for (var k in state.profile) {
              if (saved.profile[k] != null) state.profile[k] = saved.profile[k];
            }
          }
          if (saved.days && typeof saved.days === 'object') {
            state.days = {};
            for (var dk in saved.days) {
              if (!Object.prototype.hasOwnProperty.call(saved.days, dk)) continue;
              var arr = saved.days[dk];
              if (!Array.isArray(arr)) continue;
              state.days[dk] = arr.filter(function (it) {
                return it && typeof it.name === 'string' && isFinite(it.kcal);
              }).map(function (it) {
                return {
                  id: it.id || uid(),
                  name: String(it.name).slice(0, 160),
                  emoji: it.emoji || '🍽️',
                  kcal: Math.max(0, Number(it.kcal) || 0),
                  pro: Math.max(0, Number(it.pro) || 0),
                  carb: Math.max(0, Number(it.carb) || 0),
                  fat: Math.max(0, Number(it.fat) || 0),
                  grams: Math.max(0, Number(it.grams) || 0),
                  qty: Number(it.qty) || 1,
                  unit: String(it.unit || 'porsi').slice(0, 24),
                  src: it.src || 'db',
                  note: String(it.note || '').slice(0, 200),
                  edited: !!it.edited,
                  at: Number(it.at) || Date.now()
                };
              });
            }
          }
        }
      }
    } catch (e) { /* localStorage diblokir / rusak → pakai bawaan */ }
    // kunjungan pertama: ikuti preferensi tema sistem
    if (!themeSet && root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches) {
      state.theme = 'dark';
    }
    return state;
  }

  function uid() {
    try {
      if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID().slice(0, 8);
    } catch (e) {}
    return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  var state = load();

  function save() {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) { /* penyimpanan penuh / diblokir */ }
  }

  function getItems(key) {
    return state.days[key] || [];
  }

  function summary(key) {
    var items = getItems(key);
    var s = { kcal: 0, pro: 0, carb: 0, fat: 0, count: items.length };
    for (var i = 0; i < items.length; i++) {
      s.kcal += items[i].kcal;
      s.pro += items[i].pro;
      s.carb += items[i].carb;
      s.fat += items[i].fat;
    }
    s.kcal = Math.round(s.kcal);
    s.pro = Math.round(s.pro * 10) / 10;
    s.carb = Math.round(s.carb * 10) / 10;
    s.fat = Math.round(s.fat * 10) / 10;
    return s;
  }

  function addItems(key, items) {
    if (!state.days[key]) state.days[key] = [];
    var now = Date.now();
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      state.days[key].push({
        id: it.id || uid(),
        name: it.name,
        emoji: it.emoji || '🍽️',
        kcal: Math.round(it.kcal),
        pro: Math.round(it.pro * 10) / 10,
        carb: Math.round(it.carb * 10) / 10,
        fat: Math.round(it.fat * 10) / 10,
        grams: Math.round(it.grams),
        qty: it.qty,
        unit: it.unit,
        src: it.src || 'db',
        note: it.note || '',
        edited: !!it.edited,
        at: now + i
      });
    }
    save();
  }

  function removeItem(key, id) {
    var arr = state.days[key];
    if (!arr) return;
    state.days[key] = arr.filter(function (it) { return it.id !== id; });
    if (!state.days[key].length) delete state.days[key];
    save();
  }

  function clearDay(key) {
    delete state.days[key];
    save();
  }

  function week(anchorKey, n) {
    n = n || 7;
    var out = [];
    for (var i = n - 1; i >= 0; i--) {
      var k = shiftKey(anchorKey, -i);
      var s = summary(k);
      out.push({ key: k, kcal: s.kcal, count: s.count });
    }
    return out;
  }

  function reset() {
    try { root.localStorage.removeItem(KEY); } catch (e) {}
    state = clone(DEFAULTS);
    save();
  }

  /* data yang perlu disimpan setelah diubah langsung */
  function commit() { save(); }

  KC.store = {
    get state() { return state; },
    save: save, commit: commit, reset: reset,
    keyOf: keyOf, dateOf: dateOf, shiftKey: shiftKey, diffDays: diffDays,
    getItems: getItems, summary: summary, addItems: addItems,
    removeItem: removeItem, clearDay: clearDay, week: week, uid: uid
  };
})(typeof window !== 'undefined' ? window : globalThis);
