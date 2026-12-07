/**
 * Utilitas UI umum: status bar, toast, konfirmasi, unduh file, modal salin.
 */
import { state } from './state.js';
import { fmtArea, fmtLen } from '../export/export.js';

// -----------------------------------------------------
// 5. HELPER: _restoreMeasureLayers — rebuild Leaflet layers dari measures[]
// -----------------------------------------------------
export function _restoreMeasureLayers() {
  if (!state.drawnItems || !state.map) return;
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
      state.drawnItems.addLayer(layer);
    }
  });
}

// =====================================================
export function setStatus(msg, color) {
  document.getElementById('statusText').textContent = msg;
  document.getElementById('statusDot').className =
    `s-dot ${color === 'green' ? 'dot-g' : color === 'info' ? 'dot-i' : color === 'saw' ? 'dot-saw' : 'dot-a'}`;
}

export function updateStep(n) {
  [1, 2, 3].forEach((i) => {
    const el = document.getElementById(`step${i}`);
    el.classList.remove('active', 'done');
    if (i < n) el.classList.add('done');
    if (i === n) el.classList.add('active');
  });
}

// HELPERS
// =====================================================
export function showToast(msg) {
  let t = document.getElementById('_toast');
  if (!t) {
    t = document.createElement('div');
    t.id = '_toast';
    t.style.cssText =
      "position:fixed;bottom:48px;left:50%;transform:translateX(-50%);background:var(--sf);border:1px solid var(--saw);border-radius:8px;padding:10px 18px;font-size:11px;color:var(--tx);z-index:99999;max-width:340px;text-align:center;line-height:1.7;box-shadow:0 4px 16px rgba(0,0,0,.5);white-space:pre-line;font-family:'Space Mono',monospace;";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.style.display = 'block';
  t.style.opacity = '1';
  clearTimeout(t._tid);
  t._tid = setTimeout(() => {
    t.style.opacity = '0';
    setTimeout(() => {
      t.style.display = 'none';
    }, 400);
  }, 4000);
}

export function showConfirm(msg, onYes) {
  const bg = document.createElement('div');
  bg.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;z-index:99999;backdrop-filter:blur(4px)';
  const box = document.createElement('div');
  box.style.cssText =
    "background:var(--sf);border:1px solid var(--bd);border-radius:10px;padding:18px;width:300px;max-width:90vw;font-family:'DM Sans',sans-serif";
  box.innerHTML = `<div style="font-size:13px;color:var(--tx);margin-bottom:14px;line-height:1.6">${msg}</div><div style="display:flex;gap:8px;justify-content:flex-end"><button id="_cfNo" style="padding:6px 14px;border-radius:5px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer;font-size:11px">Batal</button><button id="_cfYes" style="padding:6px 14px;border-radius:5px;border:none;background:var(--er);color:#fff;cursor:pointer;font-size:11px;font-weight:600">Hapus</button></div>`;
  bg.appendChild(box);
  document.body.appendChild(bg);
  box.querySelector('#_cfNo').onclick = () => {
    document.body.removeChild(bg);
  };
  box.querySelector('#_cfYes').onclick = () => {
    document.body.removeChild(bg);
    onYes();
  };
}

export function safeDownload(content, mimeType, filename) {
  try {
    const blob = new Blob([content], {
      type: mimeType,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  } catch {
    try {
      window.open(`data:${mimeType};charset=utf-8,${encodeURIComponent(content)}`, '_blank');
    } catch {
      showCopyModal(content, filename);
    }
  }
}

function showCopyModal(content, filename) {
  const bg = document.createElement('div');
  bg.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;z-index:99999;';
  const box = document.createElement('div');
  box.style.cssText =
    'background:var(--sf);border:1px solid var(--bd);border-radius:10px;padding:16px;width:480px;max-width:95vw;max-height:80vh;display:flex;flex-direction:column;gap:10px;';
  const ta = document.createElement('textarea');
  ta.value = content;
  ta.style.cssText =
    "flex:1;min-height:200px;background:var(--s2);border:1px solid var(--bd);border-radius:5px;color:var(--tx);font-family:'Space Mono',monospace;font-size:10px;padding:8px;resize:vertical;";
  ta.readOnly = true;
  box.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between"><span style="font-size:11px;color:var(--tx);font-weight:600">?? ${filename}</span></div>`;
  box.appendChild(ta);
  const btnRow = document.createElement('div');
  btnRow.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
  const btnCopy = document.createElement('button');
  btnCopy.textContent = '?? Copy Semua';
  btnCopy.style.cssText =
    'padding:6px 14px;border-radius:5px;border:none;background:var(--saw);color:#fff;cursor:pointer;font-size:11px';
  btnCopy.onclick = () => {
    ta.select();
    navigator.clipboard
      .writeText(content)
      .then(() => {
        btnCopy.textContent = '? Tersalin!';
      })
      .catch(() => {
        document.execCommand('copy');
        btnCopy.textContent = '? Tersalin!';
      });
  };
  const btnClose = document.createElement('button');
  btnClose.textContent = 'Tutup';
  btnClose.style.cssText =
    'padding:6px 14px;border-radius:5px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer;font-size:11px';
  btnClose.onclick = () => {
    document.body.removeChild(bg);
  };
  btnRow.appendChild(btnCopy);
  btnRow.appendChild(btnClose);
  box.appendChild(btnRow);
  bg.appendChild(box);
  document.body.appendChild(bg);
  setTimeout(() => {
    ta.select();
  }, 100);
}
