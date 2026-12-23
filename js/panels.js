// ─── Paneles ───────────────────────────────────────────────────────────────
// Capas, canales, trazados, historia, propiedades, pincel, ajustes, muestras,
// histograma, barra de opciones y estilos de capa. Amplía el objeto UI.

Object.assign(UI, (() => {
  const $ = id => document.getElementById(id), { svg, esc, toHex, TOOLS, handleAction, toast, dialog } = UI, o = Tools.opts;
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  const BLENDS = [['pass-through', 'Pasar a través'], ['source-over', 'Normal'], ['dissolve', 'Disolver'], ['darken', 'Oscurecer'], ['multiply', 'Multiplicar'], ['color-burn', 'Subexponer color'], ['linear-burn', 'Subexposición lineal'], ['darker-color', 'Color más oscuro'], ['lighten', 'Aclarar'], ['screen', 'Trama'], ['color-dodge', 'Sobreexponer color'], ['lighter', 'Sobreexposición lineal (añadir)'], ['lighter-color', 'Color más claro'], ['overlay', 'Superponer'], ['soft-light', 'Luz suave'], ['hard-light', 'Luz fuerte'], ['vivid-light', 'Luz intensa'], ['linear-light', 'Luz lineal'], ['pin-light', 'Luz focal'], ['hard-mix', 'Mezcla definida'], ['difference', 'Diferencia'], ['exclusion', 'Exclusión'], ['subtract', 'Restar'], ['divide', 'Dividir'], ['hue', 'Tono'], ['saturation', 'Saturación'], ['color', 'Color'], ['luminosity', 'Luminosidad']];
  const blendOpts = (cur, group) => BLENDS.filter(b => group || b[0] !== 'pass-through').map(([k, t]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${t}</option>`).join('');
  const PLAIN = BLENDS.slice(1);

  // ── Pestañas de los paneles ───────────────────────────────────────────────
  function initPanels() {
    document.querySelectorAll('.dock').forEach(d => {
      d.querySelector('.dock-head').addEventListener('click', e => {
        const b = e.target.closest('[data-tab]'); if (!b) { d.classList.toggle('collapsed'); refreshPane(d); return; }
        if (b.classList.contains('on') && !d.classList.contains('collapsed')) d.classList.add('collapsed'); else setTab(d, b.dataset.tab);
      });
    });
    renderBrushPanel(); renderAdjustPanel(); initChannels(); initPaths();
  }
  function setTab(d, name) { d.classList.remove('collapsed'); d.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name)); d.querySelectorAll('[data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== name)); refreshPane(d); }
  function refreshPane(d) { if (d.classList.contains('collapsed')) return; const n = d.querySelector('[data-tab].on').dataset.tab; if (n === 'hist') updateHistogram(); if (n === 'channels') Channels.thumbs(); if (n === 'paths') renderPaths(); if (n === 'brush') drawBrushPreview(); }
  function showPanel(name) { document.body.classList.remove('panels-hidden'); const b = document.querySelector(`.dock [data-tab="${name}"]`); if (b) { const d = b.closest('.dock'); setTab(d, name); d.scrollIntoView({ block: 'nearest' }); } }

  // ── Capas ─────────────────────────────────────────────────────────────────
  function initLayersPanel() {
    [['btn-link', 'link'], ['btn-fx', 'fx'], ['btn-mask', 'mask'], ['btn-adj', 'adj'], ['btn-group', 'folder'], ['btn-add-layer', 'plus'], ['btn-del-layer', 'trash'], ['lock-alpha', 'alpha'], ['lock-all', 'lock']].forEach(([id, ic]) => { $(id).innerHTML = svg(ic); });
    const each = fn => Layers.getSelected().forEach(l => fn(Layers.getAll().indexOf(l), l));
    $('layer-blend').addEventListener('change', e => { each((i, l) => { if (e.target.value !== 'pass-through' || l.kind === 'group') Layers.setBlend(i, e.target.value); }); Layers.commit('Modo de fusión'); Actions.rec('op', ['layer', { blendMode: e.target.value }]); });
    const num = (id, fn, label, key) => { const el = $(id); el.addEventListener('input', () => { if (el.value !== '') each(i => fn(i, +el.value)); }); el.addEventListener('change', () => { Layers.commit(label); Actions.rec('op', ['layer', { [key]: Utils.clamp(+el.value, 0, 100) }]); }); };
    num('layer-opacity', Layers.setOpacity, 'Opacidad de capa', 'opacity'); num('layer-fill', Layers.setFill, 'Relleno de capa', 'fill');
    const on = (id, fn) => $(id).addEventListener('click', fn);
    on('lock-alpha', () => handleAction('lockAlpha')); on('lock-all', () => handleAction('lockAll')); on('btn-link', () => handleAction('linkLayers')); on('btn-fx', () => handleAction('layerStyle')); on('btn-group', () => handleAction('group'));
    on('btn-mask', () => handleAction(Layers.getActive().mask ? 'maskToggle' : Selection.has() ? 'maskSel' : 'maskReveal'));
    on('btn-add-layer', () => handleAction('newLayer')); on('btn-del-layer', () => handleAction(Layers.getEditTarget() === 'mask' && !Layers.getActive().adj && Layers.getActive().mask ? 'maskDelete' : 'delLayer'));
    on('btn-adj', e => popMenu(e.currentTarget, [['Color sólido…', 'gen:solid'], ['Degradado…', 'gen:gradient'], ['Motivo…', 'gen:pattern'], '-', ...Adjust.LAYERS.map(k => [Adjust.defOf(k).title + '…', 'newadj:' + k])]));
    $('layers-list').addEventListener('dragover', e => { if (e.target === $('layers-list')) e.preventDefault(); });
  }
  // menú emergente pequeño
  function popMenu(anchor, items, pick = handleAction) {
    document.querySelector('.popmenu')?.remove(); const m = document.createElement('div'); m.className = 'popmenu dropdown'; m.innerHTML = items.map(i => i === '-' ? '<hr/>' : `<button data-a="${i[1]}">${i[0]}</button>`).join(''); document.body.appendChild(m);
    const r = anchor.getBoundingClientRect(), x = anchor.x0 ?? r.left, h = m.offsetHeight; m.style.left = Math.max(6, Math.min(innerWidth - m.offsetWidth - 6, x)) + 'px'; m.style.top = Math.max(6, r.top - h - 4 > 6 ? r.top - h - 4 : Math.min(innerHeight - h - 6, r.bottom + 4)) + 'px';
    const off = e => { if (m.contains(e.target)) return; m.remove(); document.removeEventListener('pointerdown', off, true); }; document.addEventListener('pointerdown', off, true);
    m.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; m.remove(); document.removeEventListener('pointerdown', off, true); pick(b.dataset.a); });
  }

  let dragFrom = -1;
  const badge = l => l.kind === 'group' ? svg('folder') : l.adj ? svg('adj') : l.text ? '<b>T</b>' : l.gen?.type === 'solid' ? `<i style="background:${esc(l.gen.color)}"></i>` : null;
  const shownInList = l => { let g = l.group; while (g != null) { const p = Layers.byId(g); if (!p) return true; if (!p.open) return false; g = p.group; } return true; };
  function renderLayersList() {
    const list = $('layers-list'); if (!list) return;
    const all = Layers.getAll(), act = Layers.getActiveIndex(), target = Channels.editCanvas() ? 'layer' : Layers.getEditTarget(), keep = list.scrollTop;
    list.innerHTML = '';
    for (let i = all.length - 1; i >= 0; i--) {
      const layer = all[i]; if (!shownInList(layer)) continue;
      const item = document.createElement('div'), b = badge(layer), group = layer.kind === 'group', dep = Layers.depth(layer);
      item.className = 'layer-item' + (Layers.isSelected(layer) ? ' selected' : '') + (i === act ? ' active' : '') + (layer.clip ? ' clipped' : '') + (layer.visible ? '' : ' hidden-layer') + (group ? ' group' : '');
      item.draggable = true; item.style.setProperty('--d', dep);
      item.innerHTML = `
        <button class="layer-visibility" title="Mostrar/ocultar (Alt+clic: solo esta)">${layer.visible ? svg('eye') : ''}</button><i class="ind"></i>
        ${layer.clip ? '<span class="clip-arrow" title="Máscara de recorte">↳</span>' : ''}
        ${group ? `<button class="fold" title="Abrir/cerrar grupo">${svg(layer.open ? 'chevd' : 'chev', 'sm')}</button>` : ''}
        <div class="layer-thumb${b ? ' ico-thumb' : ''}${i === act && target === 'layer' ? ' editing' : ''}" data-layer="${i}" title="${layer.adj || layer.gen ? 'Doble clic: editar' : 'Ctrl+clic: cargar selección'}">${b ? `<span class="t-badge">${b}</span>` : '<canvas width="40" height="30"></canvas>'}${layer.smart ? `<em>${svg('smart', 'sm')}</em>` : layer.vector ? `<em>${svg('pathi', 'sm')}</em>` : ''}</div>
        ${layer.mask ? `<span class="mlink" title="Enlazar capa y máscara">${layer.maskLinked ? svg('link', 'sm') : ''}</span><div class="mask-thumb${i === act && target === 'mask' ? ' editing' : ''}${layer.maskEnabled ? '' : ' off'}" data-layer="${i}" title="Clic: editar · Mayús+clic: desactivar · Ctrl+clic: selección"><canvas width="40" height="30"></canvas></div>` : ''}
        <span class="layer-name">${esc(layer.name)}</span>
        <span class="layer-flags">${layer.link ? svg('link', 'sm') : ''}${Layers.hasStyles(layer) ? '<b class="fxb">fx</b>' : ''}${layer.locked ? svg('lock', 'sm') : layer.lockAlpha ? svg('alpha', 'sm') : ''}</span>`;
      const thumb = item.querySelector('.layer-thumb canvas'); if (thumb) thumb.getContext('2d').drawImage(layer.display || layer.canvas, 0, 0, 40, 30);
      const mthumb = item.querySelector('.mask-thumb canvas'); if (mthumb) mthumb.getContext('2d').drawImage(layer.mask, 0, 0, 40, 30);
      const q = (s, ev, fn) => item.querySelector(s)?.addEventListener(ev, fn);
      q('.layer-visibility', 'click', e => { e.stopPropagation(); if (e.altKey) { const up = new Set(); let g = layer.group; while (g != null) { up.add(g); g = Layers.byId(g).group; } const inside = new Set(Layers.descendants(layer)), mine = l => l === layer || up.has(l.id) || inside.has(l), solo = all.every(l => mine(l) || !l.visible); all.forEach(l => { if (!mine(l)) l.visible = solo; }); renderLayersList(); Canvas.composite(); } else Layers.toggleVisibility(i); });
      q('.fold', 'click', e => { e.stopPropagation(); layer.open = !layer.open; renderLayersList(); }); q('.fold', 'dblclick', e => e.stopPropagation());
      q('.mlink', 'click', e => { e.stopPropagation(); layer.maskLinked = !layer.maskLinked; Layers.commit(layer.maskLinked ? 'Enlazar máscara' : 'Desenlazar máscara'); });
      q('.layer-thumb', 'click', e => {
        if ((e.ctrlKey || e.metaKey) && !layer.adj) { e.stopPropagation(); Selection.fromLayer(layer, e.shiftKey ? 'add' : e.altKey ? 'subtract' : 'new'); return; }
        if (e.shiftKey) return; e.stopPropagation(); Layers.setActive(i, 'layer');
      });
      q('.mask-thumb', 'click', e => { e.stopPropagation(); if (e.ctrlKey || e.metaKey) return Selection.combine(s => s.drawImage(Layers.getMaskAlpha(layer), 0, 0), 'new', 0); Layers.setActive(i, 'mask'); if (e.shiftKey) handleAction('maskToggle'); });
      q('.layer-name', 'dblclick', e => {
        e.stopPropagation(); const input = document.createElement('input'); let over = false; input.className = 'rename'; input.value = layer.name; e.target.replaceWith(input); input.focus(); input.select();
        const done = ok => { if (over) return; over = true; if (ok && input.value.trim() && input.value.trim() !== layer.name) { Layers.rename(Layers.getAll().indexOf(layer), input.value.trim()); Layers.commit('Cambiar nombre'); } else renderLayersList(); };
        input.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); }); input.addEventListener('blur', () => done(true));
      });
      item.addEventListener('dblclick', e => { if (e.target.closest('.layer-name, .layer-visibility, .rename')) return; if (e.target.closest('.layer-thumb') && (layer.adj || layer.gen || layer.vector || layer.smart?.src && layer.filters?.length)) UI.editLayer(layer); else if (!layer.adj) layerStyleDialog(); });
      item.addEventListener('click', e => { if (e.target.closest('.rename')) return; if (e.ctrlKey || e.metaKey) Layers.selectLayer(i, 'toggle'); else if (e.shiftKey) Layers.selectLayer(i, 'range'); else Layers.setActive(i, i === act ? target : 'layer'); });
      item.addEventListener('contextmenu', e => { e.preventDefault(); if (!Layers.isSelected(layer)) Layers.setActive(i); popMenu({ getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) }, contextItems(layer)); });
      item.addEventListener('dragstart', e => { if (item.querySelector('.rename')) return e.preventDefault(); dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', layer.name); item.classList.add('dragging'); });
      item.addEventListener('dragend', () => { dragFrom = -1; item.classList.remove('dragging'); });
      const zone = e => { const r = item.getBoundingClientRect(), t = (e.clientY - r.top) / r.height; return group && t > 0.28 && (t < 0.72 || layer.open) ? 'into' : t < 0.5 ? 'above' : 'below'; }, clear = () => item.classList.remove('drop-above', 'drop-below', 'drop-into');
      item.addEventListener('dragover', e => { if (dragFrom < 0) return; e.preventDefault(); clear(); item.classList.add('drop-' + zone(e)); }); item.addEventListener('dragleave', clear);
      item.addEventListener('drop', e => { if (dragFrom < 0) return; e.preventDefault(); e.stopPropagation(); clear(); const from = dragFrom; dragFrom = -1; if (from === i) return; if (e.altKey) { Layers.setActive(from); Layers.duplicateLayer(); Layers.placeLayer(Layers.getActiveIndex(), Layers.getAll().indexOf(layer), zone(e)); } else Layers.placeLayer(from, i, zone(e)); Layers.commit('Reordenar capas'); });
      list.appendChild(item);
      if (layer.smart && layer.filters?.length) layer.filters.forEach((f, k) => {
        const row = document.createElement('div'); row.className = 'filter-row' + (f.on === false ? ' off' : ''); row.style.setProperty('--d', dep);
        row.innerHTML = `<button data-e title="Mostrar/ocultar filtro">${f.on === false ? '' : svg('eye', 'sm')}</button><span title="Doble clic: editar">${Adjust.defOf(f.key)?.title || f.key}</span><button data-u title="Subir">↑</button><button data-x title="Eliminar filtro">${svg('x', 'sm')}</button>`;
        const redo = label => { Layers.runFilters(layer); Canvas.composite(); Layers.commit(label); };
        row.addEventListener('click', e => { if (e.target.closest('[data-e]')) { f.on = f.on === false; redo('Mostrar/ocultar filtro'); } else if (e.target.closest('[data-x]')) { layer.filters.splice(k, 1); redo('Eliminar filtro'); } else if (e.target.closest('[data-u]') && k) { layer.filters.splice(k - 1, 0, layer.filters.splice(k, 1)[0]); redo('Reordenar filtros'); } });
        row.querySelector('span').addEventListener('dblclick', () => { Layers.setActive(i); if (Adjust.CATALOG[f.key]) Adjust.open(f.key, { layer, filter: k }); else toast('Este filtro no tiene opciones'); }); list.appendChild(row);
      });
    }
    list.scrollTop = keep; const l = all[act];
    if (l) {
      $('layer-blend').innerHTML = blendOpts(l.blendMode, l.kind === 'group');
      if (document.activeElement !== $('layer-opacity')) $('layer-opacity').value = Math.round(l.opacity); if (document.activeElement !== $('layer-fill')) $('layer-fill').value = Math.round(l.fill);
      $('lock-alpha').classList.toggle('on', l.lockAlpha); $('lock-all').classList.toggle('on', l.locked); $('btn-mask').title = l.mask ? 'Activar/desactivar máscara' : 'Añadir máscara de capa';
    }
    renderProps(); UI.updateStatus();
  }
  const contextItems = l => [['Duplicar capa', 'dupLayer'], ['Eliminar', 'delLayer'], ['Agrupar (Ctrl+G)', 'group'], ...(l.kind === 'group' ? [['Desagrupar', 'ungroup']] : []), ['Enlazar', 'linkLayers'], '-', ...(l.adj || l.gen ? [['Editar contenido…', 'editLayer']] : []), ['Opciones de fusión…', 'layerStyle'], ['Copiar estilo', 'copyStyle'], ['Pegar estilo', 'pasteStyle'], '-', ['Convertir en objeto inteligente', 'toSmart'], ...(l.smart ? [['Reemplazar contenido…', 'smartReplace']] : []), ...(l.text ? [['Convertir en forma', 'textToShape'], ['Deformar texto…', 'warpText']] : []), ['Rasterizar', 'rasterize'], ['Máscara de recorte', 'clip'], '-', ['Combinar', 'mergeDown'], ['Combinar visibles', 'mergeVisible'], ['Exportar como PNG', 'exportLayer']];

  // ── Historia ──────────────────────────────────────────────────────────────
  function renderHistory() {
    const list = $('history-list'); if (!list) return; const steps = History.getSteps(), cursor = History.getCursor(), src = Math.min(Tools.historySource(), steps.length - 1); list.innerHTML = '';
    steps.forEach((step, i) => {
      const el = document.createElement('div'); el.className = 'history-item' + (i === cursor ? ' current' : '') + (i > cursor ? ' future' : '');
      el.innerHTML = `<button title="Origen del pincel de historia">${i === src ? svg('history', 'sm') : ''}</button><span>${esc(step.label)}</span>`;
      el.addEventListener('click', e => { if (e.target.closest('button')) return Tools.setHistorySource(i); if (Tools.isTransforming()) Tools.cancelTransform(); const s = History.jumpTo(i); if (s) Layers.restoreSnapshot(s); }); list.prepend(el);
    });
    Docs.touch?.();
  }

  // ── Canales ───────────────────────────────────────────────────────────────
  function initChannels() {
    const box = $('channels-tools'); box.innerHTML = [['load', 'sel2', 'Cargar canal como selección'], ['save', 'mask', 'Guardar selección como canal'], ['dup', 'dup', 'Duplicar canal'], ['del', 'trash', 'Eliminar canal']].map(([k, i, t]) => `<button data-k="${k}" title="${t}">${svg(i)}</button>`).join('');
    box.addEventListener('click', e => { const k = e.target.closest('button')?.dataset.k; if (k === 'load') Channels.loadSelection(Channels.getActive()); if (k === 'save') Channels.saveSelection(); if (k === 'dup') Channels.duplicate(); if (k === 'del') Channels.remove(); });
    $('channels-list').addEventListener('click', e => { const r = e.target.closest('[data-ch]'); if (!r) return; const id = r.dataset.ch; if (e.ctrlKey || e.metaKey) Channels.loadSelection(id, e.shiftKey ? 'add' : 'new'); else Channels.select(id); });
    $('channels-list').addEventListener('dblclick', e => { const r = e.target.closest('[data-ch]'), c = Channels.getList().find(q => q.id === r?.dataset.ch); if (c) dialog({ title: 'Cambiar nombre del canal', fields: [{ id: 'n', label: 'Nombre', type: 'text', value: c.name }], ok: v => { Channels.rename(c.id, v.n); Layers.commit('Cambiar nombre'); } }); });
  }
  function renderChannels() {
    const box = $('channels-list'); if (!box) return; const a = Channels.getActive();
    box.innerHTML = [['rgb', 'RGB', 'Ctrl+2'], ['r', 'Rojo'], ['g', 'Verde'], ['b', 'Azul'], ...Channels.getList().map(c => [c.id, c.name])].map(([id, n]) => `<div class="ch-item${a === id ? ' on' : ''}" data-ch="${id}" title="Clic: ver y editar · Ctrl+clic: cargar selección"><canvas width="40" height="30"></canvas><span>${esc(n)}</span></div>`).join('') + (Channels.isQuick() ? '<div class="ch-item on"><span>Máscara rápida activa (Q)</span></div>' : '');
    $('quick-mask')?.classList.toggle('on', Channels.isQuick()); Channels.thumbs();
  }

  // ── Trazados ──────────────────────────────────────────────────────────────
  function initPaths() {
    const box = $('paths-tools'); box.innerHTML = [['fill', 'fill', 'Rellenar trazado'], ['stroke', 'brush', 'Contornear trazado con el pincel'], ['sel', 'sel2', 'Cargar como selección'], ['from', 'pathi', 'Crear desde la selección'], ['shape', 'shape', 'Convertir en capa de forma'], ['new', 'plus', 'Nuevo trazado'], ['del', 'trash', 'Eliminar trazado']].map(([k, i, t]) => `<button data-k="${k}" title="${t}">${svg(i)}</button>`).join('');
    box.addEventListener('click', e => { const k = e.target.closest('button')?.dataset.k; ({ fill: () => Paths.fillPath(ColorWheel.getFgColor()), stroke: () => Paths.strokePath(), sel: () => Paths.toSelection(), from: () => Paths.fromSelection(), shape: () => Paths.toShape(), new: () => { Paths.create('Trazado ' + (Paths.getList().length + 1)); Layers.commit('Nuevo trazado'); }, del: () => Paths.getActiveId() != null ? Paths.remove() : toast('Elige un trazado') })[k]?.(); });
    $('paths-list').addEventListener('click', e => { const r = e.target.closest('[data-path]'); if (!r) return Paths.deselect(); if (e.ctrlKey || e.metaKey) { Paths.activate(+r.dataset.path); Paths.toSelection(e.shiftKey ? 'add' : 'new'); } else Paths.activate(+r.dataset.path); });
    $('paths-list').addEventListener('dblclick', e => { const p = Paths.getList().find(q => q.id === +e.target.closest('[data-path]')?.dataset.path); if (p) dialog({ title: 'Guardar trazado', fields: [{ id: 'n', label: 'Nombre', type: 'text', value: p.name }], ok: v => { Paths.rename(p.id, v.n); Layers.commit('Cambiar nombre'); } }); });
  }
  function renderPaths() {
    const box = $('paths-list'); if (!box) return; const l = Paths.getList(); box.innerHTML = l.length ? l.map(p => `<div class="ch-item${p.id === Paths.getActiveId() ? ' on' : ''}" data-path="${p.id}"><canvas width="40" height="30"></canvas><span>${esc(p.name)}</span></div>`).join('') : '<p class="empty">Dibuja con la Pluma (P) o crea un trazado desde una selección.</p>';
    if (!box.offsetParent) return; const { width: w, height: h } = Layers.getSize(); l.forEach(p => { const c = box.querySelector(`[data-path="${p.id}"] canvas`).getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 40, 30); c.scale(40 / w, 30 / h); c.beginPath(); Paths.trace(c, p.subs); c.lineWidth = w / 40; c.strokeStyle = '#000'; c.stroke(); });
  }

  // ── Propiedades ───────────────────────────────────────────────────────────
  const FONTS = ['Geist', 'Syne', 'Instrument Serif', 'Geist Mono', 'IBM Plex Sans', 'IBM Plex Mono', 'Georgia', 'Times New Roman', 'Arial', 'Arial Black', 'Helvetica', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Segoe UI', 'Calibri', 'Cambria', 'Garamond', 'Palatino Linotype', 'Impact', 'Courier New', 'Consolas', 'Brush Script MT', 'Comic Sans MS'];
  let localFonts = [];
  const fontList = cur => [...new Set([cur, ...FONTS, ...localFonts])].filter(Boolean);
  const N = (k, label, v, min, max, unit = '', step = 1) => `<label class="pf"><span>${label}</span><input type="number" data-k="${k}" value="${v}" min="${min}" max="${max}" step="${step}"><em>${unit}</em></label>`, Cc = (k, v, l) => `<label class="pf"><span>${l}</span><input type="color" data-k="${k}" value="${v}"></label>`, Ck = (k, v, l) => `<label class="pf ck"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}><span>${l}</span></label>`, Sl = (k, v, l, opts) => `<label class="pf wide"><span>${l}</span><select data-k="${k}">${opts.map(([a, t]) => `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`, Bt = (a, l) => `<button class="pbtn" data-act="${a}">${l}</button>`;
  const Tg = (k, v, l, t) => `<button class="ptg${v ? ' on' : ''}" data-tg="${k}" title="${t}">${l}</button>`;
  let propsFor = null;
  function renderProps() {
    const box = $('props'), l = Layers.getActive(); if (!box || !l) return; const f = document.activeElement; if (propsFor === l.id && box.contains(f) && /INPUT|SELECT/.test(f.tagName)) return; propsFor = l.id; let h = `<p class="ptitle">${l.kind === 'group' ? 'Grupo' : l.adj ? 'Ajuste · ' + Adjust.defOf(l.adj.key).title : l.text ? 'Capa de texto' : l.smart ? 'Objeto inteligente' : l.vector ? 'Forma' : l.gen ? 'Relleno' : 'Capa de píxeles'}</p>`;
    if (l.text) {
      const t = l.text, d = (k, v) => t[k] ?? v;
      h += `<div class="pg">${Sl('font', t.font, 'Fuente', fontList(t.font).map(x => [x, x]))}${N('size', 'Tamaño', Math.round(t.size * 10) / 10, 1, 2000, 'px')}${N('leading', 'Interlineado', d('leading', 1.2), 0.5, 5, '×', 0.05)}${N('tracking', 'Tracking', d('tracking', 0), -200, 2000)}${N('baseline', 'Línea base', d('baseline', 0), -500, 500, 'px')}${N('hscale', 'Escala H', d('hscale', 100), 10, 500, '%')}${N('vscale', 'Escala V', d('vscale', 100), 10, 500, '%')}${N('indent', 'Sangría', d('indent', 0), 0, 1000, 'px')}${N('paraSpace', 'Espacio párr.', d('paraSpace', 0), 0, 500, 'px')}${Cc('color', toHex(t.color), 'Color')}${t.path ? N('pathStart', 'Inicio', d('pathStart', 0), 0, 9999, 'px') : N('box', 'Caja', d('box', 0), 0, 9999, 'px')}</div>
        <div class="ptgs">${Tg('bold', t.bold, '<b>N</b>', 'Negrita')}${Tg('italic', t.italic, '<i>K</i>', 'Cursiva')}${Tg('underline', t.underline, '<u>S</u>', 'Subrayado')}${Tg('strike', t.strike, '<s>T</s>', 'Tachado')}${Tg('caps:all', t.caps === 'all', 'TT', 'Mayúsculas')}${Tg('caps:small', t.caps === 'small', 'Tᴛ', 'Versalitas')}<i class="ob-sep"></i>${['left', 'center', 'right', 'justify'].map((a, i) => Tg('align:' + a, t.align === a, svg(['al_l', 'al_c', 'al_r', 'al_j'][i]), ['Izquierda', 'Centro', 'Derecha', 'Justificar (texto en caja)'][i])).join('')}</div><div class="pbtns">${Bt('warpText', 'Deformar…')}${Bt('textOnPath', t.path ? 'Quitar trazado' : 'En trazado')}${Bt('textOrient', t.vertical ? 'Horizontal' : 'Vertical')}${Bt('textToShape', 'A forma')}<button class="pbtn" data-fonts>Fuentes del equipo</button></div>`;
    }
    if (l.vector) { const v = l.vector; h += `<div class="pg">${Ck('fillOn', v.fill, 'Relleno')}${Cc('fill', v.fill ? toHex(v.fill) : '#5aa9ff', 'Color')}${Ck('strokeOn', v.stroke, 'Trazo')}${Cc('stroke', v.stroke ? toHex(v.stroke) : '#000000', 'Color')}${N('width', 'Grosor', v.width || 1, 0, 500, 'px')}${N('dash', 'Guiones', v.dash || 0, 0, 200, 'px')}${Sl('join', v.join || 'round', 'Esquinas', [['round', 'Redondas'], ['miter', 'Inglete'], ['bevel', 'Bisel']])}${Sl('cap', v.cap || 'round', 'Extremos', [['round', 'Redondos'], ['butt', 'Planos'], ['square', 'Cuadrados']])}</div>`; }
    if (l.gen || l.adj) h += `<div class="pbtns">${l.adj && !Adjust.CATALOG[l.adj.key] ? '' : Bt('editLayer', l.adj ? 'Editar ajuste…' : 'Editar relleno…')}${l.adj ? Bt('clip', l.clip ? 'Afecta a todo' : 'Solo capa inferior') : ''}</div>`;
    if (l.smart) h += `<p class="pnote">Original: ${l.smart.src.width} × ${l.smart.src.height} px · ${l.filters?.length || 0} filtro(s)</p><div class="pbtns">${Bt('smartReplace', 'Reemplazar…')}${Bt('smartExport', 'Exportar')}${Bt('smartReset', 'Tamaño original')}${Bt('rasterize', 'Rasterizar')}</div>`;
    if (l.mask) h += `<p class="ptitle">Máscara</p><div class="pg">${N('maskDensity', 'Densidad', Math.round(l.maskDensity ?? 100), 0, 100, '%')}${N('maskFeather', 'Calar', l.maskFeather || 0, 0, 250, 'px', 0.5)}</div><div class="pbtns">${Bt('maskToSel', 'Selección')}${Bt('maskApply', 'Aplicar')}${Bt('maskToggle', l.maskEnabled ? 'Desactivar' : 'Activar')}${Bt('maskDelete', 'Eliminar')}</div>`;
    if (!l.text && !l.vector && !l.gen && !l.adj && !l.smart && !l.mask) h += `<div class="pbtns">${l.kind === 'group' ? Bt('ungroup', 'Desagrupar') + Bt('toSmart', 'A objeto inteligente') + Bt('mergeDown', 'Combinar') : Bt('subject', 'Seleccionar sujeto') + Bt('freeTransform', 'Transformar') + Bt('maskReveal', 'Añadir máscara') + Bt('toSmart', 'A objeto inteligente')}</div>`;
    box.innerHTML = h;
  }
  function initProps() {
    const box = $('props'), set = (k, v) => {
      const l = Layers.getActive(); if (k.startsWith('mask')) { l[k] = v; l.maskDirty = true; Canvas.composite(); return; }
      if (l.vector) { const s = l.vector; if (k === 'fillOn') s.fill = v ? box.querySelector('[data-k=fill]').value : null; else if (k === 'strokeOn') s.stroke = v ? box.querySelector('[data-k=stroke]').value : null; else s[k] = v; if (k === 'fill') box.querySelector('[data-k=fillOn]').checked = true; if (k === 'stroke') box.querySelector('[data-k=strokeOn]').checked = true; Layers.render(l); Canvas.composite(); return; }
      if (l.text) { if (k === 'size') { Tools.updateTextStyle({ fontSize: v }, false); } else if (k === 'color') { Layers.updateText(l, { color: v }); ColorWheel.setFgHex(v.slice(1)); } else Tools.updateTextStyle({ [k]: v }, false); }
    };
    box.addEventListener('input', e => { const k = e.target.dataset.k, t = e.target.type; if (!k) return; if (t === 'number' && (e.target.value === '' || isNaN(+e.target.value))) return; let v = t === 'checkbox' ? e.target.checked : t === 'number' ? +e.target.value : e.target.value; if (t === 'number') { if (e.target.min !== '') v = Math.max(+e.target.min, v); if (e.target.max !== '') v = Math.min(+e.target.max, v); } set(k, v); });
    box.addEventListener('change', e => { if (e.target.dataset.k && !Tools.isEditingText()) Layers.commit('Propiedades de capa'); }); box.addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur?.(); });
    box.addEventListener('mousedown', e => { if (Tools.isEditingText() && e.target.closest('button')) e.preventDefault(); });
    box.addEventListener('click', async e => {
      const a = e.target.closest('[data-act]'); if (a) return handleAction(a.dataset.act);
      const g = e.target.closest('[data-tg]'); if (g) { const [k, v] = g.dataset.tg.split(':'), t = Layers.getActive().text; if (!t) return; Tools.updateTextStyle({ [k]: v ? (k === 'caps' && t.caps === v ? null : v) : !t[k] }); renderProps(); renderOptions(); return; }
      if (e.target.closest('[data-fonts]')) { if (!window.queryLocalFonts) return toast('Este navegador no permite leer las fuentes instaladas (sí Chrome y Edge)'); try { localFonts = [...new Set((await queryLocalFonts()).map(f => f.family))]; propsFor = null; renderProps(); toast(`${localFonts.length} fuentes disponibles`); } catch (_) { toast('Permiso denegado para leer las fuentes'); } }
    });
  }

  // ── Pincel ────────────────────────────────────────────────────────────────
  const BR = [['size', 'Tamaño', 1, 1000, 'px'], ['hardness', 'Dureza', 0, 100, '%'], ['spacing', 'Espaciado', 1, 300, '%'], ['angle', 'Ángulo', -180, 180, '°'], ['roundness', 'Redondez', 5, 100, '%'], ['smoothing', 'Suavizado', 0, 100, '%'], ['scatter', 'Dispersión', 0, 1000, '%'], ['count', 'Cantidad', 1, 16, ''], ['sizeJitter', 'Var. tamaño', 0, 100, '%'], ['angleJitter', 'Var. ángulo', 0, 100, '%'], ['opacityJitter', 'Var. opacidad', 0, 100, '%'], ['colorJitter', 'Var. color', 0, 100, '%']];
  function renderBrushPanel() {
    const box = $('brush-panel'); if (!box) return;
    box.innerHTML = `<canvas id="brush-preview" width="236" height="54"></canvas><div class="tips">${Brush.tipList().map(([k, n]) => `<button data-tip="${k}" class="${o.tip === k ? 'on' : ''}" title="${esc(n)}"><canvas width="26" height="26"></canvas></button>`).join('')}</div>${BR.map(([k, l, a, b, u]) => `<label class="br"><span>${l}</span><input type="range" data-b="${k}" min="${a}" max="${b}" value="${o[k]}"><output>${o[k]}${u}</output></label>`).join('')}<div class="pg">${Ck('followDir', o.followDir, 'Seguir dirección')}${Ck('penSize', o.penSize, 'Presión → tamaño')}${Ck('penOpacity', o.penOpacity, 'Presión → opac.')}</div>${Sl('symmetry', o.symmetry, 'Simetría', [['none', 'Ninguna'], ['v', 'Vertical'], ['h', 'Horizontal'], ['both', 'Doble eje'], ['radial', 'Mandala (8)']])}<div class="pbtns">${Bt('defineBrush', 'Definir desde selección…')}<button class="pbtn" data-reset>Restablecer</button></div>`;
    box.querySelectorAll('[data-tip]').forEach(b => { const c = b.firstElementChild.getContext('2d'); c.drawImage(Brush.tipCanvas(b.dataset.tip), 1, 1, 24, 24); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#ece8e1'; c.fillRect(0, 0, 26, 26); }); drawBrushPreview();
    if (box.dataset.ready) return; box.dataset.ready = 1;
    box.addEventListener('input', e => { const b = e.target.dataset.b, k = e.target.dataset.k; if (b) { o[b] = +e.target.value; e.target.nextElementSibling.textContent = e.target.value + BR.find(x => x[0] === b)[4]; document.querySelectorAll(`#optionsbar [data-o="${b}"]`).forEach(x => { x.value = o[b]; }); } else if (k) o[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; drawBrushPreview(); });
    box.addEventListener('click', e => { const t = e.target.closest('[data-tip]'), a = e.target.closest('[data-act]'); if (t) { o.tip = t.dataset.tip; box.querySelectorAll('[data-tip]').forEach(x => x.classList.toggle('on', x === t)); if (o.tip !== 'round' && o.spacing < 12) o.spacing = 12; drawBrushPreview(); if (!Tools.kindOf(Tools.getTool())) UI.activateTool('brush'); } if (a) handleAction(a.dataset.act); if (e.target.closest('[data-reset]')) { Object.assign(o, { tip: 'round', angle: 0, roundness: 100, count: 1, scatter: 0, sizeJitter: 0, angleJitter: 0, opacityJitter: 0, colorJitter: 0, followDir: false, smoothing: 10, symmetry: 'none', spacing: 20 }); renderBrushPanel(); } });
  }
  function drawBrushPreview() {
    const cv = $('brush-preview'); if (!cv || !cv.offsetParent) return; const c = cv.getContext('2d'); c.clearRect(0, 0, 236, 54); const s = Math.min(o.size, 26), st = Math.max(1, s * o.spacing / 100); let k = 7; const r = () => (k = k * 16807 % 2147483647) / 2147483647 - 0.5; let last = null;
    for (let d = 0, x = 14; x < 222; x += st, d++) { const y = 27 + Math.sin(x / 236 * Math.PI * 2) * 11, dir = last ? Math.atan2(y - last.y, x - last.x) : 0; last = { x, y }; for (let q = 0; q < o.count; q++) { const z = Math.max(1, s * (1 + r() * o.sizeJitter / 50 * 0.9)), tip = Brush.dab(z, o.hardness / 100, '#ece8e1', o.tip); c.save(); c.globalAlpha = Math.max(0.1, 1 - Math.abs(r()) * o.opacityJitter / 50); c.translate(x + r() * s * o.scatter / 100, y + r() * s * o.scatter / 100); c.rotate(-o.angle * Math.PI / 180 + (o.followDir ? dir : 0) + r() * o.angleJitter / 50 * Math.PI); c.scale(1, o.roundness / 100); c.drawImage(tip, -tip.width / 2, -tip.height / 2); c.restore(); } }
  }

  // ── Ajustes, histograma y muestras ────────────────────────────────────────
  function renderAdjustPanel() { const box = $('adjust-panel'); if (!box) return; box.innerHTML = [...Adjust.LAYERS.map(k => [k, Adjust.defOf(k).title, 'newadj:' + k]), ['s', 'Color sólido', 'gen:solid'], ['g', 'Degradado', 'gen:gradient'], ['p', 'Motivo', 'gen:pattern']].map(([, t, a]) => `<button data-act="${a}">${t}</button>`).join(''); box.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) handleAction(b.dataset.act); }); }
  let histTimer = 0;
  function updateHistogram() {
    clearTimeout(histTimer);
    histTimer = setTimeout(() => {
      const c = $('histogram'); if (!c || !c.offsetParent) return; const { width, height } = Layers.getSize(), k = Math.min(1, 400 / Math.max(width, height)), small = nc(Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))); small.getContext('2d').drawImage(Canvas.getMain(), 0, 0, small.width, small.height);
      const d = small.getContext('2d').getImageData(0, 0, small.width, small.height).data, h = Adjust.histogram(d), ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, c.height); const max = Math.max(...h.r, ...h.g, ...h.b) || 1; ctx.globalCompositeOperation = 'lighter';
      [['r', '#ff4d4d'], ['g', '#4dd34d'], ['b', '#4d8bff']].forEach(([ch, col]) => { ctx.fillStyle = col; ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.moveTo(0, c.height); for (let i = 0; i < 256; i++) ctx.lineTo(i / 255 * c.width, c.height - Math.sqrt(h[ch][i] / max) * (c.height - 2)); ctx.lineTo(c.width, c.height); ctx.fill(); }); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      let n = 0, s = 0, q = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; s += v; q += v * v; } const m = n ? s / n : 0; $('hist-info').textContent = `Media ${m.toFixed(1)} · Desv. ${Math.sqrt(Math.max(0, n ? q / n - m * m : 0)).toFixed(1)} · ${(width * height / 1e6).toFixed(2)} Mpx`;
    }, 120);
  }
  const DEFAULT_SWATCHES = ['#000000', '#ffffff', '#808080', '#c0c0c0', '#ff0000', '#ff7f00', '#ffff00', '#7fff00', '#00ff00', '#00ffff', '#007fff', '#0000ff', '#7f00ff', '#ff00ff', '#ff007f', '#5aa9ff', '#e8c07a', '#ff6a3d', '#7fe3ee', '#7b7dff', '#3b2a1f', '#6b4423', '#a67c52', '#f2d0a4', '#1e1b24', '#2e2a38', '#ff9f1c', '#e4572e'];
  let swatches = DEFAULT_SWATCHES;
  function initSwatches() {
    try { swatches = JSON.parse(localStorage.getItem('cp.swatches')) || DEFAULT_SWATCHES; } catch (_) {} const box = $('swatches');
    const draw = () => { box.innerHTML = swatches.map((c, i) => `<button style="background:${esc(c)}" data-i="${i}" title="${esc(c)} · clic: frontal · Alt+clic: fondo · Ctrl+clic: eliminar"></button>`).join('') + '<button class="add" title="Añadir color frontal">+</button><button class="add" data-img title="Extraer paleta de la imagen">◩</button>'; }; draw();
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.img != null) swatches = [...new Set([...swatches, ...palette(10)])]; else if (b.classList.contains('add')) swatches = [...swatches, toHex(ColorWheel.getFgColor())];
      else { const c = swatches[+b.dataset.i]; if (e.ctrlKey || e.metaKey) swatches = swatches.filter((_, i) => i !== +b.dataset.i); else if (e.altKey) ColorWheel.setBgHex(c.slice(1)); else { ColorWheel.setFgHex(c.slice(1)); if (Tools.isEditingText()) Tools.setTextColor(c); } }
      try { localStorage.setItem('cp.swatches', JSON.stringify(swatches)); } catch (_) {} draw();
    });
  }
  // paleta por corte de mediana
  function palette(n) {
    const s = nc(80, 80), c = s.getContext('2d'); c.drawImage(Canvas.getMain(), 0, 0, 80, 80); const d = c.getImageData(0, 0, 80, 80).data, px = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]); if (!px.length) return []; const boxes = [px];
    const span = b => [0, 1, 2].map(k => { let a = 255, z = 0; for (const p of b) { if (p[k] < a) a = p[k]; if (p[k] > z) z = p[k]; } return z - a; }); while (boxes.length < n) { boxes.sort((a, b) => Math.max(...span(b)) * Math.sqrt(b.length) - Math.max(...span(a)) * Math.sqrt(a.length)); const b = boxes.shift(), r = span(b), k = r.indexOf(Math.max(...r)); if (b.length < 2 || !r[k]) { boxes.push(b); break; } b.sort((p, q) => p[k] - q[k]); boxes.push(b.slice(0, b.length >> 1), b.slice(b.length >> 1)); }
    return boxes.map(b => '#' + Utils.rgbToHex(...[0, 1, 2].map(k => b.reduce((t, p) => t + p[k], 0) / b.length)));
  }

  // ── Barra de opciones ─────────────────────────────────────────────────────
  const F = {
    num: (k, label, min, max, unit = '', step = 1) => `<label class="ob-f"><span>${label}</span><input type="number" data-o="${k}" value="${o[k]}" min="${min}" max="${max}" step="${step}"><em>${unit}</em><input type="range" class="ob-slider" data-o="${k}" value="${o[k]}" min="${min}" max="${max}" step="${step}"></label>`,
    check: (k, label) => `<label class="ob-c"><input type="checkbox" data-o="${k}" ${o[k] ? 'checked' : ''}><span>${label}</span></label>`,
    select: (k, label, opts) => `<label class="ob-f"><span>${label}</span><select data-o="${k}">${opts.map(([v, t]) => `<option value="${v}" ${String(o[k]) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`,
    seg: (k, items) => `<div class="ob-seg">${items.map(([v, icon, t]) => `<button data-seg="${k}" data-v="${v}" title="${t}" class="${o[k] === v ? 'on' : ''}">${svg(icon)}</button>`).join('')}</div>`,
    btn: (a, l) => `<button class="ob-btn txt" data-do="${a}">${l}</button>`, hint: t => `<span class="ob-hint">${t}</span>`, sep: '<i class="ob-sep"></i>',
    okc: (c, k) => `<span class="ob-grow"></span><button class="ob-btn cancel" data-do="${c}" title="Cancelar (Esc)">${svg('x')}</button><button class="ob-btn ok" data-do="${k}" title="Aplicar (Enter)">${svg('check')}</button>`,
  };
  const selModes = () => F.seg('selMode', [['new', 'sel_new', 'Nueva selección'], ['add', 'sel_add', 'Añadir (Mayús)'], ['subtract', 'sel_sub', 'Restar (Alt)'], ['intersect', 'sel_int', 'Intersecar (Mayús+Alt)']]);
  const sizeHard = () => `<button class="ob-btn tipbtn" data-do="panel:brush" title="Panel Pincel"><canvas width="22" height="22"></canvas></button>` + F.num('size', 'Tamaño', 1, 1000, 'px') + F.num('hardness', 'Dureza', 0, 100, '%') + F.sep;
  const brushBase = (blend = true) => sizeHard() + (blend ? F.select('blend', 'Modo', PLAIN) : '') + F.num('opacity', 'Opacidad', 1, 100, '%') + F.num('flow', 'Flujo', 1, 100, '%');
  const refineBtns = () => F.sep + F.btn('subject', 'Seleccionar sujeto') + F.btn('refine', 'Seleccionar y aplicar máscara…');
  const patSel = () => F.select('pattern', 'Motivo', Patterns.options());

  function renderOptions(tool = Tools.getTool()) {
    const bar = $('optionsbar'); if (!bar) return; let h = `<span class="ob-tool">${svg(tool)}<b>${TOOLS[tool]?.[0] || ''}</b></span>`; const T = Tools.isTransforming() && Tools.getTf();
    if (T) {
      const modes = T.onSelection ? '' : `<div class="ob-seg txtseg">${[['affine', '', 'Libre'], ['quad', 'distort', 'Distorsionar'], ['quad', 'skew', 'Sesgar'], ['quad', 'perspective', 'Perspectiva'], ['warp', '', 'Deformar'], ['puppet', '', 'Posición libre']].map(([m, s, t]) => `<button data-tfm="${m}:${s}" class="${T.mode === m && (m !== 'quad' || T.sub === s) ? 'on' : ''}">${t}</button>`).join('')}</div>` + F.sep;
      h += modes; if (T.mode === 'affine') h += `<label class="ob-f"><span>X</span><input type="number" data-t="cx" step="1"></label><label class="ob-f"><span>Y</span><input type="number" data-t="cy" step="1"></label><label class="ob-f"><span>An</span><input type="number" data-t="sx" step="1"><em>%</em></label><label class="ob-f"><span>Al</span><input type="number" data-t="sy" step="1"><em>%</em></label><label class="ob-f"><span>∠</span><input type="number" data-t="angle" step="0.1"><em>°</em></label>${F.sep}<button class="ob-btn" data-do="tFlipH" title="Voltear horizontal">${svg('fliph')}</button><button class="ob-btn" data-do="tFlipV" title="Voltear vertical">${svg('flipv')}</button>`;
      if (T.mode === 'warp') h += `<label class="ob-f"><span>Deformación</span><select data-warp>${[['', 'A medida'], ['arc', 'Arco'], ['lower', 'Arco inferior'], ['upper', 'Arco superior'], ['flag', 'Bandera'], ['bulge', 'Protuberancia'], ['inflate', 'Inflar'], ['rise', 'Alza'], ['squeeze', 'Comprimir']].map(([k, t]) => `<option value="${k}" ${T.preset === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="ob-f"><span>Curva</span><input type="number" data-bend min="-100" max="100" value="${T.bend ?? 50}"><em>%</em></label>`;
      if (T.mode === 'puppet') h += F.hint('Clic: añadir chincheta · arrastra para doblar · Alt+clic: quitarla'); if (T.mode === 'quad') h += F.hint('Arrastra las esquinas o los lados'); h += F.okc('tfCancel', 'tfOk'); bar.innerHTML = h; bindOptions(bar); updateTransformFields(); return;
    }
    switch (tool) {
      case 'move': h += F.check('autoSelect', 'Seleccionar capa automáticamente') + F.sep + `<span class="ob-label">Alinear</span><div class="ob-seg">${[['l', 'izquierda'], ['c', 'centro horizontal'], ['r', 'derecha'], ['t', 'arriba'], ['m', 'centro vertical'], ['b', 'abajo'], ['dh', 'distribuir en horizontal'], ['dv', 'distribuir en vertical']].map(([k, t]) => `<button data-do="al:${k}" title="Alinear: ${t}">${svg(k === 'dh' || k === 'dv' ? k : 'al_' + k)}</button>`).join('')}</div>` + F.sep + F.btn('freeTransform', 'Transformación libre <kbd>Ctrl+T</kbd>'); break;
      case 'marquee': case 'ellipse': h += selModes() + F.sep + F.num('feather', 'Calar', 0, 250, 'px') + refineBtns() + F.hint('Mayús: 1:1 · Alt: desde el centro'); break;
      case 'row': case 'col': h += selModes() + F.hint('Clic para seleccionar una línea de 1 px'); break;
      case 'lasso': case 'polylasso': case 'maglasso': h += selModes() + F.sep + F.num('feather', 'Calar', 0, 250, 'px') + refineBtns() + (tool === 'polylasso' ? F.hint('Clic: vértices · doble clic o Enter: cerrar') : tool === 'maglasso' ? F.hint('Clic y sigue el borde · Enter: cerrar') : ''); break;
      case 'quick': h += selModes() + F.sep + F.num('size', 'Tamaño', 1, 500, 'px') + F.check('sampleAll', 'Todas las capas') + refineBtns(); break;
      case 'object': h += selModes() + F.hint('Encierra el objeto en un rectángulo') + refineBtns(); break;
      case 'wand': h += selModes() + F.sep + F.num('tolerance', 'Tolerancia', 0, 255) + F.check('contiguous', 'Contiguo') + F.check('sampleAll', 'Todas las capas') + refineBtns(); break;
      case 'crop': h += F.select('cropRatio', 'Proporción', [['free', 'Libre'], ['orig', 'Original'], ['1:1', '1:1'], ['4:5', '4:5'], ['3:2', '3:2'], ['4:3', '4:3'], ['16:9', '16:9'], ['9:16', '9:16']]) + F.hint('Arrastra para recortar · los tiradores ajustan') + F.okc('cropCancel', 'cropOk'); break;
      case 'pcrop': h += F.hint('Arrastra un marco y lleva cada esquina a la del objeto') + F.okc('cropCancel', 'cropOk'); break;
      case 'eyedropper': h += F.select('eyeSample', 'Muestra', [['all', 'Todas las capas'], ['layer', 'Capa actual']]) + F.select('eyeSize', 'Tamaño', [[1, 'Punto'], [3, 'Promedio 3 × 3'], [5, 'Promedio 5 × 5'], [11, 'Promedio 11 × 11'], [31, 'Promedio 31 × 31']]) + F.hint('Alt+clic: color de fondo'); break;
      case 'ruler': h += '<span class="ob-read" id="ruler-read">Arrastra para medir</span>' + F.sep + F.btn('straighten', 'Enderezar imagen'); break;
      case 'spot': h += sizeHard() + F.hint('Pinta sobre el defecto: se rellena con lo que lo rodea'); break;
      case 'heal': h += sizeHard() + F.check('aligned', 'Alineado') + F.check('sampleAll', 'Todas las capas') + F.hint('Alt+clic para definir el origen'); break;
      case 'patch': case 'camove': h += selModes() + F.hint(tool === 'patch' ? 'Rodea la zona y arrástrala hasta la textura que la sustituirá' : 'Rodea el objeto y arrástralo: el hueco se rellena solo'); break;
      case 'redeye': h += F.num('size', 'Tamaño', 5, 500, 'px') + F.num('darken', 'Oscurecer', 1, 100, '%') + F.hint('Clic sobre la pupila'); break;
      case 'brush': case 'pencil': h += brushBase() + F.num('smoothing', 'Suavizado', 0, 100, '%') + F.select('symmetry', 'Simetría', [['none', 'No'], ['v', 'Vertical'], ['h', 'Horizontal'], ['both', 'Doble'], ['radial', 'Mandala']]) + F.hint('Alt+clic: color · Mayús+clic: recta'); break;
      case 'replace': h += sizeHard() + F.num('tolerance', 'Tolerancia', 0, 255) + F.check('sampleOnce', 'Muestrear una vez'); break;
      case 'mixer': h += sizeHard() + F.num('wet', 'Humedad', 0, 100, '%') + F.num('flow', 'Flujo', 1, 100, '%'); break;
      case 'history': h += brushBase() + F.hint('El origen es el paso marcado en el panel Historia'); break;
      case 'patstamp': h += brushBase() + patSel(); break;
      case 'eraser': h += brushBase(false); break;
      case 'bgeraser': h += sizeHard() + F.num('tolerance', 'Tolerancia', 0, 255) + F.check('sampleOnce', 'Muestrear una vez'); break;
      case 'mageraser': h += F.num('tolerance', 'Tolerancia', 0, 255) + F.check('contiguous', 'Contiguo') + F.num('opacity', 'Opacidad', 1, 100, '%'); break;
      case 'clone': h += brushBase() + F.check('aligned', 'Alineado') + F.check('sampleAll', 'Todas las capas') + F.hint('Alt+clic para definir el origen'); break;
      case 'dodge': case 'burn': h += sizeHard() + F.select('range', 'Rango', [['shadows', 'Sombras'], ['midtones', 'Medios tonos'], ['highlights', 'Iluminaciones']]) + F.num('strength', 'Exposición', 1, 100, '%'); break;
      case 'sponge': h += sizeHard() + F.select('spongeMode', 'Modo', [['desaturate', 'Desaturar'], ['saturate', 'Saturar']]) + F.num('strength', 'Flujo', 1, 100, '%'); break;
      case 'blur': case 'sharpen': case 'smudge': h += sizeHard() + F.num('strength', 'Intensidad', 1, 100, '%'); break;
      case 'gradient': h += `<button class="gr-btn checker ob-grad" title="Editar degradado"><i></i></button>` + F.select('gradMode', '', [['fgbg', 'Frontal a fondo'], ['fgtrans', 'Frontal a transparente'], ['bw', 'Negro a blanco'], ['custom', 'Personalizado']]) + F.seg('gradType', [['linear', 'g_linear', 'Lineal'], ['radial', 'g_radial', 'Radial'], ['angle', 'g_angle', 'Angular'], ['reflected', 'g_reflected', 'Reflejado'], ['diamond', 'g_diamond', 'Diamante']]) + F.sep + F.check('gradReverse', 'Invertir') + F.select('blend', 'Modo', PLAIN) + F.num('gradOpacity', 'Opacidad', 1, 100, '%'); break;
      case 'fill': h += F.select('fillWith', 'Con', [['fg', 'Color frontal'], ['pattern', 'Motivo']]) + (o.fillWith === 'pattern' ? patSel() : '') + F.select('blend', 'Modo', PLAIN) + F.num('opacity', 'Opacidad', 1, 100, '%') + F.sep + F.num('tolerance', 'Tolerancia', 0, 255) + F.check('contiguous', 'Contiguo') + F.check('sampleAll', 'Todas las capas'); break;
      case 'pen': case 'freepen': h += F.select('penMode', '', [['path', 'Trazado'], ['shape', 'Forma']]) + F.sep + F.btn('pselect', 'Selección') + F.btn('pmask', 'Máscara') + F.btn('pshape', 'Forma') + F.hint(tool === 'pen' ? 'Clic: esquina · arrastra: curva · clic en el inicio: cerrar · Enter: terminar' : 'Dibuja a mano alzada'); break;
      case 'convert': case 'direct': case 'pathselect': h += F.btn('pselect', 'Selección') + F.btn('pstroke', 'Contornear') + F.btn('pfill', 'Rellenar') + F.hint({ convert: 'Arrastra un ancla para curvarla · clic para hacerla esquina', direct: 'Arrastra anclas y tiradores · Supr: eliminar', pathselect: 'Arrastra el trazado entero · Alt: duplicar' }[tool]); break;
      case 'text': case 'vtext': {
        const l = Layers.getActive(), t = l.text; if (t) Object.assign(o, { font: t.font, fontSize: Math.round(t.size), bold: !!t.bold, italic: !!t.italic, align: t.align || 'left' });
        h += `<label class="ob-f"><span>Fuente</span><select data-tx="font">${fontList(o.font).map(f => `<option ${o.font === f ? 'selected' : ''} style="font-family:'${esc(f)}'">${esc(f)}</option>`).join('')}</select></label><label class="ob-f"><span>Tamaño</span><input type="number" data-tx="fontSize" value="${o.fontSize}" min="4" max="2000"><em>px</em></label><div class="ob-seg"><button data-tx="bold" class="${o.bold ? 'on' : ''}" title="Negrita"><b>N</b></button><button data-tx="italic" class="${o.italic ? 'on' : ''}" title="Cursiva"><i style="font-family:serif">K</i></button></div><div class="ob-seg">${[['left', 'al_l', 'Izquierda'], ['center', 'al_c', 'Centro'], ['right', 'al_r', 'Derecha'], ['justify', 'al_j', 'Justificar']].map(([a, ic, n]) => `<button data-tx="align" data-v="${a}" class="${o.align === a ? 'on' : ''}" title="${n}">${svg(ic)}</button>`).join('')}</div><label class="ob-f"><span>Color</span><input type="color" data-tx="color" value="${toHex(t ? t.color : ColorWheel.getFgColor())}"></label>${F.btn('warpText', 'Deformar…')}${F.btn('panel:props', 'Carácter')}` + F.hint('Clic: escribir · arrastra: caja · Ctrl+Enter: confirmar'); if (Tools.isEditingText()) h += F.okc('textCancel', 'textOk'); break;
      }
      case 'shape': h += F.select('shapeMode', '', [['shape', 'Forma'], ['path', 'Trazado'], ['pixels', 'Píxeles']]) + F.select('shapeType', 'Forma', Object.entries(Tools.SHAPES)) + F.sep + F.check('shapeFill', 'Relleno') + F.check('shapeStroke', 'Trazo') + F.num('strokeWidth', 'Grosor', 1, 200, 'px') + F.num('dash', 'Guiones', 0, 100, 'px') + (o.shapeType === 'rounded' ? F.num('radius', 'Radio', 0, 500, 'px') : '') + (['polygon', 'star'].includes(o.shapeType) ? F.num('sides', 'Lados', 3, 64) : '') + F.num('opacity', 'Opacidad', 1, 100, '%'); break;
      case 'hand': case 'zoom': h += F.btn('zoom100', '100 %') + F.btn('zoomFit', 'Encajar en pantalla') + (tool === 'zoom' ? F.hint('Clic: acercar · Alt+clic: alejar') : ''); break;
    }
    bar.innerHTML = h; bindOptions(bar); if (tool === 'ruler') updateRuler(Tools.getRuler());
  }
  const gradNow = () => { const f = Tools.hex6(ColorWheel.getFgColor()), b = Tools.hex6(ColorWheel.getBgColor()); return o.gradMode === 'custom' ? o.gradStops : o.gradMode === 'bw' ? [[0, '#000000', 1], [1, '#ffffff', 1]] : o.gradMode === 'fgtrans' ? [[0, f, 1], [1, f, 0]] : [[0, f, 1], [1, b, 1]]; };
  function bindOptions(bar) {
    bar.onchange = null;
    const tb = bar.querySelector('.tipbtn canvas'); if (tb) { const c = tb.getContext('2d'); c.drawImage(Brush.tipCanvas(o.tip), 0, 0, 22, 22); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#ece8e1'; c.fillRect(0, 0, 22, 22); }
    const gb = bar.querySelector('.ob-grad'); if (gb) { const paint = () => { gb.firstElementChild.style.background = Gradients.css(gradNow(), o.gradReverse); }; paint(); gb.addEventListener('click', () => Gradients.edit(gradNow(), (st, ok) => { if (ok === false && !st) return; o.gradStops = st; o.gradMode = 'custom'; paint(); const s = bar.querySelector('[data-o=gradMode]'); if (s) s.value = 'custom'; })); bar.onchange = paint; }
    bar.querySelectorAll('[data-o]').forEach(el => {
      const k = el.dataset.o; el.addEventListener('input', () => {
        if (el.type === 'number' && el.value === '') return; let v = el.type === 'checkbox' ? el.checked : el.type === 'number' || el.type === 'range' ? Utils.clamp(+el.value, +el.min, +el.max) : el.value; if (k === 'eyeSize') v = +v; o[k] = v;
        bar.querySelectorAll(`[data-o="${k}"]`).forEach(x => { if (x !== el && x.type !== 'checkbox') x.value = v; }); document.querySelectorAll(`#brush-panel [data-b="${k}"]`).forEach(x => { x.value = v; x.nextElementSibling.textContent = v + (BR.find(q => q[0] === k)?.[4] || ''); }); if (['shapeType', 'fillWith'].includes(k)) renderOptions();
      });
    });
    bar.querySelectorAll('[data-seg]').forEach(b => b.addEventListener('click', () => { o[b.dataset.seg] = b.dataset.v; bar.querySelectorAll(`[data-seg="${b.dataset.seg}"]`).forEach(x => x.classList.toggle('on', x === b)); }));
    bar.querySelectorAll('[data-do]').forEach(b => { b.addEventListener('mousedown', e => { if (Tools.isEditingText()) e.preventDefault(); }); b.addEventListener('click', () => {
      const d = b.dataset.do, tf = Tools.getTf();
      if (d === 'tfOk') Tools.commitTransform(); else if (d === 'tfCancel') Tools.cancelTransform(); else if (tf && d === 'tFlipH') Tools.transformSet({ sx: -tf.sx }); else if (tf && d === 'tFlipV') Tools.transformSet({ sy: -tf.sy });
      else if (d === 'cropOk') Tools.confirm(); else if (d === 'cropCancel') Tools.cancel(); else if (d === 'textOk') Tools.finishText(true); else if (d === 'textCancel') Tools.finishText(false);
      else if (d === 'pselect') Paths.toSelection(); else if (d === 'pmask') { const s = Paths.current(); if (s) { Paths.toSelection(); handleAction('maskSel'); } } else if (d === 'pshape') Paths.toShape(); else if (d === 'pstroke') Paths.strokePath(); else if (d === 'pfill') Paths.fillPath(ColorWheel.getFgColor()); else handleAction(d);
    }); });
    bar.querySelectorAll('[data-tfm]').forEach(b => b.addEventListener('click', () => { const [m, s] = b.dataset.tfm.split(':'); Tools.setTfMode(m, s || undefined); }));
    const wp = bar.querySelector('[data-warp]'), bd = bar.querySelector('[data-bend]'); if (wp) { const go = () => wp.value && Tools.warpPreset(wp.value, +bd.value); wp.addEventListener('change', go); bd.addEventListener('input', go); }
    bar.querySelectorAll('[data-t]').forEach(inp => { inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.stopPropagation(); inp.blur(); } }); inp.addEventListener('change', () => { const k = inp.dataset.t, v = +inp.value, tf = Tools.getTf(); if (!tf) return; Tools.transformSet(k === 'sx' || k === 'sy' ? { [k]: Math.sign(tf[k] || 1) * (v || 0.1) / 100 } : k === 'angle' ? { angle: v * Math.PI / 180 } : { [k]: v }); }); });
    bar.querySelectorAll('[data-tx]').forEach(el => {
      const k = el.dataset.tx, btn = el.tagName === 'BUTTON'; if (btn) el.addEventListener('mousedown', e => { if (Tools.isEditingText()) e.preventDefault(); });
      const text = () => Tools.isEditingText() || Layers.getActive().text; if (!btn) el.addEventListener('change', () => { if (text() && !Tools.isEditingText()) Layers.commit('Estilo de texto'); });
      el.addEventListener(btn ? 'click' : 'input', () => {
        if (k === 'color') { ColorWheel.setFgHex(el.value.slice(1)); const l = Layers.getActive(); if (l.text) Layers.updateText(l, { color: el.value }); return; } let v;
        if (k === 'bold' || k === 'italic') { v = !o[k]; el.classList.toggle('on', v); } else if (k === 'align') { v = el.dataset.v; bar.querySelectorAll('[data-tx="align"]').forEach(x => x.classList.toggle('on', x === el)); } else { if (k === 'fontSize' && !(+el.value >= 1)) return; v = k === 'fontSize' ? +el.value : el.value; }
        Tools.updateTextStyle({ [k]: v }, btn);
      });
    });
  }
  function updateTransformFields(tf = Tools.getTf()) {
    if (!tf) return; const bar = $('optionsbar'), set = (k, v) => { const el = bar.querySelector(`[data-t="${k}"]`); if (el && document.activeElement !== el) el.value = v; };
    set('cx', Math.round(tf.cx)); set('cy', Math.round(tf.cy)); set('sx', Math.round(Math.abs(tf.sx) * 1000) / 10); set('sy', Math.round(Math.abs(tf.sy) * 1000) / 10); set('angle', Math.round(tf.angle * 180 / Math.PI * 10) / 10);
  }
  function updateRuler(r) { const el = $('ruler-read'); if (!el || !r) return; const dx = r.b.x - r.a.x, dy = r.b.y - r.a.y; el.textContent = `L ${Math.hypot(dx, dy).toFixed(1)} px · ∠ ${(-Math.atan2(dy, dx) * 180 / Math.PI).toFixed(1)}° · An ${Math.abs(dx).toFixed(0)} · Al ${Math.abs(dy).toFixed(0)}`; }

  // ── Estilo de capa ────────────────────────────────────────────────────────
  let fxOpen = 'shadow';
  function layerStyleDialog() {
    const l = Layers.getActive(); if (l.adj) return toast('Las capas de ajuste no admiten estilos'); const jc = x => JSON.parse(JSON.stringify(x)), before = jc(l.styles), b2 = { opacity: l.opacity, fill: l.fill, blendMode: l.blendMode }, s = l.styles;
    const op = ['opacity', 'Opacidad', 'r', 0, 100], col = ['color', 'Color', 'color'], ang = ['angle', 'Ángulo', 'r', -180, 180], dist = m => ['distance', 'Distancia', 'r', 0, m], size = (a, b) => ['size', 'Tamaño', 'r', a, b];
    const DEF = [['bevel', 'Bisel y relieve', [['depth', 'Profundidad', 'r', 1, 500], size(0, 100), ['soften', 'Suavizar', 'r', 0, 16], ang, ['altitude', 'Altitud', 'r', 0, 90], ['hi', 'Luz', 'color'], ['hiOp', 'Opacidad de luz', 'r', 0, 100], ['lo', 'Sombra', 'color'], ['loOp', 'Opacidad de sombra', 'r', 0, 100]]], ['stroke', 'Trazo', [size(1, 100), op, col]], ['innerShadow', 'Sombra interior', [col, op, ang, dist(200), size(0, 120)]], ['innerGlow', 'Resplandor interior', [col, op, size(1, 150)]], ['satin', 'Satinado', [col, op, ang, dist(200), size(0, 150)]], ['overlay', 'Superposición de colores', [col, op]], ['gradient', 'Superposición de degradado', [['stops', 'Degradado', 'grad'], ['type', 'Estilo', 'sel', UI.GRAD], ang, op, ['reverse', 'Invertir', 'chk']]], ['pattern', 'Superposición de motivo', [['id', 'Motivo', 'sel', Patterns.options()], ['scale', 'Escala', 'r', 5, 500], op]], ['glow', 'Resplandor exterior', [col, op, size(1, 150)]], ['shadow', 'Sombra paralela', [col, op, ang, dist(400), size(0, 200)]]];
    const fld = (k, [id, label, type, a, b]) => { const p = `data-s="${k}.${id}"`, v = s[k][id]; return type === 'color' ? `<label class="adj-row"><span>${label}</span><input type="color" ${p} value="${v}"></label>` : type === 'sel' ? `<label class="adj-row"><span>${label}</span><select ${p}>${a.map(([x, t]) => `<option value="${x}" ${x === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : type === 'chk' ? `<label class="adj-row adj-check"><input type="checkbox" ${p} ${v ? 'checked' : ''}><span>${label}</span></label>` : type === 'grad' ? `<div class="adj-row"><span>${label}</span><button type="button" class="gr-btn checker" data-gr><i style="background:${Gradients.css(v)}"></i></button></div>` : `<label class="adj-row"><span>${label}</span><input type="range" ${p} min="${a}" max="${b}" value="${v}"><output>${v}</output></label>`; };
    const general = `<label class="adj-row"><span>Modo de fusión</span><select data-l="blendMode">${blendOpts(l.blendMode, l.kind === 'group')}</select></label><label class="adj-row"><span>Opacidad</span><input type="range" data-l="opacity" min="0" max="100" value="${l.opacity}"><output>${l.opacity}</output></label><label class="adj-row"><span>Opacidad de relleno</span><input type="range" data-l="fill" min="0" max="100" value="${l.fill}"><output>${l.fill}</output></label>`;
    const html = `<div class="fx2"><nav><button data-sec="general"><span>Opciones de fusión</span></button>${DEF.map(([k, t]) => `<button data-sec="${k}"><input type="checkbox" data-s="${k}.on" ${s[k].on ? 'checked' : ''}><span>${t}</span></button>`).join('')}</nav><div class="fx-main"><section data-for="general">${general}</section>${DEF.map(([k, t, f]) => `<section data-for="${k}">${f.map(x => fld(k, x)).join('')}</section>`).join('')}</div></div>`;
    const w = dialog({ title: `Estilo de capa · ${esc(l.name)}`, side: true, wide: true, html, fields: [], ok: () => { Layers.commit('Estilo de capa'); Actions.rec('op', ['style', jc(l.styles)]); }, onCancel: () => { l.styles = before; Object.assign(l, b2); Canvas.composite(); renderLayersList(); } });
    const sec = k => { fxOpen = k; w.querySelectorAll('[data-sec]').forEach(b => b.classList.toggle('on', b.dataset.sec === k)); w.querySelectorAll('[data-for]').forEach(x => { x.hidden = x.dataset.for !== k; }); }, turn = k => { s[k].on = true; w.querySelector(`[data-s="${k}.on"]`).checked = true; }; sec(fxOpen);
    w.addEventListener('click', e => { const b = e.target.closest('[data-sec]'); if (b) { sec(b.dataset.sec); if (e.target.tagName !== 'INPUT' && b.dataset.sec !== 'general' && !s[b.dataset.sec].on) { turn(b.dataset.sec); Canvas.composite(); } } const g = e.target.closest('[data-gr]'); if (g) Gradients.edit(s.gradient.stops, st => { s.gradient.stops = st; g.firstElementChild.style.background = Gradients.css(st); turn('gradient'); Canvas.composite(); }); });
    w.addEventListener('input', e => {
      const el = e.target, v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value; if (el.type === 'range' && el.nextElementSibling) el.nextElementSibling.textContent = el.value;
      if (el.dataset.s) { const [k, p] = el.dataset.s.split('.'); s[k][p] = v; if (p !== 'on') turn(k); } if (el.dataset.l) l[el.dataset.l] = v; Canvas.composite();
    });
  }

  return { BLENDS, FONTS, initPanels, initProps, showPanel, popMenu, initLayersPanel, renderLayersList, renderHistory, renderChannels, renderPaths, renderProps, renderBrushPanel, renderOptions, updateTransformFields, updateRuler, updateHistogram, initSwatches, layerStyleDialog };
})());
