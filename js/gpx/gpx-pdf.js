/**
 * Nama kustom simbol GPX untuk legenda/statistik PDF.
 */
import { state } from '../core/state.js';
import { _garminDefs, _gpxSymCSS, _gpxSymToStatus } from './gpx.js';

export function _gpxAddTempTrees() {
  const added = [];
  (state._gpxWaypoints || []).forEach((wpt) => {
    const def = _garminDefs[wpt.sym] || _garminDefs['_default'];
    const customName = (state._gpxSymLegend[wpt.sym] || '').trim();
    const t = {
      id: `gpx_${wpt.id}`,
      lat: wpt.lat,
      lng: wpt.lng,
      no: wpt.name,
      block: customName || wpt.sym,
      status: _gpxSymToStatus(wpt.sym),
      note: wpt.sym,
      marker: null,
      _fromGpx: true,
      _gpxSym: wpt.sym,
      _gpxColor: def.bg,
      _gpxSize: wpt.size || 24,
      _gpxLabel: customName || wpt.sym,
    };
    state.trees.push(t);
    added.push(t.id);
  });
  return added;
}

export function _gpxSymInput(el) {
  const sym = el.dataset.sym;
  if (!sym) return;
  state._gpxSymLegend[sym] = el.value;
  const uid = el.dataset.uid;
  const prev = document.getElementById(`${uid}_p`);
  if (prev) prev.textContent = el.value || sym;
}

export function _renderGpxSymNames() {
  const el = document.getElementById('_gpxSymNameList');
  if (!el) return;
  const syms = {};
  (state._gpxWaypoints || []).forEach((w) => {
    if (!syms[w.sym]) {
      const def = _garminDefs[w.sym] || _garminDefs['_default'];
      syms[w.sym] = {
        n: 0,
        color: def.bg,
        bd: def.bd,
      };
    }
    syms[w.sym].n++;
  });
  const keys = Object.keys(syms);
  if (!keys.length) {
    el.innerHTML =
      '<div style="padding:12px 0;text-align:center;font-size:9px;color:var(--mu);line-height:1.9">' +
      'Belum ada waypoint GPX.<br>' +
      '<span style="font-size:8px;font-family:\'Space Mono\',monospace">Import .gpx dari tab ?? Import.</span>' +
      '</div>';
    return;
  }
  el.innerHTML = keys
    .map((sym) => {
      const s = syms[sym];
      const cur = state._gpxSymLegend[sym] || '';

      // UID pendek berbasis hash sym (huruf+angka saja, aman untuk id HTML)
      const hash = Math.abs(sym.split('').reduce((h, c) => ((h << 5) - h + c.charCodeAt(0)) | 0, 0));
      const uid = `_gn${hash}`;

      // FIX: nilai sym disimpan di data-attribute, bukan di-embed langsung ke JS string
      const symSafe = sym.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const curSafe = cur.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
      const css = _gpxSymCSS(sym);
      return (
        // Icon simbol
        // Input area
        // FIX: oninput memakai window._gpxSymInput(this) — tidak ada string sym di dalam JS
        // ? sym ada di data-attribute, aman!
        // ? tidak ada escape hell
        // Preview badge — update live via _gpxSymInput
        `<div style="display:flex;align-items:center;gap:7px;margin-bottom:4px;padding:6px 9px;background:var(--s2);border:1px solid var(--bd);border-left:3px solid ${s.color};border-radius:6px"><span style="display:inline-block;width:13px;height:13px;flex-shrink:0;border:1.5px solid ${s.bd};${css}" title="${symSafe}"></span><div style="flex:1;min-width:0"><div style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace;margin-bottom:2px">${symSafe} <span style="color:${s.color}">× ${s.n}</span></div><input id="${uid}" type="text" data-sym="${symSafe}" data-uid="${uid}" placeholder="${symSafe}" value="${curSafe}" oninput="window._gpxSymInput(this)" style="width:100%;background:var(--sf);border:1px solid var(--bd);border-radius:4px;color:var(--tx);font-size:10px;padding:3px 7px;outline:none;box-sizing:border-box;transition:border-color .15s" onfocus="this.style.borderColor='var(--saw)'" onblur="this.style.borderColor='var(--bd)'"></div><div id="${uid}_p" style="font-size:8px;font-family:'Space Mono',monospace;color:${s.color};background:${s.color}22;padding:1px 8px;border-radius:8px;border:1px solid ${s.color}44;white-space:nowrap;max-width:88px;overflow:hidden;text-overflow:ellipsis;flex-shrink:0">${(cur || sym).replace(/</g, '&lt;')}</div></div>`
      );
    })
    .join('');
}

// -- FIX #2: Inject section SETELAH pengaturan Inset Peta ------
export function _injectGpxNameSection() {
  // Jika section sudah ada, refresh saja
  const existing = document.getElementById('_gpxSymNameSec');
  if (existing) {
    _renderGpxSymNames();
    return;
  }
  const scrollDiv = document.querySelector('#pdfModal [style*="overflow-y:auto"]');
  if (!scrollDiv) return;
  const sec = document.createElement('div');
  sec.id = '_gpxSymNameSec';
  sec.style.cssText = 'margin-bottom:14px;padding-bottom:13px;border-bottom:1px solid var(--bd)';
  sec.innerHTML =
    // Header
    '<div style="display:flex;align-items:center;gap:7px;margin-bottom:5px">' +
    '<span style="font-size:9px;font-weight:700;color:var(--pu);text-transform:uppercase;letter-spacing:.07em">' +
    '?? Nama Simbol GPX di PDF' +
    '</span>' +
    "<span style=\"font-size:7px;color:var(--mu);font-family:'Space Mono',monospace;" +
    'background:rgba(188,140,255,.1);border:1px solid rgba(188,140,255,.25);' +
    'padding:1px 7px;border-radius:8px">' +
    'Statistik + Tabel Sensus' +
    '</span>' +
    '</div>' +
    // Info box
    '<div style="font-size:9px;color:var(--mu);line-height:1.65;margin-bottom:7px;' +
    'padding:6px 9px;background:rgba(188,140,255,.05);border:1px solid rgba(188,140,255,.2);border-radius:6px">' +
    'Ketik nama kustom untuk setiap jenis simbol Garmin.<br>' +
    '?? Contoh: <b style="color:var(--pu)">Flag, Green</b> ? <b style="color:var(--saw2)">Tanaman Normal</b>' +
    '</div>' +
    // List editor
    '<div id="_gpxSymNameList" style="max-height:190px;overflow-y:auto;' +
    'background:var(--s2);border:1px solid var(--bd);border-radius:7px;padding:8px 9px"></div>' +
    // Tombol Reset + Refresh
    '<div style="margin-top:5px;display:flex;gap:5px">' +
    '<button onclick="resetGpxSymLegend()"' +
    ' style="flex:1;padding:4px 0;font-size:8px;border-radius:4px;border:1px solid var(--bd);' +
    "background:var(--s2);color:var(--mu);cursor:pointer;font-family:'Space Mono',monospace\">" +
    '? Reset Semua Nama' +
    '</button>' +
    '<button onclick="window._renderGpxSymNames()"' +
    ' style="flex:1;padding:4px 0;font-size:8px;border-radius:4px;' +
    'border:1px solid rgba(188,140,255,.4);background:rgba(188,140,255,.08);' +
    "color:var(--pu);cursor:pointer;font-family:'Space Mono',monospace\">" +
    '? Refresh' +
    '</button>' +
    '</div>';

  // FIX #2: Cari elemen Inset Peta lalu sisipkan SETELAH-nya.
  // Strategi: cari div/label yang textContent mengandung "inset" (case-insensitive),
  // ambil parent container-nya, sisipkan sec setelah container itu.
  let insertAfter = null;
  const allChildren = Array.prototype.slice.call(scrollDiv.children);
  for (let i = 0; i < allChildren.length; i++) {
    const child = allChildren[i];
    const txt = (child.textContent || '').toLowerCase();
    if (txt.includes('inset')) {
      insertAfter = child;
      // tidak break — ambil yang paling bawah jika ada beberapa
    }
  }
  if (insertAfter && insertAfter.nextSibling) {
    // Sisipkan tepat setelah blok Inset Peta
    scrollDiv.insertBefore(sec, insertAfter.nextSibling);
  } else if (insertAfter) {
    // Inset Peta adalah anak terakhir — append setelahnya
    scrollDiv.appendChild(sec);
  } else {
    // Fallback: Inset Peta tidak ditemukan ? append di akhir
    scrollDiv.appendChild(sec);
  }
  _renderGpxSymNames();
}

// @module gpx/gpx-pdf
/** Kosongkan semua nama kustom simbol GPX untuk PDF. */
export function resetGpxSymLegend() {
  state._gpxSymLegend = {};
  _renderGpxSymNames();
}

/** Inisialisasi modul gpx/gpx-pdf: listener dan suntikan UI. */
export function initGpxGpxPdf() {
  if (!state._gpxSymLegend) state._gpxSymLegend = {};
  if (!state._gpxSymLegend) state._gpxSymLegend = {};
}
