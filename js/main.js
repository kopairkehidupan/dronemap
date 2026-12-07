/**
 * Titik masuk aplikasi DroneMap v3 Pro.
 * Memuat pustaka peta, mengekspos handler HTML, lalu menjalankan inisialisasi tiap modul.
 */
import { startLoadingLibraries } from './core/loader.js';
import './globals.js';
import { initGpx } from './gpx/gpx.js';
import { initGpxGpxImport } from './gpx/gpx-import.js';
import { initGpxGpxPdf } from './gpx/gpx-pdf.js';
import { initPdfPdfModal } from './pdf/pdf-modal.js';
import { initPhotosGcp } from './photos/gcp.js';
import { initPhotos } from './photos/photos.js';
import { initSensusCoordCsv } from './sensus/coord-csv.js';
import { initSensusImport } from './sensus/import.js';
import { initSensusTrees } from './sensus/trees.js';
import { initSessionRestoreFix } from './session/restore-fix.js';
import { initSession } from './session/session.js';
import { cleanupDuplicateSections, markImportTabFirst, setDefaultImportTab } from './ui/layout.js';

startLoadingLibraries();

// Urutan mengikuti urutan pemasangan skrip pada versi sebelum refactor.
initPhotos();
initPhotosGcp();
initSensusTrees();
initSession();
initPdfPdfModal();
initSensusImport();
cleanupDuplicateSections();
markImportTabFirst();
setDefaultImportTab();
initGpx();
initGpxGpxPdf();
initGpxGpxImport();
initSessionRestoreFix();
initSensusCoordCsv();
