# Kalori AI — Penghitung Kalori bertenaga AI

Website penghitung kalori harian yang minimalis tapi kompleks. Tulis makanan atau minuman dengan bahasa bebas (Indonesia maupun Inggris), lalu aplikasi menguraikan item, porsi, kalori, dan makronutriennya. Semua catatan disimpan per hari di browser (localStorage) — tanpa akun, tanpa server.

## Menjalankan

Situs ini murni statis (HTML + CSS + JS), tanpa build step.

- **Cara cepat:** buka `index.html` langsung di browser, atau
- **Lewat Laragon:** folder ini sudah berada di `www`, jadi buka `http://kalori-counter.test` (atau nama folder yang kamu pakai).
- **Server statis lain:** `npx serve .` lalu buka URL yang ditampilkan.

> Koneksi internet hanya dibutuhkan untuk font Google dan (opsional) AI cloud. Perhitungan database, target, dan riwayat tetap jalan offline.

## Fitur

- **Input bahasa bebas** — satu kolom untuk semua: `makan terang bulan 2 potong, es teh manis 1 gelas`.
  - Parser memahami jumlah, satuan, dan kata bilangan: `2`, `1/2`, `setengah`, `dua`, `sepiring`, `semangkuk`, `segelas`, dan sebagainya.
  - Satuan berat/volume (`gram`, `ons`, `kg`, `ml`, `liter`, `sdm`, `sdt`) dan satuan porsi (`porsi`, `piring`, `mangkuk`, `gelas`, `potong`, `butir`, `buah`, `bungkus`, `cup`, `slice`, …).
  - Pemisah item: koma, baris baru, `+`, `dan`, `sama`, `serta`, `dengan`, `and`.
- **Pencarian cerdas + fuzzy matching** — tahan typo ringan (`nasi kunig`), mengenali alias Indonesia/Inggris (`terang bulan` = `martabak manis`, `nasgor` = `nasi goreng`, `boba` = `bubble tea`, dll). Jika ragu, tampil saran alternatif yang bisa diklik.
- **Database 259 makanan & minuman** dengan nilai gizi per 100 g/ml dan porsi standar: masakan Indonesia, Asia, barat, buah, minuman, kopi/teh, camilan, kue, bahan dapur.
- **AI untuk yang belum dikenali** — makanan di luar database atau dengan keyakinan rendah dikirim ke AI untuk diperkirakan gizinya, lengkap dengan catatan singkat. Tersedia tiga mode di Pengaturan:
  1. **Nonaktif** — hanya mesin lokal (instan, offline).
  2. **Gratis** — layanan publik tanpa API key (Pollinations). Batasnya ±1 permintaan per 45 detik; jika gagal/penuh, aplikasi otomatis memakai perkiraan lokal tanpa mengganggu alur.
  3. **API Key** — endpoint kompatibel OpenAI (OpenAI, Groq, OpenRouter, Ollama, dst.). Base URL, model, dan kunci disimpan hanya di browser ini.
- **Review sebelum simpan** — setiap item bisa disesuaikan porsinya (stepper ±10 g atau ketik langsung), diganti dengan saran, atau dibatalkan. Total dihitung ulang langsung.
- **Ringkasan harian** — cincin kalori animasi, status sisa/lebih, dan bar protein, karbohidrat, lemak (target 20/50/30% energi).
- **Catatan per hari** — navigasi hari (‹ ›, pemilih tanggal, tombol "Hari ini"), hapus item satu per satu atau seluruh hari.
- **Insight otomatis** — kalimat saran yang berubah sesuai kalori, protein, lemak, karbohidrat, dan jam.
- **Tren 7 hari** — grafik batang interaktif; klik batang untuk lompat ke tanggal tersebut.
- **Target harian** — atur manual atau hitung otomatis dengan rumus Mifflin-St Jeor (jenis kelamin, berat, tinggi, umur, aktivitas, tujuan).
- **Tema terang/gelap** dengan transisi halus (`View Transitions` bila tersedia).
- **Animasi fluid** — angka, cincin, dan bar dianimasikan dengan fisika pegas; kartu/daftar masuk bertahap; item dihapus dengan animasi ringkas; ripple pada tombol; latar aurora bergerak. Menghormati `prefers-reduced-motion`.
- **Responsif** — tata letak dua kolom di desktop, satu kolom dengan urutan prioritas di ponsel.

## Struktur proyek

```
index.html                 markup + sprite ikon SVG
assets/css/styles.css      design token, tema, animasi, responsif
assets/js/foods.js         database makanan (259 item) + kategori
assets/js/engine.js        parser bahasa bebas, fuzzy search, estimasi lokal
assets/js/ai.js            penyedia AI (gratis / OpenAI-compatible) + parsing JSON
assets/js/motion.js        mesin pegas, ripple, stagger, collapse
assets/js/store.js         localStorage, ringkasan, data mingguan
assets/js/ui.js            render DOM + animasi angka/cincin/bar
assets/js/app.js           state aplikasi, event, alur analisis & AI
```

## Catatan data & AI

- Nilai gizi adalah **perkiraan** dari tabel komposisi pangan Indonesia dan data gizi umum; nilai aktual bisa berbeda tergantung resep, merek, dan porsi. Selalu sesuaikan gram di kartu review bila perlu.
- AI hanya dipakai untuk item yang belum dikenali atau berkeyakinan rendah. Item yang cocok dengan database dihitung instan tanpa jaringan.
- Pada mode **Gratis**, kualitas dan ketersediaan bergantung pada layanan publik pihak ketiga. Jika gagal, aplikasi menampilkan perkiraan lokal dan pesan singkat — tidak ada data yang hilang.
- Semua data (catatan, target, profil, API key) tersimpan di `localStorage` browser dengan kunci `kalori.v1`. Tombol **Reset** di Pengaturan menghapus semuanya.

## Format prompt AI (mode API Key)

Aplikasi memanggil `POST {baseUrl}/chat/completions` dengan `model`, `messages`, dan `temperature: 0.2`, lalu meminta balasan JSON:

```json
{"items":[{"no":1,"nama":"seblak kering","gram":80,"kalori":420,"protein":6,"karbohidrat":56,"lemak":21,"catatan":"..."}]}
```

Nilai `kalori` dan kawan-kawan adalah total untuk porsi yang disebut, lalu dikonversi otomatis ke per 100 g.
