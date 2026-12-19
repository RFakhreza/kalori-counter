/* =========================================================
   ai.js — lapisan kecerdasan buatan (opsional)
   Dua penyedia: "free" (Pollinations, tanpa API key) dan
   "openai" (endpoint kompatibel OpenAI + API key milikmu).
   ========================================================= */
(function (root) {
  'use strict';

  var KC = root.KC = root.KC || {};

  var SYSTEM = 'Kamu adalah ahli gizi yang teliti dan jujur. Kamu selalu menjawab HANYA dengan JSON valid tanpa penjelasan, tanpa markdown.';

  function fmtNum(n) {
    if (n == null || isNaN(n)) return '';
    return (Math.round(n * 100) / 100).toString();
  }

  function buildUserPrompt(items) {
    var lines = items.map(function (it, i) {
      var qty = fmtNum(it.qty || 1) + (it.unit ? ' ' + it.unit : '');
      return (i + 1) + '. "' + it.name + '" — ' + qty + ' (perkiraan ' + it.grams + ' g)';
    });

    return [
      'Perkirakan kandungan gizi untuk tiap makanan/minuman berikut sesuai porsi yang disebutkan.',
      '',
      'Daftar:',
      lines.join('\n'),
      '',
      'Aturan:',
      '- Nilai adalah TOTAL untuk porsi pada tiap baris, bukan per 100 g.',
      '- Gunakan pengetahuan gizi Indonesia dan internasional yang paling umum (mis. tabel komposisi pangan, data restoran populer).',
      '- Untuk makanan merek, gunakan data label produk yang paling dikenal.',
      '- Jika makanan tidak dikenal, tebak secara wajar berdasarkan bahan dan cara masak.',
      '- Jika porsi tidak jelas, pakai porsi wajar orang dewasa.',
      '- Bulatkan ke satuan terdekat.',
      '',
      'Balas HANYA JSON valid dengan format:',
      '{"items":[{"no":1,"nama":"...","gram":150,"kalori":320,"protein":12,"karbohidrat":40,"lemak":14,"catatan":"singkat"}]}'
    ].join('\n');
  }

  function extractJSON(txt) {
    if (!txt) return null;
    var s = String(txt).trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```\s*$/i, '')
      .replace(/^\uFEFF/, '')
      .trim();
    try { return JSON.parse(s); } catch (e) {}
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) {
      try { return JSON.parse(s.slice(a, b + 1)); } catch (e2) {}
    }
    var c = s.indexOf('['), d = s.lastIndexOf(']');
    if (c >= 0 && d > c) {
      try { return JSON.parse(s.slice(c, d + 1)); } catch (e3) {}
    }
    return null;
  }

  function pick() {
    for (var i = 0; i < arguments.length; i++) {
      if (arguments[i] != null && arguments[i] !== '') return arguments[i];
    }
    return undefined;
  }

  function fetchWithTimeout(url, opts, ms) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer;
    var p = fetch(url, Object.assign({}, opts, ctrl ? { signal: ctrl.signal } : {}));
    if (ctrl) {
      timer = setTimeout(function () { ctrl.abort(); }, ms || 30000);
    }
    return p.then(function (res) { clearTimeout(timer); return res; },
      function (err) {
        clearTimeout(timer);
        if (err && err.name === 'AbortError') {
          var e = new Error('AI terlalu lama merespons. Perkiraan lokal dipakai dulu.');
          e.code = 'TIMEOUT'; throw e;
        }
        var e2 = new Error('Tidak bisa menghubungi layanan AI. Periksa koneksi internet.');
        e2.code = 'NETWORK'; throw e2;
      });
  }

  function readError(res) {
    return res.text().then(function (t) {
      var msg = '';
      try {
        var j = JSON.parse(t);
        msg = (j.error && (j.error.message || j.error)) || j.message || '';
      } catch (e) { msg = t.slice(0, 200); }
      return { status: res.status, msg: String(msg || '') };
    });
  }

  function complete(messages, settings, ms) {
    var mode = settings.mode;
    var url, opts;

    if (mode === 'free') {
      url = 'https://text.pollinations.ai/openai';
      // Layanan gratis kadang memetakan alias ke model yang sedang penuh.
      // Coba beberapa alias berurutan sebelum menyerah.
      var aliases = ['gpt-oss', 'openai-fast', 'openai'];
      var attempt = 0;

      var tryOnce = function () {
        opts = {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: aliases[attempt],
            messages: messages,
            temperature: 0.2
          })
        };
        return fetchWithTimeout(url, opts, ms || 32000).then(function (res) {
          if (!res.ok) {
            return readError(res).then(function (info) {
              if (info.status === 400 && /model|alias/i.test(info.msg) && attempt < aliases.length - 1) {
                attempt++;
                return tryOnce();
              }
              var e = new Error(info.msg || ('Layanan AI membalas ' + info.status));
              if (info.status === 402 || info.status === 429) {
                e.code = 'RATE';
                var ra = parseInt(res.headers.get('Retry-After') || '45', 10);
                e.retryAfter = isNaN(ra) || ra < 1 ? 45 : ra;
                e.message = 'Batas gratis AI tercapai — coba lagi ' + e.retryAfter + ' detik lagi. Sementara itu perkiraan lokal dipakai.';
              } else if (info.status === 503) {
                e.code = 'BUSY';
                e.message = 'Server AI gratis sedang penuh. Perkiraan lokal dipakai dulu — coba lagi nanti.';
              } else if (info.status === 401 || info.status === 403) {
                e.code = 'AUTH';
              } else {
                e.code = 'HTTP';
              }
              throw e;
            });
          }
          return res.json();
        }).then(function (j) {
          if (!j || !j.choices) return j; // hasil dari percobaan sebelumnya yang sudah berupa konten
          var content = j.choices[0] && j.choices[0].message && j.choices[0].message.content;
          if (typeof content !== 'string') {
            var e = new Error('Balasan AI kosong. Coba lagi.');
            e.code = 'EMPTY'; throw e;
          }
          return content;
        });
      };

      return tryOnce();
    }

    if (mode === 'openai') {
      if (!settings.key) {
        var ek = new Error('API key belum diisi di Pengaturan.');
        ek.code = 'AUTH'; return Promise.reject(ek);
      }
      if (!settings.base || !settings.model) {
        var eb = new Error('Base URL dan model belum lengkap di Pengaturan.');
        eb.code = 'CONFIG'; return Promise.reject(eb);
      }
      url = settings.base.replace(/\/+$/, '') + '/chat/completions';
      opts = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + settings.key
        },
        body: JSON.stringify({
          model: settings.model,
          messages: messages,
          temperature: 0.2
        })
      };
      return fetchWithTimeout(url, opts, ms || 32000).then(function (res) {
        if (!res.ok) {
          return readError(res).then(function (info) {
            var e = new Error(info.status === 401 || info.status === 403
              ? 'API key ditolak. Periksa lagi di Pengaturan.'
              : ('Layanan AI membalas ' + info.status + (info.msg ? ': ' + info.msg.slice(0, 140) : '')));
            e.code = info.status === 401 ? 'AUTH' : 'HTTP';
            throw e;
          });
        }
        return res.json();
      }).then(function (j) {
        var content = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (typeof content !== 'string') {
          var e = new Error('Balasan AI kosong. Coba lagi.');
          e.code = 'EMPTY'; throw e;
        }
        return content;
      });
    }

    var off = new Error('AI nonaktif.');
    off.code = 'OFF';
    return Promise.reject(off);
  }

  /**
   * Minta AI memperkirakan gizi sejumlah item.
   * @returns Promise<Array<{index:number, nama?:string, grams?:number, per100?:{k,p,c,f}, note?:string}>>
   */
  function estimate(items, settings) {
    if (!settings || settings.mode === 'off' || !items || !items.length) {
      return Promise.resolve([]);
    }
    var messages = [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: buildUserPrompt(items) }
    ];

    return complete(messages, settings).then(function (text) {
      var parsed = extractJSON(text);
      var list = parsed && (parsed.items || parsed.hasil || parsed.data);
      if (!Array.isArray(list)) {
        if (Array.isArray(parsed)) list = parsed;
      }
      if (!Array.isArray(list)) {
        var e = new Error('AI tidak mengembalikan data yang bisa dibaca.');
        e.code = 'PARSE'; throw e;
      }

      var out = [];
      for (var i = 0; i < list.length; i++) {
        var r = list[i] || {};
        var idx = pick(r.no, r.index, i + 1);
        idx = parseInt(idx, 10) - 1;
        if (isNaN(idx) || idx < 0 || idx >= items.length) idx = i;

        var kcal = parseFloat(pick(r.kalori, r.kcal, r.calories, r.energy));
        var pro = parseFloat(pick(r.protein, r.pro, 0));
        var carb = parseFloat(pick(r.karbohidrat, r.carbs, r.carbohydrate, r.carb, 0));
        var fat = parseFloat(pick(r.lemak, r.fat, 0));
        var grams = parseFloat(pick(r.gram, r.grams, r.berat, items[idx].grams));

        if (!isFinite(kcal) || kcal < 0 || kcal > 9000) continue;
        if (!isFinite(grams) || grams < 1 || grams > 5000) grams = items[idx].grams;
        if (!isFinite(pro) || pro < 0) pro = 0;
        if (!isFinite(carb) || carb < 0) carb = 0;
        if (!isFinite(fat) || fat < 0) fat = 0;

        grams = Math.round(grams);
        var factor = 100 / grams;
        out.push({
          index: idx,
          nama: pick(r.nama, r.name, ''),
          grams: grams,
          per100: { k: kcal * factor, p: pro * factor, c: carb * factor, f: fat * factor },
          note: String(pick(r.catatan, r.note, '') || '')
        });
      }
      return out;
    });
  }

  KC.ai = { estimate: estimate, complete: complete, extractJSON: extractJSON, buildUserPrompt: buildUserPrompt };
})(typeof window !== 'undefined' ? window : globalThis);
