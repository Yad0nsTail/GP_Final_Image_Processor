let capture;
window.snapshot = null;
window.snapshotTaken = false;
let rSlider, gSlider, bSlider;
let hsvSlider, cbSlider;
let sSlider, vSlider, hRangeSlider;
let cbBwSlider, crMinSlider, crMaxSlider;
let pixelBlockSlider;


window.previousSliderValues = {};
let previousSliderValues = window.previousSliderValues;

// When true, downstream filters operate on a downsampled 160×120 buffer
// Process pipeline toggle: operate filters on a downsampled 160x120 buffer
window.processAt160 = true;

function setup() {
  const cs = window.getCanvasSize ? window.getCanvasSize() : { width: CELL_W * COLS + window.SPACING * (COLS - 1) + H_PADDING * 2, height: CELL_H * ROWS + window.SPACING * (ROWS - 1) };
  const cnv = createCanvas(cs.width, cs.height);
  if (typeof select === 'function') {
    const bodyEl = select('body');
    if (bodyEl) bodyEl.style('margin', '0');
  }
  // Webcam capture (hidden). Used as a live source unless a snapshot/image is set
  capture = createCapture(VIDEO);
  capture.size(640, 480);
  capture.hide();
  window.capture = capture;
  // Right-side UI panel for controls (sliders, toggles, buttons)
  const uiPanel = createDiv();
  uiPanel.style('display', 'flex');
  uiPanel.style('flex-direction', 'column');
  uiPanel.style('gap', '5px');
  uiPanel.position(width + 10, 10);
  textFont('Helvetica');

  // Drag & drop images
  const onDropped = (file) => {
    try {
      if (!file || file.type !== 'image') return;
      // Drop-in image becomes the current snapshot via setSnapshotFromImage()
      loadImage(file.data, (img) => {
        if (typeof window.setSnapshotFromImage === 'function') {
          window.setSnapshotFromImage(img);
        } else {
          window.snapshot = img; window.snapshotTaken = true; if (typeof redraw === 'function') redraw();
        }
      });
    } catch (e) {
      // ignore
    }
  };
  if (cnv && typeof cnv.drop === 'function') {
    cnv.drop(onDropped);
  }

  // Processing pipeline toggle (Task #2 interpretation)
  const procSection = window.makeSection(uiPanel, 'Processing');
  const chk160 = createCheckbox('Process at 160×120', window.processAt160);
  chk160.parent(procSection);
  chk160.changed(() => {
    window.processAt160 = chk160.checked();
    if (window.snapshot) { window.snapshotTaken = true; }
    if (typeof redraw === 'function') redraw();
  });

  // RGB slider section
  const rgbSection = window.makeSection(uiPanel, 'RGB Controls');

  // HSV slider section
  const hsvSection = window.makeSection(uiPanel, 'HSV Controls');

  // Pixelate controls (block size)
  const pixelateSection = window.makeSection(uiPanel, 'Pixelate Controls');

  pixelBlockSlider = window.makeBoundSlider(pixelateSection, 'Pixel Block Size', 2, 50, 5, 1, 'pixelBlock');
  // Keep global pixel block size in sync and trigger redraw on change
  (function(){
    const getVal = () => (pixelBlockSlider && typeof pixelBlockSlider.value === 'function') ? Number(pixelBlockSlider.value()) : 5;
    if (typeof setPixelBlockSize === 'function') setPixelBlockSize(getVal());
    const onAny = () => {
      const v = getVal();
      if (typeof setPixelBlockSize === 'function') setPixelBlockSize(v);
      if (typeof window.bumpSnapshotAndRedraw === 'function') window.bumpSnapshotAndRedraw();
    };
    if (pixelBlockSlider) {
      if (typeof pixelBlockSlider.input === 'function')  pixelBlockSlider.input(onAny);
      if (typeof pixelBlockSlider.changed === 'function') pixelBlockSlider.changed(onAny);
    }
  })();

  // YCbCr slider section
  const ycbcrSection = window.makeSection(uiPanel, 'YCbCr Controls');

  let snapBtn = createButton('Take Snapshot');
  snapBtn.parent(uiPanel);
  snapBtn.mousePressed(() => { window.takeSnapshot(); });

    // Load photo
  const loadInput = createFileInput((file) => {
    if (!file || file.type !== 'image') return;
    loadImage(file.data, (img) => {
      if (typeof window.setSnapshotFromImage === 'function') {
        window.setSnapshotFromImage(img);
      } else {
        window.snapshot = img; window.snapshotTaken = true; if (typeof redraw === 'function') redraw();
      }
    });
  }, false);
  loadInput.parent(uiPanel);
  if (loadInput.elt) {
    loadInput.elt.accept = 'image/*';
  }
  loadInput.hide();

  const loadBtn = createButton('Load Photo');
  loadBtn.parent(uiPanel);
  loadBtn.mousePressed(() => {
    if (loadInput && loadInput.elt && typeof loadInput.elt.click === 'function') {
      loadInput.elt.click();
    }
  });

  // Clear current snapshot; draw() will show the startup overlay until next capture
  window.resetSnapshot = function(){
    window.snapshotTaken = false;
    window.snapshot = null;
  };

  if (capture && capture.elt) {
    if (!window.__facemeshReadyHooked) {
      window.__facemeshReadyHooked = true;
      const ready = () => {
        // Initialize FaceMesh once the capture stream metadata is available
        if (typeof window.initFaceMesh === 'function') {
          window.initFaceMesh(capture);
        } else {
          // initFaceMesh not available; skip silently
          return;
        }
      };
      if (capture.elt.readyState >= 2) {
        ready();
      } else {
        capture.elt.addEventListener('loadedmetadata', ready, { once: true });
      }
    }
  }

  const faceFilterSection = window.makeSection(uiPanel, 'Face Filters');
  faceFilterSection.style('display', 'flex');
  faceFilterSection.style('flex-wrap', 'wrap');
  faceFilterSection.style('gap', '6px');
  faceFilterSection.style('align-items', 'center');

  // UI: quick-select buttons to set the active face filter (1–4)
  const filters = [
    { label: 'Grayscale + Bright (1)', key: '1' },
    { label: 'Blur (2)', key: '2' },
    { label: 'HSV (3)', key: '3' },
    { label: 'Pixelate (4)', key: '4' },
  ];
  if (typeof window.makeButtons === 'function') {
    window.makeButtons(faceFilterSection, filters, (item) => {
      if (typeof setActiveFaceFilter === 'function') setActiveFaceFilter(item.key);
      if (typeof window.bumpSnapshotAndRedraw === 'function') window.bumpSnapshotAndRedraw();
    }, { style: { padding: '6px 10px', margin: '2px 6px 2px 0', fontFamily: 'Helvetica', cursor: 'pointer' } });
  } else {
    // Fallback buttons
    filters.forEach(f => {
      const btn = createButton(f.label);
      btn.parent(faceFilterSection);
      btn.mousePressed(() => {
        if (typeof setActiveFaceFilter === 'function') setActiveFaceFilter(f.key);
        if (typeof window.bumpSnapshotAndRedraw === 'function') window.bumpSnapshotAndRedraw();
      });
      btn.style('margin', '2px 6px 2px 0');
      btn.style('padding', '6px 10px');
      btn.style('font-family', 'Helvetica');
      btn.style('cursor', 'pointer');
    });
  }

  // Users can compose a custom pipeline in the top-right cell using these toggles
  window.stackedToggles = window.stackedToggles || {
    rChan: false,
    gChan: false,
    bChan: false,
    hsv: false,
    ycbcr: false,
    f1: false,
    f2: false,
    f3: false,
    f4: false,
  };
  const stackedSec = window.makeSection(uiPanel, 'Stacked Cell Toggles');
  const makeChk = (label, key) => {
    const c = createCheckbox(label, !!window.stackedToggles[key]);
    c.parent(stackedSec);
    c.changed(() => {
      window.stackedToggles[key] = c.checked();
      if (typeof window.bumpSnapshotAndRedraw === 'function') window.bumpSnapshotAndRedraw();
    });
    c.style('margin-bottom', '2px');
    return c;
  };
  makeChk('R Channel', 'rChan');
  makeChk('G Channel', 'gChan');
  makeChk('B Channel', 'bChan');
  makeChk('HSV (channel)', 'hsv');
  makeChk('YCbCr (channel)', 'ycbcr');
  makeChk('Face: Grayscale+Bright (1)', 'f1');
  makeChk('Face: Blur (2)', 'f2');
  makeChk('Face: HSV (3)', 'f3');
  makeChk('Face: Pixelate (4)', 'f4');

  rSlider = window.makeBoundSlider(rgbSection, 'Red Threshold', 0, 255, 128, null, 'r');
  window.rSlider = rSlider;
  gSlider = window.makeBoundSlider(rgbSection, 'Green Threshold', 0, 255, 128, null, 'g');
  window.gSlider = gSlider;
  bSlider = window.makeBoundSlider(rgbSection, 'Blue Threshold', 0, 255, 128, null, 'b');
  window.bSlider = bSlider;

  hsvSlider   = window.makeBoundSlider(hsvSection, 'HSV Hue Threshold', 0, 360, 0,   1, 'hsv');
  window.hsvSlider = hsvSlider;
  hRangeSlider= window.makeBoundSlider(hsvSection, 'HSV Hue Range',     0, 180, 10,  1, 'hRange');
  window.hRangeSlider = hRangeSlider;
  sSlider     = window.makeBoundSlider(hsvSection, 'HSV Saturation Threshold', 0, 255, 128, 1, 's');
  window.sSlider = sSlider;
  vSlider     = window.makeBoundSlider(hsvSection, 'HSV Value Threshold',      0, 255, 128, 1, 'v');
  window.vSlider = vSlider;

  cbSlider   = window.makeBoundSlider(ycbcrSection, 'YCbCr Cb Threshold', 0, 255, 128, 1, 'cb');
  cbSlider.attribute('title', 'YCbCr: target Cb');
  window.cbSlider = cbSlider;

  cbBwSlider = window.makeBoundSlider(ycbcrSection, 'Cb Bandwidth (±)',    1,  50,  10, 1, 'cbBW');
  cbBwSlider.attribute('title', 'YCbCr: Cb bandwidth (±)');
  window.cbBwSlider = cbBwSlider;

  crMinSlider= window.makeBoundSlider(ycbcrSection, 'Cr Minimum',          0, 255, 135, 1, 'crMin');
  crMinSlider.attribute('title', 'YCbCr: Cr minimum');
  window.crMinSlider = crMinSlider;

  crMaxSlider= window.makeBoundSlider(ycbcrSection, 'Cr Maximum',          0, 255, 180, 1, 'crMax');
  crMaxSlider.attribute('title', 'YCbCr: Cr maximum');
  window.crMaxSlider = crMaxSlider;

  noLoop();
}

function draw() {
  if (!window.snapshotTaken) { window.drawStartupOverlay(); return; }
  if (!sSlider || !vSlider || !hsvSlider || !hRangeSlider) { return; }
  // Frame rendering begins – build grid tile positions and render each cell
  background(220);
  textAlign(LEFT, BASELINE);

  const t00 = window.tileAt(0, 0), t10 = window.tileAt(1, 0), t20 = window.tileAt(2, 0);
  const t03 = window.tileAt(0, 3), t13 = window.tileAt(1, 3), t23 = window.tileAt(2, 3);
  const t14 = window.tileAt(1, 4), t24 = window.tileAt(2, 4);
  const t04 = window.tileAt(0, 4);

  textSize(12);
  fill(0);

  const src = window.srcImg();

  // Base image for processing: either 640×480 or 160×120 depending on the toggle
  const baseProc = window.getProcessedBase(src.get());

  // Top row: Original + Gray/Bright
  window.drawTile(src, t00.x, t00.y, "Original");
  let grayImg = applyGrayscaleBright(baseProc);
  window.drawTile(grayImg, t10.x, t10.y, "Gray + Bright");

  // RGB: channel split and per-channel thresholds (Task 6–7)
  window.renderRGBSet(baseProc, 1);

  // Top-right: user-composed pipeline (global channels + optional face filters)
  renderStackedFaceFiltersCell(t20.x, t20.y);

  // Colour-space conversions (HSV, YCbCr) and their threshold counterparts
  window.drawTile(src, t03.x, t03.y, "Webcam image (repeat)");
  let hsvImg = convertToHSVImage(baseProc);
  window.drawTile(hsvImg, t13.x, t13.y, "HSV Colour Space");
  let ycbcrImg = convertToYCbCrImage(baseProc);
  window.drawTile(ycbcrImg, t23.x, t23.y, "YCbCr (Cb,Y,Cr → R,G,B)");

  // Read current HSV threshold params from sliders and produce a mask image
  const { minHue, maxHue, sNorm, vNorm } = window.computeHSVParams();
  let hsvThreshImg = thresholdHSVHue(
    baseProc,
    minHue,
    maxHue,
    sNorm,
    vNorm
  );
  window.drawTile(hsvThreshImg, t14.x, t14.y, "HSV Threshold");

  // Read current YCbCr params and produce the Cb-based mask (with Cr gating)
  const { cbTarget, cbBW, crMin, crMax } = window.computeYCbCrParams();
  let ycbcrThreshImg = thresholdYCbCrCb(baseProc, cbTarget, { cbBW, crMin, crMax });
  window.drawTile(ycbcrThreshImg, t24.x, t24.y, "YCbCr Threshold");

  // Bottom-left: single face filter preview cell (uses active key 1–4)
  renderFaceFilterCell(t04.x, t04.y);
}

// Stacked face-filters cell
// Applies optional global stages (R/G/B, HSV, YCbCr) then optional face filters (1–4)
function renderStackedFaceFiltersCell(xCell, yCell) {
  // Work on a copy; respect the 160×120 pipeline when enabled
  const src = window.srcImg();
  if (!src) return;
  let frame = window.getProcessedBase(src.get());

  // Scale bbox: detector → frame space
  // (FaceMesh coordinates come from the detector input, typically 640×480)
  const _scaleBBoxTo = (box, detW, detH, tgtW, tgtH) => {
    if (!box || !box.topLeft || !box.bottomRight || !detW || !detH || !tgtW || !tgtH) return null;
    const tl = Array.isArray(box.topLeft[0]) ? box.topLeft[0] : box.topLeft;
    const br = Array.isArray(box.bottomRight[0]) ? box.bottomRight[0] : box.bottomRight;
    if (!tl || !br) return null;
    const sx = tgtW / detW;
    const sy = tgtH / detH;
    return {
      topLeft:     [[ tl[0] * sx, tl[1] * sy ]],
      bottomRight: [[ br[0] * sx, br[1] * sy ]]
    };
  };

  const toggles = window.stackedToggles || {};

  // Global stages (order fixed); each step runs only if its toggle is ON
  if (toggles.rChan && typeof window.extractRChannel === 'function') {
    const outR = window.extractRChannel(frame);
    if (outR) frame = outR;
  }
  if (toggles.gChan && typeof window.extractGChannel === 'function') {
    const outG = window.extractGChannel(frame);
    if (outG) frame = outG;
  }
  if (toggles.bChan && typeof window.extractBChannel === 'function') {
    const outB = window.extractBChannel(frame);
    if (outB) frame = outB;
  }
  if (toggles.hsv && typeof window.convertToHSVImage === 'function') {
    const outHSV = window.convertToHSVImage(frame);
    if (outHSV) frame = outHSV;
  }
  if (toggles.ycbcr && typeof window.convertToYCbCrImage === 'function') {
    const outYCbCr = window.convertToYCbCrImage(frame);
    if (outYCbCr) frame = outYCbCr;
  }

  // Face-dependent stages – use first detection; skip if bbox missing
  const det0 = (window.faceDetections && window.faceDetections[0]) || null;
  let box = det0 && det0.boundingBox ? det0.boundingBox : null;
  if (box && typeof applyFaceFilter === 'function') {
    // Scale bbox from detector space → current frame space (e.g., 160×120 when processAt160)
    const info = (typeof window.getFaceMeshInputInfo === 'function') ? window.getFaceMeshInputInfo() : null;
    const detW = (info && info.w) ? info.w : frame.width;
    const detH = (info && info.h) ? info.h : frame.height;
    const scaledBox = _scaleBBoxTo(box, detW, detH, frame.width, frame.height) || box;

    const faceKeys = [];
    if (toggles.f1) faceKeys.push('1');
    if (toggles.f2) faceKeys.push('2');
    if (toggles.f3) faceKeys.push('3');
    if (toggles.f4) faceKeys.push('4');
    for (let i = 0; i < faceKeys.length; i++) {
      const k = faceKeys[i];
      if (k === '4' && typeof window.pixelateImage === 'function') {
         // Special-case: keep colour and mosaic only this region
        const tl = Array.isArray(scaledBox.topLeft[0]) ? scaledBox.topLeft[0] : scaledBox.topLeft;
        const br = Array.isArray(scaledBox.bottomRight[0]) ? scaledBox.bottomRight[0] : scaledBox.bottomRight;
        const x0 = Math.max(0, Math.floor(Math.min(tl[0], br[0])));
        const y0 = Math.max(0, Math.floor(Math.min(tl[1], br[1])));
        const x1 = Math.min(frame.width,  Math.ceil(Math.max(tl[0], br[0])));
        const y1 = Math.min(frame.height, Math.ceil(Math.max(tl[1], br[1])));
        const rw = Math.max(1, x1 - x0);
        const rh = Math.max(1, y1 - y0);
        const roi = frame.get(x0, y0, rw, rh);
        const bs = (typeof window.getPixelBlockSize === 'function') ? window.getPixelBlockSize() : 5;
        let px = window.pixelateImage(roi, bs);
        if (!px) px = roi; // in-place fallback
        if (px !== roi) px.resize(rw, rh);
        frame.copy(px, 0, 0, rw, rh, x0, y0, rw, rh);
      } else {
        // 1/2/3 keep existing behavior
        const out = applyFaceFilter(frame, scaledBox, k);
        if (out) frame = out;
      }
    }
  }

  // Final composed image for the stacked cell
  window.drawTile(frame, xCell, yCell, 'Stacked (toggles)');
}

function keyPressed() {
  // Keyboard shortcuts: 1–4 switch face filter, 's' takes a snapshot
  if (['1', '2', '3', '4'].includes(key)) {
    if (typeof setActiveFaceFilter === 'function') setActiveFaceFilter(key);
    if (typeof window.bumpSnapshotAndRedraw === 'function') window.bumpSnapshotAndRedraw();
  } else if (key === 's' || key === 'S') {
    window.takeSnapshot();
  }
}
// -------------------------------------------------------------------------
// Project Overview and Commentary
// -------------------------------------------------------------------------
// This project implements an interactive p5.js-based image processing tool,
// featuring a webcam canvas, drag-and-drop image loader, snapshot functionality,
// and an integrated UI panel for real-time control of various filters and effects.
// Users can process frames either at full resolution or with an optional 160×120
// downsampling pipeline for efficiency.
//
// The UI allows for manipulation of RGB, HSV, and YCbCr thresholds, pixelation
// (block size), blur, grayscale/brightness, and supports stacking of multiple
// filters in a customizable pipeline. FaceMesh integration enables face detection,
// allowing region-specific effects (e.g., grayscale, blur, HSV, pixelate) to be
// applied to detected faces. The grid layout presents original and processed images
// side-by-side for clear comparison.
//
// Implemented tasks include:
//  - RGB channel extraction and per-channel thresholding (Task 6–7)
//  - HSV and YCbCr color space conversion and thresholding (Task 10)
//  - Pixelate and blur effects, grayscale/brightness adjustment
//  - Modular, stacked pipeline with toggles for custom effect composition
//  - FaceMesh-based region filters for face-specific manipulation
//  - Snapshot, image loading, and drag-and-drop for user images
//
// Comparison: RGB thresholds vs HSV/YCbCr thresholds
//  - RGB thresholding is simple and fast, but less robust to lighting changes and
//    color variations—especially for detecting skin or similar hues.
//  - HSV thresholding separates color (hue) from brightness and saturation, making
//    it more effective for color-based segmentation (e.g. isolating certain hues).
//    YCbCr is commonly used for skin detection, as chroma channels (Cb, Cr) cluster
//    skin tones more tightly than in RGB. In practice, HSV/YCbCr thresholds provide
//    more consistent segmentation for faces and objects under varying lighting,
//    while RGB is more prone to false positives/negatives.
//
// Problem-solving, limitations, and extensions:
//  - FaceMesh integration required careful handling of asynchronous webcam streams
//    and coordinate mapping between detector and canvas.
//  - Limitation: Color thresholding is still sensitive to extreme lighting, and
//    FaceMesh may miss detections in poor conditions.
//  - Alternatives: Could use more advanced segmentation (e.g., semantic masks),
//    or adaptive thresholding per region.
//  - Extension ideas: Add real-time mask drawing, custom filter authoring, or
//    support for multiple faces and tracking over time.
//  - The modular pipeline and UI design enable further customization and
//    experimentation with new effects and processing orders.
//
// -------------------------------------------------------------------------