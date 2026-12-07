/**
 * Pemulihan polygon/pokok yang belum masuk ke peta setelah memuat sesi.
 */
import { state } from '../core/state.js';
import { showToast, updateStep } from '../core/ui.js';
import { fmtArea, fmtLen } from '../export/export.js';
import { _gpxEnsureMap } from '../gpx/gpx.js';
import {
  _applyBkColors,
  _rebuildBatasKebunPolygons,
  _updateBatasKebunInfoPanel,
} from '../measure/batas-kebun.js';
import { renderMeasures } from '../measure/measure.js';
import { _applyBlokStyleToLayer, _updateLabelDragMarkers } from '../pdf/pdf-modal.js';
import { hideImagePanel, updateStats } from '../photos/photos.js';
import { addTreeMarker, updateSensusStats } from '../sensus/trees.js';

// --- Fungsi recovery: cek apakah ada measure yang belum masuk peta ---
export function _recover() {
  if (!state.measures.length && !state.trees.length) return;

  // Kumpulkan _mid yang sudah ada di drawnItems
  const existing = new Set();
  if (state.drawnItems) {
    state.drawnItems.eachLayer((l) => {
      if (l._mid !== undefined) existing.add(l._mid);
    });
  }
  const missingM = state.measures.filter((m) => !existing.has(m.id));
  const missingT = state.trees.filter((t) => !t.marker);
  if (!missingM.length && !missingT.length) return; // Semua sudah ada, skip

  // Cari koordinat pertama dari data yang ada
  let coord = null;
  for (let i = 0; i < state.measures.length && !coord; i++) {
    const m = state.measures[i];
    if (m.coords && m.coords.length)
      coord = {
        lat: m.coords[0][1],
        lng: m.coords[0][0],
      };
    else if (m.type === 'marker' && m.lat !== undefined)
      coord = {
        lat: m.lat,
        lng: m.lng,
      };
  }
  if (!coord && state.trees.length)
    coord = {
      lat: state.trees[0].lat,
      lng: state.trees[0].lng,
    };
  if (!coord) return;

  // Init peta jika belum ada (gunakan _gpxEnsureMap yang sudah lengkap)
  if (!state.map && true) _gpxEnsureMap(coord.lat, coord.lng);
  if (!state.map) return;
  if (!state._treeLayer) state._treeLayer = L.featureGroup().addTo(state.map);
  if (!state.drawnItems) state.drawnItems = new L.FeatureGroup().addTo(state.map);

  // -- Restore polygon/line/marker yang hilang ----------------------
  missingM.forEach((m) => {
    let layer = null;
    if (m.type === 'polygon' && m.coords && m.coords.length >= 3) {
      const lls = m.coords.map((c) => [c[1], c[0]]);
      const isBK = state._batasKebunIds.has(m.id);
      const col = isBK ? state._bkColorMap[m.id] || '#e74c3c' : '#5a9e35';
      layer = L.polygon(lls, {
        color: col,
        fillColor: col,
        weight: isBK ? 2.5 : 2,
        fillOpacity: isBK ? 0.18 : 0.14,
      });
      if (m.label)
        layer.bindPopup(
          `<b>${m.label}</b>${m.area !== undefined ? `<br>Luas: ${fmtArea(m.area)}` : ''}${m.perim !== undefined ? `<br>Keliling: ${fmtLen(m.perim)}` : ''}`,
        );
    } else if (m.type === 'line' && m.coords && m.coords.length >= 2) {
      const lls2 = m.coords.map((c) => [c[1], c[0]]);
      // Cek warna GPX track jika ada
      let tCol = '#58a6ff';
      {
        const gt = state._gpxTrackLayers[String(m.id)];
        if (gt) tCol = gt.color || tCol;
      }
      layer = L.polyline(lls2, {
        color: tCol,
        weight: 3,
        opacity: 0.9,
      });
      if (m.label)
        layer.bindPopup(`<b>${m.label}</b>${m.len !== undefined ? `<br>Panjang: ${fmtLen(m.len)}` : ''}`);
    } else if (m.type === 'marker' && m.lat !== undefined) {
      layer = L.marker([m.lat, m.lng], {
        icon: L.divIcon({
          className: '',
          html:
            '<div style="width:10px;height:10px;background:#5a9e35;' +
            'border:2px solid #000;border-radius:50%;' +
            'margin-top:-4px;margin-left:-4px"></div>',
        }),
      });
      if (m.label) layer.bindPopup(`<b>${m.label}</b><br>${m.lat.toFixed(6)}, ${m.lng.toFixed(6)}`);
    }
    if (layer) {
      layer._mid = m.id;
      state.drawnItems.addLayer(layer);
    }
  });

  // -- Re-apply warna BK dan custom style --------------------------
  _applyBkColors();
  {
    Object.keys(state._blokStyles).forEach((sid) => {
      _applyBlokStyleToLayer(parseInt(sid));
    });
  }

  // -- Rebuild Batas Kebun jika ada ---------------------------------
  if (state._batasKebunIds.size > 0) {
    _rebuildBatasKebunPolygons();
    _updateBatasKebunInfoPanel();
  }

  // -- Restore marker pokok sawit yang hilang -----------------------
  missingT.forEach((t) => {
    addTreeMarker(t);
  });

  // -- Fit bounds ke semua data -------------------------------------
  const lats = [];

  const lngs = [];
  state.measures.forEach((m) => {
    if (m.coords)
      m.coords.forEach((c) => {
        lats.push(c[1]);
        lngs.push(c[0]);
      });
    else if (m.type === 'marker') {
      lats.push(m.lat);
      lngs.push(m.lng);
    }
  });
  state.trees.forEach((t) => {
    lats.push(t.lat);
    lngs.push(t.lng);
  });
  if (lats.length) {
    try {
      lats.length === 1
        ? state.map.setView([lats[0], lngs[0]], 17)
        : state.map.fitBounds(
            [
              [Math.min.apply(null, lats), Math.min.apply(null, lngs)],
              [Math.max.apply(null, lats), Math.max.apply(null, lngs)],
            ],
            {
              padding: [40, 40],
            },
          );
    } catch {}
  }
  hideImagePanel();
  updateStep(3);
  renderMeasures();
  updateStats();
  updateSensusStats();
  _updateLabelDragMarkers();
  if (missingM.length)
    showToast(
      `? ${missingM.length} polygon/line berhasil dipulihkan dari sesi\n${missingT.length ? `?? ${missingT.length} marker pokok juga dipulihkan` : ''}`,
    );
}

/** Inisialisasi modul session/restore-fix: listener dan suntikan UI. */
export function initSessionRestoreFix() {
  window._fixPLR = true;
}
