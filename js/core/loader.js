/**
 * Pemuat pustaka eksternal (Leaflet, Leaflet.Draw, Turf.js) dengan fallback CDN dan layar loading.
 */

let _ld = 0;

let _pend = [];

/** Jalankan fn setelah ketiga pustaka siap (langsung jika sudah siap). */
export function onReady(fn) {
  if (_ld >= 3) fn();
  else _pend.push(fn);
}

/** Tandai satu pustaka selesai dimuat; setelah ketiganya siap, sembunyikan layar loading. */
function markL(name) {
  _ld++;
  const bar = document.getElementById('loadBar');
  const txt = document.getElementById('loadTxt');
  if (bar) bar.style.width = `${Math.round((_ld / 3) * 100)}%`;
  if (txt) txt.textContent = `Memuat ${name}... (${_ld}/3)`;
  if (_ld >= 3) {
    setTimeout(() => {
      const ov = document.getElementById('loadOv');
      if (ov) ov.style.display = 'none';
    }, 350);
    _pend.forEach((f) => f());
    _pend = [];
  }
}

/** Muat script dari daftar URL; coba URL berikutnya jika gagal. */
function loadJS(urls, i, name, cb) {
  if (i >= urls.length) {
    const err = document.getElementById('loadErr');
    const txt = document.getElementById('loadTxt');
    const spin = document.querySelector('.load-spin');
    if (err) err.style.display = 'block';
    if (txt) txt.textContent = `Gagal: ${name}`;
    if (spin) spin.style.display = 'none';
    return;
  }
  const sc = document.createElement('script');
  sc.src = urls[i];
  sc.onload = () => {
    markL(name);
    if (cb) cb();
  };
  sc.onerror = () => loadJS(urls, i + 1, name, cb);
  document.head.appendChild(sc);
}

/** Mulai memuat semua pustaka peta. */
export function startLoadingLibraries() {
  const LEAFLET = '1.9.4';
  loadJS(
    [
      `https://cdn.jsdelivr.net/npm/leaflet@${LEAFLET}/dist/leaflet.min.js`,
      `https://cdnjs.cloudflare.com/ajax/libs/leaflet/${LEAFLET}/leaflet.min.js`,
    ],
    0,
    'Leaflet',
    () => {
      loadJS(
        [
          'https://cdn.jsdelivr.net/npm/leaflet-draw@1.0.4/dist/leaflet.draw.min.js',
          'https://cdnjs.cloudflare.com/ajax/libs/leaflet.draw/1.0.4/leaflet.draw.js',
        ],
        0,
        'Leaflet.Draw',
        null,
      );
      loadJS(
        [
          'https://cdn.jsdelivr.net/npm/@turf/turf@6.5.0/turf.min.js',
          'https://cdnjs.cloudflare.com/ajax/libs/Turf.js/6.5.0/turf.min.js',
        ],
        0,
        'Turf.js',
        null,
      );
    },
  );
}
