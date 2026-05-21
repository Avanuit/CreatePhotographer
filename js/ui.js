// ─── UI Controller ─────────────────────────────────────────────────────────

const UI = (() => {

  const toolNames = {
    move: 'Mover', select: 'Selección rectangular', lasso: 'Lazo',
    crop: 'Recortar', eyedropper: 'Cuentagotas', brush: 'Pincel',
    eraser: 'Borrador', fill: 'Bote de pintura', text: 'Texto',
    shape: 'Formas', zoom: 'Zoom', hand: 'Mano'
  };

  const cursorMap = {
    move: 'move', select: 'crosshair', lasso: 'crosshair',
    crop: 'crosshair', eyedropper: 'eyedropper', brush: 'crosshair',
    eraser: 'crosshair', fill: 'crosshair', text: 'text',
    shape: 'crosshair', zoom: 'zoom-in', hand: 'grab'
  };

  // ── Panel collapse ─────────────────────────────────────────────────────────
  function initPanels() {
    document.querySelectorAll('.panel-header').forEach(h => {
      h.addEventListener('click', () => h.closest('.panel').classList.toggle('collapsed'));
    });
  }

  // ── Menubar dropdowns ──────────────────────────────────────────────────────
  function initMenubar() {
    const items = document.querySelectorAll('.menu-item');
    items.forEach(item => {
      item.addEventListener('click', e => {
        const isOpen = item.classList.contains('open');
        items.forEach(i => i.classList.remove('open'));
        if (!isOpen) item.classList.add('open');
        e.stopPropagation();
      });
    });
    document.addEventListener('click', () => items.forEach(i => i.classList.remove('open')));
  }

  // ── Action dispatcher ──────────────────────────────────────────────────────
  function initActions() {
    document.querySelectorAll('[data-action]').forEach(el => {
      el.addEventListener('click', e => {
        e.stopPropagation();
        handleAction(el.dataset.action);
        document.querySelectorAll('.menu-item').forEach(i => i.classList.remove('open'));
      });
    });
  }

  function handleAction(action) {
    const ctx = Layers.getActiveCtx();
    switch (action) {
      // ── File
      case 'newProject':      openModal('modal-new');   break;
      case 'openImage':       document.getElementById('file-input').click(); break;
      case 'exportPNG':       Canvas.exportAs('png');   break;
      case 'exportJPEG':      Canvas.exportAs('jpeg');  break;
      case 'changeResolution': openResizeModal();       break;
      // ── Edit
      case 'undo':   { const s = History.undo(); if (s) Layers.restoreSnapshot(s); break; }
      case 'redo':   { const s = History.redo(); if (s) Layers.restoreSnapshot(s); break; }
      case 'cut':    Tools.cutSelection();  break;
      case 'copy':   Tools.copySelection(); break;
      case 'paste':  Tools.paste();         break;
      case 'fill':   Tools.fillSelection(); break;
      case 'clearSelection': Tools.clearSelectionArea(); break;
      // ── Image
      case 'flipH':      Layers.pushSnapshot('Voltear H'); Filters.flipH(ctx); Canvas.composite(); break;
      case 'flipV':      Layers.pushSnapshot('Voltear V'); Filters.flipV(ctx); Canvas.composite(); break;
      case 'grayscale':  Layers.pushSnapshot('Escala grises'); Filters.grayscale(ctx); Canvas.composite(); break;
      case 'invert':     Layers.pushSnapshot('Invertir'); Filters.invert(ctx); Canvas.composite(); break;
      case 'brightness': openModal('modal-brightness'); break;
      case 'huesat':     openModal('modal-huesat');     break;
      // ── Filters
      case 'blur':       Layers.pushSnapshot('Desenfoque'); Filters.blur(ctx, 3); Canvas.composite(); break;
      case 'sharpen':    Layers.pushSnapshot('Enfocar'); Filters.sharpen(ctx); Canvas.composite(); break;
      case 'emboss':     Layers.pushSnapshot('Relieve'); Filters.emboss(ctx); Canvas.composite(); break;
      case 'edgeDetect': Layers.pushSnapshot('Bordes'); Filters.edgeDetect(ctx); Canvas.composite(); break;
      case 'pixelate':   Layers.pushSnapshot('Pixelar'); Filters.pixelate(ctx, 10); Canvas.composite(); break;
      case 'noise':      Layers.pushSnapshot('Ruido'); Filters.noise(ctx, 30); Canvas.composite(); break;
      case 'vignette':   Layers.pushSnapshot('Viñeta'); Filters.vignette(ctx, 0.6); Canvas.composite(); break;
      // ── Fractales
      case 'openFractals': Fractals.onModeChange(); openModal('modal-fractals'); break;
      // ── View
      case 'zoomIn':      Canvas.zoom(1);      break;
      case 'zoomOut':     Canvas.zoom(-1);     break;
      case 'zoomFit':     Canvas.zoomFit();    break;
      case 'zoom100':     Canvas.zoomTo(1);    break;
      case 'toggleGrid':  Canvas.toggleGrid(); break;
      case 'toggleRulers':Canvas.toggleRulers();break;
    }
  }

  // ── Layer list rendering ───────────────────────────────────────────────────
  function renderLayersList() {
    const list  = document.getElementById('layers-list');
    const all   = Layers.getAll();
    const actI  = Layers.getActiveIndex();
    list.innerHTML = '';

    [...all].reverse().forEach((layer, ri) => {
      const i = all.length - 1 - ri;
      const item = document.createElement('div');
      item.className = 'layer-item' + (i === actI ? ' selected' : '');

      const vis = document.createElement('span');
      vis.className = 'layer-visibility';
      vis.textContent = layer.visible ? '👁' : '○';
      vis.title = layer.visible ? 'Ocultar capa' : 'Mostrar capa';
      vis.addEventListener('click', e => { e.stopPropagation(); Layers.toggleVisibility(i); });

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'layer-thumb';
      thumbWrap.dataset.layer = i;
      const tc = document.createElement('canvas');
      tc.width = 28; tc.height = 20;
      tc.getContext('2d').drawImage(layer.canvas, 0, 0, 28, 20);
      thumbWrap.appendChild(tc);

      const name = document.createElement('span');
      name.className = 'layer-name';
      name.textContent = layer.name;
      name.title = layer.name;

      const opEl = document.createElement('span');
      opEl.className = 'layer-opacity-mini';
      opEl.textContent = layer.opacity + '%';

      item.append(vis, thumbWrap, name, opEl);
      item.addEventListener('click', () => Layers.setActive(i));
      list.appendChild(item);
    });
  }

  // ── History list rendering ─────────────────────────────────────────────────
  function renderHistory() {
    const list    = document.getElementById('history-list');
    const steps   = History.getSteps();
    const cursor  = History.getCursor();
    list.innerHTML = '';
    steps.forEach((step, i) => {
      const el = document.createElement('div');
      el.className = 'history-item' + (i === cursor ? ' current' : '') + (i > cursor ? ' future' : '');
      el.textContent = step.label;
      el.addEventListener('click', () => {
        const s = History.jumpTo(i);
        if (s) Layers.restoreSnapshot(s);
      });
      list.prepend(el);
    });
  }

  // ── Tool buttons ───────────────────────────────────────────────────────────
  function initToolbar() {
    document.querySelectorAll('.tool-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        Tools.setTool(btn.dataset.tool);
      });
    });

    document.getElementById('btn-add-layer').addEventListener('click', () => { Layers.addLayer(); Canvas.composite(); });
    document.getElementById('btn-dup-layer').addEventListener('click', () => Layers.duplicateLayer());
    document.getElementById('btn-merge-layer').addEventListener('click', () => { Layers.pushSnapshot('Fusionar'); Layers.mergeDown(); });
    document.getElementById('btn-del-layer').addEventListener('click', () => { Layers.pushSnapshot('Eliminar capa'); Layers.deleteLayer(); });
  }

  // ── Brush sliders live preview ─────────────────────────────────────────────
  function initBrushControls() {
    ['brush-size', 'brush-hardness', 'brush-opacity'].forEach(id => {
      const input = document.getElementById(id);
      const valEl = document.getElementById(id + '-val');
      input.addEventListener('input', () => { valEl.textContent = input.value; });
    });
  }

  // ── Adjustment sliders ─────────────────────────────────────────────────────
  function initAdjustments() {
    [
      ['adj-brightness', 'adj-bright-val'],
      ['adj-contrast',   'adj-contrast-val'],
      ['adj-saturation', 'adj-sat-val'],
      ['adj-hue',        'adj-hue-val'],
    ].forEach(([id, valId]) => {
      document.getElementById(id).addEventListener('input', () => {
        document.getElementById(valId).textContent = document.getElementById(id).value;
      });
    });

    document.getElementById('btn-apply-adj').addEventListener('click', () => {
      const ctx = Layers.getActiveCtx();
      Layers.pushSnapshot('Ajuste rápido');
      const b = parseInt(document.getElementById('adj-brightness').value);
      const c = parseInt(document.getElementById('adj-contrast').value);
      const s = parseInt(document.getElementById('adj-saturation').value);
      const h = parseInt(document.getElementById('adj-hue').value);
      Filters.brightnessContrast(ctx, b, c);
      Filters.hueSaturation(ctx, h, s, 0);
      Canvas.composite();
      ['adj-brightness','adj-contrast','adj-saturation','adj-hue'].forEach(id => { document.getElementById(id).value = 0; });
      ['adj-bright-val','adj-contrast-val','adj-sat-val','adj-hue-val'].forEach(id => { document.getElementById(id).textContent = '0'; });
    });
  }

  // ── Modal helpers ──────────────────────────────────────────────────────────
  function openModal(id) { document.getElementById(id).classList.remove('hidden'); }
  function closeModal(id) { document.getElementById(id).classList.add('hidden'); }

  function initModals() {
    document.querySelectorAll('.modal-cancel').forEach(b => {
      b.addEventListener('click', () => b.closest('.modal').classList.add('hidden'));
    });
    document.querySelectorAll('.modal').forEach(m => {
      m.addEventListener('click', e => { if (e.target === m) m.classList.add('hidden'); });
    });

    // New project
    document.getElementById('btn-create-project').addEventListener('click', () => {
      const w  = parseInt(document.getElementById('new-width').value);
      const h  = parseInt(document.getElementById('new-height').value);
      const bg = document.getElementById('new-bg').value;
      History.clear();
      Layers.init(w, h, bg);
      Canvas.init();
      closeModal('modal-new');
    });

    // Resize canvas
    document.getElementById('btn-apply-resize').addEventListener('click', () => {
      const w = parseInt(document.getElementById('resize-width').value);
      const h = parseInt(document.getElementById('resize-height').value);
      Layers.pushSnapshot('Redimensionar');
      Layers.resize(w, h);
      Canvas.init();
      closeModal('modal-resize');
    });

    // Brightness/Contrast modal
    ['modal-bright','modal-contrast'].forEach(id => {
      document.getElementById(id).addEventListener('input', () => {
        document.getElementById(id + '-val').textContent = document.getElementById(id).value;
      });
    });
    document.getElementById('btn-apply-brightness').addEventListener('click', () => {
      const ctx = Layers.getActiveCtx();
      Layers.pushSnapshot('Brillo/Contraste');
      Filters.brightnessContrast(ctx, parseInt(document.getElementById('modal-bright').value), parseInt(document.getElementById('modal-contrast').value));
      Canvas.composite();
      closeModal('modal-brightness');
    });

    // Hue/Saturation modal
    ['modal-hue','modal-sat','modal-lit'].forEach(id => {
      document.getElementById(id).addEventListener('input', () => {
        document.getElementById(id + '-val').textContent = document.getElementById(id).value;
      });
    });
    document.getElementById('btn-apply-huesat').addEventListener('click', () => {
      const ctx = Layers.getActiveCtx();
      Layers.pushSnapshot('Tono/Saturación');
      Filters.hueSaturation(ctx, parseInt(document.getElementById('modal-hue').value), parseInt(document.getElementById('modal-sat').value), parseInt(document.getElementById('modal-lit').value));
      Canvas.composite();
      closeModal('modal-huesat');
    });

    // Text modal
    document.getElementById('btn-apply-text').addEventListener('click', () => {
      Tools.applyText(
        document.getElementById('text-input').value,
        document.getElementById('text-font').value,
        parseInt(document.getElementById('text-size').value),
        document.getElementById('text-bold').checked
      );
      closeModal('modal-text');
    });

    // File input
    document.getElementById('file-input').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        Layers.pushSnapshot('Abrir imagen');
        const layer = Layers.addLayer(file.name);
        layer.canvas.width  = img.naturalWidth  || Layers.getSize().width;
        layer.canvas.height = img.naturalHeight || Layers.getSize().height;
        layer.canvas.getContext('2d').drawImage(img, 0, 0);
        Canvas.composite();
        URL.revokeObjectURL(url);
      };
      img.src = url;
      e.target.value = '';
    });
  }

  function openResizeModal() {
    const { width, height } = Layers.getSize();
    document.getElementById('resize-width').value  = width;
    document.getElementById('resize-height').value = height;
    openModal('modal-resize');
  }

  function openTextModal() { openModal('modal-text'); document.getElementById('text-input').focus(); }

  // ── Status bar ─────────────────────────────────────────────────────────────
  function updateCoords(x, y) {
    document.getElementById('status-coords').textContent = `X: ${x}  Y: ${y}`;
  }

  function updateStatus() {
    const tool  = Tools.getTool();
    const layer = Layers.getActive();
    document.getElementById('status-tool').textContent  = 'Herramienta: ' + (toolNames[tool] || tool);
    document.getElementById('status-layer').textContent = 'Capa: ' + (layer ? layer.name : '—');
    document.getElementById('status-color').textContent = 'Color: ' + ColorWheel.getFgColor();
  }

  // ── Cursor ─────────────────────────────────────────────────────────────────
  function updateCursorForTool(tool) {
    document.getElementById('main-layout').dataset.cursor = cursorMap[tool] || 'crosshair';
  }

  // ── Shape options panel ────────────────────────────────────────────────────
  function showShapeOptions(show) {
    document.getElementById('shape-options').classList.toggle('hidden', !show);
  }

  // ── Keyboard shortcuts ─────────────────────────────────────────────────────
  function initKeyboard() {
    document.addEventListener('keydown', e => {
      Canvas.onKeyDown(e);
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case 'z': e.preventDefault(); handleAction('undo'); break;
          case 'y': e.preventDefault(); handleAction('redo'); break;
          case '+': case '=': e.preventDefault(); handleAction('zoomIn');  break;
          case '-': e.preventDefault(); handleAction('zoomOut'); break;
          case '0': e.preventDefault(); handleAction('zoomFit'); break;
          case '1': e.preventDefault(); handleAction('zoom100'); break;
          case "'": e.preventDefault(); handleAction('toggleGrid'); break;
          case 'r': e.preventDefault(); handleAction('toggleRulers'); break;
          case 'x': e.preventDefault(); handleAction('cut');  break;
          case 'c': e.preventDefault(); handleAction('copy'); break;
          case 'v': e.preventDefault(); handleAction('paste'); break;
        }
        return;
      }
      switch (e.key.toLowerCase()) {
        case 'v': activateTool('move');       break;
        case 'm': activateTool('select');     break;
        case 'l': activateTool('lasso');      break;
        case 'b': activateTool('brush');      break;
        case 'e': activateTool('eraser');     break;
        case 'g': activateTool('fill');       break;
        case 'i': activateTool('eyedropper'); break;
        case 'c': activateTool('crop');       break;
        case 't': activateTool('text');       break;
        case 'u': activateTool('shape');      break;
        case 'z': activateTool('zoom');       break;
        case 'h': activateTool('hand');       break;
        case '[': adjustBrush(-5); break;
        case ']': adjustBrush(+5); break;
        case 'escape': Tools.clearSelection(); break;
        case 'd': ColorWheel.resetColors(); break;
        case 'x': ColorWheel.swapColors(); break;
      }
    });
    document.addEventListener('keyup', e => Canvas.onKeyUp(e));
  }

  function activateTool(name) {
    document.querySelectorAll('.tool-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tool === name);
    });
    Tools.setTool(name);
  }

  function adjustBrush(delta) {
    const el = document.getElementById('brush-size');
    el.value = Utils.clamp(parseInt(el.value) + delta, 1, 300);
    document.getElementById('brush-size-val').textContent = el.value;
  }

  return {
    initPanels, initMenubar, initActions, initToolbar, initBrushControls,
    initAdjustments, initModals, initKeyboard,
    renderLayersList, renderHistory,
    updateCoords, updateStatus, updateCursorForTool,
    showShapeOptions, openTextModal,
    openModal, closeModal
  };
})();