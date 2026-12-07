/**
 * Tab Import: pokok sawit dan polygon dari CSV/GeoJSON, serta pintu masuk upload foto & sesi.
 */
import { state } from '../core/state.js';
import { setStatus, showToast } from '../core/ui.js';
import { fmtArea, fmtLen } from '../export/export.js';
import { updateGcpCoverageBox } from '../georef/georef.js';
import { _rebuildBatasKebunPolygons, _updateBatasKebunInfoPanel } from '../measure/batas-kebun.js';
import { onDrawCreated, refreshMeasures, renderMeasures } from '../measure/measure.js';
import { hideImagePanel, updateStats } from '../photos/photos.js';
import { addTree, addTreeMarker, renderTreeList, updateSensusStats } from './trees.js';
import { switchTab } from '../ui/tabs.js';

// ----------------------------------------------------------------
// PATCH 2c — IMPORT POLYGON / POLYLINE PENGUKURAN DARI GEOJSON
// Mendukung Polygon dan LineString. Diimpor ke tab Ukur (drawnItems).
// ----------------------------------------------------------------
function importMeasuresFromGeoJSON(file) {
  if (!file) return;
  if (!state.map || !state.drawnItems || typeof turf === 'undefined') {
    showToast('? Peta belum siap.\nLakukan georeference foto dahulu, lalu coba lagi.');
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    let added = 0;
    try {
      const gj = JSON.parse(ev.target.result);
      const features = gj.features || (gj.type === 'Feature' ? [gj] : []);
      features.forEach((f) => {
        if (!f.geometry) return;
        const type = f.geometry.type;
        const props = f.properties || {};
        // Skip entri non-pengukuran dari export DroneMap
        if (props.feature_type === 'gcp' || props.feature_type === 'palm_tree') return;
        state.shapeId++;
        const id = state.shapeId;
        let layer = null;
        let m = null;
        if (type === 'Polygon' && f.geometry.coordinates && f.geometry.coordinates[0]) {
          const lls = f.geometry.coordinates[0].map((c) => [c[1], c[0]]);
          const isBK = props.feature_type === 'batas_kebun';
          const col = isBK ? '#e74c3c' : '#5a9e35';
          layer = L.polygon(lls, {
            color: col,
            fillColor: col,
            weight: 2,
            fillOpacity: 0.14,
          });
          let area = 0;
          let perim = 0;
          try {
            area = turf.area(f);
            perim = turf.length(turf.polygonToLine(f), {
              units: 'meters',
            });
          } catch {}
          const gjCoords = f.geometry.coordinates[0].slice(0, -1);
          m = {
            id,
            type: 'polygon',
            area,
            perim,
            coords: gjCoords,
            label: props.label || props.name || props.LABEL || `Import #${id}`,
            treesInside: 0,
            density: '-',
            isBatasKebun: isBK,
          };
          layer.bindPopup(`<b>${m.label}</b><br>Luas: ${fmtArea(area)}<br>Keliling: ${fmtLen(perim)}`);
          if (isBK) {
            state._batasKebunIds.add(id);
            m.isBatasKebun = true;
          }
        } else if (type === 'LineString' && f.geometry.coordinates) {
          const lls2 = f.geometry.coordinates.map((c) => [c[1], c[0]]);
          layer = L.polyline(lls2, {
            color: '#58a6ff',
            weight: 3,
          });
          let len = 0;
          try {
            len = turf.length(f, {
              units: 'meters',
            });
          } catch {}
          m = {
            id,
            type: 'line',
            len,
            coords: f.geometry.coordinates,
            label: props.label || props.name || `Line #${id}`,
          };
          layer.bindPopup(`<b>${m.label}</b><br>Panjang: ${fmtLen(len)}`);
        }
        if (layer && m) {
          layer._mid = id;
          state.drawnItems.addLayer(layer);
          state._measureLayerType[id] = m.type === 'polygon' ? 'blok' : 'jalan';
          state.measures.push(m);
          added++;
        }
      });

      // Rebuild Batas Kebun jika ada polygon batas yang diimport
      if (state._batasKebunIds.size > 0) {
        _rebuildBatasKebunPolygons();
        _updateBatasKebunInfoPanel();
      }
      renderMeasures();
      updateStats();
      updateGcpCoverageBox();
      showToast(`? Import GeoJSON Pengukuran\n?? ${added} layer ditambahkan ke peta`);
    } catch (e) {
      showToast(`? Gagal parse GeoJSON:\n${e.message}`);
    }
  };
  reader.readAsText(file, 'utf-8');
}

// ----------------------------------------------------------------
// PATCH 3 — INJECT UI: Tab baru "?? Import" + seksi import di Sensus
// ----------------------------------------------------------------
function _injectImportUI() {
  // -- 3a. Tambah seksi Import di Sensus tab --------------------
  const sensusSbody = document.querySelector('#tab-sensus .sbody');
  if (sensusSbody && !document.getElementById('_sensusImportSec')) {
    const importSec = document.createElement('div');
    importSec.className = 's-sec';
    importSec.id = '_sensusImportSec';
    importSec.innerHTML =
      '<div class="s-ttl" style="color:var(--in)">?? Import Data Pokok</div>' +
      '<div class="ibox" style="margin-bottom:8px">' +
      'Import koordinat pokok sawit dari file CSV atau GeoJSON yang sudah ada sebelumnya.' +
      '</div>' +
      '<div class="btn-row">' +
      '<button class="btn btn-sc" style="flex:1;border-color:var(--in);color:var(--in)"' +
      ' onclick="document.getElementById(\'_sTreeCSV\').click()">?? CSV Sensus</button>' +
      '<button class="btn btn-sc" style="flex:1;border-color:var(--pu);color:var(--pu)"' +
      ' onclick="document.getElementById(\'_sTreeGJ\').click()">?? GeoJSON Sensus</button>' +
      '</div>' +
      '<input type="file" id="_sTreeCSV" accept=".csv,.txt" style="display:none">' +
      '<input type="file" id="_sTreeGJ" accept=".geojson,.json" style="display:none">' +
      "<div style=\"font-size:8px;color:var(--mu);font-family:'Space Mono',monospace;margin-top:5px;" +
      'padding:5px 7px;background:var(--s2);border-radius:4px;line-height:1.8">' +
      '<b style="color:var(--in)">CSV:</b> no_pokok, blok, status, catatan, <b>latitude</b>, <b>longitude</b><br>' +
      '<b style="color:var(--pu)">GeoJSON:</b> FeatureCollection · Point · properties.status = normal/sakit/mati/kosong' +
      '</div>';

    // Sisipkan sebelum seksi "Daftar Pokok" (seksi terakhir di sbody)
    const allSecs = sensusSbody.querySelectorAll(':scope > .s-sec');
    const lastSec = allSecs[allSecs.length - 1];
    if (lastSec) sensusSbody.insertBefore(importSec, lastSec);
    else sensusSbody.appendChild(importSec);
    document.getElementById('_sTreeCSV').addEventListener('change', (e) => {
      if (e.target.files[0]) {
        importTreesFromCSV(e.target.files[0]);
        e.target.value = '';
      }
    });
    document.getElementById('_sTreeGJ').addEventListener('change', (e) => {
      if (e.target.files[0]) {
        importTreesFromGeoJSON(e.target.files[0]);
        e.target.value = '';
      }
    });
  }

  // -- 3b. Tambah tab button dan tab pane "Import" ---------------
  if (document.getElementById('tab-import')) return; // sudah ada, skip

  const stabs = document.querySelector('.stabs');
  const sidebar = document.querySelector('.sidebar');
  if (!stabs || !sidebar) return;

  // Tab button
  const tabBtn = document.createElement('div');
  tabBtn.className = 'stab';
  tabBtn.innerHTML = '?? Import';
  tabBtn.onclick = function () {
    switchTab('import', this);
  };
  stabs.appendChild(tabBtn);

  // Tab pane — pintu masuk tunggal untuk semua import
  const pane = document.createElement('div');
  pane.className = 'tabpane';
  pane.id = 'tab-import';
  pane.innerHTML = [
    '<div class="sbody">' /* -- Foto Drone -- */,
    '<div class="s-sec">',
    '<div class="s-ttl">?? Foto Drone (untuk GCP)</div>',
    '<div class="ibox" style="margin-bottom:8px">',
    'Upload foto drone UAV untuk proses georeferencing dan pembuatan mosaic peta aerial.',
    '</div>',
    '<button class="btn btn-pr btn-full"',
    ' onclick="document.getElementById(\'fileInputMulti\').click()">',
    '+ Upload Foto Drone (.jpg / .png / .webp)',
    '</button>',
    '<div id="_impPhotoStat"',
    ' style="margin-top:6px;font-size:9px;font-family:\'Space Mono\',monospace;color:var(--mu)">',
    '0 foto termuat · 0 georef',
    '</div>',
    '</div>' /* -- Sesi -- */,
    '<div class="s-sec" style="background:rgba(88,166,255,.04);border-top:2px solid rgba(88,166,255,.3)">',
    '<div class="s-ttl" style="color:var(--in)">?? Sesi Kerja (.dmsession)</div>',
    '<div class="ibox" style="margin-bottom:9px;border-left-color:var(--in)">',
    'Pulihkan sesi sebelumnya: foto georef, GCP, polygon ukur, sensus pokok sawit.',
    '</div>',
    '<button class="btn btn-full"',
    ' onclick="document.getElementById(\'sessionFileInput\').click()"',
    ' style="border:1px solid var(--in);color:var(--in);background:rgba(88,166,255,.1);margin-bottom:6px">',
    '?? Muat Sesi dari File .dmsession',
    '</button>',
    '<button class="btn btn-full" onclick="saveSession()"',
    ' style="background:linear-gradient(135deg,#1565C0,#1976D2);color:#fff;border:none">',
    '?? Simpan Sesi Sekarang',
    '</button>',
    '<div id="_impSessStatus"',
    " style=\"display:none;margin-top:7px;font-size:9px;font-family:'Space Mono',monospace;",
    'padding:5px 8px;border-radius:4px;line-height:1.8">',
    '</div>',
    '<div style="font-size:9px;color:var(--mu);margin-top:5px;font-family:\'Space Mono\',monospace;line-height:1.6">',
    '? File .dmsession berisi foto (base64). Ukuran file = total ukuran foto.',
    '</div>',
    '</div>' /* -- GCP CSV -- */,
    '<div class="s-sec">',
    '<div class="s-ttl" style="color:var(--ac)">?? GCP Titik Kontrol (CSV)</div>',
    '<div class="ibox" style="margin-bottom:8px">',
    'Import titik GCP untuk foto yang sedang aktif.<br>',
    '<b>Format CSV:</b> px, py, latitude, longitude',
    '</div>',
    '<button class="btn btn-full"',
    ' onclick="document.getElementById(\'csvInput\').click()"',
    ' style="border:1px solid var(--ac);color:var(--ac);background:rgba(240,165,0,.1)">',
    '?? Import CSV GCP (untuk Foto Aktif)',
    '</button>',
    '</div>' /* -- Sensus Pokok -- */,
    '<div class="s-sec">',
    '<div class="s-ttl" style="color:var(--saw2)">?? Data Sensus Pokok Sawit</div>',
    '<div class="ibox" style="margin-bottom:8px">',
    'Import koordinat pokok sawit yang sudah ada sebelumnya.',
    '</div>',
    '<button class="btn btn-saw btn-full"',
    ' onclick="document.getElementById(\'_iTreeCSV\').click()"',
    ' style="margin-bottom:5px">',
    '?? Import CSV Sensus Pokok',
    '</button>',
    '<input type="file" id="_iTreeCSV" accept=".csv,.txt" style="display:none">',
    '<button class="btn btn-sc btn-full"',
    ' onclick="document.getElementById(\'_iTreeGJ\').click()"',
    ' style="border-color:var(--pu);color:var(--pu);margin-bottom:5px">',
    '?? Import GeoJSON Sensus Pokok',
    '</button>',
    '<input type="file" id="_iTreeGJ" accept=".geojson,.json" style="display:none">',
    "<div style=\"font-size:8px;color:var(--mu);font-family:'Space Mono',monospace;",
    'padding:5px 7px;background:var(--s2);border-radius:4px;line-height:1.8;margin-top:4px">',
    '<b style="color:var(--saw2)">CSV:</b> no_pokok, blok, status, catatan, latitude, longitude<br>',
    '<b style="color:var(--pu)">GeoJSON:</b> FeatureCollection · Point features<br>',
    '<b>Status valid:</b> normal · sakit · mati · kosong',
    '</div>',
    '</div>' /* -- Pengukuran GeoJSON -- */,
    '<div class="s-sec">',
    '<div class="s-ttl">?? Polygon / Polyline Pengukuran (GeoJSON)</div>',
    '<div class="ibox" style="margin-bottom:8px">',
    'Import polygon atau polyline dari GeoJSON (DroneMap export, QGIS, ArcGIS, dll).<br>',
    'Hasil import ditambahkan ke tab <b>Ukur</b>.',
    '</div>',
    '<button class="btn btn-sc btn-full"',
    ' onclick="document.getElementById(\'_iMeasGJ\').click()">',
    '?? Import GeoJSON Pengukuran',
    '</button>',
    '<input type="file" id="_iMeasGJ" accept=".geojson,.json" style="display:none">',
    '<div style="font-size:9px;color:var(--mu);margin-top:5px;font-family:\'Space Mono\',monospace;line-height:1.6">',
    'Polygon ? masuk tab Ukur sebagai layer blok<br>',
    'LineString ? masuk tab Ukur sebagai layer jalan/sungai',
    '</div>',
    '</div>',
    '</div>' /* .sbody */,
  ].join('');
  sidebar.appendChild(pane);

  // Event listeners untuk Import tab
  document.getElementById('_iTreeCSV').addEventListener('change', (e) => {
    if (e.target.files[0]) {
      importTreesFromCSV(e.target.files[0]);
      e.target.value = '';
    }
  });
  document.getElementById('_iTreeGJ').addEventListener('change', (e) => {
    if (e.target.files[0]) {
      importTreesFromGeoJSON(e.target.files[0]);
      e.target.value = '';
    }
  });
  document.getElementById('_iMeasGJ').addEventListener('change', (e) => {
    if (e.target.files[0]) {
      importMeasuresFromGeoJSON(e.target.files[0]);
      e.target.value = '';
    }
  });

  // -- Sync session load status ke Import tab --------------------
  const srcEl = document.getElementById('sessionLoadStatus');
  const dstEl = document.getElementById('_impSessStatus');
  if (srcEl && dstEl) {
    const obs = new MutationObserver(() => {
      dstEl.style.display = srcEl.style.display;
      dstEl.style.background = srcEl.style.background;
      dstEl.style.color = srcEl.style.color;
      dstEl.style.border = srcEl.style.border;
      dstEl.innerHTML = srcEl.innerHTML;
    });
    obs.observe(srcEl, {
      attributes: true,
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
}

// -- Helper: inisialisasi peta minimal tanpa foto -------------
function _initMapAtLatLng(lat, lng) {
  if (state.map) return; // sudah ada peta, skip

  state.map = L.map('mapPanel', {
    zoomControl: true,
  }).setView([lat, lng], 17);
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

  // Sembunyikan image panel, tampilkan peta
  hideImagePanel();
  setStatus('Peta diinisialisasi dari koordinat import — tambah foto untuk georeferencing', 'info');
}

// -- Auto-fitBounds setelah import ---------------------------
function _fitBoundsToTrees(newTrees) {
  if (!state.map || newTrees.length === 0) return;
  const lats = newTrees.map((t) => t.lat);
  const lngs = newTrees.map((t) => t.lng);
  const minLat = Math.min.apply(null, lats);
  const maxLat = Math.max.apply(null, lats);
  const minLng = Math.min.apply(null, lngs);
  const maxLng = Math.max.apply(null, lngs);
  if (minLat === maxLat && minLng === maxLng) {
    // Hanya 1 titik — cukup setView
    state.map.setView([minLat, minLng], 17);
  } else {
    state.map.fitBounds(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      {
        padding: [40, 40],
      },
    );
  }
}

function importTreesFromCSV(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const lines = ev.target.result.split(/\r?\n/);
    let added = 0;
    let skipped = 0;
    const validSt = {
      normal: 1,
      sakit: 1,
      mati: 1,
      kosong: 1,
    };
    const newTrees = [];
    lines.forEach((line, idx) => {
      line = line.trim();
      if (!line) return;
      const parts = line.split(',').map((s) => s.replace(/^["']|["']$/g, '').trim());
      if (idx === 0 && isNaN(parseFloat(parts[4])) && isNaN(parseFloat(parts[1]))) return;

      // Format panjang: no_pokok, blok, status, catatan, lat, lng
      if (parts.length >= 6) {
        const lat = parseFloat(parts[4]);
        const lng = parseFloat(parts[5]);
        if (!isNaN(lat) && !isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
          state.treeId++;
          const st = validSt[parts[2]] ? parts[2] : 'normal';
          const tree = {
            id: state.treeId,
            lat,
            lng,
            no: parts[0] || `P-${String(state.treeId).padStart(3, '0')}`,
            block: parts[1] || '',
            status: st,
            note: parts[3] || '',
            marker: null,
          };
          state.trees.push(tree);
          newTrees.push(tree);
          added++;
          return;
        }
      }
      // Format ringkas: lat, lng
      if (parts.length >= 2) {
        const lat2 = parseFloat(parts[0]);
        const lng2 = parseFloat(parts[1]);
        if (!isNaN(lat2) && !isNaN(lng2) && Math.abs(lat2) <= 90 && Math.abs(lng2) <= 180) {
          state.treeId++;
          const t2 = {
            id: state.treeId,
            lat: lat2,
            lng: lng2,
            no: `P-${String(state.treeId).padStart(3, '0')}`,
            block: '',
            status: 'normal',
            note: '',
            marker: null,
          };
          state.trees.push(t2);
          newTrees.push(t2);
          added++;
          return;
        }
      }
      if (idx > 0) skipped++;
    });
    if (newTrees.length === 0) {
      showToast('? Tidak ada data valid di CSV.\nPeriksa format: lat & lng harus angka.');
      return;
    }

    // ? AUTO-INIT MAP jika belum ada
    if (!state.map) _initMapAtLatLng(newTrees[0].lat, newTrees[0].lng);

    // Tambahkan marker SETELAH map siap
    newTrees.forEach((t) => {
      addTreeMarker(t);
    });

    // Fit bounds ke semua pohon baru
    _fitBoundsToTrees(newTrees);
    renderTreeList();
    updateSensusStats();
    updateStats();
    document.getElementById('hdrTreeCount').textContent = `?? ${state.trees.length} pokok`;
    showToast(
      `? Import CSV selesai\n?? ${added} pokok ditambahkan ke peta${skipped ? `\n? ${skipped} baris dilewati (format salah)` : ''}`,
    );
  };
  reader.onerror = () => {
    showToast('? Gagal membaca file CSV');
  };
  reader.readAsText(file, 'utf-8');
}

function importTreesFromGeoJSON(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    let added = 0;
    let skipped = 0;
    const newTrees = [];
    try {
      const gj = JSON.parse(ev.target.result);
      const features = gj.features || (gj.type === 'Feature' ? [gj] : []);
      const validSt = {
        normal: 1,
        sakit: 1,
        mati: 1,
        kosong: 1,
      };
      features.forEach((f) => {
        if (!f.geometry || f.geometry.type !== 'Point') {
          skipped++;
          return;
        }
        const c = f.geometry.coordinates;
        const lng = parseFloat(c[0]);
        const lat = parseFloat(c[1]);
        if (isNaN(lat) || isNaN(lng)) {
          skipped++;
          return;
        }
        const p2 = f.properties || {};
        let st = p2.status || p2.STATUS || 'normal';
        if (!validSt[st]) st = 'normal';
        state.treeId++;
        const tree = {
          id: state.treeId,
          lat,
          lng,
          no: p2.no_pokok || p2.NO_POKOK || p2.id || `P-${String(state.treeId).padStart(3, '0')}`,
          block: p2.blok || p2.BLOK || p2.block || '',
          status: st,
          note: p2.catatan || p2.CATATAN || p2.note || '',
          marker: null,
        };
        state.trees.push(tree);
        newTrees.push(tree);
        added++;
      });
      if (newTrees.length === 0) {
        showToast('? Tidak ada Point feature valid di GeoJSON.');
        return;
      }

      // ? AUTO-INIT MAP jika belum ada
      if (!state.map) _initMapAtLatLng(newTrees[0].lat, newTrees[0].lng);

      // Tambahkan marker SETELAH map siap
      newTrees.forEach((t) => {
        addTreeMarker(t);
      });

      // Fit bounds ke semua pohon baru
      _fitBoundsToTrees(newTrees);
      renderTreeList();
      updateSensusStats();
      updateStats();
      document.getElementById('hdrTreeCount').textContent = `?? ${state.trees.length} pokok`;
      showToast(
        `? Import GeoJSON selesai\n?? ${added} pokok ditambahkan ke peta${skipped ? `\n? ${skipped} feature dilewati` : ''}`,
      );
    } catch (e) {
      showToast(`? Gagal parse GeoJSON:\n${e.message}`);
    }
  };
  reader.onerror = () => {
    showToast('? Gagal membaca file');
  };
  reader.readAsText(file, 'utf-8');
}

/** Inisialisasi modul sensus/import: listener dan suntikan UI. */
export function initSensusImport() {
  // Jalankan inject (DOM sudah siap karena script di bawah body)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _injectImportUI);
  } else {
    _injectImportUI();
  }
}
