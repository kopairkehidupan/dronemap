/**
 * Modal pengaturan laporan PDF: pilih blok, style per blok, area, legenda.
 */
import { _layerTypes, _pdfColorSwatches, _pdfShowLabels, state } from '../core/state.js';
import { showToast } from '../core/ui.js';
import { fmtLen } from '../export/export.js';
import { _injectGpxNameSection } from '../gpx/gpx-pdf.js';
import { _getBkColor } from '../measure/batas-kebun.js';
import { generateDroneMapPDF } from './pdf-generate.js';
import { _mspInjectUI } from './pdf-scale.js';

export function _initPdfStyleSwatches() {
  function makeSwatch(containerId, currentColor, onSelect) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = _pdfColorSwatches
      .map((c) => {
        const sel = c === currentColor ? ` box-shadow:0 0 0 2px #fff,0 0 0 3.5px ${c};` : '';
        return `<div onclick="${onSelect}('${c}')" title="${c}" style="width:14px;height:14px;border-radius:3px;background:${c};cursor:pointer;border:1px solid rgba(255,255,255,.25);flex-shrink:0;${sel}"></div>`;
      })
      .join('');
  }
  makeSwatch('batasColorSwatches', state._pdfBatasColor, 'setPdfBatasColor');
  makeSwatch('labelColorSwatches', state._pdfLabelColor, 'setPdfLabelColor');
}

export function setPdfBatasColor(hex) {
  state._pdfBatasColor = hex;
  const picker = document.getElementById('batasColorPicker');
  if (picker) picker.value = hex;
  _initPdfStyleSwatches();
}

export function setPdfLabelColor(hex) {
  state._pdfLabelColor = hex;
  const picker = document.getElementById('labelColorPicker');
  if (picker) picker.value = hex;
  _initPdfStyleSwatches();
}

// =====================================================
// PDF LAPORAN — menggunakan pdf-lib (seperti MiniMapGIS)
// =====================================================
// =====================================================
// EXPORT TAB — BLOK SELECTOR (semua polygon)
// =====================================================
export function renderExportBlokList() {
  const el = document.getElementById('exportBlokList');
  const actEl = document.getElementById('exportBlokActions');
  if (!el) return;
  // Semua polygon DAN polyline
  const items = state.measures.filter((m) => m.type === 'polygon' || m.type === 'line');
  if (items.length === 0) {
    el.innerHTML =
      '<div style="padding:10px 0;text-align:center;color:var(--mu);font-size:10px">Belum ada polygon/line. Gambar di tab Ukur.</div>';
    if (actEl) actEl.style.display = 'none';
    return;
  }
  if (actEl) actEl.style.display = 'flex';

  // Simpan state toggle sebelum rebuild
  const prevCetak = {};

  const prevFoto = {};
  const prevBatas = {};
  const prevLabel = {};
  el.querySelectorAll('.expBkCb').forEach((cb) => {
    prevCetak[cb.getAttribute('data-id')] = cb.checked;
  });
  el.querySelectorAll('.expBkFoto').forEach((cb) => {
    prevFoto[cb.getAttribute('data-id')] = cb.checked;
  });
  el.querySelectorAll('.expBkBatas').forEach((cb) => {
    prevBatas[cb.getAttribute('data-id')] = cb.checked;
  });
  el.querySelectorAll('.expBkLabel').forEach((cb) => {
    prevLabel[cb.getAttribute('data-id')] = cb.checked;
  });

  // Header — 5 kolom: nama | Cetak | Foto | Batas | Label
  let html =
    '<div style="display:grid;grid-template-columns:1fr auto auto auto auto;align-items:center;background:rgba(90,158,53,.10);padding:5px 8px;font-size:7px;font-weight:700;color:var(--saw2);font-family:\'Space Mono\',monospace;text-transform:uppercase;gap:6px;border-bottom:1px solid var(--bd)">' +
    '<span>Polygon / Line</span>' +
    '<span style="white-space:nowrap;color:var(--tx)" title="Cetak ke PDF">?</span>' +
    '<span style="white-space:nowrap;color:var(--in)" title="Foto drone">??</span>' +
    '<span style="white-space:nowrap;color:var(--saw2)" title="Tampilkan garis batas">?</span>' +
    '<span style="white-space:nowrap;color:var(--ac)" title="Tampilkan label nama">T</span>' +
    '</div>';
  items.forEach((m) => {
    const isPoly = m.type === 'polygon';
    const isLine = m.type === 'line';
    const isBK = isPoly && state._batasKebunIds.has(m.id);
    const bkColor = isBK ? _getBkColor(m.id) : '#5a9e35';
    const lineColor = '#3580d8';
    const aInfo = isPoly ? `${(m.area / 10000).toFixed(2)} Ha` : m.len ? fmtLen(m.len) : '—';
    const pokokStr = isPoly && m.treesInside > 0 ? ` | ${m.treesInside} pokok` : '';
    const typeBadge = isLine
      ? `<span style="font-size:7px;padding:0 4px;border-radius:3px;background:rgba(53,128,216,.2);color:${lineColor};margin-left:3px">LINE</span>`
      : isBK
        ? `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${bkColor};margin-left:4px;vertical-align:middle"></span>`
        : '';
    const sid = String(m.id);
    // Pertahankan state lama atau set default
    const cetakVal = sid in prevCetak ? prevCetak[sid] : true;
    const fotoVal = sid in prevFoto ? prevFoto[sid] : isBK;
    const batasVal =
      sid in prevBatas
        ? prevBatas[sid]
        : state._exportBatasShow[m.id] !== undefined
          ? state._exportBatasShow[m.id]
          : true;
    const labelVal =
      sid in prevLabel
        ? prevLabel[sid]
        : state._exportLabelShow[m.id] !== undefined
          ? state._exportLabelShow[m.id]
          : isPoly;
    const fotoDisabled = !isBK;
    const fotoOpacity = cetakVal && isBK ? '1' : '0.25';
    const batasOpacity = cetakVal ? '1' : '0.3';
    const labelOpacity = cetakVal && isPoly ? '1' : '0.3';
    const rowBg = isLine ? 'rgba(53,128,216,.04)' : 'var(--sf)';
    html +=
      // Cetak toggle
      // Foto toggle (hanya BK)
      // Batas toggle (polygon & line)
      // Label toggle (polygon saja)
      `<div style="display:grid;grid-template-columns:1fr auto auto auto auto;align-items:center;padding:6px 8px;border-bottom:1px solid var(--bd);gap:6px;background:${rowBg}"><div><div style="font-size:10px;font-weight:500;color:var(--tx)">${m.label}${typeBadge}</div><div style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace;margin-top:1px">${aInfo}${pokokStr}</div></div><label class="toggle" title="Cetak ke PDF"><input type="checkbox" class="expBkCb" data-id="${m.id}" ${cetakVal ? 'checked' : ''} onchange="onExpBkChange(${m.id})"><span class="toggle-sl"></span></label><label class="toggle" title="Foto drone" id="expFotoLbl_${m.id}" style="opacity:${fotoOpacity}"><input type="checkbox" class="expBkFoto" data-id="${m.id}" ${fotoVal && isBK ? 'checked' : ''} ${fotoDisabled ? 'disabled' : ''} style=""><span class="toggle-sl" style="background:var(--in)"></span></label><label class="toggle" title="Tampilkan garis batas/polyline" id="expBatasLbl_${m.id}" style="opacity:${batasOpacity}"><input type="checkbox" class="expBkBatas" data-id="${m.id}" ${batasVal ? 'checked' : ''} ${cetakVal ? '' : 'disabled'} onchange="setExportBatasShow(${m.id},this.checked)"><span class="toggle-sl" style="background:var(--saw)"></span></label><label class="toggle" title="Tampilkan label nama blok" id="expLabelLbl_${m.id}" style="opacity:${labelOpacity}"><input type="checkbox" class="expBkLabel" data-id="${m.id}" ${labelVal && isPoly ? 'checked' : ''} ${!isPoly || !cetakVal ? 'disabled' : ''} onchange="setExportLabelShow(${m.id},this.checked)"><span class="toggle-sl" style="background:var(--ac)"></span></label></div>`;
  });
  el.innerHTML = html;
  _updatePdfModalSummary();
  _renderExportStylePanel();
}

// -- Label Drag Markers --------------------------------
export function _updateLabelDragMarkers() {
  // Hapus semua marker lama
  Object.keys(state._labelDragMarkers).forEach((id) => {
    if (state._labelDragMarkers[id] && state.map)
      try {
        state.map.removeLayer(state._labelDragMarkers[id]);
      } catch {}
    delete state._labelDragMarkers[id];
  });
  if (!state.map) return;
  // Buat marker L untuk setiap polygon yang label-nya enabled
  state.measures
    .filter((m) => m.type === 'polygon' && m.coords && m.coords.length >= 3)
    .forEach((m) => {
      // Cek apakah label aktif untuk polygon ini (per-polygon, default true)
      let labelOn = state._exportLabelShow[m.id] !== undefined ? state._exportLabelShow[m.id] : true;
      // Juga cek checkbox jika ada
      const labelCb = document.querySelector(`.expBkLabel[data-id="${m.id}"]`);
      if (labelCb) labelOn = labelCb.checked;
      if (!labelOn) return;
      const off = state._labelOffsets[m.id] || {
        dlat: 0,
        dlng: 0,
      };
      const cLat = m.coords.reduce((s, c) => s + c[1], 0) / m.coords.length + off.dlat;
      const cLng = m.coords.reduce((s, c) => s + c[0], 0) / m.coords.length + off.dlng;
      const isBK = state._batasKebunIds.has(m.id);
      const col = isBK ? _getBkColor(m.id) : '#f0a500';
      const icon = L.divIcon({
        className: '',
        html: `<div style="width:22px;height:22px;border-radius:4px;background:${col};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font:bold 9px monospace;color:#fff;cursor:move;user-select:none">L</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const marker = L.marker([cLat, cLng], {
        icon,
        draggable: true,
        zIndexOffset: 1000,
      });
      marker._mid = m.id;
      marker.on('dragend', (e) => {
        const ll = e.target.getLatLng();
        const cLat0 = m.coords.reduce((s, c) => s + c[1], 0) / m.coords.length;
        const cLng0 = m.coords.reduce((s, c) => s + c[0], 0) / m.coords.length;
        state._labelOffsets[m.id] = {
          dlat: ll.lat - cLat0,
          dlng: ll.lng - cLng0,
        };
      });
      marker.bindTooltip(m.label || 'Blok', {
        permanent: false,
        direction: 'top',
        className: '',
        offset: [0, -14],
      });
      marker.addTo(state.map);
      state._labelDragMarkers[m.id] = marker;
    });
}

export function resetAllLabelOffsets() {
  state._labelOffsets = {};
  _updateLabelDragMarkers();
  showToast('Posisi semua label direset ke centroid polygon');
}

export function onExpBkChange(id) {
  const cb = document.querySelector(`.expBkCb[data-id="${id}"]`);
  const checked = cb && cb.checked;
  const fl = document.getElementById(`expFotoLbl_${id}`);
  const bl = document.getElementById(`expBatasLbl_${id}`);
  const ll = document.getElementById(`expLabelLbl_${id}`);
  const isBK = state._batasKebunIds.has(id);
  const isPoly = state.measures.some((m) => m.id === id && m.type === 'polygon');
  if (fl) fl.style.opacity = checked && isBK ? '1' : '0.25';
  if (bl) bl.style.opacity = checked ? '1' : '0.3';
  if (ll) ll.style.opacity = checked && isPoly ? '1' : '0.3';
  // Update disabled state
  const batasCb = document.querySelector(`.expBkBatas[data-id="${id}"]`);
  const labelCb = document.querySelector(`.expBkLabel[data-id="${id}"]`);
  if (batasCb) batasCb.disabled = !checked;
  if (labelCb) labelCb.disabled = !checked || !isPoly;
  _updatePdfModalSummary();
}

export function exportBlokAll(cetak, foto) {
  document.querySelectorAll('.expBkCb').forEach((cb) => {
    cb.checked = cetak;
    onExpBkChange(parseInt(cb.getAttribute('data-id')));
  });
  if (cetak) {
    document.querySelectorAll('.expBkFoto').forEach((cb) => {
      if (!cb.disabled) cb.checked = foto;
    });
  }
  _updatePdfModalSummary();
}

function _updatePdfModalSummary() {
  const el = document.getElementById('pdfModalSummary');
  if (!el) return;
  const items = state.measures.filter((m) => m.type === 'polygon' || m.type === 'line');
  let totalCetak = 0;
  let totalFoto = 0;
  let totalArea = 0;
  let totalLines = 0;
  items.forEach((m) => {
    const cb = document.querySelector(`.expBkCb[data-id="${m.id}"]`);
    const fcb = document.querySelector(`.expBkFoto[data-id="${m.id}"]`);
    if (cb && cb.checked) {
      totalCetak++;
      if (m.type === 'polygon') totalArea += m.area || 0;
      if (m.type === 'line') totalLines++;
      if (fcb && fcb.checked) totalFoto++;
    }
  });
  if (totalCetak === 0) {
    el.innerHTML = '<span style="color:var(--er)">Belum ada item yang dipilih</span>';
    return;
  }
  const parts = [];
  const polyCetak = totalCetak - totalLines;
  if (polyCetak > 0) parts.push(`${polyCetak} polygon (${(totalArea / 10000).toFixed(2)} Ha)`);
  if (totalLines > 0) parts.push(`${totalLines} polyline`);
  el.innerHTML = `${parts.join(' + ') + (totalFoto > 0 ? `<br><span style="color:var(--in)">Foto drone: ${totalFoto} blok</span>` : '<br><span style="color:var(--mu)">Tanpa foto drone</span>')}<br><span style="color:var(--mu)">Label: ${_pdfShowLabels ? '<span style="color:var(--saw2)">Tampil</span>' : '<span>Sembunyikan</span>'}</span>`;
}

function openPdfModalBase() {
  if (state.measures.length === 0 && state.trees.length === 0) {
    showToast('? Belum ada data pengukuran atau sensus');
    return;
  }
  _renderPdfAreaEditor();
  _initLegendSettings();
  _renderPdfLegendEditor();
  document.getElementById('pdfModal').style.display = 'flex';
}

// -- Style Editor di Tab Export (live preview) ----------------
export function _renderExportStylePanel() {
  const el = document.getElementById('exportStylePanel');
  if (!el) return;
  // Simpan state open sebelum rebuild
  const openIds = new Set();
  el.querySelectorAll('details[data-mid]').forEach((d) => {
    if (d.open) openIds.add(d.getAttribute('data-mid'));
  });
  const items = state.measures.filter((m) => m.type === 'polygon' || m.type === 'line');
  if (items.length === 0) {
    el.innerHTML =
      '<div style="text-align:center;padding:8px 0;font-size:9px;color:var(--mu)">Belum ada polygon/line.</div>';
    return;
  }
  let html = '';
  items.forEach((m) => {
    const st = _getBlokStyle(m);
    const lt = _getLayerType(m);
    const ltDef = _layerTypes[lt] || _layerTypes.blok;
    const isPoly = m.type === 'polygon';
    const isBK = isPoly && state._batasKebunIds.has(m.id);
    const bkColor = isBK ? _getBkColor(m.id) : '';
    const dashBtns = ['solid', 'dashed', 'dotted']
      .map((d) => {
        const lbl = d === 'solid' ? '——' : d === 'dashed' ? '- -' : '·····';
        const ac = st.batasDash === d;
        return `<button class="dash-btn" data-dash="${d}" onclick="_setBlokStyle(${m.id},'batasDash','${d}')" style="flex:1;padding:2px 0;font-size:9px;border-radius:3px;border:1px solid ${ac ? 'var(--saw)' : 'var(--bd)'};background:${ac ? 'rgba(90,158,53,.15)' : 'var(--s3)'};color:${ac ? 'var(--saw2)' : 'var(--mu)'};cursor:pointer">${lbl}</button>`;
      })
      .join('');
    html += `<details data-mid="${m.id}" style="border:1px solid var(--bd);border-radius:5px;overflow:hidden;margin-bottom:4px"><summary style="padding:5px 8px;background:var(--s3);cursor:pointer;font-size:9px;font-weight:500;color:var(--tx);display:flex;align-items:center;gap:5px;list-style:none;-webkit-appearance:none"><span class="style-color-sq" style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${st.batasColor};flex-shrink:0;border:1px solid rgba(255,255,255,.2)"></span><span style="flex:1">${ltDef.label} — ${m.label}</span>${isBK ? `<span style="font-size:7px;padding:1px 4px;border-radius:3px;background:${bkColor}33;color:${bkColor};font-family:'Space Mono',monospace;border:1px solid ${bkColor}55">BLOK</span>` : ''}</summary><div style="padding:8px 9px;display:flex;flex-direction:column;gap:6px;background:var(--sf)" onclick="event.stopPropagation()"><div style="display:flex;align-items:center;gap:5px"><span style="font-size:8px;color:var(--mu);min-width:56px">Warna Batas</span><input type="color" value="${st.batasColor}" oninput="_setBlokStyle(${m.id},'batasColor',this.value)" style="width:26px;height:20px;border:none;border-radius:3px;cursor:pointer;padding:0;flex-shrink:0"><span style="font-size:8px;color:var(--mu);margin-left:5px;flex-shrink:0">Tebal</span><input type="range" min="0.5" max="5" step="0.5" value="${st.batasThickness}" oninput="_setBlokStyle(${m.id},'batasThickness',parseFloat(this.value));this.nextElementSibling.textContent=this.value+'pt'" style="flex:1;accent-color:var(--saw)"><span style="font-size:8px;font-family:'Space Mono',monospace;color:var(--saw2);min-width:24px">${st.batasThickness}pt</span></div><div style="display:flex;align-items:center;gap:5px"><span style="font-size:8px;color:var(--mu);min-width:56px">Pola</span><div style="display:flex;gap:3px;flex:1">${dashBtns}</div></div>${isPoly ? `<div style="display:flex;align-items:center;gap:5px"><span style="font-size:8px;color:var(--mu);min-width:56px">Fill</span><input type="color" value="${st.fillColor}" oninput="_setBlokStyle(${m.id},'fillColor',this.value)" style="width:26px;height:20px;border:none;border-radius:3px;cursor:pointer;padding:0;flex-shrink:0"><span style="font-size:8px;color:var(--mu);margin-left:4px">(tanpa foto)</span></div>` : ''}${isPoly ? `<div style="display:flex;align-items:center;gap:5px"><span style="font-size:8px;color:var(--mu);min-width:56px">Warna Label</span><input type="color" value="${st.labelColor}" oninput="_setBlokStyle(${m.id},'labelColor',this.value)" style="width:26px;height:20px;border:none;border-radius:3px;cursor:pointer;padding:0;flex-shrink:0"><span style="font-size:8px;color:var(--mu);margin-left:5px;flex-shrink:0">Ukuran</span><input type="range" min="5" max="14" step="0.5" value="${st.labelSize}" oninput="_setBlokStyle(${m.id},'labelSize',parseFloat(this.value));this.nextElementSibling.textContent=this.value+'pt'" style="flex:1;accent-color:var(--ac)"><span style="font-size:8px;font-family:'Space Mono',monospace;color:var(--ac);min-width:24px">${st.labelSize}pt</span></div>` : ''}<button onclick="_resetBlokStyle(${m.id})" style="align-self:flex-start;font-size:8px;padding:2px 8px;border-radius:3px;border:1px solid var(--bd);background:var(--s3);color:var(--mu);cursor:pointer">&#8634; Reset default</button></div></details>`;
  });
  el.innerHTML = html;
  // Kembalikan state open
  el.querySelectorAll('details[data-mid]').forEach((d) => {
    if (openIds.has(d.getAttribute('data-mid'))) d.open = true;
  });
}

// Live preview: update Leaflet layer di peta saat style berubah
export function _applyBlokStyleToLayer(id) {
  if (!state.drawnItems) return;
  const m = state.measures.find((x) => x.id === id);
  if (!m) return;
  const st = _getBlokStyle(m);
  state.drawnItems.eachLayer((layer) => {
    if (layer._mid !== id || !layer.setStyle) return;
    const dashArr = st.batasDash === 'dashed' ? '8 4' : st.batasDash === 'dotted' ? '2 4' : null;
    layer.setStyle({
      color: st.batasColor,
      fillColor: st.fillColor,
      weight: st.batasThickness,
      fillOpacity: 0.25,
      dashArray: dashArr,
    });
  });
}

// TIDAK full re-render agar <details> tetap open saat user mengedit
export function _setBlokStyle(id, key, val) {
  if (!state._blokStyles[id]) state._blokStyles[id] = {};
  state._blokStyles[id][key] = val;
  // Live preview di peta
  _applyBlokStyleToLayer(id);
  // Update DOM spesifik — TANPA full re-render (jaga <details> tetap terbuka)
  const panel = document.getElementById('exportStylePanel');
  if (panel) {
    const det = panel.querySelector(`details[data-mid="${id}"]`);
    if (det) {
      if (key === 'batasDash') {
        det.querySelectorAll('.dash-btn[data-dash]').forEach((btn) => {
          const ac = btn.getAttribute('data-dash') === val;
          btn.style.border = `1px solid ${ac ? 'var(--saw)' : 'var(--bd)'}`;
          btn.style.background = ac ? 'rgba(90,158,53,.15)' : 'var(--s3)';
          btn.style.color = ac ? 'var(--saw2)' : 'var(--mu)';
        });
      }
      if (key === 'batasColor') {
        const sq = det.querySelector('.style-color-sq');
        if (sq) sq.style.background = val;
      }
    }
  }
}

export function _resetBlokStyle(id) {
  delete state._blokStyles[id];
  _applyBlokStyleToLayer(id);
  _renderExportStylePanel();
  showToast('Style direset ke default');
}

// Render editor luas manual per blok di dalam modal PDF
function _renderPdfAreaEditor() {
  const el = document.getElementById('pdfAreaEditor');
  if (!el) return;
  // Ambil polygon yang dipilih cetak di tab Export DAN bertipe area (isArea=true)
  // Non-area polygon (sungai, jalan, jembatan, lainnya) tidak perlu input luas
  const selected = state.measures.filter((m) => {
    if (m.type !== 'polygon') return false;
    const cb = document.querySelector(`.expBkCb[data-id="${m.id}"]`);
    if (!cb || !cb.checked) return false;
    // Filter: hanya tampilkan tipe yang memiliki area (blok, perumahan, batas_kawasan)
    const lt = _getLayerType(m);
    const ltDef = _layerTypes[lt] || _layerTypes.blok;
    return ltDef.isArea;
  });
  if (selected.length === 0) {
    el.innerHTML =
      '<div style="font-size:9px;color:var(--mu);text-align:center;padding:8px 0">Belum ada polygon tipe area (Blok/Perumahan/Batas Kawasan) yang dipilih.<br><span style="font-size:8px;font-family:\'Space Mono\',monospace">Polygon non-area (Sungai, Jalan, dll) tidak memiliki luas.</span></div>';
    return;
  }
  // Cek apakah semua masih ikut polygon (tidak ada manual)
  const allFollowPoly = selected.every((m) => {
    const v = state._manualAreaHa[m.id];
    return !v || v === '';
  });
  let html = `<div style="display:flex;align-items:center;gap:7px;margin-bottom:8px;padding:5px 7px;background:rgba(90,158,53,.07);border-radius:5px;border:1px solid rgba(90,158,53,.2)"><input type="checkbox" id="cbAllFollowPoly" ${allFollowPoly ? 'checked' : ''} onchange="_onAllFollowPolyChange(this.checked)" style="width:13px;height:13px;accent-color:var(--saw);cursor:pointer"><label for="cbAllFollowPoly" style="font-size:9px;color:var(--saw2);cursor:pointer;flex:1;line-height:1.4">Semua luas ikut polygon (auto)<br><span style="color:var(--mu);font-size:8px;font-family:'Space Mono',monospace">Centang = tidak ada override manual</span></label></div>`;
  // Grid: [warna+nama] [input Ha]
  html += '<div style="display:flex;flex-direction:column;gap:4px">';
  selected.forEach((m) => {
    const polyHa = (m.area / 10000).toFixed(2);
    const manualVal = state._manualAreaHa[m.id] !== undefined ? state._manualAreaHa[m.id] : '';
    const isManual = manualVal !== '';
    const bkColor = state._batasKebunIds.has(m.id) ? _getBkColor(m.id) : 'var(--saw2)';
    html += `<div style="display:flex;align-items:center;gap:7px;padding:4px 6px;border-radius:4px;background:var(--sf);border:1px solid var(--bd)"><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${bkColor};flex-shrink:0"></span><span style="flex:1;font-size:9px;font-weight:500;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px" title="${m.label}">${m.label}</span><span style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace;flex-shrink:0;min-width:50px;text-align:right">${isManual ? '' : `poly: ${polyHa}`}</span><input type="number" step="0.01" min="0" id="manualHa_${m.id}" value="${manualVal}" placeholder="${polyHa}" oninput="_onManualHaChange(${m.id},this.value)" title="Kosong = ikut polygon (${polyHa} Ha)" style="width:70px;background:var(--s2);border:1.5px solid ${isManual ? 'var(--ac)' : 'var(--bd)'};border-radius:4px;color:${isManual ? 'var(--ac)' : 'var(--mu)'};font-family:'Space Mono',monospace;font-size:10px;padding:3px 6px;outline:none;text-align:right;flex-shrink:0"><span style="font-size:8px;color:var(--mu);flex-shrink:0">Ha</span></div>`;
  });
  html += '</div>';
  // Info total
  const totalEff = selected.reduce((s, m) => {
    const v = state._manualAreaHa[m.id];
    return s + (v && v !== '' && !isNaN(parseFloat(v)) ? parseFloat(v) * 10000 : m.area);
  }, 0);
  html += `<div style="margin-top:7px;padding:4px 8px;background:rgba(90,158,53,.08);border-radius:4px;font-size:9px;font-family:'Space Mono',monospace;color:var(--saw2);text-align:right">Total Luas PDF: ${(totalEff / 10000).toFixed(2)} Ha</div>`;
  el.innerHTML = html;
}

export function _onAllFollowPolyChange(checked) {
  if (checked) {
    // Hapus semua override manual
    state._manualAreaHa = {};
    document.querySelectorAll('[id^="manualHa_"]').forEach((inp) => {
      inp.value = '';
      inp.style.borderColor = 'var(--bd)';
      inp.style.color = 'var(--mu)';
    });
    // Update total display
    _refreshAreaEditorTotal();
  }
}

export function _onManualHaChange(id, val) {
  state._manualAreaHa[id] = val;
  const inp = document.getElementById(`manualHa_${id}`);
  if (inp) {
    const isManual = val !== '';
    inp.style.borderColor = isManual ? 'var(--ac)' : 'var(--bd)';
    inp.style.color = isManual ? 'var(--ac)' : 'var(--mu)';
    // Update poly hint
    const row = inp.parentNode;
    if (row) {
      const hint = row.querySelector('span:nth-child(3)');
      if (hint)
        hint.textContent = isManual
          ? 'manual'
          : `poly: ${
              (
                state.measures.find((m) => m.id === id) || {
                  area: 0,
                }
              ).area / 10000
            }` | `${0}...`;
    }
  }
  // Uncheck "all follow poly" jika ada manual
  const cb = document.getElementById('cbAllFollowPoly');
  if (cb && val !== '') cb.checked = false;
  _refreshAreaEditorTotal();
}

function _refreshAreaEditorTotal() {
  // Hanya hitung polygon isArea=true (sama dengan filter di _renderPdfAreaEditor)
  const selected = state.measures.filter((m) => {
    if (m.type !== 'polygon') return false;
    const cb = document.querySelector(`.expBkCb[data-id="${m.id}"]`);
    if (!cb || !cb.checked) return false;
    const lt = _getLayerType(m);
    const ltDef = _layerTypes[lt] || _layerTypes.blok;
    return ltDef.isArea;
  });
  const totalEff = selected.reduce((s, m) => {
    const v = state._manualAreaHa[m.id];
    return s + (v && v !== '' && !isNaN(parseFloat(v)) ? parseFloat(v) * 10000 : m.area);
  }, 0);
  // Update total display di area editor
  const el = document.getElementById('pdfAreaEditor');
  if (el) {
    const tot = el.querySelector('div:last-child');
    if (tot && tot.textContent.startsWith('Total Luas PDF'))
      tot.textContent = `Total Luas PDF: ${(totalEff / 10000).toFixed(2)} Ha`;
  }
}

// Helper: set unit dari tombol (menghindari quoting kompleks di onclick inline)
export function _legSetUnit(id, unit) {
  if (!state._legendSettings[id]) return;
  state._legendSettings[id].unit = unit;
  _renderPdfLegendEditor();
}

// -- Legenda Rincian Areal — inisialisasi setting --------------
function _initLegendSettings() {
  const selected = state.measures.filter((m) => {
    if (m.type !== 'polygon' && m.type !== 'line') return false;
    const cb = document.querySelector(`.expBkCb[data-id="${m.id}"]`);
    return cb && cb.checked;
  });
  selected.forEach((m) => {
    if (!state._legendSettings[m.id]) {
      state._legendSettings[m.id] = {
        showInLegend: true,
        showValue: true,
        customVal: '',
        unit: m.type === 'line' ? 'm' : 'ha',
      };
    }
  });
}

// Helper: hitung nilai auto untuk legenda
function _legAutoVal(id) {
  const m = state.measures.find((x) => x.id === id);
  if (!m) return '--';
  const ls = state._legendSettings[id];
  if (!ls) return '--';
  if (ls.unit === 'ha' && m.type === 'polygon') return `${(_getEffectiveAreaM2(m) / 10000).toFixed(2)} Ha`;
  if (ls.unit === 'pkk') return `${m.treesInside || 0} Pkk`;
  if (ls.unit === 'm') {
    const v = m.type === 'polygon' ? m.perim || 0 : m.len || 0;
    return v >= 1000 ? `${(v / 1000).toFixed(2)} km` : `${Math.round(v)} m`;
  }
  return '--';
}

// Helper: update state legenda dan preview text tanpa full re-render
export function _legUpdate(id, key, val) {
  if (!state._legendSettings[id]) return;
  state._legendSettings[id][key] = val;
  const prev = document.getElementById(`legPrev_${id}`);
  if (prev) {
    const ls = state._legendSettings[id];
    const uL = ls.unit === 'ha' ? ' Ha' : ls.unit === 'pkk' ? ' Pkk' : ls.unit === 'm' ? ' m' : '';
    prev.textContent = ls.customVal && ls.customVal !== '' ? ls.customVal + uL : _legAutoVal(id);
    prev.style.color = ls.customVal && ls.customVal !== '' ? 'var(--ac)' : 'var(--saw2)';
  }
}

// Render editor legenda di modal PDF
function _renderPdfLegendEditor() {
  const el = document.getElementById('pdfLegendEditor');
  if (!el) return;
  const selected = state.measures.filter((m) => {
    if (m.type !== 'polygon' && m.type !== 'line') return false;
    const cb = document.querySelector(`.expBkCb[data-id="${m.id}"]`);
    return cb && cb.checked;
  });
  if (selected.length === 0) {
    el.innerHTML =
      '<div style="font-size:9px;color:var(--mu);text-align:center;padding:8px 0">Belum ada layer yang dipilih di tab Export.</div>';
    return;
  }
  // Simpan open state sebelum rebuild
  const openIds = new Set();
  el.querySelectorAll('details[data-legid]').forEach((d) => {
    if (d.open) openIds.add(d.getAttribute('data-legid'));
  });
  let html = '';
  selected.forEach((m) => {
    const isPoly = m.type === 'polygon';
    const isLine = m.type === 'line';
    const lt = _getLayerType(m);
    const ltDef = _layerTypes[lt] || _layerTypes.blok;
    const isBK = isPoly && state._batasKebunIds.has(m.id);
    const st = _getBlokStyle(m);
    const ls = state._legendSettings[m.id] || {
      showInLegend: true,
      showValue: true,
      customVal: '',
      unit: isPoly ? 'ha' : 'm',
    };
    const bkColor = isBK ? _getBkColor(m.id) : '';
    // Symbol
    const symHtml = isLine
      ? `<div style="width:22px;height:0;border-top:2.5px ${st.batasDash === 'dashed' ? 'dashed' : st.batasDash === 'dotted' ? 'dotted' : 'solid'} ${st.batasColor};flex-shrink:0;margin:auto 0"></div>`
      : `<div style="width:12px;height:12px;border-radius:2px;background:${st.fillColor};border:2px solid ${st.batasColor};flex-shrink:0"></div>`;
    // Unit buttons
    const unitBtns = ['ha', 'pkk', 'm']
      .map((u) => {
        const ac = ls.unit === u;
        const lbl = u === 'ha' ? 'Ha' : u === 'pkk' ? 'Pkk' : 'Meter';
        const borderC = ac ? 'var(--saw)' : 'var(--bd)';
        const bgC = ac ? 'rgba(90,158,53,.15)' : 'var(--s3)';
        const txtC = ac ? 'var(--saw2)' : 'var(--mu)';
        return `<button onclick="_legSetUnit(${m.id},'${u}')" style="padding:2px 6px;font-size:8px;border-radius:3px;border:1px solid ${borderC};background:${bgC};color:${txtC};cursor:pointer">${lbl}</button>`;
      })
      .join('');
    // Effective value string for preview
    const uL = ls.unit === 'ha' ? ' Ha' : ls.unit === 'pkk' ? ' Pkk' : ' m';
    const prevVal = ls.customVal && ls.customVal !== '' ? ls.customVal + uL : _legAutoVal(m.id);
    const prevColor = ls.customVal && ls.customVal !== '' ? 'var(--ac)' : 'var(--saw2)';
    html += `<details data-legid="${m.id}" style="border:1px solid ${ls.showInLegend ? 'var(--bd)' : 'rgba(125,133,144,.3)'};border-radius:5px;overflow:hidden"><summary style="padding:5px 8px;background:var(--s2);cursor:pointer;display:flex;align-items:center;gap:6px;list-style:none;-webkit-appearance:none">${symHtml}<div style="flex:1;min-width:0"><div style="font-size:9px;font-weight:500;color:${ls.showInLegend ? 'var(--tx)' : 'var(--mu)'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m.label}</div><div style="font-size:7px;color:var(--mu);font-family:monospace">${ltDef.label}${isBK ? ' · BLOK' : ''}${ls.showInLegend && ls.showValue ? ` · ${prevVal}` : ''}</div></div><label class="toggle" title="Tampil di legenda" onclick="event.stopPropagation()"><input type="checkbox" ${ls.showInLegend ? 'checked' : ''} onchange="setLegendOption(${m.id},'showInLegend',this.checked)"><span class="toggle-sl"></span></label></summary>${ls.showInLegend ? `<div style="padding:7px 9px;display:flex;flex-direction:column;gap:5px;background:var(--sf)" onclick="event.stopPropagation()"><div style="display:flex;align-items:center;gap:5px"><span style="font-size:8px;color:var(--mu);flex:1">Tampilkan nilai di kanan</span><label class="toggle"><input type="checkbox" ${ls.showValue ? 'checked' : ''} onchange="setLegendOption(${m.id},'showValue',this.checked)"><span class="toggle-sl" style="background:var(--in)"></span></label></div>${ls.showValue ? `<div style="display:flex;flex-direction:column;gap:3px"><div style="display:flex;align-items:center;gap:4px"><input type="number" step="0.01" min="0" id="legVal_${m.id}" placeholder="auto" value="${ls.customVal}" oninput="_legUpdate(${m.id},'customVal',this.value)" style="flex:1;min-width:0;background:var(--s2);border:1px solid var(--bd);border-radius:4px;color:var(--tx);font-size:9px;padding:3px 6px;outline:none;text-align:right"><div style="display:flex;gap:2px;flex-shrink:0">${unitBtns}</div></div><div style="display:flex;align-items:center;gap:4px"><span style="font-size:8px;color:var(--mu)">Preview:</span><span id="legPrev_${m.id}" style="font-size:8px;font-family:monospace;color:${prevColor}">${prevVal}</span>${ls.customVal ? `<button onclick="setLegendOption(${m.id},'customVal','')" style="font-size:7px;padding:1px 5px;border-radius:3px;border:1px solid var(--bd);background:var(--s3);color:var(--mu);cursor:pointer">? auto</button>` : ''}</div></div>` : '<div style="font-size:8px;color:var(--mu)">Hanya nama tampil di legenda</div>'}</div>` : ''}</details>`;
  });
  el.innerHTML = html;
  // Kembalikan open state
  el.querySelectorAll('details[data-legid]').forEach((d) => {
    if (openIds.has(d.getAttribute('data-legid'))) d.open = true;
  });
}

// Helper: dapatkan luas efektif (manual jika ada, polygon jika tidak)
export function _getEffectiveAreaM2(m) {
  const v = state._manualAreaHa[m.id];
  if (v !== undefined && v !== '' && !isNaN(parseFloat(v))) return parseFloat(v) * 10000;
  return m.area || 0;
}

// Helper: dapatkan tipe layer (default 'blok' untuk polygon, 'jalan' untuk line)
export function _getLayerType(m) {
  if (state._measureLayerType[m.id]) return state._measureLayerType[m.id];
  return m.type === 'polygon' ? 'blok' : 'jalan';
}

// Helper: dapatkan style per blok (dengan default dari layerType)
export function _getBlokStyle(m) {
  const lt = _layerTypes[_getLayerType(m)] || _layerTypes.blok;
  const base = {
    batasColor: lt.defBatas,
    batasThickness: 1.8,
    batasDash: 'solid',
    labelColor: '#1a4d00',
    labelSize: 6,
    fillColor: lt.defFill,
  };
  return Object.assign(base, state._blokStyles[m.id] || {});
}

// legacy
export function closePdfModal() {
  document.getElementById('pdfModal').style.display = 'none';
}

export function setInsetZoom(level) {
  state._insetZoomLevel = level;
  const hints = {
    provinsi: '~4-5° · zoom OSM 6 — Tampilan level Provinsi',
    kabupaten: '~1.2° · zoom OSM 9 — Tampilan level Kabupaten',
    kecamatan: '~0.35° · zoom OSM 11 — Tampilan level Kecamatan',
  };
  document.querySelectorAll('[id^="izBtn_"]').forEach((b) => {
    const isActive = b.id === `izBtn_${level}`;
    b.style.border = `1px solid ${isActive ? 'var(--saw)' : 'var(--bd)'}`;
    b.style.background = isActive ? 'rgba(90,158,53,.15)' : 'var(--s2)';
    b.style.color = isActive ? 'var(--saw2)' : 'var(--mu)';
  });
  const hint = document.getElementById('insetZoomHint');
  if (hint) hint.textContent = hints[level] || '';
}

export function runGeneratePdf() {
  closePdfModal();
  showToast('? Membuat PDF...');
  setTimeout(() => {
    generateDroneMapPDF();
  }, 80);
}

// @module pdf/pdf-modal
/** Buka modal PDF, lalu suntik seksi tambahan (nama simbol GPX, skala manual) dan rapikan urutannya. */
export function openPdfModal() {
  openPdfModalBase();
  setTimeout(_injectGpxNameSection, 40);
  setTimeout(_mspInjectUI, 60);
  setTimeout(repositionGpxNameSection, 90); // harus setelah dua suntikan di atas
}

/** Pindahkan seksi nama simbol GPX tepat setelah blok "Inset Peta". */
function repositionGpxNameSection() {
  const sec = document.getElementById('_gpxSymNameSec');
  const scrollDiv = document.querySelector('#pdfModal [style*="overflow-y:auto"]');
  if (!sec || !scrollDiv) return;
  let insertAfterEl = null;
  Array.prototype.forEach.call(scrollDiv.children, (child) => {
    if (child === sec) return;
    if ((child.textContent || '').toLowerCase().includes('inset')) insertAfterEl = child;
  });
  if (!insertAfterEl) return;
  const correctNext = insertAfterEl.nextSibling;
  if (correctNext === sec) return;
  if (correctNext) scrollDiv.insertBefore(sec, correctNext);
  else scrollDiv.appendChild(sec);
}

// @module pdf/pdf-modal
/** Tampilkan/sembunyikan garis batas sebuah blok pada PDF. */
export function setExportBatasShow(id, checked) {
  state._exportBatasShow[id] = checked;
  _updatePdfModalSummary();
}

/** Tampilkan/sembunyikan label sebuah blok pada PDF. */
export function setExportLabelShow(id, checked) {
  state._exportLabelShow[id] = checked;
  _updateLabelDragMarkers();
  _updatePdfModalSummary();
}

/** Ubah satu opsi legenda sebuah blok (showInLegend, showValue, customVal), lalu render ulang editor legenda. */
export function setLegendOption(id, key, value) {
  state._legendSettings[id][key] = value;
  _renderPdfLegendEditor();
}

/** Inisialisasi modul pdf/pdf-modal: listener dan suntikan UI. */
export function initPdfPdfModal() {
  document.getElementById('pdfModal').addEventListener('click', function (e) {
    if (e.target === this) closePdfModal();
  });
}
