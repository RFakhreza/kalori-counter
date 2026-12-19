/* =========================================================
   engine.js — mesin bahasa alami lokal
   Mengubah kalimat bebas ("terang bulan 2 potong, es teh")
   menjadi item makanan + porsi + perkiraan gizi.
   ========================================================= */
(function (root) {
  'use strict';

  var KC = root.KC = root.KC || {};
  var FOODS = KC.FOODS || [];
  var CATS = KC.CATS || {};

  /* ---------- util ---------- */
  function norm(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function lev(a, b) {
    if (a === b) return 0;
    var la = a.length, lb = b.length;
    if (!la) return lb;
    if (!lb) return la;
    var prev = new Array(lb + 1), cur = new Array(lb + 1), i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      for (j = 1; j <= lb; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      var tmp = prev; prev = cur; cur = tmp;
    }
    return prev[lb];
  }

  function tokenSim(a, b) {
    if (a === b) return 1;
    if (a.length >= 4 && b.indexOf(a) === 0) return 0.9;
    if (b.length >= 4 && a.indexOf(b) === 0) return 0.9;
    if (a.length <= 3 || b.length <= 3) return 0;
    var sim = 1 - lev(a, b) / Math.max(a.length, b.length);
    return sim >= 0.74 ? sim * 0.95 : 0;
  }

  function pairScore(q, c) {
    if (q === c) return 1;
    var qt = q.split(' '), ct = c.split(' ');
    var used = new Array(ct.length), matched = 0, sum = 0, i, j;

    for (i = 0; i < qt.length; i++) {
      var t = qt[i], bi = -1;
      for (j = 0; j < ct.length; j++) { if (!used[j] && ct[j] === t) { bi = j; break; } }
      if (bi >= 0) { used[bi] = true; matched++; sum += 1; continue; }
      var best = 0, bj = -1;
      for (j = 0; j < ct.length; j++) {
        if (used[j]) continue;
        var s = tokenSim(t, ct[j]);
        if (s > best) { best = s; bj = j; }
      }
      if (best >= 0.8 && bj >= 0) { used[bj] = true; matched++; sum += best; }
    }

    var coverageQ = sum / qt.length;
    var coverageC = matched / ct.length;
    var score = coverageQ * 0.74 + coverageC * 0.26;
    // query yang sebagian besar katanya tak dikenali tidak boleh dianggap cocok
    if (coverageQ < 0.6) score *= 0.62;

    if (q.length >= 4 && c.indexOf(q) >= 0) {
      score = Math.max(score, 0.86 + 0.09 * (q.length / c.length));
    }
    var whole = 1 - lev(q, c) / Math.max(q.length, c.length);
    if (whole >= 0.84) score = Math.max(score, whole * 0.9);

    // Bila jumlah kata sama tapi ada satu kata yang jelas berbeda
    // (mis. "nasi kucing" vs "nasi kuning"), jangan anggap cocok.
    if (qt.length === ct.length && qt.length > 1) {
      var taken = new Array(ct.length), allClose = true, k;
      for (i = 0; i < qt.length && allClose; i++) {
        var bestRaw = 0, bestJ = -1;
        for (j = 0; j < ct.length; j++) {
          if (taken[j]) continue;
          var rs = rawSim(qt[i], ct[j]);
          if (rs > bestRaw) { bestRaw = rs; bestJ = j; }
        }
        if (bestJ >= 0) taken[bestJ] = true;
        if (bestRaw < 0.86) allClose = false;
      }
      if (!allClose) score = Math.min(score, 0.54);
    }

    return Math.min(1, score);
  }

  function rawSim(a, b) {
    if (a === b) return 1;
    if (a.length >= 4 && b.indexOf(a) === 0) return 0.9;
    if (b.length >= 4 && a.indexOf(b) === 0) return 0.9;
    return 1 - lev(a, b) / Math.max(a.length, b.length);
  }

  /* ---------- pencarian makanan ---------- */
  var INDEX = null;
  function buildIndex() {
    INDEX = [];
    for (var i = 0; i < FOODS.length; i++) {
      var f = FOODS[i];
      var keys = [f.n].concat(f.a || []);
      var normed = [];
      for (var k = 0; k < keys.length; k++) {
        var nk = norm(keys[k]);
        if (nk) normed.push(nk);
      }
      INDEX.push({ food: f, keys: normed });
    }
  }

  function searchFoods(query, limit) {
    if (!INDEX) buildIndex();
    var q = norm(query);
    if (!q) return [];
    var out = [];
    for (var i = 0; i < INDEX.length; i++) {
      var keys = INDEX[i].keys, best = 0;
      for (var k = 0; k < keys.length; k++) {
        var s = pairScore(q, keys[k]);
        if (s > best) best = s;
        if (best === 1) break;
      }
      if (best > 0.3) out.push({ food: INDEX[i].food, score: best, i: i });
    }
    out.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
    return out.slice(0, limit || 5).map(function (x) { return { food: x.food, score: x.score }; });
  }

  /* ---------- satuan & porsi ---------- */
  var UNITS = {
    g: { abs: 1 }, gr: { abs: 1 }, gram: { abs: 1 }, grams: { abs: 1 },
    kg: { abs: 1000 }, kilogram: { abs: 1000 }, kilo: { abs: 1000 },
    ons: { abs: 100 }, hg: { abs: 100 },
    ml: { abs: 1 }, mili: { abs: 1 }, cc: { abs: 1 },
    liter: { abs: 1000 }, litre: { abs: 1000 }, l: { abs: 1000 },
    sdm: { abs: 15 }, sendok: { abs: 15 }, 'sendok-makan': { abs: 15 },
    sdt: { abs: 5 }, 'sendok-teh': { abs: 5 },
    porsi: { f: 1 }, portion: { f: 1 }, serving: { f: 1 }, sajian: { f: 1 }, set: { f: 1 },
    piring: { f: 1.25 }, plate: { f: 1.25 },
    mangkuk: { f: 1.2 }, mangkok: { f: 1.2 }, bowl: { f: 1.2 },
    gelas: { f: 1.2 }, glass: { f: 1.2 }, cangkir: { f: 1 }, cup: { f: 1.2 },
    potong: { f: 1 }, potongan: { f: 1 }, piece: { f: 1 }, pieces: { f: 1 }, slice: { f: 1 }, slices: { f: 1 },
    buah: { f: 1 }, biji: { f: 1 }, butir: { f: 1 }, pcs: { f: 1 }, pc: { f: 1 },
    ekor: { f: 1 }, lembar: { f: 1 }, lembaran: { f: 1 }, iris: { f: 0.35 }, siung: { f: 0.15 },
    bungkus: { f: 1 }, pack: { f: 1 }, bks: { f: 1 }, sachet: { f: 1 }, renceng: { f: 1 },
    kaleng: { f: 1.2 }, can: { f: 1.2 }, botol: { f: 1.5 }, bottle: { f: 1.5 },
    scoop: { f: 0.6 }, tusuk: { f: 0.4 }, batang: { f: 0.3 }, bar: { f: 1 },
    centong: { f: 0.9 }, bonggol: { f: 1 }, tandan: { f: 1 }, '': { f: 1 }
  };

  var ATTACHED = {
    sepiring: '1 piring', semangkuk: '1 mangkuk', semangkok: '1 mangkuk',
    segelas: '1 gelas', secangkir: '1 cangkir', sepotong: '1 potong',
    sebuah: '1 buah', sebiji: '1 biji', sebutir: '1 butir', selembar: '1 lembar',
    sebungkus: '1 bungkus', sesendok: '1 sdm', seiris: '1 iris', seekor: '1 ekor',
    secentong: '1 centong', sekaleng: '1 kaleng', sebotol: '1 botol', seporsi: '1 porsi',
    setengah: '0.5', separuh: '0.5', seperempat: '0.25'
  };

  var NUM_WORDS = {
    satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8,
    sembilan: 9, sepuluh: 10, sebelas: 11, duabelas: 12,
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    half: 0.5, quarter: 0.25
  };

  var STOP = {
    makan: 1, minum: 1, saya: 1, aku: 1, tadi: 1, pagi: 1, siang: 1, malam: 1,
    subuh: 1, sarapan: 1, sebanyak: 1, dengan: 1, dgn: 1, pakai: 1, pake: 1,
    sama: 1, plus: 1, dan: 1, aja: 1, saja: 1, ya: 1, dong: 1, sih: 1,
    mau: 1, pengen: 1, ingin: 1, habis: 1, barusan: 1, sekitar: 1, kira: 1,
    kurang: 1, lebih: 1, i: 1, ate: 1, drink: 1, drank: 1, had: 1, for: 1,
    breakfast: 1, lunch: 1, dinner: 1, snack: 1, of: 1, some: 1, a: 1, an: 1,
    the: 1, my: 1, with: 1, and: 1
  };

  function isWordNum(t) { return NUM_WORDS[t] != null; }

  /* ---------- parsing kalimat ---------- */
  function cleanSegment(raw) {
    var s = String(raw || '').toLowerCase()
      .replace(/½/g, ' 1/2 ').replace(/¼/g, ' 1/4 ').replace(/¾/g, ' 3/4 ').replace(/⅓/g, ' 1/3 ')
      .replace(/(\d),(\d)/g, '$1.$2')
      .replace(/[^a-z0-9./\s-]/g, ' ')
      .replace(/\s+/g, ' ').trim();

    // "sendok makan" -> "sdm", "sendok teh" -> "sdt"
    s = s.replace(/\bsendok\s+makan\b/g, 'sdm').replace(/\bsendok\s+teh\b/g, 'sdt');

    var toks = s.split(' ');
    for (var i = 0; i < toks.length; i++) {
      if (ATTACHED[toks[i]]) toks[i] = ATTACHED[toks[i]];
      else if (NUM_WORDS[toks[i]] != null) toks[i] = String(NUM_WORDS[toks[i]]);
    }
    s = toks.join(' ');

    // "250ml" -> "250 ml"
    s = s.replace(/(\d)\s*(kg|gr|gram|g|ml|liter|l|ons|sdm|sdt|pcs)\b/g, '$1 $2');
    return s;
  }

  function splitSegments(text) {
    var t = String(text || '')
      .replace(/½/g, ' 1/2 ').replace(/¼/g, ' 1/4 ').replace(/¾/g, ' 3/4 ')
      .replace(/(\d),(\d)/g, '$1.$2');
    return t.split(/\r?\n|[;]+|(?:,)+(?=\s|$)|\s+(?:dan|plus|sama|serta|and|also|dengan|pakai|pake|bareng|bersama)\s+|\s*\+\s*/i)
      .map(function (x) { return x.trim(); })
      .filter(Boolean);
  }

  function parseSegment(seg) {
    var s = cleanSegment(seg);
    if (!s) return null;

    var tokens = s.split(' ').filter(Boolean);
    var qty = null, unit = null, i;
    var used = {};

    for (i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      var m = /^(\d+(?:\.\d+)?)(?:\/(\d+))?$/.exec(t);
      var num = null;
      if (m) num = m[2] ? parseFloat(m[1]) / parseFloat(m[2]) : parseFloat(m[1]);
      if (num != null && isFinite(num) && num > 0 && num < 10000) {
        qty = num; used[i] = 1;
        if (tokens[i + 1] && UNITS[tokens[i + 1]] && tokens[i + 1] !== '') {
          unit = tokens[i + 1]; used[i + 1] = 1;
        }
        break;
      }
      if (!unit && UNITS[t] && t !== '') { unit = t; used[i] = 1; }
    }

    var nameTokens = [];
    for (i = 0; i < tokens.length; i++) {
      if (used[i]) continue;
      if (STOP[tokens[i]]) continue;
      nameTokens.push(tokens[i]);
    }
    var name = nameTokens.join(' ').trim();
    if (!name) return null;

    return { raw: seg, name: name, qty: qty, unit: unit };
  }

  var PIECE_UNITS = {
    potong: 1, potongan: 1, buah: 1, biji: 1, butir: 1, pcs: 1, pc: 1, ekor: 1,
    lembar: 1, lembaran: 1, iris: 1, siung: 1, tusuk: 1, batang: 1, bar: 1,
    slice: 1, slices: 1, piece: 1, pieces: 1, scoop: 1
  };

  function unitGrams(unit, food, qty) {
    var serve = food.serve || { label: 'porsi', grams: 150 };
    if (!unit) return qty * serve.grams;
    if (unit === serve.label) return qty * serve.grams;
    if (PIECE_UNITS[unit] && food.piece) {
      var pf = UNITS[unit] && UNITS[unit].f != null ? UNITS[unit].f : 1;
      return qty * pf * food.piece;
    }
    var u = UNITS[unit];
    if (!u) return qty * serve.grams;
    if (u.abs != null) return qty * u.abs;
    return qty * (u.f == null ? 1 : u.f) * serve.grams;
  }

  function resolveGrams(food, qty, unit) {
    var serve = food.serve || { label: 'porsi', grams: 150 };
    if (!unit) {
      // tanpa satuan: "2 bakso" berarti 2 butir, "bakso" berarti 1 porsi
      if (food.piece && qty > 1) return qty * food.piece;
      return qty * serve.grams;
    }
    return unitGrams(unit, food, qty);
  }

  function confLabel(score) {
    if (score >= 0.9) return 'yakin';
    if (score >= 0.72) return 'cocok';
    return 'mirip';
  }

  /* ---------- estimasi lokal untuk makanan tak dikenal ---------- */
  var RULES = [
    { re: /(goreng|fried|crispy|krispi|tepung)/, k: 250, p: 9, c: 20, f: 15, cat: 'camilan' },
    { re: /(bakar|panggang|grill|grilled|roast|roasted)/, k: 180, p: 18, c: 3, f: 10, cat: 'lauk' },
    { re: /(kukus|rebus|steam|steamed|boiled)/, k: 110, p: 10, c: 8, f: 4, cat: 'lauk' },
    { re: /(kuah|sop|sup|soto|soup|broth)/, k: 70, p: 5, c: 5, f: 3, cat: 'lauk' },
    { re: /(kue|cake|bolu|manis|sweet|dessert|puding|pudding|donat|donut|pastry|pancake|waffle)/, k: 330, p: 5, c: 45, f: 14, cat: 'manis' },
    { re: /(\bes\b|jus|juice|teh|tea|kopi|coffee|latte|minuman|drink|soda|boba|smoothie|sirup|syrup)/, k: 50, p: 1, c: 10, f: 1.5, cat: 'minuman' },
    { re: /(susu|milk|yogurt|yoghurt|keju|cheese)/, k: 80, p: 3.5, c: 6, f: 4.5, cat: 'minuman' },
    { re: /(nasi|rice)/, k: 150, p: 3, c: 28, f: 3, cat: 'pokok' },
    { re: /(mie|mi\b|noodle|pasta|bihun|kwetiau|spaghetti|macaroni)/, k: 170, p: 6, c: 24, f: 6, cat: 'pokok' },
    { re: /(ayam|chicken)/, k: 200, p: 20, c: 5, f: 11, cat: 'lauk' },
    { re: /(sapi|daging|beef|meat|kambing|mutton|lamb)/, k: 230, p: 20, c: 2, f: 16, cat: 'lauk' },
    { re: /(ikan|fish|salmon|tuna|udang|shrimp|cumi|squid|seafood)/, k: 160, p: 20, c: 2, f: 8, cat: 'lauk' },
    { re: /(tahu|tempe|tofu|tempeh)/, k: 150, p: 14, c: 8, f: 8, cat: 'lauk' },
    { re: /(sayur|vegetable|veggie|salad|tumis)/, k: 55, p: 2.5, c: 6, f: 2.5, cat: 'sayur' },
    { re: /(telur|egg)/, k: 155, p: 13, c: 2, f: 11, cat: 'lauk' },
    { re: /(roti|bread|toast|sandwich|bun)/, k: 260, p: 9, c: 45, f: 5, cat: 'sarapan' },
    { re: /(coklat|cokelat|chocolate|cokoa|cocoa)/, k: 500, p: 6, c: 55, f: 28, cat: 'manis' },
    { re: /(buah|fruit)/, k: 55, p: 0.7, c: 13, f: 0.3, cat: 'buah' },
    { re: /(kacang|nut|almond|peanut|cashew|walnut)/, k: 570, p: 23, c: 20, f: 46, cat: 'camilan' }
  ];

  function estimateLocal(name) {
    var q = norm(name);
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i].re.test(q)) {
        var r = RULES[i];
        var serve = 150, label = 'porsi';
        if (r.cat === 'minuman') { serve = 250; label = 'gelas'; }
        else if (r.cat === 'manis') { serve = 80; label = 'potong'; }
        else if (r.cat === 'camilan') { serve = 60; label = 'buah'; }
        else if (r.cat === 'buah') { serve = 100; label = 'buah'; }
        return { per100: { k: r.k, p: r.p, c: r.c, f: r.f }, cat: r.cat, serve: { label: label, grams: serve } };
      }
    }
    return { per100: { k: 180, p: 8, c: 20, f: 7 }, cat: 'pokok', serve: { label: 'porsi', grams: 150 } };
  }

  function titleCase(s) {
    return String(s || '').replace(/\b[a-z]/g, function (m) { return m.toUpperCase(); });
  }

  var seq = 0;
  function nextId() { return 'i' + (++seq) + '_' + Math.random().toString(36).slice(2, 6); }

  /* ---------- parse input lengkap -> item ---------- */
  function parseInput(text) {
    var segs = splitSegments(text);
    var items = [];

    for (var i = 0; i < segs.length; i++) {
      var p = parseSegment(segs[i]);
      if (!p) continue;

      var results = searchFoods(p.name, 4);
      var top = results[0];
      var qty = p.qty == null ? 1 : p.qty;
      var unit = p.unit || null;

      if (top && top.score >= 0.56) {
        var food = top.food;
        var grams = resolveGrams(food, qty, unit);
        items.push({
          id: nextId(),
          raw: p.raw,
          query: p.name,
          name: food.n,
          cat: food.cat,
          emoji: (CATS[food.cat] || {}).e || '🍽️',
          qty: qty,
          unit: unit || (food.piece && qty > 1 ? 'butir' : food.serve.label),
          grams: Math.max(1, Math.round(grams)),
          per100: { k: food.kcal, p: food.pro, c: food.carb, f: food.fat },
          src: 'db',
          conf: top.score,
          confLabel: confLabel(top.score),
          alts: results.slice(1, 4).filter(function (r) { return r.score >= 0.3; }).map(function (r) {
            return { id: r.food.id, name: r.food.n, emoji: (CATS[r.food.cat] || {}).e || '🍽️', serve: r.food.serve, per100: { k: r.food.kcal, p: r.food.pro, c: r.food.carb, f: r.food.fat }, cat: r.food.cat };
          }),
          pending: false,
          note: ''
        });
      } else {
        var est = estimateLocal(p.name);
        var gramsU = unit ? unitGrams(unit, { serve: est.serve }, qty) : qty * est.serve.grams;
        items.push({
          id: nextId(),
          raw: p.raw,
          query: p.name,
          name: titleCase(p.name),
          cat: est.cat,
          emoji: (CATS[est.cat] || {}).e || '🍽️',
          qty: qty,
          unit: unit || est.serve.label,
          grams: Math.max(1, Math.round(gramsU)),
          per100: est.per100,
          src: 'unknown',
          conf: 0,
          confLabel: 'perkiraan',
          alts: results.filter(function (r) { return r.score >= 0.3; }).slice(0, 3).map(function (r) {
            return { id: r.food.id, name: r.food.n, emoji: (CATS[r.food.cat] || {}).e || '🍽️', serve: r.food.serve, per100: { k: r.food.kcal, p: r.food.pro, c: r.food.carb, f: r.food.fat }, cat: r.food.cat };
          }),
          pending: false,
          note: ''
        });
      }
    }
    return items;
  }

  function totals(item) {
    var g = item.grams / 100;
    return {
      k: item.per100.k * g,
      p: item.per100.p * g,
      c: item.per100.c * g,
      f: item.per100.f * g
    };
  }

  function applyAlternative(item, alt) {
    item.name = alt.name;
    item.emoji = alt.emoji;
    item.cat = alt.cat;
    item.per100 = alt.per100;
    item.src = 'db';
    item.conf = 0.95;
    item.confLabel = 'pilih manual';
    item.alts = [];
    item.pending = false;
    if (!item.unit || item.unit === '') item.unit = alt.serve.label;
    return item;
  }

  KC.engine = {
    norm: norm,
    lev: lev,
    searchFoods: searchFoods,
    parseSegment: parseSegment,
    parseInput: parseInput,
    estimateLocal: estimateLocal,
    unitGrams: unitGrams,
    UNITS: UNITS,
    totals: totals,
    applyAlternative: applyAlternative,
    nextId: nextId
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = KC.engine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
