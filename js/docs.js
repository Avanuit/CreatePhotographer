// ─── Documentos ────────────────────────────────────────────────────────────
// Pestañas, abrir (imagen, SVG, TIFF, PSD, .cpj), colocar, guardar y exportar.

const Docs = (() => {
  const $ = id => document.getElementById(id), nc = (w, h) => Layers.newCanvas(w, h), base = n => n.replace(/\.[^.]+$/, '');
  let list = [], cur = null, mode = 'open';

  // ── Pestañas ──────────────────────────────────────────────────────────────
  // al salir de un documento se guarda todo su estado y al volver se repone
  function stash() {
    if (!cur) return; if (Tools.isTransforming()) Tools.commitTransform(); if (Tools.isEditingText()) Tools.finishText(true); Tools.cancel(); if (Channels.isQuick()) Channels.toggleQuick();
    cur.state = { doc: Layers.getDoc(), hist: History.getState(), view: Canvas.pixels(), channels: Channels.getState(), paths: Paths.getState(), guides: Guides.getState(), sel: Selection.snapshot(), src: Tools.historySource() };
  }
  function restore(d) {
    cur = d; const s = d.state; d.state = null; Layers.setDoc(s.doc); Selection.reset(s.doc.docW, s.doc.docH); Channels.setState(s.channels); Paths.setState(s.paths); Guides.setState(s.guides);
    Canvas.init(); Selection.restore(s.sel); History.setState(s.hist); Tools.setHistorySource(s.src); Canvas.setView(s.view); Canvas.composite(); refresh();
  }
  function refresh() { UI.renderLayersList(); UI.renderChannels(); UI.renderPaths(); UI.updateHistogram(); UI.renderOptions(); render(); }
  const pristine = () => cur && !cur.dirty && cur.blank && History.getSteps().length <= 1;
  // fill: coloca las capas del documento nuevo (Layers.init, setLayers o deserialize)
  async function create(name, fill, label = 'Abrir') {
    const reuse = pristine(), prev = cur; if (!reuse) stash(); const d = reuse ? cur : { }; const old = cur; cur = d;
    try { if (!reuse) History.setState({ steps: [], cursor: -1 }); else History.clear(); await fill(); } catch (e) { if (!reuse && prev) restore(prev); else { cur = old; Layers.init(800, 600, 'white'); Canvas.init(); Layers.commit('Nuevo'); } throw e; }
    Object.assign(d, { name, dirty: false, blank: label === 'Nuevo' }); if (!list.includes(d)) list.push(d); Tools.setHistorySource(0); Canvas.init(); Layers.commit(label); d.dirty = false; refresh(); return d;
  }
  function go(i) { const d = list[i]; if (!d || d === cur) return; stash(); restore(d); }
  function close(i = list.indexOf(cur), force) {
    const d = list[i]; if (!d) return;
    if (d.dirty && !force) return UI.dialog({ title: 'Cerrar documento', note: `«${UI.esc(d.name)}» tiene cambios sin guardar. Si lo cierras se pierden.`, fields: [], okLabel: 'Cerrar sin guardar', ok: () => close(list.indexOf(d), true) });
    if (d === cur) { Tools.cancel(); if (Tools.isEditingText()) Tools.finishText(false); if (Channels.isQuick()) Channels.toggleQuick(); }
    list.splice(i, 1); if (d !== cur) return render(); cur = null;
    if (list.length) restore(list[Math.min(i, list.length - 1)]); else create('Sin título', () => Layers.init(800, 600, 'white'), 'Nuevo');
  }
  function touch() { if (!cur) return; const was = cur.dirty; cur.dirty = cur.dirty || History.getSteps().slice(1).some(s => !s.light); if (was !== cur.dirty) render(); }
  function render() {
    const box = $('doctabs'); if (!box) return; box.innerHTML = list.map((d, i) => `<div class="doctab${d === cur ? ' on' : ''}" data-i="${i}" title="${UI.esc(d.name)}"><span>${UI.esc(d.name)}${d.dirty ? ' •' : ''}</span><button title="Cerrar">${UI.svg('x', 'sm')}</button></div>`).join('') + '<button class="newtab" title="Nuevo documento (Ctrl+N)">+</button>';
    document.title = `${cur?.name || ''} — CreatePhotographer`; $('doc-name').textContent = cur?.name || '';
  }
  function duplicate() { const json = Layers.serialize(), n = cur.name + ' copia'; return create(n, () => Layers.deserialize(json), 'Duplicar'); }
  function saved() { cur.dirty = false; render(); }

  // ── Abrir ─────────────────────────────────────────────────────────────────
  async function toCanvas(file) {
    if (/\.tiff?$/i.test(file.name) || file.type === 'image/tiff') return Formats.readTiff(await file.arrayBuffer());
    if (/\.ps[db]$/i.test(file.name)) { const d = await PSD.read(await file.arrayBuffer()); return flat(d); }
    const url = URL.createObjectURL(file); try { const i = new Image(); await new Promise((r, j) => { i.onload = r; i.onerror = () => j(new Error('imagen')); i.src = url; }); const c = nc(i.naturalWidth || 1000, i.naturalHeight || 1000); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c; } finally { URL.revokeObjectURL(url); }
  }
  // aplana un PSD sin convertirlo en el documento activo
  function flat(d) { const keep = Layers.getDoc(), sel = Selection.snapshot(), ch = Channels.getState(), pa = Paths.getState(), gu = Guides.getState(); Layers.setLayers(d.layers, d.w, d.h); live(d); const c = nc(d.w, d.h); Canvas.compositeTo(c.getContext('2d')); Layers.setDoc(keep); Selection.reset(keep.docW, keep.docH); Selection.restore(sel); Channels.setState(ch); Paths.setState(pa); Guides.setState(gu); return c; }
  const live = d => d.layers.forEach(l => { if (l._gen) { delete l._gen; Layers.render(l); } });
  async function open(file) {
    const n = base(file.name);
    try {
      if (/\.cpj$/i.test(file.name)) { const t = await file.text(); return await create(n, () => Layers.deserialize(t), 'Abrir proyecto'); }
      if (/\.ps[db]$/i.test(file.name)) { UI.toast('Leyendo PSD…', 60000); const d = await PSD.read(await file.arrayBuffer()); await create(n, () => { Layers.setLayers(d.layers, d.w, d.h); live(d); Channels.load(d.alphas); Guides.setState(d.guides); }, 'Abrir PSD'); UI.toast(d.warn.length ? 'PSD abierto · ' + d.warn.join(' · ') : 'PSD abierto', d.warn.length ? 6000 : 1200); return; }
      const c = await toCanvas(file); await create(n, () => { Layers.init(c.width, c.height, 'transparent'); Layers.getActive().canvas.getContext('2d').drawImage(c, 0, 0); }, 'Abrir');
    } catch (e) { console.error(e); UI.toast(/imagen|PSD|TIFF|compatible|grande/.test(e.message) ? `No se pudo abrir ${file.name}: ${e.message}` : 'No se pudo abrir ' + file.name, 4500); }
  }
  const quadPts = (x, y, w, h) => ({ nx: 1, ny: 1, pts: [{ x, y }, { x: x + w, y }, { x, y: y + h }, { x: x + w, y: y + h }] });
  async function place(file) {
    try {
      const c = await toCanvas(file), { width, height } = Layers.getSize(), k = Math.min(1, width / c.width, height / c.height), w = Math.round(c.width * k), h = Math.round(c.height * k), l = Layers.createLayer(base(file.name), width, height);
      l.smart = { src: c, ...quadPts(Math.round((width - w) / 2), Math.round((height - h) / 2), w, h) }; l.filters = []; Layers.render(l); Layers.insert(l); Canvas.composite(); Layers.commit('Colocar');
    } catch (e) { console.error(e); UI.toast('No se pudo colocar ' + file.name); }
  }
  async function replace(file) { const l = Layers.getActive(); if (!l.smart) return; try { l.smart = { ...l.smart, src: await toCanvas(file) }; Layers.render(l); Canvas.composite(); Layers.commit('Reemplazar contenido'); } catch (_) { UI.toast('No se pudo leer el archivo'); } }
  async function stack(files) {
    const cs = []; for (const f of files) try { cs.push([base(f.name), await toCanvas(f)]); } catch (_) { UI.toast('No se pudo leer ' + f.name); } if (!cs.length) return; const W = Math.max(...cs.map(c => c[1].width)), H = Math.max(...cs.map(c => c[1].height));
    await create('Pila', () => { Layers.init(W, H, 'transparent'); Layers.setLayers(cs.map(([n, c]) => { const l = Layers.createLayer(n, W, H); l.canvas.getContext('2d').drawImage(c, Math.round((W - c.width) / 2), Math.round((H - c.height) / 2)); return l; }).reverse(), W, H); }, 'Cargar en pila');
  }
  function contactSheet() {
    UI.dialog({ title: 'Hoja de contactos', fields: [{ id: 'c', label: 'Columnas', value: 4, min: 1, max: 12 }, { id: 's', label: 'Tamaño de celda (px)', value: 300, min: 60, max: 1200 }, { id: 'n', label: 'Nombres de archivo', type: 'check', value: true }], okLabel: 'Elegir imágenes…', ok: v => ask('image/*,.psd,.tif,.tiff', true, async files => {
      const n = files.length, C = Math.min(n, +v.c), S = +v.s, g = Math.round(S * 0.08), cap = v.n ? Math.round(S * 0.12) : 0, W = C * (S + g) + g, H = Math.ceil(n / C) * (S + g + cap) + g, cs = []; for (const f of files) try { cs.push([base(f.name), await toCanvas(f)]); } catch (_) { /* se omite */ }
      await create('Hoja de contactos', () => { Layers.init(W, H, 'white'); cs.forEach(([name, c], i) => { const k = Math.min(S / c.width, S / c.height), x = g + i % C * (S + g), y = g + Math.floor(i / C) * (S + g + cap), l = Layers.addLayer(name), q = l.canvas.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(c, x + (S - c.width * k) / 2, y + (S - c.height * k) / 2, c.width * k, c.height * k); if (v.n) Layers.addTextLayer({ content: name.slice(0, 40), x: x + S / 2, y: y + S + cap * 0.75, size: Math.max(9, cap * 0.55), color: '#333333', align: 'center' }); }); }, 'Hoja de contactos');
    }) });
  }
  function ask(accept, multiple, fn) { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.onchange = () => i.files.length && fn([...i.files]); i.click(); }
  const ACCEPT = 'image/*,.psd,.psb,.tif,.tiff,.cpj';
  function pick(m) { mode = m; const i = $('file-input'); i.accept = m === 'open' ? ACCEPT : 'image/*,.psd,.tif,.tiff'; i.multiple = m !== 'replace'; i.click(); }
  async function take(files, m) { if (m === 'stack') return stack(files); for (const f of files) await (m === 'place' && !/\.cpj$/i.test(f.name) ? place(f) : m === 'replace' ? replace(f) : open(f)); }

  // ── Guardar y exportar ────────────────────────────────────────────────────
  function saveProject() { Canvas.download(new Blob([Layers.serialize()], { type: 'application/json' }), cur.name + '.cpj'); saved(); }
  function savePSD() { Heal.busy('Escribiendo PSD…', () => { const r = PSD.write(); Canvas.download(r.blob, cur.name + '.psd'); saved(); if (r.lost.length) setTimeout(() => UI.toast('Guardado. Sin equivalente en PSD: ' + r.lost.join(', '), 6000), 60); }); }
  const blobOf = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
  async function encode(c, f, q = 0.92) {
    if (f === 'tiff') return Formats.tiff(c); if (f === 'bmp') return Formats.bmp(c); if (f === 'pdf') return Formats.pdf(c, q); if (f === 'jpeg') { const t = nc(c.width, c.height), x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.drawImage(c, 0, 0); c = t; } return blobOf(c, 'image/' + f, q);
  }
  const ext = f => ({ jpeg: 'jpg', tiff: 'tif' }[f] || f);
  function scaled(c, k) { if (k === 1) return c; let w = c.width, h = c.height, s = c; const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)); while (w / 2 > W && h / 2 > H) { w >>= 1; h >>= 1; const t = nc(w, h), x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, w, h); s = t; } const t = nc(W, H), x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, W, H); return t; }
  async function exportAs(f, q = 0.92, name = cur.name, k = 1) { const b = await encode(scaled(Canvas.flattenedCanvas(), k), f, q); if (!b) return UI.toast('Este navegador no puede escribir ' + f.toUpperCase()); Canvas.download(b, `${name}.${ext(f)}`); }
  function exportDialog() {
    let t = 0;
    const d = UI.dialog({ title: 'Exportar como', html: '<div class="exp checker"><img alt="Vista previa"></div><p class="dlg-note" data-size></p>', fields: [{ id: 'name', label: 'Nombre', type: 'text', value: cur.name }, { id: 'f', label: 'Formato', type: 'select', options: [['png', 'PNG (con transparencia)'], ['jpeg', 'JPG'], ['webp', 'WebP'], ['avif', 'AVIF'], ['tiff', 'TIFF'], ['bmp', 'BMP'], ['pdf', 'PDF']], value: 'png' }, { id: 'q', label: 'Calidad (JPG, WebP, AVIF, PDF)', type: 'range', min: 10, max: 100, value: 92 }, { id: 's', label: 'Escala (%)', type: 'range', min: 10, max: 300, value: 100 }], okLabel: 'Exportar', onInput: v => { clearTimeout(t); t = setTimeout(() => prev(v), 180); }, ok: v => exportAs(v.f, +v.q / 100, v.name || 'imagen', +v.s / 100) });
    const full = Canvas.flattenedCanvas(), img = d.querySelector('.exp img'); let url;
    const prev = async v => { const c = scaled(full, +v.s / 100), b = await encode(c, v.f, +v.q / 100); if (!d.isConnected) return; const ok = b && (v.f !== 'avif' || b.type === 'image/avif'); d.querySelector('[data-size]').textContent = ok ? `${c.width} × ${c.height} px · ${b.size > 1e6 ? (b.size / 1048576).toFixed(2) + ' MB' : Math.round(b.size / 1024) + ' KB'}` : 'Este navegador no puede escribir ese formato'; URL.revokeObjectURL(url); url = URL.createObjectURL(/tiff|bmp|pdf/.test(v.f) || !b ? await blobOf(c, 'image/png') : b); img.src = url; };
    prev({ s: 100, f: 'png', q: 92 });
  }
  async function layerPNG(l) { const c = nc(Layers.getSize().width, Layers.getSize().height); Canvas.renderList(c.getContext('2d'), [Object.assign(Object.create(l), { visible: true, clip: false })]); return blobOf(c, 'image/png'); }
  async function exportLayers() {
    const ls = Layers.childrenOf(null).filter(l => !l.adj), files = []; let i = 0; for (const l of ls) files.push({ name: `${String(++i).padStart(2, '0')}-${l.name.replace(/[\\/:*?"<>|]/g, '_')}.png`, data: new Uint8Array(await (await layerPNG(l)).arrayBuffer()) }); if (!files.length) return UI.toast('No hay capas que exportar'); Canvas.download(Formats.zip(files), cur.name + '-capas.zip');
  }
  async function exportLayer() { const l = Layers.getActive(); if (l.adj) return UI.toast('Una capa de ajuste no tiene píxeles'); Canvas.download(await layerPNG(l), l.name + '.png'); }
  function exportSVG() {
    const { width: w, height: h } = Layers.getSize(), n = v => +v.toFixed(2), d = subs => subs.map(s => s.pts.map((p, i) => { const q = s.pts[i - 1]; return i ? `C${n(q.ox)} ${n(q.oy)} ${n(p.ix)} ${n(p.iy)} ${n(p.x)} ${n(p.y)}` : `M${n(p.x)} ${n(p.y)}`; }).join('') + (s.closed && s.pts.length > 1 ? (a => `C${n(a[0].ox)} ${n(a[0].oy)} ${n(a[1].ix)} ${n(a[1].iy)} ${n(a[1].x)} ${n(a[1].y)}Z`)([s.pts.at(-1), s.pts[0]]) : '')).join('');
    const out = [...Layers.getAll().filter(l => l.vector && l.visible).map(l => { const v = l.vector; return `<path fill-rule="evenodd" d="${d(v.paths)}" fill="${v.fill || 'none'}"${v.stroke ? ` stroke="${v.stroke}" stroke-width="${v.width}"${v.dash ? ` stroke-dasharray="${v.dash}"` : ''}` : ''} opacity="${l.opacity / 100}"/>`; }), ...Paths.getList().map(p => `<path d="${d(p.subs)}" fill="none" stroke="#000"/>`)]; if (!out.length) return UI.toast('No hay formas ni trazados');
    Canvas.download(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">\n${out.join('\n')}\n</svg>`], { type: 'image/svg+xml' }), cur.name + '.svg');
  }
  function print() { const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; document.body.appendChild(f); const d = f.contentDocument, i = d.createElement('img'), s = d.createElement('style'); s.textContent = '@page{margin:10mm}body{margin:0;display:grid;place-items:center}img{max-width:100%;max-height:96vh}'; d.head.append(s); i.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }; i.src = Canvas.flattenedCanvas().toDataURL(); d.body.append(i); }

  // ── Arranque ──────────────────────────────────────────────────────────────
  function init() {
    $('file-input').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) take(f, mode); });
    const vp = $('canvas-viewport'), files = e => [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/') || /\.(cpj|ps[db]|tiff?)$/i.test(f.name));
    vp.addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); vp.classList.add('drop'); }); vp.addEventListener('dragleave', () => vp.classList.remove('drop')); vp.addEventListener('drop', e => { e.preventDefault(); vp.classList.remove('drop'); const f = files(e); if (f.length) take(f, pristine() ? 'open' : 'place'); });
    $('doctabs').addEventListener('dragover', e => e.preventDefault()); $('doctabs').addEventListener('drop', e => { e.preventDefault(); take(files(e), 'open'); });
    $('doctabs').addEventListener('click', e => { const t = e.target.closest('.doctab'); if (e.target.closest('.newtab')) return UI.handleAction('new'); if (!t) return; if (e.target.closest('button')) close(+t.dataset.i); else go(+t.dataset.i); }); $('doctabs').addEventListener('auxclick', e => { const t = e.target.closest('.doctab'); if (t && e.button === 1) close(+t.dataset.i); });
    document.addEventListener('paste', async e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || UI.topModal()) return; const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); e.preventDefault(); const own = Tools.getClipboard(); if (!it) return own && Tools.paste(false); const c = await toCanvas(it.getAsFile()); if (own && own.canvas.width === c.width && own.canvas.height === c.height) Tools.paste(false); else Tools.paste(false, { canvas: c, x: 0, y: 0 }); });
  }
  return { init, create, go, close, stash, duplicate, touch, render, pick, open, place, take, toCanvas, ask, saveProject, savePSD, encode, ext, exportAs, exportDialog, exportLayers, exportLayer, exportSVG, contactSheet, print, getList: () => list, current: () => cur, anyDirty: () => list.some(d => d.dirty) };
})();
