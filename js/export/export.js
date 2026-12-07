/**
 * Ekspor GeoJSON gabungan, CSV koordinat, dan GeoJSON per foto.
 */
import { state } from '../core/state.js';
import { safeDownload } from '../core/ui.js';
import { renderMeasures } from '../measure/measure.js';
import { getPhoto } from '../photos/photos.js';

// =====================================================
// UNITS
// =====================================================
export function setUnit(u, el) {
  document.querySelectorAll('#areaUnitRow .unit-btn').forEach((b) => {
    b.classList.remove('active');
  });
  el.classList.add('active');
  state.areaUnit = u;
  renderMeasures();
}

export function setLenUnit(u, el) {
  document.querySelectorAll('#lenUnitRow .unit-btn').forEach((b) => {
    b.classList.remove('active');
  });
  el.classList.add('active');
  state.lenUnit = u;
  renderMeasures();
}

export function fmtArea(sqm) {
  if (state.areaUnit === 'm2') return `${sqm.toFixed(2)} m²`;
  if (state.areaUnit === 'ha') return `${(sqm / 10000).toFixed(6)} ha`;
  if (state.areaUnit === 'acres') return `${(sqm / 4046.86).toFixed(4)} acres`;
  return sqm >= 10000 ? `${(sqm / 10000).toFixed(4)} ha` : `${sqm.toFixed(2)} m²`;
}

export function fmtLen(m) {
  if (state.lenUnit === 'm') return `${m.toFixed(2)} m`;
  if (state.lenUnit === 'km') return `${(m / 1000).toFixed(4)} km`;
  return m >= 1000 ? `${(m / 1000).toFixed(3)} km` : `${m.toFixed(2)} m`;
}

// =====================================================
// EXPORT
// =====================================================
export function buildGeoJSON() {
  const features = [];
  state.photos
    .filter((p) => p.georef)
    .forEach((photo) => {
      if (photo.corners) {
        const c = photo.corners;
        features.push({
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [c.tl.lng, c.tl.lat],
                [c.tr.lng, c.tr.lat],
                [c.br.lng, c.br.lat],
                [c.bl.lng, c.bl.lat],
                [c.tl.lng, c.tl.lat],
              ],
            ],
          },
          properties: {
            feature_type: 'photo_bounds',
            photo_name: photo.name,
            gcp_count: photo.gcps.length,
          },
        });
      }
      photo.gcps.forEach((g, i) => {
        features.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [g.lng, g.lat],
          },
          properties: {
            feature_type: 'gcp',
            photo_name: photo.name,
            gcp_index: i + 1,
            pixel_x: Math.round(g.px),
            pixel_y: Math.round(g.py),
          },
        });
      });
    });
  state.trees.forEach((t) => {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [t.lng, t.lat],
      },
      properties: {
        feature_type: 'palm_tree',
        no_pokok: t.no,
        blok: t.block,
        status: t.status,
        catatan: t.note,
      },
    });
  });
  // Include semua Batas Kebun polygon aktif
  if (state._batasKebunIds.size > 0 && state.drawnItems) {
    state.drawnItems.eachLayer((layer) => {
      if (state._batasKebunIds.has(layer._mid) && layer.toGeoJSON) {
        const mm = state.measures.find((m) => m.id === layer._mid) || {};
        const f = layer.toGeoJSON();
        f.properties = {
          feature_type: 'batas_kebun',
          label: mm.label || 'Batas Blok',
        };
        features.push(f);
      }
    });
  }
  if (state.drawnItems) {
    state.drawnItems.eachLayer((layer) => {
      if (!layer.toGeoJSON) return;
      const f = layer.toGeoJSON();
      const id = layer._mid;
      const m = state.measures.find((x) => x.id === id) || {};
      f.properties = {
        id,
        feature_type: 'measurement',
        label: m.label || `Shape #${id}`,
        type: m.type || 'unknown',
      };
      if (m.area !== undefined) {
        f.properties.area_m2 = +m.area.toFixed(4);
        f.properties.area_ha = +(m.area / 10000).toFixed(6);
        f.properties.perimeter_m = +m.perim.toFixed(4);
        if (m.treesInside !== undefined) f.properties.trees_count = m.treesInside;
      }
      if (m.len !== undefined) f.properties.length_m = +m.len.toFixed(4);
      features.push(f);
    });
  }
  return {
    type: 'FeatureCollection',
    features,
    properties: {
      generated: new Date().toISOString(),
      tool: 'DroneMap v3 Pro',
      total_photos: state.photos.length,
      georef_photos: state.photos.filter((p) => p.georef).length,
      total_measurements: state.measures.length,
      total_trees: state.trees.length,
      batas_kebun_set: !!state._batasKebunId,
    },
  };
}

export function exportGeoJSON() {
  safeDownload(JSON.stringify(buildGeoJSON(), null, 2), 'application/geo+json', 'dronemap_sawit.geojson');
}

export function copyGeoJSON() {
  const gj = buildGeoJSON();
  const btn = document.getElementById('btnCopy');
  navigator.clipboard
    .writeText(JSON.stringify(gj, null, 2))
    .then(() => {
      btn.textContent = '? Tersalin!';
      setTimeout(() => {
        btn.textContent = '?? Copy Clipboard';
      }, 2500);
    })
    .catch(() => {
      btn.textContent = 'Gagal copy';
    });
}

export function exportCSV() {
  const rows = ['shape_id,label,type,vertex_no,latitude,longitude'];
  state.measures.forEach((m) => {
    if (m.coords)
      m.coords.forEach((c, i) => {
        rows.push(`${m.id},"${m.label}",${m.type},${i + 1},${c[1].toFixed(8)},${c[0].toFixed(8)}`);
      });
    else if (m.type === 'marker')
      rows.push(`${m.id},"${m.label}",marker,1,${m.lat.toFixed(8)},${m.lng.toFixed(8)}`);
  });
  safeDownload(rows.join('\n'), 'text/csv', 'koordinat.csv');
}

function buildPhotoGeoJSON(photo) {
  const features = [];
  if (photo.corners) {
    const c = photo.corners;
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [c.tl.lng, c.tl.lat],
            [c.tr.lng, c.tr.lat],
            [c.br.lng, c.br.lat],
            [c.bl.lng, c.bl.lat],
            [c.tl.lng, c.tl.lat],
          ],
        ],
      },
      properties: {
        feature_type: 'photo_bounds',
        photo_name: photo.name,
      },
    });
  }
  photo.gcps.forEach((g, i) => {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [g.lng, g.lat],
      },
      properties: {
        feature_type: 'gcp',
        index: i + 1,
        pixel_x: Math.round(g.px),
        pixel_y: Math.round(g.py),
      },
    });
  });
  return {
    type: 'FeatureCollection',
    features,
    properties: {
      photo_name: photo.name,
      generated: new Date().toISOString(),
    },
  };
}

export function exportPhotoGeoJSON(pid) {
  const p = getPhoto(pid);
  if (!p) return;
  safeDownload(
    JSON.stringify(buildPhotoGeoJSON(p), null, 2),
    'application/geo+json',
    `${p.name.replace(/\.[^.]+$/, '')}.geojson`,
  );
}

export function updateExportPerPhoto() {
  const el = document.getElementById('exportPerPhoto');
  const gp = state.photos.filter((p) => p.georef);
  if (gp.length === 0) {
    el.innerHTML = '<div style="font-size:10px;color:var(--mu)">Belum ada foto georef.</div>';
    return;
  }
  el.innerHTML = gp
    .map(
      (p) =>
        `<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><div style="flex:1;font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--tx)">${p.name}</div><button class="btn btn-sc btn-sm" onclick="exportPhotoGeoJSON(${p.id})">?? GeoJSON</button></div>`,
    )
    .join('');
}
