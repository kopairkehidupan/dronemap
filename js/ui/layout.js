/**
 * Penataan ulang UI: sembunyikan seksi duplikat, tab Import jadi tab pertama dan default.
 */

export function cleanupDuplicateSections() {
  // --------------------------------------------------------
  // ? TAB FOTO — Hapus tombol "+ Tambah Foto" dan deskripsinya
  //   Tetap pertahankan: fileInputMulti (hidden), btnGeorefAll
  //   Ganti judul seksi agar tidak membingungkan
  // --------------------------------------------------------
  const fotoFirstSec = document.querySelector('#tab-photos .sbody .s-sec:first-child');
  if (fotoFirstSec) {
    // Sembunyikan tombol hijau "+ Tambah Foto"
    const addBtn = fotoFirstSec.querySelector('.btn-pr');
    if (addBtn) addBtn.style.display = 'none';

    // Sembunyikan ibox deskripsi GCP (hanya relevan saat upload)
    const ibox = fotoFirstSec.querySelector('.ibox');
    if (ibox) ibox.style.display = 'none';

    // Ganti judul seksi
    const ttl = fotoFirstSec.querySelector('.s-ttl');
    if (ttl) {
      ttl.innerHTML =
        'Georef Foto &nbsp;' +
        "<span style=\"font-size:8px;font-family:'DM Sans',sans-serif;text-transform:none;" +
        'color:var(--mu);letter-spacing:0;font-weight:400">' +
        '— upload baru? buka tab <b style="color:var(--in)">?? Import</b></span>';
    }

    // Tambah baris "Georef Semua" yang lebih menonjol
    const btnRow = fotoFirstSec.querySelector('.btn-row');
    if (btnRow) {
      // Jadikan btnGeorefAll full-width agar tidak kehilangan tampilan
      const gBtn = btnRow.querySelector('#btnGeorefAll');
      if (gBtn) gBtn.style.width = '100%';
    }
  }

  // --------------------------------------------------------
  // ? TAB GCP — Hapus tombol "Import CSV" dari baris aksi GCP
  //   (csvInput tetap hidden di DOM, masih dipakai tab Import)
  // --------------------------------------------------------
  const gcpBtnRow = document.querySelector('#gcpPhotoActions .btn-row');
  if (gcpBtnRow) {
    gcpBtnRow.querySelectorAll('button').forEach((btn) => {
      if (btn.textContent.includes('Import CSV')) {
        btn.style.display = 'none';
      }
    });
  }

  // --------------------------------------------------------
  // ? TAB EXPORT — Hapus seksi "Simpan & Pulihkan Sesi"
  //   PENTING: pindah sessionFileInput & sessionLoadStatus ke body
  //   sebelum seksi disembunyikan, agar:
  //   - event listener sessionFileInput.change tetap hidup
  //   - MutationObserver (sync status ke Import tab) tetap berjalan
  // --------------------------------------------------------
  const exportSbody = document.querySelector('#tab-export .sbody');
  if (exportSbody) {
    exportSbody.querySelectorAll('.s-sec').forEach((sec) => {
      const ttl2 = sec.querySelector('.s-ttl');
      // Deteksi seksi Simpan & Pulihkan berdasarkan teks judul
      if (!ttl2) return;
      const txt = ttl2.textContent || '';
      if (!txt.includes('Simpan') && !txt.includes('Pulihkan')) return;

      // Pindahkan hidden inputs & status div ke body SEBELUM hide
      // (appendChild memindah elemen tanpa merusak event listener)
      const toMove = ['sessionFileInput', 'sessionLoadStatus'];
      toMove.forEach((id) => {
        const el = sec.querySelector(`#${id}`) || document.getElementById(id);
        if (el && el.parentNode !== document.body) {
          document.body.appendChild(el);
        }
      });

      // Sembunyikan seluruh seksi
      sec.style.display = 'none';
    });
  }
  console.log('[DroneMap Cleanup] ? Tab Foto · ? Tab GCP · ? Tab Export — duplikat selesai dibersihkan.');
}

export function markImportTabFirst() {
  function apply() {
    let found = false;
    document.querySelectorAll('.stab').forEach((stab) => {
      // Cari tab yang mengandung teks "Import"
      const txt = (stab.textContent || stab.innerText || '').trim();
      if (txt.includes('Import')) {
        stab.classList.add('_tab-import');
        found = true;
      }
    });
    if (found) {
      console.log('[DroneMap] Tab redesign OK — Import tab ? posisi pertama (CSS order).');
    } else {
      // Coba lagi setelah DOM selesai (jaga-jaga jika inject belum selesai)
      setTimeout(apply, 100);
    }
  }

  // _injectImportUI dipanggil synchronous di script sebelumnya,
  // jadi Import tab sudah ada. Jalankan langsung.
  apply();
}

export function setDefaultImportTab() {
  function apply() {
    // Cari tab button yang mengandung teks "Import"
    let importTab = null;
    document.querySelectorAll('.stab').forEach((stab) => {
      if ((stab.textContent || '').trim().includes('Import')) {
        importTab = stab;
      }
    });
    if (!importTab) {
      // Tab Import belum ter-inject — coba lagi sebentar
      setTimeout(apply, 80);
      return;
    }

    // Nonaktifkan semua tab dulu
    document.querySelectorAll('.stab').forEach((t) => {
      t.classList.remove('active');
    });
    document.querySelectorAll('.tabpane').forEach((p) => {
      p.classList.remove('active');
    });

    // Aktifkan tab Import
    importTab.classList.add('active');
    const pane = document.getElementById('tab-import');
    if (pane) pane.classList.add('active');
  }

  // Jalankan setelah DOM + semua patch selesai
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else {
    setTimeout(apply, 120); // sedikit delay agar _injectImportUI selesai dulu
  }
}
