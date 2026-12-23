// ─── Selection (máscara alfa) ──────────────────────────────────────────────
// La selección es un canvas del tamaño del documento cuyo canal alfa indica
// cuánto está seleccionado cada píxel (permite bordes suaves y calado).

const Selection = (() => {

  let mask = null, active = false;
  let saved = null;            // para "Volver a seleccionar"
  let edges = null;            // segmentos de borde cacheados (hormigas)
  let cachedBounds = null;

  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  function reset(w, h) { mask = nc(w, h); active = false; edges = null; cachedBounds = null; saved = null; ver++; }
  // ── Historia: cada cambio de selección es un paso que se puede deshacer ───
  let ver = 0, shot = null, timer = 0, down = false;
  addEventListener('pointerdown', () => { down = true; }, true); addEventListener('pointerup', () => { down = false; }, true); addEventListener('pointercancel', () => { down = false; }, true);
  function capture() { clearTimeout(timer); timer = 0; if (!shot || shot.ver !== ver) shot = { ver, active, canvas: active ? snapshot().canvas : null, w: mask.width, h: mask.height }; return shot; }
  function restoreShot(s) { if (!s || s.ver === ver) return; if (s.w !== mask.width || s.h !== mask.height) return; mask.getContext('2d').clearRect(0, 0, mask.width, mask.height); if (s.canvas) mask.getContext('2d').drawImage(s.canvas, 0, 0); active = s.active; changed(); clearTimeout(timer); timer = 0; ver = s.ver; shot = s; }
  function flush() { if (!timer) return; clearTimeout(timer); timer = 0; record(); }
  function record() {
    const cur = History.current(); if (!cur || !cur.mask || cur.mask.ver === ver || Channels.isQuick()) return;
    if (!active && !cur.mask.active) { cur.mask = capture(); return; } if (cur.w !== mask.width || cur.h !== mask.height) return;
    History.snapshot(active ? (cur.mask.active ? 'Modificar selección' : 'Selección') : 'Deseleccionar', { ...cur }, true);
  }
  function later() { clearTimeout(timer); timer = setTimeout(() => { if (down || Tools.isTransforming() || UI.topModal()) return later(); timer = 0; record(); }, 200); }
  // selección activa transformada con una función de dibujo (Transformar selección)
  function redraw(draw) { const { w, h } = size(), t = nc(w, h); draw(t.getContext('2d')); const m = mask.getContext('2d'); m.clearRect(0, 0, w, h); m.drawImage(t, 0, 0); active = !isEmpty(); changed(); }
  function size() { return { w: mask.width, h: mask.height }; }
  function has() { return active; }
  function getMask() { return mask; }
  function changed() { edges = null; cachedBounds = null; ver++; later(); if (typeof UI !== 'undefined' && UI.updateStatus) UI.updateStatus(); }

  // ── Combinar una forma con la selección actual ────────────────────────────
  function combine(drawShape, mode = 'new', feather = 0) {
    const { w, h } = size();
    const shape = nc(w, h), s = shape.getContext('2d');
    s.fillStyle = '#000';
    drawShape(s);
    let src = shape;
    if (feather > 0) {
      const f = nc(w, h), fc = f.getContext('2d');
      fc.filter = `blur(${feather / 2}px)`;
      fc.drawImage(shape, 0, 0);
      src = f;
    }
    const m = mask.getContext('2d');
    if (mode === 'new' || !active) { m.clearRect(0, 0, w, h); m.drawImage(src, 0, 0); }
    else if (mode === 'add') { m.globalCompositeOperation = 'source-over'; m.drawImage(src, 0, 0); }
    else if (mode === 'subtract') { m.globalCompositeOperation = 'destination-out'; m.drawImage(src, 0, 0); }
    else if (mode === 'intersect') { m.globalCompositeOperation = 'destination-in'; m.drawImage(src, 0, 0); }
    m.globalCompositeOperation = 'source-over';
    active = true;
    if (isEmpty()) active = false;
    changed();
  }

  function rect(x, y, w, h, mode, feather) {
    if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
    if (w < 1 || h < 1) { if (mode === 'new') clear(); return; }
    combine(s => s.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)), mode, feather);
  }
  function ellipse(x, y, w, h, mode, feather) {
    if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
    if (w < 1 || h < 1) { if (mode === 'new') clear(); return; }
    combine(s => { s.beginPath(); s.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); s.fill(); }, mode, feather);
  }
  function polygon(points, mode, feather) {
    if (points.length < 3) { if (mode === 'new') clear(); return; }
    combine(s => { s.beginPath(); points.forEach((p, i) => i ? s.lineTo(p.x, p.y) : s.moveTo(p.x, p.y)); s.closePath(); s.fill(); }, mode, feather);
  }

  // ── Varita mágica / gama de colores ───────────────────────────────────────
  function magicWand(x, y, { tolerance = 32, contiguous = true, sampleAll = false, mode = 'new', feather = 0 } = {}) {
    const { w, h } = size();
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const src = sampleAll ? Canvas.flattenedImageData() : Layers.pixelSource().getContext('2d').getImageData(0, 0, w, h);
    const d = src.data;
    const i0 = (y * w + x) * 4;
    const tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2], ta = d[i0 + 3];
    const tol = tolerance;
    const match = i => Math.abs(d[i] - tr) <= tol && Math.abs(d[i + 1] - tg) <= tol && Math.abs(d[i + 2] - tb) <= tol && Math.abs(d[i + 3] - ta) <= tol;
    const out = new ImageData(w, h);
    const o = out.data;
    if (contiguous) {
      const seen = new Uint8Array(w * h);
      const stack = [x, y];
      while (stack.length) {
        const cy = stack.pop(), cx = stack.pop();
        let lx = cx;
        while (lx >= 0 && !seen[cy * w + lx] && match((cy * w + lx) * 4)) lx--;
        lx++;
        let rx = cx;
        while (rx < w && !seen[cy * w + rx] && match((cy * w + rx) * 4)) rx++;
        for (let px = lx; px < rx; px++) {
          const p = cy * w + px; seen[p] = 1; o[p * 4 + 3] = 255;
          if (cy > 0 && !seen[p - w] && match((p - w) * 4)) stack.push(px, cy - 1);
          if (cy < h - 1 && !seen[p + w] && match((p + w) * 4)) stack.push(px, cy + 1);
        }
      }
    } else {
      for (let p = 0; p < w * h; p++) if (match(p * 4)) o[p * 4 + 3] = 255;
    }
    const shape = nc(w, h); shape.getContext('2d').putImageData(out, 0, 0);
    combine(s => s.drawImage(shape, 0, 0), mode, feather);
  }
  function colorRange(hex, fuzz = 40, mode = 'new') {
    const { w, h } = size();
    const { r, g, b } = Utils.hexToRgb(hex.replace('#', ''));
    const d = Canvas.flattenedImageData().data;
    const out = new ImageData(w, h), o = out.data;
    for (let i = 0; i < d.length; i += 4) {
      const dist = Math.sqrt((d[i] - r) ** 2 + (d[i + 1] - g) ** 2 + (d[i + 2] - b) ** 2) / 1.732;
      o[i + 3] = dist <= fuzz ? 255 : dist <= fuzz * 1.6 ? 255 * (1 - (dist - fuzz) / (fuzz * 0.6)) : 0;
    }
    const shape = nc(w, h); shape.getContext('2d').putImageData(out, 0, 0);
    combine(s => s.drawImage(shape, 0, 0), mode, 0);
  }
  function fromLayer(layer, mode = 'new') {
    const g = layer.kind === 'group' ? document.createElement('canvas') : null;
    if (g) { g.width = mask.width; g.height = mask.height; Canvas.renderList(g.getContext('2d'), Layers.childrenOf(layer.id)); }
    combine(s => s.drawImage(g || layer.display || layer.canvas, 0, 0), mode, 0);
  }

  // ── Comandos del menú Selección ───────────────────────────────────────────
  function all() { const { w, h } = size(); combine(s => s.fillRect(0, 0, w, h), 'new'); }
  function clear() { if (active) saved = snapshot(); mask.getContext('2d').clearRect(0, 0, mask.width, mask.height); active = false; changed(); }
  function reselect() { if (saved) { restore(saved); } }
  function invert() {
    const { w, h } = size();
    const inv = nc(w, h), c = inv.getContext('2d');
    c.fillRect(0, 0, w, h);
    if (active) { c.globalCompositeOperation = 'destination-out'; c.drawImage(mask, 0, 0); }
    const m = mask.getContext('2d'); m.clearRect(0, 0, w, h); m.drawImage(inv, 0, 0);
    active = !isEmpty(); changed();
  }
  function blurThreshold(radius, fn) {
    if (!active) return;
    const { w, h } = size();
    const t = nc(w, h), c = t.getContext('2d');
    c.filter = `blur(${radius}px)`; c.drawImage(mask, 0, 0); c.filter = 'none';
    const img = c.getImageData(0, 0, w, h), d = img.data;
    for (let i = 3; i < d.length; i += 4) d[i] = fn(d[i]);
    const m = mask.getContext('2d'); m.clearRect(0, 0, w, h); m.putImageData(img, 0, 0);
    active = !isEmpty(); changed();
  }
  function feather(r) { if (!active || r <= 0) return; const { w, h } = size(); const t = nc(w, h), c = t.getContext('2d'); c.filter = `blur(${r / 2}px)`; c.drawImage(mask, 0, 0); const m = mask.getContext('2d'); m.clearRect(0, 0, w, h); m.drawImage(t, 0, 0); changed(); }
  function expand(n) { blurThreshold(n / 2, a => (a > 6 ? 255 : 0)); }
  function contract(n) { blurThreshold(n / 2, a => (a > 249 ? 255 : 0)); }
  function smooth(n) { blurThreshold(n / 2, a => (a >= 128 ? 255 : 0)); }
  function border(n) {
    if (!active) return;
    const outer = snapshot(); expand(n);
    const grown = snapshot(); restore(outer); contract(n);
    const inner = snapshot();
    restore(grown);
    const m = mask.getContext('2d'); m.globalCompositeOperation = 'destination-out'; m.drawImage(inner.canvas, 0, 0); m.globalCompositeOperation = 'source-over';
    active = !isEmpty(); changed();
  }
  function offset(dx, dy) {
    if (!active) return;
    const { w, h } = size();
    const t = nc(w, h); t.getContext('2d').drawImage(mask, 0, 0);
    const m = mask.getContext('2d'); m.clearRect(0, 0, w, h); m.drawImage(t, Math.round(dx), Math.round(dy));
    changed();
  }

  function snapshot() { const c = nc(mask.width, mask.height); c.getContext('2d').drawImage(mask, 0, 0); return { canvas: c, active }; }
  function restore(s) { const m = mask.getContext('2d'); m.clearRect(0, 0, mask.width, mask.height); m.drawImage(s.canvas, 0, 0); active = s.active; changed(); }

  function isEmpty() { const b = computeBounds(); return !b; }
  function computeBounds() {
    const { w, h } = size();
    const d = mask.getContext('2d').getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  function bounds() { if (!active) return null; if (!cachedBounds) cachedBounds = computeBounds(); return cachedBounds; }

  // ── Aplicar una operación solo dentro de la selección ────────────────────
  // before: copia del canvas antes de la operación; target: canvas ya modificado.
  function clipResult(target, before) {
    if (!active) return;
    const { width: w, height: h } = target;
    const inside = nc(w, h), ic = inside.getContext('2d');
    ic.drawImage(target, 0, 0); ic.globalCompositeOperation = 'destination-in'; ic.drawImage(mask, 0, 0);
    const outside = nc(w, h), oc = outside.getContext('2d');
    oc.drawImage(before, 0, 0); oc.globalCompositeOperation = 'destination-out'; oc.drawImage(mask, 0, 0);
    const t = target.getContext('2d');
    t.save(); t.globalCompositeOperation = 'copy'; t.drawImage(outside, 0, 0); t.globalCompositeOperation = 'lighter'; t.drawImage(inside, 0, 0); t.restore();
  }
  // ejecuta fn(ctx) sobre un canvas respetando la selección
  function apply(canvas, fn) {
    if (!active) { fn(canvas.getContext('2d')); return; }
    const before = nc(canvas.width, canvas.height); before.getContext('2d').drawImage(canvas, 0, 0);
    fn(canvas.getContext('2d'));
    clipResult(canvas, before);
  }

  // ── Hormigas marchantes ───────────────────────────────────────────────────
  function buildEdges() {
    const { w, h } = size();
    const d = mask.getContext('2d').getImageData(0, 0, w, h).data;
    const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] >= 128;
    const segs = [];
    for (let y = 0; y <= h; y++) {
      let run = -1;
      for (let x = 0; x <= w; x++) {
        const e = x < w && on(x, y) !== on(x, y - 1);
        if (e && run < 0) run = x; else if (!e && run >= 0) { segs.push(run, y, x, y); run = -1; }
      }
    }
    for (let x = 0; x <= w; x++) {
      let run = -1;
      for (let y = 0; y <= h; y++) {
        const e = y < h && on(x, y) !== on(x - 1, y);
        if (e && run < 0) run = y; else if (!e && run >= 0) { segs.push(x, run, x, y); run = -1; }
      }
    }
    return segs;
  }
  function drawAnts(ctx, zoom) {
    if (!active) return;
    if (!edges) edges = buildEdges();
    const lw = 1 / zoom;
    ctx.save();
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let i = 0; i < edges.length; i += 4) { ctx.moveTo(edges[i], edges[i + 1]); ctx.lineTo(edges[i + 2], edges[i + 3]); }
    ctx.strokeStyle = '#000'; ctx.setLineDash([]); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.setLineDash([4 * lw, 4 * lw]); ctx.lineDashOffset = -(performance.now() / 60) * lw % (8 * lw); ctx.stroke();
    ctx.restore();
  }

  return {
    capture, restoreShot, flush, reset, has, getMask, combine, rect, ellipse, polygon, magicWand, colorRange, fromLayer,
    all, clear, reselect, invert, feather, expand, contract, smooth, border, offset,
    snapshot, restore, bounds, redraw, clipResult, apply, drawAnts,
  };
})();
