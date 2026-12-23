// ─── Tool Engine ───────────────────────────────────────────────────────────

const Tools = (() => {

  let activeTool = 'move';
  let drag = null;               // estado del arrastre en curso
  let poly = null;               // lazo poligonal en curso
  let crop = null;               // { x, y, w, h } caja de recorte pendiente
  let tf = null;                 // transformación libre en curso
  let textEdit = null;           // edición de texto en el lienzo
  let lastPaint = null;          // último punto pintado (Mayús+clic = línea recta)
  let antsOff = { x: 0, y: 0 };
  let clipboard = null;          // { canvas, x, y }
  let lastTf = null;             // última transformación (Transformar otra vez)
  let histSrc = 0;               // estado de origen del pincel de historia
  let ruler = null;              // { a, b } regla
  let pcrop = null;              // 4 esquinas del recorte con perspectiva

  const opts = {
    size: 30, hardness: 80, opacity: 100, flow: 100, blend: 'source-over', spacing: 20,
    selMode: 'new', feather: 0, tolerance: 32, contiguous: true, sampleAll: false,
    gradType: 'linear', gradMode: 'fgbg', gradReverse: false, gradOpacity: 100,
    strength: 50, range: 'midtones', spongeMode: 'desaturate', aligned: true,
    shapeType: 'rect', shapeFill: true, shapeStroke: false, strokeWidth: 4, radius: 24, sides: 6,
    autoSelect: false, font: 'Geist', fontSize: 64, bold: false, italic: false, align: 'left',
    eyeSample: 'all', eyeSize: 1,
    gradStops: [[0, '#2b1055', 1], [0.45, '#d53a6d', 1], [0.75, '#ff8a3d', 1], [1, '#ffe29a', 1]],
    shapeMode: 'shape', penMode: 'path', dash: 0, cropRatio: 'free',
    tip: 'round', angle: 0, roundness: 100, count: 1, scatter: 0, sizeJitter: 0, angleJitter: 0, opacityJitter: 0, colorJitter: 0, followDir: false, smoothing: 10, symmetry: 'none', penSize: true, penOpacity: false,
    pattern: 'dots', wet: 50, sampleOnce: false, darken: 50, tracking: 0, leading: 1.2,
  };

  const KIND = {
    brush: 'paint', pencil: 'pencil', eraser: 'erase', clone: 'clone', dodge: 'dodge', burn: 'burn', sponge: 'sponge', blur: 'blur', sharpen: 'sharpen', smudge: 'smudge',
    mixer: 'mixer', replace: 'replace', bgeraser: 'bgerase', history: 'history', patstamp: 'pattern', heal: 'heal', spot: 'spot',
  };
  const PAINT = Object.keys(KIND), ROUND = [...PAINT, 'quick', 'redeye'];
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ─────────────────────────────────────────────────────────────────────────
  function setTool(name) {
    if (tf && name !== activeTool) commitTransform();
    if (textEdit) finishText(true);
    if (poly && name !== activeTool) poly = null;
    if (crop && name !== 'crop') crop = null;
    if (name !== 'pcrop') pcrop = null;
    if (Paths.TOOLS.includes(activeTool) && name !== activeTool) Paths.finish();
    SmartSel.magnetEnd();
    activeTool = name;
    drag = null;
    UI.updateCursorForTool(name);
    UI.updateStatus();
    UI.renderOptions(name);
  }
  function getTool() { return activeTool; }

  function canvasCoords(e) {
    const rect = Canvas.getOverlay().getBoundingClientRect();
    const z = Canvas.getZoom();
    return { x: (e.clientX - rect.left) / z, y: (e.clientY - rect.top) / z };
  }
  function selModeFrom(e) {
    if (e.shiftKey && e.altKey) return 'intersect';
    if (e.shiftKey) return 'add';
    if (e.altKey) return 'subtract';
    return opts.selMode;
  }
  const editable = silent => Layers.paintable(silent);
  const insideSel = p => Selection.has() && Selection.getMask().getContext('2d').getImageData(Math.floor(p.x), Math.floor(p.y), 1, 1).data[3] > 100;
  // color de pintura (en un canal suelto se pinta con su luminosidad)
  const fg = () => Channels.isSingle() ? lumColor(ColorWheel.getFgColor()) : ColorWheel.getFgColor();
  const rec = (...a) => typeof Actions !== 'undefined' && Actions.rec(...a);
  function selOp(name, ...args) { Selection[name](...args); rec('sel', [name, ...args]); }
  function copyCanvas(c) { const o = nc(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); return o; }

  // ═════════════════════════════════════════════════════════════════════════
  function onPointerDown(e) {
    pointerDown(e);
    if (drag && drag.kind !== 'pan' && drag.kind !== 'guide') Canvas.setLive([Layers.getActive().id, ...Layers.leaves().map(l => l.id), ...(tf ? tf.items.filter(i => i.l).map(i => i.l.id) : [])]);
  }
  function pointerDown(e) {
    if (e.button === 1 || Canvas.isSpaceHeld() || activeTool === 'hand') { drag = { kind: 'pan', cx: e.clientX, cy: e.clientY }; return; }
    if (e.button !== 0) return;
    const p = canvasCoords(e);
    const { x, y } = p;
    Canvas.setPointer(x, y, true);

    if (tf) { transformDown(e, p); return; }
    if (textEdit) { if (!insideTextBox(p)) finishText(true); return; }
    if (activeTool === 'move') { const g = Guides.near(p, 4 / Canvas.getZoom()); if (g) { Guides.startMove(g); drag = { kind: 'guide' }; return; } }
    if (Paths.TOOLS.includes(activeTool)) { Paths.down(activeTool, e, p); drag = { kind: 'path' }; return; }

    switch (activeTool) {
      case 'marquee': case 'ellipse':
        drag = { kind: 'marquee', x0: x, y0: y, x, y, mode: selModeFrom(e), shiftAtStart: e.shiftKey };
        break;
      case 'lasso':
        drag = { kind: 'lasso', pts: [p], mode: selModeFrom(e) };
        break;
      case 'polylasso': case 'maglasso':
        if (!poly) { poly = { pts: [p], mode: selModeFrom(e), mag: activeTool === 'maglasso' }; if (poly.mag) { SmartSel.magnetStart(); poly.pts = [SmartSel.magnetPath(p, p).at(-1)]; poly.anchor = poly.pts[0]; } }
        else {
          const first = poly.pts[0];
          if (poly.pts.length > 2 && Math.hypot(first.x - x, first.y - y) * Canvas.getZoom() < 8) closePoly();
          else if (poly.mag) { const seg = SmartSel.magnetPath(poly.anchor, p); poly.pts.push(...seg); poly.anchor = seg.at(-1); poly.live = null; }
          else poly.pts.push(p);
        }
        break;
      case 'row': case 'col': { const { width: W, height: H } = Layers.getSize(); activeTool === 'row' ? selOp('rect', 0, Math.floor(y), W, 1, selModeFrom(e), 0) : selOp('rect', Math.floor(x), 0, 1, H, selModeFrom(e), 0); break; }
      case 'wand':
        selOp('magicWand', x, y, { tolerance: opts.tolerance, contiguous: opts.contiguous, sampleAll: opts.sampleAll, mode: selModeFrom(e), feather: opts.feather });
        break;
      case 'quick': SmartSel.quickStart(x, y, selModeFrom(e)); drag = { kind: 'quick' }; break;
      case 'object': drag = { kind: 'marquee', object: true, x0: x, y0: y, x, y, mode: selModeFrom(e), shiftAtStart: e.shiftKey }; break;
      case 'patch': case 'camove':
        if (!insideSel(p)) { drag = { kind: 'lasso', pts: [p], mode: selModeFrom(e) }; break; }
        if (!editable()) return;
        { const t = Layers.getEditCanvas(), b = copyCanvas(t); drag = { kind: 'patch', x0: x, y0: y, dx: 0, dy: 0, target: t, base: b }; }
        break;
      case 'redeye': if (editable()) { const n = Heal.redEye(Layers.getEditCanvas(), x, y, opts.size / 2, opts.darken); if (n) { Canvas.composite(); Layers.commit('Ojos rojos'); } else UI.toast('No se ha encontrado rojo en esa zona'); } break;
      case 'mageraser': magicErase(x, y); break;
      case 'ruler': ruler = { a: p, b: p }; drag = { kind: 'ruler' }; break;
      case 'pcrop':
        if (pcrop) { const t = 10 / Canvas.getZoom(), i = pcrop.findIndex(q => Math.hypot(q.x - x, q.y - y) < t); if (i >= 0) { drag = { kind: 'pcrop', i }; break; } }
        pcrop = [p, { ...p }, { ...p }, { ...p }]; drag = { kind: 'pcrop', rect: p };
        break;
      case 'move': moveDown(e, p); break;
      case 'crop':
        if (crop) { const h = cropHandles().find(q => Math.abs(q.x - x) < 8 / Canvas.getZoom() && Math.abs(q.y - y) < 8 / Canvas.getZoom()); if (h) { drag = { kind: 'crophandle', u: h.u, v: h.v, s: { ...crop } }; break; } }
        if (crop && inRect(p, crop)) drag = { kind: 'cropmove', ox: x - crop.x, oy: y - crop.y };
        else { crop = { x, y, w: 0, h: 0 }; drag = { kind: 'crop', x0: x, y0: y }; }
        break;
      case 'eyedropper': pickColor(x, y, e.altKey); drag = { kind: 'eye', alt: e.altKey }; break;
      case 'fill': bucket(x, y); break;
      case 'gradient':
        if (!editable()) return;
        drag = { kind: 'gradient', x0: x, y0: y, x, y, target: Layers.getEditCanvas(), base: copyCanvas(Layers.getEditCanvas()) };
        break;
      case 'text': case 'vtext': textDown(p); break;
      case 'shape':
        drag = { kind: 'shape', x0: x, y0: y, x, y };
        break;
      case 'zoom': {
        const r = Canvas.getViewport().getBoundingClientRect();
        Canvas.zoom(e.altKey ? -1 : 1, e.clientX - r.left, e.clientY - r.top);
        break;
      }
      default:
        if (PAINT.includes(activeTool)) paintDown(e, p);
    }
  }

  function onPointerMove(e) {
    const p = canvasCoords(e);
    const { x, y } = p;
    Canvas.setPointer(x, y, true);
    UI.updateCoords(Math.round(x), Math.round(y));
    if (!drag) {
      if (activeTool === 'pen') Paths.hover(p);
      if (poly?.mag) { poly.live = SmartSel.magnetPath(poly.anchor, p); if (poly.live.length > 70) { const cutAt = poly.live.length - 25; poly.pts.push(...poly.live.slice(0, cutAt)); poly.anchor = poly.live[cutAt - 1]; poly.live = poly.live.slice(cutAt); } }
      return;
    }
    switch (drag.kind) {
      case 'guide': Guides.drag(p); break;
      case 'path': Paths.move(e, p); break;
      case 'quick': { const l = drag.last || p, d = Math.hypot(x - l.x, y - l.y); if (!drag.last || d > opts.size / 5) { SmartSel.quickDab(x, y); drag.last = p; } break; }
      case 'ruler': ruler.b = e.shiftKey ? (a => { const an = Math.round(Math.atan2(y - a.y, x - a.x) / (Math.PI / 4)) * Math.PI / 4, l = Math.hypot(x - a.x, y - a.y); return { x: a.x + Math.cos(an) * l, y: a.y + Math.sin(an) * l }; })(ruler.a) : p; UI.updateRuler(ruler); break;
      case 'patch': patchMove(p); break;
      case 'textbox': drag.x = x; drag.y = y; break;
      case 'pcrop': if (drag.rect) pcrop = [drag.rect, { x, y: drag.rect.y }, p, { x: drag.rect.x, y }]; else pcrop[drag.i] = p; break;
      case 'crophandle': {
        const c = { ...drag.s }, r = cropRatio(); let x1 = c.x + c.w, y1 = c.y + c.h;
        if (drag.u < 0) c.x = x; if (drag.u > 0) x1 = x; if (drag.v < 0) c.y = y; if (drag.v > 0) y1 = y; c.w = x1 - c.x; c.h = y1 - c.y;
        if (r) { if (drag.u) { const h = Math.abs(c.w) / r * Math.sign(c.h || 1); if (drag.v < 0) c.y = y1 - h; c.h = h; } else { c.w = Math.abs(c.h) * r; } } crop = c; break;
      }
      case 'pan': Canvas.pan(e.clientX - drag.cx, e.clientY - drag.cy); drag.cx = e.clientX; drag.cy = e.clientY; break;
      case 'marquee': {
        let dx = x - drag.x0, dy = y - drag.y0;
        if (e.shiftKey && !drag.shiftAtStart) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
        if (e.altKey && drag.mode === 'new') { drag.center = true; } else drag.center = false;
        drag.x = drag.x0 + dx; drag.y = drag.y0 + dy;
        break;
      }
      case 'lasso': drag.pts.push(p); break;
      case 'move': moveDrag(e, p); break;
      case 'transform': transformDrag(e, p); break;
      case 'crop': { const r = cropRatio(); let w = x - drag.x0, h = y - drag.y0; if (r) h = Math.sign(h || 1) * Math.abs(w) / r; crop = { x: drag.x0, y: drag.y0, w, h }; break; }
      case 'cropmove': crop.x = x - drag.ox; crop.y = y - drag.oy; break;
      case 'eye': pickColor(x, y, drag.alt); break;
      case 'gradient': {
        let tx = x, ty = y;
        if (e.shiftKey) { const a = Math.round(Math.atan2(y - drag.y0, x - drag.x0) / (Math.PI / 4)) * Math.PI / 4, d = Math.hypot(x - drag.x0, y - drag.y0); tx = drag.x0 + Math.cos(a) * d; ty = drag.y0 + Math.sin(a) * d; }
        drag.x = tx; drag.y = ty; renderGradient(); break;
      }
      case 'shape': drag.x = x; drag.y = y; drag.shift = e.shiftKey; break;
      case 'paint': { const ev = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (ev.length ? ev : [e]).forEach(c => { const q = canvasCoords(c), pr = c.pointerType === 'pen' ? c.pressure || 1 : 1; Brush.move(q.x, q.y, pr); drag.pts.push([Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10]); }); break; }
    }
  }

  function onPointerUp(e) {
    if (!drag) return;
    const p = canvasCoords(e);
    const d = drag; drag = null;
    switch (d.kind) {
      case 'marquee': {
        let { x0, y0, x, y } = d;
        let w = x - x0, h = y - y0;
        if (d.center) { x0 -= w; y0 -= h; w *= 2; h *= 2; }
        if (Math.abs(w) < 2 && Math.abs(h) < 2) { if (d.mode === 'new') Selection.clear(); break; }
        if (d.object) { if (w < 0) { x0 += w; w = -w; } if (h < 0) { y0 += h; h = -h; } Heal.busy('Buscando el objeto…', () => SmartSel.object(x0, y0, w, h, d.mode)); break; }
        selOp(activeTool === 'ellipse' ? 'ellipse' : 'rect', x0, y0, w, h, d.mode, opts.feather);
        break;
      }
      case 'lasso': if (d.pts.length > 2) selOp('polygon', d.pts, d.mode, opts.feather); else if (d.mode === 'new') Selection.clear(); break;
      case 'guide': Guides.drop(); break;
      case 'path': Paths.up(); break;
      case 'quick': SmartSel.quickEnd(); break;
      case 'ruler': if (Math.hypot(ruler.a.x - ruler.b.x, ruler.a.y - ruler.b.y) < 2) ruler = null; UI.renderOptions('ruler'); break;
      case 'patch': patchUp(d); break;
      case 'textbox': newText(d); break;
      case 'pcrop': if (d.rect && Math.hypot(pcrop[2].x - pcrop[0].x, pcrop[2].y - pcrop[0].y) < 5) pcrop = null; break;
      case 'crophandle': normalize(crop); break;
      case 'transform': break;
      case 'crop': if (Math.abs(crop.w) < 3 || Math.abs(crop.h) < 3) crop = null; else normalize(crop); break;
      case 'gradient': if (Math.hypot(d.x - d.x0, d.y - d.y0) > 1) { renderGradient(d); Layers.markEdited(); Layers.commit('Degradado'); } break;
      case 'shape': commitShape(d); break;
      case 'paint': {
        const heavy = activeTool === 'spot' || activeTool === 'heal', end = () => { const label = Brush.end(); if (label) { Layers.commit(label); rec('stroke', { tool: activeTool, opts: JSON.parse(JSON.stringify(opts)), color: ColorWheel.getFgColor(), pts: d.pts }); } };
        heavy ? Heal.busy('Reparando…', end) : end(); break;
      }
    }
    void p;
  }

  function onDblClick(e) {
    if (poly) { closePoly(); return; }
    if (pcrop) { applyPerspectiveCrop(); return; }
    if (crop) { applyCrop(); return; }
    if (tf) { commitTransform(); return; }
    if (activeTool === 'hand') Canvas.zoomFit();
    if (activeTool === 'zoom') Canvas.zoomTo(1);
    void e;
  }

  // ── Pintura ───────────────────────────────────────────────────────────────
  function paintDown(e, p) {
    if (e.altKey && (activeTool === 'clone' || activeTool === 'heal')) { Brush.setCloneSource(p.x, p.y); return; }
    if (e.altKey && ['brush', 'pencil', 'mixer', 'replace'].includes(activeTool)) { pickColor(p.x, p.y, false); drag = { kind: 'eye', alt: false }; return; }
    const o = { ...opts, color: ColorWheel.getFgColor(), pressure: e.pointerType === 'pen' ? e.pressure : 1, kind: KIND[activeTool] };
    if (activeTool === 'eraser') o.blend = 'source-over';
    if (e.shiftKey && lastPaint) {
      const label = Brush.line(lastPaint.x, lastPaint.y, p.x, p.y, o);
      if (label) Layers.commit(label);
      lastPaint = p;
      return;
    }
    if (Brush.begin(KIND[activeTool], p.x, p.y, o)) { drag = { kind: 'paint', pts: [[p.x, p.y]] }; lastPaint = p; }
  }

  // ── Mover ─────────────────────────────────────────────────────────────────
  const isShown = l => l.visible && (l.group == null || isShown(Layers.byId(l.group)));
  function layerAt(p) {
    const all = Layers.getAll(), x = Math.floor(p.x), y = Math.floor(p.y);
    for (let i = all.length - 1; i >= 0; i--) { const l = all[i]; if (l.kind === 'group' || l.adj || l.gen || !isShown(l)) continue; if ((l.display || l.canvas).getContext('2d').getImageData(x, y, 1, 1).data[3] > 10) return i; }
    return -1;
  }
  function moveDown(e, p) {
    if (opts.autoSelect !== (e.ctrlKey || e.metaKey)) { const i = layerAt(p); if (i >= 0 && !Layers.isSelected(Layers.getAll()[i])) e.shiftKey ? Layers.selectLayer(i, 'toggle') : Layers.setActive(i); }
    const m = startMove(e.altKey); if (m) drag = { ...m, kind: 'move', x0: p.x, y0: p.y };
  }
  const bgOf = m => { const d = m.getContext('2d').getImageData(0, 0, 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`; };
  // qué se mueve: píxeles seleccionados, una máscara/canal, o capas enteras
  function startMove(alt) {
    const hasSel = Selection.has() && Layers.paintable(true);
    if (hasSel) {
      const target = Layers.getEditCanvas(), base = copyCanvas(target), floating = copyCanvas(base), hole = copyCanvas(base);
      const f = floating.getContext('2d'); f.globalCompositeOperation = 'destination-in'; f.drawImage(Selection.getMask(), 0, 0);
      const h = hole.getContext('2d'); h.globalCompositeOperation = 'destination-out'; h.drawImage(Selection.getMask(), 0, 0);
      if (Layers.getEditTarget() === 'mask') { h.globalCompositeOperation = 'destination-over'; h.fillStyle = '#000'; h.fillRect(0, 0, hole.width, hole.height); }
      return { target, base, floating, hole, dx: 0, dy: 0, dup: alt };
    }
    if (Layers.getEditTarget() === 'mask' && !Layers.getActive().adj) { const target = Layers.getEditCanvas(); return { maskOnly: target, base: copyCanvas(target), bg: bgOf(target), dx: 0, dy: 0 }; }
    if (alt) Layers.duplicateLayer();
    const list = Layers.leaves().filter(l => !l.locked); if (!list.length) { UI.toast('La capa está bloqueada'); return null; }
    const items = list.map(l => ({ l, base: l.kind === 'group' || l.adj || l.gen ? null : copyCanvas(l.canvas), disp: l.display, mask: l.mask && (l.maskLinked || l.adj || l.gen) ? copyCanvas(l.mask) : null, bg: l.mask ? bgOf(l.mask) : null }));
    const box = unionBounds(items.filter(i => i.base).map(i => Warp.alphaBounds(i.disp || i.base)));
    const others = box ? Layers.getAll().filter(l => !list.includes(l) && l.kind !== 'group' && !l.adj && !l.gen && isShown(l)).slice(-8).map(l => Warp.alphaBounds(l.canvas)).filter(b => b && b.w < l0().width) : [];
    return { items, box, others, dx: 0, dy: 0 };
  }
  const l0 = () => Layers.getSize();
  function unionBounds(bs) { bs = bs.filter(Boolean); if (!bs.length) return null; const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y)); return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y }; }
  function moveDrag(e, p) {
    let dx = p.x - drag.x0, dy = p.y - drag.y0;
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    if (drag.box && !e.ctrlKey) { const s = Guides.snapBox({ ...drag.box, x: drag.box.x + dx, y: drag.box.y + dy }, drag.others); if (!e.shiftKey || dx) dx += s.dx; if (!e.shiftKey || dy) dy += s.dy; }
    drag.dx = Math.round(dx); drag.dy = Math.round(dy);
    applyMove(drag);
  }
  const shiftTo = (target, src, dx, dy, bg) => { const t = target.getContext('2d'); t.save(); t.globalCompositeOperation = 'copy'; t.drawImage(src, dx, dy); if (bg) { t.globalCompositeOperation = 'destination-over'; t.fillStyle = bg; t.fillRect(0, 0, target.width, target.height); } t.restore(); };
  function applyMove(m) {
    if (m.floating) {
      shiftTo(m.target, m.dup ? m.base : m.hole, 0, 0); m.target.getContext('2d').drawImage(m.floating, m.dx, m.dy);
      antsOff = { x: m.dx, y: m.dy }; Layers.markEdited();
    } else if (m.maskOnly) { shiftTo(m.maskOnly, m.base, m.dx, m.dy, m.bg); Layers.markEdited(); }
    else m.items.forEach(i => {
      if (i.base) shiftTo(i.l.canvas, i.base, m.dx, m.dy);
      if (i.disp) { i.l.display = nc(i.disp.width, i.disp.height); i.l.display.getContext('2d').drawImage(i.disp, m.dx, m.dy); }
      if (i.mask) { shiftTo(i.l.mask, i.mask, m.dx, m.dy, i.bg); i.l.maskDirty = true; }
    });
    Canvas.composite();
  }
  function finishMove(m, label = 'Mover') {
    antsOff = { x: 0, y: 0 }; Guides.endSnap();
    if (!m.dx && !m.dy) return;
    if (m.floating) Selection.offset(m.dx, m.dy);
    // las capas vivas se vuelven a generar en su nueva posición (sin perder lo que quedó fuera)
    (m.items || []).forEach(i => { if (Layers.isLive(i.l) && i.base) { Layers.mapLive(i.l, (x, y) => ({ x: x + m.dx, y: y + m.dy })); Layers.render(i.l); } });
    Canvas.composite(); if (label) Layers.commit(label);
  }
  function nudge(dx, dy) {
    if (tf) { moveTf(dx, dy); renderTransform(); return; }
    const m = startMove(false); if (!m) return;
    m.dx = dx; m.dy = dy; applyMove(m); finishMove(m);
  }
  // alinear y distribuir las capas seleccionadas
  function align(k) {
    const tops = Layers.topSelected().filter(l => !l.locked), act = Layers.getActive(), keep = Layers.getSelected().map(l => l.id);
    const its = tops.map(l => ({ l, b: unionBounds((l.kind === 'group' ? Layers.descendants(l) : [l]).filter(q => q.kind !== 'group' && !q.adj && !q.gen).map(q => Warp.alphaBounds(q.display || q.canvas))) })).filter(i => i.b);
    if (!its.length) return UI.toast('No hay contenido que alinear');
    const { width, height } = Layers.getSize(), ref = Selection.bounds() || (its.length > 1 ? unionBounds(its.map(i => i.b)) : { x: 0, y: 0, w: width, h: height });
    const mv = [];
    if (k === 'dh' || k === 'dv') {
      if (its.length < 3) return UI.toast('Selecciona tres o más capas para distribuirlas');
      const a = k === 'dh' ? 'x' : 'y', w = k === 'dh' ? 'w' : 'h', c = i => i.b[a] + i.b[w] / 2; its.sort((p, q) => c(p) - c(q)); const c0 = c(its[0]), c1 = c(its.at(-1));
      its.forEach((i, n) => { const d = Math.round(c0 + (c1 - c0) * n / (its.length - 1) - c(i)); mv.push([i.l, k === 'dh' ? d : 0, k === 'dv' ? d : 0]); });
    } else its.forEach(({ l, b }) => mv.push([l,
      k === 'l' ? ref.x - b.x : k === 'r' ? ref.x + ref.w - b.x - b.w : k === 'c' ? Math.round(ref.x + ref.w / 2 - b.x - b.w / 2) : 0,
      k === 't' ? ref.y - b.y : k === 'b' ? ref.y + ref.h - b.y - b.h : k === 'm' ? Math.round(ref.y + ref.h / 2 - b.y - b.h / 2) : 0]));
    const sel = Selection.has() ? Selection.snapshot() : null; if (sel) Selection.clear();
    mv.forEach(([l, dx, dy]) => { if (!dx && !dy) return; Layers.setActive(Layers.getAll().indexOf(l)); const m = startMove(false); if (!m) return; m.dx = dx; m.dy = dy; applyMove(m); finishMove(m, null); });
    if (sel) Selection.restore(sel);
    Layers.setActive(Layers.getAll().indexOf(act)); keep.forEach(id => { const i = Layers.getAll().findIndex(l => l.id === id); if (i >= 0 && !Layers.isSelected(Layers.getAll()[i])) Layers.selectLayer(i, 'toggle'); });
    Layers.commit(k[0] === 'd' ? 'Distribuir' : 'Alinear');
  }

  // ── Parche y mover con detección de contenido ─────────────────────────────
  function patchMove(p) {
    drag.dx = Math.round(p.x - drag.x0); drag.dy = Math.round(p.y - drag.y0); const { target, base, dx, dy } = drag, w = base.width, h = base.height, c = nc(w, h), x = c.getContext('2d'), mv = activeTool === 'camove';
    x.drawImage(Selection.getMask(), mv ? dx : 0, mv ? dy : 0); x.globalCompositeOperation = 'source-in'; x.drawImage(base, mv ? dx : -dx, mv ? dy : -dy);
    shiftTo(target, base, 0, 0); target.getContext('2d').drawImage(c, 0, 0); antsOff = { x: dx, y: dy }; Layers.markEdited(); Canvas.composite();
  }
  function patchUp(d) {
    antsOff = { x: 0, y: 0 }; const { target, base, dx, dy } = d, w = base.width, h = base.height, mv = activeTool === 'camove'; shiftTo(target, base, 0, 0); if (!dx && !dy) { Canvas.composite(); return; }
    Heal.busy(mv ? 'Moviendo el contenido…' : 'Aplicando parche…', () => {
      const soft = nc(w, h), sc = soft.getContext('2d'); sc.filter = 'blur(1.5px)'; sc.drawImage(Selection.getMask(), 0, 0); const src = nc(w, h);
      if (mv) { const full = nc(w, h), fc = full.getContext('2d'); fc.filter = 'blur(2px)'; fc.drawImage(Selection.getMask(), 0, 0); fc.filter = 'none'; fc.drawImage(Selection.getMask(), 0, 0); Heal.fill(target, full); src.getContext('2d').drawImage(base, dx, dy); const m = nc(w, h); m.getContext('2d').drawImage(soft, dx, dy); Heal.seamless(target, src, m); Selection.offset(dx, dy); }
      else { src.getContext('2d').drawImage(base, -dx, -dy); Heal.seamless(target, src, soft); }
      Layers.markEdited(); Canvas.composite(); Layers.commit(mv ? 'Mover con detección de contenido' : 'Parche');
    });
  }
  function magicErase(x, y) {
    if (!editable()) return; const m = floodMask(x, y); if (!m) return; const t = Layers.getEditCanvas();
    Selection.apply(t, c => { c.save(); c.globalAlpha = opts.opacity / 100; c.globalCompositeOperation = Layers.getEditTarget() === 'mask' ? 'source-over' : 'destination-out'; c.drawImage(m, 0, 0); c.restore(); }); Layers.markEdited(); Canvas.composite(); Layers.commit('Borrador mágico');
  }

  // ── Cuentagotas / bote ────────────────────────────────────────────────────
  function pickColor(x, y, toBg) {
    x = Math.floor(x); y = Math.floor(y);
    const src = opts.eyeSample === 'layer' ? Layers.pixelSource() : Canvas.getMain(), n = +opts.eyeSize || 1;
    if (x < 0 || y < 0 || x >= src.width || y >= src.height) return;
    const q = src.getContext('2d').getImageData(x - (n >> 1), y - (n >> 1), n, n).data, p = [0, 0, 0, 0];
    for (let i = 0; i < q.length; i += 4) { const a = q[i + 3]; p[0] += q[i] * a; p[1] += q[i + 1] * a; p[2] += q[i + 2] * a; p[3] += a; }
    if (p[3] === 0) return; for (let i = 0; i < 3; i++) p[i] = Math.round(p[i] / p[3]);
    const hex = Utils.rgbToHex(p[0], p[1], p[2]);
    if (toBg) ColorWheel.setBgHex ? ColorWheel.setBgHex(hex) : null; else ColorWheel.setFgHex(hex);
    UI.updateStatus();
  }

  function floodMask(x, y) {
    const target = Layers.getEditCanvas();
    const { width: w, height: h } = target;
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return null;
    const img = opts.sampleAll ? Canvas.flattenedImageData() : target.getContext('2d').getImageData(0, 0, w, h);
    const d = img.data, i0 = (y * w + x) * 4, tol = opts.tolerance;
    const tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2], ta = d[i0 + 3];
    const match = i => Math.abs(d[i] - tr) <= tol && Math.abs(d[i + 1] - tg) <= tol && Math.abs(d[i + 2] - tb) <= tol && Math.abs(d[i + 3] - ta) <= tol;
    const out = new ImageData(w, h), o = out.data;
    if (opts.contiguous) {
      const seen = new Uint8Array(w * h), st = [x, y];
      while (st.length) {
        const cy = st.pop(), cx = st.pop(); let lx = cx, rx = cx;
        while (lx >= 0 && !seen[cy * w + lx] && match((cy * w + lx) * 4)) lx--; lx++;
        while (rx < w && !seen[cy * w + rx] && match((cy * w + rx) * 4)) rx++;
        for (let px = lx; px < rx; px++) {
          const q = cy * w + px; seen[q] = 1; o[q * 4 + 3] = 255;
          if (cy > 0 && !seen[q - w] && match((q - w) * 4)) st.push(px, cy - 1);
          if (cy < h - 1 && !seen[q + w] && match((q + w) * 4)) st.push(px, cy + 1);
        }
      }
    } else for (let q = 0; q < w * h; q++) if (match(q * 4)) o[q * 4 + 3] = 255;
    const m = nc(w, h); m.getContext('2d').putImageData(out, 0, 0);
    return m;
  }
  function bucket(x, y) {
    if (!editable()) return;
    const m = floodMask(x, y); if (!m) return;
    const target = Layers.getEditCanvas();
    const col = nc(target.width, target.height), c = col.getContext('2d');
    if (opts.fillWith === 'pattern') c.drawImage(Patterns.tile(opts.pattern, col.width, col.height), 0, 0);
    else { c.fillStyle = Layers.getEditTarget() === 'mask' ? lumColor(ColorWheel.getFgColor()) : fg(); c.fillRect(0, 0, col.width, col.height); }
    c.globalCompositeOperation = 'destination-in'; c.drawImage(m, 0, 0);
    Selection.apply(target, t => { t.save(); t.globalAlpha = opts.opacity / 100; t.globalCompositeOperation = Layers.getActive().lockAlpha ? 'source-atop' : opts.blend; t.drawImage(col, 0, 0); t.restore(); });
    Layers.markEdited();
    Canvas.composite();
    Layers.commit('Bote de pintura');
  }
  const lumColor = hex => { const { r, g, b } = Utils.parseColor(hex); const v = Math.round(0.299 * r + 0.587 * g + 0.114 * b); return `rgb(${v},${v},${v})`; };

  // ── Degradado ─────────────────────────────────────────────────────────────
  const hex6 = c => { const { r, g, b } = Utils.parseColor(c); return '#' + Utils.rgbToHex(r, g, b); };
  function gradientStops() {
    const A = hex6(ColorWheel.getFgColor()), B = hex6(ColorWheel.getBgColor()), mode = opts.gradMode;
    const st = mode === 'custom' ? opts.gradStops : mode === 'bw' ? [[0, '#000000', 1], [1, '#ffffff', 1]] : mode === 'fgtrans' ? [[0, A, 1], [1, A, 0]] : [[0, A, 1], [1, B, 1]];
    return Layers.getEditTarget() === 'mask' || Channels.isSingle() ? st.map(([p, c, a]) => [p, hex6(lumColor(c)), a]) : st;
  }
  function renderGradient(d = drag) {
    if (!d) return;
    const { target, base, x0, y0, x, y } = d;
    const g = nc(target.width, target.height);
    Gradients.paint(g.getContext('2d'), g.width, g.height, opts.gradType, x0, y0, x, y, gradientStops(), opts.gradReverse);
    const t = target.getContext('2d');
    t.save(); t.globalCompositeOperation = 'copy'; t.drawImage(base, 0, 0); t.restore();
    Selection.apply(target, c => { c.save(); c.globalAlpha = opts.gradOpacity / 100; c.globalCompositeOperation = Layers.getActive().lockAlpha ? 'source-atop' : opts.blend; c.drawImage(g, 0, 0); c.restore(); });
    if (Layers.getEditTarget() === 'mask') Layers.markEdited();
    Canvas.composite();
  }

  // ── Formas (cada forma crea su propia capa, como las capas de forma) ──────
  const SHAPES = { rect: 'Rectángulo', rounded: 'Rectángulo redondeado', ellipse: 'Elipse', triangle: 'Triángulo', polygon: 'Polígono', star: 'Estrella', line: 'Línea', arrow: 'Flecha', ring: 'Anillo', heart: 'Corazón', drop: 'Gota', bubble: 'Bocadillo', cross: 'Cruz', bolt: 'Rayo', moon: 'Luna', check: 'Marca' };
  function shapeSubs(d) {
    let w = d.x - d.x0, h = d.y - d.y0; const t = opts.shapeType, line = t === 'line' || t === 'arrow';
    if (d.shift) { if (line) { const a = Math.round(Math.atan2(h, w) / (Math.PI / 4)) * Math.PI / 4, l = Math.hypot(w, h); w = Math.cos(a) * l; h = Math.sin(a) * l; } else { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; } }
    if (t === 'line') return [Paths.line({ x: d.x0, y: d.y0 }, { x: d.x0 + w, y: d.y0 + h })];
    if (t === 'arrow') {
      const l = Math.hypot(w, h) || 1, u = opts.strokeWidth / 2, H = Math.min(l, Math.max(opts.strokeWidth * 3, l * 0.16)), k = H * 0.55, pt = (a, b) => ({ x: d.x0 + w / l * a - h / l * b, y: d.y0 + h / l * a + w / l * b });
      return [{ closed: true, pts: [pt(0, -u), pt(l - H, -u), pt(l - H, -k), pt(l, 0), pt(l - H, k), pt(l - H, u), pt(0, u)].map(q => ({ ...q, ix: q.x, iy: q.y, ox: q.x, oy: q.y })) }];
    }
    return Paths.shape(t, Math.min(d.x0, d.x0 + w), Math.min(d.y0, d.y0 + h), Math.abs(w), Math.abs(h), opts);
  }
  function shapeVector(d) {
    const line = opts.shapeType === 'line', arrow = opts.shapeType === 'arrow';
    return { paths: shapeSubs(d), fill: line ? null : opts.shapeFill || arrow ? ColorWheel.getFgColor() : null, stroke: line ? ColorWheel.getFgColor() : opts.shapeStroke && !arrow ? ColorWheel.getBgColor() : null, width: opts.strokeWidth, dash: +opts.dash || 0 };
  }
  function shapePath(c, d) { c.beginPath(); Paths.trace(c, shapeSubs(d)); }
  function paintShape(c, d) {
    const v = shapeVector(d); c.save(); shapePath(c, d); c.lineJoin = 'round'; c.lineCap = 'round';
    if (v.fill) { c.fillStyle = v.fill; c.fill('evenodd'); } if (v.stroke) { c.strokeStyle = v.stroke; c.lineWidth = v.width; if (v.dash) c.setLineDash([v.dash, v.dash]); c.stroke(); } c.restore();
  }
  function commitShape(d) {
    if (Math.hypot(d.x - d.x0, d.y - d.y0) < 2) return;
    const name = SHAPES[opts.shapeType];
    if (opts.shapeMode === 'path') { Paths.deselect(); Paths.create(name, shapeSubs(d)); Layers.commit('Trazado: ' + name); return; }
    if (opts.shapeMode === 'pixels') { if (!editable()) return; const t = Layers.getEditCanvas(); Selection.apply(t, c => { c.save(); c.globalAlpha = opts.opacity / 100; c.globalCompositeOperation = opts.blend; paintShape(c, d); c.restore(); }); Layers.markEdited(); }
    else { Paths.deselect(); const l = Layers.addVector(shapeVector(d), name); l.opacity = opts.opacity; }
    Canvas.composite();
    Layers.commit('Forma: ' + name);
  }

  // ── Texto en el lienzo ────────────────────────────────────────────────────
  function textDown(p) {
    const all = Layers.getAll();
    for (let i = all.length - 1; i >= 0; i--) {
      const l = all[i];
      if (l.text && l.visible) { const b = Layers.textBounds(l); if (b && inRect(p, b)) { Layers.setActive(i); startText(l, false); return; } }
    }
    drag = { kind: 'textbox', x0: p.x, y0: p.y, x: p.x, y: p.y };
  }
  function newText(d) {
    const w = Math.abs(d.x - d.x0), boxed = w > 12 && activeTool === 'text', x = boxed ? Math.min(d.x, d.x0) : d.x0, y = boxed ? Math.min(d.y, d.y0) : d.y0;
    const l = Layers.addTextLayer({ content: '', x: Math.round(x), y: Math.round(y + (boxed ? opts.fontSize : opts.fontSize * 0.3)), font: opts.font, size: opts.fontSize, color: hex6(ColorWheel.getFgColor()), bold: opts.bold, italic: opts.italic, align: opts.align === 'justify' && !boxed ? 'left' : opts.align, tracking: opts.tracking, leading: opts.leading, box: boxed ? Math.round(w) : 0, vertical: activeTool === 'vtext' });
    startText(l, true);
  }
  function startText(layer, isNew) {
    const ta = document.createElement('textarea');
    ta.className = 'text-editor';
    ta.value = layer.text.content;
    ta.spellcheck = false;
    document.getElementById('canvas-viewport').appendChild(ta);
    textEdit = { layer, ta, isNew, before: { ...layer.text } };
    positionText();
    ta.addEventListener('input', () => { Layers.updateText(layer, { content: ta.value }); positionText(); });
    ta.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); finishText(false); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finishText(true); }
    });
    setTimeout(() => ta.focus(), 0);
    UI.renderOptions('text');
  }
  function positionText() {
    if (!textEdit) return;
    const { layer, ta } = textEdit, t = layer.text, z = Canvas.getZoom(), m = t.path || t.vertical ? [1, 0, 0, 1] : t.m;
    const b = t.path || t.vertical ? { x: 0, y: -t.size, w: t.size * 6, h: t.size * 3 } : Layers.localBounds(t), o = t.path ? (q => ({ x: q.x, y: q.y }))(Layers.textBounds(layer)) : t;
    const r = Canvas.getOverlay().getBoundingClientRect(), vr = Canvas.getViewport().getBoundingClientRect();
    ta.style.left = (r.left - vr.left + o.x * z) + 'px'; ta.style.top = (r.top - vr.top + o.y * z) + 'px';
    ta.style.transformOrigin = '0 0'; ta.style.transform = `matrix(${m[0]},${m[1]},${m[2]},${m[3]},0,0) translate(${b.x * z - 5}px, ${b.y * z - 1}px)`;
    ta.style.width = (t.box ? t.box * z : Math.max(40, b.w * z + t.size * z)) + 'px';
    ta.style.height = (b.h * z + t.size * z * 0.4) + 'px'; ta.style.whiteSpace = t.box ? 'pre-wrap' : 'pre';
    ta.style.color = t.path || t.vertical ? '#5aa9ff' : 'transparent';
    ta.style.font = `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${t.size * z}px/${t.leading || 1.2} "${t.font}", sans-serif`;
    ta.style.textAlign = t.align;
    ta.style.letterSpacing = (t.tracking || 0) / 1000 * t.size * z + 'px';
  }
  function finishText(keep) {
    if (!textEdit) return;
    const { layer, ta, isNew, before } = textEdit;
    textEdit = null;
    ta.remove();
    const idx = Layers.getAll().indexOf(layer);
    if (!keep) { if (isNew) Layers.deleteLayer(idx); else Layers.updateText(layer, before); }
    else if (!layer.text.content.trim()) { if (idx >= 0) Layers.deleteLayer(idx); }
    else Layers.commit(isNew ? 'Capa de texto' : 'Editar texto');
    Canvas.composite();
  }
  // props: font, fontSize, bold, italic, align y cualquier otro atributo del texto
  function updateTextStyle(props, commit = true) {
    for (const k in props) if (k in opts) opts[k] = props[k];
    const { fontSize, ...map } = props; if (fontSize != null) map.size = fontSize;
    const l = textEdit ? textEdit.layer : Layers.getActive(); if (!l.text) return;
    Layers.updateText(l, map); if (textEdit) positionText(); else if (commit) Layers.commit('Estilo de texto');
  }
  function setTextColor(hex) { const l = textEdit ? textEdit.layer : Layers.getActive(); if (l && l.text) { Layers.updateText(l, { color: hex }); if (!textEdit) Layers.commit('Color de texto'); } }
  function insideTextBox(p) { if (!textEdit) return false; const b = Layers.textBounds(textEdit.layer); return b && inRect(p, { x: b.x - 10, y: b.y - 10, w: b.w + 20, h: b.h + 20 }); }

  // ── Lazo poligonal ────────────────────────────────────────────────────────
  function closePoly() { if (!poly) return; const { pts, mode } = poly; poly = null; SmartSel.magnetEnd(); selOp('polygon', pts, mode, opts.feather); }

  // ── Recorte ───────────────────────────────────────────────────────────────
  const cropRatio = () => { const r = opts.cropRatio, { width, height } = Layers.getSize(); return r === 'free' ? 0 : r === 'orig' ? width / height : (([a, b]) => a / b)(r.split(':').map(Number)); };
  const cropHandles = () => { const c = normalize({ ...crop }); return [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([u, v]) => ({ u, v, x: c.x + c.w * (u + 1) / 2, y: c.y + c.h * (v + 1) / 2 })); };
  function applyPerspectiveCrop() {
    if (!pcrop) return; const q = pcrop; pcrop = null; const L = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const w = Math.round((L(q[0], q[1]) + L(q[3], q[2])) / 2), h = Math.round((L(q[0], q[3]) + L(q[1], q[2])) / 2); if (w < 4 || h < 4) return;
    Layers.perspectiveCrop(q, w, h); Canvas.init(); Layers.commit('Recorte con perspectiva');
  }
  function straighten() { if (!ruler) return UI.toast('Dibuja primero una línea con la regla'); let a = Math.atan2(ruler.b.y - ruler.a.y, ruler.b.x - ruler.a.x) * 180 / Math.PI; a = ((a + 45) % 90 + 90) % 90 - 45; ruler = null; Layers.rotateCanvas(-a); Canvas.init(); Layers.commit('Enderezar'); }
  function applyCrop() {
    if (!crop) return;
    normalize(crop);
    const { width, height } = Layers.getSize();
    const x = Math.max(0, crop.x), y = Math.max(0, crop.y);
    const w = Math.min(width, crop.x + crop.w) - x, h = Math.min(height, crop.y + crop.h) - y;
    crop = null;
    if (w < 1 || h < 1) return;
    Layers.crop(x, y, w, h);
    Canvas.init();
    Layers.commit('Recortar');
  }
  function cropToSelection() { const b = Selection.bounds(); if (!b) return; Layers.crop(b.x, b.y, b.w, b.h); Canvas.init(); Layers.commit('Recortar a la selección'); }
  function trim() {
    const { width: w, height: h } = Layers.getSize();
    const d = Canvas.flattenedImageData().data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1)) { UI.toast('No hay píxeles transparentes que recortar'); return; }
    Layers.crop(x0, y0, x1 - x0 + 1, y1 - y0 + 1); Canvas.init(); Layers.commit('Cortar');
  }

  // ── Transformación libre, sesgar, distorsionar, perspectiva, deformar ─────
  // Una sola caja para todas las capas afectadas: cada elemento guarda su estado
  // original y se vuelve a dibujar con la transformación actual.
  function startTransform(mode = 'affine', sub = 'distort', onSelection = false) {
    if (tf) return setTfMode(mode, sub);
    const items = []; let b;
    if (onSelection) {
      if (!Selection.has()) return UI.toast('No hay ninguna selección'); b = Selection.bounds();
      const src = nc(b.w, b.h); src.getContext('2d').drawImage(Selection.getMask(), -b.x, -b.y); items.push({ sel: Selection.snapshot(), src });
    } else if ((Selection.has() && Layers.paintable(true)) || (Layers.getEditTarget() === 'mask' && !Layers.getActive().adj)) {
      const target = Layers.getEditCanvas(), base = copyCanvas(target), isMask = Layers.getEditTarget() === 'mask'; let hole = nc(base.width, base.height); const fl = copyCanvas(base);
      if (Selection.has()) { b = Selection.bounds(); const f = fl.getContext('2d'); f.globalCompositeOperation = 'destination-in'; f.drawImage(Selection.getMask(), 0, 0); hole = copyCanvas(base); const h = hole.getContext('2d'); h.globalCompositeOperation = 'destination-out'; h.drawImage(Selection.getMask(), 0, 0); }
      else b = { x: 0, y: 0, w: base.width, h: base.height };
      if (isMask) { const h = hole.getContext('2d'); h.globalCompositeOperation = 'destination-over'; h.fillStyle = Selection.has() ? '#000' : bgOf(base); h.fillRect(0, 0, hole.width, hole.height); }
      const src = nc(b.w, b.h); src.getContext('2d').drawImage(fl, -b.x, -b.y); items.push({ target, base, hole, src, mask: isMask }); if (Selection.has()) Selection.clear();
    } else {
      const list = Layers.leaves().filter(l => !l.locked && !l.gen); if (!list.length) return UI.toast(Layers.getActive().locked ? 'La capa está bloqueada' : 'No hay nada que transformar');
      b = unionBounds(list.filter(l => l.kind !== 'group' && !l.adj).map(l => l.text ? Layers.textBounds(l) : l.vector ? Paths.bounds(l.vector.paths) : Warp.alphaBounds(l.canvas))); if (!b) return UI.toast('La capa está vacía');
      b = { x: b.x, y: b.y, w: Math.max(1, b.w), h: Math.max(1, b.h) };
      if (mode !== 'affine' && list.some(l => l.text)) return UI.toast('El texto solo admite transformación libre. Conviértelo en objeto inteligente para deformarlo');
      const crop1 = c => { const o = nc(b.w, b.h); o.getContext('2d').drawImage(c, -b.x, -b.y); return o; };
      list.forEach(l => {
        if (l.text || l.vector || l.smart) items.push({ l, live: { text: l.text, vector: l.vector, smart: l.smart }, base: l.canvas });
        else if (l.kind !== 'group' && !l.adj) { const base = copyCanvas(l.canvas); items.push({ l, target: l.canvas, base, hole: nc(base.width, base.height), src: crop1(base) }); }
        if (l.mask && l.maskLinked) { const base = copyCanvas(l.mask), hole = nc(base.width, base.height), h = hole.getContext('2d'); h.fillStyle = bgOf(base); h.fillRect(0, 0, hole.width, hole.height); items.push({ l, target: l.mask, base, hole, src: crop1(base), mask: true }); }
      });
    }
    tf = { box: b, mode: 'affine', sub, items, cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h, sx: 1, sy: 1, angle: 0, onSelection };
    if (mode !== 'affine') setTfMode(mode, sub);
    renderTransform();
    UI.renderOptions(activeTool);
  }
  function setTfMode(mode, sub = 'distort') {
    if (!tf) return; const f = Warp.mapper(tf), b = tf.box;
    if (mode !== 'affine' && tf.items.some(i => i.live?.text)) return UI.toast('El texto solo admite transformación libre. Conviértelo en objeto inteligente para deformarlo');
    if (mode === 'quad' && tf.mode !== 'quad') { if (tf.mode !== 'affine') return UI.toast('Aplica la deformación antes de cambiar de modo'); tf.q = [f(b.x, b.y), f(b.x + b.w, b.y), f(b.x + b.w, b.y + b.h), f(b.x, b.y + b.h)]; }
    if (mode === 'warp' && tf.mode !== 'warp') { if (tf.mode === 'puppet') return UI.toast('Aplica la deformación antes de cambiar de modo'); tf.p = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) tf.p.push(f(b.x + b.w * i / 3, b.y + b.h * j / 3)); }
    if (mode === 'puppet') { if (tf.mode !== 'affine' || tf.sx !== 1 || tf.sy !== 1 || tf.angle) return UI.toast('Empieza la deformación de posición libre sin otra transformación pendiente'); tf.pins = []; }
    if (mode === 'affine' && tf.mode !== 'affine') return;
    tf.mode = mode; tf.sub = sub; UI.renderOptions(activeTool);
  }
  // formas prefijadas de la malla de deformación
  function warpPreset(k, bend) {
    if (tf?.mode !== 'warp') return; const b = tf.box, c = (bend ?? tf.bend ?? 50) / 100; tf.preset = k; tf.bend = c * 100; tf.p = [];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const mid = i === 1 || i === 2 ? 1 : 0, top = 1 - j / 3; let x = b.x + b.w * i / 3, y = b.y + b.h * j / 3;
      if (k === 'arc') y -= mid * b.h * 0.6 * c; if (k === 'lower') y += mid * (1 - top) * b.h * 0.6 * c; if (k === 'upper') y -= mid * top * b.h * 0.6 * c;
      if (k === 'flag') y += (i === 1 ? -1 : i === 2 ? 1 : 0) * b.h * 0.6 * c; if (k === 'bulge') { y += mid * (j / 3 - 0.5) * b.h * 0.9 * c; } if (k === 'inflate') { x += (i / 3 - 0.5) * (j === 1 || j === 2 ? 1 : 0) * b.w * 0.5 * c; y += (j / 3 - 0.5) * mid * b.h * 0.5 * c; }
      if (k === 'rise') y -= (i / 3) * b.h * 0.5 * c; if (k === 'squeeze') x += (i / 3 - 0.5) * (j === 1 || j === 2 ? -1 : 0) * b.w * 0.5 * c;
      tf.p.push({ x, y });
    }
    renderTransform();
  }
  function moveTf(dx, dy) { const mv = p => { p.x += dx; p.y += dy; }; if (tf.mode === 'affine') { tf.cx += dx; tf.cy += dy; } else (tf.mode === 'quad' ? tf.q : tf.mode === 'warp' ? tf.p : tf.pins).forEach(mv); }
  function renderTransform() {
    const f = Warp.mapper(tf), still = tf.mode === 'puppet' && !tf.pins.length, lat = tf.mode === 'affine' || still ? null : Warp.lattice(tf);
    const paint = (c, src) => {
      if (still) { c.drawImage(src, tf.box.x, tf.box.y); return; }
      if (lat) { Warp.drawLattice(c, src, lat); return; }
      c.save(); c.imageSmoothingQuality = 'high'; c.translate(tf.cx, tf.cy); c.rotate(tf.angle); c.scale(tf.sx, tf.sy); c.drawImage(src, -tf.w / 2, -tf.h / 2); c.restore();
    };
    tf.items.forEach(i => {
      if (i.sel) { Selection.redraw(c => paint(c, i.src)); return; }
      if (i.live) {
        const l = i.l, j = JSON.parse(JSON.stringify({ t: i.live.text, v: i.live.vector }));
        if (i.live.text) { l.text = j.t; Layers.mapLive({ text: l.text }, f); } else if (i.live.vector) { l.vector = j.v; Layers.mapLive({ vector: l.vector }, f); } else l.smart = still ? i.live.smart : Warp.mapSmart(i.live.smart, tf);
        Layers.render(l); return;
      }
      shiftTo(i.target, i.hole, 0, 0); paint(i.target.getContext('2d'), i.src);
      if (i.mask) { if (i.l) i.l.maskDirty = true; else Layers.markEdited(); }
    });
    Canvas.composite();
    UI.updateTransformFields && UI.updateTransformFields(tf);
  }
  function toLocal(p) {
    const dx = p.x - tf.cx, dy = p.y - tf.cy, c = Math.cos(-tf.angle), s = Math.sin(-tf.angle);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }
  function handles() {
    const hw = tf.w * tf.sx / 2, hh = tf.h * tf.sy / 2;
    return [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([u, v]) => ({ u, v, x: u * hw, y: v * hh }));
  }
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const inPoly = (p, q) => { let r = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) r = !r; return r; };
  function transformDown(e, p) {
    const z = Canvas.getZoom(), tol = 9 / z, close = q => Math.hypot(q.x - p.x, q.y - p.y) < tol, ctrl = e.ctrlKey || e.metaKey;
    if (tf.mode === 'puppet') {
      let i = tf.pins.findIndex(close);
      if (i >= 0 && e.altKey) { tf.pins.splice(i, 1); renderTransform(); return; }
      if (i < 0) { const b = tf.box; if (tf.pins.length && !inPoly(p, outline())) return; if (!tf.pins.length && (p.x < b.x || p.y < b.y || p.x > b.x + b.w || p.y > b.y + b.h)) return;
        const o = tf.pins.length ? nearestSource(p) : p; tf.pins.push({ x0: o.x, y0: o.y, x: p.x, y: p.y }); i = tf.pins.length - 1; }
      drag = { kind: 'transform', mode: 'pin', i }; return;
    }
    if (tf.mode === 'warp') { const i = tf.p.findIndex(close); drag = { kind: 'transform', mode: i >= 0 ? 'warp' : 'moveAll', i, last: p }; return; }
    if (tf.mode === 'affine' && ctrl) { const lp = toLocal(p), h = handles().find(q => Math.abs(lp.x - q.x) < tol && Math.abs(lp.y - q.y) < tol); if (h && !tf.items.some(i => i.live?.text)) setTfMode('quad', e.altKey && e.shiftKey ? 'perspective' : h.u && h.v ? 'distort' : 'skew'); }
    if (tf.mode === 'quad') {
      const c = tf.q.findIndex(close), m = c < 0 ? [0, 1, 2, 3].findIndex(i => close(mid(tf.q[i], tf.q[(i + 1) % 4]))) : -1;
      drag = c >= 0 ? { kind: 'transform', mode: 'corner', i: c, q0: tf.q.map(q => ({ ...q })), p0: p } : m >= 0 ? { kind: 'transform', mode: 'side', i: m, q0: tf.q.map(q => ({ ...q })), p0: p } : { kind: 'transform', mode: 'moveAll', last: p }; return;
    }
    const lp = toLocal(p);
    const hit = handles().find(h => Math.abs(lp.x - h.x) < tol && Math.abs(lp.y - h.y) < tol);
    const hw = Math.abs(tf.w * tf.sx / 2), hh = Math.abs(tf.h * tf.sy / 2), start = { cx: tf.cx, cy: tf.cy, w: tf.w, h: tf.h, sx: tf.sx, sy: tf.sy, angle: tf.angle };
    if (hit) drag = { kind: 'transform', mode: 'scale', u: hit.u, v: hit.v, start, p0: lp };
    else if (Math.abs(lp.x) <= hw && Math.abs(lp.y) <= hh) drag = { kind: 'transform', mode: 'move', start, p0: p };
    else drag = { kind: 'transform', mode: 'rotate', start, a0: Math.atan2(p.y - tf.cy, p.x - tf.cx) };
  }
  function outline() { const L = Warp.lattice(tf), n = L.nx, o = []; if (n === 1) return [L.pts[0], L.pts[1], L.pts[3], L.pts[2]]; for (let i = 0; i <= n; i++) o.push(L.pts[i]); for (let j = 1; j <= n; j++) o.push(L.pts[j * (n + 1) + n]); for (let i = n - 1; i >= 0; i--) o.push(L.pts[n * (n + 1) + i]); for (let j = n - 1; j > 0; j--) o.push(L.pts[j * (n + 1)]); return o; }
  // punto de la imagen original que ahora se ve en p
  function nearestSource(p) { const f = Warp.mapper(tf), b = tf.box; let best = null, m = Infinity, cx = b.x + b.w / 2, cy = b.y + b.h / 2, R = Math.max(b.w, b.h) / 2; for (let k = 0; k < 9; k++) { for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const x = cx + i / 5 * R, y = cy + j / 5 * R, q = f(x, y), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < m) { m = d; best = { x, y }; } } cx = best.x; cy = best.y; R *= 0.4; } return best; }
  function transformDrag(e, p) {
    const s = drag.start;
    if (drag.mode === 'moveAll') { moveTf(p.x - drag.last.x, p.y - drag.last.y); drag.last = p; }
    else if (drag.mode === 'pin') { tf.pins[drag.i].x = p.x; tf.pins[drag.i].y = p.y; }
    else if (drag.mode === 'warp') {
      const i = drag.i, dx = p.x - tf.p[i].x, dy = p.y - tf.p[i].y, add = k => { tf.p[k].x += dx; tf.p[k].y += dy; }; add(i);
      ({ 0: [1, 4, 5], 3: [2, 7, 6], 12: [8, 13, 9], 15: [14, 11, 10] }[i] || []).forEach(add); tf.preset = null;
    } else if (drag.mode === 'corner') {
      let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y; const i = drag.i, q = drag.q0.map(a => ({ ...a }));
      if (tf.sub !== 'distort' || e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      q[i].x += dx; q[i].y += dy; if (tf.sub === 'perspective') { const hx = [1, 0, 3, 2][i], vy = [3, 2, 1, 0][i]; q[hx].x -= dx; q[vy].y -= dy; } tf.q = q;
    } else if (drag.mode === 'side') {
      let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y; const a = drag.i, b = (a + 1) % 4, q = drag.q0.map(v => ({ ...v }));
      if (tf.sub !== 'distort') { const ex = q[b].x - q[a].x, ey = q[b].y - q[a].y, l = Math.hypot(ex, ey) || 1, t = (dx * ex + dy * ey) / l; dx = ex / l * t; dy = ey / l * t; }
      [a, b].forEach(k => { q[k].x += dx; q[k].y += dy; }); tf.q = q;
    } else if (drag.mode === 'move') { tf.cx = s.cx + p.x - drag.p0.x; tf.cy = s.cy + p.y - drag.p0.y; }
    else if (drag.mode === 'rotate') {
      let a = s.angle + Math.atan2(p.y - s.cy, p.x - s.cx) - drag.a0;
      if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      tf.angle = a;
    } else {
      // escalar desde el lado opuesto (anclado)
      const c = Math.cos(s.angle), sn = Math.sin(s.angle);
      const dx = p.x - s.cx, dy = p.y - s.cy;
      const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
      const hw = s.w * s.sx / 2, hh = s.h * s.sy / 2;
      let nx0 = -hw, nx1 = hw, ny0 = -hh, ny1 = hh;
      if (drag.u === 1) nx1 = lx; if (drag.u === -1) nx0 = lx;
      if (drag.v === 1) ny1 = ly; if (drag.v === -1) ny0 = ly;
      let nw = nx1 - nx0, nh = ny1 - ny0;
      if (drag.u && drag.v && !e.shiftKey) {
        // proporcional por defecto en esquinas (Mayús = libre)
        const k = Math.max(Math.abs(nw / (2 * hw)), Math.abs(nh / (2 * hh)));
        nw = Math.sign(nw) * Math.abs(2 * hw) * k; nh = Math.sign(nh) * Math.abs(2 * hh) * k;
        if (drag.u === 1) nx1 = nx0 + nw; else nx0 = nx1 - nw;
        if (drag.v === 1) ny1 = ny0 + nh; else ny0 = ny1 - nh;
      }
      if (e.altKey) { if (drag.u) { nx0 = -Math.abs(drag.u === 1 ? nx1 : nx0) * Math.sign(hw); nx1 = -nx0; } if (drag.v) { ny0 = -Math.abs(drag.v === 1 ? ny1 : ny0); ny1 = -ny0; } }
      tf.sx = (nx1 - nx0) / s.w || 0.001; tf.sy = (ny1 - ny0) / s.h || 0.001;
      const mcx = (nx0 + nx1) / 2, mcy = (ny0 + ny1) / 2;
      tf.cx = s.cx + mcx * c - mcy * sn; tf.cy = s.cy + mcx * sn + mcy * c;
    }
    renderTransform();
  }
  function commitTransform() {
    if (!tf) return;
    renderTransform(); const t = tf; tf = null;
    if (t.mode === 'affine') lastTf = { sx: t.sx, sy: t.sy, angle: t.angle, dx: t.cx - t.box.x - t.w / 2, dy: t.cy - t.box.y - t.h / 2 };
    if (!t.onSelection) Layers.commit(t.mode === 'warp' ? 'Deformar' : t.mode === 'puppet' ? 'Deformación de posición libre' : t.mode === 'quad' ? ({ skew: 'Sesgar', perspective: 'Perspectiva' }[t.sub] || 'Distorsionar') : 'Transformación libre');
    UI.renderOptions(activeTool);
  }
  function cancelTransform() {
    if (!tf) return;
    tf.items.forEach(i => {
      if (i.sel) { Selection.restore(i.sel); return; }
      if (i.live) { Object.assign(i.l, i.live); Layers.render(i.l); return; }
      shiftTo(i.target, i.base, 0, 0); if (i.mask) { if (i.l) i.l.maskDirty = true; else Layers.markEdited(); }
    });
    tf = null;
    Canvas.composite();
    UI.renderOptions(activeTool);
  }
  function transformSet(props) { if (!tf || tf.mode !== 'affine') return; Object.assign(tf, props); renderTransform(); }
  function transformQuick(op) {
    if (tf) { if (tf.mode !== 'affine') return; } else startTransform(); if (!tf) return;
    if (op === 'flipH') tf.sx *= -1;
    else if (op === 'flipV') tf.sy *= -1;
    else tf.angle += op * Math.PI / 180;
    commitTransform();
  }
  function transformAgain() { if (!lastTf) return UI.toast('Todavía no has transformado nada'); startTransform(); if (!tf) return; Object.assign(tf, { sx: lastTf.sx, sy: lastTf.sy, angle: lastTf.angle, cx: tf.cx + lastTf.dx, cy: tf.cy + lastTf.dy }); commitTransform(); }
  function isTransforming() { return !!tf; }

  // ── Edición ───────────────────────────────────────────────────────────────
  function selectionCanvas(src) {
    const c = copyCanvas(src);
    if (Selection.has()) { const x = c.getContext('2d'); x.globalCompositeOperation = 'destination-in'; x.drawImage(Selection.getMask(), 0, 0); }
    return c;
  }
  function copy(merged) {
    const src = merged ? Canvas.flattenedCanvas() : Layers.pixelSource();
    const c = selectionCanvas(src);
    const b = Selection.bounds() || { x: 0, y: 0, w: c.width, h: c.height };
    const out = nc(b.w, b.h); out.getContext('2d').drawImage(c, -b.x, -b.y);
    clipboard = { canvas: out, x: b.x, y: b.y };
    try { out.toBlob(blob => blob && navigator.clipboard?.write?.([new ClipboardItem({ 'image/png': blob })]).catch(() => {})); } catch (_) {}
    UI.toast(merged ? 'Copiado combinado' : 'Copiado');
  }
  function cut() {
    if (!editable()) return;
    copy(false);
    deleteArea('Cortar');
  }
  function deleteArea(label = 'Borrar') {
    if (!editable()) return;
    const target = Layers.getEditCanvas(), t = target.getContext('2d');
    if (Layers.getEditTarget() === 'mask') { Selection.apply(target, c => { c.fillStyle = '#000'; c.fillRect(0, 0, target.width, target.height); }); Layers.markEdited(); }
    else if (Selection.has()) { t.save(); t.globalCompositeOperation = 'destination-out'; t.drawImage(Selection.getMask(), 0, 0); t.restore(); }
    else t.clearRect(0, 0, target.width, target.height);
    Canvas.composite();
    Layers.commit(label);
  }
  function paste(inPlace = false, external = null) {
    const clip = external || clipboard;
    if (!clip) { UI.toast('El portapapeles está vacío'); return; }
    const into = kind => kind && Selection.has(); const sel = into(inPlace === 'into') ? Selection.snapshot() : null;
    const l = Layers.addLayer('Pegado');
    const { width, height } = Layers.getSize();
    const x = inPlace ? clip.x : Math.round((width - clip.canvas.width) / 2);
    const y = inPlace ? clip.y : Math.round((height - clip.canvas.height) / 2);
    l.canvas.getContext('2d').drawImage(clip.canvas, x, y);
    if (sel) { Layers.addMask('selection'); l.maskLinked = false; Layers.setEditTarget('layer'); }
    Selection.clear();
    Canvas.composite();
    Layers.commit(sel ? 'Pegar dentro' : 'Pegar');
  }
  function fillWith(kind, opacity = 100, blend = 'source-over') {
    const al = Layers.getActive();
    if ((al.vector || al.text || al.gen?.type === 'solid') && Layers.getEditTarget() !== 'mask' && !Selection.has() && ['fg', 'bg'].includes(kind)) {
      const c = hex6(kind === 'fg' ? ColorWheel.getFgColor() : ColorWheel.getBgColor()); if (al.text) Layers.updateText(al, { color: c }); else { if (al.vector) al.vector.fill = c; else al.gen.color = c; Layers.render(al); Canvas.composite(); } Layers.commit('Rellenar'); return;
    }
    if (!editable()) return;
    if (kind === 'pattern') { const t = Layers.getEditCanvas(); Selection.apply(t, c => { c.save(); c.globalAlpha = opacity / 100; c.globalCompositeOperation = blend; c.drawImage(Patterns.tile(opts.pattern, t.width, t.height), 0, 0); c.restore(); }); Layers.markEdited(); Canvas.composite(); Layers.commit('Rellenar con motivo'); return; }
    const target = Layers.getEditCanvas();
    const colors = { fg: ColorWheel.getFgColor(), bg: ColorWheel.getBgColor(), black: '#000', white: '#fff', gray: '#808080' };
    let col = colors[kind] || kind;
    if (Layers.getEditTarget() === 'mask' || Channels.isSingle()) col = lumColor(col);
    Selection.apply(target, c => { c.save(); c.globalAlpha = opacity / 100; c.globalCompositeOperation = Layers.getActive().lockAlpha ? 'source-atop' : blend; c.fillStyle = col; c.fillRect(0, 0, target.width, target.height); c.restore(); });
    Layers.markEdited();
    Canvas.composite();
    Layers.commit('Rellenar');
  }
  function strokeSelection(width, color, location = 'center') {
    if (!Selection.has()) { UI.toast('Primero haz una selección'); return; }
    if (!editable()) return;
    const target = Layers.getEditCanvas();
    const { width: W, height: H } = target;
    const m = Selection.getMask();
    const sil = nc(W, H), s = sil.getContext('2d');
    s.drawImage(m, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = color; s.fillRect(0, 0, W, H);
    const ring = nc(W, H), r = ring.getContext('2d');
    const rad = location === 'center' ? width / 2 : width;
    for (let k = 0; k < 32; k++) { const a = k / 32 * Math.PI * 2; r.drawImage(sil, Math.cos(a) * rad, Math.sin(a) * rad); }
    r.globalCompositeOperation = 'destination-out';
    if (location === 'outside') r.drawImage(m, 0, 0);
    else {
      const inner = nc(W, H), ic = inner.getContext('2d');
      ic.drawImage(m, 0, 0);
      // contraer por "erosión" aproximada
      ic.globalCompositeOperation = 'destination-in';
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; ic.drawImage(m, Math.cos(a) * (location === 'inside' ? width : width / 2), Math.sin(a) * (location === 'inside' ? width : width / 2)); }
      r.drawImage(inner, 0, 0);
    }
    target.getContext('2d').drawImage(ring, 0, 0);
    Layers.markEdited(); Canvas.composite();
    Layers.commit('Contornear');
  }

  function cancel() {
    if (tf) { cancelTransform(); return true; }
    if (poly) { poly = null; SmartSel.magnetEnd(); return true; }
    if (pcrop) { pcrop = null; return true; }
    if (Paths.finish()) return true;
    if (crop) { crop = null; return true; }
    if (textEdit) { finishText(false); return true; }
    return false;
  }
  function confirm() {
    if (tf) { commitTransform(); return true; }
    if (poly) { closePoly(); return true; }
    if (pcrop) { applyPerspectiveCrop(); return true; }
    if (Paths.finish()) { Layers.commit('Pluma'); return true; }
    if (crop) { applyCrop(); return true; }
    return false;
  }

  // ── Superposición ─────────────────────────────────────────────────────────
  function drawOverlay(ctx, z, ptr) {
    const lw = 1 / z;
    const dashed = (fn) => { ctx.save(); ctx.lineWidth = lw; ctx.strokeStyle = '#000'; fn(); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.setLineDash([4 * lw, 4 * lw]); fn(); ctx.stroke(); ctx.restore(); };
    if (drag && drag.kind === 'marquee') {
      let { x0, y0, x, y } = drag, w = x - x0, h = y - y0;
      if (drag.center) { x0 -= w; y0 -= h; w *= 2; h *= 2; }
      dashed(() => { ctx.beginPath(); activeTool === 'ellipse' ? ctx.ellipse(x0 + w / 2, y0 + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2) : ctx.rect(x0, y0, w, h); });
    }
    if (drag && drag.kind === 'lasso') dashed(() => { ctx.beginPath(); drag.pts.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); });
    if (poly) dashed(() => { ctx.beginPath(); poly.pts.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); if (poly.mag) (poly.live || []).forEach(q => ctx.lineTo(q.x, q.y)); else if (ptr.inside) ctx.lineTo(ptr.x, ptr.y); });
    if (drag && drag.kind === 'quick') { const q = SmartSel.quickPreview(); if (q) ctx.drawImage(q, 0, 0); }
    if (drag && drag.kind === 'textbox') dashed(() => { ctx.beginPath(); ctx.rect(drag.x0, drag.y0, drag.x - drag.x0, drag.y - drag.y0); });
    if (pcrop) {
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height); pcrop.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fill('evenodd');
      ctx.strokeStyle = '#fff'; ctx.lineWidth = lw; ctx.beginPath(); const L = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      for (let k = 0; k <= 3; k++) { const a = L(pcrop[0], pcrop[1], k / 3), b = L(pcrop[3], pcrop[2], k / 3), c = L(pcrop[0], pcrop[3], k / 3), d = L(pcrop[1], pcrop[2], k / 3); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); } ctx.stroke();
      ctx.fillStyle = '#fff'; pcrop.forEach(q => ctx.fillRect(q.x - 4 * lw, q.y - 4 * lw, 8 * lw, 8 * lw)); ctx.restore();
    }
    if (ruler && activeTool === 'ruler') { ctx.save(); ctx.strokeStyle = '#5aa9ff'; ctx.lineWidth = 1.5 * lw; ctx.beginPath(); ctx.moveTo(ruler.a.x, ruler.a.y); ctx.lineTo(ruler.b.x, ruler.b.y); [ruler.a, ruler.b].forEach(q => { ctx.moveTo(q.x - 6 * lw, q.y); ctx.lineTo(q.x + 6 * lw, q.y); ctx.moveTo(q.x, q.y - 6 * lw); ctx.lineTo(q.x, q.y + 6 * lw); }); ctx.stroke(); ctx.restore(); }
    if (drag && drag.kind === 'gradient') {
      ctx.save(); ctx.lineWidth = 1.5 * lw; ctx.strokeStyle = '#fff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 2;
      ctx.beginPath(); ctx.moveTo(drag.x0, drag.y0); ctx.lineTo(drag.x, drag.y); ctx.stroke();
      [[drag.x0, drag.y0], [drag.x, drag.y]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(a, b, 4 * lw, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); });
      ctx.restore();
    }
    if (drag && drag.kind === 'shape') { ctx.save(); ctx.globalAlpha = 0.75; paintShape(ctx, drag); ctx.restore(); dashed(() => shapePath(ctx, drag)); }
    if (crop) {
      const c = { ...crop }; normalize(c);
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath(); ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.rect(c.x, c.y, c.w, c.h); ctx.fill('evenodd');
      ctx.strokeStyle = '#fff'; ctx.lineWidth = lw; ctx.strokeRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath();
      for (let k = 1; k < 3; k++) { ctx.moveTo(c.x + c.w * k / 3, c.y); ctx.lineTo(c.x + c.w * k / 3, c.y + c.h); ctx.moveTo(c.x, c.y + c.h * k / 3); ctx.lineTo(c.x + c.w, c.y + c.h * k / 3); }
      ctx.stroke(); ctx.fillStyle = '#fff'; cropHandles().forEach(h => ctx.fillRect(h.x - 4 * lw, h.y - 4 * lw, 8 * lw, 8 * lw)); ctx.restore();
    }
    if (tf && tf.mode !== 'affine') {
      const L = Warp.lattice(tf), n = L.nx, dot = (q, r = 4) => { ctx.beginPath(); ctx.arc(q.x, q.y, r * lw, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#2f7ad9'; ctx.stroke(); };
      ctx.save(); ctx.lineWidth = lw; ctx.strokeStyle = tf.mode === 'puppet' ? 'rgba(90,169,255,.35)' : '#5aa9ff'; ctx.beginPath();
      const st = tf.mode === 'puppet' ? 2 : n === 1 ? 1 : n / 4;
      for (let j = 0; j <= n; j += st) for (let i = 0; i <= n; i++) { const q = L.pts[Math.round(j) * (n + 1) + i]; i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
      for (let i = 0; i <= n; i += st) for (let j = 0; j <= n; j++) { const q = L.pts[j * (n + 1) + Math.round(i)]; j ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); } ctx.stroke();
      if (tf.mode === 'quad') { tf.q.forEach(q => dot(q)); tf.q.forEach((q, i) => dot(mid(q, tf.q[(i + 1) % 4]), 3)); }
      if (tf.mode === 'warp') tf.p.forEach((q, i) => dot(q, [0, 3, 12, 15].includes(i) ? 5 : 3));
      if (tf.mode === 'puppet') tf.pins.forEach(q => dot(q, 6));
      ctx.restore();
    } else if (tf) {
      ctx.save(); ctx.translate(tf.cx, tf.cy); ctx.rotate(tf.angle);
      const hw = tf.w * tf.sx / 2, hh = tf.h * tf.sy / 2;
      ctx.lineWidth = lw; ctx.strokeStyle = '#5aa9ff'; ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
      handles().forEach(h => { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2f7ad9'; ctx.fillRect(h.x - 4 * lw, h.y - 4 * lw, 8 * lw, 8 * lw); ctx.strokeRect(h.x - 4 * lw, h.y - 4 * lw, 8 * lw, 8 * lw); });
      ctx.beginPath(); ctx.arc(0, 0, 3 * lw, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if ((activeTool === 'clone' || activeTool === 'heal') && Brush.getCloneSource()) {
      const s = Brush.getCloneSource(), off = Brush.cloneOffsetNow();
      const cx = off && ptr.inside ? ptr.x + off.x : s.x, cy = off && ptr.inside ? ptr.y + off.y : s.y;
      ctx.save(); ctx.lineWidth = lw; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(cx - 6 * lw, cy); ctx.lineTo(cx + 6 * lw, cy); ctx.moveTo(cx, cy - 6 * lw); ctx.lineTo(cx, cy + 6 * lw); ctx.stroke(); ctx.restore();
    }
    // cursor de pincel con el tamaño real
    if (ROUND.includes(activeTool) && ptr.inside && !Canvas.isSpaceHeld()) {
      ctx.save(); ctx.lineWidth = lw;
      ctx.beginPath(); ctx.arc(ptr.x, ptr.y, Math.max(1, opts.size / 2), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.setLineDash([2 * lw, 2 * lw]); ctx.stroke();
      ctx.restore();
    }
  }
  function antsOffset() { return antsOff; }

  // ── Utilidades ────────────────────────────────────────────────────────────
  function inRect(p, r) { const n = { ...r }; normalize(n); return p.x >= n.x && p.y >= n.y && p.x <= n.x + n.w && p.y <= n.y + n.h; }
  function normalize(r) { if (r.w < 0) { r.x += r.w; r.w = -r.w; } if (r.h < 0) { r.y += r.h; r.h = -r.h; } return r; }

  // compatibilidad con módulos antiguos (fractales)
  function getSelection() { return Selection.bounds(); }

  // pointerup necesita cerrar el movimiento con el estado del arrastre
  const pointerUp = e => { const d = drag; if (d && d.kind === 'move') { drag = null; finishMove(d); return; } onPointerUp(e); };

  return {
    opts, setTool, getTool,
    onPointerDown, onPointerMove, onPointerUp: pointerUp, onDblClick,
    nudge, align, historySource: () => histSrc, setHistorySource: i => { histSrc = i; UI.renderHistory(); }, kindOf: t => KIND[t], SHAPES, ROUND, getRuler: () => ruler, getClipboard: () => clipboard, straighten, applyPerspectiveCrop, setTfMode, warpPreset, transformAgain, getTf: () => tf, hex6,
    nudge, startTransform, commitTransform, cancelTransform, transformSet, transformQuick, isTransforming,
    copy, cut, paste, deleteArea, fillWith, strokeSelection, cropToSelection, applyCrop, trim,
    updateTextStyle, setTextColor, finishText, isEditingText: () => !!textEdit,
    cancel, confirm, drawOverlay, antsOffset, getSelection,
  };
})();
