// ─── Layer Manager ─────────────────────────────────────────────────────────

const Layers = (() => {

  let layers = [];
  let activeIndex = 0;
  let layerCounter = 0;

  // ── Internal factory ──────────────────────────────────────────────────────
  function createLayer(name, width, height, fillColor = null) {
    layerCounter++;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    if (fillColor) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = fillColor;
      ctx.fillRect(0, 0, width, height);
    }
    return { id: layerCounter, name: name || `Capa ${layerCounter}`, canvas, visible: true, opacity: 100, blendMode: 'source-over', locked: false };
  }

  // ── Public API ────────────────────────────────────────────────────────────
  function init(width, height, bgColor = 'white') {
    layers = [];
    layerCounter = 0;
    activeIndex = 0;
    const bg = createLayer('Fondo', width, height, bgColor === 'transparent' ? null : bgColor);
    layers.push(bg);
    UI.renderLayersList();
  }

  function addLayer(name) {
    const { width, height } = getSize();
    const layer = createLayer(name, width, height);
    layers.splice(activeIndex + 1, 0, layer);
    activeIndex = activeIndex + 1;
    UI.renderLayersList();
    Canvas.composite();
    return layer;
  }

  function duplicateLayer() {
    const src = layers[activeIndex];
    const { width, height } = getSize();
    const dup = createLayer(src.name + ' copia', width, height);
    const dCtx = dup.canvas.getContext('2d');
    dCtx.drawImage(src.canvas, 0, 0);
    dup.opacity = src.opacity;
    dup.blendMode = src.blendMode;
    layers.splice(activeIndex + 1, 0, dup);
    activeIndex++;
    UI.renderLayersList();
    Canvas.composite();
  }

  function deleteLayer() {
    if (layers.length <= 1) return;
    layers.splice(activeIndex, 1);
    activeIndex = Utils.clamp(activeIndex, 0, layers.length - 1);
    UI.renderLayersList();
    Canvas.composite();
  }

  function mergeDown() {
    if (activeIndex === 0) return;
    const top = layers[activeIndex];
    const bot = layers[activeIndex - 1];
    const ctx = bot.canvas.getContext('2d');
    ctx.globalAlpha = top.opacity / 100;
    ctx.globalCompositeOperation = top.blendMode;
    ctx.drawImage(top.canvas, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    layers.splice(activeIndex, 1);
    activeIndex--;
    UI.renderLayersList();
    Canvas.composite();
  }

  function setActive(index) {
    activeIndex = Utils.clamp(index, 0, layers.length - 1);
    UI.renderLayersList();
    UI.updateStatus();
  }

  function toggleVisibility(index) {
    layers[index].visible = !layers[index].visible;
    UI.renderLayersList();
    Canvas.composite();
  }

  function setOpacity(index, val) {
    layers[index].opacity = Utils.clamp(val, 0, 100);
    Canvas.composite();
  }

  function getActive()      { return layers[activeIndex]; }
  function getActiveCtx()   { return layers[activeIndex].canvas.getContext('2d'); }
  function getAll()         { return layers; }
  function getActiveIndex() { return activeIndex; }
  function getSize()        { const c = layers[0].canvas; return { width: c.width, height: c.height }; }

  // ── Resize all layers ─────────────────────────────────────────────────────
  function resize(newW, newH) {
    layers.forEach(layer => {
      const tmp = document.createElement('canvas');
      tmp.width = newW; tmp.height = newH;
      const tCtx = tmp.getContext('2d');
      tCtx.drawImage(layer.canvas, 0, 0);
      layer.canvas.width = newW;
      layer.canvas.height = newH;
      const lCtx = layer.canvas.getContext('2d');
      lCtx.drawImage(tmp, 0, 0);
    });
    UI.renderLayersList();
  }

  // ── Snapshots for history ──────────────────────────────────────────────────
  function takeSnapshot() {
    return layers.map(layer => {
      const c = document.createElement('canvas');
      c.width = layer.canvas.width; c.height = layer.canvas.height;
      c.getContext('2d').drawImage(layer.canvas, 0, 0);
      return { id: layer.id, name: layer.name, canvas: c, visible: layer.visible, opacity: layer.opacity, blendMode: layer.blendMode, locked: layer.locked };
    });
  }

  function restoreSnapshot(snap) {
    layers = snap.map(s => {
      const c = document.createElement('canvas');
      c.width = s.canvas.width; c.height = s.canvas.height;
      c.getContext('2d').drawImage(s.canvas, 0, 0);
      return { id: s.id, name: s.name, canvas: c, visible: s.visible, opacity: s.opacity, blendMode: s.blendMode, locked: s.locked };
    });
    activeIndex = Utils.clamp(activeIndex, 0, layers.length - 1);
    UI.renderLayersList();
    Canvas.composite();
  }

  function pushSnapshot(label) {
    History.snapshot(label, takeSnapshot());
  }

  return { init, addLayer, duplicateLayer, deleteLayer, mergeDown, setActive, toggleVisibility, setOpacity, getActive, getActiveCtx, getAll, getActiveIndex, getSize, resize, takeSnapshot, restoreSnapshot, pushSnapshot };
})();
