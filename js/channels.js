// ─── Canales, máscara rápida y guías ───────────────────────────────────────

const Channels = (() => {
  let list = [], seq = 0;              // canales alfa { id, name, canvas } en escala de grises
  let active = 'rgb';                  // rgb | r | g | b | id de un canal alfa
  let quick = null;                    // canvas de la máscara rápida
  const nc = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const copyOf = c => { const o = nc(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); return o; };
  const COMP = { r: 0, g: 1, b: 2 }, alpha = () => list.find(c => c.id === active);

  // destino de pintura cuando se edita un canal alfa o la máscara rápida
  function editCanvas() { return quick || alpha()?.canvas || null; }
  function exitAlpha() { if (alpha()) { active = 'rgb'; UI.renderChannels?.(); Canvas.composite(); } }
  function select(id) { active = id; UI.renderChannels?.(); UI.renderLayersList(); Canvas.composite(); }

  // selección ↔ canal
  function maskToGray() { const { width: w, height: h } = Layers.getSize(), t = nc(w, h), c = t.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'destination-in'; c.drawImage(Selection.getMask(), 0, 0); const o = nc(w, h), x = o.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.drawImage(t, 0, 0); return o; }
  function grayToSel(gray, mode = 'new', comp = 0) { const { width: w, height: h } = gray, im = gray.getContext('2d').getImageData(0, 0, w, h), d = im.data; for (let i = 0; i < d.length; i += 4) { d[i + 3] = comp === 'l' ? (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * d[i + 3] / 255 : d[i + comp] * d[i + 3] / 255; } const t = nc(w, h); t.getContext('2d').putImageData(im, 0, 0); Selection.combine(s => s.drawImage(t, 0, 0), mode, 0); }
  function saveSelection(name) { const { width: w, height: h } = Layers.getSize(); const canvas = Selection.has() ? maskToGray() : nc(w, h); if (!Selection.has()) { const c = canvas.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, w, h); } list.push({ id: 'a' + ++seq, name: name || 'Alfa ' + seq, canvas }); Layers.commit(Selection.has() ? 'Guardar selección' : 'Nuevo canal'); UI.renderChannels?.(); }
  function loadSelection(id, mode = 'new') { const a = list.find(c => c.id === id); if (a) return grayToSel(a.canvas, mode); grayToSel(Canvas.flattenedCanvas(), mode, id === 'rgb' ? 'l' : COMP[id]); }
  function remove() { const a = alpha(); if (!a) return UI.toast('Elige un canal alfa para eliminarlo'); list = list.filter(c => c !== a); active = 'rgb'; Layers.commit('Eliminar canal'); UI.renderChannels?.(); Canvas.composite(); }
  function rename(id, n) { const a = list.find(c => c.id === id); if (a && n) a.name = n; UI.renderChannels?.(); }
  function duplicate() { const a = alpha(), src = a ? copyOf(a.canvas) : (() => { const f = Canvas.flattenedCanvas(), x = f.getContext('2d'), im = x.getImageData(0, 0, f.width, f.height), d = im.data, k = COMP[active]; for (let i = 0; i < d.length; i += 4) { const v = (k == null ? 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] : d[i + k]) * d[i + 3] / 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } x.putImageData(im, 0, 0); return f; })(); list.push({ id: 'a' + ++seq, name: (a ? a.name : { rgb: 'Luminosidad', r: 'Rojo', g: 'Verde', b: 'Azul' }[active]) + ' copia', canvas: src }); Layers.commit('Duplicar canal'); UI.renderChannels?.(); }

  function toggleQuick() {
    if (quick) { const q = quick; quick = null; grayToSel(q); } else { const had = Selection.has(); quick = maskToGray(); if (!had) { const c = quick.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, quick.width, quick.height); } Selection.clear(); UI.toast('Máscara rápida: pinta en negro para enmascarar, en blanco para seleccionar. Q para salir', 3500); }
    UI.renderChannels?.(); UI.renderLayersList(); Canvas.composite();
  }

  // filtro de vista: un canal suelto en gris, canal alfa o velo de máscara rápida
  function view(ctx) {
    const { width: w, height: h } = ctx.canvas;
    if (quick) {
      const q = quick.getContext('2d').getImageData(0, 0, w, h), d = q.data; for (let i = 0; i < d.length; i += 4) { d[i + 3] = (255 - d[i]) * 0.5; d[i] = 255; d[i + 1] = 40; d[i + 2] = 40; } const t = nc(w, h); t.getContext('2d').putImageData(q, 0, 0); ctx.drawImage(t, 0, 0); return;
    }
    const a = alpha(); if (a) { ctx.save(); ctx.globalCompositeOperation = 'copy'; ctx.drawImage(a.canvas, 0, 0); ctx.restore(); return; }
    const k = COMP[active]; if (k == null) return;
    const im = ctx.getImageData(0, 0, w, h), d = im.data; for (let i = 0; i < d.length; i += 4) { const v = d[i + k]; d[i] = d[i + 1] = d[i + 2] = v; } ctx.putImageData(im, 0, 0);
  }
  // editando solo un canal de color, los otros dos (y el alfa) vuelven a como estaban
  function lockOthers(prev, layers) {
    const k = COMP[active]; if (k == null || !prev) return false; let any = false;
    layers.forEach(l => {
      const p = prev.layers.find(q => q.id === l.id); if (!p || Layers.isLive(l) || p.canvas.width !== l.canvas.width || p.canvas.height !== l.canvas.height || l !== Layers.getActive()) return;
      const { width: w, height: h } = l.canvas, c = l.canvas.getContext('2d'), N = c.getImageData(0, 0, w, h), n = N.data, o = p.canvas.getContext('2d').getImageData(0, 0, w, h).data;
      for (let i = 0; i < n.length; i += 4) { const own = n[i + 3] ? n[i + k] : o[i + k]; n[i] = o[i]; n[i + 1] = o[i + 1]; n[i + 2] = o[i + 2]; n[i + 3] = o[i + 3]; n[i + k] = own; }
      c.putImageData(N, 0, 0); any = true;
    });
    return any;
  }

  function getState() { return { list: list.map(c => ({ id: c.id, name: c.name, canvas: copyOf(c.canvas) })), seq, active }; }
  function setState(s) { list = (s?.list || []).map(c => ({ ...c, canvas: copyOf(c.canvas) })); seq = s?.seq || list.length; active = ['rgb', 'r', 'g', 'b', ...list.map(c => c.id)].includes(s?.active) ? s.active : 'rgb'; quick = null; UI.renderChannels?.(); }
  function reset() { setState(null); }
  function load(arr) { reset(); list = arr.map(c => ({ id: 'a' + ++seq, name: c.name, canvas: c.canvas })); UI.renderChannels?.(); }
  function each(fn) { list.forEach(c => fn(c.canvas)); quick = null; }
  function thumbs() {
    const box = document.getElementById('channels-list'); if (!box || !box.offsetParent) return; const main = Canvas.flattenedCanvas();
    box.querySelectorAll('[data-ch] canvas').forEach(cv => {
      const id = cv.closest('[data-ch]').dataset.ch, c = cv.getContext('2d'), a = list.find(q => q.id === id); c.clearRect(0, 0, cv.width, cv.height); c.drawImage(a ? a.canvas : main, 0, 0, cv.width, cv.height);
      const k = COMP[id]; if (k != null) { const im = c.getImageData(0, 0, cv.width, cv.height), d = im.data; for (let i = 0; i < d.length; i += 4) { const v = d[i + k]; d[i] = d[i + 1] = d[i + 2] = v; } c.putImageData(im, 0, 0); }
    });
  }
  return { editCanvas, exitAlpha, select, saveSelection, loadSelection, remove, rename, duplicate, toggleQuick, view, lockOthers, getState, setState, reset, load, each, thumbs, getActive: () => active, isSingle: () => active in COMP, getList: () => list, isQuick: () => !!quick };
})();

// ─── Guías y ajuste (imán) ─────────────────────────────────────────────────
const Guides = (() => {
  let g = { v: [], h: [] }, on = true, snap = true, live = null, hit = [];
  function getState() { return { v: [...g.v], h: [...g.h] }; }
  function setState(s) { g = { v: [...(s?.v || [])], h: [...(s?.h || [])] }; }
  function reset() { setState(null); }
  function map(fn) { const c = (x, y) => fn(x, y); const v = g.v.map(x => c(x, 0).x), h = g.h.map(y => c(0, y).y); const a = c(0, 0), b = c(1, 0); if (Math.abs(b.y - a.y) > 0.5) g = { v: g.h.map(y => c(0, y).x), h: g.v.map(x => c(x, 0).y) }; else g = { v, h }; }
  function add(axis, pos) { g[axis].push(pos); Layers.commit('Nueva guía'); }
  function clear() { reset(); Layers.commit('Borrar guías'); }
  function near(p, tol) { if (!on) return null; let i = g.v.findIndex(x => Math.abs(x - p.x) < tol); if (i >= 0) return { axis: 'v', i }; i = g.h.findIndex(y => Math.abs(y - p.y) < tol); return i >= 0 ? { axis: 'h', i } : null; }
  function startNew(axis) { live = { axis, i: g[axis].push(-1) - 1, fresh: true }; }
  function startMove(n) { live = { ...n }; }
  function drag(p) { if (live) g[live.axis][live.i] = Math.round(live.axis === 'v' ? p.x : p.y); }
  function drop() { if (!live) return; const { axis, i, fresh } = live, { width, height } = Layers.getSize(), v = g[axis][i]; live = null; const out = v < 0 || v > (axis === 'v' ? width : height); if (out) g[axis].splice(i, 1); if (!out || !fresh) Layers.commit(out ? 'Eliminar guía' : fresh ? 'Nueva guía' : 'Mover guía'); }
  // ajusta la caja b a guías, bordes y centro del lienzo y a otras cajas
  function snapBox(b, others = []) {
    hit = []; if (!snap) return { dx: 0, dy: 0 }; const { width: W, height: H } = Layers.getSize(), tol = 6 / Canvas.getZoom();
    const X = [0, W / 2, W, ...(on ? g.v : []), ...others.flatMap(o => [o.x, o.x + o.w / 2, o.x + o.w])], Y = [0, H / 2, H, ...(on ? g.h : []), ...others.flatMap(o => [o.y, o.y + o.h / 2, o.y + o.h])];
    const best = (T, A) => { let r = null; for (const t of T) for (const a of A) { const d = t - a; if (Math.abs(d) < tol && (!r || Math.abs(d) < Math.abs(r.d))) r = { d, t }; } return r; };
    const x = best(X, b.w ? [b.x, b.x + b.w / 2, b.x + b.w] : [b.x]), y = best(Y, b.h ? [b.y, b.y + b.h / 2, b.y + b.h] : [b.y]); if (x) hit.push(['v', x.t]); if (y) hit.push(['h', y.t]);
    return { dx: x ? x.d : 0, dy: y ? y.d : 0 };
  }
  function endSnap() { hit = []; }
  function draw(c, z) {
    const { width: W, height: H } = c.canvas, L = (ax, p) => { c.beginPath(); if (ax === 'v') { c.moveTo(p, 0); c.lineTo(p, H); } else { c.moveTo(0, p); c.lineTo(W, p); } c.stroke(); }; c.save(); c.lineWidth = 1 / z;
    if (on) { c.strokeStyle = '#22d3ee'; g.v.forEach(p => L('v', p)); g.h.forEach(p => L('h', p)); } c.strokeStyle = '#ff3d9a'; hit.forEach(([a, p]) => L(a, p)); c.restore();
  }
  function dialogNew() { UI.dialog({ title: 'Nueva guía', fields: [{ id: 'a', label: 'Orientación', type: 'select', options: [['v', 'Vertical'], ['h', 'Horizontal']], value: 'v' }, { id: 'p', label: 'Posición (px)', value: 100, min: 0, max: 8000 }], ok: v => add(v.a, +v.p) }); }
  function dialogLayout() { UI.dialog({ title: 'Nueva composición de guías', fields: [{ id: 'c', label: 'Columnas', value: 3, min: 0, max: 48 }, { id: 'r', label: 'Filas', value: 3, min: 0, max: 48 }, { id: 'm', label: 'Margen (px)', value: 0, min: 0, max: 2000 }], ok: v => { const { width: W, height: H } = Layers.getSize(), m = +v.m, f = (n, S) => n > 0 ? Array.from({ length: n + 1 }, (_, i) => Math.round(m + (S - 2 * m) * i / n)) : []; g = { v: f(+v.c, W), h: f(+v.r, H) }; Layers.commit('Composición de guías'); } }); }
  return { getState, setState, reset, map, add, clear, near, startNew, startMove, drag, drop, snapBox, endSnap, draw, dialogNew, dialogLayout, toggle: () => { on = !on; }, toggleSnap: () => { snap = !snap; UI.toast(snap ? 'Ajuste activado' : 'Ajuste desactivado'); }, dragging: () => !!live };
})();
