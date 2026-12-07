/**
 * Split View: foto di kiri, peta di kanan untuk menandai GCP berpasangan; basemap, lompat koordinat, baca GPS EXIF.
 */
import { onReady } from '../core/loader.js';
import { state } from '../core/state.js';
import { setStatus, showToast } from '../core/ui.js';
import { buildAffine } from '../georef/affine.js';
import { georefPhoto, updateGcpCoverageBox } from '../georef/georef.js';
import { createRotatedOverlay } from '../georef/overlay.js';
import { _rebuildBatasKebunPolygons, _updateBatasKebunInfoPanel } from '../measure/batas-kebun.js';
import { onDrawCreated, refreshMeasures, renderMeasures } from '../measure/measure.js';
import { renderGCPList, updateGCPStatus } from '../photos/gcp.js';
import { buildImagePanel } from '../photos/image-panel.js';
import { getPhoto, hideImagePanel, renderPhotoList, showImagePanel, updateStats } from '../photos/photos.js';
import { addTree, addTreeMarker } from '../sensus/trees.js';

// =====================================================
// SPLIT VIEW
// =====================================================
let _splitMap = null;

let _splitPhotoClick = null;

let _splitStep = 'photo';

let _splitGcpNum = 1;

export function resetSplitStep() {
  _splitStep = 'photo';
  _splitPhotoClick = null;
  if (_splitMap) _splitMap.getContainer().style.cursor = '';
  const msg = document.getElementById('splitStepMsg');
  if (msg) msg.innerHTML = '<strong>Ulangi:</strong> Klik titik pada foto';
}

export function clearSplitGCPs() {
  const p = getPhoto(state.currentPhotoId);
  if (!p) return;
  p.gcps = [];
  renderGCPList();
  updateGCPStatus();
  renderPhotoList();
  updateStats();
  resetSplitStep();
  _splitGcpNum = 1;
  document.querySelectorAll('.split-photo-marker').forEach((el) => {
    el.remove();
  });
  const badge = document.getElementById('splitGcpBadge');
  if (badge) badge.textContent = '0 GCP';
  const applyBtn = document.getElementById('btnSplitApply');
  if (applyBtn) applyBtn.disabled = true;
}

export function applySplitGeoref() {
  const p = getPhoto(state.currentPhotoId);
  if (!p || p.gcps.length < 3) return;
  exitSplitView();
  if (typeof L === 'undefined' || typeof turf === 'undefined') {
    onReady(() => {
      georefPhoto(p);
    });
    return;
  }
  georefPhoto(p);
}

// ============================================================
// VARIABEL BARU — Split View Basemap
// ============================================================
let _splitBaseTile = null;

let _splitLabelTile = null;

let _splitJumpMarker = null;

let _currentSplitBmap = 'satellite';

// ============================================================
// setSplitBasemap — ganti basemap di dalam Split View
// type: 'satellite' | 'hybrid' | 'osm' | 'street'
// ============================================================
function setSplitBasemap(type) {
  if (!_splitMap) return;
  _currentSplitBmap = type;

  // Hapus layer lama
  if (_splitBaseTile) {
    try {
      _splitMap.removeLayer(_splitBaseTile);
    } catch {}
    _splitBaseTile = null;
  }
  if (_splitLabelTile) {
    try {
      _splitMap.removeLayer(_splitLabelTile);
    } catch {}
    _splitLabelTile = null;
  }
  const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  const LABELS =
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
  const STREET =
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
  const OSM = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  switch (type) {
    case 'satellite':
      _splitBaseTile = L.tileLayer(SAT, {
        attribution: 'ESRI',
        maxZoom: 22,
        maxNativeZoom: 19,
      });
      break;
    case 'hybrid':
      _splitBaseTile = L.tileLayer(SAT, {
        attribution: 'ESRI',
        maxZoom: 22,
        maxNativeZoom: 19,
      });
      _splitLabelTile = L.tileLayer(LABELS, {
        attribution: 'ESRI',
        maxZoom: 22,
        maxNativeZoom: 19,
      });
      break;
    case 'osm':
      _splitBaseTile = L.tileLayer(OSM, {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 22,
        maxNativeZoom: 19,
      });
      break;
    case 'street':
      _splitBaseTile = L.tileLayer(STREET, {
        attribution: 'ESRI',
        maxZoom: 22,
        maxNativeZoom: 19,
      });
      break;
    default:
      _splitBaseTile = L.tileLayer(SAT, {
        attribution: 'ESRI',
        maxZoom: 22,
        maxNativeZoom: 19,
      });
  }
  if (_splitBaseTile) _splitBaseTile.addTo(_splitMap);
  if (_splitLabelTile) _splitLabelTile.addTo(_splitMap);

  // Update tombol aktif
  document.querySelectorAll('.split-bmap-btn').forEach((b) => {
    const isActive = b.getAttribute('data-bmap') === type;
    b.style.background = isActive ? 'rgba(90,158,53,.28)' : 'rgba(13,17,23,.88)';
    b.style.borderColor = isActive ? 'var(--saw)' : 'rgba(48,54,61,.85)';
    b.style.color = isActive ? 'var(--saw2)' : '#8b9099';
    b.style.fontWeight = isActive ? '700' : '400';
  });
}

// ============================================================
// splitJumpToCoord — zoom peta split ke koordinat yang diisi
// Mendukung paste format "lat, lng" di field Lat sekaligus
// ============================================================
export function splitJumpToCoord() {
  if (!_splitMap) return;
  const latEl = document.getElementById('splitJumpLat');
  const lngEl = document.getElementById('splitJumpLng');
  if (!latEl || !lngEl) return;
  let rawLat = latEl.value.trim();
  let rawLng = lngEl.value.trim();

  // Auto-parse "lat, lng" kalau user paste sekaligus di field Lat
  if (!rawLng && rawLat.includes(',')) {
    const parts = rawLat.split(',');
    rawLat = parts[0].trim();
    rawLng = parts[1] ? parts[1].trim() : '';
    latEl.value = rawLat;
    lngEl.value = rawLng;
  }
  // Juga coba format "lat lng" (spasi)
  if (!rawLng && /\s/.test(rawLat)) {
    const sp = rawLat.trim().split(/\s+/);
    rawLat = sp[0];
    rawLng = sp[1] || '';
    latEl.value = rawLat;
    lngEl.value = rawLng;
  }
  const lat = parseFloat(rawLat);
  const lng = parseFloat(rawLng);
  let err = false;
  if (isNaN(lat) || lat < -90 || lat > 90) {
    latEl.style.borderColor = '#f85149';
    err = true;
  } else latEl.style.borderColor = 'var(--ok)';
  if (isNaN(lng) || lng < -180 || lng > 180) {
    lngEl.style.borderColor = '#f85149';
    err = true;
  } else lngEl.style.borderColor = 'var(--ok)';
  if (err) {
    showToast('? Koordinat tidak valid.\nContoh: Lat -0.507534  Lng 101.447820');
    return;
  }
  _splitMap.setView([lat, lng], 18);

  // Marker sementara — orange, mencolok
  if (_splitJumpMarker) {
    try {
      _splitMap.removeLayer(_splitJumpMarker);
    } catch {}
    _splitJumpMarker = null;
  }
  _splitJumpMarker = L.circleMarker([lat, lng], {
    radius: 13,
    fillColor: '#f0a500',
    color: '#fff',
    weight: 3,
    fillOpacity: 0.88,
  })
    .addTo(_splitMap)
    .bindPopup(
      `<div style="font-family:monospace;font-size:10px;line-height:1.7"><b style="color:var(--saw2)">?? Lompat ke:</b><br><span style="color:#58a6ff">${lat.toFixed(6)}, ${lng.toFixed(6)}</span><br><span style="font-size:8px;color:#7d8590">Klik peta untuk pasang GCP</span></div>`,
    )
    .openPopup();
  showToast(`?? Peta dipindah ke:\n${lat.toFixed(6)}, ${lng.toFixed(6)}`);
}

// ============================================================
// splitFillFromExif — baca GPS dari EXIF foto aktif, isi form
// ============================================================
export function splitFillFromExif() {
  const p = getPhoto(state.currentPhotoId);
  if (!p || !p.src) {
    showToast('? Pilih foto terlebih dahulu');
    return;
  }
  const b64 = p.src.split(',')[1];
  if (!b64) {
    showToast('? Format foto tidak didukung');
    return;
  }
  try {
    const bin = atob(b64.substring(0, Math.min(b64.length, 131072))); // Hanya baca 96KB pertama
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const gps = _parseExifGps(bytes);
    if (gps) {
      const latEl = document.getElementById('splitJumpLat');
      const lngEl = document.getElementById('splitJumpLng');
      if (latEl) {
        latEl.value = gps.lat.toFixed(6);
        latEl.style.borderColor = 'var(--ok)';
      }
      if (lngEl) {
        lngEl.value = gps.lng.toFixed(6);
        lngEl.style.borderColor = 'var(--ok)';
      }
      splitJumpToCoord();
      showToast(`? GPS dari EXIF foto:\nLat ${gps.lat.toFixed(5)}  Lng ${gps.lng.toFixed(5)}`);
    } else {
      showToast(
        '? GPS tidak ditemukan di EXIF foto.\nMasukkan koordinat manual.\n\nTips: cek metadata foto via Windows Explorer\n? klik kanan ? Properties ? Details ? GPS',
      );
    }
  } catch (e) {
    showToast(`? Gagal baca EXIF: ${e.message}`);
  }
}

// -- Minimal EXIF GPS parser ----------------------------------
function _parseExifGps(data) {
  let i = 2;
  while (i < data.length - 4) {
    if (data[i] === 0xff) {
      const marker = data[i + 1];
      if (marker === 0xe1) {
        // APP1
        const exifStart = i + 4;
        if (
          exifStart + 6 < data.length &&
          data[exifStart] === 0x45 &&
          data[exifStart + 1] === 0x78 &&
          data[exifStart + 2] === 0x69 &&
          data[exifStart + 3] === 0x66
        ) {
          const tiffStart = exifStart + 6;
          return _parseTiffGps(data, tiffStart);
        }
      }
      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
      const segLen = (data[i + 2] << 8) | data[i + 3];
      if (segLen < 2) break;
      i += 2 + segLen;
    } else {
      i++;
    }
  }
  return null;
}

function _parseTiffGps(data, ts) {
  try {
    const le = data[ts] === 0x49; // II = little-endian

    function r16(off) {
      return le ? data[off] | (data[off + 1] << 8) : (data[off] << 8) | data[off + 1];
    }
    function r32(off) {
      return le
        ? data[off] | (data[off + 1] << 8) | (data[off + 2] << 16) | (data[off + 3] * 16777216)
        : (data[off] * 16777216) | (data[off + 1] << 16) | (data[off + 2] << 8) | data[off + 3];
    }
    function rat(off) {
      const n = r32(off);
      const d = r32(off + 4);
      return d ? n / d : 0;
    }

    // IFD0
    const ifd0 = ts + r32(ts + 4);
    const cnt = r16(ifd0);
    let gpsOff = null;
    for (let e = 0; e < Math.min(cnt, 64); e++) {
      const ep = ifd0 + 2 + e * 12;
      if (r16(ep) === 0x8825) {
        gpsOff = ts + r32(ep + 8);
        break;
      }
    }
    if (!gpsOff) return null;
    const gcnt = r16(gpsOff);
    let lat = null;
    let lng = null;
    let latRef = 'N';
    let lngRef = 'E';
    for (let g = 0; g < Math.min(gcnt, 32); g++) {
      const gp = gpsOff + 2 + g * 12;
      const tag = r16(gp);
      const vOff = r32(gp + 8); // offset relative to tiffStart for > 4 byte values

      switch (tag) {
        case 0x0001:
          latRef = String.fromCharCode(data[gp + 8]);
          break;
        case 0x0002:
          const a = ts + vOff;
          lat = rat(a) + rat(a + 8) / 60 + rat(a + 16) / 3600;
          break;
        case 0x0003:
          lngRef = String.fromCharCode(data[gp + 8]);
          break;
        case 0x0004:
          const b = ts + vOff;
          lng = rat(b) + rat(b + 8) / 60 + rat(b + 16) / 3600;
          break;
      }
    }
    if (lat === null || lng === null) return null;
    if (latRef === 'S') lat = -lat;
    if (lngRef === 'W') lng = -lng;
    return {
      lat,
      lng,
    };
  } catch {
    return null;
  }
}

// ============================================================
// enterSplitView — OVERRIDE lengkap dengan fitur baru
// ============================================================
export function enterSplitView() {
  const p = getPhoto(state.currentPhotoId);
  if (!p || !p.src) return;
  if (typeof L === 'undefined') {
    setStatus('Library belum siap...', 'amber');
    onReady(enterSplitView);
    return;
  }
  const content = document.querySelector('.content');
  const oldMap = state.map;
  content.innerHTML =
    '<div class="split-wrap" id="splitWrap">' +
    '<div class="split-photo" id="splitPhotoPane">' +
    '<span class="split-label">1? Klik titik di FOTO</span>' +
    '<div class="split-step" id="splitStepMsg"><strong>Langkah 1:</strong> Klik objek yang kamu kenali di foto</div>' +
    '</div>' +
    '<div class="split-map" id="splitMapPane">' +
    '<span class="split-label" style="border-color:var(--in);color:var(--in)">2? Klik lokasi yang sama di PETA</span>' +
    '</div>' +
    '</div>';
  if (oldMap) {
    try {
      oldMap.remove();
    } catch {}
    state.map = null;
  }

  // -- PHOTO PANE ----------------------------------------------
  const photoPane = document.getElementById('splitPhotoPane');
  const img = document.createElement('img');
  img.src = p.src;
  img.style.cssText = 'position:absolute;transform-origin:0 0;max-width:none;user-select:none;';
  img.draggable = false;
  let sScale = 1;
  let sOffX = 0;
  let sOffY = 0;
  img.onload = () => {
    const pw = photoPane.clientWidth;
    const ph2 = photoPane.clientHeight;
    sScale = Math.min(pw / p.w, ph2 / p.h) * 0.92;
    sOffX = (pw - p.w * sScale) / 2;
    sOffY = (ph2 - p.h * sScale) / 2;
    img.style.transform = `translate(${sOffX}px,${sOffY}px) scale(${sScale})`;
  };
  photoPane.appendChild(img);
  let sDrag = false;

  let sDragStart = {
    x: 0,
    y: 0,
  };

  photoPane.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const r = photoPane.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const f = e.deltaY < 0 ? 1.13 : 0.885;
      const ns = Math.max(0.04, Math.min(sScale * f, 24));
      sOffX = mx - (mx - sOffX) * (ns / sScale);
      sOffY = my - (my - sOffY) * (ns / sScale);
      sScale = ns;
      img.style.transform = `translate(${sOffX}px,${sOffY}px) scale(${sScale})`;
    },
    {
      passive: false,
    },
  );
  photoPane.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      sDrag = true;
      sDragStart = {
        x: e.clientX - sOffX,
        y: e.clientY - sOffY,
      };
    }
  });
  photoPane.addEventListener('mousemove', (e) => {
    if (sDrag) {
      sOffX = e.clientX - sDragStart.x;
      sOffY = e.clientY - sDragStart.y;
      img.style.transform = `translate(${sOffX}px,${sOffY}px) scale(${sScale})`;
    }
  });
  photoPane.addEventListener('mouseup', () => {
    sDrag = false;
  });
  photoPane.addEventListener('click', (e) => {
    if (_splitStep !== 'photo') return;
    const r = photoPane.getBoundingClientRect();
    const px = (e.clientX - r.left - sOffX) / sScale;
    const py = (e.clientY - r.top - sOffY) / sScale;
    if (px < 0 || px > p.w || py < 0 || py > p.h) return;
    _splitPhotoClick = {
      px,
      py,
      screenX: e.clientX - r.left,
      screenY: e.clientY - r.top,
    };
    const mk = document.createElement('div');
    mk.className = 'split-photo-marker';
    mk.textContent = _splitGcpNum;
    mk.style.left = `${_splitPhotoClick.screenX}px`;
    mk.style.top = `${_splitPhotoClick.screenY}px`;
    mk.id = `splitMk${_splitGcpNum}`;
    photoPane.appendChild(mk);
    _splitStep = 'map';
    document.getElementById('splitStepMsg').innerHTML =
      '<strong>Langkah 2:</strong> Klik lokasi yang <strong style="color:var(--in)">SAMA</strong> di peta';
    if (_splitMap) _splitMap.getContainer().style.cursor = 'crosshair';
  });

  // -- MAP PANE ------------------------------------------------
  const mapPane = document.getElementById('splitMapPane');
  let initLat = p.gcps.length > 0 ? p.gcps[0].lat : 0.5275;
  let initLng = p.gcps.length > 0 ? p.gcps[0].lng : 101.4713;
  const gp = state.photos.find((ph) => ph.georef && ph.bounds);
  if (gp) {
    initLat = (gp.bounds[0][0] + gp.bounds[1][0]) / 2;
    initLng = (gp.bounds[0][1] + gp.bounds[1][1]) / 2;
  }
  _splitMap = L.map(mapPane, {
    zoomControl: true,
  }).setView([initLat, initLng], 18);

  // ? Gunakan setSplitBasemap (bukan hardcode tileLayer)
  _splitBaseTile = null;
  _splitLabelTile = null;
  setSplitBasemap('satellite');
  if (p.gcps.length > 0) {
    p.gcps.forEach((g, i) => {
      L.circleMarker([g.lat, g.lng], {
        radius: 6,
        fillColor: '#f0a500',
        color: '#000',
        weight: 2,
        fillOpacity: 1,
      })
        .addTo(_splitMap)
        .bindPopup(`GCP ${i + 1}`);
    });
    _splitMap.setView([p.gcps[0].lat, p.gcps[0].lng], 18);
  }
  _splitMap.on('click', (e) => {
    if (_splitStep !== 'map' || !_splitPhotoClick) return;
    const lat = e.latlng.lat;
    const lng = e.latlng.lng;
    p.gcps.push({
      px: _splitPhotoClick.px,
      py: _splitPhotoClick.py,
      lat,
      lng,
      id: Date.now(),
    });
    renderGCPList();
    updateGCPStatus();
    renderPhotoList();
    updateStats();
    L.circleMarker([lat, lng], {
      radius: 7,
      fillColor: '#58a6ff',
      color: '#000',
      weight: 2,
      fillOpacity: 1,
    })
      .addTo(_splitMap)
      .bindPopup(`GCP ${_splitGcpNum}`);
    const mk = document.getElementById(`splitMk${_splitGcpNum}`);
    if (mk) mk.style.background = 'var(--ok)';
    _splitGcpNum++;
    _splitStep = 'photo';
    _splitPhotoClick = null;
    if (_splitMap) _splitMap.getContainer().style.cursor = '';
    const n = p.gcps.length;
    const badge = document.getElementById('splitGcpBadge');
    if (badge) badge.textContent = `${n} GCP`;
    const applyBtn = document.getElementById('btnSplitApply');
    if (applyBtn) applyBtn.disabled = n < 3;
    document.getElementById('splitStepMsg').innerHTML =
      `<strong>GCP ${n} tersimpan!</strong> ${n >= 3 ? '<span style="color:var(--ok)">Siap georeference ?</span>' : 'Klik titik berikutnya di foto'}`;
  });

  // ? PANEL BARU: Basemap Switcher + Lompat ke Koordinat
  const jumpPanel = document.createElement('div');
  jumpPanel.id = 'splitJumpPanel';
  jumpPanel.style.cssText = [
    'position:absolute',
    'top:50px',
    'left:50%',
    'transform:translateX(-50%)',
    'z-index:500',
    'display:flex',
    'flex-direction:column',
    'gap:5px',
    'pointer-events:auto',
    'min-width:460px',
  ].join(';');

  // Row 1 — Basemap switcher
  const bmapCfg = [
    {
      key: 'satellite',
      icon: '??',
      label: 'Satelit',
      title: 'ESRI World Imagery — Citra satelit resolusi tinggi',
    },
    {
      key: 'hybrid',
      icon: '??',
      label: 'Hybrid',
      title: 'Satelit + Label jalan, nama tempat, gedung',
    },
    {
      key: 'osm',
      icon: '??',
      label: 'OSM',
      title: 'OpenStreetMap — Peta lengkap dengan jalan & nama lokasi',
    },
    {
      key: 'street',
      icon: '??',
      label: 'Street',
      title: 'ESRI World Street Map — Mirip Google Maps',
    },
  ];
  const bmapRow = document.createElement('div');
  bmapRow.style.cssText = 'display:flex;gap:3px;justify-content:center';
  bmapCfg.forEach((cfg) => {
    const btn = document.createElement('button');
    btn.className = 'split-bmap-btn';
    btn.setAttribute('data-bmap', cfg.key);
    btn.title = cfg.title;
    btn.innerHTML = `${cfg.icon} ${cfg.label}`;
    btn.style.cssText = [
      'padding:5px 12px',
      'font-size:9px',
      'border-radius:5px',
      'cursor:pointer',
      'border:1px solid rgba(48,54,61,.85)',
      'background:rgba(13,17,23,.88)',
      'color:#8b9099',
      "font-family:'Space Mono',monospace",
      'transition:all .15s',
      'white-space:nowrap',
      'backdrop-filter:blur(6px)',
      'box-shadow:0 1px 4px rgba(0,0,0,.4)',
    ].join(';');
    btn.onclick = () => {
      setSplitBasemap(cfg.key);
    };
    bmapRow.appendChild(btn);
  });
  jumpPanel.appendChild(bmapRow);

  // Row 2 — Koordinat + EXIF
  const jumpRow = document.createElement('div');
  jumpRow.style.cssText = [
    'display:flex',
    'align-items:center',
    'gap:5px',
    'background:rgba(13,17,23,.93)',
    'border:1px solid rgba(48,54,61,.85)',
    'border-radius:8px',
    'padding:6px 10px',
    'backdrop-filter:blur(8px)',
    'box-shadow:0 2px 8px rgba(0,0,0,.5)',
  ].join(';');
  jumpRow.innerHTML =
    // Icon + label
    '<span style="font-size:9px;color:var(--mu);font-family:\'Space Mono\',monospace;white-space:nowrap;flex-shrink:0">?? Lompat ke:</span>' +
    // Lat
    '<input id="splitJumpLat" type="number" placeholder="Lat  (-90 ~ 90)" step="0.000001"' +
    ' title="Masukkan Latitude — atau paste \'lat, lng\' di sini sekaligus"' +
    ' style="width:140px;background:var(--s2);border:1px solid var(--bd);border-radius:4px;color:var(--tx);font-family:\'Space Mono\',monospace;font-size:9px;padding:4px 7px;outline:none;flex-shrink:0">' +
    // Lng
    '<input id="splitJumpLng" type="number" placeholder="Lng  (Bujur Timur)" step="0.000001"' +
    ' title="Masukkan Longitude (Bujur Timur)"' +
    ' style="width:150px;background:var(--s2);border:1px solid var(--bd);border-radius:4px;color:var(--tx);font-family:\'Space Mono\',monospace;font-size:9px;padding:4px 7px;outline:none;flex-shrink:0">' +
    // Go button
    '<button onclick="splitJumpToCoord()"' +
    ' title="Lompat ke koordinat (Enter)"' +
    ' style="padding:4px 12px;font-size:9px;border-radius:4px;border:1px solid var(--saw);background:rgba(90,158,53,.22);color:var(--saw2);cursor:pointer;font-family:\'Space Mono\',monospace;white-space:nowrap;font-weight:700;flex-shrink:0">? Go</button>' +
    // EXIF button
    '<button onclick="splitFillFromExif()"' +
    ' title="Baca GPS otomatis dari metadata EXIF foto DJI"' +
    ' style="padding:4px 10px;font-size:9px;border-radius:4px;border:1px solid rgba(88,166,255,.45);background:rgba(88,166,255,.12);color:var(--in);cursor:pointer;font-family:\'Space Mono\',monospace;white-space:nowrap;flex-shrink:0">? EXIF Auto</button>';

  // Enter ? jump
  jumpRow.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      splitJumpToCoord();
    }
  });
  jumpPanel.appendChild(jumpRow);

  // Row 3 — hint kecil
  const hintRow = document.createElement('div');
  hintRow.style.cssText =
    "text-align:center;font-size:8px;font-family:'Space Mono',monospace;color:rgba(125,133,144,.7);line-height:1.5";
  hintRow.innerHTML =
    '?? Bisa paste <b style="color:rgba(125,133,144,.9)">lat, lng</b> langsung di kolom Lat &nbsp;|&nbsp; Hybrid = Satelit + nama jalan &amp; lokasi';
  jumpPanel.appendChild(hintRow);
  mapPane.appendChild(jumpPanel);

  // Aktifkan tombol satellite (default)
  setTimeout(() => {
    document.querySelectorAll('.split-bmap-btn').forEach((b) => {
      if (b.getAttribute('data-bmap') === 'satellite') {
        b.style.background = 'rgba(90,158,53,.28)';
        b.style.borderColor = 'var(--saw)';
        b.style.color = 'var(--saw2)';
        b.style.fontWeight = '700';
      }
    });
  }, 60);

  // -- TOOLBAR BAWAH -----------------------------------------
  const toolbar = document.createElement('div');
  toolbar.style.cssText = [
    'position:absolute',
    'bottom:0',
    'left:0',
    'right:0',
    'background:rgba(13,17,23,.96)',
    'border-top:1px solid var(--bd)',
    'padding:7px 12px',
    'display:flex',
    'gap:7px',
    'align-items:center',
    'z-index:9999',
    'flex-wrap:wrap',
  ].join(';');
  toolbar.innerHTML = `<span style="font-size:10px;color:var(--mu);font-family:monospace"><span id="splitGcpBadge" style="color:var(--saw2)">${p.gcps.length} GCP</span></span><div style="flex:1"></div><button class="btn btn-sc btn-sm" onclick="resetSplitStep()">? Ulangi</button><button class="btn btn-sc btn-sm" onclick="clearSplitGCPs()">?? Reset GCP</button><button class="btn btn-pr btn-sm" id="btnSplitApply" onclick="applySplitGeoref()" ${p.gcps.length < 3 ? 'disabled' : ''}>?? Georeference</button><button class="btn btn-sc btn-sm" onclick="exitSplitView()">? Tutup</button>`;
  document.getElementById('splitWrap').appendChild(toolbar);
}

// ============================================================
// exitSplitView — OVERRIDE: cleanup _splitBaseTile & _splitLabelTile
// ============================================================
export function exitSplitView() {
  if (_splitMap) {
    try {
      _splitMap.remove();
    } catch {}
  }
  _splitMap = null;
  _splitBaseTile = null;
  _splitLabelTile = null;
  if (_splitJumpMarker) {
    try {
      _splitJumpMarker = null;
    } catch {}
  }
  _splitStep = 'photo';
  _splitPhotoClick = null;
  _splitGcpNum = 1;

  // Simpan layer yang sudah digambar
  const savedDrawnLayers = [];
  if (state.drawnItems) {
    state.drawnItems.eachLayer((l) => {
      savedDrawnLayers.push(l);
    });
  }
  const content = document.querySelector('.content');
  content.innerHTML =
    '<div id="mapPanel"></div>' +
    '<div id="imagePanel" style="position:absolute;top:0;left:0;width:100%;height:100%;' +
    'background:#060a10;overflow:hidden;cursor:crosshair;z-index:10;">' +
    '<div class="welcome" id="welcomeMsg">' +
    '<div class="welcome-icon">??</div>' +
    '<h2>DroneMap v3 Pro</h2>' +
    '<p>Upload foto drone, tandai GCP di objek yang kamu kenali, lakukan georeferencing.</p>' +
    '</div></div>';
  state.map = null;
  const hasGeoref = state.photos.some((ph) => ph.georef);
  if (hasGeoref) {
    const firstGeoref = state.photos.find((ph) => ph.georef && ph.bounds);
    if (firstGeoref) {
      const toGeo = buildAffine(firstGeoref.gcps);
      const c = toGeo(firstGeoref.w / 2, firstGeoref.h / 2);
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
      state.drawnItems = new L.FeatureGroup().addTo(state.map);
      state._treeLayer = L.featureGroup().addTo(state.map);
      savedDrawnLayers.forEach((l) => {
        try {
          state.drawnItems.addLayer(l);
        } catch {}
      });
      state.map.createPane('gcpPane');
      state.map.getPane('gcpPane').style.zIndex = 650;
      state.map.getPane('gcpPane').style.pointerEvents = 'none';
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
      state.photos.forEach((ph) => {
        if (ph.georef && ph.gcps.length >= 3) {
          const tg = buildAffine(ph.gcps);
          ph.overlay = createRotatedOverlay(ph, tg);
          if (ph.visible) {
            ph.overlay.addTo(state.map);
            ph.overlay._buildOfc();
          }
          ph.gcpLayer = L.featureGroup();
          ph.gcps.forEach((g, i) => {
            L.circleMarker([g.lat, g.lng], {
              radius: 7,
              fillColor: '#f0a500',
              color: '#000',
              weight: 2,
              fillOpacity: 1,
              pane: 'gcpPane',
            })
              .addTo(ph.gcpLayer)
              .bindPopup(`<b>${ph.name}</b><br>GCP ${i + 1}`);
          });
          const togGCP = document.getElementById('togGCP');
          if (togGCP && togGCP.checked) ph.gcpLayer.addTo(state.map);
        }
      });
      state.trees.forEach((t) => {
        addTreeMarker(t);
      });
      const allBounds = state.photos.filter((p) => p.georef && p.bounds).map((p) => p.bounds);
      if (allBounds.length > 0) {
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
      updateGcpCoverageBox();
      if (state._batasKebunIds.size > 0) {
        _rebuildBatasKebunPolygons();
        _updateBatasKebunInfoPanel();
      }
    }
  }
  const ph2 = getPhoto(state.currentPhotoId);
  if (ph2 && ph2.src) {
    showImagePanel();
    buildImagePanel(ph2);
  } else hideImagePanel();
  renderGCPList();
  updateGCPStatus();
}
