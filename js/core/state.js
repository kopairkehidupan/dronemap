/**
 * State bersama aplikasi: variabel yang dibaca/ditulis lintas modul (foto, peta, ukuran, pokok sawit, pengaturan blok & PDF).
 */

/** State bersama lintas modul. */
export const state = {
  // =====================================================
  // STATE
  // =====================================================
  photos: [],
  currentPhotoId: null,
  map: null,
  drawnItems: null,
  baseTile: null,
  measures: [],
  shapeId: 0,
  areaUnit: 'auto',
  lenUnit: 'auto',
  imgEl: null,
  canvasEl: null,
  gcpOverlayEl: null,
  scale: 1,
  offX: 0,
  offY: 0,
  isDragging: false,
  _drag: false,
  dragStart: {
    x: 0,
    y: 0,
  },
  _mx: 0,
  _my: 0,
  pendingPx: null,
  _panelVersion: 0,
  _abortCtrl: null,
  _seamlineMode: false,
  // Voronoi seamline aktif
  _drawActive: false,
  // true saat Leaflet.Draw sedang menggambar/edit — blokir addTree
  // SENSUS STATE
  trees: [],
  treeId: 0,
  _treeMode: 'none',
  _defaultStatus: 'normal',
  _treeLayer: null,
  _editingTreeId: null,
  _lastPolygonLayer: null,
  // BATAS KEBUN STATE — multi-polygon support
  _batasKebunIds: new Set(),
  // Set of polygon measure IDs yang aktif sebagai Batas Kebun
  _batasKebunPolygons: [],
  // [{id, label, verts:[{lat,lng}]}] — list semua BK aktif
  _bkOwnerMap: {},
  // {bkId: photoId} — computed owner (auto/explicit)
  _bkOwnerMapExplicit: {},
  // {bkId: photoId} — override eksplisit oleh user
  // Legacy alias untuk backward compat dengan PDF code (akan di-set ke nearest BK polygon)
  _batasKebunPolygon: null,
  // Digunakan oleh renderAerialToCanvas (single clip) — deprecated
  _batasKebunId: null,
  _bkColorMap: {},
  // GESER FOTO STATE
  _geserPhotoId: null,
  // ID foto yang sedang di-geser
  _geserMarkers: {},
  // {photoId: L.Marker} marker drag untuk geser foto
  _geserStartLatLng: null,
  // posisi awal drag
  _geserStartOffset: null,
  // toggle label blok di PDF (global, masih dipakai _updateLabelDragMarkers)
  _labelOffsets: {},
  // {measureId: {dlat,dlng}} — offset label dalam satuan derajat lat/lng
  _labelDragMarkers: {},
  // {measureId: L.Marker} — marker drag untuk posisi label di peta
  _exportBatasShow: {},
  // {measureId: bool} — tampilkan garis batas polygon di PDF (default true)
  _exportLabelShow: {},
  // {measureId: bool} — tampilkan label per-polygon di PDF (default true)
  // PDF STYLE STATE
  _pdfBatasColor: '#2e8024',
  _insetZoomLevel: 'provinsi',
  // 'solid' | 'dashed' | 'dotted'
  _pdfLabelColor: '#1a4d00',
  // 'left' | 'center' | 'right'
  // LUAS MANUAL STATE — override luas polygon di PDF
  _manualAreaHa: {},
  // {measureId: string} — nilai Ha manual; kosong = ikut polygon
  // PER-BLOK STYLE STATE — style batas, label, fill per polygon/line
  _blokStyles: {},
  // {measureId: {batasColor,batasThickness,batasDash,labelColor,labelSize,fillColor}}
  _legendSettings: {},
  // {measureId: {showInLegend,showValue,customVal,unit}}
  // LAYER TYPE STATE — jenis layer untuk penanda (sungai, jalan, dll)
  _measureLayerType: {},
  // --------------------------------------------------------------
  // STATE GLOBAL — var top-level <script> = window.xxx otomatis
  // TIDAK pakai IIFE, TIDAK pakai Object.defineProperty
  // --------------------------------------------------------------
  _gpxWaypoints: [],
  _gpxWptLayer: null,
  _gpxWptId: 0,
  _gpxTrackLayers: {},
  _gpxSymLegend: {},
  _gpxFreshRenderer: null,
  _pdfScaleMode: 'auto',
  _pdfManualScaleVal: 20000,
};

export const _showPhotoOutlines = false;

// offset awal foto saat drag dimulai
// PDF OPTIONS STATE
export const _pdfShowLabels = true;

// {measureId: string} — default 'blok' untuk polygon, 'jalan' untuk line
// Definisi tipe layer: nama, ikon, warna default
export const _layerTypes = {
  blok: {
    label: 'Blok Kebun',
    icon: '?',
    defBatas: '#2e8024',
    defFill: '#5a9e35',
    isArea: true,
  },
  sungai: {
    label: 'Sungai',
    icon: '˜',
    defBatas: '#1565C0',
    defFill: '#42a5f5',
    isArea: false,
  },
  jalan: {
    label: 'Jalan',
    icon: '-',
    defBatas: '#6d4c41',
    defFill: '#bcaaa4',
    isArea: false,
  },
  perumahan: {
    label: 'Perumahan',
    icon: '¦',
    defBatas: '#c62828',
    defFill: '#ef9a9a',
    isArea: true,
  },
  jembatan: {
    label: 'Jembatan',
    icon: '¦+',
    defBatas: '#4e342e',
    defFill: '#a1887f',
    isArea: false,
  },
  batas_kawasan: {
    label: 'Batas Kawasan',
    icon: '?',
    defBatas: '#6a1b9a',
    defFill: '#ce93d8',
    isArea: true,
  },
  lainnya: {
    label: 'Lainnya',
    icon: '?',
    defBatas: '#546e7a',
    defFill: '#b0bec5',
    isArea: false,
  },
};

// Palet warna cepat untuk PDF
export const _pdfColorSwatches = [
  '#1a4d00',
  '#2e8024',
  '#0a3d62',
  '#1565C0',
  '#6a1b9a',
  '#880e4f',
  '#bf360c',
  '#e65100',
  '#f57f17',
  '#000000',
  '#ffffff',
  '#546e7a',
  '#c62828',
  '#00838f',
  '#2e7d32',
];
