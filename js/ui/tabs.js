/**
 * Navigasi tab sidebar.
 */
import {
  _initPdfStyleSwatches,
  _renderExportStylePanel,
  _updateLabelDragMarkers,
  renderExportBlokList,
} from '../pdf/pdf-modal.js';

// =====================================================
// TABS
// =====================================================
export function switchTab(id, el) {
  document.querySelectorAll('.stab').forEach((t) => {
    t.classList.remove('active');
  });
  document.querySelectorAll('.tabpane').forEach((p) => {
    p.classList.remove('active');
  });
  el.classList.add('active');
  document.getElementById(`tab-${id}`).classList.add('active');
  // Saat masuk tab Export, render blok list jika belum ada isinya
  if (id === 'export') {
    const bl = document.getElementById('exportBlokList');
    const hasRows = bl && bl.querySelector('.expBkCb');
    if (!hasRows) renderExportBlokList();
    _updateLabelDragMarkers();
    _initPdfStyleSwatches();
    _renderExportStylePanel();
  }
}
