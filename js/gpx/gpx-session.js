/**
 * Simpan/pulihkan waypoint dan track GPX di dalam sesi.
 */
import { state } from '../core/state.js';
import { showToast } from '../core/ui.js';
import {
  _garminDefs,
  _gpxInitLayer,
  _gpxRefreshExportStat,
  _gpxUpdateStats,
  renderGpxWaypointList,
} from './gpx.js';

export function _gpxGetSaveWaypoints() {
  return state._gpxWaypoints.map((w) => ({
    id: w.id,
    lat: w.lat,
    lng: w.lng,
    name: w.name,
    sym: w.sym,
    size: w.size || 24,
    ele: w.ele != null ? w.ele : null,
    time: w.time || '',
    desc: w.desc || '',
    cmt: w.cmt || '',
    showInPdf: !!w.showInPdf,
  }));
}

export function _gpxGetSaveTrackLayers() {
  const result = {};
  Object.keys(state._gpxTrackLayers).forEach((id) => {
    const t = state._gpxTrackLayers[id];
    result[id] = {
      id: t.id,
      name: t.name,
      color: t.color,
      width: t.width,
      dash: t.dash,
      opacity: t.opacity,
      points: t.points,
      // [{lat,lon,ele}] — data plain
      isRoute: !!t.isRoute,
    };
  });
  return result;
}

function _szToRadiusFix(sz) {
  return Math.max(4, Math.min(15, Math.round((sz || 24) / 3.2)));
}

export function _gpxAddMarker(wpt) {
  if (!state.map) return;

  // Buat renderer baru jika belum ada atau di-reset
  if (!state._gpxFreshRenderer) {
    state._gpxFreshRenderer = L.canvas({
      padding: 0.5,
      tolerance: 5,
    });
  }

  // Init layer baru di peta saat ini (jika _gpxWptLayer sudah di-null-kan)
  _gpxInitLayer();

  // Hapus marker lama
  if (wpt.marker) {
    try {
      if (state._gpxWptLayer) state._gpxWptLayer.removeLayer(wpt.marker);
    } catch {}
    wpt.marker = null;
  }
  const def = (_garminDefs && (_garminDefs[wpt.sym] || _garminDefs['_default'])) || {
    bg: '#7d8590',
    bd: '#484f58',
  };
  const sz = wpt.size || 24;
  const r = _szToRadiusFix(sz);
  const mk = L.circleMarker([wpt.lat, wpt.lng], {
    renderer: state._gpxFreshRenderer,
    // ? global, bukan closure
    radius: r,
    fillColor: def.bg,
    fillOpacity: 0.88,
    color: def.bd,
    weight: Math.max(1.5, sz / 16),
    interactive: true,
  });
  mk.bindPopup(
    `<div style="font-family:'Space Mono',monospace;font-size:10px;min-width:160px;line-height:1.8"><b style="font-size:11px;color:${def.bg}">${wpt.name}</b><br><span style="font-size:8px;color:#7d8590">${wpt.sym} &nbsp; r=${r}px</span><br>${wpt.ele !== null ? `Elev: <b>${wpt.ele.toFixed(1)} m</b><br>` : ''}<span style="font-size:8px;color:#7d8590">${wpt.lat.toFixed(6)}, ${wpt.lng.toFixed(6)}</span>${wpt.desc ? `<br><span style="font-size:9px">${wpt.desc}</span>` : ''}<br><div style="display:flex;gap:4px;margin-top:5px"><button onclick="openGpxWptEditor(${wpt.id})" style="font-size:9px;padding:2px 7px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer">? Simbol</button><button onclick="openGpxSizeEditor(${wpt.id})" style="font-size:9px;padding:2px 7px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer">? Ukuran</button></div><div style="font-size:8px;color:var(--saw2);margin-top:3px">? Auto masuk PDF sensus</div></div>`,
    {
      maxWidth: 220,
    },
  );
  if (state._gpxWptLayer) mk.addTo(state._gpxWptLayer);
  wpt.marker = mk;
}

export function _gpxRestoreFromSessionData(gpxData) {
  // -- KRITIS: Reset global renderer --
  // _gpxRenderer di IIFE tidak bisa direset dari luar (closure),
  // tapi window._gpxFreshRenderer yang dipakai _gpxAddMarker baru
  // ini bisa. Setelah di-null, _gpxAddMarker akan buat L.canvas()
  // baru yang ter-attach ke map saat ini.
  state._gpxFreshRenderer = null;

  // Reset array & layer
  state._gpxWaypoints = [];
  if (state._gpxWptLayer) {
    try {
      if (state.map) state.map.removeLayer(state._gpxWptLayer);
    } catch {}
    state._gpxWptLayer = null; // paksa _gpxInitLayer buat layer BARU di map saat ini
  }
  state._gpxTrackLayers = {};

  // Update UI kosong dulu
  renderGpxWaypointList();
  _gpxUpdateStats();
  _gpxRefreshExportStat();
  const trks = (gpxData && gpxData.gpxTrackLayers) || {};
  const hasWpts = gpxData && Array.isArray(gpxData.gpxWaypoints) && gpxData.gpxWaypoints.length > 0;
  const hasTrks = Object.keys(trks).length > 0;
  if (!hasWpts && !hasTrks) return;

  // Restore meta
  if (gpxData.gpxWptId) state._gpxWptId = gpxData.gpxWptId;
  if (gpxData.gpxSymLegend) state._gpxSymLegend = gpxData.gpxSymLegend;

  // -- Restore waypoints --
  if (hasWpts) {
    state._gpxWaypoints = gpxData.gpxWaypoints.map((w) => ({
      id: w.id,
      lat: w.lat,
      lng: w.lng,
      name: w.name,
      sym: w.sym || 'Waypoint',
      size: w.size || 24,
      ele: w.ele != null ? w.ele : null,
      time: w.time || '',
      desc: w.desc || '',
      cmt: w.cmt || '',
      showInPdf: w.showInPdf !== false,
      marker: null,
    }));

    // Tunggu map siap, lalu add marker via rAF (tidak freeze UI)
    function _addMarkers(attempt) {
      if (!state.map) {
        if (attempt < 20) {
          setTimeout(() => {
            _addMarkers(attempt + 1);
          }, 200);
          return;
        }
        console.warn('[GPX Restore] map belum siap setelah 4s');
        return;
      }
      // _gpxInitLayer akan buat layer baru karena _gpxWptLayer sudah null
      _gpxInitLayer();
      let i = 0;
      const CHUNK = 60;
      (function chunk() {
        const end = Math.min(i + CHUNK, state._gpxWaypoints.length);
        for (; i < end; i++) {
          _gpxAddMarker(state._gpxWaypoints[i]);
        }
        if (i < state._gpxWaypoints.length) {
          requestAnimationFrame(chunk);
          return;
        }

        // Selesai — update UI & fit bounds
        renderGpxWaypointList();
        _gpxUpdateStats();
        const lats = state._gpxWaypoints.map((w) => w.lat);
        const lngs = state._gpxWaypoints.map((w) => w.lng);
        try {
          const mLa = Math.min.apply(null, lats);
          const xLa = Math.max.apply(null, lats);
          const mLn = Math.min.apply(null, lngs);
          const xLn = Math.max.apply(null, lngs);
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
      })();
    }
    _addMarkers(0);
  }

  // -- Restore tracks --
  if (hasTrks) {
    function _restoreTrk(attempt) {
      if (!state.drawnItems || !state.map) {
        if (attempt < 20) {
          setTimeout(() => {
            _restoreTrk(attempt + 1);
          }, 200);
          return;
        }
        return;
      }
      // Bangun lookup mid ? layer dari drawnItems (sudah di-restore oleh _restoreMeasureLayers)
      const byId = {};
      state.drawnItems.eachLayer((l) => {
        if (l._mid !== undefined) byId[String(l._mid)] = l;
      });
      Object.keys(trks).forEach((id) => {
        const t = trks[id];
        const lyr = byId[id];
        if (!lyr) return;

        // Re-apply style GPX asli
        const dashArr = t.dash === 'dashed' ? '10 5' : t.dash === 'dotted' ? '2 5' : null;
        try {
          lyr.setStyle({
            color: t.color || '#58a6ff',
            weight: t.width || 3.5,
            opacity: t.opacity || 0.92,
            dashArray: dashArr,
          });
        } catch {}

        // Re-bind popup
        const col = t.color || '#58a6ff';
        lyr.bindPopup(
          `<b style="color:${col}">${t.name || 'GPX Track'}</b><br>${t.isRoute ? '? Route' : '? Track'}<br><button onclick="openGpxTrackStyleEditor()" style="margin-top:5px;font-size:9px;padding:2px 8px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--tx);cursor:pointer">?? Edit Style</button>`,
        );
        state._gpxTrackLayers[id] = {
          id,
          layer: lyr,
          name: t.name || 'GPX Track',
          color: col,
          width: t.width || 3.5,
          dash: t.dash || 'solid',
          opacity: t.opacity || 0.92,
          points: t.points || [],
          isRoute: !!t.isRoute,
        };
      });
      _gpxRefreshExportStat();
    }
    _restoreTrk(0);
  }
  const nW = (state._gpxWaypoints || []).length;
  const nT = Object.keys(state._gpxTrackLayers).length;
  if ((nW || nT) && true) {
    showToast(
      `?? GPX dipulihkan:${nW ? ` ${nW} waypoint` : ''}${nT ? `${nW ? ' +' : ''} ${nT} track` : ''}\n? Renderer baru — muncul di basemap`,
    );
  }
}
