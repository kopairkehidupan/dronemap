/**
 * Panel gambar: zoom, geser, klik untuk menandai titik GCP.
 */
import { state } from '../core/state.js';
import { setStatus } from '../core/ui.js';
import { openGCPModal, redrawCanvas } from './gcp.js';
import { getPhoto } from './photos.js';

// =====================================================
// IMAGE PANEL
// =====================================================
export function buildImagePanel(photo) {
  const panel = document.getElementById('imagePanel');
  if (!panel) {
    return;
  } // Jika dalam split view, panel tidak ada — abaikan
  state.imgEl = null;
  state.canvasEl = null;
  state.gcpOverlayEl = null;
  state._drag = false;
  state.isDragging = false;
  state._panelVersion++;
  const myVersion = state._panelVersion;
  if (state._abortCtrl) {
    try {
      state._abortCtrl.abort();
    } catch {}
  }
  state._abortCtrl = new AbortController();
  const sig = state._abortCtrl.signal;
  Array.from(panel.childNodes).forEach((child) => {
    if (!child.id || child.id !== 'welcomeMsg') panel.removeChild(child);
  });
  const wm = document.getElementById('welcomeMsg');
  if (wm) wm.style.display = 'none';
  panel.classList.remove('hidden');
  const newImg = document.createElement('img');
  newImg.src = photo.src;
  newImg.style.cssText =
    'position:absolute;top:0;left:0;transform-origin:0 0;max-width:none;user-select:none;';
  newImg.draggable = false;
  newImg.onload = () => {
    if (state._panelVersion !== myVersion) return;
    state.imgEl = newImg;
    const pw = panel.clientWidth;
    const ph = panel.clientHeight;
    state.scale = Math.min(pw / photo.w, ph / photo.h) * 0.88;
    state.offX = (pw - photo.w * state.scale) / 2;
    state.offY = (ph - photo.h * state.scale) / 2;
    state.imgEl.style.transform = `translate(${state.offX}px,${state.offY}px) scale(${state.scale})`;
    // Canvas untuk hull visualization saja
    const cv = document.createElement('canvas');
    cv.width = panel.clientWidth || photo.w;
    cv.height = panel.clientHeight || photo.h;
    cv.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;';
    state.canvasEl = cv;
    panel.appendChild(state.canvasEl);
    // Div container untuk marker GCP — posisi via CSS left/top, selalu sinkron dengan foto
    const ov = document.createElement('div');
    ov.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;overflow:hidden;';
    state.gcpOverlayEl = ov;
    panel.appendChild(state.gcpOverlayEl);
    redrawCanvas(photo);
    setStatus(`Foto: ${photo.name} | Klik untuk GCP`, 'amber');
  };
  panel.appendChild(newImg);
  const badge = document.createElement('div');
  badge.className = 'photo-badge';
  badge.textContent = photo.name;
  panel.appendChild(badge);
  const hint = document.createElement('div');
  hint.className = 'img-hint';
  hint.innerHTML =
    '<strong>Klik</strong> = GCP &nbsp;|&nbsp; <strong>Scroll</strong> = zoom &nbsp;|&nbsp; <strong>Drag</strong> = geser';
  panel.appendChild(hint);
  const pxd = document.createElement('div');
  pxd.className = 'px-display';
  pxd.id = 'pxDisplay';
  pxd.textContent = '...';
  panel.appendChild(pxd);
  const zb = document.createElement('div');
  zb.className = 'zoom-bar';
  zb.innerHTML =
    '<button class="zbtn" onclick="doZoom(1.2)">+</button><button class="zbtn" onclick="fitImg()">[ ]</button><button class="zbtn" onclick="doZoom(0.83)">-</button>';
  panel.appendChild(zb);
  panel.addEventListener('wheel', onWheel, {
    passive: false,
    signal: sig,
  });
  panel.addEventListener('mousedown', onMD, {
    signal: sig,
  });
  panel.addEventListener('mousemove', onMM, {
    signal: sig,
  });
  panel.addEventListener('mouseup', onMU, {
    signal: sig,
  });
  panel.addEventListener('click', onImgClick, {
    signal: sig,
  });
}

function applyTransform() {
  if (!state.imgEl || !state.imgEl.parentNode) return;
  state.imgEl.style.transform = `translate(${state.offX}px,${state.offY}px) scale(${state.scale})`;
  // Canvas tidak perlu di-transform — redrawCanvas menggambar di koordinat layar langsung
  redrawCanvas(getPhoto(state.currentPhotoId));
}

function panelToPx(px, py) {
  return {
    x: (px - state.offX) / state.scale,
    y: (py - state.offY) / state.scale,
  };
}

function onMD(e) {
  if (e.button !== 0) return;
  state._drag = true;
  state.isDragging = false;
  state.dragStart = {
    x: e.clientX - state.offX,
    y: e.clientY - state.offY,
  };
  state._mx = e.clientX;
  state._my = e.clientY;
}

function onMM(e) {
  if (!state.imgEl || !state.imgEl.parentNode) return;
  const panel = document.getElementById('imagePanel');
  if (!panel) return;
  const r = panel.getBoundingClientRect();
  const p = getPhoto(state.currentPhotoId);
  const px = panelToPx(e.clientX - r.left, e.clientY - r.top);
  const el = document.getElementById('pxDisplay');
  if (el && p && px.x >= 0 && px.x <= p.w && px.y >= 0 && px.y <= p.h)
    el.textContent = `Px: ${Math.round(px.x)}, ${Math.round(px.y)}`;
  if (state._drag) {
    if (Math.abs(e.clientX - state._mx) > 3 || Math.abs(e.clientY - state._my) > 3) state.isDragging = true;
    state.offX = e.clientX - state.dragStart.x;
    state.offY = e.clientY - state.dragStart.y;
    applyTransform();
  }
}

function onMU() {
  state._drag = false;
}

function onWheel(e) {
  e.preventDefault();
  if (!state.imgEl || !state.imgEl.parentNode) return;
  const panel = document.getElementById('imagePanel');
  if (!panel) return;
  const r = panel.getBoundingClientRect();
  const mx = e.clientX - r.left;
  const my = e.clientY - r.top;
  const f = e.deltaY < 0 ? 1.13 : 0.885;
  const ns = Math.max(0.04, Math.min(state.scale * f, 24));
  state.offX = mx - (mx - state.offX) * (ns / state.scale);
  state.offY = my - (my - state.offY) * (ns / state.scale);
  state.scale = ns;
  applyTransform();
}

function onImgClick(e) {
  if (state.isDragging) {
    state.isDragging = false;
    return;
  }
  if (!state.imgEl || !state.imgEl.parentNode) return;
  const panel = document.getElementById('imagePanel');
  if (!panel) return;
  const r = panel.getBoundingClientRect();
  const p = getPhoto(state.currentPhotoId);
  if (!p) return;
  const px = panelToPx(e.clientX - r.left, e.clientY - r.top);
  if (px.x < 0 || px.x > p.w || px.y < 0 || px.y > p.h) return;
  openGCPModal(px.x, px.y);
}

export function doZoom(f) {
  const panel = document.getElementById('imagePanel');
  const cx = panel.clientWidth / 2;
  const cy = panel.clientHeight / 2;
  const ns = Math.max(0.04, Math.min(state.scale * f, 24));
  state.offX = cx - (cx - state.offX) * (ns / state.scale);
  state.offY = cy - (cy - state.offY) * (ns / state.scale);
  state.scale = ns;
  applyTransform();
}

export function fitImg() {
  const p = getPhoto(state.currentPhotoId);
  if (!p || !p.w) return;
  const panel = document.getElementById('imagePanel');
  state.scale = Math.min(panel.clientWidth / p.w, panel.clientHeight / p.h) * 0.88;
  state.offX = (panel.clientWidth - p.w * state.scale) / 2;
  state.offY = (panel.clientHeight - p.h * state.scale) / 2;
  applyTransform();
}
