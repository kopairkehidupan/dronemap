# DroneMap v3 Pro — versi modular

Hasil perapian dari satu file HTML (~10.8k baris, ±24 blok `<script>` patch) menjadi proyek modular ES Modules.
Perilaku aplikasi sama dengan versi asli; semua patch sudah digabung ke versi akhirnya.

## Menjalankan
ES Modules tidak jalan lewat `file://`. Gunakan server statis:

    python3 -m http.server 8080      # lalu buka http://localhost:8080

Atau deploy langsung ke GitHub Pages (sudah cukup, tanpa build).

## Struktur
    index.html          kerangka HTML + pemuatan css/js/main.js
    css/style.css       seluruh gaya
    js/main.js          titik masuk: memuat pustaka, memanggil init* tiap modul (urutan = urutan patch asli)
    js/globals.js       mengekspos fungsi untuk atribut inline on*="..." ke window (+ window.dm untuk debugging)
    js/core/            loader pustaka, state bersama, utilitas UI
    js/ui/              tab, layout, split view
    js/photos/          foto, panel gambar, GCP, normalisasi warna
    js/georef/          affine, overlay kanvas berotasi, Voronoi, proses georeferencing
    js/map/             peta Leaflet, kontrol layer, daftar layer
    js/measure/         pengukuran & Batas Kebun
    js/sensus/          pokok sawit, tab Import
    js/export/          ekspor GeoJSON/CSV
    js/session/         simpan/muat .dmsession, pemulihan
    js/pdf/             modal PDF, generator laporan, skala manual
    js/gpx/             waypoint/track GPX, import, legenda PDF, sesi

## State
Variabel yang dipakai lintas modul ada di objek `state` (`js/core/state.js`). Variabel lokal modul memakai `let/const`.
Di konsol browser: `window.dm` (state, fungsi, getter) untuk debugging.

## Yang dirapikan
- Override fungsi (reassignment), wrapper `_orig`, dan semua patch digabung: hanya definisi akhir yang dipertahankan.
- Hack runtime dihapus dan ditulis sebagai kode biasa: `Function.toString` + `new Function`, intercept `Math.min`, monkeypatch `PDFDocument.prototype.addPage` (clip frame peta, teks skala manual, border titik).
- Variabel global `window.X` menjadi identifier modul; kode mati dibuang (daftar di `build-report.json`).
- ES6+ (`const/let`, arrow, template literal), diformat Prettier, lolos ESLint (0 error).

## Catatan / masalah yang diketahui
- Emoji pada sumber yang diunggah sudah rusak (`?`/`??`), sehingga label UI/toast di sini juga tanpa emoji. Unggah ulang file asli (UTF-8) untuk membangun ulang dengan emoji.
- Impor CSV GPX dengan kolom simbol ber-tanda-kutip yang mengandung koma menghasilkan 0 titik (bug bawaan, sengaja dipertahankan).
- Mode strict modul: penulisan ke properti read-only (mis. `ev.target.result = null`) dihapus karena akan melempar error.
