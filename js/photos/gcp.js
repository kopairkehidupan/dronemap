/**
 * Ground Control Point: modal input, daftar, cakupan (convex hull), status & saran sebaran GCP.
 */
import { state } from '../core/state.js';
import { getPhoto, renderPhotoList, updateStats } from './photos.js';

// =====================================================
// *** PATCH 1: CONVEX HULL UTILITIES ***
// =====================================================
export function convexHull(pts) {
  if (pts.length < 3) return pts.slice();
  const n = pts.length;
  let start = 0;
  for (let i = 1; i < n; i++)
    if (pts[i].x < pts[start].x || (pts[i].x === pts[start].x && pts[i].y < pts[start].y)) start = i;
  const hull = [];
  let cur = start;
  let limit = 0;
  do {
    hull.push(pts[cur]);
    let nxt = (cur + 1) % n;
    for (let j = 0; j < n; j++) {
      const cr =
        (pts[nxt].x - pts[cur].x) * (pts[j].y - pts[cur].y) -
        (pts[nxt].y - pts[cur].y) * (pts[j].x - pts[cur].x);
      if (cr < 0) nxt = j;
    }
    cur = nxt;
    limit++;
  } while (cur !== start && limit <= n + 1);
  return hull;
}

export function hullArea(hull) {
  let a = 0;
  const n = hull.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += hull[i].x * hull[j].y - hull[j].x * hull[i].y;
  }
  return Math.abs(a) / 2;
}

// Returns array of corner direction names that are not covered by GCPs
function gcpCoverageDir(gcps, W, H) {
  if (!gcps || gcps.length === 0) return ['kiri-atas', 'kanan-atas', 'kiri-bawah', 'kanan-bawah'];
  const m = 0.28;
  const corners = [
    {
      n: 'kiri-atas',
      x: 0,
      y: 0,
    },
    {
      n: 'kanan-atas',
      x: W,
      y: 0,
    },
    {
      n: 'kiri-bawah',
      x: 0,
      y: H,
    },
    {
      n: 'kanan-bawah',
      x: W,
      y: H,
    },
  ];
  return corners
    .filter((c) => !gcps.some((g) => Math.abs(g.px - c.x) < W * m && Math.abs(g.py - c.y) < H * m))
    .map((c) => c.n);
}

// =====================================================
// GCP MODAL
// =====================================================
export function openGCPModal(x, y) {
  const p = getPhoto(state.currentPhotoId);
  if (!p) return;
  state.pendingPx = {
    x,
    y,
  };
  document.getElementById('modalNum').textContent = p.gcps.length + 1;
  document.getElementById('modalPx').textContent = `${Math.round(x)}, ${Math.round(y)}`;
  document.getElementById('modalPhotoName').textContent = p.name;
  document.getElementById('inLat').value = '';
  document.getElementById('inLng').value = '';
  document.getElementById('inLat').classList.remove('err');
  document.getElementById('inLng').classList.remove('err');
  document.getElementById('gcpModal').classList.remove('hidden');
  setTimeout(() => {
    document.getElementById('inLat').focus();
  }, 50);
}

export function closeModal() {
  document.getElementById('gcpModal').classList.add('hidden');
  state.pendingPx = null;
}

export function saveGCP() {
  const lat = parseFloat(document.getElementById('inLat').value);
  const lng = parseFloat(document.getElementById('inLng').value);
  const lE = document.getElementById('inLat');
  const lnE = document.getElementById('inLng');
  lE.classList.remove('err');
  lnE.classList.remove('err');
  let err = false;
  if (isNaN(lat) || lat < -90 || lat > 90) {
    lE.classList.add('err');
    err = true;
  }
  if (isNaN(lng) || lng < -180 || lng > 180) {
    lnE.classList.add('err');
    err = true;
  }
  if (err) return;
  const p = getPhoto(state.currentPhotoId);
  if (!p) return;
  p.gcps.push({
    px: state.pendingPx.x,
    py: state.pendingPx.y,
    lat,
    lng,
    id: Date.now(),
  });
  closeModal();
  renderGCPList();
  redrawCanvas(p);
  updateGCPStatus();
  renderPhotoList();
  updateStats();
}

export function deleteGCP(pid, gid) {
  const p = getPhoto(pid);
  if (!p) return;
  p.gcps = p.gcps.filter((g) => g.id !== gid);
  renderGCPList();
  redrawCanvas(p);
  updateGCPStatus();
  renderPhotoList();
  updateStats();
}

export function clearPhotoGCP() {
  const p = getPhoto(state.currentPhotoId);
  if (!p) return;
  p.gcps = [];
  renderGCPList();
  redrawCanvas(p);
  updateGCPStatus();
  renderPhotoList();
  updateStats();
}

// =====================================================
// *** PATCH 2: gcpSpreadScore — hull-area ratio ***
// =====================================================
function gcpSpreadScore(gcps) {
  if (!gcps || gcps.length < 2) return 0;
  const p = getPhoto(state.currentPhotoId);
  if (!p || !p.w) return 0;
  if (gcps.length < 3) {
    const xs = gcps.map((g) => g.px);
    const ys = gcps.map((g) => g.py);
    return Math.min(
      (Math.max.apply(null, xs) - Math.min.apply(null, xs)) / p.w,
      (Math.max.apply(null, ys) - Math.min.apply(null, ys)) / p.h,
    );
  }
  const hull = convexHull(
    gcps.map((g) => ({
      x: g.px,
      y: g.py,
    })),
  );
  const ha = hullArea(hull);
  return Math.sqrt(ha / (p.w * p.h));
}

// =====================================================
// *** PATCH 3: updateGCPStatus — directional hints + coverage % ***
// =====================================================
export function updateGCPStatus() {
  const p = getPhoto(state.currentPhotoId);
  const n = p ? p.gcps.length : 0;
  document.getElementById('gcpCount').textContent = n;
  document.getElementById('gcpPhotoActions').classList.toggle('hidden', !p);
  const sb = document.getElementById('btnSplitView');
  if (sb) sb.disabled = !p;
  const btn = document.getElementById('btnApply');
  const warn = document.getElementById('gcpWarn');
  if (p && n >= 3) {
    const spread = gcpSpreadScore(p.gcps);
    const spreadPct = Math.round(spread * 100);
    const spreadColor = spread < 0.25 ? 'var(--er)' : spread < 0.45 ? 'var(--ac)' : 'var(--ok)';
    const spreadMsg =
      spread < 0.25
        ? '?? Coverage terlalu sempit!'
        : spread < 0.45
          ? `? Coverage cukup (${spreadPct}%)`
          : `? Coverage GCP baik (${spreadPct}%)`;
    btn.disabled = false;
    // Directional hints
    const missing = p.w ? gcpCoverageDir(p.gcps, p.w, p.h) : [];
    let dirHtml = '';
    if (missing.length > 0 && spread < 0.55) {
      dirHtml = `<div style="margin-top:4px;font-size:9px;color:var(--ac);font-family:'Space Mono',monospace;background:rgba(240,165,0,.07);border-radius:3px;padding:4px 6px">?? Tambah GCP di area: <b style="color:var(--ac2)">${missing.join(', ')}</b><br>agar area ukur lebih terlindungi coverage.</div>`;
    }
    warn.innerHTML = `<span style="color:var(--ok)">? Siap georef (${n} GCP)</span><div style="margin-top:4px;font-size:9px;color:${spreadColor};font-family:'Space Mono',monospace">${spreadMsg}</div>${dirHtml}`;
  } else {
    btn.disabled = true;
    warn.textContent = p ? `Perlu ${3 - n} GCP lagi` : 'Pilih foto terlebih dahulu';
  }
  const info = document.getElementById('gcpPhotoInfo');
  if (p) {
    info.innerHTML = `<div style="display:flex;align-items:center;gap:8px">${p.src ? `<img src="${p.src}" style="width:36px;height:26px;object-fit:cover;border-radius:3px">` : ''}<div><div style="font-size:11px;font-weight:500;color:var(--tx)">${p.name}</div><div style="font-size:9px;color:var(--mu);font-family:'Space Mono',monospace">${p.w ? `${p.w}x${p.h}px ` : ''}${p.georef ? '<span style="color:var(--ok)">? Georef</span>' : `GCP: ${n}/3+`}</div></div></div>`;
  } else {
    info.innerHTML =
      '<div style="padding:12px 0;text-align:center;color:var(--mu);font-size:10px;line-height:1.8">Pilih foto dari tab Foto.</div>';
  }
}

export function renderGCPList() {
  const list = document.getElementById('gcpList');
  const p = getPhoto(state.currentPhotoId);
  if (!p || p.gcps.length === 0) {
    list.innerHTML =
      '<div style="padding:10px 0;text-align:center;color:var(--mu);font-size:10px;line-height:2">Klik pada gambar untuk<br>menambahkan GCP.</div>';
    return;
  }
  list.innerHTML = p.gcps
    .map(
      (g, i) =>
        `<div class="gcp-item"><div class="gcp-num">${i + 1}</div><div class="gcp-coords"><div class="gcp-px">Px: ${Math.round(g.px)}, ${Math.round(g.py)}</div><div class="gcp-ll">${g.lat.toFixed(6)}, ${g.lng.toFixed(6)}</div></div><button class="gcp-del" onclick="deleteGCP(${p.id},${g.id})">?</button></div>`,
    )
    .join('');
}

// =====================================================
// *** PATCH 4: redrawCanvas — canvas untuk hull, DIV ELEMENTS untuk marker GCP ***
// Marker GCP sebagai HTML div: posisi via CSS left/top, SELALU mengikuti foto
// =====================================================
export function redrawCanvas(photo) {
  if (!photo) return;
  const panel = document.getElementById('imagePanel');
  if (!panel) return;

  // Konversi pixel foto ? koordinat layar
  function toScr(px, py) {
    return {
      x: state.offX + px * state.scale,
      y: state.offY + py * state.scale,
    };
  }

  // === 1. CANVAS: hanya untuk visualisasi convex hull coverage ===
  if (state.canvasEl) {
    const pw = panel.clientWidth;
    const ph = panel.clientHeight;
    if (state.canvasEl.width !== pw || state.canvasEl.width === 0) state.canvasEl.width = pw || 1;
    if (state.canvasEl.height !== ph || state.canvasEl.height === 0) state.canvasEl.height = ph || 1;
    const ctx = state.canvasEl.getContext('2d');
    ctx.clearRect(0, 0, state.canvasEl.width, state.canvasEl.height);
    if (photo.gcps.length >= 3) {
      const hPts = convexHull(
        photo.gcps.map((g) => ({
          x: g.px,
          y: g.py,
        })),
      );
      const hScr = hPts.map((p) => toScr(p.x, p.y));
      ctx.beginPath();
      ctx.moveTo(hScr[0].x, hScr[0].y);
      hScr.forEach((p) => {
        ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(90,158,53,0.09)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,158,53,0.6)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      const cx2 = hScr.reduce((s, p) => s + p.x, 0) / hScr.length;
      const cy2 = hScr.reduce((s, p) => s + p.y, 0) / hScr.length;
      const ha = hullArea(hPts);
      const pct = Math.min(100, Math.round((ha / (photo.w * photo.h)) * 100));
      ctx.font = 'bold 12px monospace';
      ctx.strokeStyle = 'rgba(0,0,0,.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(`Coverage: ${pct}%`, cx2, cy2);
      ctx.fillStyle = '#7dc455';
      ctx.fillText(`Coverage: ${pct}%`, cx2, cy2);
    }
  }

  // === 2. DIV ELEMENTS: marker GCP — posisi CSS left/top, pasti mengikuti foto ===
  if (!state.gcpOverlayEl) return;
  state.gcpOverlayEl.innerHTML = ''; // clear semua marker lama
  photo.gcps.forEach((g, i) => {
    const s = toScr(g.px, g.py);
    const x = s.x;
    const y = s.y;
    // Lingkaran kuning
    const dot = document.createElement('div');
    dot.style.cssText = [
      'position:absolute',
      'width:28px',
      'height:28px',
      'border-radius:50%',
      'background:#f0a500',
      'border:2px solid rgba(0,0,0,.55)',
      'box-shadow:0 0 0 1.5px #f0a500,0 1px 4px rgba(0,0,0,.5)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'font:bold 11px monospace',
      'color:#000',
      'transform:translate(-50%,-50%)',
      'box-sizing:border-box',
    ].join(';');
    dot.style.left = `${Math.round(x)}px`;
    dot.style.top = `${Math.round(y)}px`;
    dot.textContent = i + 1;
    state.gcpOverlayEl.appendChild(dot);
    // Label koordinat
    const lbl = document.createElement('div');
    lbl.style.cssText = [
      'position:absolute',
      'font:9px monospace',
      'color:#f0a500',
      'text-shadow:-1px -1px 0 #000,1px -1px 0 #000,-1px 1px 0 #000,1px 1px 0 #000',
      'white-space:nowrap',
      'line-height:1',
    ].join(';');
    lbl.style.left = `${Math.round(x + 16)}px`;
    lbl.style.top = `${Math.round(y - 6)}px`;
    lbl.textContent = `${g.lat.toFixed(5)}, ${g.lng.toFixed(5)}`;
    state.gcpOverlayEl.appendChild(lbl);
  });
}

/** Inisialisasi modul photos/gcp: listener dan suntikan UI. */
export function initPhotosGcp() {
  document.addEventListener('keydown', (e) => {
    if (!document.getElementById('gcpModal').classList.contains('hidden')) {
      if (e.key === 'Enter') saveGCP();
      if (e.key === 'Escape') closeModal();
    }
  });
  document.getElementById('csvInput').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const p = getPhoto(state.currentPhotoId);
    if (!p) {
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const lines = ev.target.result.split('\n').filter((l) => l.trim());
      const results = [];
      const errors = [];
      lines.forEach((line, i) => {
        if (i === 0 && isNaN(parseFloat(line.split(',')[0]))) return;
        const parts = line.split(',').map((s) => s.trim());
        if (parts.length < 4) {
          errors.push(`Baris ${i + 1}`);
          return;
        }
        const px = parseFloat(parts[0]);
        const py = parseFloat(parts[1]);
        const lat = parseFloat(parts[2]);
        const lng = parseFloat(parts[3]);
        if ([px, py, lat, lng].some(isNaN)) return;
        results.push({
          px,
          py,
          lat,
          lng,
          id: Date.now() + i * 7,
        });
      });
      if (results.length > 0) {
        p.gcps = p.gcps.concat(results);
        renderGCPList();
        redrawCanvas(p);
        updateGCPStatus();
        renderPhotoList();
        updateStats();
      }
      document.getElementById('csvPreview').textContent = `Import: ${results.length} GCP`;
    };
    reader.readAsText(f);
    e.target.value = '';
  });
}
