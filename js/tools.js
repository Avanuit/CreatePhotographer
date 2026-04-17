// ─── Tool Engine ───────────────────────────────────────────────────────────

const Tools = (() => {

  let activeTool = 'move';
  let painting    = false;
  let lastX = 0, lastY = 0;
  let startX = 0, startY = 0;

  // ── Selection state ───────────────────────────────────────────────────────
  const sel = { active: false, x: 0, y: 0, w: 0, h: 0 };
  let lassoPath = [];
  let clipboard = null;

  // ── Move state ────────────────────────────────────────────────────────────
  let moveSnapshot = null;

  // ── Crop state ────────────────────────────────────────────────────────────
  let cropRect = null;

  // ── Text pending ──────────────────────────────────────────────────────────
  let pendingTextPos = null;

  // ── Eyedropper callback ───────────────────────────────────────────────────
  let eyeCallback = null;

  // ─────────────────────────────────────────────────────────────────────────
  function setTool(name) {
    activeTool = name;
    painting = false;
    UI.updateCursorForTool(name);
    UI.updateStatus();
    UI.showShapeOptions(name === 'shape');
  }

  function getTool() { return activeTool; }

  // ── Pointer → canvas coordinates ─────────────────────────────────────────
  function canvasCoords(e) {
    const rect = Canvas.getOverlay().getBoundingClientRect();
    const zoom = Canvas.getZoom();
    return {
      x: (e.clientX - rect.left) / zoom,
      y: (e.clientY - rect.top)  / zoom
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  // POINTER DOWN
  // ═════════════════════════════════════════════════════════════════════════
  function onPointerDown(e) {
    if (e.button !== 0) return;
    const { x, y } = canvasCoords(e);
    startX = x; startY = y; lastX = x; lastY = y;
    painting = true;

    const ctx  = Layers.getActiveCtx();
    const over = Canvas.getOverlayCtx();

    switch (activeTool) {

      case 'brush':
        Layers.pushSnapshot('Pincel');
        ctx.globalCompositeOperation = document.getElementById('blend-mode').value;
        ctx.globalAlpha = parseInt(document.getElementById('brush-opacity').value) / 100;
        ctx.strokeStyle = ColorWheel.getFgColor();
        ctx.lineWidth   = parseInt(document.getElementById('brush-size').value);
        ctx.lineCap     = 'round'; ctx.lineJoin = 'round';
        applyBrushHardness(ctx);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 0.01, y);
        ctx.stroke();
        Canvas.composite();
        break;

      case 'eraser':
        Layers.pushSnapshot('Borrador');
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = parseInt(document.getElementById('brush-opacity').value) / 100;
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth   = parseInt(document.getElementById('brush-size').value);
        ctx.lineCap     = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.01, y); ctx.stroke();
        ctx.restore();
        Canvas.composite();
        break;

      case 'fill':
        Layers.pushSnapshot('Relleno');
        floodFill(ctx, Math.round(x), Math.round(y), ColorWheel.getFgColor());
        Canvas.composite();
        break;

      case 'eyedropper':
        pickColor(x, y);
        painting = false;
        break;

      case 'select':
        sel.active = false;
        sel.x = x; sel.y = y; sel.w = 0; sel.h = 0;
        Canvas.clearOverlay();
        break;

      case 'lasso':
        sel.active = false;
        lassoPath = [{ x, y }];
        Canvas.clearOverlay();
        break;

      case 'move':
        if (sel.active && isInsideSel(x, y)) {
          moveSnapshot = Layers.getActive().canvas.getContext('2d').getImageData(0, 0, Layers.getActive().canvas.width, Layers.getActive().canvas.height);
        }
        break;

      case 'crop':
        cropRect = { x, y, w: 0, h: 0 };
        break;

      case 'zoom':
        const dir = e.shiftKey ? -1 : 1;
        Canvas.zoom(dir, x, y);
        painting = false;
        break;

      case 'shape':
        Layers.pushSnapshot('Forma');
        break;

      case 'text':
        pendingTextPos = { x: Math.round(x), y: Math.round(y) };
        painting = false;
        UI.openTextModal();
        break;
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // POINTER MOVE
  // ═════════════════════════════════════════════════════════════════════════
  function onPointerMove(e) {
    const { x, y } = canvasCoords(e);
    UI.updateCoords(Math.round(x), Math.round(y));

    if (!painting) return;

    const ctx  = Layers.getActiveCtx();
    const over = Canvas.getOverlayCtx();
    const dx = x - lastX, dy = y - lastY;

    switch (activeTool) {

      case 'brush':
        ctx.lineTo(x, y);
        ctx.stroke();
        Canvas.composite();
        break;

      case 'eraser':
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = parseInt(document.getElementById('brush-opacity').value) / 100;
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.lineWidth   = parseInt(document.getElementById('brush-size').value);
        ctx.lineCap     = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(lastX, lastY); ctx.lineTo(x, y); ctx.stroke();
        ctx.restore();
        Canvas.composite();
        break;

      case 'select':
        sel.w = x - sel.x; sel.h = y - sel.y;
        Canvas.clearOverlay();
        drawSelectionMarquee(over, sel.x, sel.y, sel.w, sel.h);
        break;

      case 'lasso':
        lassoPath.push({ x, y });
        Canvas.clearOverlay();
        over.save();
        over.strokeStyle = '#fff'; over.lineWidth = 1;
        over.setLineDash([4, 4]);
        over.beginPath();
        lassoPath.forEach((p, i) => i === 0 ? over.moveTo(p.x, p.y) : over.lineTo(p.x, p.y));
        over.stroke();
        over.restore();
        break;

      case 'move':
        if (sel.active && moveSnapshot) {
          const layCtx = Layers.getActiveCtx();
          layCtx.putImageData(moveSnapshot, 0, 0);
          const selData = layCtx.getImageData(sel.x, sel.y, Math.abs(sel.w), Math.abs(sel.h));
          layCtx.clearRect(sel.x, sel.y, Math.abs(sel.w), Math.abs(sel.h));
          sel.x += dx; sel.y += dy;
          layCtx.putImageData(selData, sel.x, sel.y);
          Canvas.clearOverlay();
          drawSelectionMarquee(over, sel.x, sel.y, sel.w, sel.h);
          Canvas.composite();
        } else {
          // Pan canvas
          Canvas.pan(dx * Canvas.getZoom(), dy * Canvas.getZoom());
        }
        break;

      case 'hand':
        Canvas.pan(dx * Canvas.getZoom(), dy * Canvas.getZoom());
        break;

      case 'crop':
        if (cropRect) {
          cropRect.w = x - cropRect.x; cropRect.h = y - cropRect.y;
          Canvas.clearOverlay();
          over.save();
          over.fillStyle = 'rgba(0,0,0,0.45)';
          const cw = Layers.getSize().width, ch = Layers.getSize().height;
          over.fillRect(0, 0, cw, ch);
          over.clearRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
          over.strokeStyle = '#fff'; over.lineWidth = 1;
          over.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
          over.restore();
        }
        break;

      case 'shape':
        Canvas.clearOverlay();
        drawShapePreview(over, startX, startY, x, y);
        break;
    }

    lastX = x; lastY = y;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // POINTER UP
  // ═════════════════════════════════════════════════════════════════════════
  function onPointerUp(e) {
    if (!painting) return;
    const { x, y } = canvasCoords(e);
    painting = false;

    const ctx = Layers.getActiveCtx();

    switch (activeTool) {

      case 'brush':
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        break;

      case 'eraser':
        break;

      case 'select':
        sel.active = true;
        sel.w = x - sel.x; sel.h = y - sel.y;
        normalizeRect(sel);
        break;

      case 'lasso':
        lassoPath.push(lassoPath[0]);
        sel.active = true;
        const bbox = lassoPath.reduce((b, p) => ({
          x: Math.min(b.x, p.x), y: Math.min(b.y, p.y),
          w: Math.max(b.x + b.w, p.x) - Math.min(b.x, p.x),
          h: Math.max(b.y + b.h, p.y) - Math.min(b.y, p.y),
        }), { x: Infinity, y: Infinity, w: 0, h: 0 });
        Object.assign(sel, bbox);
        break;

      case 'move':
        moveSnapshot = null;
        break;

      case 'crop':
        if (cropRect && Math.abs(cropRect.w) > 4 && Math.abs(cropRect.h) > 4) {
          Layers.pushSnapshot('Recorte');
          applyCanvasCrop(cropRect);
        }
        cropRect = null;
        Canvas.clearOverlay();
        break;

      case 'shape':
        Canvas.clearOverlay();
        commitShape(ctx, startX, startY, x, y);
        Canvas.composite();
        break;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // BRUSH HARDNESS  (simulated via shadow blur)
  // ─────────────────────────────────────────────────────────────────────────
  function applyBrushHardness(ctx) {
    const hard = parseInt(document.getElementById('brush-hardness').value);
    const size = parseInt(document.getElementById('brush-size').value);
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur  = size * (1 - hard / 100) * 2;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // FLOOD FILL
  // ─────────────────────────────────────────────────────────────────────────
  function floodFill(ctx, startX, startY, fillColor) {
    const { width, height } = ctx.canvas;
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const idx = (startY * width + startX) * 4;
    const target = [data[idx], data[idx+1], data[idx+2], data[idx+3]];
    const fill = Utils.hexToRgb(fillColor.replace('#', ''));
    const alpha = Math.round(parseInt(document.getElementById('brush-opacity').value) / 100 * 255);
    if (colorsEqual(target, [fill.r, fill.g, fill.b, alpha])) return;

    const stack = [[startX, startY]];
    const visited = new Uint8Array(width * height);

    while (stack.length) {
      const [cx, cy] = stack.pop();
      if (cx < 0 || cx >= width || cy < 0 || cy >= height) continue;
      const ci = (cy * width + cx) * 4;
      if (visited[cy * width + cx]) continue;
      if (!colorsEqual([data[ci], data[ci+1], data[ci+2], data[ci+3]], target)) continue;
      visited[cy * width + cx] = 1;
      data[ci] = fill.r; data[ci+1] = fill.g; data[ci+2] = fill.b; data[ci+3] = alpha;
      stack.push([cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]);
    }
    ctx.putImageData(imgData, 0, 0);
  }

  function colorsEqual(a, b) {
    return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
  }

  // ─────────────────────────────────────────────────────────────────────────
  // EYEDROPPER
  // ─────────────────────────────────────────────────────────────────────────
  function pickColor(x, y) {
    const mainCtx = Canvas.getMain().getContext('2d');
    const p = mainCtx.getImageData(Math.round(x), Math.round(y), 1, 1).data;
    const hex = Utils.rgbToHex(p[0], p[1], p[2]);
    ColorWheel.setFgHex(hex);
    UI.updateStatus();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // SELECTION HELPERS
  // ─────────────────────────────────────────────────────────────────────────
  function drawSelectionMarquee(ctx, x, y, w, h) {
    ctx.save();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth   = 1;
    ctx.setLineDash([4, 4]);
    ctx.lineDashOffset = -Date.now() / 100 % 8;
    ctx.shadowColor = '#000'; ctx.shadowBlur = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  function normalizeRect(r) {
    if (r.w < 0) { r.x += r.w; r.w = Math.abs(r.w); }
    if (r.h < 0) { r.y += r.h; r.h = Math.abs(r.h); }
  }

  function isInsideSel(x, y) {
    return sel.active && x >= sel.x && x <= sel.x + sel.w && y >= sel.y && y <= sel.y + sel.h;
  }

  function getSelection() { return sel.active ? { ...sel } : null; }

  function clearSelection() {
    sel.active = false; sel.x = sel.y = sel.w = sel.h = 0;
    Canvas.clearOverlay();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // SHAPE DRAWING
  // ─────────────────────────────────────────────────────────────────────────
  function drawShapePreview(ctx, x0, y0, x1, y1) {
    drawShapeOn(ctx, x0, y0, x1, y1, true);
  }

  function commitShape(ctx, x0, y0, x1, y1) {
    drawShapeOn(ctx, x0, y0, x1, y1, false);
  }

  function drawShapeOn(ctx, x0, y0, x1, y1, isPreview) {
    const type      = document.getElementById('shape-type').value;
    const doFill    = document.getElementById('shape-fill').checked;
    const strokeW   = parseInt(document.getElementById('shape-stroke').value);
    const color     = ColorWheel.getFgColor();
    const opacity   = parseInt(document.getElementById('brush-opacity').value) / 100;

    ctx.save();
    ctx.globalAlpha = isPreview ? opacity * 0.7 : opacity;
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth   = strokeW;

    const w = x1 - x0, h = y1 - y0;

    ctx.beginPath();
    switch (type) {
      case 'rect':
        ctx.rect(x0, y0, w, h); break;
      case 'ellipse':
        ctx.ellipse(x0 + w/2, y0 + h/2, Math.abs(w/2), Math.abs(h/2), 0, 0, Math.PI * 2); break;
      case 'line':
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); break;
      case 'triangle':
        ctx.moveTo(x0 + w/2, y0); ctx.lineTo(x1, y1); ctx.lineTo(x0, y1); ctx.closePath(); break;
      case 'star':
        drawStar(ctx, x0 + w/2, y0 + h/2, 5, Math.min(Math.abs(w), Math.abs(h))/2, Math.min(Math.abs(w), Math.abs(h))/4); break;
    }
    if (doFill && type !== 'line') ctx.fill();
    if (strokeW > 0) ctx.stroke();
    ctx.restore();
  }

  function drawStar(ctx, cx, cy, points, outerR, innerR) {
    for (let i = 0; i < points * 2; i++) {
      const angle = (i * Math.PI) / points - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      i === 0 ? ctx.moveTo(cx + r * Math.cos(angle), cy + r * Math.sin(angle))
              : ctx.lineTo(cx + r * Math.cos(angle), cy + r * Math.sin(angle));
    }
    ctx.closePath();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // CROP APPLY
  // ─────────────────────────────────────────────────────────────────────────
  function applyCanvasCrop(rect) {
    normalizeRect(rect);
    const cw = Math.max(1, Math.round(rect.w));
    const ch = Math.max(1, Math.round(rect.h));
    const cx = Math.round(rect.x);
    const cy = Math.round(rect.y);
    Layers.getAll().forEach(layer => {
      const tmp = document.createElement('canvas');
      tmp.width = cw; tmp.height = ch;
      tmp.getContext('2d').drawImage(layer.canvas, -cx, -cy);
      layer.canvas.width = cw; layer.canvas.height = ch;
      layer.canvas.getContext('2d').drawImage(tmp, 0, 0);
    });
    Canvas.init();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // TEXT TOOL
  // ─────────────────────────────────────────────────────────────────────────
  function applyText(text, fontFamily, fontSize, bold) {
    if (!pendingTextPos) return;
    const ctx = Layers.getActiveCtx();
    Layers.pushSnapshot('Texto');
    ctx.save();
    ctx.font      = `${bold ? 'bold ' : ''}${fontSize}px "${fontFamily}"`;
    ctx.fillStyle = ColorWheel.getFgColor();
    ctx.globalAlpha = parseInt(document.getElementById('brush-opacity').value) / 100;
    ctx.fillText(text, pendingTextPos.x, pendingTextPos.y);
    ctx.restore();
    pendingTextPos = null;
    Canvas.composite();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // CUT / COPY / PASTE / FILL SELECTION
  // ─────────────────────────────────────────────────────────────────────────
  function cutSelection() {
    if (!sel.active) return;
    const ctx = Layers.getActiveCtx();
    Layers.pushSnapshot('Cortar');
    clipboard = ctx.getImageData(sel.x, sel.y, sel.w, sel.h);
    ctx.clearRect(sel.x, sel.y, sel.w, sel.h);
    clearSelection();
    Canvas.composite();
  }

  function copySelection() {
    if (!sel.active) return;
    clipboard = Layers.getActiveCtx().getImageData(sel.x, sel.y, sel.w, sel.h);
  }

  function paste() {
    if (!clipboard) return;
    Layers.addLayer('Pegado');
    const ctx = Layers.getActiveCtx();
    ctx.putImageData(clipboard, 20, 20);
    Canvas.composite();
  }

  function fillSelection() {
    if (!sel.active) return;
    const ctx = Layers.getActiveCtx();
    Layers.pushSnapshot('Rellenar selección');
    ctx.save();
    ctx.fillStyle = ColorWheel.getFgColor();
    ctx.globalAlpha = parseInt(document.getElementById('brush-opacity').value) / 100;
    ctx.fillRect(sel.x, sel.y, sel.w, sel.h);
    ctx.restore();
    Canvas.composite();
  }

  function clearSelectionArea() {
    if (!sel.active) return;
    Layers.pushSnapshot('Limpiar selección');
    Layers.getActiveCtx().clearRect(sel.x, sel.y, sel.w, sel.h);
    Canvas.composite();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MARCHING ANTS ANIMATION
  // ─────────────────────────────────────────────────────────────────────────
  function animateSelection() {
    if (!sel.active) return;
    const over = Canvas.getOverlayCtx();
    Canvas.clearOverlay();
    drawSelectionMarquee(over, sel.x, sel.y, sel.w, sel.h);
  }

  return {
    setTool, getTool,
    onPointerDown, onPointerMove, onPointerUp,
    getSelection, clearSelection, cutSelection, copySelection, paste, fillSelection, clearSelectionArea,
    applyText, animateSelection
  };
})();
