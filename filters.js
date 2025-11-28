// ------------------------------------------------------------
// GP Final – filters.js
// - Core image ops: RGB split, thresholds, HSV/YCbCr, grayscale+bright, pixelate
// - Helpers: RGB↔HSV, defaults, channel wrappers, threshold param readers
// - All comments use //; no debug logs
// ------------------------------------------------------------

// Split into RGB channels
function splitRGBChannels(img) {
  let r = createImage(img.width, img.height);
  let g = createImage(img.width, img.height);
  let b = createImage(img.width, img.height);

  img.loadPixels();
  r.loadPixels();
  g.loadPixels();
  b.loadPixels();

  for (let i = 0; i < img.pixels.length; i += 4) {
    r.pixels[i] = img.pixels[i];
    r.pixels[i + 1] = 0;
    r.pixels[i + 2] = 0;
    r.pixels[i + 3] = 255;

    g.pixels[i] = 0;
    g.pixels[i + 1] = img.pixels[i + 1];
    g.pixels[i + 2] = 0;
    g.pixels[i + 3] = 255;

    b.pixels[i] = 0;
    b.pixels[i + 1] = 0;
    b.pixels[i + 2] = img.pixels[i + 2];
    b.pixels[i + 3] = 255;
  }

  r.updatePixels();
  g.updatePixels();
  b.updatePixels();

  return { r, g, b };
}

// --- Single-channel helpers (wrappers) ---
function extractRChannel(img) {
  return splitRGBChannels(img).r;
}
function extractGChannel(img) {
  return splitRGBChannels(img).g;
}
function extractBChannel(img) {
  return splitRGBChannels(img).b;
}

// Threshold RGB image by channel index (0=R, 1=G, 2=B)
// Designed to be used with live slider inputs
function thresholdImage(img, channelIndex, threshold) {
  let out = createImage(img.width, img.height);
  img.loadPixels();
  out.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    let value = img.pixels[i + channelIndex];
    let result = value > threshold ? 255 : 0;
    // Write grayscale mask for clarity in marking
    out.pixels[i] = out.pixels[i + 1] = out.pixels[i + 2] = result;
    out.pixels[i + 3] = 255;
  }
  out.updatePixels();
  return out;
}

// Convert to full-color YCbCr image (Y, Cb, Cr → R, G, B for visualization)
function convertToYCbCrImage(img) {
  let out = createImage(img.width, img.height);
  img.loadPixels();
  out.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    let r = img.pixels[i];
    let g = img.pixels[i + 1];
    let b = img.pixels[i + 2];
    let y  =  0.299 * r + 0.587 * g + 0.114 * b;
    let cb = -0.169 * r - 0.331 * g + 0.5 * b + 128;
    let cr =  0.5 * r - 0.419 * g - 0.081 * b + 128;
    // Clamp for safe visualization
    y = constrain(y, 0, 255);
    cb = constrain(cb, 0, 255);
    cr = constrain(cr, 0, 255);
    // Visualize as pseudo-RGB: Cb in R, Y in G, Cr in B
    out.pixels[i]     = cb;
    out.pixels[i + 1] = y;
    out.pixels[i + 2] = cr;
    out.pixels[i + 3] = 255;
  }
  out.updatePixels();
  return out;
}

// Threshold HSV image using fixed thresholds in accordance with the paper
function thresholdHSVHue(img, hueMinDeg = 0, hueMaxDeg = 50, minS = 0.4, minV = 0.35) {
  const result = createImage(img.width, img.height);
  result.loadPixels();
  img.loadPixels();

  // Normalize hue bounds once to [0,360)
  const normMin = ((hueMinDeg % 360) + 360) % 360;
  const normMax = ((hueMaxDeg % 360) + 360) % 360;

  for (let i = 0; i < img.pixels.length; i += 4) {
    const r = img.pixels[i];
    const g = img.pixels[i + 1];
    const b = img.pixels[i + 2];

    let [h, s, v] = rgbToHsv(r, g, b);
    const hDeg = h * 360; // keep as float for comparison

    let isInHueRange;
    if (normMin <= normMax) {
      isInHueRange = hDeg >= normMin && hDeg <= normMax;
    } else {
      // wrap-around range e.g., 350–10
      isInHueRange = hDeg >= normMin || hDeg <= normMax;
    }

    const isAboveS = s > minS;
    const isAboveV = v > minV;
    const value = (isInHueRange && isAboveS && isAboveV) ? 255 : 0;

    // Write grayscale mask
    result.pixels[i] = result.pixels[i + 1] = result.pixels[i + 2] = value;
    result.pixels[i + 3] = 255;
  }

  result.updatePixels();
  return result;
}

// Threshold YCbCr using Cb and Cr components
function thresholdYCbCrCb(img, cbTarget, opts) {
  const { cbBW = 10, crMin = 135, crMax = 180 } = opts || {};
  let out = createImage(img.width, img.height);
  img.loadPixels();
  out.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    let r = img.pixels[i];
    let g = img.pixels[i + 1];
    let b = img.pixels[i + 2];

    let cb = -0.169 * r - 0.331 * g + 0.5 * b + 128;
    let cr =  0.5 * r - 0.419 * g - 0.081 * b + 128;

    const pass = (Math.abs(cb - cbTarget) < cbBW) && (cr > crMin && cr < crMax);
    let value = pass ? 255 : 0;

    out.pixels[i] = out.pixels[i + 1] = out.pixels[i + 2] = value;
    out.pixels[i + 3] = 255;
  }
  out.updatePixels();
  return out;
}
// Apply grayscale + brightness adjustment
function applyGrayscaleBright(src) {
  // Work on a copy to avoid mutating the source
  let img = src.get();
  img.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    let r = img.pixels[i];
    let g = img.pixels[i + 1];
    let b = img.pixels[i + 2];
    let gray = (r + g + b) / 3;
    let bright = gray * 1.2; // +20%
    let clamped = constrain(bright, 0, 255);
    img.pixels[i] = img.pixels[i + 1] = img.pixels[i + 2] = clamped;
  }
  img.updatePixels();
  return img;
}

// Convert to HSV visualization: show hue, saturation, and value as actual
function convertToHSVImage(img) {
  let out = createImage(img.width, img.height);
  img.loadPixels();
  out.loadPixels();
  for (let i = 0; i < img.pixels.length; i += 4) {
    let r = img.pixels[i];
    let g = img.pixels[i + 1];
    let b = img.pixels[i + 2];
    let hsv = rgbToHsv(r, g, b);
    // For hue visualization, use full saturation and value
    let rgb = hsvToRgb(hsv[0], 1, 1); // show full saturation and value for better hue visualization
    out.pixels[i] = rgb[0];
    out.pixels[i + 1] = rgb[1];
    out.pixels[i + 2] = rgb[2];
    out.pixels[i + 3] = 255;
  }
  out.updatePixels();
  return out;
}

function pixelateImage(img, blockSize = 5, drawGrid = false) {
  // Default to global getter if not provided, clamp to 1..50
  blockSize = (blockSize == null) ? (window.getPixelBlockSize ? window.getPixelBlockSize() : 5) : blockSize;
  blockSize = Math.max(1, Math.min(50, Math.floor(blockSize) || 1));
  const w = img.width, h = img.height;

  const out = createImage(w, h);
  img.loadPixels();
  out.loadPixels();

  const src = img.pixels;
  const dst = out.pixels;

  for (let y = 0; y < h; y += blockSize) {
    for (let x = 0; x < w; x += blockSize) {
      const yEnd = Math.min(y + blockSize, h);
      const xEnd = Math.min(x + blockSize, w);

      // Compute average grayscale for the block
      let sum = 0, count = 0;
      for (let yy = y; yy < yEnd; yy++) {
        const row = yy * w * 4;
        for (let xx = x; xx < xEnd; xx++) {
          const idx = row + xx * 4;
          const r = src[idx], g = src[idx + 1], b = src[idx + 2];
          sum += 0.299 * r + 0.587 * g + 0.114 * b;
          count++;
        }
      }
      const avgClamped = Math.round(constrain(sum / count, 0, 255));

      // Fill the block with the average gray
      for (let yy = y; yy < yEnd; yy++) {
        const row = yy * w * 4;
        for (let xx = x; xx < xEnd; xx++) {
          const idx = row + xx * 4;
          dst[idx] = dst[idx + 1] = dst[idx + 2] = avgClamped;
          dst[idx + 3] = 255;
        }
      }

      // Optional: draw block grid lines for debugging
      if (drawGrid) {
        for (let xx = x; xx < xEnd; xx++) {
          const topIdx = y * w * 4 + xx * 4;
          const bottomIdx = (yEnd - 1) * w * 4 + xx * 4;
          dst[topIdx] = dst[topIdx + 1] = dst[topIdx + 2] = 0;
          dst[bottomIdx] = dst[bottomIdx + 1] = dst[bottomIdx + 2] = 0;
        }
        for (let yy = y; yy < yEnd; yy++) {
          const leftIdx = yy * w * 4 + x * 4;
          const rightIdx = yy * w * 4 + (xEnd - 1) * 4;
          dst[leftIdx] = dst[leftIdx + 1] = dst[leftIdx + 2] = 0;
          dst[rightIdx] = dst[rightIdx + 1] = dst[rightIdx + 2] = 0;
        }
      }
    }
  }

  out.updatePixels();
  return out;
}

// Helper function to convert RGB to HSV
function rgbToHsv(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  let max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h, s, v = max;
  let d = max - min;
  s = max === 0 ? 0 : d / max;
  if (max === min) {
    h = 0;
  } else {
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [h, s, v];
}

// Helper function to convert HSV back to RGB
function hsvToRgb(h, s, v) {
  let r, g, b;
  let i = Math.floor(h * 6);
  let f = h * 6 - i;
  let p = v * (1 - s);
  let q = v * (1 - f * s);
  let t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    case 5: r = v; g = p; b = q; break;
  }
  return [r * 255, g * 255, b * 255];
}

// Default thresholds for sliders/params
const defaultThresholds = {
  rgb: { r: 128, g: 128, b: 128 },
  hsv: { h: 25, range: 13, s: 0.4, v: 0.35 },
  ycbcr: { cb: 128 }
};


window.splitRGBChannels = splitRGBChannels;
window.thresholdImage = thresholdImage;
window.convertToYCbCrImage = convertToYCbCrImage;
window.thresholdHSVHue = thresholdHSVHue;
window.thresholdYCbCrCb = thresholdYCbCrCb;
window.applyGrayscaleBright = applyGrayscaleBright;
window.convertToHSVImage = convertToHSVImage;
window.pixelateImage = pixelateImage;
window.rgbToHsv = rgbToHsv;
window.hsvToRgb = hsvToRgb;
window.defaultThresholds = defaultThresholds;

window.extractRChannel = extractRChannel;
window.extractGChannel = extractGChannel;
window.extractBChannel = extractBChannel;

// ---- Threshold param helpers (shared) ----
if (typeof window.computeHSVParams !== 'function') {
  window.computeHSVParams = function(){
    // Fallbacks from defaults if sliders are missing
    const def = (window.defaultThresholds && window.defaultThresholds.hsv) || { h: 25, range: 13, s: 0.4, v: 0.35 };
    const hueCenter = window.hsvSlider ? Number(window.hsvSlider.value()) : def.h;
    const hueRange  = window.hRangeSlider ? Number(window.hRangeSlider.value()) : def.range;
    const minHue = (hueCenter - hueRange + 360) % 360;
    const maxHue = (hueCenter + hueRange) % 360;
    const sNorm  = window.sSlider ? (Number(window.sSlider.value()) / 255.0) : def.s;
    const vNorm  = window.vSlider ? (Number(window.vSlider.value()) / 255.0) : def.v;
    return { minHue, maxHue, sNorm, vNorm };
  };
}

if (typeof window.computeYCbCrParams !== 'function') {
  window.computeYCbCrParams = function(){
    const cbTarget = window.cbSlider ? Number(window.cbSlider.value()) : ((window.defaultThresholds && window.defaultThresholds.ycbcr && window.defaultThresholds.ycbcr.cb) || 128);
    const cbBW     = window.cbBwSlider ? Number(window.cbBwSlider.value()) : 10;
    let crMin      = window.crMinSlider ? Number(window.crMinSlider.value()) : 135;
    let crMax      = window.crMaxSlider ? Number(window.crMaxSlider.value()) : 180;
    if (crMin > crMax) { const t = crMin; crMin = crMax; crMax = t; }
    return { cbTarget, cbBW, crMin, crMax };
  };
}
