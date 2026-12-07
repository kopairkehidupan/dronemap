/**
 * Import waypoint dan track dari CSV/GeoJSON dengan deteksi format otomatis.
 */
import { state } from '../core/state.js';
import { showToast } from '../core/ui.js';
import {
  _garminDefs,
  _gpxEnsureMap,
  _gpxInitLayer,
  _gpxUpdateStats,
  addGpxTrack,
  renderGpxWaypointList,
} from './gpx.js';
import { _gpxAddMarker } from './gpx-session.js';
import { hideImagePanel } from '../photos/photos.js';

// ────────────────────────────────────────────────────────────
// HELPER: fit peta ke kumpulan titik {lat, lng|lon}
// ────────────────────────────────────────────────────────────
function _fitBounds(pts) {
  if (!state.map || !pts.length) return;
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => (p.lng !== undefined ? p.lng : p.lon));
  const mLa = Math.min.apply(null, lats);
  const xLa = Math.max.apply(null, lats);
  const mLn = Math.min.apply(null, lngs);
  const xLn = Math.max.apply(null, lngs);
  try {
    mLa === xLa && mLn === xLn
      ? state.map.setView([mLa, mLn], 17)
      : state.map.fitBounds(
          [
            [mLa, mLn],
            [xLa, xLn],
          ],
          {
            padding: [40, 40],
          },
        );
  } catch {}
}

// ────────────────────────────────────────────────────────────
// HELPER: tambah array waypoint ke peta via rAF chunk
// ────────────────────────────────────────────────────────────
function _addWptChunked(wpts, onDone) {
  if (!wpts.length) {
    if (onDone) onDone();
    return;
  }
  if (!state.map && true) _gpxEnsureMap(wpts[0].lat, wpts[0].lng);
  _gpxInitLayer();
  let i = 0;
  const C = 60;
  (function chunk() {
    const end = Math.min(i + C, wpts.length);
    for (; i < end; i++) _gpxAddMarker(wpts[i]);
    if (i < wpts.length) {
      requestAnimationFrame(chunk);
      return;
    }
    renderGpxWaypointList();
    _gpxUpdateStats();
    if (onDone) onDone();
  })();
}

// ────────────────────────────────────────────────────────────
// HELPER: parse satu baris CSV → array kolom (strip quotes)
// ────────────────────────────────────────────────────────────
function _parseCols(line) {
  return line.split(',').map((s) => s.replace(/^["'\s]+|["'\s]+$/g, ''));
}

// ════════════════════════════════════════════════════════════
// DETEKSI TIPE CSV — 'waypoint' | 'track'
// ════════════════════════════════════════════════════════════
function _detectCSVType(hdrs, dataLines) {
  const hdrsStr = hdrs.join(',');

  // Deteksi dari header (prioritas tertinggi)
  if (hdrs.length) {
    if (/\bsym\b|\bsymbol\b|\bwaypoint\b/.test(hdrsStr)) return 'waypoint';
    if (/\btrack\b|\broute\b|\bpath\b|\bline\b/.test(hdrsStr)) return 'track';
    // name,lat,lng (3 kolom, kolom pertama "name") → waypoint
    if (hdrs[0] === 'name' && hdrs.length === 3) return 'waypoint';
  }
  if (!dataLines.length) return 'waypoint';
  const cols = _parseCols(dataLines[0]);
  const c0 = cols[0];

  // Kolom pertama adalah angka (lat) → lat,lng format → waypoint
  if (!isNaN(parseFloat(c0)) && Math.abs(parseFloat(c0)) <= 90) return 'waypoint';

  // Kolom pertama string → track_name atau name
  // Heuristik: banyak baris dengan nilai kolom 0 yang sama → track
  if (dataLines.length >= 2) {
    const sample = dataLines.slice(0, Math.min(12, dataLines.length));
    const vals = sample.map((l) => _parseCols(l)[0]);
    const unique = vals.filter((v, i) => vals.indexOf(v) === i);
    // Jika < 60% unik → banyak nilai berulang → track
    if (unique.length / vals.length < 0.6) return 'track';
  }
  return 'waypoint'; // default
}

// ════════════════════════════════════════════════════════════
// CSV IMPORT — entry point, dispatch ke waypoint / track
// ════════════════════════════════════════════════════════════
export function _importCSV(content, filename) {
  const lines = content.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) {
    showToast(`⚠ File CSV kosong:\n${filename}`);
    return;
  }

  // Deteksi header: baris pertama berisi teks di kolom pertama?
  const hasHdr = /[a-zA-Z_]/.test(lines[0].split(',')[0]);
  const hdrs = hasHdr ? lines[0].split(',').map((h) => h.replace(/["'\s]/g, '').toLowerCase()) : [];
  const dataLines = hasHdr ? lines.slice(1) : lines;
  if (!dataLines.length) {
    showToast(`⚠ Tidak ada data di:\n${filename}`);
    return;
  }
  const type = _detectCSVType(hdrs, dataLines);
  if (type === 'track') _importTrackCSV(dataLines, hdrs, filename);
  else _importWaypointCSV(dataLines, hdrs, filename);
}

// ════════════════════════════════════════════════════════════
// WAYPOINT dari CSV
// Format: name,sym,lat,lng[,ele,desc] | name,lat,lng | lat,lng
// ════════════════════════════════════════════════════════════
function _importWaypointCSV(dataLines, hdrs, filename) {
  let nameIdx = -1;
  let symIdx = -1;
  let latIdx = -1;
  let lngIdx = -1;
  let eleIdx = -1;
  let descIdx = -1;
  hdrs.forEach((h, i) => {
    if (/^name|^label|^nama/.test(h) && nameIdx < 0) nameIdx = i;
    if (/^sym|^symbol/.test(h) && symIdx < 0) symIdx = i;
    if (/^lat/.test(h) && latIdx < 0) latIdx = i;
    if (/^lo[n|g]/.test(h) && lngIdx < 0) lngIdx = i;
    if (/^ele|^alt|^ketinggian/.test(h) && eleIdx < 0) eleIdx = i;
    if (/^desc|^note|^cmt|^ket/.test(h) && descIdx < 0) descIdx = i;
  });
  let added = 0;
  let skipped = 0;
  const newWpts = [];
  dataLines.forEach((line) => {
    const p = _parseCols(line);
    if (p.length < 2) {
      skipped++;
      return;
    }
    let lat;
    let lng;
    let name;
    let sym;
    let ele;
    let desc;
    if (latIdx >= 0 && lngIdx >= 0) {
      // Header tersedia dengan kolom lat/lng eksplisit
      lat = parseFloat(p[latIdx]);
      lng = parseFloat(p[lngIdx]);
      name = nameIdx >= 0 ? p[nameIdx] : '';
      sym = symIdx >= 0 ? p[symIdx] : 'Waypoint';
      ele = eleIdx >= 0 ? parseFloat(p[eleIdx]) : null;
      desc = descIdx >= 0 ? p[descIdx] : '';
    } else if (symIdx >= 0 && p.length >= 4) {
      // name, sym, lat, lng [, ele, desc]
      name = p[0];
      sym = p[1];
      lat = parseFloat(p[2]);
      lng = parseFloat(p[3]);
      ele = p[4] ? parseFloat(p[4]) : null;
      desc = p[5] || '';
    } else if (nameIdx >= 0 && p.length >= 3) {
      // name, lat, lng
      name = p[0];
      lat = parseFloat(p[1]);
      lng = parseFloat(p[2]);
      sym = 'Waypoint';
      ele = null;
      desc = '';
    } else {
      // lat, lng [, nama]
      lat = parseFloat(p[0]);
      lng = parseFloat(p[1]);
      name = p[2] || '';
      sym = 'Waypoint';
      ele = null;
      desc = '';
    }
    if (isNaN(lat) || isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      skipped++;
      return;
    }
    state._gpxWptId++;
    const wpt = {
      id: state._gpxWptId,
      lat,
      lng,
      name: name || `P-${String(state._gpxWptId).padStart(3, '0')}`,
      sym: sym || 'Waypoint',
      size: 24,
      ele: isNaN(ele) ? null : ele,
      time: '',
      desc: desc || '',
      cmt: '',
      showInPdf: true,
      marker: null,
    };
    state._gpxWaypoints.push(wpt);
    newWpts.push(wpt);
    added++;
  });
  if (!added) {
    showToast(`⚠ Tidak ada waypoint valid di:\n${filename}${skipped ? `\n${skipped} baris dilewati` : ''}`);
    return;
  }
  _addWptChunked(newWpts, () => {
    _fitBounds(newWpts);
    hideImagePanel();
    showToast(
      `✅ ${filename}\n📍 ${added} waypoint ditambahkan ke Sensus${skipped ? `\n⚠ ${skipped} baris dilewati` : ''}`,
    );
  });
}

// ════════════════════════════════════════════════════════════
// TRACK dari CSV
// Format: track_name,lat,lng[,ele] | lat,lng (single track)
// ════════════════════════════════════════════════════════════
function _importTrackCSV(dataLines, hdrs, filename) {
  const baseName = filename.replace(/\.[^.]+$/, '');
  let tIdx = -1;
  let latIdx = -1;
  let lngIdx = -1;
  let eleIdx = -1;
  hdrs.forEach((h, i) => {
    if (/track|route|name|label/.test(h) && tIdx < 0) tIdx = i;
    if (/^lat/.test(h) && latIdx < 0) latIdx = i;
    if (/^lo[n|g]/.test(h) && lngIdx < 0) lngIdx = i;
    if (/^ele|^alt/.test(h) && eleIdx < 0) eleIdx = i;
  });
  const tracks = {};
  const trackOrder = [];
  dataLines.forEach((line) => {
    const p = _parseCols(line);
    let tName;
    let lat;
    let lng;
    let ele;
    if (tIdx >= 0 && latIdx >= 0 && lngIdx >= 0) {
      tName = p[tIdx] || baseName;
      lat = parseFloat(p[latIdx]);
      lng = parseFloat(p[lngIdx]);
      ele = eleIdx >= 0 && p[eleIdx] ? parseFloat(p[eleIdx]) : null;
    } else if (p.length >= 3 && isNaN(parseFloat(p[0]))) {
      // track_name, lat, lng [, ele]
      tName = p[0] || baseName;
      lat = parseFloat(p[1]);
      lng = parseFloat(p[2]);
      ele = p[3] ? parseFloat(p[3]) : null;
    } else if (p.length >= 2) {
      // lat, lng — single track
      tName = baseName;
      lat = parseFloat(p[0]);
      lng = parseFloat(p[1]);
      ele = p[2] ? parseFloat(p[2]) : null;
    } else {
      return;
    }
    if (isNaN(lat) || isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    if (!tracks[tName]) {
      tracks[tName] = [];
      trackOrder.push(tName);
    }
    tracks[tName].push({
      lat,
      lon: lng,
      ele: isNaN(ele) ? null : ele,
    });
  });
  if (!trackOrder.length) {
    showToast(`⚠ Tidak ada track valid di:\n${filename}`);
    return;
  }
  const colors = ['#58a6ff', '#3fb950', '#f0a500', '#bc8cff', '#22d3ee', '#f85149', '#ff7043', '#ec407a'];
  const firstPt = tracks[trackOrder[0]][0];
  if (!state.map && true) _gpxEnsureMap(firstPt.lat, firstPt.lon);
  let added = 0;
  const allPts = [];
  trackOrder.forEach((name, idx) => {
    const pts = tracks[name];
    if (pts.length < 2) return;
    addGpxTrack({
      name,
      color: colors[idx % colors.length],
      points: pts,
      isRoute: false,
    });
    pts.forEach((pt) => {
      allPts.push({
        lat: pt.lat,
        lng: pt.lon,
      });
    });
    added++;
  });
  if (added) {
    _fitBounds(allPts);
    hideImagePanel();
    showToast(`✅ ${filename}\n〰 ${added} track ditambahkan ke Tab Ukur`);
  }
}

// ════════════════════════════════════════════════════════════
// GEOJSON IMPORT — auto-dispatch Point → waypoint, Line → track
// ════════════════════════════════════════════════════════════
function _importGeoJSON(content, filename) {
  let gj;
  try {
    gj = JSON.parse(content);
  } catch (e) {
    showToast(`❌ Gagal parse GeoJSON:\n${filename}\n${e.message}`);
    return;
  }
  const features = gj.features || (gj.type === 'Feature' ? [gj] : []);
  if (!features.length) {
    showToast(`⚠ Tidak ada feature di:\n${filename}`);
    return;
  }
  const ptFeats = [];
  const lnFeats = [];
  features.forEach((f) => {
    if (!f.geometry) return;
    const t = f.geometry.type;
    if (t === 'Point') ptFeats.push(f);
    else if (t === 'LineString' || t === 'MultiLineString') lnFeats.push(f);
  });
  if (!ptFeats.length && !lnFeats.length) {
    showToast(
      `⚠ Tidak ada Point/LineString di:\n${filename}\nTipe geometry yang ditemukan: ${features
        .map((f) => (f.geometry ? f.geometry.type : 'null'))
        .filter((v, i, a) => a.indexOf(v) === i)
        .join(', ')}`,
    );
    return;
  }

  // ── KRITIS: Init peta dari koordinat pertama yang tersedia ──
  // addGpxTrack() dan _gpxInitLayer() perlu map & drawnItems sudah ada.
  // Tanpa ini, tracks diam-diam gagal saat map belum diinisialisasi.
  if (!state.map && true) {
    let _initC = null;
    if (ptFeats.length) {
      const _c0 = ptFeats[0].geometry.coordinates;
      _initC = {
        lat: parseFloat(_c0[1]),
        lng: parseFloat(_c0[0]),
      };
    } else {
      const _lc =
        lnFeats[0].geometry.type === 'MultiLineString'
          ? lnFeats[0].geometry.coordinates[0][0]
          : lnFeats[0].geometry.coordinates[0];
      _initC = {
        lat: parseFloat(_lc[1]),
        lng: parseFloat(_lc[0]),
      };
    }
    if (_initC && !isNaN(_initC.lat) && !isNaN(_initC.lng)) {
      _gpxEnsureMap(_initC.lat, _initC.lng);
    }
  }
  if (ptFeats.length) _importWaypointGeoJSON(ptFeats, filename);
  if (lnFeats.length) _importTrackGeoJSON(lnFeats, filename);
}

function _importWaypointGeoJSON(features, filename) {
  const validSyms = Object.keys(_garminDefs).filter((k) => k !== '_default');
  const newWpts = [];
  let skipped = 0;
  features.forEach((f) => {
    const c = f.geometry.coordinates;
    const lng = parseFloat(c[0]);
    const lat = parseFloat(c[1]);
    if (isNaN(lat) || isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      skipped++;
      return;
    }
    const p = f.properties || {};
    let sym = p.sym || p.symbol || p.SYM || 'Waypoint';
    if (validSyms.length && !validSyms.includes(sym)) sym = 'Waypoint';
    state._gpxWptId++;
    const wpt = {
      id: state._gpxWptId,
      lat,
      lng,
      name: p.name || p.NAME || p.label || p.NAMA || `P-${String(state._gpxWptId).padStart(3, '0')}`,
      sym,
      size: parseInt(p.size || p.size_px || 24) || 24,
      ele: p.elevation != null ? parseFloat(p.elevation) : c[2] != null ? parseFloat(c[2]) : null,
      time: p.time || '',
      desc: p.desc || p.description || p.catatan || '',
      cmt: '',
      showInPdf: true,
      marker: null,
    };
    state._gpxWaypoints.push(wpt);
    newWpts.push(wpt);
  });
  if (!newWpts.length) {
    showToast(`⚠ Tidak ada waypoint valid di:\n${filename}${skipped ? `\n${skipped} feature dilewati` : ''}`);
    return;
  }
  _addWptChunked(newWpts, () => {
    _fitBounds(newWpts);
    hideImagePanel();
    showToast(
      `✅ ${filename}\n📍 ${newWpts.length} waypoint ditambahkan ke Sensus${skipped ? `\n⚠ ${skipped} dilewati` : ''}`,
    );
  });
}

function _importTrackGeoJSON(features, filename) {
  const colors = ['#58a6ff', '#3fb950', '#f0a500', '#bc8cff', '#22d3ee', '#f85149', '#ff7043', '#ec407a'];
  let added = 0;
  const allPts = [];
  features.forEach((f, idx) => {
    const p = f.properties || {};
    const col = p.color || p.colour || colors[idx % colors.length];
    const name = p.name || p.NAME || p.label || `Track ${idx + 1}`;
    const w = parseFloat(p.thickness || p.width || 3.5) || 3.5;
    const coordSets =
      f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
    coordSets.forEach((coords, si) => {
      const pts = coords.map((c) => ({
        lat: c[1],
        lon: c[0],
        ele: c[2] || null,
      }));
      if (pts.length < 2) return;
      const tName = coordSets.length > 1 ? `${name} (${si + 1})` : name;
      addGpxTrack({
        name: tName,
        color: col,
        width: w,
        points: pts,
        isRoute: !!(p.is_route || p.isRoute),
      });
      pts.forEach((pt) => {
        allPts.push({
          lat: pt.lat,
          lng: pt.lon,
        });
      });
      added++;
    });
  });
  if (added) {
    _fitBounds(allPts);
    hideImagePanel();
    showToast(`✅ ${filename}\n〰 ${added} track ditambahkan ke Tab Ukur`);
  }
}

export function importWptTrkFiles(files) {
  if (!files || !files.length) return;
  Array.prototype.forEach.call(files, (file) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const ext = file.name.toLowerCase().split('.').pop();
      if (ext === 'csv' || ext === 'txt') _importCSV(ev.target.result, file.name);
      else if (ext === 'geojson' || ext === 'json') _importGeoJSON(ev.target.result, file.name);
      else showToast(`⚠ Format tidak dikenal:\n${file.name}\nGunakan .csv, .geojson, atau .json`);
    };
    reader.onerror = () => {
      showToast(`❌ Gagal baca: ${file.name}`);
    };
    reader.readAsText(file, 'utf-8');
  });
}

// ════════════════════════════════════════════════════════════
// INJECT UI ke Tab Import — setelah seksi GPX
// ════════════════════════════════════════════════════════════
function _injectUI() {
  const gpxSec = document.getElementById('_gpxImportSec');
  if (!gpxSec) {
    setTimeout(_injectUI, 250);
    return;
  }
  if (document.getElementById('_wptTrkImportSec')) return;
  const sec = document.createElement('div');
  sec.className = 's-sec';
  sec.id = '_wptTrkImportSec';
  sec.innerHTML = [
    '<div class="s-ttl" style="color:var(--saw2)">',
    '📄 CSV / GeoJSON — Waypoint &amp; Track',
    '</div>',
    '<div class="ibox" style="margin-bottom:9px;border-left-color:var(--saw2)">',
    'Import <b>waypoint</b> (📍 titik) dan <b>track</b> (〰 jalur)',
    ' dari file CSV atau GeoJSON.<br>',
    'Auto-detect format &amp; tipe — pilih banyak file sekaligus.',
    '</div>',
    '<button',
    ' onclick="document.getElementById(\'_wptTrkFileInput\').click()"',
    ' style="width:100%;padding:12px;border-radius:8px;border:none;',
    'font-size:12px;font-weight:700;cursor:pointer;letter-spacing:.02em;',
    'background:linear-gradient(135deg,#1b5e20,#2e7d32,#388e3c);',
    'color:#fff;margin-bottom:9px;box-shadow:0 2px 8px rgba(0,0,0,.35);',
    'transition:filter .15s"',
    ' onmouseover="this.style.filter=\'brightness(1.12)\'"',
    ' onmouseout="this.style.filter=\'\'"',
    '>',
    '📄 Import CSV / GeoJSON (Waypoint &amp; Track)',
    '</button>',
    '<input type="file" id="_wptTrkFileInput"',
    ' accept=".csv,.geojson,.json,.txt" multiple style="display:none">',
    '<div style="background:var(--s2);border:1px solid var(--bd);border-radius:6px;',
    "padding:9px 11px;font-size:8px;font-family:'Space Mono',monospace;",
    'color:var(--mu);line-height:2.1">',
    '<div style="margin-bottom:3px;color:var(--saw2);font-size:7px;',
    'text-transform:uppercase;letter-spacing:.06em">Format CSV</div>',
    '<b style="color:var(--tx)">Waypoint:</b> name, sym, lat, lng [, ele, desc]<br>',
    '<b style="color:var(--tx)">Waypoint:</b> name, lat, lng<br>',
    '<b style="color:var(--tx)">Waypoint:</b> lat, lng<br>',
    '<b style="color:var(--tx)">Track:&nbsp;&nbsp;</b> track_name, lat, lng [, ele]<br>',
    '<div style="margin-top:5px;margin-bottom:3px;color:var(--in);font-size:7px;',
    'text-transform:uppercase;letter-spacing:.06em">Format GeoJSON</div>',
    '<b style="color:var(--in)">Point</b> → Waypoint (Sensus + basemap)<br>',
    '<b style="color:var(--in)">LineString</b> → Track (Tab Ukur + basemap)<br>',
    '<span style="color:var(--saw2)">✓ Bisa campuran Point &amp; Line dalam 1 file</span>',
    '</div>',
  ].join('');
  gpxSec.parentNode.insertBefore(sec, gpxSec.nextSibling);
  document.getElementById('_wptTrkFileInput').addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length) {
      importWptTrkFiles(e.target.files);
      e.target.value = '';
    }
  });
  console.log('[DroneMap] ✅ CSV/GeoJSON Waypoint+Track import UI terpasang');
}

/** Inisialisasi modul gpx/gpx-import: listener dan suntikan UI. */
export function initGpxGpxImport() {
  setTimeout(_injectUI, 700);
}
