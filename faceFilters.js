// ------------------------------------------------------------
// GP Final – faceFilters.js
// - Face ROI filters: 1) Gray+Bright 2) Blur 3) HSV 4) Pixelate
// - Uses p5.js; depends on window.* exports from filters.js
// - All comments use //; no debug logs
// ------------------------------------------------------------

(function(){
  'use strict';

  // Global pixelate block size
  window.__pixelBlockSize = window.__pixelBlockSize ?? 5;

  // Label mapping for UI
  const FACE_FILTER_LABELS = {
    '1': 'Grayscale + Bright',
    '2': 'Blur',
    '3': 'HSV',
    '4': 'Pixelate'
  };

  const FACE_FILTER_KEYS = ['1','2','3','4'];

  let _activeFaceFilter = null; // '1' | '2' | '3' | '4' | null

  function setActiveFaceFilter(key){
    if (key == null) { _activeFaceFilter = null; return; }
    const k = String(key);
    if (FACE_FILTER_KEYS.includes(k)) {
      _activeFaceFilter = k;
    } else {
      _activeFaceFilter = null;
    }
  }

  function getActiveFaceFilter(){
    return _activeFaceFilter;
  }

  function getFaceFilterLabel(key){
    const k = key == null ? null : String(key);
    return (k && FACE_FILTER_LABELS[k]) ? FACE_FILTER_LABELS[k] : 'Face Detection';
  }

  function setPixelBlockSize(v){
    const val = Math.floor(Number(v));
    if (isFinite(val)) {
      window.__pixelBlockSize = Math.min(Math.max(val, 1), 50);
    }
  }

  function getPixelBlockSize(){
    return Number(window.__pixelBlockSize) || 5;
  }

  // Run producer; support in-place or return-new; keep size
  function applyAndNormalize(region, producer){
    let out = null;
    try { out = producer ? producer(region) : null; } catch(e){ /* silent */ }
    if (!out) out = region; // in-place mutation case
    if (out !== region && out.resize) out.resize(region.width, region.height);
    return out;
  }

  // Normalize bbox (TL/BR or rect) to {x,y,w,h} within frame
  function normalizeBBox(bbox, frame){
    if (!frame || !bbox) return null;
    const fw = frame.width || frame.videoWidth || 0;
    const fh = frame.height || frame.videoHeight || 0;
    if (!fw || !fh) return null;

    // Case A: facemesh style with topLeft/bottomRight
    if (bbox.topLeft && bbox.bottomRight) {
      const pickPt = (p) => Array.isArray(p) ? (Array.isArray(p[0]) ? p[0] : p) : [p.x, p.y];
      const tl = pickPt(bbox.topLeft);
      const br = pickPt(bbox.bottomRight);
      if (!tl || !br) return null;
      let x = Math.floor(Math.min(tl[0], br[0]));
      let y = Math.floor(Math.min(tl[1], br[1]));
      let w = Math.max(1, Math.floor(Math.abs(br[0] - tl[0])));
      let h = Math.max(1, Math.floor(Math.abs(br[1] - tl[1])));
      // Clamp to frame
      x = Math.max(0, Math.min(x, fw - 1));
      y = Math.max(0, Math.min(y, fh - 1));
      if (x + w > fw) w = fw - x;
      if (y + h > fh) h = fh - y;
      return { x, y, w, h };
    }

    // Case B: explicit rect {x,y,w,h}
    if (("x" in bbox) && ("y" in bbox)) {
      let x = Math.floor(Number(bbox.x) || 0);
      let y = Math.floor(Number(bbox.y) || 0);
      let w = Math.max(1, Math.floor(Number(bbox.w || bbox.width) || 1));
      let h = Math.max(1, Math.floor(Number(bbox.h || bbox.height) || 1));
      x = Math.max(0, Math.min(x, fw - 1));
      y = Math.max(0, Math.min(y, fh - 1));
      if (x + w > fw) w = fw - x;
      if (y + h > fh) h = fh - y;
      return { x, y, w, h };
    }

    return null;
  }

  // Apply selected face filter to ROI and return a new image/frame with ROI replaced
  function applyFaceFilter(frame, bbox, filterKey){
    if (!frame) return null;
    const rect = normalizeBBox(bbox, frame);
    if (!rect) return frame.get ? frame.get() : frame; // return a copy if possible

    const { x, y, w, h } = rect;
    let resultFrame = frame.get(); // work on a copy of the full frame

    // Extract ROI
    let faceRegion = frame.get(x, y, w, h);
    let filteredFace = null;

    switch (filterKey) {
      case '1': { // Grayscale + Bright (+20%)
        if (typeof window.applyGrayscaleBright === 'function') {
          filteredFace = applyAndNormalize(faceRegion, (roi) => window.applyGrayscaleBright(roi));
        } else {
          filteredFace = applyAndNormalize(faceRegion, (roi) => { const img = roi.get(); img.filter(GRAY); return img; });
        }
        break; }

      case '2': { // Blur — produce a new image instead of mutating the ROI
        filteredFace = applyAndNormalize(faceRegion, (roi) => { const img = roi.get(); img.filter(BLUR, 10); return img; });
        break; }

      case '3': { // HSV visualization
        if (typeof window.convertToHSVImage === 'function') {
          filteredFace = applyAndNormalize(faceRegion, (roi) => window.convertToHSVImage(roi));
        } else {
          filteredFace = faceRegion; // fallback to no-op
        }
        break; }

      case '4': { // Pixelate (already returns a new image typically)
        if (typeof window.pixelateImage === 'function') {
          filteredFace = applyAndNormalize(faceRegion, (roi) => window.pixelateImage(roi, window.getPixelBlockSize ? window.getPixelBlockSize() : 5));
        } else {
          filteredFace = faceRegion; // fallback
        }
        break; }

      default:
        return resultFrame;
    }

    if (!filteredFace) return resultFrame;

    // Paste filtered ROI back into the full-size frame copy
    resultFrame.copy(
      filteredFace,
      0, 0, filteredFace.width, filteredFace.height,
      x, y, w, h
    );

    return resultFrame;
  }

  window.SHOW_PIXEL_GRID = false;

  function drawPixelGridOverlay(p5Instance, x, y, w, h, blockSize){
    // Enable via: window.SHOW_PIXEL_GRID = true
    if (!window.SHOW_PIXEL_GRID) return;
    if (!p5Instance || !p5Instance.push || !p5Instance.pop) return;
    const size = Math.max(1, Math.floor(blockSize));
    p5Instance.push();
    p5Instance.noFill();
    p5Instance.stroke(0, 255, 0);
    p5Instance.strokeWeight(1);
    for(let px = x; px <= x + w; px += size){
      p5Instance.line(px, y, px, y + h);
    }
    for(let py = y; py <= y + h; py += size){
      p5Instance.line(x, py, x + w, py);
    }
    p5Instance.pop();
  }

  // Expose to global scope for sketch.js usage
  window.setActiveFaceFilter = setActiveFaceFilter;
  window.getActiveFaceFilter = getActiveFaceFilter;
  window.getFaceFilterLabel = getFaceFilterLabel;
  window.applyFaceFilter = applyFaceFilter;
  window.setPixelBlockSize = setPixelBlockSize;
  window.getPixelBlockSize = getPixelBlockSize;
  window.drawPixelGridOverlay = drawPixelGridOverlay;

})();