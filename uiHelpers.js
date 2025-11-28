// ------------------------------------------------------------
// GP Final – uiHelpers.js
// - UI helpers for labeled sliders, sections, buttons, snapshot utilities
// - Uses only // comments (marker-friendly), no debug logs
// ------------------------------------------------------------
// Label | Slider | Number input (two-way sync) + per-slider caps (+ options)
window.addLabeledSliderTo = function(section, label, slider, capMin = null, capMax = null, opts = {}) {
  // opts: { unit: string, tooltip: string, showNumber: boolean=true, widths:{label:number, slider:number, number:number}, onChange: (value)=>void }
  const widths = Object.assign({ label: 180, slider: 220, number: 70 }, opts.widths || {});
  const showNumber = opts.showNumber !== false;

  const container = createDiv();
  container.parent(section);
  container.style('display', 'grid');
  container.style('grid-template-columns', `${widths.label}px ${widths.slider}px ${showNumber ? widths.number + 'px' : '0px'}`);
  container.style('align-items', 'center');
  container.style('column-gap', '10px');

  const lbl = createDiv(label);
  lbl.parent(container);
  lbl.style('min-width', widths.label + 'px');
  lbl.style('text-align', 'left');
  if (opts.tooltip) lbl.attribute('title', String(opts.tooltip));

  slider.parent(container);
  slider.style('width', widths.slider + 'px');
  slider.style('margin', '4px 0');

  let num = null; // Number input (optional)
  if (showNumber) {
    num = createInput(String(slider.value()), 'number');
    num.parent(container);
    num.style('width', widths.number + 'px');
    num.style('font-family', 'Helvetica');
    if (opts.tooltip) num.attribute('title', String(opts.tooltip));
  }

  // Initial cap storage
  if (capMin !== null || capMax !== null) {
    window.setSliderCap(slider, capMin, capMax);
  }

  // Apply min/max/step from slider properties → use caps if narrower
  const sMin = slider.elt && slider.elt.min != null ? Number(slider.elt.min) : null;
  const sMax = slider.elt && slider.elt.max != null ? Number(slider.elt.max) : null;
  const sStep = slider.elt && slider.elt.step != null ? slider.elt.step : null;

  const cap = window.getSliderCap(slider);
  const effMin = (cap.min !== null) ? cap.min : sMin;
  const effMax = (cap.max !== null) ? cap.max : sMax;

  if (showNumber && num) {
    if (effMin !== null) num.attribute('min', effMin);
    if (effMax !== null) num.attribute('max', effMax);
    if (sStep !== null) num.attribute('step', sStep);
  }

  // Clamp initial value
  const clampedInit = window.clampToCap(slider, slider.value());
  if (clampedInit !== Number(slider.value())) slider.value(clampedInit);
  if (showNumber && num) num.value(String(clampedInit));

  // Slider → number box (+onChange) (DOM listener avoids conflict with other .input handlers)
  slider.elt.addEventListener('input', () => {
    const raw = Number(slider.value());
    const clamped = window.clampToCap(slider, raw);
    if (clamped !== raw) slider.value(clamped);
    if (showNumber && num) num.value(String(clamped));
    if (typeof opts.onChange === 'function') opts.onChange(clamped);
  });

  // Number box → slider (after clamp, also triggers existing slider.input callback)
  if (showNumber && num) {
    num.input(() => {
      let v = Number(num.value());
      if (Number.isNaN(v)) return;
      v = window.clampToCap(slider, v);
      slider.value(v);
      if (slider.elt) slider.elt.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  // Unit display (optional): small unit text to the right of number box
  if (showNumber && num && opts.unit) {
    const unitSpan = createSpan(String(opts.unit));
    unitSpan.parent(container);
    unitSpan.style('margin-left', '4px');
    unitSpan.style('color', '#555');
  }

  // Return references (for external access if needed)
  return { container, labelEl: lbl, slider, numberEl: num };
};

// ---- Shared UI helpers ----
if (typeof window.applySectionStyles !== 'function') {
  window.applySectionStyles = function(divEl) {
    divEl.style('border', '1px solid #ccc');
    divEl.style('padding', '8px');
    divEl.style('margin-bottom', '8px');
    divEl.style('background', '#f9f9f9');
    divEl.style('font-family', 'Helvetica');
  };
}

if (typeof window.makeSection !== 'function') {
  window.makeSection = function(parent, title) {
    const sec = createDiv();
    sec.parent(parent);
    window.applySectionStyles(sec);
    if (title) {
      const h = createDiv(title);
      h.parent(sec).style('font-weight', 'bold');
    }
    return sec;
  };
}

if (typeof window.makeBoundSlider !== 'function') {
  // Requires: window.previousSliderValues, window.bumpSnapshotAndRedraw
  window.makeBoundSlider = function(parent, label, min, max, init, step, key){
    const s = (step!=null) ? createSlider(min, max, init, step) : createSlider(min, max, init);
    window.addLabeledSliderTo(parent, label, s, min, max, {
      onChange: (v) => {
        if (window.previousSliderValues && window.previousSliderValues[key] !== v) {
          window.previousSliderValues[key] = v;
          if (typeof window.bumpSnapshotAndRedraw === 'function') window.bumpSnapshotAndRedraw();
        }
      }
    });
    return s;
  };
}

// ---- Button group helper ----
if (typeof window.makeButtons !== 'function') {
  // Create a group of buttons from data
  // parent: p5.Element
  // items: Array<string|{label:string, key?:string, style?:object, attrs?:object}>
  // onClick: function(item, btn)
  // opts: {style?:object, className?:string}
  // returns: p5.Element[]
  window.makeButtons = function(parent, items, onClick, opts = {}) {
    const btns = [];
    const asObj = (it) => (typeof it === 'string' ? { label: it, key: it } : (it || {}));
    const baseStyle = Object.assign({
      margin: '2px 6px 2px 0',
      padding: '6px 10px',
      fontFamily: 'Helvetica',
      cursor: 'pointer',
    }, opts.style || {});

    (items || []).forEach((raw) => {
      const item = asObj(raw);
      const label = item.label != null ? String(item.label) : '';
      const btn = createButton(label);
      btn.parent(parent);

      // base styles
      Object.entries(baseStyle).forEach(([k,v]) => btn.style(k, v));
      if (opts.className) btn.addClass(opts.className);
      // per-item styles/attrs
      if (item.style) Object.entries(item.style).forEach(([k,v]) => btn.style(k, v));
      if (item.attrs) Object.entries(item.attrs).forEach(([k,v]) => btn.attribute(k, String(v)));

      if (typeof onClick === 'function') btn.mousePressed(() => onClick(item, btn));
      btns.push(btn);
    });
    return btns;
  };
}

// ---- Snapshot & redraw helpers ----
if (typeof window.bumpSnapshotAndRedraw !== 'function') {
  window.bumpSnapshotAndRedraw = function(){
    if (window.snapshot) { window.snapshotTaken = true; }
    if (typeof redraw === 'function') redraw();
  };
}

if (typeof window.srcImg !== 'function') {
  window.srcImg = function(){ return (window.snapshot ? window.snapshot : window.capture); };
}

if (typeof window.takeSnapshot !== 'function') {
  window.takeSnapshot = function(){
    if (window.capture) {
      try { window.snapshot = window.capture.get(); window.snapshotTaken = !!window.snapshot; } catch(e){ window.snapshotTaken = false; }
    } else { window.snapshotTaken = false; }
    if (window.faceDetections) window.faceDetections = [];
    if (typeof loop === 'function') loop();
    if (typeof redraw === 'function') redraw();
    if (typeof noLoop === 'function') noLoop();
  };
}

// Set snapshot from an arbitrary p5.Image using capture-like sizing (cover, no distortion)
if (typeof window.setSnapshotFromImage !== 'function') {
  window.setSnapshotFromImage = function(img) {
    try {
      if (!img) return;
      // Prefer capture's native size; fall back to image size
      const capW = (window.capture && (window.capture.width || window.capture.elt?.videoWidth)) || img.width || 640;
      const capH = (window.capture && (window.capture.height || window.capture.elt?.videoHeight)) || img.height || 480;
      const g = createGraphics(capW, capH);
      g.clear();
      // Scale image to COVER the capture area (keep aspect), then center-crop
      const s = Math.max(capW / img.width, capH / img.height);
      const w = Math.round(img.width * s);
      const h = Math.round(img.height * s);
      const dx = Math.round((capW - w) / 2);
      const dy = Math.round((capH - h) / 2);
      g.image(img, dx, dy, w, h);
      // Store as snapshot (p5.Image)
      window.snapshot = g.get();
      window.snapshotTaken = true;
      // Reset facemesh detections & counters so a fresh predict occurs
      if (window.faceDetections) window.faceDetections = [];
      if (typeof window.__fmPredictCount !== 'undefined') window.__fmPredictCount = 0;
      if (typeof window.__fmPredictLastTs !== 'undefined') window.__fmPredictLastTs = 0;
      // Clear caches linked to previous sources
      window.__pixelDisp = null;
      window.__faceSrcSnapRef = null;
      // Kick a facemesh prediction or redraw
      if (typeof window.predictOnCurrentSource === 'function') {
        window.predictOnCurrentSource();
      } else if (typeof window.redraw === 'function') {
        window.redraw();
      }
    } catch (e) {
      // setSnapshotFromImage failed; skip silently
    }
  };
}