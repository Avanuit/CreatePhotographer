// ─── Canvas Renderer ───────────────────────────────────────────────────────

const Canvas = (() => {

  let zoom    = 1;
  let panX    = 0;
  let panY    = 0;
  let showGrid    = false;
  let showRulers  = false;
  let spaceHeld   = false;

  const viewport  = document.getElementById('canvas-viewport');
  const container = document.getElementById('canvas-container');

  const mainCanvas    = document.getElementById('main-canvas');
  const overlayCanvas = document.getElementById('overlay-canvas');
  const gridCanvas    = document.getElementById('grid-canvas');

  // ── Init / resize ──────────────────────────────────────────────────────────
  function init() {
    const { width, height } = Layers.getSize();
    [mainCanvas, overlayCanvas, gridCanvas].forEach(c => {
      c.width  = width;
      c.height = height;
      c.style.width  = width + 'px';
      c.style.height = height + 'px';
    });
    container.style.width  = width  + 'px';
    container.style.height = height + 'px';
    applyTransform();
    composite();
    if (showGrid)   drawGrid();
    if (showRulers) drawRulers();
    updateZoomDisplay();
    updateSizeDisplay();
  }

  // ── Composite all visible layers into main canvas ──────────────────────────
  function composite() {
    const ctx = mainCanvas.getContext('2d');
    const { width, height } = Layers.getSize();
    ctx.clearRect(0, 0, width, height);

    // Checkerboard (transparency background)
    drawCheckerboard(ctx, width, height);

    Layers.getAll().forEach(layer => {
      if (!layer.visible) return;
      ctx.save();
      ctx.globalAlpha = layer.opacity / 100;
      ctx.globalCompositeOperation = layer.blendMode;
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.restore();
    });

    updateLayerThumbs();
  }

  function drawCheckerboard(ctx, w, h) {
    const size = 8;
    for (let y = 0; y < h; y += size) {
      for (let x = 0; x < w; x += size) {
        ctx.fillStyle = ((x / size + y / size) % 2 === 0) ? '#666' : '#999';
        ctx.fillRect(x, y, size, size);
      }
    }
  }

  // ── Grid overlay ───────────────────────────────────────────────────────────
  function drawGrid() {
    const ctx = gridCanvas.getContext('2d');
    const { width, height } = Layers.getSize();
    ctx.clearRect(0, 0, width, height);
    const step = 32;
    ctx.strokeStyle = 'rgba(160,120,255,0.2)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= width; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke(); }
    for (let y = 0; y <= height; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }
  }

  function clearGrid() {
    gridCanvas.getContext('2d').clearRect(0, 0, gridCanvas.width, gridCanvas.height);
  }

  // ── Ruler drawing ──────────────────────────────────────────────────────────
  function drawRulers() {
    const rH = document.getElementById('ruler-h');
    const rV = document.getElementById('ruler-v');
    const { width, height } = Layers.getSize();
    rH.width = width; rV.height = height;
    const ctxH = rH.getContext('2d');
    const ctxV = rV.getContext('2d');

    ctxH.clearRect(0, 0, rH.width, rH.height);
    ctxV.clearRect(0, 0, rV.width, rV.height);

    const step  = 50;
    const color = '#5a5870';

    ctxH.fillStyle = '#1e1e24'; ctxH.fillRect(0, 0, rH.width, 20);
    ctxV.fillStyle = '#1e1e24'; ctxV.fillRect(0, 0, 20, rV.height);

    ctxH.fillStyle = color; ctxH.font = '8px IBM Plex Mono';
    ctxV.fillStyle = color; ctxV.font = '8px IBM Plex Mono';

    for (let x = 0; x <= width; x += step) {
      ctxH.fillRect(x, 14, 1, 6);
      if (x % 100 === 0) ctxH.fillText(x, x + 2, 10);
    }
    for (let y = 0; y <= height; y += step) {
      ctxV.fillRect(14, y, 6, 1);
      if (y % 100 === 0) {
        ctxV.save(); ctxV.translate(10, y + 2); ctxV.rotate(-Math.PI / 2);
        ctxV.fillText(y, 0, 0); ctxV.restore();
      }
    }
  }

  // ── Zoom & pan ─────────────────────────────────────────────────────────────
  function applyTransform() {
    container.style.transform = `scale(${zoom})`;
    container.style.transformOrigin = '0 0';
    viewport.style.paddingLeft = panX + 'px';
    viewport.style.paddingTop  = panY + 'px';
  }

  function zoom_(dir, cx = 0, cy = 0) {
    const factor = dir > 0 ? 1.25 : 0.8;
    zoom = Utils.clamp(zoom * factor, 0.05, 32);
    applyTransform();
    updateZoomDisplay();
  }

  function zoomTo(val) {
    zoom = Utils.clamp(val, 0.05, 32);
    applyTransform();
    updateZoomDisplay();
  }

  function zoomFit() {
    const { width, height } = Layers.getSize();
    const vw = viewport.clientWidth  - 80;
    const vh = viewport.clientHeight - 80;
    zoom = Math.min(vw / width, vh / height, 1);
    applyTransform();
    updateZoomDisplay();
  }

  function pan(dx, dy) {
    panX += dx / zoom;
    panY += dy / zoom;
    applyTransform();
  }

  function getZoom() { return zoom; }

  // ── Wheel zoom ─────────────────────────────────────────────────────────────
  function onWheel(e) {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    zoom_(dir);
  }

  // ── Overlay helpers ────────────────────────────────────────────────────────
  function clearOverlay() {
    const ctx = overlayCanvas.getContext('2d');
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  }

  function getOverlay()    { return overlayCanvas; }
  function getOverlayCtx() { return overlayCanvas.getContext('2d'); }
  function getMain()       { return mainCanvas; }

  // ── Layer thumbnail updates ────────────────────────────────────────────────
  function updateLayerThumbs() {
    Layers.getAll().forEach((layer, i) => {
      const el = document.querySelector(`.layer-thumb[data-layer="${i}"] canvas`);
      if (!el) return;
      el.getContext('2d').drawImage(layer.canvas, 0, 0, el.width, el.height);
    });
  }

  // ── Export ────────────────────────────────────────────────────────────────
  function exportAs(format = 'png', quality = 0.92) {
    const tmp = document.createElement('canvas');
    const { width, height } = Layers.getSize();
    tmp.width = width; tmp.height = height;
    const ctx = tmp.getContext('2d');
    if (format === 'jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); }
    Layers.getAll().forEach(layer => {
      if (!layer.visible) return;
      ctx.save();
      ctx.globalAlpha = layer.opacity / 100;
      ctx.globalCompositeOperation = layer.blendMode;
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.restore();
    });
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const a = document.createElement('a');
    a.download = 'CreatePhotographer.' + format;
    a.href = tmp.toDataURL(mime, quality);
    a.click();
  }

  // ── Status helpers ────────────────────────────────────────────────────────
  function updateZoomDisplay() {
    document.getElementById('zoom-display').textContent = Math.round(zoom * 100) + '%';
  }

  function updateSizeDisplay() {
    const { width, height } = Layers.getSize();
    document.getElementById('canvas-size-display').textContent = `${width} × ${height}`;
  }

  // ── Spacebar pan ──────────────────────────────────────────────────────────
  function onKeyDown(e) {
    if (e.code === 'Space' && !spaceHeld) {
      spaceHeld = true;
      document.getElementById('main-layout').dataset.cursor = 'grab';
      overlayCanvas.style.cursor = 'grab';
    }
  }

  function onKeyUp(e) {
    if (e.code === 'Space') {
      spaceHeld = false;
      UI.updateCursorForTool(Tools.getTool());
    }
  }

  function isSpaceHeld() { return spaceHeld; }

  function toggleGrid() {
    showGrid = !showGrid;
    showGrid ? drawGrid() : clearGrid();
  }

  function toggleRulers() {
    showRulers = !showRulers;
    const rH = document.getElementById('ruler-h');
    const rV = document.getElementById('ruler-v');
    if (showRulers) {
      rH.classList.remove('hidden');
      rV.classList.remove('hidden');
      drawRulers();
    } else {
      rH.classList.add('hidden');
      rV.classList.add('hidden');
    }
  }

  return {
    init, composite, drawGrid, clearGrid, drawRulers, toggleGrid, toggleRulers,
    zoom: zoom_, zoomTo, zoomFit, pan, getZoom, isSpaceHeld,
    clearOverlay, getOverlay, getOverlayCtx, getMain,
    onWheel, onKeyDown, onKeyUp, exportAs, updateSizeDisplay
  };
})();
