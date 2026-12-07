/**
 * Lapisan Leaflet kustom untuk foto berotasi: feathering, blend mode, penyesuaian warna, offset.
 */
import { _showPhotoOutlines, state } from '../core/state.js';

// =====================================================
// FEATHERED CANVAS OVERLAY
// =====================================================
function buildFeatheredCanvas(imgSrc, w, h, featherAmt, brightness, contrast, saturation, callback) {
  const MAX_DIM = 2048;
  let sc = 1;
  if (w > MAX_DIM || h > MAX_DIM) sc = Math.min(MAX_DIM / w, MAX_DIM / h);
  const ow = Math.round(w * sc);
  const oh = Math.round(h * sc);

  // Selalu kembalikan Promise DAN panggil callback untuk backward compat
  const p = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const ofc = document.createElement('canvas');
        ofc.width = ow;
        ofc.height = oh;
        const ctx = ofc.getContext('2d');
        const br = brightness || 100;
        const ct = contrast || 100;
        const sat2 = saturation || 100;
        ctx.filter = `brightness(${br}%) contrast(${ct}%) saturate(${sat2}%)`;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, ow, oh);
        ctx.filter = 'none';
        if (featherAmt > 0) {
          const mask = document.createElement('canvas');
          mask.width = ow;
          mask.height = oh;
          const mctx = mask.getContext('2d');
          const cx = ow / 2;
          const cy = oh / 2;
          const eb = featherAmt;
          const grad = mctx.createRadialGradient(
            cx,
            cy,
            Math.min(cx, cy) * (1 - eb * 1.5),
            cx,
            cy,
            Math.max(cx, cy) * 1.05,
          );
          grad.addColorStop(0, 'rgba(0,0,0,1)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          mctx.fillStyle = grad;
          mctx.fillRect(0, 0, ow, oh);
          ctx.globalCompositeOperation = 'destination-in';
          ctx.drawImage(mask, 0, 0);
          ctx.globalCompositeOperation = 'source-over';
          mask.width = 1;
          mask.height = 1; // free mask
        }
        ofc._origW = w;
        ofc._origH = h;
        if (callback) callback(ofc, img);
        resolve({
          ofc,
          img,
        });
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => {
      reject(new Error('Gagal load gambar'));
    };
    img.src = imgSrc;
  });
  return p;
}

export function createRotatedOverlay(photo, toGeo) {
  const tl = toGeo(0, 0);
  const tr = toGeo(photo.w, 0);
  const br = toGeo(photo.w, photo.h);
  const bl = toGeo(0, photo.h);
  photo.corners = {
    tl,
    tr,
    br,
    bl,
  };
  const lats = [tl.lat, tr.lat, br.lat, bl.lat];
  const lngs = [tl.lng, tr.lng, br.lng, bl.lng];
  photo.bounds = [
    [Math.min.apply(null, lats), Math.min.apply(null, lngs)],
    [Math.max.apply(null, lats), Math.max.apply(null, lngs)],
  ];
  if (photo.offsetLat === undefined) photo.offsetLat = 0;
  if (photo.offsetLng === undefined) photo.offsetLng = 0;
  if (photo.feather === undefined) photo.feather = 0.12;
  if (photo.blendMode === undefined) photo.blendMode = 'normal';
  const RotatedLayer = L.Layer.extend({
    _ofc: null,
    _ofcImg: null,
    _canvas: null,
    _ofcBuilding: false,
    _ofcPromise: null,
    onAdd: function (map) {
      this._map = map;
      this._canvas = document.createElement('canvas');
      this._canvas.style.cssText =
        'position:absolute;top:0;left:0;pointer-events:none;transition:opacity 0.35s ease;';
      map.getPanes().overlayPane.appendChild(this._canvas);
      // TIDAK trigger _buildOfc di sini — caller yang bertanggung jawab
      map.on('zoom viewreset move zoomend moveend resize', this._update, this);
    },
    onRemove: function (map) {
      if (this._canvas && this._canvas.parentNode) {
        this._canvas.parentNode.removeChild(this._canvas);
      }
      map.off('zoom viewreset move zoomend moveend resize', this._update, this);
      if (this._ofc) {
        try {
          this._ofc.width = 1;
          this._ofc.height = 1;
        } catch {}
        this._ofc = null;
      }
      this._ofcImg = null;
      this._canvas = null;
      this._ofcPromise = null;
    },
    _buildOfc: function () {
      if (this._ofcBuilding) return this._ofcPromise;
      if (this._ofc)
        return Promise.resolve({
          ofc: this._ofc,
          img: this._ofcImg,
        });
      this._ofcBuilding = true;
      const self = this;
      this._ofcPromise = buildFeatheredCanvas(
        photo.src,
        photo.w,
        photo.h,
        photo.feather,
        photo.brightness,
        photo.contrast,
        photo.saturation,
      )
        .then((result) => {
          self._ofc = result.ofc;
          self._ofcImg = result.img;
          self._ofcBuilding = false;
          self._ofcPromise = null;
          // Setelah canvas siap, render ke peta
          self._update();
          return result;
        })
        .catch((err) => {
          self._ofcBuilding = false;
          self._ofcPromise = null;
          console.warn('buildFeatheredCanvas error:', err);
        });
      return this._ofcPromise;
    },
    _rebuildOfc: function () {
      if (!photo.src) return;
      if (this._ofc) {
        try {
          this._ofc.width = 1;
          this._ofc.height = 1;
        } catch {}
        this._ofc = null;
      }
      this._buildOfc();
    },
    _update: function () {
      // ════════════════════════════════════════════════
      // KRITIS: Jika _ofc belum siap → SKIP (jangan trigger build)
      // Build akan dipanggil secara eksplisit oleh _doLoadSessionSequential
      // atau _buildAllOFCSequential setelah fitBounds selesai.
      // Ini mencegah fitBounds memicu semua foto build sekaligus.
      // ════════════════════════════════════════════════
      if (!this._ofc) return;
      const map = this._map;
      if (!map) return;
      const mapSize = map.getSize();
      const topLeft = map.containerPointToLayerPoint([0, 0]);
      this._canvas.style.width = `${mapSize.x}px`;
      this._canvas.style.height = `${mapSize.y}px`;
      this._canvas.style.left = `${topLeft.x}px`;
      this._canvas.style.top = `${topLeft.y}px`;
      this._canvas.width = mapSize.x;
      this._canvas.height = mapSize.y;
      this._canvas.style.zIndex = (photo.zOrder || 0) + 10;
      const oLat = photo.offsetLat || 0;
      const oLng = photo.offsetLng || 0;
      const pts = [
        map.latLngToLayerPoint(L.latLng(tl.lat + oLat, tl.lng + oLng)),
        map.latLngToLayerPoint(L.latLng(tr.lat + oLat, tr.lng + oLng)),
        map.latLngToLayerPoint(L.latLng(br.lat + oLat, br.lng + oLng)),
        map.latLngToLayerPoint(L.latLng(bl.lat + oLat, bl.lng + oLng)),
      ];
      const off = topLeft;
      const cpts = pts.map((p) => ({
        x: p.x - off.x,
        y: p.y - off.y,
      }));
      const ctx = this._canvas.getContext('2d');
      ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
      const W2 = this._ofc._origW || photo.w;
      const H2 = this._ofc._origH || photo.h;
      if (_showPhotoOutlines) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(cpts[0].x, cpts[0].y);
        ctx.lineTo(cpts[1].x, cpts[1].y);
        ctx.lineTo(cpts[2].x, cpts[2].y);
        ctx.lineTo(cpts[3].x, cpts[3].y);
        ctx.closePath();
        ctx.strokeStyle = '#5a9e35';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
      const a = (cpts[1].x - cpts[0].x) / W2;
      const b = (cpts[3].x - cpts[0].x) / H2;
      const c = (cpts[1].y - cpts[0].y) / W2;
      const d = (cpts[3].y - cpts[0].y) / H2;
      const e2 = cpts[0].x;
      const f2 = cpts[0].y;

      // FIX v3.1: Multi-BK clipping
      const activeBK = state._batasKebunPolygons;
      const ownedBKs = [];
      if (activeBK && activeBK.length > 0) {
        for (let _bki = 0; _bki < activeBK.length; _bki++) {
          if (state._bkOwnerMap[activeBK[_bki].id] === photo.id) {
            ownedBKs.push(activeBK[_bki]);
          }
        }
      }
      this._canvas.style.opacity = this._nadirOp !== undefined ? this._nadirOp : photo.opacity;
      const _self = this;
      if (ownedBKs.length > 0) {
        ownedBKs.forEach((bk) => {
          const bkClipPts = bk.verts.map((v) => {
            const lp = map.latLngToLayerPoint(L.latLng(v.lat, v.lng));
            return {
              x: lp.x - off.x,
              y: lp.y - off.y,
            };
          });
          if (bkClipPts.length < 3) return;
          ctx.save();
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = photo.blendMode || 'normal';
          ctx.beginPath();
          ctx.moveTo(bkClipPts[0].x, bkClipPts[0].y);
          for (let _ci = 1; _ci < bkClipPts.length; _ci++) ctx.lineTo(bkClipPts[_ci].x, bkClipPts[_ci].y);
          ctx.closePath();
          ctx.clip();
          ctx.transform(a, c, b, d, e2, f2);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(_self._ofc, 0, 0, W2, H2);
          ctx.restore();
        });
      } else {
        let clipPts;
        if (state._seamlineMode && photo.voronoiCell && photo.voronoiCell.length >= 3) {
          clipPts = photo.voronoiCell.map((v) => {
            const lp = map.latLngToLayerPoint(L.latLng(v.lat, v.lng));
            return {
              x: lp.x - off.x,
              y: lp.y - off.y,
            };
          });
        } else {
          clipPts = cpts;
        }
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = photo.blendMode || 'normal';
        ctx.beginPath();
        ctx.moveTo(clipPts[0].x, clipPts[0].y);
        for (let ci = 1; ci < clipPts.length; ci++) ctx.lineTo(clipPts[ci].x, clipPts[ci].y);
        ctx.closePath();
        ctx.clip();
        ctx.transform(a, c, b, d, e2, f2);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(_self._ofc, 0, 0, W2, H2);
        ctx.restore();
        if (activeBK && activeBK.length > 0) {
          activeBK.forEach((bk) => {
            if (!bk.verts || bk.verts.length < 3) return;
            const bkPts = bk.verts.map((v) => {
              const lp = map.latLngToLayerPoint(L.latLng(v.lat, v.lng));
              return {
                x: lp.x - off.x,
                y: lp.y - off.y,
              };
            });
            ctx.save();
            ctx.globalCompositeOperation = 'destination-out';
            ctx.globalAlpha = 1;
            ctx.beginPath();
            ctx.moveTo(bkPts[0].x, bkPts[0].y);
            for (let _pi = 1; _pi < bkPts.length; _pi++) ctx.lineTo(bkPts[_pi].x, bkPts[_pi].y);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          });
        }
      }
    },
    setOpacityVal: function (op) {
      photo.opacity = op;
      if (this._canvas && this._nadirOp === undefined) this._canvas.style.opacity = op;
    },
    setNadirOpacity: function (op) {
      this._nadirOp = op;
      if (this._canvas) this._canvas.style.opacity = op;
    },
    clearNadirOpacity: function () {
      this._nadirOp = undefined;
      if (this._canvas) this._canvas.style.opacity = photo.opacity;
    },
    setFeatherVal: function (v) {
      photo.feather = v;
      this._rebuildOfc();
    },
    setBlendMode: function (m) {
      photo.blendMode = m;
      this._update();
    },
    setColorAdj: function (br, ct, sat) {
      photo.brightness = br || 100;
      photo.contrast = ct || 100;
      photo.saturation = sat || 100;
      this._rebuildOfc();
    },
    forceUpdate: function () {
      this._update();
    },
  });
  return new RotatedLayer();
}
