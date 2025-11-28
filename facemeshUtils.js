// ------------------------------------------------------------
// GP Final – facemeshUtils.js
// - Facemesh input/source utils (live ↔ snapshot), init, and helpers
// - Resolution-aware input canvas; optional freeze-on-snapshot
// - All comments use //; no debug logs to console
// ------------------------------------------------------------
// Facemesh utilities — snapshot-lockable input (live ↔ snapshot)
// Usage from sketch.js:
//   if (capture && capture.elt) {
//     const ready = () => window.initFaceMesh(capture);
//     capture.elt.readyState >= 2 ? ready() : capture.elt.addEventListener('loadedmetadata', ready, { once: true });
//   }

// Optional muted logger (set window.DEBUG_FM = true to enable)
window.DEBUG_FM = window.DEBUG_FM ?? false;
window.fmLog = function fmLog(){ /* stripped */ };

window.FREEZE_ON_SNAPSHOT = window.FREEZE_ON_SNAPSHOT ?? true; // keep detections fixed while snapshotTaken=true

// ---- Facemesh input normalization (resolution-aware)
window.FM_TARGET = window.FM_TARGET || { MAX_LONG: 720, MIN_SHORT: 320 };

function _computeFacemeshCanvasSize(w, h){
  // Keep aspect ratio, limit very large images, and avoid too-small short edge
  const maxLong = window.FM_TARGET.MAX_LONG || 720;
  const minShort = window.FM_TARGET.MIN_SHORT || 320;
  const long = Math.max(w, h);
  const short = Math.min(w, h);

  // Downscale if extremely large
  let scale = Math.min(1, maxLong / long);
  // If short edge becomes too small, bump scale up
  if (short * scale < minShort) scale = minShort / short;

  const outW = Math.round(w * scale);
  const outH = Math.round(h * scale);
  return { outW, outH, scale };
}

// Select facemesh input source: live video element or a canvas built from the last snapshot
function getFacemeshInputSource(){
  // Prefer snapshot when available
  if (window.snapshotTaken && window.snapshot) {
    if (!window.__faceSrcCanvas) {
      window.__faceSrcCanvas = document.createElement('canvas');
      window.__faceSrcCtx = window.__faceSrcCanvas.getContext('2d');
    }
    const srcW = window.snapshot.width || 640;
    const srcH = window.snapshot.height || 480;
    const { outW, outH } = _computeFacemeshCanvasSize(srcW, srcH);

    if (window.__faceSrcCanvas.width !== outW || window.__faceSrcCanvas.height !== outH) {
      window.__faceSrcCanvas.width = outW;
      window.__faceSrcCanvas.height = outH;
    }
    // Draw p5.Image onto offscreen canvas so ml5 can consume it — only when changed
    try {
      const srcCanvas = window.snapshot.canvas || window.snapshot.elt || window.snapshot;
      const changedRef = window.__faceSrcSnapRef !== window.snapshot;
      const changedSize = (window.__faceSrcSnapW !== outW) || (window.__faceSrcSnapH !== outH);
      if (changedRef || changedSize) {
        // High quality resample for better landmark stability on large inputs
        window.__faceSrcCtx.imageSmoothingEnabled = true;
        window.__faceSrcCtx.imageSmoothingQuality = 'high';
        window.__faceSrcCtx.clearRect(0, 0, outW, outH);
        window.__faceSrcCtx.drawImage(srcCanvas, 0, 0, srcW, srcH, 0, 0, outW, outH);
        window.__faceSrcSnapRef = window.snapshot;
        window.__faceSrcSnapW = outW;
        window.__faceSrcSnapH = outH;
      }
      return window.__faceSrcCanvas;
    } catch (e) {
      // stripped warn; fall through to live if snapshot draw fails
    }
  }
  // Fallback to live video element
  if (window.__facemeshVideoEl && window.__facemeshVideoEl.readyState >= 2) return window.__facemeshVideoEl;
  if (window.capture && window.capture.elt && window.capture.elt.readyState >= 2) return window.capture.elt;
  // Clear cached ref when not using snapshot
  window.__faceSrcSnapRef = null;
  return null;
}

function startFacemeshLoop(){
  // Not used with ml5 v0.12.2; we rely on facemesh.on('predict') events.
  window.__fmLoopRunning = false;
}

window.initFaceMesh = function initFaceMesh(captureEl){
  try {
    if (window.faceMeshModel) return; // already initialized
    if (window.__facemeshInitInProgress) return; // avoid racing double inits
    window.__facemeshInitInProgress = true;

    if (!window.ml5) {
      // ml5 not loaded; skip silently
      window.__facemeshInitInProgress = false;
      return;
    }
    if (!captureEl || !captureEl.elt || !captureEl.elt.videoWidth) {
      window.fmLog('⏳ Waiting for video metadata...');
      window.__facemeshInitInProgress = false;
      return;
    }

    // Keep a handle to the live video element for fallback
    window.__facemeshVideoEl = captureEl.elt;

    // Create model. We pass the video so that backends load with correct resolution,
    // but we DO NOT use the built-in event stream; instead we run our own loop via predict().
    window.faceMeshModel = ml5.facemesh(captureEl, () => {
      window.__facemeshInitInProgress = false;
    });

    // Attach predict listener (ml5 v0.12.2)
    window.__fmPredictCount = 0;
    window.__fmPredictLastTs = 0;
    window.faceDetections = [];

    window.faceMeshModel.on('predict', (results) => {
      window.__fmPredictCount += 1;
      window.__fmPredictLastTs = Date.now();

      const len = Array.isArray(results) ? results.length : 0;

      const snapActive = !!(window.snapshotTaken && window.snapshot);
      const haveAny = Array.isArray(window.faceDetections) && window.faceDetections.length > 0;

      if (snapActive && window.FREEZE_ON_SNAPSHOT) {
        if (!haveAny && len > 0) {
          window.faceDetections = results;
        }
        // else: keep the previous detections frozen
      } else {
        // Normal live update (or snapshot not freezing): keep updating
        window.faceDetections = Array.isArray(results) ? results : [];
      }

      if ((window.snapshotTaken && window.snapshot) || (window.faceDetections && window.faceDetections.length)) {
        if (typeof window.redraw === 'function') window.redraw();
      }
    });

  } catch (e) {
    window.__facemeshInitInProgress = false;
    // FaceMesh init failed; skip silently
  }
};

// Keypoint drawer that does not rely on globals; accepts optional predictions
window.drawKeypointsOnImage = function drawKeypointsOnImage(img, predictions){
  try {
    if (!img) return;
    const preds = Array.isArray(predictions)
      ? predictions
      : (Array.isArray(window.faceDetections) ? window.faceDetections : []);
    if (!preds || preds.length === 0) return;

    push();
    noFill();
    stroke(0, 255, 0);
    strokeWeight(2);
    for (let i = 0; i < preds.length; i++) {
      const pts = preds[i].scaledMesh || preds[i].mesh || [];
      for (let j = 0; j < pts.length; j++) {
        const [x, y] = pts[j];
        point(x, y);
      }
    }
    pop();

  } catch (e) {
    // drawKeypointsOnImage failed; skip silently
  }
};

// Shared: derive a bbox from a facemesh prediction's points
window.deriveBBoxFromMesh = function(det){
  if (!det) return null;
  const pts = det.scaledMesh || det.mesh || det.keypoints || det.landmarks;
  if (!pts || !pts.length) return null;

  let minX = +Infinity, minY = +Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const x = Array.isArray(p) ? p[0] : (typeof p.x === 'number' ? p.x : p[0]);
    const y = Array.isArray(p) ? p[1] : (typeof p.y === 'number' ? p.y : p[1]);
    if (!isFinite(x) || !isFinite(y)) continue;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) return null;

  let w = maxX - minX, h = maxY - minY;
  if (w <= 0 || h <= 0) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const half = 4; // minimal half-size (px)
    minX = cx - half; maxX = cx + half; w = 2 * half;
    minY = cy - half; maxY = cy + half; h = 2 * half;
  }

  return {
    topLeft: [minX, minY],
    bottomRight: [maxX, maxY],
    width: w,
    height: h,
  };
};

// Optional: one-time debug printer for derived bbox
window.__debugBBoxPrinted = window.__debugBBoxPrinted ?? false;
if (typeof window.debugBBoxFromDet !== 'function') {
  window.debugBBoxFromDet = function(det){
    if (window.DEBUG_FACE && !window.__debugBBoxPrinted) {
      const bb = window.deriveBBoxFromMesh(det);
      console.log('[deriveBBoxFromMesh]', bb);
      window.__debugBBoxPrinted = true;
    }
  };
}

// === Public helpers (exposed on window) ===
window.getFaceMeshState = window.getFaceMeshState || function(){
  return {
    initialized: !!window.faceMeshModel,
    initInProgress: !!window.__facemeshInitInProgress,
    haveDetections: Array.isArray(window.faceDetections) && window.faceDetections.length > 0
  };
};

window.setFacemeshDebug = window.setFacemeshDebug || function(v){
  window.DEBUG_FM = !!v;
};

window.disposeFaceMesh = window.disposeFaceMesh || function(){
  try {
    window.__fmLoopRunning = false;
    if (window.faceMeshModel) {
      // No listeners were attached; just drop the reference
      if (typeof window.faceMeshModel.removeAllListeners === 'function') {
        window.faceMeshModel.removeAllListeners('predict');
      }
      window.faceMeshModel = null;
    }
    window.__facemeshInitInProgress = false;
  } catch(e) {
    // stripped warn
  }
};

window.getFaceMeshStats = window.getFaceMeshStats || function(){
  return { count: window.__fmPredictCount||0, last: window.__fmPredictLastTs||0 };
};

// Debug helpers
window.getFaceMeshInputInfo = function(){
  const src = getFacemeshInputSource();
  const type = (src && src.tagName) ? src.tagName : (src ? 'CANVAS' : 'NONE');
  return { usingSnapshot: !!(window.snapshotTaken && window.snapshot), type, w: src?.width || src?.videoWidth, h: src?.height || src?.videoHeight };
};

window.setFacemeshUseSnapshot = function(v){
  if (v) {
    if (window.capture && !window.snapshot) {
      try { window.snapshot = window.capture.get(); window.snapshotTaken = true; } catch (e) { /* force snapshot failed; silent */ }
    } else { window.snapshotTaken = true; }
  } else {
    window.snapshotTaken = false;
  }
};

window.setFacemeshFreeze = function(v){
  window.FREEZE_ON_SNAPSHOT = !!v;
};

// One-off facemesh prediction on the current input (snapshot or live)
if (typeof window.predictOnCurrentSource !== 'function') {
  window.predictOnCurrentSource = function(){
    try {
      if (!window.faceMeshModel) return;
      const src = (typeof getFacemeshInputSource === 'function') ? getFacemeshInputSource() : null;
      if (!src) return;
      window.faceMeshModel.predict(src, (err, results) => {
        if (err) { /* predict error; silent */ return; }
        window.faceDetections = Array.isArray(results) ? results : [];
        if (typeof window.redraw === 'function') window.redraw();
      });
    } catch (e) {
      // predictOnCurrentSource failed; silent
    }
  };
}