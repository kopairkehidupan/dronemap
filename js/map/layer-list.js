/**
 * Daftar layer di sidebar: tampil/sembunyi foto, opacity, basemap.
 */
import { state } from '../core/state.js';
import { _lazyLoadPhotoThumbs, getPhoto } from '../photos/photos.js';

// =====================================================
// LAYER LIST UI
// =====================================================
function renderLayerListBase() {
  const el = document.getElementById('layerList');
  const georefPhotos = state.photos.filter((p) => p.georef);
  if (georefPhotos.length === 0) {
    el.innerHTML =
      '<div style="padding:10px 0;text-align:center;color:var(--mu);font-size:10px">Belum ada foto yang di-georeference.</div>';
    return;
  }
  const sorted = georefPhotos.slice().sort((a, b) => (b.zOrder || 0) - (a.zOrder || 0));
  el.innerHTML = sorted
    .map((p, i) => {
      const isTop = i === 0;
      const isBot = i === sorted.length - 1;
      const hasOffset = p.offsetLat !== 0 || p.offsetLng !== 0;
      const featherPct = Math.round((p.feather !== undefined && p.feather !== null ? p.feather : 0) * 100);
      const blendOpts = ['normal', 'multiply', 'screen', 'overlay', 'lighten', 'darken'];
      // ← LAZY thumb
      const thumbHtml = `<img class="lay-thumb" data-src="${p.id}" src="" alt="" style="background:var(--s3)">`;
      return `<div class="lay-row" style="border-left:3px solid ${hasOffset ? 'var(--saw)' : 'var(--bd)'}"><div class="lay-row-head">${thumbHtml}<span class="lay-name" title="${p.name}">${p.name}</span><div style="display:flex;gap:2px;margin-right:4px"><button class="zord-btn" onclick="movePhotoUp(${p.id})" ${isTop ? 'disabled style="opacity:.3"' : ''}>▲</button><button class="zord-btn" onclick="movePhotoDown(${p.id})" ${isBot ? 'disabled style="opacity:.3"' : ''}>▼</button></div><label class="toggle"><input type="checkbox" ${p.visible ? 'checked' : ''} onchange="togglePhotoLayer(${p.id},this.checked)"><span class="toggle-sl"></span></label></div><div class="slider-row"><label class="adj-lbl">Opacity</label><input type="range" min="0" max="100" value="${Math.round(p.opacity * 100)}" oninput="setPhotoOpacity(${p.id},this.value,this)"><span class="slider-val">${Math.round(p.opacity * 100)}%</span></div><div class="slider-row" style="margin-top:3px"><label class="adj-lbl">Feather</label><input type="range" min="0" max="25" value="${featherPct}" oninput="setPhotoFeather(${p.id},this.value,this)"><span class="slider-val">${featherPct}%</span></div><div class="slider-row" style="margin-top:3px"><label class="adj-lbl">Cerah</label><input type="range" min="50" max="200" value="${p.brightness || 100}" oninput="setPhotoBrightness(${p.id},this.value,this)"><span class="slider-val">${p.brightness || 100}%</span></div><div class="slider-row" style="margin-top:3px"><label class="adj-lbl">Kontras</label><input type="range" min="50" max="200" value="${p.contrast || 100}" oninput="setPhotoContrast(${p.id},this.value,this)"><span class="slider-val">${p.contrast || 100}%</span></div><div class="slider-row" style="margin-top:3px"><label class="adj-lbl">Saturasi</label><input type="range" min="0" max="200" value="${p.saturation || 100}" oninput="setPhotoSaturation(${p.id},this.value,this)"><span class="slider-val">${p.saturation || 100}%</span></div><div style="margin-top:5px;display:flex;align-items:center;gap:6px"><span style="font-size:9px;color:var(--mu);min-width:44px">Blend</span><select class="blend-sel" onchange="setPhotoBlend(${p.id},this.value)">${blendOpts.map((m) => `<option value="${m}"${(p.blendMode || 'normal') === m ? ' selected' : ''}>${m}</option>`).join('')}</select></div><div class="lay-offset" style="margin-top:3px">Δ <span id="offset_${p.id}">${hasOffset ? `${p.offsetLat.toFixed(6)} / ${p.offsetLng.toFixed(6)}` : '0 / 0'}</span>${hasOffset ? ` <button onclick="resetPhotoOffset(${p.id})" style="font-size:8px;padding:1px 5px;border-radius:3px;border:1px solid var(--bd);background:var(--s2);color:var(--mu);cursor:pointer">↺ Reset</button>` : ''}</div><div style="margin-top:5px"><button onclick="toggleGeserMode(${p.id},this)" id="btnGeser_${p.id}" style="width:100%;padding:4px 0;font-size:9px;border-radius:4px;border:1px solid var(--bd);background:var(--s2);color:var(--mu);cursor:pointer;font-family:'Space Mono',monospace;transition:.15s"${state._geserPhotoId === p.id ? ' style="border-color:var(--ac);background:rgba(240,165,0,.15);color:var(--ac)"' : ''}>✥ Geser Foto</button>${state._geserPhotoId === p.id ? '<div style="margin-top:4px;font-size:9px;color:var(--ac);font-family:\'Space Mono\',monospace;text-align:center;background:rgba(240,165,0,.07);border-radius:3px;padding:3px 6px">Drag marker ✥ di peta untuk geser foto</div>' : ''}</div></div>`;
    })
    .join('');
  // Lazy load thumbs
  _lazyLoadPhotoThumbs(el);
}

export function toggleLayerGroup(type, on) {
  if (!state.map) return;
  if (type === 'draw') {
    if (state.drawnItems) {
      if (on) state.drawnItems.addTo(state.map);
      else state.map.removeLayer(state.drawnItems);
    }
  }
  if (type === 'gcp') {
    state.photos.forEach((p) => {
      if (p.gcpLayer) {
        if (on) p.gcpLayer.addTo(state.map);
        else state.map.removeLayer(p.gcpLayer);
      }
    });
  }
  if (type === 'trees') {
    if (state._treeLayer) {
      if (on) state._treeLayer.addTo(state.map);
      else state.map.removeLayer(state._treeLayer);
    }
  }
}

const bDefs = {
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attr: 'OSM',
    mn: 19,
  },
  esri: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attr: 'Design By Erik Simarmata',
    mn: 19,
  },
  topo: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attr: 'Topo',
    mn: 17,
  },
  dark: {
    url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png',
    attr: 'Stadia Dark',
    mn: 20,
  },
};

export function setBasemap(key, el) {
  document.querySelectorAll('.bmap-btn').forEach((b) => {
    b.classList.remove('active');
  });
  el.classList.add('active');
  if (!state.map) return;
  if (state.baseTile) {
    state.map.removeLayer(state.baseTile);
    state.baseTile = null;
  }
  const d = bDefs[key];
  if (d && d.url) {
    state.baseTile = L.tileLayer(d.url, {
      attribution: d.attr,
      maxZoom: 22,
      maxNativeZoom: d.mn,
    }).addTo(state.map);
    state.baseTile.bringToBack();
  }
}

// ============================================================
// FIX: togglePhotoLayer — CSS-based visibility (bukan removeLayer)
// ============================================================
export function togglePhotoLayer(pid, on) {
  const p = getPhoto(pid);
  if (!p) return;
  p.visible = on;
  if (!p.overlay) {
    // Foto belum pernah di-georeference — tidak ada overlay, tidak ada aksi
    return;
  }
  if (on) {
    // ── TAMPILKAN ──────────────────────────────────────────────
    if (p.overlay._canvas) {
      // Canvas masih ada di DOM (hanya disembunyikan CSS) → restore
      p.overlay._canvas.style.display = '';
      p.overlay._canvas.style.opacity = p.opacity;
      // Paksa re-render jika viewport berubah saat tersembunyi
      if (p.overlay._ofc) {
        p.overlay._update();
      } else {
        // _ofc hilang (mungkin karena refresh/session load), rebuild
        p.overlay._buildOfc();
      }
    } else {
      // Canvas tidak ada sama sekali → overlay belum pernah addTo
      // atau sudah di-removeLayer sebelumnya (fallback aman)
      p.overlay.addTo(state.map);
      p.overlay._buildOfc();
    }
  } else {
    // ── SEMBUNYIKAN ────────────────────────────────────────────
    if (p.overlay._canvas) {
      // Cukup sembunyikan canvas via CSS — JANGAN removeLayer
      // Ini mencegah onRemove() menghancurkan _ofc
      p.overlay._canvas.style.display = 'none';
    } else {
      // Canvas tidak ada — berarti layer belum di-add, tidak ada aksi
    }
  }
}

// ============================================================
// FIX: setPhotoOpacity — pastikan opacity sync dengan visibility
// ============================================================
export function setPhotoOpacity(pid, val, inputEl) {
  const p = getPhoto(pid);
  if (!p) return;
  p.opacity = val / 100;
  // Gunakan setOpacityVal jika tersedia
  if (p.overlay && p.overlay.setOpacityVal) {
    p.overlay.setOpacityVal(p.opacity);
  } else if (p.overlay && p.overlay._canvas && p.visible) {
    p.overlay._canvas.style.opacity = p.opacity;
  }
  if (inputEl) {
    const sv = inputEl.parentNode.querySelector('.slider-val');
    if (sv) sv.textContent = `${val}%`;
  }
}

// @module map/layer-list
/** Render daftar layer. Foto lama yang belum punya flag `visible` dianggap terlihat. */
export function renderLayerList() {
  state.photos.forEach((p) => {
    if (p.visible === undefined) p.visible = true;
  });
  renderLayerListBase();
}
