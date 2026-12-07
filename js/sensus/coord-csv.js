/**
 * Impor koordinat dari CSV (derajat desimal atau DMS) menjadi polygon Batas Kebun, blok, garis, atau titik; termasuk template CSV.
 */
import { state } from '../core/state.js';
import { safeDownload, showToast } from '../core/ui.js';
import { _importCSV } from '../gpx/gpx-import.js';
import { _initMapAtLatLng, importMeasuresFromGeoJSON } from './import.js';

const COORD_HEMI_LAT = {
  N: 1,
  U: 1,
  LU: 1,
  S: -1,
  LS: -1,
};

const COORD_HEMI_LNG = {
  E: 1,
  T: 1,
  BT: 1,
  W: -1,
  B: -1,
  BB: -1,
};

const COORD_COLS = {
  lat: /lat|lintang/,
  lng: /lon|lng|bujur/,
  grup: /grup|group|polygon|keterangan/,
  nama: /nama|name|label|pal/,
  tipe: /tipe|type|jenis/,
};

/**
 * Ubah satu sel koordinat menjadi derajat desimal.
 * Contoh yang dikenali: 1.0209 | 1,0209 | -1.0209 | 1° 1' 15,28" LU | 101 0 40.91 E | 101°0.68' BT
 * Mengembalikan NaN bila format/rentang tidak valid.
 */
export function parseCoordinate(raw, axis) {
  if (raw == null) return NaN;
  const s = String(raw).trim().toUpperCase();
  if (!s) return NaN;
  const hemis = axis === 'lat' ? COORD_HEMI_LAT : COORD_HEMI_LNG;
  let sign = 1;
  const letters = s.replace(/[^A-Z]/g, '');
  if (letters) {
    if (!(letters in hemis)) return NaN;
    sign = hemis[letters];
  }
  if (/^[-−–]/.test(s)) sign *= -1;
  const nums = s.match(/\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length > 3) return NaN;
  const [deg, min = 0, sec = 0] = nums.map((n) => parseFloat(n.replace(',', '.')));
  if (min >= 60 || sec >= 60) return NaN;
  const value = sign * (deg + min / 60 + sec / 3600);
  return Math.abs(value) <= (axis === 'lat' ? 90 : 180) ? value : NaN;
}

/** Parser CSV (RFC 4180): kutip ganda, "" sebagai kutip literal, pemisah terdeteksi otomatis. */
export function parseCsvRows(text) {
  const src = text.replace(/^﻿/, '');
  const first = src.split(/\r?\n/).find((l) => l.trim()) || '';
  const count = (ch) => {
    let quoted = false;
    let n = 0;
    for (const c of first) {
      if (c === '"') quoted = !quoted;
      else if (c === ch && !quoted) n++;
    }
    return n;
  };
  const delim = count(';') > count(',') ? ';' : count('\t') > count(',') ? '\t' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Cari baris header (boleh 2 baris, mis. "Koordinat Geografis" di atas "Bujur | Lintang"). */
function findCoordHeader(rows) {
  const width = Math.max(...rows.slice(0, 6).map((r) => r.length));
  for (let last = 0; last < Math.min(rows.length, 6); last++) {
    const names = [];
    for (let c = 0; c < width; c++) {
      let merged = '';
      for (let r = 0; r <= last; r++)
        merged += ` ${(rows[r][c] || '').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      names.push(merged.trim());
    }
    const idx = {};
    for (const key of Object.keys(COORD_COLS)) {
      const found = names.findIndex(
        (n, i) => n && COORD_COLS[key].test(n) && !Object.values(idx).includes(i),
      );
      if (found >= 0) idx[key] = found;
    }
    if (idx.lat !== undefined && idx.lng !== undefined)
      return {
        idx,
        dataStart: last + 1,
      };
  }
  return null;
}

/** Normalisasi nilai kolom `tipe` menjadi batas | blok | garis | titik. */
function normalizeCoordType(v, fallback) {
  const t = (v || '').toLowerCase();
  if (/batas/.test(t)) return 'batas';
  if (/blok|polygon|poligon/.test(t)) return 'blok';
  if (/garis|line|jalan|sungai|track/.test(t)) return 'garis';
  if (/titik|point|pal|wpt|waypoint/.test(t)) return 'titik';
  return fallback;
}

/**
 * Baris CSV → daftar grup { nama, tipe, points:[{name,lat,lng}] }.
 * Titik berurutan yang sama dibuang, dan titik penutup polygon (sama dengan titik pertama) dihapus.
 */
export function parseCoordRows(rows, defaultType, fileLabel) {
  const header = findCoordHeader(rows);
  if (!header)
    return {
      error: 'Kolom lintang/bujur tidak ditemukan di baris header.',
    };
  const { idx, dataStart } = header;
  const groups = new Map();
  let skipped = 0;
  rows.slice(dataStart).forEach((r) => {
    const lat = parseCoordinate(r[idx.lat], 'lat');
    const lng = parseCoordinate(r[idx.lng], 'lng');
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      skipped++;
      return;
    }
    const grup = ((idx.grup !== undefined && r[idx.grup]) || '').trim() || fileLabel;
    const tipe = normalizeCoordType(idx.tipe !== undefined ? r[idx.tipe] : '', defaultType);
    const key = `${grup}\u0000${tipe}`;
    if (!groups.has(key))
      groups.set(key, {
        nama: grup,
        tipe,
        points: [],
      });
    const g = groups.get(key);
    const prev = g.points[g.points.length - 1];
    if (prev && Math.abs(prev.lat - lat) < 1e-9 && Math.abs(prev.lng - lng) < 1e-9) return;
    g.points.push({
      name: ((idx.nama !== undefined && r[idx.nama]) || '').trim(),
      lat,
      lng,
    });
  });
  const list = [];
  groups.forEach((g) => {
    const p = g.points;
    if (g.tipe === 'batas' || g.tipe === 'blok') {
      if (
        p.length > 1 &&
        Math.abs(p[0].lat - p[p.length - 1].lat) < 1e-9 &&
        Math.abs(p[0].lng - p[p.length - 1].lng) < 1e-9
      )
        p.pop();
      if (p.length < 3) {
        skipped += p.length;
        return;
      }
    } else if (g.tipe === 'garis' && p.length < 2) {
      skipped += p.length;
      return;
    }
    list.push(g);
  });
  return {
    groups: list,
    skipped,
  };
}

/** Grup polygon/garis → fitur GeoJSON yang dibaca importMeasuresFromGeoJSON. */
export function buildCoordFeatures(groups) {
  const features = [];
  groups.forEach((g) => {
    const xy = g.points.map((p) => [p.lng, p.lat]);
    if (g.tipe === 'garis') {
      features.push({
        type: 'Feature',
        properties: {
          label: g.nama,
        },
        geometry: {
          type: 'LineString',
          coordinates: xy,
        },
      });
    } else if (g.tipe !== 'titik') {
      const props = {
        label: g.nama,
      };
      if (g.tipe === 'batas') props.feature_type = 'batas_kebun';
      features.push({
        type: 'Feature',
        properties: props,
        geometry: {
          type: 'Polygon',
          coordinates: [[...xy, xy[0]]],
        },
      });
    }
  });
  return features;
}

/** Baca file sebagai UTF-8; bila bukan UTF-8 sah (mis. ° tersimpan 1 byte), pakai Windows-1252. */
function readCoordFileText(file) {
  return file.arrayBuffer().then((buf) => {
    try {
      return new TextDecoder('utf-8', {
        fatal: true,
      }).decode(buf);
    } catch {
      return new TextDecoder('windows-1252').decode(buf);
    }
  });
}

/** Alur utama: baca CSV → parse → tambahkan ke peta (polygon/garis via GeoJSON, titik via waypoint). */
export function importCoordCsvFile(file) {
  if (!file) return;
  const sel = document.getElementById('_ccType');
  const defaultType = sel ? sel.value : 'batas';
  readCoordFileText(file)
    .then((text) => {
      const parsed = parseCoordRows(parseCsvRows(text), defaultType, file.name.replace(/\.[^.]+$/, ''));
      if (parsed.error) {
        showToast(`❌ ${parsed.error}\nGunakan template CSV dari tombol unduh.`);
        return;
      }
      if (!parsed.groups.length) {
        showToast(`⚠ Tidak ada koordinat valid di ${file.name}.\n${parsed.skipped} baris dilewati.`);
        return;
      }
      const first = parsed.groups[0].points[0];
      if (!state.map) _initMapAtLatLng(first.lat, first.lng);
      const features = buildCoordFeatures(parsed.groups);
      if (features.length) {
        const blob = new Blob(
          [
            JSON.stringify({
              type: 'FeatureCollection',
              features,
            }),
          ],
          {
            type: 'application/json',
          },
        );
        importMeasuresFromGeoJSON(new File([blob], 'koordinat.geojson'));
      }
      const waypoints = parsed.groups.filter((g) => g.tipe === 'titik').flatMap((g) => g.points);
      if (waypoints.length) {
        const lines = waypoints.map(
          (p, i) => `"${(p.name || `P-${i + 1}`).replace(/"/g, '')}",Waypoint,${p.lat},${p.lng}`,
        );
        _importCSV(`name,sym,lat,lng\n${lines.join('\n')}`, file.name);
      }
      const all = parsed.groups.flatMap((g) => g.points);
      const lats = all.map((p) => p.lat);
      const lngs = all.map((p) => p.lng);
      state.map.fitBounds(
        [
          [Math.min(...lats), Math.min(...lngs)],
          [Math.max(...lats), Math.max(...lngs)],
        ],
        {
          padding: [40, 40],
        },
      );
      const polys = features.filter((f) => f.geometry.type === 'Polygon').length;
      const lns = features.length - polys;
      const parts = [];
      if (polys) parts.push(`${polys} polygon`);
      if (lns) parts.push(`${lns} garis`);
      if (waypoints.length) parts.push(`${waypoints.length} titik`);
      setTimeout(() => {
        showToast(
          `✅ Koordinat CSV: ${parts.join(', ')} ditambahkan${parsed.skipped ? `\n⚠ ${parsed.skipped} baris dilewati (koordinat tidak terbaca)` : ''}`,
        );
      }, 400);
    })
    .catch((e) => showToast(`❌ Gagal membaca CSV: ${e.message}`));
}

/** Unduh template CSV (contoh DMS dan desimal; hapus baris contoh sebelum mengisi data sendiri). */
function downloadCoordCsvTemplate() {
  const rows = [
    'grup,tipe,nama,lintang,bujur',
    'CONTOH DMS (hapus),batas,P1,"1° 1\' 15,28"" LU","101° 0\' 40,91"" BT"',
    'CONTOH DMS (hapus),batas,P2,"1° 1\' 15,22"" LU","101° 0\' 44,05"" BT"',
    'CONTOH DMS (hapus),batas,P3,"1° 1\' 11,00"" LU","101° 0\' 44,10"" BT"',
    'CONTOH DESIMAL (hapus),blok,A1,1.020911,101.011365',
    'CONTOH DESIMAL (hapus),blok,A2,1.020895,101.012240',
    'CONTOH DESIMAL (hapus),blok,A3,1.019800,101.012260',
  ];
  safeDownload(`﻿${rows.join('\r\n')}\r\n`, 'text/csv;charset=utf-8', 'template_koordinat_dronemap.csv');
}

/** Sisipkan seksi "Koordinat CSV" ke tab Import. */
function injectCoordCsvUI() {
  const body = document.querySelector('#tab-import .sbody');
  if (!body || document.getElementById('_ccFile')) return;
  const sec = document.createElement('div');
  sec.className = 's-sec';
  sec.innerHTML = [
    '<div class="s-ttl">🧭 Koordinat dari CSV (Derajat / DMS)</div>',
    '<div class="ibox" style="margin-bottom:8px">',
    'Unggah titik koordinat dari CSV. Format <b>derajat desimal</b> (1.0209) maupun ',
    '<b>derajat-menit-detik</b> (1° 1\' 15,28" LU) bisa langsung ditempel.',
    '</div>',
    '<label style="font-size:9px;color:var(--mu)">Hasil impor</label>',
    '<select id="_ccType" class="sel" style="width:100%;margin:3px 0 8px">',
    '<option value="batas">Batas Kebun (polygon)</option>',
    '<option value="blok">Polygon blok (tab Ukur)</option>',
    '<option value="garis">Garis (jalan / sungai)</option>',
    '<option value="titik">Titik (waypoint)</option>',
    '</select>',
    '<button class="btn btn-sc btn-full" id="_ccTemplate" style="margin-bottom:6px">⬇ Unduh Template CSV</button>',
    '<button class="btn btn-sc btn-full" id="_ccUpload">🧭 Import CSV Koordinat</button>',
    '<input type="file" id="_ccFile" accept=".csv,.txt" style="display:none">',
    '<div style="font-size:9px;color:var(--mu);margin-top:5px;font-family:\'Space Mono\',monospace;line-height:1.7">',
    'Kolom: <b>grup</b>, tipe, nama, <b>lintang</b>, <b>bujur</b><br>',
    'Baris dengan <b>grup</b> sama menjadi satu polygon/garis.<br>',
    'Kolom tipe (opsional): batas | blok | garis | titik.',
    '</div>',
  ].join('');
  body.appendChild(sec);
  document.getElementById('_ccTemplate').addEventListener('click', downloadCoordCsvTemplate);
  document
    .getElementById('_ccUpload')
    .addEventListener('click', () => document.getElementById('_ccFile').click());
  document.getElementById('_ccFile').addEventListener('change', (e) => {
    if (e.target.files[0]) {
      importCoordCsvFile(e.target.files[0]);
      e.target.value = '';
    }
  });
}

/** Inisialisasi modul sensus/coord-csv: listener dan suntikan UI. */
export function initSensusCoordCsv() {
  injectCoordCsvUI();
}
