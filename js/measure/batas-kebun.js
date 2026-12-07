/**
 * Batas Kebun multi-polygon: warna per blok, pemilik foto, hitung pokok di dalam polygon.
 */
import { state } from '../core/state.js';
import { setStatus, showToast } from '../core/ui.js';
import { renderMeasures } from './measure.js';
import { renderExportBlokList } from '../pdf/pdf-modal.js';
import { countTreesInPolygon, updateSensusStats } from '../sensus/trees.js';

// Deprecated — gunakan _batasKebunIds

// BATAS KEBUN — COLOR PALETTE (warna berbeda tiap blok)
const _bkColorPalette = [
  '#e74c3c',
  '#3498db',
  '#f39c12',
  '#9b59b6',
  '#1abc9c',
  '#e67e22',
  '#e91e63',
  '#00bcd4',
  '#8bc34a',
  '#ff5722',
];

// {bkId: colorHex}
export function _getBkColor(bkId) {
  if (state._bkColorMap[bkId]) return state._bkColorMap[bkId];
  // Assign warna berikutnya yang belum terpakai
  const usedColors = Object.values(state._bkColorMap);
  let color = _bkColorPalette.find((c) => !usedColors.includes(c));
  if (!color) color = _bkColorPalette[Object.keys(state._bkColorMap).length % _bkColorPalette.length];
  state._bkColorMap[bkId] = color;
  return color;
}

export function _applyBkColors() {
  if (!state.drawnItems) return;
  state.drawnItems.eachLayer((layer) => {
    if (!layer._mid || !layer.setStyle) return;
    if (state._batasKebunIds.has(layer._mid)) {
      const col = _getBkColor(layer._mid);
      layer.setStyle({
        color: col,
        fillColor: col,
        weight: 2.5,
        fillOpacity: 0.18,
        dashArray: null,
      });
    } else {
      layer.setStyle({
        color: '#5a9e35',
        fillColor: '#5a9e35',
        weight: 2,
        fillOpacity: 0.14,
        dashArray: null,
      });
    }
  });
}

// =====================================================
// *** PATCH 7: BATAS KEBUN — multi-polygon ***
// =====================================================
// Helper: rebuild _batasKebunPolygons dari _batasKebunIds + measures + drawnItems
export function _rebuildBatasKebunPolygons() {
  state._batasKebunPolygons = [];
  state._batasKebunIds.forEach((id) => {
    const m = state.measures.find((m) => m.id === id);
    if (!m || m.type !== 'polygon') return;
    // Ambil koordinat dari m.coords yang selalu tersedia — JANGAN bergantung pada drawnItems layer lookup
    // yang bisa gagal jika layer tidak ditemukan (fragile)
    let verts;
    if (m.coords && m.coords.length >= 3) {
      // m.coords berformat [[lng,lat],...] dari GeoJSON
      verts = m.coords.map((c) => ({
        lat: c[1],
        lng: c[0],
      }));
    } else {
      // Fallback: coba dari drawnItems
      let layer = null;
      if (state.drawnItems)
        state.drawnItems.eachLayer((l) => {
          if (l._mid === id) layer = l;
        });
      if (!layer) return;
      const gj = layer.toGeoJSON();
      verts = gj.geometry.coordinates[0].slice(0, -1).map((c) => ({
        lat: c[1],
        lng: c[0],
      }));
    }
    if (!verts || verts.length < 3) return;
    state._batasKebunPolygons.push({
      id,
      label: m.label || `Blok #${id}`,
      verts,
    });
  });
  // Update legacy single-polygon alias (pakai pertama, untuk renderAerialToCanvas warisan)
  state._batasKebunPolygon = state._batasKebunPolygons.length > 0 ? state._batasKebunPolygons[0].verts : null;
  state._batasKebunId = state._batasKebunPolygons.length > 0 ? state._batasKebunPolygons[0].id : null;
  _rebuildBkOwnerMap();
  // Update export tab blok list (BK status berubah)
  renderExportBlokList();
  // Terapkan warna berbeda tiap polygon BK
  _applyBkColors();
}

// Rebuild _bkOwnerMap: explicit user setting > auto-nearest photo
export function _rebuildBkOwnerMap() {
  state._bkOwnerMap = {};
  const usedPhotoIds = new Set(); // track which photos are already assigned

  // Pass 1: Apply explicit user assignments first (highest priority)
  state._batasKebunPolygons.forEach((bk) => {
    if (state._bkOwnerMapExplicit[bk.id] !== undefined) {
      state._bkOwnerMap[bk.id] = state._bkOwnerMapExplicit[bk.id];
      usedPhotoIds.add(state._bkOwnerMapExplicit[bk.id]);
    }
  });

  // Pass 2: Auto-assign remaining BKs — greedy unique matching
  // Build distance matrix: for each unassigned BK, score all candidate photos
  const georefPhotos = state.photos.filter((p) => p.georef && p.corners);
  const unassignedBKs = state._batasKebunPolygons.filter((bk) => state._bkOwnerMap[bk.id] === undefined);

  // Collect all (distance, bkId, photoId) pairs and sort by distance
  const candidates = [];
  unassignedBKs.forEach((bk) => {
    const bkCLat = bk.verts.reduce((s, v) => s + v.lat, 0) / bk.verts.length;
    const bkCLng = bk.verts.reduce((s, v) => s + v.lng, 0) / bk.verts.length;
    georefPhotos.forEach((p) => {
      const cLat =
        (p.corners.tl.lat + p.corners.tr.lat + p.corners.br.lat + p.corners.bl.lat) / 4 + (p.offsetLat || 0);
      const cLng =
        (p.corners.tl.lng + p.corners.tr.lng + p.corners.br.lng + p.corners.bl.lng) / 4 + (p.offsetLng || 0);
      const d = (cLat - bkCLat) * (cLat - bkCLat) + (cLng - bkCLng) * (cLng - bkCLng);
      candidates.push({
        dist: d,
        bkId: bk.id,
        photoId: p.id,
      });
    });
  });
  // Sort by distance (closest first)
  candidates.sort((a, b) => a.dist - b.dist);

  // Greedy assign: each BK gets the nearest available photo
  const assignedBkIds = new Set();
  candidates.forEach((c) => {
    if (assignedBkIds.has(c.bkId)) return; // BK already assigned
    if (usedPhotoIds.has(c.photoId)) {
      // Photo already used — only assign if no other option (more BKs than photos)
      // Check if this BK still has no assignment
      // We'll handle fallback in a third pass below
      return;
    }
    // Assign this BK to this photo
    state._bkOwnerMap[c.bkId] = c.photoId;
    assignedBkIds.add(c.bkId);
    usedPhotoIds.add(c.photoId);
  });

  // Pass 3: Fallback for BKs still unassigned (more BKs than available photos)
  // Assign to nearest photo even if already used
  candidates.forEach((c) => {
    if (assignedBkIds.has(c.bkId)) return;
    if (state._bkOwnerMap[c.bkId] !== undefined) return;
    state._bkOwnerMap[c.bkId] = c.photoId;
    assignedBkIds.add(c.bkId);
  });
  state.photos.forEach((p) => {
    if (p.overlay && p.overlay.forceUpdate) p.overlay.forceUpdate();
  });
}

// User explicitly assigns polygon BK → foto tertentu (atau kosong = auto)
export function setBkPhotoOwner(bkId, photoId) {
  bkId = parseInt(bkId);
  if (!photoId || photoId === '') {
    delete state._bkOwnerMapExplicit[bkId];
  } else {
    state._bkOwnerMapExplicit[bkId] = parseFloat(photoId);
  }
  _rebuildBkOwnerMap();
  // Refresh measure list (badge owner berubah)
  renderMeasures();
}

export function setBatasKebun(id) {
  if (state._batasKebunIds.has(id)) {
    // Toggle OFF — hapus dari set + hapus explicit assignment + hapus warna
    state._batasKebunIds.delete(id);
    delete state._bkOwnerMapExplicit[id];
    delete state._bkColorMap[id];
    const m = state.measures.find((m) => m.id === id);
    if (m) m.isBatasKebun = false;
    _rebuildBatasKebunPolygons();
    renderMeasures();
    updateSensusStats();
    setStatus('Batas Blok dinonaktifkan', 'amber');
    _updateBatasKebunInfoPanel();
    return;
  }
  // Toggle ON — tambah ke set
  state._batasKebunIds.add(id);
  const m = state.measures.find((m) => m.id === id);
  if (m) {
    m.isBatasKebun = true;
    // Hitung ulang pokok di dalam polygon ini
    let layer = null;
    if (state.drawnItems)
      state.drawnItems.eachLayer((l) => {
        if (l._mid === id) layer = l;
      });
    if (layer && typeof turf !== 'undefined') {
      const gj = layer.toGeoJSON();
      const inside = countTreesInPolygon(gj);
      const area = turf.area(gj);
      const density = area > 0 ? (inside / (area / 10000)).toFixed(1) : '-';
      m.treesInside = inside;
      m.density = density;
    }
  }
  _rebuildBatasKebunPolygons();
  renderMeasures();
  updateSensusStats();
  // Status
  const totalBK = state._batasKebunIds.size;
  const totalArea = state._batasKebunPolygons.reduce((s, bk) => {
    const mm = state.measures.find((m) => m.id === bk.id);
    return s + (mm ? mm.area : 0);
  }, 0);
  setStatus(`Batas Blok aktif: ${totalBK} blok | Total: ${(totalArea / 10000).toFixed(2)} Ha`, 'green');
  showToast(`Batas Blok ditambahkan!\nTotal: ${totalBK} blok aktif`);
  _updateBatasKebunInfoPanel();
}

export function _updateBatasKebunInfoPanel() {
  const bi = document.getElementById('batasKebunInfo');
  if (!bi) return;
  if (state._batasKebunIds.size === 0) {
    bi.style.display = 'none';
    return;
  }
  let totalArea = 0;
  let totalInside = 0;
  const rows = [];
  state._batasKebunPolygons.forEach((bk) => {
    const mm = state.measures.find((m) => m.id === bk.id);
    if (!mm) return;
    totalArea += mm.area || 0;
    totalInside += mm.treesInside || 0;
    rows.push(`${bk.label}: ${(mm.area / 10000).toFixed(2)} Ha`);
  });
  bi.style.display = '';
  bi.innerHTML = `Batas Blok aktif: ${state._batasKebunIds.size}<br>${rows.join('<br>')}<br>Total luas: <b>${(totalArea / 10000).toFixed(2)} Ha</b> | Pokok: <b>${totalInside}</b>`;
}
