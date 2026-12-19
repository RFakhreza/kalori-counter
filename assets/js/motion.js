/* =========================================================
   motion.js — fisika pegas untuk animasi yang fluid
   ========================================================= */
(function (root) {
  'use strict';

  var KC = root.KC = root.KC || {};
  var mq = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function reduced() { return !!(mq && mq.matches); }

  var active = [];
  var running = false;
  var lastT = 0;

  function frame(now) {
    if (!lastT) lastT = now;
    var dt = Math.min(0.034, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    for (var i = active.length - 1; i >= 0; i--) {
      active[i].step(dt);
    }
    if (active.length) {
      root.requestAnimationFrame(frame);
    } else {
      running = false;
      lastT = 0;
    }
  }

  function start() {
    if (running) return;
    running = true;
    lastT = 0;
    root.requestAnimationFrame(frame);
  }

  /**
   * Pegas teredam. onUpdate(cur) dipanggil tiap frame.
   * Kembalikan handle { value, stop, retarget }.
   */
  function spring(opts) {
    var o = {
      from: 0, to: 1, stiffness: 170, damping: 24, mass: 1,
      precision: 0.0015, onUpdate: function () {}, onDone: function () {}
    };
    for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];

    var cur = o.from;
    var vel = 0;
    var done = false;
    var handle = {
      value: cur,
      done: false,
      step: function (dt) {
        if (done) return;
        var h = dt / 2;
        for (var n = 0; n < 2; n++) {
          var a = (-o.stiffness * (cur - o.to) - o.damping * vel) / o.mass;
          vel += a * h;
          cur += vel * h;
        }
        handle.value = cur;
        if (Math.abs(cur - o.to) < o.precision && Math.abs(vel) < o.precision * 14) {
          cur = o.to; handle.value = cur; handle.done = true; done = true;
          var idx = active.indexOf(handle);
          if (idx >= 0) active.splice(idx, 1);
          o.onUpdate(cur);
          o.onDone();
        } else {
          o.onUpdate(cur);
        }
      },
      retarget: function (to) {
        o.to = to;
        if (done) { done = false; handle.done = false; active.push(handle); start(); }
      },
      stop: function () {
        done = true; handle.done = true;
        var idx = active.indexOf(handle);
        if (idx >= 0) active.splice(idx, 1);
      }
    };

    if (reduced() || Math.abs(o.to - o.from) < 1e-7) {
      handle.value = cur = o.to;
      handle.done = done = true;
      o.onUpdate(cur);
      o.onDone();
      return handle;
    }

    active.push(handle);
    start();
    return handle;
  }

  /* Efek riak pada tombol */
  function ripple(el, ev) {
    if (reduced() || !el) return;
    var rect = el.getBoundingClientRect();
    if (!rect.width) return;
    var size = Math.max(rect.width, rect.height) * 2.4;
    var x = ev && ev.clientX != null ? ev.clientX - rect.left : rect.width / 2;
    var y = ev && ev.clientY != null ? ev.clientY - rect.top : rect.height / 2;
    var span = document.createElement('span');
    span.className = 'ripple';
    span.style.width = span.style.height = size + 'px';
    span.style.left = (x - size / 2) + 'px';
    span.style.top = (y - size / 2) + 'px';
    el.appendChild(span);
    setTimeout(function () { if (span.parentNode) span.parentNode.removeChild(span); }, 640);
  }

  /* Animasi masuk dengan jeda bertahap (WAAPI) */
  function stagger(els, opts) {
    if (reduced() || !els || !els.length || !els[0].animate) return;
    opts = opts || {};
    var dur = opts.duration || 460;
    var gap = opts.gap == null ? 45 : opts.gap;
    for (var i = 0; i < els.length; i++) {
      els[i].animate([
        { opacity: 0, transform: 'translateY(10px) scale(.985)' },
        { opacity: 1, transform: 'none' }
      ], { duration: dur, delay: i * gap, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
    }
  }

  /* Animasi keluar (ringkas) */
  function collapse(el) {
    if (!el) return Promise.resolve();
    if (reduced() || !el.animate) {
      el.remove();
      return Promise.resolve();
    }
    var h = el.offsetHeight;
    var anim = el.animate([
      { height: h + 'px', opacity: 1, transform: 'translateY(0)', marginTop: 0 },
      { height: '0px', opacity: 0, transform: 'translateY(-6px)', marginTop: '-10px' }
    ], { duration: 300, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    return new Promise(function (resolve) {
      anim.onfinish = function () { resolve(); };
      anim.oncancel = function () { resolve(); };
    });
  }

  KC.motion = { spring: spring, ripple: ripple, stagger: stagger, collapse: collapse, reduced: reduced };
})(typeof window !== 'undefined' ? window : globalThis);
