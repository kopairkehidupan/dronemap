/**
 * Pengukuran polygon/garis: luas, keliling, satuan, daftar ukuran.
 */
import { _layerTypes, state } from '../core/state.js';
import { fmtArea, fmtLen } from '../export/export.js';
import {
  _applyBkColors,
  _getBkColor,
  _rebuildBatasKebunPolygons,
  _updateBatasKebunInfoPanel,
} from './batas-kebun.js';
import { _getLayerType, renderExportBlokList } from '../pdf/pdf-modal.js';
import { getPhoto, updateStats } from '../photos/photos.js';
import { countTreesInPolygon, updateSensusStats } from '../sensus/trees.js';

// =====================================================
// *** PATCH 5: DRAW & MEASURE — GCP coverage warning ***
// =====================================================
export function onDrawCreated(e) {
  const layer = e.layer;
  const type = e.layerType;
  state.shapeId++;
  const id = state.shapeId;
  let m = null;
  if (type === 'polygon' || type === 'rectangle') {
    const gj = layer.toGeoJSON();
    const area = turf.area(gj);

    const perim = turf.length(turf.polygonToLine(gj), {
      units: 'meters',
    });

    const treesInside = countTreesInPolygon(gj);
    const density = area > 0 ? (treesInside / (area / 10000)).toFixed(1) : '-';

    // === CHECK: apakah polygon di luar coverage GCP? ===
    let outsideWarning = '';
    const georefPhotos = state.photos.filter((p) => p.georef && p.gcps.length >= 3);
    if (georefPhotos.length > 0 && typeof turf !== 'undefined') {
      const allGcpLatLng = [];
      georefPhotos.forEach((ph) => {
        ph.gcps.forEach((g) => {
          allGcpLatLng.push([g.lng, g.lat]);
        });
      });
      if (allGcpLatLng.length >= 3) {
        try {
          const hullFeature = turf.convex(turf.featureCollection(allGcpLatLng.map((c) => turf.point(c))));
          if (hullFeature) {
            const polyCoords = gj.geometry.coordinates[0];
            const outsidePts = polyCoords.filter((c) => {
              try {
                return !turf.booleanPointInPolygon(turf.point(c), hullFeature);
              } catch {
                return false;
              }
            });
            if (outsidePts.length > 0) {
              outsideWarning = `<div class="coverage-warn">?? ${outsidePts.length} sudut polygon <b>di luar coverage GCP</b>.<br>Tambah GCP di area tersebut untuk akurasi pengukuran yang lebih baik.</div>`;
            }
          }
        } catch {}
      }
    }
    m = {
      id,
      type: 'polygon',
      area,
      perim,
      coords: gj.geometry.coordinates[0].slice(0, -1),
      label: `Blok #${id}`,
      treesInside,
      density,
      outsideWarning,
      isBatasKebun: false,
    };
    const popupExtra = outsideWarning
      ? '<br><span style="color:var(--er);font-size:9px">?? Sebagian di luar coverage GCP</span>'
      : '';
    layer.bindPopup(
      `<b>Blok #${id}</b><br>Luas: <b>${fmtArea(area)}</b><br>Keliling: <b>${fmtLen(perim)}</b><br>?? Pokok: <b>${treesInside}</b><br>Kepadatan: <b>${density} pokok/ha</b>${popupExtra}`,
    );
  } else if (type === 'polyline') {
    const gj2 = layer.toGeoJSON();

    const len = turf.length(gj2, {
      units: 'meters',
    });

    m = {
      id,
      type: 'line',
      len,
      coords: gj2.geometry.coordinates,
      label: `Line #${id}`,
    };
    layer.bindPopup(`<b>Line #${id}</b><br>Panjang: <b>${fmtLen(len)}</b>`);
  } else if (type === 'marker') {
    const ll = layer.getLatLng();
    m = {
      id,
      type: 'marker',
      lat: ll.lat,
      lng: ll.lng,
      label: `Titik #${id}`,
    };
    layer.bindPopup(`<b>Titik #${id}</b><br>${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`);
  }
  layer._mid = id;
  state.drawnItems.addLayer(layer);
  if (m) {
    // Set default layer type
    if (!state._measureLayerType[id]) {
      state._measureLayerType[id] = m.type === 'polygon' ? 'blok' : 'jalan';
    }
    state.measures.push(m);
    renderMeasures();
    updateStats();
  }
}

export function refreshMeasures() {
  const lbl = {};
  state.measures.forEach((m) => {
    lbl[m.id] = m.label;
  });
  state.measures = [];
  state.drawnItems.eachLayer((layer) => {
    if (!layer.toGeoJSON) return;
    const gj = layer.toGeoJSON();
    const id = layer._mid || 0;
    const gt = gj.geometry.type;
    const lb = lbl[id] || `Shape #${id}`;
    if (gt === 'Polygon') {
      const a = turf.area(gj);

      const pe = turf.length(turf.polygonToLine(gj), {
        units: 'meters',
      });

      const co = gj.geometry.coordinates[0].slice(0, -1);
      state.measures.push({
        id,
        type: 'polygon',
        area: a,
        perim: pe,
        coords: co,
        label: lb,
        isBatasKebun: state._batasKebunIds.has(id),
      });
    } else if (gt === 'LineString') {
      const ln = turf.length(gj, {
        units: 'meters',
      });

      const co2 = gj.geometry.coordinates;
      state.measures.push({
        id,
        type: 'line',
        len: ln,
        coords: co2,
        label: lb,
      });
    } else if (gt === 'Point') {
      const c = gj.geometry.coordinates;
      state.measures.push({
        id,
        type: 'marker',
        lat: c[1],
        lng: c[0],
        label: lb,
      });
    }
  });
  renderMeasures();
  updateStats();
  // Update crop mask jika ada polygon Batas Kebun yang diedit
  if (state._batasKebunIds.size > 0) {
    _rebuildBatasKebunPolygons();
    _updateBatasKebunInfoPanel();
  }
  // Terapkan ulang warna BK setelah edit
  _applyBkColors();
}

// =====================================================
// *** PATCH 6: renderMeasures — Batas Kebun button + warning ***
// =====================================================
export function renderMeasures() {
  const el = document.getElementById('measureResults');
  document.getElementById('shapeCount').textContent = state.measures.length;
  if (state.measures.length === 0) {
    el.innerHTML =
      '<div style="padding:16px 0;text-align:center;color:var(--mu);font-size:10px;line-height:2">Gambar di peta untuk mengukur</div>';
    return;
  }
  el.innerHTML = state.measures
    .map((m) => {
      if (m.type === 'polygon') {
        const pts = m.coords
          .map((c, i) => `<li>${i + 1}. ${c[1].toFixed(8)}, ${c[0].toFixed(8)}</li>`)
          .join('');
        const treeInfo =
          m.treesInside !== undefined
            ? `<div style="font-size:9px;color:var(--saw2);font-family:'Space Mono',monospace;margin-top:3px">?? ${m.treesInside} pokok | ${m.density} pokok/ha</div>`
            : '';
        const warnHtml = m.outsideWarning || '';
        const isBK = state._batasKebunIds.has(m.id);
        const bkColor = isBK ? _getBkColor(m.id) : '#5a9e35';
        const bkTag = isBK
          ? `<span style="font-size:8px;padding:1px 6px;border-radius:8px;background:${bkColor}33;color:${bkColor};font-family:'Space Mono',monospace;margin-left:4px;border:1px solid ${bkColor}66"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${bkColor};margin-right:3px;vertical-align:middle"></span>BLOK AKTIF</span>`
          : '';
        // Layer type selector
        const curLT = _getLayerType(m);
        const ltTypeHtml = `<div style="margin-top:5px;display:flex;align-items:center;gap:5px"><span style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace;flex-shrink:0">Jenis:</span><select onchange="setMeasureLayerType(${m.id},this.value)" style="flex:1;background:var(--s2);border:1px solid var(--bd);border-radius:3px;color:var(--tx);font-size:8px;padding:2px 4px;font-family:'Space Mono',monospace;outline:none">${Object.keys(
          _layerTypes,
        )
          .map(
            (k) =>
              `<option value="${k}"${k === curLT ? ' selected' : ''}>${_layerTypes[k].icon} ${_layerTypes[k].label}</option>`,
          )
          .join('')}</select></div>`;
        const bkBtn = `<button onclick="setBatasKebun(${m.id})" style="margin-top:5px;font-size:9px;padding:3px 9px;border-radius:4px;border:1px solid ${isBK ? bkColor : 'var(--bd)'};background:${isBK ? `${bkColor}22` : 'var(--s3)'};color:${isBK ? bkColor : 'var(--mu)'};cursor:pointer;white-space:nowrap;font-family:'Space Mono',monospace">${isBK ? '? Blok Aktif — Klik untuk nonaktif' : 'Jadikan Batas Blok'}</button>`;
        // Foto-assignment selector (hanya tampil jika polygon adalah BK aktif)
        let photoSelHtml = '';
        if (isBK) {
          const georefPhotos = state.photos.filter((p) => p.georef);
          const currentOwnerExplicit = state._bkOwnerMapExplicit[m.id];
          const currentOwnerAuto = state._bkOwnerMap[m.id];
          const effectiveOwnerId =
            currentOwnerExplicit !== undefined ? currentOwnerExplicit : currentOwnerAuto;
          const ownerPhoto = getPhoto(effectiveOwnerId);
          const ownerLabel = ownerPhoto ? ownerPhoto.name : 'Belum ada foto';
          const isAutoAssigned = currentOwnerExplicit === undefined;
          const autoLabelStr = isAutoAssigned ? `— Auto: ${ownerLabel} —` : '— Auto (ganti ke foto lain) —';
          const statusColor = ownerPhoto ? 'var(--ok)' : 'var(--er)';
          const statusMsg = ownerPhoto
            ? isAutoAssigned
              ? `? Auto-assign: ${ownerPhoto.name}`
              : `? Eksplisit: ${ownerPhoto.name}`
            : '? Belum ada foto yang di-assign';
          photoSelHtml = `<div style="margin-top:6px;background:rgba(88,166,255,.06);border:1px solid rgba(88,166,255,.2);border-radius:5px;padding:6px 8px"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px"><span style="font-size:8px;color:var(--in);font-family:'Space Mono',monospace;text-transform:uppercase;letter-spacing:.05em">Tetapkan ke Foto</span><span style="font-size:8px;color:${statusColor};font-family:'Space Mono',monospace">${statusMsg}</span></div><select onchange="setBkPhotoOwner(${m.id},this.value)" style="width:100%;background:var(--s2);border:1px solid ${ownerPhoto ? 'var(--bd)' : 'var(--er)'};border-radius:4px;color:var(--tx);font-size:9px;padding:4px 6px;font-family:'Space Mono',monospace;outline:none"><option value="">${autoLabelStr}</option>${georefPhotos
            .map((p) => {
              const sel =
                currentOwnerExplicit !== undefined && currentOwnerExplicit === p.id ? ' selected' : '';
              return `<option value="${p.id}"${sel}>${p.name}</option>`;
            })
            .join(
              '',
            )}</select><div style="font-size:8px;color:var(--mu);margin-top:3px;line-height:1.5">${isAutoAssigned && ownerPhoto ? 'Auto berdasarkan jarak centroid. Pilih manual jika salah.' : 'Foto terpilih akan di-clip ke polygon ini.'}</div></div>`;
        }
        return `<div class="m-card" style="${isBK ? `border-left:3px solid ${bkColor} !important;background:${bkColor}0d;` : ''}"><div class="m-card-head"><span style="color:${isBK ? bkColor : 'var(--mu)'}">?</span><div class="m-lbl"><input value="${m.label}" onchange="renameShape(${m.id},this.value)">${bkTag}</div><button class="m-del" onclick="deleteShape(${m.id})">?</button></div><div class="m-val" style="color:${isBK ? bkColor : 'var(--saw2)'}">${fmtArea(m.area)}</div><div class="m-sub">Keliling: ${fmtLen(m.perim)} · ${m.coords.length} vertex</div>${treeInfo}${ltTypeHtml}${bkBtn}${photoSelHtml}${warnHtml}<details class="m-pts"><summary>Koordinat Vertex</summary><ul class="m-pt-list">${pts}</ul></details></div>`;
      }
      if (m.type === 'line') {
        const pts2 = m.coords
          .map((c, i) => `<li>${i + 1}. ${c[1].toFixed(8)}, ${c[0].toFixed(8)}</li>`)
          .join('');
        const curLT2 = _getLayerType(m);
        const ltLine = `<div style="margin-top:5px;display:flex;align-items:center;gap:5px"><span style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace;flex-shrink:0">Jenis:</span><select onchange="setMeasureLayerType(${m.id},this.value)" style="flex:1;background:var(--s2);border:1px solid var(--bd);border-radius:3px;color:var(--tx);font-size:8px;padding:2px 4px;font-family:'Space Mono',monospace;outline:none">${Object.keys(
          _layerTypes,
        )
          .map(
            (k) =>
              `<option value="${k}"${k === curLT2 ? ' selected' : ''}>${_layerTypes[k].icon} ${_layerTypes[k].label}</option>`,
          )
          .join('')}</select></div>`;
        return `<div class="m-card"><div class="m-card-head"><span>?</span><div class="m-lbl"><input value="${m.label}" onchange="renameShape(${m.id},this.value)"></div><button class="m-del" onclick="deleteShape(${m.id})">?</button></div><div class="m-val">${fmtLen(m.len)}</div><div class="m-sub">Polyline · ${m.coords.length} titik</div>${ltLine}<details class="m-pts"><summary>Koordinat Vertex</summary><ul class="m-pt-list">${pts2}</ul></details></div>`;
      }
      if (m.type === 'marker') {
        return `<div class="m-card"><div class="m-card-head"><span>??</span><div class="m-lbl"><input value="${m.label}" onchange="renameShape(${m.id},this.value)"></div><button class="m-del" onclick="deleteShape(${m.id})">?</button></div><div class="m-val" style="font-size:11px">${m.lat.toFixed(8)}</div><div class="m-sub">${m.lng.toFixed(8)}</div></div>`;
      }
      return '';
    })
    .join('');
  // Update Export tab blok selector whenever measures change
  renderExportBlokList();
}

export function renameShape(id, val) {
  const m = state.measures.find((m) => m.id === id);
  if (m) m.label = val;
}

export function deleteShape(id) {
  if (state._batasKebunIds.has(id)) {
    state._batasKebunIds.delete(id);
    _rebuildBatasKebunPolygons();
    _updateBatasKebunInfoPanel();
  }
  state.drawnItems.eachLayer((l) => {
    if (l._mid === id) state.drawnItems.removeLayer(l);
  });
  state.measures = state.measures.filter((m) => m.id !== id);
  renderMeasures();
  updateStats();
  updateSensusStats();
}

// @module measure/measure
/** Ganti jenis layer (blok/jalan) sebuah ukuran, lalu render ulang daftar ukuran. */
export function setMeasureLayerType(id, value) {
  state._measureLayerType[id] = value;
  renderMeasures();
}
