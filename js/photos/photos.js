/**
 * Manajemen foto drone: upload, hapus, daftar foto, statistik.
 */
import { state } from '../core/state.js';
import { showConfirm } from '../core/ui.js';
import { updateExportPerPhoto } from '../export/export.js';
import { computeAllVoronoi } from '../georef/voronoi.js';
import { renderLayerList } from '../map/layer-list.js';
import { renderGCPList, updateGCPStatus } from './gcp.js';
import { buildImagePanel } from './image-panel.js';

export function addPhoto(file) {
  const id = Date.now() + Math.random();
  const photo = {
    id,
    name: file.name,
    src: null,
    w: 0,
    h: 0,
    gcps: [],
    georef: false,
    bounds: null,
    overlay: null,
    visible: true,
    opacity: 1.0,
    gcpLayer: null,
    corners: null,
    feather: 0,
    blendMode: 'normal',
    offsetLat: 0,
    offsetLng: 0,
    zOrder: state.photos.length,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    hue: 0,
    colorNormApplied: false,
  };
  state.photos.push(photo);
  const reader = new FileReader();
  reader.onload = (ev) => {
    photo.src = ev.target.result;
    const img = new Image();
    img.onload = () => {
      photo.w = img.naturalWidth;
      photo.h = img.naturalHeight;
      renderPhotoList();
      updateStats();
      if (state.currentPhotoId === photo.id) {
        showImagePanel();
        buildImagePanel(photo);
        renderGCPList();
        updateGCPStatus();
      }
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
  renderPhotoList();
  updateStats();
  setCurrentPhoto(id);
  document.getElementById('hdrPhotoCount').textContent = `${state.photos.length} foto`;
}

export function removePhoto(id) {
  const p = getPhoto(id);
  if (!p) return;
  // Konfirmasi sebelum hapus
  const label = p.name + (p.georef ? ' (sudah georef)' : '');
  showConfirm(
    `Hapus foto "${label}" dari daftar?\n\n${p.georef ? '⚠ Overlay peta untuk foto ini juga akan dihapus.' : ''}`,
    () => {
      _doRemovePhoto(id);
    },
  );
}

function _doRemovePhoto(id) {
  const p = getPhoto(id);
  if (!p) return;
  // Hapus layer dari Leaflet
  if (p.overlay && state.map) state.map.removeLayer(p.overlay);
  // Force hapus canvas dari DOM (defensive — jika Leaflet tidak tracking-nya)
  if (p.overlay && p.overlay._canvas && p.overlay._canvas.parentNode) {
    p.overlay._canvas.parentNode.removeChild(p.overlay._canvas);
  }
  if (p.gcpLayer && state.map) state.map.removeLayer(p.gcpLayer);
  state.photos = state.photos.filter((x) => x.id !== id);
  if (state.currentPhotoId === id) {
    state.currentPhotoId = null;
    if (!state.photos.some((ph) => ph.georef)) {
      showImagePanel();
      const wm = document.getElementById('welcomeMsg');
      if (wm) wm.style.display = '';
    } else hideImagePanel();
    state.imgEl = null;
    state.canvasEl = null;
    state.gcpOverlayEl = null;
    if (state._abortCtrl) {
      try {
        state._abortCtrl.abort();
      } catch {}
      state._abortCtrl = null;
    }
  }
  renderPhotoList();
  updateStats();
  renderLayerList();
  document.getElementById('hdrPhotoCount').textContent = `${state.photos.length} foto`;
  if (state._seamlineMode) computeAllVoronoi();
}

export function getPhoto(id) {
  return state.photos.find((p) => p.id === id) || null;
}

export function showImagePanel() {
  const el = document.getElementById('imagePanel');
  if (el) el.style.display = '';
}

export function hideImagePanel() {
  const el = document.getElementById('imagePanel');
  if (el) el.style.display = 'none';
  if (state.map)
    setTimeout(() => {
      state.map.invalidateSize();
    }, 50);
}

// Cek apakah sedang dalam mode Split View
function _inSplitView() {
  return !!document.getElementById('splitWrap');
}

export function setCurrentPhoto(id) {
  state.currentPhotoId = id;
  renderPhotoList();
  const p = getPhoto(id);
  if (!p || !p.src) return;
  renderGCPList();
  updateGCPStatus();
  // Jika Split View aktif, hanya update sidebar (tidak rebuild image panel)
  if (_inSplitView()) {
    // Tetap switch sidebar ke tab GCP agar user bisa lihat status GCP
    document.querySelectorAll('.stab').forEach((t) => {
      t.classList.remove('active');
    });
    document.querySelectorAll('.tabpane').forEach((p2) => {
      p2.classList.remove('active');
    });
    document.querySelectorAll('.stab')[1].classList.add('active');
    document.getElementById('tab-gcp').classList.add('active');
    return;
  }
  showImagePanel();
  buildImagePanel(p);
  document.querySelectorAll('.stab').forEach((t) => {
    t.classList.remove('active');
  });
  document.querySelectorAll('.tabpane').forEach((p2) => {
    p2.classList.remove('active');
  });
  document.querySelectorAll('.stab')[1].classList.add('active');
  document.getElementById('tab-gcp').classList.add('active');
}

function renderPhotoListBase() {
  const el = document.getElementById('photoList');
  document.getElementById('photoCountBadge').textContent = state.photos.length;
  if (state.photos.length === 0) {
    el.innerHTML =
      '<div style="padding:16px 0;text-align:center;color:var(--mu);font-size:10px;line-height:2">Belum ada foto.<br>Klik "+ Tambah Foto".</div>';
    return;
  }
  el.innerHTML = state.photos
    .map((p) => {
      let status = '';
      if (p.georef) status = '<span class="badge badge-ok">✓ Georef</span>';
      else if (p.gcps.length >= 3) status = `<span class="badge badge-warn">${p.gcps.length} GCP</span>`;
      else if (p.gcps.length > 0) status = `<span class="badge badge-gray">${p.gcps.length}/3</span>`;
      else status = '<span class="badge badge-gray">Belum GCP</span>';
      const ac = state.currentPhotoId === p.id ? ' active' : '';
      const normTag = p.colorNormApplied
        ? '<span style="font-size:8px;color:var(--in);font-family:\'Space Mono\',monospace"> ✓norm</span>'
        : '';
      // ← LAZY: gunakan data-src, src diisi setelah DOM render
      const thumb = p.src
        ? `<img class="photo-thumb" data-src="${p.id}" src="" alt="" style="background:var(--s3)">`
        : '<div class="photo-thumb"></div>';
      return `<div class="photo-item${ac}" onclick="setCurrentPhoto(${p.id})">${thumb}<div class="photo-info"><div class="photo-name">${p.name}${normTag}</div><div class="photo-meta">${p.w ? `${p.w}x${p.h} ` : ''}${status}</div>${p.georef ? '<div class="georef-prog" style="width:100%"></div>' : `<div class="georef-prog" style="width:${((p.gcps.length / 3) * 100).toFixed(0)}%;background:var(--saw);opacity:.5"></div>`}</div><div class="photo-acts"><button class="photo-del" onclick="event.stopPropagation();removePhoto(${p.id})" title="Hapus">✕</button></div></div>`;
    })
    .join('');
  document.getElementById('btnGeorefAll').disabled = !state.photos.some(
    (p) => p.gcps.length >= 3 && !p.georef,
  );
  // Isi src satu per satu dengan requestAnimationFrame agar tidak sekaligus
  _lazyLoadPhotoThumbs(el);
}

export function _lazyLoadPhotoThumbs(container) {
  const imgs = Array.from(
    (
      container ||
      document.getElementById('photoList') || {
        querySelectorAll: function () {
          return [];
        },
      }
    ).querySelectorAll('img[data-src]'),
  );
  if (imgs.length === 0) return;
  let idx = 0;
  function loadNext() {
    if (idx >= imgs.length) return;
    const img = imgs[idx++];
    const pid = parseFloat(img.getAttribute('data-src'));
    const p = getPhoto(pid);
    if (p && p.src) {
      img.src = p.src;
      img.removeAttribute('data-src');
    }
    // Yield ke browser antara tiap gambar agar tidak freeze
    if (idx < imgs.length) requestAnimationFrame(loadNext);
  }
  requestAnimationFrame(loadNext);
}

export function updateStats() {
  const total = state.photos.length;
  const hasGcp = state.photos.filter((p) => p.gcps.length >= 3).length;
  const georef = state.photos.filter((p) => p.georef).length;
  const totalGcp = state.photos.reduce((s, p) => s + p.gcps.length, 0);
  document.getElementById('statsPanel').innerHTML =
    `Total foto: ${total}<br>Sudah GCP (≥3): ${hasGcp}<br>Sudah georef: ${georef}<br>Total GCP: ${totalGcp}<br>Pokok sawit: ${state.trees.length}`;
  document.getElementById('exportPhotoCount').textContent = georef;
  document.getElementById('sessionInfo').innerHTML =
    `Total foto: ${total}<br>Georeferenced: ${georef}<br>Pengukuran: ${state.measures.length}<br>Pokok sawit: ${state.trees.length}`;
  updateExportPerPhoto();
}

// @module photos/photos
/** Render daftar foto, lalu perbarui penghitung foto di tab Import. */
export function renderPhotoList() {
  renderPhotoListBase();
  updateImportPhotoStat();
}

/** Perbarui teks "N foto termuat · M georef" di tab Import. */
function updateImportPhotoStat() {
  const statEl = document.getElementById('_impPhotoStat');
  if (!statEl) return;
  const total = state.photos.length;
  const georef = state.photos.filter((p) => p.georef).length;
  statEl.textContent = `${total} foto termuat · ${georef} georef`;
  statEl.style.color = total > 0 ? 'var(--saw2)' : 'var(--mu)';
}

/** Inisialisasi modul photos/photos: listener dan suntikan UI. */
export function initPhotos() {
  // =====================================================
  // UPLOAD
  // =====================================================
  document.getElementById('fileInputMulti').addEventListener('change', (e) => {
    Array.from(e.target.files).forEach((f) => {
      if (f.type.startsWith('image/')) addPhoto(f);
    });
    e.target.value = '';
  });
}
