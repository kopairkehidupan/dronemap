/**
 * Inisialisasi peta Leaflet, kontrol gambar, mode geser foto.
 */
import { state } from '../core/state.js';
import { setStatus } from '../core/ui.js';
import { buildAffine } from '../georef/affine.js';
import { renderLayerList } from './layer-list.js';
import { _rebuildBkOwnerMap } from '../measure/batas-kebun.js';
import { onDrawCreated, refreshMeasures, renderMeasures } from '../measure/measure.js';
import { getPhoto, updateStats } from '../photos/photos.js';
import { addTree } from '../sensus/trees.js';

// =====================================================
// Z-ORDER
// =====================================================
export function movePhotoUp(pid) {
  const idx = state.photos.findIndex((p) => p.id === pid);
  if (idx < 0 || idx >= state.photos.length - 1) return;
  const tmp = state.photos[idx].zOrder;
  state.photos[idx].zOrder = state.photos[idx + 1].zOrder;
  state.photos[idx + 1].zOrder = tmp;
  state.photos[idx].overlay &&
    state.photos[idx].overlay.forceUpdate &&
    state.photos[idx].overlay.forceUpdate();
  state.photos[idx + 1].overlay &&
    state.photos[idx + 1].overlay.forceUpdate &&
    state.photos[idx + 1].overlay.forceUpdate();
  renderLayerList();
}

export function movePhotoDown(pid) {
  const idx = state.photos.findIndex((p) => p.id === pid);
  if (idx <= 0) return;
  const tmp = state.photos[idx].zOrder;
  state.photos[idx].zOrder = state.photos[idx - 1].zOrder;
  state.photos[idx - 1].zOrder = tmp;
  state.photos[idx].overlay &&
    state.photos[idx].overlay.forceUpdate &&
    state.photos[idx].overlay.forceUpdate();
  state.photos[idx - 1].overlay &&
    state.photos[idx - 1].overlay.forceUpdate &&
    state.photos[idx - 1].overlay.forceUpdate();
  renderLayerList();
}

export function resetPhotoOffset(pid) {
  const p = getPhoto(pid);
  if (!p) return;
  p.offsetLat = 0;
  p.offsetLng = 0;
  if (p.overlay && p.overlay.forceUpdate) p.overlay.forceUpdate();
  renderLayerList();
}

// =====================================================
// GESER FOTO — drag marker untuk geser overlay foto
// =====================================================
export function toggleGeserMode(pid, btn) {
  if (state._geserPhotoId === pid) {
    // Matikan mode geser
    _stopGeserMode();
  } else {
    // Aktifkan mode geser untuk foto ini
    if (state._geserPhotoId) _stopGeserMode();
    _startGeserMode(pid);
  }
  renderLayerList();
}

function _startGeserMode(pid) {
  const p = getPhoto(pid);
  if (!p || !p.corners || !state.map) return;
  state._geserPhotoId = pid;

  // Hitung posisi center foto (termasuk offset yang sudah ada)
  const oLat = p.offsetLat || 0;

  const oLng = p.offsetLng || 0;
  const cLat = (p.corners.tl.lat + p.corners.tr.lat + p.corners.br.lat + p.corners.bl.lat) / 4 + oLat;
  const cLng = (p.corners.tl.lng + p.corners.tr.lng + p.corners.br.lng + p.corners.bl.lng) / 4 + oLng;
  // Buat drag marker
  const icon = L.divIcon({
    className: '',
    html: '<div style="width:34px;height:34px;border-radius:50%;background:rgba(240,165,0,.9);border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;font-size:18px;cursor:move;user-select:none">?</div>',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
  const marker = L.marker([cLat, cLng], {
    icon,
    draggable: true,
    zIndexOffset: 2000,
  });
  // Saat drag mulai — simpan offset awal
  marker.on('dragstart', (e) => {
    const pp = getPhoto(state._geserPhotoId);
    if (!pp) return;
    state._geserStartLatLng = e.target.getLatLng();
    state._geserStartOffset = {
      lat: pp.offsetLat || 0,
      lng: pp.offsetLng || 0,
    };
  });
  // Saat drag berlangsung — update offset real-time
  marker.on('drag', (e) => {
    const pp = getPhoto(state._geserPhotoId);
    if (!pp || !state._geserStartLatLng || !state._geserStartOffset) return;
    const ll = e.target.getLatLng();
    const dLat = ll.lat - state._geserStartLatLng.lat;
    const dLng = ll.lng - state._geserStartLatLng.lng;
    pp.offsetLat = state._geserStartOffset.lat + dLat;
    pp.offsetLng = state._geserStartOffset.lng + dLng;
    if (pp.overlay && pp.overlay.forceUpdate) pp.overlay.forceUpdate();
    // Update offset display
    const ofEl = document.getElementById(`offset_${state._geserPhotoId}`);
    if (ofEl) ofEl.textContent = `${pp.offsetLat.toFixed(6)} / ${pp.offsetLng.toFixed(6)}`;
  });
  // Saat drag selesai
  marker.on('dragend', () => {
    const pp = getPhoto(state._geserPhotoId);
    if (!pp) return;
    state._geserStartLatLng = null;
    state._geserStartOffset = null;
    // Refresh BK jika ada
    if (state._batasKebunIds.size > 0) _rebuildBkOwnerMap();
    setStatus(
      `Foto "${pp.name}" digeser: ?lat=${pp.offsetLat.toFixed(6)} ?lng=${pp.offsetLng.toFixed(6)}`,
      'green',
    );
  });
  marker.bindTooltip(`${p.name} — Drag untuk geser`, {
    permanent: false,
    direction: 'top',
    offset: [0, -20],
  });
  marker.addTo(state.map);
  state._geserMarkers[pid] = marker;
  state.map.getContainer().style.cursor = '';
  setStatus(`Mode Geser Foto aktif: "${p.name}" — Drag marker ? di peta`, 'amber');
}

export function _stopGeserMode() {
  if (state._geserPhotoId && state._geserMarkers[state._geserPhotoId]) {
    try {
      state.map.removeLayer(state._geserMarkers[state._geserPhotoId]);
    } catch {}
    delete state._geserMarkers[state._geserPhotoId];
  }
  state._geserPhotoId = null;
  state._geserStartLatLng = null;
  state._geserStartOffset = null;
  setStatus('Mode Geser selesai', 'green');
}

export function initMap(refPhoto) {
  const toGeo = buildAffine(refPhoto.gcps);
  const c = toGeo(refPhoto.w / 2, refPhoto.h / 2);
  state.map = L.map('mapPanel', {
    zoomControl: true,
  }).setView([c.lat, c.lng], 17);
  state.baseTile = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      attribution: 'Design By Erik Simarmata',
      maxZoom: 22,
      maxNativeZoom: 19,
    },
  ).addTo(state.map);
  // Pane khusus GCP marker — selalu di atas photo overlay
  state.map.createPane('gcpPane');
  state.map.getPane('gcpPane').style.zIndex = 650;
  state.map.getPane('gcpPane').style.pointerEvents = 'none';
  state.drawnItems = new L.FeatureGroup().addTo(state.map);
  state._treeLayer = L.featureGroup().addTo(state.map);
  const drawCtrl = new L.Control.Draw({
    position: 'topright',
    edit: {
      featureGroup: state.drawnItems,
      remove: true,
    },
    draw: {
      polygon: {
        showArea: true,
        shapeOptions: {
          color: '#5a9e35',
          weight: 2,
          fillOpacity: 0.14,
        },
      },
      polyline: {
        shapeOptions: {
          color: '#58a6ff',
          weight: 3,
        },
      },
      rectangle: {
        shapeOptions: {
          color: '#3fb950',
          weight: 2,
          fillOpacity: 0.12,
        },
      },
      circle: false,
      circlemarker: false,
      marker: {
        icon: L.divIcon({
          className: '',
          html: '<div style="width:10px;height:10px;background:#5a9e35;border:2px solid #000;border-radius:50%;margin-top:-4px;margin-left:-4px"></div>',
        }),
      },
    },
  });
  state.map.addControl(drawCtrl);
  state.map.on(L.Draw.Event.CREATED, (e) => {
    onDrawCreated(e);
    state._lastPolygonLayer = e.layer;
  });
  state.map.on(L.Draw.Event.EDITED, refreshMeasures);
  state.map.on(L.Draw.Event.DELETED, (e) => {
    e.layers.eachLayer((l) => {
      if (l._mid) state.measures = state.measures.filter((m) => m.id !== l._mid);
    });
    renderMeasures();
    updateStats();
  });
  // Blokir addTree saat Leaflet.Draw aktif menggambar/edit/hapus
  state.map.on(L.Draw.Event.DRAWSTART, () => {
    state._drawActive = true;
  });
  state.map.on(L.Draw.Event.DRAWSTOP, () => {
    state._drawActive = false;
  });
  state.map.on(L.Draw.Event.EDITSTART, () => {
    state._drawActive = true;
  });
  state.map.on(L.Draw.Event.EDITSTOP, () => {
    state._drawActive = false;
  });
  state.map.on(L.Draw.Event.DELETESTART, () => {
    state._drawActive = true;
  });
  state.map.on(L.Draw.Event.DELETESTOP, () => {
    state._drawActive = false;
  });
  state.map.on('mousemove', (e) => {
    document.getElementById('cursorCoord').textContent =
      `${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}`;
  });
  state.map.on('click', (e) => {
    if (state._treeMode !== 'add' || state._drawActive) return;
    addTree(e.latlng.lat, e.latlng.lng);
  });
}
