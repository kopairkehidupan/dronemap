/**
 * Kontrol skala manual PDF (1 : N) di modal laporan.
 */
import { state } from '../core/state.js';

// --------------------------------------------------------------
// PRESET DATA
// --------------------------------------------------------------
const _PRESETS = [
  {
    l: '1 : 500',
    v: 500,
  },
  {
    l: '1 : 1.000',
    v: 1000,
  },
  {
    l: '1 : 2.000',
    v: 2000,
  },
  {
    l: '1 : 5.000',
    v: 5000,
  },
  {
    l: '1 : 10.000',
    v: 10000,
  },
  {
    l: '1 : 20.000',
    v: 20000,
  },
  {
    l: '1 : 50.000',
    v: 50000,
  },
  {
    l: '1 : 100.000',
    v: 100000,
  },
];

export function _mspSetMode(isManual) {
  state._pdfScaleMode = isManual ? 'manual' : 'auto';

  // Update tombol pill
  const bA = document.getElementById('_mspBtnAuto');
  const bM = document.getElementById('_mspBtnManual');
  if (bA) {
    bA.style.background = !isManual ? 'var(--s3)' : 'transparent';
    bA.style.color = !isManual ? 'var(--tx)' : 'var(--mu)';
    bA.style.fontWeight = !isManual ? '600' : '400';
  }
  if (bM) {
    bM.style.background = isManual ? 'rgba(90,158,53,.25)' : 'transparent';
    bM.style.color = isManual ? 'var(--saw2)' : 'var(--mu)';
    bM.style.fontWeight = isManual ? '700' : '400';
  }

  // Show/hide area manual + auto info
  const ai = document.getElementById('_mspAutoInfo');
  const ma = document.getElementById('_mspManualArea');
  if (ai) ai.style.display = isManual ? 'none' : '';
  if (ma) {
    if (isManual) {
      ma.style.display = '';
      ma.style.opacity = '0';
      requestAnimationFrame(() => {
        ma.style.transition = 'opacity .25s';
        ma.style.opacity = '1';
      });
    } else {
      ma.style.display = 'none';
    }
  }
  _mspRefreshPreview();
}

export function _mspSetPreset(val) {
  state._pdfManualScaleVal = val;
  const inp = document.getElementById('_mspScaleInput');
  if (inp) inp.value = val;
  _mspRefreshPreview();
  _mspHighlightPreset(val);
}

export function _mspOnInput(val) {
  const n = parseInt(val);
  if (isNaN(n) || n < 1) return;
  state._pdfManualScaleVal = n;
  _mspRefreshPreview();
  _mspHighlightPreset(n);
}

// -- Highlight preset aktif --------------------------------------
function _mspHighlightPreset(val) {
  document.querySelectorAll('._mspPresetBtn').forEach((btn) => {
    const ac = parseInt(btn.dataset.val) === parseInt(val);
    btn.style.background = ac ? 'rgba(90,158,53,.28)' : 'var(--s3)';
    btn.style.borderColor = ac ? 'var(--saw)' : 'var(--bd)';
    btn.style.color = ac ? 'var(--saw2)' : 'var(--mu)';
    btn.style.fontWeight = ac ? '700' : '400';
  });
}

// -- Refresh preview box -----------------------------------------
function _mspRefreshPreview() {
  const el = document.getElementById('_mspPreviewBox');
  if (!el) return;
  if (state._pdfScaleMode !== 'manual') {
    el.style.display = 'none';
    return;
  }
  el.style.display = '';
  const r = parseInt(state._pdfManualScaleVal) || 20000;
  const rFmt = r.toLocaleString('id-ID');

  // 1 cm di peta = r cm = r/100 m di lapangan
  const mPerCm = r / 100;
  const mLabel =
    mPerCm >= 1000
      ? `${(mPerCm / 1000).toFixed(mPerCm % 1000 === 0 ? 0 : 2).replace('.', ',')} km`
      : `${mPerCm < 1 ? mPerCm.toFixed(2) : Math.round(mPerCm)} m`;

  // Frame peta ˜ 490 pt = 172.9 mm = 17.29 cm
  const frameW = 17.29;
  const covM = mPerCm * frameW;
  const covFmt = covM >= 1000 ? `${(covM / 1000).toFixed(2).replace('.', ',')} km` : `${Math.round(covM)} m`;
  el.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px"><div><div style="font-size:11px;font-weight:700;color:var(--saw2);font-family:'Space Mono',monospace;letter-spacing:.01em">1 : ${rFmt}</div><div style="font-size:8px;color:var(--mu);margin-top:2px">1 cm peta = <b style="color:var(--tx)">${mLabel}</b> lapangan</div></div><div style="text-align:right"><div style="font-size:8px;color:var(--mu)">Cakupan frame ˜ 17 cm</div><div style="font-size:9px;font-weight:600;color:var(--in)">˜ ${covFmt}</div></div></div>`;
}

// --------------------------------------------------------------
// BUILD UI HTML
// --------------------------------------------------------------
function _mspBuildHTML() {
  const isManual = state._pdfScaleMode === 'manual';
  const curVal = state._pdfManualScaleVal;
  const presetsHtml = _PRESETS
    .map((p) => {
      const ac = p.v === curVal;
      return `<button class="_mspPresetBtn" data-val="${p.v}" onclick="window._mspSetPreset(${p.v})" style="padding:4px 2px;font-size:8.5px;border-radius:4px;cursor:pointer;font-family:'Space Mono',monospace;white-space:nowrap;border:1px solid ${ac ? 'var(--saw)' : 'var(--bd)'};background:${ac ? 'rgba(90,158,53,.28)' : 'var(--s3)'};color:${ac ? 'var(--saw2)' : 'var(--mu)'};font-weight:${ac ? '700' : '400'};transition:all .15s">${p.l}</button>`;
    })
    .join('');
  return (
    // -- Judul + pill toggle ---------------------------------
    // Pill toggle
    // -- Info box: mode otomatis ----------------------------
    // -- Area manual -----------------------------------------
    // Kotak input 1 : N
    // Preset grid (4 kolom × 2 baris = 8 preset)
    // Preview box live
    // #_mspManualArea

    // #_mspSection
    `<div id="_mspSection" style="margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid var(--bd)"><div style="display:flex;align-items:center;gap:8px;margin-bottom:9px"><div style="flex:1"><div style="font-size:9px;font-weight:700;color:var(--mu);text-transform:uppercase;letter-spacing:.07em">?? Skala Peta PDF</div></div><div style="display:flex;background:var(--s2);border:1px solid var(--bd);border-radius:20px;padding:2px;gap:0"><button id="_mspBtnAuto" onclick="window._mspSetMode(false)" style="padding:4px 12px;font-size:9px;border-radius:16px;cursor:pointer;border:none;background:${!isManual ? 'var(--s3)' : 'transparent'};color:${!isManual ? 'var(--tx)' : 'var(--mu)'};font-weight:${!isManual ? '600' : '400'};transition:all .2s;white-space:nowrap">Otomatis</button><button id="_mspBtnManual" onclick="window._mspSetMode(true)" style="padding:4px 12px;font-size:9px;border-radius:16px;cursor:pointer;border:none;background:${isManual ? 'rgba(90,158,53,.25)' : 'transparent'};color:${isManual ? 'var(--saw2)' : 'var(--mu)'};font-weight:${isManual ? '700' : '400'};transition:all .2s;white-space:nowrap">Manual</button></div></div><div id="_mspAutoInfo" style="font-size:9px;color:var(--mu);font-family:'Space Mono',monospace;padding:7px 9px;background:var(--s2);border-radius:5px;border:1px solid var(--bd);line-height:1.7;display:${!isManual ? '' : 'none'}">Skala dihitung otomatis dari ukuran polygon di peta.<br><span style="color:var(--saw2)">Klik <b>Manual</b> untuk menentukan skala sendiri.</span></div><div id="_mspManualArea" style="display:${isManual ? '' : 'none'}"><div style="display:flex;align-items:center;gap:8px;background:var(--s2);border:1.5px solid var(--bd);border-radius:8px;padding:9px 13px;margin-bottom:9px;cursor:text" onclick="document.getElementById('_mspScaleInput').focus()"><span style="font-size:15px;font-weight:700;color:var(--mu);font-family:'Space Mono',monospace;flex-shrink:0;letter-spacing:.02em">1 :</span><input id="_mspScaleInput" type="number" min="100" max="999999" step="100" value="${curVal}" oninput="window._mspOnInput(this.value)" onfocus="this.parentNode.style.borderColor='var(--saw)'" onblur="this.parentNode.style.borderColor='var(--bd)'" style="flex:1;background:transparent;border:none;color:var(--saw2);font-size:20px;font-weight:700;font-family:'Space Mono',monospace;outline:none;min-width:0;width:100%"><span style="font-size:9px;color:var(--mu);flex-shrink:0;font-family:'Space Mono',monospace">? ketik</span></div><div style="font-size:7.5px;color:var(--mu);font-family:'Space Mono',monospace;text-transform:uppercase;letter-spacing:.05em;margin-bottom:5px">Preset Cepat</div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin-bottom:9px">${presetsHtml}</div><div id="_mspPreviewBox" style="background:rgba(90,158,53,.07);border:1px solid rgba(90,158,53,.28);border-radius:6px;padding:8px 11px;display:${isManual ? '' : 'none'}"></div></div></div>`
  );
}

// --------------------------------------------------------------
// INJECT UI ke scrollable area modal PDF
// --------------------------------------------------------------
export function _mspInjectUI() {
  // Cegah inject ganda
  if (document.getElementById('_mspSection')) {
    _mspRefreshPreview();
    return;
  }
  const scrollDiv = document.querySelector('#pdfModal [style*="overflow-y:auto"]');
  if (!scrollDiv) {
    console.warn('[MSP] scrollDiv tidak ditemukan');
    return;
  }
  const tmp = document.createElement('div');
  tmp.innerHTML = _mspBuildHTML();
  const sec = tmp.firstElementChild;

  // Pasang di posisi PERTAMA dalam scrollable area (sebelum Judul Peta)
  scrollDiv.insertBefore(sec, scrollDiv.firstChild);

  // Init preview setelah DOM tersambung
  _mspRefreshPreview();
}
