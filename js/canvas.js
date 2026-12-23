// ─── Canvas Renderer ───────────────────────────────────────────────────────
// Composición de capas (máscaras, máscaras de recorte, estilos, modos de
// fusión), vista con zoom hacia el cursor y capa de superposición de herramientas.

const Canvas = (() => {

  let zoom = 1, panX = 0, panY = 0;
  let showGrid = false, showRulers = false, spaceHeld = false;
  let pointer = { x: -1, y: -1, inside: false };

  const viewport  = document.getElementById('canvas-viewport');
  const container = document.getElementById('canvas-container');
  const mainCanvas    = document.getElementById('main-canvas');
  const overlayCanvas = document.getElementById('overlay-canvas');
  const gridCanvas    = document.getElementById('grid-canvas');

  const pool = [];
  function temp(i) {
    const { width, height } = Layers.getSize();
    let c = pool[i];
    if (!c) c = pool[i] = document.createElement('canvas');
    if (c.width !== width || c.height !== height) { c.width = width; c.height = height; }
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.clearRect(0, 0, width, height);
    return c;
  }

  // ── Init ──────────────────────────────────────────────────────────────────
  function init() {
    const { width, height } = Layers.getSize();
    [mainCanvas, overlayCanvas, gridCanvas].forEach(c => {
      c.width = width; c.height = height;
      c.style.width = width + 'px'; c.style.height = height + 'px';
    });
    container.style.width = width + 'px';
    container.style.height = height + 'px';
    zoomFit();
    composite();
    if (showGrid) drawGrid();
    if (showRulers) drawRulers();
    updateSizeDisplay();
  }

  // ── Composición ───────────────────────────────────────────────────────────
  function silhouette(src, color, idx) {
    const s = temp(idx), c = s.getContext('2d');
    c.drawImage(src, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color; c.fillRect(0, 0, s.width, s.height);
    return s;
  }

  const fresh = () => { const { width, height } = Layers.getSize(), c = document.createElement('canvas'); c.width = width; c.height = height; return c; };

  // interior de la capa desplazado/desenfocado "al revés" (sombra y resplandor interiores)
  function innerEdge(content, color, dx, dy, blur, k = 1) {
    const inv = temp(2), c = inv.getContext('2d'), W = inv.width, H = inv.height;
    const pad = fresh(), p = pad.getContext('2d');
    p.fillStyle = color; p.fillRect(0, 0, W, H); p.globalCompositeOperation = 'destination-out'; p.drawImage(content, dx, dy);
    c.filter = blur > 0 ? `blur(${blur}px)` : 'none'; for (let i = 0; i < k; i++) c.drawImage(pad, 0, 0);
    c.filter = 'none'; c.globalCompositeOperation = 'destination-in'; c.drawImage(content, 0, 0);
    return inv;
  }
  // bisel y relieve: luz direccional sobre el alfa desenfocado como mapa de altura
  function bevel(content, st) {
    const b = Warp.alphaBounds(content); if (!b) return null;
    const pad = st.size + 2, x0 = Math.max(0, b.x - pad), y0 = Math.max(0, b.y - pad), w = Math.min(content.width, b.x + b.w + pad) - x0, h = Math.min(content.height, b.y + b.h + pad) - y0;
    const t = document.createElement('canvas'); t.width = w; t.height = h; const tc = t.getContext('2d');
    tc.filter = `blur(${Math.max(0.5, st.size / 2)}px)`; tc.drawImage(content, -x0, -y0); tc.filter = 'none';
    const a = tc.getImageData(0, 0, w, h).data, out = tc.createImageData(w, h), o = out.data;
    const an = st.angle * Math.PI / 180, al = st.altitude * Math.PI / 180, lx = Math.cos(an) * Math.cos(al), ly = -Math.sin(an) * Math.cos(al), lz = Math.sin(al);
    const k = st.depth / 100 * st.size / 255 * 1.6, H = Utils.hexToRgb(st.hi.slice(1)), S = Utils.hexToRgb(st.lo.slice(1));
    const A = (x, y) => a[((y < 0 ? 0 : y >= h ? h - 1 : y) * w + (x < 0 ? 0 : x >= w ? w - 1 : x)) * 4 + 3];
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const nx = (A(x - 1, y) - A(x + 1, y)) * k, ny = (A(x, y - 1) - A(x, y + 1)) * k; if (!nx && !ny) continue;
      const v = (nx * lx + ny * ly + lz) / Math.hypot(nx, ny, 1) - lz, c = v > 0 ? H : S;
      o[i] = c.r; o[i + 1] = c.g; o[i + 2] = c.b; o[i + 3] = Math.min(1, Math.abs(v) * 1.5) * 255 * (v > 0 ? st.hiOp : st.loOp) / 100;
    }
    tc.putImageData(out, 0, 0);
    const r = temp(2), rc = r.getContext('2d'); rc.filter = st.soften ? `blur(${st.soften / 2}px)` : 'none'; rc.drawImage(t, x0, y0); rc.filter = 'none';
    rc.globalCompositeOperation = 'destination-in'; rc.drawImage(content, 0, 0);
    return r;
  }

  // Mientras se arrastra solo cambian las capas que se están editando: el resto
  // (estilos ya calculados y todo lo que queda debajo) se guarda hasta soltar.
  let live = null;
  function setLive(ids) { live = ids && { ids: new Set(ids), out: new Map(), below: null, n: 0 }; }
  addEventListener('pointerup', () => { live = null; }); addEventListener('pointercancel', () => { live = null; });
  const touched = l => live.ids.has(l.id) || (l.kind === 'group' && Layers.descendants(l).some(d => live.ids.has(d.id)));
  const still = (l, o = {}) => live && !(o.clipOf && touched(o.clipOf)) && !touched(l);

  // dibuja una capa (con máscara, relleno y estilos) en ctx
  function drawLayer(ctx, layer, opts = {}) {
    const { clipBase = null, forceOpacity = null } = opts, keep = still(layer, opts);
    const src = layer.display || layer.canvas;
    const maskA = layer.mask && layer.maskEnabled ? Layers.getMaskAlpha(layer) : null;
    const styled = Layers.hasStyles(layer);
    const opacity = (forceOpacity ?? layer.opacity) / 100;
    if (!maskA && !styled && !clipBase && layer.fill === 100) { Blend.draw(ctx, src, layer.blendMode, opacity); return; }
    if (keep && live.out.has(layer.id)) { Blend.draw(ctx, live.out.get(layer.id), layer.blendMode, opacity); return; }
    // contenido con máscara/recorte (alfa completa, para calcular efectos)
    const content = temp(0), cc = content.getContext('2d');
    cc.drawImage(src, 0, 0);
    if (maskA) { cc.globalCompositeOperation = 'destination-in'; cc.drawImage(maskA, 0, 0); }
    if (clipBase) { cc.globalCompositeOperation = 'destination-in'; cc.drawImage(clipBase, 0, 0); }
    cc.globalCompositeOperation = 'source-over';

    const out = temp(1), oc = out.getContext('2d'), st = layer.styles;
    const put = (img, op, mode = 'source-over') => { oc.save(); oc.globalAlpha = op; oc.globalCompositeOperation = mode; oc.drawImage(img, 0, 0); oc.restore(); };
    if (styled) {
      if (st.shadow.on) {
        const sil = silhouette(content, st.shadow.color, 2), a = st.shadow.angle * Math.PI / 180;
        oc.save(); oc.globalAlpha = st.shadow.opacity / 100; oc.filter = st.shadow.size > 0 ? `blur(${st.shadow.size / 2}px)` : 'none';
        oc.drawImage(sil, -Math.cos(a) * st.shadow.distance, Math.sin(a) * st.shadow.distance); oc.restore();
      }
      if (st.glow.on) {
        const sil = silhouette(content, st.glow.color, 2);
        oc.save(); oc.globalAlpha = st.glow.opacity / 100; oc.globalCompositeOperation = 'screen'; oc.filter = `blur(${st.glow.size / 2}px)`;
        oc.drawImage(sil, 0, 0); oc.drawImage(sil, 0, 0); oc.restore();
      }
      if (st.stroke.on && st.stroke.size > 0) {
        const sil = silhouette(content, st.stroke.color, 2);
        const r = st.stroke.size, steps = Math.max(12, Math.round(r * 4));
        const ring = temp(3), rc = ring.getContext('2d');
        for (let k = 0; k < steps; k++) { const t = k / steps * Math.PI * 2; rc.drawImage(sil, Math.cos(t) * r, Math.sin(t) * r); }
        rc.drawImage(sil, 0, 0);
        put(ring, st.stroke.opacity / 100);
      }
    }
    put(content, layer.fill / 100);
    if (styled) {
      const inside = (img, op) => { const t = temp(4), c = t.getContext('2d'); c.drawImage(img, 0, 0); c.globalCompositeOperation = 'destination-in'; c.drawImage(content, 0, 0); put(t, op); };
      if (st.pattern.on) inside(Patterns.tile(st.pattern.id, out.width, out.height, st.pattern.scale), st.pattern.opacity / 100);
      if (st.gradient.on) inside(Gradients.render(out.width, out.height, st.gradient, Warp.alphaBounds(content)), st.gradient.opacity / 100);
      if (st.overlay.on) put(silhouette(content, st.overlay.color, 2), st.overlay.opacity / 100);
      if (st.satin.on) {
        const a = st.satin.angle * Math.PI / 180, dx = Math.cos(a) * st.satin.distance, dy = -Math.sin(a) * st.satin.distance;
        const x = fresh(), xc = x.getContext('2d'); xc.filter = `blur(${st.satin.size / 2}px)`; xc.drawImage(content, dx, dy); xc.globalCompositeOperation = 'xor'; xc.drawImage(content, -dx, -dy);
        xc.filter = 'none'; xc.globalCompositeOperation = 'source-in'; xc.fillStyle = st.satin.color; xc.fillRect(0, 0, x.width, x.height); inside(x, st.satin.opacity / 100);
      }
      if (st.innerGlow.on) put(innerEdge(content, st.innerGlow.color, 0, 0, st.innerGlow.size / 2, 2), st.innerGlow.opacity / 100);
      if (st.innerShadow.on) { const a = st.innerShadow.angle * Math.PI / 180; put(innerEdge(content, st.innerShadow.color, -Math.cos(a) * st.innerShadow.distance, Math.sin(a) * st.innerShadow.distance, st.innerShadow.size / 2), st.innerShadow.opacity / 100); }
      if (st.bevel.on) { const bv = bevel(content, st.bevel); if (bv) put(bv, 1); }
    }
    if (keep) { const c = fresh(); c.getContext('2d').drawImage(out, 0, 0); live.out.set(layer.id, c); }
    Blend.draw(ctx, out, layer.blendMode, opacity);
  }

  // alfa de la máscara, o null si está vacía (todo blanco) y no hace falta mezclar
  function maskData(l, w, h) {
    if (!l.mask || !l.maskEnabled) return null; const k = 'm' + l.id, keep = still(l); if (keep && live.out.has(k)) return live.out.get(k);
    let m = Layers.getMaskAlpha(l).getContext('2d').getImageData(0, 0, w, h).data, full = true; for (let i = 3; i < m.length; i += 4) if (m[i] !== 255) { full = false; break; } if (full) m = null;
    if (keep) live.out.set(k, m); return m;
  }
  // capa de ajuste: modifica lo que ya hay compuesto en ctx (con máscara, opacidad y fusión)
  function applyAdjustment(ctx, layer) {
    const { width: w, height: h } = ctx.canvas, id = ctx.getImageData(0, 0, w, h), d = id.data, n = new Uint8ClampedArray(d);
    Adjust.adjustPixels(layer.adj.key, n, layer.adj.params);
    const op = layer.opacity / 100 * layer.fill / 100, normal = layer.blendMode === 'source-over', m = maskData(layer, w, h);
    if (normal && op === 1 && !m) { for (let i = 3; i < d.length; i += 4) n[i] = d[i]; id.data.set(n); ctx.putImageData(id, 0, 0); return; }
    for (let i = 0; i < d.length; i += 4) {
      const k = m ? op * m[i + 3] / 255 : op; if (!k || !d[i + 3]) continue;
      let r = n[i], g = n[i + 1], b = n[i + 2];
      if (!normal) [r, g, b] = Blend.mix(layer.blendMode, d[i], d[i + 1], d[i + 2], r, g, b);
      d[i] += (r - d[i]) * k; d[i + 1] += (g - d[i + 1]) * k; d[i + 2] += (b - d[i + 2]) * k;
    }
    ctx.putImageData(id, 0, 0);
  }
  function drawGroup(ctx, g, opts = {}) {
    const kids = Layers.childrenOf(g.id), maskA = g.mask && g.maskEnabled ? Layers.getMaskAlpha(g) : null;
    const pass = g.blendMode === 'pass-through' && !opts.clipBase && opts.forceOpacity == null && !Layers.hasStyles(g) && g.fill === 100;
    if (pass) {
      if (!maskA && g.opacity === 100) return renderList(ctx, kids);
      // atravesar con opacidad/máscara: mezcla entre el antes y el después
      const after = fresh(), a = after.getContext('2d'); a.drawImage(ctx.canvas, 0, 0); renderList(a, kids);
      const k = fresh(), kc = k.getContext('2d'); kc.globalAlpha = g.opacity / 100; if (maskA) kc.drawImage(maskA, 0, 0); else kc.fillRect(0, 0, k.width, k.height);
      a.globalCompositeOperation = 'destination-in'; a.drawImage(k, 0, 0);
      ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(k, 0, 0); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(after, 0, 0); ctx.restore();
      return;
    }
    const iso = fresh(); if (!(still(g, opts) && live.out.has(g.id))) renderList(iso.getContext('2d'), kids);
    drawLayer(ctx, { ...g, canvas: iso, display: null, blendMode: g.blendMode === 'pass-through' ? 'source-over' : g.blendMode }, opts);
  }
  const drawNode = (ctx, l, opts) => l.kind === 'group' ? drawGroup(ctx, l, opts) : drawLayer(ctx, l, opts);

  // compone una lista de capas hermanas (de abajo a arriba) con sus máscaras de recorte
  function renderList(ctx, list) {
    for (let i = 0; i < list.length; i++) {
      const base = list[i], clipped = [];
      let j = i + 1;
      if (!base.adj) while (j < list.length && list[j].clip) { if (list[j].visible) clipped.push(list[j]); j++; }
      if (base.visible) {
        if (base.adj) applyAdjustment(ctx, base);
        else if (!clipped.length) drawNode(ctx, base);
        else {
          // grupo: base a opacidad completa + capas recortadas, luego opacidad/fusión de la base
          const group = fresh(), g = group.getContext('2d'), baseAlpha = fresh();
          if (base.mask) Layers.getMaskAlpha(base);
          drawNode(g, { ...base, blendMode: 'source-over' }, { forceOpacity: 100 });
          baseAlpha.getContext('2d').drawImage(group, 0, 0);
          clipped.forEach(l => l.adj ? applyAdjustment(g, l) : drawNode(g, l, { clipBase: baseAlpha, clipOf: base }));
          Blend.draw(ctx, group, base.blendMode, base.opacity / 100);
        }
      }
      i = j - 1;
    }
  }
  function compositeTo(ctx) {
    const list = Layers.childrenOf(null); let i = live ? list.findIndex(touched) : 0; while (i > 0 && list[i].clip) i--;
    if (i < 1) return renderList(ctx, list);
    if (!live.below) { live.below = fresh(); renderList(live.below.getContext('2d'), list.slice(0, i)); }
    ctx.drawImage(live.below, 0, 0); renderList(ctx, list.slice(i));
  }

  let viewFilter = null;                 // vista especial (Seleccionar y aplicar máscara)
  function setViewFilter(fn) { viewFilter = fn; composite(); }
  let cpu = null;
  function composite() {
    const ctx = mainCanvas.getContext('2d');
    ctx.clearRect(0, 0, mainCanvas.width, mainCanvas.height);
    // con capas de ajuste hay que leer píxeles: es más rápido componer en memoria
    if (Layers.getAll().some(l => l.adj && l.visible)) {
      if (!cpu || cpu.canvas.width !== mainCanvas.width || cpu.canvas.height !== mainCanvas.height) { const c = document.createElement('canvas'); c.width = mainCanvas.width; c.height = mainCanvas.height; cpu = c.getContext('2d', { willReadFrequently: true }); }
      cpu.clearRect(0, 0, mainCanvas.width, mainCanvas.height); compositeTo(cpu); ctx.drawImage(cpu.canvas, 0, 0);
    } else { cpu = null; compositeTo(ctx); }
    if (viewFilter) viewFilter(ctx); else Channels.view(ctx);
    updateLayerThumbs();
  }

  function flattenedImageData() {
    const c = document.createElement('canvas');
    c.width = mainCanvas.width; c.height = mainCanvas.height;
    compositeTo(c.getContext('2d'));
    return c.getContext('2d').getImageData(0, 0, c.width, c.height);
  }
  function flattenedCanvas() {
    const c = document.createElement('canvas');
    c.width = mainCanvas.width; c.height = mainCanvas.height;
    compositeTo(c.getContext('2d'));
    return c;
  }

  // ── Cuadrícula y reglas ───────────────────────────────────────────────────
  function drawGrid() {
    const ctx = gridCanvas.getContext('2d');
    const { width, height } = Layers.getSize();
    ctx.clearRect(0, 0, width, height);
    const step = 32;
    ctx.strokeStyle = 'rgba(90,169,255,0.28)';
    ctx.lineWidth = 1 / zoom;
    ctx.beginPath();
    for (let x = 0; x <= width; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
    for (let y = 0; y <= height; y += step) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
    ctx.stroke();
  }
  function clearGrid() { gridCanvas.getContext('2d').clearRect(0, 0, gridCanvas.width, gridCanvas.height); }

  function drawRulers() {
    const rH = document.getElementById('ruler-h'), rV = document.getElementById('ruler-v');
    const W = viewport.clientWidth, H = viewport.clientHeight;
    rH.width = W; rH.height = 20; rV.width = 20; rV.height = H;
    rH.style.width = W + 'px'; rV.style.height = H + 'px';
    const ch = rH.getContext('2d'), cv = rV.getContext('2d');
    [ch, cv].forEach(c => { c.fillStyle = '#0e0f14'; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.fillStyle = 'rgba(236,232,225,.45)'; c.font = '9px "Geist Mono", monospace'; });
    const target = 80 / zoom;
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
    const step = steps.find(s => s >= target) || 1000;
    const startX = -panX / zoom, startY = -panY / zoom;
    for (let v = Math.floor(startX / step) * step; v < startX + W / zoom; v += step / 5) {
      const sx = (v - startX) * zoom; const big = Math.round(v / step * 5) % 5 === 0;
      ch.fillRect(sx, big ? 8 : 15, 1, big ? 12 : 5); if (big) ch.fillText(Math.round(v), sx + 3, 9);
    }
    for (let v = Math.floor(startY / step) * step; v < startY + H / zoom; v += step / 5) {
      const sy = (v - startY) * zoom; const big = Math.round(v / step * 5) % 5 === 0;
      cv.fillRect(big ? 8 : 15, sy, big ? 12 : 5, 1);
      if (big) { cv.save(); cv.translate(9, sy - 3); cv.rotate(-Math.PI / 2); cv.fillText(Math.round(v), 0, 0); cv.restore(); }
    }
  }

  // ── Zoom y desplazamiento ─────────────────────────────────────────────────
  function applyTransform() {
    container.style.transform = `translate(${Math.round(panX)}px, ${Math.round(panY)}px) scale(${zoom})`;
    container.classList.toggle('pixelated', zoom >= 2);
    if (showRulers) drawRulers();
    if (showGrid) drawGrid();
    updateZoomDisplay();
  }
  // zoom manteniendo fijo el punto de pantalla (vx, vy) relativo al viewport
  function zoomAt(newZoom, vx, vy) {
    newZoom = Utils.clamp(newZoom, 0.02, 64);
    if (vx == null) { vx = viewport.clientWidth / 2; vy = viewport.clientHeight / 2; }
    const dx = (vx - panX) / zoom, dy = (vy - panY) / zoom;
    zoom = newZoom;
    panX = vx - dx * zoom; panY = vy - dy * zoom;
    applyTransform();
  }
  const LEVELS = [0.02, 0.03, 0.05, 0.0833, 0.125, 0.1667, 0.25, 0.333, 0.5, 0.6667, 1, 1.5, 2, 3, 4, 5, 6, 8, 12, 16, 24, 32, 64];
  function zoom_(dir, vx, vy) {
    const next = dir > 0 ? LEVELS.find(l => l > zoom * 1.001) : [...LEVELS].reverse().find(l => l < zoom * 0.999);
    zoomAt(next || zoom, vx, vy);
  }
  function zoomTo(val) { zoomAt(val); }
  function zoomFit() {
    const { width, height } = Layers.getSize();
    const vw = Math.max(100, viewport.clientWidth - 60), vh = Math.max(100, viewport.clientHeight - 60);
    zoom = Math.min(vw / width, vh / height, 1);
    panX = (viewport.clientWidth - width * zoom) / 2;
    panY = (viewport.clientHeight - height * zoom) / 2;
    applyTransform();
  }
  function setView(v) { ({ zoom, panX, panY } = v); applyTransform(); }
  function pan(dx, dy) { panX += dx; panY += dy; applyTransform(); }
  function getZoom() { return zoom; }

  function onWheel(e) {
    e.preventDefault();
    const r = viewport.getBoundingClientRect();
    if (e.ctrlKey || e.altKey || !e.shiftKey && Math.abs(e.deltaX) < 1 && !e.metaKey) {
      // rueda = zoom hacia el cursor (como Photoshop con "Zoom con rueda")
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
      zoomAt(zoom * f, e.clientX - r.left, e.clientY - r.top);
    } else {
      pan(-e.deltaX, -e.deltaY);
    }
  }

  // ── Superposición (hormigas, previsualizaciones, cursor de pincel) ────────
  function renderOverlay() {
    const ctx = overlayCanvas.getContext('2d');
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    const o = Tools.antsOffset();
    ctx.save(); ctx.translate(o.x, o.y); Selection.drawAnts(ctx, zoom); ctx.restore();
    Guides.draw(ctx, zoom);
    Paths.draw(ctx, zoom);
    Tools.drawOverlay(ctx, zoom, pointer);
  }
  function setPointer(x, y, inside) { pointer.x = x; pointer.y = y; pointer.inside = inside; }

  function clearOverlay() { overlayCanvas.getContext('2d').clearRect(0, 0, overlayCanvas.width, overlayCanvas.height); }
  function getOverlay() { return overlayCanvas; }
  function getOverlayCtx() { return overlayCanvas.getContext('2d'); }
  function getMain() { return mainCanvas; }
  function getViewport() { return viewport; }

  // miniaturas del panel de capas
  let thumbRaf = 0;
  function updateLayerThumbs() {
    if (thumbRaf) return;
    thumbRaf = requestAnimationFrame(() => {
      thumbRaf = 0;
      Layers.getAll().forEach((layer, i) => {
        const el = document.querySelector(`.layer-thumb[data-layer="${i}"] canvas`);
        if (el) { const c = el.getContext('2d'); c.clearRect(0, 0, el.width, el.height); c.drawImage(layer.display || layer.canvas, 0, 0, el.width, el.height); }
        const m = document.querySelector(`.mask-thumb[data-layer="${i}"] canvas`);
        if (m && layer.mask) m.getContext('2d').drawImage(layer.mask, 0, 0, m.width, m.height);
      });
      Channels.thumbs();
    });
  }

  // ── Exportar ──────────────────────────────────────────────────────────────
  function exportAs(format = 'png', quality = 0.92, name = 'CreatePhotographer') {
    const { width, height } = Layers.getSize();
    const tmp = document.createElement('canvas');
    tmp.width = width; tmp.height = height;
    const ctx = tmp.getContext('2d');
    if (format === 'jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, width, height); }
    compositeTo(ctx);
    const mime = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }[format] || 'image/png';
    tmp.toBlob(b => download(b, `${name}.${format === 'jpeg' ? 'jpg' : format}`), mime, quality);
  }
  function download(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function updateZoomDisplay() {
    const z = Math.round(zoom * 1000) / 10;
    document.getElementById('zoom-display').textContent = (z % 1 ? z.toFixed(1) : z) + '%';
  }
  function updateSizeDisplay() {
    const { width, height } = Layers.getSize();
    document.getElementById('canvas-size-display').textContent = `${width} × ${height} px`;
  }

  // ── Barra espaciadora = mano temporal ─────────────────────────────────────
  function onKeyDown(e) {
    if (e.code === 'Space' && !spaceHeld && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
      spaceHeld = true;
      document.getElementById('main-layout').dataset.cursor = 'grab';
      e.preventDefault();
    }
  }
  function onKeyUp(e) {
    if (e.code === 'Space') { spaceHeld = false; UI.updateCursorForTool(Tools.getTool()); }
  }
  function isSpaceHeld() { return spaceHeld; }

  function toggleGrid() { showGrid = !showGrid; showGrid ? drawGrid() : clearGrid(); }
  function toggleRulers() {
    showRulers = !showRulers;
    document.getElementById('canvas-wrapper').classList.toggle('with-rulers', showRulers);
    ['ruler-h', 'ruler-v', 'rulers-corner'].forEach(id => document.getElementById(id).classList.toggle('hidden', !showRulers));
    if (showRulers) drawRulers();
  }

  window.addEventListener('resize', () => { if (showRulers) drawRulers(); });

  return {
    init, composite, compositeTo, renderList, setLive, setViewFilter, pixels: () => ({ zoom, panX, panY }), setView, flattenedImageData, flattenedCanvas,
    drawGrid, clearGrid, drawRulers, toggleGrid, toggleRulers,
    zoom: zoom_, zoomTo, zoomAt, zoomFit, pan, getZoom, isSpaceHeld,
    renderOverlay, setPointer, clearOverlay, getOverlay, getOverlayCtx, getMain, getViewport,
    onWheel, onKeyDown, onKeyUp, exportAs, download, updateSizeDisplay,
  };
})();
