// ------------------------------------------------------------
// GP Final – layout.js
// - Defines grid/tile geometry and canvas size
// - Shared helpers: startup overlay, 160×120 processing base
// - Shared renderers: drawTile, renderFaceOverlay, renderRGBSet
// - Exposes CELL_W/H, COLS/ROWS, etc. as window getters
// ------------------------------------------------------------
// Layout config (global)
window.layoutConfig = {
  CELL_W: 160,
  CELL_H: 120,
  COLS: 3,
  ROWS: 6,
  H_PADDING: 10,
  SPACING: 15,
};

// Cell coordinate
window.gridPos = function(col, row) {
  const { CELL_W, CELL_H, H_PADDING, SPACING } = window.layoutConfig;
  return {
    x: H_PADDING + col * (CELL_W + SPACING),
    y: row * (CELL_H + SPACING),
  };
};

// Tile helper
window.tileAt = function(col, row) {
  return window.gridPos(col, row);
};

// Canvas size helper
window.getCanvasSize = function() {
  const { CELL_W, CELL_H, COLS, ROWS, H_PADDING, SPACING } = window.layoutConfig;
  return {
    width: H_PADDING * 2 + COLS * CELL_W + (COLS - 1) * SPACING,
    height: ROWS * CELL_H + (ROWS - 1) * SPACING,
  };
};

// Shared overlay & base
if (typeof window.drawStartupOverlay !== 'function') {
  window.drawStartupOverlay = function() {
    background(0);
    fill(255);
    textSize(16);
    textAlign(CENTER, CENTER);
    text("Press 'Take Snapshot' to start", width / 2, height / 2);
  };
}

if (typeof window.getProcessedBase !== 'function') {
  // If processAt160=true, return a 160×120 clone; otherwise return original
  window.getProcessedBase = function(baseFull) {
    if (!baseFull) return baseFull;
    if (window.processAt160) {
      const sized = baseFull.get();
      sized.resize(window.layoutConfig.CELL_W, window.layoutConfig.CELL_H);
      return sized;
    }
    return baseFull;
  };
}

// Draw a tile image + label text under it
// img: p5.Image, x: number, y: number, label: string
window.drawTile = function(img, x, y, label) {
  const { CELL_W, CELL_H, SPACING } = window.layoutConfig;
  if (img && typeof img !== 'function') {
    try { image(img, x, y, CELL_W, CELL_H); } catch(_) { /* skip if not drawable */ }
  }
  fill(0);
  text(label, x + 3, y + CELL_H + SPACING - 5);
};

// ---- Shared face overlay renderer ----
if (typeof window.renderFaceOverlay !== 'function') {
  // Face overlay in a CELL at (xCell,yCell); scales points from frame→CELL
  // frame: p5.Image, det: detection, xCell: number, yCell: number
  // showLandmarks: boolean, boxOpt: {topLeft:[[x,y]], bottomRight:[[x,y]]} | null
  window.renderFaceOverlay = function(frame, det, xCell, yCell, showLandmarks, boxOpt) {
    const { CELL_W, CELL_H } = window.layoutConfig;
    if (!det || !frame) return;
    const pts = det.scaledMesh || det.mesh || [];

    // BBox: only use provided boxOpt; do not auto-derive
    let bb = boxOpt;

    const scaleX = CELL_W / frame.width;
    const scaleY = CELL_H / frame.height;

    if (showLandmarks && pts.length) {
      push();
      translate(xCell, yCell);
      scale(scaleX, scaleY);
      stroke(0, 255, 0);
      strokeWeight(2 / Math.max(scaleX, scaleY));
      noFill();
      for (let i = 0; i < pts.length; i++) {
        const x = pts[i][0], y = pts[i][1];
        point(x, y);
      }
      // Optional bbox
      if (bb && bb.topLeft && bb.bottomRight) {
        const x = bb.topLeft[0][0];
        const y = bb.topLeft[0][1];
        const w = (bb.bottomRight[0][0] - bb.topLeft[0][0]);
        const h = (bb.bottomRight[0][1] - bb.topLeft[0][1]);
        stroke(255, 0, 0);
        noFill();
        rect(x, y, w, h);
      }
      pop();
    }
  };
}

// RGB channels + thresholds (two rows starting at startRow)
window.renderRGBSet = function(baseProc, startRow) {
  const rpos = window.tileAt(0, startRow);
  const gpos = window.tileAt(1, startRow);
  const bpos = window.tileAt(2, startRow);
  const rTpos = window.tileAt(0, startRow + 1);
  const gTpos = window.tileAt(1, startRow + 1);
  const bTpos = window.tileAt(2, startRow + 1);

  // Split into channel images (p5.Image)
  const channels = window.splitRGBChannels(baseProc);
  window.drawTile(channels.r, rpos.x, rpos.y, "Red Channel");
  window.drawTile(channels.g, gpos.x, gpos.y, "Green Channel");
  window.drawTile(channels.b, bpos.x, bpos.y, "Blue Channel");

  // Threshold images (p5.Image)
  const rThresh = window.rSlider ? window.rSlider.value() : 128;
  const gThresh = window.gSlider ? window.gSlider.value() : 128;
  const bThresh = window.bSlider ? window.bSlider.value() : 128;
  const rImg = window.thresholdImage(baseProc, 0, rThresh);
  const gImg = window.thresholdImage(baseProc, 1, gThresh);
  const bImg = window.thresholdImage(baseProc, 2, bThresh);
  window.drawTile(rImg, rTpos.x, rTpos.y, "Red Threshold");
  window.drawTile(gImg, gTpos.x, gTpos.y, "Green Threshold");
  window.drawTile(bImg, bTpos.x, bTpos.y, "Blue Threshold");
};

// Expose config keys as window getters/setters
['CELL_W', 'CELL_H', 'COLS', 'ROWS', 'H_PADDING', 'SPACING'].forEach(key => {
  Object.defineProperty(window, key, {
    get() {
      return window.layoutConfig[key];
    },
    set(value) {
      window.layoutConfig[key] = value;
    },
    configurable: true,
    enumerable: true,
  });
});