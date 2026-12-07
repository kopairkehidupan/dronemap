/**
 * Sensus pokok sawit: tambah/edit/hapus, status, statistik, ekspor CSV/GeoJSON.
 */
import { state } from '../core/state.js';
import { safeDownload, setStatus, showConfirm, showToast } from '../core/ui.js';
import { fmtArea } from '../export/export.js';
import { _updateBatasKebunInfoPanel } from '../measure/batas-kebun.js';
import { updateStats } from '../photos/photos.js';

// =====================================================
// SENSUS POKOK SAWIT
// =====================================================
export function setTreeMode(mode, el) {
  state._treeMode = mode;
  document.querySelectorAll('.mode-btn[id^="mode"]').forEach((b) => {
    b.classList.remove('active');
  });
  el.classList.add('active');
  const hint = document.getElementById('treeModeHint');
  if (mode === 'add') {
    hint.textContent = 'Mode AKTIF: Klik di peta untuk menandai pokok sawit.';
    hint.style.color = 'var(--saw2)';
    if (state.map) state.map.getContainer().style.cursor = 'crosshair';
  } else {
    hint.textContent = 'Klik "Tandai Pokok" lalu klik di peta.';
    hint.style.color = '';
    if (state.map) state.map.getContainer().style.cursor = '';
  }
}

export function setDefaultStatus(status, el) {
  state._defaultStatus = status;
  document.querySelectorAll('.mode-btn[id^="status"]').forEach((b) => {
    b.classList.remove('active');
  });
  el.classList.add('active');
}

export function addTree(lat, lng) {
  state.treeId++;
  const tree = {
    id: state.treeId,
    lat,
    lng,
    no: `P-${String(state.treeId).padStart(3, '0')}`,
    block: '',
    status: state._defaultStatus,
    note: '',
    marker: null,
  };
  state.trees.push(tree);
  addTreeMarker(tree);
  renderTreeList();
  updateSensusStats();
  updateStats();
  document.getElementById('hdrTreeCount').textContent = `?? ${state.trees.length} pokok`;
}

function getTreeIcon(status) {
  const colors = {
    normal: '#5a9e35',
    sakit: '#f0a500',
    mati: '#f85149',
    kosong: '#7d8590',
  };
  const c = colors[status] || '#5a9e35';
  return L.divIcon({
    className: '',
    html: `<div style="width:14px;height:14px;background:${c};border:2px solid rgba(0,0,0,.5);border-radius:50%;box-shadow:0 0 4px rgba(0,0,0,.4)"></div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

export function addTreeMarker(tree) {
  if (!state.map || !state._treeLayer) return;
  if (tree.marker) state._treeLayer.removeLayer(tree.marker);
  const marker = L.marker([tree.lat, tree.lng], {
    icon: getTreeIcon(tree.status),
    zIndexOffset: 500,
  });
  marker.bindPopup(
    `<b>${tree.no}</b>${tree.block ? ` | Blok ${tree.block}` : ''}<br>Status: <b>${tree.status}</b>${tree.note ? `<br>Catatan: ${tree.note}` : ''}<br><small style="color:#7d8590">${tree.lat.toFixed(7)}, ${tree.lng.toFixed(7)}</small><br><button onclick="openTreeEdit(${tree.id})" style="margin-top:5px;font-size:9px;padding:2px 8px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer">? Edit</button>`,
  );
  marker.addTo(state._treeLayer);
  tree.marker = marker;
}

export function openTreeEdit(id) {
  const t = state.trees.find((x) => x.id === id);
  if (!t) return;
  state._editingTreeId = id;
  document.getElementById('treeModalNum').textContent = t.id;
  document.getElementById('treeModalCoord').textContent =
    `Koordinat: ${t.lat.toFixed(7)}, ${t.lng.toFixed(7)}`;
  document.getElementById('treeNoInput').value = t.no;
  document.getElementById('treeBlockInput').value = t.block;
  document.getElementById('treeStatusInput').value = t.status;
  document.getElementById('treeNoteInput').value = t.note;
  document.getElementById('treeModal').classList.remove('hidden');
}

export function closeTreeModal() {
  document.getElementById('treeModal').classList.add('hidden');
  state._editingTreeId = null;
}

export function saveTreeData() {
  const t = state.trees.find((x) => x.id === state._editingTreeId);
  if (!t) return;
  t.no = document.getElementById('treeNoInput').value || t.no;
  t.block = document.getElementById('treeBlockInput').value;
  t.status = document.getElementById('treeStatusInput').value;
  t.note = document.getElementById('treeNoteInput').value;
  addTreeMarker(t);
  closeTreeModal();
  renderTreeList();
  updateSensusStats();
}

export function deleteTree(id) {
  const t = state.trees.find((x) => x.id === id);
  if (t && t.marker && state._treeLayer) state._treeLayer.removeLayer(t.marker);
  state.trees = state.trees.filter((x) => x.id !== id);
  renderTreeList();
  updateSensusStats();
  updateStats();
  document.getElementById('hdrTreeCount').textContent = `?? ${state.trees.length} pokok`;
}

export function clearAllTrees() {
  showConfirm(`Hapus semua data pokok sawit? (${state.trees.length} pokok)`, () => {
    state.trees.forEach((t) => {
      if (t.marker && state._treeLayer) state._treeLayer.removeLayer(t.marker);
    });
    state.trees = [];
    renderTreeList();
    updateSensusStats();
    updateStats();
    document.getElementById('hdrTreeCount').textContent = '?? 0 pokok';
    _treePage = 0;
    showToast('Semua data pokok dihapus');
  });
}

// Paging state untuk daftar pohon
let _treePage = 0;

const _treePageSize = 15;

export function renderTreeList() {
  const el = document.getElementById('treeList');
  document.getElementById('treeCountBadge').textContent = state.trees.length;
  if (state.trees.length === 0) {
    el.innerHTML =
      '<div style="padding:12px 0;text-align:center;color:var(--mu);font-size:10px;line-height:2">Aktifkan mode "Tandai Pokok"<br>lalu klik di peta.</div>';
    return;
  }
  const totalPages = Math.ceil(state.trees.length / _treePageSize);
  // Clamp page
  if (_treePage >= totalPages) _treePage = totalPages - 1;
  if (_treePage < 0) _treePage = 0;
  const startIdx = _treePage * _treePageSize;
  const endIdx = Math.min(startIdx + _treePageSize, state.trees.length);
  const shown = state.trees.slice(startIdx, endIdx);

  // Paging info + nav buttons
  const pagingHtml = `<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 0;margin-bottom:4px;font-size:9px;font-family:'Space Mono',monospace;color:var(--mu)"><button onclick="treePageGo(-1)" ${_treePage === 0 ? 'disabled style="opacity:.3"' : ''} style="padding:2px 8px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer;font-size:9px">‹ Prev</button><span>${_treePage + 1}/${totalPages} (${startIdx}${1}–${endIdx} dari ${state.trees.length})</span><button onclick="treePageGo(1)" ${_treePage >= totalPages - 1 ? 'disabled style="opacity:.3"' : ''} style="padding:2px 8px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer;font-size:9px">Next ›</button></div>`;
  const listHtml = shown
    .map((t) => {
      const cls = `tree-${t.status}`;
      const pillCls = `pill-${t.status}`;
      const labels = {
        normal: 'Normal',
        sakit: 'Sakit',
        mati: 'Mati',
        kosong: 'Kosong',
      };
      return `<div class="tree-item"><div class="tree-num ${cls}">??</div><div class="tree-info"><div class="tree-id">${t.no}${t.block ? ` <span style="color:var(--mu);font-size:9px">| ${t.block}</span>` : ''}</div><div class="tree-coord">${t.lat.toFixed(6)}, ${t.lng.toFixed(6)}</div><div style="margin-top:2px"><span class="status-pill ${pillCls}">${labels[t.status]}</span>${t.note ? `<span style="font-size:9px;color:var(--mu);margin-left:5px">${t.note}</span>` : ''}</div></div><button class="btn btn-sc btn-sm" onclick="openTreeEdit(${t.id})" style="font-size:9px;padding:2px 5px;margin-right:3px">?</button><button class="tree-del" onclick="deleteTree(${t.id})">?</button></div>`;
    })
    .join('');
  el.innerHTML = pagingHtml + listHtml;
}

export function treePageGo(dir) {
  _treePage += dir;
  renderTreeList();
}

export function updateSensusStats() {
  const total = state.trees.length;
  const normal = state.trees.filter((t) => t.status === 'normal').length;
  const sakit = state.trees.filter((t) => t.status === 'sakit').length;
  const mati = state.trees.filter((t) => t.status === 'mati' || t.status === 'kosong').length;
  document.getElementById('stTotal').textContent = total;
  document.getElementById('stNormal').textContent = normal;
  document.getElementById('stSakit').textContent = sakit;
  document.getElementById('stMati').textContent = mati;
  // Update Batas Kebun info if active
  const bi = document.getElementById('batasKebunInfo');
  if (state._batasKebunIds.size > 0 && bi) {
    _updateBatasKebunInfoPanel();
  } else if (bi) {
    bi.style.display = 'none';
  }
  const densityEl = document.getElementById('sensusDensity');
  if (state._batasKebunIds.size === 0 && state.measures.length > 0) {
    const polys = state.measures.filter((m) => m.type === 'polygon');
    if (polys.length > 0) {
      const lastPoly = polys[polys.length - 1];
      const d = lastPoly.area > 0 ? (total / (lastPoly.area / 10000)).toFixed(1) : '-';
      densityEl.innerHTML = `Kepadatan: <span style="color:var(--saw2)">${d}</span> pokok/ha<br><span style="font-size:8px">Dari polygon terakhir: ${fmtArea(lastPoly.area)}</span>`;
    }
  } else if (state._batasKebunIds.size === 0) {
    densityEl.textContent = 'Kepadatan: — pokok/ha';
  } else {
    densityEl.style.display = 'none';
  }
}

export function countTreesInPolygon(geojson) {
  if (typeof turf === 'undefined') return 0;
  return state.trees.filter((t) => {
    try {
      return turf.booleanPointInPolygon(turf.point([t.lng, t.lat]), geojson);
    } catch {
      return false;
    }
  }).length;
}

export function countTreesInLastPolygon() {
  if (!state._lastPolygonLayer || !state._lastPolygonLayer.toGeoJSON) {
    setStatus('Gambar polygon dulu di peta!', 'amber');
    return;
  }
  const gj = state._lastPolygonLayer.toGeoJSON();
  const count = countTreesInPolygon(gj);
  const area = typeof turf !== 'undefined' ? turf.area(gj) : 0;
  const density = area > 0 ? (count / (area / 10000)).toFixed(1) : '-';
  setStatus(`Pokok dalam polygon: ${count} | Kepadatan: ${density} pokok/ha`, 'green');
  showToast(`?? ${count} pokok dalam polygon\n?? Luas: ${fmtArea(area)}\n?? ${density} pokok/ha`);
}

// =====================================================
// TREE EXPORT
// =====================================================
export function exportTreeCSV() {
  if (state.trees.length === 0) {
    showToast('Belum ada data pokok.');
    return;
  }
  const rows = ['no_pokok,blok,status,catatan,latitude,longitude'];
  state.trees.forEach((t) => {
    rows.push(
      `"${t.no}","${t.block || ''}","${t.status}","${t.note || ''}",${t.lat.toFixed(8)},${t.lng.toFixed(8)}`,
    );
  });
  safeDownload(rows.join('\n'), 'text/csv', 'sensus_sawit.csv');
}

export function exportTreeGeoJSON() {
  if (state.trees.length === 0) {
    showToast('Belum ada data pokok.');
    return;
  }
  const features = state.trees.map((t) => ({
    type: 'Feature',

    geometry: {
      type: 'Point',
      coordinates: [t.lng, t.lat],
    },

    properties: {
      no_pokok: t.no,
      blok: t.block,
      status: t.status,
      catatan: t.note,
      id: t.id,
    },
  }));
  const gj = {
    type: 'FeatureCollection',
    features,
    properties: {
      generated: new Date().toISOString(),
      total: state.trees.length,
      tool: 'DroneMap v3 Pro',
    },
  };
  safeDownload(JSON.stringify(gj, null, 2), 'application/geo+json', 'pokok_sawit.geojson');
}

/** Inisialisasi modul sensus/trees: listener dan suntikan UI. */
export function initSensusTrees() {
  document.addEventListener('keydown', (e) => {
    if (!document.getElementById('treeModal').classList.contains('hidden')) {
      if (e.key === 'Escape') closeTreeModal();
    }
  });
}
