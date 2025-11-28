// ------------------------------------------------------------
// GP Final – sliderCaps.js
// - Utility helpers to enforce min/max caps on p5 sliders
// - Used to clamp slider values and retrieve cap settings
// ------------------------------------------------------------

// Attach min/max caps to a slider element
// slider: p5.Element
// minCap: number|null
// maxCap: number|null
window.setSliderCap = function(slider, minCap = null, maxCap = null) {
  if (!slider) return;
  slider._cap = {
    min: (minCap === null || minCap === undefined) ? null : Number(minCap),
    max: (maxCap === null || maxCap === undefined) ? null : Number(maxCap),
  };
};

// Get current caps from a slider
// returns: {min:number|null, max:number|null}
window.getSliderCap = function(slider) {
  return slider && slider._cap ? slider._cap : { min: null, max: null };
};

// Clamp a numeric value according to a slider's caps
// If invalid, falls back to slider's current value
window.clampToCap = function(slider, value) {
  const cap = window.getSliderCap(slider);
  let v = Number(value);
  if (!Number.isFinite(v)) return slider ? slider.value() : value;
  if (cap.min !== null && v < cap.min) v = cap.min;
  if (cap.max !== null && v > cap.max) v = cap.max;
  return v;
};