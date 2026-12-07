/**
 * Sistem GPX: waypoint dengan simbol Garmin, track, editor batch, daftar & ekspor.
 */
import { state } from '../core/state.js';
import { safeDownload, showConfirm, showToast } from '../core/ui.js';
import { fmtLen } from '../export/export.js';
import { _gpxAddMarker } from './gpx-session.js';
import { onDrawCreated, refreshMeasures, renderMeasures } from '../measure/measure.js';
import { hideImagePanel, updateStats } from '../photos/photos.js';
import { addTree } from '../sensus/trees.js';

let _gpxWptPage = 0;

const _gpxWptPageSz = 25;

// {shapeId_str:{layer,name,color,width,dash,opacity,points,isRoute}}
// --------------------------------------------------------------
// SIMBOL GARMIN MONTANA
// --------------------------------------------------------------
export const _garminDefs = {
  'Flag, Green': {
    bg: '#2da44e',
    bd: '#1a7431',
    shape: 'flag',
  },
  'Flag, Blue': {
    bg: '#388bfd',
    bd: '#1a56b8',
    shape: 'flag',
  },
  'Flag, Red': {
    bg: '#f85149',
    bd: '#b91c1c',
    shape: 'flag',
  },
  'Flag, White': {
    bg: '#e6edf3',
    bd: '#7d8590',
    shape: 'flag',
  },
  'Flag, Black': {
    bg: '#1c1c1e',
    bd: '#444444',
    shape: 'flag',
  },
  'Dot, Red': {
    bg: '#f85149',
    bd: '#b91c1c',
    shape: 'dot',
  },
  'Dot, Green': {
    bg: '#2da44e',
    bd: '#1a7431',
    shape: 'dot',
  },
  'Dot, Blue': {
    bg: '#388bfd',
    bd: '#1a56b8',
    shape: 'dot',
  },
  'Dot, Yellow': {
    bg: '#ffd166',
    bd: '#b45309',
    shape: 'dot',
  },
  'Dot, Magenta': {
    bg: '#bc8cff',
    bd: '#7c3aed',
    shape: 'dot',
  },
  'Dot, White': {
    bg: '#e6edf3',
    bd: '#7d8590',
    shape: 'dot',
  },
  'Diamond, Green': {
    bg: '#2da44e',
    bd: '#1a7431',
    shape: 'diamond',
  },
  'Diamond, Red': {
    bg: '#f85149',
    bd: '#b91c1c',
    shape: 'diamond',
  },
  'Diamond, Blue': {
    bg: '#388bfd',
    bd: '#1a56b8',
    shape: 'diamond',
  },
  'Diamond, Yellow': {
    bg: '#ffd166',
    bd: '#b45309',
    shape: 'diamond',
  },
  'Diamond, Magenta': {
    bg: '#bc8cff',
    bd: '#7c3aed',
    shape: 'diamond',
  },
  'Circle, Red': {
    bg: '#f85149',
    bd: '#b91c1c',
    shape: 'circle',
  },
  'Circle, Green': {
    bg: '#2da44e',
    bd: '#1a7431',
    shape: 'circle',
  },
  'Circle, Blue': {
    bg: '#388bfd',
    bd: '#1a56b8',
    shape: 'circle',
  },
  'Square, Red': {
    bg: '#f85149',
    bd: '#b91c1c',
    shape: 'square',
  },
  'Square, Green': {
    bg: '#2da44e',
    bd: '#1a7431',
    shape: 'square',
  },
  'Square, Blue': {
    bg: '#388bfd',
    bd: '#1a56b8',
    shape: 'square',
  },
  'Pin, Red': {
    bg: '#f85149',
    bd: '#b91c1c',
    shape: 'pin',
  },
  'Pin, Green': {
    bg: '#2da44e',
    bd: '#1a7431',
    shape: 'pin',
  },
  'Pin, Blue': {
    bg: '#388bfd',
    bd: '#1a56b8',
    shape: 'pin',
  },
  Waypoint: {
    bg: '#7d8590',
    bd: '#484f58',
    shape: 'dot',
  },
  'Trail Head': {
    bg: '#bc8cff',
    bd: '#7c3aed',
    shape: 'triangle',
  },
  Campsite: {
    bg: '#5a9e35',
    bd: '#2e5c1e',
    shape: 'tent',
  },
  Summit: {
    bg: '#ffd166',
    bd: '#b45309',
    shape: 'peak',
  },
  Residence: {
    bg: '#f0a500',
    bd: '#92400e',
    shape: 'house',
  },
  'Parking Area': {
    bg: '#1d4ed8',
    bd: '#1e3a8a',
    shape: 'square',
    label: 'P',
  },
  'Medical Facility': {
    bg: '#ef4444',
    bd: '#b91c1c',
    shape: 'cross',
  },
  Marina: {
    bg: '#0ea5e9',
    bd: '#075985',
    shape: 'anchor',
  },
  Airport: {
    bg: '#64748b',
    bd: '#334155',
    shape: 'plane',
  },
  'Fishing Spot': {
    bg: '#0ea5e9',
    bd: '#075985',
    shape: 'fish',
  },
  Bridge: {
    bg: '#6b7280',
    bd: '#374151',
    shape: 'bridge',
  },
  Building: {
    bg: '#6b7280',
    bd: '#374151',
    shape: 'house',
  },
  Church: {
    bg: '#e2e8f0',
    bd: '#94a3b8',
    shape: 'cross',
  },
  Cemetery: {
    bg: '#9ca3af',
    bd: '#6b7280',
    shape: 'cross',
  },
  'Picnic Area': {
    bg: '#22c55e',
    bd: '#15803d',
    shape: 'triangle',
  },
  _default: {
    bg: '#7d8590',
    bd: '#484f58',
    shape: 'dot',
  },
};

const _garminSymList = Object.keys(_garminDefs).filter((k) => k !== '_default');

const _garminColors = {
  Black: '#161b22',
  DarkRed: '#7f1d1d',
  DarkGreen: '#14532d',
  DarkYellow: '#78350f',
  DarkBlue: '#1e3a5f',
  DarkMagenta: '#581c87',
  DarkCyan: '#164e63',
  LightGray: '#94a3b8',
  DarkGray: '#475569',
  Red: '#f85149',
  Green: '#3fb950',
  Yellow: '#ffd166',
  Blue: '#58a6ff',
  Magenta: '#bc8cff',
  Cyan: '#22d3ee',
  White: '#e6edf3',
  Transparent: '#7d8590',
  _default: '#58a6ff',
};

export function _gpxSymCSS(sym) {
  const d = _garminDefs[sym] || _garminDefs['_default'];
  const bg = d.bg;
  const sh = d.shape;
  if (sh === 'flag')
    return `background:${bg};clip-path:polygon(15% 5%,85% 30%,15% 55%,15% 95%,25% 95%,25% 5%)`;
  if (sh === 'diamond') return `background:${bg};transform:rotate(45deg) scale(.75)`;
  if (sh === 'triangle')
    return `background:transparent;border-left:8px solid transparent;border-right:8px solid transparent;border-bottom:14px solid ${bg};border-radius:0;height:0!important;margin-top:1px`;
  if (sh === 'pin') return `background:${bg};border-radius:50% 50% 50% 0;transform:rotate(-45deg) scale(.85)`;
  if (sh === 'square') return `background:${bg};border-radius:3px`;
  return `background:${bg};border-radius:50%`;
}

export function _gpxSymToStatus(sym) {
  const bg = (_garminDefs[sym] || _garminDefs['_default']).bg;
  if (/#(2da44e|3fb9|5a9e|22c5|14532|1a74)/i.test(bg)) return 'normal';
  if (/#(f0a5|ffd1|f59e|78350|b453|e67e)/i.test(bg)) return 'sakit';
  if (/#(f851|dc26|ef44|b91c|c628)/i.test(bg)) return 'mati';
  return 'kosong';
}

// --------------------------------------------------------------
// GPX PARSER
// --------------------------------------------------------------
function _parseGPXxml(xmlStr) {
  const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
  const r = {
    waypoints: [],
    tracks: [],
  };
  doc.querySelectorAll('wpt').forEach((el) => {
    const la = parseFloat(el.getAttribute('lat'));
    const lo = parseFloat(el.getAttribute('lon'));
    if (isNaN(la) || isNaN(lo)) return;
    const q = (t) => {
      const n = el.querySelector(t);
      return n ? n.textContent.trim() : '';
    };
    r.waypoints.push({
      lat: la,
      lon: lo,
      name: q('name') || 'WPT',
      sym: q('sym') || 'Waypoint',
      ele: parseFloat(q('ele')) || null,
      time: q('time'),
      desc: q('desc'),
      cmt: q('cmt'),
    });
  });
  doc.querySelectorAll('trk').forEach((trk) => {
    const q = (t) => {
      const n = trk.querySelector(t);
      return n ? n.textContent.trim() : '';
    };
    const pts = [];
    trk.querySelectorAll('trkpt').forEach((tp) => {
      const la = parseFloat(tp.getAttribute('lat'));
      const lo = parseFloat(tp.getAttribute('lon'));
      if (!isNaN(la) && !isNaN(lo)) {
        const ne = tp.querySelector('ele');
        pts.push({
          lat: la,
          lon: lo,
          ele: ne ? parseFloat(ne.textContent) : null,
        });
      }
    });
    if (pts.length > 1) {
      const dc = q('DisplayColor') || '_default';
      r.tracks.push({
        name: q('name') || 'Track',
        color: _garminColors[dc] || _garminColors['_default'],
        dispColor: dc,
        points: pts,
        isRoute: false,
      });
    }
  });
  doc.querySelectorAll('rte').forEach((rte) => {
    const n = rte.querySelector('name');
    const pts = [];
    rte.querySelectorAll('rtept').forEach((rp) => {
      const la = parseFloat(rp.getAttribute('lat'));
      const lo = parseFloat(rp.getAttribute('lon'));
      if (!isNaN(la) && !isNaN(lo))
        pts.push({
          lat: la,
          lon: lo,
          ele: null,
        });
    });
    if (pts.length > 1)
      r.tracks.push({
        name: n ? n.textContent.trim() : 'Route',
        color: '#f0a500',
        dispColor: 'Yellow',
        points: pts,
        isRoute: true,
      });
  });
  return r;
}

// --------------------------------------------------------------
// MAP AUTO-INIT
// --------------------------------------------------------------
export function _gpxEnsureMap(lat, lng) {
  if (state.map) return;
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
  const dc = new L.Control.Draw({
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
  state.map.addControl(dc);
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
  ['DRAWSTART', 'DRAWSTOP', 'EDITSTART', 'EDITSTOP', 'DELETESTART', 'DELETESTOP'].forEach((ev) => {
    state.map.on(L.Draw.Event[ev], () => {
      state._drawActive = ev.endsWith('START');
    });
  });
  state.map.on('mousemove', (e) => {
    document.getElementById('cursorCoord').textContent =
      `${e.latlng.lat.toFixed(6)}, ${e.latlng.lng.toFixed(6)}`;
  });
  state.map.on('click', (e) => {
    if (state._treeMode !== 'add' || state._drawActive) return;
    addTree(e.latlng.lat, e.latlng.lng);
  });
  hideImagePanel();
}

// --------------------------------------------------------------
// WAYPOINT MARKER
// --------------------------------------------------------------
export function _gpxInitLayer() {
  if (state._gpxWptLayer || !state.map) return;
  state._gpxWptLayer = L.featureGroup().addTo(state.map);
}

// --------------------------------------------------------------
// SYMBOL EDITOR — single
// --------------------------------------------------------------
export function openGpxWptEditor(id) {
  const wpt = state._gpxWaypoints.find((w) => w.id === id);
  if (!wpt) return;
  if (state.map) state.map.closePopup();
  const ex = document.getElementById('_gpxSymEdModal');
  if (ex) ex.remove();
  const byShape = {};
  _garminSymList.forEach((s) => {
    const g = (_garminDefs[s] || _garminDefs['_default']).shape;
    if (!byShape[g]) byShape[g] = [];
    byShape[g].push(s);
  });
  const grpOrder = [
    'flag',
    'pin',
    'dot',
    'diamond',
    'circle',
    'square',
    'triangle',
    'peak',
    'tent',
    'house',
    'cross',
    'anchor',
    'fish',
    'bridge',
    'plane',
  ];
  const grpLbl = {
    flag: '? Flag',
    pin: '?? Pin',
    dot: '? Dot',
    diamond: '? Diamond',
    circle: '? Circle',
    square: '¦ Square',
    triangle: '? Triangle',
    peak: '? Summit',
    tent: '? Campsite',
    house: '¦ House',
    cross: '? Cross',
    anchor: '? Anchor',
    fish: '?? Fish',
    bridge: '?? Bridge',
    plane: '? Plane',
  };
  const body = grpOrder
    .map((g) => {
      if (!byShape[g] || !byShape[g].length) return '';
      return `<div style="margin-bottom:7px"><div style="font-size:7px;font-family:'Space Mono',monospace;text-transform:uppercase;letter-spacing:.06em;color:var(--mu);margin-bottom:3px">${grpLbl[g]}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:1px">${byShape[
        g
      ]
        .map((sym) => {
          const css = _gpxSymCSS(sym);
          const cur = sym === wpt.sym;
          return `<div onclick="applyGpxSymSingle(${id},'${sym.replace(/'/g, "\\'")}',event)" title="${sym}" style="display:flex;align-items:center;gap:6px;padding:4px 7px;border-radius:4px;cursor:pointer;background:${cur ? 'rgba(90,158,53,.18)' : 'transparent'};border:1.5px solid ${cur ? 'var(--saw)' : 'transparent'};" onmouseover="this.style.background='var(--s3)'" onmouseout="this.style.background='${cur ? 'rgba(90,158,53,.18)' : 'transparent'}'"><span style="display:inline-block;width:12px;height:12px;flex-shrink:0;${css}"></span><span style="font-size:9px;color:var(--tx);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${sym}</span></div>`;
        })
        .join('')}</div></div>`;
    })
    .join('');
  const modal = document.createElement('div');
  modal.id = '_gpxSymEdModal';
  modal.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;z-index:99999;backdrop-filter:blur(6px)';
  modal.innerHTML = `<div style="background:var(--sf);border:1px solid var(--bd);border-radius:12px;width:310px;max-width:95vw;max-height:88vh;display:flex;flex-direction:column;overflow:hidden"><div style="padding:11px 14px;border-bottom:1px solid var(--bd);display:flex;align-items:center;gap:7px;flex-shrink:0"><div style="flex:1"><div style="font-size:12px;font-weight:700;color:var(--tx)">? Ganti Simbol</div><div style="font-size:9px;color:var(--mu);font-family:'Space Mono',monospace;margin-top:1px">${wpt.name}</div></div><button onclick="document.getElementById('_gpxSymEdModal').remove()" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:16px">?</button></div><div style="overflow-y:auto;flex:1;padding:10px 12px">${body}</div></div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

export function applyGpxSymSingle(id, sym, event) {
  if (event) event.stopPropagation();
  const wpt = state._gpxWaypoints.find((w) => w.id === id);
  if (!wpt) return;
  wpt.sym = sym;
  _gpxAddMarker(wpt);
  renderGpxWaypointList();
  _gpxUpdateStats();
  const m = document.getElementById('_gpxSymEdModal');
  if (m) m.remove();
  showToast(`Simbol "${wpt.name}" ? ${sym}`);
}

// --------------------------------------------------------------
// SIZE EDITOR — single
// --------------------------------------------------------------
export function openGpxSizeEditor(id) {
  const wpt = state._gpxWaypoints.find((w) => w.id === id);
  if (!wpt) return;
  if (state.map) state.map.closePopup();
  const ex = document.getElementById('_gpxSzEdModal');
  if (ex) ex.remove();
  const curSz = wpt.size || 24;
  const presets = [
    {
      v: 12,
      l: 'XS 12px',
    },
    {
      v: 18,
      l: 'S 18px',
    },
    {
      v: 24,
      l: 'M 24px?',
    },
    {
      v: 32,
      l: 'L 32px',
    },
    {
      v: 40,
      l: 'XL 40px',
    },
    {
      v: 48,
      l: 'XXL 48px',
    },
  ];
  const modal = document.createElement('div');
  modal.id = '_gpxSzEdModal';
  modal.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;z-index:99999;backdrop-filter:blur(6px)';
  modal.innerHTML = `<div style="background:var(--sf);border:1px solid var(--bd);border-radius:12px;width:290px;max-width:95vw;overflow:hidden"><div style="padding:11px 14px;border-bottom:1px solid var(--bd);display:flex;align-items:center;gap:7px"><div style="flex:1"><div style="font-size:12px;font-weight:700;color:var(--tx)">? Ukuran Simbol</div><div style="font-size:9px;color:var(--mu);font-family:'Space Mono',monospace;margin-top:1px">${wpt.name} · saat ini ${curSz}px</div></div><button onclick="document.getElementById('_gpxSzEdModal').remove()" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:16px">?</button></div><div style="padding:12px 14px;display:flex;flex-direction:column;gap:8px"><div style="display:flex;align-items:center;gap:8px"><label style="font-size:9px;color:var(--mu);min-width:44px">Custom</label><input type="range" id="_gpxSzSlider_${id}" min="10" max="48" step="2" value="${curSz}" oninput="document.getElementById('_gpxSzVal_${id}').textContent=this.value+'px'" style="flex:1;accent-color:var(--saw)"><span id="_gpxSzVal_${id}" style="font-size:9px;font-family:'Space Mono',monospace;color:var(--saw2);min-width:30px">${curSz}px</span></div><div style="display:flex;gap:4px;flex-wrap:wrap">${presets.map((p) => `<button onclick="document.getElementById('_gpxSzSlider_${id}').value=${p.v};document.getElementById('_gpxSzVal_${id}').textContent='${p.v}px'"  style="flex:1;min-width:62px;padding:4px 2px;font-size:8px;border-radius:4px;cursor:pointer;border:1px solid ${curSz === p.v ? 'var(--saw)' : 'var(--bd)'};background:${curSz === p.v ? 'rgba(90,158,53,.15)' : 'var(--s2)'};color:${curSz === p.v ? 'var(--saw2)' : 'var(--mu)'}">${p.l}</button>`).join('')}</div><div style="display:flex;gap:6px;justify-content:flex-end;margin-top:2px"><button onclick="document.getElementById('_gpxSzEdModal').remove()" style="padding:6px 14px;border-radius:6px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer;font-size:11px">Batal</button><button onclick="applyGpxSizeSingle(${id},parseInt(document.getElementById('_gpxSzSlider_${id}').value))" style="padding:6px 16px;border-radius:6px;border:none;background:var(--saw);color:#fff;cursor:pointer;font-size:11px;font-weight:700">Terapkan</button></div></div></div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

export function applyGpxSizeSingle(id, sz) {
  const wpt = state._gpxWaypoints.find((w) => w.id === id);
  if (!wpt) return;
  wpt.size = sz;
  _gpxAddMarker(wpt);
  renderGpxWaypointList();
  const m = document.getElementById('_gpxSzEdModal');
  if (m) m.remove();
  showToast(`Ukuran "${wpt.name}" ? ${sz}px`);
}

export function openGpxBatchReplaceFor(fromSym, mode) {
  const ex = document.getElementById('_gpxBatchTargetModal');
  if (ex) ex.remove();
  const count = state._gpxWaypoints.filter((w) => w.sym === fromSym).length;
  let body = '';
  if (mode === 'sym') {
    const byShape = {};
    _garminSymList.forEach((s) => {
      const g = (_garminDefs[s] || _garminDefs['_default']).shape;
      if (!byShape[g]) byShape[g] = [];
      byShape[g].push(s);
    });
    const grpOrder = [
      'flag',
      'pin',
      'dot',
      'diamond',
      'circle',
      'square',
      'triangle',
      'peak',
      'tent',
      'house',
      'cross',
      'anchor',
      'fish',
      'bridge',
      'plane',
    ];
    const grpLbl = {
      flag: '? Flag',
      pin: '?? Pin',
      dot: '? Dot',
      diamond: '? Diamond',
      circle: '? Circle',
      square: '¦ Square',
      triangle: '? Triangle',
      peak: '? Summit',
      tent: '? Campsite',
      house: '¦ House',
      cross: '? Cross',
      anchor: '? Anchor',
      fish: '?? Fish',
      bridge: '?? Bridge',
      plane: '? Plane',
    };
    body = grpOrder
      .map((g) => {
        if (!byShape[g] || !byShape[g].length) return '';
        return `<div style="margin-bottom:6px"><div style="font-size:7px;font-family:'Space Mono',monospace;text-transform:uppercase;color:var(--mu);margin-bottom:2px">${grpLbl[g]}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:1px">${byShape[
          g
        ]
          .map((sym) => {
            const css = _gpxSymCSS(sym);
            const cur = sym === fromSym;
            return `<div onclick="applyGpxBatch('${fromSym.replace(/'/g, "\\'")}','sym','${sym.replace(/'/g, "\\'")}',event)" title="${sym}" style="display:flex;align-items:center;gap:6px;padding:4px 7px;border-radius:4px;cursor:pointer;background:${cur ? 'rgba(90,158,53,.18)' : 'transparent'};border:1.5px solid ${cur ? 'var(--saw)' : 'transparent'};" onmouseover="this.style.background='var(--s3)'" onmouseout="this.style.background='${cur ? 'rgba(90,158,53,.18)' : 'transparent'}'"><span style="display:inline-block;width:12px;height:12px;flex-shrink:0;${css}"></span><span style="font-size:9px;color:var(--tx)">${sym}</span></div>`;
          })
          .join('')}</div></div>`;
      })
      .join('');
  } else if (mode === 'size') {
    const presets = [
      {
        v: 12,
        l: 'XS 12px',
      },
      {
        v: 18,
        l: 'S 18px',
      },
      {
        v: 24,
        l: 'M 24px?',
      },
      {
        v: 32,
        l: 'L 32px',
      },
      {
        v: 40,
        l: 'XL 40px',
      },
      {
        v: 48,
        l: 'XXL 48px',
      },
    ];
    body = `<div style="margin-bottom:8px;font-size:9px;color:var(--mu)">Ukuran baru untuk <b style="color:var(--tx)">${count}</b> waypoint bertipe <b style="color:var(--tx)">${fromSym}</b>:</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:10px">${presets.map((p) => `<button onclick="applyGpxBatch('${fromSym.replace(/'/g, "\\'")}','size',${p.v},event)"  style="padding:10px 5px;font-size:10px;font-weight:600;border-radius:5px;cursor:pointer;border:1px solid var(--bd);background:var(--s2);color:var(--tx)">${p.l}</button>`).join('')}</div><div style="display:flex;align-items:center;gap:7px;padding:8px;background:var(--s2);border-radius:6px;border:1px solid var(--bd)"><label style="font-size:9px;color:var(--mu)">Custom:</label><input type="range" id="_gpxBatchSzSlider" min="10" max="48" step="2" value="24" oninput="document.getElementById('_gpxBatchSzVal').textContent=this.value+'px'" style="flex:1;accent-color:var(--saw)"><span id="_gpxBatchSzVal" style="font-size:9px;font-family:'Space Mono',monospace;color:var(--saw2);min-width:30px">24px</span><button onclick="applyGpxBatch('${fromSym.replace(/'/g, "\\'")}','size',parseInt(document.getElementById('_gpxBatchSzSlider').value),event)"  style="padding:4px 10px;font-size:9px;border-radius:4px;border:none;background:var(--saw);color:#fff;cursor:pointer">OK</button></div>`;
  } else if (mode === 'pdf') {
    const nPdf2 = state._gpxWaypoints.filter((w) => w.sym === fromSym && w.showInPdf).length;
    body = `<div style="margin-bottom:8px;font-size:9px;color:var(--mu);line-height:1.7"><b style="color:var(--tx)">${fromSym}</b> (${count} titik, saat ini ${nPdf2} masuk PDF)<br>Waypoint yang masuk PDF akan tampil di peta sebagai titik sensus.</div><div style="background:rgba(90,158,53,.07);border:1px solid rgba(90,158,53,.3);border-radius:7px;padding:8px;font-size:9px;color:var(--saw2);line-height:1.7;margin-bottom:8px">Status di PDF: ?? hijau = normal · ?? kuning = sakit · ?? merah = mati · ? abu = kosong<br>(otomatis dari warna simbol)</div><div style="display:flex;gap:5px"><button onclick="applyGpxBatch('${fromSym.replace(/'/g, "\\'")}','pdf',true,event)"  style="flex:1;padding:9px;font-size:11px;font-weight:700;border-radius:6px;border:1px solid var(--saw);background:rgba(90,158,53,.15);color:var(--saw2);cursor:pointer">? Masuk PDF</button><button onclick="applyGpxBatch('${fromSym.replace(/'/g, "\\'")}','pdf',false,event)"  style="flex:1;padding:9px;font-size:11px;border-radius:6px;border:1px solid var(--bd);background:var(--s2);color:var(--mu);cursor:pointer">? Tidak masuk</button></div>`;
  }
  const modeTitle = {
    sym: '?? Ganti Simbol Batch',
    size: '? Ganti Ukuran Batch',
    pdf: '?? Toggle PDF Sensus',
  };
  const fromCss = _gpxSymCSS(fromSym);
  const modal = document.createElement('div');
  modal.id = '_gpxBatchTargetModal';
  modal.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;z-index:999999;backdrop-filter:blur(6px)';
  modal.innerHTML = `<div style="background:var(--sf);border:1px solid var(--bd);border-radius:12px;width:330px;max-width:95vw;max-height:88vh;display:flex;flex-direction:column;overflow:hidden"><div style="padding:11px 14px;border-bottom:1px solid var(--bd);display:flex;align-items:center;gap:7px;flex-shrink:0"><div style="flex:1"><div style="font-size:12px;font-weight:700;color:var(--tx)">${modeTitle[mode]}</div><div style="display:flex;align-items:center;gap:5px;margin-top:2px"><span style="display:inline-block;width:11px;height:11px;${fromCss}"></span><span style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace">${fromSym} · ${count} titik</span></div></div><button onclick="document.getElementById('_gpxBatchTargetModal').remove()" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:16px">?</button></div><div style="overflow-y:auto;flex:1;padding:12px">${body}</div></div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

// --------------------------------------------------------------
// TRACK STYLE EDITOR
// --------------------------------------------------------------
export function openGpxTrackStyleEditor() {
  const ids = Object.keys(state._gpxTrackLayers);
  if (!ids.length) {
    showToast('Belum ada track GPX di tab Ukur.');
    return;
  }
  const ex = document.getElementById('_gpxTrkStyleModal');
  if (ex) ex.remove();
  const rows = ids
    .map((id) => {
      const t = state._gpxTrackLayers[id];
      const dashBtns = ['solid', 'dashed', 'dotted']
        .map((d) => {
          const lbl = d === 'solid' ? '——' : d === 'dashed' ? '- -' : '·····';
          const ac = (t.dash || 'solid') === d;
          return `<button onclick="setGpxTrackStyle('${id}','dash','${d}')"  style="flex:1;padding:2px 0;font-size:9px;border-radius:3px;cursor:pointer;border:1px solid ${ac ? 'var(--saw)' : 'var(--bd)'};background:${ac ? 'rgba(90,158,53,.18)' : 'var(--s3)'};color:${ac ? 'var(--saw2)' : 'var(--mu)'}">${lbl}</button>`;
        })
        .join('');
      const swatches = [
        '#58a6ff',
        '#3fb950',
        '#f85149',
        '#f0a500',
        '#bc8cff',
        '#22d3ee',
        '#ffd166',
        '#ff7043',
        '#ec407a',
        '#e6edf3',
      ]
        .map(
          (c) =>
            `<div onclick="setGpxTrackStyle('${id}','color','${c}')" style="width:13px;height:13px;border-radius:2px;background:${c};cursor:pointer;border:1.5px solid rgba(255,255,255,.15);flex-shrink:0"></div>`,
        )
        .join('');
      return `<div id="_gpxTrkRow_${id}" style="background:var(--s2);border:1px solid var(--bd);border-left:4px solid ${t.color};border-radius:6px;padding:9px 11px;margin-bottom:8px"><div style="font-size:10px;font-weight:600;color:var(--tx);margin-bottom:7px;display:flex;align-items:center;gap:6px"><span style="display:inline-block;width:20px;height:3px;background:${t.color};border-radius:2px;flex-shrink:0"></span>${t.name}<span style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace;margin-left:auto">${t.points.length} titik</span></div><div style="display:flex;align-items:center;gap:7px;margin-bottom:6px"><span style="font-size:8px;color:var(--mu);min-width:50px">Warna</span><input type="color" id="_gpxTrkCol_${id}" value="${t.color}" oninput="setGpxTrackStyle('${id}','color',this.value)" style="width:26px;height:20px;border:none;border-radius:3px;cursor:pointer;padding:0;flex-shrink:0"><div style="display:flex;gap:3px;flex-wrap:wrap;flex:1">${swatches}</div></div><div style="display:flex;align-items:center;gap:7px;margin-bottom:6px"><span style="font-size:8px;color:var(--mu);min-width:50px">Tebal</span><input type="range" id="_gpxTrkW_${id}" min="0.5" max="10" step="0.5" value="${t.width || 3.5}" oninput="setGpxTrackStyle('${id}','width',parseFloat(this.value));this.nextElementSibling.textContent=this.value+'px'" style="flex:1;accent-color:${t.color}"><span style="font-size:8px;font-family:'Space Mono',monospace;color:var(--saw2);min-width:28px">${t.width || 3.5}px</span></div><div style="display:flex;align-items:center;gap:7px;margin-bottom:6px"><span style="font-size:8px;color:var(--mu);min-width:50px">Pola</span><div style="display:flex;gap:3px;flex:1">${dashBtns}</div></div><div style="display:flex;align-items:center;gap:7px"><span style="font-size:8px;color:var(--mu);min-width:50px">Opacity</span><input type="range" id="_gpxTrkOp_${id}" min="10" max="100" step="5" value="${Math.round((t.opacity || 0.92) * 100)}" oninput="setGpxTrackStyle('${id}','opacity',this.value/100);this.nextElementSibling.textContent=this.value+'%'" style="flex:1;accent-color:var(--mu)"><span style="font-size:8px;font-family:'Space Mono',monospace;color:var(--mu);min-width:28px">${Math.round((t.opacity || 0.92) * 100)}%</span></div></div>`;
    })
    .join('');
  const modal = document.createElement('div');
  modal.id = '_gpxTrkStyleModal';
  modal.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;z-index:99999;backdrop-filter:blur(6px)';
  modal.innerHTML = `<div style="background:var(--sf);border:1px solid var(--bd);border-radius:12px;width:380px;max-width:95vw;max-height:88vh;display:flex;flex-direction:column;overflow:hidden"><div style="padding:11px 14px;border-bottom:1px solid var(--bd);display:flex;align-items:center;gap:7px;flex-shrink:0"><div style="flex:1"><div style="font-size:12px;font-weight:700;color:var(--tx)">?? Style Track GPX</div><div style="font-size:9px;color:var(--mu);margin-top:1px">${ids.length} track — warna, tebal, pola, opacity</div></div><button onclick="document.getElementById('_gpxTrkStyleModal').remove()" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:16px">?</button></div><div style="overflow-y:auto;flex:1;padding:12px">${rows}</div><div style="padding:8px 12px;border-top:1px solid var(--bd);flex-shrink:0"><button onclick="document.getElementById('_gpxTrkStyleModal').remove()" style="width:100%;padding:7px;border-radius:7px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer;font-size:11px">Tutup</button></div></div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

export function setGpxTrackStyle(id, prop, val) {
  const t = state._gpxTrackLayers[id];
  if (!t) return;
  t[prop] = val;
  const dashArr = t.dash === 'dashed' ? '10 5' : t.dash === 'dotted' ? '2 5' : null;
  const opts = {
    color: t.color,
    weight: t.width || 3.5,
    opacity: t.opacity || 0.92,
  };
  if (dashArr) opts.dashArray = dashArr;
  else opts.dashArray = null;
  if (t.layer) t.layer.setStyle(opts);
  const row = document.getElementById(`_gpxTrkRow_${id}`);
  if (row) {
    row.style.borderLeftColor = t.color;
    if (prop === 'color') {
      const ci = document.getElementById(`_gpxTrkCol_${id}`);
      if (ci) ci.value = val;
      const wi = document.getElementById(`_gpxTrkW_${id}`);
      if (wi) wi.style.accentColor = val;
    }
    if (prop === 'dash') {
      row.querySelectorAll('button').forEach((b) => {
        const bd2 =
          b.textContent.trim() === '——' ? 'solid' : b.textContent.trim() === '- -' ? 'dashed' : 'dotted';
        const ac2 = bd2 === val;
        b.style.border = `1px solid ${ac2 ? 'var(--saw)' : 'var(--bd)'}`;
        b.style.background = ac2 ? 'rgba(90,158,53,.18)' : 'var(--s3)';
        b.style.color = ac2 ? 'var(--saw2)' : 'var(--mu)';
      });
    }
  }
}

// --------------------------------------------------------------
// ADD TRACK
// --------------------------------------------------------------
export function addGpxTrack(trkData) {
  if (!state.map || !state.drawnItems || trkData.points.length < 2) return;
  state.shapeId++;
  const id = state.shapeId;
  const lls = trkData.points.map((p) => [p.lat, p.lon]);
  const col = trkData.color || '#58a6ff';
  const layer = L.polyline(lls, {
    color: col,
    weight: 3.5,
    opacity: 0.92,
    dashArray: trkData.isRoute ? [10, 5] : null,
  });
  let len = 0;
  if (typeof turf !== 'undefined') {
    try {
      len = turf.length(
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: trkData.points.map((p) => [p.lon, p.lat]),
          },
        },
        {
          units: 'meters',
        },
      );
    } catch {}
  }
  layer.bindPopup(
    `<b style="color:${col}">${trkData.name}</b><br>${trkData.isRoute ? '? Route' : '? Track'} ${fmtLen(len)}<br><button onclick="openGpxTrackStyleEditor()" style="margin-top:5px;font-size:9px;padding:2px 8px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer">?? Edit Style</button>`,
  );
  const m = {
    id,
    type: 'line',
    len,
    coords: trkData.points.map((p) => [p.lon, p.lat]),
    label: trkData.name || 'GPX Track',
  };
  layer._mid = id;
  state.drawnItems.addLayer(layer);
  state._measureLayerType[id] = 'jalan';
  state.measures.push(m);
  state._gpxTrackLayers[String(id)] = {
    id: String(id),
    layer,
    name: trkData.name,
    color: col,
    width: 3.5,
    dash: trkData.isRoute ? 'dashed' : 'solid',
    opacity: 0.92,
    points: trkData.points,
    isRoute: trkData.isRoute || false,
  };
  renderMeasures();
  updateStats();
}

function importGPXFiles(files) {
  if (!files || !files.length) return;
  if (files.length === 1) {
    importGPXFile(files[0]);
    return;
  }
  showToast(`? Memuat ${files.length} file GPX...`);
  let i = 0;
  function next() {
    if (i >= files.length) {
      showToast(`? ${files.length} file GPX selesai diimport`);
      return;
    }
    importGPXFile(files[i++]);
    setTimeout(next, 180);
  }
  next();
}

export function _gpxRemoveTempTrees(addedIds) {
  if (!addedIds || !addedIds.length) return;
  const s = new Set(addedIds);
  state.trees = state.trees.filter((t) => !s.has(t.id));
}

// --------------------------------------------------------------
// DELETE + CLEAR
// --------------------------------------------------------------
export function deleteGpxWaypoint(id) {
  const wpt = state._gpxWaypoints.find((w) => w.id === id);
  if (wpt && wpt.marker && state._gpxWptLayer) state._gpxWptLayer.removeLayer(wpt.marker);
  state._gpxWaypoints = state._gpxWaypoints.filter((w) => w.id !== id);
  renderGpxWaypointList();
  _gpxUpdateStats();
}

export function clearAllGpxWaypoints() {
  if (!state._gpxWaypoints.length) return;
  showConfirm(`Hapus semua ${state._gpxWaypoints.length} waypoint GPX?`, () => {
    state._gpxWaypoints.forEach((w) => {
      if (w.marker && state._gpxWptLayer) state._gpxWptLayer.removeLayer(w.marker);
    });
    state._gpxWaypoints = [];
    renderGpxWaypointList();
    _gpxUpdateStats();
    showToast('Semua waypoint GPX dihapus');
  });
}

// --------------------------------------------------------------
// RENDER LIST
// --------------------------------------------------------------
export function renderGpxWaypointList() {
  const el = document.getElementById('_gpxWptListEl');
  const badge = document.getElementById('_gpxWptBadge');
  if (!el) return;
  if (badge) badge.textContent = state._gpxWaypoints.length;
  if (!state._gpxWaypoints.length) {
    el.innerHTML =
      '<div style="padding:12px 0;text-align:center;color:var(--mu);font-size:10px;line-height:1.8">Belum ada waypoint GPX.<br>Import dari tab ?? Import.</div>';
    _gpxRefreshExportStat();
    return;
  }
  const totalPg = Math.ceil(state._gpxWaypoints.length / _gpxWptPageSz);
  if (_gpxWptPage >= totalPg) _gpxWptPage = totalPg - 1;
  if (_gpxWptPage < 0) _gpxWptPage = 0;
  const start = _gpxWptPage * _gpxWptPageSz;
  const end = Math.min(start + _gpxWptPageSz, state._gpxWaypoints.length);
  const paging =
    totalPg > 1
      ? `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;font-size:8px;font-family:'Space Mono',monospace;color:var(--mu)"><button onclick="gpxWptPageGo(-1)" ${_gpxWptPage === 0 ? 'disabled style="opacity:.3"' : ''} style="padding:1px 8px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer;font-size:8px">‹</button><span>${_gpxWptPage + 1}/${totalPg} (${state._gpxWaypoints.length})</span><button onclick="gpxWptPageGo(1)" ${_gpxWptPage >= totalPg - 1 ? 'disabled style="opacity:.3"' : ''} style="padding:1px 8px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer;font-size:8px">›</button></div>`
      : '';
  const items = state._gpxWaypoints
    .slice(start, end)
    .map((wpt) => {
      const d = _garminDefs[wpt.sym] || _garminDefs['_default'];
      const css = _gpxSymCSS(wpt.sym);
      const sz = wpt.size || 24;
      const oz = `zoomToGpxWaypoint(${wpt.id},${wpt.lat},${wpt.lng})`;
      return `<div style="display:flex;align-items:center;gap:6px;padding:6px 8px;border:1px solid var(--bd);border-left:3px solid ${d.bg};border-radius:5px;margin-bottom:3px;background:var(--s2);cursor:pointer;transition:.12s" onclick="${oz}" onmouseover="this.style.borderColor='${d.bg}'" onmouseout="this.style.borderColor='var(--bd)'"><div style="width:14px;height:14px;flex-shrink:0;${css}"></div><div style="flex:1;min-width:0"><div style="font-size:10px;font-weight:600;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${wpt.name}${wpt.showInPdf ? ' <span style="font-size:7px;color:var(--saw2)">?PDF</span>' : ''}</div><div style="font-size:8px;color:${d.bg};font-family:'Space Mono',monospace">${wpt.sym} &nbsp;${sz}px</div><div style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace">${wpt.lat.toFixed(6)}, ${wpt.lng.toFixed(6)}${wpt.ele !== null ? ` · ${wpt.ele.toFixed(0)}m` : ''}</div></div><button onclick="event.stopPropagation();openGpxWptEditor(${wpt.id})" title="Simbol" style="background:none;border:1px solid var(--bd);border-radius:4px;color:var(--mu);cursor:pointer;font-size:9px;padding:2px 4px;flex-shrink:0">?</button><button onclick="event.stopPropagation();openGpxSizeEditor(${wpt.id})" title="Ukuran" style="background:none;border:1px solid var(--bd);border-radius:4px;color:var(--mu);cursor:pointer;font-size:9px;padding:2px 4px;flex-shrink:0">?</button><button onclick="event.stopPropagation();deleteGpxWaypoint(${wpt.id})" title="Hapus" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:11px;padding:2px 4px;flex-shrink:0">?</button></div>`;
    })
    .join('');
  el.innerHTML = paging + items;
  _gpxRefreshExportStat();
}

export function gpxWptPageGo(dir) {
  _gpxWptPage += dir;
  renderGpxWaypointList();
}

// --------------------------------------------------------------
// EXPORT
// --------------------------------------------------------------
export function exportGpxWaypointsCSV() {
  if (!state._gpxWaypoints.length) {
    showToast('Belum ada waypoint GPX.');
    return;
  }
  const rows = ['name,sym,size_px,show_in_pdf,status,latitude,longitude,elevation,time,desc'];
  state._gpxWaypoints.forEach((w) => {
    rows.push(
      `"${w.name}","${w.sym}",${w.size || 24},${w.showInPdf ? 1 : 0},"${_gpxSymToStatus(w.sym)}",${w.lat.toFixed(8)},${w.lng.toFixed(8)},${w.ele != null ? w.ele.toFixed(2) : ''},${w.time || ''},${w.desc || ''}`,
    );
  });
  safeDownload(rows.join('\n'), 'text/csv', 'gpx_waypoints.csv');
}

export function exportGpxWaypointsGeoJSON() {
  if (!state._gpxWaypoints.length) {
    showToast('Belum ada waypoint GPX.');
    return;
  }
  const feats = state._gpxWaypoints.map((w) => {
    const d = _garminDefs[w.sym] || _garminDefs['_default'];
    return {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [w.lng, w.lat],
      },
      properties: {
        name: w.name,
        sym: w.sym,
        size_px: w.size || 24,
        color: d.bg,
        status: _gpxSymToStatus(w.sym),
        show_in_pdf: w.showInPdf,
        elevation: w.ele,
        time: w.time,
        desc: w.desc,
      },
    };
  });
  safeDownload(
    JSON.stringify(
      {
        type: 'FeatureCollection',
        features: feats,
        properties: {
          source: 'GPX Garmin',
          tool: 'DroneMap v3 Pro',
          count: feats.length,
        },
      },
      null,
      2,
    ),
    'application/geo+json',
    'gpx_waypoints.geojson',
  );
}

export function exportGpxTracksCSV() {
  const ids = Object.keys(state._gpxTrackLayers);
  if (!ids.length) {
    showToast('Belum ada track GPX.');
    return;
  }
  const rows = ['track_name,color,thickness_px,dash,point_no,latitude,longitude,elevation'];
  ids.forEach((id) => {
    const t = state._gpxTrackLayers[id];
    t.points.forEach((p, i) => {
      rows.push(
        `"${t.name}","${t.color}",${t.width || 3.5},"${t.dash || 'solid'}",${i + 1},${p.lat.toFixed(8)},${p.lon.toFixed(8)},${p.ele != null ? p.ele.toFixed(2) : ''}`,
      );
    });
  });
  safeDownload(rows.join('\n'), 'text/csv', 'gpx_tracks.csv');
}

export function exportGpxTracksGeoJSON() {
  const ids = Object.keys(state._gpxTrackLayers);
  if (!ids.length) {
    showToast('Belum ada track GPX.');
    return;
  }
  const feats = ids.map((id) => {
    const t = state._gpxTrackLayers[id];
    return {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: t.points.map((p) => [p.lon, p.lat, p.ele || 0]),
      },
      properties: {
        name: t.name,
        color: t.color,
        thickness: t.width || 3.5,
        dash: t.dash || 'solid',
        opacity: t.opacity || 0.92,
        point_count: t.points.length,
        is_route: t.isRoute || false,
      },
    };
  });
  safeDownload(
    JSON.stringify(
      {
        type: 'FeatureCollection',
        features: feats,
        properties: {
          source: 'GPX Garmin',
          tool: 'DroneMap v3 Pro',
          track_count: feats.length,
        },
      },
      null,
      2,
    ),
    'application/geo+json',
    'gpx_tracks.geojson',
  );
}

export function _gpxRefreshExportStat() {
  const el = document.getElementById('_gpxExportStatTxt');
  if (!el) return;
  const nW = state._gpxWaypoints.length;
  const nT = Object.keys(state._gpxTrackLayers).length;
  const nPdf = state._gpxWaypoints.filter((w) => w.showInPdf).length;
  if (!nW && !nT) {
    el.textContent = 'Belum ada data GPX.';
    return;
  }
  el.innerHTML =
    (nW
      ? `<span style="color:var(--pu)">?? ${nW} waypoint</span>${nPdf ? ` (${nPdf} masuk PDF)` : ''}`
      : '') +
    (nW && nT ? ' &nbsp;·&nbsp; ' : '') +
    (nT ? `<span style="color:var(--in)">? ${nT} track</span>` : '');
}

// --------------------------------------------------------------
// UI INJECTION
// --------------------------------------------------------------
function _injectGpxUI() {
  // A. Tab Sensus — waypoint list
  const ss = document.querySelector('#tab-sensus .sbody');
  if (ss && !document.getElementById('_gpxSensusSec')) {
    const sec = document.createElement('div');
    sec.className = 's-sec';
    sec.id = '_gpxSensusSec';
    sec.innerHTML =
      '<div class="s-ttl" style="color:var(--pu)">?? Waypoint GPX' +
      ' <span class="tag" id="_gpxWptBadge" style="background:rgba(188,140,255,.18);color:var(--pu);font-family:\'Space Mono\',monospace;margin-left:4px">0</span></div>' +
      '<div id="_gpxWptStats" style="display:none;font-size:9px;font-family:\'Space Mono\',monospace;color:var(--mu);margin-bottom:7px;padding:6px 8px;background:var(--s2);border-radius:5px;border:1px solid var(--bd);line-height:1.6"></div>' +
      '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:7px">' +
      '<button class="btn btn-sc btn-sm" onclick="clearAllGpxWaypoints()">?? Hapus</button>' +
      '<button class="btn btn-sc btn-sm" onclick="exportGpxWaypointsCSV()">?? CSV</button>' +
      '<button class="btn btn-sc btn-sm" onclick="exportGpxWaypointsGeoJSON()">?? GeoJSON</button>' +
      '<button class="btn btn-sc btn-sm" onclick="openGpxBatchSymEditor()" style="border-color:rgba(188,140,255,.5);color:var(--pu)">?? Batch</button>' +
      '<button class="btn btn-sc btn-sm" onclick="toggleGpxWaypointLayer(this)" style="min-width:108px">?? Sembunyikan</button>' +
      '</div>' +
      '<div id="_gpxWptListEl"><div style="padding:12px 0;text-align:center;color:var(--mu);font-size:10px;line-height:1.8">Belum ada waypoint GPX.<br>Import dari tab ?? Import.</div></div>';
    const fs = ss.querySelector('.s-sec');
    if (fs) ss.insertBefore(sec, fs);
    else ss.appendChild(sec);
  }

  // B. Tab Ukur — tombol track style
  const us = document.querySelector('#tab-measure .sbody');
  if (us && !document.getElementById('_gpxTrkBtn')) {
    const btn = document.createElement('div');
    btn.id = '_gpxTrkBtn';
    btn.style.cssText = 'padding:7px 13px;border-bottom:1px solid var(--bd)';
    btn.innerHTML =
      '<button onclick="openGpxTrackStyleEditor()" style="width:100%;padding:6px;border-radius:6px;border:1px solid rgba(88,166,255,.3);background:rgba(88,166,255,.08);color:var(--in);cursor:pointer;font-size:10px">?? Edit Warna &amp; Style Track GPX</button>';
    const mr = us.querySelector('#measureResults');
    if (mr && mr.parentNode) mr.parentNode.insertBefore(btn, mr);
    else us.prepend(btn);
  }

  // C. Tab Import — upload GPX
  const is = document.querySelector('#tab-import .sbody');
  if (is && !document.getElementById('_gpxImportSec')) {
    const gs = document.createElement('div');
    gs.className = 's-sec';
    gs.id = '_gpxImportSec';
    gs.innerHTML =
      '<div class="s-ttl" style="color:var(--pu)">?? GPX — Garmin / GPS</div>' +
      '<div class="ibox" style="margin-bottom:9px;border-left-color:var(--pu)">' +
      'Import <b>.gpx</b> dari Garmin Montana, eTrex, GPSMAP, dll. Pilih banyak file sekaligus.<br>' +
      '<span style="color:var(--pu)">?? Waypoint (wpt)</span> ? Tab Sensus + simbol asli<br>' +
      '<span style="color:var(--in)">? Track/Route</span> ? Tab Ukur · edit style warna &amp; tebal' +
      '</div>' +
      '<button onclick="document.getElementById(\'_gpxFileInput\').click()" style="width:100%;padding:11px;border-radius:7px;border:none;font-size:12px;font-weight:700;cursor:pointer;background:linear-gradient(135deg,#6a1b9a,#9c27b0);color:#fff;margin-bottom:6px">' +
      '?? Import GPX (pilih banyak file sekaligus)' +
      '</button>' +
      '<input type="file" id="_gpxFileInput" accept=".gpx,.xml" multiple style="display:none">' +
      '<div style="font-size:8px;color:var(--mu);font-family:\'Space Mono\',monospace;line-height:1.7;text-align:center">' +
      '? Multi-file · GPX 1.1 · Garmin Montana 680<br>' +
      '<span style="color:rgba(188,140,255,.7)">Simbol &amp; ukuran dapat diubah setelah import via Batch Editor</span>' +
      '</div>';
    const allS = is.querySelectorAll('.s-sec');
    let sesS = null;
    allS.forEach((s) => {
      if ((s.textContent || '').includes('Sesi Kerja')) sesS = s;
    });
    const ib = sesS ? sesS.nextElementSibling : allS[1] || null;
    if (ib) is.insertBefore(gs, ib);
    else is.appendChild(gs);
    document.getElementById('_gpxFileInput').addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length) {
        importGPXFiles(Array.from(e.target.files));
        e.target.value = '';
      }
    });
  }

  // D. Tab Export — seksi GPX
  const es = document.querySelector('#tab-export .sbody');
  if (es && !document.getElementById('_gpxExportSec')) {
    const esec = document.createElement('div');
    esec.className = 's-sec';
    esec.id = '_gpxExportSec';
    esec.innerHTML =
      '<div class="s-ttl" style="color:var(--pu)">?? Export Data GPX</div>' +
      '<p style="font-size:10px;color:var(--mu);margin-bottom:8px;line-height:1.6">' +
      'Export GPX yang sudah diimport, menyertakan <b style="color:var(--tx)">pengaturan simbol, ukuran, warna track terakhir</b>.' +
      '</p>' +
      '<div style="background:var(--s2);border:1px solid var(--bd);border-radius:6px;padding:7px 9px;margin-bottom:8px">' +
      '<div style="font-size:9px;font-family:\'Space Mono\',monospace;color:var(--mu)" id="_gpxExportStatTxt">Belum ada data GPX.</div>' +
      '</div>' +
      '<div style="font-size:8px;color:var(--mu);font-family:\'Space Mono\',monospace;text-transform:uppercase;letter-spacing:.05em;margin-bottom:5px">Waypoint</div>' +
      '<div class="btn-row" style="margin-bottom:9px">' +
      '<button class="btn btn-sc" onclick="exportGpxWaypointsCSV()" style="flex:1;border-color:rgba(188,140,255,.4);color:var(--pu)">?? CSV</button>' +
      '<button class="btn btn-sc" onclick="exportGpxWaypointsGeoJSON()" style="flex:1;border-color:rgba(188,140,255,.4);color:var(--pu)">?? GeoJSON</button>' +
      '</div>' +
      '<div style="font-size:8px;color:var(--mu);font-family:\'Space Mono\',monospace;text-transform:uppercase;letter-spacing:.05em;margin-bottom:5px">Track</div>' +
      '<div class="btn-row">' +
      '<button class="btn btn-sc" onclick="exportGpxTracksCSV()" style="flex:1;border-color:rgba(88,166,255,.4);color:var(--in)">?? CSV</button>' +
      '<button class="btn btn-sc" onclick="exportGpxTracksGeoJSON()" style="flex:1;border-color:rgba(88,166,255,.4);color:var(--in)">?? GeoJSON</button>' +
      '</div>';
    const epf = es.querySelector('#exportPerPhoto');
    if (epf && epf.closest('.s-sec')) es.insertBefore(esec, epf.closest('.s-sec'));
    else es.appendChild(esec);
  }
}

// Konversi icon size (px) ? circle radius
// Size 24px ? radius 7 | size 12px ? radius 4 | size 48px ? radius 15
export function _szToRadius(sz) {
  return Math.max(4, Math.min(15, Math.round((sz || 24) / 3.2)));
}

// --------------------------------------------------------------
// FIX 2b — Re-apply canvas renderer ke waypoint yang sudah ada
// (jika waypoint sudah di-import sebelum patch ini aktif)
// Chunked via requestAnimationFrame agar UI tidak freeze
// --------------------------------------------------------------
function _reapplyCanvasRenderer() {
  if (!state._gpxWaypoints.length) return;
  let i = 0;
  const CHUNK = 50; // proses 50 marker per frame

  function doChunk() {
    const end = Math.min(i + CHUNK, state._gpxWaypoints.length);
    for (; i < end; i++) {
      _gpxAddMarker(state._gpxWaypoints[i]);
    }
    if (i < state._gpxWaypoints.length) {
      requestAnimationFrame(doChunk);
    } else {
      showToast(`? ${state._gpxWaypoints.length} marker ? canvas renderer (performa optimal)`);
      _gpxUpdateStats();
    }
  }
  requestAnimationFrame(doChunk);
}

function importGPXFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    let parsed;
    try {
      parsed = _parseGPXxml(ev.target.result);
    } catch (e) {
      showToast(`? Gagal parse [${file.name}]:\n${e.message}`);
      return;
    }
    let nW = 0;
    let nT = 0;
    if (parsed.waypoints.length) {
      const fw = parsed.waypoints[0];
      _gpxEnsureMap(fw.lat, fw.lon);
      _gpxInitLayer();

      // Step 1: Tambah semua waypoint ke array (tanpa render marker dulu)
      const newWpts = [];
      parsed.waypoints.forEach((wd) => {
        state._gpxWptId++;
        const wpt = {
          id: state._gpxWptId,
          lat: wd.lat,
          lng: wd.lon,
          name: wd.name || `WPT-${String(state._gpxWptId).padStart(3, '0')}`,
          sym: wd.sym || 'Waypoint',
          size: 24,
          ele: wd.ele !== undefined ? wd.ele : null,
          time: wd.time || '',
          desc: wd.desc || '',
          cmt: wd.cmt || '',
          showInPdf: true,
          // default TRUE — semua otomatis masuk PDF
          marker: null,
        };
        state._gpxWaypoints.push(wpt);
        newWpts.push(wpt);
        nW++;
      });

      // Step 2: Fit bounds dulu
      const lats = parsed.waypoints.map((w) => w.lat);
      const lngs = parsed.waypoints.map((w) => w.lon);
      if (state.map) {
        const minLat = Math.min.apply(null, lats);
        const maxLat = Math.max.apply(null, lats);
        const minLng = Math.min.apply(null, lngs);
        const maxLng = Math.max.apply(null, lngs);
        minLat === maxLat && minLng === maxLng
          ? state.map.setView([minLat, minLng], 17)
          : state.map.fitBounds(
              [
                [minLat, minLng],
                [maxLat, maxLng],
              ],
              {
                padding: [50, 50],
              },
            );
      }

      // Step 3: Buat marker dalam chunk via rAF
      showToast(`? Membuat ${nW} marker...`);
      let i = 0;
      const CHUNK = 80;
      function addChunk() {
        const end = Math.min(i + CHUNK, newWpts.length);
        for (; i < end; i++) {
          _gpxAddMarker(newWpts[i]);
        }
        if (i < newWpts.length) {
          requestAnimationFrame(addChunk);
        } else {
          renderGpxWaypointList();
          _gpxUpdateStats();
          updateStats();
          showToast(`? ${file.name}\n?? ${nW} waypoint ? Sensus + PDF otomatis\n? Canvas renderer aktif`);
        }
      }
      requestAnimationFrame(addChunk);
    }
    if (parsed.tracks.length) {
      if (!state.map) {
        const fp2 = parsed.tracks[0].points[0];
        _gpxEnsureMap(fp2.lat, fp2.lon);
      }
      parsed.tracks.forEach((t) => {
        addGpxTrack(t);
        nT++;
      });
      if (state.map && nT > 0 && !nW) {
        const al = [];
        const ag = [];
        parsed.tracks.forEach((t) => {
          t.points.forEach((pt) => {
            al.push(pt.lat);
            ag.push(pt.lon);
          });
        });
        if (al.length)
          state.map.fitBounds(
            [
              [Math.min.apply(null, al), Math.min.apply(null, ag)],
              [Math.max.apply(null, al), Math.max.apply(null, ag)],
            ],
            {
              padding: [40, 40],
            },
          );
        showToast(`? ${file.name}\n? ${nT} track ? Tab Ukur`);
      }
    }
    hideImagePanel();
  };
  reader.onerror = () => {
    showToast(`? Gagal baca: ${file.name}`);
  };
  reader.readAsText(file, 'utf-8');
}

export function openGpxBatchSymEditor() {
  if (!state._gpxWaypoints.length) {
    showToast('Belum ada waypoint GPX.');
    return;
  }
  const ex = document.getElementById('_gpxBatchModal');
  if (ex) ex.remove();
  const grps = {};
  state._gpxWaypoints.forEach((w) => {
    if (!grps[w.sym])
      grps[w.sym] = {
        count: 0,
        sizes: [],
      };
    grps[w.sym].count++;
    grps[w.sym].sizes.push(w.size || 24);
  });
  const rows = Object.keys(grps)
    .map((sym) => {
      const g = grps[sym];
      const avgSz = Math.round(g.sizes.reduce((s, v) => s + v, 0) / g.sizes.length);
      const d = _garminDefs[sym] || _garminDefs['_default'];
      const css = _gpxSymCSS(sym);
      return (
        // Badge "Auto PDF" mengganti tombol toggle PDF
        `<div style="background:var(--s2);border:1px solid var(--bd);border-left:3px solid ${d.bg};border-radius:5px;padding:7px 9px;margin-bottom:5px"><div style="display:flex;align-items:center;gap:7px;margin-bottom:5px"><span style="display:inline-block;width:14px;height:14px;flex-shrink:0;${css}"></span><span style="flex:1;font-size:10px;color:var(--tx);font-weight:600">${sym}</span><span style="font-size:8px;color:var(--mu);font-family:'Space Mono',monospace">${g.count} titik · ${avgSz}px</span></div><div style="display:flex;gap:4px"><button onclick="openGpxBatchReplaceFor('${sym.replace(/'/g, "\\'")}','sym')"  style="flex:1;padding:4px 0;font-size:9px;border-radius:4px;border:1px solid rgba(188,140,255,.35);background:rgba(188,140,255,.1);color:var(--pu);cursor:pointer">?? Simbol</button><button onclick="openGpxBatchReplaceFor('${sym.replace(/'/g, "\\'")}','size')"  style="flex:1;padding:4px 0;font-size:9px;border-radius:4px;border:1px solid rgba(88,166,255,.35);background:rgba(88,166,255,.1);color:var(--in);cursor:pointer">? Ukuran</button><div style="flex:1;padding:4px 0;font-size:8px;border-radius:4px;border:1px solid rgba(90,158,53,.35);background:rgba(90,158,53,.1);color:var(--saw2);text-align:center;display:flex;align-items:center;justify-content:center;font-family:'Space Mono',monospace">? Auto PDF</div></div></div>`
      );
    })
    .join('');
  const modal = document.createElement('div');
  modal.id = '_gpxBatchModal';
  modal.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;z-index:99999;backdrop-filter:blur(6px)';
  modal.innerHTML = `<div style="background:var(--sf);border:1px solid var(--bd);border-radius:12px;width:350px;max-width:95vw;max-height:88vh;display:flex;flex-direction:column;overflow:hidden"><div style="padding:11px 14px;border-bottom:1px solid var(--bd);display:flex;align-items:center;gap:7px;flex-shrink:0"><div style="flex:1"><div style="font-size:12px;font-weight:700;color:var(--tx)">?? Batch Editor — Per Jenis</div><div style="font-size:9px;color:var(--mu);margin-top:1px">? Canvas renderer · Semua waypoint masuk PDF otomatis</div></div><button onclick="document.getElementById('_gpxBatchModal').remove()" style="background:none;border:none;color:var(--mu);cursor:pointer;font-size:16px">?</button></div><div style="overflow-y:auto;flex:1;padding:10px 12px"><div style="background:rgba(90,158,53,.07);border:1px solid rgba(90,158,53,.25);border-radius:6px;padding:8px 10px;margin-bottom:8px;font-size:9px;color:var(--saw2);font-family:'Space Mono',monospace;line-height:1.7">?? <b>SEMUA waypoint otomatis masuk PDF</b><br>Warna di PDF = dari warna simbol Garmin ? status sensus<br>? Renderer: Canvas (semua marker di 1 canvas element)</div>${rows}</div></div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

export function _gpxUpdateStats() {
  const el = document.getElementById('_gpxWptStats');
  if (!el) return;
  if (!state._gpxWaypoints.length) {
    el.style.display = 'none';
    return;
  }
  el.style.display = '';
  const grps = {};
  state._gpxWaypoints.forEach((w) => {
    grps[w.sym] = (grps[w.sym] || 0) + 1;
  });
  const rows = Object.keys(grps)
    .map((sym) => {
      const css = _gpxSymCSS(sym);
      const d = _garminDefs[sym] || _garminDefs['_default'];
      return `<span style="display:inline-flex;align-items:center;gap:3px;margin-right:7px;margin-bottom:2px;cursor:pointer" onclick="openGpxBatchReplaceFor('${sym.replace(/'/g, "\\'")}','sym')" title="Klik ? batch edit"><span style="display:inline-block;width:10px;height:10px;${css}"></span><b style="color:var(--tx)">${grps[sym]}</b><span style="color:${d.bg};font-size:8px">${sym}</span></span>`;
    })
    .join('');
  el.innerHTML = `<div style="display:flex;align-items:center;gap:7px;margin-bottom:3px"><span>Total: <b style="color:var(--saw2)">${state._gpxWaypoints.length}</b></span><span style="font-size:8px;padding:1px 7px;border-radius:8px;background:rgba(90,158,53,.15);color:var(--saw2);font-family:'Space Mono',monospace;border:1px solid rgba(90,158,53,.3)">? Semua masuk PDF</span><span style="font-size:8px;padding:1px 7px;border-radius:8px;background:rgba(88,166,255,.1);color:var(--in);font-family:'Space Mono',monospace;border:1px solid rgba(88,166,255,.25)">? Canvas</span></div><div style="font-size:8px;color:var(--mu);margin-bottom:4px;font-family:'Space Mono',monospace">Klik tipe simbol ? batch edit</div><div style="line-height:2">${rows}</div>`;
  _gpxRefreshExportStat();
}

export function applyGpxBatch(fromSym, mode, val, event) {
  if (event) event.stopPropagation();
  let count = 0;
  state._gpxWaypoints.forEach((w) => {
    if (w.sym !== fromSym) return;
    if (mode === 'sym') {
      w.sym = val;
      _gpxAddMarker(w);
    } else if (mode === 'size') {
      w.size = parseInt(val);
      _gpxAddMarker(w);
    } else if (mode === 'pdf') {
      w.showInPdf = !!val;
    }
    count++;
  });
  renderGpxWaypointList();
  _gpxUpdateStats();

  // Tutup modal target (size picker / sym picker / pdf toggle)
  const m1 = document.getElementById('_gpxBatchTargetModal');
  if (m1) m1.remove();
  if (mode === 'pdf') {
    // PDF toggle ? tutup batch modal juga (behavior sebelumnya)
    const m2 = document.getElementById('_gpxBatchModal');
    if (m2) m2.remove();
  } else {
    // Sym / Size ? KEMBALI ke batch editor
    // Jika batch modal masih ada di DOM, biarkan terbuka
    // Jika sudah tertutup (karena alasan lain), buka ulang
    if (!document.getElementById('_gpxBatchModal')) {
      setTimeout(() => {
        openGpxBatchSymEditor();
      }, 60);
    }
    // Update isi batch modal agar angka/badge segar
    // (batch modal masih terbuka, rows direbuild otomatis saat dibuka ulang)
  }
  const msgs = {
    sym: `${count} waypoint simbol ? ${val}`,
    size: `${count} waypoint ukuran ? ${val}px`,
    pdf: `${count} waypoint ${val ? '? masuk PDF' : '? tidak masuk PDF'}`,
  };
  showToast(`? ${msgs[mode]}`);
}

// @module gpx/gpx
/** Tampilkan/sembunyikan layer waypoint GPX di peta (dipakai tombol di panel Sensus). */
export function toggleGpxWaypointLayer(btn) {
  if (!state._gpxWptLayer) return;
  if (state.map.hasLayer(state._gpxWptLayer)) {
    state.map.removeLayer(state._gpxWptLayer);
    btn.textContent = '?? Tampilkan';
  } else {
    state._gpxWptLayer.addTo(state.map);
    btn.textContent = '?? Sembunyikan';
  }
}

// @module gpx/gpx
/** Zoom peta ke sebuah waypoint GPX dan buka popup-nya. */
export function zoomToGpxWaypoint(id, lat, lng) {
  if (!state.map) return;
  state.map.setView([lat, lng], 18);
  const wpt = state._gpxWaypoints.find((w) => w.id === id);
  if (wpt && wpt.marker) wpt.marker.openPopup();
}

/** Inisialisasi modul gpx/gpx: listener dan suntikan UI. */
export function initGpx() {
  setTimeout(_injectGpxUI, 400);
  setTimeout(() => {
    _injectGpxUI();
    _gpxRefreshExportStat();
  }, 900);
  // --------------------------------------------------------------
  // Jalankan re-apply jika sudah ada waypoint sebelum patch aktif
  // --------------------------------------------------------------
  setTimeout(() => {
    if (state._gpxWaypoints.length > 0) {
      showToast(`? Mengoptimalkan ${state._gpxWaypoints.length} marker...`);
      _reapplyCanvasRenderer();
    }
    _gpxUpdateStats();
  }, 500);
}
