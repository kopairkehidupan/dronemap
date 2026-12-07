/**
 * Transformasi affine 6 parameter dari GCP (kuadrat terkecil).
 */

// =====================================================
// AFFINE TRANSFORM
// =====================================================
export function buildAffine(gcps) {
  const ATA = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const ATb_lat = [0, 0, 0];
  const ATb_lng = [0, 0, 0];
  gcps.forEach((g) => {
    const row = [1, g.px, g.py];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) ATA[i][j] += row[i] * row[j];
      ATb_lat[i] += row[i] * g.lat;
      ATb_lng[i] += row[i] * g.lng;
    }
  });
  function solve3x3(M, b) {
    const A = M.map((r) => r.slice());
    const rhs = b.slice();
    for (let c = 0; c < 3; c++) {
      let mr = c;
      for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[mr][c])) mr = r;
      const tmp = A[c];
      A[c] = A[mr];
      A[mr] = tmp;
      const t2 = rhs[c];
      rhs[c] = rhs[mr];
      rhs[mr] = t2;
      for (let r2 = c + 1; r2 < 3; r2++) {
        if (Math.abs(A[c][c]) < 1e-15) continue;
        const f = A[r2][c] / A[c][c];
        for (let j = c; j < 3; j++) A[r2][j] -= f * A[c][j];
        rhs[r2] -= f * rhs[c];
      }
    }
    const x = [0, 0, 0];
    for (let i = 2; i >= 0; i--) {
      x[i] = rhs[i] / A[i][i];
      for (let j = i + 1; j < 3; j++) x[i] -= (A[i][j] * x[j]) / A[i][i];
    }
    return x;
  }
  const aLat = solve3x3(ATA, ATb_lat);
  const aLng = solve3x3(ATA, ATb_lng);
  return (px, py) => ({
    lat: aLat[0] + aLat[1] * px + aLat[2] * py,
    lng: aLng[0] + aLng[1] * px + aLng[2] * py,
  });
}
