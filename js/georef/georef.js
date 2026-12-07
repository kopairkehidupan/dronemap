/**
 * Proses georeferencing foto: residual error, rotasi, auto-fit peta.
 */
import { onReady } from '../core/loader.js';
import { state } from '../core/state.js';
import { setStatus, updateStep } from '../core/ui.js';
import { buildAffine } from './affine.js';
import { createRotatedOverlay } from './overlay.js';
import { computeAllVoronoi } from './voronoi.js';
import { renderLayerList } from '../map/layer-list.js';
import { initMap } from '../map/map.js';
import { _rebuildBkOwnerMap } from '../measure/batas-kebun.js';
import { convexHull, hullArea } from '../photos/gcp.js';
import { getPhoto, hideImagePanel, renderPhotoList, updateStats } from '../photos/photos.js';

// =====================================================
// GEOREFERENCE
// =====================================================
export function applyCurrentPhoto() {
  const p = getPhoto(state.currentPhotoId);
  if (!p || p.gcps.length < 3) return;
  if (typeof L === 'undefined' || typeof turf === 'undefined') {
    setStatus('Library belum siap...', 'amber');
    onReady(applyCurrentPhoto);
    return;
  }
  georefPhoto(p);
}

export function georefAll() {
  if (typeof L === 'undefined' || typeof turf === 'undefined') {
    setStatus('Library belum siap...', 'amber');
    onReady(georefAll);
    return;
  }
  state.photos
    .filter((p) => p.gcps.length >= 3 && !p.georef)
    .forEach((p) => {
      georefPhoto(p);
    });
}

function georefPhotoBase(photo) {
  if (!photo || photo.gcps.length < 3) return;
  if (!state.map) initMap(photo);
  const toGeo = buildAffine(photo.gcps);
  const residuals = photo.gcps.map((g) => {
    const pred = toGeo(g.px, g.py);
    const dLat = (pred.lat - g.lat) * 111320;
    const dLng = (pred.lng - g.lng) * 111320 * Math.cos((g.lat * Math.PI) / 180);
    return Math.sqrt(dLat * dLat + dLng * dLng);
  });
  const maxRes = Math.max.apply(null, residuals);
  const avgRes = residuals.reduce((s, r) => s + r, 0) / residuals.length;
  const xs = photo.gcps.map((g) => g.px);
  const ys = photo.gcps.map((g) => g.py);
  const spreadX = (Math.max.apply(null, xs) - Math.min.apply(null, xs)) / photo.w;
  const spreadY = (Math.max.apply(null, ys) - Math.min.apply(null, ys)) / photo.h;
  const spreadOk = spreadX > 0.35 && spreadY > 0.35;
  const dx_lat = toGeo(1, 0).lat - toGeo(0, 0).lat;
  const dx_lng = toGeo(1, 0).lng - toGeo(0, 0).lng;
  const rotDeg = (Math.atan2(-dx_lat, dx_lng) * 180) / Math.PI;
  document.getElementById('hdrRotTag').style.display = '';
  document.getElementById('hdrRotTag').textContent = `? ${rotDeg.toFixed(1)}°`;
  const maxZ = state.photos.reduce((m, p) => (p.georef ? Math.max(m, p.zOrder || 0) : m), 0);
  if (!photo.georef) photo.zOrder = maxZ + 1;
  if (photo.overlay && state.map) state.map.removeLayer(photo.overlay);
  photo.overlay = createRotatedOverlay(photo, toGeo);
  if (photo.visible) {
    photo.overlay.addTo(state.map);
    photo.overlay._buildOfc();
  }
  if (photo.gcpLayer) state.map.removeLayer(photo.gcpLayer);
  photo.gcpLayer = L.featureGroup();
  photo.gcps.forEach((g, i) => {
    L.circleMarker([g.lat, g.lng], {
      radius: 7,
      fillColor: '#f0a500',
      color: '#000',
      weight: 2,
      fillOpacity: 1,
      pane: 'gcpPane', // selalu di atas overlay foto
    })
      .addTo(photo.gcpLayer)
      .bindPopup(`<b>${photo.name}</b><br>GCP ${i + 1}<br>${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}`);
  });
  if (document.getElementById('togGCP').checked) photo.gcpLayer.addTo(state.map);
  photo.georef = true;
  const allBounds = state.photos.filter((p) => p.georef && p.bounds).map((p) => p.bounds);
  if (allBounds.length > 0) {
    const allLats = [];
    const allLngs = [];
    allBounds.forEach((b) => {
      allLats.push(b[0][0], b[1][0]);
      allLngs.push(b[0][1], b[1][1]);
    });
    state.map.fitBounds(
      [
        [Math.min.apply(null, allLats), Math.min.apply(null, allLngs)],
        [Math.max.apply(null, allLats), Math.max.apply(null, allLngs)],
      ],
      {
        padding: [20, 20],
      },
    );
  }
  renderPhotoList();
  renderLayerList();
  updateStats();
  updateStep(2);
  const gcpWarnEl = document.getElementById('gcpWarn');
  if (gcpWarnEl) {
    const resColor = maxRes > 5 ? 'var(--er)' : maxRes > 2 ? 'var(--ac)' : 'var(--ok)';
    let resHtml = `<div style="margin-top:6px;background:var(--s2);border-radius:5px;padding:7px 9px;border-left:3px solid ${resColor}"><div style="font-size:9px;font-family:'Space Mono',monospace;color:var(--mu);margin-bottom:4px">RESIDUAL ERROR</div>`;
    residuals.forEach((r, i) => {
      const rc = r > 5 ? 'var(--er)' : r > 2 ? 'var(--ac)' : 'var(--ok)';
      resHtml += `<div style="font-size:9px;font-family:'Space Mono',monospace;color:${rc}">GCP ${i + 1}: ${r.toFixed(2)}m</div>`;
    });
    resHtml += `<div style="margin-top:4px;font-size:9px;font-family:'Space Mono',monospace;color:var(--tx)">Avg: ${avgRes.toFixed(2)}m | Max: ${maxRes.toFixed(2)}m</div></div>`;
    if (!spreadOk)
      resHtml +=
        '<div style="margin-top:5px;color:var(--ac);font-size:9px">?? Coverage GCP kurang menyebar — pertimbangkan tambah GCP di area yang diukur.</div>';
    gcpWarnEl.innerHTML = `<span style="color:var(--ok)">? Georef selesai (${photo.gcps.length} GCP)</span>${resHtml}`;
  }
  hideImagePanel();
  setStatus(
    `? "${photo.name}" | Rot: ${rotDeg.toFixed(1)}° | Error avg: ${avgRes.toFixed(2)}m`,
    spreadOk && maxRes < 5 ? 'green' : 'amber',
  );
  updateStep(3);
  // Auto-switch to measure tab so user can draw batas kebun
  document.querySelectorAll('.stab').forEach((t) => {
    t.classList.remove('active');
  });
  document.querySelectorAll('.tabpane').forEach((p) => {
    p.classList.remove('active');
  });
  document.querySelectorAll('.stab')[4].classList.add('active');
  document.getElementById('tab-measure').classList.add('active');
  updateGcpCoverageBox();
  _rebuildBkOwnerMap();
  // Recompute seamline jika mode aktif
  if (state._seamlineMode) computeAllVoronoi();
}

// *** PATCH: Update measure tab coverage info box ***
export function updateGcpCoverageBox() {
  const box = document.getElementById('gcpCoverageBox');
  if (!box) return;
  const georefPhotos = state.photos.filter((p) => p.georef && p.gcps.length >= 3);
  if (georefPhotos.length === 0) {
    box.style.display = 'none';
    return;
  }
  const totalGcp = georefPhotos.reduce((s, p) => s + p.gcps.length, 0);
  const avgSpread = georefPhotos.reduce((s, p) => s + gcpSpreadScoreForPhoto(p), 0) / georefPhotos.length;
  const pct = Math.min(100, Math.round(avgSpread * 100));
  const col = pct < 25 ? 'var(--er)' : pct < 45 ? 'var(--ac)' : 'var(--saw2)';
  box.style.display = '';
  box.innerHTML = `?? GCP Network: <b style="color:${col}">${pct}% coverage</b> dari ${totalGcp} titik GCP<br><span style="font-size:8px;color:var(--mu)">Polygon yang digambar di dalam coverage GCP ? akurat &nbsp;|&nbsp; Di luar ? extrapolasi</span>`;
}

function gcpSpreadScoreForPhoto(photo) {
  if (!photo || photo.gcps.length < 3) return 0;
  const hull = convexHull(
    photo.gcps.map((g) => ({
      x: g.px,
      y: g.py,
    })),
  );
  const ha = hullArea(hull);
  return Math.sqrt(ha / (photo.w * photo.h));
}

// @module georef/georef
/** Georeferencing satu foto, lalu pasang setOpacityVal yang menghormati status tampil/sembunyi. */
export function georefPhoto(photo) {
  georefPhotoBase(photo);
  if (!photo || !photo.overlay) return;
  photo.overlay.setOpacityVal = function (op) {
    photo.opacity = op;
    // Opacity hanya diterapkan saat canvas sedang terlihat
    if (this._canvas && this._canvas.style.display !== 'none') {
      this._canvas.style.opacity = op;
    }
  };
}
