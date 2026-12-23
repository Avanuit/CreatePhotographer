// ─── Layer Manager ─────────────────────────────────────────────────────────
// Modelo de capas completo: máscaras, máscaras de recorte, bloqueos, relleno,
// estilos de capa, capas de texto editables y orden. Todas las capas tienen el
// tamaño del documento.

const Layers = (() => {

  let layers = [];
  let activeIndex = 0;
  let layerCounter = 0;
  let editTarget = 'layer';           // 'layer' | 'mask'
  let pendingTimer = null;
  let docW = 800, docH = 600;
  let selected = new Set();           // ids de las capas seleccionadas en el panel

  const DEFAULT_STYLES = () => ({
    shadow: { on: false, color: '#000000', opacity: 60, angle: 120, distance: 10, size: 14 },
    innerShadow: { on: false, color: '#000000', opacity: 60, angle: 120, distance: 6, size: 10 },
    glow:   { on: false, color: '#ffe08a', opacity: 70, size: 18 },
    innerGlow: { on: false, color: '#ffe08a', opacity: 70, size: 14 },
    bevel:  { on: false, depth: 100, size: 8, soften: 0, angle: 120, altitude: 30, hi: '#ffffff', hiOp: 75, lo: '#000000', loOp: 60 },
    satin:  { on: false, color: '#000000', opacity: 40, angle: 20, distance: 14, size: 16 },
    overlay:{ on: false, color: '#5aa9ff', opacity: 100 },
    gradient: { on: false, stops: [[0, '#ff6a3d', 1], [1, '#7b7dff', 1]], type: 'linear', angle: 90, opacity: 100, reverse: false },
    pattern: { on: false, id: 'dots', scale: 100, opacity: 100 },
    stroke: { on: false, color: '#000000', size: 3, opacity: 100 },
  });
  const jc = o => o == null ? null : JSON.parse(JSON.stringify(o));
  const fullStyles = s => { const d = DEFAULT_STYLES(); for (const k in d) if (s && s[k]) Object.assign(d[k], jc(s[k])); return d; };

  function newCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // ── Fábrica ───────────────────────────────────────────────────────────────
  function createLayer(name, width, height, fillColor = null) {
    layerCounter++;
    const canvas = newCanvas(width, height);
    if (fillColor) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = fillColor;
      ctx.fillRect(0, 0, width, height);
    }
    return {
      id: layerCounter, name: name || `Capa ${layerCounter}`, canvas,
      visible: true, opacity: 100, fill: 100, blendMode: 'source-over',
      locked: false, lockAlpha: false, clip: false,
      mask: null, maskEnabled: true, maskAlpha: null, maskDirty: true,
      styles: DEFAULT_STYLES(), text: null, display: null,
      kind: 'pixel', group: null, open: true, link: null,
      maskLinked: true, maskDensity: 100, maskFeather: 0,
      adj: null,        // capa de ajuste      { key, params }
      gen: null,        // capa de relleno     { type: solid|gradient|pattern, … }
      vector: null,     // capa de forma       { paths, fill, stroke, width }
      smart: null,      // objeto inteligente  { src, nx, ny, pts }
      filters: null,    // filtros inteligentes [{ key, params, on }]
    };
  }
  // copia de todos los campos que no son canvas
  function cloneMeta(l) {
    return {
      name: l.name, visible: l.visible, opacity: l.opacity, fill: l.fill, blendMode: l.blendMode, locked: l.locked, lockAlpha: l.lockAlpha, clip: l.clip,
      kind: l.kind || 'pixel', group: l.group ?? null, open: l.open ?? true, link: l.link ?? null,
      maskEnabled: l.maskEnabled, maskLinked: l.maskLinked ?? true, maskDensity: l.maskDensity ?? 100, maskFeather: l.maskFeather ?? 0,
      styles: fullStyles(l.styles), text: jc(l.text), adj: jc(l.adj), gen: jc(l.gen), vector: jc(l.vector), filters: jc(l.filters),
      smart: l.smart ? { src: l.smart.src, nx: l.smart.nx, ny: l.smart.ny, pts: jc(l.smart.pts) } : null,
    };
  }
  const copyOf = c => { const o = newCanvas(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); return o; };
  const isLive = l => !!(l.text || l.smart || l.vector || l.gen || l.adj || l.kind === 'group');
  function liveName(l) { return l.kind === 'group' ? 'un grupo' : l.adj ? 'una capa de ajuste' : l.text ? 'una capa de texto' : l.smart ? 'un objeto inteligente' : l.vector ? 'una capa de forma' : l.gen ? 'una capa de relleno' : ''; }
  // ¿se pueden modificar píxeles en el destino actual?
  function paintable(silent) {
    const l = layers[activeIndex], say = m => { if (!silent) UI.toast(m); return false; };
    if (Channels.editCanvas()) return true;
    if (l.locked) return say('La capa está bloqueada');
    if (editTarget === 'mask' && l.mask) return true;
    if (l.kind === 'group') return say('Elige una capa dentro del grupo');
    if (l.adj) return say('Es una capa de ajuste: pinta en su máscara');
    if (isLive(l)) return say(`Es ${liveName(l)}: rasterízala para editar sus píxeles (Capa › Rasterizar)`);
    return true;
  }

  // ── Árbol (grupos) ────────────────────────────────────────────────────────
  // La lista es plana de abajo a arriba; un grupo va justo encima de su contenido
  // y cada capa guarda en `group` el id de su grupo.
  const byId = id => layers.find(l => l.id === id);
  function isInside(l, gid) { let g = l.group; while (g != null) { if (g === gid) return true; g = byId(g)?.group ?? null; } return false; }
  function descendants(l) { return l.kind === 'group' ? layers.filter(x => isInside(x, l.id)) : []; }
  function childrenOf(gid) { return layers.filter(l => (l.group ?? null) === gid); }
  function blockStart(i) { const l = layers[i]; if (l.kind !== 'group') return i; let s = i; while (s > 0 && isInside(layers[s - 1], l.id)) s--; return s; }
  function depth(l) { let d = 0, g = l.group; while (g != null && d < 20) { d++; g = byId(g)?.group ?? null; } return d; }
  // capas seleccionadas sin repetir las que ya van dentro de un grupo seleccionado
  function topSelected() {
    const sel = layers.filter(l => selected.has(l.id));
    const list = sel.length ? sel : [layers[activeIndex]];
    return list.filter(l => !list.some(g => g !== l && g.kind === 'group' && isInside(l, g.id)));
  }
  // capas con contenido propio afectadas por mover/transformar
  function leaves() {
    const out = new Set();
    const add = l => { out.add(l); if (l.kind === 'group') descendants(l).forEach(d => out.add(d)); };
    topSelected().forEach(l => { add(l); if (l.link) layers.filter(x => x.link === l.link).forEach(add); });
    return layers.filter(l => out.has(l) && (l.kind !== 'group' || l.mask));
  }
  function isSelected(l) { return selected.has(l.id); }
  function getSelected() { return layers.filter(l => selected.has(l.id)); }
  function selectLayer(index, how) {
    const l = layers[index];
    if (how === 'toggle') {
      if (selected.has(l.id) && selected.size > 1) { selected.delete(l.id); if (index === activeIndex) activeIndex = layers.findIndex(x => selected.has(x.id)); }
      else { selected.add(l.id); activeIndex = index; }
    } else {
      const a = Math.min(index, activeIndex), b = Math.max(index, activeIndex);
      for (let i = a; i <= b; i++) selected.add(layers[i].id);
      activeIndex = index;
    }
    editTarget = 'layer';
    UI.renderLayersList(); UI.updateStatus();
  }
  function groupSelected(name) {
    const tops = topSelected();
    const g = createLayer(name || `Grupo ${layers.filter(l => l.kind === 'group').length + 1}`, 1, 1);
    g.kind = 'group'; g.group = tops[tops.length - 1].group ?? null; g.blendMode = 'pass-through';
    const blocks = []; tops.forEach(t => { const i = layers.indexOf(t); blocks.push(...layers.slice(blockStart(i), i + 1)); });
    const topLayer = blocks[blocks.length - 1], out = [];
    layers.forEach(l => { if (!blocks.includes(l)) out.push(l); else if (l === topLayer) out.push(...blocks, g); });
    tops.forEach(t => { t.group = g.id; });
    layers = out; setOnly(g);
  }
  function ungroup() {
    const tops = topSelected().filter(l => l.kind === 'group'); if (!tops.length) return UI.toast('Selecciona un grupo');
    const act = layers[activeIndex];
    tops.forEach(g => { layers.forEach(l => { if (l.group === g.id) l.group = g.group; }); });
    const at = layers.indexOf(act);
    layers = layers.filter(l => !tops.includes(l));
    if (!layers.length) { layers = [createLayer('Capa', docW, docH)]; }
    setOnly(layers[Utils.clamp(at - 1, 0, layers.length - 1)]);
  }
  function setOnly(l) { activeIndex = Math.max(0, layers.indexOf(l)); selected = new Set([layers[activeIndex].id]); editTarget = 'layer'; UI.renderLayersList(); Canvas.composite(); }
  function fixTree() { layers.forEach(l => { if (l.group != null && !byId(l.group)) l.group = null; }); }
  function linkSelected() {
    const list = topSelected();
    if (list.length < 2 && !list[0].link) return UI.toast('Selecciona dos o más capas (Ctrl+clic) para enlazarlas');
    const on = !(list[0].link && list.every(l => l.link === list[0].link)), id = on ? Date.now() : null;
    list.forEach(l => { l.link = id; }); UI.renderLayersList();
  }
  // inserta una capa nueva en el sitio natural respecto a la activa
  function insert(layer) {
    const a = layers[activeIndex]; let at = activeIndex + 1;
    if (a.kind === 'group' && a.open) { at = activeIndex; layer.group = a.id; } else layer.group = a.group ?? null;
    layers.splice(at, 0, layer); activeIndex = at; selected = new Set([layer.id]);
    editTarget = 'layer';
    UI.renderLayersList(); Canvas.composite();
    return layer;
  }

  // ── Capas "vivas": se regeneran a partir de sus datos ─────────────────────
  function render(l) {
    if (l.text) renderText(l);
    else if (l.vector) renderVector(l);
    else if (l.gen) renderGen(l);
    else if (l.smart) renderSmart(l);
    else l.display = null;
  }
  function renderVector(l) {
    const c = l.canvas.getContext('2d'), v = l.vector; c.clearRect(0, 0, docW, docH); c.save();
    c.beginPath(); Paths.trace(c, v.paths); c.lineJoin = v.join || 'round'; c.lineCap = v.cap || 'round';
    if (v.fill) { c.fillStyle = v.fill; c.fill('evenodd'); }
    if (v.stroke && v.width > 0) { c.strokeStyle = v.stroke; c.lineWidth = v.width; if (v.dash) c.setLineDash([v.dash, v.dash]); c.stroke(); }
    c.restore();
  }
  function renderGen(l) {
    const c = l.canvas.getContext('2d'), g = l.gen; c.clearRect(0, 0, docW, docH);
    if (g.type === 'solid') { c.fillStyle = g.color; c.fillRect(0, 0, docW, docH); }
    else if (g.type === 'gradient') c.drawImage(Gradients.render(docW, docH, { ...g, type: g.kind || 'linear' }), 0, 0);
    else if (g.type === 'pattern') c.drawImage(Patterns.tile(g.id, docW, docH, g.scale), 0, 0);
  }
  function renderSmart(l) {
    const c = l.canvas.getContext('2d');
    c.clearRect(0, 0, docW, docH);
    Warp.drawLattice(c, l.smart.src, l.smart);
    runFilters(l);
  }
  function runFilters(l) {
    const on = (l.filters || []).filter(f => f.on !== false);
    l.display = null; if (!on.length) return;
    let cur = l.canvas;
    on.forEach(f => { cur = Adjust.process(f.key, cur, f.params); });
    l.display = cur;
  }
  function toSmart() {
    const tops = topSelected(), one = tops.length === 1 ? tops[0] : null;
    if (one && one.adj) return UI.toast('Una capa de ajuste sola no puede ser un objeto inteligente');
    const src = newCanvas(docW, docH), sc = src.getContext('2d');
    const keep = one ? { opacity: one.opacity, blendMode: one.blendMode === 'pass-through' ? 'source-over' : one.blendMode, fill: one.fill, styles: one.styles, clip: one.clip, mask: one.mask, maskEnabled: one.maskEnabled, maskDirty: true } : {};
    if (one && one.kind !== 'group') sc.drawImage(one.display || one.canvas, 0, 0);
    else if (one) Canvas.renderList(sc, childrenOf(one.id));
    else Canvas.renderList(sc, tops);
    const b = Warp.alphaBounds(src) || { x: 0, y: 0, w: docW, h: docH };
    const crop = newCanvas(b.w, b.h); crop.getContext('2d').drawImage(src, -b.x, -b.y);
    const l = createLayer(tops[tops.length - 1].name, docW, docH);
    Object.assign(l, keep, { filters: [], smart: { src: crop, nx: 1, ny: 1, pts: [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x, y: b.y + b.h }, { x: b.x + b.w, y: b.y + b.h }] } });
    render(l); replaceWith(tops, l); setOnly(l);
  }
  // sustituye un conjunto de capas (con sus bloques) por una sola
  function replaceWith(tops, l) {
    const top = tops[tops.length - 1]; l.group = top.group ?? null;
    const gone = new Set(); tops.forEach(t => { gone.add(t); descendants(t).forEach(d => gone.add(d)); });
    const out = []; layers.forEach(x => { if (x === top) out.push(l); else if (!gone.has(x)) out.push(x); });
    layers = out; fixTree(); activeIndex = layers.indexOf(l); selected = new Set([l.id]); editTarget = 'layer';
  }
  function addAdjustment(key, params) {
    const l = createLayer((Adjust.CATALOG[key] || Adjust.INSTANT[key]).title, 1, 1); l.kind = 'adj'; l.adj = { key, params };
    insert(l); addMask(Selection.has() ? 'selection' : 'reveal'); Selection.clear(); return l;
  }
  function addGen(gen, name) {
    const l = createLayer(name, docW, docH); l.gen = gen; render(l); insert(l);
    if (Selection.has()) { addMask('selection'); Selection.clear(); } return l;
  }
  function addVector(vector, name) { const l = createLayer(name, docW, docH); l.vector = vector; render(l); return insert(l); }


  // ── Documento ─────────────────────────────────────────────────────────────
  function init(width, height, bgColor = 'white') {
    layers = [];
    layerCounter = 0;
    activeIndex = 0;
    editTarget = 'layer';
    docW = width; docH = height;
    const bg = createLayer('Fondo', width, height, bgColor === 'transparent' ? null : bgColor);
    layers.push(bg); selected = new Set([bg.id]);
    Channels.reset(); Paths.reset(); Guides.reset();
    if (typeof Selection !== 'undefined') Selection.reset(width, height);
    UI.renderLayersList();
  }

  function getSize() { return { width: docW, height: docH }; }

  // ── Crear / borrar ────────────────────────────────────────────────────────
  function addLayer(name) { return insert(createLayer(name, docW, docH)); }

  function cloneLayer(src, name) {
    const dup = createLayer(name, 1, 1), id = dup.id;
    Object.assign(dup, cloneMeta(src), { id, name, canvas: copyOf(src.canvas) });
    if (src.mask) dup.mask = copyOf(src.mask);
    if (src.smart) runFilters(dup);
    return dup;
  }
  function cloneBlock(l) {
    const i = layers.indexOf(l), map = new Map(), out = [];
    layers.slice(blockStart(i), i + 1).forEach(s => { const d = cloneLayer(s, s === l ? s.name + ' copia' : s.name); map.set(s.id, d.id); out.push([s, d]); });
    out.forEach(([s, d]) => { if (s !== l) d.group = map.get(s.group); });
    return out.map(([, d]) => d);
  }
  function duplicateLayer() {
    const tops = topSelected(), made = [];
    tops.forEach(l => { const b = cloneBlock(l); layers.splice(layers.indexOf(l) + 1, 0, ...b); made.push(b[b.length - 1]); });
    activeIndex = layers.indexOf(made[made.length - 1]); selected = new Set(made.map(l => l.id)); editTarget = 'layer';
    UI.renderLayersList(); Canvas.composite();
  }

  function deleteLayer(index) {
    const tops = index == null ? topSelected() : [layers[index]].filter(Boolean);
    const gone = new Set(); tops.forEach(t => { gone.add(t); descendants(t).forEach(d => gone.add(d)); });
    if (gone.size >= layers.length) return UI.toast('El documento necesita al menos una capa');
    const act = layers[activeIndex], at = layers.findIndex(l => gone.has(l));
    layers = layers.filter(l => !gone.has(l));
    activeIndex = layers.includes(act) ? layers.indexOf(act) : Utils.clamp(at - 1, 0, layers.length - 1);
    selected = new Set([layers[activeIndex].id]);
    editTarget = 'layer';
    UI.renderLayersList(); Canvas.composite();
  }

  // capa vía copiar / cortar (Ctrl+J / Ctrl+Shift+J)
  function layerVia(cut) {
    const src = layers[activeIndex];
    if (!Selection.has() && !cut) return duplicateLayer();
    if (src.kind === 'group' || src.adj) return UI.toast('Elige una capa con píxeles');
    if (cut && isLive(src)) return UI.toast(`Es ${liveName(src)}: rasterízala para cortar`);
    const nl = createLayer(src.name + (cut ? ' (cortada)' : ' copia'), docW, docH), nctx = nl.canvas.getContext('2d');
    nctx.drawImage(src.display || src.canvas, 0, 0);
    if (Selection.has()) {
      nctx.globalCompositeOperation = 'destination-in'; nctx.drawImage(Selection.getMask(), 0, 0); nctx.globalCompositeOperation = 'source-over';
      if (cut && !src.locked) { const s = src.canvas.getContext('2d'); s.save(); s.globalCompositeOperation = 'destination-out'; s.drawImage(Selection.getMask(), 0, 0); s.restore(); }
    } else if (cut && !src.locked) src.canvas.getContext('2d').clearRect(0, 0, docW, docH);
    insert(nl);
  }

  // ── Combinar ──────────────────────────────────────────────────────────────
  function mergeSet(tops, name, keep = {}) {
    const out = createLayer(name, docW, docH);
    Canvas.renderList(out.canvas.getContext('2d'), tops);
    Object.assign(out, keep); replaceWith(tops, out);
    UI.renderLayersList(); Canvas.composite();
  }
  function mergeDown() {
    const tops = topSelected(), top = tops[tops.length - 1];
    if (tops.length > 1 || top.kind === 'group') return mergeSet(tops, top.name);
    const sib = childrenOf(top.group ?? null), k = sib.indexOf(top);
    if (k <= 0) return UI.toast('No hay ninguna capa debajo con la que combinar');
    const bot = sib[k - 1], keep = { opacity: bot.opacity, blendMode: bot.blendMode === 'pass-through' ? 'source-over' : bot.blendMode, clip: bot.clip };
    Object.assign(bot, { opacity: 100, blendMode: 'source-over', clip: false });
    mergeSet([bot, top], bot.name, keep);
  }
  const shown = l => l.visible && (l.group == null || shown(byId(l.group)));
  function mergeVisible() {
    const out = createLayer('Visible combinado', docW, docH);
    Canvas.compositeTo(out.canvas.getContext('2d'));
    layers = [out, ...layers.filter(l => !shown(l))]; fixTree(); setOnly(out);
  }
  function stampVisible() {
    const out = createLayer('Visible estampado', docW, docH);
    Canvas.compositeTo(out.canvas.getContext('2d')); layers.push(out); setOnly(out);
  }
  function flatten() {
    const flat = createLayer('Fondo', docW, docH), ctx = flat.canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, docW, docH);
    ctx.drawImage(Canvas.flattenedCanvas(), 0, 0); layers = [flat]; setOnly(flat);
  }

  function hasStyles(l) { const s = l.styles; for (const k in s) if (s[k].on) return true; return false; }
  let styleClip = null;
  function copyStyle() { styleClip = jc(layers[activeIndex].styles); UI.toast('Estilo de capa copiado'); }
  function pasteStyle() { if (!styleClip) return UI.toast('No hay ningún estilo copiado'); topSelected().forEach(l => { l.styles = fullStyles(styleClip); }); UI.renderLayersList(); Canvas.composite(); }
  function clearStyle() { topSelected().forEach(l => { l.styles = DEFAULT_STYLES(); }); UI.renderLayersList(); Canvas.composite(); }

  // ── Orden ─────────────────────────────────────────────────────────────────
  // mueve el bloque de `from` (capa o grupo) junto a `ref`: 'above' | 'below' | 'into'
  function placeLayer(from, ref, where) {
    const l = layers[from], r = layers[ref];
    if (!l || !r || l === r || isInside(r, l.id)) return;
    const s = blockStart(from), block = layers.splice(s, from - s + 1);
    let i = layers.indexOf(r);
    if (where === 'into') l.group = r.id;
    else { l.group = r.group ?? null; i = where === 'above' ? i + 1 : blockStart(i); }
    layers.splice(i, 0, ...block);
    activeIndex = layers.indexOf(l); selected = new Set([l.id]);
    UI.renderLayersList(); Canvas.composite();
  }
  function moveLayer(from, to) { to = Utils.clamp(to, 0, layers.length - 1); if (from !== to) placeLayer(from, to, to > from ? 'above' : 'below'); }
  function arrange(dir) {
    const l = layers[activeIndex], sib = childrenOf(l.group ?? null), k = sib.indexOf(l);
    const t = dir === 'front' ? sib.length - 1 : dir === 'back' ? 0 : dir === 'up' ? k + 1 : k - 1;
    if (!sib[t] || t === k) return;
    placeLayer(activeIndex, layers.indexOf(sib[t]), t > k ? 'above' : 'below');
  }
  function reverseSelected() {
    const tops = topSelected(); if (tops.length < 2) return UI.toast('Selecciona varias capas');
    for (let i = 1; i < tops.length; i++) placeLayer(layers.indexOf(tops[i]), layers.indexOf(tops[i - 1]), 'below');
    selected = new Set(tops.map(l => l.id)); UI.renderLayersList();
  }

  // ── Propiedades ───────────────────────────────────────────────────────────
  function setActive(index, target = 'layer') {
    Channels.exitAlpha();
    activeIndex = Utils.clamp(index, 0, layers.length - 1);
    const l = layers[activeIndex]; selected = new Set([l.id]);
    editTarget = (target === 'mask' || l.adj) && l.mask ? 'mask' : 'layer';
    Paths.deselect();
    UI.renderLayersList();
    UI.updateStatus();
  }
  function toggleVisibility(index) { layers[index].visible = !layers[index].visible; UI.renderLayersList(); Canvas.composite(); }
  function setOpacity(index, val) { layers[index].opacity = Utils.clamp(val, 0, 100); Canvas.composite(); }
  function setFill(index, val) { layers[index].fill = Utils.clamp(val, 0, 100); Canvas.composite(); }
  function setBlend(index, mode) { layers[index].blendMode = mode; Canvas.composite(); }
  function rename(index, name) { if (name) layers[index].name = name; UI.renderLayersList(); }
  function toggleClip(index = activeIndex) { if (childrenOf(layers[index].group ?? null)[0] === layers[index]) return UI.toast('No hay capa debajo a la que recortar'); layers[index].clip = !layers[index].clip; UI.renderLayersList(); Canvas.composite(); }

  // ── Máscaras ──────────────────────────────────────────────────────────────
  function addMask(mode = 'reveal') {
    const l = layers[activeIndex];
    const { width, height } = getSize();
    const m = newCanvas(width, height);
    const ctx = m.getContext('2d');
    ctx.fillStyle = mode === 'hide' ? '#000' : '#fff';
    ctx.fillRect(0, 0, width, height);
    if (mode === 'selection' && Selection.has()) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
      const tmp = newCanvas(width, height), t = tmp.getContext('2d');
      t.fillStyle = '#fff'; t.fillRect(0, 0, width, height);
      t.globalCompositeOperation = 'destination-in'; t.drawImage(Selection.getMask(), 0, 0);
      ctx.drawImage(tmp, 0, 0);
    }
    l.mask = m; l.maskEnabled = true; l.maskDirty = true;
    editTarget = 'mask';
    UI.renderLayersList();
    Canvas.composite();
  }
  function deleteMask(apply = false) {
    const l = layers[activeIndex];
    if (!l.mask) return;
    if (apply) {
      const ctx = l.canvas.getContext('2d');
      ctx.save(); ctx.globalCompositeOperation = 'destination-in'; ctx.drawImage(getMaskAlpha(l), 0, 0); ctx.restore();
    }
    l.mask = null; l.maskAlpha = null;
    editTarget = 'layer';
    UI.renderLayersList();
    Canvas.composite();
  }
  function toggleMaskEnabled(index = activeIndex) { const l = layers[index]; if (!l.mask) return; l.maskEnabled = !l.maskEnabled; UI.renderLayersList(); Canvas.composite(); }

  // máscara en escala de grises → canal alfa (cacheada)
  function getMaskAlpha(l) {
    if (!l.mask) return null;
    if (!l.maskAlpha || l.maskDirty) {
      const { width, height } = getSize();
      if (!l.maskAlpha || l.maskAlpha.width !== width || l.maskAlpha.height !== height) l.maskAlpha = newCanvas(width, height);
      const src = l.mask.getContext('2d').getImageData(0, 0, width, height);
      const d = src.data, k = (l.maskDensity ?? 100) / 100;
      for (let i = 0; i < d.length; i += 4) { const v = 255 - (255 - d[i]) * k; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = v * d[i + 3] / 255; }
      l.maskAlpha.getContext('2d').putImageData(src, 0, 0);
      if (l.maskFeather > 0) { const t = copyOf(l.maskAlpha), c = l.maskAlpha.getContext('2d'); c.save(); c.globalCompositeOperation = 'copy'; c.filter = `blur(${l.maskFeather / 2}px)`; c.drawImage(t, 0, 0); c.restore(); }
      l.maskDirty = false;
    }
    return l.maskAlpha;
  }

  function getEditTarget() { return Channels.editCanvas() ? 'mask' : editTarget; }
  function setEditTarget(t) { editTarget = t === 'mask' && layers[activeIndex].mask ? 'mask' : 'layer'; UI.renderLayersList(); }
  function getEditCanvas() { const l = layers[activeIndex], ch = Channels.editCanvas(); if (ch) return ch; return editTarget === 'mask' && l.mask ? l.mask : l.canvas; }
  // imagen de la que se muestrea: canal, máscara, o capa con sus filtros aplicados
  function pixelSource() { const l = layers[activeIndex], c = getEditCanvas(); if (c !== l.canvas) return c; return l.kind === 'group' || l.adj ? Canvas.flattenedCanvas() : l.display || l.canvas; }
  function markEdited() { const l = layers[activeIndex]; if (editTarget === 'mask') l.maskDirty = true; }

  // ── Texto ─────────────────────────────────────────────────────────────────
  // Coordenadas locales: origen en la línea base de la primera línea; t.m es la
  // matriz lineal [a,b,c,d] (escala/rotación/sesgo) y (t.x, t.y) la posición.
  const mctx = newCanvas(4, 4).getContext('2d');
  const fontOf = t => `${t.italic ? 'italic ' : ''}${t.bold ? 700 : 400} ${t.size}px "${t.font}", sans-serif`;
  function setFont(c, t) { c.font = fontOf(t); c.letterSpacing = ((t.tracking || 0) / 1000 * t.size) + 'px'; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fontVariantCaps = t.caps === 'small' ? 'small-caps' : 'normal'; }
  const textStr = t => t.caps === 'all' ? String(t.content).toUpperCase() : String(t.content);
  function textLayout(t) {
    setFont(mctx, t);
    const lh = t.size * (t.leading || 1.2), lines = []; let y = 0;
    const width = s => mctx.measureText(s).width;
    textStr(t).split('\n').forEach((p, pi) => {
      if (pi) y += lh + (t.paraSpace || 0);
      if (!t.box) { lines.push({ s: p, w: width(p), y, last: true }); return; }
      let cur = null, ind = t.indent || 0;
      p.split(' ').forEach(word => {
        const next = cur == null ? word : cur + ' ' + word;
        if (cur != null && width(next) + ind > t.box) { lines.push({ s: cur, w: width(cur), y, ind }); y += lh; cur = word; ind = 0; } else cur = next;
      });
      lines.push({ s: cur || '', w: width(cur || ''), y, ind, last: true });
    });
    const W = t.box || Math.max(...lines.map(l => l.w), 10), al = t.align || 'left';
    lines.forEach(l => {
      const free = W - l.w - (l.ind || 0);
      if (t.box) l.x = (l.ind || 0) + (al === 'center' ? free / 2 : al === 'right' ? free : 0);
      else l.x = al === 'center' ? -l.w / 2 : al === 'right' ? -l.w : 0;
    });
    return { lines, x: t.box ? 0 : al === 'center' ? -W / 2 : al === 'right' ? -W : 0, y: -t.size, w: W, h: y + t.size * 1.28 };
  }
  function paintText(c, t) {
    c.fillStyle = t.color;
    if (t.vertical) {
      setFont(c, t); c.textAlign = 'center'; c.letterSpacing = '0px';
      const step = t.size * (1 + (t.tracking || 0) / 1000);
      textStr(t).split('\n').forEach((s, i) => [...s].forEach((ch, k) => c.fillText(ch, -i * t.size * (t.leading || 1.2), k * step)));
      return;
    }
    const L = textLayout(t); setFont(c, t);
    L.lines.forEach(l => {
      if (t.align === 'justify' && t.box && !l.last && l.s.includes(' ')) {
        const words = l.s.split(' '), ws = words.map(w => c.measureText(w).width), gap = (t.box - (l.ind || 0) - ws.reduce((a, b) => a + b, 0)) / (words.length - 1);
        let x = l.ind || 0; words.forEach((w, i) => { c.fillText(w, x, l.y); x += ws[i] + gap; });
      } else c.fillText(l.s, l.x, l.y);
      const lw = Math.max(1, t.size / 16);
      if (t.underline) c.fillRect(l.x, l.y + t.size * 0.1, l.w, lw);
      if (t.strike) c.fillRect(l.x, l.y - t.size * 0.28, l.w, lw);
    });
  }
  function renderText(l) {
    const t = l.text; if (!t) return;
    const ctx = l.canvas.getContext('2d'), m = t.m || [1, 0, 0, 1];
    ctx.clearRect(0, 0, l.canvas.width, l.canvas.height);
    ctx.save();
    if (t.path) {
      setFont(ctx, t); ctx.fillStyle = t.color; ctx.textAlign = 'center'; ctx.letterSpacing = '0px';
      const poly = Paths.flatten(t.path); let pos = t.pathStart || 0;
      for (const ch of textStr(t).replace(/\n/g, ' ')) {
        const w = ctx.measureText(ch).width + (t.tracking || 0) / 1000 * t.size, at = Paths.pointAt(poly, pos + w / 2); if (!at) break;
        ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(at.a); ctx.fillText(ch, 0, -(t.baseline || 0)); ctx.restore(); pos += w;
      }
      ctx.restore(); return;
    }
    const hs = (t.hscale || 100) / 100, vs = (t.vscale || 100) / 100;
    ctx.transform(m[0], m[1], m[2], m[3], t.x, t.y); ctx.scale(hs, vs); ctx.translate(0, -(t.baseline || 0));
    if (t.warp && t.warp.style !== 'none' && t.warp.bend) {
      const b = localBounds(t), k = Math.max(0.5, Math.min(3, Math.hypot(m[0], m[1]) * hs)), pad = t.size * 0.2;
      const src = newCanvas(Math.max(2, Math.ceil((b.w + pad * 2) * k)), Math.max(2, Math.ceil((b.h + pad * 2) * k))), sc = src.getContext('2d');
      sc.scale(k, k); sc.translate(pad - b.x, pad - b.y); paintText(sc, t);
      const o = Warp.textWarp(src, t.warp.style, t.warp.bend / 100);
      ctx.drawImage(o.canvas, b.x - pad - o.dx / k, b.y - pad - o.dy / k, o.canvas.width / k, o.canvas.height / k);
    } else paintText(ctx, t);
    ctx.restore();
  }
  function localBounds(t) {
    if (t.vertical) { const cols = String(t.content).split('\n'), lh = t.size * (t.leading || 1.2), n = Math.max(1, ...cols.map(s => [...s].length)); return { x: -(cols.length - 1) * lh - t.size / 2, y: -t.size, w: (cols.length - 1) * lh + t.size, h: n * t.size * (1 + (t.tracking || 0) / 1000) + t.size * 0.28 }; }
    const L = textLayout(t); return { x: L.x, y: L.y, w: L.w, h: L.h };
  }
  function addTextLayer(props) {
    const l = addLayer(props.content.split('\n')[0].slice(0, 24) || 'Texto');
    l.text = { font: 'Geist', size: 48, color: '#000000', bold: false, italic: false, align: 'left', leading: 1.2, tracking: 0, m: [1, 0, 0, 1], ...props };
    renderText(l);
    UI.renderLayersList();
    Canvas.composite();
    return l;
  }
  function updateText(l, props) { Object.assign(l.text, props); l.name = l.text.content.split('\n')[0].slice(0, 24) || 'Texto'; renderText(l); UI.renderLayersList(); Canvas.composite(); }
  function rasterize() {
    topSelected().forEach(l => {
      if (l.kind === 'group' || l.adj) return;
      if (l.display) { l.canvas = copyOf(l.display); l.display = null; }
      Object.assign(l, { text: null, smart: null, vector: null, gen: null, filters: null });
    });
    UI.renderLayersList();
  }
  function textBounds(l) {
    const t = l.text; if (!t) return null;
    if (t.path) { const p = Paths.bounds(t.path); return { x: p.x - t.size, y: p.y - t.size, w: p.w + t.size * 2, h: p.h + t.size * 2 }; }
    const b = localBounds(t), m = t.m || [1, 0, 0, 1], hs = (t.hscale || 100) / 100, vs = (t.vscale || 100) / 100;
    const P = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => [t.x + m[0] * x * hs + m[2] * y * vs, t.y + m[1] * x * hs + m[3] * y * vs]);
    const x = Math.min(...P.map(p => p[0])), y = Math.min(...P.map(p => p[1]));
    return { x, y, w: Math.max(...P.map(p => p[0])) - x, h: Math.max(...P.map(p => p[1])) - y };
  }

  // ── Geometría del documento ───────────────────────────────────────────────
  // M = [a,b,c,d,e,f]: todo el documento (píxeles, máscaras, textos, formas,
  // objetos inteligentes, canales, trazados y guías) se transforma con la matriz.
  function mapLive(l, fn) {
    if (l.vector) l.vector.paths.forEach(s => Paths.mapSub(s, fn));
    if (l.smart) l.smart.pts = l.smart.pts.map(p => fn(p.x, p.y));
    if (l.text) {
      const t = l.text;
      if (t.path) t.path.forEach(s => Paths.mapSub(s, fn));
      else {
        const m = t.m || [1, 0, 0, 1], o = fn(t.x, t.y), u = fn(t.x + m[0] * 100, t.y + m[1] * 100), v = fn(t.x + m[2] * 100, t.y + m[3] * 100);
        t.m = [(u.x - o.x) / 100, (u.y - o.y) / 100, (v.x - o.x) / 100, (v.y - o.y) / 100]; t.x = o.x; t.y = o.y;
      }
    }
  }
  function remap(newW, newH, M) {
    const fn = (x, y) => ({ x: M[0] * x + M[2] * y + M[4], y: M[1] * x + M[3] * y + M[5] });
    const px = (c, bg) => {
      const tmp = copyOf(c); c.width = newW; c.height = newH;
      const ctx = c.getContext('2d'); if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, newW, newH); }
      ctx.imageSmoothingQuality = 'high'; ctx.setTransform(...M); ctx.drawImage(tmp, 0, 0); ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    docW = newW; docH = newH;
    layers.forEach(l => {
      if (l.mask) { px(l.mask, '#fff'); l.maskDirty = true; l.maskAlpha = null; }
      if (l.kind === 'group' || l.adj) return;
      if (isLive(l)) { l.canvas.width = newW; l.canvas.height = newH; mapLive(l, fn); render(l); } else px(l.canvas);
    });
    Channels.each(c => px(c, '#000')); Paths.mapAll(fn); Guides.map(fn);
    Selection.reset(newW, newH);
    UI.renderLayersList();
  }
  // tamaño de lienzo con ancla (ax, ay ∈ {0, .5, 1})
  function resize(newW, newH, ax = 0, ay = 0) { remap(newW, newH, [1, 0, 0, 1, Math.round((newW - docW) * ax), Math.round((newH - docH) * ay)]); }
  // tamaño de imagen (remuestreo)
  function resample(newW, newH) { remap(newW, newH, [newW / docW, 0, 0, newH / docH, 0, 0]); }
  function rotateCanvas(deg) {
    const rad = deg * Math.PI / 180, snap = v => Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v, c = snap(Math.cos(rad)), s = snap(Math.sin(rad)), w = docW, h = docH;
    const nW = Math.round(Math.abs(w * c) + Math.abs(h * s)), nH = Math.round(Math.abs(w * s) + Math.abs(h * c));
    remap(nW, nH, [c, s, -s, c, nW / 2 - c * w / 2 + s * h / 2, nH / 2 - s * w / 2 - c * h / 2]);
  }
  function flipCanvas(axis) { remap(docW, docH, axis === 'h' ? [-1, 0, 0, 1, docW, 0] : [1, 0, 0, -1, 0, docH]); }
  // recorte con perspectiva: el cuadrilátero q pasa a ser el lienzo completo
  function perspectiveCrop(q, w, h) {
    const f = Warp.unmapper(q, w, h), px = (c, bg) => { const o = Warp.unwarp(c, q, w, h); if (bg) { const x = o.getContext('2d'); x.globalCompositeOperation = 'destination-over'; x.fillStyle = bg; x.fillRect(0, 0, w, h); } return o; };
    layers.forEach(l => {
      if (l.mask) { l.mask = px(l.mask, '#fff'); l.maskDirty = true; l.maskAlpha = null; }
      if (l.kind === 'group' || l.adj) return;
      if (l.vector) { Paths && l.vector.paths.forEach(s => Paths.mapSub(s, f)); return; }
      if (l.gen) return;
      l.canvas = px(l.display || l.canvas); Object.assign(l, { text: null, smart: null, filters: null, display: null });
    });
    Channels.each((c) => { const o = px(c, '#000'); c.width = w; c.height = h; c.getContext('2d').drawImage(o, 0, 0); });
    docW = w; docH = h; layers.forEach(l => { if (l.vector || l.gen) { l.canvas.width = w; l.canvas.height = h; render(l); } });
    Paths.mapAll(f); Guides.reset(); Selection.reset(w, h); UI.renderLayersList();
  }
  function crop(x, y, w, h) {
    x = Math.round(x); y = Math.round(y); w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    remap(w, h, [1, 0, 0, 1, -x, -y]);
  }

  // ── Historial: guarda el RESULTADO de cada operación ──────────────────────
  function takeSnapshot() {
    return {
      active: activeIndex, w: docW, h: docH, sel: [...selected], channels: Channels.getState(), paths: Paths.getState(), guides: Guides.getState(),
      layers: layers.map(l => ({ id: l.id, ...cloneMeta(l), canvas: copyOf(l.canvas), mask: l.mask ? copyOf(l.mask) : null })),
    };
  }
  function restoreSnapshot(snap) {
    const changed = docW !== snap.w || docH !== snap.h;
    docW = snap.w; docH = snap.h;
    layers = snap.layers.map(s => {
      const l = { ...createLayer(s.name, 1, 1), ...cloneMeta(s), id: s.id, canvas: copyOf(s.canvas), mask: s.mask ? copyOf(s.mask) : null };
      if (l.smart) runFilters(l);
      return l;
    });
    layerCounter = Math.max(layerCounter, ...layers.map(l => l.id));
    activeIndex = Utils.clamp(snap.active ?? activeIndex, 0, layers.length - 1);
    selected = new Set((snap.sel || []).filter(id => byId(id))); selected.add(layers[activeIndex].id);
    editTarget = layers[activeIndex].adj && layers[activeIndex].mask ? 'mask' : 'layer';
    Channels.setState(snap.channels); Paths.setState(snap.paths); Guides.setState(snap.guides);
    if (changed) { Selection.reset(docW, docH); Canvas.init(); }
    Selection.restoreShot(snap.mask);
    UI.renderLayersList();
    Canvas.composite();
  }
  function commit(label) {
    clearTimeout(pendingTimer); pendingTimer = null;
    if (Channels.lockOthers(History.current(), layers)) Canvas.composite();
    History.snapshot(label, takeSnapshot());
    UI.renderLayersList();
    UI.updateHistogram && UI.updateHistogram();
  }
  // estado completo del documento (para las pestañas)
  function getDoc() { return { layers, activeIndex, docW, docH, selected, layerCounter }; }
  function setDoc(d) { ({ layers, activeIndex, docW, docH, selected, layerCounter } = d); editTarget = 'layer'; }
  function setLayers(list, w, h) {
    layers = list; docW = w; docH = h; activeIndex = list.length - 1; selected = new Set([list[activeIndex].id]); editTarget = 'layer';
    Selection.reset(w, h); Channels.reset(); Paths.reset(); Guides.reset();
  }
  // compatibilidad: módulos antiguos llaman pushSnapshot ANTES de operar;
  // se registra el resultado justo después de que terminen.
  function pushSnapshot(label) {
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => commit(label), 0);
  }

  // ── Serialización de proyecto (.cpj) ──────────────────────────────────────
  function serialize() {
    const url = c => c.toDataURL('image/png');
    return JSON.stringify({
      app: 'CreatePhotographer', version: 3, width: docW, height: docH, active: activeIndex,
      channels: Channels.getState().list.map(c => ({ name: c.name, data: url(c.canvas) })), paths: Paths.getState(), guides: Guides.getState(),
      patterns: Patterns.exportUsed(layers),
      layers: layers.map(l => { const m = cloneMeta(l); if (m.smart) m.smart.src = url(l.smart.src); return { id: l.id, ...m, data: url(l.canvas), mask: l.mask ? url(l.mask) : null }; }),
    });
  }
  async function deserialize(json) {
    const doc = typeof json === 'string' ? JSON.parse(json) : json;
    if (!Array.isArray(doc.layers) || !doc.layers.length || !(doc.width > 0)) throw new Error('proyecto no válido');
    const load = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => { const c = newCanvas(i.naturalWidth, i.naturalHeight); c.getContext('2d').drawImage(i, 0, 0); res(c); }; i.onerror = rej; i.src = src; });
    await Patterns.importList(doc.patterns);
    const out = [];
    for (const d of doc.layers) {
      const l = createLayer(d.name, 1, 1);
      if (d.smart && typeof d.smart.src === 'string') d.smart.src = await load(d.smart.src);
      Object.assign(l, cloneMeta({ ...d, fill: d.fill ?? 100, maskEnabled: d.maskEnabled ?? true }), { canvas: await load(d.data), mask: d.mask ? await load(d.mask) : null });
      if (d.id) l.id = d.id;
      if (l.text && !l.text.m) { l.text.m = [1, 0, 0, 1]; l.text.tracking = 0; }
      out.push(l);
    }
    const chans = []; for (const c of doc.channels || []) chans.push({ name: c.name, canvas: await load(c.data) });
    layerCounter = Math.max(layerCounter, ...out.map(l => l.id));
    docW = doc.width; docH = doc.height; layers = out; fixTree();
    activeIndex = Utils.clamp(doc.active || 0, 0, layers.length - 1); selected = new Set([layers[activeIndex].id]);
    editTarget = 'layer';
    Channels.load(chans); Paths.setState(doc.paths); Guides.setState(doc.guides);
    layers.forEach(l => { if (l.smart) render(l); });
    Selection.reset(docW, docH);
    Canvas.init();
    UI.renderLayersList();
  }

  function getActive()      { return layers[activeIndex]; }
  function getActiveCtx()   { return getEditCanvas().getContext('2d'); }
  function getAll()         { return layers; }
  function getActiveIndex() { return activeIndex; }

  return {
    init, addLayer, duplicateLayer, deleteLayer, layerVia, mergeDown, mergeVisible, flatten, hasStyles,
    moveLayer, arrange, setActive, toggleVisibility, setOpacity, setFill, setBlend, rename, toggleClip,
    addMask, deleteMask, toggleMaskEnabled, getMaskAlpha, getEditTarget, setEditTarget, getEditCanvas, pixelSource, markEdited,
    addTextLayer, updateText, renderText, rasterize, textBounds,
    resize, resample, rotateCanvas, flipCanvas, crop, perspectiveCrop,
    getActive, getActiveCtx, getAll, getActiveIndex, getSize,
    createLayer, render, renderVector, renderSmart, runFilters, mapLive, isLive, liveName, paintable, fontOf, localBounds, DEFAULT_STYLES,
    byId, childrenOf, descendants, depth, topSelected, leaves, isSelected, getSelected, selectLayer, groupSelected, ungroup, linkSelected, placeLayer, reverseSelected, insert,
    toSmart, addAdjustment, addGen, addVector, stampVisible, copyStyle, pasteStyle, clearStyle, getDoc, setDoc, setLayers,
    takeSnapshot, restoreSnapshot, pushSnapshot, commit, serialize, deserialize, newCanvas,
  };
})();
