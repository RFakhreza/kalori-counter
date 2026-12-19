/* =========================================================
   ui.js — semua render DOM & animasi tampilan
   ========================================================= */
(function (root) {
  'use strict';

  var KC = root.KC = root.KC || {};
  var store = KC.store, motion = KC.motion, engine = KC.engine;
  var doc = root.document;

  function $(id) { return doc.getElementById(id); }
  function nf(n) { return new Intl.NumberFormat('id-ID').format(Math.round(n || 0)); }
  function dec1(n) { return (Math.round((n || 0) * 10) / 10).toLocaleString('id-ID', { maximumFractionDigits: 1 }); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function icon(id, cls) {
    return '<svg class="ico ' + (cls || '') + '" aria-hidden="true"><use href="#' + id + '"/></svg>';
  }

  /* ---------- format porsi ---------- */
  function fmtQty(qty, unit) {
    var q = Number(qty) || 1;
    var frac = { '0.25': '¼', '0.5': '½', '0.75': '¾', '0.33': '⅓', '0.67': '⅔' };
    var whole = Math.floor(q + 1e-9);
    var rest = Math.round((q - whole) * 100) / 100;
    var num;
    if (rest === 0) num = String(whole);
    else if (frac[String(rest)]) num = (whole ? whole : '') + frac[String(rest)];
    else num = q.toLocaleString('id-ID', { maximumFractionDigits: 2 });
    return num + ' ' + (unit || 'porsi');
  }

  function compact(n) {
    if (n >= 1000) {
      var v = n / 1000;
      return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toString().replace('.', ',') + 'k';
    }
    return String(Math.round(n));
  }

  function macroTargets(target) {
    return {
      p: Math.max(1, Math.round(target * 0.20 / 4)),
      c: Math.max(1, Math.round(target * 0.50 / 4)),
      f: Math.max(1, Math.round(target * 0.30 / 9))
    };
  }

  /* ---------- tween manager ---------- */
  var tw = {};
  function retween(key, to, opts) {
    var prev = tw[key];
    var from = prev ? prev.value : (opts && opts.from != null ? opts.from : to);
    if (prev) prev.stop();
    var o = { from: from, to: to };
    if (opts) for (var k in opts) if (opts.hasOwnProperty(k)) o[k] = opts[k];
    o.from = from;
    o.to = to;
    var hd = motion.spring(o);
    tw[key] = hd;
    return hd;
  }

  /* =========================================================
     HEADER & TANGGAL
     ========================================================= */
  function dayTitle(selKey, todayKey) {
    var diff = store.diffDays(selKey, todayKey);
    if (diff === 0) return 'Hari ini';
    if (diff === -1) return 'Kemarin';
    if (diff === 1) return 'Besok';
    return store.dateOf(selKey).toLocaleDateString('id-ID', { weekday: 'long' });
  }

  function renderHeader(selKey, todayKey) {
    var d = store.dateOf(selKey);
    var title = dayTitle(selKey, todayKey);
    $('dateMain').textContent = title;
    var sub = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
    if (d.getFullYear() !== new Date().getFullYear()) sub += ' ' + d.getFullYear();
    $('dateSub').textContent = sub;
    $('datePicker').value = selKey;
    $('datePicker').max = todayKey;
    $('todayBtn').hidden = selKey === todayKey;
    $('nextDay').disabled = selKey >= todayKey;
    $('summaryTitle').textContent = title === 'Hari ini' ? 'Hari ini' : title;
    $('logTitle').textContent = title;

    // tombol hari ini muncul dengan animasi
    var tb = $('todayBtn');
    if (!tb.hidden && tb.animate) {
      tb.animate([{ opacity: 0, transform: 'translateX(-6px) scale(.96)' }, { opacity: 1, transform: 'none' }],
        { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
  }

  /* =========================================================
     RINGKASAN
     ========================================================= */
  var CIRC = 2 * Math.PI * 100;

  function renderSummary(sum, target) {
    var ringFill = $('ringFill');
    var card = $('summaryCard');
    var over = sum.kcal > target;
    var ratio = target > 0 ? Math.max(0, Math.min(1, sum.kcal / target)) : 0;

    retween('ring', ratio, {
      stiffness: 92, damping: 19, precision: 0.0006,
      onUpdate: function (v) {
        ringFill.style.strokeDashoffset = (CIRC * (1 - v)).toFixed(2);
        ringFill.style.opacity = v > 0.0025 ? '1' : '0';
      }
    });
    ringFill.setAttribute('stroke', over ? 'url(#gradRingOver)' : 'url(#gradRing)');
    card.classList.toggle('is-over', over);

    retween('kcal', sum.kcal, {
      stiffness: 120, damping: 24, precision: 0.4,
      onUpdate: function (v) { $('ringNum').textContent = nf(Math.max(0, v)); }
    });

    $('ringSub').textContent = 'dari ' + nf(target) + ' kkal';
    $('targetLabel').textContent = 'Target ' + nf(target);

    var statusEl = $('ringStatus');
    var remaining = target - sum.kcal;
    var tone = 'is-idle', text;
    if (sum.kcal <= 0) { text = 'Belum ada kalori masuk'; }
    else if (remaining > target * 0.15) { tone = 'is-under'; text = 'Sisa ' + nf(remaining) + ' kkal'; }
    else if (remaining > 0) { tone = 'is-near'; text = 'Hampir pas — sisa ' + nf(remaining) + ' kkal'; }
    else if (remaining === 0) { tone = 'is-done'; text = 'Pas target hari ini'; }
    else { tone = 'is-over'; text = 'Lebih ' + nf(-remaining) + ' kkal'; }
    if (statusEl.textContent !== text) {
      statusEl.textContent = text;
      if (statusEl.animate && !motion.reduced()) {
        statusEl.animate([{ transform: 'scale(.94)', opacity: 0.6 }, { transform: 'scale(1)', opacity: 1 }],
          { duration: 320, easing: 'cubic-bezier(.34,1.56,.64,1)' });
      }
    }
    statusEl.className = 'ring-status ' + tone;

    var mt = macroTargets(target);
    $('tPro').textContent = nf(mt.p);
    $('tCarb').textContent = nf(mt.c);
    $('tFat').textContent = nf(mt.f);

    macro('pro', sum.pro, mt.p, $('mPro'), $('fillPro'));
    macro('carb', sum.carb, mt.c, $('mCarb'), $('fillCarb'));
    macro('fat', sum.fat, mt.f, $('mFat'), $('fillFat'));
  }

  function macro(key, value, target, numEl, fillEl) {
    retween('num_' + key, value, {
      stiffness: 130, damping: 24, precision: 0.2,
      onUpdate: function (v) { numEl.textContent = nf(Math.max(0, v)); }
    });
    var r = Math.max(0, Math.min(1, target > 0 ? value / target : 0));
    retween('bar_' + key, r, {
      stiffness: 100, damping: 22, precision: 0.0008,
      onUpdate: function (v) { fillEl.style.transform = 'scaleX(' + Math.max(0, Math.min(1, v)).toFixed(4) + ')'; }
    });
    var wrap = fillEl.parentNode.parentNode;
    if (wrap) wrap.classList.toggle('is-full', r >= 0.999);
  }

  /* =========================================================
     INSIGHT
     ========================================================= */
  var insightSig = '';
  var insightTimer = null;

  function renderInsights(list) {
    var sig = JSON.stringify(list);
    if (sig === insightSig) return;
    var first = insightSig === '';
    insightSig = sig;
    var body = $('insightBody');
    clearTimeout(insightTimer);

    var paint = function () {
      body.innerHTML = '';
      list.forEach(function (it) {
        var row = el('div', 'insight-row');
        var dot = el('span', 'insight-mark ' + (it.tone || 'info'),
          it.tone === 'good' ? '✓' : it.tone === 'warn' ? '!' : '✦');
        dot.setAttribute('aria-hidden', 'true');
        row.appendChild(dot);
        row.appendChild(el('p', '', it.text));
        body.appendChild(row);
      });
      motion.stagger(Array.prototype.slice.call(body.children), { gap: 55, duration: 420 });
    };

    if (first || motion.reduced() || !body.children.length) {
      body.style.opacity = '1';
      paint();
      return;
    }
    body.style.opacity = '0';
    insightTimer = setTimeout(function () {
      paint();
      body.style.opacity = '1';
    }, 150);
  }

  /* =========================================================
     TREN 7 HARI
     ========================================================= */
  function renderWeek(days, target, selKey) {
    var chart = $('weekChart');
    var max = Math.max(target * 1.25, 1);
    var total = 0, n = 0;

    var html = '';
    days.forEach(function (d) {
      var dt = store.dateOf(d.key);
      var label = dt.toLocaleDateString('id-ID', { weekday: 'narrow' });
      var ratio = d.kcal > 0 ? Math.max(0.07, Math.min(1, d.kcal / max)) : 0;
      var over = d.kcal > target;
      var cls = 'wd' + (d.key === selKey ? ' is-active' : '') + (over ? ' is-over' : '') + (d.count ? '' : ' is-empty');
      var dateLabel = dt.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
      var aria = dateLabel + ', ' + (d.kcal ? nf(d.kcal) + ' kkal' : 'belum ada catatan');
      html += '<button type="button" class="' + cls + '" data-date="' + d.key + '" aria-label="' + esc(aria) + '" title="' + esc(aria) + '">' +
        '<span class="wd-label">' + esc(label) + '</span>' +
        '<span class="wd-track"><span class="wd-fill" data-h="' + ratio.toFixed(3) + '"></span></span>' +
        '<span class="wd-num">' + (d.kcal > 0 ? compact(d.kcal) : '–') + '</span>' +
        '</button>';
      if (d.kcal > 0) { total += d.kcal; n++; }
    });
    chart.innerHTML = html;

    // animasi batang tumbuh dari bawah
    root.requestAnimationFrame(function () {
      var fills = chart.querySelectorAll('.wd-fill');
      for (var i = 0; i < fills.length; i++) {
        (function (f, i) {
          f.style.transitionDelay = (i * 30) + 'ms';
          f.style.transform = 'scaleY(' + f.getAttribute('data-h') + ')';
        })(fills[i], i);
      }
    });

    $('weekAvg').textContent = n ? 'rata-rata ' + nf(total / n) + ' kkal' : 'belum ada data';
  }

  /* =========================================================
     LOG HARIAN
     ========================================================= */
  function qtyText(it) {
    if (it.edited) return '±' + nf(it.grams) + ' g';
    return fmtQty(it.qty, it.unit) + ' · ±' + nf(it.grams) + ' g';
  }

  function srcTag(src) {
    if (src === 'ai') return 'AI';
    if (src === 'guess') return 'perkiraan';
    return '';
  }

  function buildLogRow(it) {
    var row = el('div', 'log-row');
    row.dataset.id = it.id;

    var emoji = el('span', 'log-emoji', it.emoji || '🍽️');
    emoji.setAttribute('aria-hidden', 'true');

    var info = el('div', 'log-info');
    info.appendChild(el('div', 'log-name', it.name));

    var meta = el('div', 'log-meta');
    var time = new Date(it.at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    meta.appendChild(doc.createTextNode(time + ' · ' + qtyText(it)));
    var tag = srcTag(it.src);
    if (tag) {
      var t = el('span', 'mini-tag' + (it.src === 'ai' ? ' ai' : ''), tag);
      meta.appendChild(t);
    }
    info.appendChild(meta);

    var kcal = el('span', 'log-kcal');
    kcal.appendChild(doc.createTextNode(nf(it.kcal)));
    kcal.appendChild(el('small', '', ' kkal'));

    var del = el('button', 'log-del');
    del.type = 'button';
    del.dataset.act = 'del';
    del.setAttribute('aria-label', 'Hapus ' + it.name);
    del.innerHTML = icon('i-trash');

    row.appendChild(emoji);
    row.appendChild(info);
    row.appendChild(kcal);
    row.appendChild(del);
    return row;
  }

  function renderLog(items, newIds, animateAll) {
    var logEl = $('log');
    var count = items.length;
    $('logCount').textContent = count + ' item';
    $('clearDay').hidden = count === 0;
    $('logEmpty').hidden = count > 0;

    var sorted = items.slice().sort(function (a, b) { return a.at - b.at; });
    logEl.innerHTML = '';
    if (!count) return;

    var frag = doc.createDocumentFragment();
    var animIdx = 0;
    sorted.forEach(function (it) {
      var row = buildLogRow(it);
      var isNew = animateAll || (newIds && newIds[it.id]);
      if (isNew && !motion.reduced()) {
        row.classList.add('row-enter');
        row.style.animationDelay = Math.min(animIdx, 9) * 40 + 'ms';
        animIdx++;
      }
      frag.appendChild(row);
    });
    logEl.appendChild(frag);
  }

  /* =========================================================
     REVIEW HASIL ANALISIS
     ========================================================= */
  var lastBatch = null;

  function badgeFor(it) {
    if (it.pending) return '<span class="badge ai is-loading"><i class="spin"></i>AI menghitung</span>';
    if (it.src === 'ai') return '<span class="badge ai">' + icon('i-spark', 'ico-fill') + 'AI</span>';
    if (it.src === 'guess') return '<span class="badge guess">Perkiraan</span>';
    if (it.src === 'unknown') return '<span class="badge guess">Tak dikenal</span>';
    return '<span class="badge db">Database</span>';
  }

  function reviewCard(it, idx) {
    var t = engine.totals(it);
    var pending = it.pending && !it.hasAi;
    var alts = '';
    if (it.alts && it.alts.length && (it.src === 'unknown' || it.src === 'guess' || it.conf < 0.8)) {
      alts = '<div class="rv-alts"><span>Bukan? Maksudnya:</span>' +
        it.alts.slice(0, 3).map(function (a) {
          return '<button type="button" data-act="alt" data-alt="' + a.id + '">' + esc(a.emoji + ' ' + a.name) + '</button>';
        }).join('') + '</div>';
    }
    var note = it.note ? '<div class="rv-note">' + esc(it.note) + '</div>' : '';

    return '<article class="rv-item' + (pending ? ' is-pending' : '') + '" data-id="' + it.id + '" style="animation-delay:' + Math.min(idx, 7) * 55 + 'ms">' +
      '<div class="rv-top">' +
        '<span class="rv-emoji" aria-hidden="true">' + esc(it.emoji) + '</span>' +
        '<div class="rv-main">' +
          '<div class="rv-name">' + esc(it.name) + '</div>' +
          '<div class="rv-meta">' + badgeFor(it) + '<span class="rv-qty">' + esc(qtyText(it)) + '</span></div>' +
        '</div>' +
        '<div class="rv-kcal">' + (pending ? '<span class="skl skl-num"></span>' : '<b>' + nf(t.k) + '</b><small>kkal</small>') + '</div>' +
      '</div>' +
      '<div class="rv-mid">' +
        '<div class="stepper" role="group" aria-label="Atur porsi ' + esc(it.name) + '">' +
          '<button type="button" data-act="step" data-d="-10" aria-label="Kurangi 10 gram">' + icon('i-minus') + '</button>' +
          '<input class="step-input" type="number" inputmode="numeric" min="1" max="5000" step="5" value="' + it.grams + '" aria-label="Berat dalam gram">' +
          '<span class="step-unit">g</span>' +
          '<button type="button" data-act="step" data-d="10" aria-label="Tambah 10 gram">' + icon('i-plus') + '</button>' +
        '</div>' +
        '<div class="rv-macros">P ' + nf(t.p) + ' · K ' + nf(t.c) + ' · L ' + nf(t.f) + '</div>' +
        '<button type="button" class="rv-x" data-act="drop" aria-label="Batalkan ' + esc(it.name) + '">' + icon('i-x') + '</button>' +
      '</div>' +
      note + alts +
    '</article>';
  }

  function renderReview(batch) {
    lastBatch = batch;
    var box = $('review');
    if (!batch || !batch.length) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;

    var total = 0, anyPending = false;
    batch.forEach(function (it) {
      total += engine.totals(it).k;
      if (it.pending) anyPending = true;
    });

    var html = '<div class="review-head">' +
        '<div class="rv-title"><span class="rv-dot"></span>Hasil analisis<span class="rv-count">' + batch.length + ' item</span></div>' +
        '<button type="button" class="ghost-btn" data-act="cancel">Batal</button>' +
      '</div>' +
      '<div class="rv-list">' + batch.map(reviewCard).join('') + '</div>' +
      '<div class="rv-foot">' +
        '<div class="rv-total" id="rvTotalWrap">' + (anyPending ? '<span class="rv-pending">AI sedang memperkirakan…</span>' : '') +
          '<span class="rv-total-label">Total</span> <strong id="rvTotal">' + nf(total) + '</strong> kkal</div>' +
        '<button type="button" class="btn primary" data-act="save">' +
          '<span>Simpan ' + batch.length + ' item</span>' + icon('i-check') +
        '</button>' +
      '</div>';

    box.innerHTML = html;
  }

  function updateReviewTotal(batch) {
    var total = 0, pending = false;
    batch.forEach(function (it) {
      total += engine.totals(it).k;
      if (it.pending) pending = true;
    });
    var elTotal = $('rvTotal');
    if (elTotal) elTotal.textContent = nf(total);

    var wrap = $('rvTotalWrap');
    if (!wrap) return;
    var note = wrap.querySelector('.rv-pending');
    if (pending && !note) {
      note = el('span', 'rv-pending', 'AI sedang memperkirakan…');
      wrap.insertBefore(note, wrap.firstChild);
    } else if (!pending && note) {
      note.remove();
    }
    var saveLabel = document.querySelector('#review [data-act="save"] span');
    if (saveLabel) saveLabel.textContent = 'Simpan ' + batch.length + ' item';
  }

  function refreshReviewCard(card, it) {
    if (!card) return;
    var t = engine.totals(it);
    var k = card.querySelector('.rv-kcal b');
    if (k) {
      k.textContent = nf(t.k);
      if (k.animate && !motion.reduced()) {
        k.animate([{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
          { duration: 260, easing: 'cubic-bezier(.34,1.56,.64,1)' });
      }
    }
    var m = card.querySelector('.rv-macros');
    if (m) m.textContent = 'P ' + nf(t.p) + ' · K ' + nf(t.c) + ' · L ' + nf(t.f);
    var q = card.querySelector('.rv-qty');
    if (q) q.textContent = qtyText(it);
    var inp = card.querySelector('.step-input');
    if (inp && doc.activeElement !== inp) inp.value = it.grams;
  }

  /* =========================================================
     STATUS & TOAST
     ========================================================= */
  function setBusy(busy) {
    var btn = $('analyzeBtn');
    var composer = $('composer');
    btn.disabled = busy;
    btn.classList.toggle('is-loading', busy);
    composer.classList.toggle('is-busy', busy);
    composer.setAttribute('aria-busy', busy ? 'true' : 'false');
    btn.querySelector('.send-label').textContent = busy ? 'Menghitung' : 'Hitung';
  }

  function toast(msg, opts) {
    opts = opts || {};
    var box = $('toasts');
    var t = el('div', 'toast' + (opts.tone ? ' ' + opts.tone : ''));
    t.setAttribute('role', 'status');
    var mark = el('span', 'toast-mark', opts.tone === 'error' ? '!' : opts.tone === 'warn' ? '!' : '✓');
    t.appendChild(mark);
    t.appendChild(el('span', '', msg));
    box.appendChild(t);

    // maksimal 3 toast terlihat
    while (box.children.length > 3) box.removeChild(box.firstChild);

    var life = opts.life || 3600;
    setTimeout(function () {
      if (!t.parentNode) return;
      var anim = t.animate([
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateY(8px) scale(.96)' }
      ], { duration: 260, easing: 'ease-in', fill: 'forwards' });
      anim.onfinish = function () { if (t.parentNode) t.parentNode.removeChild(t); };
    }, life);
  }

  /* =========================================================
     MODAL
     ========================================================= */
  function openModal(modal) {
    modal.hidden = false;
    doc.body.classList.add('modal-open');
  }

  function closeModal(modal) {
    if (!modal || modal.hidden) return;
    var sheet = modal.querySelector('.sheet');
    var back = modal.querySelector('.modal-backdrop');
    doc.body.classList.remove('modal-open');
    if (motion.reduced() || !sheet.animate) { modal.hidden = true; return; }
    if (back) back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
    var a = sheet.animate([
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(14px) scale(.97)' }
    ], { duration: 210, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    a.onfinish = function () {
      modal.hidden = true;
      if (back) back.getAnimations().forEach(function (x) { x.cancel(); });
      sheet.getAnimations().forEach(function (x) { x.cancel(); });
    };
  }

  /* Animasi ganti hari */
  function swap(els) {
    if (motion.reduced()) return;
    els.forEach(function (e, i) {
      if (!e || !e.animate) return;
      e.animate([
        { opacity: 0.3, transform: 'translateY(8px) scale(.994)' },
        { opacity: 1, transform: 'none' }
      ], { duration: 360, delay: i * 40, easing: 'cubic-bezier(.22,1,.36,1)' });
    });
  }

  /* guncangan lembut untuk input kosong */
  function shake(node) {
    if (!node || motion.reduced() || !node.animate) return;
    node.animate([
      { transform: 'translateX(0)' },
      { transform: 'translateX(-5px)' },
      { transform: 'translateX(4px)' },
      { transform: 'translateX(-2px)' },
      { transform: 'translateX(0)' }
    ], { duration: 320, easing: 'ease-out' });
  }

  KC.ui = {
    $: $, nf: nf, dec1: dec1, esc: esc, icon: icon,
    fmtQty: fmtQty, qtyText: qtyText, macroTargets: macroTargets, dayTitle: dayTitle,
    renderHeader: renderHeader, renderSummary: renderSummary, renderInsights: renderInsights,
    renderWeek: renderWeek, renderLog: renderLog,
    renderReview: renderReview, updateReviewTotal: updateReviewTotal, refreshReviewCard: refreshReviewCard,
    reviewCardHTML: reviewCard,
    setBusy: setBusy, toast: toast, openModal: openModal, closeModal: closeModal,
    swap: swap, shake: shake, badgeFor: badgeFor
  };
})(typeof window !== 'undefined' ? window : globalThis);
