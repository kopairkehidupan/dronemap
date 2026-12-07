/**
 * Normalisasi warna antar foto (rata-rata warna, brightness/contrast).
 */
import { state } from '../core/state.js';
import { setStatus } from '../core/ui.js';
import { renderLayerList } from '../map/layer-list.js';
import { renderPhotoList } from './photos.js';

// =====================================================
// COLOR NORMALIZATION
// =====================================================
function sampleImageAvgColor(imgSrc, callback) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const ofc = document.createElement('canvas');
    const sw = Math.min(img.naturalWidth, 200);
    const sh = Math.min(img.naturalHeight, 200);
    ofc.width = sw;
    ofc.height = sh;
    const ctx = ofc.getContext('2d');
    ctx.drawImage(img, 0, 0, sw, sh);
    const d = ctx.getImageData(0, 0, sw, sh).data;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (let i = 0; i < d.length; i += 4) {
      rSum += d[i];
      gSum += d[i + 1];
      bSum += d[i + 2];
      count++;
    }
    callback({
      r: rSum / count,
      g: gSum / count,
      b: bSum / count,
    });
  };
  img.src = imgSrc;
}

export function autoNormalizeColors() {
  const georefPhotos = state.photos.filter((p) => p.georef && p.src);
  if (georefPhotos.length < 2) {
    document.getElementById('colorNormStatus').textContent = 'Perlu =2 foto georef untuk normalisasi.';
    return;
  }
  document.getElementById('colorNormStatus').textContent = 'Menganalisis warna foto...';
  const avgColors = [];
  let done = 0;
  georefPhotos.forEach((p, i) => {
    sampleImageAvgColor(p.src, (avg) => {
      avgColors[i] = {
        photo: p,
        avg,
      };
      done++;
      if (done === georefPhotos.length) {
        const refR = avgColors.reduce((s, x) => s + x.avg.r, 0) / avgColors.length;
        const refG = avgColors.reduce((s, x) => s + x.avg.g, 0) / avgColors.length;
        const refB = avgColors.reduce((s, x) => s + x.avg.b, 0) / avgColors.length;
        const refLuma = 0.299 * refR + 0.587 * refG + 0.114 * refB;
        avgColors.forEach((item) => {
          const p = item.photo;
          const avg = item.avg;
          const luma = 0.299 * avg.r + 0.587 * avg.g + 0.114 * avg.b;
          let brightFactor = refLuma / Math.max(luma, 1);
          brightFactor = Math.max(0.7, Math.min(1.4, brightFactor));
          p.brightness = Math.round(brightFactor * 100);
          p.colorNormApplied = true;
          if (p.overlay && p.overlay.setColorAdj)
            p.overlay.setColorAdj(p.brightness, p.contrast, p.saturation);
          else if (p.overlay && p.overlay.forceUpdate) p.overlay.forceUpdate();
        });
        document.getElementById('colorNormStatus').textContent =
          `? Normalisasi selesai (${georefPhotos.length} foto, ref luma: ${Math.round(refLuma)})`;
        renderPhotoList();
        renderLayerList();
        setStatus('Normalisasi warna selesai', 'green');
      }
    });
  });
}

export function resetAllColorAdj() {
  state.photos.forEach((p) => {
    p.brightness = 100;
    p.contrast = 100;
    p.saturation = 100;
    p.hue = 0;
    p.colorNormApplied = false;
    if (p.overlay && p.overlay.setColorAdj) p.overlay.setColorAdj(100, 100, 100);
    else if (p.overlay && p.overlay.forceUpdate) p.overlay.forceUpdate();
  });
  document.getElementById('colorNormStatus').textContent = 'Reset — semua adjustment dibatalkan';
  renderPhotoList();
  renderLayerList();
}
