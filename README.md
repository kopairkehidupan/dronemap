# DroneMap v3 Pro — versi modular

Hasil perapian dari satu file HTML (~10.8k baris, ±24 blok `<script>` patch) menjadi proyek modular ES Modules.
Perilaku aplikasi sama dengan versi asli; semua patch sudah digabung ke versi akhirnya.

## Menjalankan
ES Modules tidak jalan lewat `file://`. Gunakan server statis:

    python3 -m http.server 8080      # lalu buka http://localhost:8080

Atau deploy langsung ke GitHub Pages (tanpa build).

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

## Impor koordinat CSV (tab Import → 🧭 Koordinat dari CSV)
Modul `js/sensus/coord-csv.js`. Kolom (urutan bebas, nama kolom yang dicari): `grup`, `tipe` (opsional), `nama`, `lintang`, `bujur`.
- Koordinat boleh derajat desimal (`1.0209` / `1,0209`) atau DMS (`1° 1' 15,28" LU`, `101° 0' 40,91" BT`); arah LU/LS/BT/BB/N/S/E/W dikenali.
- Baris dengan `grup` sama menjadi satu polygon/garis. `tipe`: `batas` (Batas Kebun), `blok`, `garis`, `titik`; bila kosong dipakai pilihan di dropdown.
- Titik berurutan yang sama dan titik penutup polygon dibuang otomatis. Pemisah koma/titik-koma/tab terdeteksi otomatis; file UTF-8 atau Windows-1252.
- Tombol "Unduh Template CSV" menghasilkan `template_koordinat_dronemap.csv`.

## State
Variabel lintas modul ada di objek `state` (`js/core/state.js`). Di konsol: `window.dm` (state, fungsi, getter).

## Yang dirapikan
- Override fungsi, wrapper `_orig`, dan semua patch digabung: hanya definisi akhir yang dipertahankan.
- Hack runtime (`toString` + `new Function`, intercept `Math.min`, monkeypatch `PDFDocument.prototype.addPage`) jadi kode biasa.
- `window.X` menjadi identifier modul; kode mati dibuang (lihat `build-report.json`).
- ES6+, Prettier, ESLint 0 error.

## Catatan
- Impor CSV GPX dengan kolom simbol ber-tanda-kutip yang berisi koma menghasilkan 0 titik (bug bawaan, sengaja dipertahankan).
- Mode strict modul: penulisan ke properti read-only (`ev.target.result = null`) dihapus karena akan melempar error.
