/**
 * Kontrol visual layer foto (feather, blend, brightness, contrast, saturasi).
 */
import { getPhoto } from '../photos/photos.js';

// =====================================================
// LAYER VISUAL CONTROLS
// =====================================================
export function setPhotoFeather(pid, val, inputEl) {
  const p = getPhoto(pid);
  if (!p) return;
  p.feather = parseFloat(val) / 100;
  if (p.overlay && p.overlay.setFeatherVal) p.overlay.setFeatherVal(p.feather);
  if (inputEl) {
    const sv = inputEl.parentNode.querySelector('.slider-val');
    if (sv) sv.textContent = `${Math.round(val)}%`;
  }
}

export function setPhotoBlend(pid, val) {
  const p = getPhoto(pid);
  if (!p) return;
  p.blendMode = val;
  if (p.overlay && p.overlay.setBlendMode) p.overlay.setBlendMode(val);
}

export function setPhotoBrightness(pid, val, inputEl) {
  const p = getPhoto(pid);
  if (!p) return;
  p.brightness = parseInt(val);
  if (p.overlay && p.overlay.setColorAdj) p.overlay.setColorAdj(p.brightness, p.contrast, p.saturation);
  if (inputEl) {
    const sv = inputEl.parentNode.querySelector('.slider-val');
    if (sv) sv.textContent = `${val}%`;
  }
}

export function setPhotoContrast(pid, val, inputEl) {
  const p = getPhoto(pid);
  if (!p) return;
  p.contrast = parseInt(val);
  if (p.overlay && p.overlay.setColorAdj) p.overlay.setColorAdj(p.brightness, p.contrast, p.saturation);
  if (inputEl) {
    const sv = inputEl.parentNode.querySelector('.slider-val');
    if (sv) sv.textContent = `${val}%`;
  }
}

export function setPhotoSaturation(pid, val, inputEl) {
  const p = getPhoto(pid);
  if (!p) return;
  p.saturation = parseInt(val);
  if (p.overlay && p.overlay.setColorAdj) p.overlay.setColorAdj(p.brightness, p.contrast, p.saturation);
  if (inputEl) {
    const sv = inputEl.parentNode.querySelector('.slider-val');
    if (sv) sv.textContent = `${val}%`;
  }
}
