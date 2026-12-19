/* =========================================================
   app.js — logika aplikasi, event, alur analisis & AI
   ========================================================= */
(function (root) {
  'use strict';

  var KC = root.KC;
  var store = KC.store, engine = KC.engine, ai = KC.ai, ui = KC.ui, motion = KC.motion;
  var doc = root.document;

  var els = {};

  var app = {
    today: store.keyOf(new Date()),
    sel: store.keyOf(new Date()),
    batch: [],
    busy: false,
    aiBusy: false,
    newIds: {},
    phIndex: 0
  };

  var SUGGESTIONS = [
    'Terang bulan 2 potong',
    'Nasi goreng 1 porsi + es teh manis',
    'Kopi susu 1 gelas',
    'Ayam geprek 1 porsi',
    '2 telur rebus, roti gandum 2 lembar',
    'Jus alpukat 1 gelas',
    'Bakso 1 mangkuk',
    'Bubble tea 1 gelas',
    'Pizza 2 potong',
    'Sate ayam 10 tusuk'
  ];

  var PLACEHOLDERS = [
    'Contoh: terang bulan 2 potong, es teh manis…',
    'Coba: nasi padang 1 porsi + es jeruk…',
    'Coba: 2 telur rebus, roti gandum 2 lembar…',
    'Coba: kopi susu 1 gelas…',
    'Coba: seblak 1 mangkuk, kerupuk 3 buah…',
    'Coba: 100 gram dada ayam rebus…'
  ];

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function num(v, fallback) { var n = parseFloat(v); return isFinite(n) ? n : fallback; }

  /* =========================================================
     RENDER
     ========================================================= */
  function buildInsights(s) {
    var target = store.state.target;
    var mt = ui.macroTargets(target);
    var isToday = app.sel === app.today;
    var hour = new Date().getHours();
    var list = [];

    if (!s.count) {
      list.push(isToday
        ? { tone: 'info', text: 'Belum ada catatan hari ini. Tulis menu pertamamu di atas — misalnya “terang bulan 2 potong” — dan aku uraikan kalorinya.' }
        : { tone: 'info', text: 'Tidak ada catatan di tanggal ini. Pilih hari lain, atau tambahkan makanan sekarang.' });
      return list;
    }

    var ratio = s.kcal / target;
    if (ratio > 1.05) {
      list.push({ tone: 'warn', text: 'Kalori sudah lewat ' + ui.nf(s.kcal - target) + ' kkal dari target. Sisa hari ini: perbanyak air putih dan sayur, lalu jalan santai 15–20 menit.' });
    } else if (ratio >= 0.88) {
      list.push({ tone: 'good', text: 'Hampir pas target. Sisa ' + ui.nf(Math.max(0, target - s.kcal)) + ' kkal — camilan ringan seperti buah atau yogurt sudah cukup.' });
    } else if (ratio >= 0.45) {
      list.push({ tone: 'good', text: 'Ritmenya on-track. Masih ada ' + ui.nf(target - s.kcal) + ' kkal untuk makan berikutnya.' });
    } else if (isToday && hour >= 19) {
      list.push({ tone: 'info', text: 'Kalori masih ' + ui.nf(s.kcal) + ' kkal padahal hari sudah malam. Kalau belum makan malam, pilih porsi seimbang agar energi tidak kurang.' });
    } else {
      list.push({ tone: 'good', text: 'Awal yang bagus: ' + ui.nf(s.kcal) + ' kkal tercatat, sisa ' + ui.nf(Math.max(0, target - s.kcal)) + ' kkal dari target.' });
    }

    if (ratio >= 0.3 && s.pro < mt.p * 0.65) {
      list.push({ tone: 'info', text: 'Protein baru ' + Math.round(s.pro / mt.p * 100) + '% dari target. Tambah telur, ayam, ikan, tahu, atau tempe.' });
    } else if (s.pro >= mt.p) {
      list.push({ tone: 'good', text: 'Protein sudah memenuhi target — kenyang lebih lama dan otot terjaga.' });
    }

    if (s.fat > mt.f * 1.05) {
      list.push({ tone: 'warn', text: 'Lemak sudah ' + Math.round(s.fat / mt.f * 100) + '% dari target. Untuk sisanya pilih masakan kukus, rebus, atau bakar.' });
    } else if (s.carb > mt.c * 1.1) {
      list.push({ tone: 'warn', text: 'Karbohidrat mendominasi (' + Math.round(s.carb * 4 / Math.max(1, s.kcal) * 100) + '% kalori). Seimbangkan dengan protein dan sayur.' });
    } else if (s.pro >= mt.p && s.fat <= mt.f && Math.abs(s.kcal - target) <= target * 0.1) {
      list.push({ tone: 'good', text: 'Gizi hari ini seimbang: kalori, protein, dan lemak sama-sama mendekati target.' });
    }

    return list.slice(0, 3);
  }

  function renderAll(initial) {
    var s = store.summary(app.sel);
    var target = store.state.target;

    ui.renderHeader(app.sel, app.today);
    ui.renderSummary(s, target);
    ui.renderInsights(buildInsights(s));
    ui.renderWeek(store.week(app.today, 7), target, app.sel);

    if (initial) {
      var all = {};
      store.getItems(app.sel).forEach(function (it) { all[it.id] = true; });
      ui.renderLog(store.getItems(app.sel), all, true);
    } else {
      ui.renderLog(store.getItems(app.sel), app.newIds, false);
      app.newIds = {};
    }
  }

  /* =========================================================
     TANGGAL
     ========================================================= */
  function setDate(key) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key || '')) return;
    if (key > app.today) key = app.today;
    if (key === app.sel) return;
    app.sel = key;
    app.newIds = {};
    renderAll(false);
    ui.swap([els.summaryCard, els.timelineCard, els.weekCard]);
  }

  /* =========================================================
     ANALISIS & REVIEW
     ========================================================= */
  function findBatch(id) {
    for (var i = 0; i < app.batch.length; i++) if (app.batch[i].id === id) return app.batch[i];
    return null;
  }

  function autosize() {
    var t = els.input;
    t.style.height = 'auto';
    var h = Math.max(64, Math.min(190, t.scrollHeight));
    t.style.height = h + 'px';
  }

  function updatePh() {
    els.inputWrap.classList.toggle('has-value', els.input.value.length > 0);
  }

  function setInput(text) {
    els.input.value = text;
    autosize();
    updatePh();
    els.input.focus();
    try { els.input.setSelectionRange(text.length, text.length); } catch (e) {}
  }

  function analyze() {
    if (app.busy) return;
    var text = els.input.value.trim();
    if (!text) {
      ui.shake(els.inputWrap);
      els.input.focus();
      return;
    }

    app.busy = true;
    ui.setBusy(true);

    // jeda singkat agar status "menghitung" terlihat & terasa halus
    setTimeout(function () {
      var items;
      try {
        items = engine.parseInput(text);
      } catch (e) {
        items = [];
      }

      if (!items.length) {
        app.busy = false;
        ui.setBusy(false);
        ui.shake(els.inputWrap);
        ui.toast('Tidak menemukan makanan. Contoh: “nasi goreng 1 porsi”.', { tone: 'warn' });
        return;
      }

      var aiOn = store.state.ai.mode !== 'off';
      var needAi = [];
      items.forEach(function (it) {
        if (it.src === 'unknown') {
          it.pending = aiOn;
          it.lowConf = true;
          if (aiOn) needAi.push(it);
          else it.src = 'guess';
        } else if (it.conf < 0.66 && aiOn) {
          it.pending = true;
          it.lowConf = true;
          needAi.push(it);
        }
      });

      app.batch = items;
      ui.renderReview(items);
      app.busy = false;
      ui.setBusy(false);

      if (root.innerWidth < 820) {
        setTimeout(function () {
          if (els.review && !els.review.hidden) {
            els.review.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }, 120);
      }

      if (needAi.length) enrichWithAI(needAi);
    }, 220);
  }

  function replaceCard(it) {
    var card = els.review.querySelector('.rv-item[data-id="' + it.id + '"]');
    if (!card) return;
    var tmp = doc.createElement('div');
    tmp.innerHTML = ui.reviewCardHTML(it, 0);
    var fresh = tmp.firstElementChild;
    if (fresh) {
      fresh.classList.add('is-flash');
      card.replaceWith(fresh);
    }
  }

  function fallbackLocal(targets) {
    targets.forEach(function (it) {
      it.pending = false;
      it.src = 'guess';
      it.hasAi = false;
      it.confLabel = 'perkiraan';
      replaceCard(it);
    });
    ui.updateReviewTotal(app.batch);
  }

  function enrichWithAI(targets) {
    app.aiBusy = true;
    var payload = targets.map(function (it) {
      return { name: it.query || it.name, qty: it.qty, unit: it.unit, grams: it.grams };
    });

    ai.estimate(payload, store.state.ai).then(function (res) {
      var byIndex = {};
      (res || []).forEach(function (r) { byIndex[r.index] = r; });
      var updated = 0;

      targets.forEach(function (it, i) {
        if (app.batch.indexOf(it) === -1) return; // sudah dibatalkan pengguna
        var r = byIndex[i];
        if (!r) return;
        var wasUnknown = it.src === 'unknown';
        it.per100 = r.per100;
        it.grams = r.grams;
        if (r.nama) {
          var nm = String(r.nama).trim().slice(0, 80);
          if (nm) {
            it.name = nm.charAt(0).toUpperCase() + nm.slice(1);
            if (wasUnknown) {
              var est = engine.estimateLocal(nm);
              it.cat = est.cat;
              it.emoji = (KC.CATS[est.cat] || {}).e || it.emoji;
            }
          }
        }
        it.src = 'ai';
        it.pending = false;
        it.hasAi = true;
        it.conf = 0.9;
        it.note = r.note || '';
        it.edited = false;
        replaceCard(it);
        updated++;
      });

      // item yang tidak mendapat jawaban AI tetap harus selesai (tanpa menggantung)
      var remaining = targets.filter(function (it) { return app.batch.indexOf(it) !== -1 && it.pending; });
      if (remaining.length) fallbackLocal(remaining);
      else ui.updateReviewTotal(app.batch);

      if (updated) {
        ui.toast('AI memperbarui ' + updated + ' item', { tone: 'ok', life: 2400 });
      }
    }).catch(function (err) {
      fallbackLocal(targets.filter(function (it) { return app.batch.indexOf(it) !== -1 && it.pending; }));
      ui.toast((err && err.message) || 'AI gagal merespons — pakai perkiraan lokal.', { tone: 'error', life: 5200 });
    }).then(function () {
      app.aiBusy = false;
    });
  }

  function setGrams(it, grams, card) {
    var g = Math.round(Number(grams) || 0);
    if (g < 1) g = 1;
    if (g > 5000) g = 5000;
    it.grams = g;
    it.edited = true;
    ui.refreshReviewCard(card, it);
    ui.updateReviewTotal(app.batch);
  }

  function dropReviewItem(it, card) {
    var finish = function () {
      app.batch = app.batch.filter(function (x) { return x.id !== it.id; });
      if (!app.batch.length) { ui.renderReview([]); return; }
      var n = app.batch.length;
      var c = els.review.querySelector('.rv-count');
      if (c) c.textContent = n + ' item';
      var sp = els.review.querySelector('[data-act="save"] span');
      if (sp) sp.textContent = 'Simpan ' + n + ' item';
      ui.updateReviewTotal(app.batch);
    };
    if (!card) { finish(); return; }
    motion.collapse(card).then(function () { if (card.parentNode) card.remove(); finish(); });
  }

  function cancelReview() {
    if (!app.batch.length) return;
    var box = els.review;
    var done = function () {
      app.batch = [];
      ui.renderReview([]);
      els.input.focus();
    };
    if (motion.reduced() || !box.animate) { done(); return; }
    var a = box.animate([
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(-8px) scale(.985)' }
    ], { duration: 220, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    a.onfinish = function () { a.cancel(); done(); };
  }

  function saveReview() {
    if (app.busy) return;
    if (!app.batch.length) return;

    if (app.batch.some(function (it) { return it.pending; })) {
      ui.toast('Tunggu sebentar — AI masih menghitung item yang tersisa.', { tone: 'warn' });
      return;
    }

    app.busy = true;
    var items = app.batch.slice();
    var cards = Array.prototype.slice.call(els.review.querySelectorAll('.rv-item'));

    var collapseAll = function () {
      cards.forEach(function (c) { motion.collapse(c); });
      return sleep(motion.reduced() ? 0 : 300);
    };

    collapseAll().then(function () {
      var logItems = items.map(function (it) {
        var t = engine.totals(it);
        return {
          id: it.id,
          name: it.name,
          emoji: it.emoji,
          kcal: t.k, pro: t.p, carb: t.c, fat: t.f,
          grams: it.grams, qty: it.qty, unit: it.unit,
          src: it.src === 'ai' ? 'ai' : it.src === 'db' ? 'db' : 'guess',
          note: it.note || '',
          edited: !!it.edited
        };
      });

      store.addItems(app.sel, logItems);

      app.newIds = {};
      logItems.forEach(function (it) { app.newIds[it.id] = true; });
      var totalK = logItems.reduce(function (a, b) { return a + b.kcal; }, 0);

      app.batch = [];
      ui.renderReview([]);
      els.input.value = '';
      autosize();
      updatePh();

      renderAll(false);
      ui.toast(items.length + ' item tersimpan · ' + ui.nf(totalK) + ' kkal', { tone: 'ok' });
      app.busy = false;
    });
  }

  /* =========================================================
     HAPUS DARI LOG
     ========================================================= */
  function removeLogItem(id) {
    var row = els.log.querySelector('.log-row[data-id="' + id + '"]');
    var finish = function () {
      store.removeItem(app.sel, id);
      renderAll(false);
    };
    if (!row) { finish(); return; }
    motion.collapse(row).then(finish);
  }

  function clearDay() {
    var rows = Array.prototype.slice.call(els.log.querySelectorAll('.log-row'));
    if (!rows.length) return;
    if (!root.confirm('Hapus semua catatan makanan di hari ini?')) return;
    rows.forEach(function (r, i) {
      setTimeout(function () { motion.collapse(r); }, Math.min(i, 10) * 35);
    });
    setTimeout(function () {
      store.clearDay(app.sel);
      renderAll(false);
      ui.toast('Catatan hari ini dihapus');
    }, motion.reduced() ? 0 : 420);
  }

  /* =========================================================
     TEMA
     ========================================================= */
  function applyTheme(animate) {
    var t = store.state.theme;
    var paint = function () {
      doc.documentElement.setAttribute('data-theme', t);
      var meta = doc.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', t === 'dark' ? '#0A0E0C' : '#F4F5F2');
    };
    if (animate && doc.startViewTransition && !motion.reduced()) {
      try { doc.startViewTransition(paint); return; } catch (e) { /* fallback */ }
    }
    paint();
  }

  function toggleTheme() {
    store.state.theme = store.state.theme === 'dark' ? 'light' : 'dark';
    store.save();
    applyTheme(true);
  }

  /* =========================================================
     PENGATURAN
     ========================================================= */
  function computeTdee() {
    var sex = els.pfSex.value;
    var w = Math.min(350, Math.max(20, num(els.pfWeight.value, 65)));
    var h = Math.min(250, Math.max(100, num(els.pfHeight.value, 170)));
    var a = Math.min(110, Math.max(10, num(els.pfAge.value, 25)));
    var act = parseFloat(els.pfActivity.value) || 1.375;
    var goal = parseFloat(els.pfGoal.value) || 0;
    var bmr = 10 * w + 6.25 * h - 5 * a + (sex === 'm' ? 5 : -161);
    var tdee = Math.round(Math.max(1000, bmr * act + goal) / 10) * 10;
    els.tdeeOut.textContent = ui.nf(tdee) + ' kkal';
    return tdee;
  }

  function syncProfileInputs() {
    var p = store.state.profile;
    els.pfSex.value = p.sex;
    els.pfWeight.value = p.weight;
    els.pfHeight.value = p.height;
    els.pfAge.value = p.age;
    els.pfActivity.value = String(p.activity);
    els.pfGoal.value = String(p.goal);
    computeTdee();
  }

  function syncAiUI() {
    var a = store.state.ai;
    var modes = ['off', 'free', 'openai'];
    var idx = Math.max(0, modes.indexOf(a.mode));
    Array.prototype.forEach.call(els.aiModeSeg.querySelectorAll('[data-mode]'), function (b) {
      var on = b.dataset.mode === a.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    els.segThumb.style.transform = 'translateX(' + (idx * 100) + '%)';
    els.aiFields.hidden = a.mode !== 'openai';
    els.aiBase.value = a.base;
    els.aiModel.value = a.model;
    els.aiKey.value = a.key;

    var hints = {
      off: 'AI nonaktif. Semua dihitung dari database lokal (259 makanan & minuman) + perkiraan kata kunci.',
      free: 'Mode gratis memakai layanan publik tanpa API key (batas ±1 permintaan per 45 detik). Database lokal tetap instan, AI hanya dipakai untuk makanan yang belum dikenali.',
      openai: 'Pakai endpoint kompatibel OpenAI dengan API key milikmu — tanpa batas gratis. Kunci disimpan di browser ini saja.'
    };
    els.aiHint.textContent = hints[a.mode] || hints.free;
  }

  function syncSettings() {
    els.setTarget.value = store.state.target;
    Array.prototype.forEach.call(els.quickTargets.children, function (b) {
      b.classList.toggle('is-active', parseInt(b.dataset.v, 10) === store.state.target);
    });
    syncProfileInputs();
    syncAiUI();
    els.aiFields.hidden = store.state.ai.mode !== 'openai';
  }

  function openSettings(focusTarget) {
    syncSettings();
    ui.openModal(els.settingsModal);
    if (focusTarget) {
      setTimeout(function () {
        els.setTarget.focus();
        try { els.setTarget.select(); } catch (e) {}
      }, 420);
    }
  }

  function closeSettings() {
    ui.closeModal(els.settingsModal);
  }

  function setTargetValue(v, silent) {
    v = Math.round(Number(v) || 0);
    if (v < 800) v = 800;
    if (v > 8000) v = 8000;
    store.state.target = v;
    store.save();
    els.setTarget.value = v;
    Array.prototype.forEach.call(els.quickTargets.children, function (b) {
      b.classList.toggle('is-active', parseInt(b.dataset.v, 10) === v);
    });
    renderAll(false);
    if (!silent) ui.toast('Target harian: ' + ui.nf(v) + ' kkal', { tone: 'ok', life: 2200 });
  }

  /* =========================================================
     EVENT
     ========================================================= */
  function bind() {
    /* --- input --- */
    els.input.addEventListener('input', function () { autosize(); updatePh(); });
    els.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        analyze();
      } else if (e.key === 'Escape') {
        cancelReview();
      }
    });
    els.analyzeBtn.addEventListener('click', function (e) {
      motion.ripple(els.analyzeBtn, e);
      analyze();
    });

    /* --- chips --- */
    els.chipsRow.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      var txt = chip.dataset.text || chip.textContent;
      setInput(txt);
      analyze();
    });

    /* --- tanggal --- */
    els.prevDay.addEventListener('click', function () { setDate(store.shiftKey(app.sel, -1)); });
    els.nextDay.addEventListener('click', function () { setDate(store.shiftKey(app.sel, 1)); });
    els.todayBtn.addEventListener('click', function () {
      app.today = store.keyOf(new Date());
      setDate(app.today);
    });
    els.datePicker.addEventListener('change', function () { setDate(els.datePicker.value); });
    els.brandLink.addEventListener('click', function (e) {
      e.preventDefault();
      app.today = store.keyOf(new Date());
      setDate(app.today);
      root.scrollTo({ top: 0, behavior: motion.reduced() ? 'auto' : 'smooth' });
    });

    /* --- tren 7 hari --- */
    els.weekChart.addEventListener('click', function (e) {
      var b = e.target.closest('.wd');
      if (b && b.dataset.date) setDate(b.dataset.date);
    });

    /* --- log --- */
    els.log.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act="del"]');
      if (!btn) return;
      var row = btn.closest('.log-row');
      if (row) removeLogItem(row.dataset.id);
    });
    els.clearDay.addEventListener('click', clearDay);

    /* --- review --- */
    els.review.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.dataset.act;
      var card = btn.closest('.rv-item');
      var it = card ? findBatch(card.dataset.id) : null;

      if (act === 'cancel') { cancelReview(); return; }
      if (act === 'save') { saveReview(); return; }
      if (!it) return;

      if (act === 'step') {
        motion.ripple(btn, e);
        setGrams(it, it.grams + parseInt(btn.dataset.d, 10), card);
      } else if (act === 'drop') {
        dropReviewItem(it, card);
      } else if (act === 'alt') {
        var altId = parseInt(btn.dataset.alt, 10);
        var alt = null;
        for (var i = 0; i < (it.alts || []).length; i++) {
          if (it.alts[i].id === altId) { alt = it.alts[i]; break; }
        }
        if (alt) {
          engine.applyAlternative(it, alt);
          it.pending = false;
          it.note = 'Dipilih manual dari saran';
          replaceCard(it);
          ui.updateReviewTotal(app.batch);
        }
      }
    });
    els.review.addEventListener('change', function (e) {
      if (!e.target.classList.contains('step-input')) return;
      var card = e.target.closest('.rv-item');
      var it = card ? findBatch(card.dataset.id) : null;
      if (!it) return;
      setGrams(it, e.target.value, card);
    });
    els.review.addEventListener('keydown', function (e) {
      if (e.target.classList.contains('step-input') && e.key === 'Enter') {
        e.preventDefault();
        e.target.blur();
      }
    });

    /* --- tema & pengaturan --- */
    els.themeBtn.addEventListener('click', toggleTheme);
    els.settingsBtn.addEventListener('click', function () { openSettings(false); });
    els.targetBtn.addEventListener('click', function () { openSettings(true); });

    els.settingsModal.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) closeSettings();
    });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !els.settingsModal.hidden) closeSettings();
    });

    /* --- field pengaturan --- */
    els.setTarget.addEventListener('change', function () { setTargetValue(els.setTarget.value); });
    els.quickTargets.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-v]');
      if (!b) return;
      motion.ripple(b, e);
      setTargetValue(b.dataset.v);
    });

    ['pfSex', 'pfWeight', 'pfHeight', 'pfAge', 'pfActivity', 'pfGoal'].forEach(function (id) {
      els[id].addEventListener('change', function () {
        store.state.profile = {
          sex: els.pfSex.value,
          weight: Math.min(350, Math.max(20, num(els.pfWeight.value, 65))),
          height: Math.min(250, Math.max(100, num(els.pfHeight.value, 170))),
          age: Math.min(110, Math.max(10, num(els.pfAge.value, 25))),
          activity: parseFloat(els.pfActivity.value) || 1.375,
          goal: parseFloat(els.pfGoal.value) || 0
        };
        store.save();
        computeTdee();
      });
    });
    els.applyTdee.addEventListener('click', function (e) {
      motion.ripple(els.applyTdee, e);
      var v = computeTdee();
      setTargetValue(v);
    });

    els.aiModeSeg.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (!b) return;
      motion.ripple(b, e);
      store.state.ai.mode = b.dataset.mode;
      store.save();
      syncAiUI();
    });
    [['aiBase', 'base'], ['aiModel', 'model'], ['aiKey', 'key']].forEach(function (pair) {
      els[pair[0]].addEventListener('change', function () {
        store.state.ai[pair[1]] = els[pair[0]].value.trim();
        store.save();
      });
    });

    els.resetAll.addEventListener('click', function () {
      if (!root.confirm('Reset semua data? Semua catatan, target, dan pengaturan di browser ini akan dihapus.')) return;
      store.reset();
      root.location.reload();
    });

    /* --- rotasi placeholder --- */
    setInterval(function () {
      if (els.input.value.length) return;
      app.phIndex = (app.phIndex + 1) % PLACEHOLDERS.length;
      els.ph.classList.add('out');
      setTimeout(function () {
        els.phText.textContent = PLACEHOLDERS[app.phIndex];
        els.ph.classList.remove('out');
      }, 300);
    }, 4000);
  }

  /* =========================================================
     INISIALISASI
     ========================================================= */
  function cacheEls() {
    [
      'foodInput', 'inputWrap', 'ph', 'phText', 'analyzeBtn', 'chipsRow', 'review', 'composer',
      'summaryCard', 'timelineCard', 'weekCard', 'weekChart', 'weekAvg', 'log', 'logEmpty', 'logCount', 'clearDay',
      'prevDay', 'nextDay', 'todayBtn', 'datePicker', 'dateMain', 'dateSub', 'datePill', 'themeBtn', 'settingsBtn',
      'targetBtn', 'settingsModal', 'setTarget', 'quickTargets', 'pfSex', 'pfWeight', 'pfHeight', 'pfAge',
      'pfActivity', 'pfGoal', 'tdeeOut', 'applyTdee', 'aiModeSeg', 'aiFields', 'aiBase', 'aiModel', 'aiKey',
      'aiModeHint', 'resetAll', 'brandLink', 'ringFill', 'ringNum', 'ringSub', 'ringStatus', 'targetLabel',
      'mPro', 'mCarb', 'mFat', 'tPro', 'tCarb', 'tFat', 'fillPro', 'fillCarb', 'fillFat', 'insightBody'
    ].forEach(function (id) {
      els[id] = doc.getElementById(id);
    });
    els.input = els.foodInput;
    els.segThumb = els.aiModeSeg.querySelector('.seg-thumb');
    els.aiHint = els.aiModeHint;
  }

  function renderChips() {
    var html = '';
    SUGGESTIONS.slice(0, 6).forEach(function (s) {
      html += '<button type="button" class="chip" data-text="' + ui.esc(s) + '">' + ui.esc(s) + '</button>';
    });
    els.chipsRow.innerHTML = html;
  }

  function init() {
    cacheEls();
    applyTheme(false);
    renderChips();

    // siapkan cincin
    els.ringFill.style.strokeDasharray = (2 * Math.PI * 100).toFixed(2);
    els.ringFill.style.strokeDashoffset = (2 * Math.PI * 100).toFixed(2);
    els.ringFill.style.opacity = '0';

    bind();
    autosize();
    updatePh();
    renderAll(true);

    // mode AI 'free' tanpa API key, dsb. tidak perlu aksi tambahan
    doc.documentElement.classList.add('is-ready');
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  KC.app = { app: app, analyze: analyze, setDate: setDate, renderAll: renderAll, openSettings: openSettings };
})(typeof window !== 'undefined' ? window : globalThis);
