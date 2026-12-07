/**
 * Seamline Voronoi untuk foto yang saling tumpang tindih.
 */
import { state } from '../core/state.js';
import { setStatus } from '../core/ui.js';

// =====================================================
// VORONOI SEAMLINE (auto-seamline dari center foto)
// =====================================================
export function toggleSeamline(checked) {
  state._seamlineMode = !!checked;
  if (state._seamlineMode) {
    computeAllVoronoi();
    setStatus('? Seamline otomatis aktif — setiap foto hanya tampil di area terdekat kameranya', 'green');
  } else {
    state.photos.forEach((p) => {
      p.voronoiCell = null;
      if (p.overlay && p.overlay.forceUpdate) p.overlay.forceUpdate();
    });
    setStatus('Seamline dinonaktifkan — foto tampil penuh', 'amber');
  }
}

// Sutherland-Hodgman clip polygon ke half-plane yang lebih dekat ke 'mine' dari 'other'
function _clipPolyHalfPlane(poly, mine, other) {
  if (!poly || poly.length === 0) return [];
  const mx = (mine.x + other.x) / 2;
  const my = (mine.y + other.y) / 2;
  const nx = mine.x - other.x;
  const ny = mine.y - other.y;
  function inside(p) {
    return (p.x - mx) * nx + (p.y - my) * ny >= 0;
  }
  function intersect(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const denom = dx * nx + dy * ny;
    if (Math.abs(denom) < 1e-12) return null;
    const t = ((mx - a.x) * nx + (my - a.y) * ny) / denom;
    return {
      x: a.x + t * dx,
      y: a.y + t * dy,
    };
  }
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i - 1 + poly.length) % poly.length];
    const ci = inside(cur);
    const pi = inside(prev);
    if (ci) {
      if (!pi) {
        const ix = intersect(prev, cur);
        if (ix) out.push(ix);
      }
      out.push(cur);
    } else if (pi) {
      const ix2 = intersect(prev, cur);
      if (ix2) out.push(ix2);
    }
  }
  return out;
}

function computePhotoVoronoiCell(photo, allPhotos) {
  if (!photo.georef || !photo.corners) return null;
  // Hitung center foto
  const refLat =
    (photo.corners.tl.lat + photo.corners.tr.lat + photo.corners.br.lat + photo.corners.bl.lat) / 4;
  const refLng =
    (photo.corners.tl.lng + photo.corners.tr.lng + photo.corners.br.lng + photo.corners.bl.lng) / 4;

  // Average lat untuk proyeksi equirectangular
  let sumLat = 0;

  let cnt = 0;
  allPhotos.forEach((p) => {
    if (p.corners) {
      sumLat += (p.corners.tl.lat + p.corners.br.lat) / 2;
      cnt++;
    }
  });
  const avgLat = cnt > 0 ? sumLat / cnt : refLat;
  const cosLat = Math.cos((avgLat * Math.PI) / 180);
  function toXY(lat, lng) {
    return {
      x: lng * 111320 * cosLat,
      y: lat * 111320,
    };
  }
  function fromXY(x, y) {
    return {
      lat: y / 111320,
      lng: x / (111320 * cosLat),
    };
  }

  // Bounding box semua foto + margin
  let minLat = Infinity;

  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  allPhotos.forEach((p) => {
    if (!p.bounds) return;
    minLat = Math.min(minLat, p.bounds[0][0]);
    maxLat = Math.max(maxLat, p.bounds[1][0]);
    minLng = Math.min(minLng, p.bounds[0][1]);
    maxLng = Math.max(maxLng, p.bounds[1][1]);
  });
  const dlat = (maxLat - minLat) * 0.15;
  const dlng = (maxLng - minLng) * 0.15;
  minLat -= dlat;
  maxLat += dlat;
  minLng -= dlng;
  maxLng += dlng;
  // Initial cell = full bounding rect
  let cell = [toXY(minLat, minLng), toXY(minLat, maxLng), toXY(maxLat, maxLng), toXY(maxLat, minLng)];
  const mine = toXY(refLat, refLng);
  // Clip to each other photo's half-plane
  allPhotos.forEach((other) => {
    if (other.id === photo.id || !other.corners) return;
    const oLat =
      (other.corners.tl.lat + other.corners.tr.lat + other.corners.br.lat + other.corners.bl.lat) / 4;
    const oLng =
      (other.corners.tl.lng + other.corners.tr.lng + other.corners.br.lng + other.corners.bl.lng) / 4;
    cell = _clipPolyHalfPlane(cell, mine, toXY(oLat, oLng));
    if (cell.length === 0) return;
  });
  if (cell.length < 3) return null;
  return cell.map((pt) => fromXY(pt.x, pt.y));
}

export function computeAllVoronoi() {
  const gp = state.photos.filter((p) => p.georef && p.corners);
  if (gp.length < 2) {
    // 1 foto — tidak perlu seamline
    gp.forEach((p) => {
      p.voronoiCell = null;
      if (p.overlay && p.overlay.forceUpdate) p.overlay.forceUpdate();
    });
    return;
  }
  gp.forEach((photo) => {
    photo.voronoiCell = computePhotoVoronoiCell(photo, gp);
  });
  // Refresh semua overlay
  state.photos.forEach((p) => {
    if (p.overlay && p.overlay.forceUpdate) p.overlay.forceUpdate();
  });
}
