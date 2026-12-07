/**
 * Simpan & muat sesi .dmsession (chunked), pemulihan layer dan style blok.
 */
import { state } from '../core/state.js';
import { _restoreMeasureLayers, showToast, updateStep } from '../core/ui.js';
import { fmtArea, fmtLen } from '../export/export.js';
import { buildAffine } from '../georef/affine.js';
import { updateGcpCoverageBox } from '../georef/georef.js';
import { createRotatedOverlay } from '../georef/overlay.js';
import {
  _gpxGetSaveTrackLayers,
  _gpxGetSaveWaypoints,
  _gpxRestoreFromSessionData,
} from '../gpx/gpx-session.js';
import { renderLayerList } from '../map/layer-list.js';
import { _stopGeserMode } from '../map/map.js';
import {
  _applyBkColors,
  _rebuildBatasKebunPolygons,
  _updateBatasKebunInfoPanel,
} from '../measure/batas-kebun.js';
import { onDrawCreated, refreshMeasures, renderMeasures } from '../measure/measure.js';
import { _applyBlokStyleToLayer, _renderExportStylePanel, renderExportBlokList } from '../pdf/pdf-modal.js';
import { hideImagePanel, renderPhotoList, updateStats } from '../photos/photos.js';
import { addTree, addTreeMarker, renderTreeList, updateSensusStats } from '../sensus/trees.js';
import { _recover } from './restore-fix.js';

// =====================================================
// SIMPAN & PULIHKAN SESI
// =====================================================
export function saveSession() {
  if (state.photos.length === 0 && state.measures.length === 0 && state.trees.length === 0) {
    showToast('? Tidak ada data untuk disimpan');
    return;
  }
  const estimateMB = state.photos.reduce((s, p) => s + (p.src ? (p.src.length * 0.75) / 1024 / 1024 : 0), 0);

  // Tampilkan progress overlay
  const ovHtml = `<div id="_saveOv" style="position:fixed;inset:0;background:rgba(13,17,23,.92);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:999999;gap:14px"><div style="width:36px;height:36px;border:3px solid var(--bd);border-top-color:var(--saw);border-radius:50%;animation:spin .8s linear infinite"></div><div style="font-family:'Space Mono',monospace;font-size:12px;color:var(--saw2)" id="_saveTxt">Menyiapkan data...</div><div style="width:260px;height:5px;background:var(--bd);border-radius:4px;overflow:hidden"><div id="_saveBar" style="height:100%;width:0%;background:var(--saw);border-radius:4px;transition:width .3s"></div></div><div style="font-size:10px;color:var(--mu)" id="_saveSub">Estimasi: ${estimateMB.toFixed(0)} MB</div></div>`;
  document.body.insertAdjacentHTML('beforeend', ovHtml);
  function setProgress(pct, msg) {
    const bar = document.getElementById('_saveBar');
    const txt = document.getElementById('_saveTxt');
    if (bar) bar.style.width = `${Math.min(pct, 100)}%`;
    if (txt && msg) txt.textContent = msg;
  }
  function closeOv() {
    const ov = document.getElementById('_saveOv');
    if (ov) ov.remove();
  }

  // Async chunked save
  _doSaveSessionChunked(setProgress, closeOv, estimateMB);
}

async function _doSaveSessionChunked(setProgress, closeOv, estimateMB) {
  try {
    await _yieldToUI(30);
    setProgress(2, 'Menyiapkan metadata...');

    // -- 1. Bangun header JSON (tanpa foto) --
    const now = new Date();
    const dateStr =
      now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0');

    // Kumpulkan measures
    const measuresArr = state.measures.map((m) => {
      const obj = {
        id: m.id,
        type: m.type,
        label: m.label,
      };
      if (m.area !== undefined) obj.area = m.area;
      if (m.perim !== undefined) obj.perim = m.perim;
      if (m.coords) obj.coords = m.coords;
      if (m.len !== undefined) obj.len = m.len;
      if (m.lat !== undefined) obj.lat = m.lat;
      if (m.lng !== undefined) obj.lng = m.lng;
      if (m.treesInside) obj.treesInside = m.treesInside;
      if (m.density) obj.density = m.density;
      if (m.isBatasKebun) obj.isBatasKebun = true;
      if (m.outsideWarning) obj.outsideWarning = m.outsideWarning;
      return obj;
    });
    const treesArr = state.trees.map((t) => ({
      id: t.id,
      lat: t.lat,
      lng: t.lng,
      no: t.no,
      block: t.block,
      status: t.status,
      note: t.note,
    }));

    // Header object — tanpa photos (akan disisipkan manual)
    const header = {
      version: '2',
      savedAt: now.toISOString(),
      tool: 'DroneMap v3 Pro',
      measures: measuresArr,
      shapeId: state.shapeId,
      trees: treesArr,
      treeId: state.treeId,
      batasKebunIds: Array.from(state._batasKebunIds),
      bkOwnerMapExplicit: state._bkOwnerMapExplicit,
      bkColorMap: state._bkColorMap,
      labelOffsets: state._labelOffsets,
      exportBatasShow: state._exportBatasShow,
      exportLabelShow: state._exportLabelShow,
      areaUnit: state.areaUnit,
      lenUnit: state.lenUnit,
      gpxWptId: state._gpxWptId,
      gpxSymLegend: state._gpxSymLegend,
      gpxWaypoints: _gpxGetSaveWaypoints(),
      gpxTrackLayers: _gpxGetSaveTrackLayers(),
      blokStyles: JSON.parse(JSON.stringify(state._blokStyles)),
      measureLayerType: JSON.parse(JSON.stringify(state._measureLayerType)),
      legendSettings: JSON.parse(JSON.stringify(state._legendSettings)),
      manualAreaHa: JSON.parse(JSON.stringify(state._manualAreaHa)),
    };
    await _yieldToUI(20);
    setProgress(5, 'Encode metadata...');

    // Stringify header tanpa photos — kecil, aman
    const headerJson = JSON.stringify(header);

    // Kita akan bangun JSON final sebagai array of Blob parts:
    // { ...header_fields..., "photos": [ {...foto1...}, {...foto2...}, ... ] }
    // Caranya: potong headerJson di akhir (buang "}" penutup), sisipkan "photos":[...]

    // Hapus "}" penutup dari headerJson
    const headerOpen = headerJson.slice(0, -1); // buang "}"

    // -- 2. Bangun chunks array --
    let chunks = [];
    chunks.push(`${headerOpen},"photos":[`);
    await _yieldToUI(20);
    setProgress(8, `Encode foto (0/${state.photos.length})...`);

    // -- 3. Serialisasi tiap foto satu per satu --
    for (let i = 0; i < state.photos.length; i++) {
      const p = state.photos[i];

      // Yield sebelum setiap foto besar — beri kesempatan GC
      await _yieldToUI(i === 0 ? 30 : 60);
      const pct = 8 + Math.round((i / Math.max(state.photos.length, 1)) * 80);
      setProgress(pct, `Encode foto ${i + 1}/${state.photos.length}: ${p.name}`);

      // Bangun objek foto (tanpa src dulu)
      const obj = {
        id: p.id,
        name: p.name,
        w: p.w,
        h: p.h,
        gcps: p.gcps,
        georef: p.georef,
      };
      if (p.bounds) obj.bounds = p.bounds;
      if (p.corners) obj.corners = p.corners;
      if (p.visible === false) obj.visible = false;
      if (p.opacity !== 1) obj.opacity = p.opacity;
      if (p.feather) obj.feather = p.feather;
      if (p.blendMode && p.blendMode !== 'normal') obj.blendMode = p.blendMode;
      if (p.offsetLat) obj.offsetLat = p.offsetLat;
      if (p.offsetLng) obj.offsetLng = p.offsetLng;
      if (p.zOrder) obj.zOrder = p.zOrder;
      if (p.brightness && p.brightness !== 100) obj.brightness = p.brightness;
      if (p.contrast && p.contrast !== 100) obj.contrast = p.contrast;
      if (p.saturation && p.saturation !== 100) obj.saturation = p.saturation;
      if (p.colorNormApplied) obj.colorNormApplied = true;

      // Stringify bagian non-src
      const objJson = JSON.stringify(obj);
      if (p.src) {
        // Sisipkan src secara manual — hindari duplikasi di memori
        // objJson sudah punya "}" di akhir, buang lalu tambah ,"src":"..."
        const objOpen = objJson.slice(0, -1); // buang "}"
        // Tambah separator antar foto
        if (i > 0) chunks.push(',');
        chunks.push(`${objOpen},"src":`);
        // src sebagai JSON string — perlu di-quote manual (sudah berupa data:image/... string)
        // JSON.stringify string kecil (hanya quote + escape) tapi src bisa 30MB
        // ? push langsung sebagai JSON string literal
        chunks.push(JSON.stringify(p.src)); // ini mungkin masih berat untuk foto sangat besar
        chunks.push('}');
      } else {
        if (i > 0) chunks.push(',');
        chunks.push(objJson);
      }

      // Yield setelah encode foto besar agar GC bisa bekerja
      if (p.src && p.src.length > 5 * 1024 * 1024) {
        await _yieldToUI(80);
      }
    }
    chunks.push(']}'); // tutup array photos dan object root

    setProgress(90, 'Membuat file...');
    await _yieldToUI(40);

    // -- 4. Buat Blob dari chunks — TIDAK gabungkan jadi 1 string dulu --
    // Browser handle Blob([...chunks]) secara streaming internal
    let blob = new Blob(chunks, {
      type: 'application/json',
    });
    const sizeMB = (blob.size / 1024 / 1024).toFixed(1);

    // Bebaskan chunks dari memori sebelum download
    chunks = null;
    setProgress(95, `Download ${sizeMB} MB...`);
    await _yieldToUI(30);

    // -- 5. Download --
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DroneMap_Sesi_${dateStr}.dmsession`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      blob = null;
    }, 2000);
    setProgress(100, 'Selesai!');
    await _yieldToUI(300);
    closeOv();
    showToast(
      `? Sesi disimpan! (${sizeMB} MB)\n${parseFloat(sizeMB) > 80 ? '?? File besar: gunakan PC dengan RAM =4GB untuk muat ulang.' : 'Simpan file ini untuk lanjut kapanpun.'}`,
    );
  } catch (err) {
    closeOv();
    console.error('saveSession error:', err);
    showToast(`? Gagal menyimpan: ${err.message}`);
  }
}

function _doLoadSessionBase(data, statusEl) {
  // -- 1. Hapus semua state lama --
  state.photos.forEach((p) => {
    if (p.overlay && state.map)
      try {
        state.map.removeLayer(p.overlay);
      } catch {}
    if (p.gcpLayer && state.map)
      try {
        state.map.removeLayer(p.gcpLayer);
      } catch {}
  });
  if (state._geserPhotoId) _stopGeserMode();
  Object.keys(state._geserMarkers).forEach((id) => {
    if (state._geserMarkers[id] && state.map)
      try {
        state.map.removeLayer(state._geserMarkers[id]);
      } catch {}
  });
  state._geserMarkers = {};
  if (state._treeLayer) state._treeLayer.clearLayers();
  Object.keys(state._labelDragMarkers).forEach((id) => {
    if (state._labelDragMarkers[id] && state.map)
      try {
        state.map.removeLayer(state._labelDragMarkers[id]);
      } catch {}
  });
  state._labelDragMarkers = {};

  // -- 2. Restore state variables --
  state.photos = data.photos.map((p) =>
    Object.assign({}, p, {
      overlay: null,
      gcpLayer: null,
    }),
  );
  state.measures = data.measures || [];
  state.shapeId = data.shapeId || 0;
  state.trees = (data.trees || []).map((t) =>
    Object.assign({}, t, {
      marker: null,
    }),
  );
  state.treeId = data.treeId || 0;
  state._batasKebunIds = new Set(data.batasKebunIds || []);
  state._bkOwnerMapExplicit = data.bkOwnerMapExplicit || {};
  state._bkColorMap = data.bkColorMap || {};
  state._labelOffsets = data.labelOffsets || {};
  state._exportBatasShow = data.exportBatasShow || {};
  state._exportLabelShow = data.exportLabelShow || {};
  state._bkOwnerMap = {};
  state._batasKebunPolygons = [];
  state.areaUnit = data.areaUnit || 'auto';
  state.lenUnit = data.lenUnit || 'auto';

  // -- 3. Init map --
  const georefPhotos = state.photos.filter((p) => p.georef && p.gcps && p.gcps.length >= 3);
  if (georefPhotos.length > 0) {
    if (!state.map) {
      const refP = georefPhotos[0];
      const toGeo0 = buildAffine(refP.gcps);
      const c0 = toGeo0(refP.w / 2, refP.h / 2);
      state.map = L.map('mapPanel', {
        zoomControl: true,
      }).setView([c0.lat, c0.lng], 17);
      state.baseTile = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Design By Erik Simarmata',
          maxZoom: 22,
          maxNativeZoom: 19,
        },
      ).addTo(state.map);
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
    } else {
      if (state.drawnItems) state.drawnItems.clearLayers();
    }

    // -- 4. Recreate photo overlays + BUILD CANVAS --
    // KRITIS: panggil _buildOfc() setelah addTo() agar canvas dibangun
    // Tidak perlu await karena _buildOfc resolve sendiri lalu panggil _update()
    georefPhotos.forEach((photo) => {
      const toGeo = buildAffine(photo.gcps);
      photo.overlay = createRotatedOverlay(photo, toGeo);
      if (photo.visible !== false && state.map) {
        photo.overlay.addTo(state.map);
        photo.overlay._buildOfc(); // ? WAJIB: build canvas setelah addTo
      }
      photo.gcpLayer = L.featureGroup();
      photo.gcps.forEach((g, i) => {
        L.circleMarker([g.lat, g.lng], {
          radius: 7,
          fillColor: '#f0a500',
          color: '#000',
          weight: 2,
          fillOpacity: 1,
          pane: 'gcpPane',
        })
          .addTo(photo.gcpLayer)
          .bindPopup(`<b>${photo.name}</b><br>GCP ${i + 1}`);
      });
      const togGCP = document.getElementById('togGCP');
      if (togGCP && togGCP.checked && state.map) photo.gcpLayer.addTo(state.map);
    });

    // -- 5. Recreate draw layers --
    state.measures.forEach((m) => {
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
        layer.bindPopup(`<b>${m.label}</b><br>Luas: ${fmtArea(m.area)}<br>Keliling: ${fmtLen(m.perim)}`);
      } else if (m.type === 'line' && m.coords && m.coords.length >= 2) {
        const lls2 = m.coords.map((c) => [c[1], c[0]]);
        layer = L.polyline(lls2, {
          color: '#58a6ff',
          weight: 3,
        });
        layer.bindPopup(`<b>${m.label}</b><br>Panjang: ${fmtLen(m.len)}`);
      } else if (m.type === 'marker' && m.lat !== undefined) {
        layer = L.marker([m.lat, m.lng], {
          icon: L.divIcon({
            className: '',
            html: '<div style="width:10px;height:10px;background:#5a9e35;border:2px solid #000;border-radius:50%;margin-top:-4px;margin-left:-4px"></div>',
          }),
        });
        layer.bindPopup(`<b>${m.label}</b><br>${m.lat.toFixed(6)}, ${m.lng.toFixed(6)}`);
      }
      if (layer) {
        layer._mid = m.id;
        if (state.drawnItems) state.drawnItems.addLayer(layer);
      }
    });

    // -- 6. fitBounds --
    // Aman karena _buildOfc() sudah dipanggil di atas (async build berjalan)
    // fitBounds ? _update() ? _ofc mungkin belum ada ? skip render (ok, akan render setelah _buildOfc selesai)
    const allBounds = georefPhotos.filter((p) => p.bounds).map((p) => p.bounds);
    if (allBounds.length > 0 && state.map) {
      const aLats = [];
      const aLngs = [];
      allBounds.forEach((b) => {
        aLats.push(b[0][0], b[1][0]);
        aLngs.push(b[0][1], b[1][1]);
      });
      state.map.fitBounds(
        [
          [Math.min.apply(null, aLats), Math.min.apply(null, aLngs)],
          [Math.max.apply(null, aLats), Math.max.apply(null, aLngs)],
        ],
        {
          padding: [20, 20],
        },
      );
    }

    // -- 7. Tree markers --
    if (state._treeLayer) state._treeLayer.clearLayers();
    state.trees.forEach((t) => {
      addTreeMarker(t);
    });

    // -- 8. Rebuild BK state --
    _rebuildBatasKebunPolygons();
    _updateBatasKebunInfoPanel();
    updateGcpCoverageBox();
    hideImagePanel();
    updateStep(3);
  }

  // -- 9. Update UI --
  renderPhotoList();
  renderLayerList();
  renderMeasures();
  renderTreeList();
  updateStats();
  updateSensusStats();
  renderExportBlokList();
  document.getElementById('hdrPhotoCount').textContent = `${state.photos.length} foto`;
  document.getElementById('hdrTreeCount').textContent = `?? ${state.trees.length} pokok`;
  if (georefPhotos.length > 0) {
    document.getElementById('hdrRotTag').style.display = '';
    document.getElementById('hdrRotTag').textContent = `? ${georefPhotos.length} foto georef`;
  }
  document.querySelectorAll('.stab').forEach((t) => {
    t.classList.remove('active');
  });
  document.querySelectorAll('.tabpane').forEach((p) => {
    p.classList.remove('active');
  });
  document.querySelectorAll('.stab')[4].classList.add('active');
  document.getElementById('tab-measure').classList.add('active');
  if (statusEl) {
    statusEl.style.display = '';
    statusEl.style.background = 'rgba(63,185,80,.08)';
    statusEl.style.color = 'var(--ok)';
    statusEl.style.border = '1px solid rgba(63,185,80,.25)';
    statusEl.innerHTML = `? Sesi dipulihkan!<br>${georefPhotos.length} foto georef · ${state.measures.length} pengukuran · ${state.trees.length} pokok sawit`;
  }
  showToast(
    `? Sesi berhasil dipulihkan!\n${georefPhotos.length} foto, ${state.measures.length} pengukuran, ${state.trees.length} pokok`,
  );
}

// -----------------------------------------------------
// VERSI LENGKAP _doLoadSessionSequential yang sudah include semua fix
// (copy-paste ganti seluruh fungsi lama)
// -----------------------------------------------------
async function _doLoadSessionSequentialBase(data, statusEl, barEl, msgEl) {
  function setBar(pct, msg) {
    if (barEl) barEl.style.width = `${pct}%`;
    if (msgEl) msgEl.textContent = msg || '';
  }
  try {
    // -- Bersihkan state lama --
    state.photos.forEach((p) => {
      if (p.overlay && state.map)
        try {
          state.map.removeLayer(p.overlay);
        } catch {}
      if (p.gcpLayer && state.map)
        try {
          state.map.removeLayer(p.gcpLayer);
        } catch {}
    });
    if (state._geserPhotoId) _stopGeserMode();
    Object.keys(state._geserMarkers).forEach((id) => {
      if (state._geserMarkers[id] && state.map)
        try {
          state.map.removeLayer(state._geserMarkers[id]);
        } catch {}
    });
    state._geserMarkers = {};
    if (state._treeLayer) state._treeLayer.clearLayers();
    Object.keys(state._labelDragMarkers).forEach((id) => {
      if (state._labelDragMarkers[id] && state.map)
        try {
          state.map.removeLayer(state._labelDragMarkers[id]);
        } catch {}
    });
    state._labelDragMarkers = {};
    setBar(50, 'Restore variabel...');
    await _yieldToUI(30);
    let photoDataArray = data.photos;
    data.photos = null;
    state.measures = data.measures || [];
    state.shapeId = data.shapeId || 0;
    state.trees = (data.trees || []).map((t) =>
      Object.assign({}, t, {
        marker: null,
      }),
    );
    state.treeId = data.treeId || 0;
    state._batasKebunIds = new Set(data.batasKebunIds || []);
    state._bkOwnerMapExplicit = data.bkOwnerMapExplicit || {};
    state._bkColorMap = data.bkColorMap || {};
    state._labelOffsets = data.labelOffsets || {};
    state._exportBatasShow = data.exportBatasShow || {};
    state._exportLabelShow = data.exportLabelShow || {};
    state._bkOwnerMap = {};
    state._batasKebunPolygons = [];
    state.areaUnit = data.areaUnit || 'auto';
    state.lenUnit = data.lenUnit || 'auto';
    data = null;
    setBar(53, 'Rebuild foto array...');
    await _yieldToUI(30);
    state.photos = photoDataArray.map((p) => ({
      id: p.id,
      name: p.name,
      src: null,
      _srcPending: p.src,
      w: p.w || 0,
      h: p.h || 0,
      gcps: p.gcps || [],
      georef: p.georef || false,
      bounds: p.bounds || null,
      corners: p.corners || null,
      overlay: null,
      gcpLayer: null,
      visible: p.visible !== false,
      opacity: p.opacity !== undefined ? p.opacity : 1,
      feather: p.feather || 0,
      blendMode: p.blendMode || 'normal',
      offsetLat: p.offsetLat || 0,
      offsetLng: p.offsetLng || 0,
      zOrder: p.zOrder || 0,
      brightness: p.brightness || 100,
      contrast: p.contrast || 100,
      saturation: p.saturation || 100,
      colorNormApplied: p.colorNormApplied || false,
    }));
    photoDataArray = null;
    setBar(56, 'Init peta...');
    await _yieldToUI(30);
    const georefPhotos = state.photos.filter((p) => p.georef && p.gcps && p.gcps.length >= 3);
    if (georefPhotos.length > 0) {
      if (!state.map) {
        _initMapFromPhoto(georefPhotos[0]);
        await _yieldToUI(80);
      } else {
        if (state.drawnItems) state.drawnItems.clearLayers();
      }
    }
    setBar(60, 'Restore polygon...');
    await _yieldToUI(20);
    _restoreMeasureLayers();

    // -- Load foto SATU PER SATU + await canvas --
    const total = state.photos.length;
    for (let i = 0; i < state.photos.length; i++) {
      const photo = state.photos[i];
      const pct = 60 + Math.round((i / Math.max(total, 1)) * 28);
      setBar(pct, `Foto ${i + 1}/${total}: ${photo.name}`);
      await _yieldToUI(16);
      if (!photo._srcPending) continue;
      photo.src = photo._srcPending;
      photo._srcPending = null;
      if (!photo.georef || photo.gcps.length < 3) continue;
      try {
        if (!photo.w || !photo.h) {
          await new Promise((resolve) => {
            const imgTmp = new Image();
            imgTmp.onload = () => {
              photo.w = imgTmp.naturalWidth;
              photo.h = imgTmp.naturalHeight;
              resolve();
            };
            imgTmp.onerror = resolve;
            imgTmp.src = photo.src;
          });
        }
        const toGeo = buildAffine(photo.gcps);
        photo.overlay = createRotatedOverlay(photo, toGeo);
        if (photo.visible && state.map) {
          photo.overlay.addTo(state.map);
          await photo.overlay._buildOfc(); // ? SATU PER SATU
          await _yieldToUI(50); // ? GC time
        }
        photo.gcpLayer = L.featureGroup();
        photo.gcps.forEach((g, gi) => {
          L.circleMarker([g.lat, g.lng], {
            radius: 7,
            fillColor: '#f0a500',
            color: '#000',
            weight: 2,
            fillOpacity: 1,
            pane: 'gcpPane',
          })
            .addTo(photo.gcpLayer)
            .bindPopup(`<b>${photo.name}</b><br>GCP ${gi + 1}`);
        });
        const togGCP = document.getElementById('togGCP');
        if (togGCP && togGCP.checked && state.map) photo.gcpLayer.addTo(state.map);
      } catch (photoErr) {
        console.warn(`Gagal load foto "${photo.name}":`, photoErr);
      }
      await _yieldToUI(20);
    }

    // -- Tree markers --
    setBar(89, 'Restore pokok sawit...');
    await _yieldToUI(20);
    if (state._treeLayer) state._treeLayer.clearLayers();
    state.trees.forEach((t) => {
      addTreeMarker(t);
    });

    // -- fitBounds — AMAN: semua _ofc sudah ada --
    setBar(91, 'Fit bounds peta...');
    await _yieldToUI(20);
    const allBounds = state.photos.filter((p) => p.georef && p.bounds).map((p) => p.bounds);
    if (allBounds.length > 0 && state.map) {
      const aLats = [];
      const aLngs = [];
      allBounds.forEach((b) => {
        aLats.push(b[0][0], b[1][0]);
        aLngs.push(b[0][1], b[1][1]);
      });
      state.map.fitBounds(
        [
          [Math.min.apply(null, aLats), Math.min.apply(null, aLngs)],
          [Math.max.apply(null, aLats), Math.max.apply(null, aLngs)],
        ],
        {
          padding: [20, 20],
        },
      );
    }

    // -- Rebuild BK state --
    setBar(93, 'Finalisasi...');
    await _yieldToUI(20);
    _rebuildBatasKebunPolygons();
    _updateBatasKebunInfoPanel();
    updateGcpCoverageBox();
    hideImagePanel();
    updateStep(3);

    // -- Update UI — LAZY untuk bagian berat --
    setBar(95, 'Update tampilan...');
    await _yieldToUI(20);
    const georefDone = state.photos.filter((p) => p.georef).length;

    // Render ringan dulu
    renderMeasures();
    renderTreeList();
    updateStats();
    updateSensusStats();
    renderExportBlokList();
    await _yieldToUI(30);
    renderPhotoList(); // lazy thumbnails — aman

    await _yieldToUI(30);
    renderLayerList(); // lazy thumbnails — aman

    document.getElementById('hdrPhotoCount').textContent = `${state.photos.length} foto`;
    document.getElementById('hdrTreeCount').textContent = `?? ${state.trees.length} pokok`;
    if (georefDone > 0) {
      document.getElementById('hdrRotTag').style.display = '';
      document.getElementById('hdrRotTag').textContent = `? ${georefDone} foto georef`;
    }
    document.querySelectorAll('.stab').forEach((t) => {
      t.classList.remove('active');
    });
    document.querySelectorAll('.tabpane').forEach((p) => {
      p.classList.remove('active');
    });
    document.querySelectorAll('.stab')[4].classList.add('active');
    document.getElementById('tab-measure').classList.add('active');
    setBar(100, 'Selesai!');
    if (statusEl) {
      statusEl.style.background = 'rgba(63,185,80,.08)';
      statusEl.style.color = 'var(--ok)';
      statusEl.style.border = '1px solid rgba(63,185,80,.25)';
      statusEl.innerHTML = `? Sesi dipulihkan!<br>${georefDone} foto georef · ${state.measures.length} pengukuran · ${state.trees.length} pokok sawit`;
    }
    showToast(
      `? Sesi berhasil dipulihkan!\n${georefDone} foto, ${state.measures.length} pengukuran, ${state.trees.length} pokok`,
    );
  } catch (err) {
    console.error('Load session error:', err);
    if (statusEl) {
      statusEl.style.background = 'rgba(248,81,73,.08)';
      statusEl.style.color = 'var(--er)';
      statusEl.style.border = '1px solid rgba(248,81,73,.3)';
      statusEl.innerHTML = `? Gagal: ${err.message}<br><span style="font-size:8px;color:var(--mu)">Coba tutup tab lain &amp; reload</span>`;
    }
  }
}

function _yieldToUI(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms || 16);
  });
}

function _initMapFromPhoto(refPhoto) {
  const toGeo0 = buildAffine(refPhoto.gcps);
  const c0 = toGeo0(refPhoto.w / 2, refPhoto.h / 2);
  state.map = L.map('mapPanel', {
    zoomControl: true,
  }).setView([c0.lat, c0.lng], 17);
  state.baseTile = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      attribution: 'Design By Erik Simarmata',
      maxZoom: 22,
      maxNativeZoom: 19,
    },
  ).addTo(state.map);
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

// 3b. Helper: restore style state dari data sesi
// ? SELALU reset (cegah style sesi lama bocor ke sesi baru)
function _restoreStyleState(data) {
  if (!data) return;
  state._blokStyles = data.blokStyles || {};
  state._measureLayerType = data.measureLayerType || {};
  state._legendSettings = data.legendSettings || {};
  state._manualAreaHa = data.manualAreaHa || {};
}

// 3c. Re-apply blokStyles ke layer Leaflet setelah session load
// Layer sudah dibuat oleh _restoreMeasureLayers dengan warna default.
// Fungsi ini menerapkan style kustom dari _blokStyles (hasil restore).
function _reapplyLayerStyles() {
  if (!state.drawnItems) return;

  // Step 1: terapkan BK colors (otomatis dari _bkColorMap) + default hijau non-BK
  _applyBkColors();

  // Step 2: terapkan custom blokStyles (HANYA untuk layer yang punya style kustom)
  // Skip BK (sudah ditangani _applyBkColors kecuali user set kustom)
  {
    Object.keys(state._blokStyles).forEach((sid) => {
      const id = parseInt(sid);
      if (!isNaN(id)) _applyBlokStyleToLayer(id);
    });
  }

  // Update sidebar (tampilkan style yang baru di-restore)
  renderMeasures();
  _renderExportStylePanel();
  console.log('[Fix3] ? Layer styles berhasil di-restore dari .dmsession');
}

// @module session/session
/** Muat sesi (jalur kecil). Menyimpan snapshot GPX dulu karena data dimodifikasi oleh loader inti. */
function _doLoadSession(data, statusEl) {
  const gpxSnap = snapshotGpxSession(data);
  _restoreStyleState(data); // harus sebelum render ukuran
  _doLoadSessionBase(data, statusEl);
  scheduleSessionRestoreFollowUps(gpxSnap);
}

/** Muat sesi (jalur besar, berurutan). */
async function _doLoadSessionSequential(data, statusEl, barEl, msgEl) {
  const gpxSnap = snapshotGpxSession(data);
  _restoreStyleState(data);
  await _doLoadSessionSequentialBase(data, statusEl, barEl, msgEl);
  scheduleSessionRestoreFollowUps(gpxSnap);
}

/** Ambil field GPX dari data sesi sebelum loader inti mengosongkannya. */
function snapshotGpxSession(data) {
  return {
    gpxWaypoints: data.gpxWaypoints,
    gpxTrackLayers: data.gpxTrackLayers,
    gpxWptId: data.gpxWptId,
    gpxSymLegend: data.gpxSymLegend,
  };
}

/** Pemulihan bertahap setelah layer Leaflet selesai dibuat (urutan waktu penting). */
function scheduleSessionRestoreFollowUps(gpxSnap) {
  setTimeout(() => _gpxRestoreFromSessionData(gpxSnap), 450);
  setTimeout(_reapplyLayerStyles, 750);
  setTimeout(_recover, 800);
}

/** Inisialisasi modul session/session: listener dan suntikan UI. */
export function initSession() {
  // File input listener untuk load sesi
  document.getElementById('sessionFileInput').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const statusEl = document.getElementById('sessionLoadStatus');
    statusEl.style.display = '';
    statusEl.style.background = 'rgba(88,166,255,.08)';
    statusEl.style.color = 'var(--in)';
    statusEl.style.border = '1px solid rgba(88,166,255,.25)';
    const sizeMB = (f.size / 1024 / 1024).toFixed(1);
    statusEl.innerHTML = `? Membaca file sesi (${sizeMB} MB)...<br><div style="width:100%;height:4px;background:var(--bd);border-radius:2px;margin-top:5px"><div id="sessLoadBar" style="height:100%;width:0%;background:var(--in);border-radius:2px;transition:width .3s"></div></div><div id="sessLoadMsg" style="font-size:8px;color:var(--mu);margin-top:3px">Parsing JSON...</div>`;

    // Baca file sebagai ArrayBuffer untuk file besar — lebih efisien dari readAsText
    // lalu decode manual agar garbage collector bisa bekerja lebih baik
    const reader = new FileReader();
    reader.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const pct = Math.round((ev.loaded / ev.total) * 40); // 0-40% = baca file
        const bar = document.getElementById('sessLoadBar');
        if (bar) bar.style.width = `${pct}%`;
      }
    };
    reader.onload = (ev) => {
      const bar = document.getElementById('sessLoadBar');
      const msg = document.getElementById('sessLoadMsg');
      if (bar) bar.style.width = '45%';
      if (msg) msg.textContent = 'Parsing data...';

      // Gunakan setTimeout agar UI bisa update dulu sebelum JSON.parse berat
      setTimeout(() => {
        try {
          const data = JSON.parse(ev.target.result);
          if (!data.version || !data.photos) {
            statusEl.innerHTML = '? Format file tidak valid.';
            statusEl.style.background = 'rgba(248,81,73,.08)';
            statusEl.style.color = 'var(--er)';
            statusEl.style.border = '1px solid rgba(248,81,73,.3)';
            return;
          }
          if (bar) bar.style.width = '50%';
          if (msg) msg.textContent = 'Memuat data sesi...';

          // Cek estimasi memori yang dibutuhkan
          const photoCount = data.photos ? data.photos.length : 0;
          const georefCount = data.photos ? data.photos.filter((p) => p.georef).length : 0;
          const estimatedMB = f.size / 1024 / 1024;

          // Untuk file > 80MB, gunakan sequential loader
          if (estimatedMB > 80 || photoCount > 5) {
            _doLoadSessionSequential(data, statusEl, bar, msg);
          } else {
            _doLoadSession(data, statusEl);
          }
        } catch (err) {
          statusEl.innerHTML = `? Error parsing: ${err.message}<br><span style="font-size:8px;color:var(--mu)">File mungkin rusak atau bukan format .dmsession</span>`;
          statusEl.style.background = 'rgba(248,81,73,.08)';
          statusEl.style.color = 'var(--er)';
          statusEl.style.border = '1px solid rgba(248,81,73,.3)';
        }
      }, 50);
    };
    reader.onerror = () => {
      statusEl.innerHTML = '? Gagal membaca file.';
    };
    reader.readAsText(f, 'utf-8');
    e.target.value = '';
  });
}
