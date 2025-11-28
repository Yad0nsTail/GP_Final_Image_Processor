// ------------------------------------------------------------
// GP Final – faceView.js
// - Renders the face filter preview cell (single cell)
// - Uses FaceMesh bbox/landmarks; 4 filters (1–4), 4 = ROI pixelate
// - Comments use // style; no debug logs
// ------------------------------------------------------------
window.renderFaceFilterCell = function(xCell, yCell) {
  // Cell background
  push();
  noStroke();
  fill(240);
  rect(xCell, yCell, CELL_W, CELL_H);
  pop();

  // Base: snapshot or live capture
  const base = (typeof window.srcImg === 'function' && window.srcImg()) ? window.srcImg().get() : null;

  // Current detections
  const preds = Array.isArray(window.faceDetections) ? window.faceDetections : [];

  // Before snapshot: guidance + optional base frame
  if (!window.snapshotTaken) {
    if (base) image(base, xCell, yCell, CELL_W, CELL_H);
    fill(0);
    text('Take Snapshot to run Face Filters', xCell + 6, yCell + CELL_H - 6);
    return;
  }

  // After snapshot, before predictions
  if (!preds.length) {
    if (base) image(base, xCell, yCell, CELL_W, CELL_H);
    fill(0);
    text('No face detected yet…', xCell + 6, yCell + CELL_H - 6);
    return;
  }

  // Apply selected filter when at least one detection exists
  const selectedKey = (typeof getActiveFaceFilter === 'function' && getActiveFaceFilter())
    || (['1','2','3','4'].includes(window.key) ? window.key : '');
  const showLandmarks = false;

  // Work on a copy; scale on draw
  let frame = base ? base : (window.snapshot || window.capture).get();

  const det = preds[0];
  let box = det && det.boundingBox ? det.boundingBox : null;

  if (selectedKey === '4') {
    // Pixelate face ROI only (display space). If no bbox, show original
    if (!window.__pixelDisp || window.__pixelDisp.width !== CELL_W || window.__pixelDisp.height !== CELL_H) {
      window.__pixelDisp = createImage(CELL_W, CELL_H);
    }
    const disp = window.__pixelDisp;
    // Copy/scale frame to CELL buffer
    disp.copy(frame, 0, 0, frame.width, frame.height, 0, 0, CELL_W, CELL_H);

    // Pixelate ROI if bbox exists
    if (box && box.topLeft && box.bottomRight && typeof pixelateImage === 'function') {
      // Detector input size (fallback to frame)
      const info = (typeof window.getFaceMeshInputInfo === 'function') ? window.getFaceMeshInputInfo() : null;
      const detW = (info && info.w) ? info.w : frame.width;
      const detH = (info && info.h) ? info.h : frame.height;
      const tl = Array.isArray(box.topLeft[0]) ? box.topLeft[0] : box.topLeft;
      const br = Array.isArray(box.bottomRight[0]) ? box.bottomRight[0] : box.bottomRight;
      const x0 = Math.min(tl[0], br[0]);
      const y0 = Math.min(tl[1], br[1]);
      const x1 = Math.max(tl[0], br[0]);
      const y1 = Math.max(tl[1], br[1]);
      // Scale bbox: detector → display buffer
      const sx = CELL_W / detW;
      const sy = CELL_H / detH;
      const dx = Math.max(0, Math.floor(x0 * sx));
      const dy = Math.max(0, Math.floor(y0 * sy));
      const dw = Math.max(1, Math.min(CELL_W - dx, Math.floor((x1 - x0) * sx)));
      const dh = Math.max(1, Math.min(CELL_H - dy, Math.floor((y1 - y0) * sy)));

      // Pixelate ROI
      const roi = disp.get(dx, dy, dw, dh);
      const bs = window.getPixelBlockSize ? window.getPixelBlockSize() : 5;
      let px = pixelateImage(roi, bs);
      if (!px) px = roi; // if in-place, fall back to original roi (already modified)
      if (px !== roi) px.resize(dw, dh); // ensure size matches copy destination
      disp.copy(px, 0, 0, dw, dh, dx, dy, dw, dh);
    }

    image(disp, xCell, yCell);
    // Overlay landmarks/bbox
    window.renderFaceOverlay(frame, preds[0], xCell, yCell, showLandmarks, box);

  } else {
    // If 1/2/3 active and bbox exists, run face filter
    let displayFrame = frame;
    if (['1','2','3'].includes(selectedKey) && typeof applyFaceFilter === 'function') {
      if (box && box.topLeft && box.bottomRight) {
        try {
          const filtered = applyFaceFilter(frame, box, selectedKey);
          if (filtered) displayFrame = filtered;
        } catch (e) {
          // Keep original on error
        }
      }
    }

    // Draw filtered/original frame scaled to cell
    image(displayFrame, xCell, yCell, CELL_W, CELL_H);

    const det0 = preds[0];
    const pts = det0.scaledMesh || det0.mesh || [];

    // Compute bbox from points if missing
    let bb = box;
    if (!bb && pts.length) {
      let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
      for (let i=0;i<pts.length;i++){
        const x = pts[i][0], y = pts[i][1];
        if (x<minX) minX=x; if (y<minY) minY=y; if (x>maxX) maxX=x; if (y>maxY) maxY=y;
      }
      bb = { topLeft:[[minX,minY]], bottomRight:[[maxX,maxY]] };
    }

    // Overlay landmarks/bbox
    window.renderFaceOverlay(frame, det0, xCell, yCell, showLandmarks, bb);
  }

  // Label below cell
  const rawLabel = (typeof getFaceFilterLabel === 'function') ? getFaceFilterLabel(selectedKey) : '';
  const label = rawLabel && String(rawLabel).trim().length ? rawLabel : 'Face Detection';
  noStroke();
  fill(0);
  // 12px offset for caption consistency
  text(label, xCell + 3, yCell + CELL_H + 12);
};