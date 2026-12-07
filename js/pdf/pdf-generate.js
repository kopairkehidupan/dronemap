/**
 * Generator laporan PDF (pdf-lib): peta, grid koordinat, sidebar, tabel sensus, clip frame, skala.
 */
import { _layerTypes, state } from '../core/state.js';
import { showToast } from '../core/ui.js';
import { _gpxRemoveTempTrees } from '../gpx/gpx.js';
import { _gpxAddTempTrees } from '../gpx/gpx-pdf.js';
import { _getBlokStyle, _getEffectiveAreaM2, _getLayerType } from './pdf-modal.js';
import { getPhoto } from '../photos/photos.js';

// Simpan MAP_X MAP_Y agar renderAerialToCanvas bisa akses
let _pdfMapX = 45;

let _pdfMapY = 50;

// DroneMap v3 Pro — PDF Fix Patch
// Tambahkan ini sebelum </body> di file HTML utama DroneMap Anda.
// Script ini akan mengganti fungsi generateDroneMapPDF dengan versi yang sudah diperbaiki.

// =====================================================
// PATCH: generateDroneMapPDF — Professional Map Layout
// Fixes:
// 1. Grid koordinat tersebar ke seluruh frame peta
// 2. Hapus judul "Inset Peta"
// 3. Inset peta ambil tile OpenStreetMap via canvas
// 4. Koordinat East tidak terpotong (MAP_Y lebih tinggi)
// 5. Tampilan profesional
// =====================================================

async function generateMapPdfBase() {
  try {
    if (typeof PDFLib === 'undefined') {
      showToast('⚠ Library pdf-lib belum siap, tunggu sebentar');
      return;
    }
    const PDFDoc = PDFLib.PDFDocument;
    const rgb = PDFLib.rgb;
    const title = document.getElementById('pdfTitle').value.trim() || 'PETA AREAL KEBUN SAWIT';
    const subtitle = document.getElementById('pdfSubtitle').value.trim();
    const pengecek = document.getElementById('pdfPengecek').value.trim();
    let includeFoto = state.photos.some((p) => p.georef && p.visible && p.corners);

    // ── Kumpulkan pilihan dari Export tab ──────────────
    const selectedIds = new Set();
    const selectedBkIds = new Set();
    const selectedBkPolygons = [];
    state.measures
      .filter((m) => m.type === 'polygon' || m.type === 'line')
      .forEach((m) => {
        const cb = document.querySelector(`.expBkCb[data-id="${m.id}"]`);
        if (!cb || !cb.checked) return;
        selectedIds.add(m.id);
        if (m.type === 'polygon') {
          selectedBkIds.add(m.id);
          const isBK = state._batasKebunIds.has(m.id);
          const fcb = document.querySelector(`.expBkFoto[data-id="${m.id}"]`);
          const bkFoto = isBK && fcb && fcb.checked && includeFoto;
          if (isBK) {
            const bkPoly = state._batasKebunPolygons.find((b) => b.id === m.id);
            if (bkPoly)
              selectedBkPolygons.push({
                id: m.id,
                label: bkPoly.label,
                verts: bkPoly.verts,
                foto: bkFoto,
              });
          }
        }
      });
    includeFoto = includeFoto && selectedBkPolygons.some((bk) => bk.foto);

    // ── Bounding box ADAPTIF ──────────────────────────
    const bbLats = [];

    const bbLngs = [];
    state.measures.forEach((m) => {
      if (!selectedIds.has(m.id) && selectedIds.size > 0) return;
      if (m.coords)
        m.coords.forEach((c) => {
          bbLats.push(c[1]);
          bbLngs.push(c[0]);
        });
      else if (m.type === 'marker') {
        bbLats.push(m.lat);
        bbLngs.push(m.lng);
      }
    });
    if (bbLats.length === 0) {
      state.trees.forEach((t) => {
        bbLats.push(t.lat);
        bbLngs.push(t.lng);
      });
    }
    if (bbLats.length === 0) {
      state.photos
        .filter((p) => p.georef && p.bounds)
        .forEach((p) => {
          bbLats.push(p.bounds[0][0], p.bounds[1][0]);
          bbLngs.push(p.bounds[0][1], p.bounds[1][1]);
        });
    }
    if (bbLats.length === 0) {
      showToast('⚠ Tidak ada data untuk dicetak');
      return;
    }
    let minLat = Math.min.apply(null, bbLats);
    let maxLat = Math.max.apply(null, bbLats);
    let minLng = Math.min.apply(null, bbLngs);
    let maxLng = Math.max.apply(null, bbLngs);
    const dLat = maxLat - minLat || 0.001;
    const dLng = maxLng - minLng || 0.001;

    // Margin lebih kecil jika hanya 1 blok yang dicetak
    const marginFactor = selectedIds.size <= 1 ? 0.08 : 0.14;
    minLat -= dLat * marginFactor;
    maxLat += dLat * marginFactor;
    minLng -= dLng * marginFactor;
    maxLng += dLng * marginFactor;

    // ── PDF setup A4 Landscape 842×595 ───────────────
    const pdfDoc = await PDFDoc.create();
    const page = pdfDoc.addPage([842, 595]);
    const PW = 842;
    const PH = 595;

    // FIX 4: MAP_Y lebih tinggi (dari 24 → 36) agar label Lng tidak terpotong di bawah
    // MAP_H dikurangi untuk memberi ruang label koordinat di bawah (26px) dan judul di atas
    const MAP_X = 60; // 30px bawah untuk label Lng

    const MAP_Y = 36;
    const MAP_W = 580;
    const MAP_H = PH - MAP_Y - 30 - 8;
    const SB_X = MAP_X + MAP_W + 14;
    const SB_W = PW - SB_X - 8;
    const cosLat = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
    _pdfMapX = MAP_X;
    _pdfMapY = MAP_Y;
    const mapClip = createFrameClip({
      x0: MAP_X,
      y0: MAP_Y,
      x1: MAP_X + MAP_W,
      y1: MAP_Y + MAP_H,
    });

    // Scale adaptif
    const scaleX = MAP_W / ((maxLng - minLng) * cosLat);
    const scaleY = MAP_H / (maxLat - minLat);
    const mapScale =
      state._pdfScaleMode === 'manual'
        ? ratioToMapScale(parseInt(state._pdfManualScaleVal))
        : Math.min(scaleX, scaleY) * 0.93;
    const mapCX = MAP_X + MAP_W / 2;
    const mapCY = MAP_Y + MAP_H / 2;
    const midLat = (minLat + maxLat) / 2;
    const midLng = (minLng + maxLng) / 2;
    function project(lat, lng) {
      const x = mapCX + (lng - midLng) * cosLat * mapScale;
      const y = mapCY + (lat - midLat) * mapScale;
      return [x, y];
    }
    function hexToRgb(hex) {
      const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#000000');
      return r
        ? {
            r: parseInt(r[1], 16) / 255,
            g: parseInt(r[2], 16) / 255,
            b: parseInt(r[3], 16) / 255,
          }
        : {
            r: 0,
            g: 0,
            b: 0,
          };
    }

    // Scanline fill
    function fillPolygon(pts, fillRgb, opacity) {
      const allY = pts.map((p) => p[1]);
      const minYP = Math.min.apply(null, allY);
      const maxYP = Math.max.apply(null, allY);
      for (let fillY = minYP; fillY <= maxYP; fillY += 1.2) {
        const ints = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const x1 = pts[i][0];
          const y1 = pts[i][1];
          const x2 = pts[i + 1][0];
          const y2 = pts[i + 1][1];
          if ((y1 <= fillY && fillY <= y2) || (y2 <= fillY && fillY <= y1)) {
            if (y2 !== y1) {
              const t = (fillY - y1) / (y2 - y1);
              ints.push(x1 + t * (x2 - x1));
            }
          }
        }
        ints.sort((a, b) => a - b);
        for (let j = 0; j < ints.length - 1; j += 2) {
          if (ints[j + 1] !== undefined) {
            mapClip.line(page, {
              start: {
                x: ints[j],
                y: fillY,
              },
              end: {
                x: ints[j + 1],
                y: fillY,
              },
              thickness: 1.2,
              color: rgb(fillRgb.r, fillRgb.g, fillRgb.b),
              opacity,
            });
          }
        }
      }
    }
    function strokePolygonStyled(pts, strokeRgb, lineWidth, dashArr) {
      const opts = {
        thickness: lineWidth,
        color: rgb(strokeRgb.r, strokeRgb.g, strokeRgb.b),
        opacity: 1,
      };
      if (dashArr) opts.dashArray = dashArr;
      for (let i = 0; i < pts.length - 1; i++) {
        mapClip.line(
          page,
          Object.assign({}, opts, {
            start: {
              x: pts[i][0],
              y: pts[i][1],
            },
            end: {
              x: pts[i + 1][0],
              y: pts[i + 1][1],
            },
          }),
        );
      }
      if (pts.length > 1) {
        mapClip.line(
          page,
          Object.assign({}, opts, {
            start: {
              x: pts[pts.length - 1][0],
              y: pts[pts.length - 1][1],
            },
            end: {
              x: pts[0][0],
              y: pts[0][1],
            },
          }),
        );
      }
    }

    // ── EMBED FONTS ──────────────────────────────────
    const fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const fontNorm = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);

    // ── FIX 5: Background profesional — light gray luar peta ──
    page.drawRectangle({
      x: 0,
      y: 0,
      width: PW,
      height: PH,
      color: rgb(0.94, 0.94, 0.94),
    });

    // ── Header profesional ────────────────────────────
    const mapTopY = MAP_Y + MAP_H;
    const HDR_GAP = 8; // celah abu-abu antara header & konten di bawahnya
    const hdrH = PH - mapTopY;
    page.drawRectangle({
      x: 0,
      y: mapTopY + HDR_GAP,
      width: PW,
      height: hdrH - HDR_GAP,
      color: rgb(0.05, 0.22, 0.1),
    });
    page.drawRectangle({
      x: 0,
      y: mapTopY + HDR_GAP - 2,
      width: PW,
      height: 2,
      color: rgb(0.82, 0.68, 0.18),
    });

    // ── MAP FRAME dengan shadow effect ───────────────
    // Shadow
    page.drawRectangle({
      x: MAP_X + 2,
      y: MAP_Y - 2,
      width: MAP_W,
      height: MAP_H,
      color: rgb(0.5, 0.5, 0.5),
      opacity: 0.25,
    });
    // Frame putih
    page.drawRectangle({
      x: MAP_X,
      y: MAP_Y,
      width: MAP_W,
      height: MAP_H,
      color: rgb(1, 1, 1),
    });
    // Border double — luar tipis
    page.drawRectangle({
      x: MAP_X - 3,
      y: MAP_Y - 3,
      width: MAP_W + 6,
      height: MAP_H + 6,
      borderColor: rgb(0.05, 0.22, 0.1),
      borderWidth: 1.5,
    });
    // Border dalam
    page.drawRectangle({
      x: MAP_X,
      y: MAP_Y,
      width: MAP_W,
      height: MAP_H,
      borderColor: rgb(0.1, 0.1, 0.1),
      borderWidth: 1.2,
    });

    // ── EMBED FOTO UDARA ─────────────────────────────
    if (includeFoto) {
      try {
        const RS_AERIAL = 4;
        const aCanvas = document.createElement('canvas');
        aCanvas.width = MAP_W * RS_AERIAL;
        aCanvas.height = MAP_H * RS_AERIAL;
        const actx = aCanvas.getContext('2d');
        actx.imageSmoothingEnabled = true;
        actx.imageSmoothingQuality = 'high';
        actx.fillStyle = '#f8f8f8';
        actx.fillRect(0, 0, aCanvas.width, aCanvas.height);
        function _a2cv(pt) {
          return [(pt[0] - MAP_X) * RS_AERIAL, (MAP_H - (pt[1] - MAP_Y)) * RS_AERIAL];
        }
        async function _drawPhotoToCanvas(photo, clipVerts) {
          const img = await new Promise((r, j) => {
            const m = new Image();
            m.onload = () => {
              r(m);
            };
            m.onerror = j;
            m.src = photo.src;
          });
          actx.save();
          if (clipVerts && clipVerts.length >= 3) {
            actx.beginPath();
            clipVerts.forEach((v, i) => {
              const cp = _a2cv(project(v.lat, v.lng));
              if (i === 0) actx.moveTo(cp[0], cp[1]);
              else actx.lineTo(cp[0], cp[1]);
            });
            actx.closePath();
            actx.clip();
          }
          const oLat = photo.offsetLat || 0;
          const oLng = photo.offsetLng || 0;
          const tlC = _a2cv(project(photo.corners.tl.lat + oLat, photo.corners.tl.lng + oLng));
          const trC = _a2cv(project(photo.corners.tr.lat + oLat, photo.corners.tr.lng + oLng));
          const blC = _a2cv(project(photo.corners.bl.lat + oLat, photo.corners.bl.lng + oLng));
          const W2 = photo.w;
          const H2 = photo.h;
          const ta = (trC[0] - tlC[0]) / W2;
          const tb = (trC[1] - tlC[1]) / W2;
          const tc = (blC[0] - tlC[0]) / H2;
          const td = (blC[1] - tlC[1]) / H2;
          actx.globalAlpha = Math.min(photo.opacity || 0.9, 1);
          actx.filter = `brightness(${photo.brightness || 100}%) contrast(${photo.contrast || 100}%) saturate(${photo.saturation || 100}%)`;
          actx.imageSmoothingEnabled = true;
          actx.imageSmoothingQuality = 'high';
          actx.transform(ta, tb, tc, td, tlC[0], tlC[1]);
          actx.drawImage(img, 0, 0, W2, H2);
          actx.restore();
        }
        if (selectedBkPolygons.length > 0) {
          for (let bki = 0; bki < selectedBkPolygons.length; bki++) {
            const bkPoly = selectedBkPolygons[bki];
            if (!bkPoly.foto) continue;
            showToast(`⏳ Render foto blok "${bkPoly.label}"...`);
            const ownerP = getPhoto(state._bkOwnerMap[bkPoly.id]);
            if (ownerP) await _drawPhotoToCanvas(ownerP, bkPoly.verts);
          }
        } else {
          showToast('⏳ Me-render foto udara...');
          const sortedForPdf = state.photos
            .filter((p) => p.georef && p.visible && p.corners && p.src)
            .slice()
            .sort((a, b) => (a.zOrder || 0) - (b.zOrder || 0));
          for (let pi2 = 0; pi2 < sortedForPdf.length; pi2++) {
            await _drawPhotoToCanvas(sortedForPdf[pi2], null);
          }
        }
        showToast('⏳ Encoding foto ke PDF...');
        const aDataUrl = aCanvas.toDataURL('image/jpeg', 0.92);
        const aB64 = aDataUrl.split(',')[1];
        const aBytes = Uint8Array.from(atob(aB64), (c) => c.charCodeAt(0));
        const aJpgImg = await pdfDoc.embedJpg(aBytes);
        page.drawImage(aJpgImg, {
          x: MAP_X,
          y: MAP_Y,
          width: MAP_W,
          height: MAP_H,
        });
        // Redraw border setelah gambar
        page.drawRectangle({
          x: MAP_X,
          y: MAP_Y,
          width: MAP_W,
          height: MAP_H,
          borderColor: rgb(0.1, 0.1, 0.1),
          borderWidth: 1.2,
        });
      } catch (aerr) {
        console.warn('Aerial render error:', aerr);
        showToast('⚠ Foto udara gagal dirender, melanjutkan...');
      }
    }

    // ── FIX 1: GRID KOORDINAT — tersebar ke SELURUH frame ──
    // Hitung interval "cantik" dari extent PENUH frame peta (bukan extent polygon saja)
    // Balik dari project() ke lat/lng → extent penuh frame
    function unprojectX(x) {
      return midLng + (x - mapCX) / (cosLat * mapScale);
    }
    function unprojectY(y) {
      return midLat + (y - mapCY) / mapScale;
    }

    // Extent lat/lng dari SUDUT frame peta (bukan dari data)
    const frameLngMin = unprojectX(MAP_X);
    const frameLngMax = unprojectX(MAP_X + MAP_W);
    const frameLatMin = unprojectY(MAP_Y); // ingat: Y-axis terbalik di PDF
    const frameLatMax = unprojectY(MAP_Y + MAP_H);
    const nGrid = 5; // jumlah grid lines yang diinginkan per sumbu
    function niceStep(s) {
      const mag = 10 ** Math.floor(Math.log10(Math.max(s, 1e-10)));
      const norm = s / mag;
      const nice = norm <= 1.5 ? 1 : norm <= 3 ? 2 : norm <= 7 ? 5 : 10;
      return nice * mag;
    }
    const rawLngStep = (frameLngMax - frameLngMin) / nGrid;
    const rawLatStep = (frameLatMax - frameLatMin) / nGrid;
    const lngStep = niceStep(rawLngStep);
    const latStep = niceStep(rawLatStep);

    // Start dari nilai bulat yang lebih kecil dari min
    const startLng = Math.floor(frameLngMin / lngStep) * lngStep;
    const startLat = Math.floor(frameLatMin / latStep) * latStep;
    const gridLineCol = rgb(0.65, 0.65, 0.65);
    const gridFontSize = 7.5;
    const gridColor = rgb(0.08, 0.08, 0.08);

    // FIX 1: Grid Longitude (garis vertikal) — dari frame min ke frame max
    // FIX 4: Label di BAWAH frame, pastikan ada ruang (MAP_Y memberi 30px di bawah)
    let lngVal = startLng;
    let maxIter = 50;
    while (lngVal <= frameLngMax + lngStep * 0.01 && maxIter-- > 0) {
      const gPt = project(midLat, lngVal);
      // Hanya gambar jika masuk dalam frame (dengan sedikit toleransi)
      if (gPt[0] >= MAP_X - 1 && gPt[0] <= MAP_X + MAP_W + 1) {
        // Kliping ke dalam frame
        const gx = Math.max(MAP_X, Math.min(MAP_X + MAP_W, gPt[0]));
        mapClip.line(page, {
          start: {
            x: gx,
            y: MAP_Y,
          },
          end: {
            x: gx,
            y: MAP_Y + MAP_H,
          },
          thickness: 0.35,
          color: gridLineCol,
          dashArray: [5, 5],
          dashPhase: 0,
          opacity: 0.6,
        });
        // FIX 4: Label Longitude di BAWAH — y = MAP_Y - 14 (ada ruang karena MAP_Y=36)
        const lngLabel = `${lngVal.toFixed(4)}°E`;
        const lngLabelW = lngLabel.length * gridFontSize * 0.52;
        // Pastikan label tidak keluar kiri/kanan
        const lblX = Math.max(MAP_X, Math.min(MAP_X + MAP_W - lngLabelW, gx - lngLabelW / 2));
        page.drawText(lngLabel, {
          x: lblX,
          y: MAP_Y - 16,
          // 16pt di bawah garis bawah frame — cukup ruang
          size: gridFontSize,
          color: gridColor,
          font: fontBold,
        });
      }
      lngVal = Math.round((lngVal + lngStep) * 1e8) / 1e8;
    }

    // FIX 1: Grid Latitude (garis horizontal) — dari frame min ke frame max
    // FIX 3 label Lat: KIRI frame, rotasi tidak didukung pdf-lib std, jadi horizontal
    let latVal = startLat;
    let maxIter2 = 50;
    while (latVal <= frameLatMax + latStep * 0.01 && maxIter2-- > 0) {
      const gPtL = project(latVal, midLng);
      if (gPtL[1] >= MAP_Y - 1 && gPtL[1] <= MAP_Y + MAP_H + 1) {
        const gy = Math.max(MAP_Y, Math.min(MAP_Y + MAP_H, gPtL[1]));
        mapClip.line(page, {
          start: {
            x: MAP_X,
            y: gy,
          },
          end: {
            x: MAP_X + MAP_W,
            y: gy,
          },
          thickness: 0.35,
          color: gridLineCol,
          dashArray: [5, 5],
          dashPhase: 0,
          opacity: 0.6,
        });
        // Label Latitude di KIRI — rata kanan ke sisi kiri frame
        const latLabel = latVal >= 0 ? `${latVal.toFixed(4)}°N` : `${Math.abs(latVal).toFixed(4)}°S`;
        const latLabelW = latLabel.length * gridFontSize * 0.52;
        // Posisi X: kiri frame dikurangi lebar label - gap
        let lblLX = MAP_X - latLabelW - 5;
        // Pastikan tidak overlap dengan outer border
        if (lblLX < 2) lblLX = 2;
        page.drawText(latLabel, {
          x: lblLX,
          y: gy - gridFontSize / 2 + 1,
          size: gridFontSize,
          color: gridColor,
          font: fontBold,
        });
      }
      latVal = Math.round((latVal + latStep) * 1e8) / 1e8;
    }

    // ── POKOK SAWIT ──────────────────────────────────
    const togTreesEl = document.getElementById('togTrees');
    const showTreesInPdf = togTreesEl ? togTreesEl.checked : true;
    if (showTreesInPdf && state.trees.length > 0) {
      const treeColors = {
        normal: {
          r: 0.18,
          g: 0.63,
          b: 0.26,
        },
        sakit: {
          r: 0.94,
          g: 0.65,
          b: 0,
        },
        mati: {
          r: 0.97,
          g: 0.32,
          b: 0.29,
        },
        kosong: {
          r: 0.49,
          g: 0.52,
          b: 0.56,
        },
      };
      state.trees.forEach((t) => {
        const pt = project(t.lat, t.lng);
        if (pt[0] < MAP_X || pt[0] > MAP_X + MAP_W || pt[1] < MAP_Y || pt[1] > MAP_Y + MAP_H) return;
        const col =
          t._fromGpx && t._gpxColor ? hexToRgb01(t._gpxColor) : treeColors[t.status] || treeColors.normal;
        drawCircleSafe(page, {
          x: pt[0],
          y: pt[1],
          size: t._fromGpx && t._gpxSize ? Math.max(1.5, Math.min(3.5, t._gpxSize / 8)) : 1.5,
          color: rgb(col.r, col.g, col.b),
        });
      });
    }

    // ── GAMBAR POLYGON & POLYLINE ─────────────────────
    const polLeg = [];
    state.measures.forEach((m) => {
      if (m.type === 'polygon' && m.coords && m.coords.length >= 3) {
        const isBK = state._batasKebunIds.has(m.id);
        const isSelected = selectedIds.size === 0 || selectedIds.has(m.id);
        if (!isSelected) return;
        let showBatas = true;
        const batasCb = document.querySelector(`.expBkBatas[data-id="${m.id}"]`);
        if (batasCb) showBatas = batasCb.checked;
        else if (state._exportBatasShow[m.id] !== undefined) showBatas = state._exportBatasShow[m.id];
        let showLabel = true;
        const labelCb = document.querySelector(`.expBkLabel[data-id="${m.id}"]`);
        if (labelCb) showLabel = labelCb.checked;
        else if (state._exportLabelShow[m.id] !== undefined) showLabel = state._exportLabelShow[m.id];
        let thisBkFoto = false;
        if (isBK) {
          const bkEntry = selectedBkPolygons.find((b) => b.id === m.id);
          thisBkFoto = bkEntry ? bkEntry.foto : false;
        }
        const bStyle = _getBlokStyle(m);
        const sHex = bStyle.batasColor;
        const fHex = bStyle.fillColor;
        const sRgb = hexToRgb(sHex);
        const fRgb = hexToRgb(fHex);
        const pts = m.coords.map((c) => project(c[1], c[0]));
        pts.push(pts[0]);
        if (showBatas) {
          if (!thisBkFoto) {
            fillPolygon(pts, fRgb, 0.22);
          }
          const strokeW = bStyle.batasThickness;
          const dashArr =
            bStyle.batasDash === 'dashed' ? [6, 4] : bStyle.batasDash === 'dotted' ? [1.5, 3.5] : null;
          strokePolygonStyled(pts, sRgb, strokeW, dashArr);
        }
        if (showLabel) {
          const off = state._labelOffsets[m.id] || {
            dlat: 0,
            dlng: 0,
          };
          const cLat0 = m.coords.reduce((s, c) => s + c[1], 0) / m.coords.length;
          const cLng0 = m.coords.reduce((s, c) => s + c[0], 0) / m.coords.length;
          const lpt = project(cLat0 + off.dlat, cLng0 + off.dlng);
          const cx = lpt[0];
          const cy = lpt[1];
          if (cx >= MAP_X && cx <= MAP_X + MAP_W && cy >= MAP_Y && cy <= MAP_Y + MAP_H) {
            const lbl = _pdfSafeStr(m.label || 'Blok');
            const fs = Math.max(bStyle.labelSize || 7, 7);
            const charW = fs * 0.56;
            const tw = lbl.length * charW;
            const boxH = fs + 7;
            const boxX = cx - tw / 2 - 5;
            const lblX = cx - tw / 2;
            page.drawRectangle({
              x: boxX,
              y: cy - 2,
              width: tw + 10,
              height: boxH,
              color: rgb(1, 1, 1),
              opacity: 0.94,
            });
            const lbRgb = hexToRgb(bStyle.labelColor || '#1a4d00');
            page.drawRectangle({
              x: boxX,
              y: cy - 2,
              width: tw + 10,
              height: boxH,
              borderColor: rgb(lbRgb.r, lbRgb.g, lbRgb.b),
              borderWidth: 0.8,
              opacity: 0.8,
            });
            page.drawText(lbl, {
              x: lblX,
              y: cy + 3,
              size: fs,
              color: rgb(lbRgb.r, lbRgb.g, lbRgb.b),
              font: fontBold,
            });
          }
        }
        if (showBatas) {
          const lt2 = _getLayerType(m);
          const ltDef2 = _layerTypes[lt2] || _layerTypes.blok;
          polLeg.push({
            label: m.label || 'Blok',
            area: m.area,
            effectiveArea: _getEffectiveAreaM2(m),
            isBK,
            fHex,
            sHex,
            ltIcon: ltDef2.icon,
            ltLabel: ltDef2.label,
            isArea: ltDef2.isArea,
            trees: m.treesInside || 0,
          });
        }
      } else if (m.type === 'line' && m.coords && m.coords.length >= 2) {
        const isSelectedLine = selectedIds.size === 0 || selectedIds.has(m.id);
        if (!isSelectedLine) return;
        let showLineBatas = true;
        const lineBatasCb = document.querySelector(`.expBkBatas[data-id="${m.id}"]`);
        if (lineBatasCb) showLineBatas = lineBatasCb.checked;
        else if (state._exportBatasShow[m.id] !== undefined) showLineBatas = state._exportBatasShow[m.id];
        if (showLineBatas) {
          const lStyle = _getBlokStyle(m);
          const lRgb = hexToRgb(lStyle.batasColor);
          const lDashArr =
            lStyle.batasDash === 'dashed' ? [6, 4] : lStyle.batasDash === 'dotted' ? [1.5, 3.5] : [5, 3];
          for (let li = 0; li < m.coords.length - 1; li++) {
            const pa = project(m.coords[li][1], m.coords[li][0]);
            const pb = project(m.coords[li + 1][1], m.coords[li + 1][0]);
            const lineOpts = {
              start: {
                x: pa[0],
                y: pa[1],
              },
              end: {
                x: pb[0],
                y: pb[1],
              },
              thickness: lStyle.batasThickness,
              color: rgb(lRgb.r, lRgb.g, lRgb.b),
              opacity: 0.9,
            };
            if (lStyle.batasDash !== 'solid') lineOpts.dashArray = lDashArr;
            mapClip.line(page, lineOpts);
          }
          const lt3 = _getLayerType(m);
          const ltDef3 = _layerTypes[lt3] || _layerTypes.jalan;
          polLeg.push({
            label: m.label || 'Line',
            isLine: true,
            fHex: lStyle.batasColor,
            sHex: lStyle.batasColor,
            ltIcon: ltDef3.icon,
            ltLabel: ltDef3.label,
            isArea: false,
            len: m.len,
          });
        }
      }
    });

    // ── Label "Longitude (°E)" di bawah tengah frame ─
    const lngAxisLabel = 'Bujur Timur (Longitude)';
    const lngAxisW = lngAxisLabel.length * 7 * 0.52;
    page.drawText(lngAxisLabel, {
      x: MAP_X + MAP_W / 2 - lngAxisW / 2,
      y: MAP_Y - 26,
      size: 7,
      color: rgb(0.35, 0.35, 0.35),
      font: fontNorm,
    });

    // ── SIDEBAR KANAN ─────────────────────────────────
    let yPos = MAP_Y + MAP_H;
    const sbBg = rgb(0.97, 0.98, 0.97);

    // ── BOX 1: JUDUL SIDEBAR ─────────────────────────
    const box1H = subtitle ? 62 : 48;
    page.drawRectangle({
      x: SB_X,
      y: yPos - box1H,
      width: SB_W,
      height: box1H,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.05, 0.22, 0.1),
      borderWidth: 1.5,
    });
    const tSize = title.length > 28 ? 8.5 : title.length > 20 ? 10 : 12;
    const titleY = subtitle ? yPos - 22 : yPos - box1H / 2 - tSize / 2 + 2;
    const titleW = title.length * tSize * 0.55;
    page.drawText(title, {
      x: SB_X + SB_W / 2 - titleW / 2,
      y: titleY,
      size: tSize,
      color: rgb(0, 0, 0),
      font: fontBold,
    });
    if (subtitle) {
      const subW = subtitle.length * 7.5 * 0.52;
      page.drawText(subtitle, {
        x: SB_X + SB_W / 2 - subW / 2,
        y: yPos - 38,
        size: 7.5,
        color: rgb(0.2, 0.2, 0.2),
        font: fontNorm,
      });
    }
    yPos -= box1H;

    // ── BOX 2: KOMPAS + SKALA ─────────────────────────
    const box2H = 112;
    const divY2 = yPos - box2H / 2;
    page.drawRectangle({
      x: SB_X,
      y: yPos - box2H,
      width: SB_W,
      height: box2H,
      color: rgb(1, 1, 1),
      borderColor: rgb(0.75, 0.78, 0.75),
      borderWidth: 0.8,
    });
    page.drawLine({
      start: {
        x: SB_X + 5,
        y: divY2,
      },
      end: {
        x: SB_X + SB_W - 5,
        y: divY2,
      },
      thickness: 0.5,
      color: rgb(0.75, 0.75, 0.75),
    });

    // KOMPAS — Mata Angin 8 arah (compass rose, gaya seperti gambar referensi)
    const cmpR = 18;
    const cmpAreaH = yPos - divY2;
    const cmpX = SB_X + SB_W / 2;
    const cmpY = Math.min(divY2 + cmpAreaH * 0.5, yPos - cmpR - 8);
    try {
      const _cpx = 260;
      const _ccv = document.createElement('canvas');
      _ccv.width = _cpx;
      _ccv.height = _cpx;
      const _cc = _ccv.getContext('2d');
      _cc.clearRect(0, 0, _cpx, _cpx);
      const _ox = _cpx / 2;
      const _oy = _cpx / 2;
      const _Rl = _cpx * 0.47; // panjang titik kardinal, diagonal, lembah
      const _Rs = _cpx * 0.19;
      const _Rv = _cpx * 0.075;
      const _dark = '#1b1b1d';
      const _light = '#d2d6db';
      for (let _pi = 0; _pi < 8; _pi++) {
        const _aDeg = _pi * 45;
        const _a = (_aDeg * Math.PI) / 180;
        const _Rp = _pi % 2 === 0 ? _Rl : _Rs; // genap = kardinal (panjang), ganjil = diagonal (pendek)
        const _tx = _ox + Math.sin(_a) * _Rp;
        const _ty = _oy - Math.cos(_a) * _Rp;
        const _al = ((_aDeg - 22.5) * Math.PI) / 180;
        const _ar = ((_aDeg + 22.5) * Math.PI) / 180;
        const _lx = _ox + Math.sin(_al) * _Rv;
        const _ly = _oy - Math.cos(_al) * _Rv;
        const _rx = _ox + Math.sin(_ar) * _Rv;
        const _ry = _oy - Math.cos(_ar) * _Rv;
        // separuh gelap
        _cc.beginPath();
        _cc.moveTo(_ox, _oy);
        _cc.lineTo(_tx, _ty);
        _cc.lineTo(_lx, _ly);
        _cc.closePath();
        _cc.fillStyle = _dark;
        _cc.fill();
        // separuh terang
        _cc.beginPath();
        _cc.moveTo(_ox, _oy);
        _cc.lineTo(_tx, _ty);
        _cc.lineTo(_rx, _ry);
        _cc.closePath();
        _cc.fillStyle = _light;
        _cc.fill();
        // garis tepi tipis
        _cc.lineWidth = _cpx * 0.004;
        _cc.strokeStyle = '#1b1b1d';
        _cc.beginPath();
        _cc.moveTo(_tx, _ty);
        _cc.lineTo(_lx, _ly);
        _cc.lineTo(_ox, _oy);
        _cc.lineTo(_rx, _ry);
        _cc.closePath();
        _cc.stroke();
      }
      const _cUrl = _ccv.toDataURL('image/png');
      const _cBytes = Uint8Array.from(atob(_cUrl.split(',')[1]), (ch) => ch.charCodeAt(0));
      const _cImg = await pdfDoc.embedPng(_cBytes);
      const _cSz = cmpR * 2;
      page.drawImage(_cImg, {
        x: cmpX - _cSz / 2,
        y: cmpY - _cSz / 2,
        width: _cSz,
        height: _cSz,
      });
      // Huruf arah (Indonesia: U/B/T/S)
      page.drawText('U', {
        x: cmpX - 3,
        y: cmpY + _cSz / 2 + 1,
        size: 9,
        color: rgb(0.05, 0.22, 0.1),
        font: fontBold,
      });
      page.drawText('S', {
        x: cmpX - 2.6,
        y: cmpY - _cSz / 2 - 8,
        size: 7,
        color: rgb(0.4, 0.4, 0.4),
        font: fontBold,
      });
      page.drawText('T', {
        x: cmpX + _cSz / 2 + 2,
        y: cmpY - 3.5,
        size: 7,
        color: rgb(0.4, 0.4, 0.4),
        font: fontBold,
      });
      page.drawText('B', {
        x: cmpX - _cSz / 2 - 8,
        y: cmpY - 3.5,
        size: 7,
        color: rgb(0.4, 0.4, 0.4),
        font: fontBold,
      });
    } catch (_cmpErr) {
      console.warn('Kompas render error:', _cmpErr);
      page.drawText('U', {
        x: cmpX - 5,
        y: cmpY + 10,
        size: 11,
        color: rgb(0.05, 0.22, 0.1),
        font: fontBold,
      });
    }

    // SKALA
    const scaleAreaBot = yPos - box2H;
    const scaleAreaH2 = divY2 - scaleAreaBot;
    const realDistPerPt = (1 / mapScale / cosLat) * 111320;
    function niceScaleRatio(r) {
      const mag = 10 ** Math.floor(Math.log10(Math.max(r, 1)));
      const norm = r / mag;
      const nice = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
      return nice * mag;
    }
    const rawSR = Math.round(((realDistPerPt * 72) / 25.4) * 1000);
    const scaleRatio = niceScaleRatio(rawSR) || 1000;
    const scaleStr = `Skala 1 : ${(state._pdfScaleMode === 'manual' ? parseInt(state._pdfManualScaleVal) : scaleRatio).toLocaleString('id-ID')}`;
    const barY2 = scaleAreaBot + scaleAreaH2 * 0.6;
    const sbX2 = SB_X + 8;
    const sbW2 = SB_W - 16;
    const scaleStrW2 = scaleStr.length * 8 * 0.52;
    page.drawText(scaleStr, {
      x: SB_X + SB_W / 2 - scaleStrW2 / 2,
      y: barY2 + 13,
      size: 8,
      color: rgb(0, 0, 0),
      font: fontBold,
    });
    // Bar gradien (hitam-putih)
    const nSeg = 4;
    const segW = sbW2 / nSeg;
    for (let si = 0; si < nSeg; si++) {
      const segCol = si % 2 === 0 ? rgb(0.1, 0.1, 0.1) : rgb(0.9, 0.9, 0.9);
      page.drawRectangle({
        x: sbX2 + si * segW,
        y: barY2 - 4,
        width: segW,
        height: 4,
        color: segCol,
        borderColor: rgb(0, 0, 0),
        borderWidth: 0.4,
      });
    }
    // Ticks
    page.drawLine({
      start: {
        x: sbX2,
        y: barY2 - 7,
      },
      end: {
        x: sbX2,
        y: barY2,
      },
      thickness: 1,
      color: rgb(0, 0, 0),
    });
    page.drawLine({
      start: {
        x: sbX2 + sbW2,
        y: barY2 - 7,
      },
      end: {
        x: sbX2 + sbW2,
        y: barY2,
      },
      thickness: 1,
      color: rgb(0, 0, 0),
    });
    // Labels skala
    const fullScaleM = scaleRatio;
    const labels0 = '0';
    const labelsHalf = fullScaleM / 2 >= 1000 ? `${(fullScaleM / 2000).toFixed(1)}km` : `${fullScaleM / 2}m`;
    const labelsFull = fullScaleM >= 1000 ? `${(fullScaleM / 1000).toFixed(1)}km` : `${fullScaleM}m`;
    page.drawText(labels0, {
      x: sbX2 - 2,
      y: barY2 - 13,
      size: 6.5,
      color: rgb(0, 0, 0),
      font: fontBold,
    });
    page.drawText(labelsHalf, {
      x: sbX2 + sbW2 / 2 - labelsHalf.length * 3.5,
      y: barY2 - 13,
      size: 6.5,
      color: rgb(0, 0, 0),
      font: fontBold,
    });
    page.drawText(labelsFull, {
      x: sbX2 + sbW2 - labelsFull.length * 3.5,
      y: barY2 - 13,
      size: 6.5,
      color: rgb(0, 0, 0),
      font: fontBold,
    });
    yPos -= box2H;

    // ── FIX 2 & 3: INSET PETA — tanpa judul, pakai tile OSM ──
    const insetH = 148;
    const insetPad = 10;
    page.drawRectangle({
      x: SB_X,
      y: yPos - insetH,
      width: SB_W,
      height: insetH,
      color: rgb(0.9, 0.94, 0.98),
      borderColor: rgb(0.65, 0.72, 0.78),
      borderWidth: 0.8,
    });
    const insHPad = 10;
    const insX = SB_X + insHPad;
    const insY = yPos - insetH + insetPad;
    const insW = SB_W - insHPad * 2;
    const insH = insetH - insetPad * 2;

    // FIX 3: Render tile OSM via canvas untuk inset peta
    // Cakupan TETAP level Pulau Sumatera (tidak relatif ke polygon)
    const _insetCfg = {
      provinsi: {
        lat: 4.5,
        lng: 5.5,
        z: 6,
      },
      kabupaten: {
        lat: 1.2,
        lng: 1.5,
        z: 9,
      },
      kecamatan: {
        lat: 0.35,
        lng: 0.42,
        z: 11,
      },
    };
    const _ic = _insetCfg[state._insetZoomLevel] || _insetCfg.provinsi;
    const insetSpanLat = _ic.lat;
    const insetSpanLng = _ic.lng;
    const _insetOsmZoom = _ic.z;
    const insetMinLat2 = midLat - insetSpanLat / 2;
    const insetMaxLat2 = midLat + insetSpanLat / 2;
    const insetMinLng2 = midLng - insetSpanLng / 2;
    const insetMaxLng2 = midLng + insetSpanLng / 2;
    const insetCosLat = Math.cos((midLat * Math.PI) / 180);
    function projectInset(lat, lng) {
      const scIX = insW / ((insetMaxLng2 - insetMinLng2) * insetCosLat);
      const scIY = insH / (insetMaxLat2 - insetMinLat2);
      const scI = Math.min(scIX, scIY) * 0.88;
      const cIX = insX + insW / 2;
      const cIY = insY + insH / 2;
      const x = cIX + (lng - midLng) * insetCosLat * scI;
      const y = cIY + (lat - midLat) * scI;
      return [x, y];
    }

    // Coba render OSM tiles ke canvas lalu embed ke PDF
    let insetRendered = false;
    try {
      const insetCanvas = document.createElement('canvas');
      const insetRS = 3;
      insetCanvas.width = insW * insetRS;
      insetCanvas.height = insH * insetRS;
      const ictx = insetCanvas.getContext('2d');
      ictx.fillStyle = '#ddeeff';
      ictx.fillRect(0, 0, insetCanvas.width, insetCanvas.height);

      // Hitung zoom level OSM yang sesuai
      // Tile OSM: 1 tile = 256px, zoom z → tile covers 360/2^z degrees lng
      const spanLngDeg = insetMaxLng2 - insetMinLng2;
      const zoomTile = _insetOsmZoom || Math.max(5, Math.min(11, Math.floor(Math.log2(360 / spanLngDeg))));

      // Convert lat/lng ke tile number OSM
      function lngToTileX(lng, z) {
        return Math.floor(((lng + 180) / 360) * 2 ** z);
      }
      function latToTileY(lat, z) {
        const latR = (lat * Math.PI) / 180;
        return Math.floor(((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * 2 ** z);
      }
      function tileToLng(x, z) {
        return (x / 2 ** z) * 360 - 180;
      }
      function tileToLat(y, z) {
        const n = Math.PI - (2 * Math.PI * y) / 2 ** z;
        return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
      }
      const txMin = lngToTileX(insetMinLng2, zoomTile);
      const txMax = lngToTileX(insetMaxLng2, zoomTile);
      const tyMin = latToTileY(insetMaxLat2, zoomTile); // ingat: tile Y bertambah ke selatan
      const tyMax = latToTileY(insetMinLat2, zoomTile);

      // Hitung posisi canvas dari lat/lng
      function llToCanvas(lat, lng) {
        const scLng = insetMaxLng2 - insetMinLng2;
        const scLat = insetMaxLat2 - insetMinLat2;
        const x = ((lng - insetMinLng2) / scLng) * insetCanvas.width;
        const y = ((insetMaxLat2 - lat) / scLat) * insetCanvas.height;
        return [x, y];
      }

      // Load tiles (max 9 tiles agar tidak terlalu lama)
      const tilePromises = [];
      const totalTiles = (txMax - txMin + 1) * (tyMax - tyMin + 1);
      if (totalTiles <= 36) {
        for (let ty = tyMin; ty <= tyMax; ty++) {
          for (let tx = txMin; tx <= txMax; tx++) {
            tilePromises.push(
              ((tx2, ty2) =>
                new Promise((res) => {
                  const servers = ['a', 'b', 'c'];
                  const s = servers[Math.abs(tx2 + ty2) % 3];
                  const url = `https://${s}.tile.openstreetmap.org/${zoomTile}/${tx2}/${ty2}.png`;
                  const im = new Image();
                  im.crossOrigin = 'anonymous';
                  im.onload = () => {
                    // Posisi tile di canvas
                    const tlLat = tileToLat(ty2, zoomTile);
                    const tlLng = tileToLng(tx2, zoomTile);
                    const brLat = tileToLat(ty2 + 1, zoomTile);
                    const brLng = tileToLng(tx2 + 1, zoomTile);
                    const tl = llToCanvas(tlLat, tlLng);
                    const br = llToCanvas(brLat, brLng);
                    const tw2 = br[0] - tl[0];
                    const th2 = br[1] - tl[1];
                    if (tw2 > 0 && th2 > 0) ictx.drawImage(im, tl[0], tl[1], tw2, th2);
                    res();
                  };
                  im.onerror = () => {
                    res();
                  }; // ignore error
                  im.src = url;
                  // Timeout 3 detik per tile
                  setTimeout(() => {
                    res();
                  }, 3000);
                }))(tx, ty),
            );
          }
        }
        await Promise.all(tilePromises);
      }

      // Overlay: gambar semua polygon sebagai konteks (semi-transparan)
      state.measures.forEach((m) => {
        if (m.type !== 'polygon' || !m.coords || m.coords.length < 3) return;
        const ipts = m.coords.map((c) => llToCanvas(c[1], c[0]));
        ictx.save();
        ictx.globalAlpha = 0.35;
        ictx.beginPath();
        ipts.forEach((p, i) => {
          i === 0 ? ictx.moveTo(p[0], p[1]) : ictx.lineTo(p[0], p[1]);
        });
        ictx.closePath();
        const isS = selectedIds.has(m.id);
        ictx.fillStyle = isS ? 'rgba(40,160,80,0.3)' : 'rgba(100,100,100,0.15)';
        ictx.fill();
        ictx.strokeStyle = isS ? '#1a8040' : '#666';
        ictx.lineWidth = isS ? 2 : 0.8;
        ictx.stroke();
        ictx.restore();
      });

      // Titik merah mencolok di pusat lokasi kebun
      const locPt = llToCanvas(midLat, midLng);
      const locR = 10 * insetRS;
      ictx.save();
      ictx.shadowColor = 'rgba(0,0,0,0.55)';
      ictx.shadowBlur = 6;
      ictx.fillStyle = 'rgba(220,20,20,0.92)';
      ictx.beginPath();
      ictx.arc(locPt[0], locPt[1], locR, 0, Math.PI * 2);
      ictx.fill();
      ictx.shadowBlur = 0;
      ictx.strokeStyle = '#ffffff';
      ictx.lineWidth = 2.5;
      ictx.setLineDash([]);
      ictx.stroke();
      ictx.strokeStyle = '#fff';
      ictx.lineWidth = 2;
      ictx.beginPath();
      ictx.moveTo(locPt[0] - locR * 0.55, locPt[1]);
      ictx.lineTo(locPt[0] + locR * 0.55, locPt[1]);
      ictx.moveTo(locPt[0], locPt[1] - locR * 0.55);
      ictx.lineTo(locPt[0], locPt[1] + locR * 0.55);
      ictx.stroke();
      ictx.restore();

      // Border inset canvas
      ictx.strokeStyle = '#333';
      ictx.lineWidth = 1;
      ictx.setLineDash([]);
      ictx.strokeRect(0, 0, insetCanvas.width, insetCanvas.height);

      // Embed canvas ke PDF
      const insetDataUrl = insetCanvas.toDataURL('image/jpeg', 0.88);
      const insetB64 = insetDataUrl.split(',')[1];
      const insetBytes = Uint8Array.from(atob(insetB64), (c) => c.charCodeAt(0));
      const insetJpg = await pdfDoc.embedJpg(insetBytes);
      page.drawImage(insetJpg, {
        x: insX,
        y: insY,
        width: insW,
        height: insH,
      });
      // Redraw border
      page.drawRectangle({
        x: insX,
        y: insY,
        width: insW,
        height: insH,
        borderColor: rgb(0.4, 0.4, 0.4),
        borderWidth: 0.6,
      });
      insetRendered = true;
    } catch (insetErr) {
      console.warn('Inset OSM error:', insetErr);
    }
    if (!insetRendered) {
      // Fallback: gambar inset manual
      state.measures.forEach((m) => {
        if (m.type !== 'polygon' || !m.coords || m.coords.length < 3) return;
        const ipts = m.coords.map((c) => projectInset(c[1], c[0]));
        ipts.push(ipts[0]);
        const isS = selectedIds.has(m.id);
        for (let i = 0; i < ipts.length - 1; i++) {
          if (
            Math.max(ipts[i][0], ipts[i + 1][0]) >= insX &&
            Math.min(ipts[i][0], ipts[i + 1][0]) <= insX + insW
          ) {
            page.drawLine({
              start: {
                x: ipts[i][0],
                y: ipts[i][1],
              },
              end: {
                x: ipts[i + 1][0],
                y: ipts[i + 1][1],
              },
              thickness: isS ? 1.5 : 0.6,
              color: isS ? rgb(0.1, 0.5, 0.2) : rgb(0.5, 0.5, 0.5),
              opacity: 0.8,
            });
          }
        }
      });

      // Kotak merah
      const tl_f = projectInset(maxLat, minLng);

      const tr_f = projectInset(maxLat, maxLng);
      const br_f = projectInset(minLat, maxLng);
      const bl_f = projectInset(minLat, minLng);
      [
        [tl_f, tr_f],
        [tr_f, br_f],
        [br_f, bl_f],
        [bl_f, tl_f],
      ].forEach((seg) => {
        page.drawLine({
          start: {
            x: seg[0][0],
            y: seg[0][1],
          },
          end: {
            x: seg[1][0],
            y: seg[1][1],
          },
          thickness: 1.2,
          color: rgb(0.85, 0.1, 0.1),
          dashArray: [3, 2],
          opacity: 0.9,
        });
      });
    }

    // Label koordinat tengah inset (kecil)
    const insetCoordStr = `${midLat.toFixed(3) + (midLat >= 0 ? 'N' : 'S')} ${midLng.toFixed(3)}E`;
    page.drawText(insetCoordStr, {
      x: insX + 2,
      y: insY + 2,
      size: 5,
      color: rgb(0.2, 0.2, 0.2),
      font: fontNorm,
    });
    yPos -= insetH;

    // ── BOX STATISTIK SENSUS ─────────────────────────
    const nTotal = state.trees.length;
    if (showTreesInPdf && nTotal > 0) {
      const nNormal = state.trees.filter((t) => t.status === 'normal').length;
      const nSakit = state.trees.filter((t) => t.status === 'sakit').length;
      const nMati = state.trees.filter((t) => t.status === 'mati').length;
      const nKosong = state.trees.filter((t) => t.status === 'kosong').length;
      let statRows = [
        ['Total Pokok', nTotal, rgb(0, 0, 0)],
        ['Normal', nNormal, rgb(0.1, 0.45, 0.15)],
        ['Sakit', nSakit, rgb(0.65, 0.38, 0)],
        ['Mati', nMati, rgb(0.65, 0.1, 0.1)],
        ['Kosong', nKosong, rgb(0.45, 0.45, 0.45)],
      ];
      statRows = adjustPdfStatRows(statRows, state.trees, rgb);
      const rowH = 12;
      const hdrH2 = 13;
      const box3H2 = hdrH2 + statRows.length * rowH + 3;
      page.drawRectangle({
        x: SB_X,
        y: yPos - box3H2,
        width: SB_W,
        height: box3H2,
        borderColor: rgb(0.75, 0.78, 0.75),
        borderWidth: 0.8,
      });
      page.drawRectangle({
        x: SB_X,
        y: yPos - hdrH2,
        width: SB_W,
        height: hdrH2,
        color: rgb(0.04, 0.15, 0.08),
      });
      page.drawText('STATISTIK SENSUS', {
        x: SB_X + SB_W / 2 - 42,
        y: yPos - hdrH2 + 3,
        size: 8,
        color: rgb(1, 1, 1),
        font: fontBold,
      });
      let sy = yPos - hdrH2;
      statRows.forEach((row, i) => {
        const bg = i % 2 === 0 ? rgb(0.94, 0.98, 0.94) : rgb(1, 1, 1);
        page.drawRectangle({
          x: SB_X,
          y: sy - rowH,
          width: SB_W,
          height: rowH,
          color: bg,
        });
        if (i > 0) {
          drawCircleSafe(page, {
            x: SB_X + 6,
            y: sy - rowH / 2,
            size: 3,
            color: row[2],
          });
        }
        const lblX = i > 0 ? SB_X + 13 : SB_X + 4;
        page.drawText(String(row[0]), {
          x: lblX,
          y: sy - rowH + 3,
          size: 7.5,
          color: rgb(0.1, 0.1, 0.1),
          font: i === 0 ? fontBold : fontNorm,
        });
        const valStr = String(row[1]);
        page.drawText(valStr, {
          x: SB_X + SB_W - 4 - valStr.length * 4.5,
          y: sy - rowH + 3,
          size: 7.5,
          color: row[2],
          font: fontBold,
        });
        sy -= rowH;
      });
      yPos -= box3H2;
    }

    // ── BOX RINCIAN AREAL (LEGENDA) ───────────────────
    const legItems = [];
    state.measures
      .filter((m) => {
        if (m.type !== 'polygon' && m.type !== 'line') return false;
        const cb = document.querySelector(`.expBkCb[data-id="${m.id}"]`);
        return cb && cb.checked;
      })
      .forEach((m) => {
        const ls = state._legendSettings[m.id];
        if (!ls || !ls.showInLegend) return;
        const isPoly = m.type === 'polygon';
        const isLine = m.type === 'line';
        const st = _getBlokStyle(m);
        const lt = _getLayerType(m);
        const ltDef = _layerTypes[lt] || _layerTypes.blok;
        const isBK = isPoly && state._batasKebunIds.has(m.id);
        let valStr = null;
        if (ls.showValue) {
          if (ls.customVal && ls.customVal !== '') {
            const uL = ls.unit === 'ha' ? ' Ha' : ls.unit === 'pkk' ? ' Pkk' : ' m';
            valStr = ls.customVal + uL;
          } else {
            if (ls.unit === 'ha' && isPoly) {
              valStr = `${(_getEffectiveAreaM2(m) / 10000).toFixed(2)} Ha`;
            } else if (ls.unit === 'pkk') {
              valStr = `${m.treesInside || 0} Pkk`;
            } else if (ls.unit === 'm') {
              const v = isPoly ? m.perim || 0 : m.len || 0;
              valStr = v >= 1000 ? `${(v / 1000).toFixed(2)} km` : `${Math.round(v)} m`;
            }
          }
        }
        legItems.push({
          isLine,
          fHex: isLine ? st.batasColor : st.fillColor,
          sHex: st.batasColor,
          isBK,
          lbl: _pdfSafeStr(m.label || 'Layer'),
          valStr,
          ltIcon: ltDef.icon,
          isArea: ltDef.isArea,
        });
      });
    const legRowH2 = 12;
    const legHdrH2 = 13;
    let box4H2 = legHdrH2 + legItems.length * legRowH2 + 16;
    const remainH2 = yPos - MAP_Y;
    if (box4H2 > remainH2) box4H2 = remainH2;
    page.drawRectangle({
      x: SB_X,
      y: yPos - box4H2,
      width: SB_W,
      height: box4H2,
      borderColor: rgb(0.75, 0.78, 0.75),
      borderWidth: 0.8,
    });
    page.drawRectangle({
      x: SB_X,
      y: yPos - legHdrH2,
      width: SB_W,
      height: legHdrH2,
      color: rgb(0.04, 0.15, 0.08),
    });
    page.drawText('RINCIAN AREAL', {
      x: SB_X + SB_W / 2 - 32,
      y: yPos - legHdrH2 + 3,
      size: 8,
      color: rgb(1, 1, 1),
      font: fontBold,
    });
    let ky = yPos - legHdrH2;
    legItems.forEach((item) => {
      if (ky - legRowH2 < yPos - box4H2 + 16) return;
      const fRgb = hexToRgb(item.fHex || '#888');
      const sRgb = hexToRgb(item.sHex || item.fHex || '#888');
      const midY2 = ky - legRowH2 / 2;
      if (item.isLine) {
        page.drawLine({
          start: {
            x: SB_X + 3,
            y: midY2,
          },
          end: {
            x: SB_X + 15,
            y: midY2,
          },
          thickness: 2,
          color: rgb(fRgb.r, fRgb.g, fRgb.b),
          dashArray: [4, 2],
        });
      } else {
        page.drawRectangle({
          x: SB_X + 3,
          y: midY2 - 4,
          width: 9,
          height: 8,
          color: rgb(fRgb.r, fRgb.g, fRgb.b),
          borderColor: rgb(sRgb.r, sRgb.g, sRgb.b),
          borderWidth: 0.8,
          opacity: 0.88,
        });
      }
      let lblText = _pdfSafeStr(item.lbl);
      if (lblText.length > 16) lblText = `${lblText.substring(0, 15)}..`;
      page.drawText(lblText, {
        x: SB_X + 15,
        y: midY2 - 3,
        size: 7.5,
        color: rgb(0.05, 0.05, 0.05),
        font: fontBold,
      });
      if (item.valStr) {
        const valW = item.valStr.length * 7.5 * 0.52;
        page.drawText(_pdfSafeStr(item.valStr), {
          x: SB_X + SB_W - 4 - valW,
          y: midY2 - 3,
          size: 7.5,
          color: rgb(0.15, 0.15, 0.15),
          font: fontBold,
        });
      }
      ky -= legRowH2;
    });
    // Total
    let totalArea2 = 0;
    legItems.forEach((item) => {
      if (item.isLine || !item.valStr) return;
      const haMatch = item.valStr.match(/^([\d.]+)\s*Ha$/);
      if (haMatch) totalArea2 += parseFloat(haMatch[1]) * 10000;
    });
    page.drawRectangle({
      x: SB_X,
      y: yPos - box4H2,
      width: SB_W,
      height: 15,
      color: rgb(0.08, 0.38, 0.16),
    });
    const totalStr = `Total: ${(totalArea2 / 10000).toFixed(2)} Ha`;
    const totalStrW = totalStr.length * 8 * 0.55;
    page.drawText(totalStr, {
      x: SB_X + SB_W / 2 - totalStrW / 2,
      y: yPos - box4H2 + 3.5,
      size: 8,
      color: rgb(1, 1, 1),
      font: fontBold,
    });

    // ── FIX 5: FOOTER PROFESIONAL ─────────────────────
    page.drawRectangle({
      x: 0,
      y: 0,
      width: PW,
      height: 12,
      color: rgb(0.05, 0.22, 0.1),
    });
    page.drawRectangle({
      x: 0,
      y: 12,
      width: PW,
      height: 1.5,
      color: rgb(0.82, 0.68, 0.18),
    });
    page.drawText('DroneMap v3 Pro  |  Pemetaan & Sensus Perkebunan Sawit', {
      x: MAP_X,
      y: 3.5,
      size: 6.5,
      color: rgb(0.7, 0.9, 0.7),
      font: fontBold,
    });
    if (pengecek)
      page.drawText(`Pengecek: ${_pdfSafeStr(pengecek)}`, {
        x: PW / 2 - pengecek.length * 3.5,
        y: 3.5,
        size: 6.5,
        color: rgb(0.7, 0.9, 0.7),
        font: fontNorm,
      });
    page.drawText('Hal. 1', {
      x: PW - 35,
      y: 3.5,
      size: 6.5,
      color: rgb(0.6, 0.85, 0.6),
      font: fontBold,
    });

    // ── HALAMAN 2+: TABEL SENSUS ─────────────────────
    if (showTreesInPdf && state.trees.length > 0) {
      const tHdr = ['No Pokok', 'Blok/Baris', 'Status', 'Latitude', 'Longitude', 'Catatan'];
      const colW = [55, 55, 50, 80, 80, 155];
      const colX = [MAP_X];
      for (let ci = 0; ci < colW.length - 1; ci++) colX.push(colX[ci] + colW[ci] + 3);
      const tRowH = 13;
      const sColors3 = {
        normal: rgb(0.1, 0.45, 0.15),
        sakit: rgb(0.65, 0.35, 0),
        mati: rgb(0.65, 0.1, 0.1),
        kosong: rgb(0.45, 0.45, 0.45),
      };
      const labels3 = {
        normal: 'Normal',
        sakit: 'Sakit',
        mati: 'Mati',
        kosong: 'Kosong',
      };
      const rowsPerPage = Math.floor((PH - 45) / tRowH);
      const totalPagesT = Math.ceil(state.trees.length / rowsPerPage);
      let pageNum = 2;
      for (let tp = 0; tp < totalPagesT; tp++) {
        const curPage = pdfDoc.addPage([842, 595]);
        curPage.drawRectangle({
          x: 0,
          y: PH - 28,
          width: PW,
          height: 28,
          color: rgb(0.05, 0.22, 0.1),
        });
        curPage.drawRectangle({
          x: 0,
          y: PH - 30,
          width: PW,
          height: 2,
          color: rgb(0.82, 0.68, 0.18),
        });
        curPage.drawText(`${title} - Data Sensus Pokok Sawit`, {
          x: MAP_X,
          y: PH - 20,
          size: 11,
          color: rgb(1, 1, 1),
          font: fontBold,
        });
        const pgInfo = `Hal. ${pageNum} / ${totalPagesT + 1}   |   Total: ${state.trees.length} pokok`;
        curPage.drawText(pgInfo, {
          x: PW - pgInfo.length * 3.8 - 10,
          y: PH - 20,
          size: 7,
          color: rgb(0.7, 0.9, 0.7),
          font: fontBold,
        });
        let tY = PH - 42;
        curPage.drawRectangle({
          x: MAP_X,
          y: tY - tRowH,
          width: PW - MAP_X * 2,
          height: tRowH,
          color: rgb(0.08, 0.38, 0.16),
        });
        tHdr.forEach((h, i) => {
          curPage.drawText(h, {
            x: colX[i] + 2,
            y: tY - tRowH + 4,
            size: 7.5,
            color: rgb(1, 1, 1),
            font: fontBold,
          });
        });
        tY -= tRowH;
        const startIdx = tp * rowsPerPage;
        const endIdx = Math.min(startIdx + rowsPerPage, state.trees.length);
        for (let ri = startIdx; ri < endIdx; ri++) {
          const t2 = state.trees[ri];
          const rowIdx = ri - startIdx;
          const bg3 = rowIdx % 2 === 0 ? rgb(0.94, 0.98, 0.94) : rgb(1, 1, 1);
          curPage.drawRectangle({
            x: MAP_X,
            y: tY - tRowH,
            width: PW - MAP_X * 2,
            height: tRowH,
            color: bg3,
          });
          const _gL = t2._fromGpx && t2._gpxLabel ? t2._gpxLabel : labels3[t2.status] || t2.status;
          const tRow = [t2.no, t2.block || '--', _gL, t2.lat.toFixed(6), t2.lng.toFixed(6), t2.note || '--'];
          tRow.forEach((val, j) => {
            const col3 =
              j === 2
                ? t2._fromGpx && t2._gpxColor
                  ? (() => {
                      const _c = hexToRgb01(t2._gpxColor);
                      return rgb(_c.r, _c.g, _c.b);
                    })()
                  : sColors3[t2.status] || rgb(0, 0, 0)
                : rgb(0.1, 0.1, 0.1);
            const fnt3 = j === 2 ? fontBold : fontNorm;
            let str3 = String(val);
            if (str3.length > 22) str3 = `${str3.substring(0, 20)}..`;
            curPage.drawText(str3, {
              x: colX[j] + 2,
              y: tY - tRowH + 4,
              size: 7.5,
              color: col3,
              font: fnt3,
            });
          });
          curPage.drawLine({
            start: {
              x: MAP_X,
              y: tY - tRowH,
            },
            end: {
              x: PW - MAP_X,
              y: tY - tRowH,
            },
            thickness: 0.3,
            color: rgb(0.8, 0.8, 0.8),
          });
          tY -= tRowH;
        }
        curPage.drawRectangle({
          x: 0,
          y: 0,
          width: PW,
          height: 12,
          color: rgb(0.05, 0.22, 0.1),
        });
        curPage.drawRectangle({
          x: 0,
          y: 12,
          width: PW,
          height: 1.5,
          color: rgb(0.82, 0.68, 0.18),
        });
        curPage.drawText('DroneMap v3 Pro  |  Pemetaan & Sensus Perkebunan Sawit', {
          x: MAP_X,
          y: 3.5,
          size: 6.5,
          color: rgb(0.7, 0.9, 0.7),
          font: fontBold,
        });
        curPage.drawText(`Hal. ${pageNum} / ${totalPagesT + 1}`, {
          x: PW - 50,
          y: 3.5,
          size: 6.5,
          color: rgb(0.6, 0.85, 0.6),
          font: fontBold,
        });
        pageNum++;
      }
    }

    // ── SAVE & DOWNLOAD ───────────────────────────────
    const pdfBytes = await pdfDoc.save();
    const now = new Date();
    const dateStr =
      now.getFullYear() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0');
    const fname = `${title.replace(/[^A-Z0-9]+/g, '_') || 'Laporan'}_${dateStr}.pdf`;
    const blob = new Blob([pdfBytes], {
      type: 'application/pdf',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    showToast(`✅ PDF berhasil didownload!\n📄 ${fname}`);
  } catch (err) {
    console.error('PDF error:', err);
    showToast(`❌ Gagal membuat PDF: ${err.message}`);
  }
}

// @module pdf/pdf-generate
/** Generate laporan PDF. Waypoint GPX dipasang sementara sebagai pokok agar ikut tercetak. */
export async function generateDroneMapPDF() {
  const added = _gpxAddTempTrees();
  try {
    await generateMapPdfBase();
  } finally {
    _gpxRemoveTempTrees(added);
  }
}

/** Skala peta (pt per derajat lintang) untuk rasio skala 1 : N pada kertas PDF. */
function ratioToMapScale(ratio) {
  return (111320 * 72000) / (ratio * 25.4);
}

/** Buat clipper garis ke dalam frame peta (algoritma Liang-Barsky). */
function createFrameClip(frame) {
  function clipSegment(x0, y0, x1, y1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const p = [-dx, dx, -dy, dy];
    const q = [x0 - frame.x0, frame.x1 - x0, y0 - frame.y0, frame.y1 - y0];
    let u1 = 0;
    let u2 = 1;
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return null; // sejajar sumbu & di luar batas
      } else {
        const r = q[i] / p[i];
        if (p[i] < 0) {
          if (r > u1) u1 = r;
        } else if (r < u2) u2 = r;
      }
    }
    if (u1 > u2) return null;
    return {
      x0: x0 + u1 * dx,
      y0: y0 + u1 * dy,
      x1: x0 + u2 * dx,
      y1: y0 + u2 * dy,
    };
  }
  return {
    /** Gambar garis, terpotong ke frame. Garis di luar frame dilewati. */
    line(page, opts) {
      if (!opts || !opts.start || !opts.end) return page.drawLine(opts);
      const c = clipSegment(opts.start.x, opts.start.y, opts.end.x, opts.end.y);
      if (!c) return undefined;
      return page.drawLine({
        ...opts,
        start: {
          x: c.x0,
          y: c.y0,
        },
        end: {
          x: c.x1,
          y: c.y1,
        },
      });
    },
  };
}

/** Gambar titik kecil; titik terlalu terang/gelap diberi border supaya tetap terlihat di kertas putih. */
function drawCircleSafe(page, opts) {
  const size = opts.size || 1.5;
  const c = opts.color || {};
  const r = c.red !== undefined ? c.red : c.r || 0;
  const g = c.green !== undefined ? c.green : c.g || 0;
  const b = c.blue !== undefined ? c.blue : c.b || 0;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (size <= 4.5) {
    if (lum > 0.7) {
      page.drawCircle({
        ...opts,
        size: size + 1.4,
        color: PDFLib.rgb(0.04, 0.04, 0.04),
      });
    } else if (lum < 0.1) {
      page.drawCircle({
        ...opts,
        size: size + 1.1,
        color: PDFLib.rgb(0.55, 0.55, 0.55),
      });
    }
  }
  page.drawCircle(opts); // titik asli di atas border
}

/** Hitung ulang baris statistik sidebar dengan grup simbol GPX (maks. 5 grup). */
function adjustPdfStatRows(origRows, allTrees, rgb) {
  const gpxTrees = allTrees.filter((t) => t._fromGpx);
  if (!gpxTrees.length) return origRows;
  const regTrees = allTrees.filter((t) => !t._fromGpx);
  const rows = [['Total Pokok', allTrees.length, rgb(0, 0, 0)]];
  const statusColor = {
    normal: rgb(0.1, 0.45, 0.15),
    sakit: rgb(0.65, 0.38, 0),
    mati: rgb(0.65, 0.1, 0.1),
    kosong: rgb(0.45, 0.45, 0.45),
  };
  const statusLabel = {
    normal: 'Normal',
    sakit: 'Sakit',
    mati: 'Mati',
    kosong: 'Kosong',
  };
  ['normal', 'sakit', 'mati', 'kosong'].forEach((s) => {
    const n = regTrees.filter((t) => t.status === s).length;
    if (n) rows.push([statusLabel[s], n, statusColor[s]]);
  });
  const groups = {};
  gpxTrees.forEach((t) => {
    const key = t._gpxSym || 'Waypoint';
    if (!groups[key]) {
      const custom = state._gpxSymLegend[key] && state._gpxSymLegend[key].trim();
      groups[key] = {
        n: 0,
        c: hexToRgb01(t._gpxColor || '#888888'),
        label: custom || key,
      };
    }
    groups[key].n++;
  });
  Object.keys(groups)
    .slice(0, 5)
    .forEach((key) => {
      const g = groups[key];
      let safe = _pdfSafeStr(g.label);
      if (safe.length > 16) safe = `${safe.substring(0, 14)}..`;
      rows.push([safe, g.n, rgb(g.c.r, g.c.g, g.c.b)]);
    });
  return rows;
}

/** Hex (#rrggbb) -> {r,g,b} dengan nilai 0..1. */
function hexToRgb01(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#888888');
  return m
    ? {
        r: parseInt(m[1], 16) / 255,
        g: parseInt(m[2], 16) / 255,
        b: parseInt(m[3], 16) / 255,
      }
    : {
        r: 0.5,
        g: 0.5,
        b: 0.5,
      };
}

/** Ubah simbol Unicode jadi ASCII agar aman dirender font Helvetica (WinAnsi); sisanya jadi "?". */
function _pdfSafeStr(s) {
  if (!s) return '';
  return String(s)
    .replace(/▣/g, '[B]')
    .replace(/≈/g, '~')
    .replace(/═/g, '=')
    .replace(/⌂/g, '[H]')
    .replace(/┤├/g, '|')
    .replace(/┤/g, '|')
    .replace(/├/g, '|')
    .replace(/⬡/g, '[O]')
    .replace(/○/g, 'o')
    .replace(/◆/g, '*')
    .replace(/▲/g, '^')
    .replace(/▼/g, 'v')
    .replace(/►/g, '>')
    .replace(/🌴/g, '[T]')
    .replace(/📷/g, '[F]')
    .replace(/[^\x00-\xFF]/g, '?');
}
